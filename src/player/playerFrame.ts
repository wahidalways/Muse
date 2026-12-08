import { VOLUME_ROOM } from './volumeControl';

/**
 * The full player's frame, the same in every skin, so changing skin never moves what you reach for.
 * The player body is padded 24 a side (FullPlayer's SHEET_PADDING) and starts 18 below the status bar.
 *
 * The header row: 56 tall from 10 above the body's top, so its 44 dp buttons are centred 18 below it
 * and sit 14 from the screen's edges.
 *
 * Inside each skin, the outermost buttons of a row (shuffle and repeat, the bar's first and last, the
 * heart) are pulled out by their box's padding, so their ink lines up with the title and cover.
 */
export const PLAYER_HEADER = { height: 56, marginTop: -10, marginHorizontal: -10 } as const;

/** Classic, Full-bleed and Vinyl, as in Lens: spare height opens the three gaps under the title first, up to this each. */
export const GROUP_GAP_MAX = 28;

/**
 * Classic, Full-bleed, Vinyl and Minimal: how far the volume slider drops in its room so it sits midway between the
 * buttons and the bar's icons, across its room and the `gap` under it. The icons start 41 below that (the bar's 24
 * margin, then 17 down its row); a slider's middle is 28 into its room (16, then half its 24 row), in all three looks.
 */
export function volumeDrop(gap: number): number {
  return Math.round((VOLUME_ROOM + gap + 41) / 2 - 28);
}

/**
 * Waveform's times sit 7 under its bars (its lens hangs 5 below them), Wave's and Straight's 2. This much more
 * under those two gives all three seek bars one height, so changing it never moves the buttons below.
 */
export const SEEK_EVEN = 5;

/** Height the player needs for everything except the artwork. */
const PLAYER_CONTROLS_HEIGHT = 462;
const MAX_ARTWORK_SIZE = 520;

/**
 * Classic's cover: the content width (24 a side), up to a cap for tablets, shrinking only when the screen is too
 * short for it with the header, title, seek bar, buttons and bar, and `below` (the volume slider's room).
 */
export function classicArtSize(width: number, height: number, insets: { top: number; bottom: number }, below: number): number {
  return Math.round(Math.max(160, Math.min(width - 48, MAX_ARTWORK_SIZE, height - insets.top - insets.bottom - PLAYER_CONTROLS_HEIGHT - below)));
}

/** Where the skin previews hold the song: a third of the way in. */
export const PREVIEW_AT = 1 / 3;

/** A 44 dp icon button (the heart) holding a 22 dp glyph: pulled out by this, its ink meets the edge. */
export const HEART_PULL = -11;

/** The full player's Up Next rows, with their bigger covers. One height for all, so drags count rows. */
export const PANE_ROW_HEIGHT = 64;
