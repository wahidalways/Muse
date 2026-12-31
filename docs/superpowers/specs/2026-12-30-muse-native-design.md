# Muse native: design

Date: 2026-12-30. Status: **approved by the owner on 2026-12-30**, with the new features in two waves (section 8.2). The build plan comes next; each build step still starts only when the owner asks for it.

Lines marked **(my call)** are choices the owner did not make themselves. Lines marked **(owner)** are the owner's own words or decisions.

## 1. Why

Muse 2.1.1 is a React Native / Expo app. The owner finds it "slow, laggy, stuttery, sometimes crash". Five rounds of tuning in December 2026 reached the floor of what React Native allows. A throwaway native test app (section 3) showed the gain is real, so Muse is rebuilt as a native Android app.

The owner's requirements **(owner)**:

- Keep every existing feature, none of the bugs.
- Add more features and enrich the current ones. Redesign the whole thing where needed.
- Designed for both phones and tablets.
- Must run on a 2 GB RAM phone with a very weak processor.
- RAM efficient. No stutter on low battery.
- "i want 0 late frames", "not even a single frame should be missing".
- "processor ussages should be best".
- Android first. iPhone later, once the Android app satisfies them.

## 2. Goals, non-goals, anti-goals

**Goals**

1. Feature parity with Muse 2.1.1, checked item by item against `docs/native/features-2.1.1/` (636 items in six files).
2. Zero late frames that are the app's fault, in the standard test (section 6), on a fast phone and on a weak 2 GB phone.
3. Fits a 2 GB phone: fixed memory budgets (section 6).
4. Uses no processor when nothing moves, and next to none while playing with the screen off.
5. One app for phones and tablets, upright and sideways.
6. The owner's data survives the move: an update over 2.1.1 brings everything along, and old backup files still restore.
7. All 37 new features of section 8.2.
8. The app's rules and data are written so an iPhone app can reuse them later.

**Non-goals**

- An iPhone app now. Nothing is built or tested for iPhone in this project.
- Streaming, accounts, ads, analytics. Muse stays an offline player. The internet is used only when the person asks (cover search, lyrics search, update check).
- Rewriting the decoders. Muse's own APE, WavPack, ALAC, DSD and AIFF code moves over unchanged.
- Play Store release. Muse keeps shipping from GitHub with its own updater.

**Anti-goals** (these make it a failure even if it works)

- A feature of 2.1.1 lost without the owner having agreed to drop it.
- Any update that loses playlists, favorites, ratings, history, covers or settings.
- Smooth on the owner's fast phone but stuttering on a weak one.
- Work running in front that the visible screen does not need (2.1.1 was found "Getting seek bars ready" in front at more than one full processor core).
- Another layer between the app and Android (Flutter, a web view, a script engine).

## 3. What the test app showed

A throwaway app (`spike-native/`, about 1,460 lines of Kotlin: Library list, glass bottom bar, mini player, one full-player skin, real playback) was measured on the owner's OnePlus 9RT against Muse 2.1.1 and Poweramp, same ten minutes, everything paused.

| | Test app | Muse 2.1.1 | Poweramp |
|---|---|---|---|
| Late frames, scrolling the Library | 0.2–0.3% | 1.5–1.9% | 1.2–1.7% |
| Usual frame time, scrolling | 7 ms | 13 ms | 8 ms |
| Processor, scrolling (% of one core) | 85–92 | 113–145 | 58–66 |
| Late frames, player opened and closed 8 times | 2.5% | 2.8% | 1.3% |
| Memory in front | 97–160 MB | 347–376 MB | 265–280 MB |
| Memory 13 s after Home | 52 MB | 255 MB | 84 MB |
| Resting, paused, in front | 0 frames, 0.0% | busy making seek bars | 0 frames, 0.3% |
| App file | 3.7 MB | 18.3 MB | – |

A trace with Android's own verdict per frame, one scroll round each:

- Frames Android blames on the app: test app 4–5 of about 1,800; Poweramp 18 of 1,333.
- The test app's misses: 2–3 frames where new rows are built during a fast fling (0.5–2.2 ms past an 11.7 ms deadline); 1 first frame after a finger lands; 1 caused by the measuring tool itself.
- Android or the display dropped another 1–2 frames a round on their own, for both apps.
- With the blur on, the render thread needs 4.5 ms a frame.

Where the scrolling processor use goes, measured later the same day (17:15–17:20, same phone, paused, percent of one core):

| | Test app, blur on | Test app, blur off | Poweramp |
|---|---|---|---|
| Whole app | 81–83 | 71–72 | 56–62 |
| Render thread | 41 | 32 | 30 |
| Main thread | 23 | 25 | 11 |
| Frames drawn per round | 1,700–1,760 | 1,730–1,820 | 1,335 |
| Late frames | 0.23–0.41% | 0.16–0.22% | 1.2–1.7% |
| Usual frame time | 7 ms | 5–6 ms | 7–8 ms |

- The blur costs about 10 points, not most of the total.
- Without blur the render thread matches Poweramp's while drawing a third more frames.
- The gap that remains is the main thread: the Compose list needs more than twice what Poweramp's own list needs.

In an emulator set to 2 GB and 2 cores the test app used 49–69 MB while playing (the emulator does not count graphics memory) and about 690 MB stayed free.

What this does **not** show: anything on a weak processor or weak graphics chip, anything while music plays on the phone, tab changes, cold start, battery saver.

## 4. Constraints

- **Phones to serve.** Android 7.0 and newer, as today **(my call: keep it)**. 32-bit and 64-bit ARM phones; today's Muse is 64-bit only, and many 2 GB phones are 32-bit **(my call)**.
- **Weak-phone proof needs a real weak phone.** The owner has none yet. An emulator can imitate 2 GB of RAM and fewer cores, not a slow processor or graphics chip. Until a real one is on hand, weak-phone goals are untested and say so.
- **Same app identity at release.** Package `com.muse.offlineplayer`, the same signing key, a higher version code, so it installs over 2.1.1.
- **No Mac.** The owner works on Windows. iPhone builds need a Mac and a paid Apple developer account, so nothing here may depend on them.
- **The owner's working rules.** Build, commit and push only when asked. No Claude co-author line. Mocks stay local in `artifacts/`. Before any redesign mock, list every feature and state of the screen from the parity list. Phone tests: check what is in front before any tap, keep the media volume silent, change none of the owner's settings.
- **Reuse.** 27 of the 32 Kotlin files in today's native module do not depend on Expo or React Native and move over as they are (`docs/native/features-2.1.1/native.md`, section 7). They are written against Media3 1.9.1.

## 5. Approaches

**Considered**

1. **Native Android in Kotlin; the rules and data in a shared Kotlin part.** Screens with Jetpack Compose, playback with Media3. The shared part holds no Android classes, so an iPhone app can reuse it.
2. **Android-only Kotlin, iPhone written separately later.** A little quicker now. All rules (statistics, mixes, shuffle, queue, backup format) would be written twice.
3. **One codebase for both phones from day one (Flutter, or Compose for iPhone screens too).** iPhone sooner. It puts a layer between the app and the phone again, and cannot be built or tested without a Mac.

**Picked: 1 (my call; the owner was told and did not object).** It gives the measured native gain now and keeps the iPhone door open at almost no cost.

**How far the sharing goes now (my call):** the shared part is an ordinary Kotlin module that imports nothing from Android and uses only libraries that also exist for iPhone. iPhone build targets are switched on later, when there is a Mac. No iPhone tooling is set up in this project.

**Second choice inside 1: how the hot screens are drawn.** Three things decide whether frames are late: flinging a song list, opening and closing the player (with a song change inside it), and dragging the seek bar. For lists there are three candidates: Compose's lazy list, Android's RecyclerView, or one hand-drawn surface where the app draws every row itself. For the player sheet and the seek bar the candidates are Compose with every moving part on its own layer, or a hand-drawn view. **Not decided on paper (my call):** the first build step is a bake-off of these on the 9RT and on the weak phone, and for each of the three the first candidate that reaches zero late frames with room to spare is used. The rest of the app is Compose either way.

- **The bake-off is a stop gate.** No screen is built before each of the three has a winner on the 9RT.
- **The weak phone may arrive later.** Work does not wait for it **(my call)**. Hot screens sit behind a narrow boundary so their drawing technique can be swapped, the bake-off is repeated on the weak phone the day it is on hand, and the risk of rebuilding a hot screen then is accepted.

## 6. Performance rules

These are release rules, not hopes. A step that breaks one is not done.

**Frames**

- Counted from a trace with Android's frame timeline, not from `gfxinfo`. A frame Android marks "App Deadline Missed" is ours. Frames it blames on the display or on itself are listed separately and do not fail the rule. "Buffer Stuffing" is not counted: those frames are shown on time.
- **Standard test**, each part ×3, on the 9RT (120 Hz) and on the weak phone: 12 flings on the Library with 600+ songs; player opened and closed 8 times; every tab visited twice; 8 song changes in the full player by button and by swipe; Home scrolled top to bottom; Up Next and Lyrics opened. Run once paused, once while playing, once with Android's battery saver on.
- **Rule: zero frames blamed on the app** in the standard test. The first frame after a finger lands is counted too; if the bake-off shows Android blames every app for it, the owner is shown the evidence and decides whether it stays in the rule.
- **Pass and fail.** All three runs of a part must show zero. A run with a blamed frame is read from its trace to find the cause; it is never simply repeated until it passes. If a step still cannot reach zero after that, later steps stop, and the owner is shown the trace and decides: keep working on it, or carry on with the gap written down.
- **Android 11 and older.** Android's per-frame verdict exists only on Android 12 and newer. So the weak test phone should run Android 12 or newer. On older Android (emulators) the weaker count from `gfxinfo` is used and reported as the weaker check it is.
- The measuring tool is fixed first: it must not read memory or frame statistics while anything still moves (it caused one late frame a round in section 3).

**Memory** (first budgets, to be confirmed on the real weak phone, **my call**)

| | 1080p phone, full look | 720p 2 GB phone, light look |
|---|---|---|
| In front, any screen | 150 MB | 110 MB |
| In the background, playing | 60 MB | 50 MB |
| Covers held in memory | 1/8 of the app's limit | 1/16 |

**Processor and battery**

- **Best processor use (owner): "85–92% too much. we need to do half of poweramp if possible."**
  - **Target:** in every part of the standard test, half of Poweramp's processor use on the same phone in the same session.
  - **Accepted for scrolling (owner, after the numbers below): "i will accept at 35–50%, clearly below Poweramp."** So scrolling passes at 50% of one core or less and clearly below Poweramp in the same session; half of Poweramp (about 30%) stays the aim.
  - **Hard rule (my call):** never more than Poweramp's, with the look Muse ships as that phone's default.
  - **Where it stands in the test app** (section 3): resting 0.0% against 0.3% and opening the player 26% against 52% already meet the target. Scrolling is 85–92% against 58–66%; the target there is about 30%.
  - **What scrolling is made of** (section 3's second table): with the blur off the test app is at 71–72%, Poweramp at 56–62%. The render threads are level; the main thread is 25 against 11; and the test app draws about 1,800 frames a round where Poweramp draws about 1,335.
  - **Finding the floor comes first (my call).** Part of every frame is Android's own drawing work that no app can remove. The bake-off measures that floor with a list that draws almost nothing. If half of Poweramp is below the floor, the owner is shown the measurement and the target becomes the floor plus a tenth.
  - **Levers, in order of size:** rows that cost nothing to move (the hand-drawn list; the main thread is the biggest gap); no frame drawn when nothing moved a whole pixel, which is most of the tail of a fling; no live blur while a list moves (about 10 points); no separate layer per cover; no cover or clean-up work on other threads during a fling.
- Paused and in front, nothing moving: 0 frames, 0% processor.
- Playing, screen off: the player only. No timers of the app's own faster than once a second.
- Work the visible screen does not need (seek-bar waveforms for the whole library, cover preparation, library checks) runs only for what is about to be shown or played, or later while the phone charges and rests. Never in front as a batch.
- With Android's battery saver on: no such background work at all, light look, and the standard test must still pass.

**Start**

- From a tap on the icon to a usable Library: 1 second on the 9RT, 2.5 seconds on the weak phone (first targets, **my call**; 2.1.1's start is measured in the first step for comparison).

**A lighter way of drawing, built on what 2.1.1 already has**

2.1.1 already has the pieces: Bar style Blur or Solid, the "Save battery" and "Muse look" bundles, and a lighter Home that switches on by itself on low-end phones. The new app keeps those switches and their wording and adds no new one.

- **What "lighter" covers grows** from Home to the whole app: no live blur, flat fills, fewer layers, calmer motion. Same layout, same features.
- **Who gets it by default (my call):** a phone that 2.1.1's own low-end rule catches, or that Android reports as low-RAM, starts with the Save battery bundle chosen in first run. The person can change it, as today.
- **Android's battery saver (new, my call):** while it is on, Muse draws as if Save battery were on, without changing the person's saved settings.
- **Blur on Android 11 and older is the owner's decision** (section 14). Live blur is cheap only on Android 12 and newer. 2.1.1 offers Blur on every version.
- All motion moves, scales or fades; no motion changes a layout.

**Size**

- App file at most 10 MB **(my call)**.

## 7. The shape of the app

Five parts **(my call)**. A part may only use the parts listed after it.

| Part | Holds | Uses |
|---|---|---|
| `app` | Start, navigation, phone or tablet frame, wiring | all |
| `ui` | Every screen, the skins, the looks, motion | `core` |
| `playback` | The Media3 service, queue engine, notification, widgets' player side, Muse's own decoders and output stage (moved from today's module) | `core` |
| `data` | Database, settings, files, library scan, tag and cover reading, backup and restore, the one-time import from 2.1.1 | `core` |
| `core` | The rules, with no Android classes: song and queue model, shuffle, Previous rule, when a play counts, every statistic and mix, smart lists, sort orders, search matching, colour-from-cover rules, backup file format | nothing |

- **A real database** replaces today's named entries and JSON files **(my call)**. Today the history is cut at 5,000 plays and the library is one JSON file rewritten whole. The database keeps the whole history, which "Your year in Muse" and the heat marks need.
- **Song identity** changes from Android's row number to the song's storage volume plus its path below that volume, with Android's number kept as a second key **(my call)**. Today a rescan or a new phone can change the number; backups already carry the path to repair that.
  - Two files with the same path on the phone's storage and on a card are two songs, because the volume is part of the key.
  - A picked-folder file with no path (a USB drive, a cloud folder) is keyed by the same value 2.1.1 hashes into its `doc-` id (`native.md`, section 6.3, "Song identity"), so its saved data still matches.
  - Matching a backup from another phone goes by the path below the volume, as 2.1.1's restore does. When two volumes here hold that path, the same kind of volume (phone storage or card) wins.
- **Screens never read files or the database on the main thread.** A screen asks `core` for a ready list and draws it.
- **Tablets and sideways** use three widths: narrow (phone upright), middle (phone sideways, small tablet), wide (tablet). Every screen is built for all three when it is built, not afterwards. Wide screens show the list and the player side by side.

**Left to the builder:** which database library (one that also exists for iPhone), how parts are wired together, file layout inside each part, and the exact drawing technique for hot screens after the bake-off.

## 8. What it does

### 8.1 Everything Muse 2.1.1 does

The parity list is `docs/native/features-2.1.1/`, written from the code on 2026-12-30 and cross-checked (all 235 source files named, all 35 saved-data keys and all 30 preference fields present):

| File | Covers | Items |
|---|---|---|
| `player.md` | Full player, seven skins, mini player, lyrics, Up Next, seek bars, song-change motion | 98 |
| `screens.md` | Home, Library, Collections, Search, Stats, Settings, setup pages | 152 |
| `components.md` | Bottom bar, sheets and menus, covers and Muse art, pickers, update sheet, charts | 91 |
| `settings-theme-onboarding.md` | Preferences, looks and colours, first run | 68 |
| `playback-library-data.md` | Playing and queue, notification and widgets, scan, lists, history and statistics, equalizer, backup | 145 |
| `native.md` | Formats and decoding, sound output, tags and covers, waveforms, files, updater, app setup | 82 |

- Every item is built or explicitly dropped with the owner's yes. The build plan carries the list as a checklist.
- Each file ends with a section "Looks unfinished, unused or wrong" (more than 140 entries). None of those is carried over as it is. For each, the builder proposes fix, keep or drop; anything that changes what a person sees goes on a "changes from 2.1.1" list for the owner.
- Workarounds that exist only because of React Native or Expo (listed per file) are not rebuilt.
- Wording, numbers and rules in the lists are the reference. Where a list and the 2.1.1 code disagree, the code wins and the list is corrected.
- **Covers (owner, 2026-12-31): "also original artwork and downloaded artwork both will be saved".** A song's original picture is never replaced or lost. A download goes into the song's file in front, with the original behind it, as 2.1.1 does; Muse also keeps the download in its own storage. A file that cannot take a picture is left alone. Change cover shows both, and switching between them needs no internet.

### 8.2 New and richer features

**All of these are in the design (owner: "included all the new features in design").** 37 features: 15 in wave 1, 22 in wave 2. There were 38; the owner dropped Bookmarks on 2026-12-31 ("bookmark is not needed."). Stories still remember where they stopped. Each was checked as absent from 2.1.1. Wave 1 ships with Muse 3.0 and wave 2 in the releases after it; the owner approved the two waves.

*Seek bar*

| Feature | What it does | Wave |
|---|---|---|
| Fine scrubbing | Slide the finger away from the bar and it moves slower (half, quarter, fine) | 1 |
| Preview while dragging | A bubble with the time, and for timed lyrics the line at that spot | 1 |
| Undo a jump | A "Back to 12:31" chip for five seconds after any jump | 1 |
| Jump buttons | 10, 15 or 30 seconds back and forward, also by double-tapping a side of the cover | 1 |
| Chapters | Marks from the file's own chapters, or at long silences in long recordings | 2 |
| A–B loop | Mark a start and an end; it repeats between them | 2 |
| Heat marks | A faint line showing the parts replayed most, from the person's own history | 2 |
| Hold to wind | Holding Next or Previous fast-forwards or rewinds | 2 |

*Long audio*

| Feature | What it does | Wave |
|---|---|---|
| Stories shelf | Long recordings get their own place with progress, "Continue listening" and finished marks, kept out of shuffle and mixes | 1 |
| Skip silence | Long silences are shortened while playing | 2 |
| Voice boost | Speech is made clearer and louder | 2 |
| Sleep-timer extras | Shake to add ten minutes; stop at the end of a chapter | 2 |

*Sound*

| Feature | What it does | Wave |
|---|---|---|
| Volume levelling | Every song plays at the same loudness | 1 |
| Sound per device | Equalizer and volume remembered for each headphone, speaker or car | 1 |
| Signal path card | The file's format, what Muse changed, and what the phone sends out | 2 |
| Headphone correction | Correction profiles for headphone models, and a finer equalizer | 2 |
| Mono and balance | One-ear listening and left–right balance | 2 |

*Library tools*

| Feature | What it does | Wave |
|---|---|---|
| Title clean-up | Turns messy YouTube-style names into a clean title and artist, in bulk, with approval | 1 |
| Tag editor | Title, artist, album, year and genre for one song or many | 1 |
| Find lyrics online | On demand, saved with the song, the way covers work today | 1 |
| Lyrics timing tool | Tap along to give plain lyrics their timings | 2 |
| Own smart lists | Lists built from rules the person sets | 2 |
| Library health | Duplicate finder; songs with no cover, unknown artist or a broken file | 2 |
| Playlist import and export | Playlists move in and out as files | 2 |
| Recent searches | The last searches, one tap away | 2 |

*Look and feel*

| Feature | What it does | Wave |
|---|---|---|
| Phone and tablet layouts | Upright and sideways; list and player side by side on wide screens | 1 |
| Bangla interface | Next to English | 1 |
| Wallpaper colours | The phone's wallpaper colours as one more accent choice | 2 |
| Lyrics stage | Lyrics full screen, the screen stays on, a lyric can be shared as a picture | 2 |
| Car mode | Giant buttons, switched on by the car's Bluetooth | 2 |
| Choosable gestures | The person picks what a double-tap or a swipe does in the player | 2 |
| Your year in Muse | A year's listening told like the weekly story | 2 |
| Live visualiser | Moving bars or a scope in the player; off by default and off under Save battery | 2 |

*Outside the app*

| Feature | What it does | Wave |
|---|---|---|
| Notification buttons | Favorite and jump buttons on the notification and lock screen | 1 |
| Quick tile and shortcuts | Shuffle all, Continue and Search from the Quick Settings panel and the app icon | 1 |
| Scheduled backup | A backup saved to a chosen folder on a schedule | 1 |
| Android Auto | Muse on car screens. Car screens show only Play Store apps unless the person switches on Android Auto's developer setting | 2 |

**Rules for every new feature**

- It obeys section 6. A feature that works on the sound or moves all the time (levelling, skip silence, voice boost, the visualiser) is off by default wherever it would break a performance rule, and Settings says what it costs.
- Like the equalizer today, anything that changes the sound steps aside while a song plays bit-perfect.
- The internet is used only when the person asks (lyrics search, as cover search today).

**Not included: the three that need the internet all the time.** Sync between phones through the person's own Google Drive, casting, and scrobbling would change Muse from an offline player. **My call:** leave room for sync (the database records when each row last changed), build none of the three. The owner can add them.

**How a feature is built**

- The database is laid out in step 1 with a place for all 37 (chapters, loops, jump history for heat marks, Stories progress, sound per output, levelling values, smart-list rules, fetched lyrics and timings), so wave 2 needs no rebuild.
- A feature that lives inside a screen is built **with that screen** when it is in wave 1, and added to that screen in wave 2 otherwise. Screens are designed from the start with room for their wave 2 features.
- Each feature has one line here. Before its screen is mocked, its rules are written out in the same form as the parity lists (states, options, rules, wording) and the owner approves them with the mock.

### 8.3 Redesign

- Muse keeps its identity: the skins, the accent engine, its fonts, Muse art **(my call)**.
- Every screen is laid out again for the three widths.
- Screens that gain new features (the seek bar, the player, the Library with Stories, Settings) are redesigned around them.
- For each screen family the order is: features and states from the parity list, then local mocks in `artifacts/` for phone and tablet, then the owner picks, then it is built. No screen is built from a look the owner has not seen.

**Decided by the owner on 2026-12-31**, while the pictures for build step 2 were drawn:

- **One phone design.** The player from top to bottom: cover, title and artist, details line, seek bar with times, play buttons, and a bottom row with Lyrics and Up Next. The seek bar sits under the title because that is easier to use ("i want best not special").
- **The player opens as one song,** on every device. Lyrics and Up Next are two named buttons; neither is open by default.
- **Tablets:** the full player covers the whole screen, sideways too. It is never a panel beside the list. Two designs are drawn; the owner has not picked one yet.
- **Seek bar:** Waveform keeps today's look. Wave keeps 2.1.1's look with a better flow. Straight is drawn anew. No dots or marks on the bar, in any state. Chapters, the A–B loop and heat marks (wave 2) need another way to show themselves; that is settled with their own mocks.
- **Seek bar colour** follows the Play button's setting: Neutral by default, Accent as the other choice.
- **Small player:** a plain thin progress line, never a waveform.
- **Volume slider:** the first thing in the ⋯ menu. A setting, off by default, keeps it on the player.
- **Colours and name:** new accent colours join today's seven, and the app gets a new name. Neither is picked yet. The logo may change too.
- Every page, on phone and tablet, is checked against Nielsen's 10 usability heuristics.

The pictures are in `artifacts/native-design/step2/`, which is not in this repository. `BRIEF.md` there has the exact sizes.

### 8.4 Four things that must be best

The owner on 2026-12-31, about Muse 2.1.1: "current lyrics is slow, same goes for up next. same goes for tittle sorting is slow and i think equlizer is broken is worst . so we need make these best".

For each of the four, the cause in 2.1.1 is found before the new one is built, so that it is not repeated. The search had only begun when work stopped on 2026-12-31:

| | Known so far | Still to look at |
|---|---|---|
| **Equalizer** | The list below, read from the code | The point marked "not proven"; `src/equalizer/ui/Sliders.tsx`; whether crossfade plays through a second player that has no equalizer |
| **Sorting by title** | `src/library/sortTracks.ts` already builds one sort key per name and keeps it, so the comparing is unlikely to be the slow part (not measured) | What happens after the sort: `src/library/browse.ts`, `src/screens/LibraryTab.tsx` |
| **Lyrics** | Nothing yet | `src/library/lyrics.ts`, `src/player/FullPlayer.tsx` |
| **Up Next** | Nothing yet | `src/player/QueuePane.tsx`, `src/player/UpNextList.tsx` |

**The equalizer in 2.1.1** (`MuseAudioEffectsModule.kt` in `modules/muse-audio-metadata/`, and `src/equalizer/`):

- **It is the phone's, not Muse's.** Muse hands its 10 bands to Android's own effect: `DynamicsProcessing` from Android 9, the basic `Equalizer` before that. How it sounds, and whether it works at all, depends on the phone.
- **It can fail without saying so.** Android's errors are swallowed (`attempt`, line 292). When neither effect can be created, `applyConfig` still answers true, and it does not try again until the equalizer is switched off and on or the player gets a new session. The page never looks at the answer (`syncEffects`, `equalizerStore.ts:81`), so it says "on" over unchanged music.
- **Two equalizers can run at once.** `announce` (line 151) tells the phone's equalizer apps which music is Muse's, and nothing notices when one of them takes over.
- **Dragging a slider is heavy and jumpy.** Every step sets all 10 bands again on the app's main thread, and each value jumps instead of gliding. That fits the crackling and the slow page the owner reported on 2026-11-08.
- **A boost makes the music quieter.** Everything is lowered by the largest boost so that nothing clips (`headroom`, `sound.ts:59`): by 22 dB when a low band and the bass boost are both at their maximum.
- **Switching it on or off can leave a short gap,** because the sound path is rebuilt (`applyOffload`).
- **Not proven:** Android's effect seems to work in blocks of about 10 ms. The 31, 62 and 125 Hz sliders could then hardly be told apart. To check in Android's source: `DPFrequency.cpp`, `EffectDynamicsProcessing.cpp`, `DynamicsProcessing.java`.

**Proposal for the new equalizer (my call, the owner has not seen it yet):** Muse's own filters inside its own sound path (a Media3 `AudioProcessor`). It then sounds the same on every phone, values glide, a limiter catches loud parts instead of lowering everything, and switching it leaves no gap. When it cannot work, as with bit-perfect output, the page says so in plain words. It costs some processor while it is on; that is measured against section 6. The extra modes the owner had taken out on 2026-11-08 stay out.

**How "best" is checked (my call):** opening Lyrics and Up Next is already part of the standard test in section 6; changing the sort order of the Library joins it. For the equalizer, a test on the computer sends tones through it and checks the level of every band.

## 9. Moving the owner's data

- **Update over 2.1.1.** On first start the new app finds 2.1.1's data in the app's own storage (the settings entries, `listening-history-v1.json`, the cover and photo folders) and imports it once into the database. The old data is left in place untouched until a later release, so a failed import can be repeated.
- **Song ids** from 2.1.1 are mapped to the new identity through the library on the phone, the way 2.1.1's own restore does it. Songs no longer on the phone keep their history under a "gone" mark.
- **Backup files.** The new app restores 2.1.1's backup files, versions 1 and 2 (format in `playback-library-data.md`, section 2.2), and writes its own newer version.
- **Proof before release.** Android does not let a computer read 2.1.1's storage on the owner's phone, so the proof goes through a backup file **(my call)**:
  1. The owner makes a backup file with 2.1.1 on their phone and hands it over.
  2. 2.1.1 is installed on an emulator and that file is restored into it. That emulator now holds the owner's real playlists, favorites, ratings, history, covers and settings in 2.1.1's own storage.
  3. A build of the new app with Muse's package and signing key is installed over it. The import runs, and the counts of playlists, favorites, ratings, plays and photos must match what 2.1.1 showed.
  4. What a backup file leaves out (the queue and where the song stopped, the sound-output switches, entries in older formats) is proven the same way with data made on the emulator by 2.1.1 and by older Muse versions.
  5. The same backup file is also restored straight into the new app.
- On the owner's phone the first import happens with the pre-release. The owner makes a fresh backup file first, and 2.1.1's data stays in place untouched.

## 10. How it gets checked

- **Rules in `core`:** tests on a computer, with examples taken from what 2.1.1 produces for the same data (statistics, mixes, shuffle order rules, backup parsing).
- **Decoders:** the existing test harnesses in `scripts/native-tests/` move with the code.
- **Screens:** pictures of every main screen in both themes, both looks and all three widths on emulators, looked at before each release. Emulators: 720p 2 GB phone, 1080p phone, a tablet; Android 7, 10, 12 and the newest.
- **Performance:** the standard test of section 6 at the end of every build step that touches a screen, on the 9RT, and on the weak phone once there is one. Each step is also compared with Poweramp on the same phone.
- **Memory on 2 GB:** the 2 GB, 2-core emulator for staying alive and background kills; the real weak phone for the numbers.

## 11. Rollout

1. During the build the app installs **beside** Muse under a test name and package **(my call)**, so the owner keeps using 2.1.1.
2. When the parity list is fully ticked and the performance rules pass, it switches to Muse's own package and goes out as a pre-release on GitHub.
3. After the owner has used it on their own data, it becomes Muse 3.0 and replaces 2.1.1 through the normal update.
4. Until then 2.1.1 only gets fixes for real defects (one is already known: an endless loop when reading the cover of some songs from picked folders).

## 12. Build order

The build plan (next document) breaks these into small steps, each ending in something measurable.

0. **Ground and gates.** Project skeleton with the five parts; the fixed measuring tool; 2.1.1's own numbers for start and the standard test; the hot-screen bake-off.
1. **Engine without screens.** Library scan and database, tags and covers, the Media3 service with Muse's decoders and output stage, queue rules, notification and lock screen, history.
2. **Library, mini player, one full-player skin, seek bars.** First point where the standard test runs on real screens, in all three widths.
3. **The other skins, lyrics, Up Next, song-change motion.**
4. **Home, Stats, Collections, Search.**
5. **Settings, first run, looks and accents, equalizer, backup and restore, the import from 2.1.1, updater, widgets, app icons.**
6. **Wave 1 features that stand apart** (title clean-up, tag editor, lyrics search, scheduled backup, Quick Settings tile and shortcuts, Bangla). Wave 1 features that live inside a screen were built with it in steps 2 to 5.
7. **Parity sweep, data-move proof, pre-release, release as Muse 3.0.**
8. **Wave 2 features,** screen family by screen family, each release measured against the same rules.

Redesign mocks and feature rules for a screen family are agreed before its step starts.

## 13. Risks

- **The weak phone is unknown.** Every number so far is from a Snapdragon 888. Zero late frames on a weak processor may need the hand-drawn list and the light look everywhere. The bake-off exists to find that out first.
- **Size.** 636 parity items plus 37 new features is many months of steady work. Putting all 37 into the first release would hold back the fast app for everyone until the last of them is done; that is why section 8.2 draws two waves.
- **The glass look.** It may stay limited to strong phones.
- **The data move.** 2.1.1 keeps data in several forms with several old versions; the import needs the real-data proof of section 9.
- **iPhone assumptions.** The shared part is designed for reuse but not proven on an iPhone. iPhone cannot scan the whole phone for music; it will need its own way to add songs.

## 14. The owner's decisions still open

1. Decided: 37 new features are in (Bookmarks was dropped on 2026-12-31), wave 1 with Muse 3.0 and wave 2 in the releases after it.
2. A real 2 GB phone for testing, running Android 12 or newer (section 6).
3. Blur on Android 11 and older: keep a live blur there at a cost in frames, or draw Blur as still see-through glass on those versions (section 6). This changes what people on old Android see compared with 2.1.1.
4. Replace Muse in place as 3.0 after a side-by-side test phase (section 11), or ship as a separate app.
5. Leave room for sync later (section 8.2).
6. Keep Android 7.0 as the oldest supported version.
7. The first-frame-after-touch question (section 6), once there is evidence.
