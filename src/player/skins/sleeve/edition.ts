import type { PlayerBodyProps } from '../types';

/**
 * A song's edition: the two-colour print the Sleeve skin sets it in, taken
 * from its cover. Dark theme: a deep board with pale ink, and an obi of the
 * pale paper. Light theme: pale tinted paper with deep ink, and an obi in a
 * spot colour (the cover's second colour). No React here, so the self-check
 * (edition.check.mjs) runs it in Node.
 */
export type Edition = {
  board: string;
  ink: string;
  obi: string;
  obiInk: string;
  error: string;
};

type Color = NonNullable<PlayerBodyProps['coverColor']>;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** '#rrggbb' from a hue (0-360), saturation and lightness (0-100). */
export function hsl(hue: number, saturation: number, lightness: number): string {
  const s = saturation / 100;
  const l = lightness / 100;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    const value = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** WCAG relative luminance of '#rrggbb'. */
export function luminance(hex: string): number {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  const [r, g, b] = [value >> 16, (value >> 8) & 255, value & 255].map((c) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The colour at an opacity, as '#rrggbbaa'. */
export function withAlpha(hex: string, alpha: number): string {
  return `${hex.slice(0, 7)}${Math.round(clamp(alpha, 0, 1) * 255)
    .toString(16)
    .padStart(2, '0')}`;
}

/** A grey cover, or none known: a plain black-and-paper edition. */
const NEUTRAL: Record<'light' | 'dark', Edition> = {
  dark: { board: '#141517', ink: '#ecebe6', obi: '#d8d7d1', obiInk: '#1c1d1a', error: '#ff9f92' },
  light: { board: '#e7e6e0', ink: '#1c1d1a', obi: '#22231f', obiInk: '#e7e6e0', error: '#a8231a' },
};

export function editionFor(color: Color | null, theme: 'light' | 'dark'): Edition {
  if (!color) {
    return NEUTRAL[theme];
  }
  const hue = ((Math.round(color.hue) % 360) + 360) % 360;
  // Muse art gives a hue alone; it is colourful, so it prints as a fairly saturated cover.
  const s = color.saturation ?? 0.6;
  const paper = hsl(hue, clamp(26 + 40 * s, 26, 66), 85);
  const deep = hsl(hue, clamp(36 + 26 * s, 36, 62), 16);
  if (theme === 'dark') {
    return {
      board: hsl(hue, clamp(28 + 30 * s, 28, 56), 11),
      ink: hsl(hue, clamp(30 + 30 * s, 30, 60), 92),
      obi: paper,
      obiInk: deep,
      error: NEUTRAL.dark.error,
    };
  }
  const spotHue = color.secondHue === undefined ? hue : ((Math.round(color.secondHue) % 360) + 360) % 360;
  const spotSaturation = clamp(60 + 30 * s, 60, 88);
  // Blues and violets are dark at any lightness: lift the spot until the dark ink on it reads.
  let lightness = 58;
  let spot = hsl(spotHue, spotSaturation, lightness);
  while (luminance(spot) < 0.3 && lightness < 80) {
    lightness += 2;
    spot = hsl(spotHue, spotSaturation, lightness);
  }
  return { board: paper, ink: deep, obi: spot, obiInk: hsl(spotHue, 70, 9), error: NEUTRAL.light.error };
}
