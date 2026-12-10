import { useContext, useMemo } from 'react';
import { usePlayerPlayButton } from '../../../components/icons';
import { StyleSheet } from 'react-native';
import { ThemeContext, accentOption, type Theme } from '../../../theme/theme';
import { HEART_PULL, PLAYER_HEADER } from '../../playerFrame';
import type { PaneLook } from '../types';

/** Archivo widths for words, Martian Mono for numbers only. */
export const FONT = {
  title: 'Archivo-SemiCondensedSemiBold',
  body: 'Archivo-Regular',
  legend: 'Archivo-SemiExpandedMedium',
  format: 'Archivo-ExpandedBold',
  mono: 'MartianMono-SemiCondensed',
} as const;

/** The cover's corners: machined, not soft. */
export const ART_RADIUS = 6;
/** The readout column beside the cover, and the gap between them. */
export const READOUT_WIDTH = 84;
export const DECK_GAP = 10;
/** The tape scale: points per second of song. */
export const PPS = 4;
/** The seal of every skin, in the readout: Muse's Red in its bright shade (the wells are dark glass in both themes). */
const SEAL_RED = '#FF4D4D';
const SEAL_INK = '#11130F';

/** Dark: graphite anodised. Light: bead-blasted aluminium. The wells are smoked glass in both. */
const DARK = {
  face: '#1D2023',
  key: '#2C3035',
  keyHi: 'rgba(255, 255, 255, 0.075)',
  keyLo: 'rgba(0, 0, 0, 0.62)',
  tray: '#131517',
  edge: 'rgba(255, 255, 255, 0.05)',
  well: '#0F1113',
  wellInk: '#E9ECEE',
  wellMuted: '#838B92',
  wellRule: 'rgba(255, 255, 255, 0.08)',
  wellKey: '#2A2E33',
  ink: '#E9ECEE',
  ink2: '#B7BDC3',
  muted: '#888F96',
  faint: '#454B51',
  rule: '#30353A',
  fault: '#FF7262',
  playKey: '#E3E6E8',
  playGlyph: '#15181A',
  playHi: 'rgba(255, 255, 255, 0.9)',
};
const LIGHT: typeof DARK = {
  face: '#DCDEDD',
  key: '#F5F6F5',
  keyHi: 'rgba(255, 255, 255, 1)',
  keyLo: 'rgba(28, 34, 38, 0.22)',
  tray: '#C4C8C8',
  edge: 'rgba(255, 255, 255, 0.75)',
  well: '#1D2124',
  wellInk: '#EEF0F1',
  wellMuted: '#8F979D',
  wellRule: 'rgba(255, 255, 255, 0.09)',
  wellKey: '#30353A',
  ink: '#14171A',
  ink2: '#3A4146',
  muted: '#575E64',
  faint: '#A6ACAF',
  rule: '#C1C5C6',
  fault: '#BE2E1C',
  playKey: '#1A1D20',
  playGlyph: '#F1F3F2',
  playHi: 'rgba(255, 255, 255, 0.12)',
};

export type Palette = typeof DARK & {
  /** The accent: it only ever means "lit / switched on". Words in it. */
  lit: string;
  /** The same, as a fill (lamps, the fader's level, the pointer): in light mode Muse Lime's own lime. */
  litFill: string;
  /** The accent's bright shade, for lamps inside the always-dark wells. */
  litWell: string;
};

function makeKit(theme: Theme, accent: string, litFill: string, litWell: string, play: { background: string; glyph: string }) {
  // The play key follows Settings › Player › Play button (accent or neutral), as in every skin.
  const p: Palette = { ...(theme === 'light' ? LIGHT : DARK), lit: accent, litFill, litWell, playKey: play.background, playGlyph: play.glyph };
  const keyShadow = `inset 0px 1px 0px ${p.keyHi}, 0px 1px 0px ${p.keyLo}, 0px 2px 4px -1px ${p.keyLo}`;
  // Recessed edges as two sharp inset lines: a blurred inset shadow is re-blurred on the CPU on every frame the player draws.
  const wellShadow = `inset 0px 1px 0px rgba(0, 0, 0, 0.55), inset 0px 2px 0px rgba(0, 0, 0, 0.22), 0px 1px 0px ${p.edge}`;
  const line = { position: 'absolute', left: 0, right: 0, top: 0, height: 2, borderRadius: 1 } as const;
  const s = StyleSheet.create({
    fill: { flex: 1 },
    spacer: { flexGrow: 1, flexShrink: 1, flexBasis: 12 },
    spacerEnd: { flexGrow: 0.7, flexShrink: 1, flexBasis: 8 },

    // Header
    header: { ...PLAYER_HEADER, flexDirection: 'row', alignItems: 'center', gap: 4 },
    iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
    from: { flex: 1, minWidth: 0, paddingLeft: 2 },
    fromLegend: { fontFamily: FONT.legend, fontSize: 11, lineHeight: 14, color: p.muted },
    fromSource: { fontFamily: FONT.title, fontSize: 14, lineHeight: 18, color: p.ink },

    // The deck: cover window and readout
    deck: { flexDirection: 'row', gap: DECK_GAP, marginTop: 6 },
    cover: { borderRadius: ART_RADIUS, boxShadow: '0px 16px 30px -20px rgba(0, 0, 0, 0.8)' },
    coverWindow: { borderRadius: ART_RADIUS, overflow: 'hidden', backgroundColor: p.well },
    readout: { flex: 1, borderRadius: 8, backgroundColor: p.well, boxShadow: wellShadow, overflow: 'hidden' },
    cell: { flex: 1, minHeight: 0, justifyContent: 'center', gap: 4, paddingHorizontal: 9 },
    cellRule: { borderTopWidth: 1, borderTopColor: p.wellRule },
    fmt: { fontFamily: FONT.format, fontSize: 15, lineHeight: 18, letterSpacing: 0.3, color: p.wellInk },
    num: { fontFamily: FONT.mono, fontSize: 21, lineHeight: 22, color: p.wellInk },
    unit: { fontFamily: FONT.legend, fontSize: 10, lineHeight: 12, color: p.wellMuted },
    unitOff: { opacity: 0.35 },
    // Lossless or Hi-Res: the format in a red outline, the quality on red under it, the column's full width.
    seal: { borderWidth: 1.5, borderColor: SEAL_RED, borderRadius: 4, overflow: 'hidden' },
    sealFormat: { fontFamily: FONT.format, fontSize: 14, lineHeight: 17, letterSpacing: 0.3, textAlign: 'center', color: SEAL_RED },
    sealFill: { backgroundColor: SEAL_RED },
    sealQuality: { fontFamily: FONT.legend, fontSize: 8.5, lineHeight: 14, letterSpacing: 0.6, textAlign: 'center', color: SEAL_INK },

    // Lamps
    lamp: { width: 6, height: 6, borderRadius: 3, backgroundColor: p.faint },
    lampFault: { backgroundColor: p.fault },

    // Title and links
    titles: { marginTop: 20 },
    titleLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
    titleBox: { flex: 1, minWidth: 0 },
    title: { fontFamily: FONT.title, fontSize: 30, lineHeight: 36, letterSpacing: -0.4, color: p.ink },
    heart: { marginTop: -4, marginRight: HEART_PULL },
    byline: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
    // A song that won't play: the message in the artist's place, a small key no taller than the line.
    bylineError: { flex: 1, minWidth: 0, fontFamily: FONT.body, fontSize: 15, lineHeight: 20, color: p.fault },
    errorSkip: { height: 24, paddingHorizontal: 12, borderRadius: 7, justifyContent: 'center', backgroundColor: p.key, boxShadow: keyShadow },
    errorSkipText: { fontFamily: FONT.legend, fontSize: 12, lineHeight: 14, color: p.ink },
    artistLink: { flexShrink: 1, maxWidth: '65%', paddingVertical: 2 },
    albumLink: { flex: 1, minWidth: 0, paddingVertical: 2 },
    artist: { fontFamily: FONT.body, fontSize: 15, lineHeight: 20, color: p.ink2 },
    album: { fontFamily: FONT.body, fontSize: 15, lineHeight: 20, color: p.muted },
    bylineRule: { width: 1, height: 13, backgroundColor: p.rule },

    // Every seek bar in the tape scale's height (elapsed 28, tape 52, rail 24, times 14), Wave and Waveform centred
    // in it, so changing the seek bar never moves the keys.
    seekBox: { height: 118, justifyContent: 'center' },
    // The scale: elapsed, tape, rail, times
    elapsedRow: { alignItems: 'center', marginBottom: 6 },
    elapsed: { fontFamily: FONT.mono, fontSize: 18, lineHeight: 22, color: p.ink },
    tape: { height: 52 },
    half: { position: 'absolute', top: 0, bottom: 0, overflow: 'hidden' },
    halfPlayed: { left: 0, width: '50%' },
    halfAhead: { left: '50%', right: 0 },
    strip: { position: 'absolute', left: 0, top: 0, width: 1, height: 52 },
    tick: { position: 'absolute', top: 0 },
    tickLabel: { position: 'absolute', top: 36, width: 60, textAlign: 'center', fontFamily: FONT.legend, fontSize: 10.5, lineHeight: 13 },
    index: { position: 'absolute', left: '50%', marginLeft: -1, top: 0, width: 2, height: 32, borderRadius: 1 },
    // A static fade at each end, in the face colour, instead of a mask.
    fadeStart: { position: 'absolute', left: 0, top: 0, bottom: 0, width: '13%', backgroundImage: `linear-gradient(to right, ${p.face}, ${p.face}00)` },
    fadeEnd: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '13%', backgroundImage: `linear-gradient(to left, ${p.face}, ${p.face}00)` },
    rail: { height: 22, marginTop: 2 },
    railTrack: { ...line, top: 10, backgroundColor: p.rule },
    railFill: { ...line, top: 10, backgroundColor: p.ink, transformOrigin: 'left center' },
    railMark: { position: 'absolute', left: -1, top: 6, width: 2, height: 10, borderRadius: 1, backgroundColor: p.ink },
    times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -1 },
    time: { fontFamily: FONT.mono, fontSize: 12, lineHeight: 15, color: p.muted },

    // Keys in a recessed tray
    tray: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 16, backgroundColor: p.tray, boxShadow: `inset 0px 1px 0px rgba(0, 0, 0, 0.38), inset 0px 2px 0px rgba(0, 0, 0, 0.14), 0px 1px 0px ${p.edge}` },
    key: { alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: p.key, boxShadow: keyShadow },
    playKey: { backgroundColor: p.playKey, boxShadow: `inset 0px 1px 0px ${p.playHi}, 0px 1px 0px ${p.keyLo}, 0px 2px 4px -1px ${p.keyLo}` },
    keyDown: { transform: [{ translateY: 1 }], boxShadow: `0px 1px 1px -1px ${p.keyLo}` },
    bigKey: { height: 62 },
    modeKey: { width: 54 },
    skipKey: { flex: 1 },
    bigPlayKey: { flex: 1.6 },
    keyLamp: { position: 'absolute', top: 8, right: 8, width: 5, height: 5, borderRadius: 2.5, backgroundColor: p.faint },
    keyLampOn: { backgroundColor: p.litFill },
    keyOne: { position: 'absolute', right: 8, bottom: 6, fontFamily: FONT.mono, fontSize: 9, lineHeight: 11, color: p.lit },
    // Volume (Lamps): a lamp ladder in a well, lit in the accent. 40 tall with its margin (VOLUME_ROOM).
    volume: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 30, marginTop: 10 },
    // One well the width of the key tray above, holding the speaker, the lamps and the readout: lined up with the keys.
    // Dark: smoked glass like the readouts. Light: a shallow dip like the fader's slot, see-through so it sits on any skin's page.
    volumeWell: { paddingHorizontal: 12, borderRadius: 8, ...(theme === 'light' ? { backgroundColor: 'rgba(28, 34, 38, 0.07)', boxShadow: `inset 0px 1px 0px rgba(0, 0, 0, 0.14), 0px 1px 0px ${p.edge}` } : { backgroundColor: p.well, boxShadow: wellShadow }) },
    ladderLamp: { borderRadius: 1.5, backgroundColor: theme === 'light' ? 'rgba(28, 34, 38, 0.14)' : p.wellKey },
    // In the dark well the accent's bright shade; on the light one its fill, as the app's other lit fills.
    ladderLampLit: { backgroundColor: theme === 'light' ? p.litFill : p.litWell },
    ladderUnit: { fontFamily: FONT.legend, fontSize: 10, lineHeight: 12, color: theme === 'light' ? p.muted : p.wellMuted },
    ladderNum: { fontFamily: FONT.mono, fontSize: 12, lineHeight: 14, color: theme === 'light' ? p.ink : p.wellInk },
    // Wide enough for "VOL 100", so the lamps keep their width as the number changes.
    volumeReadout: { flexDirection: 'row', alignItems: 'baseline', gap: 5, minWidth: 58, justifyContent: 'flex-end' },
    volumeUnit: { fontFamily: FONT.legend, fontSize: 10, lineHeight: 12, color: p.muted },
    wellNum: { fontFamily: FONT.mono, fontSize: 12, lineHeight: 14, color: p.wellInk },
    // Volume (Bar): a fader. A slot sunk like the key tray, a thin accent line for the level, a key cap riding it,
    // a tick every 10% and the number in a small well like the readouts'.
    // The fader's colours (its shape is volumeControl's FaderRail).
    faderSlot: { backgroundColor: p.tray, boxShadow: `inset 0px 1px 0px rgba(0, 0, 0, 0.38), inset 0px 2px 0px rgba(0, 0, 0, 0.14), 0px 1px 0px ${p.edge}` },
    faderLevel: { backgroundColor: p.litFill },
    faderTick: { backgroundColor: p.faint },
    faderTickLong: { backgroundColor: p.muted },
    faderCap: { backgroundColor: p.key, boxShadow: keyShadow },
    faderIndex: { backgroundColor: p.ink },
    faderIndexLit: { backgroundColor: p.litFill },
    // The legend and the number take the same width either side, so the slot sits centred under the keys.
    faderSide: { width: 44 },
    faderCell: { width: 44, height: 26, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: p.well, boxShadow: wellShadow },

    // Function keys along the bottom
    fkeys: { height: 62, flexDirection: 'row', borderTopWidth: 1, borderTopColor: p.rule },
    fk: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 4, paddingLeft: 13 },
    fkFirst: { paddingLeft: 0 },
    fkRule: { position: 'absolute', left: 0, top: 17, bottom: 15, width: 1, backgroundColor: p.rule },
    fkLegend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    fkLegendText: { fontFamily: FONT.legend, fontSize: 11, lineHeight: 13, color: p.muted },
    fkValue: { fontFamily: FONT.body, fontSize: 13, lineHeight: 16, color: p.ink },
    fkMono: { fontFamily: FONT.mono, fontSize: 12 },
    dim: { opacity: 0.42 },
    pressedDown: { transform: [{ translateY: 1 }] },

    // Lyrics / Up Next top row
    paneEdges: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 },
    thumb: { width: 56, height: 56, overflow: 'hidden' },
    topCopy: { flex: 1, minWidth: 0 },
    topTitle: { fontFamily: FONT.title, fontSize: 16, lineHeight: 20, color: p.ink },
    topArtist: { fontFamily: FONT.body, fontSize: 13, lineHeight: 17, color: p.muted },
    topTime: { fontFamily: FONT.mono, fontSize: 11, color: p.ink2 },
    topPlay: { width: 50, height: 46 },
    paneLine: { marginTop: 12, marginBottom: 4 },
    paneBody: { flex: 1, marginTop: 4 },

    // Thin progress line with minute ticks (Lyrics and Up Next panes)
    line: { height: 7 },
    lineTrack: { ...line, backgroundColor: p.rule },
    lineFill: { ...line, backgroundColor: p.ink, transformOrigin: 'left center' },
    lineTick: { position: 'absolute', top: 3, width: 1, height: 4, marginLeft: -0.5, backgroundColor: p.muted, opacity: 0.7 },

  });

  // The shared Lyrics and Up Next panes in the same type: times in a margin, sentence-case labels.
  const look: PaneLook = {
    lyricLine: { fontFamily: FONT.title, fontWeight: 'normal', fontSize: 22, lineHeight: 28, letterSpacing: -0.2, color: p.muted, opacity: 1 },
    lyricActive: { color: p.ink },
    lyricTimes: true,
    lyricTime: { fontFamily: FONT.mono, fontSize: 11, color: p.muted },
    lyricTimeActive: { color: p.lit },
    lyricNote: { fontFamily: FONT.body, fontWeight: 'normal', color: p.muted },
    lyricPlain: { fontFamily: FONT.body, fontWeight: 'normal', color: p.ink },
    emptyTitle: { fontFamily: FONT.title, fontWeight: 'normal', color: p.ink },
    emptyText: { fontFamily: FONT.body, fontWeight: 'normal', color: p.muted },
    queueLabel: { fontFamily: FONT.title, fontWeight: 'normal', fontSize: 16, color: p.ink },
    queueLabelCase: 'sentence',
    queueTitle: { fontFamily: FONT.title, fontWeight: 'normal', fontSize: 15, color: p.ink },
    queueArtist: { fontFamily: FONT.body, fontWeight: 'normal', fontSize: 12.5, color: p.muted },
    // The song playing sits on a key plate; the heading's buttons are keys that latch down when on.
    queueNowRow: { backgroundColor: p.key, borderRadius: 12, boxShadow: keyShadow },
    queueNowTitle: { color: p.ink },
    queueCount: { fontFamily: FONT.mono, fontSize: 11, color: p.muted },
    queueChip: { backgroundColor: p.key, borderRadius: 12, boxShadow: keyShadow },
    queueChipOn: { transform: [{ translateY: 1 }], boxShadow: `0px 1px 1px -1px ${p.keyLo}` },
    queueNumber: { fontFamily: FONT.mono, color: p.muted },
    queueArtRadius: 5,
    queueDuration: { fontFamily: FONT.mono, fontSize: 11, color: p.muted },
    queueTotal: true,
    queueModeColor: p.muted,
    queueModeOnColor: p.lit,
  };
  // Line on the face, in its ink.
  const volumeTone = { fill: p.ink, track: p.rule, muted: p.muted, onFill: p.face };
  return { p, s, look, volumeTone };
}

export type Kit = ReturnType<typeof makeKit>;

/** The finish behind everything, for the backdrop. */
export const faceColor = (theme: Theme) => (theme === 'light' ? LIGHT : DARK).face;

/**
 * The cover fills the width the readout column leaves, and shrinks with
 * Classic's cover on short screens (the rest of this layout needs about the
 * same height as Classic's controls).
 */
export function coverVisual(contentWidth: number, classicSize: number) {
  return {
    size: Math.round(Math.max(140, Math.min(contentWidth - READOUT_WIDTH - DECK_GAP, classicSize))),
    radius: ART_RADIUS,
  };
}

/** The skin's colours, styles and pane look for a theme and accent, built once per pair. */
export function useKit(theme: Theme, accent: string): Kit {
  // Inside the dark wells, the accent's bright (dark-theme) shade stays readable in both themes.
  const { accent: accentId } = useContext(ThemeContext);
  const litWell = accentOption(accentId).darkText;
  const litFill = theme === 'light' ? accentOption(accentId).lightFill : accent;
  const { background, glyph } = usePlayerPlayButton();
  return useMemo(() => makeKit(theme, accent, litFill, litWell, { background, glyph }), [accent, background, glyph, litFill, litWell, theme]);
}
