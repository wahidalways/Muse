import { useEffect } from 'react';
import { AppState } from 'react-native';
import { makeMutable, useAnimatedReaction, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { fixOn } from '../perf/round2';
import { PLAY_STEP_MS, msToNextStep } from './stepClock';

export { PLAY_STEP_MS };

/**
 * True while the app steps back or forward (the full player or a sheet on its way; MuseApp sets it). The
 * receding app is one picture then, and any step redrew all of it mid-flight: the steps wait those ~0.5 s.
 */
export const playStepsHeld = makeMutable(false);

/**
 * A step count on one grid of time, shared by everything that moves while music plays: the playing bars and
 * the On repeat record. Under the glass any change redraws the whole screen, and parts stepping on their own
 * beats added their redraws up (Home while playing, Expo Go: 84-133 frames a second). On one grid they all
 * move on the same frames, 20 a second at most. Counts only while `running`.
 *
 * The grid comes from one JS timer that runs only while something is moving and Muse is on screen: the UI
 * thread does nothing between steps (artifacts/performance/06, fix A). The test build can switch fix A off,
 * back to a frame callback that checks the time every frame.
 */
export function usePlayStep(running: boolean): SharedValue<number> {
  // Both, always (hook rules); fixOn is fixed for the process, so one of them never runs.
  const frames = usePlayStepFrames(running && !fixOn('A'));
  const timer = usePlayStepTimer(running && fixOn('A'));
  return fixOn('A') ? timer : frames;
}

/**
 * Before fix A: the grid from a frame callback, every vsync. `onStep` (a worklet) runs at each step, before the
 * frame's styles: a value it sets is drawn in that same frame, where one set by a reaction would wait for the next.
 */
export function usePlayStepFrames(running: boolean, onStep?: () => void): SharedValue<number> {
  const step = useSharedValue(0);
  const clock = useFrameCallback(({ timestamp }) => {
    if (playStepsHeld.get()) {
      return;
    }
    const now = Math.floor(timestamp / PLAY_STEP_MS);
    if (now !== step.get()) {
      step.set(now);
      onStep?.();
    }
  }, running);
  useEffect(() => {
    clock.setActive(running);
  }, [clock, running]);
  return step;
}

/** The step every running timer user follows; set from JS once a step. */
const sharedStep = makeMutable(0);
let runners = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let onScreen = AppState.currentState === 'active';

/** Steps, then waits for the next mark of the grid (stepClock: a plain 50 ms interval gave 17 uneven steps a second). */
const tick = () => {
  const now = Date.now();
  sharedStep.set(Math.floor(now / PLAY_STEP_MS));
  timer = setTimeout(tick, msToNextStep(now));
};

/** Runs the one timer while something moves and Muse is on screen; stops it otherwise. */
function syncTimer() {
  const wanted = runners > 0 && onScreen;
  if (wanted && timer === undefined) {
    tick();
  } else if (!wanted && timer !== undefined) {
    clearTimeout(timer);
    timer = undefined;
  }
}

AppState.addEventListener('change', (state) => {
  onScreen = state === 'active';
  syncTimer();
});

function usePlayStepTimer(running: boolean): SharedValue<number> {
  // Each user's own copy, so a held step (playStepsHeld) waits; all copy on the same frame, so they move together.
  const shown = useSharedValue(0);
  useEffect(() => {
    if (!running) {
      return;
    }
    runners += 1;
    syncTimer();
    return () => {
      runners -= 1;
      syncTimer();
    };
  }, [running]);
  useAnimatedReaction(
    () => sharedStep.get(),
    (now) => {
      if (running && !playStepsHeld.get() && now !== shown.get()) {
        shown.set(now);
      }
    },
    [running],
  );
  return shown;
}
