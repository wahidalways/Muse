import { useEffect, useMemo, useState } from 'react';

/** Rows per step, and the time between steps. */
const STEP_ROWS = 3;
const STEP_MS = 48;
/** A first screen and the bit FlashList builds past it; the rest of the list costs no views. */
const FIRST_ROWS = 24;

/**
 * The rows a list gets while it is built ahead, hidden: a few more every step, so no single frame carries a
 * whole screen of rows (Up Next at once was one 65 ms frame). Shown before that is done, it gets them all at once.
 */
export function useBuiltInSteps<T>(rows: T[], shown: boolean): T[] {
  const [built, setBuilt] = useState(shown ? Infinity : STEP_ROWS);
  if (shown && built !== Infinity) {
    setBuilt(Infinity);
  }
  useEffect(() => {
    if (built === Infinity) {
      return;
    }
    const timer = setTimeout(() => setBuilt(built < FIRST_ROWS ? built + STEP_ROWS : Infinity), STEP_MS);
    return () => clearTimeout(timer);
  }, [built]);
  return useMemo(() => (built < rows.length ? rows.slice(0, built) : rows), [built, rows]);
}
