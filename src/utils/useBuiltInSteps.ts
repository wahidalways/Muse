import { useEffect, useMemo, useState } from 'react';

/** Rows per step (three took 22 to 34 ms on a phone), and the pause between steps that leaves frames for what is on screen. */
const STEP_ROWS = 1;
export const STEP_MS = 32;
/** A first screen and the bit FlashList builds past it; the rest of the list costs no views. */
const FIRST_ROWS = 24;
/** Hidden pages are built only this long after the last touch or scroll: built mid-scroll they drop its frames (a first swipe lost 36). */
const TOUCH_QUIET_MS = 1500;

let lastTouchAt = -TOUCH_QUIET_MS;
/** The screen is being touched, or still coasts. */
export function noteTouch(): void {
  lastTouchAt = performance.now();
}

/** Runs `step` after `ms`, or once the screen has been left alone for a moment. Returns the cancel. */
export function whenLeftAlone(step: () => void, ms: number): () => void {
  const check = () => {
    const wait = lastTouchAt + TOUCH_QUIET_MS - performance.now();
    if (wait > 0) {
      timer = setTimeout(check, wait);
    } else {
      step();
    }
  };
  let timer = setTimeout(check, ms);
  return () => clearTimeout(timer);
}

/**
 * The rows a list gets while it is built ahead, hidden: one more every step, so no single frame carries a
 * whole screen of rows (Up Next at once was one 65 ms frame). Shown before that is done, it gets them all at once.
 * `leftAlone`: the steps also wait while the screen is touched. Not for Up Next: the tap that opens the player would hold it back.
 */
export function useBuiltInSteps<T>(rows: T[], shown: boolean, leftAlone = false): T[] {
  const [built, setBuilt] = useState(shown ? Infinity : STEP_ROWS);
  if (shown && built !== Infinity) {
    setBuilt(Infinity);
  }
  useEffect(() => {
    if (built === Infinity) {
      return;
    }
    const step = () => setBuilt(built < FIRST_ROWS ? built + STEP_ROWS : Infinity);
    if (leftAlone) {
      return whenLeftAlone(step, STEP_MS);
    }
    const timer = setTimeout(step, STEP_MS);
    return () => clearTimeout(timer);
  }, [built, leftAlone]);
  return useMemo(() => (built < rows.length ? rows.slice(0, built) : rows), [built, rows]);
}
