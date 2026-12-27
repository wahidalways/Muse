/**
 * Asks GitHub for the latest Muse release: when Check for updates is tapped,
 * and once a day by itself (settings/updatePrompt.ts) unless turned off.
 * Nothing about the listener is sent.
 */
const LATEST_RELEASE = 'https://api.github.com/repos/wahidalways/Muse/releases/latest';
const LATEST_PAGE = 'https://github.com/wahidalways/Muse/releases/latest';
const RELEASE_BY_TAG = 'https://api.github.com/repos/wahidalways/Muse/releases/tags/';

type Release = {
  tag_name?: string;
  html_url?: string;
  body?: string;
  published_at?: string;
  assets?: { name?: string; browser_download_url?: string; size?: number; digest?: string | null }[];
};

export type UpdateCheck =
  | { status: 'latest' }
  | {
      status: 'available';
      version: string;
      /** The release page. */
      url: string;
      /** The APK itself, which Muse downloads and installs; null when the release has none. */
      apkUrl: string | null;
      apkName: string | null;
      apkSize: number | null;
      /** GitHub's "sha256:..." fingerprint of the APK, checked before installing. */
      apkSha256: string | null;
      notes: string;
      publishedAt: string | null;
      cards: ReleaseCards | null;
    }
  | { status: 'none' }
  | { status: 'error' };

/** What a release card's button can do; the app owns the list. */
export type CardAction = 'try-players';
const CARD_ACTIONS: readonly CardAction[] = ['try-players'];
export type ReleaseCard = { picture: string | null; title: string; text: string; action: CardAction | null };
export type ReleaseCards = { cover: string | null; welcome: string | null; items: ReleaseCard[] };
/** One release as What's new needs it. */
export type ReleaseInfo = { notes: string; cards: ReleaseCards | null; url: string };

/** "v1.2.0" -> [1, 2, 0]. */
const parts = (version: string) =>
  version
    .replace(/^v/i, '')
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0);

/** How a version is shown: "1.1.0" reads "1.1"; "1.0.1" stays as it is. */
export const shortVersion = (version: string) => version.replace(/^v/i, '').replace(/^(\d+\.\d+)\.0$/, '$1');

/** True when `candidate` is a later version than `current`. */
export function isNewer(candidate: string, current: string): boolean {
  const a = parts(candidate);
  const b = parts(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) {
      return diff > 0;
    }
  }
  return false;
}

/** `currentVersion` is APP_VERSION; passed in so this file runs in node checks too. */
export async function checkForUpdate(currentVersion: string): Promise<UpdateCheck> {
  // A captive portal or a weak signal can hold a request open forever.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(LATEST_RELEASE, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (response.status === 404) {
      // No release published yet.
      return { status: 'none' };
    }
    if (response.status === 403 || response.status === 429) {
      return await checkByPage(currentVersion, controller.signal);
    }
    if (!response.ok) {
      return { status: 'error' };
    }
    const release = (await response.json()) as Release;
    if (!release.tag_name) {
      return { status: 'none' };
    }
    return isNewer(release.tag_name, currentVersion)
      ? {
          status: 'available',
          version: release.tag_name.replace(/^v/i, ''),
          url: release.html_url ?? '',
          ...apkOf(release),
          notes: releaseNotes(whatsNew(release.body ?? '')),
          publishedAt: release.published_at ?? null,
          cards: releaseCards(release.body ?? '', release.tag_name),
        }
      : { status: 'latest' };
  } catch {
    return { status: 'error' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * GitHub's API answers 60 times an hour per address, and a mobile network puts many people behind one: when it
 * says no, the release page's own address still names the newest version (without notes or the APK).
 */
async function checkByPage(currentVersion: string, signal: AbortSignal): Promise<UpdateCheck> {
  const { ok, url } = await fetch(LATEST_PAGE, { signal });
  const version = /\/releases\/tag\/v?([\d.]+)$/i.exec(url)?.[1];
  if (!ok || !version) {
    return { status: 'error' };
  }
  return isNewer(version, currentVersion)
    ? { status: 'available', version, url, apkUrl: null, apkName: null, apkSize: null, apkSha256: null, notes: '', publishedAt: null, cards: null }
    : { status: 'latest' };
}

function apkOf(release: Release) {
  const apk = release.assets?.find((asset) => asset.name?.toLowerCase().endsWith('.apk'));
  return {
    apkUrl: apk?.browser_download_url ?? null,
    apkName: apk?.name ?? null,
    apkSize: typeof apk?.size === 'number' ? apk.size : null,
    apkSha256: typeof apk?.digest === 'string' ? apk.digest : null,
  };
}

/**
 * Only the changes from a release's text: the install steps and license
 * lines after them ("**Install:** ...") are for the GitHub page, not the app.
 */
export function whatsNew(markdown: string): string {
  const lines = markdown.replace(/\r/g, '').split('\n');
  const stop = lines.findIndex((line) => /^\s*(?:#+\s*)?(?:\*\*|__)?\s*install\b/i.test(line));
  return (stop === -1 ? lines : lines.slice(0, stop)).join('\n').trim();
}

/** What's new in one version (for the sheet after updating): empty notes and no cards when it has no release, null when GitHub cannot be reached. */
export async function fetchReleaseNotes(version: string): Promise<ReleaseInfo | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    // Releases are tagged short ("v1.7" for 1.7.0), as shortVersion shows them.
    const response = await fetch(`${RELEASE_BY_TAG}v${shortVersion(version)}`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (response.status === 404) {
      return { notes: '', cards: null, url: '' };
    }
    if (!response.ok) {
      return null;
    }
    const release = (await response.json()) as Release;
    const body = release.body ?? '';
    return {
      notes: releaseNotes(whatsNew(body)),
      cards: releaseCards(body, release.tag_name ?? `v${shortVersion(version)}`),
      url: release.html_url ?? '',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A picture on its own line of the notes: "![Lens, Sleeve and Instrument](https://...png)", or the same
 * as a heading ("## ![...](...)"): Muse 1.5 shows a bare picture line as a "!Lens..." change, but drops
 * a heading with no changes under it, so release notes use the heading form.
 */
const IMAGE_LINE = /^(?:#{1,6}\s*)?!\[([^\]]*)\]\((https:\/\/[^)\s]+)\)$/m;

/** The notes' first picture line, shown in the update sheet's window; null when they have none. */
export function releaseImage(notes: string): { uri: string; label: string } | null {
  const match = IMAGE_LINE.exec(notes);
  return match ? { uri: match[2], label: match[1] } : null;
}

/**
 * GitHub release notes (Markdown) as plain lines for the update sheet:
 * headings kept as "## New" (the sheet groups changes under them), emphasis
 * dropped, links kept as their text, list items as bullets, runs of blank
 * lines folded, a picture line kept whole. Long notes are cut at a line.
 */
export function releaseNotes(markdown: string, limit = 4000): string {
  const lines = markdown
    .replace(/\r/g, '')
    .split('\n')
    .map((line) =>
      IMAGE_LINE.test(line.trim())
        ? line.trim()
        : line
            .replace(/^\s*#{1,6}\s*/, '## ')
            .replace(/^\s*[-*+]\s+/, '• ')
            .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
            .replace(/\*\*|__|`/g, '')
            .trimEnd(),
    )
    .filter((line, index, all) => line !== '' || (index > 0 && all[index - 1] !== ''));
  let text = lines.join('\n').trim();
  if (text.length > limit) {
    const cut = text.lastIndexOf('\n', limit);
    text = `${text.slice(0, cut > 0 ? cut : limit).trimEnd()}\n…`;
  }
  return text;
}


/** A picture named in the cards block: a plain file name in docs/releases/<version>/, or a full https address. */
const PICTURE_NAME = /^[\w-][\w.-]*\.(?:png|webp|jpe?g)$/i;

/**
 * The `<!-- muse-cards … -->` block a release keeps after its Install line (so every Muse's
 * whatsNew drops it): `cover:` / `welcome:` pictures, then `picture | title | text | action` lines.
 * Null when the release has none.
 */
export function releaseCards(body: string, tag: string): ReleaseCards | null {
  const block = /<!--\s*muse-cards\b([\s\S]*?)-->/.exec(body);
  if (!block) {
    return null;
  }
  const folder = `https://raw.githubusercontent.com/wahidalways/Muse/${tag}/docs/releases/${shortVersion(tag)}/`;
  const picture = (value: string): string | null => {
    const name = value.trim();
    if (/^https:\/\/\S+$/.test(name)) {
      return name;
    }
    return PICTURE_NAME.test(name) ? folder + name : null;
  };
  const cards: ReleaseCards = { cover: null, welcome: null, items: [] };
  for (const line of block[1].replace(/\r/g, '').split('\n')) {
    const named = /^\s*(cover|welcome):\s*(.+)$/i.exec(line);
    if (named) {
      cards[named[1].toLowerCase() as 'cover' | 'welcome'] = picture(named[2]);
      continue;
    }
    const fields = line.split('|').map((field) => field.trim());
    if (fields.length < 3 || !fields[1] || !fields[2] || cards.items.length === 5) {
      continue;
    }
    const action = CARD_ACTIONS.find((known) => known === fields[3]) ?? null;
    cards.items.push({ picture: picture(fields[0]), title: fields[1], text: fields[2], action });
  }
  return cards;
}

/** "Name: detail" (the first ": " within 40 characters) into its parts; otherwise all name. */
export function splitChange(text: string): { name: string; detail: string | null } {
  const at = text.indexOf(': ');
  const detail = at >= 1 && at <= 40 ? text.slice(at + 2).trim() : '';
  return detail
    ? { name: text.slice(0, at).trim(), detail: detail[0].toUpperCase() + detail.slice(1) }
    : { name: text, detail: null };
}

/** The plain sentence above the notes' first heading; null without one, or without headings at all. */
export function noteIntro(notes: string): string | null {
  const lines = notes
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !IMAGE_LINE.test(line));
  const first = lines[0];
  if (!first || !lines.some((line) => line.startsWith('## '))) {
    return null;
  }
  return first.startsWith('## ') || first.startsWith('• ') || first === '…' ? null : first;
}
