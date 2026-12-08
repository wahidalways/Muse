// Test songs for Expo Go only (see findMusic in MuseApp.tsx); real builds never
// list them. Bundled .wav files resolve to a resource name in an APK, which the
// player cannot open, so keep them out of the library on device builds.
// Recreate the files with: node scripts/make-demo-audio.js assets/demo
// MuseApp.tsx requires this only when __DEV__, so release builds (the APK)
// leave this file and assets/demo/ out on their own.
import { Asset } from 'expo-asset';
import type { MusicFolder, MusicTrack } from '../types';
import type { AudioDetails, CoverColor } from '../../modules/muse-audio-metadata';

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
 * Each song's 120-bar waveform, one hex byte a bar, measured as Waveform.kt does (a
 * 75 ms window's RMS per bar, in decibels between the song's quiet end and its loudest),
 * worked out once on a PC: Expo Go has no native reader, and the waveform would be a plain line.
 */
const WAVES = [
  '0f29acadfec0fdbefebeffc3fec0fdbefebeffc3fec0fdbefebeffc3fec0fdbefebeffc3fec0fdbefebeffc3fec0fdbefebeffc3fec0fdbefebeffc3fec0fdbefebeffc3fec0fdbefebeffc3fec0fdbefebeffc3fec0fdbefebeffc3fec0fdbefebeffc3fec0fdbefebeffc3f8aad585ae5b7d2a3a0f0f0f',
  '0f1eb29a9dc1a2ff9edeb69fdaa2f7a49bc7a0fba6e2af9bdea2f2aba1c29affa5dcb4a2db9bf6ac96c6a3fc9ee3b597dfa4f5a4a1c699fea7e0ada1de9af3ad9ec0a1fe9edfb79fd8a2f6a59bc5a1fca5e2b09adea2f1aca1c299fea5deb4a2dc9af5ab96c5a3fd9ee3b697d892d275617133730f100f0f',
  '0f1f55b59ddeb899f4aa9afea498df9f99ca9cdcb69bf3ac99fca39ae19f97c79cddb79bf4ab9affa499df9e99c89ddeb59af5ac9afea199e19f99c79bdeb79bf4a999ffa499e29d99ca9ddeb599f4ab9afea098e19f99c899ddb89bf5a998ffa49ae19c98ca9cddb797f4ac94ec80679e4c33430f0f0f0f',
  '0f2353e7a79bf3ad92dabd9e97ca9795e5a396fca398f4b195dbba9c9ace9890e3a49afda193f4b19bdab89798cf9c91e19f9bffa591f1b09cdcba9494cfa096e19b96ffa895f0ac9adcbd9690cc9f9ae39c91fdaa9af2ab94debe9c92ca9b99e59f91fca69bf2ac92d8bd9e92b97767a25232740f0f0f0f',
  '0f26a6aafabbfcbbfabefabbfac0f9bbfebbf9bffbbbfac0fabbfdbbf9bffabbf9c0f9bbfcbbf9c0f9bbfbc0f9bbfdbbfac0fabbfbc0f9bbffbbf9c0fbbbfac0fabbfdbbf9c0fabbf9c0f9bbfcbbf9c0f8bbfbbff9bbfcbbf9c0fbbbfabff9bbffbbf9c0f9bbfbbefabbfdbaf3aad383ab5a7926390f0f0f',
  '0f8375a5f867a8ff779af777a6fc6599fe7aa7f565a4ff7799f776a7fd6695ff7aa5f867a8ff779af777a6fc6599fe7aa7f565a4ff7799f776a7fd6695ff7aa5f867a8ff779af777a6fc6599fe7aa7f565a4ff7799f776a7fd6695ff7aa5f867a8ff779af777a6fc6599fe7aa7f565a4fc554f700f0f0f0f',
  '0fbb575788f3546192e35565b1c45968cd905574eb585c7ef84f5f91ea585ba4d15869bcb25370dc535b74ff565a88f0585f99e45165b2cc5966cc875b74eb575481f8565f8bec5562a4d55861beb2566fd7575879ff4f5d85f4585998e35965aec8516ccd8e5b68ed535c81f6575b90ee5256655a0f0f0f',
  '0f0fba8d72cf85cf8f73dd86ba9379e97ea19980f47c72a381fc7d74ac7cf7807ab377f28480b675ee8f7fbd75e59477c479e09473ce7fd29172d985c09473e786a29877f381719e80ff7f71a983f87f74b27ef4827ab978ec8680bf76e4907fc676dc9779cf78d39973d880c39672d05e603e0f440f0f0f',
  '0f53f5e882645df8eb937d70f8e481645df6eb907c76fae284645df5ea8d7974fae385645df2e6877375ffeb88645deee7867175fced87635cf5e884696efff78a695dfae783686dfdf7906a5df7e7836465fcf6976d60f2e7826463fbf3977463efe7836460f9f0937766f3e883655df5eb966018370f0f',
  '0f85c2607badf954678deac65774b0fc545f88edc55567acff595a7eefcd5a64a8fe655b78eed263639ffe6e6477e2d06c69a0fb6e6f7ce3c96f73a0f6657282e3c66b7aa6f85a708ae6c2607badf954678deac65774b0fc545f88edc55567acff595a7eefcd5a64a8fe655b78eed263639fd4200f0f0f0f',
  '0f0f8d79947989b281db80ef7efc7dfa77de74c572b472a871947089b381d57ef779fe76fc75df77c57ab177a07393718cb388da82f07afd76fd74e173cb72b372a07593788bb881dd7df17bfd7dfb7cdd78c573af71a0729b718db682dc7cef79ff77f874e174c677b178a1779274899d5a871c450f0f0f',
  '0fbf576cfc4f5fce4f59a94e548ec1587deb5b6ffb5360ce4f58a94f548cbf547ae95974ff5762cf4f58a94f558cc15277e9546fff5a67d1535ba94e548dc15277e7516bfc5769d3575fab51548bc05278e85068fa5363d15962ae55578cc05177e75169f94f60cf5560ae595c90c05277e75040930f0f0f',
  '0f37f4efaf6266718bc4fcdc61636b79a0f3efb161666e83c5ffde61646673a1f5f4b06260658ac8feda605b6279a4f5f3b15b5e6e8dc8ffda595c6a7ba5f6f1ac5e66718cc9fdda5e64697ca5f3efaf6366718bc6fcdc61636a799ff4f2af62666e84c7fede61636474a6f7f2b0615e697a8c872c0f0f0f',
  '0f2881f18bd7879fdd92fc89ba8792f490d485a6db8afe8eb5849af286d58da2d892ff85b58c98f18dd684a0dc92fc89b98792f38fd387a6d98afe8eb4849af486d58da1d693fe84b68d96f18ed684a0db90fc8bba8593f48ed288a7da8aff8db3869af286d58d9ed993fe84b78d95ef78a53c393e0f0f0f',
  '0f6aa2d7f9cf5a55595f636f90baf8eca6535c5f5a6d80a4d9fdd0565a5c5c67748abbf8e8a65b525e636980a1d5f9d459555d605e7690b3f9eca25a5b59626c7b9fd7fad25a5b5261676e90bbfbeda256585d606a80a3d4ffd1515b5d5667768bbcf8e7a35a5a5b636d75a4d7f8d05b515c605b300f0f0f',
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
/** The demo files' format, as scripts/make-demo-audio.js writes them: 16-bit mono PCM WAV at 22.05 kHz. */
const DEMO_RATE = 22050;

/**
 * A demo song's audio details, by track id (null for any other song): what Muse's native module would read from
 * the file, which Expo Go cannot load. The files' real values, so the players' readouts can be checked there.
 */
export function demoAudioDetails(trackId: string): AudioDetails | null {
  const index = trackId.startsWith('demo-') ? Number(trackId.slice(5)) - 1 : -1;
  const song = DEMOS[index];
  if (!song) {
    return null;
  }
  const bytes = DEMO_RATE * 2;
  return { mimeType: 'audio/wav', codec: null, bitrate: bytes * 8, sampleRate: DEMO_RATE, channels: 1, bitDepth: 16, size: 44 + song.duration * bytes };
}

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
