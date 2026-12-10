import type { Accent } from './theme';

/**
 * A cover's main hue (0-360) and how colorful it is (0 grey to 1 vivid).
 * Builds made after 2026-11-11 also measure the main color's saturation,
 * the cover's brightness (both 0-1) and a clearly different second hue.
 */
export type CoverColor = { hue: number; colorfulness: number; saturation?: number; lightness?: number; secondHue?: number };

/** Below this a cover is close to grey, black or white, and keeps the chosen accent. */
const MIN_COLORFULNESS = 0.12;

export function hueOf(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  if (delta === 0) {
    return 0;
  }
  const hue =
    max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return (hue * 60 + 360) % 360;
}

/**
 * The Muse accent closest in hue to a cover, so the app takes on the song's
 * color while keeping the accents' tested contrast in both themes. Grey or
 * missing covers keep `fallback`, the accent chosen in Settings.
 */
export function accentForCover(
  color: CoverColor | null,
  fallback: Accent,
  /** The accents to choose from (ACCENT_OPTIONS); passed in so it is testable. */
  accents: readonly { id: Accent; swatch: string }[],
): Accent {
  if (!color || color.colorfulness < MIN_COLORFULNESS) {
    return fallback;
  }
  let best = fallback;
  let bestDistance = Infinity;
  for (const accent of accents) {
    const gap = Math.abs(hueOf(accent.swatch) - color.hue) % 360;
    const distance = Math.min(gap, 360 - gap);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = accent.id;
    }
  }
  return best;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * The full player's background tones (Cover color wash): the cover's main color
 * at the top, the same color half clear, and fully clear, for the gradient to
 * fade into the player's own background (see washImage, so the controls sit on
 * the plain background). A vivid cover tints a little more than a muted one,
 * never enough to compete with the cover; the text above it still reads as on the
 * plain background. A hue alone (Muse art, older builds) tints as a middling cover.
 */
export function tintTones(color: Pick<CoverColor, 'hue' | 'saturation'>, theme: 'light' | 'dark'): [string, string, string] {
  const hue = Math.round(color.hue) % 360;
  const saturation = color.saturation ?? 0.5;
  // 2026-12-10: a step stronger than S 22-46 L 88 / S 20-40 L 18 (user: "a little more strength"); dark stays at L 19 so grey header text keeps its contrast.
  const [s, l] = theme === 'dark' ? [clamp(24 + 30 * saturation, 24, 46), 19] : [clamp(26 + 34 * saturation, 26, 54), 86];
  const tone = (alpha: number) => `hsla(${hue}, ${Math.round(s)}%, ${l}%, ${alpha})`;
  return [tone(1), tone(0.6), tone(0)];
}

/**
 * The wash as a background image: the colour holds through the cover (60% at
 * 36% down, fuller than a straight fade) and is gone by 70%, above the controls.
 */
export function washImage([top, mid, clear]: [string, string, string]) {
  return `linear-gradient(to bottom, ${top}, ${mid} 36%, ${clear} 70%)`;
}
