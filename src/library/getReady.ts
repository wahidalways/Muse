import { useSyncExternalStore } from 'react';

import { makeCoversAhead } from '../components/AlbumArtwork';
import { showToast } from '../components/Toast';
import { measureAllAhead } from '../player/waveform';
import type { MusicTrack } from '../types';

/** What Muse is making for the whole library, for the line under Library's title; null when all of it is there. */
export type GettingReady = { what: 'covers' | 'seek bars'; done: number; total: number };
let status: GettingReady | null = null;
const listeners = new Set<() => void>();
function report(next: GettingReady | null) {
  status = next;
  listeners.forEach((listener) => listener());
}
export function useGettingReady(): GettingReady | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
  );
}

/** Fewer than this (a few new songs) are made without a word. */
const WORTH_TELLING = 30;
let made = 0;

/**
 * After a scan: makes every song's list covers, then (`waveforms`) its seek bar shape, one at a time while the screen
 * is left alone, so none is still missing when it comes by. What was made before is skipped. Returns the stop.
 */
export function getLibraryReady(tracks: MusicTrack[], waveforms: boolean): () => void {
  const step = (what: GettingReady['what']) => (done: number, total: number) => {
    if (total >= WORTH_TELLING) {
      made = Math.max(made, total);
      // A render every few songs is enough to see it move.
      if (done % 5 === 0) {
        report({ what, done, total });
      }
    }
  };
  const finish = () => {
    report(null);
    if (made > 0) {
      made = 0;
      showToast('Your library is ready', { detail: waveforms ? 'Every cover and seek bar is made' : 'Every cover is made' });
    }
  };
  let stop = makeCoversAhead(tracks, step('covers'), () => {
    if (waveforms) {
      stop = measureAllAhead(tracks, step('seek bars'), finish);
    } else {
      finish();
    }
  });
  return () => {
    stop();
    report(null);
  };
}
