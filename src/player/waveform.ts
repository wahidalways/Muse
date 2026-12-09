import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { getWaveform } from '../../modules/muse-audio-metadata';
import type { MusicTrack } from '../types';

// Expo Go only (see demoTracks): the demo songs' measured waveforms. A release build folds `__DEV__` to false
// and drops this require (an import could not be dropped).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const demo: typeof import('../library/demoTracks') | null = __DEV__ ? require('../library/demoTracks') : null;

/** How many bars a waveform has, whatever the song's length: hairlines, about 3 dp apart on a phone. */
export const WAVEFORM_BARS = 120;

/** Songs whose waveform (or "none") stays in memory; the oldest goes first. */
const MEMORY_SIZE = 50;
const remembered = new Map<string, number[] | null>();

function remember(trackId: string, bars: number[] | null) {
  remembered.delete(trackId);
  remembered.set(trackId, bars);
  if (remembered.size > MEMORY_SIZE) {
    const oldest = remembered.keys().next().value;
    if (oldest !== undefined) {
      remembered.delete(oldest);
    }
  }
}

function measure(trackId: string): Promise<number[] | null> {
  return getWaveform(trackId, WAVEFORM_BARS).then((measured) => {
    const bars = measured ?? demo?.demoWaveform(trackId, WAVEFORM_BARS) ?? null;
    remember(trackId, bars);
    return bars;
  });
}

/** A song asked for this soon after another is part of a run of quick skips: it waits SETTLE_MS, so only the one the run stops on is measured. */
const BURST_MS = 600;
const SETTLE_MS = 400;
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
 * Muse's one waveform thread takes them after the song playing, which was asked first.
 */
export function measureWaveform(trackId: string) {
  if (!remembered.has(trackId) && AppState.currentState === 'active') {
    void measure(trackId);
  }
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
    const measureNow = () =>
      void measure(trackId).then((bars) => {
        if (isActive) {
          setLoaded({ trackId, bars });
        }
      });
    // Not with the screen off (the open player stays "open" there): songs that change unseen are measured on return.
    if (AppState.currentState === 'active') {
      const waiting = waitsBeforeMeasuring(trackId) ? setTimeout(measureNow, SETTLE_MS) : undefined;
      if (!waiting) {
        measureNow();
      }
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
