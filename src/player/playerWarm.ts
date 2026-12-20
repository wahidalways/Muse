import { useSyncExternalStore } from 'react';

/**
 * Whether the closed player keeps its drawing (MuseHideView's `warm`). With fix C the closed player is left out
 * of drawing, which drops every recording inside it, and the first frame of an open recorded the whole player
 * again (41-50 ms). The mini player turns this on at the touch, so that recording happens before the open moves.
 * Off again when the touch ends without an open, and when the player starts to close.
 */
let warm = false;
const listeners = new Set<() => void>();

export function setPlayerWarm(next: boolean) {
  if (next === warm) {
    return;
  }
  warm = next;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const read = () => warm;

export function usePlayerWarm() {
  return useSyncExternalStore(subscribe, read);
}
