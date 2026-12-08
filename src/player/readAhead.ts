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

/**
 * Reads the songs either side ahead of a skip (their details, cover colour and
 * waveform), so the new song's details, wash, Sleeve board and waveform land
 * with its title rather than after it.
 */
export function readAhead(trackIds: string[], wants: { details: boolean; color: boolean; waveform: boolean }) {
  for (const trackId of trackIds) {
    if (wants.waveform) {
      measureWaveform(trackId);
    }
    if (wants.details) {
      void readAudioDetails(trackId);
    }
    if (wants.color) {
      void coverColor(trackId).catch(() => null);
    }
  }
}
