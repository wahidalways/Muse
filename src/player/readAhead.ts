import { getAudioDetails, type AudioDetails } from '../../modules/muse-audio-metadata';
import { coverColor } from '../library/covers';
import { measureWaveform } from './waveform';

// Expo Go only (see demoTracks): the demo songs' details, which the native module there cannot read. A release
// build folds `__DEV__` to false and drops this require (an import could not be dropped).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const demo: typeof import('../library/demoTracks') | null = __DEV__ ? require('../library/demoTracks') : null;

/** Audio details read, by song; a file's details do not change while Muse runs. */
const details = new Map<string, AudioDetails | null>();
const DETAILS_SIZE = 32;

/** Details already read for the song; undefined when they have not been. */
export function cachedAudioDetails(trackId: string): AudioDetails | null | undefined {
  return details.get(trackId);
}

/** The song's audio details, read from its file once. */
export async function readAudioDetails(trackId: string): Promise<AudioDetails | null> {
  if (details.has(trackId)) {
    return details.get(trackId) ?? null;
  }
  // shortcut: a failed read comes back null and is kept like "no details"; key failures apart if songs lose theirs.
  const value = (await getAudioDetails(trackId)) ?? demo?.demoAudioDetails(trackId) ?? null;
  details.set(trackId, value);
  if (details.size > DETAILS_SIZE) {
    details.delete(details.keys().next().value as string);
  }
  return value;
}

/** Read-ahead waits this long after the last song change, so a run of quick skips reads only around where it stops. */
const READ_AHEAD_SETTLE_MS = 400;
let waiting: ReturnType<typeof setTimeout> | undefined;

/**
 * Reads the songs either side ahead of a skip (their details and cover colour, and the
 * waveforms of `waveformIds`, a few songs further), so the new song's details, wash, Sleeve board and waveform land
 * with its title rather than after it. Each call replaces the one still waiting:
 * 20 quick skips used to queue some 40 songs to read, measured for 10 s after.
 */
export function readAhead(trackIds: string[], wants: { details: boolean; color: boolean }, waveformIds: string[]) {
  clearTimeout(waiting);
  waiting = setTimeout(() => {
    for (const trackId of trackIds) {
      if (wants.details) {
        void readAudioDetails(trackId);
      }
      if (wants.color) {
        void coverColor(trackId).catch(() => null);
      }
    }
    waveformIds.forEach(measureWaveform);
  }, READ_AHEAD_SETTLE_MS);
}
