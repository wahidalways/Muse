import { Directory, Paths } from 'expo-file-system';
import { clearArtworkMemory } from '../components/AlbumArtwork';

// Muse's cache folder, the one Android's App info counts: covers made from
// songs (muse-artwork), waveforms, the last update's APK and what the
// libraries keep. All of it is made again when needed. Covers people picked
// live in documents (song-covers), so no clear here reaches them.

export function cacheBytes(): number {
  try {
    return new Directory(Paths.cache).size ?? 0;
  } catch {
    return 0;
  }
}

/** Deletes everything in the cache. Keeps going past a folder that will not go, then throws for it. */
export function clearCache(): void {
  let failed: unknown = null;
  for (const entry of new Directory(Paths.cache).list()) {
    try {
      entry.delete();
    } catch (error) {
      failed ??= error;
    }
  }
  clearArtworkMemory();
  if (failed) {
    throw failed;
  }
}
