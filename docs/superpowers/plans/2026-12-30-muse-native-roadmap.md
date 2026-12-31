# Muse native: roadmap of build plans

Date: 2026-12-30. **Spec:** `docs/superpowers/specs/2026-12-30-muse-native-design.md` (approved by the owner on 2026-12-30). Section numbers below point into it.

The design is too large for one plan, and later steps depend on what earlier steps measure. So there is **one plan per build step** of section 12. Only the first is written in full now. Each later plan is written when the step before it has passed its gate, because it needs that step's numbers and the owner's choice of mocks.

## Rules that hold for every plan

- A step starts only when the owner asks for it. Commit only when the owner asks, never push unasked, never a Claude co-author line.
- Building on this PC with Gradle is part of a started step. Installing on the owner's phone or tapping it happens only after the owner says the phone is free, in one go.
- A step is done when its gate passes: the performance rules of section 6 (measured with `native/tools/perf`), its parity items ticked, its tests green.
- A run with a frame blamed on the app is read from its trace. It is never repeated until it passes. If zero cannot be reached, later steps stop and the owner decides (section 6).
- Mocks stay local in `artifacts/`. No screen is built from a look the owner has not seen (section 8.3).
- New work lives in `native/`. The React Native app in `src/`, `modules/` and `App.tsx` is not edited by these plans; 2.1.1 only gets fixes for real defects (section 11).
- Nothing under `credentials/` is opened before plan 7.

## The plans

| Plan | Builds | Gate that ends it | Must be agreed before it starts |
|---|---|---|---|
| **0. Ground and gates** | `native/` project with the five parts; the fixed measuring tool; baselines of 2.1.1 and Poweramp; the hot-screen bake-off | A winner for the song list, the player sheet and the seek bar on the 9RT, or a stop with the trace shown to the owner | Nothing more. Written: `2026-12-30-muse-native-0-ground-and-gates.md` |
| **1. Engine without screens** | Library scan and database, tags and covers, the Media3 service with Muse's decoders and output stage, queue rules, notification and lock screen, history | Plays every format of `native.md` section 3 from a command line on an emulator; `core` rules match 2.1.1's results on the same data; background memory within budget on the 2 GB emulator | Which database library (one that also exists for iPhone; looked up, not guessed). The written rules of wave 1 features that touch the engine: Stories, volume levelling, sound per device, notification buttons. The owner's yes to how the new equalizer works (section 8.4) |
| **2. Library, mini player, one skin, seek bars** | The first real screens in all three widths, with the wave 1 seek-bar features and the Stories shelf | The standard test passes on real screens, paused, playing and with battery saver on | Mocks for phone and tablet picked by the owner. The owner's decision on Blur for Android 11 and older (section 14, point 3) |
| **3. Other skins, lyrics, Up Next, song-change motion** | The remaining six skins and their panes | Standard test for every skin | Mocks picked per skin |
| **4. Home, Stats, Collections, Search** | Those screens, three widths | Standard test including Home scroll and every tab | Mocks picked |
| **5. Settings and the rest of the app** | Settings, first run, looks and accents, equalizer, backup and restore, the one-time import from 2.1.1, updater, widgets, app icons | Standard test; a 2.1.1 backup file restores with matching counts | Mocks picked |
| **6. Wave 1 features that stand apart** | Title clean-up, tag editor, lyrics search, scheduled backup, Quick Settings tile and shortcuts, Bangla | Each feature's written rules met; standard test unchanged | Each feature's rules written in the parity-list form and approved with its mock (section 8.2) |
| **7. Parity sweep and release** | Every parity item ticked or dropped with the owner's yes; the data-move proof of section 9; pre-release; Muse 3.0 | Section 9's proof passes with the owner's real backup file; app file at most 10 MB | The owner's decision to replace Muse in place (section 14, point 4). Signing key used here for the first time |
| **8. Wave 2 features** | The 22 wave 2 features, one plan per screen family | Same rules as every release | Rules and mocks per feature |

## Where the 15 wave 1 features are built

| Plan | Features |
|---|---|
| 1 | Notification buttons; the engine side of volume levelling, sound per device and Stories |
| 2 | Fine scrubbing, preview while dragging, undo a jump, jump buttons, Stories shelf |
| 2 to 5 | Phone and tablet layouts (every screen, when it is built) |
| 5 | The settings side of volume levelling and sound per device |
| 6 | Title clean-up, tag editor, find lyrics online, scheduled backup, Quick tile and shortcuts, Bangla interface |

All on-screen wording goes into string resources from plan 2 on, so Bangla in plan 6 is a translation and not a rewrite.

## Where the four things that must be best are built

Each starts with its cause in 2.1.1 (section 8.4).

| What | Plan |
|---|---|
| Sorting by title | 2 |
| Lyrics, Up Next | 3 |
| Equalizer | Its sound in 1, where the sound path is built (my call); its page in 5 |

## Where the parity list is built

`docs/native/features-2.1.1/` holds 636 items in six files (section 8.1).

| Parity file | Mostly built in |
|---|---|
| `playback-library-data.md`, `native.md` | Plan 1 (widgets, backup and updater in plan 5) |
| `player.md` | Plans 2 and 3 |
| `screens.md` | Plans 2, 4 and 5 |
| `components.md` | With the screen that uses each component |
| `settings-theme-onboarding.md` | Plan 5 (the look and accent engine itself in plan 2) |

- Each plan from 1 on starts by copying its parity items into `docs/native/parity-status.md` as a checklist (item, plan, built / dropped with the owner's yes / changed).
- Each plan also takes the entries of "Looks unfinished, unused or wrong" for its area and proposes fix, keep or drop. Anything that changes what a person sees goes on `docs/native/changes-from-2.1.1.md` for the owner.

## The owner's open decisions and when each is needed

| Decision (section 14) | Needed before |
|---|---|
| 2. A real 2 GB phone with Android 12 or newer | Nothing waits for it. The bake-off is repeated on it the day it is on hand |
| 3. Blur on Android 11 and older | Plan 2 |
| 4. Replace Muse in place as 3.0 | Plan 7 |
| 5. Room for sync | Plan 1 (it only adds a "last changed" time to each database row) |
| 6. Keep Android 7.0 | Plan 1; plan 0 already builds for Android 7.0 |
| 7. The first frame after a touch | After plan 0, which collects the evidence |

## Housekeeping

- `spike-native/` (the throwaway test app) stays where it is as the reference for plan 0. Nothing is deleted. The owner merged it, the design, the parity lists and these plans into `main` on 2026-12-30 (pull request 30).
- Build work happens on a local branch named `native`, made from `main`. It is committed only when the owner asks.
- The 2026-12-30 measuring scripts in `artifacts/performance/tools/day30/` and `round2/daily.py` are git-ignored. Plan 0 moves what is needed into `native/tools/perf`, which is tracked.
