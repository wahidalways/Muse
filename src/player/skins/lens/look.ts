import type { TextStyle } from 'react-native';
import type { Theme } from '../../../theme/theme';
import type { VolumeTone } from '../../volumeControl';
import type { PaneLook } from '../types';

/**
 * Lens's colours and type ("Muse, grown up"): true black or a clean light grey, one
 * accent kept for "now" (the played waveform, the lyric line playing, the song playing in
 * Up Next, switched-on buttons, the heart). The play button stays neutral.
 */
const DARK = {
  bg: '#000000',
  text: '#F2F2F5',
  muted: '#A3A3A6',
  faint: 'rgba(242, 243, 238, 0.14)',
  // Brighter than light mode's: on black, 0.22 sank the song's shape next to the lit accent.
  waveOff: 'rgba(242, 243, 238, 0.34)',
  // The mock's glass, rgba(52, 54, 50, 0.5), already laid over the background: in the player nothing moves under it.
  glass: '#1A1A1E',
  glassEdge: 'rgba(255, 255, 255, 0.08)',
  glassTop: 'rgba(255, 255, 255, 0.17)',
  glassBottom: 'rgba(255, 255, 255, 0.08)',
  play: '#F2F2F5',
  glyph: '#000000',
  err: '#FF8E7E',
  coverShadow: '0px 24px 44px -20px rgba(0, 0, 0, 0.95)',
  coverEdge: 'rgba(255, 255, 255, 0.08)',
  // The waveform's loupe, which rises above the finger while scrubbing. One ring colour: a lighter top edge would
  // be redrawn on the CPU as it moves.
  lens: '#212124',
  lensRing: 'rgba(255, 255, 255, 0.2)',
  lensShadow: '0px 6px 14px -4px rgba(0, 0, 0, 0.8)',
  softAlpha: 0.17,
  regular: 'RobotoFlex-Regular',
  // Light type on black looks heavier, so dark mode uses the lower grade.
  medium: 'RobotoFlex-MediumDark',
  semibold: 'RobotoFlex-SemiBoldDark',
};

const LIGHT: typeof DARK = {
  bg: '#EDEDF0',
  text: '#141417',
  muted: '#5D5D61',
  faint: 'rgba(18, 21, 15, 0.12)',
  waveOff: 'rgba(18, 21, 15, 0.3)',
  // rgba(255, 255, 255, 0.7) over the grey background.
  glass: '#F9F9FD',
  glassEdge: 'rgba(255, 255, 255, 0.95)',
  glassTop: '#FFFFFF',
  glassBottom: 'rgba(20, 30, 10, 0.07)',
  play: '#141417',
  glyph: '#EDEDF0',
  err: '#B5352A',
  coverShadow: '0px 26px 40px -22px rgba(28, 38, 12, 0.6)',
  coverEdge: 'rgba(0, 0, 0, 0.06)',
  lens: '#FFFFFF',
  lensRing: 'rgba(18, 21, 15, 0.14)',
  lensShadow: '0px 6px 14px -4px rgba(28, 38, 12, 0.45)',
  softAlpha: 0.13,
  regular: 'RobotoFlex-Regular',
  medium: 'RobotoFlex-Medium',
  semibold: 'RobotoFlex-SemiBold',
};

export type LensColors = typeof DARK & { accent: string; accentSoft: string; /** The accent as a fill (the played waveform). */ fill: string };

/** The volume slider in Lens's colours. */
/** Lens's times: its seek bars' (Wave and Straight too, so all three are one height) and Lamps' number. */
export const LENS_TIME_TEXT = { fontWeight: 'normal', fontSize: 12.5, lineHeight: 16, fontVariant: ['tabular-nums'] } satisfies TextStyle;

/** The shared volume looks in Lens's colours; Lamps rounder, its number in Lens's time text. */
export const lensVolumeTone = (c: LensColors): VolumeTone => ({
  fill: c.text,
  track: c.faint,
  muted: c.muted,
  onFill: c.bg,
  round: true,
  number: { ...LENS_TIME_TEXT, fontFamily: c.medium, color: c.muted },
});

export function lensColors(theme: Theme, accent: string, fill = accent): LensColors {
  const base = theme === 'dark' ? DARK : LIGHT;
  return { ...base, accent, accentSoft: withAlpha(accent, base.softAlpha, base.faint), fill };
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

/** The seek's strip height. */
export const WAVE_H = 44;
/** The line the bars stand on, from the strip's top; their reflection hangs under it. */
export const WAVE_BASE = 32;
/**
 * The loudest bar rises this much (plus 1.5) above the line, and its reflection drops WAVE_DROP under it: about a
 * third of the bar, so it answers the bars without competing, and ends at the strip's foot.
 */
const RISE = WAVE_BASE - 2;
export const WAVE_DROP = 9.5;
/** Fitting a song to the strip: its quiet end (10th percentile) sits this high, spread at most MAX_GAIN times. */
const QUIET_FIT = 0.16;
const MAX_GAIN = 2.2;
/** Where the reflection starts, under the line: it fades out over WAVE_DROP from here. */
export const REFLECTION_TOP = WAVE_BASE + 2.5;

/**
 * The waveform as round-ended hairline bars standing on WAVE_BASE (`bars`) and their soft reflection under it
 * (`reflection`), or a plain hairline while there is none (Expo Go, not measured yet, a file Muse can't read).
 */
export function wavePath(values: number[] | null, width: number): { bars: string; reflection: string; stroke: number } {
  if (!values || values.length < 2 || width <= 0) {
    return { bars: `M0.75 ${WAVE_BASE}H${Math.max(0.75, width - 0.75)}`, reflection: '', stroke: 1.5 };
  }
  const pitch = width / values.length;
  // Wide enough that the round heads read as round, with a hair of gap between bars.
  const stroke = pitch * 0.66;
  const cap = stroke / 2;
  const level = (index: number) => Math.min(1, Math.max(0, values[Math.min(values.length - 1, Math.max(0, index))] || 0));
  // Each bar with half its neighbours' weight: one short listen per bar lands on a beat or between two, and
  // drawn raw the bars flip tall, short, tall like a comb. The song's shape stays; the flicker goes.
  const smooth = values.map((_, index) => (level(index - 1) + 2 * level(index) + level(index + 1)) / 4);
  // Fit the song to the strip: smoothing pulls the peaks down, so the loudest bar is lifted back to the top and
  // the quiet end spread down to QUIET_FIT. The gain cap keeps a steady song steady instead of turning it to noise.
  const sorted = [...smooth].sort((a, b) => a - b);
  const quiet = sorted[Math.floor(sorted.length / 10)];
  const loudest = sorted[sorted.length - 1];
  const gain = (1 - QUIET_FIT) / Math.max(loudest - quiet, (1 - QUIET_FIT) / MAX_GAIN);
  const atQuiet = 1 - (loudest - quiet) * gain;
  const fit = (raw: number) =>
    loudest <= 0 ? 0 : Math.max(0.06, raw >= quiet ? 1 - (loudest - raw) * gain : (atQuiet * raw) / quiet);
  let bars = '';
  let reflection = '';
  smooth.forEach((raw, index) => {
    const value = fit(raw);
    const x = ((index + 0.5) * pitch).toFixed(2);
    // The round caps add half a stroke at each end, so each line is drawn that much shorter.
    const top = WAVE_BASE - Math.max(cap + 0.01, 1.5 + value * RISE - cap);
    bars += `M${x} ${(WAVE_BASE - cap).toFixed(2)}V${top.toFixed(2)}`;
    // Quiet bars cast none: a stub under each read as a dotted line. Square ends: it fades out anyway.
    const drop = value * WAVE_DROP;
    if (drop > stroke) {
      reflection += `M${x} ${REFLECTION_TOP}V${(REFLECTION_TOP + drop).toFixed(2)}`;
    }
  });
  return { bars, reflection, stroke };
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
