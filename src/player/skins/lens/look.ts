import type { Theme } from '../../../theme/theme';
import type { PaneLook } from '../types';

/**
 * Lens's colours and type ("Muse, grown up"): true black or sage-grey, one
 * accent kept for "now" (the lens, the lyric line playing, the song playing in
 * Up Next, switched-on buttons, the heart). The play button stays neutral.
 */
const DARK = {
  bg: '#000000',
  text: '#F2F3EE',
  muted: '#A0A598',
  faint: 'rgba(242, 243, 238, 0.14)',
  waveOff: 'rgba(242, 243, 238, 0.22)',
  // The mock's glass, rgba(52, 54, 50, 0.5), already laid over the background: in the player nothing moves under it.
  glass: '#1A1B19',
  glassEdge: 'rgba(255, 255, 255, 0.08)',
  glassTop: 'rgba(255, 255, 255, 0.17)',
  glassBottom: 'rgba(255, 255, 255, 0.08)',
  play: '#F2F3EE',
  glyph: '#000000',
  err: '#FF8E7E',
  errSoft: 'rgba(255, 142, 126, 0.14)',
  coverShadow: '0px 24px 44px -20px rgba(0, 0, 0, 0.95)',
  coverEdge: 'rgba(255, 255, 255, 0.08)',
  lens: '#20221E',
  // One ring colour (a lighter top edge would be redrawn on the CPU as the lens moves); the shine gives the glass.
  lensRing: 'rgba(255, 255, 255, 0.2)',
  lensShine: 'linear-gradient(to bottom, rgba(255, 255, 255, 0.17) 0%, rgba(255, 255, 255, 0.05) 34%, rgba(255, 255, 255, 0) 50%)',
  lensLow: 'inset 0px -1px 0px rgba(255, 255, 255, 0.07)',
  lensShadow: '0px 6px 14px -4px rgba(0, 0, 0, 0.8)',
  softAlpha: 0.17,
  regular: 'RobotoFlex-Regular',
  // Light type on black looks heavier, so dark mode uses the lower grade.
  medium: 'RobotoFlex-MediumDark',
  semibold: 'RobotoFlex-SemiBoldDark',
};

const LIGHT: typeof DARK = {
  bg: '#ECEEE8',
  text: '#12150F',
  muted: '#596052',
  faint: 'rgba(18, 21, 15, 0.12)',
  waveOff: 'rgba(18, 21, 15, 0.17)',
  // rgba(255, 255, 255, 0.7) over the sage background.
  glass: '#F9FAF8',
  glassEdge: 'rgba(255, 255, 255, 0.95)',
  glassTop: '#FFFFFF',
  glassBottom: 'rgba(20, 30, 10, 0.07)',
  play: '#12150F',
  glyph: '#ECEEE8',
  err: '#B5352A',
  errSoft: 'rgba(181, 53, 42, 0.1)',
  coverShadow: '0px 26px 40px -22px rgba(28, 38, 12, 0.6)',
  coverEdge: 'rgba(0, 0, 0, 0.06)',
  lens: '#FFFFFF',
  lensRing: 'rgba(18, 21, 15, 0.14)',
  lensShine: 'linear-gradient(to bottom, rgba(255, 255, 255, 0.75) 0%, rgba(255, 255, 255, 0.2) 34%, rgba(255, 255, 255, 0) 50%)',
  lensLow: 'inset 0px -1px 0px rgba(18, 21, 15, 0.08)',
  lensShadow: '0px 6px 14px -4px rgba(28, 38, 12, 0.45)',
  softAlpha: 0.13,
  regular: 'RobotoFlex-Regular',
  medium: 'RobotoFlex-Medium',
  semibold: 'RobotoFlex-SemiBold',
};

export type LensColors = typeof DARK & { accent: string; accentSoft: string };

export function lensColors(theme: Theme, accent: string): LensColors {
  const base = theme === 'dark' ? DARK : LIGHT;
  return { ...base, accent, accentSoft: withAlpha(accent, base.softAlpha, base.faint) };
}

/** `color` at `alpha` (#RRGGBB or rgb()/rgba()); anything else gets `fallback`. */
export function withAlpha(color: string, alpha: number, fallback: string): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hex) {
    return `#${hex[1]}${Math.round(alpha * 255)
      .toString(16)
      .padStart(2, '0')}`;
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(color);
  return rgb ? `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${alpha})` : fallback;
}

/** The seek's strip height; the wave is drawn centred in it. */
export const WAVE_H = 44;

/**
 * The waveform as one path of round-ended bars, or a plain line while there is
 * none (Expo Go, not measured yet), so the lens always has something to ride.
 */
export function wavePath(bars: number[] | null, width: number): { d: string; stroke: number } {
  const middle = WAVE_H / 2;
  if (!bars || bars.length < 2 || width <= 0) {
    return { d: `M1.5 ${middle}H${Math.max(1.5, width - 1.5)}`, stroke: 3 };
  }
  const pitch = width / bars.length;
  const stroke = pitch * 0.55;
  let d = '';
  bars.forEach((value, index) => {
    const half = (4 + Math.min(1, Math.max(0, value || 0)) * (WAVE_H - 6) - stroke) / 2;
    const x = ((index + 0.5) * pitch).toFixed(2);
    d += `M${x} ${(middle - half).toFixed(2)}V${(middle + half).toFixed(2)}`;
  });
  return { d, stroke };
}

/** Custom families carry their own weight: 'normal' stops Android from faking bold on top. */
const PLAIN = { fontWeight: 'normal' } as const;

/**
 * Lyrics' list is widened by this much each side (a list clips its rows), so the pill behind the
 * line playing reaches past the words; the words come back in by the same amount.
 */
export const LYRIC_INSET = 14;

/** The shared Lyrics and Up Next panes in Lens's type, with the soft accent pill on what plays now. */
export function lensPaneLook(c: LensColors): PaneLook {
  const inset = { paddingHorizontal: LYRIC_INSET };
  return {
    // Each line's padding is inside the text, so the pill behind the line playing never moves the others.
    lyricLine: { ...PLAIN, ...inset, fontFamily: c.semibold, fontSize: 25, lineHeight: 32, letterSpacing: -0.4, color: c.text, opacity: 0.5, marginBottom: 0, paddingTop: 10, paddingBottom: 11 },
    lyricActive: { opacity: 1 },
    lyricActiveRow: { backgroundColor: c.accentSoft, borderRadius: 18 },
    lyricNote: { ...PLAIN, ...inset, fontFamily: c.regular, color: c.muted, marginTop: 14 },
    lyricPlain: { ...PLAIN, ...inset, fontFamily: c.medium, color: c.text },
    emptyTitle: { ...PLAIN, ...inset, fontFamily: c.semibold, color: c.text },
    emptyText: { ...PLAIN, ...inset, fontFamily: c.regular, color: c.muted },
    queueLabel: { ...PLAIN, fontFamily: c.semibold, fontSize: 17, letterSpacing: -0.2, color: c.text },
    queueTitle: { ...PLAIN, fontFamily: c.semibold, fontSize: 15.5, color: c.text },
    queueArtist: { ...PLAIN, fontFamily: c.regular, fontSize: 13, color: c.muted },
    queueNowRow: { backgroundColor: c.accentSoft },
    queueNowTitle: { color: c.accent },
    queueCount: { ...PLAIN, fontFamily: c.regular, fontSize: 14, color: c.muted },
    queueChipOn: { backgroundColor: c.accentSoft },
    queueArtRadius: 10,
    queueDuration: { ...PLAIN, fontFamily: c.regular, fontSize: 13, color: c.muted },
    queueModeColor: c.muted,
    queueModeOnColor: c.accent,
  };
}
