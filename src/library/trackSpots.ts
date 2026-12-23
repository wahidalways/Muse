import AsyncStorage from '@react-native-async-storage/async-storage';
import { getPreferences } from '../settings/preferences';
import { spotToKeep, startSpot } from './continueRules';
import { createSavedStore } from './savedStore';

/** The oldest spots go past this many. */
const MAX_SPOTS = 200;

/** Where each unfinished track was left, in seconds: oldest first, the last one left at the end. */
const store = createSavedStore<[string, number][]>(AsyncStorage, '@muse/track-spots/v1', [], (value) =>
  Array.isArray(value)
    ? value.filter(
        (item): item is [string, number] =>
          Array.isArray(item) && typeof item[0] === 'string' && typeof item[1] === 'number' && item[1] > 0,
      )
    : null,
);

/**
 * Reads the saved spots. Called as the player is made: files load on first use, and waiting for the first
 * song would start it from its beginning.
 */
export const loadTrackSpots = () => store.ready;

export function getStartSpot(trackId: string, duration: number): number {
  return startSpot(store.get().find(([id]) => id === trackId)?.[1], duration, getPreferences().continueTracks);
}

/** Keeps the spot, or forgets the track's old one when it is finished or was started over. */
export function keepSpot(trackId: string, position: number, duration: number) {
  if (duration <= 0) {
    return;
  }
  const spot = spotToKeep(position, duration, getPreferences().continueTracks);
  store.update((current) => {
    const known = current.find(([id]) => id === trackId);
    if ((known?.[1] ?? null) === spot) {
      return current;
    }
    const others = current.filter(([id]) => id !== trackId);
    return spot === null ? others : [...others, [trackId, spot] as [string, number]].slice(-MAX_SPOTS);
  });
}
