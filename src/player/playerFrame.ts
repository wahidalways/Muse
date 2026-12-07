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

/** Where the skin previews hold the song: a third of the way in. */
export const PREVIEW_AT = 1 / 3;

/** A 44 dp icon button (the heart) holding a 22 dp glyph: pulled out by this, its ink meets the edge. */
export const HEART_PULL = -11;

/** The full player's Up Next rows, with their bigger covers. One height for all, so drags and the reveal scroll count rows. */
export const PANE_ROW_HEIGHT = 64;
