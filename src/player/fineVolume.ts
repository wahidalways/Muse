/**
 * The volume slider's 1-100 on a phone with fewer steps (often 15 to 30): the phone goes to the step at or just
 * above the level, and Muse turns its own output down the rest of the way. Pure, so fineVolume.check.mjs runs it in Node.
 */

/**
 * Android's default media volume curve (AOSP default_volume_tables.xml, DEFAULT_MEDIA_VOLUME_CURVE): dB at 1%,
 * 20%, 60% and 100% of the range. Phones tune their own, but between two neighbouring steps this is close enough.
 */
const CURVE: [number, number][] = [
  [1, -58],
  [20, -40],
  [60, -17],
  [100, 0],
];

/** The curve's loudness at `percent` (0 to 100), in dB. */
export function curveDb(percent: number): number {
  const at = Math.min(100, Math.max(CURVE[0][0], percent));
  for (let index = 1; index < CURVE.length; index += 1) {
    const [x1, y1] = CURVE[index];
    if (at <= x1) {
      const [x0, y0] = CURVE[index - 1];
      return y0 + ((at - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return 0;
}

/** The phone step for `percent` (0 to 100): the one at or just above it, so Muse only ever turns down. */
export function phoneStep(percent: number, steps: number): number {
  // The small slack keeps 40% on 15 steps at step 6, not 7, despite floating point.
  return Math.min(steps, Math.max(0, Math.ceil((percent / 100) * steps - 1e-6)));
}

/** Muse's own gain (0 to 1, linear) that brings the phone's `step` down to `percent`. */
export function fineGain(percent: number, step: number, steps: number): number {
  if (percent <= 0 || step <= 0) {
    return 1;
  }
  return Math.min(1, 10 ** ((curveDb(percent) - curveDb((step / steps) * 100)) / 20));
}
