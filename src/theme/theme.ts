import { createContext } from 'react';
import { accentTones, isHexColor } from './accentEngine';

export type Theme = 'light' | 'dark';
/** What the person chose: a theme, or follow the phone. */
export type Appearance = Theme | 'system';

export type PresetAccent = 'lime' | 'violet' | 'ocean' | 'sunset' | 'coral' | 'teal' | 'red';
/** A preset, or a colour from Settings › Accent › Palette, kept as its hex seed (#RRGGBB). */
export type Accent = PresetAccent | `#${string}`;

type ThemeContextValue = { theme: Theme; accent: Accent; isAmoled: boolean };

export const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  accent: 'lime',
  isAmoled: false,
});

export type AccentOption = {
  id: Accent;
  label: string;
  /** Fills in any theme (switch tracks, the widget). For a palette accent, its id is the colour as picked. */
  swatch: string;
  lightText: string;
  /** Light mode's accent icons: brighter than its text, as a glyph reads at 3:1. */
  lightIcon: string;
  darkText: string;
  lightSurface: string;
  darkSurface: string;
  /** Light mode's accent fills (buttons, play buttons, bars, dials, sliders) and the label or glyph on them. */
  lightFill: string;
  onLightFill: string;
  /** Dark mode's, the same way: blues, violets and reds in their strong shade under white, not the pastel their text needs. */
  darkFill: string;
  onDarkFill: string;
};

/** The presets, hand-tuned. Rose left on 2026-12-09 for the Palette (anyone on it keeps it as a palette colour). */
export const ACCENT_OPTIONS: (AccentOption & { id: PresetAccent })[] = [
  // The default: the lime of the app icon's bars. Deeper in light mode so text stays readable, also on its own tint (4.6:1).
  {
    id: 'lime',
    label: 'Muse Lime',
    swatch: '#A4D65E',
    lightText: '#477201',
    lightIcon: '#628F00',
    darkText: '#C4F27A',
    lightSurface: '#DBEEC7',
    darkSurface: '#313E1F',
    // Fills keep the real lime: deepened, it reads as olive (the 1.9 complaint); the label is Lime's own deep ink (7.9:1).
    lightFill: '#A4D65E',
    onLightFill: '#24331A',
    darkFill: '#C4F27A',
    onDarkFill: '#24331A',
  },
  {
    id: 'ocean',
    label: 'Ocean Blue',
    swatch: '#1496FF',
    lightText: '#0068B7',
    lightIcon: '#0083E4',
    darkText: '#45A4FF',
    lightSurface: '#D4E9FF',
    darkSurface: '#0F375D',
    lightFill: '#0076CE',
    onLightFill: '#FFFFFF',
    darkFill: '#0076CE',
    onDarkFill: '#FFFFFF',
  },
  // Fills the gap between Ocean Blue and the reds (it replaced Muse Green, 2 degrees from Lime); purple covers match it.
  {
    id: 'violet',
    label: 'Violet',
    swatch: '#8B5CF6',
    lightText: '#7642DB',
    lightIcon: '#8B5CF6',
    darkText: '#A78BFF',
    lightSurface: '#E6E2FF',
    darkSurface: '#372C5A',
    lightFill: '#8555EF',
    onLightFill: '#FFFFFF',
    darkFill: '#8555EE',
    onDarkFill: '#FFFFFF',
  },
  {
    id: 'sunset',
    label: 'Sunset Amber',
    swatch: '#FF8A1F',
    lightText: '#9D5000',
    lightIcon: '#C66600',
    darkText: '#FF8A1F',
    lightSurface: '#FFDFCA',
    darkSurface: '#542801',
    lightFill: '#FF8A1F',
    onLightFill: '#341600',
    darkFill: '#FF8A1F',
    onDarkFill: '#341600',
  },
  {
    id: 'coral',
    label: 'Coral',
    swatch: '#FF6F61',
    lightText: '#BC3029',
    lightIcon: '#DD5044',
    darkText: '#FF6F61',
    lightSurface: '#FFDDD8',
    darkSurface: '#57221D',
    lightFill: '#FF6F61',
    onLightFill: '#3A0E0B',
    darkFill: '#FF6F61',
    onDarkFill: '#3A0E0B',
  },
  {
    id: 'teal',
    label: 'Teal',
    swatch: '#00BFA6',
    lightText: '#007464',
    lightIcon: '#00937F',
    darkText: '#21C8AF',
    lightSurface: '#C1F2E7',
    darkSurface: '#003F36',
    lightFill: '#00BFA6',
    onLightFill: '#002620',
    darkFill: '#21C8AF',
    onDarkFill: '#002620',
  },
  {
    id: 'red',
    label: 'Red',
    swatch: '#E11D2A',
    lightText: '#C3121C',
    lightIcon: '#E11D2A',
    darkText: '#FF5C5C',
    lightSurface: '#FFDDD9',
    darkSurface: '#521113',
    lightFill: '#E11D2A',
    onLightFill: '#FFFFFF',
    darkFill: '#E11D2A',
    onDarkFill: '#FFFFFF',
  },
];

export const isPresetAccent = (accent: Accent): accent is PresetAccent => !accent.startsWith('#');

const paletteOptions = new Map<string, AccentOption>();

/** Any accent's option: a preset's own tones, or a palette colour's from the accent engine. */
export function accentOption(accent: Accent): AccentOption {
  if (isPresetAccent(accent)) return ACCENT_OPTIONS.find((option) => option.id === accent) ?? ACCENT_OPTIONS[0];
  const key = accent.toUpperCase();
  let option = paletteOptions.get(key);
  if (!option) {
    const tones = accentTones(key);
    option = { id: key as Accent, label: 'Palette', swatch: tones.fill, lightText: tones.light.primary, lightIcon: tones.light.icon, darkText: tones.dark.primary, lightSurface: tones.lightSurface, darkSurface: tones.darkSurface, lightFill: tones.light.action, onLightFill: tones.light.onAction, darkFill: tones.dark.action, onDarkFill: tones.dark.onAction };
    if (paletteOptions.size >= 32) paletteOptions.clear();
    paletteOptions.set(key, option);
  }
  return option;
}

/** A saved accent: a preset, a palette colour, or Rose, kept as the same pink on the palette. Anything else is null. */
export function parseAccent(saved: string | null): Accent | null {
  if (saved === 'rose') return '#E2558A';
  if (isHexColor(saved)) return saved.toUpperCase() as Accent;
  return ACCENT_OPTIONS.find((option) => option.id === saved)?.id ?? null;
}
