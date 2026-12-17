# Update cards: a new Update available and What's new

Date: 2026-12-17. Status: the look and the flows were approved on the mock. This document is ready to plan from.
Mock: `artifacts/update-cards/mock.html` (local, git-ignored). Its pictures come from `artifacts/update-cards/pictures.html`.

## Why

The owner called today's update sheet "slow, not fun and easy to read". Three things cause that:

- **It reads as a wall of text.** Up to 20 change lines sit under an accent hero, behind a "See all" fold.
- **It's slow.** What's new for a release with new player designs draws up to seven live players, and they glide in over 760 ms.
- **It can't show much.** A release can show only one picture, and it's squeezed into the hero.

The owner wants the sheet to be minimal and easy to read, quick and smooth, and able to show pictures of what changed. They also want the full list of changes (the "details") to carry more detail with less clutter.

## Goals

- **One idea at a time:** a few cards, each a big picture, a title and two short lines.
- **Update always in reach:** the main action is one tap away on every card, in the list, and during the download.
- **Easy-to-scan details:** every change has a short name and one line of detail, in groups you can jump between. It sits right under the cards in the same scroll, so there's no extra page and no Back button.
- **Fast and smooth:** the sheet opens as soon as the release is known. Pictures fade in as they arrive and never hold anything up. Motion runs on the UI thread and only moves or fades things.
- **Pictures made for the phone:** each card picture is 4:3 at 1200 × 900, the card's own shape. Pictures are not cropped from wide README banners.
- **One sheet for both moments:** Update available (from the daily check or Settings › Check for updates) and What's new (once, after updating).

## Non-goals

- Live player previews inside the sheet. "Try the new players" opens the existing player design picker instead.
- Any change to how the APK is downloaded, checked or installed, when the daily check runs, or the snooze rules.
- Pictures in What's new while offline. What's new keeps today's rule: it waits for GitHub, and if GitHub can't be reached it shows on the next open.
- Video or animated pictures. Translations.

## Anti-goals (failures even if it works)

- A crowded or chip-heavy sheet: rows of pills, icons on every line, hairlines everywhere.
- All-caps eyebrow labels ("UPDATE AVAILABLE", "DOWNLOADING"). The button already shows the stage.
- Anything that waits on a picture before showing or moving.
- Hard-coded lime or green. The chrome follows the accent.
- A layout that jumps between cards or states. Cards keep one height, and the row under the button keeps its space.

## Constraints

- **Stack:** React Native and Reanimated. No new dependencies; `expo-image` isn't installed, so pictures use RN `Image`. Motion uses transform and opacity only.
- **Where it runs:** the Update available sheet runs in the version the person already has. This design is first seen when updating *from* the version that ships it. Phones on 2.0 keep today's sheet for the next release. What's new runs in the new version, so it shows the new design the first time it opens.
- **Older apps read the same release text.** Whatever is added to it must be invisible or harmless to them: 2.0 reads up to 1,600 characters above the Install line; 1.5 and 1.6 read up to 1,200.
- **APK size:** pictures are never bundled in the app.
- **House rules:**
  - Popups are Muse sheets (`Sheet`), never `Alert`.
  - Versions are shown short ("2.1").
  - Dates are en-GB ("14 Dec").
  - Light mode has no dark inverse UI blocks. Pictures are media, like covers, and are exempt.
  - Muse commits only when asked.

## Approaches considered

1. **Picture cards (chosen by the owner).** Swipeable cards with the update action pinned underneath. One idea per card, pictures are cheap to draw, and it's the only option that fixes slow, fun and easy to read together.
2. **Short page with a picture strip.** Pictures at the top, three highlights in large type, the full list folded below. Closer to today: easier to read, but still a scrolling page and less fun.
3. **Keep the live player previews.** The most fun when a release brings new designs, but it's the main cost behind the slow feel, and it only works after updating.

Within (1), the details first lived on a separate pushed page with icons and group pictures. On review the owner asked for "detailed but less cluttery, smoother and faster", so the list moved into the same scroll as the cards, with names and details and no icons. **Chosen: same scroll.**

For the card pictures, two homes were considered:

- **Release assets:** they would clutter the APK download list on GitHub, which people use to sideload.
- **Files committed to the repo, loaded by their raw GitHub address (chosen):** this keeps the APK alone under Assets, and it's how release pictures already work (`docs/releases/`). This was my call; the owner can override it.

## The design

### Layout

The sheet is one surface, about 72% of the screen tall, the same as the mock's 615 of 852 dp. From the top:

1. **The handle.** It's drawn over the picture (light pill with a hairline ring) and turns to the plain handle once the picture scrolls away.
2. **One vertical scroll** holding:
   - **The cards pager** (horizontal, snapping, one card per page).
   - **The pager row:** dots on the left, "See all N changes ⌄" on the right. The dots show only when there is more than one card, the link only when the notes have changes.
   - **The change log** (below).
   - The bottom of the scroll fades out over 22 dp, to show there is more.
3. **The footer**, pinned outside the scroll: the main button and the row under it, which is always 48 dp tall.

**Remind me** stays a page that slides in over the sheet: Tomorrow / In 1 week / In 2 weeks / In 1 month / Never, with "Until 24 Dec" details. It appears only from the daily check (`canSnooze`). The sheet *moves* down to fit Remind me rather than resizing, so the change is a transform.

### Cards

Each card is a full-bleed 4:3 picture, then a text block of fixed height (140 dp at 393 dp wide):

- **Title:** 24 sp bold, one line, cut with an ellipsis.
- **Text:** 15.5 sp, two lines, cut at two lines.
- **Optional row:** facts or an action.

The **first card is the cover**. The app builds it; the release doesn't write it.

| | Update available | What's new |
|---|---|---|
| Picture | the release's `cover` picture | the release's `welcome` picture, else its `cover` picture |
| Title | "Muse 2.1 is ready" | "You're on Muse 2.1" |
| Text | the notes' intro sentence; without one, "A new version of Muse is ready." | "Thanks for updating. Swipe to see what's new." With no other cards: "Thanks for updating. Here's what changed." |
| Row | "1.5 → 2.1" and "Out 14 Dec" (calendar icon); in the Settings preview, add "Preview, nothing is saved" | none |

**The release's own cards** follow the cover, in order, at most five. A card can carry one action, chosen from a fixed list in the app. Today the list has one action: `try-players`. It shows a "Try the new players" outline button, **only in What's new**, because the older app lacks the new designs. It opens `PlayerSkinSheet` over the update sheet. An action the app doesn't know is ignored.

**Missing or failed pictures:**

- A card with no picture (`-`) shows Muse's geometric art, seeded by the card title, the same Bauhaus style as songs without covers.
- A cover with no picture shows the version number large in the accent, with the Muse bars, on the accent surface. In Update available it also shows "1.5 → 2.1".
- While a picture loads, the card shows the accent surface with a faint Muse mark. The picture fades in over 180 ms once it has loaded.
- A picture that fails to load is replaced by the art.

**Moving between cards:**

- Swipe.
- Tap the picture: the right side goes forward; the left third goes back.
- Tapping forward on the last card scrolls down to the log.
- Tap a dot.

### Change log ("the details")

Directly under the pager row, in the same scroll:

- **Heading:** "What's in 2.1" (22 sp bold), with "17 changes" under it in muted text. There's no "since 1.5": the app reads one release's notes, so "since" would be wrong for anyone who skipped a version. When a release follows pre-releases, its notes cover everything since the last full release, as 2.0's did.
- **Tabs:** a quiet row of the group titles. It sticks to the top of the sheet once reached (a hairline under it, sheet colour behind it).
  - The group being read is in the text colour, with a 2.5 dp accent underline that animates with `scaleX`.
  - Tapping a tab scrolls its group under the tabs.
  - The row itself scrolls sideways to keep the current tab in view.
  - At the very end of the scroll, the last tab lights up, because a short last group never reaches the top.
- **Groups:** a title (18 sp bold) with its count in muted text. Each change is:
  - its **name** (16 sp, medium);
  - its **detail** under it, when there is one (14.5 sp, muted, first letter capitalised).
  - There are no icons and no lines between items; spacing alone separates them.
- **End:** a quiet "The full release on GitHub" link that opens the release page.

### The footer through every state

The button changes in place, so the thing tapped is the thing that moves.

| State | Button | Row under it |
|---|---|---|
| Ready, the APK can be installed in the app | ↓ **Update** 17.8 MB (the size in regular weight) | Later │ ⌄. The ⌄ opens Remind me and shows only from the daily check. Later closes, and the daily check asks again tomorrow. |
| Ready, no APK in the release or no installer | GitHub icon, **Update on GitHub** | as above |
| Downloading | The progress bar. "Downloading" on the left, "6.8 MB of 17.8 MB" on the right in tabular figures. The fill grows with `scaleX`. The label is drawn twice, the copy inside the fill clipped to it, so it reads wherever the edge is. | Cancel download |
| Checking the file | Spinner, "Checking the file" | "Android's installer opens next" |
| Android's prompt is open | Full fill, ✓ "Tap Update in Android's prompt" | "Muse closes and opens again, updated" |
| Failed | **Try again** | The error message in red, then "Get it on GitHub instead" |
| Preview finished (Settings preview only) | Full fill, ✓ "Downloaded" | Close |
| What's new | **Next** on a card that isn't the last. **Done** on the last card, or once the person has scrolled into the log (more than about 140 dp). | Close, only while the button says Next |

- **Guarded while busy:** while downloading or checking, a tap outside or a drag can't close the sheet. The sheet gives a small 12 dp nudge instead.
- **Swiping still works:** the cards and the log scroll during the download.
- **Removed:** the old Download › Check › Install steps row. The filling button now shows that progress.

### Motion and speed

- **Opening:** the sheet rises over about 280 ms with an ease-out curve. Once, on opening, the first card's picture settles from a 1.07 scale to 1 over 800 ms. That is the sheet's one orchestrated moment.
- **Depth on swipe:** each card's text block moves `offset × 0.22 × width` beyond its card and fades to 0 by 0.7 of a page. This runs from a Reanimated scroll handler, on the UI thread, with no JS work per frame.
- **Tab underline and sticky handle:** `scaleX` and colour transitions only.
- **Pictures:**
  - When an update is found, prefetch the cover and the next card's picture.
  - When a card settles, prefetch the one after it.
  - The sheet never waits for any of them.
- **Reduced motion** (`useReducedMotion`): no depth, no settle; page changes are instant.
- **Target:** card swipes and log scrolling at the phone's refresh rate on the OnePlus 9RT, with no JS-thread work during gestures beyond the tab change.

### How a release adds cards and details

The release text keeps today's shape, with three additions.

```markdown
Muse 2.1 brings three new player designs, a new Home and a smoother app.

## ![Lens, Sleeve and Instrument](https://raw.githubusercontent.com/wahidalways/Muse/v2.1/docs/releases/2.1/players.png)

## New designs
- Lens, Sleeve and Instrument: three new player designs, joining Classic, Full-bleed, Vinyl and Minimal
- Waveform seek bar: each song's real shape, with a loupe as you scrub

## Fixed
- Next then Previous goes back to the right song

**Install:** update from inside Muse, or download `Muse-2.1.apk` below …

<!-- muse-cards
cover: update.png
welcome: welcome.png
players.png | Three new players | Lens, Sleeve and Instrument join Classic, Vinyl, Full-bleed and Minimal. | try-players
home.png | A new Home | Jump back in, your mixes, your week and your last 30 days, all on one page.
- | Smoother and lighter | Scrolling, tabs and the player run smoother, and memory stays level.
-->
```

**1. Changes are written `Name: detail`.**
- The name is the text before the first `": "`, if that comes within the first 40 characters.
- A line without one is all name; fixes are usually like this.
- Older Muse shows the whole line as one change, which still reads well.

**2. Short group titles, because they become tabs.** Up to about 14 characters: "New designs", "Smoother", "Also new", "Fixed".

**3. A `muse-cards` block after the Install line.**
- Placing it there means `whatsNew()` drops it before the notes, so every Muse version ignores it, old and new. GitHub doesn't render HTML comments either.
- Format:
  - `cover:` and `welcome:` lines name the cover pictures.
  - Each card line is `picture | title | text | action`. Use `-` for no picture; the action is optional.
  - A line that doesn't parse is skipped.
- Picture names resolve to `https://raw.githubusercontent.com/wahidalways/Muse/<tag>/docs/releases/<short version>/<name>`. A full `https://` address is used as given.
- Card title up to 28 characters; text up to 100.

**Other rules for the release text:**
- **Intro sentence:** the first plain line above the first heading becomes the cover's text in Update available. It's left out of the log.
- **Heading picture line:** keep writing one, as above, for phones still on the older sheet. The new app uses it as the cover picture only when the release has no `muse-cards` block. It never shows in the log.
- **Length:** keep the notes above Install within 1,600 characters, so 2.0 phones see them whole. The new app's own limit rises to 4,000, so a long list is never cut in the new log.
- **Pictures:**
  - 1200 × 900 (4:3), PNG or WebP, at most about 250 KB each.
  - Committed in `docs/releases/<version>/` (not in the APK) before the tag is made.
  - Composed in `artifacts/update-cards/pictures.html` (local), then saved with headless Chrome at `?p=<id>`.
  - They look the same in light and dark mode.

**A release with no block** gets a cover card only, with the heading picture if there is one, then the log. Older releases look reasonable in the new What's new.

### Data and parsing (`src/settings/updates.ts`)

- **`releaseCards(body, tag)`:**
  - Pure. Parses the `muse-cards` block from the *whole* body, before `whatsNew()` cuts it.
  - Returns `{ cover, welcome, items: { picture, title, text, action }[] }` with resolved addresses, or `null` when there's no block.
  - Keeps at most five items.
- **`checkForUpdate`:** the available result gains `cards`.
- **`fetchReleaseNotes`:** returns the cards and the release page address along with the notes, so What's new has both.
- **`releaseNotes`:**
  - Default limit 4,000.
  - Keeps `## ` headings and the `Name: detail` lines as they are.
  - The name/detail split happens where the log is drawn.
- **Intro sentence:** read from the notes as `noteGroups` already does when it skips that line. Expose it rather than dropping it.

### Themes, accent and accessibility

**Theme and accent:**
- The chrome follows the accent through the existing roles:
  - Fills (the button, the progress fill, the dots, the tab underline) use the accent fill role.
  - Text and icons (the "See all" link, the facts row's accent) use the deep tone.
  - `node scripts/check-accent.mjs` must pass.
- The sheet, text and muted colours come from the theme (light, dark, AMOLED).
- The cover art uses the accent surface.

**Screen readers and focus:**
- **Cards:** each card is one element read as "1 of 4, title, text". The pager supports the increment and decrement actions. The dots are buttons named "Card N", and the picture tap zones are extra, for sighted people.
- **Tabs:** buttons with a selected state. The current group is announced when its tab is tapped.
- **Progress bar:** `progressbar` with a value. The checking and prompt labels are polite live regions. The error uses `alert`.
- **Muted text:** at least 4.5:1 against the sheet in both themes.

### What goes away in `UpdatePrompt.tsx`

- **Showroom, FittingRoom, SkinTag and `NEW_SKINS`:** the "Try the new players" action replaces them. Their styles go too: `updateWindow*`, `updateFit*`, `updateLook*`, `updateTag*`, `updateCaption*`.
- **The old pieces:**
  - the hero with its eyebrows;
  - `ChangeList` with See all / Show less;
  - the kind icons (`GLYPH`);
  - `Steps`.
- **Kept as they are:**
  - the download and status listeners, the cancel and error handling;
  - the Remind me choices and toasts;
  - the guarded close;
  - the preview's pretend download;
  - `UpdatePrompt`'s timing.

**Settings › Preview update popup** and **Preview What's new** stay. `DEMO_UPDATE` gains demo cards whose pictures point at the four mock pictures, saved as WebP of at most 250 KB in `docs/releases/next/` and loaded by their raw address on `main`. Until the owner pushes them, the previews show the Muse art fallback, which tests that path too.

## Checks

- **`scripts/check-stats.mjs` gains asserts for:**
  - `releaseCards`: cover and welcome lines, `-`, actions, unknown actions, bad lines, the five-card limit, address resolution, and no block;
  - `whatsNew` still cutting before the block;
  - the name/detail split, including colons after 40 characters and lines without a colon;
  - intro extraction;
  - the new length limit.
- **Must pass:** `node scripts/check-accent.mjs`, TypeScript and lint.
- **In Expo Go:** both preview rows, in light, dark and AMOLED, with Lime and one mid accent.
- **On the phone:**
  - opening speed;
  - swipe and scroll smoothness;
  - the sticky tabs;
  - a slow network, where pictures fade in late and nothing waits;
  - the download running through to Android's prompt.

## Calls I made (the owner can overrule)

- Pictures live in the repo and load by their raw GitHub address, not as release assets, so the APK stays alone in the download list.
- The cards block is an HTML comment after Install, with the format above.
- Next becomes Done once the person reads the log in What's new.
- What's new now always waits for GitHub. The offline path for new designs goes with `NEW_SKINS`.
- The old steps row and the caps eyebrows are gone.
- The log heading says "N changes", with no "since": one release's notes can't speak for skipped versions. (From the builder check.)

## Left to the builder

- **Gestures:** how the sheet's drag-to-close and the inner scroll share the gesture. The sheet closes from the handle and picture area when the scroll is at the top, matching `Sheet`'s current header drag.
- **Remind me:** whether Remind me moves the sheet down (as in the mock) or keeps today's page inside `Sheet`. No visible jump either way.
- **Sticky tabs:** `stickyHeaderIndices` or a Reanimated-driven header, whichever stays smooth on the phone.
- The exact prefetch calls, and the names of new styles.
