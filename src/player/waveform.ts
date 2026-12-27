import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { getSavedWaveform, getWaveform } from '../../modules/muse-audio-metadata';
import type { MusicTrack } from '../types';
import { STEP_MS, whenLeftAlone } from '../utils/useBuiltInSteps';

// Expo Go only (see demoTracks): the demo songs' measured waveforms. A release build folds `__DEV__` to false
// and drops this require (an import could not be dropped).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const demo: typeof import('../library/demoTracks') | null = __DEV__ ? require('../library/demoTracks') : null;

/** How many bars a waveform has, whatever the song's length: hairlines, about 3 dp apart on a phone. */
export const WAVEFORM_BARS = 120;

/** Songs whose waveform stays in memory; the oldest goes first. A failed read is not kept: the next look tries again. */
const MEMORY_SIZE = 50;
const remembered = new Map<string, number[]>();

function remember(trackId: string, bars: number[]) {
  remembered.delete(trackId);
  remembered.set(trackId, bars);
  if (remembered.size > MEMORY_SIZE) {
    const oldest = remembered.keys().next().value;
    if (oldest !== undefined) {
      remembered.delete(oldest);
    }
  }
}

function measure(trackId: string, ahead = false): Promise<number[] | null> {
  return getWaveform(trackId, WAVEFORM_BARS, ahead).then((measured) => {
    const bars = measured ?? demo?.demoWaveform(trackId, WAVEFORM_BARS) ?? null;
    if (bars) {
      remember(trackId, bars);
    }
    return bars;
  });
}

/**
 * A song asked for this soon after another is part of a run of quick skips: unless its waveform is saved, it waits
 * SETTLE_MS, so only the one the run stops on is measured.
 */
const BURST_MS = 600;
const SETTLE_MS = 250;
let asked = { trackId: '', at: 0, waits: false };

/** Whether to wait before measuring this song; every caller showing the same song gets the same answer. */
function waitsBeforeMeasuring(trackId: string) {
  if (trackId !== asked.trackId) {
    const now = Date.now();
    asked = { trackId, at: now, waits: now - asked.at < BURST_MS };
  }
  return asked.waits;
}

/**
 * Measures a song ahead of a skip (the songs either side), so its waveform is ready on the skip's first frame.
 * They have a native thread of their own, so the song playing never waits for them.
 */
export function measureWaveform(trackId: string) {
  if (!remembered.has(trackId) && AppState.currentState === 'active') {
    void measure(trackId, true);
  }
}

/** Muse is behind another app: look again this much later, rather than work the phone unseen. */
const AWAY_MS = 5000;

/** Measures every song not measured yet, one at a time while Muse is open and the screen is left alone. Returns the stop. */
export function measureAllAhead(tracks: MusicTrack[], onStep: (done: number, total: number) => void, onDone: () => void): () => void {
  let isStopped = false;
  let cancel = () => {};
  const todo = tracks.map((track) => track.id);
  const total = todo.length;
  // A few new songs are measured without a word.
  let measured = 0;
  const next = async () => {
    if (AppState.currentState !== 'active') {
      cancel = whenLeftAlone(() => void next(), AWAY_MS);
      return;
    }
    // Those measured before cost a few ms each: a handful between two looks at the screen.
    for (let looked = 0; looked < 5; looked += 1) {
      const trackId = todo.shift();
      if (trackId === undefined || isStopped) {
        if (!isStopped) {
          onDone();
        }
        return;
      }
      const isNew = (await getSavedWaveform(trackId, WAVEFORM_BARS)) === null;
      if (isNew) {
        // Not kept in memory: a whole library would push out the songs around the one playing.
        measured += (await getWaveform(trackId, WAVEFORM_BARS, true)) === null ? 0 : 1;
      }
      if (measured > 10 && !isStopped) {
        onStep(total - todo.length, total);
      }
      if (isNew) {
        break;
      }
    }
    if (!isStopped) {
      cancel = whenLeftAlone(() => void next(), STEP_MS);
    }
  };
  cancel = whenLeftAlone(() => void next(), STEP_MS);
  return () => {
    isStopped = true;
    cancel();
  };
}

/**
 * The song's loudness over time, WAVEFORM_BARS values from 0 to 1, measured
 * once per song by Muse's decoder and cached on the phone. Undefined until it is
 * ready (or when `enabled` is false and it was not measured yet); null when it cannot
 * be read (Expo Go, bar the demo songs; a file that will not decode). Callers draw a plain
 * line for either. One measured before shows even while not enabled.
 */
export function useWaveform(track: MusicTrack, enabled: boolean): number[] | null | undefined {
  const trackId = track.id;
  const [loaded, setLoaded] = useState<{ trackId: string; bars: number[] | null } | null>(null);

  useEffect(() => {
    if (!enabled || remembered.has(trackId)) {
      return;
    }
    let isActive = true;
    const show = (bars: number[] | null) => {
      if (isActive) {
        setLoaded({ trackId, bars });
      }
    };
    const measureNow = () => void measure(trackId).then(show);
    // Not with the screen off (the open player stays "open" there): songs that change unseen are measured on return.
    if (AppState.currentState === 'active') {
      const waits = waitsBeforeMeasuring(trackId);
      let waiting: ReturnType<typeof setTimeout> | undefined;
      // Measured before: shown at once, in a run of skips too.
      void getSavedWaveform(trackId, WAVEFORM_BARS).then((saved) => {
        if (saved) {
          remember(trackId, saved);
          show(saved);
        } else if (isActive && waits) {
          waiting = setTimeout(measureNow, SETTLE_MS);
        } else if (isActive) {
          measureNow();
        }
      });
      return () => {
        isActive = false;
        clearTimeout(waiting);
      };
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        subscription.remove();
        measureNow();
      }
    });
    return () => {
      isActive = false;
      subscription.remove();
    };
  }, [enabled, trackId]);

  if (remembered.has(trackId)) {
    return remembered.get(trackId) ?? null;
  }
  if (!enabled) {
    return undefined;
  }
  return loaded?.trackId === trackId ? loaded.bars : undefined;
}
