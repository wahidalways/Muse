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
  darkText: string;
  lightSurface: string;
  darkSurface: string;
  /** Light mode's accent fills (buttons, play buttons, bars, dials, sliders) and the label or glyph on them. */
  lightFill: string;
  onLightFill: string;
};

/** The presets, hand-tuned. Rose left on 2026-12-09 for the Palette (anyone on it keeps it as a palette colour). */
export const ACCENT_OPTIONS: (AccentOption & { id: PresetAccent })[] = [
  // The default: the lime of the app icon's bars. Deeper in light mode so text stays readable (4.7:1).
  {
    id: 'lime',
    label: 'Muse Lime',
    swatch: '#A4D65E',
    lightText: '#4F7A12',
    darkText: '#C4F27A',
    lightSurface: '#EEF6DF',
    darkSurface: '#313E1F',
    // Fills keep the real lime: deepened, it reads as olive (the 1.9 complaint); the label is Lime's own deep ink (7.9:1).
    lightFill: '#A4D65E',
    onLightFill: '#24331A',
  },
  {
    id: 'ocean',
    label: 'Ocean Blue',
    swatch: '#4D9DD1',
    lightText: '#176A9A',
    darkText: '#8BD7FF',
    lightSurface: '#E4F2FB',
    darkSurface: '#193247',
    lightFill: '#176A9A',
    onLightFill: '#FFFFFF',
  },
  // Fills the gap between Ocean Blue and the reds (it replaced Muse Green, 2 degrees from Lime); purple covers match it.
  {
    id: 'violet',
    label: 'Violet',
    swatch: '#8A6AD6',
    lightText: '#6644C4',
    darkText: '#C5B3FF',
    lightSurface: '#F0ECFC',
    darkSurface: '#2A2147',
    lightFill: '#6644C4',
    onLightFill: '#FFFFFF',
  },
  {
    id: 'sunset',
    label: 'Sunset Amber',
    swatch: '#C88732',
    lightText: '#87520F',
    darkText: '#FFD18A',
    lightSurface: '#FFF0D9',
    darkSurface: '#3B2A18',
    lightFill: '#87520F',
    onLightFill: '#FFFFFF',
  },
  {
    id: 'coral',
    label: 'Coral',
    swatch: '#D56B68',
    lightText: '#A64643',
    darkText: '#FFB0A8',
    lightSurface: '#FFF1EF',
    darkSurface: '#422625',
    lightFill: '#A64643',
    onLightFill: '#FFFFFF',
  },
  {
    id: 'teal',
    label: 'Teal',
    swatch: '#4C9B91',
    lightText: '#28766E',
    darkText: '#8DE1D5',
    lightSurface: '#EAF8F6',
    darkSurface: '#1C3835',
    lightFill: '#28766E',
    onLightFill: '#FFFFFF',
  },
  {
    id: 'red',
    label: 'Red',
    swatch: '#E11D2A',
    lightText: '#C3121C',
    darkText: '#FF4D4D',
    lightSurface: '#FFF1F1',
    darkSurface: '#3D1214',
    lightFill: '#C3121C',
    onLightFill: '#FFFFFF',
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
    option = { id: key as Accent, label: 'Palette', swatch: tones.fill, lightText: tones.light.primary, darkText: tones.dark.primary, lightSurface: tones.lightSurface, darkSurface: tones.darkSurface, lightFill: tones.light.action, onLightFill: tones.light.onAction };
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
