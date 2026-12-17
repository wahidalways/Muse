/**
 * The update sheet's decisions, pure so the node checks run them: which cards it shows,
 * the change log's groups, the tab to light while scrolling, and the download line.
 */
import { formatBytes } from '../utils/format.ts';
import { noteIntro, releaseImage, splitChange, type CardAction, type ReleaseCards } from './updates.ts';

/** Update available (the older app, from the daily check or Settings) or What's new (once, after updating). */
export type SheetMode = 'update' | 'welcome';
export type Card = { picture: string | null; title: string; text: string; cover: boolean; action: CardAction | null };
export type LogChange = { name: string; detail: string | null };
export type LogGroup = { title: string | null; changes: LogChange[] };

/** The cover the app writes, then the release's own cards. */
export function buildCards({
  mode,
  version,
  notes,
  cards,
}: {
  mode: SheetMode;
  version: string;
  notes: string;
  cards: ReleaseCards | null;
}): Card[] {
  // Without a cards block, the notes' heading picture (for the older sheet) is the cover.
  const fallback = releaseImage(notes)?.uri ?? null;
  const items = cards?.items ?? [];
  const cover: Card =
    mode === 'update'
      ? {
          picture: cards ? cards.cover : fallback,
          title: `Muse ${version} is ready`,
          text: noteIntro(notes) ?? 'A new version of Muse is ready.',
          cover: true,
          action: null,
        }
      : {
          picture: cards ? (cards.welcome ?? cards.cover) : fallback,
          title: `You're on Muse ${version}`,
          text:
            items.length > 0
              ? "Thanks for updating. Swipe to see what's new."
              : logGroups(notes).length > 0
                ? "Thanks for updating. Here's what changed."
                : 'Thanks for updating.',
          cover: true,
          action: null,
        };
  // Actions open things only the new app has, so Update available (still the older app) leaves them out.
  return [cover, ...items.map((item) => ({ ...item, cover: false, action: mode === 'welcome' ? item.action : null }))];
}

/** The notes as groups of "Name: detail" changes; the intro sentence and the picture line are not changes. */
export function logGroups(notes: string): LogGroup[] {
  const groups: LogGroup[] = [];
  const hasHeadings = /^#/m.test(notes);
  for (const raw of notes.split('\n')) {
    const line = raw.trim();
    if (!line || line === '…' || releaseImage(line)) {
      continue;
    }
    if (line.startsWith('#')) {
      groups.push({ title: line.replace(/^#+\s*/, ''), changes: [] });
      continue;
    }
    if (hasHeadings && groups.length === 0 && !/^([-*•]|\d+\.)\s/.test(line)) {
      continue;
    }
    if (groups.length === 0) {
      groups.push({ title: null, changes: [] });
    }
    groups[groups.length - 1].changes.push(splitChange(line.replace(/^([-*•]|\d+\.)\s+/, '').replace(/\*\*/g, '')));
  }
  return groups.filter((group) => group.changes.length > 0);
}

export const changeTotal = (groups: LogGroup[]) => groups.reduce((sum, group) => sum + group.changes.length, 0);

/**
 * The group being read: the last whose top has passed under the sticky tabs (`stick` tall).
 * At the very end the last group lights, since a short one never reaches the top.
 */
export function activeGroup(tops: number[], scrollY: number, viewport: number, content: number, stick: number): number {
  'worklet';
  if (tops.length === 0) {
    return 0;
  }
  if (scrollY > 0 && scrollY + viewport >= content - 4) {
    return tops.length - 1;
  }
  let at = 0;
  for (let i = 0; i < tops.length; i++) {
    if (tops[i] - stick - 14 <= scrollY) {
      at = i;
    }
  }
  return at;
}

/** The download bar's fill (0 to 1) and its words; a server that sends no size gets "so far". */
export function downloadAmount(received: number, total: number): { fraction: number; text: string } {
  if (total <= 0) {
    return { fraction: 0, text: `${formatBytes(received)} so far` };
  }
  return {
    fraction: Math.min(1, Math.max(0, received / total)),
    text: `${formatBytes(received)} of ${formatBytes(total)}`,
  };
}
