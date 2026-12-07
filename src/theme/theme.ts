import { createContext } from 'react';

export type Theme = 'light' | 'dark';
/** What the person chose: a theme, or follow the phone. */
export type Appearance = Theme | 'system';

export type Accent =
  | 'lime'
  | 'violet'
  | 'ocean'
  | 'sunset'
  | 'rose'
  | 'coral'
  | 'teal'
  | 'red';

type ThemeContextValue = { theme: Theme; accent: Accent; isAmoled: boolean };

export const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  accent: 'lime',
  isAmoled: false,
});

export const ACCENT_OPTIONS: {
  id: Accent;
  label: string;
  swatch: string;
  lightText: string;
  darkText: string;
  lightSurface: string;
  darkSurface: string;
}[] = [
  // The default: the lime of the app icon's bars. Deeper in light mode so text stays readable (4.7:1).
  {
    id: 'lime',
    label: 'Muse Lime',
    swatch: '#A4D65E',
    lightText: '#4F7A12',
    darkText: '#C4F27A',
    lightSurface: '#EEF6DF',
    darkSurface: '#313E1F',
  },
  {
    id: 'ocean',
    label: 'Ocean Blue',
    swatch: '#4D9DD1',
    lightText: '#176A9A',
    darkText: '#8BD7FF',
    lightSurface: '#E4F2FB',
    darkSurface: '#193247',
  },
  // Fills the gap between Ocean Blue and Rose (it replaced Muse Green, 2 degrees from Lime); purple covers match it.
  {
    id: 'violet',
    label: 'Violet',
    swatch: '#8A6AD6',
    lightText: '#6644C4',
    darkText: '#C5B3FF',
    lightSurface: '#F0ECFC',
    darkSurface: '#2A2147',
  },
  {
    id: 'sunset',
    label: 'Sunset Amber',
    swatch: '#C88732',
    lightText: '#87520F',
    darkText: '#FFD18A',
    lightSurface: '#FFF0D9',
    darkSurface: '#3B2A18',
  },
  {
    id: 'rose',
    label: 'Rose',
    swatch: '#E2558A',
    lightText: '#B0275B',
    darkText: '#FF8FB8',
    lightSurface: '#FFF0F5',
    darkSurface: '#45192B',
  },
  {
    id: 'coral',
    label: 'Coral',
    swatch: '#D56B68',
    lightText: '#A64643',
    darkText: '#FFB0A8',
    lightSurface: '#FFF1EF',
    darkSurface: '#422625',
  },
  {
    id: 'teal',
    label: 'Teal',
    swatch: '#4C9B91',
    lightText: '#28766E',
    darkText: '#8DE1D5',
    lightSurface: '#EAF8F6',
    darkSurface: '#1C3835',
  },
  {
    id: 'red',
    label: 'Red',
    swatch: '#E11D2A',
    lightText: '#C3121C',
    darkText: '#FF4D4D',
    lightSurface: '#FFF1F1',
    darkSurface: '#3D1214',
  },
];
