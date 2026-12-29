/**
 * Every accent tone from one seed colour (Settings › Accent › Palette).
 *
 * Each role's lightness is picked by measured WCAG contrast in OKLCH, so a
 * colour keeps its hue and colourfulness while text on and in it stays
 * readable on Muse's own Light and Dark surfaces (AMOLED's are darker still).
 * A near-grey seed becomes a mono accent: tones of grey, not a stray hue.
 * Pure maths, no React: scripts/check-accent.mjs checks it.
 */

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

type Triple = [number, number, number];

export const isHexColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9A-F]{6}$/i.test(value);

function hexToRgb(hex: string): Triple {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function rgbToHex(rgb: Triple): string {
  return `#${rgb.map((c) => Math.round(clamp(c, 0, 1) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function linearToOklab([r, g, b]: Triple): Triple {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinear([L, a, b]: Triple): Triple {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function hexToOklch(hex: string) {
  const [L, a, b] = linearToOklab(hexToRgb(hex).map(toLinear) as Triple);
  return { L, C: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}

const inGamut = (rgb: Triple) => rgb.every((c) => c >= -1e-4 && c <= 1 + 1e-4);

/** OKLCH to hex. Chroma shrinks (hue and lightness kept) until the colour fits sRGB. */
export function oklch(L: number, C: number, h: number): string {
  const rad = (h * Math.PI) / 180;
  const at = (c: number) => oklabToLinear([L, c * Math.cos(rad), c * Math.sin(rad)]);
  let rgb = at(C);
  if (!inGamut(rgb)) {
    let lo = 0;
    let hi = C;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(at(mid))) lo = mid;
      else hi = mid;
    }
    rgb = at(lo);
  }
  return rgbToHex(rgb.map((c) => toGamma(clamp(c, 0, 1))) as Triple);
}

function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Walks lightness from `start` (+1 lighter, -1 darker) to the first tone that reads at `ratio` on every background. */
function reach(h: number, C: number, start: number, dir: 1 | -1, ratio: number, against: string[]) {
  for (let L = start; L >= 0 && L <= 1; L += dir * 0.004) {
    const hex = oklch(L, C, h);
    if (against.every((bg) => contrast(hex, bg) >= ratio)) return hex;
  }
  return dir > 0 ? '#FFFFFF' : '#000000';
}

/** The surfaces accent text has to read on (styles.ts: Light page and card; Dark page, card and raised). */
export const LIGHT_SURFACES = ['#F2F2F5', '#FFFFFF'];
export const DARK_SURFACES = ['#0B0B0C', '#1C1C1E', '#2C2C2E'];

/** The same roles as the hand-tuned accents in styles.ts and theme.ts. */
export type AccentTones = {
  /** action / onAction: accent fills (buttons, bars, dials, sliders) and what sits on them. */
  /** icon: glyphs need less contrast than words (3:1, not 4.5), so they stay nearer the accent: orange, where its text is brown. */
  light: { primary: string; icon: string; border: string; surface: string; tint: string; action: string; onAction: string };
  dark: { primary: string; action: string; onAction: string; muted: string; surface: string };
  /** Selected surfaces (theme.ts's lightSurface and darkSurface). */
  lightSurface: string;
  darkSurface: string;
  /** The colour for fills in any theme (switch tracks, the home widget): the seed kept as bright as the presets (lightness 0.58 to 0.8). */
  fill: string;
};

const built = new Map<string, AccentTones>();
/** Colours whose fills stay as picked in Light, under a dark label: light ones (Muse Lime is 0.82, Coral 0.71), and from orange to teal
 * already at 0.6, because deepened for a white label those turn brown and olive. Blues, violets and reds stay lively when deepened. */
const keepsOwnFill = (L: number, h: number) => L >= 0.7 || (L >= 0.6 && h > 40 && h < 200);

export function accentTones(seed: string): AccentTones {
  const key = seed.toUpperCase();
  const cached = built.get(key);
  if (cached) return cached;
  const { L: L0, C: C0, h } = hexToOklch(key);
  const C = C0 < 0.02 ? 0 : clamp(C0, 0.045, 0.25);
  const mono = C === 0;

  // Light: text deep enough for 4.6:1 on the page, cards and the accent's own tints.
  // The tint of chosen rows and chips, as deep as the presets', so it shows on the page and on white cards.
  const lightSurface = oklch(0.925, Math.min(C * 0.4, 0.055), h);
  const lightPrimary = mono ? '#26302A' : reach(h, C, Math.min(L0, 0.64), -1, 4.6, [...LIGHT_SURFACES, lightSurface]);
  const fill = oklch(clamp(L0, 0.58, 0.8), C, h);
  // Fills: a pale colour (Muse Lime, a pastel) deepened for text no longer looks like itself, so its fills keep the
  // colour picked under a dark label; a mid or deep colour's text tone still looks like it, under white.
  const ownFill = !mono && keepsOwnFill(L0, h);
  const deepInk = oklch(0.24, Math.min(C, 0.07), h);
  const light = {
    primary: lightPrimary,
    icon: mono ? lightPrimary : reach(h, C, Math.min(L0, 0.8), -1, 3.1, [...LIGHT_SURFACES, lightSurface]),
    border: ownFill ? fill : oklch(Math.min(hexToOklch(lightPrimary).L + 0.06, 0.8), C, h),
    surface: lightSurface,
    tint: lightSurface,
    action: ownFill ? fill : mono ? lightPrimary : reach(h, C, Math.min(L0, 0.64), -1, 4.6, ['#FFFFFF']),
    onAction: !ownFill ? '#FFFFFF' : contrast(deepInk, fill) >= 4.6 ? deepInk : '#000000',
  };

  // Dark: a vivid seed keeps its colour, a quiet one becomes a light pastel, 4.6:1 on every surface and 7:1 on the page.
  const vivid = clamp((C0 - 0.09) / 0.07, 0, 1);
  const darkSurface = oklch(0.33, Math.min(C * 0.5, 0.08), h);
  let darkPrimary = mono ? '#F5F5F7' : reach(h, C, Math.max(clamp(L0 + 0.07 * (1 - vivid), 0.62, 0.93), 0.84 - 0.2 * vivid), 1, 4.6, [...DARK_SURFACES, darkSurface]);
  if (contrast(darkPrimary, DARK_SURFACES[0]) < 7) darkPrimary = reach(h, C, hexToOklch(darkPrimary).L, 1, 7, [DARK_SURFACES[0]]);
  const deep = oklch(0.24, Math.min(C, 0.07), h);
  const onDark = contrast(deep, darkPrimary) >= 4.6 ? deep : contrast('#000000', darkPrimary) >= contrast('#FFFFFF', darkPrimary) ? '#000000' : '#FFFFFF';
  const strong = vivid > 0 && !ownFill;
  const dark = {
    primary: darkPrimary,
    // A blue, violet or red lifted for text on black is a pastel: its buttons keep the strong shade, under white.
    action: strong ? reach(h, C, 0.64, -1, 4.6, ['#FFFFFF']) : darkPrimary,
    onAction: strong ? '#FFFFFF' : onDark,
    muted: mono ? '#8E8E93' : reach(h, C * 0.85, hexToOklch(darkPrimary).L - 0.15, 1, 3, [DARK_SURFACES[1]]),
    surface: darkSurface,
  };

  const tones = { light, dark, lightSurface, darkSurface, fill };
  if (built.size >= 32) built.clear(); // a few strings each; the cap only stops a long session of picks from growing it
  built.set(key, tones);
  return tones;
}

/** Hue 0-360, saturation and value 0-1 (the colour picker's square and hue bar) to #RRGGBB. */
export function hsvToHex(h: number, s: number, v: number): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return rgbToHex([f(5), f(3), f(1)]);
}

export function hexToHsv(hex: string) {
  const [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d > 0) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max === 0 ? 0 : d / max, v: max };
}

/** What someone typed or pasted ("a4d65e", "#A4D65E", "#abc"), as #RRGGBB; null if it is not a colour. */
export function parseHex(text: string): string | null {
  const raw = text.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(raw)) return `#${raw.split('').map((c) => c + c).join('')}`.toUpperCase();
  return /^[0-9a-f]{6}$/i.test(raw) ? `#${raw}`.toUpperCase() : null;
}

/**
 * The palette sheet's presets, picked to sit with Muse Lime on its deep pages.
 * Soft: pastels at one lightness (OKLCH L 0.81-0.90), round the wheel from
 * Muse's green, then two quiet neutrals. Bold: vivid colours in the same order,
 * then Graphite (mono). Any of them reads in every theme once accentTones has tuned it.
 */
export const PALETTE_GROUPS: { title: 'Soft' | 'Bold'; picks: { name: string; hex: string }[] }[] = [
  {
    title: 'Soft',
    picks: [
      { name: 'Pistachio', hex: '#C8E6A0' },
      { name: 'Mint', hex: '#A6E3C4' },
      { name: 'Seafoam', hex: '#9CDCD6' },
      { name: 'Sky', hex: '#A9CFF5' },
      { name: 'Periwinkle', hex: '#B7BCF7' },
      { name: 'Lilac', hex: '#D2B8F2' },
      { name: 'Orchid', hex: '#EEB4E0' },
      { name: 'Petal', hex: '#F6B8C4' },
      { name: 'Peach', hex: '#F8C3A4' },
      { name: 'Butter', hex: '#F3DC94' },
      { name: 'Sage', hex: '#BCCBA8' },
      { name: 'Sand', hex: '#DCCBB0' },
    ],
  },
  {
    title: 'Bold',
    picks: [
      { name: 'Volt', hex: '#C5EE3B' },
      { name: 'Emerald', hex: '#22B573' },
      { name: 'Jade', hex: '#14AFA3' },
      { name: 'Azure', hex: '#2A9DF4' },
      { name: 'Cobalt', hex: '#3F6CF4' },
      { name: 'Ultraviolet', hex: '#7350F2' },
      { name: 'Fuchsia', hex: '#D443C8' },
      { name: 'Hot pink', hex: '#F2457F' },
      { name: 'Vermilion', hex: '#F2552F' },
      { name: 'Tangerine', hex: '#FF8C24' },
      { name: 'Saffron', hex: '#F5B700' },
      { name: 'Graphite', hex: '#8E8E93' },
    ],
  },
];
export const PALETTE: string[] = PALETTE_GROUPS.flatMap((group) => group.picks.map((pick) => pick.hex));
