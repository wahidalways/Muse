import { useEffect, useState } from 'react';
import { Image, PixelRatio, StyleSheet, View } from 'react-native';
import { File, Paths } from 'expo-file-system';

import { getArtworkFile, getCoverThumb, getFullCover } from '../../modules/muse-audio-metadata';
import type { MusicTrack } from '../types';
import { useAppStyles } from '../theme/styles';
import { getPreferences, usePreferences, type ArtSet } from '../settings/preferences';
import { getSongCover, useSongCover } from '../library/covers';
import { MuseArtView, museArt } from './MuseArt';
import { hueOf } from '../theme/dynamicAccent';
import { STEP_MS, whenLeftAlone } from '../utils/useBuiltInSteps';

/**
 * Album art read from the phone arrives as a legacy `content://…/albumart/<id>`
 * address, which many Android versions no longer serve reliably. Those go
 * through the native module instead, as files:
 * - thumb: a list-size JPEG (512 px), made from the best picture in the song's
 *   file when Settings › Best cover in the file is on, else Android's own;
 * - full: the cover exactly as stored in the file, for the player and the
 *   full-size view. Quality is never reduced there.
 * Bundled art and `file://` paths load directly.
 *
 * Results are cached for the session per song, not per album: Android puts
 * untagged songs in one folder into a single album, yet each file can carry
 * its own cover.
 */
type Variant = 'thumb' | 'full';
const resolvedArtwork = new Map<string, string | null>();
const pendingArtwork = new Map<string, Promise<string | null>>();

/** Forgets resolved covers, after the cached files were deleted (Settings › Storage). */
export function clearArtworkMemory() {
  resolvedArtwork.clear();
  pendingArtwork.clear();
  coverRecords.clear();
}

/** Forgets one song's covers, after its file changed: they are read from it again. */
export function forgetArtwork(trackId: string) {
  for (const best of [true, false]) {
    resolvedArtwork.delete(artworkKey(trackId, 'thumb', best));
    resolvedArtwork.delete(artworkKey(trackId, 'full', best));
  }
}

function needsNativeArtwork(uri: string): boolean {
  return uri.startsWith('content://');
}

function artworkKey(trackId: string, variant: Variant, best: boolean): string {
  return `${variant}:${best ? 'best' : 'android'}:${trackId}`;
}

function requestArtwork(trackId: string, variant: Variant, best: boolean): Promise<string | null> {
  const key = artworkKey(trackId, variant, best);
  let request = pendingArtwork.get(key);
  if (!request) {
    const load =
      variant === 'full'
        ? getFullCover(trackId, best).then((cover) => cover?.uri ?? null)
        : best
          ? getCoverThumb(trackId)
          : getArtworkFile(trackId);
    request = load.then((uri) => {
      resolvedArtwork.set(key, uri);
      pendingArtwork.delete(key);
      return uri;
    });
    pendingArtwork.set(key, request);
  }
  return request;
}

/**
 * Reads a track's cover ahead of showing it, so it does not pop in after
 * the song does: the list copy (awaited) and the full one (started). Never
 * rejects: a missing cover just shows the placeholder.
 */
export function preloadArtwork(track: MusicTrack): Promise<void> {
  const source = track.albumArtUri;
  const best = getPreferences().bestFileCover;
  if (!source || !needsNativeArtwork(source) || getSongCover(track.id)) {
    return Promise.resolve();
  }
  if (!resolvedArtwork.has(artworkKey(track.id, 'full', best))) {
    void requestArtwork(track.id, 'full', best);
  }
  if (resolvedArtwork.has(artworkKey(track.id, 'thumb', best))) {
    return Promise.resolve();
  }
  return requestArtwork(track.id, 'thumb', best).then(
    () => undefined,
    () => undefined,
  );
}

/** Whether a track's cover can show at once: nothing to read from the phone, or read already. */
export function artworkReady(track: MusicTrack): boolean {
  const source = track.albumArtUri;
  return (
    !source ||
    !needsNativeArtwork(source) ||
    getSongCover(track.id) !== undefined ||
    resolvedArtwork.has(artworkKey(track.id, 'thumb', getPreferences().bestFileCover))
  );
}

/**
 * List covers read from the phone arrive one by one, and each arrival was a
 * React update of its own, which sends every running animation's values again:
 * about 20 of them while Home opened. Those that arrive close together show together.
 */
const COVER_BATCH_MS = 120;
const arrivals: (() => void)[] = [];
function showTogether(show: () => void) {
  if (arrivals.push(show) === 1) {
    setTimeout(() => arrivals.splice(0).forEach((next) => next()), COVER_BATCH_MS);
  }
}

/** Where the native module keeps the list covers (readBestThumb, readArtworkFile). */
function coverFolder(): string {
  return (savedFolder ??= `${(Paths.cache.uri ?? '').replace(/\/*$/, '')}/muse-artwork`);
}
let savedFolder: string | undefined;

/**
 * The file a song's list cover is saved in. After each start every cover had to be asked for again, so rows came in
 * with plain tiles, also in a fast scroll. A cover saved earlier now shows at once, while the phone is still asked:
 * it makes the file when it is not there.
 */
function savedThumb(track: MusicTrack, best: boolean): string | null {
  const isBest = best && coverRecord(best)[recordKey(track)] !== 2;
  return /^\d+$/.test(track.id) ? `${coverFolder()}/${isBest ? 'best' : 'track'}-${track.id}.jpg` : null;
}

/** The longest side of the rows' copy (ROW_ARTWORK_SIZE in MuseAudioMetadataModule.kt), in pixels. */
const ROW_COVER_SIZE = 192;
/** A list cover's small copy, for rows: read and decoded several times faster, so a fast scroll shows no plain tiles. */
function rowCopy(thumb: string): string {
  return thumb.startsWith(coverFolder()) ? thumb.replace(/\.jpg$/, '-s.jpg') : thumb;
}

/**
 * The songs whose list cover was made ahead: 1 from the file's best picture, 2 from Android's own (another file
 * name), or 0 for a song without one, whose Muse art then shows at once.
 * Kept beside the covers, so when the phone's cache is cleared both are gone and all are made again.
 */
type CoverRecord = Record<string, 0 | 1 | 2>;
const coverRecords = new Map<boolean, CoverRecord>();
const recordFile = (best: boolean) => new File(`${coverFolder()}/made-${best ? 'best' : 'track'}.json`);
/** With the file's date: a changed song is asked for again. */
const recordKey = (track: MusicTrack) => `${track.id}:${track.dateModified ?? 0}`;

function coverRecord(best: boolean): CoverRecord {
  let record = coverRecords.get(best);
  if (!record) {
    try {
      record = JSON.parse(recordFile(best).textSync()) as CoverRecord;
    } catch {
      record = {}; // None yet, or cut off mid-write: made again.
    }
    coverRecords.set(best, record);
  }
  return record;
}

// shortcut: about 60 KB a cover, and the phone keeps 300 MB of them (ArtworkCacheTrim.kt). The rest are made as they show.
const AHEAD_LIMIT = 2000;

/** Makes the list covers no row has asked for yet, one at a time while the screen is left alone. Returns the stop. */
export function makeCoversAhead(
  tracks: MusicTrack[],
  onStep: (done: number, total: number) => void,
  onDone: () => void,
): () => void {
  const { artworkStyle, bestFileCover: best } = getPreferences();
  const record = coverRecord(best);
  const todo =
    artworkStyle === 'covers'
      ? tracks
          .slice(0, AHEAD_LIMIT)
          .filter((track) => track.albumArtUri && needsNativeArtwork(track.albumArtUri) && !(recordKey(track) in record))
      : [];
  const total = todo.length;
  let isStopped = false;
  let cancel = () => {};
  const next = async () => {
    const track = todo.shift();
    if (!track) {
      onDone();
      return;
    }
    const uri = await requestArtwork(track.id, 'thumb', best);
    if (isStopped) {
      return;
    }
    // Read again: Settings › Storage can have cleared it, covers and all.
    const made = coverRecord(best);
    made[recordKey(track)] = uri ? (uri.includes('/track-') ? 2 : 1) : 0;
    onStep(total - todo.length, total);
    if (todo.length % 50 === 0) {
      void recordFile(best).write(JSON.stringify(made)).catch(() => undefined);
    }
    cancel = whenLeftAlone(() => void next().catch(() => undefined), STEP_MS);
  };
  cancel = whenLeftAlone(() => void next().catch(() => undefined), STEP_MS);
  return () => {
    isStopped = true;
    cancel();
  };
}

type ArtworkState = { uri: string | null; pending: boolean };
const NO_COVER: ArtworkState = { uri: null, pending: false };
const BEING_MADE: ArtworkState = { uri: null, pending: true };

/** An image that would not load, and how many times since it last did. Per address: a recycled row shows another song. */
type Failed = { uri: string; times: number } | null;
const timesFailed = (failed: Failed, uri: string | null) => (failed !== null && failed.uri === uri ? failed.times : 0);

/**
 * The image address to show for a track (null: it has none), and whether the
 * phone is still being asked. Off while Muse art or the song's own cover shows,
 * so no cover is read at all.
 *
 * `remake`: the saved file would not load. Covers are kept in the cache folder, which Android empties when the phone
 * runs short of space (or the owner does, in App info), also while Muse runs; Muse still held the old address, showed
 * Muse art in its place and never asked again until it was closed. The phone is asked again: it makes a missing file.
 */
function useArtworkUri(
  track: MusicTrack,
  variant: Variant,
  best: boolean,
  enabled: boolean,
): ArtworkState & { remake: () => void } {
  const source = track.albumArtUri;
  const isNative = source !== null && needsNativeArtwork(source);
  const key = artworkKey(track.id, variant, best);
  const [loaded, setLoaded] = useState<{ key: string; uri: string | null } | null>(null);
  const [remaking, setRemaking] = useState<string | null>(null);
  const remake = () => {
    if (!enabled || !isNative) {
      return;
    }
    setRemaking(key);
    const done = () => setRemaking((now) => (now === key ? null : now));
    void requestArtwork(track.id, variant, best).then(() => (variant === 'thumb' ? showTogether(done) : done()));
  };

  useEffect(() => {
    if (!enabled || !source || !isNative || resolvedArtwork.has(key)) {
      return;
    }
    let isActive = true;
    void requestArtwork(track.id, variant, best).then((uri) => {
      const show = () => {
        if (isActive) {
          setLoaded({ key, uri });
        }
      };
      if (variant === 'thumb') {
        showTogether(show);
      } else {
        show();
      }
    });
    return () => {
      isActive = false;
    };
  }, [best, enabled, isNative, key, source, track.id, variant]);

  const state = (): ArtworkState => {
    if (!enabled || !source) {
      return NO_COVER;
    }
    if (!isNative) {
      return { uri: source, pending: false };
    }
    // Nothing shows meanwhile, so the image is mounted anew, and so loads again, once the file is there.
    if (remaking === key) {
      return BEING_MADE;
    }
    if (resolvedArtwork.has(key)) {
      return { uri: resolvedArtwork.get(key) ?? null, pending: false };
    }
    if (loaded?.key === key) {
      return { uri: loaded.uri, pending: false };
    }
    if (variant === 'full') {
      return BEING_MADE;
    }
    return coverRecord(best)[recordKey(track)] === 0 ? NO_COVER : { uri: savedThumb(track, best), pending: true };
  };
  return { ...state(), remake };
}

/** What a song's Muse art is drawn from: its album (or folder, or title when untagged). */
export function generatedArtName(track: MusicTrack): string {
  return track.album || track.folderTitle || track.title;
}

/** A song's Muse art in the chosen style. */
export function generatedArtFor(track: MusicTrack, set: ArtSet) {
  return museArt(generatedArtName(track), set);
}

/** The main hue of a song's Muse art, for tints that follow the art. */
export function generatedArtHue(track: MusicTrack, set: ArtSet): number {
  return hueOf(generatedArtFor(track, set).background);
}

export function AlbumArtwork({
  track,
  size,
  radius,
  full = false,
  original = false,
  zoom = false,
}: {
  track: MusicTrack;
  size: number;
  /** Corner radius. By default it scales with the size. */
  radius?: number;
  /** The cover exactly as stored (player and full-size view); lists use the small copy. */
  full?: boolean;
  /** The file's own cover, ignoring one chosen in Change cover. */
  original?: boolean;
  /** Decodes every pixel, for pinch zoom (the full-size view only). */
  zoom?: boolean;
}) {
  const styles = useAppStyles();
  const { artworkStyle, artSet, bestFileCover } = usePreferences();
  const ownCover = useSongCover(track.id);
  const chosen = original ? undefined : ownCover;
  const realCovers = artworkStyle === 'covers' && chosen?.kind !== 'muse';
  const chosenImage = realCovers && chosen?.kind === 'image' ? chosen.uri : null;
  const thumb = useArtworkUri(track, 'thumb', bestFileCover, realCovers && chosenImage === null);
  const big = useArtworkUri(track, 'full', bestFileCover, full && realCovers && chosenImage === null);
  // The full copy draws over the small one, so the cover never goes blank while it loads.
  const isRow = !full && PixelRatio.getPixelSizeForLayoutSize(size) <= ROW_COVER_SIZE;
  const below = chosenImage ?? (isRow && thumb.uri ? rowCopy(thumb.uri) : thumb.uri);
  const above = full && chosenImage === null && big.uri !== thumb.uri ? big.uri : null;
  // Remember which image failed rather than "failed" for this component.
  // Recycled list rows reuse the component for a different song, and that
  // song's art must still get its own try.
  // Each gets a second try once the phone has answered: the first can come before its file is made, or after it was
  // emptied out of the cache (useArtworkUri's `remake`). One that loads again starts from nought.
  const [failedBelow, setFailedBelow] = useState<Failed>(null);
  const [failedAbove, setFailedAbove] = useState<Failed>(null);
  const failures = timesFailed(failedBelow, below);
  const failuresAbove = timesFailed(failedAbove, above);
  const showBelow = below !== null && failures < (thumb.pending ? 1 : 2);
  const showAbove = above !== null && failuresAbove < 2;
  // Muse art only once it is known there is no cover. While a cover is still
  // being read the tile stays plain, so bright art never flashes before it.
  const art = !showBelow && !showAbove && !thumb.pending && !big.pending ? generatedArtFor(track, artSet) : null;
  // Decoded at the size shown, which looks the same: a 4000 px cover kept
  // whole is 64 MB in memory, and the player stays mounted while closed.
  // A little over the shown size (1.25), since the decoder can round down.
  // Only the zoomable full-size view keeps every pixel.
  const resizeMethod = zoom ? 'scale' : 'resize';
  const resizeMultiplier = full && !zoom ? 1.25 : undefined;

  return (
    <View
      style={[
        styles.playerArtwork,
        // Not on the player's covers: each skin gives its own box shadow there. Android draws an elevation shadow
        // under the picture too, so a cover fading in or out on a song change showed it through as a dark edge.
        size >= 140 && !full && styles.playerArtworkLarge,
        {
          width: size,
          height: size,
          borderRadius: radius ?? Math.min(24, Math.max(10, size * 0.085)),
        },
        // Art runs edge to edge: the frame's 1dp border would shift every shape and clip two edges.
        art && styles.playerArtworkBare,
      ]}
    >
      {art && (
        // Decoration only: screen readers skip it (the Letter style's letter included).
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={StyleSheet.absoluteFill}>
          <MuseArtView art={art} size={size} />
        </View>
      )}
      {showBelow && (
        <Image
          key={failures}
          accessibilityLabel={`${track.album || track.title} album cover`}
          source={{ uri: below }}
          resizeMode="cover"
          resizeMethod={resizeMethod}
          resizeMultiplier={resizeMultiplier}
          style={styles.playerArtworkImage}
          onError={() => {
            if (failures === 0) {
              thumb.remake();
            }
            setFailedBelow({ uri: below, times: failures + 1 });
          }}
          onLoad={failures > 0 ? () => setFailedBelow(null) : undefined}
          // No fade: recycled rows would visibly flash as they scroll in.
          fadeDuration={0}
        />
      )}
      {showAbove && (
        <Image
          accessibilityLabel={`${track.album || track.title} album cover`}
          source={{ uri: above }}
          resizeMode="cover"
          resizeMethod={resizeMethod}
          resizeMultiplier={resizeMultiplier}
          style={styles.playerArtworkImage}
          onError={() => {
            if (failuresAbove === 0) {
              big.remake();
            }
            setFailedAbove({ uri: above, times: failuresAbove + 1 });
          }}
          onLoad={failuresAbove > 0 ? () => setFailedAbove(null) : undefined}
          fadeDuration={0}
        />
      )}
    </View>
  );
}
