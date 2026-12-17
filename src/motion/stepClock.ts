/** 20 steps a second. */
export const PLAY_STEP_MS = 50;

/**
 * Wall-clock ms from `nowMs` to the next mark of the 50 ms grid, in (0, 50]. React Native fires timers on frames,
 * so a plain 50 ms interval waited 7 frames at 120 Hz: 17 steps a second, every sixth a double. A timeout re-armed
 * onto the next mark keeps 20 single steps a second at any refresh rate.
 */
export function msToNextStep(nowMs: number): number {
  return PLAY_STEP_MS - (nowMs % PLAY_STEP_MS);
}
