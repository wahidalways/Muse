import AsyncStorage from '@react-native-async-storage/async-storage';
import { setPerfFlag } from '../../modules/muse-audio-metadata/views';
import { parsePerfLink, type Round2Fix } from './perfLink';

export { parsePerfLink, type Round2Fix };

/**
 * Hidden switches for the round-two measurement build (artifacts/performance/06-07): `muse://perf?off=B` saves which
 * fixes are off, and they apply at the next cold start, so a fix never changes mid-run. Not under `@muse/`, so a
 * backup never carries them.
 */
const KEY = '@muse-perf/round2/v1';

let off: ReadonlySet<Round2Fix> = new Set();

/**
 * Whether a round-two fix is on: always, since 2.0.1 (MuseApp no longer takes the perf link, and a switch saved by a
 * test build is ignored). shortcut: the switch code here and in perfLink stays until the full release removes it.
 */
export function fixOn(_fix: Round2Fix): boolean {
  return true;
}

async function load() {
  try {
    const saved = await AsyncStorage.getItem(KEY);
    off = new Set(saved ? (parsePerfLink(`muse://perf?off=${saved}`) ?? []) : []);
  } catch {
    off = new Set();
  }
  // The native parts (blur patch, hide view) read these.
  setPerfFlag('B', fixOn('B'));
  setPerfFlag('C', fixOn('C'));
}

/** Started on import; the launch restore waits for it so the app screen mounts with the right switches. */
export const round2Ready: Promise<void> = load();

/** Saves a perf link's switches for the next launch. False when the link isn't a perf link. */
export async function savePerfLink(url: string): Promise<boolean> {
  const fixes = parsePerfLink(url);
  if (fixes === null) {
    return false;
  }
  await AsyncStorage.setItem(KEY, fixes.join(','));
  return true;
}
