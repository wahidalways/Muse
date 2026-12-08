/**
 * Minimal type is the song's words alone, no picture: the title as large as its room above the credits allows.
 * Every word must fit on one line, the whole title in eight lines and in the room's height. Sizes come from one
 * type scale, so a short title is a poster and a long one still fills its room.
 */
export const MINIMAL_TITLE_SIZES = [88, 72, 56, 40, 32];
export const MINIMAL_TITLE_LINES = 8;
const LEADING = 1.02;
const TRACKING_EM = -0.032;

/**
 * Letter widths in ems for Android's system font (Roboto) at bold, measured from the font itself and rounded up
 * to 0.05, so a phone with a slightly wider font still fits. On a OnePlus 9RT they predicted the drawn lines to
 * within 1%.
 */
const WIDTHS: [number, string][] = [
  [0.2, "'"],
  [0.25, ' ,'],
  [0.3, 'ijlI.:;![]'],
  [0.35, 'ft()"'],
  [0.4, 'r-/'],
  [0.45, '_*'],
  [0.55, 'acksvxyz?+'],
  [0.6, 'bdeghnopquEFJL0123456789#'],
  [0.65, 'BCDKPRSTVXYZ'],
  [0.7, 'AGOQU&'],
  [0.75, 'HNw%'],
  [0.9, 'mMW@'],
];
const WIDTH_EM = new Map(WIDTHS.flatMap(([em, letters]) => [...letters].map((letter) => [letter, em] as const)));
/** A letter not in the table (accents, other scripts): wider than most, so never short. */
const OTHER_EM = 0.62;
/** Chinese, Japanese, Korean and other full-width letters. */
const FULL_WIDTH_EM = 1;

function widthEm(text: string) {
  let em = 0;
  for (const letter of text) {
    em += (WIDTH_EM.get(letter) ?? ((letter.codePointAt(0) ?? 0) >= 0x2e80 ? FULL_WIDTH_EM : OTHER_EM)) + TRACKING_EM;
  }
  return em;
}

/**
 * The title size for `width` and `room`, the height of its box (both in points, already divided by the font
 * scale). An unmeasured room (0) checks the width only.
 */
export function minimalTitleSize(title: string, width: number, room = 0): number {
  const words = title.trim().split(/\s+/).filter(Boolean);
  for (const size of MINIMAL_TITLE_SIZES) {
    const perLine = width / size;
    let lines = 1;
    let used = 0;
    let fits = true;
    for (const word of words) {
      const wordEm = widthEm(word);
      if (wordEm > perLine) {
        fits = false;
        break;
      }
      const next = used === 0 ? wordEm : used + widthEm(' ') + wordEm;
      if (next > perLine) {
        lines += 1;
        used = wordEm;
      } else {
        used = next;
      }
    }
    if (fits && lines <= MINIMAL_TITLE_LINES && (room <= 0 || lines * Math.round(size * LEADING) <= room)) {
      return size;
    }
  }
  return MINIMAL_TITLE_SIZES[MINIMAL_TITLE_SIZES.length - 1];
}

/** Tight leading and tracking that scale with the size, as display type does. */
export function minimalTitleStyle(size: number) {
  return { fontSize: size, lineHeight: Math.round(size * LEADING), letterSpacing: size * TRACKING_EM };
}
