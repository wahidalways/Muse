/** Which tracks go on where they stopped. No runtime imports, so scripts/check-stats.mjs can test it. */
export type ContinueTracks = 'long' | 'all' | 'never';

/** A long track, in seconds: stories, podcasts, mixes. */
export const LONG_TRACK_SECONDS = 600;
/** Stopped this early, a track may as well start again. */
const TOO_EARLY_SECONDS = 10;

function isAllowed(duration: number, mode: ContinueTracks): boolean {
  return mode === 'all' || (mode === 'long' && duration >= LONG_TRACK_SECONDS);
}

/** The spot worth keeping when a track is left, or null: barely begun, as good as finished, or not a track that continues. */
export function spotToKeep(position: number, duration: number, mode: ContinueTracks): number | null {
  const isNearEnd = duration - position < Math.min(60, duration * 0.05);
  return isAllowed(duration, mode) && position >= TOO_EARLY_SECONDS && !isNearEnd ? Math.floor(position) : null;
}

/** Where a track starts: its kept spot, or 0. A length the library doesn't know (0) was known when the spot was kept. */
export function startSpot(kept: number | undefined, duration: number, mode: ContinueTracks): number {
  if (kept === undefined || mode === 'never') {
    return 0;
  }
  return duration > 0 ? spotToKeep(kept, duration, mode) ?? 0 : kept;
}
