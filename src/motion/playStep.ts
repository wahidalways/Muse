import { useEffect } from 'react';
import { useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

/** 20 steps a second. */
export const PLAY_STEP_MS = 50;

/**
 * A step count on one grid of frame time, shared by everything that moves while music plays: the
 * playing bars, the On repeat record, the mini player's line. Under the glass any change redraws the
 * whole screen, and parts stepping on their own beats added their redraws up (Home while playing, Expo
 * Go: 84-133 frames a second). On one grid they all move on the same frames, 20 a second at most.
 * Counts only while `running`. `onStep` (a worklet) runs at each step, before the frame's styles: a value
 * it sets is drawn in that same frame, where one set by a reaction would wait for the next.
 */
export function usePlayStep(running: boolean, onStep?: () => void): SharedValue<number> {
  const step = useSharedValue(0);
  const clock = useFrameCallback(({ timestamp }) => {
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
