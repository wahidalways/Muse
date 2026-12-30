# Muse 2.1.1 — Shared parts

This area is `src/components/`: the building blocks every page uses. It holds the bottom bar (tabs, search, the song in the bar), the frosted "glass" it is made of, every bottom sheet and menu, song covers and their stand-ins, the pickers used by Settings and the welcome screens, the charts and blocks on Home, the update sheet, and the small pieces (buttons, press feedback, scrolling text, rolling numbers, icons).

Sources are `path:line` inside `D:\Muse Audio`. "Elsewhere" means the file belongs to another part of the parity list and is only named here.

## 1. Features

91 items in seven groups: A bottom bar and page frame (20), B sheets and menus (14), C covers, Muse art and pictures (13), D settings building blocks and pickers (17), E update sheet and What's new (7), F charts (6), G small shared pieces (14). Sizes are in Android density-independent points unless a percentage is given. "Selection tick", "light tick" and "success buzz" are the three haptics; all are off when Settings › Haptic feedback is off.

### A. Bottom bar and page frame

**A1. Bottom bar: four tabs and Search** — The bar at the bottom of every main page. Four places, in this order: Home, Library, Collections, Settings, each with an icon and its name under it, plus Search. The open tab's icon is filled and takes the accent colour, the others are outlines. Shown on all four tabs and over the Equalizer page (app shell `src/MuseApp.tsx`); a small copy is drawn in the welcome screens' previews (`src/onboarding/previews.tsx`).
- States: the tab that is open is lit; while the Equalizer page is open, Settings stays lit (Equalizer lives inside Settings).
- Options: Settings › Appearance bar style: Blur (default) or Solid (`@muse/glass-style/v1`, elsewhere `src/theme/glassStyle.ts:11`). Blur draws the floating glass bar (A2–A5), Solid the plain bar (A6). Under Blur the glass is "frosted" on a light page and "full" on a dark page (same blur strength, different tint).
- Rules: the tab ids are `home`, `library`, `more` (shown as "Collections"), `settings`; the id `more` is kept so an older saved "start tab" still works. The four tabs are also the list other files read for names (`src/constants.ts`, `src/library/library.ts`, the welcome previews).
- Source: src/components/BottomTabs.tsx:61-66, 205-211

**A2. Glass bar at rest, "Floating" mini player** — One rounded glass pill, 56 high, 14 from each screen side, 10 above the phone's navigation bar, holding the four tabs. A separate round glass Search button (56 wide) sits to its right with an 8 gap.
- Options: Settings mini player placement `miniDock`: `floating` (default) or `joined` (elsewhere `src/settings/preferences.ts:157`). With Floating, Search is the round button beside the pill. The place of Search is read from the setting, not from whether a song is playing, so Search never moves when a song starts or stops.
- Gestures and motion: when the bar changes form (rest ⇄ folded ⇄ search) the forms cross-fade in place. The whole resting bar rises in: opacity to 1 in 240 ms, moves up from 10 to 0 in 300 ms (ease-out curve 0.23, 1, 0.32, 1); leaves: opacity to 0 in 160 ms, sinks 6 in 200 ms. A song starting or ending swaps Floating ⇄ Joined layouts with the same fade and 10-point rise.
- Rules: every form of the bar fills the same 56-high slot; forms that are away take no touches and are not read by the screen reader.
- Source: src/components/BottomTabs.tsx:147-166, 333-440, 88-137

**A3. Glass bar at rest, "Joined" mini player** — When the mini player placement is Joined and a song is loaded, the bar and the mini player are one glass card: the mini player on the top shelf, the song's progress line as the seam between the shelves, and the tab row below with Search as its fifth item (drawn like a tab, labelled "Search", never lit).
- States: with Joined chosen but no song loaded, the plain pill is shown, still with Search as the fifth item in the row (no round button).
- Rules: the card is as tall as the joined mini player plus 56; corner radius and mini height come from the mini player (elsewhere `src/player/MiniPlayer.tsx:25-29`: card corner radius 28, mini player shelf 68 high, so the card is 124 high; the small cover's corner radius is 12). The seam's progress line stops moving while the bar is folded/searching or the full player covers it. The seam has a dark groove and a 1-point light edge under it, 16 in from each side.
- Source: src/components/BottomTabs.tsx:371-378, 536-549, 1062-1063, 1224-1249

**A4. Folded bar (after scrolling down)** — Scrolling a page down shrinks the bar into three separate glass pieces with the page showing between them: a round button with the current tab's icon (accent, filled), the playing song as a pill in the middle (A9), and the round Search button on the right. Scrolling up brings the full bar back; so does tapping the tab circle.
- States: no song loaded: the middle is empty space (no glass). While searching the bar never counts as folded.
- Gestures and motion: the two circles pop: opacity in 140 ms and scale from 0.6 to 1 on a spring (damping 15, stiffness 260, mass 0.7); out: opacity 120 ms, scale to 0.6 in 140 ms. The song pill slides in from 20 to the left on a spring (damping 20, stiffness 230, mass 0.8) with a 160 ms fade; out: fades in 120 ms where it is. Pressing the tab circle shows a white/glass pill (46 wide) under the icon: fades in 90 ms, out 220 ms, and the icon sinks to 0.86 and springs back.
- Rules: when the bar folds is decided by the scroll rules elsewhere (`src/motion/barScroll.ts`: 48 points of travel one way, always full within 80 of the top). The folded pieces are built ahead, unseen: 1.7 s after launch on Home, 0.7 s on other tabs, or at once the first time the bar folds. The tab circle reads to a screen reader as "Show all tabs, now on {tab name}".
- Source: src/components/BottomTabs.tsx:348-361, 390-418, 483-527, 551-573, 101-116, 163-164

**A5. Search in the glass bar** — Tapping Search turns the bar into one glass capsule: the current tab's icon at the left (tap it to leave search), a thin engraved divider, the search field (A18) with the keyboard opened, another divider, and the word "Cancel" (tap to leave search).
- Gestures and motion: capsule cross-fades in (240 ms, rise from 10) and out (160 ms, sink 6); the field's text and the Cancel word fade in 160 ms after a 110 ms delay.
- Rules: both the tab icon and "Cancel" close search; both read as "Close search".
- Source: src/components/BottomTabs.tsx:419-436, 138-139, 529-533

**A6. Solid bar** — With bar style Solid: one opaque bar on the bottom edge (no blur, no floating, no folding, no song in the bar). Five equal items: Home, Library, Collections, Settings, Search, each icon over its name. The open tab has the filled icon and accent colour; no pill behind it. Search mode replaces the row with a search field in a pill plus "Cancel" at the right.
- Gestures and motion: tabs row and search row swap with a fade (in 180 ms, out 120 ms). No lens drag, no pill.
- Rules: pads itself by the phone's navigation bar height.
- Source: src/components/BottomTabs.tsx:218-319

**A7. Selected-tab pill and tapping a tab** — On the glass bar a pill sits under the open tab (one tab wide, 50 high): white with a 1-point top rim in Light; a faint lit glass in Dark. Tapping a tab moves the pill there at once and lights the tapped tab at once, before the new page has finished drawing.
- States: pressed tab face sinks to 0.86; when a tab becomes lit without a press (page swipe, or the lens crossing it) it dips to 0.86 in 70 ms and springs back (damping 9, stiffness 260, mass 0.6).
- Gestures and motion: pill glide spring: damping 18, stiffness 200, mass 0.8 (swings slightly past the end). The very first placement after launch jumps into place with no slide. Press spring: damping 20, stiffness 500, mass 0.5.
- Rules: the tapped tab stays lit only until the real tab changes (so pressing Back or swiping back does not re-light it). The pill is hidden until the row has been measured.
- Source: src/components/BottomTabs.tsx:68-75, 140-145, 586-633, 813-903, 955-959, 1065-1101

**A8. Lens drag across the tabs** — Dragging a finger sideways along the tab row (glass bar only) pops a clear "lens" droplet up under the icons. It follows the finger, the tab under it lights, icons near it swell, and letting go opens the tab under the lens.
- Gestures and motion: starts after 14 points sideways (so a slightly sliding tap stays a tap). Lens is 1.4 tabs wide and 70 high (taller than the row). It fades in over 130 ms and pops from 0.72 to full size on a spring (damping 14, stiffness 320, mass 0.6). It follows the finger on a spring (damping 26, stiffness 520, mass 0.5), kept inside the row. It stretches with finger speed: up to 10 % wider (speed ÷ 2400, capped at 0.1) and 60 % of that flatter. The icon right under the lens grows up to 30 %, falling off to nothing about 0.55 lens-widths away. The pill fades out as the lens fades in. On release: lens fades in 200 ms and shrinks to 0.8 in 240 ms; the pill glides to the chosen tab.
- Rules: a light "selection" tick (if Haptic feedback is on) each time the lens moves onto another tab. If the drag is cancelled, the pill glides back to the open tab and nothing changes. The Search item is not part of the lens area.
- Source: src/components/BottomTabs.tsx:156-166, 675-696, 904-973, 1034-1060

**A9. The song in the folded bar** — The middle pill of the folded bar is a small mini player: cover (40), title, artist, play/pause button, next button, and a thin progress line along the bottom.
- States: buffering shows a small spinner in place of play/pause. Artist line falls back: artist → album artist → album → folder name → "Unknown artist". Title and artist are one line each, cut with "…".
- Gestures and motion: tap the cover/title area to open the full player; swipe it left/right to change song; swipe up to pull the full player open (shared with the floating mini player, elsewhere `src/player/useTrackSwipe.ts`). The Next button slides the song out the same way a swipe does. Buttons sink to 0.92 with a light tick.
- Rules: 320 ms after it slides in (`SETTLED_MS`, elsewhere `src/player/MiniPlayer.tsx:33`) it records where it and its cover are on screen, so the full player grows from and closes back into this pill. Its cover hides while the big cover is in flight, except with the "Minimal" player look, which flies no cover. The whole pill hides once the player sheet is a quarter of the way open (`SHEET_OPAQUE_AT` 0.25, elsewhere `src/player/playerTransition.ts:32`). Progress line rests while hidden or covered by the full player.
- Source: src/components/BottomTabs.tsx:698-811

**A10. Home's own tab icon** — Home is not a stock icon: a soft rounded house with three small level bars as its door. Selected: a filled house with the bars cut out (the glass shows through). Not selected: house outline (stroke 1.9) with solid bars. Other tabs use Ionicons (`musical-notes`, `albums`, `settings`, `search`, each with `-outline` at rest).
- Source: src/components/BottomTabs.tsx:1107-1138

**A11. Floating mini player hides while the bar is folded** — A wrapper around the floating mini player: when the bar folds (the song is then in the bar) it fades out in 160 ms and drops 16 in 200 ms, and takes no touches. Used by the app shell and the mini player.
- Source: src/components/BottomTabs.tsx:1140-1151

**A12. Dock slides away while Library is picking songs** — When Library enters "select songs" mode, the whole dock (mini player and bar) fades (160 ms out, 220 ms in) and slides 72 down (260 ms, ease-out), so Library's own selection bar can sit there. Its measured height stays, so nothing on the page jumps.
- Source: src/components/BottomTabs.tsx:1153-1170

**A13. Tab pages stay alive and dissolve into each other** — Each of the tab pages is built the first time it is opened (or ahead of time when "warm") and then kept, hidden, so coming back is instant and keeps the scroll position. Switching by tap dissolves in 180 ms (ease-out); the upper page of the two fades while the lower stays whole, so the empty background never shows. After a page swipe the old page vanishes at once (it already slid away).
- States: with the phone's "remove animations" setting on, switches are instant.
- Rules: a hidden page takes no touches, is not read by the screen reader, stops redrawing when playback changes, and after its fade is taken out of drawing altogether.
- Source: src/components/TabLayer.tsx:9-119

**A14. "Page can be seen" signal** — A page tells everything inside it whether it can be seen (false on a hidden tab or under the full player). Looping animations use it to rest: the equalizer bars (G4), Library, the Home board, the full player's countdown.
- Source: src/components/TabLayer.tsx:12-16, 53, 108

**A15. Glass (the frosted material)** — The material of the floating bar, the floating mini player, and glass pieces in the welcome previews and the Lens player look. It blurs whatever scrolls behind it, adds a thin tint, a faint even edge line and a shadow.
- States: Light: light tint, fill white-ish at 30 %, edge black at 7 %, shadow "0 8 24 black 12 %". Dark: thinnest dark material, black fill at 25 %, edge white at 6 %, shadow "0 1 2 black 45 % + 0 12 32 black 50 %". AMOLED dark: fill 30 %, edge 10 %, no shadow. Solid style: no blur at all. A "close shadow" variant (0 1 6) for glass sitting right above other glass (the floating mini player over the tabs). A "bare" variant draws no glass, only its contents.
- Rules: blur strength 80 of 100 in both blur styles. Real blur only on Android 12 and newer; older phones get the tint alone. Lines inside glass are "engraved": Light groove dark 13 % with a white 90 % edge; Dark groove black 42 % with white 8 % edge; AMOLED a single white 12 % line. The accent colour is used only for the selected tab; glass itself is neutral.
- Source: src/components/Glass.tsx:7-224

**A16. Page top row (back button + title)** — On Settings pages, Collections lists and the set-up screens: one row with a round back button and the page title beside it, with an optional small second line. Title and subtitle are one line each.
- Rules: back button reads as "Back" unless the page gives another label. Used in `src/screens/MoreTab.tsx`, `src/screens/SettingsTab.tsx`, `src/screens/SetupScreens.tsx`.
- Source: src/components/PageBar.tsx:7-50

**A17. Swipe a song row for Play next / Add to queue** — In Library, a song row can be dragged sideways. Dragging right uncovers "Play next" (arrow icon) on the left; dragging left uncovers "Add to queue" (plus icon) on the right. Past the arming point the strip fills with the accent colour and the words turn to the on-accent colour; letting go then does the action. Letting go earlier does nothing.
- States: switched off while Library is selecting songs (rows stay in place).
- Gestures and motion: starts after 14 points sideways (before the page-wide tab swipe at 24, which it holds off while it runs); gives up if the finger moves 10 up or down first. The row follows the finger for 116 points, then only 22 % of further movement. Arms at 84. The action's icon and words fade in between 8 and about 50 points and grow from 0.85 to full size by 84. The accent fill and the colour change take 120 ms. On release the row slides back in 260 ms (ease-out).
- Rules: a light tick when it arms (either side). The strip is built only while a swipe is running and removed 460 ms after the row is back.
- Source: src/components/SwipeQueue.tsx:19-173

**A18. Search field (inside)** — The inside of every search box: a small magnifier, the text, and a round "x" that appears once something is typed and clears it. Used in the bottom bar's search, Library, Collections and Settings search.
- States: empty shows the hint "Songs, artists, albums" (pages can pass their own hint); with text shows the clear button.
- Rules: auto-correct off; keyboard's enter key says "search"; the cursor is the accent colour; can open with the keyboard already up.
- Source: src/components/SearchInput.tsx:7-62

**A19. Press feedback on everything tappable** — Muse's own button behaviour, used by about 40 files. A tapped thing sinks as the finger lands and springs back with a little bounce. How far depends on its size: small things (under 56 on the short side) to 0.92, ordinary to 0.96, wide things (over 70 % of the screen width) to 0.98, and things taller than 40 % of the screen not at all. Rows whose pressed look is a different background colour do not shrink; the colour fades in over 120 ms instead.
- Options: each use can force one kind: scale, highlight or none.
- Gestures and motion: sink spring 160 ms with no bounce; release spring 420 ms with damping ratio 0.55 (both follow the phone's reduce-motion setting).
- Rules: every press also records the touch point, which pages that open from it use as the spot to grow from (elsewhere `src/motion/origin.ts`).
- Source: src/components/Pressable.tsx:20-109

**A20. Button with a tick (player buttons)** — A button that gives a light haptic tick on touch-down, sinks to 0.92 and springs back. Used for play/pause/next in the bar, the mini player, the full player and its looks, and on the Home board and profile sheet.
- Rules: stays pressed while the finger strays up to 16 outside it. Tick only if Haptic feedback is on.
- Source: src/components/PressableScale.tsx:18-59

### B. Sheets and menus

**B1. Bottom sheet (the frame of every sheet)** — A panel that rises from the bottom over a dimmed page. At its top: a small grab handle, a small capital line ("eyebrow"), a one-line title, and a round "x" (or a worded button such as "Done"). The page behind steps back while a sheet is up and comes forward as it closes. Used by every sheet in the app: song menu, sort, playlist pickers, cover sheets, palette, app icon, update, equalizer sheets, sleep timer, queue, player look, Library and Collections sheets, Home's customize and profile sheets.
- States: normal (as tall as its content, at most 88 % of the screen); "tall" (always 88 %); fixed share of the screen; "bleed" (no padding, content runs to the edges, only a 28-high drag strip with the handle lies over the top); light handle for sitting over a picture; custom header in place of eyebrow/title/close; "guarded" (unsaved changes); "drop" (the sheet is pushed down by a given distance without resizing, animated over 280 ms on the sheet curve 0.32, 0.72, 0, 1).
- Gestures and motion: rises from below the screen in 340 ms on the sheet curve; the dim backdrop fades. Drag the top (handle and title area) down: starts after 8 points down, gives up if the finger goes 20 sideways. The sheet follows the finger down; pulled up it stretches a little (rubber band over a 48-point hidden skirt). Let go: if where the flick would land (travel + speed-based coast) is past one third of the sheet's height, it slides away in 180 ms (ease-out) and closes; otherwise it springs back (400 ms, damping ratio 0.8, carrying the finger's speed). The page behind follows the drag (comes forward as the sheet goes down).
- Rules: closes by drag, tapping outside, the close button, or the phone's Back. Guarded sheets spring back instead of sliding away and ask the page first. Title is one line. Bottom padding is at least 20 or the navigation bar height. When the keyboard opens, the sheet lifts by exactly the overlap so a text field sits right on the keyboard (B12). Several sheets open at once keep the page stepped back until all close.
- Source: src/components/Sheet.tsx:14-213; src/motion/depth.ts:10-18 (elsewhere)

**B2. Sheet row** — One tappable line in a sheet: an icon, a label, and an optional quiet detail at the right. Used in the song menu, playlist pickers, cover picker, Library tabs sheet, and by the player, queue, Library, Collections and profile sheets.
- States: normal; pressed (background lights); danger (label in the danger colour); disabled (dimmed, not tappable, its detail says why).
- Source: src/components/Sheet.tsx:215-250

**B3. Confirm sheet (questions and notices)** — Muse's replacement for the grey system pop-up. A sheet with an eyebrow and title, an optional round badge with an icon, a message, optional extra content, and one or two buttons side by side: a quiet one on the left ("Cancel" unless the caller names it or removes it) and the main one on the right. Used by the app shell, welcome screens, Equalizer page, Collections, profile sheet, Settings and the cover sheets.
- States: one button (a plain notice) or two; main button in the brand style, or a red outline when the action removes or replaces something; with or without badge.
- Rules: it closes itself first and then runs the action, so a follow-up (file picker, toast) never sits under it. The last question stays drawn while the sheet fades away.
- Source: src/components/ConfirmSheet.tsx:8-80

**B4. Song menu ("SONG" sheet)** — Everything you can do to one song. Opened by long-pressing any song row or the mini player (app shell `src/MuseApp.tsx`) and from the full player (`src/player/FullPlayer.tsx`). Eyebrow "SONG", title is the song's title. Top block: cover (52), a line "artist · album" (or "Unknown artist" when both are missing), and five stars to rate (B11). Then the rows, in this order:
  1. "Play next" — hidden when this song is the one playing. Closes the sheet and queues the song right after the current one.
  2. "Add to queue" — hidden when this song is the one playing. Closes the sheet and adds the song to the end of the queue.
  3. "Add to favorites" / "Remove from favorites" (heart outline / filled) — always shown; toggles, sheet stays open.
  4. "Add to playlist" — always shown; swaps the sheet's content to the playlist list (below).
  5. "Change cover" — always shown; closes the sheet and opens the cover sheets for this song (C-section, "Change cover").
  6. "Song info", detail "Tags and file" — always shown; swaps the sheet's content to Song info (B5).
  7. "Remove from {playlist name}" (danger) — only when the menu was opened from inside a playlist; removes the song from that playlist and closes.
  8. Extra rows from the opener — the full player adds its own player rows here (see `src/player/FullPlayer.tsx`).
  9. "Delete from phone" (danger) — always shown. Detail says what will happen: "Moves the file to the trash" (ordinary phone songs), "Removes the file" (songs from a picked folder, ids starting `doc-`), or "Sample song" (built-in demo songs, which cannot be deleted). Closes the sheet and hands the song to the app's delete flow, which asks to confirm.
- States: the main list scrolls if the player's extra rows make it taller than the screen. Can open straight on Song info.
- Playlist list inside the menu: heading "ADD TO PLAYLIST"; first row "New playlist" (plus icon) opens the name sheet (B8) titled "New playlist" with button "Create and add", which creates the playlist, adds the song and closes everything; then one row per playlist with its song count ("1 song", "12 songs", "1,234 songs"). A playlist that already holds the song shows a check and "Added"; tapping it removes the song, tapping another adds it. The sheet stays open, so several playlists can be ticked.
- Rules: each opening starts on the main actions. While the name sheet is up the song sheet is hidden, and comes back if the name sheet is closed without creating.
- Source: src/components/SongMenu.tsx:24-229

**B5. Song info** — Inside the song menu: three groups of label/value lines. Values can be selected and copied (for example the folder path).
  - "SONG": Title; Artist (or "Unknown"); Album (or "Unknown"); Album artist (only when present and different from the artist); Genre, Year, Track (only when present); Length (only when longer than 0).
  - "FILE": Format (shows "Reading..." until the file has been read; "Unknown" if nothing can be told); Size (only when known); Output (only while this song is the one playing and sound is going out: where and how it plays, for example Hi-Res or bit-perfect); File name; Folder (the path without the file name, or the folder's name); Added and Changed (dates, only when known).
  - "LISTENING": Plays — a play count, or "Not played yet".
- Rules: missing tags are left out, not shown as blanks; artist and album always show. Format, size and output text come from elsewhere (`src/utils/format.ts`, `src/playback/output.ts`, `src/player/readAhead.ts`).
- Source: src/components/SongInfo.tsx:14-100

**B6. Sort sheet** — For choosing how a list is ordered, in Library and Collections. On top, a two-choice switch labelled "Order" whose words fit the current sort (for example "A to Z" / "Z to A", "Newest first" / "Oldest first"; a list can give its own words). Below, one row per way to sort, with an optional small hint; the current one is highlighted with a check, the others show an empty circle.
- Rules: tapping a different sort applies it in its usual direction (per kind, elsewhere `src/library/sortTracks.ts`) and closes. Tapping the current sort just closes. Tapping an order applies it and closes. Eyebrow is "LIBRARY" unless the page gives another; the title comes from the page ("Sort songs", "Sort albums"…).
- Source: src/components/SortSheet.tsx:15-117

**B7. Add several songs to a playlist** — Opened from Library for a selection or an album. Eyebrow "ADD TO PLAYLIST"; the title is the song's title when there is one song, otherwise the count ("12 songs"). Rows: "New playlist" (opens the name sheet with "Create and add"), then every playlist with its song count. Tapping one adds all the songs, shows the toast "Added to playlist" with the playlist's name under it, and closes.
- Rules: songs already in the playlist are skipped (handled by the playlist store). Unlike the song menu's list, this one does not mark playlists that already hold the songs.
- Source: src/components/PlaylistPickerSheet.tsx:12-65

**B8. Name a playlist** — A small sheet with eyebrow "PLAYLIST", a title given by the opener (for example "New playlist"), one text field (hint "My playlist") with the keyboard already open, and one main button whose words the opener sets ("Create and add", etc.). Used by the song menu, the playlist picker, the queue ("save queue", `src/player/QueuePane.tsx`) and Collections (new / rename).
- States: can open pre-filled (rename). Empty name on save shows "Give your playlist a name first." under the field; the line goes away on the next keystroke.
- Rules: at most 60 characters; spaces at both ends are trimmed; the keyboard's Done key saves; the field starts fresh every time it opens.
- Source: src/components/NamePrompt.tsx:7-76

**B9. Add songs to this playlist (search and tick)** — Opened from a playlist's page in Collections. A tall sheet: eyebrow is the playlist's name in capitals, title "Add songs". A search field (hint "Search songs, artists, albums"), then every playable song as a row with cover (40), title, artist (or "Unknown artist") and a tick box; and one button at the bottom.
- States: songs already in the playlist show ticked, say "Already added", and cannot be tapped. Button reads "Add songs" with nothing ticked, "Add 3 songs" (count) otherwise. Tapping the button with nothing ticked shows "Tick at least one song to add." above it; it clears on the next tick.
- Rules: search matches every typed word against each song (word index elsewhere, `src/library/search.ts`); the list does not jump while filtering; tapping a row while the keyboard is up ticks it without first closing the keyboard. Closing (any way) clears the search and the ticks. Adding closes the sheet; no toast.
- Source: src/components/AddSongsSheet.tsx:14-130

**B10. Library tabs sheet** — Chooses which two tabs follow Songs in Library. Eyebrow "LIBRARY", title "Tabs", an explaining line, then three rows: "Songs, Albums and Artists", "Songs, Albums and Folders", "Songs, Artists and Folders". The current one has a check and "Shown". Opened by holding a Library tab, or from Settings › Library.
- Rules: tapping another choice saves it (with a selection tick) and closes; tapping the current one just closes. The view left out is reachable in Collections › Browse.
- Source: src/components/LibraryTabsSheet.tsx:9-42

**B11. Star rating** — Five stars in a row. Tapping a star sets that rating; tapping the current rating again clears it. Filled stars take the accent colour, empty ones are muted outlines. Shown in the song menu (size 22) and in Collections (`src/screens/MoreTab.tsx`). A helper writes a rating as text ("★★★★") for list rows in Collections.
- Rules: for a screen reader it is one control, "Your rating", "N of 5 stars" or "Not rated", changed by swiping up or down (0 to 5).
- Source: src/components/StarRating.tsx:7-45

**B12. Sheets lift above the keyboard** — When the keyboard opens under a sheet (or the search field in the app shell), the content is raised by the real overlap between its bottom and the keyboard's top, and set back when the keyboard closes.
- Rules: measured, not taken from the keyboard height, because some phones already shrink the window for the keyboard (adding the height would lift twice). Padding meant for the navigation bar is allowed to sit under the keyboard.
- Source: src/components/useKeyboardLift.ts:8-41

**B13. Toast (short confirmation)** — A small dark card with an icon, a one-line message and an optional quieter second line (usually the song or playlist it was about). Appears over everything except sheets. Shown from many places: queue actions, playlist picker, folder picker, app icon sheet, update sheet, player, Collections, Settings, welcome screens, library preparation.
- States: one at a time; a new one replaces the old. Sits just above the dock normally; while the full player is open it drops in from the top under the player's header instead. Light theme: near-black card (#1F1F23) with light text; Dark: raised grey card (#2A2B2E).
- Gestures and motion: stays 2.0 s, or 2.6 s when it has a second line. In: fades in 140 ms, rises 18 (or drops 18) and grows from 0.92 on a spring (420 ms, damping ratio 0.78). Out: fades and shrinks to 0.96 in 140 ms. Cannot be touched.
- Rules: default icon is a check. A screen reader hears it once ("title, detail").
- Source: src/components/Toast.tsx:8-115

**B14. Heart button** — A heart on a song: outline and muted when not a favourite, filled and accent when it is. Used by the full player and its looks. Tap toggles.
- Gestures and motion: sinks to 0.88 while pressed. On adding, the heart jumps to 0.55 and springs back past full size (450 ms, damping ratio 0.45). Removing only changes the icon. Touch area 44 × 44 plus 10 around; stays pressed up to 16 outside.
- Rules: reads as "Add {title} to favorites" / "Remove {title} from favorites".
- Source: src/components/FavoriteButton.tsx:12-70

### C. Covers, Muse art and pictures

**C1. Song cover** — The square picture of a song, used on every page that shows a song: Library rows, Home, Search, the queue, the mini player, the bar, the full player and all its looks, sheets, share cards, the welcome previews. It shows, in this order of preference: a cover the owner chose for this song in Change cover; else the cover stored in the song's file; else "Muse art" drawn for it (C3).
- States: cover found; cover still being read (the tile stays plain, so bright Muse art never flashes before a real cover); no cover (Muse art); Muse art for every song (setting); small list copy vs. the cover exactly as stored (player and full-size view, where quality is never reduced).
- Options: Settings › Artwork style `artworkStyle`: `covers` (default) or `generated` ("Muse art for every song": no cover is read at all). Muse art style `artSet` (default `shapes`). "Best cover in the file" `bestFileCover` (default on): the list copy is made from the best picture inside the song's file instead of Android's own album picture.
- Rules: corner radius is 8.5 % of the size, never under 10 or over 24, unless the page gives one. Covers 140 or larger (outside the player) get the large-cover shadow style. In the player the full copy is drawn over the small one, so the cover never goes blank while the big one loads. Rows whose cover is at most 192 pixels wide use an extra-small copy that loads several times faster. Pictures appear with no fade (recycled rows would flash). A picture that fails to load gets one more try after the phone has been asked to make the file again (covers live in the cache, which Android can empty while Muse runs); after two failures Muse art shows. Covers are remembered per song, not per album, because Android lumps untagged songs of a folder into one album although each file can carry its own cover. Covers arriving within 120 ms of each other appear together. Pictures are decoded at the size shown (×1.25 in the player); only the zoomable full-size view keeps every pixel. Screen readers hear "{album or title} album cover"; Muse art is skipped by screen readers.
- Source: src/components/AlbumArtwork.tsx:14-73, 109-143, 215-297, 314-428

**C2. Covers made ahead and kept** — So lists never open with blank tiles: a list cover saved earlier shows at once on the next start while the phone is still asked for it; and after the library is ready Muse makes the list covers no row has asked for yet, one at a time, only while the screen is left alone.
- Rules: at most the first 2,000 songs are made ahead (about 60 KB each; the phone keeps up to 300 MB of them, trimmed by the native side). One cover every 32 ms at the fastest, pausing while the screen is touched (1.5 s quiet time, elsewhere `src/utils/useBuiltInSteps.ts`). Nothing is made ahead when Muse art is on for every song. A record of what was made is kept beside the covers and written every 50 covers and at the end: per song and file date, "from the file's best picture", "from Android's own", or "has none" (then Muse art shows at once). A song whose file changed is asked for again. Progress and "done" are reported to the caller (library preparation, `src/library/getReady.ts`). The memory of covers can be wiped (Settings › Storage, through `src/library/appCache.ts`) or forgotten for one song after its file changed (`src/library/coverFiles.ts`). Before a song change the player can read the next cover ahead and ask whether it is ready (`src/player/SongStage.tsx`, `useTrackSwipe.ts`).
- Source: src/components/AlbumArtwork.tsx:32-45, 75-107, 122-213

**C3. Muse art (drawn covers)** — Covers Muse draws itself for songs that have none, or for every song if chosen. Each album always gets the same picture (worked out from its name: the album, else the folder name, else the title). Five styles:
  - Shapes — "One bold shape on a colour field": one of six shapes (circle, triangle, a band, ring, 3×3 dots, a side bar) in one of ten colour pairs.
  - Bauhaus — "Quarter circles in primary colours": a 2×2 grid; each cell has a background and a quarter circle, half circle, small circle or nothing, from five colours (cream, black, red, blue, yellow).
  - Stripes — "Retro bands of colour": four bands from one of eight four-tone palettes, either order, uneven widths (0.6–1.4), across (70 %) or upright (30 %).
  - Orbit — "Rings rising like a sunset": three nested discs from a palette, centred at one of five spots (bottom middle, bottom left, top right, centre, lower left).
  - Letter — "The album's first letter, set large": the first letter or digit of the name in capitals ("#" if none), 66 % of the tile high, heaviest weight, on a colour pair.
- Rules: the picture's background colour is also the colour things that "follow the art" take (the full player's tint and accent, elsewhere). The same style list (names and one-line hints) is shown in Settings and the welcome screens. Small preview tiles of Muse art are used in the style sheet, welcome screens and previews.
- Source: src/components/MuseArt.tsx:4-311; src/components/AlbumArtwork.tsx:299-312

**C4. Muse art as a picture file (lock screen)** — Muse art is drawn by the app, not stored, so when the lock screen / notification needs a picture, Muse draws the art off-screen at 1024 × 1024 and saves it as a PNG, once per design per session.
- Rules: the lock screen never waits more than 3 s for it (it gets no picture then). Several requests for the same design share one job. A picture already made this session is returned at once.
- Source: src/components/MuseArtCapture.tsx:6-107 (used by `src/playback/lockScreenArtwork.ts`)

**C5. Cover collage** — A square made of up to four covers from different albums in a 2×2 grid; with fewer than four different albums, one big cover; with no songs, a soft tile with a muted icon (a note unless the page gives another), 24 % of the tile's size. Used in Library, Collections, Search, Home and its detail sheet.
- Options: a "single" form shows just the first cover (one picture to load instead of four).
- Rules: songs without an album tag each count as their own album.
- Source: src/components/CoverCollage.tsx:11-58

**C6. Mix cover** — A Home mix's cover: the photo picked for it, else a collage of the song covers picked for the mix (default corner radius 14). When Muse art is on for every song, the collage (in Muse art) shows instead of the photo; the photo stays saved.
- Source: src/components/CoverCollage.tsx:60-77

**C7. Playlist cover** — A playlist's cover (also its banner): its photo; else the cover of the one song chosen for it; else a collage of its songs (default corner radius 12). When Muse art is on for every song the photo is not shown.
- Source: src/components/CoverCollage.tsx:79-106

**C8. Change cover sheet** — Opened from the song menu ("Change cover") and from the full-size view. A tall sheet: eyebrow "ARTWORK", title "Change cover", a "Done" button. From top to bottom:
  1. The song's current cover, large (184, corners 18). Hold it for a second to see it full size (C10).
  2. One line: the title in bold, then " · artist" when known.
  3. "Hold the cover to see it full size".
  4. Only when Muse art is on for every song: "Muse art is on for every song (Settings › Artwork). Your choice here shows when that is off."
  5. "Tap a cover to use it", and (when the phone can write covers into files) the note "A download or photo is saved in the song too, so other players show it. For the song playing now, that happens after it."
  6. A grid, three tiles a row, each with a name under it:
     - "Original" — the file's own cover (or Muse art when the file has none). In use when nothing else was chosen.
     - One tile per other picture stored in the file, named by its kind: "Front cover", "Back cover", "Booklet", "Disc", "Artist", "Band", "Band logo", "Label logo", otherwise "In the file". The picture already shown as Original is left out, and so is a cover Muse itself wrote into the file.
     - "Muse art" — the drawn cover in the current style.
     - "Your photo" — a plus sign, or the photo in use. Opens the phone's photo picker with a square crop; tapping again picks another.
     - "Saved" with "Hold to remove" under it — one tile per picture saved earlier for this song (earlier downloads etc.); the one currently shown as "Your photo" or as a file picture is not repeated here. Tap to use; hold to remove.
  7. "Found online": a search row (magnifier, text field pre-filled with the artist and album — or the title when there is no album —, an "x" that clears the words and puts the cursor back in the field, and a "Search" button), then the results as the same kind of tiles, named by album with the artist under it.
- States: the tile in use has an outline, a check badge and its name in the accent colour. A tile being saved is dimmed with a spinner and cannot be tapped. Online: six plain placeholder tiles while looking; "You're offline" + "Connect to the internet to see more covers." + a "Try again" link; "No covers found" + "Try fewer words, such as just the artist and album."; save failure line "Could not save that cover. Please try another one." at the bottom.
- Rules: one tap uses a cover for this song at once (with a selection tick). Tapping the tile already in use does nothing, except "Your photo", which always opens the picker. Online covers are looked up as the sheet opens; a search typed meanwhile wins over the first lookup, and only the latest search's answer is shown. An online cover is downloaded at full size and saved inside Muse first; a download or photo is then also written into the music file (for the playing song, after it finishes; elsewhere `src/library/coverFiles.ts`). Choosing Original while Muse's own cover is still inside the file shows a copy of the file's first own picture until Muse's is taken out again; if the file has no other picture, Muse art is used. Removing a saved cover asks first: "Remove this saved cover?" / "It is deleted from Muse. If the song shows it now, the original comes back." / "Remove" (red) / "Cancel"; if it was in use, the song goes back to Original.
- Source: src/components/CoverSheets.tsx:43-134, 136-509

**C9. Full-size cover view** — The cover as stored, on a black screen, to zoom into. Opened by holding the cover in the full player or in Change cover. A round "x" at the top left; the cover across the full screen width; under it the title, the artist (or "Unknown artist") and a white pill button "Change cover".
- Gestures and motion: pinch to zoom between 1× and 4×; drag to look around while zoomed (never past the picture's edge); double-tap zooms to 2.5× on the tapped spot, or back to 1× when zoomed. Zoom and snap-back moves take 260 ms (ease-out). The screen fades in and out.
- Rules: "Change cover" closes the view; if the view was opened from the Change cover sheet's own preview that is all, otherwise the Change cover sheet opens 260 ms later. Phone Back closes it. Black and white in both themes.
- Source: src/components/CoverSheets.tsx:60-98, 511-689

**C10. Hold a cover to see it full size** — A cover you hold for one second; a tap does nothing. While held, a thin ring (3 thick, 5 outside the cover, following its corners, starting at the top middle and running clockwise) fills in the accent colour over a faint full ring; the cover shrinks by up to 1.5 %. Let go early and the ring slides back. Used on the full player's cover in every look and on the Change cover preview.
- Gestures and motion: hold time 1000 ms. The ring stays invisible for the first 120 ms (so a quick tap shows nothing), then fills over 880 ms (curve 0.4, 0.1, 0.3, 1); it fades in over the first sixth of the fill. Released early: slides back in 240 ms (ease-out). A light tick when it opens.
- Options: the ring can be drawn inside the edge (10 inside) for a cover that runs off the screen.
- Rules: screen readers get the same as an action: "Hold to see it full size" / "See full size".
- Source: src/components/HoldToView.tsx:20-134; src/components/ringPath.ts:1-19

**C11. Playlist "cover and banner" sheet** — Opened from a playlist's page in Collections. Eyebrow "COVER AND BANNER", title is the playlist's name. Rows:
  1. "Choose a photo", detail "From your phone" — opens the phone's photo picker with a square crop; the photo becomes the cover and the sheet closes. If it fails: "Could not use that photo. Please try another one."
  2. "Automatic", detail "In use" when neither a photo nor a song cover is chosen, otherwise "Song covers" — goes back to the automatic collage (a chosen photo is deleted) and closes.
  3. Only when at least one song in the playlist has a cover: heading "FROM SONGS IN THIS PLAYLIST" and a scrolling grid of those songs' covers (86 each, one per song, since songs of one album can carry different covers). The one in use is outlined. Tap one to use it and close.
- Source: src/components/CoverPickerSheet.tsx:16-104

**C12. Muse art style sheet** — Opened from Settings. A tall sheet: eyebrow "MUSE ART", title "Choose a style". A preview shelf of six made-up albums ("Harbour Lights", "Kite Season", "Undertow", "Static Bloom", "Greenhouse", "Polar") drawn in the style being looked at, three a row with their names; the style's name and one-line description; a line saying where it shows ("Shown on every song, playlist and mix." when Muse art is on for every song, else "Shown on songs without a cover."); then the five styles as rows, each with three tiny sample tiles, its name, and its description (or "In use" for the saved one); and one button at the bottom.
- States: button reads "Keep {style}" when looking at the saved style, "Use {style}" otherwise.
- Gestures and motion: picking a style only changes the preview, which fades in over 180 ms.
- Rules: nothing is saved until "Use …" is tapped (then a selection tick, save, close). Each opening starts on the saved style. Closing any other way changes nothing.
- Source: src/components/ArtStyleSheet.tsx:12-122

**C13. Profile picture (avatar)** — A round picture for the owner's profile: their photo if they picked one; else one of twelve drawn music characters, each on its own two-tone circle; else a plain person shape in the accent's muted tones. Shown on Home, the profile sheet, share cards and share sheet, and in the welcome screens.
- The twelve characters, in order (the number saved is the place in this list, starting at 0): Vinyl Vic, Headphone Cat, Sleepy Tape, DJ Bot, Little Quaver, Moon Buds, Cool Sun, Singing Ghost, Boombox Bo, Mic Mo, Drum Dee, Tweet.
- Rules: a photo wins over a character. The first eight keep the places of the older object avatars (vinyl, headphones, cassette, levels, note, moon, sun, wave), so an older saved pick becomes the closest character. Characters look the same in light and dark.
- Source: src/components/Avatar.tsx:33-315

### D. Settings building blocks and pickers

**D1. Settings group** — The iOS-style grouped list used on every Settings page, the Equalizer page, the welcome screens and the folder picker: an optional heading, one rounded card of rows with thin separators between them, and an optional small note under the card.
- States: titled or untitled (untitled groups sit closer together, as on the main Settings list); "large" (bold heading, rounder card: Settings pages) or small capitals heading (Equalizer, set-up).
- Rules: separators are drawn only between rows that are really there, so a row hidden by a condition leaves no stray line. Where separators start can be set (16 for rows without icons).
- Source: src/components/SettingsList.tsx:11-77

**D2. Settings row** — A tappable line: optional coloured icon tile, a title, an optional second line, an optional value at the right, an optional small colour dot before the value (for example the current accent), optional extra drawing before the arrow (for example the app icon in use), and a small arrow.
- States: pressed (background lights); destructive (title in red); disabled (dimmed, not tappable); busy (a spinner replaces the arrow, not tappable); no arrow.
- Rules: a light selection tick on every tap. When a row has both a second line and a value, the value moves up beside the title so the second line gets the full width; the title is then one line. A title on its own wraps rather than being cut. Screen reader: "title, value".
- Source: src/components/SettingsList.tsx:79-185

**D3. Fact row** — A line that is not a control: a title and its value (for example a size in Storage).
- Source: src/components/SettingsList.tsx:187-200

**D4. Switch row** — A line with an on/off switch at the right. Tapping anywhere on the row flips it.
- States: on (track in the accent colour given by the page), off, disabled (shown off and grey whatever the saved value; the saved value is kept and shows again when the row is usable).
- Gestures and motion: the thumb slides 20 on a spring (420 ms, damping ratio 0.72) and stretches up to 8 wider (27 → 35) halfway across. Opening a page does not animate switches. A light selection tick on each flip.
- Source: src/components/SettingsList.tsx:33-34, 202-265

**D5. Settings block** — A card part with an optional icon, title and second line, and its own controls underneath (for example a segmented control or a row of swatches).
- Source: src/components/SettingsList.tsx:267-297

**D6. Segmented control** — A few choices side by side, all visible, one selected. Used in Settings, the welcome screens, the player look sheet and the sort sheet's "Order".
- Rules: tapping another choice gives a selection tick and changes it; tapping the selected one does nothing. Looks 38 tall, touch area 44. Labels are one line.
- Source: src/components/SettingsList.tsx:299-348

**D7. Icon tile colours** — The fixed colours of the small icon tiles in settings rows (white icon on a coloured tile): blue #0A84FF, indigo #5E5CE6, purple #BF5AF2, pink #FF375F, red #FF453A, orange #D97300, green #1E9E46, teal #0F9BB4, gray #8E8E93, slate #64748B.
- Source: src/components/SettingsList.tsx:19-31

**D8. App icon sheet** — Settings › Look & feel › App icon. Eyebrow "APP ICON", title "Pick your icon", button "Done". Two small sample home screens side by side ("Light home screen", "Dark home screen"), each showing the time "9:41" and six apps — Clock, Muse, Files, Camera, Photos, Messages — with Muse wearing the icon in use, so it can be judged among neighbours. Under them the six icons, three a row, each with a name and a note:
  - Muse · Dark (lime bars on near-black, the default), Muse · Light (green bars on off-white), Lime · Bright (dark bars on lime), Mono · Black (white bars on black), Paper · White (dark bars on white), Ocean · Blue (light blue bars on deep blue).
- States: the icon in use has an accent ring and a card behind it. Where icon switching is not possible (the development app), all six are dimmed and not tappable, and the note reads "Needs the Muse app. Not available in Expo Go."
- Rules: picking another icon gives a selection tick, saves it, and shows the toast "App icon set" with "{name}, shows once you leave Muse" (name as "Muse dark", "Lime bright"…). The launcher icon is really switched only once Muse goes to the background (done by the app shell), because Android closes the screen when its launcher entry is switched. The note under the icons: "The new icon shows once you leave Muse. If your home screen loses its Muse shortcut, add it again from the app list." Picking the icon already in use does nothing. The sheet stays open. The same small icon drawing (four bars of heights 8, 13, 18, 11 on a rounded tile) and the "Muse dark" style name are used on the Settings row.
- Source: src/components/AppIconSheet.tsx:14-152; icon list: plugins/app-icons.json

**D9. Palette swatch (last swatch in an accent row)** — In Settings and the welcome "Look" step, after the preset accent colours: a neutral swatch with a painter's-palette icon. Tapping it (selection tick) opens the palette sheet. Once a colour from the palette is in use, this swatch is filled with that colour and ringed, with the icon in white or near-black, whichever reads better.
- Source: src/components/PaletteSheet.tsx:38-69

**D10. Palette sheet ("Pick any colour")** — Settings › Accent › Palette, also from the welcome screens and the profile sheet. Eyebrow "ACCENT", title "Pick any colour", button "Done". Parts, top to bottom:
  1. A round preview of the colour, its name and kind, and a text field for a hex code (hint "#A4D65E"). Name and kind: a palette preset shows its name with "Soft" or "Bold"; one of Muse's own accents shows its name with "Muse preset"; anything else shows "Your colour" / "Custom".
  2. "Soft": Pistachio, Mint, Seafoam, Sky, Periwinkle, Lilac, Orchid, Petal, Peach, Butter, Sage, Sand. "Bold": Volt, Emerald, Jade, Azure, Cobalt, Ultraviolet, Fuchsia, Hot pink, Vermilion, Tangerine, Saffron, Graphite. Six swatches a row; the one in use has a ring in its own colour and a check.
  3. "Fine-tune": a colour square (116 high; left to right = more colour, top to bottom = darker) and under it a rainbow hue bar (26 high), each with a round white-rimmed thumb.
  4. Two small sample cards, light and dark, each with a "Playing now" chip and a round play button drawn the way Muse will really show this accent in that theme.
  5. "Muse tunes it to read in Light, Dark and AMOLED."
- Gestures and motion: the square and the bar react on touch-down, so a tap picks too. While the finger moves, only the thumbs and the round preview change; the app takes the colour once, when the finger lifts. Tapping a preset moves the thumbs to it (selection tick).
- Rules: typing or pasting a six-digit code applies at once; a three-digit code waits for the keyboard's Done (so half-typed colours never flash). Done with something that is not a 3- or 6-digit hex code shows "Use a hex code like #A4D65E." The "#" is optional; letters are capitalised; field length 9; tapping the field selects all. Each opening starts on the colour in use. Colours are saved as soon as they are applied ("Done" only closes). The hue runs 0–359.9. The actual tuning of the colour for each theme is elsewhere (`src/theme/accentEngine.ts`).
- Source: src/components/PaletteSheet.tsx:16-36, 71-448

**D11. Folder picker ("Choose your folders" / Included folders)** — Shown in the welcome Folders step, the set-up Folders screen and Settings › Included folders. From top: the "Skip audio from" chips (D12); a summary line "{N songs} · {on} of {all} folders on" with a "Turn all on" link at the right (only when at least one folder is off); then one switch row per folder: blue folder tile, the folder's name, and under it "{N songs} · {where it sits on the phone}" (the parent path, since two folders can share a name).
  Under each folder that is on: one chip per file type found in it, most common first, as "MP3 · 120"; a chip that is on is filled with a check, off is outlined. Tapping a chip hides or shows that file type for that folder only.
- States: scan still running: a spinner with "Still finding your music". No folders at all: "No music found yet. Add songs to your phone, then rescan from Settings." A folder with more than five types shows the four most common and a chip "+N more" (with " · M off" when some of the tucked ones are hidden); tapping it shows them all (until the page is left).
- Rules: at least one type must stay on in a folder: trying to turn the last one off shows a toast instead — "Only {type} files here" when the folder has one type, otherwise "Keep at least one type" — with "To leave {folder} out, turn the folder off" under it. Song counts leave out hidden types and anything skipped by "Skip audio from" or by the short-audio rule (Settings › Library). A folder whose every file is skipped that way is not listed at all. Hidden types whose files are gone do not count. A selection tick on each chip change. The page decides what switching a folder does and when it is saved.
- Source: src/components/FolderPicker.tsx:17-18, 87-286

**D12. "Skip audio from" chips** — A group titled "Skip audio from" with four chips: WhatsApp (green tile, WhatsApp logo), Telegram (teal, paper plane), Recordings (red, microphone), Ringtones (purple, bell), and the note "Tap to skip, now and in files that arrive later. They stay on your phone." Each chip shows how many such files are on the phone (" · 1,234"), or just its name when there are none. Shown at the top of the folder picker and on its own in Settings › Library.
- States: skipped: the chip takes a light wash of its own colour with its colour as the edge, and its little tile shows a tick instead of its icon. Every kind is always shown, even with no files yet.
- Rules: a kind is recognised by the folder the file sits in (rules elsewhere, `src/library/leaveOut.ts`: WhatsApp, Telegram, recordings / call recordings / voice recorder, ringtones / notifications / alarms). A selection tick on each tap. Screen reader: "Skip {WhatsApp voice notes and audio / Telegram voice messages and audio / Voice and call recordings / Ringtone, notification and alarm sounds}, {N files / none on this phone yet}".
- Source: src/components/FolderPicker.tsx:20-85

**D13. Daily goal chips** — A row of chips for the daily listening goal: "Off", "15m", "30m", "45m", "1h", "1h 30m", "2h". The chosen one is highlighted. Shown in the welcome screens, Settings, the stats page and Home's detail sheet; the page saves the choice.
- Rules: 0 means no goal. Screen reader: "No daily goal" / "{time} a day".
- Source: src/components/GoalPicker.tsx:7-38; choices: src/constants.ts:19

**D14. Set-up page top (brand and back)** — On the set-up pages outside the main app (permission denied, not supported, error…): the Muse brand mark with an optional "‹" back button before it ("Go back"). Not shown on the starting page or the Folders page.
- Source: src/components/setup.tsx:7-33 (used in src/MuseApp.tsx:1982-1984)

**D15. Status picture** — A small block for set-up pages: a music-note icon with an accent dot and a capital label under it ("MUSE. OFFLINE MUSIC.", "YOUR CHOICE", "APK REQUIRED").
- Source: src/components/setup.tsx:35-46 (used in src/screens/SetupScreens.tsx)

**D16. Main button with arrow** — The wide main button on set-up pages: its words and a "→" at the right.
- States: pressed; disabled (dimmed, no arrow, not tappable — for example "Saving...").
- Source: src/components/setup.tsx:48-74

**D17. Message page** — A whole set-up page made of the status picture "MUSE. OFFLINE MUSIC.", a small capital line, a big title, a description and the main button. Used by the app shell for "ANDROID ONLY — Music is not available here yet." and "TRY AGAIN — We could not find your music." (wording set in `src/MuseApp.tsx:2011-2031`).
- Source: src/components/setup.tsx:76-103

### E. Update sheet and "What's new"

**E1. Automatic update check and "What's new" after updating** — Runs by itself once Muse is on screen (after the launch screen, inside the main app, and not while a crash notice is up), and again every time Muse comes back to the front. It shows at most one of two sheets:
  - "What's new": once, the first time Muse is opened after it was updated to a newer version.
  - "Update available": when the daily check finds a newer release.
- Rules, in order: (1) A brand-new install shows nothing; the current version is noted so What's new starts from the next update. An install that had Muse 1.0.x before (told by the old key `@muse/welcome-seen/v1`) counts as coming from 1.0.1. (2) If the app's version is newer than the one last noted, the release notes for this version are fetched from GitHub; if they cannot be fetched (GitHub out of reach, or Muse was closed first), What's new waits for the next opening and is not lost; if this version's release is not published yet, What's new waits for an opening after it is, and the daily check still runs; otherwise the version is noted and, when the release has notes or picture cards, What's new is shown and nothing else happens this time. (3) The daily check runs only if "Tell me about updates" is on and the last answered check is at least 24 hours old. An error (offline) is silent and does not use up the day's check. An answer saves the time and the newest waiting version (so Settings can show it). (4) The sheet is shown only if a newer version exists and reminders are not paused.
- Source: src/components/UpdatePrompt.tsx:579-669; rules elsewhere: src/settings/updatePrompt.ts:24-67, src/settings/updates.ts

**E2. Update sheet (frame)** — One sheet for three uses: the daily check (can be postponed with "Remind me"), "Check for updates" in Settings (no "Remind me" arrow), and What's new. It takes 72 % of the screen height, has no title row: the content runs to the top edge under the grab handle, which is drawn light while the picture is under it (scroll position under 8) and normal after. Inside, one scroll: the picture cards (E3) filling the first screenful, then the change log (E4); below the scroll, a pinned footer (E5). The scroll fades out over its last 22 points to show there is more.
- States: Update available / What's new / preview (a pretend run started from Settings that saves nothing; see E7).
- Rules: while a download or the file check runs, the sheet cannot be closed by tapping outside, dragging or Back (a drag springs back); only "Cancel download" stops it. On the "Remind me" page, closing gestures go back to the main page instead. Each opening starts fresh (first card, top of the scroll, idle button). The last update stays drawn while the sheet fades away.
- Source: src/components/UpdatePrompt.tsx:161-252, 321-350, 409-577

**E3. Picture cards** — A row of cards swiped sideways, one idea each: a 4:3 picture, a one-line title and up to two lines of text. The first card is the cover the app writes itself:
  - Update available: title "Muse {version} is ready"; text is the release notes' opening sentence, or "A new version of Muse is ready."; under it the facts "{your version} → {new version}", "Out {day month}" (when the release date is known) and, in the preview only, "Preview, nothing is saved".
  - What's new: title "You're on Muse {version}"; text "Thanks for updating. Swipe to see what's new." (when the release has cards), "Thanks for updating. Here's what changed." (notes only) or "Thanks for updating."
  The following cards come from the release itself (picture, title, text). In What's new only, a card can carry the button "Try the new players", which opens the player look picker over the sheet with the song that is playing.
  Under the cards: one dot per card (the current one lit), and at the right "See all {N} changes" with a down arrow, which scrolls to the change log.
- States: picture loading: the accent surface with the Muse mark (40) until the picture fades in (180 ms). No picture or it fails to load: the cover shows the Muse mark (30) with the version number drawn large; other cards show Muse art drawn from the card's title in the owner's Muse art style. One card only: no dots. No changes in the notes: no "See all".
- Gestures and motion: swipe pages card by card (no stretch past the ends). Tapping the right two thirds of a picture goes forward, the left third goes back; tapping forward on the last card scrolls down to the change log. Tapping a dot jumps to that card. While swiping, a card's words travel 22 % further than the card and fade out by about 0.7 of a page. On opening, the first card's picture settles from 1.07 to 1 size over 800 ms (ease-out). With "remove animations" on: no settle, no parallax, jumps without sliding.
- Rules: the pictures of the current and the next two cards are fetched ahead; the sheet never waits for pictures. Dots follow the swipe past half way. Screen readers get each card as one adjustable item "{i} of {n}, {title}, {text}" stepped by swipe up/down; the tap zones are hidden from them.
- Source: src/components/UpdateCards.tsx:23-332; card building elsewhere: src/settings/updateCards.ts:14-52

**E4. Change log** — Under the cards, in the same scroll: a heading "What's in {version}" with "1 change" / "{N} changes"; when the notes have two or more groups, a row of group tabs that sticks under the sheet's top once reached; then each group with its title and count, and every change as its name with its detail under it; at the end a link "The full release on GitHub".
- States: no changes found in the notes: the whole log is left out. One group or no headings: no tabs. A group without a title shows only its changes.
- Gestures and motion: tapping a tab scrolls its group to just under the tab row (56 high). The tab of the group being read is lit and underlined; the underline grows in 240 ms; the tab row slides sideways to keep the lit tab in view (24 from the left). At the very bottom the last group is lit even if short.
- Rules: changes are read from the release notes: lines starting with "#" are group titles; list lines ("-", "*", "•", "1.") are changes written "Name: detail"; the opening sentence and picture lines are not changes (parsing elsewhere, `src/settings/updateCards.ts:54-99`). The GitHub link is shown only when the release has a web address. Tapping a tab also speaks the group's name to a screen reader.
- Source: src/components/ChangeLog.tsx:9-135; src/components/UpdatePrompt.tsx:450-547

**E5. Footer: the main button and the line under it** — Pinned under the scroll. The main button changes in place and the row under it always keeps its room:
  | When | Main button | Under it |
  |---|---|---|
  | Update available, idle, can install inside Muse | "Update" with a down arrow and the file size (for example "17.5 MB") | "Later", and (daily check only) a small down arrow that opens "Remind me" |
  | Update available, idle, cannot install inside Muse (no APK in the release, or the app cannot install) | "Update on GitHub" with the GitHub mark; opens the release page in the browser | same |
  | Downloading | a bar that fills from the left, reading "Downloading" and "{got} of {total}" (or "{got} so far" when the size is unknown) | "Cancel download" |
  | Download finished, file being checked | spinner and "Checking the file" | "Android's installer opens next" |
  | Android is asking | check mark and "Tap Update in Android's prompt" | "Muse closes and opens again, updated" |
  | Failed | "Try again" | the error message (up to two lines) and the link "Get it on GitHub instead" |
  | Preview finished | check mark and "Downloaded" | "Close" |
  | What's new, more cards to see | "Next" | "Close" |
  | What's new, on the last card or reading the log (scrolled past 140) | "Done" | nothing |
- Gestures and motion: the download bar's fill moves by sliding (100 ms linear steps); its words are drawn twice, plain over the track and in the fill's text colour inside the fill, so they read wherever the edge is.
- Rules: "Later" just closes (the daily check asks again the next day). Cancelling the download returns to idle. If Android's install prompt is cancelled the button returns to "Update"; if Android reports a failure the message is Android's, or "Android could not install it."; a failed download shows its own message or "The download failed.". After a successful install Android replaces Muse, which closes it.
- Source: src/components/UpdateFooter.tsx:10-202; src/components/UpdatePrompt.tsx:214-299

**E6. "Remind me" page** — Opened by the small arrow beside "Later" (daily check and preview only). The sheet slides down so only this page shows: a back arrow, the title "Remind me about {version}", and four choices, each with a second line and an arrow:
  - "Tomorrow" — "Same as closing this". Closes; nothing saved.
  - "In 1 week" — "Until {date}". Pauses the update sheet for 7 days.
  - "In 2 weeks" — "Until {date}". 14 days.
  - "In 1 month" — "Until {date}". 30 days.
  - "Never" (in the danger colour) — "Turns off update reminders. Settings can still check". Turns "Tell me about updates" off.
- Gestures and motion: the page fades in over 180 ms; the sheet moves down (280 ms) to fit the page's height without resizing.
- Rules: after a choice the sheet closes and a toast confirms (clock icon): "No update reminders for now" with "Until {date}. Settings still shows it", or "Update reminders are off" with "Turn them on again in Settings › Updates". Dates are written day and short month ("19 Nov") and counted from when the page was opened. Back, a tap outside or a drag returns to the main page.
- Source: src/components/UpdatePrompt.tsx:145-159, 247-252, 310-319, 351-407; choices: src/settings/updatePrompt.ts:27-32

**E7. Preview of the update sheet (Settings › Updates)** — Two preview entries in Settings open the same sheet with built-in sample content: "Update available" as people on the version before this one would see it (facts read "{previous minor version} → {this version}" plus "Preview, nothing is saved"), and "What's new" for this version. The sample has the Muse 2.0 notes (four groups: New designs, Smoother, Also new, Fixed; 17 changes), three cards ("Three new players" with the try-players action, "A new Home", "Smoother and lighter" without a picture) and a 17.5 MB file size.
- Rules: in the preview, "Update" plays a pretend download: the bar fills in 25 steps of 100 ms, then "Checking the file" until 3.6 s have passed, then "Downloaded" with "Close". "Cancel download" stops it. "Remind me" choices show their toast but save nothing. The preview pictures are fetched from the project's GitHub page; until they exist there the cards show the fallbacks.
- Source: src/components/UpdatePrompt.tsx:54-129, 254-273, 292-297 (opened from src/screens/SettingsTab.tsx:393-394)

### F. Charts (listening stats and Home's detail sheet)

All charts draw one series in the accent's fill colour, with the chosen or peak mark at full strength and the rest softened to 45 %. Colours follow light, dark and AMOLED through the theme. Every chart that shows values can be tapped or dragged to read exact numbers. Used on the stats page (`src/screens/StatsScreen.tsx`) and Home's detail sheet (`src/screens/pulse/DetailSheet.tsx`).

**F1. Listening-over-time chart** — A readout line above (a label on the left, the value on the right), the chart, and a row of labels under it. Bars when there are 12 points or fewer, a smooth filled line when there are more (a page can force either).
- States: until a point is tapped, the readout shows the latest point (or one the page names), with a page-given word in place of its label (for example "Today", "This week", "Top day: …"). After a tap it shows that point's own label. Empty data: blank readout, just the baseline.
- Options (set by the page): height (default 120), bars or line, readout word, starting point, a goal line, grow-in on first show.
- Gestures and motion: touch picks the point under the finger; dragging sideways scrubs (takes over after 6 sideways; a drag that goes 12 up or down first is left to the page scroll; it holds off the page-wide tab swipe). With grow-in, the marks rise from the baseline in 560 ms (cubic ease-out).
- Rules: bars are at most 28 wide, 6 apart (2 apart when there are more than 20), centred, with 4-point rounded tops and at least 2 high; a zero bar is drawn in the track colour. The line is 2 thick over a 14 % fill, drawn so it never overshoots the data, with a thin vertical guide and a ringed dot (radius 5) at the chosen point. A goal draws a dashed line (4 on, 4 off) at that value with the word "Goal" at the right; the scale always fits the goal. Up to six labels are spread evenly under the chart, always including the last; the chosen one is highlighted. A point chosen earlier is pulled back in range if the data gets shorter. Screen readers: one adjustable item reading every "label: value", stepped by swipe up/down.
- Source: src/components/charts.tsx:10-14, 45-306

**F2. Listening clock** — A round 24-hour clock (default 200 across) with one spoke per hour, midnight at the top going clockwise, longer for more listening. Small labels "12a", "6a", "12p", "6p" at the top, right, bottom and left. The middle shows the chosen hour and its value.
- States: starts on the hour with the most listening. Hours with nothing are small dots in the track colour.
- Gestures and motion: tap or drag around the clock to choose the hour under the finger.
- Rules: spokes start at 42 % of the radius; an hour with any listening is at least as long as it is wide. Screen reader: "Listening by hour. Most around {hour}."
- Source: src/components/charts.tsx:308-404

**F3. Calendar heat map** — A grid of weeks (columns) by days (seven rows), darker for more listening, with "M", "W", "F" beside rows 1, 3 and 5, a readout above and a key under it: "Less", five sample squares, "More".
- States: readout says "Tap a day" until one is chosen; then the date (weekday, month, day in the phone's language) and that day's value. The chosen square gets a thin outline. Days outside the range are not drawn and cannot be chosen.
- Rules: rows run Monday to Sunday (the page hands the days over Monday-first, `src/history/stats.ts:432`). Squares are at most 18 with 3 between. Five levels: none (track colour), then the accent at 30 %, 55 %, 78 % and 100 %, by the day's share of the busiest day (rounded up to quarters).
- Source: src/components/charts.tsx:406-524

**F4. Ranked list with bars** — Rows numbered 1, 2, 3…: the name (one line), an optional small second line, the value at the right, and under it a thin bar (4 high) sized against the top item, never under 3 % wide.
- Source: src/components/charts.tsx:526-574

**F5. Parts-of-a-whole bar** — One bar (14 high) split into parts by size with 2 between; "strong" parts in the accent, the others in the track colour. Under it a key naming every part with its count and share ("12 · 40%").
- States: all zero: one plain track bar, and the key shows counts without shares. Parts with zero are left out of the bar but still listed.
- Source: src/components/charts.tsx:576-623

**F6. Thin meter** — A 4-high progress line for a single share (for example songs played). Anything above zero shows at least 2 %; never more than full.
- Source: src/components/charts.tsx:625-639

### G. Small shared pieces

**G1. Icon set** — Every control icon in the app comes from one icon font (Ionicons), asked for by a Muse name. The 46 names and what they draw: close (x), chevron-up, chevron-down, timer, shuffle, repeat, sort-up (arrow up), sort-down (arrow down), check, heart, heart-outline, star, star-outline, more (three dots), plus, playlist (list), playlist-add (plus in a circle), album (disc), artist (microphone), album-artist (people), genre (price tag), year (calendar), most-played (flame), low-rated (half star), recently-added (sparkles), recently-played (clock), longest (hourglass), image, edit (pencil), delete (bin), chevron-right, back (chevron left), note (musical notes), play, search, equalizer (sliders), folder, drag (three lines), info (i in a circle), lyrics (document), play-next (return arrow), queue-add (plus), queue (list), moon, skin (phone), hide (eye with a line), pin.
- States: four tones — text (#252528 light / #F5F5F7 dark), muted (#646467 / #AEAEB2), accent (the accent's icon tone), danger (#C3221C / #FF6961) — or an exact colour for icons over pictures. Repeat can show a small "1" inside the loop for repeat-one.
- Rules: an icon is drawn at 1.25 × the size asked for, then corrected per icon so they all look the same size (for example close ×1.1, chevrons ×0.8, play ×0.8, repeat ×1.15, sparkles ×0.75). The play triangle is nudged 5 % to the right so it looks centred in a round button. Default size 20. Icons are skipped by screen readers (the button around them carries the name).
- Source: src/components/icons.tsx:8-260

**G2. Play, pause, previous and next glyphs** — The four transport icons, drawn at 1.5 × the size asked for with the same per-icon correction (play ×0.8, pause ×0.85, previous/next ×0.75). Colour is one of: the text colour; the right colour to sit on an accent-filled button (dark on bright accents, white on deep ones); the right colour for the neutral play button; or an exact colour from the player.
- Source: src/components/icons.tsx:262-307

**G3. Play button colours** — Two recipes for a round play button.
  - The player's own: follows Settings › Player › Play button. "Accent" (default): filled with the accent (its light-theme fill in Light, its dark fill in Dark) under the matching icon colour, lifted by a soft shadow in the accent's colour at 35 % in Light and black at 55 % in Dark (0, 6 down, 16 blur). "Neutral": near-black (#202719) with a white icon in Light, off-white (#F5F5F7) with a near-black icon (#0B0B0C) in Dark, shadow black 18 % (0, 5 down, 10 blur).
  - Everywhere else (Search, the profile sheet): always the neutral pair, which reads with every accent.
- Options: `playButton`: `accent` (default) or `neutral`.
- Source: src/components/icons.tsx:309-352

**G4. The Muse mark** — Four rounded "sound bars" of heights 8, 13, 18 and 11 (on a base of 22; bars 3.5 wide, 3 apart) and beside them the name "muse" in lower case (size 24, tight letter spacing). Everything scales from one size. Shown on Home's top, Settings, the welcome screens and previews, the set-up page top, the launch screen and the update cards.
- States: bars in the accent colour, or in the text colour ("ink": Home's top and the launch screen); with or without the name; still or pulsing.
- Gestures and motion: pulsing (used while the app starts): each bar shrinks to 45 % of its height and back, forever, each on its own beat — 380, 470, 560 and 650 ms each way — starting 80 ms after the one before (ease in-out).
- Rules: the same bar heights are used by the splash pictures and the launcher icons; they must match. Read by screen readers as the heading "Muse".
- Source: src/components/Brand.tsx:25-116

**G5. Maker credit, motto and version** — A centred line "Made by wahidalways", a short divider, and two round chips (36): X and GitHub. Tapping a chip opens `https://x.com/mrbrainaxes` or `https://github.com/wahidalways` in the browser. Shown on the Welcome screen and in Settings › About. The same file holds the motto "All your music. Right on your phone.", the licence link (`https://github.com/wahidalways/Muse/blob/main/LICENSE`) and the app version (2.1.1, read from `app.json`), which Settings shows and the update check compares with GitHub.
- Rules: if no browser can open the link nothing happens. Screen reader: "wahidalways on X" / "wahidalways on GitHub", "Opens in your browser".
- Source: src/components/Brand.tsx:18-23, 141-200

**G6. Launch screen** — Covers the app while the saved library is restored: the four Muse bars (44, in the text colour, no name) centred on the page colour — a still copy of Android's splash picture, so the hand-over is invisible and follows light and dark.
- States: still; or pulsing (when the restore is slow), to show Muse is working.
- Gestures and motion: leaves by fading: 200 ms when still (the pace of Android's own splash fade), 320 ms when pulsing.
- Source: src/components/LaunchScreen.tsx:7-32 (shown by src/MuseApp.tsx:2176)

**G7. Scrolling title** — One line of text that scrolls sideways when it is too long to fit, so the whole title can be read; short text stays still. Used for the song title in the mini player, the full player and every player look.
- States: fits (still); too long and moving; too long but resting (the same line cut with "…"); paused (hidden view, or not playing, as the player decides).
- Gestures and motion: rests 2 s at the start so the beginning can be read; sets off gently over the first 12 points in 600 ms, then runs at a steady 32 points a second for mini-player-size letters (15), faster in proportion for bigger letters; a second copy follows 48 behind, so it loops without a seam. After the number of passes the player asks for (all current uses ask for one) it rests with "…" until the text changes or it is paused and resumed. Stopped mid-pass, it glides back to the start in 380 ms instead of jumping. When the page gives the colour behind the text, the line fades out softly over 18 at the right edge, and at the left edge only while it is moving.
- Rules: with the phone's "remove animations" on, long text wraps onto two lines instead of scrolling. Screen readers get the full text once.
- Source: src/components/MarqueeText.tsx:28-258

**G8. Rolling numbers and rolling line** — Numbers whose digits roll like a tape counter when they change: the old digit slides up and fades out, the new one comes up from below. Used for figures on Home and its board. A second form rolls a whole line of text when it changes (the greeting changing with the time of day, "Best 9" becoming "New best").
- Gestures and motion: 520 ms, ease-out; digits go right to left, each 30 ms after the one to its right. Only a digit that changes moves; letters and signs stay still. As a tile's entrance, digits can first roll up from 0, starting when the page says the tile is in view.
- Rules: digits are matched from the right, so "9m" → "10m" keeps the minutes column. Digits use equal-width numerals. The line's height follows the phone's text-size setting, up to a cap the page can set (big figures stop at 1.15). Follows the phone's reduce-motion setting. Screen readers get the plain text (or a label the page gives).
- Source: src/components/RollingText.tsx:12-177

**G9. Alphabet strip** — In Library, a strip of letters down the right edge. Tap a letter, or drag along the strip, to jump the list there; a big bubble shows the letter under the finger and goes when the finger lifts.
- States: only letters the list really has are shown; with fewer than two letters the strip is not shown at all.
- Rules: a selection tick on each new letter. The strip reacts on touch-down and has 12 extra touch room on its left. Screen reader: one adjustable item "Jump to letter", stepped by swipe up/down. Which letter a name falls under is decided elsewhere (`src/library/alphabet.ts`).
- Source: src/components/AlphabetIndex.tsx:10-113

**G10. Playing bars** — Three small bars (3 wide, 2 apart, 12 high by default) that bounce while music plays, marking the playing song in Library, Search, the queue, Home's board and its detail sheet. Accent colour unless the page gives one.
- States: playing and in view: bouncing. Paused: resting at 30 % height. Page hidden (another tab, or under the full player): no animation at all.
- Gestures and motion: each bar goes from a quarter to full height and back at its own pace (420, 560 and 360 ms each way, eased at both ends) so the three never move together. They glide between resting and bouncing in 200 ms. Movement is in steps of 50 ms (20 a second), on the same clock as the spinning record and the progress line.
- Rules: with the phone's animations off the bars stand still at three different heights.
- Source: src/components/EqualizerBars.tsx:9-71

**G11. "Surprise me" dice** — A dice icon with the words "Surprise me", in the welcome "You" step and the profile sheet. One tap makes the dice tumble two full turns and hop while the name (and picture, if none was chosen) visibly shuffles through a few picks before settling.
- Gestures and motion: tumble 720° in 620 ms (cubic ease-out); hop 7 up in 150 ms, then a springy landing (damping 9, stiffness 260). Picks happen at 0, 110, 230 and 380 ms; the last one stays. A selection tick on each of the first three and a "success" buzz on the last.
- Rules: with reduce-motion on: one pick, no tumble, the success buzz. Tapping again mid-roll restarts it. Screen reader: "Surprise me" — "Picks a random funky name, and a picture if you have not chosen one".
- Source: src/components/SurpriseButton.tsx:16-95

**G12. Small drawn pieces** — A drawn music note (stem, flag and dot) used in the set-up status picture; a ready-made small "x" (muted, 14) and a ready-made accent check (15, used in the Equalizer sheets).
- Source: src/components/icons.tsx:248-260, 354-363

**G13. Come-in helper** — A wrapper that makes its content come in when it first appears: from a given see-through level, sideways or up/down shift, and size, over a given time with an optional delay (ease-out). Used for the caption in the player look picker (fade, 160 ms).
- Source: src/components/Appear.tsx:6-28

**G14. Repaint box (internal)** — Not something a user sees: a clipping box put around small things that move while music plays (playing bars, scrolling title, the mini progress line, the record), so only that box is redrawn. See section 5.
- Source: src/components/RepaintBox.tsx:5-19


## 2. Settings and saved data

| Key or field | What it holds | Default | Choices or range | Where the user changes it | Source |
|---|---|---|---|---|---|
| `@muse/glass-style/v1` (read here through `useGlassStyle`) | Bar style | `blur` | `blur`, `solid` (older saved `frosted`/`full` count as `blur`) | Settings › Appearance | read: src/components/Glass.tsx:58; defined: src/theme/glassStyle.ts:18 |
| preference `miniDock` (read) | Where the mini player sits; decides whether Search is in the tab row | `floating` | `floating`, `joined` | Settings (mini player) | read: src/components/BottomTabs.tsx:360 |
| preference `playerSkin` (read) | Player look; "minimal" keeps the bar's cover in place | `classic` | player looks | Settings / welcome | read: src/components/BottomTabs.tsx:745 |
| preference `haptics` (read through the haptic helpers) | Haptic feedback on/off | see settings list | on/off | Settings | src/utils/haptics.ts:10; used BottomTabs.tsx:933, SwipeQueue.tsx:89, PressableScale.tsx:47 |
| preference `libraryTabs` | The two Library tabs after Songs | `albums-artists` | `albums-artists`, `albums-folders`, `artists-folders` | Library tabs sheet (hold a Library tab, or Settings › Library) | write: src/components/LibraryTabsSheet.tsx:33; defined: src/settings/preferences.ts:59-63, 158 |
| favourites store (through `toggleFavorite`) | Which songs are favourites | none | per song on/off | Song menu, heart button | src/components/SongMenu.tsx:185; FavoriteButton.tsx:48; store: src/library/favorites.ts |
| ratings store (through `setRating`) | Stars per song | 0 (not rated) | 0–5 | Star rating | src/components/StarRating.tsx:21, 28; store: src/library/ratings.ts |
| playlists store (through `createPlaylist`, `addToPlaylist`, `removeFromPlaylist`) | Playlists and their songs | none | names up to 60 characters | Song menu, playlist picker, Add songs sheet | src/components/SongMenu.tsx:79, 137, 212; PlaylistPickerSheet.tsx:24, 60; AddSongsSheet.tsx:119; store: src/library/playlists.ts |
| preference `artworkStyle` (read) | Real covers, or Muse art on every song | `covers` | `covers`, `generated` | Settings › Artwork (and welcome screens) | read: src/components/AlbumArtwork.tsx:178, 334; CoverCollage.tsx:65, 93; CoverSheets.tsx:140; ArtStyleSheet.tsx:32 |
| preference `artSet` | Muse art style | `shapes` | `shapes`, `bauhaus`, `stripes`, `orbit`, `letter` | Muse art style sheet ("Use …"); welcome screens | write: src/components/ArtStyleSheet.tsx:112; read: AlbumArtwork.tsx:334 |
| preference `bestFileCover` (read) | Make list covers from the best picture in the file | on | on/off | Settings (Best cover in the file) | read: src/components/AlbumArtwork.tsx:82, 105, 178, 334; CoverSheets.tsx:140 |
| per-song cover (store in `src/library/covers.ts`) | The cover chosen for one song: Muse art, or a saved picture with where it came from (`file:original`, `file:N`, `photo`, `saved:name`, or an online id) | none (Original) | — | Change cover sheet | write: src/components/CoverSheets.tsx:210, 217, 265, 317, 354, 427; read: AlbumArtwork.tsx:335 |
| saved pictures per song (files, `src/library/covers.ts`) | Pictures kept for a song (downloads, photo, file copies) | none | — | Change cover sheet (hold "Saved" to remove) | src/components/CoverSheets.tsx:197-238 |
| "cover in the song file" (`src/library/coverFiles.ts`) | Whether Muse's chosen cover is (to be) written into the music file | — | — | happens by itself after choosing a download or photo | src/components/CoverSheets.tsx:146, 222, 253, 355 |
| playlist `coverUri` / `coverTrackId` (`src/library/playlists.ts`) | A playlist's photo, or the song whose cover it uses | none (automatic) | — | Playlist cover and banner sheet | write: src/components/CoverPickerSheet.tsx:50, 71, 89; read: CoverCollage.tsx:94, 104 |
| mix cover (`src/library/mixCovers.ts`) (read) | Photo picked for a Home mix | none | — | Home (elsewhere) | read: src/components/CoverCollage.tsx:63 |
| profile `preset` / `photoUri` (`src/settings/profile.ts`) (read) | Avatar character number (−1 none) or photo | −1, none | 0–11 | Profile sheet / welcome (elsewhere) | read: src/components/Avatar.tsx:291-294 |
| cache folder `muse-artwork/` : `best-{id}.jpg`, `track-{id}.jpg`, `…-s.jpg`, `made-best.json`, `made-track.json` | Saved list covers, their small row copies, and the record of which songs had covers made (0 none, 1 from the file, 2 from Android), keyed `id:file date` | empty | — | cleared by Settings › Storage or by Android | src/components/AlbumArtwork.tsx:122-167, 201-204 |
| in-memory only: resolved covers per song; Muse art PNGs per design | Session caches, gone when Muse closes | — | — | — | src/components/AlbumArtwork.tsx:29-30; MuseArtCapture.tsx:16 |
| preference `appIcon` | Launcher icon | `muse` | `muse`, `light`, `lime`, `mono`, `paper`, `ocean` | App icon sheet (Settings › Look & feel › App icon) | write: src/components/AppIconSheet.tsx:103; list: plugins/app-icons.json |
| accent (saved by the caller; `src/theme/theme.ts`) | Accent colour: a Muse preset or any hex colour | (see theme list) | presets, 24 palette colours, any `#RRGGBB` | Palette sheet; accent row | src/components/PaletteSheet.tsx:113-117 (hands the colour to the page) |
| preference `leaveOut` | Kinds of audio kept out of the library | empty | any of `whatsapp`, `telegram`, `recordings`, `ringtones` | "Skip audio from" chips | write: src/components/FolderPicker.tsx:50-51 |
| preference `hiddenFormats` | Per folder, the file types hidden | empty | per folder: list of type names; at least one type stays on | Folder picker type chips | write: src/components/FolderPicker.tsx:152-167 |
| preferences `skipShortAudio`, `shortAudioSeconds` (read) | Short-audio rule, used for folder counts | off, 30 | — | Settings › Library | read: src/components/FolderPicker.tsx:114, 122 |
| blocked folders (saved by the caller) | Folders switched off | none | — | Folder picker switches | src/components/FolderPicker.tsx:97-99, 219 |
| `@muse/listening-goal/v1` (saved by the caller) | Daily listening goal in minutes | (see settings list) | 0, 15, 30, 45, 60, 90, 120 | Goal chips | src/components/GoalPicker.tsx:18-27; src/constants.ts:18-19 |
| `@muse/update-prompt/v1` › `autoCheck` | "Tell me about updates" (daily check on/off) | on | on/off | Settings › About & updates; "Remind me" › "Never" turns it off | write: src/components/UpdatePrompt.tsx:149; defined: src/settings/updatePrompt.ts:24, 34 |
| `@muse/update-prompt/v1` › `snoozeUntil` | No update sheet before this time | none | now + 7, 14 or 30 days | "Remind me" page | write: src/components/UpdatePrompt.tsx:149, 156 |
| `@muse/update-prompt/v1` › `lastCheck` | When the daily check last got an answer | 0 (never) | time | set by the check itself | write: src/components/UpdatePrompt.tsx:629 |
| `@muse/update-prompt/v1` › `waitingVersion` | Newest version found, when newer than this app | none | version text | set by the check itself (shown in Settings) | write: src/components/UpdatePrompt.tsx:629 |
| `@muse/update-prompt/v1` › `seenVersion` | The app version What's new was last handled for | none until first launch | version text | set by itself | write: src/components/UpdatePrompt.tsx:603, 611, 619 |
| `@muse/welcome-seen/v1` (read only) | Left by Muse 1.0.x once its hello was closed: "this phone had Muse before" | absent | `"true"` | — | read: src/components/UpdatePrompt.tsx:662-669 |
| preference `playButton` (read) | Player's play button colour | `accent` | `accent`, `neutral` | Settings › Player › Play button | read: src/components/icons.tsx:326; defined: src/settings/preferences.ts:155 |
| app version (from `app.json`) | Shown in Settings; compared with GitHub releases; used for What's new | 2.1.1 | — | not changeable | src/components/Brand.tsx:22-23 |

## 3. Text the user can read

### Bottom bar and page frame
- Tab names: "Home", "Library", "Collections", "Settings"; fifth item "Search" (BottomTabs.tsx:62-65, 269, 1063)
- "Cancel" (search, both bar styles) (BottomTabs.tsx:246, 431)
- Screen-reader only: "Close search"; "Search your music"; "Show all tabs, now on {tab}"; "Open full music player for {title} by {artist}" with hint "Swipe left or right to change the song"; "Pause song" / "Play song"; "Next song" (BottomTabs.tsx:242, 361, 422, 514, 763-764, 787, 800, 1026)
- "Unknown artist" (BottomTabs.tsx:756)
- Swipe strip: "Play next", "Add to queue" (SwipeQueue.tsx:130, 133)
- Search hint: "Songs, artists, albums"; screen-reader "Search your music", "Clear search" (SearchInput.tsx:15-16, 53)
- Back button label: "Back" (PageBar.tsx:16)

### Sheets and menus
- Sheet frame: screen-reader "Close" (backdrop and close button) (Sheet.tsx:148, 197)
- Confirm sheet: default quiet button "Cancel" (ConfirmSheet.tsx:40)
- Song menu: eyebrow "SONG"; "Unknown artist"; "Play next"; "Add to queue"; "Remove from favorites" / "Add to favorites"; "Add to playlist"; "Change cover"; "Song info" with detail "Tags and file"; "Remove from {playlist}"; "Delete from phone" with detail "Removes the file" / "Moves the file to the trash" / "Sample song" (SongMenu.tsx:57, 157, 166, 174, 184, 189, 194, 202-203, 209, 222-223)
- Song menu playlist list: "ADD TO PLAYLIST"; "New playlist"; "Added"; "{n} song(s)"; name sheet title "New playlist", button "Create and add" (SongMenu.tsx:75-76, 122, 125, 135)
- Song info: headings "SONG", "FILE", "LISTENING"; labels "Title", "Artist", "Album", "Album artist", "Genre", "Year", "Track", "Length", "Format", "Size", "Output", "File name", "Folder", "Added", "Changed", "Plays"; values "Unknown", "Reading...", "Not played yet" (SongInfo.tsx:43-75)
- Sort sheet: default eyebrow "LIBRARY"; switch label "Order" (SortSheet.tsx:33, 59)
- Playlist picker: eyebrow "ADD TO PLAYLIST"; "New playlist"; toast "Added to playlist" + playlist name; name sheet "New playlist" / "Create and add" (PlaylistPickerSheet.tsx:25, 32, 39, 55-56)
- Name sheet: eyebrow "PLAYLIST"; hint "My playlist"; "Give your playlist a name first."; screen-reader "Playlist name" (NamePrompt.tsx:24, 55, 63, 70)
- Add songs sheet: title "Add songs"; hint "Search songs, artists, albums"; "Already added"; "Unknown artist"; "Tick at least one song to add."; button "Add songs" / "Add {n} song(s)"; screen-reader "Search songs to add", "{title}, already in playlist" (AddSongsSheet.tsx:61, 64, 66, 89, 100, 111, 125)
- Library tabs sheet: eyebrow "LIBRARY"; title "Tabs"; "Songs always comes first. Pick the other two. The one you leave out is in Collections › Browse."; "Songs, Albums and Artists"; "Songs, Albums and Folders"; "Songs, Artists and Folders"; "Shown" (LibraryTabsSheet.tsx:18-29; preferences.ts:60-62)
- Star rating (screen reader): "Your rating"; "{n} of 5 stars"; "Not rated"; text form "★" repeated (StarRating.tsx:17-18, 44)
- Heart (screen reader): "Remove {title} from favorites" / "Add {title} to favorites" (FavoriteButton.tsx:35)

### Covers, Muse art and pictures
- Cover (screen reader): "{album or title} album cover" (AlbumArtwork.tsx:391, 410)
- Muse art styles and hints: "Shapes" — "One bold shape on a colour field"; "Bauhaus" — "Quarter circles in primary colours"; "Stripes" — "Retro bands of colour"; "Orbit" — "Rings rising like a sunset"; "Letter" — "The album's first letter, set large" (MuseArt.tsx:10-16)
- Change cover sheet: eyebrow "ARTWORK"; title "Change cover"; button "Done"; "Hold the cover to see it full size"; "Muse art is on for every song (Settings › Artwork). Your choice here shows when that is off."; "Tap a cover to use it"; "A download or photo is saved in the song too, so other players show it. For the song playing now, that happens after it."; tile names "Original", "Front cover", "Back cover", "Booklet", "Disc", "Artist", "Band", "Band logo", "Label logo", "In the file", "Muse art", "Your photo", "Saved" with "Hold to remove"; "Found online"; field hint "Artist and album"; button "Search"; "You're offline"; "Connect to the internet to see more covers."; "Try again"; "No covers found"; "Try fewer words, such as just the artist and album."; "Could not save that cover. Please try another one." (CoverSheets.tsx:110-120, 129, 281-290, 295, 314, 325, 333, 349-350, 364, 375, 395, 407-411, 435-436, 443)
- Change cover (screen reader): "Cover of {title}"; "Tap to choose another photo" / "Choose a photo from your phone"; "Saved for this song. Hold to remove it"; "From {Apple Music / Deezer / Cover Art Archive}"; "Search for a cover"; "Clear search words"; "Looking for covers online" (CoverSheets.tsx:273, 334, 351, 374, 383, 399, 424)
- Remove saved cover: eyebrow "ARTWORK"; "Remove this saved cover?"; "It is deleted from Muse. If the song shows it now, the original comes back."; "Remove"; "Cancel" (CoverSheets.tsx:226-229)
- Full-size view: "Unknown artist"; "Change cover"; screen-reader "Close", "Pinch or double-tap to zoom" (CoverSheets.tsx:603, 609, 619, 627)
- Hold ring (screen reader): "Hold to see it full size"; "See full size" (HoldToView.tsx:103-104)
- Playlist cover sheet: eyebrow "COVER AND BANNER"; "Choose a photo" / "From your phone"; "Automatic" / "In use" / "Song covers"; "FROM SONGS IN THIS PLAYLIST"; "Could not use that photo. Please try another one."; screen-reader "Use {album or title} cover" (CoverPickerSheet.tsx:53, 58, 62-63, 68-69, 78, 86)
- Muse art style sheet: eyebrow "MUSE ART"; title "Choose a style"; sample names "Harbour Lights", "Kite Season", "Undertow", "Static Bloom", "Greenhouse", "Polar"; "Shown on every song, playlist and mix." / "Shown on songs without a cover."; "In use"; button "Keep {style}" / "Use {style}"; screen-reader "Preview: {style}", "Muse art style", "{style}, in use" (ArtStyleSheet.tsx:13, 21, 49, 65, 68, 76, 98, 118)
- Avatar names (used as labels by the pickers elsewhere): "Vinyl Vic", "Headphone Cat", "Sleepy Tape", "DJ Bot", "Little Quaver", "Moon Buds", "Cool Sun", "Singing Ghost", "Boombox Bo", "Mic Mo", "Drum Dee", "Tweet" (Avatar.tsx:41-267)

### Settings building blocks and pickers
- App icon sheet: eyebrow "APP ICON"; title "Pick your icon"; "Done"; "Light home screen"; "Dark home screen"; sample screen "9:41", "Clock", "Muse", "Files", "Camera", "Photos", "Messages"; icons "Muse" / "Dark", "Muse" / "Light", "Lime" / "Bright", "Mono" / "Black", "Paper" / "White", "Ocean" / "Blue"; "The new icon shows once you leave Muse. If your home screen loses its Muse shortcut, add it again from the app list."; "Needs the Muse app. Not available in Expo Go."; toast "App icon set" + "{Muse dark}, shows once you leave Muse"; screen-reader "Preview: {name} on a light and a dark home screen", "App icon" (AppIconSheet.tsx:50-55, 66, 78, 104, 107, 109, 114-117, 146-147; plugins/app-icons.json)
- Palette swatch (screen reader): "Palette, pick any colour" (PaletteSheet.tsx:55)
- Palette sheet: eyebrow "ACCENT"; title "Pick any colour"; "Done"; "Your colour"; "Muse preset"; "Custom"; "Soft"; "Bold"; the 24 colour names (list in D10); hex hint "#A4D65E"; "Use a hex code like #A4D65E."; "Fine-tune"; "Playing now"; "Muse tunes it to read in Light, Dark and AMOLED."; screen-reader "Hex colour code", "{group} colours", "Saturation and brightness. Or type a hex code above", "Hue", "Preview of the accent in light and dark" (PaletteSheet.tsx:90, 110-111, 196, 202, 211, 216, 245, 249, 275, 294, 299, 311; names: src/theme/accentEngine.ts:198-233)
- Folder picker: "Still finding your music"; "No music found yet. Add songs to your phone, then rescan from Settings."; "{N songs} · {k} of {n} folders on"; "Turn all on"; "{N songs} · {place}"; chips "{TYPE} · {count}"; "+{N} more" / "+{N} more · {M} off"; toasts "Only {type} files here" / "Keep at least one type" with "To leave {folder} out, turn the folder off"; screen-reader "File types in {folder}", "{type}, {n} file(s)", "{N} more file types, {M} off" (FolderPicker.tsx:159-160, 173, 180, 189, 193, 217, 223, 231, 241, 249, 258)
- Skip audio from: title "Skip audio from"; note "Tap to skip, now and in files that arrive later. They stay on your phone."; chips "WhatsApp", "Telegram", "Recordings", "Ringtones"; screen-reader "Skip WhatsApp voice notes and audio", "Skip Telegram voice messages and audio", "Skip Voice and call recordings", "Skip Ringtone, notification and alarm sounds", then "{n} file(s)" or "none on this phone yet" (FolderPicker.tsx:22-25, 54, 65)
- Goal chips: "Off", "15m", "30m", "45m", "1h", "1h 30m", "2h"; screen-reader "No daily goal", "{time} a day" (GoalPicker.tsx:20, 26)
- Set-up pieces: "‹" (back, "Go back"); "→" (button arrow); "MUSE. OFFLINE MUSIC." (setup.tsx:21, 26, 71, 92)

### Update sheet and What's new
- Cover card: "Muse {version} is ready"; "A new version of Muse is ready."; "You're on Muse {version}"; "Thanks for updating. Swipe to see what's new."; "Thanks for updating. Here's what changed."; "Thanks for updating." (wording in src/settings/updateCards.ts:33-46)
- Cards: "{from} → {to}" (arrow icon); "Out {date}"; "Preview, nothing is saved"; "Try the new players"; "See all {N} changes"; screen-reader "Card {n}", "{i} of {n}, {title}, {text}", "Version {from} to {to}, Out {date}, Preview, nothing is saved" (UpdateCards.tsx:157, 169, 224, 247, 261-271, 277)
- Change log: "What's in {version}"; "1 change" / "{N} changes"; group titles and counts from the notes; "The full release on GitHub" (ChangeLog.tsx:17-19, 132)
- Footer: "Update"; "Update on GitHub"; file size such as "17.5 MB"; "Later"; "Downloading"; "{got} of {total}" / "{got} so far"; "Cancel download"; "Checking the file"; "Android's installer opens next"; "Tap Update in Android's prompt"; "Muse closes and opens again, updated"; "Downloaded"; "Close"; "Try again"; "Get it on GitHub instead"; "Next"; "Done"; screen-reader "Update, {size}", "Remind me later" with hint "Choose when to be reminded", "Downloading the update" (UpdateFooter.tsx:60-66, 69-78, 89-91, 96, 105, 113, 118, 126, 133-134, 187, 191; updateCards.ts:104-108)
- Errors: "Android could not install it."; "The download failed." (UpdatePrompt.tsx:224, 288)
- Remind me: "Remind me about {version}"; "Tomorrow" / "Same as closing this"; "In 1 week", "In 2 weeks", "In 1 month" / "Until {date}"; "Never" / "Turns off update reminders. Settings can still check"; screen-reader "Back" (UpdatePrompt.tsx:313-316, 357, 361)
- Toasts: "Update reminders are off" + "Turn them on again in Settings › Updates"; "No update reminders for now" + "Until {date}. Settings still shows it" (UpdatePrompt.tsx:151, 158)
- Sheet title (screen reader / hidden): "Muse {version}" (UpdatePrompt.tsx:326)
- Preview sample content (shown only from Settings' preview): intro "The first full release since 1.5: new player designs, a new Home, and a smoother app."; groups "New designs", "Smoother", "Also new", "Fixed" with their 17 lines; cards "Three new players" — "Lens, Sleeve and Instrument join Classic, Vinyl, Full-bleed and Minimal.", "A new Home" — "Jump back in, your mixes, your week and your last 30 days, all on one page.", "Smoother and lighter" — "Scrolling, tabs and the player run smoother, and memory stays level the longer you listen." (UpdatePrompt.tsx:73-124)

### Charts
- "Goal" (charts.tsx:280); clock labels "12a", "6a", "12p", "6p" (charts.tsx:308-313); "Tap a day"; day letters "M", "W", "F"; "Less", "More" (charts.tsx:458, 468, 510, 520); share text "{count} · {N}%" (charts.tsx:615-616)
- Screen reader: "{label}: {value}, …" for the time chart; "Listening by hour. Most around {hour}."; "{rank}. {label}, {value}" (charts.tsx:193-195, 354, 545)

### Small shared pieces
- Wordmark "muse"; screen-reader "Muse" (Brand.tsx:56, 71)
- "Made by wahidalways"; screen-reader "wahidalways on X", "wahidalways on GitHub", "Opens in your browser" (Brand.tsx:18, 124-125, 157, 161-162, 182)
- Motto "All your music. Right on your phone." (Brand.tsx:21)
- Repeat-one mark "1" (icons.tsx:242)
- "Surprise me" (label given by the pages; screen-reader label here) and hint "Picks a random funky name, and a picture if you have not chosen one" (SurpriseButton.tsx:80-81)
- Alphabet strip (screen reader): "Jump to letter" (AlphabetIndex.tsx:90)
- Scrolling title: "…" at the end of a resting long title (MarqueeText.tsx:200-205)

## 4. Talks to

- Mini player and full player (`src/player/MiniPlayer.tsx`, `playerTransition.ts`, `useTrackSwipe.ts`): the bar draws the joined card, shows the progress line, and tells the player where the song pill and its cover are so the full player can grow from them. (BottomTabs.tsx:44-46, 729-755)
- Bar folding and dock hiding (`src/motion/barScroll.ts`): reads "bar is folded" and "dock is hidden", and unfolds the bar. (BottomTabs.tsx:33, 483)
- Native view `HideView` (`modules/muse-audio-metadata/views`): takes hidden bar forms and hidden tab pages out of drawing. (BottomTabs.tsx:32, 465; TabLayer.tsx:107)
- Blur: `expo-blur` with the page content as the thing blurred; Android 12+ only. (Glass.tsx:190-196)
- Haptics (`src/utils/haptics.ts`, `expo-haptics`): selection tick and light impact, both off when the Haptic feedback setting is off.
- Sideways-drag lock (`src/motion/gestureLock.ts`): a row swipe holds off the page-wide tab swipe. (SwipeQueue.tsx:78, 104)
- Favourites, ratings, playlists (`src/library/favorites.ts`, `ratings.ts`, `playlists.ts`): the song menu, heart, stars and playlist sheets read and change them.
- Queue (`src/playback/queueActions.ts`, `PlaybackController`): "Play next" and "Add to queue" from the song menu; the menu asks which song is playing. (SongMenu.tsx:114, 169, 177)
- Deleting a file: the song menu only hands the song to the opener's delete flow; the Android trash/confirm is elsewhere (`src/library/library.ts:74-80`). (SongMenu.tsx:67-70, 223)
- File details (`src/player/readAhead.ts` → native audio-details reader in `modules/muse-audio-metadata`): format and size for Song info. (SongInfo.tsx:27)
- Audio output state (`src/playback/output.ts`): the "Output" line in Song info. (SongInfo.tsx:38, 66)
- App "steps back" effect (`src/motion/depth.ts`, used by the app shell): every open sheet pushes the page behind back. (Sheet.tsx:100-103, 114)
- Android keyboard events: `keyboardDidShow` / `keyboardDidHide`. (useKeyboardLift.ts:26-33)
- Screen reader announcements: toasts are spoken once. (Toast.tsx:83)
- Search index (`src/library/search.ts`): the Add songs sheet. (AddSongsSheet.tsx:6, 37)
- Native cover readers (`modules/muse-audio-metadata`): list cover from the file's best picture (`getCoverThumb`), Android's own album picture as a file (`getArtworkFile`), the cover exactly as stored (`getFullCover`), every picture inside a file with its kind (`getFilePictures`), and whether covers can be written into files (`canWriteCovers`). (AlbumArtwork.tsx:5, 59-64; CoverSheets.tsx:26, 151, 287)
- App cache folder (`expo-file-system`): reads and writes the cover record files in `cache/muse-artwork/`. (AlbumArtwork.tsx:3, 123-124, 152-160, 204)
- Phone photo picker (`expo-image-picker`): square-cropped photo for a song cover (full quality) and for a playlist cover (quality 0.85). (CoverSheets.tsx:262; CoverPickerSheet.tsx:41-46)
- The internet: cover search for Change cover (`src/library/coverSearch.ts`: Apple Music / iTunes search, Deezer, MusicBrainz + Cover Art Archive) and downloading the chosen picture (`saveOnlineCover` in `src/library/covers.ts`). The only network use in this area besides the update sheet. (CoverSheets.tsx:29-30, 178, 189, 427)
- Writing a cover into the music file (`src/library/coverFiles.ts`): asked for after a download or photo is chosen. (CoverSheets.tsx:222, 253, 355)
- Lock screen / notification art (`src/playback/lockScreenArtwork.ts`): asks for Muse art as a PNG. Screen capture through `react-native-view-shot`. (MuseArtCapture.tsx:3, 31-54, 67)
- Accent that follows the art (`src/theme/dynamicAccent.ts`): the main hue of a song's Muse art. (AlbumArtwork.tsx:11, 310-312)
- Library preparation (`src/library/getReady.ts`): runs "make covers ahead" and shows its progress.
- Launcher icon switching (`modules/muse-audio-metadata`: `canSetAppIcon`; the switch itself is done by the app shell when Muse goes to the background, `src/MuseApp.tsx:612`): the App icon sheet only saves the choice. The icon variants are built by `plugins/withAppIcons.js` from `plugins/app-icons.json`. (AppIconSheet.tsx:5-6, 95-105)
- Accent engine (`src/theme/accentEngine.ts`, `src/theme/theme.ts`): palette presets, hex ↔ colour maths, contrast, and how an accent looks in light and dark. (PaletteSheet.tsx:11-12)
- Preview colours (`src/onboarding/previews.tsx`: `useTokens`): text, muted, card, line, accent colours for the pickers. (AppIconSheet.tsx:8; PaletteSheet.tsx:10; FolderPicker.tsx:8)
- Library filters (`src/library/leaveOut.ts`, `src/library/library.ts` `formatOf`): which files count as WhatsApp / Telegram / recordings / ringtones, which are left out, and a file's type name. (FolderPicker.tsx:9-10)
- GitHub over the internet (`src/settings/updates.ts`): the daily check for a newer release, and this version's release notes and picture cards for What's new; card pictures are fetched by web address. (UpdatePrompt.tsx:35, 605, 625; UpdateCards.tsx:27-33, 308)
- In-app update installer (native, `modules/muse-audio-metadata/files`): downloads the APK inside Muse with progress events, checks it against the release's SHA-256 fingerprint and size, opens Android's install prompt, reports "confirm / cancelled / failed / installed", and can cancel a download. Needs Android's "install unknown apps" allowance, handled natively. (UpdatePrompt.tsx:24-31, 214-235, 274-299)
- The phone's browser (`Linking.openURL`): opens the release page on GitHub ("Update on GitHub", "Get it on GitHub instead", "The full release on GitHub"). (UpdatePrompt.tsx:242)
- App coming back to the front (`AppState`): the check runs again then. (UpdatePrompt.tsx:643-647)
- Player look picker (`src/player/PlayerSkinSheet.tsx`) and the playing song (`PlaybackController`): "Try the new players". (UpdatePrompt.tsx:349, 390)
- Saved update state (`src/settings/updatePrompt.ts`, key `@muse/update-prompt/v1`) and the older `@muse/welcome-seen/v1` key.
- Shared play clock (`src/motion/playStep.ts`, `stepClock.ts`): the playing bars step 20 times a second with the record and the progress line. (EqualizerBars.tsx:4, 19, 54)
- The browser (`Linking.openURL`): maker's X and GitHub pages. (Brand.tsx:129, 185)
- `app.json`: the app version. (Brand.tsx:16, 23)
- Alphabet rules (`src/library/alphabet.ts`): re-exported by the alphabet strip for Library. (AlphabetIndex.tsx:8)
- Theme (`src/theme/theme.ts`, `styles.ts`): accent tones for icons and play buttons; all chart colours. (icons.tsx:5, 11-22, 314-352; charts.tsx:23-36)
- Native clipping view (`HideView` with `clip`, `modules/muse-audio-metadata/views`): the repaint box. (RepaintBox.tsx:3, 18)

## 5. Looks unfinished, unused or wrong

### Used nowhere, dead code, switched off
- `CreditLink` — the name "wahidalways" as a text link with an optional "open" icon — is used nowhere; `MakerCredit` replaced it. `CREDIT_URL` and `X_URL` are exported but only used inside the same file. (Brand.tsx:19, 118-141)
- The icon name `album-artist` (people) is not asked for anywhere in `src/`. (icons.tsx:44, 156)
- `useChartColors` and the types `ChartPoint`, `RankItem`, `Segment` are exported but used only inside charts.tsx. (charts.tsx:23, 85, 526, 576)
- `DEMO_WHATS_NEW` is `DEMO_UPDATE` with the version set to the value it already has; the two are the same thing. (UpdatePrompt.tsx:129)
- The blur-strength table has an entry for Solid (0) that is never read. (Glass.tsx:14)
- `pillRim` and `pillEdge` for Dark are kept only for the welcome previews; the Dark pill itself is drawn with the lens light. (Glass.tsx:120-123)
- Press feedback kind "scale" and "highlight" can be forced but no caller does; only "none" is ever passed (9 places). (Pressable.tsx:26-34)
- No TODO or FIXME notes in the folder. One marked shortcut: covers are made ahead for the first 2,000 songs only. (AlbumArtwork.tsx:169-170)
- Development-app ("Expo Go") branches that a native app has no use for: plain views in place of the native hide/clip view, "Needs the Muse app. Not available in Expo Go." in the App icon sheet, Song info's fallback to the file extension, the update sheet's pretend download. (AppIconSheet.tsx:147; SongInfo.tsx:22-23; UpdatePrompt.tsx:166-167, 256-273)

### Workarounds a native app will not need
- Bar forms are fixed layouts that cross-fade instead of one glass that resizes, because resizing glass made Android rebuild the blur every frame. All forms stay built and hidden. (BottomTabs.tsx:85-87, 323-332, 442-446)
- The folded form is built on a timer after launch (1.7 s Home / 0.7 s elsewhere) to keep the first fold from costing a frame. (BottomTabs.tsx:163-164, 349-356)
- Hidden bar forms are marked "never collapse" because React Native drops and re-creates plain views when their touch setting changes. (BottomTabs.tsx:471-481)
- The selected pill and the lens are drawn at whole screen pixels because an SVG is cut to its view's pixels. (BottomTabs.tsx:575-579)
- A see-through hairline border around the pill and lens, only so Android's shadow follows the rounded shape. (BottomTabs.tsx:1282-1296)
- The tapped tab lights through a "pending" value and a low-priority page change, because the page render would otherwise delay the bar. (BottomTabs.tsx:873-888)
- Animations limited to move/scale/fade on a tab change because size or position changes wait behind React drawing the page. (BottomTabs.tsx:950-954)
- Tab pages keep a fixed stacking order because changing it made React Native detach and re-attach whole pages (about 30 ms a tap). (TabLayer.tsx:36-49)
- Glass rim/shadow drawn in a separate layer that is switched to a cached layer 2 s after launch, because building it on the first frame cost about 30 ms. (Glass.tsx:21-39, 148-155)
- Swipe strip built only during a swipe and torn down after, because keeping about 20 extra views per row slowed scrolling. (SwipeQueue.tsx:58-70)
- Pressable drops its colour fade for one render 200 ms after release, because Reanimated keeps re-sending a finished transition's colour on recycled rows. (Pressable.tsx:20-24, 50-57)
- Sheets have their own gesture root because gestures inside an Android modal need one. (Sheet.tsx:60-63)
- Sheet corners are rounded on all four sides with the bottom two hidden under a 48-point skirt, because Android re-cut a top-only rounded shape on the CPU every frame. (Sheet.tsx:14-21)
- Sheets measure the keyboard overlap themselves because React Native modals do not resize for the keyboard. (Sheet.tsx:89-91; useKeyboardLift.ts:8-14)
- The sheet's rise is a transform, not a layout slide, because an Android modal re-laid everything out each frame. (motion.ts:100-108, elsewhere)
- The Add songs sheet stays mounted (hidden) on every playlist page, so it builds its search index only while open. (AddSongsSheet.tsx:35-37)
- Toast colours are set in the component because the theme's style converter keeps one tone per colour. (Toast.tsx:66-72)
- Covers go through the native module as files because Android's old `content://…/albumart/` addresses are no longer served reliably. (AlbumArtwork.tsx:14-22) (A native app reads them directly, but the behaviours in C1 and C2 still apply.)
- Covers arriving close together are shown in one batch (120 ms) because each arrival was its own React update that re-sent every running animation. (AlbumArtwork.tsx:109-120)
- Muse art is drawn with plain boxes, not vector drawing, to keep long lists light; quarter and half circles are whole circles cut by a square, because shapes with only some corners rounded were redrawn on the CPU every frame. (MuseArt.tsx:4-8, 151-152)
- Muse art is captured from an off-screen view to get a PNG for the lock screen, because it only exists as on-screen views. (MuseArtCapture.tsx:6-10, 92-98)
- One closing sheet and one opening sheet show badly together on Android, so Change cover waits 260 ms after the song menu or the full-size view closes. (CoverSheets.tsx:60-70)
- Change cover and the full-size view live in one host at the app root with their own gesture root (modal). (CoverSheets.tsx:43-45, 529-530)
- The hold ring's drawing is only created while a hold runs, because it is a cover-sized bitmap. (HoldToView.tsx:59-62)
- The cover's 1-point frame border is dropped under Muse art because it shifted the shapes. (AlbumArtwork.tsx:378-379)
- The palette's thumbs and preview are driven off the main thread and the colour handed over only on release, because a React redraw per finger move was too slow. (PaletteSheet.tsx:23, 71-77) (The behaviour "apply on release" is still what users see.)
- The switch thumb animates its own width because it has no children to re-lay out. (SettingsList.tsx:232)
- The update sheet's scroll listener and card pager do their maths off the main thread and tell the page only when the handle, Next/Done, the dots or the lit tab change. (UpdatePrompt.tsx:467-485; UpdateCards.tsx:76-84)
- The "Remind me" page moves the sheet down by a transform instead of resizing it, and fades in by opacity only, because a layout animation moved the whole sheet. (UpdatePrompt.tsx:310-311, 395-407)
- "Expo Go" cases: `demo` mode and "cannot install inside Muse" exist partly because the development app has no native installer. (UpdatePrompt.tsx:166-167, 274-277)
- Repaint box: React Native views never clip, so Android treated any moving thing as "changed anywhere" and redrew (and re-blurred) the whole screen; a native clipping view is wrapped around the playing bars, the scrolling title, the mini progress line and the record. (RepaintBox.tsx:5-16; EqualizerBars.tsx:29-31)
- The scrolling title is measured by putting it inside a sideways scroll view that never scrolls (the only way to get a line's full width), is moved at most 60 times a second because each move under the glass redraws the screen, and uses a second copy to loop. (MarqueeText.tsx:86-96, 170-175)
- The playing bars jump (not glide) to their state while out of sight, because gliding redrew the whole receding app each frame of the player's slide. (EqualizerBars.tsx:22-25)
- The come-in helper exists because Reanimated's own "entering" animation crashed OnePlus / Oppo / Realme phones in the player look rail (Muse 1.7). (Appear.tsx:8-13)
- The Muse mark without its name is given a fixed height because React Native measured the row as 0 high and the logo jumped at start. (Brand.tsx:54-56)
- The launch screen is a hand-made copy of Android's splash picture so the hand-over cannot be seen. (LaunchScreen.tsx:11-18)
- Icon sizes are corrected one by one because the icon font is not drawn to one optical size. (icons.tsx:75-121)
- Rolling numbers grow their clipping height with the phone's text size because Android grows the line. (RollingText.tsx:39-41)
- Charts report touches from the gesture thread and hold off the tab swipe through the shared sideways-drag lock. (charts.tsx:45-68)

### Reads like a bug or leftover
- BottomTabs.tsx:1103-1106: the comment "Hides the floating mini player while the bar is shrunk" sits above the Home icon drawing, not above the component it describes (line 1140). Harmless.
- PageBar.tsx:34: style passed as a one-item list (`[styles.collNavButton]`); no effect.
- SongMenu.tsx:114: "is this the playing song" is read once when the menu body draws, not watched; if the song changes while the menu is open, "Play next" / "Add to queue" do not appear or disappear until it is reopened.
- SongMenu.tsx:220-226: "Delete from phone" stays tappable for sample songs (its detail says "Sample song"); the row is not disabled here, so what happens is up to the opener's delete flow.
- PlaylistPickerSheet.tsx:25: the toast always says "Added to playlist", even when every song was already in it and nothing was added.
- AddSongsSheet.tsx:63-71: this search field is a plain text box, not the shared search field (no magnifier, no clear button, auto-correct left on), so it behaves differently from every other search box.
- Sheet.tsx:190: style passed as a one-item list (`[styles.sheetDone]`); no effect.
- Sheet.tsx:119-123: a guarded sheet calls the close handler on a drag past one third but never on a small drag; fine, but the backdrop tap and Back also go to the same handler, so "guarded" depends on every caller asking first.
- AlbumArtwork.tsx:203-205: the made-ahead record is written when the number still to do is a multiple of 50 (so also at the end); if the run is stopped in between (Muse closed), up to 49 covers are not recorded and are asked for again next start.
- AlbumArtwork.tsx:40-45: forgetting one song's covers clears the "resolved" memory but not a request still in flight, and not the made-ahead record (that one is keyed by file date, so it only resets if the date changed).
- CoverCollage.tsx:65, 93: with Muse art on for every song, a mix's or playlist's own photo is hidden (on purpose, per the comment), but the Playlist cover sheet still lets the owner pick a photo with no note that it will not show; the Change cover sheet does show such a note.
- CoverPickerSheet.tsx:36: the "from songs" grid lists every song that has a cover, one tile per song, so an album with 15 songs shows the same cover 15 times.
- CoverPickerSheet.tsx:69: "Automatic" says "Song covers" both when a photo and when one song's cover is in use.
- CoverSheets.tsx:562-574: in the full-size view the one-finger drag is always on; at 1× it has no room to move, so nothing happens, but it also means there is no swipe-down-to-close.
- CoverSheets.tsx:548-561: pinch zooms around the picture's centre, not around the fingers (only double-tap zooms on the touched spot).
- CoverSheets.tsx:170-185: the first online lookup starts on every opening, even when offline or when Muse art is on for every song.
- CoverSheets.tsx:483, 624: style passed as one-item lists; no effect.
- Avatar.tsx:294: a saved character number outside 0–11 falls through to the plain person shape (the profile store already limits it).
- MuseArtCapture.tsx:42-46: when the 3 s limit passes the caller gets nothing, but the job still finishes later and is kept for next time (fine); if the capture never starts (host not mounted), jobs pile up for the session.
- AppIconSheet.tsx:147: the user-facing text "Needs the Muse app. Not available in Expo Go." only exists for the development app; a native app always can set the icon.
- AppIconSheet.tsx:109-116: the two sample home screens show the saved icon only; there is no "look before you choose" (each tap saves at once), unlike the Muse art style sheet.
- PaletteSheet.tsx:116: a colour is compared with the saved accent in capitals; picking a preset that equals the colour in use is a no-op, fine. But the two sample cards (lines 294-297) and the name/kind line follow the saved accent, not the finger, so while dragging they lag until release.
- PaletteSheet.tsx:199: field length 9 although a code is at most 7 characters ("#RRGGBB"); 8-digit codes are rejected by the parser.
- PaletteSheet.tsx:149, 153: hue stops at 359.9, so pure red at the right end of the bar is never exactly reached (the same red is at the left end).
- FolderPicker.tsx:222: the type chips show for a folder with a single type too; tapping that one chip can only ever show the "Only {type} files here" toast.
- FolderPicker.tsx:116: which folders have their "+N more" opened is forgotten when the page is left (kept in memory only).
- FolderPicker.tsx:147: a folder with no counted types falls back to the scanner's own track count, which does not apply the skip rules.
- setup.tsx:26: the back button is the character "‹" as text, not the app's back icon used everywhere else (PageBar).
- SettingsList.tsx:179: the busy spinner uses the system default colour, not the theme's.
- UpdatePrompt.tsx:72-100: the preview's sample notes and cards are Muse 2.0's, not 2.1.1's; the preview therefore shows old content under the current version number.
- UpdatePrompt.tsx:60-61: the preview's pictures point at `docs/releases/next/` on the project's main branch; if those files are missing the preview silently falls back to the Muse mark and Muse art.
- UpdatePrompt.tsx:54-58: the preview's "from" version is "major.(minor − 1).0", so for 2.1.1 it reads "2.0 → 2.1"-style facts, a made-up number.
- UpdatePrompt.tsx:312-313: "Tomorrow" says "Same as closing this", but the daily check is "24 hours after the last answered check", not "tomorrow"; closing at 23:00 asks again at 23:00 the next day at the earliest.
- UpdatePrompt.tsx:616-617: when the installed version's release is not out yet, `seenVersion` is left as the old version, so every opening asks GitHub for the notes again until the release exists.
- UpdatePrompt.tsx:656-657: What's new and Update available are two separate sheets; the code returns early so both are never raised in one pass, but a later pass (app back to the front) can raise the update sheet while What's new is still open.
- UpdatePrompt.tsx:50: dates use the "en-GB" short month; on some phones that writes "Sept" (four letters), which is only a display matter here.
- UpdateFooter.tsx:113: the "Update, {size}" spoken label is only set when installing in-app with a known size; otherwise the button's own words are read (fine).
- UpdateCards.tsx:216-221: the opening "settle" runs for the first card every time the body mounts, including when the picture has not loaded yet (the settle may finish before the picture appears).
- ChangeLog.tsx:32: the tab row scrolls to the lit tab using positions recorded at layout; before layout it scrolls to 0 (harmless).
- charts.tsx:453: the heat map writes its date in the phone's own language, while the update sheet's dates are fixed to English ("en-GB") and the weekday letters "M", "W", "F" beside the map are always English.
- charts.tsx:333: with no listening at all the clock still takes midnight as its "peak": the middle shows midnight with a zero value and the screen reader says "Most around {midnight}" (unless the page hides the clock when there is no data).
- icons.tsx:17-21: the text, muted and danger icon colours are fixed values in this file, not taken from the theme's styles, so they can drift from the text colours they are meant to match.
- Brand.tsx:56: every Muse mark is announced as a heading "Muse", including the small ones inside update cards.
- MarqueeText.tsx:222-225: the edge fade only works for colours written as #RRGGBB; any other form fades to see-through black.
- EqualizerBars.tsx:54: with Android animations off the bars are frozen at the heights for "250 ms into the bounce", playing or not (apart from the rest/bounce blend).
- SurpriseButton.tsx:81: the spoken hint is fixed ("funky name, and a picture") whatever the page uses the dice for.

## 6. Coverage

All 52 files of `src/components/` (10768 lines) were read in full. The last column says where each exported name is covered.

| File | Lines | Read in full | Exported names → item |
|---|---|---|---|
| AddSongsSheet.tsx | 130 | yes | AddSongsSheet → B9 |
| AlbumArtwork.tsx | 428 | yes | AlbumArtwork → C1; clearArtworkMemory, forgetArtwork, preloadArtwork, artworkReady, makeCoversAhead → C2; generatedArtName, generatedArtFor, generatedArtHue → C3 |
| AlphabetIndex.tsx | 113 | yes | AlphabetIndex → G9; passes on indexLetter, letterPositions from `src/library/alphabet.ts` (elsewhere) |
| AppIconSheet.tsx | 256 | yes | AppIconSheet, AppIconMark, appIconName → D8 |
| Appear.tsx | 28 | yes | Appear → G13 |
| ArtStyleSheet.tsx | 122 | yes | ArtStyleSheet → C12 |
| Avatar.tsx | 315 | yes | Avatar, PRESETS → C13 |
| BottomTabs.tsx | 1353 | yes | BottomTabs → A1–A9; TABS → A1; TabGlyph → A10; HideWhenBarFolded → A11; HideForSelection → A12 |
| Brand.tsx | 200 | yes | BrandMark → G4; MakerCredit, CREDIT_NAME, LICENSE_URL, MUSE_MOTTO, APP_VERSION → G5; CreditLink, CREDIT_URL, X_URL → used nowhere else (section 5) |
| ChangeLog.tsx | 135 | yes | LogHead, LogTabs, LogGroups, LogEnd, TABS_HEIGHT → E4 |
| ConfirmSheet.tsx | 80 | yes | ConfirmSheet, ConfirmRequest → B3 |
| CoverCollage.tsx | 106 | yes | CoverCollage → C5; MixCover → C6; PlaylistCover → C7 |
| CoverPickerSheet.tsx | 104 | yes | CoverPickerSheet → C11 |
| CoverSheets.tsx | 699 | yes | openChangeCover → C8; openCoverViewer → C9; CoverHost → C8, C9, C4 (one host at the app root) |
| EqualizerBars.tsx | 71 | yes | EqualizerBars → G10 |
| FavoriteButton.tsx | 70 | yes | FavoriteButton → B14 |
| FolderPicker.tsx | 286 | yes | FolderPicker → D11; SkipAudioFrom → D12 |
| Glass.tsx | 224 | yes | Glass, useGlassColors → A15 |
| GoalPicker.tsx | 38 | yes | GoalPicker → D13 |
| HoldToView.tsx | 134 | yes | HoldToView → C10 |
| LaunchScreen.tsx | 32 | yes | LaunchScreen → G6 |
| LibraryTabsSheet.tsx | 42 | yes | LibraryTabsSheet → B10 |
| MarqueeText.tsx | 258 | yes | MarqueeText → G7 |
| MuseArt.tsx | 311 | yes | ART_SETS, Art, museArt, MuseArtView, MuseArtTile → C3 |
| MuseArtCapture.tsx | 107 | yes | museArtFile, savedMuseArtFile, MuseArtCapture → C4 |
| NamePrompt.tsx | 76 | yes | NamePrompt → B8 |
| PageBar.tsx | 50 | yes | PageBar → A16 |
| PaletteSheet.tsx | 448 | yes | PaletteSheet → D10; PaletteSwatch, inkOn → D9 |
| PlaylistPickerSheet.tsx | 65 | yes | PlaylistPickerSheet → B7 |
| Pressable.tsx | 109 | yes | Pressable, MusePressableProps → A19 |
| PressableScale.tsx | 59 | yes | PressableScale → A20 |
| RepaintBox.tsx | 19 | yes | RepaintBox → G14 (internal) |
| RollingText.tsx | 177 | yes | RollingText, RollingLine → G8 |
| SearchInput.tsx | 62 | yes | SearchInput → A18 |
| SettingsList.tsx | 348 | yes | SettingsSection → D1; SettingsRow → D2; SettingsInfoRow → D3; SettingsSwitchRow → D4; SettingsBlock → D5; Segmented → D6; TILE → D7 |
| Sheet.tsx | 250 | yes | Sheet → B1; SheetRow → B2 |
| SongInfo.tsx | 100 | yes | SongInfo → B5 |
| SongMenu.tsx | 229 | yes | SongMenu → B4 |
| SortSheet.tsx | 117 | yes | SortSheet, SortChoice → B6 |
| StarRating.tsx | 45 | yes | StarRating, starsLabel → B11 |
| SurpriseButton.tsx | 95 | yes | SurpriseButton → G11 |
| SwipeQueue.tsx | 173 | yes | SwipeQueue → A17 |
| TabLayer.tsx | 119 | yes | TabLayer → A13; PageVisible → A14 |
| Toast.tsx | 115 | yes | showToast, ToastHost → B13 |
| UpdateCards.tsx | 332 | yes | UpdateCards, prefetchCards, CoverFacts → E3 |
| UpdateFooter.tsx | 202 | yes | UpdateFooter, Stage → E5 |
| UpdatePrompt.tsx | 669 | yes | UpdatePrompt → E1; UpdatePopup, AvailableUpdate → E2, E6; DEMO_UPDATE, DEMO_WHATS_NEW → E7 |
| charts.tsx | 741 | yes | TimeChart → F1; ListeningClock → F2; CalendarHeatmap → F3; RankBars → F4; SegmentBar → F5; Meter → F6; useChartColors, ChartPoint, RankItem, Segment → internal to the charts (section 5) |
| icons.tsx | 363 | yes | ControlIcon, ControlIconName, opticalSize → G1; PlaybackGlyph → G2; usePlayerPlayButton, usePlayButtonColors → G3; CloseIcon, CheckIcon, MusicNote → G12 |
| ringPath.ts | 19 | yes | ringPath → C10 |
| setup.tsx | 103 | yes | Header → D14; StatusArtwork → D15; PrimaryButton → D16; MessageScreen → D17 |
| useKeyboardLift.ts | 41 | yes | useKeyboardLift → B12 |

Pieces that are internal to a file (not exported) are described inside the item of the file they belong to: the bar's forms, pill, lens, song-in-bar and dividers (A2–A9); the sheet panel (B1); the song menu body (B4); the name form (B8); the Change cover body, its tiles and the full-size view (C8, C9); the sample home screens (D8); the palette picker and its samples (D10); the update body, the fade-in page, the card page and picture, the download bar (E2–E6); chart helpers (F1–F3); the logo bar and credit chips (G4, G5).
