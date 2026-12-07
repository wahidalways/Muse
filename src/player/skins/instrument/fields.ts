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
 * The file's readouts as the panel prints them. The rate cell shows kHz for
 * lossless audio and kbps for lossy; bit depth only exists for lossless, so a
 * lossy file leaves that field printed but unlit. Self-check: fields.check.mjs.
 */
export function readoutFields(audio: AudioSummary): { rate: Field | null; bit: string | null } {
  const khz = spec(audio, /^([\d.]+) kHz$/);
  const kbps = spec(audio, /^([\d,]+) kbps$/);
  const dsd = spec(audio, /^DSD(\d+)$/);
  const byRate: Field | null = khz ? { value: khz, unit: 'kHz' } : null;
  const byBitrate: Field | null = kbps ? { value: kbps, unit: 'kbps' } : null;
  const rate = dsd ? { value: dsd, unit: 'DSD' } : audio.quality !== null ? (byRate ?? byBitrate) : (byBitrate ?? byRate);
  return { rate, bit: spec(audio, /^(\d+)-bit$/) };
}
