/** The round-two fixes a test build can switch off (artifacts/performance/06): A wake-ups, B redraw area, C closed player. */
export type Round2Fix = 'A' | 'B' | 'C';

const FIXES: readonly Round2Fix[] = ['A', 'B', 'C'];

/**
 * The fixes a `muse://perf?off=A,C` link turns off ([] = all on), or null when the link isn't one.
 * Expo Go hands the same path over as `exp://host:port/--/perf?off=…`.
 */
export function parsePerfLink(url: string): Round2Fix[] | null {
  const match = /^(?:muse:\/\/|exp:\/\/[^/]+\/--\/)perf\?off=([^&#]*)/i.exec(url);
  if (!match) {
    return null;
  }
  const asked = match[1].toUpperCase().split(',');
  return FIXES.filter((fix) => asked.includes(fix));
}
