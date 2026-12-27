import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Directory, File, Paths } from 'expo-file-system';
import { getArtworkColor, getCoverThumb, getImageColor, type CoverColor } from '../../modules/muse-audio-metadata';
import { getPreferences } from '../settings/preferences';
import { removeCoverFile, saveCoverPhoto } from './playlists';
import { createSavedStore } from './savedStore';

// Expo Go only (see demoTracks): the demo songs' known cover colours. A release build folds `__DEV__` to false
// and drops this require (an import could not be dropped).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const demo: typeof import('./demoTracks') | null = __DEV__ ? require('./demoTracks') : null;

/**
 * A song's own cover, chosen in Change cover, for that song only. `image` is
 * a picture saved inside Muse (from the song's file, online or a photo), and
 * `ref` says which one, so Change cover can mark it. A download or a photo also
 * goes into the song's file (coverFiles.ts), beside the original: removing the
 * choice brings that back. Downloads and
 * photos stay saved for the song after another cover is chosen (savedCovers),
 * until removed in Change cover; a copy of the file's own picture does not,
 * as the file still has it.
 */
export type SongCover = { kind: 'image'; uri: string; ref: string } | { kind: 'muse' };

const FOLDER = 'song-covers';

function parseCovers(value: unknown): Record<string, SongCover> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const covers: Record<string, SongCover> = {};
  for (const [trackId, saved] of Object.entries(value as Record<string, unknown>)) {
    const cover = saved as { kind?: unknown; uri?: unknown; ref?: unknown } | null;
    if (cover?.kind === 'muse') {
      covers[trackId] = { kind: 'muse' };
    } else if (cover?.kind === 'image' && typeof cover.uri === 'string' && typeof cover.ref === 'string') {
      covers[trackId] = { kind: 'image', uri: cover.uri, ref: cover.ref };
    }
  }
  return covers;
}

const store = createSavedStore<Record<string, SongCover>>(AsyncStorage, '@muse/song-covers/v1', {}, parseCovers);

export function getSongCover(trackId: string): SongCover | undefined {
  return store.get()[trackId];
}

export function songsWithCover(): string[] {
  return Object.keys(store.get());
}

/** Calls `listener` whenever any song's cover is set or reset. */
export const subscribeSongCovers = store.subscribe;

export function useSongCover(trackId: string): SongCover | undefined {
  return useSyncExternalStore(store.subscribe, () => store.get()[trackId]);
}

/** Sets a song's own cover, or with null goes back to the original. A replaced copy of a file picture is deleted. */
export function setSongCover(trackId: string, cover: SongCover | null) {
  const old = store.get()[trackId];
  store.update((current) => {
    const next = { ...current };
    if (cover) {
      next[trackId] = cover;
    } else {
      delete next[trackId];
    }
    return next;
  });
  if (old?.kind === 'image' && old.ref.startsWith('file:') && !(cover?.kind === 'image' && cover.uri === old.uri)) {
    removeCoverFile(old.uri);
  }
}

/** The pictures saved for a song (downloads, photos, the file copy in use), newest first. Names start with the song's id. */
export function savedCovers(trackId: string): { name: string; uri: string }[] {
  const folder = new Directory(Paths.document, FOLDER);
  if (!folder.exists) {
    return [];
  }
  // shortcut: an id that is another id plus "-…" would list that song's pictures too; no id is shaped so.
  return folder
    .list()
    .filter((entry) => entry instanceof File && entry.name.startsWith(`${trackId}-`))
    .map((file) => ({ name: file.name, uri: file.uri }))
    .sort((a, b) => (a.name < b.name ? 1 : -1));
}

/** Deletes a saved picture. A song showing it goes back to its original cover. */
export function removeSavedCover(trackId: string, uri: string) {
  const cover = getSongCover(trackId);
  if (cover?.kind === 'image' && cover.uri === uri) {
    setSongCover(trackId, null);
  }
  removeCoverFile(uri);
}

/** Copies a picture on the phone (one from the song's file, or a photo) into Muse and uses it. */
export async function saveImageCover(trackId: string, sourceUri: string, ref: string) {
  const uri = await saveCoverPhoto(FOLDER, trackId, sourceUri);
  setSongCover(trackId, { kind: 'image', uri, ref });
}

/** Downloads a cover found online into Muse and uses it. Throws when the download fails. */
export async function saveOnlineCover(trackId: string, url: string, ref: string) {
  const folder = new Directory(Paths.document, FOLDER);
  folder.create({ idempotent: true, intermediates: true });
  // A new name each time, so images never show an old cached copy.
  const file = new File(folder, `${trackId}-${Date.now().toString(36)}.jpg`);
  const saved = await File.downloadFileAsync(url, file);
  setSongCover(trackId, { kind: 'image', uri: saved.uri, ref });
}

/** Colours read, by song and the cover it shows; the full player reads the songs either side ahead. */
const colorCache = new Map<string, CoverColor | null>();
const COLOR_CACHE_SIZE = 64;

function colorKey(trackId: string): string {
  const cover = getSongCover(trackId);
  return `${trackId}|${cover?.kind === 'image' ? cover.uri : ''}|${getPreferences().bestFileCover}`;
}

/** The colour already read for the cover the song shows now; undefined when it has not been read. */
export function cachedCoverColor(trackId: string): CoverColor | null | undefined {
  return colorCache.get(colorKey(trackId));
}

/**
 * The main hue of the cover the song shows: its own picture, the best one in
 * its file, or Android's. Muse art's hue comes from generatedArtHue instead.
 * Read once per cover (a failed read is not kept, so it is tried again).
 */
export async function coverColor(trackId: string): Promise<CoverColor | null> {
  const key = colorKey(trackId);
  if (colorCache.has(key)) {
    return colorCache.get(key) ?? null;
  }
  const color = await readCoverColor(trackId);
  colorCache.set(key, color);
  if (colorCache.size > COLOR_CACHE_SIZE) {
    colorCache.delete(colorCache.keys().next().value as string);
  }
  return color;
}

async function readCoverColor(trackId: string): Promise<CoverColor | null> {
  const cover = getSongCover(trackId);
  if (cover?.kind === 'image') {
    return getImageColor(cover.uri);
  }
  if (getPreferences().bestFileCover) {
    const thumb = await getCoverThumb(trackId);
    const color = thumb ? await getImageColor(thumb) : null;
    if (color) {
      return color;
    }
  }
  return (await getArtworkColor(trackId)) ?? demo?.demoCoverColor(trackId) ?? null;
}
