# Update Cards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Muse's update sheet (Update available and What's new) with picture cards. The change log sits under the cards in one scroll, and the Update button is pinned under both.

**Architecture:**
- **Pure parsing and decisions** live in `src/settings/updates.ts` (release text → notes, cards, intro, name/detail) and a new `src/settings/updateCards.ts` (which cards to show, log groups, the active tab, the download amount). Both are tested by `node scripts/check-stats.mjs`.
- **The UI** is split into three new components: the cards pager, the change log pieces and the footer. `UpdatePopup` in `src/components/UpdatePrompt.tsx` assembles them inside `Sheet`, which gains a full-bleed mode.
- **Motion** runs on the UI thread with Reanimated, using transform and opacity only.

**Tech Stack:** Expo / React Native, TypeScript, react-native-reanimated, react-native-gesture-handler, RN `Image`. Node 22.18+ runs the `.ts` checks directly.

**Spec:** `docs/superpowers/specs/2026-12-17-update-cards-design.md`. Read it first. The mock `artifacts/update-cards/mock.html` (local) shows every state.

## Global Constraints

- **Dependencies:** none new. Pictures use RN `Image`. Motion is Reanimated transforms and opacity only; no animated width, height or layout.
- **Muse rules:**
  - Commit nothing unless the owner asks, and never add a Claude co-author line.
  - Don't run EAS or GitHub Actions builds.
  - Popups are `Sheet`s, never `Alert`.
- **Versions** are shown short with `shortVersion()` ("2.1"). Dates are en-GB `{ day: 'numeric', month: 'short' }` ("14 Dec").
- **Colours** come from the theme and accent mapping in `src/theme/styles.ts`. Use base codes the mapper translates: page `colors.background`, text `colors.text`, muted `#A5A99A`, border `colors.border`, accent `colors.lime`, accent surface `#2B3821`. Never hard-code lime or green for light mode. `node scripts/check-accent.mjs` must pass.
- **Copy** is exactly as in the spec's tables. Use sentence case; no all-caps eyebrows.
- **Cards:**
  - Picture box 4:3, full-bleed.
  - Title 24 sp bold, one line. Text 15.5/22 sp, two lines. The text block is at least 140 dp, and all cards share the tallest card's height.
  - At most 5 release cards after the cover.
- **Release format:**
  - The `<!-- muse-cards … -->` block goes after the Install line.
  - Picture names resolve to `https://raw.githubusercontent.com/wahidalways/Muse/<tag>/docs/releases/<shortVersion(tag)>/<name>`.
  - Changes are written `Name: detail`, where the name is the text before the first `": "` within 40 characters.
  - The new app's notes limit is 4,000 characters.
- **Log heading:** "What's in {version}" with "{N} changes" under it, with no "since".
- **Motion values:**
  - Depth: `translateX = offset × width × 0.22`, `opacity = 1 − |offset| × 1.4`.
  - Settle: scale 1.07 → 1 over 800 ms with `EASE_OUT`, first card only, on open.
  - Picture fade: 180 ms.
  - All of it is off under `useReducedMotion()`.

## Review Focus

These are the inputs most likely to break for a real person when no other test covers them. Each line's test lives in the named task.

1. **A release with no `muse-cards` block and no picture line** (every release before this ships, and any release that forgets the block). Expect a cover card with Muse art and the right copy, then the log. Never an empty picture box. *(Task 2: `buildCards` "no block, no picture" asserts.)*
2. **Notes with no `##` headings, or headings with nothing under them** (old releases). Expect one untitled group with no tab row, and empty headings dropped. *(Task 2: `logGroups` asserts. Task 6: tabs render only when there are 2+ groups.)*
3. **A picture name that isn't a plain file name** (`../x.png`, `http://…`, a typo). The picture resolves to `null` and the card shows art instead of loading a stray address. *(Task 1: `releaseCards` asserts.)*
4. **A download whose total size is unknown (0) or overshoots.** Expect "2.9 MB so far" and a fill that never goes past full or backwards. *(Task 2: `downloadAmount` asserts.)*
5. **The scroll reaches the end before the last, short group gets to the top.** The last tab must still light up. *(Task 2: `activeGroup` asserts.)*

---

### Task 1: Read cards, intro and name/detail from a release

**Files:**
- Modify: `src/settings/updates.ts`
- Modify: `src/components/UpdatePrompt.tsx`. This is only enough to compile: `DEMO_UPDATE` and `installedRelease` gain `cards`, and the What's new effect uses the new `fetchReleaseNotes` result. Task 7 rewrites this file.
- Test: `scripts/check-stats.mjs`, in the "update checks" block.

**Interfaces:**
- Produces, in `src/settings/updates.ts`:
  ```ts
  export type CardAction = 'try-players';
  export type ReleaseCard = { picture: string | null; title: string; text: string; action: CardAction | null };
  export type ReleaseCards = { cover: string | null; welcome: string | null; items: ReleaseCard[] };
  export type ReleaseInfo = { notes: string; cards: ReleaseCards | null; url: string };
  export function releaseCards(body: string, tag: string): ReleaseCards | null;
  export function splitChange(text: string): { name: string; detail: string | null };
  export function noteIntro(notes: string): string | null;
  export function releaseNotes(markdown: string, limit?: number): string; // default limit now 4000
  export async function fetchReleaseNotes(version: string): Promise<ReleaseInfo | null>; // 404 → { notes: '', cards: null, url: '' }
  // UpdateCheck's 'available' member gains: cards: ReleaseCards | null
  ```

- [ ] **Step 1: Write the failing asserts.** Add them at the end of the update block in `scripts/check-stats.mjs`. Change the existing `fetchReleaseNotes` asserts to expect the new result shape.

```js
// Update cards: the muse-cards block after the Install line.
{
  const { releaseCards, splitChange, noteIntro, releaseNotes, whatsNew, fetchReleaseNotes, checkForUpdate } = await import('../src/settings/updates.ts');
  const raw = 'https://raw.githubusercontent.com/wahidalways/Muse/v2.1/docs/releases/2.1/';
  const body = [
    'Muse 2.1 brings new players.', '', '## New designs', '- Lens: a loupe', '', '**Install:** get the APK', '',
    '<!-- muse-cards', 'cover: update.png', 'welcome: https://x.y/w.png',
    'players.png | Three new players | Lens and Sleeve. | try-players',
    '- | Smoother | Less memory.',
    'home.png | A new Home | Your week. | dance',
    'only two | fields',
    '../evil.png | Bad path | Still a card.',
    'http://x.y/a.png | Not https | Still a card.',
    'a.png | Six | Over the limit.',
    '-->',
  ].join('\n');
  assert.deepEqual(releaseCards(body, 'v2.1'), {
    cover: raw + 'update.png',
    welcome: 'https://x.y/w.png',
    items: [
      { picture: raw + 'players.png', title: 'Three new players', text: 'Lens and Sleeve.', action: 'try-players' },
      { picture: null, title: 'Smoother', text: 'Less memory.', action: null },
      { picture: raw + 'home.png', title: 'A new Home', text: 'Your week.', action: null },
      { picture: null, title: 'Bad path', text: 'Still a card.', action: null },
      { picture: null, title: 'Not https', text: 'Still a card.', action: null },
    ],
  }, 'unknown actions dropped, short lines skipped, odd picture names become art, five cards at most');
  assert.equal(releaseCards('- One\n\n**Install:** x', 'v2.1'), null, 'no block');
  assert.ok(!whatsNew(body).includes('muse-cards'), 'every Muse drops the block with the install lines');
  assert.equal(releaseCards('<!-- muse-cards\ncover: a.webp\n-->', 'v1.0.1').cover, 'https://raw.githubusercontent.com/wahidalways/Muse/v1.0.1/docs/releases/1.0.1/a.webp');

  assert.deepEqual(splitChange("Waveform seek bar: each song's real shape"), { name: 'Waveform seek bar', detail: "Each song's real shape" });
  assert.deepEqual(splitChange('No crash after many quick skips'), { name: 'No crash after many quick skips', detail: null });
  assert.deepEqual(splitChange('A very long change line that keeps going past forty: then a colon'), { name: 'A very long change line that keeps going past forty: then a colon', detail: null }, 'a colon after 40 characters is part of the name');
  assert.deepEqual(splitChange('Sleep timer: ends at 3:00 now'), { name: 'Sleep timer', detail: 'Ends at 3:00 now' }, 'only the first ": " splits');

  assert.equal(noteIntro(releaseNotes('Muse 2.1 brings new players.\n\n## ![x](https://x.y/a.png)\n## New\n- One')), 'Muse 2.1 brings new players.');
  assert.equal(noteIntro(releaseNotes('## New\n- One')), null, 'no intro');
  assert.equal(noteIntro(releaseNotes('One\nTwo')), null, 'without headings, plain lines are changes');

  const lines = (n) => Array.from({ length: n }, (_, i) => `- Change ${String(i).padStart(3, '0')}`).join('\n');
  assert.ok(!releaseNotes(lines(150)).endsWith('…'), 'about 2,000 characters are kept whole');
  assert.ok(releaseNotes(lines(400)).endsWith('…'), 'past 4,000 the notes are cut at a line');

  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('', { status: 404 });
    assert.deepEqual(await fetchReleaseNotes('9.9.0'), { notes: '', cards: null, url: '' }, 'no release: nothing to show');
    globalThis.fetch = async () => new Response(JSON.stringify({ tag_name: 'v9.9', html_url: 'https://github.com/r', body: '- Faster\n\n**Install:** x\n\n<!-- muse-cards\n- | One | Two\n-->' }), { status: 200 });
    assert.deepEqual(await fetchReleaseNotes('9.9.0'), { notes: '• Faster', cards: { cover: null, welcome: null, items: [{ picture: null, title: 'One', text: 'Two', action: null }] }, url: 'https://github.com/r' });
    const found = await checkForUpdate('9.8.0');
    assert.equal(found.status, 'available');
    assert.equal(found.cards.items[0].title, 'One', 'the daily check carries the cards');
  } finally {
    globalThis.fetch = realFetch;
  }
}
console.log('update card checks passed');
```

In the existing block, replace the old `fetchReleaseNotes` asserts with these:
- 404 → `{ notes: '', cards: null, url: '' }`;
- 503 → `null`; offline → `null`;
- success → `.notes === '• Faster'`;
- the `asked` URL checks stay as they are.

- [ ] **Step 2: Run them and check they fail.**
  Run: `node scripts/check-stats.mjs`
  Expected: FAIL. The import fails with "releaseCards is not a function", or an assert on `fetchReleaseNotes` fails.

- [ ] **Step 3: Implement the interfaces above in `src/settings/updates.ts`.**
  - **`releaseCards`:**
    - Find `<!-- muse-cards` … `-->` anywhere in `body` and read it line by line.
    - `cover:` and `welcome:` set those fields.
    - Other lines split on `|` and are trimmed; a line with fewer than 3 fields is skipped.
    - The action is kept only when it is in `['try-players']`.
    - Stop at 5 items.
    - Picture resolution:
      - `-` or empty → `null`;
      - `https://…` with no spaces → kept as given;
      - a plain name matching `/^[\w.-]+\.(png|webp|jpe?g)$/i` that doesn't start with `.` → the raw address with `shortVersion(tag)`;
      - anything else → `null`.
  - **`splitChange`:** split on the first `": "` when its index is between 1 and 40, and capitalise the first letter of the detail.
  - **`noteIntro`:** the first plain line above the first `## ` heading. Skip picture lines and blank lines. Return `null` when the notes have no headings, or when the first content line is a heading.
  - **`releaseNotes`:** the default `limit` becomes 4000.
  - **`checkForUpdate`:** add `cards: releaseCards(release.body ?? '', release.tag_name)`.
  - **`fetchReleaseNotes`:** return `{ notes: releaseNotes(whatsNew(body)), cards: releaseCards(body, release.tag_name ?? \`v${shortVersion(version)}\`), url: release.html_url ?? '' }`.

- [ ] **Step 4: Fix the compile breaks in `src/components/UpdatePrompt.tsx`.**
  - `DEMO_UPDATE` gets `cards: null`.
  - `installedRelease(info: ReleaseInfo)` sets `url: info.url`, `notes: info.notes` and `cards: info.cards`.
  - In the `UpdatePrompt` effect: `const info = await fetchReleaseNotes(APP_VERSION)`. Then:
    - Return early when the effect is no longer active or `info === null`. That's "try again next open".
    - Save `seenVersion`.
    - Show What's new when `info.notes || info.cards`.
  - Keep `NEW_SKINS` for now; Task 7 removes it.

- [ ] **Step 5: Run the checks and check they pass.**
  - `node scripts/check-stats.mjs` → it prints "update checks passed" and "update card checks passed", and exits 0.
  - `npx tsc --noEmit` → no output.
- [ ] **Step 6: Checkpoint.** Leave the work uncommitted (Muse rule) and note the files changed.

---

### Task 2: Decide which cards to show, the log groups, the active tab and the download amount

**Files:**
- Create: `src/settings/updateCards.ts`. It's pure TS with no React Native imports, so node can run it.
- Test: `scripts/check-stats.mjs`, a new block after "update card checks".

**Interfaces:**
- Consumes: `ReleaseCards`, `CardAction`, `splitChange`, `noteIntro` and `releaseImage` from `src/settings/updates.ts` (Task 1), and `formatBytes` from `src/utils/format.ts`.
- Produces:
  ```ts
  export type SheetMode = 'update' | 'welcome';
  export type Card = { picture: string | null; title: string; text: string; cover: boolean; action: CardAction | null };
  export function buildCards(input: { mode: SheetMode; version: string; notes: string; cards: ReleaseCards | null }): Card[];
  export type LogChange = { name: string; detail: string | null };
  export type LogGroup = { title: string | null; changes: LogChange[] };
  export function logGroups(notes: string): LogGroup[];
  export function changeTotal(groups: LogGroup[]): number;
  /** Worklet-safe (starts with 'worklet'): the tab to light for a scroll position. */
  export function activeGroup(tops: number[], scrollY: number, viewport: number, content: number, stick: number): number;
  export function downloadAmount(received: number, total: number): { fraction: number; text: string };
  ```

- [ ] **Step 1: Write the failing asserts.**

```js
// Update cards: which cards, the log, the tab to light, the download amount.
{
  const { releaseNotes } = await import('../src/settings/updates.ts');
  const { buildCards, logGroups, changeTotal, activeGroup, downloadAmount } = await import('../src/settings/updateCards.ts');
  const notes = releaseNotes('Muse 2.1 brings new players.\n\n## ![Lens](https://x.y/a.png)\n## New designs\n- Lens: a loupe\n- Sleeve\n## Fixed\n- Next then Previous');
  const cards = { cover: 'https://x.y/c.png', welcome: null, items: [
    { picture: 'https://x.y/p.png', title: 'Three new players', text: 'Lens and Sleeve.', action: 'try-players' },
    { picture: null, title: 'Smoother', text: 'Less memory.', action: null },
  ] };
  const up = buildCards({ mode: 'update', version: '2.1', notes, cards });
  assert.deepEqual(up.map((c) => c.title), ['Muse 2.1 is ready', 'Three new players', 'Smoother']);
  assert.deepEqual([up[0].text, up[0].picture, up[0].cover], ['Muse 2.1 brings new players.', 'https://x.y/c.png', true]);
  assert.equal(up[1].action, null, 'Update available runs in the older app: no Try');
  const wel = buildCards({ mode: 'welcome', version: '2.1', notes, cards });
  assert.deepEqual([wel[0].title, wel[0].text], ["You're on Muse 2.1", "Thanks for updating. Swipe to see what's new."]);
  assert.equal(wel[0].picture, 'https://x.y/c.png', 'no welcome picture: the cover picture');
  assert.equal(wel[1].action, 'try-players');
  // No block: the heading picture is the cover, and no cards follow it.
  assert.deepEqual(buildCards({ mode: 'update', version: '2.1', notes, cards: null }).map((c) => c.picture), ['https://x.y/a.png']);
  // Review focus 1: no block and no picture.
  const plain = releaseNotes('## Fixed\n- One');
  assert.deepEqual(buildCards({ mode: 'update', version: '2.1', notes: plain, cards: null })[0], { picture: null, title: 'Muse 2.1 is ready', text: 'A new version of Muse is ready.', cover: true, action: null });
  assert.equal(buildCards({ mode: 'welcome', version: '2.1', notes: plain, cards: null })[0].text, "Thanks for updating. Here's what changed.");
  assert.equal(buildCards({ mode: 'welcome', version: '2.1', notes: '', cards: null })[0].text, 'Thanks for updating.');
  assert.equal(buildCards({ mode: 'update', version: '2.1', notes, cards: { cover: null, welcome: null, items: [] } })[0].picture, null, 'a block without a cover: art, not the heading picture');

  assert.deepEqual(logGroups(notes), [
    { title: 'New designs', changes: [{ name: 'Lens', detail: 'A loupe' }, { name: 'Sleeve', detail: null }] },
    { title: 'Fixed', changes: [{ name: 'Next then Previous', detail: null }] },
  ], 'the intro and the picture line are not changes');
  assert.equal(changeTotal(logGroups(notes)), 3);
  // Review focus 2.
  assert.deepEqual(logGroups(releaseNotes('- One\n- Two')), [{ title: null, changes: [{ name: 'One', detail: null }, { name: 'Two', detail: null }] }]);
  assert.deepEqual(logGroups(releaseNotes('## Empty\n## New\n- One')).map((g) => g.title), ['New']);
  assert.equal(logGroups('## New\n• One\n…')[0].changes.length, 1, 'the cut mark is not a change');
  assert.deepEqual(logGroups(''), []);

  // Review focus 5: groups at 600, 900 and 1300; the tabs cover 56 at the top; 479 visible of 1500.
  assert.equal(activeGroup([600, 900, 1300], 0, 479, 1500, 56), 0);
  assert.equal(activeGroup([600, 900, 1300], 860, 479, 1500, 56), 1);
  assert.equal(activeGroup([600, 900, 1300], 1021, 479, 1500, 56), 2, 'at the very end the short last group lights');
  assert.equal(activeGroup([], 300, 479, 1500, 56), 0);

  // Review focus 4.
  const half = downloadAmount(6_815_744, 17_825_792);
  assert.equal(half.text, '6.5 MB of 17 MB');
  assert.ok(Math.abs(half.fraction - 0.3824) < 0.001);
  assert.deepEqual(downloadAmount(3_000_000, 0), { fraction: 0, text: '2.9 MB so far' });
  assert.equal(downloadAmount(20_000_000, 17_825_792).fraction, 1, 'never past full');
}
console.log('update sheet checks passed');
```

- [ ] **Step 2: Run them and check they fail.**
  Run: `node scripts/check-stats.mjs`
  Expected: FAIL. The module `src/settings/updateCards.ts` isn't found.

- [ ] **Step 3: Implement `src/settings/updateCards.ts` with the signatures above.**
  - **`buildCards` cover copy and pictures**, exactly:
    - Update available: title `Muse ${version} is ready`. Text `noteIntro(notes) ?? 'A new version of Muse is ready.'`.
    - What's new: title `You're on Muse ${version}`. Text:
      - "Thanks for updating. Swipe to see what's new." when there are release cards;
      - otherwise "Thanks for updating. Here's what changed." when the notes have changes;
      - otherwise "Thanks for updating."
    - Cover picture with a block: update → `cards.cover`; welcome → `cards.welcome ?? cards.cover`.
    - Cover picture without a block: `releaseImage(notes)?.uri ?? null`.
  - **Release cards** follow the cover. `action` is kept only in `welcome` mode.
  - **`logGroups`:** move today's `noteGroups` rules from `UpdatePrompt.tsx`:
    - skip the intro, picture lines and `…`;
    - strip bullets and `**`;
    - drop empty groups;
    - map each change through `splitChange`.
  - **`activeGroup`:** begin with `'worklet';`. Return the last `i` with `tops[i] - stick - 14 <= scrollY`. Return the last index when `scrollY > 0 && scrollY + viewport >= content - 4`. Return 0 when no group qualifies, or the list is empty.
  - **`downloadAmount`:** `fraction` is clamped to 0…1, and 0 when `total <= 0`. The text is `${formatBytes(received)} of ${formatBytes(total)}`, or `${formatBytes(received)} so far` when the total is unknown.

- [ ] **Step 4: Run the checks and check they pass.**
  - `node scripts/check-stats.mjs` → "update sheet checks passed", exit 0.
  - `npx tsc --noEmit` → no output.
- [ ] **Step 5: Checkpoint** (uncommitted).

---

### Task 3: Give `Sheet` a full-bleed mode

**Files:**
- Modify: `src/components/Sheet.tsx`
- Modify: `src/theme/styles.ts` (add `sheetBleed` and `sheetHandleOver`)

**Interfaces:**
- Produces new optional props on `Sheet`. Existing callers are unchanged.
  ```ts
  /** No side or top padding; the drag strip (handle) lies over the content's top 28 dp. */
  bleed?: boolean;
  /** The handle drawn light (rgba(255,255,255,0.92), hairline rgba(0,0,0,0.12)), for a picture under it. */
  handleOver?: boolean;
  /** A fixed height: this share of the window (UpdatePopup passes 0.72). */
  heightRatio?: number;
  /** Moves the panel down this far in dp, animated over 280 ms with EASE_SHEET; transform only. */
  drop?: number;
  ```

- [ ] **Step 1: Implement the props.**
  - **`bleed`:** the `GestureDetector`'s child becomes an absolutely positioned strip (top 0, left 0, right 0, height 28, zIndex 2) holding only the handle, so it still drags the sheet. `sleepTimerSheet`'s horizontal and top padding is overridden to 0 with `sheetBleed`.
  - **`heightRatio`:** sets `height: height * heightRatio + HIDDEN`.
  - **`drop`:** a shared value animated with `withTiming(drop, { duration: 280, easing: EASE_SHEET })`. It's added to `dragY` in the existing `dragStyle` translateY.
  - **`handleOver`:** swaps in the `sheetHandleOver` style. The `rgba` values pass the theme mapper unchanged.
- [ ] **Step 2: Run the checks.**
  - `npx tsc --noEmit` and `npm run lint` → no errors.
  - Open any existing sheet in the web preview (`npm start`, then press `w`; Settings › Sort) and check it looks unchanged.
- [ ] **Step 3: Checkpoint** (uncommitted).

---

### Task 4: The footer through every state

**Files:**
- Create: `src/components/UpdateFooter.tsx`
- Modify: `src/theme/styles.ts`. Reuse `primaryButton`, `primaryButtonLabel`, `updateBar*`, `updateSplit*`, `updateGhost*` and `updateNote`. Add `updateUnder` (height 48, centred), `updateErrorLine` (red text, 2 lines) and `updateSize` (regular weight, opacity 0.78).

**Interfaces:**
- Consumes: `downloadAmount` and `SheetMode` from Task 2, and `formatBytes`.
- Produces:
  ```ts
  export type Stage =
    | { kind: 'idle' } | { kind: 'downloading'; received: number; total: number } | { kind: 'installing' }
    | { kind: 'confirm' } | { kind: 'demoDone' } | { kind: 'failed'; message: string };
  export function UpdateFooter(props: {
    mode: SheetMode; stage: Stage; inApp: boolean; size: number | null; canSnooze: boolean;
    /** What's new: Done instead of Next (on the last card, or reading the log). */
    done: boolean;
    onUpdate(): void; onCancel(): void; onLater(): void; onRemind(): void; onGitHub(): void; onNext(): void; onClose(): void;
  }): React.JSX.Element;
  ```

- [ ] **Step 1: Implement every row of the spec's footer table, with its exact copy.**
  - **Idle with an installable APK:** the `arrow-down` Ionicon, "Update", then the size in `updateSize`, with `accessibilityLabel` "Update, {size}".
  - **Idle with no APK or no installer:** the `logo-github` icon and "Update on GitHub".
  - **Under row when idle:** "Later │ ⌄". The ⌄ shows only when `canSnooze`; it's labelled "Remind me later" and calls `onRemind`.
  - **Downloading:** a `progressbar` labelled "Downloading the update", reading the value of `downloadAmount`.
    - The fill is an absolutely positioned, full-width, `overflow: 'hidden'` view with `translateX = (fraction − 1) × barWidth`.
    - Inside it, the second copy of the label has `translateX = (1 − fraction) × barWidth`. This reveals the label without any width animation.
    - Both are driven by one shared value, `withTiming(fraction, { duration: 100, easing: Easing.linear })`.
    - Under row: "Cancel download".
  - **Checking (`installing`):** an `ActivityIndicator` with "Checking the file". Under row: "Android's installer opens next". This label and the Confirm label carry `accessibilityLiveRegion="polite"`.
  - **Confirm:** a full fill, a checkmark and "Tap Update in Android's prompt". Under row: "Muse closes and opens again, updated".
  - **Failed:** "Try again". Under row: the stage message in red (`numberOfLines={2}`, `accessibilityRole="alert"`), then "Get it on GitHub instead".
  - **Preview finished (`demoDone`):** a full fill, a checkmark and "Downloaded". Under row: "Close".
  - **What's new:** "Next" or "Done", by `done`. The under row shows "Close" only while the button says Next.
  - The under row is always 48 dp tall, empty or not.
- [ ] **Step 2: Run the checks.** `npx tsc --noEmit` and `npm run lint` → no errors.
- [ ] **Step 3: Checkpoint** (uncommitted).

---

### Task 5: The cards pager

**Files:**
- Create: `src/components/UpdateCards.tsx`
- Modify: `src/theme/styles.ts` (add the `updateCard*` styles: picture box, text block, title, text, facts row, try button, dots, the "See all" link)

**Interfaces:**
- Consumes:
  - `Card` and `CardAction` from Tasks 1–2;
  - `museArt` and `MuseArtView` from `src/components/MuseArt.tsx`, with the person's `artSet` from `usePreferences()`;
  - `EASE_OUT` from `src/motion/motion.ts`.
- Produces:
  ```ts
  export function UpdateCards(props: {
    cards: Card[]; index: number; onIndexChange(index: number): void;
    /** Tap forward on the last card: the popup scrolls to the log. */
    onPastEnd(): void; onAction(action: CardAction): void;
    facts: { from: string; to: string; out: string | null; preview: boolean } | null;
    total: number; onSeeAll(): void;
    /** The one settle on opening (first card's picture). */
    settle: boolean;
  }): React.JSX.Element;
  /** Fetches the pictures of cards[from] and cards[from + 1]; failures are ignored. */
  export function prefetchCards(cards: Card[], from: number): void;
  ```

- [ ] **Step 1: Implement the pager.**
  - **The pager itself:** `Animated.ScrollView`, horizontal, with `pagingEnabled`, `overScrollMode="never"` and `useAnimatedScrollHandler` writing `offset`.
    - It reports a settled page with `onMomentumScrollEnd`, and calls `prefetchCards` for the next card.
    - When the `index` prop changes from outside, it scrolls to `index × width`, without animation under `useReducedMotion()`.
  - **Card:**
    - The picture box is `width × 0.75` tall, on the accent surface `#2B3821`, with the Muse bars mark at 0.35 opacity while the picture loads.
    - `Image` with `resizeMode="cover"`. Its opacity goes 0 → 1 over 180 ms `onLoad`. `onError` swaps in art.
    - With no picture, the card shows art: `MuseArtView` with `museArt(card.title, artSet)`, drawn at `size = width` and clipped to the box.
    - The cover with no picture shows the version mark instead: the bars, then the version at 128 sp weight 900 in the accent. In Update available, "from → to" follows in muted text.
  - **Depth:** each card's text block uses `useAnimatedStyle` with the Global Constraints formula, skipped under `useReducedMotion()`.
  - **Settle:** when `settle` is true, the first card's picture scales from 1.07 to 1 over 800 ms with `EASE_OUT`, once.
  - **Taps:** the picture is a `Pressable`. A tap on the left third goes to the previous card. Otherwise it goes to the next card, or calls `onPastEnd` on the last.
  - **Facts row** (the cover in Update available):
    - "{from} → {to}" with an `arrow-forward` icon;
    - the `calendar-clear-outline` icon with "Out {date}";
    - with `preview`, "Preview, nothing is saved".
  - **Try button:** when `card.action === 'try-players'`, an outline button "Try the new players" with the `expand` icon.
  - **Pager row** (44 dp):
    - Dots, only when there's more than one card. Each is a button named "Card {n}"; the current one is 20 dp wide in `colors.lime`, the others 7 dp.
    - "See all {total} changes" with `chevron-down`, only when `total > 0`.
  - **Accessibility:** each card's label is "{n} of {count}, {title}, {text}". The pager has `accessibilityActions` increment and decrement.
- [ ] **Step 2: Run the checks.** `npx tsc --noEmit` and `npm run lint` → no errors.
- [ ] **Step 3: Checkpoint** (uncommitted).

---

### Task 6: The change log pieces

**Files:**
- Create: `src/components/ChangeLog.tsx`
- Modify: `src/theme/styles.ts` (add `log*` styles: head, tabs row, tab, underline, group, change name, change detail, end link)

**Interfaces:**
- Consumes: `LogGroup` from Task 2.
- Produces:
  ```ts
  export const TABS_HEIGHT = 56;
  export function LogHead(props: { version: string; total: number }): React.JSX.Element;
  /** Render only when groups.length > 1. */
  export function LogTabs(props: { groups: LogGroup[]; active: number; onTab(index: number): void }): React.JSX.Element;
  /** Reports each group's top, relative to this block, after layout. */
  export function LogGroups(props: { groups: LogGroup[]; onTops(tops: number[]): void }): React.JSX.Element;
  export function LogEnd(props: { onGitHub(): void }): React.JSX.Element;
  ```

- [ ] **Step 1: Implement the four pieces with the spec's sizes and copy.**
  - **`LogHead`:** "What's in {version}" (22 sp bold), then "{total} changes" in muted text.
  - **`LogTabs`:**
    - A horizontal `ScrollView` on the sheet colour, `TABS_HEIGHT` tall including 18 dp top padding, with a hairline under it.
    - The tabs are buttons with `accessibilityState.selected`. The current one is in the text colour; the rest are muted.
    - Under the current tab, a 2.5 dp `colors.lime` underline animates `scaleX` 0 → 1 over 240 ms.
    - When `active` changes, the row scrolls so the tab sits 24 dp from the left.
    - A tap calls `onTab` and `AccessibilityInfo.announceForAccessibility(title)`.
  - **`LogGroups`:**
    - Each group has an 18 sp bold title with a muted count. A group with a `null` title shows no heading.
    - Each change is its name (16 sp, weight 500), then its detail when there is one (14.5/20 sp, muted).
    - Spacing only: 14 dp between changes, 22 dp before a group.
  - **`LogEnd`:** the `logo-github` icon with "The full release on GitHub", in muted text.
- [ ] **Step 2: Run the checks.** `npx tsc --noEmit` and `npm run lint` → no errors.
- [ ] **Step 3: Checkpoint** (uncommitted).

---

### Task 7: Assemble `UpdatePopup`, remove the old sheet, add demo data

**Files:**
- Modify: `src/components/UpdatePrompt.tsx`
- Modify: `src/theme/styles.ts`. Delete every `update*` style that no file references any more. Check with `grep -rn "styles.<name>" src`. Also drop deleted names from `ACTION_FILLS` and `ACTION_LABELS`.
- Modify: `src/screens/SettingsTab.tsx:423`. The "Preview What's new" subtitle becomes "Expo Go and web only: the sheet after updating".
- Create: `docs/releases/next/update.webp`, `welcome.webp`, `players.webp`, `home.webp`.

**Interfaces:**
- Consumes: everything from Tasks 1–6, `PlayerSkinSheet` (`visible`, `track`, `onClose`), and `getPlaybackController().getSnapshot().currentTrack ?? null`.
- Produces: `UpdatePopup` keeps its props (`update`, `onClose`, `canSnooze`, `demo`, `installed`). `UpdatePrompt`, `DEMO_UPDATE` and `DEMO_WHATS_NEW` keep their names.

- [ ] **Step 1: Rewrite `UpdatePopup`.**
  - **The sheet:** `<Sheet bleed heightRatio={0.72} handleOver={handleOver} drop={page === 'later' ? laterDrop : 0} guarded={busy} header={<View />} …>`.
    - Remind me is measured with `onLayout`, and `laterDrop` is `sheetHeight − (laterHeight + bottom inset)`.
  - **One `Animated.ScrollView`** with these children, in order:
    - `UpdateCards`;
    - `LogHead`;
    - `LogTabs`, when there are 2+ groups, with `stickyHeaderIndices={[2]}`;
    - `LogGroups`;
    - `LogEnd`.
    - Its bottom 22 dp fades out: an absolutely positioned `Svg` from react-native-svg (installed), `pointerEvents="none"`, holding a vertical `LinearGradient` from the sheet colour at opacity 0 to opacity 1.
  - **`UpdateFooter`** sits pinned under the scroll.
  - **The scroll worklet** (`useAnimatedScrollHandler`) computes three things and calls `scheduleOnRN` only when one changes:
    - `handleOver = y < 8`;
    - `inLog = y > 140`;
    - `active = activeGroup(tops, y, viewport, content, TABS_HEIGHT)`.
    - `tops` are a shared value: the `LogGroups` block's y plus its reported tops.
  - **Navigation:**
    - "See all" and a tap past the last card scroll to the `LogHead` y.
    - A tab scrolls to `tops[i] − TABS_HEIGHT`.
    - What's new's Next: `!inLog && index < last` → `index + 1`; otherwise close.
  - **"Try the new players"** opens `PlayerSkinSheet` over the popup.
  - **Prefetch:** when the popup opens, call `prefetchCards(cards, 0)`. Also call it when the daily check finds an update, before `setUpdate`.
  - **Kept unchanged:** the download and status listeners, `start`, `cancel`, the demo timer, the Remind me page and its toasts, and the guarded close.
- [ ] **Step 2: Remove the old sheet** (spec, "What goes away"): `Showroom`, `FittingRoom`, `SkinTag`, `ChangeList`, `Steps`, `GLYPH`, `kindOf`, `noteGroups`, `NEW_SKINS`, the hero and eyebrow code, and `GLIDE_IN`/`GROW_IN`/`RISE_IN`.
- [ ] **Step 3: Write the demo data.**
  - **Notes:** rewrite `DEMO_UPDATE.notes` in `Name: detail` form. Use the mock's `NOTES` in `artifacts/update-cards/mock.html` and the intro "The first full release since 1.5: new player designs, a new Home, and a smoother app."
  - **Cards:** set `cards` to the mock's four cards. Pictures are `https://raw.githubusercontent.com/wahidalways/Muse/main/docs/releases/next/<name>.webp`; the "Smoother and lighter" card has no picture.
  - **Picture files:** save the four `artifacts/update-cards/pictures/*.png` as WebP (Pillow `quality=82`) into `docs/releases/next/`. Check each is at most 250 KB with `ls -l`.
- [ ] **Step 4: Run every check.**
  - `node scripts/check-stats.mjs` (exit 0);
  - `node scripts/check-accent.mjs` (exit 0);
  - `npx tsc --noEmit` (no output);
  - `npm run lint` (no errors);
  - `grep -n "Showroom\|NEW_SKINS\|updateWindow\|updateFit" -r src` → no matches.
- [ ] **Step 5: Checkpoint** (uncommitted). List the changed files for the owner.

---

### Task 8: Check it in the web preview

**Files:** none changed, unless a check fails. Then fix the task that owns it.

- [ ] **Step 1: Start the preview.** Run `npm start`, open the web build (`w`), then Settings.
- [ ] **Step 2: Preview update popup**, in Light, Dark and AMOLED, with Muse Lime and Ocean Blue:
  - The cover reads "Muse 2.0 is ready". Until the pictures are pushed, the cards show Muse art.
  - Swipe, and tap both picture zones; the dots follow.
  - "See all 17 changes" scrolls to the log.
  - The tabs stick, follow the scroll, and jump on tap. "Fixed" lights at the end.
  - Update runs Downloading → Checking → Downloaded, and Cancel works mid-download.
  - ⌄ opens Remind me; the sheet moves down without a jump, and its choices close the sheet with the toast.
- [ ] **Step 3: Preview What's new:**
  - The cover reads "You're on Muse 2.0".
  - Next walks the cards and becomes Done on the last one, and also once you scroll into the log.
  - "Try the new players" opens the design picker over the sheet, and closing the picker returns to the sheet.
- [ ] **Step 4: Reduced motion.** Turn on the system setting: there's no depth and no settle, and everything still works.
- [ ] **Step 5: Report back.**
  - Screenshot each mode in both themes for the owner.
  - The on-phone checks (OnePlus 9RT: smoothness, slow network, a real install) wait until the owner asks for a build and pushes `docs/releases/next/`.
