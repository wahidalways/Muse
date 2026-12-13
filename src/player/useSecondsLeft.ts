import { useContext, useEffect, useState } from 'react';
import { PageVisible } from '../components/TabLayer';

function secondsUntil(endsAt: number | null): number {
  return endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
}

/**
 * A once-a-second countdown to `endsAt`, kept inside the component that shows
 * it so the rest of the app does not re-render every second. Display only:
 * the playback controller decides when the timer actually ends.
 */
export function useSecondsLeft(endsAt: number | null): number {
  const [, setTick] = useState(0);
  // The closed player keeps its countdown mounted: it ticks only in sight, and reads the time afresh when shown.
  const visible = useContext(PageVisible);

  useEffect(() => {
    if (endsAt === null || !visible) {
      return;
    }
    const intervalId = setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => clearInterval(intervalId);
  }, [endsAt, visible]);

  return secondsUntil(endsAt);
}
