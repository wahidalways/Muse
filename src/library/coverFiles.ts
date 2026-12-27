import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';

import { canWriteCovers, writeCover } from '../../modules/muse-audio-metadata';
import { askToEdit, hasAllFilesAccess } from '../../modules/muse-audio-metadata/files';
import { forgetArtwork } from '../components/AlbumArtwork';
import type { MusicTrack } from '../types';
import { getSongCover, setSongCover, songsWithCover, subscribeSongCovers, type SongCover } from './covers';
import { createSavedStore } from './savedStore';

// A cover downloaded or picked for a song also goes into the song's own file (CoverWriter.kt), so other players show
// it. Muse writes it there by itself, once the player has let go of the file.

/** What was last put into a song: the picture (null: taken out again) and its number for taking it out (0: none in there). */
type Written = { uri: string | null; crc: number; failed?: true };

function parseWritten(value: unknown): Record<string, Written> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  return Object.fromEntries(
    Object.entries(value as Record<string, Written | null>).filter(
      ([, entry]) => typeof entry?.crc === 'number' && (entry.uri === null || typeof entry.uri === 'string'),
    ),
  ) as Record<string, Written>;
}

const store = createSavedStore<Record<string, Written>>(AsyncStorage, '@muse/covers-in-songs/v1', {}, parseWritten);

/** The song's file holds a cover Muse put there, as its first picture. */
export function useCoverInSong(trackId: string): boolean {
  return useSyncExternalStore(store.subscribe, () => (store.get()[trackId]?.crc ?? 0) !== 0);
}

/** The picture that belongs in the file: a download or a photo. Muse art, and a picture the file has already, do not. */
function wantedIn(cover: SongCover | undefined): string | null {
  return cover?.kind === 'image' && !cover.ref.startsWith('file:') ? cover.uri : null;
}

/** The ref of the file's own picture, shown until Muse's is out of the file again: then the song needs no own cover. */
export const ORIGINAL_REF = 'file:original';

function isInStep(trackId: string): boolean {
  const wanted = wantedIn(getSongCover(trackId));
  const written = store.get()[trackId];
  return written ? written.uri === wanted && (written.failed === true || wanted !== null || written.crc === 0) : wanted === null;
}

/** Songs Android let Muse write into, for as long as Muse runs. */
const allowed = new Set<string>();

/** After a cover was picked: Android asks here, once per song, when Muse has no access to all files. */
export async function allowCoverInSong(trackId: string): Promise<void> {
  if (canWriteCovers && !isInStep(trackId) && !allowed.has(trackId) && (await askToEdit(trackId))) {
    allowed.add(trackId);
    wake?.();
  }
}
let wake: (() => void) | null = null;

async function putInStep(trackId: string) {
  const uri = wantedIn(getSongCover(trackId));
  const crc = store.get()[trackId]?.crc ?? 0;
  const next = await writeCover(trackId, uri, crc).then(
    (written): Written => ({ uri, crc: written }),
    // The song is as it was, and the cover shows in Muse. Tried again when another one is picked.
    (): Written => ({ uri, crc, failed: true }),
  );
  store.update((all) => ({ ...all, [trackId]: next }));
  if (next.failed) {
    return;
  }
  forgetArtwork(trackId);
  const cover = getSongCover(trackId);
  if (uri === null && cover?.kind === 'image' && cover.ref === ORIGINAL_REF) {
    setSongCover(trackId, null);
  }
}

/** Long enough for the player to have moved its files on after a song change. */
const QUIET_MS = 3000;

/**
 * Keeps the songs' files in step with their covers, one song at a time. `isHeld`: the player has the file open (the
 * song playing and those next to it); writing into it then would break the sound, so it waits for the next change.
 */
export function useCoversInSongs(tracks: MusicTrack[], currentId: string | undefined, isHeld: (trackId: string) => boolean) {
  useEffect(() => {
    if (!canWriteCovers || tracks.length === 0) {
      return;
    }
    const known = new Set(tracks.map((track) => track.id));
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isActive = true;
    let isRunning = false;
    const run = async () => {
      if (!store.loaded() || isRunning) {
        return;
      }
      isRunning = true;
      const canAlways = hasAllFilesAccess();
      for (const trackId of new Set([...songsWithCover(), ...Object.keys(store.get())])) {
        // Asked again for each: the song can have started since.
        if (isActive && known.has(trackId) && !isInStep(trackId) && !isHeld(trackId) && (canAlways || allowed.has(trackId))) {
          await putInStep(trackId);
        }
      }
      isRunning = false;
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void run(), QUIET_MS);
    };
    soon();
    wake = soon;
    const stops = [subscribeSongCovers(soon), store.subscribe(soon)];
    return () => {
      isActive = false;
      clearTimeout(timer);
      stops.forEach((stop) => stop());
    };
    // `currentId`: a song the player just left can be written now.
  }, [currentId, isHeld, tracks]);
}
