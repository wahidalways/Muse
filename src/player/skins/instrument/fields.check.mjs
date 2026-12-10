// Self-check for the readout's fields, against what summarizeAudio really writes.
// Run: node src/player/skins/instrument/fields.check.mjs (Node 22.18+ runs TypeScript directly).
import assert from 'node:assert/strict';
import { summarizeAudio } from '../../../utils/format.ts';
import { readoutFields } from './fields.ts';

const read = (details, filename) => readoutFields(summarizeAudio(details, filename));
const file = (codec, sampleRate, bitrate, bitDepth) => ({ mimeType: null, codec, sampleRate, bitrate, bitDepth, channels: 2 });

const bits = (value) => ({ value, unit: 'bit' });
// Lossless: kHz and bit depth.
assert.deepEqual(read(file('flac', 44100, 900_000, 16), 'a.flac'), { rate: { value: '44.1', unit: 'kHz' }, bit: bits('16'), depthUnit: 'bit' });
assert.deepEqual(read(file('flac', 96000, 2_900_000, 24), 'a.flac'), { rate: { value: '96', unit: 'kHz' }, bit: bits('24'), depthUnit: 'bit' });
// Lossy: no bit depth, so kHz then the bitrate (a missing one reads as unlit kbps, never as a bit depth).
assert.deepEqual(read(file('audio/mpeg', 44100, 320_000, null), 'a.mp3'), { rate: { value: '44.1', unit: 'kHz' }, bit: { value: '320', unit: 'kbps' }, depthUnit: 'kbps' });
assert.deepEqual(read(file('audio/mpeg', 44100, null, null), 'a.mp3'), { rate: { value: '44.1', unit: 'kHz' }, bit: null, depthUnit: 'kbps' });
assert.deepEqual(read(file('audio/mp4a-latm', 48000, 256_000, 16), 'a.m4a'), { rate: { value: '48', unit: 'kHz' }, bit: { value: '256', unit: 'kbps' }, depthUnit: 'kbps' });
// DSD is named by its multiple of 44.1 kHz.
assert.deepEqual(read(file('dsd', 2_822_400, null, 1), 'a.dsf'), { rate: { value: '64', unit: 'DSD' }, bit: null, depthUnit: 'bit' });
// Expo Go's demo songs (demoAudioDetails): 16-bit mono WAV at 22.05 kHz.
assert.deepEqual(read({ mimeType: 'audio/wav', codec: null, bitrate: 352_800, sampleRate: 22050, channels: 1, bitDepth: 16 }, 'demo-1.wav'), {
  rate: { value: '22.1', unit: 'kHz' },
  bit: bits('16'),
  depthUnit: 'bit',
});
// Nothing known: both unlit.
assert.deepEqual(read(null, 'a.ogg'), { rate: null, bit: null, depthUnit: 'kbps' });

console.log('instrument readout checks passed');
