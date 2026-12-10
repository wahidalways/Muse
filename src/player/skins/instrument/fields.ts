import type { AudioSummary } from '../types';

type Field = { value: string; unit: string };

/** The first spec matching `pattern`, its number only ("24-bit" gives "24"). */
function spec(audio: AudioSummary, pattern: RegExp): string | null {
  for (const part of audio.specs) {
    const match = pattern.exec(part);
    if (match) {
      return match[1];
    }
  }
  return null;
}

/**
 * The file's readouts as the panel prints them: the rate cell, then the depth cell. Lossless audio shows kHz and
 * bit depth. A lossy file (MP3, AAC...) has no bit depth, so its depth cell carries what it has in its place, the
 * bitrate: kHz then kbps. `depthUnit` is that cell's unit even when its value was not read. Self-check: fields.check.mjs.
 */
export function readoutFields(audio: AudioSummary): { rate: Field | null; bit: Field | null; depthUnit: 'bit' | 'kbps' } {
  const khz = spec(audio, /^([\d.]+) kHz$/);
  const kbps = spec(audio, /^([\d,]+) kbps$/);
  const dsd = spec(audio, /^DSD(\d+)$/);
  const depth = spec(audio, /^(\d+)-bit$/);
  const byRate: Field | null = khz ? { value: khz, unit: 'kHz' } : null;
  const byBitrate: Field | null = kbps ? { value: kbps, unit: 'kbps' } : null;
  if (dsd) {
    return { rate: { value: dsd, unit: 'DSD' }, bit: null, depthUnit: 'bit' };
  }
  if (audio.quality !== null) {
    return { rate: byRate ?? byBitrate, bit: depth ? { value: depth, unit: 'bit' } : null, depthUnit: 'bit' };
  }
  return { rate: byRate, bit: byBitrate, depthUnit: 'kbps' };
}
