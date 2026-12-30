# Muse 2.1.1 — Preferences, looks and first run

This part covers three folders: `src/settings` (everything Muse remembers about your choices, the backup file, the update check), `src/theme` (light, dark and AMOLED colours, accent colours, the palette, the glass or solid bar, the shared sizes of text) and `src/onboarding` (the welcome page and the setup steps of a first run).
The Settings pages themselves, the palette sheet, the folder picker, Muse art and the player skins are drawn in other folders; where this part leans on them the file is named.

---

## 1. Features

### Group A — Preferences

**A1. One saved record for the settings** — Every switch and choice in Settings is kept in one saved record and takes effect the moment it is tapped. There is no Save button.
- States: not yet loaded (defaults show for an instant at app start); loaded; the saved copy could not be read.
- Rules:
  - Loading starts as soon as the app starts. A change made before loading ends is kept and applied on top of the saved copy, then saved. It never wipes what was saved before.
  - If reading the saved copy fails, nothing is written for the rest of that run, so a copy that may still be good is not overwritten.
  - If saving fails, the change holds until the app closes and is lost on the next start. No message is shown.
  - A change that leaves the value the same writes nothing and redraws nothing.
  - Each field is checked on its own when read. A missing or unknown value becomes that field's default; the other fields keep their saved values.
  - Other parts of the app can read the current value at any time and can ask to be told when any setting changes (playback and listening history do this).
- Source: src/library/savedStore.ts:14-92, src/settings/preferences.ts:171-285

**A2. Open on launch** — Which tab Muse opens on.
- Options: Last used (default), Home, Library, Collections.
- Rules: if folder choices were never saved, Muse opens on Home whatever is chosen here.
- Source: src/settings/preferences.ts:8-9,135,169,180-182; used at src/MuseApp.tsx:772-779

**A3. Skip short audio, and Short audio limit** — Hides files shorter than a chosen length (voice notes, ringtones).
- Options: off (default) / on. Limit: 15 s, 30 s (default), 1 min, 2 min.
- Rules: a saved limit that is not one of the four becomes 30 s.
- Source: src/settings/preferences.ts:70-71,105-106,121,136,159,183,209-211; filter itself in src/library/leaveOut.ts

**A4. Skip audio from** — Leaves out kinds of audio by the folder they sit in.
- Options: any mix of WhatsApp, Telegram, recordings, ringtones; none chosen by default.
- Rules: unknown names in the saved list are dropped; the list is kept in a fixed order.
- Source: src/settings/preferences.ts:72-73,137,227; kinds in src/library/leaveOut.ts:4-21

**A5. File types left out of a folder** — In Choose your folders, a folder that holds more than one file type shows type chips (MP3, WAV…); a type turned off is hidden for that folder only.
- Options: nothing hidden by default.
- Rules: kept per folder id as a list of type names. A folder with an empty list is removed from the record. Entries that are not text are dropped.
- Source: src/settings/preferences.ts:117-118,166,218-226; chips in src/components/FolderPicker.tsx; undo on Cancel at src/MuseApp.tsx:1231-1234,1246

**A6. Library tabs** — Which two views follow Songs in Library.
- Options: Albums and Artists (default), Albums and Folders, Artists and Folders.
- Source: src/settings/preferences.ts:56-66,104,158,203-205

**A7. Pause on disconnect / Resume on reconnect** — Pause when headphones or Bluetooth audio go away; play again when they come back, if Muse paused because they left.
- Options: Pause on disconnect on (default); Resume on reconnect off (default).
- Source: src/settings/preferences.ts:74-75,112-113,138,163; acted on in src/playback/PlaybackController.ts

**A8. Haptic feedback** — Small vibrations on taps and choices.
- Options: on (default) / off.
- Source: src/settings/preferences.ts:76,139; read by src/utils/haptics.ts

**A9. Crossfade** — Seconds a song fades out over at its end while the next fades in.
- Options: Off (default), 2 s, 4 s, 6 s, 8 s, 12 s. Any other saved number becomes Off.
- Source: src/settings/preferences.ts:80-81,122,142,206-208

**A10. Previous button** — What Previous does.
- Options: Restart first (default: restart the song once it is past 3 seconds, otherwise go back) / Always go back.
- Source: src/settings/preferences.ts:50-51,107,160,212

**A11. Start over or continue** — Whether a song goes on from where it was left.
- Options: Start over (default), Over 10 min (only long tracks continue), Every song.
- Source: src/settings/preferences.ts:108-109,161,213; rule in src/library/continueRules.ts

**A12. Fade out before sleep** — The sleep timer lowers the volume over its last 30 seconds.
- Options: on (default) / off. The 30 seconds is fixed.
- Source: src/settings/preferences.ts:110-111,123,162

**A13. Pause history** — Nothing is added to listening history (stats, play counts, goal, recap, mixes) while on.
- Options: off (default) / on.
- Rules: Reset settings leaves this one as it is, because it is a privacy choice.
- Source: src/settings/preferences.ts:114-115,164,282-285

**A14. Audio details** — Format, bitrate and sample rate under the song in the full player. On by default.
- Source: src/settings/preferences.ts:77-78,140

**A15. Play count** — The number of plays in the full player. On by default.
- Source: src/settings/preferences.ts:79,141

**A16. End time** — The full player's end time shows the song's length (default) or the time left. Tapping the time in the player flips it and the choice is remembered.
- Source: src/settings/preferences.ts:88-89,147

**A17. Shrink cover when paused** — The full player's cover gets a little smaller while paused. Off by default.
- Source: src/settings/preferences.ts:90-91,148

**A18. Volume slider** — A phone-volume slider in the full player, with a style per skin.
- Options: switch off by default ("the phone's buttons do the same, and the cover gets the room"). Style: Line, Bar, Lamps. Until a style is picked for a skin, Instrument uses Lamps and every other skin uses Line.
- Rules: only skins someone picked a style for are stored. A saved style called "capsule" (removed) is ignored, so that skin goes back to its own.
- Source: src/settings/preferences.ts:32-45,84-85,100-101,145,154,200,232-239,265-268

**A19. Seek bar** — The seek bar's shape, chosen per skin.
- Options: Wave, Straight, Waveform. Until one is picked: Classic, Full-bleed and Vinyl use Wave; Minimal type, Sleeve and Instrument use Straight; Lens uses Waveform.
- Rules: only skins someone picked a bar for are stored; unknown skins or shapes in the saved copy are dropped.
- Source: src/settings/preferences.ts:19-31,98-99,153,199,232-239,260-263

**A20. Player skin** — How the full player is laid out.
- Options: Classic (default), Full-bleed, Vinyl, Minimal type, Sleeve, Instrument, Lens. The pickers show them in the order Classic, Lens, Full-bleed, Vinyl, Minimal type, Sleeve, Instrument.
- Source: src/settings/preferences.ts:16-18,97,152,196-198; order and names in src/player/PlayerSkinSheet.tsx:38-45

**A21. Play button** — The player's play button colour.
- Options: Accent (default) / Neutral (off-white in dark mode, near-black in light; in Sleeve, the sleeve's ink).
- Source: src/settings/preferences.ts:46-47,102,155,201

**A22. Cover art, Muse art style, Best cover in the file**
- Options: Cover art: Covers (default: real covers, Muse art only where a song has none) / Muse art (for every song, and also in place of photos picked for playlists and mixes). Muse art style: Shapes (default), Bauhaus, Stripes, Orbit, Letter. Best cover in the file: on (default) — when a song file holds several pictures, show the biggest front cover.
- Source: src/settings/preferences.ts:11-15,92-96,149-151,193-195; the art itself is drawn in src/components/MuseArt.tsx

**A23. Cover color wash** — A soft gradient in the cover's colour behind the full player. On by default. The colour rule is B9.
- Source: src/settings/preferences.ts:86-87,146

**A24. Match cover art** — The accent follows the playing song's cover. Off by default. The rule is B8.
- Source: src/settings/preferences.ts:82-83,143

**A25. Mini player: Joined or Floating** — With the Blur bar only: the mini player sits on the tabs as one piece of glass (Joined), or floats above them (Floating).
- States: new install → Joined. Someone who set Muse up before Joined existed → Floating.
- Rules: the built-in default is Floating; just before a first-run setup opens (no music permission and no saved folder choices), the app saves Joined. Anything saved other than "joined" reads as Floating. With the Solid bar this choice is hidden.
- Source: src/settings/preferences.ts:48-49,103,156-157,202; src/MuseApp.tsx:724-728

**A26. App icon** — The launcher icon.
- Options: Muse (dark, default), Muse (light), Lime, Mono, Paper, Ocean.
- Rules: the icon is only switched once Muse is in the background, after the saved settings have loaded, and never during setup (Android closes the app when the launcher entry changes).
- Source: src/settings/preferences.ts:52-54,116,165,217; plugins/app-icons.json; switch at src/MuseApp.tsx:594-621

**A27. Save battery and the Muse look** — Two bundles of settings. Save battery = Solid bar + Best cover in the file off + Cover color wash off + Match cover art off. The Muse look = Blur bar + Best cover on + Cover color wash on + Match cover art off.
- States: Save battery counts as "on" only while all four match. Changing any one of them by hand turns it "off" with no other effect.
- Rules: nothing is stored for the bundle itself; it is worked out from the four settings. Home also uses it to run a lighter page.
- Source: src/settings/preferences.ts:125-132; used in src/screens/SettingsTab.tsx:535, src/screens/HomeTab.tsx:173, src/onboarding/Onboarding.tsx:1122-1171

**A28. Reset settings** — Puts look, player, sound, library and listening settings back to their starting values.
- Rules: every field of A2–A26 goes to its default except Pause history. The same button also sets Bar style to Blur, Week starts on to Saturday, Daily goal to Off, Light or dark to System, Accent to Muse Lime, AMOLED black off, Full screen off. Music, playlists, favorites, ratings, history, equalizer, profile, the Home board and update reminders stay.
- Source: src/settings/preferences.ts:282-285; src/MuseApp.tsx:574-592

**A29. Profile: name and picture** — Optional, kept on this phone only: a name (used in the Home greeting) and either one of 12 drawn characters or your own photo.
- States: nothing set; name only; character; photo (a photo wins over a character).
- Options: name up to 24 characters. Characters 1–12, or none.
- Rules:
  - A picked photo is copied into the app's own folder under a new file name each time (so an old cached copy never shows), and the earlier photo file is deleted.
  - Choosing a character deletes the photo. "None" removes both.
  - A saved name longer than 24 characters is cut; a saved character number outside 0–11 means none.
- Source: src/settings/profile.ts:6-77

**A30. Surprise me names** — Makes a two-word music name such as "Velvet Bassline": one of 20 first words and one of 20 second words (400 pairs, all within 24 characters).
- Rules: never the same as the name shown before it (up to 8 tries, then a fixed fallback: "Velvet Bassline", or "Groovy Encore" if that was the previous one).
- Source: src/settings/funkyNames.ts:1-27

**A31. Home board (widgets), Week starts on, recap and goal marks** — Remembers which Home widgets show, their order and size, the first day of the week, which weekly recap was opened, and the day the goal celebration last played.
- Options:
  - 13 widgets in four fixed sections. Music (no heading): Your week in music (wide), Jump back in (wide), Mixes for you (wide). Today & this week: This week (wide), Daily goal (square), Streak (square). Last 30 days: On repeat (wide or square), Top artists (square or wide), Top albums (square), Peak hour (wide or square), Longest session (square), Genre mix (square or wide). Your library: Explorer (wide or square). The first size named is the default.
  - Off on a new install: Peak hour, Longest session, Genre mix, Explorer. All others on.
  - Week starts on: Saturday (default), Sunday, Monday.
- Rules:
  - Widgets only move inside their own section; sections always come in the order above.
  - Rows are one wide widget or two squares. A square with no partner keeps its row open and the next square moves up beside it, so wide widgets in between never leave a hole.
  - A saved widget that no longer exists is dropped; a size it no longer allows becomes its default size; a widget listed twice counts once; a widget added by a newer version slots in at its default place.
  - Reset in Customize: default widgets, order and sizes, and the recap folded again. Week start is left as chosen.
  - Each new week's recap starts folded to a slim row; "Show" opens it for that week only. Opening a recap removes its New dot for that week. The goal celebration plays once a day.
- Source: src/settings/pulseBoard.ts:8-172, src/settings/pulse.ts:7-39

**A32. Update reminders** — Muse looks for a new version by itself at most once a day and shows a sheet with what's new. "Don't remind me" pauses the sheet. After an update, What's new shows once.
- Options: Tell me about updates on (default) / off. Pause: 1 week, 2 weeks, 1 month, Never (Never turns the reminders off).
- States: check due / not due; paused / not paused; an update waiting (Settings still shows it while paused); What's new already shown for this version or not.
- Rules: a check is due when reminders are on and 24 hours have passed since the last check that got an answer. The sheet stays away until the pause time has passed.
- Source: src/settings/updatePrompt.ts:5-67; the sheet and the daily routine are in src/components/UpdatePrompt.tsx:578-660

**A33. Checking GitHub for a new version** — Asks GitHub for the latest Muse release. Nothing about the listener is sent.
- States: up to date; update available; no release published yet; could not check.
- Rules:
  - Each request gives up after 12 seconds.
  - "No release" answer (404) → nothing to show. "Too many requests" (403 or 429) → Muse opens the public latest-release page instead and reads the version from the address it lands on; that way gives the version only (no notes, no download).
  - Versions compare number by number ("v1.2.0" → 1, 2, 0; missing parts count as 0). Shown short: "1.1.0" reads "1.1", "1.0.1" stays.
  - From the release: the first attached file ending in .apk (its address, name, size and SHA-256 fingerprint, checked before installing), the publish date, the notes and the picture cards.
  - Notes are cleaned for the sheet: everything from the "Install" line on is cut; headings become group titles; bold marks, code marks and link addresses are dropped; list items become bullets; runs of blank lines fold into one; a picture on its own line is kept; notes longer than 4,000 characters are cut at a line end and end with "…".
  - What's new after updating looks up the release tagged with the short version (for example v2.1.1). No such release → empty notes. GitHub out of reach → try again at the next open.
- Source: src/settings/updates.ts:1-216

**A34. What the update sheet shows** — Which cards the update sheet has, how the change list is grouped, and the download line.
- Rules:
  - Cards come from a hidden block in the release text: an optional cover picture, an optional welcome picture, then up to 5 cards of picture, title, text and an optional button. The only button the app knows is "try the players". Pictures are a file name in the release's own folder on GitHub, or a full https address.
  - First card, before updating: "Muse {version} is ready", with the notes' opening sentence or "A new version of Muse is ready." First card, after updating: "You're on Muse {version}" with "Thanks for updating. Swipe to see what's new." (there are cards), "Thanks for updating. Here's what changed." (only a list) or "Thanks for updating."
  - Card buttons only show after updating (they open things only the new version has).
  - The change list is grouped under the notes' headings; a line "Name: detail" splits at the first ": " within 40 characters and the detail starts with a capital.
  - While scrolling the list, the group tab that lights is the last one whose top has passed under the sticky tabs (14 px allowance); at the very end the last group lights (4 px allowance).
  - Download line: "{received} of {total}", or "{received} so far" when the server gives no size.
- Source: src/settings/updateCards.ts:1-110, src/settings/updates.ts:38-44,176-277

**A35. Back up now** — Saves one file with everything Muse has saved: settings, playlists, favorites, ratings, history, equalizer, folder choices, and the photos picked for covers and the profile. Music files are never included.
- States: folder picker closed (nothing happens); saved (the file name is given back).
- Rules:
  - Android's folder picker chooses where the file goes (Downloads, Drive…). The file is named "Muse backup YYYY-MM-DD.json".
  - The file is plain text: a first line marking version 2, one line with all saved values, then one line per photo. Photos are written one at a time so many full-size covers never sit in memory together. Every character is plain ASCII.
  - Left out on purpose: the scanned library, the library fingerprint and the playback position (tied to this phone), and the old place history used to be kept.
  - The file also lists each song's path below its storage root, so another phone can match songs by path.
  - Before saving, the sheet can show what the backup would hold: playlists, favorites, ratings, listens, photos.
  - Settings › App & data › Storage can ask for the size of picked photos and of listening history.
- Source: src/settings/backup.ts:8-159, src/settings/backupFormat.ts:6-15

**A36. Restore from a backup** — Replaces everything Muse has saved with a backup file. Muse must restart afterwards.
- States: picker closed; not a Muse backup (message); picked (summary shown: date made, playlists, favorites, ratings, listens, photos); restored.
- Rules:
  - Both the current format and the older one-piece format restore.
  - Photos are written first, so a failure leaves the saved settings as they were. Only photos for the four known folders (song covers, mix covers, playlist covers, profile) are accepted; odd file names are skipped.
  - Saved values that name the old phone's app folder are pointed at this phone's folder.
  - Songs are matched to this phone's songs by path below the storage root (internal storage or SD card), and their ids are swapped. An old id with no matching path that happens to belong to a different song here is marked "gone" so it can never point at the wrong song. Any other unmatched id is left alone (the song may just be filtered out here).
  - New values are written before leftovers are removed, so a failure part-way never leaves nothing saved. Saved values the backup does not have are then removed.
  - History is replaced only if the backup has history; otherwise this phone's history stays.
  - The file is read in pieces of 512 KB.
- Source: src/settings/backup.ts:161-311, src/settings/backupFormat.ts:17-59

**A37. Third-party notices** — The licence text shown offline in Settings › About: Monkey's Audio, WavPack, Apple Lossless, BlurView, TagLib, and the full Apache License 2.0. It is the same text as the file THIRD_PARTY_NOTICES.md.
- Source: src/settings/notices.ts:1-3

### Group B — Looks

**B1. Light, Dark or System** — The whole app is light or dark.
- States: System (default, follows the phone), Light, Dark.
- Rules:
  - Until a choice is saved the app follows the phone. System keeps following it.
  - The phone's mode is read again every time Muse comes to the front, because a change made while Muse plays in the background would otherwise be missed.
  - The choice is also handed to Android and kept there for the next starts, because Android draws the start screen before Muse itself runs.
  - Older versions saved other words in the same place: "muse", "ocean", "sunset" or "rose" mean Dark; "amoled" means Dark with AMOLED black on; "ocean" and "sunset" also set the accent of that name when no accent is saved. Any other unknown word means Light.
- Source: App.tsx:22-47,67-107,123-132; src/theme/theme.ts:4-18

**B2. AMOLED black** — In dark mode, a pure black page with darker cards.
- States: off (default) / on; only shows while the theme is dark; cannot be changed while the theme is light.
- Rules: the choice is kept while Light is on and shows again when dark returns.
- Source: App.tsx:74,92,144-156; src/theme/styles.ts:4631-4638,4640,4699-4701

**B3. The colours of each theme** — One set of neutral greys per theme; only the accent carries colour.

| Used for | Dark | AMOLED black | Light |
|---|---|---|---|
| Page | #0B0B0C | #000000 | #F2F2F5 |
| Cards, Solid bar | #1C1C1E | #161618 | #FFFFFF |
| Raised (pressed rows, chips, tiles) | #2C2C2E | #262629 | #E6E6E9 |
| Small tiles | #222225 | #1E1E20 | #E6E6E9 |
| Slider and switch tracks | #333336 | #333336 | #DADADD |
| Hairlines used as a fill (dividers, handles) | #38383A | #38383A | #DDDDE0 |
| "Ghost" marks (unlit dots, seek rail) | #48484A | #48484A | #BEBEC2 |
| Quiet fill (last week's bars) | #8E8E93 | #8E8E93 | #959598 |
| Ink fill (this week's bars, section rule) | #F5F5F7 | #F5F5F7 | #1F1F23 |
| Main text | #F5F5F7 | #F5F5F7 | #1F1F23 |
| Secondary text | #AEAEB2 | #AEAEB2 | #59595C |
| Hint text in Library and Collections | #C7C7CC | #C7C7CC | #505053 |
| Unlit icons and labels on the Solid bar | #A1A1A6 | #A1A1A6 | #5B5B5F |
| Error and "remove" red | #FF6961 | #FF6961 | #C3221C |
| Card borders and hairlines | #38383A | #38383A | #DDDDE0 |
| Field and bar borders | #3A3A3C | #3A3A3C | #DBDBDE |
| Solid bar top line | #2C2C2E | #2C2C2E | #E0E0E3 |
| Empty check ring | #48484A | #48484A | #D0D0D3 |
| Empty radio ring | #636366 | #636366 | #B1B1B4 |
| Ring in the page colour (badges on a cover) | #0B0B0C | #000000 | #F2F2F5 |
| Lossless / Hi-Res seal | #FF4D4D | #FF4D4D | #C3121C |

- Rules:
  - AMOLED black only changes backgrounds (and the page-colour ring). Text and other borders are the same as Dark. Each step stands out about as much as in Dark.
  - See-through colours stay as they are in every theme. White knobs on switches and sliders stay white.
  - Light mode special cases: the This week plate on Home is a white card with a #DDDDE0 hairline; the record on Home is #1F1F23; the Line volume slider's fill, handle and number bubble are #1F1F23 with a #F5F5F8 number; the play-count chip is #E2E2E6; loading skeleton shapes are #DEDEE2 and #E8E8EB; the lit tab's icon uses the accent's brighter "icon" tone instead of its text tone.
  - In light mode, a colour the tables do not know becomes white (backgrounds), #DEDEE1 (borders) or #2D2D31 (text).
- Source: src/theme/styles.ts:4562-4716 (dark and AMOLED), 4718-4966 (light)

**B4. Accent colour: seven presets** — One accent colours buttons, sliders, links, the lit tab and selected rows. Default Muse Lime. The picker shows them in this order, then the Palette swatch.

| Accent | Swatch | Dark: text and fills | Dark: selected surface | Dark: buttons / label on them | Light: text | Light: icons | Light: rings | Light: selected surface | Light: fills and buttons / label |
|---|---|---|---|---|---|---|---|---|---|
| Muse Lime | #A4D65E | #C4F27A | #313E1F | #C4F27A / #24331A | #477201 | #628F00 | #A4D65E | #DBEEC7 | #A4D65E / #24331A |
| Ocean Blue | #1496FF | #45A4FF | #0F375D | #0076CE / #FFFFFF | #0068B7 | #0083E4 | #007AD4 | #D4E9FF | #0076CE / #FFFFFF |
| Violet | #8B5CF6 | #A78BFF | #372C5A | #8555EE / #FFFFFF | #7642DB | #8B5CF6 | #8657F0 | #E6E2FF | #8555EF / #FFFFFF |
| Sunset Amber | #FF8A1F | #FF8A1F | #542801 | #FF8A1F / #341600 | #9D5000 | #C66600 | #FF8A1F | #FFDFCA | #FF8A1F / #341600 |
| Coral | #FF6F61 | #FF6F61 | #57221D | #FF6F61 / #3A0E0B | #BC3029 | #DD5044 | #FF6F61 | #FFDDD8 | #FF6F61 / #3A0E0B |
| Teal | #00BFA6 | #21C8AF | #003F36 | #21C8AF / #002620 | #007464 | #00937F | #00BFA6 | #C1F2E7 | #00BFA6 / #002620 |
| Red | #E11D2A | #FF5C5C | #521113 | #E11D2A / #FFFFFF | #C3121C | #E11D2A | #D11A26 | #FFDDD9 | #E11D2A / #FFFFFF |

- Rules:
  - The swatch is the colour used for fills in any theme (switch tracks, the home-screen widget) and for the picker's circles.
  - Each preset also has a "muted" dark tone (Lime #93BF55, Violet #7C57D6, Ocean #0675CA, Sunset #C06300, Coral #BF4B40, Teal #009581, Red #D93A40); no current screen uses it (see section 5).
  - Rose was removed on 2026-12-09. Anyone who had Rose keeps the same pink as a palette colour, #E2558A.
  - A saved accent that is neither a preset name, "rose", nor a six-digit colour falls back to Muse Lime (or to Ocean/Sunset from the very old theme names in B1).
- Source: src/theme/theme.ts:8-10,20-144,162-167; src/theme/styles.ts:4567-4605,4722-4767

**B5. Where each accent tone is used**
- Rules:
  - Dark: accent text, accent borders and plain accent fills (bars, dots, sliders, progress) use the "text and fills" tone. Accent-filled buttons use the "buttons" tone with its label colour.
  - Light: accent text uses the deep "text" tone; rings and outlines use the "rings" tone; every accent fill and button uses the "fills and buttons" tone with its label colour; the lit tab's icon uses the "icons" tone.
  - Accent-filled buttons are: the accent button and round play button on Home, the main button, a sheet's Done, the cover search button, the update bar's fill and its done state, a ticked check in Library's select mode, the armed swipe strip, the tick on a chosen cover tile. The labels on them: the Home accent button's text, the main button's label and arrow, Done, the cover search label, the update bar's label over the fill, the update glyph.
  - Selected rows, on-chips and icon wells use the "selected surface" tone in both themes.
  - "The accent as a fill" (waveforms, lamps, bars drawn by skins) is the light "fills" tone in light mode and the dark "text and fills" tone in dark mode.
- Source: src/theme/styles.ts:4525-4527,4544-4547,4683-4710,4780-4865

**B6. Palette: any colour as the accent** — Settings › Accent › Palette lets any colour be the accent. Muse works out every tone from the one colour picked, so text stays readable in every theme.
- States: a colourful pick; a near-grey pick (becomes a grey "mono" accent, never a stray hue); a pale pick; a mid or deep pick.
- Rules (colour is handled as lightness L from 0 to 1, colourfulness C, and hue h in degrees, in the OKLCH colour space; "contrast" is the standard WCAG ratio):
  1. Colourfulness below 0.02 counts as grey (C = 0). Otherwise C is held between 0.045 and 0.25.
  2. Light selected surface: L 0.925, C the smaller of 0.4 × C and 0.055, same hue.
  3. Light text: grey accent → #26302A. Otherwise start at the picked lightness (at most 0.64) and darken in steps of 0.004 until it reads at 4.6:1 on #F2F2F5, on #FFFFFF and on its own selected surface. If none is found, black.
  4. Fill for any theme: the picked colour with lightness held between 0.58 and 0.8.
  5. "Keeps its own fill": the pick is light (L 0.7 or more), or is from orange to teal (hue between 40 and 200) with L 0.6 or more. Such colours go brown or olive when deepened, so in Light their buttons keep the fill colour under a dark label. Blues, violets and reds are deepened under a white label.
  6. Deep ink: L 0.24, C at most 0.07, same hue.
  7. Light icons: grey accent → same as text. Otherwise start at the picked lightness (at most 0.8) and darken until 3.1:1 on the same three surfaces.
  8. Light rings: the fill, when it keeps its own fill; otherwise the text tone made 0.06 lighter (at most L 0.8).
  9. Light buttons: the fill, when it keeps its own fill; grey accent → the text tone; otherwise darken from the picked lightness (at most 0.64) until 4.6:1 against white. Label: white, or for an own-fill colour the deep ink if it reads at 4.6:1 on the fill, else black.
  10. "Vivid" runs from 0 at C 0.09 to 1 at C 0.16.
  11. Dark selected surface: L 0.33, C the smaller of 0.5 × C and 0.08.
  12. Dark text: grey accent → #F5F5F7. Otherwise start at the larger of (picked lightness + 0.07 × (1 − vivid), held between 0.62 and 0.93) and (0.84 − 0.2 × vivid), and lighten until 4.6:1 on #0B0B0C, #1C1C1E, #2C2C2E and its own dark selected surface. Then, if it is under 7:1 on the page #0B0B0C, lighten further until 7:1. If none is found, white.
  13. Dark buttons: when the colour is at all vivid and does not keep its own fill, the button uses a strong shade (darken from L 0.64 until 4.6:1 against white) with a white label. Otherwise the button is the dark text tone, labelled with the deep ink if that reads at 4.6:1, else black or white, whichever contrasts more.
  14. Dark muted tone: grey accent → #8E8E93; otherwise 0.15 darker than dark text at 0.85 × C, lightened until 3:1 on #1C1C1E.
  15. A tone that cannot be shown on a phone screen keeps its hue and lightness and loses colourfulness until it can.
  16. A palette accent is labelled "Palette"; its swatch is the fill from step 4.
- Source: src/theme/accentEngine.ts:1-165; src/theme/theme.ts:146-160

**B7. Palette presets, typed colours and the picker's maths**
- Options — Soft: Pistachio #C8E6A0, Mint #A6E3C4, Seafoam #9CDCD6, Sky #A9CFF5, Periwinkle #B7BCF7, Lilac #D2B8F2, Orchid #EEB4E0, Petal #F6B8C4, Peach #F8C3A4, Butter #F3DC94, Sage #BCCBA8, Sand #DCCBB0. Bold: Volt #C5EE3B, Emerald #22B573, Jade #14AFA3, Azure #2A9DF4, Cobalt #3F6CF4, Ultraviolet #7350F2, Fuchsia #D443C8, Hot pink #F2457F, Vermilion #F2552F, Tangerine #FF8C24, Saffron #F5B700, Graphite #8E8E93 (grey).
- Rules: a typed or pasted colour may be "a4d65e", "#A4D65E" or the short "#abc"; anything else is not a colour. The picker's square and hue bar work in hue (0–360), saturation and brightness (0–1). The sheet itself is drawn in src/components/PaletteSheet.tsx.
- Source: src/theme/accentEngine.ts:167-234

**B8. Match cover art: how the accent follows a cover** — When on, the whole app takes the preset accent closest in hue to the playing song's cover.
- States: off; on with a colourful cover; on with a grey, black, white or missing cover (keeps the accent chosen in Settings); between songs (keeps the last cover's accent until the next is read, so it never flashes back).
- Rules:
  - The cover's colour comes measured as a main hue (0–360) and a colourfulness (0–1), with saturation, brightness and a second hue on newer builds. The measuring is done by the native module.
  - Colourfulness under 0.12 → the chosen accent stays.
  - Otherwise the preset whose swatch hue is nearest round the colour wheel wins. Swatch hues: Coral about 5°, Sunset Amber 29°, Muse Lime 85°, Teal 172°, Ocean Blue 207°, Violet 258°, Red 356°. Only the seven presets can be picked, never a palette colour.
  - The cover read is the one the song shows: a cover chosen in Change cover, else the best picture in the file (when Best cover in the file is on), else Android's own. The last 64 results are kept.
  - The recolour is applied at low priority so taps and the song-change animation go first.
  - Setup and Settings keep showing the chosen accent as "selected" while the app is tinted by the cover.
- Source: src/theme/dynamicAccent.ts:1-53; App.tsx:169-205; src/library/covers.ts:117-162

**B9. Cover color wash: the tones behind the full player** — The cover's main colour at the top of the player, fading into the plain background above the controls.
- Rules:
  - Three tones of one colour: full, 60% see-through, and clear. The colour is the cover's hue with fixed lightness and a saturation that grows with the cover's own (0–1; 0.5 when not measured, as for Muse art and older builds).
  - Dark: saturation 24% + 30% × cover saturation (held 24–46%), lightness 19%. Light: saturation 26% + 34% × cover saturation (held 26–54%), lightness 86%.
  - As a top-to-bottom fade: full colour at the top, 60% at 36% down, clear by 70% down.
  - A vivid cover tints a little more than a muted one, never enough to fight the cover; text over it still reads as on the plain background.
- Source: src/theme/dynamicAccent.ts:55-80; applied in src/player/FullPlayer.tsx:610-619,1193 and src/player/skins/useCoverColor.ts

**B10. Bar style: Blur or Solid** — How the floating tab bar and mini player are drawn.
- Options: Blur ("See-through glass that blurs what scrolls behind it", default) / Solid ("No blur, easier on older phones").
- Rules: Blur is a light frosted glass on a light page and a full blur on a dark page (frosted reads as grey haze on dark). Older versions saved "Frosted" or "Full blur"; both are Blur now.
- Source: src/theme/glassStyle.ts:1-42; glass drawing in src/components/Glass.tsx

**B11. Fonts and text sizes**
- Rules:
  - All shared text uses the phone's system font (Roboto). No custom font is named anywhere outside the three designed skins.
  - Numbers that change (times, counts, sizes, percentages) use equal-width digits so they do not jiggle.
  - Icons are one icon font, Ionicons, loaded at launch.
  - Skin typefaces, loaded only for a skin in use or being previewed (the saved skin's are started at launch): Sleeve — Archivo SemiExpanded SemiBold (titles), Archivo SemiBold (labels), Archivo Condensed ExtraBold (stamps), Newsreader Regular and Italic (the words around them). Instrument — Archivo SemiCondensed SemiBold, Archivo Regular, Archivo SemiExpanded Medium, Archivo Expanded Bold, Martian Mono SemiCondensed (numbers only). Lens — Roboto Flex Regular, Medium, SemiBold, plus thinner "Dark" cuts of Medium and SemiBold for dark mode.
  - Main sizes in the shared styles (size / line height, weight, letter spacing): welcome-style title 37/44, 700, −1.7; Library and Settings big titles 34/40, 700, −1.3; Home greeting 28/34, 400, −0.3; page-bar title 24/29, 700, −0.6; full-player song title 24/30, 700, −0.5; section titles 20, 700–800, −0.4; Home big figures 68/74, 46/52, 34/40 at weight 400 and 24/30 at 500; row titles 16, 500–600; body and hints 13–15; settings group headers 13, 600, upper case, +0.4; tiny labels 10–11, 700, +1.1 to +2; lyrics line 26/33, 800, −0.6; main button label 14, 700 (16 in setup).
- Source: src/theme/styles.ts:16-4523 (no font family anywhere; equal-width digits in 36 styles, the first at 365, 517 and 545); App.tsx:5-6,18-20,179-181; src/player/skins/fonts.ts and the three skins' fonts files

**B12. Colours that never follow the accent**
- Rules: the Lossless / Hi-Res seal in the player is always Muse's Red (#FF4D4D, or #C3121C in light); the word on its filled half is #11130F in dark and #F5F5F8 in light. Error text, "cannot play" and remove/replace outlines are the error red of B3 (a red outline, never a red fill). Switch and slider knobs are white. The coloured icon tiles in Settings and setup rows are fixed: blue #0A84FF, indigo #5E5CE6, purple #BF5AF2, pink #FF375F, red #FF453A, orange #D97300, green #1E9E46, teal #0F9BB4, gray #8E8E93, slate #64748B.
- Source: src/theme/styles.ts:576-601,2252-2263,4831-4841; tile colours in src/components/SettingsList.tsx:20-31

**B13. The shared sizes and shapes of every screen** — One long style sheet holds the spacing, corner radii, heights and text sizes of the shared parts of every screen. The other parts of this parity list describe those screens; this is where their numbers live.
- Rules: screen side padding 24; cards radius 14–24; main button 56 high, radius 17; rows 52 high; touch targets 44–48; sheets radius 26–28 at the top; settings switch 51 × 31 with a 27 knob.
- Source (line ranges): app frame, brand, buttons 17-161 · launch and status art 162-244 · mini player 245-328 · full player frame and titles 329-446 · volume slider 447-534 · audio details, seal, play count 535-628 · sleep timer and sort sheets 629-821 · full player controls, skins area, Minimal type, player bar, lyrics, Up Next, skin picker, speed sheet 822-1302 · queue rows 1303-1394 · Home and stats cards 1395-1669 · Home "Liner Notes" 1670-1844 · Home compact bar, skeleton, detail sheets 1845-2008 · profile sheet 2009-2144 · Customize sheet 2145-2174 · collage, stars, confirm sheet 2175-2263 · update sheet 2264-2509 · sheet rows, song menu, song info 2510-2654 · Collections 2655-2856 · Muse art style picker 2857-2900 · seek slider and chart colours 2901-2993 · Library 2994-3576 · Equalizer 3577-3748 · Settings lists 3749-4016 · Updates card, About, launch 4017-4147 · dock, Solid bar, tabs, search field 4148-4300 · search results 4301-4346 · Change cover sheet 4347-4522 (all in src/theme/styles.ts)

**B14. Muse art** — The generated covers are not in this area. They are drawn in src/components/MuseArt.tsx (five styles; names and hints listed in section 3). This area only keeps the two choices (A22) and uses the art's main hue for the wash (B9).

### Group C — First run

**C1. When setup shows**
- States:
  - First run: no music permission. Starts on Welcome, six steps: Music access, Look, Player, You, Folders, Tour.
  - Permission lost later (folder choices already saved): the same first-run setup, starting from the folders chosen before.
  - "Set up Muse again" from Settings: four steps (Look, Player, You, Tour), no Welcome, never access or folders.
  - A preview of the first run, offered only in the Expo Go / web test build.
  - If Muse was closed during setup after music access was allowed, the next start does not return to setup: it opens the plain Choose folders page.
- Source: src/onboarding/Onboarding.tsx:64-72,119-155; src/MuseApp.tsx:718-738,782,1149-1156

**C2. Welcome page** — The first page: a moving scene, the Muse mark, a light/dark switch, a headline and two buttons.
- Options: "Make it yours" (the full setup) or "Start listening" (quick start, C5).
- Gestures and motion: the page fades in over 320 ms. The scene fills the top 55% of the screen and fades into the page colour over its lower 45%.
- Rules: the small line above the headline shows "MUSE" and the short version number. The maker's credit ("Made by wahidalways", with X and GitHub buttons) sits at the bottom.
- Source: src/onboarding/Onboarding.tsx:278-293,607-665

**C3. Welcome's "sound terrain"** — About 11,000 glowing dots (a grid of 121 × 91) that ripple outward on a 100-beats-a-minute pulse.
- States: dark page (dots glow and add light); light page (dots painted normally, 40% stronger); Reduce motion (one still frame, taken just after a beat with the terrain fully risen).
- Gestures and motion:
  - The terrain rises from flat over the first 1.8 s, easing out.
  - A beat every 0.6 s travels out from the middle (0.12 s later per unit of distance) and dies away quickly.
  - The view drifts slowly side to side and up and down.
  - Higher dots are bigger and brighter; far dots fade out.
  - Drawn at no more than 30 frames a second; paused while Muse is in the background; freed when Welcome closes.
- Rules: crests take the accent's strong colour, valleys a second colour. Second colour per accent (dark page, light page): Muse Lime #4FD1C5, #1F8A7E · Violet #FF8FB8, #C2416B · Ocean Blue #A78BFA, #6D4FD8 · Sunset Amber #FF7A9A, #C2416B · Coral #FFC46B, #B7791F · Teal #7AA2FF, #3B5BD6 · Red #FFB347, #C25B12. For a palette accent: its hue turned 150°, bright on dark (L 0.8, C 0.12) and deep on light (L 0.5, C 0.12). Colours change at once when the theme or accent changes.
- Source: src/onboarding/WelcomeScene.tsx:1-209; src/onboarding/Onboarding.tsx:101-117,623-637

**C4. Light/dark switch on Welcome** — A two-slot pill (sun, moon) at the top right, so Welcome can be seen both ways before setting up.
- Gestures and motion: the knob slides 40 px in 240 ms with a strong ease-out (instant with Reduce motion); a light haptic tick.
- Rules: tapping saves Light or Dark exactly like Settings (System is no longer followed until chosen again in the Look step). It starts on whichever the phone shows.
- Source: src/onboarding/Onboarding.tsx:667-714

**C5. Start listening (quick start)** — Skips every choice.
- Rules: goes to the Music access page with no progress bar, no "Skip the rest" and no "Not now". As soon as music access is allowed, setup finishes (the button shows a spinner while the scan ends). All settings stay at their defaults and every folder is on.
- Source: src/onboarding/Onboarding.tsx:158,245-254,287-290,326-331,339

**C6. Top bar: Back, progress, Skip the rest** — On every step after Welcome.
- States: progress and Skip are hidden in quick start and whenever the Music access page is asking again (C8).
- Rules:
  - Progress is one short bar per step, filled up to the current one in the accent, with a label under it such as "2 of 6 · Look" (parts named Music access, Look, Player, You, Folders, Tour).
  - Skip the rest: in "Set up Muse again", or when music access is already allowed, setup finishes at once with whatever was chosen so far. Otherwise it leads to the Music access page in its "One last thing" form, and setup finishes as soon as access is allowed.
  - Back walks back through the steps actually visited.
- Gestures and motion: going forward a step slides and fades in from the right, going back from the left, 240 ms.
- Source: src/onboarding/Onboarding.tsx:87-97,194-239,262-265,392-396,428-497

**C7. Footer: status line, main button, "More below"** — The same shape on every step.
- States of the status line: nothing (before access, and always in "Set up Muse again"); "Finding your music" with a pulsing dot; "Found 1,204 songs" (only on the step where the scan finished; later steps stay quiet); "Couldn't find your music".
- Gestures and motion: the dot's opacity goes 1 → 0.25 → 1, 600 ms each way, for as long as the scan runs. Content fades out over the 24 px above the footer instead of being cut. "More below" fades in over 180 ms and out over 140 ms.
- Rules: "More below" shows while more than 32 px of options sit hidden under the footer; tapping it scrolls down by 60% of the visible height. The main button shows a spinner and ignores taps while busy. The song count is the songs Muse will show (folders turned off are not counted).
- Source: src/onboarding/Onboarding.tsx:165-183,267-276,499-581; count at src/MuseApp.tsx:410-413

**C8. Step 1 — Music access** — Three rows to turn on, each asking Android when tapped.
- States of a row: off; on; "Not allowed. Tap to ask again." (said no once); "Android stopped asking. Tap to turn it on in Settings." (said no twice).
- Options: Needed — Music and audio; Notifications (only on Android 13 and newer; older versions allow them already). Optional — All files access (C9). A counter above reads "All on" or "1 of 3 on" (out of 2 on older Android).
- Rules:
  - Tapping a row that is on shows a toast: "Already on — You can turn it off in Android Settings".
  - Tapping a row Android stopped asking for opens a sheet that names the exact place in Android Settings, with "Open Settings" and "Not now".
  - The main button asks for every needed permission still unanswered, music first, then notifications. Its label: "Allow access" (both pending), "Allow music access", "Allow notifications", "Continue" (music on, nothing pending), "Open Settings" (music blocked).
  - Music said no once is asked again by the main button; notifications said no once is not (only its row asks again). A no to notifications never stops setup.
  - Allowing music starts the scan in the background at once, so later steps show real songs and Folders has real counts.
  - In the normal flow, after allowing, "Continue" goes to Look. In quick start, after Skip the rest, or when asked again on the way to Folders, setup moves on by itself as soon as music is allowed.
  - "Not now" (only on the first visit, while music is off): go on to Look without access. Folders needs the scan, so on the way to Folders the page comes back as "One last thing: your music", without "Not now", progress or Skip.
  - Coming back from Android Settings: notifications are checked again; if music had been blocked and is now allowed, Muse picks it up without a prompt and starts the scan. (It checks first rather than asking, because asking while still blocked would reopen and close Android's prompt forever.)
  - While Android's prompt is up, the main button shows a spinner and Back does nothing.
- Source: src/onboarding/Onboarding.tsx:241-254,303-351,716-883; scan start at src/MuseApp.tsx:1051-1095

**C9. All files access row** — One switch row, on the Music access step ("Optional") and again on Folders ("More formats"). It lets Muse find APE, WavPack and DSD files, which Android hides from music apps.
- States: off ("Find APE, WavPack and DSD"); on ("On. Muse looks in every folder.").
- Rules: tapping opens Android's own All files access page. When it comes back on, Muse scans again so those folders show on the Folders step (only if the first scan has started). Tapping while on shows the "Already on" toast.
- Source: src/onboarding/Onboarding.tsx:1343-1379; src/MuseApp.tsx:1097-1119; modules/muse-audio-metadata/files.ts:72-99

**C10. Step 2 — Pick your look** — A small live phone stays pinned at the top while the options scroll under it; every tap shows at once.
- Options, top to bottom:
  - Start from: "Muse default" (Blur bar, Best cover on, Cover color wash on, Match cover art off) or "Save battery" (Solid bar, Best cover off, Cover color wash off, Match cover art off). Each card has a tiny drawing of its bar. If the current settings match neither, a line says "Your own mix from Settings. Pick one to start again."
  - Theme: Appearance System / Light / Dark; AMOLED black switch (greyed out with "Available in dark mode" unless dark).
  - Mini player: Joined / Floating (this section is hidden with the Solid bar).
  - Accent color: the seven presets and the Palette swatch (opens the palette sheet); the block's title is the current accent's name.
- Gestures and motion: in the phone, a belt of 12 covers (6, shown twice; 64 px each, 10 px apart) slides left 444 px in 16 s at a steady speed and repeats; it stops for Reduce motion. A haptic tick on each new choice.
- Rules: the phone shows Home's top (mark, your avatar, the greeting for the time of day with your name), "Jump back in", the covers, and the real dock as chosen: Joined (one glass card: song, a thin groove, tabs with Search in the row), Floating (song card, tab pill, round search button) or Solid (one bar). With Blur the dock is real glass blurring the covers behind it. Covers are your own songs once the scan has found them, otherwise Muse art for six made-up albums. Phone width: the smaller of 250 and 72% of (screen width − 48); height: the smaller of 1.15 × its width and 36% of the screen height.
- Source: src/onboarding/Onboarding.tsx:352-357,885-960,1117-1171; src/onboarding/previews.tsx:36-185,223-279

**C11. Step 3 — Choose your player** — Swipe between big previews of each skin showing your own first song (or the sample song "Harbour Lights" by Nadia Dune).
- Options: the seven skins in picker order (A20); under them, for the chosen skin: Seek bar (Wave / Straight / Waveform), Volume slider (switch, then Line / Bar / Lamps when on), Artwork (Song covers: Covers / Muse art; Muse art style: five tiles).
- Gestures and motion: a sideways pager, one full screen width per skin; the skin the swipe settles on becomes the skin and is saved at once, with a haptic tick. Tapping a name chip scrolls to that skin. The name and hint under the preview fade in over 180 ms.
- Rules:
  - The preview is a scaled phone: its width is the smaller of 30% of the screen height and 280, times the screen's width-to-height ratio.
  - Seek bar and volume style are saved for the shown skin only; a line under each says what that style looks like in that skin.
  - The Volume slider switch is greyed out where the phone's volume cannot be read.
  - Under Artwork: "Covers come from your song files. Songs without one get Muse art." or, with Muse art, "Muse art for every song, even ones with a cover."
  - The five Muse art tiles all draw the same made-up album, "Night Crossings".
- Source: src/onboarding/Onboarding.tsx:358-363,962-1115

**C12. Step 4 — Make it yours** — Name, picture and daily goal. All optional; a preview card pinned on top shows the greeting, the avatar and the goal ("0m of 30m today" or "No daily goal").
- Options: Your name (up to 24 characters) with "Surprise me"; Picture: None, 12 characters, Pick from Photos, Pick from Files; Daily listening goal: Off, 15m, 30m, 45m, 1h, 1h 30m, 2h (default Off).
- Gestures and motion: Surprise me — the dice turns two full turns in 620 ms and hops 7 px up (150 ms) then springs back, while the name changes four times (at 0, 110, 230 and 380 ms) like a slot machine; a tick on each change and a success buzz on the last. With Reduce motion: one pick, no roll.
- Rules:
  - The name is saved (trimmed) on every keystroke. With Surprise me only the last of the four names is saved.
  - Surprise me also picks a random character each time, until you choose a picture yourself (or had one before this step opened).
  - Pick from Photos opens Android's photo picker with a square crop; Pick from Files opens the file picker for images. Muse gets only the one picture chosen, so no permission is asked. A picture that cannot be used shows "Could not use that picture. Please try another one."
  - Once a photo is set, an extra "Your picture" circle shows as the chosen one.
  - The goal is saved the moment a chip is tapped.
- Source: src/onboarding/Onboarding.tsx:364-369,1173-1308; src/onboarding/previews.tsx:281-297; dice in src/components/SurpriseButton.tsx; goal chips in src/components/GoalPicker.tsx

**C13. Step 5 — Choose your folders** — The list of folders the scan found, each with a switch, then the All files access row under "More formats".
- States: still scanning (the picker waits); found; scan failed ("Muse could not find your music this time. Finish setup, then tap Try again.").
- Rules: all folders are on unless turned off. Folder switches made here are only held until setup finishes (C15). Reaching this step without music access goes through the Music access page first (C8).
- Source: src/onboarding/Onboarding.tsx:194-207,370-373,1310-1341; the picker is src/components/FolderPicker.tsx

**C14. Step 6 — How Muse works (tour)** — Four cards to swipe through, each with a small looping picture, a title and three or four lines.
- Options: main button "Next" on cards 1–3 (moves to the next card) and "Start listening" on card 4 (finishes setup). Dots under the cards jump to a card (the current dot is wide, 20 px; the others 8 px).
- Gestures and motion: sideways pager, one screen width per card. Each picture only moves while its card is the one on screen:
  1. Gestures: a song row slides 116 px right (after 0.5 s; 700 ms, easing out) to uncover "Play next", then back (after 0.5 s; 600 ms); a faint finger dot rides with it.
  2. Player: five lyric lines step up one line (28 px) every 1.4 s, 380 ms a step, three times, then back to the top; the line being sung is solid, the rest 35%.
  3. Home: the "Daily goal" and "Mixes" tiles trade places (after 0.9 s; 650 ms, easing out) and back (after 1.2 s; 650 ms).
  4. Library: the first and third songs trade places over 108 px (after 1.6 s; 550 ms each way) while the sort name cross-fades between "Title A to Z" and "Recently added".
- Rules: on the first card, the second line reads "Tap the mini player to open the full player." when the bar is Solid or the mini player is Floating, and "Tap the song above the tabs to open the full player." when Joined.
- Source: src/onboarding/Onboarding.tsx:374-391,1381-1473; src/onboarding/previews.tsx:299-490

**C15. Finishing setup: what is saved**
- Rules:
  - Saved the moment it was tapped, during the steps: Light or dark, AMOLED black, Accent, Bar style with the Start-from bundle, Mini player, Player skin, Seek bar and Volume slider for that skin, Cover art and Muse art style, name and picture, Daily goal, file types hidden in a folder.
  - Saved only at the end (first run): the folder choices, as the list of folders turned off (empty = all on).
  - First run: if the scan is still running, the end waits for it. If there is no library at the end, the error page opens (it can try again). If the folder choices cannot be saved, the error page opens. Otherwise Muse restores the last queue, opens Home, and setup closes.
  - "Set up Muse again" just closes back to the app.
- Source: src/onboarding/Onboarding.tsx:185-192,224-239; src/MuseApp.tsx:1121-1147

**C16. Android's Back button during setup**
- Rules: it walks back through the steps. On Welcome in a first run it leaves the app. On the first step of "Set up Muse again" it closes setup. It does nothing while Android's permission prompt is up or setup is finishing.
- Source: src/onboarding/Onboarding.tsx:208-223,256-260

**C17. Preview pictures used by setup and Settings** — Small still pictures of Muse drawn from the app's own colours, Muse art and glass. They show your songs once found, otherwise six made-up albums. Nothing here plays sound or reads files.
- Rules: made-up albums — Glass Harbor (Nadia Rowe), Paper Lanterns (The Low Tides), Night Crossings (Ilan Brooks), Orange Hours (Sunroom), Northbound (Kai Mendes), Small Weather (Juno Park). A song with no artist shows its album, else its folder, else "Unknown artist". A larger Home picture with a three-cover shelf is used by Settings, not by setup.
- Source: src/onboarding/previews.tsx:30-79,187-221

---

## 2. Settings and saved data

All of these are small text values in the app's key-value storage unless a row says "file". "In backup" means Back up now copies it and Restore puts it back. Rows marked ➜ are kept by code outside this area; they are listed so the table is whole, and the named file is where to look.

### 2.1 The settings record — key `@muse/preferences/v1` (one JSON object) — src/settings/preferences.ts

| Field | What it holds (name in Settings) | Type | Default | Choices or range | In backup? | Migrated from | Source |
|---|---|---|---|---|---|---|---|
| startTab | Open on launch | text | last | last, home, library, more | yes | — | :9,135,180 |
| skipShortAudio | Skip short audio | yes/no | no | — | yes | — | :71,136,183 |
| shortAudioSeconds | Short audio limit | number | 30 | 15, 30, 60, 120 | yes | — | :106,121,159,209 |
| leaveOut | Skip audio from | list of text | empty | whatsapp, telegram, recordings, ringtones | yes | — | :73,137,227 |
| hiddenFormats | File types left out of a folder | folder id → list of type names | empty | any type names ("MP3", "WAV"…) | yes | — | :118,166,218 |
| pauseOnDisconnect | Pause on disconnect | yes/no | yes | — | yes | — | :75,138,184 |
| resumeOnConnect | Resume on reconnect | yes/no | no | — | yes | — | :113,163,215 |
| haptics | Haptic feedback | yes/no | yes | — | yes | — | :76,139,185 |
| crossfadeSeconds | Crossfade | number | 0 | 0, 2, 4, 6, 8, 12 | yes | — | :81,122,142,206 |
| previousButton | Previous button | text | restart | restart, back | yes | — | :51,160,212 |
| continueTracks | Start over or continue | text | never | never, long, all | yes | — | :109,161,213 |
| sleepFade | Fade out before sleep | yes/no | yes | — | yes | — | :111,162,214 |
| historyPaused | Pause history | yes/no | no | — (kept by Reset settings) | yes | — | :115,164,216,284 |
| showAudioDetails | Audio details | yes/no | yes | — | yes | — | :78,140,186 |
| showPlayCount | Play count | yes/no | yes | — | yes | — | :79,141,187 |
| showTimeRemaining | End time (yes = Time left) | yes/no | no | — | yes | — | :89,147,191 |
| shrinkArtworkOnPause | Shrink cover when paused | yes/no | no | — | yes | — | :91,148,192 |
| showVolumeSlider | Volume slider | yes/no | no | — | yes | — | :85,145,189 |
| volumeBars | Volume slider style per skin | skin → text | empty | line, bar, lamps (unset: instrument → lamps, others → line) | yes | old value "capsule" is dropped | :33-45,101,154,200 |
| seekBars | Seek bar per skin | skin → text | empty | wave, straight, waveform (unset: classic, bleed, vinyl → wave; minimal, sleeve, instrument → straight; lens → waveform) | yes | — | :20-31,99,153,199 |
| playerSkin | Player skin | text | classic | classic, bleed, vinyl, minimal, sleeve, instrument, lens | yes | — | :17-18,152,196 |
| playButton | Play button | text | accent | accent, neutral | yes | — | :47,155,201 |
| coverBackground | Cover color wash | yes/no | yes | — | yes | — | :87,146,190 |
| dynamicAccent | Match cover art | yes/no | no | — | yes | — | :83,143,188 |
| artworkStyle | Cover art | text | covers | covers, generated | yes | — | :12,149,193 |
| artSet | Muse art style | text | shapes | shapes, bauhaus, stripes, orbit, letter | yes | — | :14-15,151,195 |
| bestFileCover | Best cover in the file | yes/no | yes | — | yes | — | :95,150,194 |
| miniDock | Mini player | text | floating (the app saves "joined" before a first-run setup) | joined, floating | yes | — | :49,157,202; src/MuseApp.tsx:727 |
| libraryTabs | Library tabs | text | albums-artists | albums-artists, albums-folders, artists-folders | yes | — | :57-63,158,203 |
| appIcon | App icon | text | muse | muse, light, lime, mono, paper, ocean | yes | — | :53-54,165,217 |

### 2.2 Other saved values kept by this area

| Storage key | Field | What it holds | Type | Default | Choices or range | In backup? | Migrated from | Source |
|---|---|---|---|---|---|---|---|---|
| `@muse/glass-style/v1` | (whole value) | Bar style | text | blur | blur, solid | yes | "frosted" and "full" → blur | src/theme/glassStyle.ts:17-24 |
| `@muse/profile/v1` | name | Your name | text | empty | up to 24 characters | yes | — | src/settings/profile.ts:8,15,25,31 |
| `@muse/profile/v1` | preset | Character picture | whole number | −1 (none) | −1, or 0–11 | yes | — | src/settings/profile.ts:10,16,26 |
| `@muse/profile/v1` | photoUri | Where the copied photo is | text or nothing | nothing | a file in the app's `profile` folder | yes (the address is pointed at the new phone's folder) | — | src/settings/profile.ts:12,27,49-58 |
| `@muse/pulse/v1` | board | Home widgets: id, on/off, size, in order | list | all 13 in default order; Peak hour, Longest session, Genre mix, Explorer off | sizes square or wide as each widget allows | yes | board saved under layout 1 or none → new order and sizes, keeping what was turned off (everything else on); layout 2 → only Jump back in moves above Mixes | src/settings/pulseBoard.ts:44-58,85-95,106-138 |
| `@muse/pulse/v1` | layout | Which default layout the board was saved against | number | 3 | always written as 3 | yes | see board | src/settings/pulseBoard.ts:60-61,141 |
| `@muse/pulse/v1` | weekStart | Week starts on | number | 6 (Saturday) | 6, 0 (Sunday), 1 (Monday) | yes | — | src/settings/pulseBoard.ts:97,142 |
| `@muse/pulse/v1` | recapSeen | The recap week last opened (its New dot goes) | day text or nothing | nothing | — | yes | — | src/settings/pulseBoard.ts:77-78,143 |
| `@muse/pulse/v1` | recapOpen | The recap week opened with Show | day text or nothing | nothing | — | yes | — | src/settings/pulseBoard.ts:79-80,144 |
| `@muse/pulse/v1` | goalCelebrated | The day the goal moment last played | day text or nothing | nothing | — | yes | — | src/settings/pulseBoard.ts:81-82,145 |
| `@muse/update-prompt/v1` | autoCheck | Tell me about updates | yes/no | yes | anything but a saved "no" reads as yes | yes | — | src/settings/updatePrompt.ts:13,24,40 |
| `@muse/update-prompt/v1` | lastCheck | When the daily check last got an answer | time (ms) | 0 | — | yes | — | src/settings/updatePrompt.ts:15,41 |
| `@muse/update-prompt/v1` | snoozeUntil | No update sheet before this time | time (ms) or nothing | nothing | now + 7, 14 or 30 days | yes | — | src/settings/updatePrompt.ts:17,27-32,42 |
| `@muse/update-prompt/v1` | waitingVersion | Newest version seen at the last check, when newer than this app | text or nothing | nothing | — | yes | — | src/settings/updatePrompt.ts:19,43 |
| `@muse/update-prompt/v1` | seenVersion | The version What's new was last handled for | text or nothing | nothing until the first launch has run | — | yes | the old key `@muse/welcome-seen/v1` = "true" counts as version 1.0.1 | src/settings/updatePrompt.ts:21,44; src/components/UpdatePrompt.tsx:599-600,662-669 |

### 2.3 Looks and first-run values kept next door (read or set by this area)

| Storage key | What it holds | Type | Default | Choices or range | In backup? | Migrated from | Source |
|---|---|---|---|---|---|---|---|
| ➜ `@muse/theme/v1` | Light or dark | text | nothing saved = system | system, light, dark | yes | muse, ocean, sunset, rose → dark; amoled → dark + AMOLED on; any other word → light | App.tsx:69-90,127; src/constants.ts:6 |
| ➜ `@muse/accent/v1` | Accent color | text | nothing saved = lime | lime, violet, ocean, sunset, coral, teal, red, or #RRGGBB in capitals | yes | rose → #E2558A; old theme words ocean / sunset set the accent when none is saved | App.tsx:70,94-100,137; src/theme/theme.ts:163-167 |
| ➜ `@muse/amoled/v1` | AMOLED black | text "true"/"false" | false | — | yes | old theme word "amoled" | App.tsx:71,74,151 |
| ➜ `@muse/full-screen/v1` | Full screen | text "true"/"false" | false | — | yes | — | App.tsx:110-112,162 |
| ➜ `@muse/listening-goal/v1` | Daily goal, minutes | number as text | 0 (off) | 0, 15, 30, 45, 60, 90, 120 | yes | — | src/MuseApp.tsx:555-572; src/constants.ts:17-19 |
| ➜ `@muse/folder-rules/v1` | Folders turned off (ids). Its presence also means "setup was finished" | list of text | not present | — | yes | — | src/MuseApp.tsx:724-736,1134; src/library/library.ts:195-204 |
| ➜ `@muse/library-view/v1` | Last tab and Library sort | object | Home, Title, A to Z | — | yes | — | src/constants.ts:14,44-48 |
| ➜ `@muse/welcome-seen/v1` | Left by versions 1.0.x; only read | text | — | — | yes, if still present | — | src/components/UpdatePrompt.tsx:662-669 |
| ➜ `@muse/backup-made/v1`, `@muse/update-checked/v1` | When a backup was last made; when Check for updates last got an answer | — | — | — | yes | — | src/screens/SettingsTab.tsx:225-227 |

### 2.4 What Back up now takes and leaves — src/settings/backup.ts:22-25,64-65

| What | In backup? | Note |
|---|---|---|
| Every saved value whose key starts with `@muse/`, except the four below. That includes the rows above and ➜ `@muse/playlists/v1`, `@muse/favorites/v1`, `@muse/ratings/v1`, `@muse/equalizer/v1`, `@muse/song-covers/v1`, `@muse/mix-covers/v1`, `@muse/covers-in-songs/v1`, `@muse/list-sorts/v1`, `@muse/track-speeds/v1`, `@muse/track-spots/v1`, `@muse/widget-state/v1` | yes | Song ids inside them are swapped to the new phone's by path |
| Listening history (file `listening-history-v1.json`) | yes | Travels as its own piece of the backup |
| Photos in the app's folders `song-covers`, `mix-covers`, `playlist-covers`, `profile` | yes | One line per photo |
| `@muse/library-cache…` (and the file `library-cache-v6.json`) | no | Rebuilt by the next scan |
| `@muse/library-version…` | no | This phone's media fingerprint |
| `@muse/playback-state…` (also `@muse/playback-state-position/v1`) | no | Tied to this phone's files |
| `@muse/listening-history/v1` | no | The old place for history; history goes as the file above |
| Anything the native side saves for itself (for example the Sound page's Hi-Res, Bit-perfect USB and DoP switches) | no | Not in this storage at all; see the native module, `MuseOutput.kt` |

Backup file: name `Muse backup YYYY-MM-DD.json`; first line `muse-backup 2`; second line a JSON header with `format` "muse-backup", `version` 2, `createdAt`, `documentUri`, `stores` (key → saved text), `history` (if any), `paths` (song id → path below the storage root), `photoCount`; then one JSON line per photo with `path` ("folder/file") and `base64`. Version 1 was one JSON object with the photos inside as `photos`; it still restores. — src/settings/backup.ts:26-51,140-159,201-212

---

## 3. Text the user can read

Exact wording. Text in {braces} is filled in.

### Welcome — src/onboarding/Onboarding.tsx:643-661
- MUSE {version}
- Play the music on your phone.
- No account and no streaming. Muse finds the songs saved on this phone and keeps everything here.
- Buttons: Make it yours · Start listening
- Made by wahidalways (with X and GitHub buttons; from src/components/Brand.tsx:147-163)
- Screen-reader names: Appearance · Light · Dark

### Top bar and footer — src/onboarding/Onboarding.tsx:88-95,458,469,479,492,519-523,556,272-275
- {n} of {total} · {part} — parts: Music access, Look, Player, You, Folders, Tour
- Skip the rest
- More below
- Finding your music
- Found {1,204 songs} ("1 song", "12 songs", thousands with a comma)
- Couldn't find your music
- Buttons: Next · Start listening · Not now
- Screen-reader names: Go back · Step {n} of {total}, {part} · More options below

### Music access — src/onboarding/Onboarding.tsx:308-317,829-882,1361-1373
- Let Muse find your music / Tap each one to turn it on. You can change them later in Android Settings.
- One last thing: your music / Muse needs access to show your folders and songs. You can turn it off any time in Android Settings.
- All on · {n} of {m} on
- Needed
- Music and audio — Find and play your songs
- Notifications — Controls in your notifications
- Not allowed. Tap to ask again.
- Android stopped asking. Tap to turn it on in Settings.
- Optional (on the Folders step this section is called More formats)
- All files access — Find APE, WavPack and DSD / On. Muse looks in every folder.
- Main button: Allow access · Allow music access · Allow notifications · Continue · Open Settings
- Toast: Already on — You can turn it off in Android Settings
- Sheet: Permissions / Turn on music access in Settings (or: Turn on notifications in Settings) / You said no twice, so Android won't ask again. In Android Settings, tap Permissions › Music and audio › Allow, then come back to Muse. (for notifications: …tap Notifications › All Muse notifications, then come back to Muse.) / Open Settings · Not now
- Test build only: Android's All files access opens here — Only in the Muse app, not in Expo Go

### Pick your look — src/onboarding/Onboarding.tsx:74-86,353,902-930,1161-1167
- Pick your look / Start from a base, then change anything. Muse updates as you tap.
- Start from
- Muse default — Glass bar, best covers, cover colors
- Save battery — Solid bar, simpler covers. Lighter on older phones
- Your own mix from Settings. Pick one to start again.
- Theme · Appearance · System · Light · Dark
- AMOLED black — Pure black. Easier on battery with OLED screens. / Available in dark mode
- Mini player · Joined — Sits on top of the tabs, in one piece of glass. · Floating — Floats in its own piece of glass above the tabs.
- Accent color, with the accent's name as the block title: Muse Lime · Ocean Blue · Violet · Sunset Amber · Coral · Teal · Red · Palette (src/theme/theme.ts:44-130,155)
- In the phone preview: the greeting (Good morning / Good afternoon / Good evening / Up late, each with ", {name}" when there is a name; "Up late" ends with "?"), Jump back in, tab names and Search (src/onboarding/previews.tsx:123,200-202; src/utils/greeting.ts)

### Choose your player — src/onboarding/Onboarding.tsx:359,994-1082
- Choose your player / Swipe to try each one. They all have the same controls, lyrics and Up Next.
- Skins and hints (src/player/PlayerSkinSheet.tsx:39-45 and the three skins' own files): Classic — Big cover, controls below · Lens — A clear lens rides the song’s waveform · Full-bleed — Cover edge to edge · Vinyl — A record that turns · Minimal type — No picture, just the title · Sleeve — Each song printed in its own colours, like a record sleeve · Instrument — Hi-fi readouts and keys that press down
- Seek bar · In {skin} · Wave · Straight · Waveform
- Seek bar hints (src/player/PlayerSkinSheet.tsx:56-70): Flows gently while music plays · A still, plain line · The sleeve's printed ruler · The tape scale under a lit pointer · The song's own shape in fine bars; a loupe rises while you scrub
- Volume slider — Moves the phone's media volume · Line · Bar · Lamps
- Volume hints (src/player/VolumeSlider.tsx:19-27): A thin line; the number shows while you drag · The sleeve's printed ruler, a tick every 10% · A solid bar in your accent; the number shows while you drag · A fader with a key cap, the level lit in your accent · A row of lamps in a soft well, lit in your accent · Instrument's row of lamps in a sunk well, lit in your accent
- Artwork · Song covers · Covers · Muse art
- Covers come from your song files. Songs without one get Muse art.
- Muse art for every song, even ones with a cover.
- Muse art style: Shapes · Bauhaus · Stripes · Orbit · Letter (screen-reader hints, src/components/MuseArt.tsx:10-16: One bold shape on a colour field · Quarter circles in primary colours · Retro bands of colour · Rings rising like a sunset · The album's first letter, set large)
- Sample song in the previews: Harbour Lights — Nadia Dune
- Screen-reader names: Player skins · Preview of {skin} · Player skin · Seek bar in {skin} · Volume slider in {skin}

### Make it yours — src/onboarding/Onboarding.tsx:365,1198,1218-1305; src/onboarding/previews.tsx:292
- Make it yours / All of this is optional and stays on this phone.
- Your name · placeholder: Used in the Home greeting · Surprise me
- Picture · None · Vinyl Vic · Headphone Cat · Sleepy Tape · DJ Bot · Little Quaver · Moon Buds · Cool Sun · Singing Ghost · Boombox Bo · Mic Mo · Drum Dee · Tweet (character names are screen-reader names, src/components/Avatar.tsx) · Your picture · Pick from Photos · Pick from Files · No picture
- Or pick your own from Photos or Files. Muse only sees the picture you choose.
- Could not use that picture. Please try another one.
- Daily listening goal · Off · 15m · 30m · 45m · 1h · 1h 30m · 2h
- Home shows how close you are each day.
- Preview card: 0m of {goal} today · No daily goal
- Surprise me names (src/settings/funkyNames.ts:5-12) — first word: Velvet, Midnight, Groovy, Neon, Cosmic, Golden, Funky, Electric, Mellow, Silver, Disco, Lo-fi, Smooth, Sunset, Retro, Jazzy, Stereo, Analog, Moonlit, Bouncy; second word: Bassline, Mixtape, Falsetto, Groove, Riff, Encore, Vinyl, Tempo, Chorus, Synth, Backbeat, Melody, Rhythm, Remix, Cassette, Echo, Harmony, Drumroll, Jukebox, Crescendo

### Choose your folders — src/onboarding/Onboarding.tsx:1322-1338
- Choose your folders / Muse plays songs from the folders you keep on. You can change this in Settings.
- Muse could not find your music this time. Finish setup, then tap Try again.
- More formats (the All files access row, as above)
- The folder list's own wording is in src/components/FolderPicker.tsx

### How Muse works — src/onboarding/Onboarding.tsx:1381-1403,1433,1439,1469
- How Muse works / Four quick things worth knowing.
- Move around with gestures: Swipe left or right to switch tabs. · Tap the song above the tabs to open the full player. (or: Tap the mini player to open the full player.) · Swipe a song right to play it next, or left to add it to the queue. · Press and hold a song to select several.
- Make the player yours: Lyrics and Up Next sit right under the controls. · Tap the moon to set a sleep timer. · Change the player skin in Settings any time.
- Home fills up as you listen: Mixes are made from what you play. · Each week gets a short recap you can share. · Tap Customize to choose and order your widgets.
- Keep your library tidy: Sort any list. Muse remembers how you left it. · Change a song's cover from its menu. · Make playlists and keep Favorites in Collections.
- In the pictures (src/onboarding/previews.tsx:340,375,406-411,447-453,476-477): Play next · Lights on the water · I kept the window open · Every ferry going home · Sings the same old tune · Glass harbor, hold me · Lyrics · Up Next · Daily goal — 12m of 30m · Mixes — 3 ready · Your week — Recap · Top song — Glass Harbor · Customize · Title A to Z · Recently added
- Made-up albums (src/onboarding/previews.tsx:37-44): Glass Harbor — Nadia Rowe · Paper Lanterns — The Low Tides · Night Crossings — Ilan Brooks · Orange Hours — Sunroom · Northbound — Kai Mendes · Small Weather — Juno Park · Unknown artist
- Screen-reader names: Card {n} of 4 · {n} of 4: {title}. {lines}

### Wording kept in the settings and theme files (shown on Settings, Home and the update sheet)
- Library tabs: Albums and Artists · Albums and Folders · Artists and Folders — src/settings/preferences.ts:59-63
- Bar style: Blur — See-through glass that blurs what scrolls behind it · Solid — No blur, easier on older phones — src/theme/glassStyle.ts:12-15
- Don't remind me: 1 week · 2 weeks · 1 month · Never — src/settings/updatePrompt.ts:27-32
- Home sections: Today & this week · Last 30 days · Your library — src/settings/pulseBoard.ts:31-37
- Home widgets: Your week in music (note: Arrives on your week's start day) · Jump back in · Mixes for you · This week · Daily goal · Streak · On repeat · Top artists · Top albums · Peak hour · Longest session · Genre mix · Explorer — src/settings/pulseBoard.ts:44-58
- Update sheet: Muse {version} is ready · A new version of Muse is ready. · You're on Muse {version} · Thanks for updating. Swipe to see what's new. · Thanks for updating. Here's what changed. · Thanks for updating. · {received} of {total} · {received} so far — src/settings/updateCards.ts:33-46,104-108
- Backup: That file is not a Muse backup. · file name Muse backup {YYYY-MM-DD}.json — src/settings/backup.ts:151,243,246
- Palette names: Soft and Bold, with the 24 names in B7 — src/theme/accentEngine.ts:198-233
- Third-party notices: opens with "Muse plays APE, WavPack and Apple Lossless files with decoders translated to Kotlin from the open-source projects below, its glass bars use a changed part of BlurView, and it writes covers with TagLib. Their licenses ask that these notices travel with Muse." then sections Monkey's Audio (APE), WavPack, Apple Lossless Audio Codec (ALAC), BlurView, TagLib and the full Apache License 2.0. The whole text is one constant — src/settings/notices.ts:3 (same as THIRD_PARTY_NOTICES.md)

### Messages from next door about saving looks (shown by the app shell)
- Could not load the saved appearance. · Could not save the appearance. · Could not save the color theme. · Could not save the AMOLED setting. · Could not load the full screen setting. · Could not save the full screen setting. — App.tsx:104,116,129,139,153,164
- Could not save your daily goal. It will reset next time. — src/MuseApp.tsx:570
- Could not save your folder choices. — src/MuseApp.tsx:1136

---

## 4. Talks to

- **App shell (App.tsx, src/MuseApp.tsx)** — holds Light or dark, Accent, AMOLED black, Full screen, Daily goal and the folder choices; opens setup in its three modes; runs the scan; finishes setup; runs Reset settings; switches the app icon in the background.
- **Settings pages (src/screens/SettingsTab.tsx)** — show and change every preference here; run backup, restore, storage sizes, Check for updates; show the notices; reuse the Home preview picture.
- **Home (src/screens/HomeTab.tsx, src/screens/pulse/…)** — reads and changes the widget board, week start, recap and goal marks, profile; goes lighter under Save battery.
- **Library and Collections (src/screens/LibraryTab.tsx, MoreTab.tsx)** — read Library tabs.
- **Player (src/player/…)** — reads skin, seek bar and volume style per skin, play button, details, play count, end time, shrink, cover wash tones; supplies the skin list, hints and previews that setup shows.
- **Playback (src/playback/PlaybackController.ts)** — reads crossfade, previous button, pause/resume on headphones, sleep fade; listens for setting changes.
- **Library (src/library/…)** — leave-out rules and short-audio limit, continue rules, the saved-value helper used by every store here, cover colour reading and its cache.
- **Listening history (src/history/…)** — obeys Pause history; gives the backup its history text and size and takes it back on restore.
- **Shared parts (src/components/…)** — palette sheet, folder picker, avatar and its 12 characters, surprise button, goal chips, settings rows and segmented controls, confirm sheet, toast, glass, Muse art, brand mark and maker credit, tab icons, update sheet.
- **Home-screen widgets (src/widgets/WidgetSync.tsx)** — read the accent's tones.
- **Native module (modules/muse-audio-metadata)** — measures a cover's colour; reads the phone's light/dark mode and is told the chosen one; All files access check and its Android page; app icon switch.
- **Android permissions** — music and audio (read audio); notifications (Android 13+); All files access (special page). Denied once / denied for good are told apart by whether Android will still ask.
- **Android system** — light/dark mode; Reduce motion; Back button; app moving to front or background (re-checks permissions, pauses the Welcome scene); the app's page in Android Settings; photo picker and file picker (profile picture); folder picker and file picker (backup and restore); haptics.
- **App storage** — key-value storage for all saved values; the app's document folder for profile photos, picked covers and listening history.
- **Internet** — only GitHub: `api.github.com/repos/wahidalways/Muse/releases/latest`, `…/releases/tags/v{version}`, the public page `github.com/wahidalways/Muse/releases/latest`, and release pictures from `raw.githubusercontent.com/wahidalways/Muse/{tag}/docs/releases/{version}/`.

---

## 5. Looks unfinished, unused or wrong

**Reads like a bug**
1. Reset settings puts Mini player on Floating, but a new install starts Joined. The built-in default is Floating and Joined is only saved just before a first-run setup, so "back to how Muse starts" is not true for this one setting. — src/settings/preferences.ts:156-157,283-285; src/MuseApp.tsx:727
2. Reset settings does not turn AMOLED black off when it is pressed while the theme is light: the AMOLED switch refuses to change unless the theme is dark, and Reset uses that same switch. — App.tsx:144-147; src/MuseApp.tsx:586-588
3. Match cover art reads the song's real cover even when Cover art is set to Muse art for every song (or the song was given Muse art in Change cover). The accent can then follow a picture the listener never sees. The wash (B9) handles this case; the accent does not. — App.tsx:182-197; src/library/covers.ts:149-162; compare src/player/skins/useCoverColor.ts:26-52
4. The backup's file name takes its date in UTC, so a backup made shortly after midnight local time (before 06:00 in Bangladesh) is named with yesterday's date. — src/settings/backup.ts:150
5. The backup carries values that only make sense on the phone and day they were made: the update record (last check time, pause-until time, waiting version, the version What's new was shown for), the last-backup and last-update-check times, and the home-screen widget's state. Restoring an old backup can, for example, bring a pause or an old "seen" version back. — src/settings/backup.ts:25,64-65; src/settings/updatePrompt.ts:11-22
6. On restore only song ids are matched to the new phone. Folder ids (folders turned off, file types hidden per folder) are copied as they are; whether they mean the same folders on another phone depends on how folder ids are made, which this area does not show. Worth a check. — src/settings/backup.ts:293-300; src/settings/backupFormat.ts:23-59
7. Violet has three nearly identical button colours that look like slips of one value: #8555EE (dark buttons), #8555EF (light fills), #8657F0 (light rings). — src/theme/theme.ts:81-83; src/theme/styles.ts:4732
8. In light mode, shadows whose colour is written as black come out as #2D2D31, because the shadow colour is treated like text and falls through to the "unknown text" colour. Harmless, but not meant. — src/theme/styles.ts:4773-4779,4865,4962-4965
9. Any unknown word in the saved theme means Light, including a mistyped or future value. — App.tsx:76-89
10. A restored app icon choice only takes effect the next time Muse goes to the background. — src/MuseApp.tsx:594-621

**Unused or dead**
11. The dark "muted" accent tone and the light "tint" accent tone are defined for every preset and worked out for every palette colour, but no current style uses them (the two base colours that would trigger them appear nowhere). — src/theme/styles.ts:4571-4603,4651,4694-4696,4728-4764,4858-4864; src/theme/accentEngine.ts:157
12. Four light-mode rules name styles that no longer exist (an old Library top-bar sort button, its selected state, its icon line, and an old theme switch). — src/theme/styles.ts:4787-4810,4855-4857
13. About 34 colour codes in the dark and light colour tables are for colours that no style uses any more. Two light-mode answers for the accent colour itself (#527A2C for rings, #365D1C for text) can never be reached, because the accent is handled earlier. — src/theme/styles.ts:4609-4669,4880-4961,4925-4927,4932
14. The old olive colour set at the top of the style sheet is not used by any other file; it only exists as the "base" that gets translated (see 20). — src/theme/styles.ts:7-14
15. Setup has leftover style entries for things that are gone (a "Battery" pair, a waiting block, a folder summary and link); the previews file has an empty one. — src/onboarding/Onboarding.tsx:1554-1555,1562-1565; src/onboarding/previews.tsx:504
16. Exported but only used inside their own file or by test scripts: the flat list of palette colours, the 24-hour check constant, the Surprise-me word lists, the widget-section helpers, the dock preview. The count of characters (12) is written by hand in the profile file instead of being taken from the list of characters. — src/theme/accentEngine.ts:234; src/settings/updatePrompt.ts:25; src/settings/funkyNames.ts:27; src/settings/pulseBoard.ts:31,63; src/onboarding/previews.tsx:85; src/settings/profile.ts:16
17. A comment says about 24 looks exist; with seven presets it is 21 plus palette colours. Comments also name Settings pages by older names ("Appearance", "Look & feel", "Battery", "About" for Set up Muse again). — src/theme/styles.ts:4537-4541; src/settings/preferences.ts:16,52,129; src/onboarding/Onboarding.tsx:71
18. The notices text exists twice (the constant and THIRD_PARTY_NOTICES.md) and must be edited together by hand. — src/settings/notices.ts:1-2

**Only there for the test build (Expo Go / web)**
19. The "preview" mode of setup, the toast that says All files access only opens in the Muse app, the volume note for Expo Go, and the demo library used when asking for access. — src/onboarding/Onboarding.tsx:120-121,1346-1347,1371-1373; src/player/volumeControl.tsx:122-127; src/MuseApp.tsx:1056-1065

**Workarounds for React Native / Expo limits (a native app will not need them)**
20. Themes by translation: every style is written once in an old olive-dark colour set, and Dark, AMOLED black and Light are produced by swapping each colour code through tables, with special cases by style name. It works around having one static style sheet; a native app can name its colours by role (B3–B5 are those roles). — src/theme/styles.ts:4525-4966
21. Looks are built the first time they are shown and kept, with only the newest palette colour kept, because building them all at launch made about 20,000 styles before the first frame. — src/theme/styles.ts:4537-4560
22. Welcome's scene runs a web 3D library on a phone GL surface through a pretend canvas, loads that library only when Welcome first shows, and caps itself at 30 frames a second. — src/onboarding/WelcomeScene.tsx:90-116,161-174
23. The phone's light/dark mode is read again by a native call each time Muse comes to the front, because the framework only reports a change while Muse's screen is open. — App.tsx:22-40
24. Theme, accent and cover-accent are kept in one shared value that is rebuilt only on a real change, and the cover recolour runs at low priority, because a change re-renders every screen, hidden tabs included. — App.tsx:169-205
25. Skin typefaces are fixed cuts of variable fonts loaded on demand, and a skin waits for them before drawing, because the framework cannot use variable font axes and shows the system font for text drawn too early. — src/player/skins/fonts.ts:7-13 (outside this area; affects B11)
26. Settings changes made before the saved copy has loaded are queued and replayed, because storage answers late. — src/library/savedStore.ts:28-60
27. The backup is written as plain ASCII and read 512 KB at a time, characters built 4,096 at a time, because there is no text decoder for reading a file in pieces and too many values at once overflows the stack. — src/settings/backup.ts:14-19,28-29,161-193; src/settings/backupFormat.ts:13-15
28. On restore, any saved text equal to an old song id is swapped, even if it is not an id. The code marks this as a known shortcut that is fine while ids are plain media-store numbers. — src/settings/backupFormat.ts:46-59
29. The app icon is switched only in the background because Android closes the app when the launcher entry changes. This is an Android behaviour and will still apply. — src/MuseApp.tsx:594-599
30. Setup's "More below" pill, pinned previews and footer fade are hand-built from scroll measurements. — src/onboarding/Onboarding.tsx:165-178,398-418,528-537

**Worth knowing, not wrong**
31. The four tour pictures have no Reduce-motion branch of their own (the Welcome scene, the light/dark knob, the cover belt and the dice do); they rely on the animation library's default behaviour. — src/onboarding/previews.tsx:302-316
32. "Your picture" in setup is shown as a chosen option but is not itself tappable. — src/onboarding/Onboarding.tsx:1278-1282
33. A Home board saved under the oldest layouts comes back with every widget on except those the person had turned off, including the four that are off for new installs. The code says this is intended. — src/settings/pulseBoard.ts:85-86,112-114
34. When the saved text itself is damaged (not just unreadable), the store starts from defaults and may overwrite it; the code says so on purpose. — src/library/savedStore.ts:23-27,40-52

---

## 6. Coverage

| File | Lines | Read in full |
|---|---|---|
| src/settings/backup.ts | 311 | yes |
| src/settings/backupFormat.ts | 59 | yes |
| src/settings/funkyNames.ts | 27 | yes |
| src/settings/notices.ts | 3 | yes (one very long line of licence text) |
| src/settings/preferences.ts | 285 | yes |
| src/settings/profile.ts | 77 | yes |
| src/settings/pulse.ts | 39 | yes |
| src/settings/pulseBoard.ts | 172 | yes |
| src/settings/updateCards.ts | 110 | yes |
| src/settings/updatePrompt.ts | 67 | yes |
| src/settings/updates.ts | 277 | yes |
| src/theme/accentEngine.ts | 234 | yes |
| src/theme/dynamicAccent.ts | 80 | yes |
| src/theme/glassStyle.ts | 42 | yes |
| src/theme/styles.ts | 4,966 | yes (read in six parts, lines 1–4966) |
| src/theme/theme.ts | 167 | yes |
| src/onboarding/Onboarding.tsx | 1,575 | yes (read in three parts) |
| src/onboarding/WelcomeScene.tsx | 209 | yes |
| src/onboarding/previews.tsx | 546 | yes |

Read outside the area only to understand these files: App.tsx (whole), src/MuseApp.tsx (lines 548-627, 700-824, 1000-1249, 1930-1979), src/library/savedStore.ts (whole), src/constants.ts (whole), src/library/covers.ts (112-165), src/player/skins/useCoverColor.ts, src/player/skins/fonts.ts and the three skins' fonts files, src/components/SurpriseButton.tsx, src/components/GoalPicker.tsx, src/utils/greeting.ts, src/library/continueRules.ts, plugins/app-icons.json, and the label lists in src/player/PlayerSkinSheet.tsx, src/player/VolumeSlider.tsx, src/player/volumeControl.tsx, src/components/MuseArt.tsx, src/components/Avatar.tsx, src/components/Brand.tsx, src/components/SettingsList.tsx, src/components/UpdatePrompt.tsx (578-669), src/screens/SettingsTab.tsx (108-227).

Exported names and where they are covered: settings record, its hooks and helpers → A1–A28 and table 2.1 · profile functions → A29 · funky names → A30 · Home board functions → A31 · update reminder functions → A32 · update check and notes functions → A33 · update sheet helpers → A34 · backup functions and the pure backup helpers → A35–A36 · notices → A37 · theme types, accent list, accent lookup, saved-accent reader → B1, B4 · accent engine (tones, contrast, colour conversions, typed-colour reader, palette lists) → B6–B7 · cover accent, hue reader, wash tones → B8–B9 · bar style → B10 · shared styles hook and accent-fill hook → B3, B5, B13 · setup screen → C1–C16 · Welcome scene → C3 · preview pictures and the colour-token hook → C10, C12, C14, C17. Internal only (no feature of their own): the old olive colour set, the looks cache, the per-skin reader inside the settings record, the line reader and header check inside backup, the loop helper inside the previews.
