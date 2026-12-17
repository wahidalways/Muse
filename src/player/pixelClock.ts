/**
 * The mini player's line only changes when it moves a whole screen pixel: these say where it is and when it
 * next moves, so a JS timer can wake for each pixel instead of the UI thread checking every frame
 * (artifacts/performance/06, fix A). A 4-minute song wakes about 4 times a second; a 3-hour story every 5 s.
 */

/** The longest the timer sleeps: a later report re-plans anyway, and a seek elsewhere shows within this. */
const MAX_WAIT_MS = 5000;
/** The shortest: a short clip on a wide line skips pixels rather than waking every frame. */
const MIN_WAIT_MS = 50;

const ratioAt = (timeSec: number, durationSec: number) =>
  durationSec > 0 ? Math.min(1, Math.max(0, timeSec / durationSec)) : 0;

/** The fill's offset from the track's end, in dp, rounded to whole screen pixels (as useFillStyle). */
export function pixelOffset(timeSec: number, durationSec: number, widthDp: number, pixelRatio: number): number {
  return Math.round((ratioAt(timeSec, durationSec) - 1) * widthDp * pixelRatio) / pixelRatio;
}

/** Wall-clock ms until `pixelOffset` changes, between 50 and 5000; Infinity when the line can't move. */
export function msToNextPixel(timeSec: number, durationSec: number, speed: number, widthDp: number, pixelRatio: number): number {
  if (durationSec <= 0 || speed <= 0) {
    return Infinity;
  }
  const pixels = widthDp * pixelRatio;
  if (pixels <= 0) {
    return MAX_WAIT_MS;
  }
  const at = (ratioAt(timeSec, durationSec) - 1) * pixels;
  // Math.round moves on at the next half pixel.
  const flip = Math.round(at) + 0.5;
  const wait = (((flip - at) / pixels) * durationSec * 1000) / speed;
  // A millisecond past the flip, so a wake never lands a hair short of it.
  return Math.min(MAX_WAIT_MS, Math.max(MIN_WAIT_MS, Math.ceil(wait) + 1));
}
