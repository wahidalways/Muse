// Test songs for Expo Go only (see findMusic in MuseApp.tsx); real builds never
// list them. Bundled .wav files resolve to a resource name in an APK, which the
// player cannot open, so keep them out of the library on device builds.
// Recreate the files with: node scripts/make-demo-audio.js assets/demo
// MuseApp.tsx requires this only when __DEV__, so release builds (the APK)
// leave this file and assets/demo/ out on their own.
import { Asset } from 'expo-asset';
import type { MusicFolder, MusicTrack } from '../types';
import type { CoverColor } from '../../modules/muse-audio-metadata';

const GOLDEN = require('../../assets/demo/cover-golden-hour.png');
const NIGHT = require('../../assets/demo/cover-night-drive.png');
const FIELD = require('../../assets/demo/cover-field-notes.png');
const BLUE = require('../../assets/demo/cover-blue-rooms.png');
const TONES = require('../../assets/demo/cover-test-tones.png');

/**
 * Each cover's colours, as the native reader would measure them (same method,
 * worked out once on a PC): Expo Go has no native reader, and without these the
 * cover colour features (Sleeve's editions, the colour wash, Match cover art)
 * could not be tried there.
 */
const COVER_COLORS = new Map<number, CoverColor>([
  [TONES, { hue: 262.9, colorfulness: 0.24, saturation: 0.386, lightness: 0.594, secondHue: 34.7 }],
  [GOLDEN, { hue: 12.3, colorfulness: 0.487, saturation: 0.619, lightness: 0.83 }],
  [NIGHT, { hue: 309.7, colorfulness: 0.387, saturation: 0.754, lightness: 0.535, secondHue: 193.2 }],
  [FIELD, { hue: 67.0, colorfulness: 0.226, saturation: 0.349, lightness: 0.695 }],
  [BLUE, { hue: 216.5, colorfulness: 0.33, saturation: 0.631, lightness: 0.584 }],
]);

type Demo = {
  file: number;
  title: string;
  artist: string;
  album: string;
  year: number;
  trackNumber: number;
  genre: string;
  duration: number;
  /** Cover image. Every test song has one. */
  art: number;
  /** Days before now it was "added", so date sorts have something to order. */
  addedDaysAgo: number;
};

const DAY = 86400;
const NOW = Math.floor(Date.now() / 1000);

const DEMOS: Demo[] = [
  { file: require('../../assets/demo/demo-1.wav'), title: 'Morning Light', artist: 'Muse Demo', album: 'Test Tones', year: 2026, trackNumber: 1, genre: 'Demo', duration: 15, art: TONES, addedDaysAgo: 1 },
  { file: require('../../assets/demo/demo-2.wav'), title: 'Quiet Streets', artist: 'Muse Demo', album: 'Test Tones', year: 2026, trackNumber: 2, genre: 'Demo', duration: 15, art: TONES, addedDaysAgo: 1 },
  { file: require('../../assets/demo/demo-3.wav'), title: 'Paper Boats', artist: 'Muse Demo', album: 'Test Tones', year: 2026, trackNumber: 3, genre: 'Demo', duration: 15, art: TONES, addedDaysAgo: 1 },
  { file: require('../../assets/demo/demo-4.wav'), title: 'Neon River', artist: 'Muse Demo', album: 'Test Tones', year: 2026, trackNumber: 4, genre: 'Demo', duration: 15, art: TONES, addedDaysAgo: 1 },
  { file: require('../../assets/demo/demo-5.wav'), title: 'Slow Clouds', artist: 'Muse Demo', album: 'Test Tones', year: 2026, trackNumber: 5, genre: 'Demo', duration: 15, art: TONES, addedDaysAgo: 1 },
  { file: require('../../assets/demo/demo-6.wav'), title: 'Sunlit Avenue', artist: 'Lumen Coast', album: 'Golden Hour', year: 2024, trackNumber: 1, genre: 'Pop', duration: 24, art: GOLDEN, addedDaysAgo: 3 },
  { file: require('../../assets/demo/demo-7.wav'), title: 'Saltwater Hearts', artist: 'Lumen Coast', album: 'Golden Hour', year: 2024, trackNumber: 2, genre: 'Pop', duration: 31, art: GOLDEN, addedDaysAgo: 3 },
  { file: require('../../assets/demo/demo-8.wav'), title: 'Last Ferry Home', artist: 'Lumen Coast', album: 'Golden Hour', year: 2024, trackNumber: 3, genre: 'Pop', duration: 19, art: GOLDEN, addedDaysAgo: 3 },
  // Leading number and accent: checks natural and accent-aware sorting.
  { file: require('../../assets/demo/demo-9.wav'), title: '2 AM Interstate', artist: 'Velvet Static', album: 'Night Drive', year: 2023, trackNumber: 1, genre: 'Synthwave', duration: 36, art: NIGHT, addedDaysAgo: 12 },
  // Long title: checks one-line titles (sideways scroll, "…" on small keys and rows).
  { file: require('../../assets/demo/demo-10.wav'), title: 'Chrome Reflections on the Endless Coastal Highway (Extended Night Mix)', artist: 'Velvet Static', album: 'Night Drive', year: 2023, trackNumber: 2, genre: 'Synthwave', duration: 28, art: NIGHT, addedDaysAgo: 12 },
  { file: require('../../assets/demo/demo-11.wav'), title: 'Afterglow Exit', artist: 'Velvet Static', album: 'Night Drive', year: 2023, trackNumber: 3, genre: 'Synthwave', duration: 22, art: NIGHT, addedDaysAgo: 12 },
  // Ada Rowe has two albums: checks the artist collage and "N albums".
  { file: require('../../assets/demo/demo-12.wav'), title: 'Wildflower Map', artist: 'Ada Rowe', album: 'Field Notes', year: 2021, trackNumber: 1, genre: 'Folk', duration: 33, art: FIELD, addedDaysAgo: 40 },
  { file: require('../../assets/demo/demo-13.wav'), title: 'Café Lumière', artist: 'Ada Rowe', album: 'Field Notes', year: 2021, trackNumber: 2, genre: 'Folk', duration: 26, art: FIELD, addedDaysAgo: 40 },
  { file: require('../../assets/demo/demo-14.wav'), title: 'Blue Rooms', artist: 'Ada Rowe', album: 'Blue Rooms', year: 2025, trackNumber: 1, genre: 'Jazz', duration: 21, art: BLUE, addedDaysAgo: 90 },
  { file: require('../../assets/demo/demo-15.wav'), title: 'Late Train to Lisbon', artist: 'Ada Rowe', album: 'Blue Rooms', year: 2025, trackNumber: 2, genre: 'Jazz', duration: 38, art: BLUE, addedDaysAgo: 90 },
];

export const DEMO_FOLDER: MusicFolder = { id: 'demo', title: 'Demo', trackCount: DEMOS.length };

export const DEMO_TRACKS: MusicTrack[] = DEMOS.map((demo, index) => ({
  // Not all digits, so canDeleteTrack treats them as sample songs.
  id: `demo-${index + 1}`,
  title: demo.title,
  folderId: DEMO_FOLDER.id,
  folderTitle: DEMO_FOLDER.title,
  artist: demo.artist,
  album: demo.album,
  albumArtist: demo.artist,
  year: demo.year,
  trackNumber: demo.trackNumber,
  genre: demo.genre,
  filename: `demo-${index + 1}.wav`,
  path: `Demo/demo-${index + 1}.wav`,
  uri: Asset.fromModule(demo.file).uri,
  albumArtUri: Asset.fromModule(demo.art).uri,
  dateAdded: NOW - demo.addedDaysAgo * DAY - index * 60,
  dateModified: NOW - demo.addedDaysAgo * DAY - index * 60,
  duration: demo.duration,
}));

/**
 * Each song's 60-bar waveform, one hex byte a bar, measured as Waveform.kt does (a
 * 150 ms window's RMS per bar, square root of its share of the loudest), worked out
 * once on a PC: Expo Go has no native reader, and the Lens would ride a plain line.
 */
const WAVES = [
  '7ed8fdfffefcfdfffefcfdfffefcfdfffefcfdfffefcfdfffefcfdfffefcfdfffefcfdfffefcfdfffefcfdfffefcfdfffefcfdfffefcf3dec4a5804e',
  '6cd4fcf3cccddafefbf3c9cfd9fefbf4cbcddcfdfbf2c9ced9fffbf5c9cddafdfcf3ccccdbfdfbf4c9cfd9fdfbf3caccddfdfcf3c9cdd1dfbf9b653e',
  '6ddcc4cdfff0c8ddfac6cefdf1c8dbfcc5cdfff1c7ddfbc6cefdf2c8dafcc6ccfef2c7ddfbc5cefef1c8dbfcc6cbfff2c6ddfbc4cdfee5ada9a2643e',
  '6cd7c6ffc2cdfbc3deefc6ffc2cdfbc3deefc6ffc2cdfbc3def0c6ffc2cdfbc3deefc6ffc2cdfbc3deefc6ffc2cdfbc3deefc6ffc2cdf0a9ab976351',
  '7edafcfefcfcfefcfffcfcfefcfffcfcfefcfefcfbfffbfefcfcfefcfefcfbfefcfdfdfcfefcfdfdfcfefcfdfdfcfffcfdfdfcfffcfdf3dbc4a4804e',
  '83ffebd2fdebd1fceecefdeecdffebcdfeebd2fdebd1fceecefdeecdffebcdffebd2fdebd1fceecefdeecdffebcdffebd2fdebd1fceecefde8a89f5b',
  '90fec4fcc8fdcafbc8f9cef6d1f1d4eadcdde5c3f0c7fec7fcc5fdc9fccbf8ccf6d1f2d6e9dcdee5c6efc4ffc7fec8fcc8fccbfbccf5d2f2d6d69e59',
  '75f2f5c0c7d5feefc4c8dffde7c4c8e7fadbc3cef3f8c3c4d3fdf6c0c7d7fff0c3c9ddfde7c4c9e8fcdbc4cdf2f6c3c3d3fef6c3c6d8fee7a5927e54',
  'c2d3f9e6eefed4f9e5eefed4f9e5edffd5f9e5ecffd5fae5ecffd6fbe4ebfed6fbe4ebfed6fbe4eafdd6fce4eafdd6fde7ebfcd5fce7eafcd5fbb765',
  '9be9f2d7fad1fdcdfed8e9f2d9fbd0fdcdffd8eaf0d9fad0feccffd8eaf3d9facffeccffd9e9f2d7fad1fdcdfed8e9f2d9fbd0fdcdffd8eaf0c0a954',
  '7bc8c8c9c9c8d3e4edf3f7f8fdfefff6eae0d8d2cecccbcbc8c6c5d4e4eef4f9fcfdfdfdf7eadfd8d4d1cecac7c6c6c5d3e5eff5f9fafbfdecc39153',
  '92fbccc0fdc4eedec4fbcdc1fec4eeddc3fbcec2fdc4eeddc2fbcec3fec4eddcc1f9cec4ffc6edddc1facdc3ffc7f0ddc1faccc2ffc7efddc2ee9853',
  'abd5f6fceed9fefbdfdefdfbd3e6fff5d4f5feedd6fffcdddffef9d0e8fef4d5f6fdedd9fffbdfdffdf8d3e7fdf6d5f4feeed7fefcdfddfff9b19b62',
  '79c8f4fcffdacecaf3fcfedbcecbf3fcfedbcecaf4fcfedacecaf4fbfedbcecbf4fcfedacecaf4fcfedacecaf3fcfedbcecaf4fcfedacecadbc0994e',
  'c7c4cce0fff5c3cad9fdf8d1c7d3f7f9e5c5d0ebfbeec6cbe1fdf5c7c7dafef7d5c6d4f8f9e6c8cdebfceec7c9e1fef3c7c9d9fef7d4c9cff7fab35d',
];

/** A demo song's waveform with `bars` bars, by track id (null for any other song or count). */
export function demoWaveform(trackId: string, bars: number): number[] | null {
  const hex = trackId.startsWith('demo-') ? WAVES[Number(trackId.slice(5)) - 1] : undefined;
  if (!hex || hex.length !== bars * 2) {
    return null;
  }
  return Array.from({ length: bars }, (_, index) => parseInt(hex.slice(index * 2, index * 2 + 2), 16) / 255);
}

/**
 * The same songs played from files on the phone. In Expo Go a bundled sound
 * is streamed from the dev server over Wi-Fi on every play, which no real
 * build does; downloading once (cached after) keeps tap-to-play timing honest.
 */
/** A demo song's cover colour, by track id (null for any other song). */
export function demoCoverColor(trackId: string): CoverColor | null {
  const index = trackId.startsWith('demo-') ? Number(trackId.slice(5)) - 1 : -1;
  return COVER_COLORS.get(DEMOS[index]?.art ?? -1) ?? null;
}

export async function loadLocalDemoTracks(): Promise<MusicTrack[]> {
  const assets = await Promise.all(
    DEMOS.map((demo) => Asset.fromModule(demo.file).downloadAsync().catch(() => null)),
  );
  return DEMO_TRACKS.map((track, index) => ({ ...track, uri: assets[index]?.localUri ?? track.uri }));
}
