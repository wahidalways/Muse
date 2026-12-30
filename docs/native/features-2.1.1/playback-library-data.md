# Muse 2.1.1 — Playing, library and data

This area is the app's engine: the one player that plays songs and keeps the queue, everything Muse knows about the music on the phone (songs, folders, covers, playlists, favorites, ratings), the listening history and every number worked out from it, the equalizer, the home-screen widgets, the backup file, and the shell that starts the app and holds its pages.
Screens, the full player's looks, the settings pages and the Kotlin module are written up in the other files of this folder; they are named here only where the engine hands over to them.

Reading the Source lines: paths start at the project folder `D:\Muse Audio`. **PC** is short for `src/playback/PlaybackController.ts`, **App** for `src/MuseApp.tsx`, **prefs** for `src/settings/preferences.ts`.

## 1. Features

### 1.1 Playing and the queue

**F1. One player for the whole app, playing in the background** — There is a single player. It is made once and lives as long as the app's process, whatever screen is open, so no page can stop or rebuild it mid-song. Music goes on with the screen off or with Muse's screen closed.
- States: the audio set-up can fail (rare); it is then tried again on the next Play and the failure text is shown as a playback error.
- Rules: the audio set-up asks Android for: play even in silent mode, do not mix with other apps' sound, no recording, keep playing in the background, never through the earpiece. It is asked for once at app start and again before any play if it failed.
- Source: PC:1968-1985, PC:196-228, PC:383-397, App:548-553

**F2. Tap a song: it plays, and its list becomes the queue** — Tapping a song in any list plays it now. The rest of that list is queued behind it.
- States: song has no file → "This song is not available on your device." and nothing changes. Tapped song is the one already current → it never pauses: if paused it plays on from where it was, if playing nothing changes (the list opens the full player instead, see F131). A second quick tap on another song replaces the first tap's loading instead of doing both.
- Rules: queue order = the tapped song, then the songs after it in the list, then the songs before it (so the list wraps). Songs without a file are left out; the tapped song appears once. If Shuffle is on, the tapped song is first and all the others are put in random order; the un-shuffled order is remembered for when Shuffle is turned off. The song being left keeps its place if "Start over or continue" asks for it (F29). The sleep timer is cleared if it had already run out. The play counts as a new listen (F89). Sound starts first (only the tapped song is loaded), the songs around it and the notification follow two screen frames later.
- Source: PC:405-476, PC:482-497, App:835-842 (Home and Stats play with the whole library as the queue and the label "Library")

**F3. Play and Shuffle buttons start a fresh queue** — A Play or Shuffle button on an album, playlist, mix or list always starts that list from its first song, even when the current song is in it.
- Rules: a mix or "Play all" that shuffles is put in random order first, then played from the first song of that order (this does not turn the Shuffle mode on). A song tapped inside a Home mix's sheet plays the mix from that song as a fresh queue. Home's "On repeat" song opens the full player: at once if it is the current song, otherwise after it has started.
- Source: PC:405-415 (fresh queue), App:862-870, App:876-889, App:845-859

**F4. Play and pause** — The play button plays or pauses the current song. The button changes the moment it is tapped.
- States: nothing playing → Play does nothing. Song sat at its very end (last half second) → Play starts it over, and that counts as a new listen. A saved position waiting to be applied (after a restart) is applied before playing. A play that cannot start (missing file, a phone call holding the sound) → the button goes back to Play by itself about 1.6 seconds later.
- Rules: the tapped state is shown for up to 1.5 s even if older reports from the player say otherwise; after 1.6 s the player is asked what it is really doing. Any play or pause made by hand cancels "paused because the headphones went" (F32).
- Source: PC:615-644, PC:323-341, PC:1745-1756

**F5. Next** — Goes to the next song in the queue.
- States: one song in the queue → nothing happens. Paused → the next song shows and stays paused (Next moves, it does not press Play). On the last song → wraps to the first, whatever Repeat says.
- Rules: the screen shows the new song at once; the sound follows (see F7). The song left keeps its place if F29 asks. Counts as a new listen if playing. Any error text is cleared.
- Source: PC:670-677, PC:707-776

**F6. Previous** — Goes back a song, or restarts the current one.
- Options: "Previous button" setting, two choices: *restart first* (default) — past 3 seconds into the song, Previous restarts it; before that it goes to the song before. *Always go back* — Previous always goes to the song before.
- States: one song in the queue → restarts it. On the first song → wraps to the last. Just after a skip whose song has not started sounding yet, the song counts as at 0 seconds (so Next then Previous goes back, it does not restart the wrong song). Paused stays paused.
- Rules: the limit is "more than 3 seconds played". A restart jumps to 0:00 at once on screen and in the player.
- Source: PC:654-664, PC:679-691; setting field `previousButton` prefs:50-51, prefs:160

**F7. Quick taps on Next or Previous** — Tapping several times quickly flips through the songs on screen; the sound follows only the last one.
- Rules: taps less than 600 ms apart are one burst. During a burst each tap only changes what is shown; the player loads the last song 300 ms after the last tap. If music was playing, the old song is muted from the second tap until the new one starts. A single skip while playing, to a song the player already holds ready, switches the sound at once; the rest of the work (songs around it, notification, listen count) waits 600 ms for the slide animation to end. A skip made while Muse is not on screen (a widget's button, see F48) is done at once with no waiting.
- Source: PC:62-66, PC:707-776, PC:531-546

**F8. "What Next or Previous would show"** — The mini player and full player can ask which song a swipe or tap would move to, before it happens.
- Rules: gives no song when the queue has fewer than 2 songs, or when Previous would restart instead of going back (F6).
- Source: PC:654-664, App:1721, App:2081, App:2135

**F9. Seek** — Dragging the seek bar jumps inside the song.
- States: song length unknown (0) → seeking does nothing.
- Rules: position = share of the song's length, kept between start and end; shown at once, then sent to the player. Cancels a saved position still waiting to be applied.
- Source: PC:892-902

**F10. Position and time shown** — Elapsed time and length for progress bars, time labels and lyrics.
- Rules: the player reports once a second. Between reports the position is estimated from the clock: last report + time since (at most 1.5 s) × the song's speed, never past the end; while paused it stands still. Screens are told about progress only while Muse is on screen; when Muse comes back they are told once to catch up. A hidden player (closed) stops following ticks and reads the position again as it opens.
- Source: PC:68, PC:276-283, PC:304-317, PC:1503-1507, `src/playback/usePlayback.ts`:47-68

**F11. Loading sign** — A "loading" state for the play button.
- Rules: shown only when the player has been buffering for at least 900 ms (local files buffer for milliseconds, so it normally never shows). A tap on Play or Pause clears it.
- Source: PC:70, PC:1381-1392, PC:323-327

**F12. Shuffle** — Turns random order on or off for the queue. The choice is remembered and also applies to the next list that is tapped (F2).
- States: fewer than 2 songs queued, or nothing playing → only the switch changes.
- Rules: *On*: the current song becomes first; every other song in the queue (the ones already played too) is put after it in random order. The order is a plain fair shuffle: each song equally likely in each place, no weighting by artist, plays or recency. *Off*: the queue goes back to the order it had before shuffling, at the current song's place in it; if the current song is not in that order, it goes first followed by the rest as they are. The current song never stops for this. Saved at once.
- Source: PC:837-875, PC:1897-1904

**F13. Repeat** — One button cycles: off → repeat all → repeat one → off.
- Rules: *Off*: after the last song ends, playing stops. *All*: after the last song the first plays. *One*: the same song loops. A tap on Next or Previous always wraps round the ends, in every mode. Saved at once. Changing the mode never interrupts the song.
- Source: PC:877-890, PC:1523-1533, PC:646-648

**F14. End of the queue** — With Repeat off, the last song ends and Muse stops there, showing that song at its end.
- Rules: Play then starts that song over (F4). An "End of this song" sleep timer still armed when the last song ends is switched off, so it cannot fire later (F18).
- Source: PC:1254-1264, PC:1745-1756

**F15. Songs follow each other without a gap** — The song before and the three songs after the current one are already loaded in the player, so one song runs into the next with no pause, and Next on the lock screen works even while the app is busy.
- Rules: 1 song behind, 3 ahead. At the ends of the queue the loaded set stops, unless Repeat all is on (then it wraps). Songs without a file are not loaded. After every song change and every queue edit the set is topped up.
- Source: PC:33-54, PC:1550-1640

**F16. Crossfade (fade between songs)** — A song fades out at its end and the next fades in. It is not an overlap: one song plays at a time.
- Options: Settings › Playback › Crossfade: Off (default), 2, 4, 6, 8 or 12 seconds.
- States: no next song (queue end with Repeat off) or Repeat one → no fade-out. A skip made by hand cuts over at once, no fade. Bit-perfect output on (F34) → no fades at all.
- Rules: fade length = the chosen seconds, but never more than a third of the song. Fade-out: volume falls in a straight line over the last part of the song. Fade-in: only for a song that started because the one before faded out by itself; volume rises over the same length from its start. While Muse is on screen the volume is stepped every 50 ms; in the background once a second with the player's reports. A volume change smaller than 0.5% is not sent.
- Source: PC:1642-1731; setting field `crossfadeSeconds` prefs:80-81, prefs:122, prefs:142

**F17. Sleep timer by minutes** — Pauses the music after a chosen time.
- Options: the sheet offers 15, 30, 45 minutes and 1 hour (`src/player/SleepTimerModal.tsx`:36); the engine takes any number of minutes.
- States: timer runs out while music is already paused → it is simply cleared and does not stop a later play. Muse closed and reopened → the timer is gone (it is not saved).
- Rules: the end time is checked each time the player reports (about once a second), so it works with the screen off. When it is reached: pause, timer cleared, no message. Starting a timer replaces an "End of this song" timer and clears any error text.
- Source: PC:909-915, PC:1233-1247, PC:500-505, App:980-983

**F18. Sleep timer: end of this song** — Pauses when the current song finishes.
- States: Repeat one → pauses when the song loops back to its start. Last song with nothing after it → the timer is switched off when that song ends. A song changed by hand in the app keeps the timer armed for the new song.
- Rules: when the song ends by itself and the next one starts, Muse pauses on that next song at its start (or at its kept place, F29); the next song is shown and saved as the current one. For Repeat one the loop is recognised as: the position was within 3 seconds of the end and is now under 2 seconds. A toast confirms: "Sleep timer set — Pausing when this song ends".
- Source: PC:921-942, PC:1254-1277, PC:1443-1449, App:985-989

**F19. Cancel the sleep timer** — Clears either kind of timer.
- Source: PC:925-929, App:991-994

**F20. Fade out before sleep** — The last 30 seconds before a sleep timer stops the music get steadily quieter.
- Options: Settings › Sound › Fade out before sleep, on by default.
- Rules: volume = seconds left ÷ 30, from full to silent. For "End of this song" the seconds left are worked out from the song's length, place and speed. When Crossfade is also fading, the quieter of the two wins. Not applied with bit-perfect output (the timer still stops on time).
- Source: PC:1649-1673; `SLEEP_FADE_SECONDS` prefs:123, field `sleepFade` prefs:110-111, prefs:162

**F21. Play next and Add to queue** — From song, album and selection menus and row swipes: put songs right after the current one, or at the end of the queue.
- States: nothing playing → the songs simply start playing as a new queue (toast "Playing"). None of the songs has a file → toast "This song is not available". The only song is the one playing → toast "That song is playing now".
- Rules: songs without a file are dropped. The current song is never added. A song already waiting in the queue moves to the new place instead of appearing twice (songs already played stay where they are). With Shuffle on, the songs are also added to the remembered un-shuffled order: right after the current song for Play next, at the end for Add to queue. Confirmed by a success vibration and a toast: "Playing next" or "Added to queue", with the song's title when one song was given, otherwise "N songs".
- Source: PC:949-982, `src/playback/queueOrder.ts`:7-12, `src/playback/queueActions.ts`:11-31

**F22. Up Next: jump to a song** — Tapping a song further down the queue plays it; the songs between are skipped, the queue stays.
- Source: PC:779-835, App:2129

**F23. Up Next: play a past song now** — Tapping a song that already played puts it right after the current song and plays it now, without dropping the rest of the queue. The song is then in the queue twice (its old place and the new one).
- States: tapped song is the current one → nothing.
- Source: PC:985-992 (called from `src/player/QueuePane.tsx`:215)

**F24. Up Next: change the order by dragging** — An upcoming song can be moved to another upcoming place.
- Rules: only songs after the current one can move, and only to places after it. With Shuffle off, the new order becomes the order to go back to.
- Source: PC:1051-1069

**F25. Up Next: remove one song** — Takes an upcoming song out of the queue. It stays in the library.
- Rules: only songs after the current one.
- Source: PC:1072-1087

**F26. Up Next: clear** — Empties everything after the current song. What already played and the current song stay.
- Source: PC:995-1014 (called from `src/player/QueuePane.tsx`:359)

**F27. "Playing from"** — The queue remembers where it came from (for example "Library", an album's or playlist's name) for the full player's "Playing from" line.
- Rules: set by the list that started the queue; empty when the queue was started by Play next / Add to queue with nothing playing. Saved with the queue.
- Source: PC:89-90, PC:464, PC:1876, App:839

**F28. Playback speed per song** — Each song can have its own speed, remembered for good (set a podcast to 1.5× once).
- Options: 0.5×, 0.75×, 1× (default), 1.25×, 1.5×, 2×.
- Rules: pitch stays natural. Applied whenever the song becomes current and whenever the saved value changes. With bit-perfect output engaged every song plays at 1×. Only speeds other than 1× are stored.
- Source: `src/library/trackSpeeds.ts`:5-50, PC:602-613

**F29. Start over or continue** — Long tracks (stories, podcasts, mixes) can go on from where they were left.
- Options: Settings › "Start over or continue": *Start over* (default), *Long tracks only* (10 minutes or longer), *All tracks*.
- Rules: when a track is left (another song, a skip, every save), its place is kept if the setting allows this track, at least 10 seconds were played, and it is not within the last minute or the last 5% of the track (whichever is shorter). Otherwise any older place for it is forgotten (finished or barely begun). Places are whole seconds. At most 200 places are kept; the oldest go first. When a track becomes current its start is its kept place (checked against the same rules with today's setting); a track whose length the library does not know uses the kept place as it is.
- Source: `src/library/continueRules.ts`:1-25, `src/library/trackSpots.ts`:6-43, PC:350-377; setting field `continueTracks` prefs:108-109, prefs:161

**F30. The queue and position come back after Muse closes** — Opening Muse again shows the same song, queue, position, Shuffle and Repeat, paused.
- States: nothing was saved → nothing to show. A song was already started while the library was loading → the saved queue is ignored. The saved current song is gone from the library or sits in a folder now turned off → nothing is restored. Some queued songs are gone → they drop out and the place shifts back. The saved song had played to its end (last half second) → it starts from 0:00.
- Rules: saved: the queue's song ids in order, the current song and its place in the queue (a song can be in the queue twice), the position, Shuffle, Repeat, the un-shuffled order (only while Shuffle is on) and "Playing from". The position is saved separately and more often; on restore the newer position record wins if it still points into the saved queue. Saved every 10 seconds while playing, on every pause, song change, queue edit, and when Muse leaves the screen. Nothing is saved until the first restore has finished.
- Source: PC:1149-1228, PC:1847-1885, PC:1907-1958, `src/playback/queueOrder.ts`:14-26, PC:67

**F31. Headphones or Bluetooth go away** — What happens when the sound would move to the phone's speaker.
- Options: Settings › Sound › "Pause on disconnect" (on by default). *On*: Muse pauses. *Off*: Muse keeps playing through the speaker.
- States: music was not playing in the 2 seconds before → nothing is done.
- Rules: *Off*: Android pauses the player by itself; Muse starts it again as soon as that pause is reported, or 400 ms later, but only within 2 seconds of the disconnect (so it can never start the speaker hours later).
- Source: PC:219, PC:553-583; setting field `pauseOnDisconnect` prefs:74-75

**F32. Resume on reconnect** — Music starts again when the headphones come back.
- Options: Settings › Sound › "Resume on reconnect" (off by default); only works while "Pause on disconnect" is on.
- Rules: plays again only if Muse paused because the headphones went away and nothing was played or paused by hand since (in Muse, or from the lock screen or a headset more than 2 seconds after that pause).
- Source: PC:221-226, PC:589-595, PC:1359-1366; setting field `resumeOnConnect` prefs:112-113

**F33. Volume between the phone's steps** — The full player's volume slider can sit between two of the phone's volume steps; the engine turns the player down by the missing part.
- Rules: Muse's own level (0 to 1) is multiplied with any running fade. Back to 1 when the slider is not in use.
- Source: PC:1733-1740 (driven by `src/player/volumeControl.tsx`:81, :113)

**F34. Audio output: Hi-Res, bit-perfect and DoP** — Settings › Audio output chooses how sound leaves the phone, and one line says what is happening now.
- Options: Hi-Res (keep 24-bit and float precision) on by default; Bit-perfect for a USB DAC, off by default, offered only on Android 14 or newer; DSD over PCM (DoP), off by default, only inside Bit-perfect (turning Bit-perfect off turns DoP off).
- States: before anything played → "Play a song to see". DoP on without a DoP DAC → the song plays silent and the line says so.
- Rules: the choices are saved by the Kotlin side (the player is built before the app's own code runs). While sound is really going out bit-perfect, Muse changes nothing in it: equalizer off, no crossfade, no sleep fade, speed 1×.
- Source: `src/playback/output.ts`:11-81

**F35. Playback errors** — One line of text when something went wrong, shown by the mini player, full player and Home.
- States and texts: song has no file → "This song is not available on your device." The player reports an error for a file (unreadable, format it cannot play) → "This song could not be played." Any other failure while starting → the system's own message, or "Could not play this song." Saved queue unreadable → "Saved player settings are not valid." / "Could not restore your player settings." Saving failed → "Could not save your player settings."
- Rules: cleared by the next play, skip or sleep-timer choice. When the player skips a broken song by itself, the error clears as the next song starts.
- Source: PC:417-419, PC:471-475, PC:1368-1396, PC:1454-1455, PC:1216-1221, PC:1858-1860

**F36. The queue follows the library** — The player always shows a song's current title and cover, and never keeps songs that are gone.
- States: the playing song was deleted → the next song in the queue takes its place and keeps playing if music was on (stays paused otherwise). The queue becomes empty → the player stops, the notification is removed, the full player closes.
- Rules: after every library change the queued songs are swapped for their latest copies. Songs no longer in the library are taken out in one go (a pulled SD card can remove hundreds). An empty library list is treated as "not loaded yet", not as "everything deleted".
- Source: PC:1028-1045, PC:1095-1141, App:533-546, App:437-441

**F37. States at a glance** — What the engine does in each situation.
- Nothing playing: no mini player, no notification; Play does nothing; Play next / Add to queue start playing; widgets say "Nothing playing / Open Muse to play".
- Queue ended: F14.
- File missing or unreadable, format not playable: F35.
- Music permission taken away: at start Muse goes back to setup, keeping the folder choices saved before; on a manual refresh the "access denied" page shows (F55).
- Phone restarted or Muse closed: the queue comes back paused (F30); a sleep timer is lost (F17); widgets show what was saved last and their buttons open Muse (F49).
- Muse's screen swiped away while music plays: the player, history, notification buttons and widgets keep working (F1, F40, F49, F89).
- A call comes in, or another app starts playing: F43.
- Headphones unplugged: F31.
- Source: as given in each item

### 1.2 Outside the app

**F38. Playback notification and lock-screen controls** — While there is a song, Android shows Muse's media notification and lock-screen player.
- States: appears at the first Play of a session (not while a restored song just sits paused). Removed when the queue becomes empty. Not available in the Expo Go test app.
- Rules: shows the song's title; the artist, or "Unknown artist"; the album, or the folder's name when there is no album. Previous and Next are shown. One update per song, title and cover together, sent after the tap's own work. Updated when the library changes a song's details.
- Source: PC:49, PC:1759-1783, PC:1797-1845, PC:1889-1895, PC:1119-1125

**F39. Cover on the lock screen and notification** — The same cover the app shows for the song.
- Rules, in order: (1) "Muse art everywhere" setting on, or the song's own cover is set to Muse art → the Muse art picture; (2) the song has its own chosen picture → that picture; (3) the song's built-in art is already a plain file → that file; (4) otherwise the full cover from the song's file (the biggest front picture when "Best cover in the file" is on); if that cannot be had, a smaller copy (the list-size cover made from the best picture, or Android's own album art when that setting is off); (5) no cover at all → Muse art. For (2), Muse art also stands in when the picture cannot be read. Pictures are sent as a copy at most 1440 px on the long side. Muse art can only be drawn while Muse is on screen: in the background an already-saved Muse art picture is used, or the title goes out without a picture and the picture follows when Muse is opened again. The picture is sent again at once when the song's cover is changed, or when the art settings (Muse art on/off, design, best cover) change.
- Source: `src/playback/lockScreenArtwork.ts`:9-54, PC:1808-1845, PC:1503-1508

**F40. ♥ and shuffle buttons in the notification** — Two extra buttons: favorite the playing song, and turn Shuffle on or off.
- States: no song → both buttons hidden.
- Rules: the buttons always show the song's current heart and the Shuffle state; Android is told only when one of them really changes. They work while Muse's screen is closed.
- Source: `src/playback/notificationButtons.ts`:10-33

**F41. Tapping the notification opens the full player** — A tap on the notification opens Muse with the full player up.
- States: Muse was closed → it waits until the app is past its start screen and the saved song is restored; if no song could be restored the tap just opens Muse.
- Rules: the notification opens the link `muse://player`.
- Source: App:1262-1286 (the link is made in `patches/expo-audio+58.0.11.patch`)

**F42. Lock screen, headset and Bluetooth buttons** — Play, pause, next and previous pressed outside the app are carried out by the player itself; the app follows what the player reports.
- Rules: a Play from outside right after Muse opened also brings the notification up and counts the listen. A song change made outside is noticed from the player's reports and shown, saved and counted like any other (section 5, "Buttons outside the app", lists how it differs from the in-app buttons).
- Source: PC:1398-1404, PC:1419-1470

**F43. Calls and other apps' sound** — Muse does not play over other sound.
- Rules: Muse asks Android not to mix with other apps (F1). Pausing for a call or for another app's music, and whether it resumes after, is done inside the player engine (`expo-audio` and its patch), not in this area; the app only shows the state the player reports. A Play that Android refuses (a call is holding the sound) shows as paused again after 1.6 seconds (F4).
- Source: PC:383-397, PC:328-341

**F44. Widget "Muse" (2×2)** — The whole cover, with a band along its foot holding the song and a Play key.
- States: no song → a music-note tile, "Nothing playing" / "Open Muse to play". Narrow cell (under 150 wide) → title only.
- Rules: least size 110×110. Title 13 pt (12 pt when narrow), artist 11.5 pt, one line each, cut with "…". Play key 36, square with rounded corners, in the accent colour. Tapping the cover or the words opens Muse.
- Source: `src/widgets/MuseWidgets.tsx`:108-133; picker name and text `app.json`:90-100

**F45. Widget "Muse bar" (4×1)** — Cover at the left edge, the song, and Previous · Play · Next.
- Rules: least size 250×60. Previous and Next show only when there is room for them and at least 72 of width for the words; otherwise Play alone. Title 14 pt, artist 12 pt. Play key 40.
- Source: `src/widgets/MuseWidgets.tsx`:96-106, :135-152; `app.json`:101-111

**F46. Widget "Muse player" (4×2)** — A big cover at the left; title (two lines), artist and album over Previous · Play · Next.
- Rules: least size 250×110; the cover is at most 176 high. The album line shows only when there is an album and the field beside the cover is at least 124 wide. Title 16 pt, artist 13 pt, album 12 pt. Play key 44.
- Source: `src/widgets/MuseWidgets.tsx`:154-177; `app.json`:112-122

**F47. Widget "Muse today" (2×2)** — Today's listening minutes as a ring filling toward the daily goal, and the streak.
- States: goal met → "Goal met" in the accent colour. No streak → "Play today to start a streak". Seen on a later day with Muse closed → minutes show 0, and the streak shows 0 unless the numbers were saved yesterday.
- Rules: heading "Today"; "Nm" for whole minutes listened today; "Nm to go" = goal − today (never below 0); streak line "N day 🔥" / "N days 🔥". The ring's share = today ÷ goal (0 with no goal). Android refreshes this widget every 3 hours by itself; the other three only when Muse asks. A tap anywhere opens Muse.
- Source: `src/widgets/MuseWidgets.tsx`:179-213, `src/widgets/today.ts`:1-20, `src/widgets/WidgetSync.tsx`:54-57; `app.json`:123-133

**F48. Widget buttons** — Play/Pause, Next and Previous on the widgets act on the player.
- States: Muse's process is running → the buttons work; Play/Pause flips its icon at once and the true state follows a moment later. Muse is not running → the buttons were drawn to open Muse instead.
- Rules: Next and Previous follow the same rules as in the app (F5, F6), done at once because no screen is showing.
- Source: `src/widgets/taskHandler.tsx`:12-35, `src/widgets/state.ts`:64-74, `src/widgets/MuseWidgets.tsx`:46-106, PC:750-755

**F49. Widgets stay in step** — The widgets always show the song, play state, cover, today's minutes, goal and streak, in the app's light or dark look and accent colour.
- States: Muse's screen closed while music plays → the widgets follow the player directly, in the look they had. Muse fully closed → Android can still ask for a redraw; it is drawn from what was saved last.
- Rules: changes less than 400 ms apart redraw once; with Muse in the background the redraw is immediate. The cover is the lock screen's picture (F39) shrunk to at most 320 px and handed over inside the widget's data; the same song and cover are not converted twice. Plays from folders that are turned off do not count in the minutes or streak. Widgets are fed only after setup is finished (folder choices saved). Colours: dark — plate #1C1C1E, text #F5F5F7, quiet text #AEAEB2, raised #2C2C2E; light — plate #FFFFFF, text #1F1F23, quiet text #59595C, raised #ECECEF; corners 24, key corners 10.
- Source: `src/widgets/WidgetSync.tsx`:17-173, `src/widgets/state.ts`:1-62, `src/widgets/MuseWidgets.tsx`:18-36, App:2163-2174, `index.ts`:17-22

**F50. Opening a song from another app** — Not in 2.1.1. Nothing in this area takes a music file sent or opened from a file manager or another app; the only link Muse answers is the notification's own (F41).
- Source: App:1262-1275 (the only link handler)

### 1.3 Finding and reading songs

**F51. Scanning the phone for music** — Muse reads every audio file in one go (Android's media library, plus the extra formats and picked folders the Kotlin side adds) and sorts the songs into their folders.
- States: not Muse's own build (Expo Go test app) → fails with "Install the Muse app to read the music on this phone."
- Rules: *Title* = the title tag, trimmed; when empty, the file name without its ending. *Artist, album, album artist*: trimmed; empty counts as none. *Genre*: a tag can hold several (split by ";"); only the first is kept, so each song counts once. *Length*: anything reported as longer than a week is treated as unknown (0) — Android lists some voice notes that way. *Path* = folder path + file name. Folders are listed by name; songs folder by folder, then by file name. That is also the order songs follow after the one tapped when the whole library is the queue.
- Source: `src/library/library.ts`:24-71, `modules/muse-audio-metadata/index.ts`:109-117

**F52. Saved library** — The last scan is kept on the phone, so Muse opens into the library at once without scanning.
- States: saved copy missing, half-written or unreadable → Muse just scans again, no error. Copies left by older versions (four old file names, two old storage keys) are deleted at start.
- Rules: writes run one at a time and in order, so a delete and a rescan can never overwrite each other half-way.
- Source: `src/library/library.ts`:106-193, `src/constants.ts`:21-38

**F53. Quiet check for new music** — Songs added, changed or removed since the last look appear by themselves.
- When: once at start (after opening from the saved copy) and every time Muse comes back to the screen.
- States: the check fails → notice "Could not check for new music. Your saved songs are still here." (the library stays).
- Rules: Android's library fingerprint is read first (one quick call): same as last time → no scan at all. Phones that cannot give it (Android 10 and older) get a full rescan at most every 5 minutes. A scan replaces the library only if it differs from the saved copy. The fingerprint is saved only after the new copy was saved, so a failed save means the next check scans again. Only one check runs at a time.
- Source: App:186-188, App:651-712, App:784-786

**F54. Refresh by hand** — The refresh action on Home and in Settings scans now.
- States: music permission gone → the "access denied" page. Scan fails → the same notice as F53; the library stays on screen.
- Rules: after the scan, if nothing is playing, the saved queue is looked for again (F30).
- Source: App:1421-1447

**F55. Music permission** — Muse needs Android's permission to read audio.
- States and rules:
  - Setup's "Allow access" asks Android once. Answers: *granted* (the scan starts in the background while setup goes on, so the folders step has real counts), *denied*, *blocked* (Android no longer shows its popup, so setup points to the phone's Settings), *unsupported* (not an Android phone).
  - Turning on "Find them automatically" during setup scans once more (so folders of APE, WavPack and DSD files show). A failed second scan keeps what the first found.
  - Finishing setup waits for the scan if it is still running, saves the folder choices (all on unless changed), restores a saved queue and opens Home. If the scan failed → the error page.
  - At a later start with the permission taken away → setup opens again, starting from the folder choices saved before.
  - The "access denied" page offers "Open Settings" (Android's page for the app) and "Try again" (asks again, then scans; first time with no folder choices saved → the folders page, otherwise the app).
- Source: App:1055-1147, App:718-738, App:996-1049, App:1158-1167

**F56. Choose your folders (Included folders)** — A switch per folder keeps that folder's songs out of Muse.
- States: saved choices unreadable at start → the folders page is shown again. Saving fails → the error page with "Could not save your folder choices."
- Rules: what is saved is the list of folders turned **off**. Their songs are left out of every list and count, of search, of what can be played, of a restored queue, and of all history numbers and widgets (F94). *Save* keeps the choices; *Include all* turns every folder on; *Cancel* (and Back) goes back to the saved choices and, when the page was opened from Settings, also undoes file-type changes (F57). The page returns to the tab it was opened from. A folder's menu item "Exclude from Muse" turns it off at once, with the toast "{folder} is hidden — Turn it on again in Settings › Library".
- Source: App:386-395, App:1169-1249, App:1695-1705, `src/library/library.ts`:195-204

**F57. File types per folder** — In Choose your folders, a folder holding two or more file types shows a chip per type; a type can be turned off for that folder only.
- Rules: a song's type is its file ending in capitals when that is 1 to 5 letters or digits ("MP3", "WAV"), otherwise "Other". The types turned off are saved per folder with the settings.
- Source: `src/library/library.ts`:231-236, App:374-385; field `hiddenFormats` prefs:117-118

**F58. Leave out** — Choose your folders › Leave out: four kinds of sound that are not music, left out by where the file sits.
- Options: WhatsApp, Telegram, Recordings, Ringtones; all off by default.
- Rules: a whole folder name anywhere in the file's path decides, in any letter case, so new folders an app makes later are covered too:
  - WhatsApp: a folder whose name starts with "whatsapp" or "com.whatsapp".
  - Telegram: a folder whose name starts with "telegram" or "org.telegram".
  - Recordings: a folder named exactly "recording(s)", "call recording(s)", "callrecording(s)", "call_rec", "sound_recorder" / "soundrecorder", "voice recorder" / "voicerecorder" or "sound recording(s)".
  - Ringtones: a folder named exactly "ringtones", "notifications" or "alarms".
  - A music folder such as "Live Recordings" stays, and so does a file merely named "whatsapp.mp3".
- Source: `src/library/leaveOut.ts`:1-36, `src/library/leaveOut.check.mjs`:1-37; field `leaveOut` prefs:72-73

**F59. Skip short audio** — Hides files shorter than a limit (voice notes, tones).
- Options: off by default; limit 15, 30 (default), 60 or 120 seconds.
- Rules: only files whose length is known and below the limit; a file of unknown length stays.
- Source: `src/library/leaveOut.ts`:28-36; fields `skipShortAudio`, `shortAudioSeconds` prefs:70-71, prefs:105-106, prefs:121

**F60. What counts as the library** — The counts and lists every page uses.
- Rules: *shown songs* = scanned songs minus Leave out, short audio and file types turned off. *Songs that can play* = shown songs that have a file and whose folder is on. *Song count* = shown songs whose folder is on. *Folders* = folders with at least one shown song and switched on, each with its count of shown songs; *"turned off"* = folders with shown songs that are switched off. A folder with nothing to show counts in neither.
- Source: App:377-385, App:410-413, App:502-507, App:521-531

**F61. Sorting songs** — Eleven ways to order the song list, each in two directions.
- Options: Title (the default, A to Z), Artist, Album, Album artist, Date added ("When the file arrived on this phone"), Date modified ("When the file itself last changed"), Year, Duration, Track number, File name, Folder ("Folder path, then file name"). Direction labels by kind — words: "A to Z / Z to A"; dates and year: "Newest first / Oldest first"; duration: "Shortest first / Longest first"; numbers: "Low to high / High to low"; counts: "Most first / Fewest first". A newly picked sort starts newest first for dates, most first for counts, otherwise A to Z or low to high.
- Rules: words are compared without capitals or accents (É with E), and numbers inside names by value ("Track 2" before "Track 10"). Scripts other than Latin are ordered by character code, not by language rules. Songs missing the value (no year, no artist…) always go last, in either direction. Equal values fall back to title, then path. A length of 0 (unknown) counts as a real value. The chosen sort and direction are saved (F145).
- Source: `src/library/sortTracks.ts`:1-170, `src/constants.ts`:44-69

**F62. Albums, artists, album artists, genres and years** — Songs grouped by one tag.
- Rules: albums with the same name by different artists stay apart: an album is "album name + album artist", or + artist when there is no album artist tag. Names run A to Z (same comparing as F61); albums of the same name are ordered by artist; years newest first. Songs missing the tag gather in one last group named "Unknown album", "Unknown artist", "Unknown album artist", "No genre" or "Unknown year", with no artist line. Inside an album, songs are in track-number order; songs without a number come last.
- Source: `src/library/browse.ts`:10-98

**F63. Sorting albums, artists and other groups** — By name, artist, year, date added or number of songs, in either direction.
- Rules: a group's year and date added are those of its newest song. Groups missing the value, and the untagged group, go last in either direction. Ties fall back to the name.
- Source: `src/library/browse.ts`:100-156

**F64. Folders as a list** — Phone folders listed like albums: the folder's name, and under it where the folder sits ("Music" for Music/Rock), because two folders can share a name.
- Source: `src/library/browse.ts`:241-258

**F65. A–Z index** — The letter strip beside long lists.
- Rules: a name's letter is its first character with the accent removed, in capitals; anything that is not A to Z (numbers, symbols, blanks, other scripts) goes under "#". Each letter jumps to the first row that has it.
- Source: `src/library/alphabet.ts`:1-22

**F66. Search across the library** — One search over songs, artists, albums, playlists, genres and folders, with a top result.
- States: empty text → no results.
- Rules: the typed text is put in lower case, accents removed, trimmed, and matched as one phrase. A name scores 4 when it is exactly the text, 3 when it starts with it, 2 when one of its words starts with it, 1 when it contains it, 0 otherwise. Songs: the best of title, artist × 0.8, album × 0.6, file name × 0.5; up to 50. Albums: the best of album name and its artist × 0.7. Artists, playlists, genres, folders: their name. Up to 8 each. The "unknown" groups are never results. Ties are in name order. *Top result* = the highest score among the best artist, album, playlist and song; on a tie, that order wins (an artist before one of their songs). Genres and folders are never the top result.
- Source: `src/library/search.ts`:11-39, :203-310

**F67. Filtering a list by words, "why it matched" and highlight** — The search field inside lists (Library, Add songs).
- Rules: the text is split into words and every word must be found in the song's searchable text: title, artist, album, album artist, file name without its ending, and the folder's own name (not the folder path and not the file ending, which would match nearly everything). Words of 1 or 2 letters must start a word ("ar" finds "Arthur", not "Heart"); longer ones may sit inside a word. The searchable text is built the first time a search needs it and kept until the library changes.
- When a word only matches something the row does not show, the row says why it is there: "Album artist: …", "File: …" or "Folder: …" (the first that fits, in that order). A row shows title, artist and album, or the folder name when the song has neither.
- Highlight: the matched parts of the text as written (with its accents and capitals) are marked; parts that touch or overlap are merged.
- Source: `src/library/search.ts`:41-201

**F68. Which cover a song shows** — One rule for every place a cover appears.
- Options: Settings › Appearance › Artwork: real covers (default) or Muse art everywhere; five Muse art designs; "Best cover in the file" (on by default).
- Rules: the song's own choice from Change cover wins: a picture saved in Muse, or "Muse art". Otherwise the picture inside the song's file: the biggest front cover when "Best cover in the file" is on, else the one Android picks. A song with no picture shows Muse art. With "Muse art everywhere" every cover is Muse art.
- Source: `src/library/covers.ts`:14-59; fields `artworkStyle`, `bestFileCover`, `artSet` prefs:92-96

**F69. Change cover: the pictures kept for a song** — A song can be given a picture from its own file, a photo from the phone, a cover found online (F70), Muse art, or its original cover back.
- States: an online download fails → the sheet is told (it shows its own message).
- Rules: every picture is copied into Muse under the song's id, with a new file name each time. Downloads and photos stay saved for the song after another cover is chosen, until removed in Change cover; a copy of the file's own picture is deleted when it is replaced. The saved pictures are listed newest first. Removing a saved picture that is in use puts the song back on its original cover. Each choice remembers which picture it was, so the sheet can mark it.
- Source: `src/library/covers.ts`:61-115, `src/library/playlists.ts`:174-197

**F70. Find a cover online** — Change cover searches Apple Music and Deezer (no account needed), and MusicBrainz's Cover Art Archive when those two have nothing that fits. Only the search words leave the phone; small previews show in the grid and only the chosen cover downloads, at the biggest size there is.
- States: all requests fail → "offline". No words → no results.
- Rules:
  - The search field starts with artist + album (or the title when there is no album), cleaned.
  - Cleaning: a leading track number with a separator ("01 - ", "1. ", "03_", "track 2 -") is dropped ("99 Problems" keeps its 99); underscores become spaces; removed: brackets holding official / lyrics / lyric video / audio / video / music video / HD / HQ / 4K / visualizer / explicit / clean (also mp3 / flac / "320 kbps" in square brackets), bare "320kbps", website names (.com .net .org .in .info .xyz .co .me .pk .bd), a file ending, and dashes or dots left at either end.
  - A title like "Coldplay - Yellow" on a song with no artist tag is read as artist and title.
  - Four requests at once, 10 results each, each given 10 seconds: Apple albums and Deezer albums with the words in the field; Apple songs and Deezer songs with "artist title" when the field still holds the song's own words, otherwise with the typed words.
  - Each result is scored against the song: 3 × how alike the artists are; + 2 × the best of (album name alike, single name alike × 0.8 with " - Single" / " - EP" removed, song title alike); + 1.5 × album alike when the song has an album tag; + 2 when the lengths are within 2 seconds, + 1 within 5, − 1 when more than 20 apart; − 2.5 for remakes (tribute, karaoke, piano, instrumental, lullaby, 8-bit, "made famous", "in the style of", cover version, covers, cello, guitar version, acoustic version, ringtone, workout, backing track) unless the song itself is one.
  - "Alike": 1 for the same name, 0.8 when one name holds the other, else the share of words in common; compared in lower case without accents, "(feat. …)", "the", "a" or punctuation.
  - One tile per album: the best-scoring copy is kept (Apple's on a tie, its covers are bigger). At most 12 results, best first.
  - If the best result scores under 4 (or there is none) and the phone is online, MusicBrainz is asked for recordings by title and artist (needs an artist): up to 5 recordings × 3 releases; the first 6 are checked for a front cover; then everything is ranked again.
  - Typed words with no song behind them are ranked as if they were a title.
  - Sizes: Apple preview 300 px, full "3000 px" (the original when smaller); Deezer preview medium, full 1800 px at top quality; Cover Art Archive preview 250 px, full original.
- Source: `src/library/coverSearch.ts`:1-374

**F71. A chosen cover is also put into the song's own file** — So other players and phones show it too. Muse does it by itself, a little later.
- States: the song is playing or sits right beside the playing song → Muse waits until the player has let go of the file. Muse has no "All files access" → Android asks once per song, right after the cover was picked; without a yes, the file is left alone (the cover still shows in Muse). Writing fails → the file stays as it was and it is tried again when another cover is picked for that song.
- Rules: only downloads and photos go into the file; Muse art and pictures the file already has do not. Muse waits 3 quiet seconds after any change, then handles one song at a time. Choosing another cover, or going back to the original, takes Muse's earlier picture out of the file again (it remembers which one it put in). When the original is brought back that way, the song's own choice is cleared. After a write the song's cover pictures in the app are made fresh.
- Source: `src/library/coverFiles.ts`:1-124, App:516, PC:666-668

**F72. Cover colour** — The main colour of the cover a song shows, for the dynamic accent (F135) and the player's colour wash.
- Rules: read from the song's own picture, else from the best picture in the file (when that setting is on), else from Android's art. Kept in memory for up to 64 song-and-cover pairs.
- Source: `src/library/covers.ts`:117-162

**F73. The library is made ready ahead** — After a scan Muse makes every song's list cover, and then every song's seek-bar shape, in the background, so none is missing when it scrolls by.
- Options: seek-bar shapes are made only when the current player skin uses the waveform seek bar.
- States: fewer than 30 to make → done without a word. 30 or more → a line under Library's title says what is being made ("covers" or "seek bars") and how many of how many, updated every 5 songs; at the end a toast "Your library is ready — Every cover and seek bar is made" (or "Every cover is made").
- Rules: one at a time, only while the screen is left alone. What was made before is skipped. Starts from the first scan on (setup still open); at later starts only once the hidden pages are built. Restarts when the song list or the seek-bar choice changes.
- Source: `src/library/getReady.ts`:1-62, App:508-515

**F74. Lyrics from the song's file** — Lyrics saved inside a song are shown plain or, when time-stamped, followed along.
- Rules: a line with one or more time stamps like "[01:23.45]" (minutes up to 3 digits, seconds, optional fraction after "." or ":") is a timed line; several stamps on one line give one timed line each. If any line has a stamp the lyrics are "synced": only stamped lines are kept, sorted by time. Header lines such as "[ar:Artist]" or "[length:3:20]" are dropped. Otherwise the lyrics are plain: each line trimmed, single blank lines between verses kept, runs of blank lines and blank lines at the end dropped. The line "playing now" is the last one whose time has come; before the first line there is none.
- Source: `src/library/lyrics.ts`:1-68

**F75. Audio details of a file** — The format badges in the player and the full line in Song info.
- Rules: format name from the codec, else the container, else the file ending (MP3, FLAC, AAC, M4A, ALAC, Opus, Vorbis, OGG, WAV, AMR, AIFF, APE, WavPack, DSD). "Lossless" for FLAC, ALAC, WAV, AIFF, APE, WavPack, DSD; "Hi-Res" when lossless and more than 16-bit or more than 48 kHz. DSD is named by its rate ("DSD64", "DSD128"…) and is always Hi-Res. Then: bit depth (lossless only), sample rate in kHz, bitrate in kbps (in the badge row for lossy files only; always in Song info), "Mono" or "N ch" when not stereo. Song info also says "Stereo". Unknown parts are left out. Parts are joined with " · ".
- Source: `src/utils/format.ts`:93-188

**F76. Delete songs from the phone** — From a song's menu, the player or a selection.
- States: only sample songs picked → notice "This is a sample song built into Muse, so it cannot be deleted." Android 10 or older → "Deleting songs needs Android 11 or newer." The person says no in Android's own dialog → nothing happens. Deleting fails → `Could not delete "<title>". It is still on your phone.` or "Could not delete those N songs. They are still on your phone."
- Rules: Muse asks first in its own sheet ("DELETE FROM PHONE" — `Delete "<title>"?` or "Delete N songs?" — buttons "Delete" / "Keep"). The message says where the files go: to the phone's trash, which Android empties after 30 days; or, for files that cannot be trashed (from picked folders), "deleted for good"; or a mix of both with the count. After deleting: the songs leave the queue (F36), every playlist, the library and its saved copy, and their folders' counts drop (an emptied folder disappears). Plays stay in the history, so stats do not change. More than one song deleted → toast "Moved N songs to the trash".
- Source: App:894-972, App:1687-1693, `src/library/library.ts`:73-104, `src/library/playlists.ts`:137-154

**F77. Cache size and Clear cache** — Settings shows how much space Muse's cache takes and can empty it.
- Rules: the cache holds covers made from songs, seek-bar shapes, the last update's download and what the libraries keep; all of it is made again when needed. Pictures people picked are stored elsewhere and are never cleared this way. Clearing goes on past anything that will not delete and reports the failure at the end; covers held in memory are dropped too.
- Source: `src/library/appCache.ts`:1-31

**F78. Demo songs (test builds only)** — Fifteen built-in test songs in a "Demo" folder, with made-up tags, covers, colours and seek-bar shapes. They exist only in the Expo Go test app and the web preview; the released app never contains them. Nothing to carry over.
- Source: `src/library/demoTracks.ts`:1-158, App:160-169, App:371-372, App:798-801

### 1.4 Playlists, favorites and other lists

**F79. Playlists: make, rename, delete** — Playlists are Muse's own lists, kept on the phone.
- Rules: a new playlist is empty, takes the typed name with spaces trimmed from both ends, and goes to the top of the saved list. Renaming trims the same way. Deleting a playlist also deletes the photo chosen for it.
- Source: `src/library/playlists.ts`:6-59, :93-101

**F80. Songs in a playlist** — Add, remove and reorder.
- States: a song whose file is gone stays in the saved playlist but the page leaves it out; it shows again if the file comes back.
- Rules: added songs go to the end; a song already in the playlist is skipped (a song appears once). Removing a song that was the playlist's cover puts the cover back to automatic. A song is moved to the place where another song sits (worked out by song, not by row number, because hidden rows shift the numbers). Songs deleted from the phone leave every playlist in one save.
- Source: `src/library/playlists.ts`:103-154

**F81. Playlist cover** — A photo from the phone, the cover of one of its songs, or automatic.
- Rules: a picked photo is copied into Muse's own storage (the picker's copy can vanish) and the photo it replaces is deleted. Choosing a song's cover, or automatic, removes the photo.
- Source: `src/library/playlists.ts`:156-197

**F82. Playlists shown big on Collections** — Three playlists show big; the rest sit behind "See all".
- Rules: a playlist can be picked to show big. Picks come first (oldest pick first), then the others in the page's order, three in all. Picking a fourth moves the oldest pick back behind "See all"; its name is handed back so the page can say so.
- Source: `src/library/playlists.ts`:20-21, :61-91

**F83. Favorites** — The heart on a song.
- Rules: a tap adds or removes the song. The list is kept in the order songs were hearted. A heart tapped while the saved list is still loading is replayed on top of it, never over it. The same list feeds the heart buttons, the notification's ♥ (F40), the Favorites smart list (F85) and the Favorites mix (F86).
- Source: `src/library/favorites.ts`:1-44

**F84. Star ratings** — One to five stars per song.
- Rules: tapping the star a song already has clears its rating. Unrated songs are not stored. Only whole stars from 1 to 5 are accepted.
- Source: `src/library/ratings.ts`:1-34 (tap rule in `src/components/StarRating.tsx`:28)

**F85. Smart lists** — Seven lists that fill themselves.
- Rules:
  - *Favorites*: hearted songs, in library order.
  - *Most played*: by number of plays, most first; top 100; each row shows its plays.
  - *Top rated*: songs with 4 or 5 stars, 5 first; rows show the stars.
  - *Low rated*: songs with 1 or 2 stars, 1 first.
  - *Recently added*: songs with a known date added, newest first; top 100.
  - *Recently played*: newest play first, each song once; top 100; rows show when.
  - *Longest*: by length, longest first; top 100.
- Source: `src/library/browse.ts`:158-239

**F86. Home mixes** — Six ready-made queues built from the library, favorites and plays.
- States: Shuffle all and Favorites show from 1 song; the other four need at least 3 songs, or they are hidden.
- Rules:
  - *Shuffle all*: every song that can play, in random order.
  - *Favorites*: hearted songs, in library order.
  - *Heavy rotation*: the 25 songs played most in the last 30 days, most first.
  - *Recently added*: the 30 newest songs by date added.
  - *Rediscover*: songs played before but not in the last 30 days, most played ever first; up to 30.
  - *Never played*: every song with no play in the history, in random order.
  - Each says "N songs" under its name ("1 song" for one).
- Source: `src/history/mixes.ts`:58-131

**F87. Mix covers** — A mix shows up to four song covers, or a photo of the person's own.
- Rules: automatic covers are chosen so mixes on screen look different: the smallest mix chooses first; each takes one song per album from albums no earlier mix took, and reuses an album (the least used) only when it runs out. A song with no album tag counts as its own album. A photo picked for a mix is copied into Muse; replacing or clearing it deletes the old file and goes back to the automatic covers.
- Source: `src/history/mixes.ts`:21-56, `src/library/mixCovers.ts`:1-33

**F88. Each list remembers its sort** — Library's Albums, Artists and Folders tabs and the Collections lists each keep their own sort and direction across restarts.
- Rules: one saved entry per list. A saved sort the list no longer offers is ignored by that list.
- Source: `src/library/listSorts.ts`:1-31

### 1.5 History and statistics

**F89. A play is written down** — Every listen goes into the listening history, also while Muse's screen is closed.
- Rules: a new listen starts when a song starts playing: a tapped song, a skip, a song that follows by itself, the first Play of a restored song, or a song played again from its end. Pausing and resuming is still the same listen. A song looping on Repeat one stays one listen however often it loops; a one-song queue on Repeat all counts every round. There is no minimum time: the play is written the moment the song starts, with 0 seconds heard, and the time is filled in later (F90). A song that another tap already moved past in the same instant is not written. Kept per play: the song's id, title, artist, folder name, start time, album, genre, the song's length and the seconds heard. Newest first; at most 5,000 plays, the oldest fall off.
- Source: `src/history/listens.ts`:115-199, PC:1785-1794, `src/types.ts`:49-62, `src/constants.ts`:40

**F90. Time heard** — How long each play was really listened to.
- States: plays saved by old versions have no measured time: they count as the song's full length, and stats know what share of the total is such a guess.
- Rules: only steady playing counts. Each report from the player adds the seconds the position moved, if music is playing, the position moved forward, and the move is within 1.5 seconds of the real time since the last report. Jumps (a seek, a song change) are left out. The total is written to the play when the music pauses, when the next listen starts (the finished one gets its full time, not just the first seconds), and when Muse leaves the screen. It is rounded to whole seconds and only ever grows.
- Saving: while Muse is on screen the history is written at most every 3 seconds (a run of quick skips is saved once); in the background it is written at once.
- Source: PC:1299-1315, PC:285-289, `src/history/listens.ts`:11-91, :186-198, `src/history/stats.ts`:85-92, :469-487

**F91. Pause history** — Settings › Listening › Pause history: nothing is added to the history (so stats, play counts, the goal, the recap and the mixes stand still).
- Options: off by default. "Reset settings" leaves it as it is (it is a privacy choice).
- Rules: while on, a play's time is not added to the play before it. Turning it off in the middle of a song writes that song down from then.
- Source: `src/history/listens.ts`:127-178; field `historyPaused` prefs:114-115, prefs:282-285

**F92. Clear listening history** — Settings › Listening › Clear listening history empties the history for good.
- Source: `src/history/listens.ts`:93-98, App:1916

**F93. How the history is kept safe** — The history is a file of its own.
- States: the file is damaged → it is set aside under another name (not deleted) and the history starts empty, so new plays can still be saved. One damaged play inside a good file is dropped; the rest is kept. The file cannot be read at all → "Could not load your listening history." and nothing is written that session, so what is there is not overwritten. Saving fails → "Could not save your listening history."
- Rules: each save writes a temporary file and swaps it in, so a crash never leaves half a file. Saves run one after another in order. Plays made while the file was still loading stay on top of the loaded ones. A history kept by old versions in the settings storage is read once and moved to the file at the first save.
- Source: `src/history/history.ts`:1-145, `src/history/listens.ts`:14-23, :46-60, :100-113

**F94. Folders that are turned off stay out of the numbers** — Plays of songs in a folder switched off (F56) are left out of Home, Stats, play counts, recents and the widgets. Plays of songs that are no longer in the library stay in.
- Source: `src/history/stats.ts`:489-500, App:485-488

**F95. Stats for a period** — The numbers behind Home and the Stats page.
- Options: periods — *This week* (the calendar week from the chosen first day: Saturday by default, or Sunday or Monday), *Last 7 days* (today and the 6 before), *Last 30 days*, *All time* (from the day of the oldest saved play).
- Rules: plays; time listened (F90); the share of that time that is a guess; different songs; different artists; days with at least one play; days in the period. *Compared with before* (not for All time): plays and time of the period before — for This week, the same number of days of the week before (a half-finished week is never set against a whole one); for 7 and 30 days, the 7 or 30 days before. *Chart*: one bar per day — This week always shows all seven days, the ones to come empty — or one bar per week for All time (those weeks start on Monday). Bar labels: "Mon", "Tue"… for This week and Last 7 days; "3 Nov" style for Last 30 days and All time. Month names used: Jan, Feb, Mar, Apr, May, Jun, Jul, Aug, Sept, Oct, Nov, Dec.
- Source: `src/history/stats.ts`:1-287

**F96. Top songs, artists, albums, folders and genres** — Ranked lists for the period.
- Rules: ordered by plays, then by time listened. Top 10 songs, 8 artists, 10 albums, 6 folders, 8 genres. Only things still in the library are listed (a deleted song still counts in the totals). The artist and folder are the names saved with the play; album and genre come from the play, or from the library when the play has none. Each entry carries a song that still exists, for its cover. "Genre plays" = plays of songs that have a genre.
- Source: `src/history/stats.ts`:117-141, :208-283

**F97. Skips** — A play counts as a skip when it was heard for less than 30 seconds, or less than 80% of the song when that is shorter.
- Rules: only plays with measured time are judged. Stats give how many were measured and how many of those were skipped.
- Source: `src/history/stats.ts`:15-16, :94-100, :227-232

**F98. First listens** — How many plays in the period were the first saved play ever of their song.
- Source: `src/history/stats.ts`:170-177, :233-235

**F99. Listening sessions** — Runs of listening without a long break.
- Rules: a new session starts when a song starts more than 10 minutes after the listening before it ended (its start plus the time heard). Given: number of sessions, the longest (with its start and end), and the average length.
- Source: `src/history/stats.ts`:17-18, :289-322

**F100. Hours of the day and days of the week** — When the listening happens.
- Rules: time listened per hour of the day (by when the play started) and per weekday (Monday first). The peak is the biggest value (none when all are zero). The busiest stretch is the 4 hours in a row, wrapping past midnight, that hold the most listening, with its share of the day in whole percent.
- Source: `src/history/stats.ts`:206-207, :237-238, :518-545

**F101. Streaks** — Days in a row with at least one play.
- Rules: a day without plays breaks the streak, except today: until something is played today the streak still stands as of yesterday. Also given: the best run ever in the saved history, the best run before the current one (for "New best"), whether something was played today, and which of the last seven days had a play.
- Source: `src/history/stats.ts`:324-327, :389-429

**F102. Daily listening goal** — Minutes to listen per day.
- Options: none (default), 15, 30, 45, 60, 90 or 120 minutes.
- States: saved goal unreadable → no goal. Saving fails → notice "Could not save your daily goal. It will reset next time."
- Rules: today's time against the goal; the days on which the goal was met (time that day at least the goal); and a streak of goal days, by the same rules as F101.
- Source: `src/constants.ts`:17-19, `src/history/stats.ts`:371-387, App:478-479, App:555-572

**F103. This week, day by day** — Seven days from the chosen first day.
- Rules: each day's time (days still to come are empty), the same day last week behind it, this week's total so far, and last week's total for the same days.
- Source: `src/history/stats.ts`:339-369

**F104. Listening calendar** — Time per day for the last N weeks, as columns of days from Monday to Sunday; days still to come are empty.
- Source: `src/history/stats.ts`:431-457

**F105. How much of the library has been played** — Songs with at least one play, out of all songs.
- Source: `src/history/stats.ts`:459-467

**F106. Recently played and play counts** — The newest plays, each song once, without songs that left the library.
- Rules: pages ask for as many as they show. The full player's Up Next gets up to 31 recent songs. A song's play count is the number of its plays in the history (folders turned off left out).
- Source: `src/history/stats.ts`:502-516, App:489-501, App:1643-1651

**F107. "Today" turns at midnight** — Numbers about today start again one second after midnight, and are checked again whenever Muse comes back to the screen.
- Source: `src/history/useToday.ts`:1-29

**F108. Words for times, counts and sizes** — One way of writing them everywhere.
- Rules: song length "4:05", from an hour up "1:02:05". Sleep-timer countdown always "mm:ss". Time ago: "Just now" (under a minute), "N min ago", "N hr ago", "Yesterday", "N days ago" (under a week), then a short date like "3 Nov". Listening time: "0m", "Under 1m", "45m", "2h", "2h 14m". Hour: "9 PM", "12 AM". Change from before: a whole percent, or nothing when there was nothing before. Sizes: "840 KB", "9.4 MB", "12 MB", "1.2 GB". "1 play" / "12 plays", "1 song" / "1,234 songs". A short date "12 Mar 2024" in the phone's language.
- Source: `src/utils/format.ts`:1-91, `src/library/sortTracks.ts`:61-71

**F109. Home's greeting** — By the hour: before 5 → "Up late, {name}?"; before 12 → "Good morning"; before 17 → "Good afternoon"; later → "Good evening". The listening name follows after a comma when one is set.
- Source: `src/utils/greeting.ts`:1-11

### 1.6 Equalizer

**F110. Equalizer on or off** — One switch. Off means the music plays as recorded: the effect is taken out of the sound path altogether, not just set flat.
- Options: off by default.
- States: off → the Equalizer row says "Off. Your music plays as recorded."; on → it shows the preset's name or "Custom".
- Rules: changing a band, the bass boost or the preset turns the equalizer on (you want to hear what you change).
- Source: `src/equalizer/equalizerStore.ts`:8-26, :120-148, `src/equalizer/sound.ts`:67-75

**F111. Ten bands** — Sliders at 31, 62, 125, 250, 500 Hz and 1, 2, 4, 8, 16 kHz, each from −12 to +12 dB.
- Rules: a drag moves in steps of 0.5 dB. Moving any band makes the sound "Custom". Each band covers the sound up to the midpoint to its neighbour (band edges at 44, 88, 177, 354, 707, 1414, 2828, 5657 and 11314 Hz); the top band reaches 24 kHz so nothing is left out. Labels under the sliders: "31", "62", "125", "250", "500", "1k", "2k", "4k", "8k", "16k". "Reset" puts every band at 0 and names the sound "Flat" (the bass boost stays).
- Source: `src/equalizer/sound.ts`:17-21, :63-65, :88-91, `src/equalizer/ui/Sliders.tsx`:207-229 (Reset: `src/screens/EqualizerTab.tsx`:107-113)

**F112. Presets** — Twenty ready-made sounds. Gains per band, in dB, in the order of F111:

| Preset | 31 | 62 | 125 | 250 | 500 | 1k | 2k | 4k | 8k | 16k |
|---|---|---|---|---|---|---|---|---|---|---|
| Flat | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Bass Booster | 6 | 5 | 4 | 2 | 0 | 0 | 0 | 0 | 0 | 0 |
| Bass Reducer | −6 | −5 | −4 | −2 | 0 | 0 | 0 | 0 | 0 | 0 |
| Treble Booster | 0 | 0 | 0 | 0 | 0 | 1 | 2 | 4 | 5 | 6 |
| Treble Reducer | 0 | 0 | 0 | 0 | 0 | −1 | −2 | −4 | −5 | −6 |
| Vocal Booster | −2 | −3 | −3 | 1 | 3 | 4 | 4 | 3 | 1 | 0 |
| Spoken Word | −4 | −3 | −1 | 1 | 3 | 4 | 4 | 3 | 1 | −1 |
| Loudness | 6 | 4 | 0 | 0 | −2 | 0 | −1 | −4 | 4 | 1 |
| Acoustic | 4 | 4 | 3 | 1 | 2 | 2 | 3 | 3 | 3 | 2 |
| Classical | 4 | 3 | 3 | 2 | −1 | −1 | 0 | 2 | 3 | 4 |
| Dance | 4 | 5 | 2 | 0 | −2 | 2 | 1 | 0 | 4 | 4 |
| Deep | 5 | 4 | 2 | 1 | 2 | 1 | −1 | −2 | −3 | −4 |
| Electronic | 4 | 4 | 1 | 0 | −2 | 2 | 1 | 1 | 4 | 5 |
| Hip-Hop | 5 | 4 | 1 | 3 | −1 | −1 | 1 | −1 | 2 | 3 |
| Jazz | 4 | 3 | 1 | 2 | −2 | −2 | 0 | 1 | 3 | 4 |
| Piano | 2 | 1 | 0 | 2 | 3 | 1 | 3 | 4 | 3 | 3 |
| Pop | −1 | 1 | 2 | 4 | 4 | 2 | 0 | −1 | −1 | −1 |
| R&B | 3 | 7 | 6 | 1 | −2 | −1 | 2 | 3 | 3 | 4 |
| Rock | 5 | 4 | 3 | 1 | −1 | −1 | 1 | 3 | 4 | 5 |
| Small Speakers | −4 | −1 | 3 | 3 | 2 | 1 | 0 | 0 | 1 | 0 |

- Rules: picking a preset sets the ten bands, keeps the bass boost, and turns the equalizer on. The preset whose name the sound carries has a tick in the list.
- Source: `src/equalizer/sound.ts`:23-45, :77-79, `src/equalizer/ui/EqualizerSheets.tsx`:10-39

**F113. Bass boost** — One slider from 0 ("Off") to 10 dB, in steps set by the page, added to the low end.
- Rules: the boost goes in full to the 31 and 62 Hz bands, 60% to 125 Hz, 25% to 250 Hz, and nothing above. Changing it keeps the preset's name (it does not make the sound "Custom").
- Source: `src/equalizer/sound.ts`:18-21, :53-56 (slider: `src/screens/EqualizerTab.tsx`:137-143)

**F114. No crackle on loud parts** — Boosting never pushes the sound past full level.
- Rules: the biggest boost in the sound (bands and bass boost together) is taken off every band, so the loudest band sits at 0 dB and the others below it. A sound with only cuts is left as it is. Values go to the sound engine rounded to 0.01 dB.
- Source: `src/equalizer/sound.ts`:58-75

**F115. The equalizer's name on other pages** — "Rock" (the preset), "Custom" (bands changed by hand) or "Off", shown on the rows that open the Equalizer in Settings and in the full player.
- Source: `src/equalizer/equalizerStore.ts`:64-72, App:367-368

**F116. Steps aside for bit-perfect** — While sound is really going out bit-perfect (F34) the equalizer has no effect; it comes back by itself when bit-perfect ends. The saved sound and switch are untouched.
- Source: `src/equalizer/equalizerStore.ts`:51, :91-92

**F117. Heard at once, saved when let go** — A slider drag is heard and drawn at every step, and saved once when the finger lifts.
- Rules: the sound engine takes one change at a time; during a drag the changes in between are dropped and the latest is applied. The effect is connected once, when the player is made, and the saved sound is applied as soon as it is loaded. Saves from the older, bigger equalizer still load: their ten band values carry over, the rest is dropped. Values outside the allowed range are pulled back into it; an unreadable save gives Flat, off.
- Source: `src/equalizer/equalizerStore.ts`:28-49, :77-109, :120-137, `src/equalizer/sound.ts`:93-111

**F118. How the sliders feel** — Sliders move by how far the finger travels, not to where it lands, so a touch never makes the sound jump.
- Rules: the flat slider (bass boost) starts after 4 px sideways and gives up after 12 px up or down, so the page can still scroll; while it is dragged, swiping between tabs is held off. A band slider starts after 4 px up or down and gives up after 10 px sideways. Each band shows its value above ("0", "+3", "−1.5") and its frequency below. For screen readers: the flat slider is announced by its title and value and moves a twentieth of its range per step, with a tick of haptics; a band is "31 hertz band" / "1 kilohertz band" with "+3 decibels" and moves 1 dB per step.
- Source: `src/equalizer/ui/Sliders.tsx`:11-168, :207-317

**F119. Presets sheet** — A tall sheet headed "EQUALIZER" / "Presets" lists the twenty presets; a tap applies one (with a tick of haptics) and closes the sheet.
- Source: `src/equalizer/ui/EqualizerSheets.tsx`:10-39

### 1.7 Backup and restore

**F120. Back up Muse** — Settings › App & data › Backup puts everything Muse has saved into one file in a folder the person picks (Downloads, Drive…).
- States: before saving, a sheet says what goes in: "N playlists, N favorites, N ratings, N plays, N photos and your settings go into one file. Next, pick where to save it." Folder picker closed → nothing happens. Saved → "Backup saved" with the file's name. Failed → "Could not save the backup" / "Try a different folder", or "Could not make the backup".
- Rules: the file is named "Muse backup YYYY-MM-DD.json" (the date in UTC). In it: every saved setting and list (settings, look, playlists, favorites, ratings, per-song covers, speeds and "continue" spots, equalizer, folder choices, list sorts, goal, profile, and the rest of section 2 marked "yes"), the whole listening history, the photos picked for song covers, mix covers, playlist covers and the profile, and each song's path so songs can be found again on another phone. Not in it: the music files, the saved copy of the library, the queue and position. Photos are written one at a time, so many large photos never sit in memory together. The time of the last backup is remembered.
- Source: `src/settings/backup.ts`:22-29, :64-65, :94-159 (page flow and texts: `src/screens/SettingsTab.tsx`:1376-1405); full file format in section 2.1

**F121. Restore a backup** — Pick a backup file; Muse shows what is in it and asks before replacing.
- States: not a Muse backup (or unreadable) → "That file is not a Muse backup." under "Could not open that file". The question: "Restore this backup?" — "Made {how long ago}: N playlists, N favorites, N ratings, N plays, N photos. This replaces everything Muse has saved on this phone now. Your music files are not touched. Muse closes when it is done; open it again to see everything." Buttons "Replace everything" and cancel. Failure → "Could not restore the backup".
- Rules, in order: (1) playback is paused; (2) photos are written first, so a failure there leaves the saved settings as they were; only files for the four photo folders are accepted, and an existing file of the same name is replaced; (3) the saved settings and lists are written, with photo paths pointed at this phone's app folder and song ids changed to this phone's (F122); (4) saved items that the backup does not have are removed (the library copy, queue and position are left alone); (5) the listening history is replaced when the backup has one — a backup without history keeps this phone's; (6) Muse closes, because the open pages still hold the old values and would save them back. Backups of both file versions (1 and 2) restore.
- Source: `src/settings/backup.ts`:161-311 (page flow and texts: `src/screens/SettingsTab.tsx`:1406-1444)

**F122. Finding the same songs on another phone** — Playlists, favorites, ratings, covers and history point at songs by Android's own number for each song, which differs from phone to phone.
- Rules: the backup keeps each song's path below its storage (the part after `/storage/emulated/0/` or after an SD card's `/storage/XXXX-XXXX/`). On restore, a song with the same path here takes over everything saved for the old number. A song from the backup that is not on this phone: if its old number belongs to a different song here, it is marked "gone" so that song never inherits its hearts and plays; otherwise it is left as it is (the song may only be filtered out here, and comes back with its data when it shows again). Backups of version 1 without paths restore with the numbers unchanged.
- Source: `src/settings/backupFormat.ts`:6-59, `src/settings/backup.ts`:293-300

**F123. How much Muse has saved** — Settings › App & data › Storage shows the size of the photos people picked and of the listening history; before a backup, the counts of what it would hold.
- Source: `src/settings/backup.ts`:125-134, `src/history/history.ts` (history size)

### 1.8 App start and shell

**F124. Starting up** — Android's own start picture (page colour and the Muse bars) stays until Muse knows what comes next, then flows into Home, the Welcome page, or Muse's own launch screen.
- States: a returning user's saved library loads fast → the app shows directly. Still loading after 0.5 s → the launch screen's bars start to pulse, and then stay at least 0.7 s so they never just blink. First run → Welcome at once. After "Try again" on the error page the bars pulse at once.
- Rules: the launch screen stays up until the listening history is loaded (so Home opens whole) and, when Muse opens on Library, until its list has been placed at the playing song — but never longer than 2.5 s for those. Android's start picture fades over 200 ms. Home's entrance animation waits for the launch screen to go. The saved look is read before the saved library, so Muse never first shows in the wrong colours.
- Source: `index.ts`:7-10, App:252-256, App:274-318, App:811-823, App:2175-2176

**F125. Which page opens** — Settings › "Open on launch".
- Options: the last page used (default), Home, Library or Collections.
- Rules: Muse opens on Home when the folder choices were never saved or cannot be read (and then the folder page comes first). "Last page" is the tab saved with the library view (F145); that can be Settings or the Equalizer page too, and Back from an Equalizer opened this way goes to Settings. Only the tab is remembered, not the sub-page that was open in it. After setup and after "find music" Muse opens on Home.
- Source: App:772-782, App:1038-1040, App:1144-1146, App:476, `src/library/library.ts`:206-229; field `startTab` prefs:9, prefs:135, prefs:169-182

**F126. Setup and message pages** — What shows when Muse is not on its normal pages.
- States:
  - *Starting* — the launch screen (F124).
  - *Setup* — first run; "Set up Muse again" from Settings (choices and tour only, nothing about folders is saved again); or a preview of it. A first setup scans in the background from the moment access is allowed, so the folders step has real counts; turning on "Find them automatically" there scans again. Finishing saves the folder choices (all on unless changed), restores the queue, and opens Home; it waits for the scan if that is still running.
  - *Choose your folders* (F56) — after setup when folder choices are missing, or from Settings. Cancel puts back the saved choices and the file types as they were when the page opened, and returns to the tab it was opened from.
  - *Access denied* (F55).
  - *"ANDROID ONLY"* — "Music is not available here yet." / "Muse can find music on Android phones for now." / button "Back" (to setup). Shown on anything that is not Android.
  - *"TRY AGAIN"* — "We could not find your music." / "Please try again. {what went wrong}" / button "Try again". Shown when the library could not be loaded or the folder choices could not be saved. With a saved library "Try again" loads it again behind the launch screen; without one it goes to setup.
- Rules: these pages fade in over 180 ms and have a Back button at the top, except the launch screen and Choose your folders (which has its own bar). A problem with one saved item never resets the rest: unreadable folder choices only mean being asked again.
- Source: App:254-264, App:996-1156, App:1226-1249, App:1338-1351, App:1948-2035

**F127. Tabs that stay alive** — Home, Library, Collections and Settings are four tabs in the bar; the Equalizer is a fifth page without a tab.
- Rules: only the opened tab is built at start. The others are then built out of sight, one at a time, so a first visit shows at once: the first after 1.7 s when Muse opened on Home (its entrance is playing), otherwise 0.4 s apart, and never within 1.5 s of the last touch or scroll. Tabs stay built when another is shown, so each keeps its scroll place, search text and open sub-page. Tapping a tab slides its page in 28 points from the side of that tab; tapping Collections or Settings while already there goes back to its first page. A tab tap closes Stats and Search. Every page change brings the full tab bar back if it was folded. Pages under the open full player are hidden from screen readers.
- Source: App:197-205, App:265-273, App:319-334, App:1368-1385, App:1504-1528, App:1758-1927, `src/utils/useBuiltInSteps.ts`:8-29

**F128. Swiping between tabs** — A sideways drag moves between Home, Library, Collections and Settings; on a sub-page (Stats, the Equalizer, a page inside Collections or Settings) a swipe to the right goes back instead.
- States: off while Search or the full player is open, and while a slider or chart is being dragged sideways. Past the first or last tab the page resists and springs back.
- Rules: the drag starts after 24 px sideways and gives up after 14 px up or down. The page follows the finger and fades toward 40%. Let go past 30% of the screen's width — counting where a flick would carry it — and the next page slides in (170 ms); otherwise it springs back. If no page change follows within 0.3 s, the page slides back by itself. A landed swipe gives a tick of haptics.
- Source: App:1460-1572, App:214-215

**F129. Back** — Android's Back button and gesture, and the on-page Back buttons, step back one layer at a time.
- Rules, in order: the full player closes into the mini player → Search closes → a page inside Collections goes back one page → a Settings category goes back to the Settings list → the Equalizer goes back to where it was opened from (the full player opens again, or Settings) → Stats closes and any other tab goes to Home → on Home, Back leaves Muse. Parts that handle Back themselves (Library's selection, the player's Lyrics and Up Next) are asked first. On Choose your folders, Back cancels the changes (or returns to setup when nothing was saved yet). On the access-denied and Android-only pages Back returns to the app, or to setup when no folders were saved; on the error page, to Choose your folders or setup. During a scan Back does nothing, except on the first-run pages where it may leave Muse.
- Source: App:1251-1258, App:1288-1366, App:1398-1419

**F130. Search lies over the pages** — Search opens over the current page and the dock turns into its field; closing it lands where you were.
- Rules: the typed text is kept between openings. Library's own "search everywhere" opens it with the text already typed there. Opening a result (an artist, album, playlist…) closes Search and shows that page in Collections. Search fades in and out over 180 ms. While searching, the dock rides up onto the keyboard (200 ms).
- Source: App:266-273, App:335, App:341-347, App:1387-1396, App:1455-1458, App:1929-1946

**F131. The full player over the app** — The full player is a sheet over the tabs; it stays ready when closed, so opening is instant.
- States: closed → it rests and catches up with song changes after the list and mini player have drawn; open → it follows live. No song → it closes and is gone.
- Rules: tapping the song that is already playing in a list opens the full player. Opening an album or artist from the player closes it and shows that page in Collections (on top of any pages open there); Back from that page returns to the tab you were on with the player open again. The Equalizer opened from the player does the same. While the player opens, the app behind shrinks to 94% (a little less behind other bottom sheets) — not when the phone asks for reduced motion. The player's Up Next gets the recently played songs only while it is open. Toasts show above the dock, or under the player's header while it is open.
- Source: App:437-470, App:825-833, App:1574-1622, App:1637-1686, App:2112-2142, App:2204-2236

**F132. The dock** — Mini player and tab bar float over the bottom of every app page.
- Options: Settings › mini player "Floating" or "Joined" (one card with the tab bar; the choice new installs start with). The solid glass style docks everything flush to the bottom edge instead.
- Rules: the mini player shows only while there is a song. Joined does not apply while searching or with the solid style. The dock's height is measured so every page can scroll its last row clear of it. The dock is hidden once the opening full player covers it, and while Library is in selection mode.
- Source: App:336-347, App:424-425, App:726-727, App:1618-1636, App:2039-2110

**F133. Notice strip** — A small message above the dock for problems that do not stop the app, with a "Dismiss message" ✕.
- States and texts: "Could not check for new music. Your saved songs are still here."; "Could not save your daily goal. It will reset next time."; the delete messages of F76; "This is a sample song built into Muse, so it cannot be deleted."
- Rules: one message at a time (a new one replaces the old); it stays until dismissed or until the next manual refresh starts. Read out politely by screen readers. Slides in 220 ms, out 180 ms.
- Source: App:397-398, App:220-221, App:2053-2071

**F134. Appearance: System, Light or Dark** — Follows the phone until a choice is saved; System keeps following it.
- Rules: the phone's light/dark setting is read again each time Muse comes back to the screen (a change made while only the music was running would be missed). The choice is also handed to Android so system-drawn parts match. Old saved looks are understood: "amoled", "muse", "ocean", "sunset" and "rose" become Dark ("amoled" also turns AMOLED on; "ocean" and "sunset" also give their accent colour when no accent was saved). The status bar and navigation buttons are drawn dark on a light look and light on a dark one. Save or load failures show as a line on the Appearance settings: "Could not load the saved appearance." / "Could not save the appearance."
- Source: `App.tsx`:22-47, :67-107, :123-132, App:1745-1756

**F135. Accent colour and dynamic accent** — One accent colour for the whole app; Muse Lime until another is picked.
- Options: "Dynamic accent" (off by default): the accent follows the playing song's cover.
- Rules: with dynamic accent on, the accent is the closest Muse colour to the cover's colour. It keeps the last cover's colour while the next is being read, so it never flashes back to the picked accent between songs; it is worked out again when the song's cover or the "Best cover in the file" setting changes. With no song, the picked accent shows. The widgets and notification always use the picked accent, not the dynamic one. Save failure: "Could not save the color theme."
- Source: `App.tsx`:59-60, :134-142, :169-205, App:2171

**F136. AMOLED black** — A true-black dark look.
- Rules: can only be switched while the look is dark; the choice is kept while Light is on and shows again in Dark. Save failure: "Could not save the AMOLED setting."
- Source: `App.tsx`:61, :74, :92, :121, :144-156

**F137. Full screen** — Hides Android's status bar in the whole app. Off by default.
- Texts: "Could not load the full screen setting." / "Could not save the full screen setting."
- Source: `App.tsx`:64-65, :109-119, :158-167, App:1745-1748

**F138. Reset settings** — Settings › App & data › Reset settings puts the look, player, sound, library and listening settings back to how Muse starts.
- Rules: back to defaults go: all settings of the settings store except "Pause history"; the glass style (blur); the first day of the week (Saturday); the daily goal (none); appearance (System); accent (Muse Lime); AMOLED (off); full screen (off). Kept: the music, playlists, favorites, ratings, history, the equalizer, folder choices, covers.
- Source: App:574-592

**F139. App icon** — The icon picked in Settings is switched only once Muse has gone to the background, because Android closes the app when its launcher entry changes.
- Rules: not during setup. Only after the saved choice has loaded, and only if Muse is still in the background at that moment.
- Source: App:594-621

**F140. "Muse closed by itself"** — After a crash, the next start says so once and offers the report.
- Texts: "SORRY" / "Muse closed by itself" / "Something went wrong last time and Muse had to close. Sharing the report shows what broke." / "Share report" / "Not now".
- Rules: the report is read (and so removed) once at start. "Share report" opens Android's share sheet with the report's text. The sheet waits until the launch screen has gone, and stays away once closed even if Android rebuilds the screen.
- Source: App:171-184, App:298, App:2178-2186

**F141. What's new and update check** — The "what's new" sheet and the daily update check may show only once Muse is on its normal pages, the launch screen is gone, and no crash notice is waiting.
- Source: App:2161-2162 (the sheet itself: `src/components/UpdatePrompt.tsx`)

**F142. Haptic feedback** — Small taps of vibration, all switched off by Settings › Haptic feedback (on by default).
- Rules: three kinds — a *selection* tick (tabs, switches, presets, a landed swipe), a light *impact* (opening a song's menu, play/pause, skip) and a *success* buzz (reaching the daily goal). A phone without a vibration motor does nothing.
- Source: `src/utils/haptics.ts`:1-28, App:891, App:1370, App:1482

**F143. Keyboard put away on leaving** — When Muse goes to the background the keyboard is closed, so Android does not open it again for a hidden search field when Muse comes back.
- Source: `App.tsx`:49-58

**F144. Live parts rest when out of sight** — Home's live numbers and looping animations run only while Home is the page showing, the full player is closed and Muse is on screen.
- Source: App:354-359, App:1812-1815

**F145. Library sort and last page remembered** — The song list's sort, its direction, and the tab last used are saved and come back at the next start.
- Options: default sort Title, A to Z; default tab Home.
- Rules: saved only while the normal pages show, so starting up cannot overwrite the saved tab before it is read. A failed save only means these reset next time. Library's search text is kept while Muse runs, not across restarts.
- Source: App:399-408, App:623-649, `src/library/library.ts` (the saved shape and its reader), `src/constants.ts`

### 1.9 Numbers: timers, limits and thresholds

| What | Number | Why | Source |
|---|---|---|---|
| Songs kept loaded in the player | 1 behind, 3 ahead of the playing one | adding thousands of songs at once froze the app | PC:53-54 |
| Old player reports ignored after a tap | 1,000 ms | a report from before the tap must not undo it | PC:60 |
| Quick-tap run (Next/Previous) | taps within 600 ms count as one run; the song loads 300 ms after the last tap; covers slide 600 ms | F7 | PC:62-66 |
| Position saved while playing | every 10 s (and at pause, seek, song change, leaving the screen) | F30 | PC:67 |
| Player status reports | every 1,000 ms | position, time heard | PC:68 |
| Loading sign | after 900 ms of waiting | F11 | PC:70 |
| Play/pause shown as asked | for 1,500 ms (+100 ms) before believing the player | F4 | PC:72, PC:340 |
| Headphones pulled | pause; a reconnect within 2,000 ms does not resume by itself; check timer 400 ms | F31, F32 | PC:555, PC:569-570, PC:1363 |
| Fades (crossfade, sleep fade, volume) | a step every 50 ms | F16, F20 | PC:1706 |
| Position estimate between reports | at most 1.5 s ahead | F10 | PC:281, PC:1715 |
| Time heard: a report counts when | the song moved forward and within 1.5 s of real time | F90 | PC:1299-1315 |
| Sleep timer choices | 15, 30, 45, 60 minutes, or end of this song | F17, F18 | `src/components/SleepTimerModal.tsx`:36 |
| Speeds | 0.5×, 0.75×, 1×, 1.25×, 1.5×, 2× | F28 | `src/library/trackSpeeds.ts`:6 |
| "Continue" spots kept | 200 songs, oldest dropped | F29 | `src/library/trackSpots.ts`:7 |
| "Continue where I stopped" | long songs are 600 s (10 minutes) or more; a spot under 10 s is not kept | F29 | `src/library/continueRules.ts`:5-16 |
| Crossfade choices | 0 (off), 2, 4, 6, 8, 12 s | F16 | prefs:122 |
| Search | a word of 3 letters or more may match inside a word, shorter ones only at a word's start; up to 50 songs and 8 of each other kind | F66, F67 | `src/library/search.ts`:60-70, :278-287 |
| Lock-screen cover | at most 1,440 px | F39 | `src/playback/lockScreenArtwork.ts`:20, `modules/muse-audio-metadata/index.ts`:178-191 |
| Widget cover | at most 320 px | F49 | `modules/muse-audio-metadata/index.ts`:193-196 |
| Widget redraw | changes within 400 ms redraw once | F49 | `src/widgets/WidgetSync.tsx`:18 |
| Widget "Muse today" refresh by Android | every 3 hours | F47 | `app.json`:123-133 |
| Widget sizes | corners 24, key corners 10, words need 72 of width, Previous/Next 36 wide | F44–F46 | `src/widgets/MuseWidgets.tsx`:31-36 |
| Quiet check for new music | at start and each return to the screen; on phones without Android's library fingerprint at most every 5 minutes | F53 | App:187-188 |
| Short audio | under 30 s by default; choices 15, 30, 60, 120 s | F59 | prefs:121, prefs:159 |
| Cover colours remembered | 64 songs | F72 | `src/library/covers.ts`:119 |
| Chosen covers written into song files | when the phone has been left alone 3 s | F71 | `src/library/coverFiles.ts`:81 |
| "Your library is ready" | told only for 30 songs or more; progress counted every 5 | F73 | `src/library/getReady.ts`:27, :39 |
| Online cover search | 12 results shown, 10 asked per service, 10 s time limit, a score of 4 is a good match | F70 | `src/library/coverSearch.ts`:37-41 |
| Playlists shown big | 3 | F82 | `src/library/playlists.ts`:20-21 |
| Smart lists | top 100; rated 4–5 and 1–2 | F85 | `src/library/browse.ts`:158-239 |
| Mixes | 25 (Heavy rotation), 30 (Recently added, Rediscover); 30-day window; shown from 3 songs | F86 | `src/history/mixes.ts`:58-60, :94-110 |
| Mix covers | up to 4 | F87 | `src/history/mixes.ts`:21-56 |
| Listening history | 5,000 plays | F89 | `src/constants.ts`:40 |
| History saving | at most every 3 s on screen; at once in the background | F90 | `src/history/listens.ts`:12 |
| Skip | under 30 s, or under 80% of a shorter song | F97 | `src/history/stats.ts`:15-16 |
| Session break | 10 minutes | F99 | `src/history/stats.ts`:17-18 |
| Top lists | 10 songs, 8 artists, 10 albums, 6 folders, 8 genres | F96 | `src/history/stats.ts`:277-281 |
| Busiest stretch | 4 hours | F100 | `src/history/stats.ts`:518-545 |
| Daily goal choices | 0, 15, 30, 45, 60, 90, 120 minutes | F102 | `src/constants.ts`:17-19 |
| Recently played for Up Next | 31 songs | F106 | App:489-501 |
| "Today" turns over | 1 s after midnight | F107 | `src/history/useToday.ts`:17 |
| Equalizer | 10 bands, ±12 dB, 0.5 dB steps, bass boost 0–10 dB, 20 presets | F111–F113 | `src/equalizer/sound.ts`:17-45, `src/equalizer/ui/Sliders.tsx`:207 |
| Backup read size | 512 KB at a time | F121 | `src/settings/backup.ts`:28-29 |
| Launch screen | bars pulse after 0.5 s, then at least 0.7 s; waits at most 2.5 s for history | F124 | App:211-219 |
| Hidden tabs built | 1.7 s after opening on Home, else 0.4 s apart; never within 1.5 s of a touch | F127 | App:203-211, `src/utils/useBuiltInSteps.ts`:8-9 |
| Hidden lists built | 1 row every 32 ms up to 24 rows, then the rest | F127 | `src/utils/useBuiltInSteps.ts`:3-7 |
| Tab swipe | starts at 24 px, gives up at 14 px up/down, lands past 30% of the width, slide 170 ms, fallback 0.3 s | F128 | App:1529-1567, App:214-215 |
| Tab tap slide | 28 points | F127 | App:202-203 |
| Page and Search fades | 180 ms | F126, F130 | App:194-196 |
| Notice strip | in 220 ms, out 180 ms | F133 | App:220-221 |
| Dock onto keyboard | 200 ms | F130 | App:192-193 |
| App behind the full player | shrinks to 94% | F131 | App:1580-1593 |
| Start picture fade | 200 ms | F124 | `index.ts`:10 |

## 2. Saved data

Muse has no database. It keeps three kinds of things: small named entries in the app's settings storage (AsyncStorage; every name starts with `@muse/`), a few JSON files in the app's own document folder, and folders of photos there. "Song id" below is Android's own number for a song (as text), or an id starting with `doc-` for a file found in a picked folder.

How the named entries behave (all those made with the shared "saved store"): the value is JSON text. Until it is loaded the default shows; a change made before loading is replayed on top of what was saved, never over it. An entry that cannot be understood falls back to its default. If the read itself fails, nothing is written for the rest of that run, so a good saved copy is not overwritten. A failed save only loses that change at the next start. Source: `src/library/savedStore.ts`:1-92.

### 2.1 Table

| Where it is kept | Exact shape | What it holds | Default | Limits, trimming | In backup? | Migrated from | Source |
|---|---|---|---|---|---|---|---|
| `@muse/playback-state/v1` | `{trackIds: string[], currentTrackId: string, position: number (seconds), shuffle: boolean, repeatMode: 'none'\|'all'\|'single', originalTrackIds?: string[] (only while shuffle is on: the order to go back to), queueSource?: string ("Playing from"), queueIndex?: number (row of the current song, needed when a song is queued twice)}` | The queue, the current song, where it stopped, Shuffle and Repeat (F30) | none: nothing playing | whole queue; no cap | no | older saves without `queueIndex` / `queueSource` still load | PC:29, PC:100-111, PC:1150-1222, PC:1847-1886, PC:1920-1958 |
| `@muse/playback-state-position/v1` | `{currentTrackId: string, queueIndex: number, position: number (seconds)}` | The position alone, written every 10 s so the big queue entry is not rewritten each time; used at start only if it names the same song and row as the queue entry | none | — | no | — | PC:31, PC:1153-1154, PC:1862, PC:1907-1918 |
| `@muse/favorites/v1` | `string[]` of song ids, in the order hearted | Favorites (F83) | `[]` | none | yes | — | `src/library/favorites.ts`:11-14 |
| `@muse/ratings/v1` | `{[songId]: 1\|2\|3\|4\|5}` | Star ratings; unrated songs absent (F84) | `{}` | values outside 1–5 dropped on load | yes | — | `src/library/ratings.ts`:6-20 |
| `@muse/playlists/v1` | `[{id: 'playlist-<time in base 36>', name: string, trackIds: string[] (each once, play order), coverUri: string\|null (file of a picked photo), coverTrackId: string\|null (song whose cover is used), createdAt: number (ms), pinnedAt?: number\|null (ms; shown big on Collections)}]`, newest first | Playlists (F79–F82) | `[]` | none | yes | entries without `pinnedAt`, `coverUri`, `coverTrackId` load | `src/library/playlists.ts`:6-50 |
| `@muse/mix-covers/v1` | `{[mixId]: string}` (file of a picked photo); mix ids `shuffle`, `liked`, `repeat`, `added`, `rediscover`, `unheard` | Own photos for Home mixes (F87) | `{}` | none | yes | — | `src/library/mixCovers.ts`:8-16 |
| `@muse/list-sorts/v1` | `{[listKey]: {by: string, direction: 'ascending'\|'descending'}}`; keys such as `library:<tab>` and `collections:<list>` | Each list's sort (F88) | `{}` | none | yes | — | `src/library/listSorts.ts`:7-22 |
| `@muse/song-covers/v1` | `{[songId]: {kind: 'muse'} \| {kind: 'image', uri: string, ref: string}}`; `uri` is a file in the `song-covers` folder; `ref` says which choice it is: `file:original`, `file:<n>` (the n-th picture in the song's file), `photo`, `saved:<file name>`, or an online result's id | The cover chosen for one song (F69) | `{}` (the song's own cover) | none | yes | — | `src/library/covers.ts`:14-44 |
| `@muse/covers-in-songs/v1` | `{[songId]: {uri: string\|null, crc: number, failed?: true}}` — the picture last written into the song's file (null: taken out again), its check number for taking it out (0: nothing of Muse's is in the file), and whether the last try failed | Book-keeping for F71 | `{}` | none | yes (see section 5) | — | `src/library/coverFiles.ts`:14-28 |
| `@muse/track-speeds/v1` | `{[songId]: number}`, only speeds other than 1, only 0.5, 0.75, 1.25, 1.5, 2 | Speed per song (F28) | `{}` | unknown speeds dropped on load | yes | — | `src/library/trackSpeeds.ts`:6-27 |
| `@muse/track-spots/v1` | `[[songId, seconds], …]`, oldest first | Where long songs were left (F29) | `[]` | 200 songs, oldest dropped | yes | — | `src/library/trackSpots.ts`:7-43 |
| `@muse/equalizer/v1` | `{enabled: boolean, sound: {gains: number[10] (dB, −12…12), bassBoost: number (0…10), presetName: string\|null}}` | Equalizer (F110–F117) | `{enabled: false, sound: {gains: ten zeros, bassBoost: 0, presetName: 'Flat'}}` | values pulled into range on load | yes | older saves with `sound.graphic10` (ten gains) are read; the rest of the old shape is dropped | `src/equalizer/equalizerStore.ts`:8-26, `src/equalizer/sound.ts`:93-111 |
| `@muse/folder-rules/v1` | `string[]` of the ids of folders turned **off** | Choose your folders (F56). The entry existing at all is what says "setup is finished" | not there (setup needed) | none | yes (ids are this phone's; see section 5) | — | `src/constants.ts`:5, `src/library/library.ts`:195-205, App:1177-1224, App:1695-1703 |
| `@muse/library-view/v1` | `{sortBy: 'title'\|'artist'\|'album'\|'albumArtist'\|'dateAdded'\|'dateModified'\|'year'\|'duration'\|'trackNumber'\|'filename'\|'path', sortDirection: 'ascending'\|'descending', tab: 'home'\|'library'\|'more'\|'equalizer'\|'settings'}` | Library sort and the tab last used (F145, F125) | `{sortBy: 'title', sortDirection: 'ascending', tab: 'home'}` | — | yes | each field falls back to its default by itself | `src/constants.ts`:14, :44-48, `src/library/library.ts`:207-237, App:623-649 |
| `@muse/library-version/v1` | text: Android's library fingerprint at the last quiet check | Lets the quiet check skip the scan when nothing changed (F53) | not there | — | no | — | `src/constants.ts`:15-16, App:660-691 |
| `@muse/listening-goal/v1` | text of a number: `0`, `15`, `30`, `45`, `60`, `90` or `120` | Daily goal in minutes (F102) | 0 (no goal) | any other value is ignored | yes | — | `src/constants.ts`:17-19, App:555-572 |
| `@muse/theme/v1` | text `system`, `light` or `dark` | Appearance (F134) | not there = System | — | yes | old values `amoled`, `muse`, `ocean`, `sunset`, `rose` → Dark (see F134) | `src/constants.ts`:6, `App.tsx`:67-107, :123-132 |
| `@muse/accent/v1` | text: an accent's name or a palette colour | Accent colour (F135) | not there = Muse Lime | — | yes | old "rose" kept as the same pink; old themes `ocean` / `sunset` give their accent | `src/constants.ts`:7, `App.tsx`:94-100, :134-142 (reader: `src/theme/theme.ts`) |
| `@muse/amoled/v1` | text `true` / `false` | AMOLED (F136) | false | — | yes | old theme `amoled` counts as true | `src/constants.ts`:8, `App.tsx`:74, :144-156 |
| `@muse/full-screen/v1` | text `true` / `false` | Full screen (F137) | false | — | yes | — | `src/constants.ts`:9, `App.tsx`:109-119, :158-167 |
| `@muse/widget-state/v1` | `{hasTrack: boolean, title: string, artist: string, isPlaying: boolean, album: string, cover: string\|null, accent: '#RRGGBB', onAccent: '#RRGGBB', accentText: '#RRGGBB', dark: boolean, todayMinutes: number, goalMinutes: number, streak: number, day: 'YYYY-MM-DD'}`; `cover` is the picture itself as text starting `data:image/jpeg;base64,` or `data:image/png;base64,`; `day` is the local day the numbers were saved | What the widgets draw when Muse is closed (F49) | `{hasTrack: false, title: 'Nothing playing', artist: 'Open Muse to play', isPlaying: false, album: '', cover: null, accent: '#C4F27A', onAccent: '#313E1F', accentText: '#C4F27A', dark: true, todayMinutes: 0, goalMinutes: 30, streak: 0, day: ''}`; missing fields take these values | one entry; the cover is at most 320 px | yes (see section 5) | — | `src/widgets/state.ts`:9-62 |
| `@muse/listening-history/v1` (old) | JSON list of plays, as in the history file | Where versions before the history file kept the history | — | read once when no file exists; removed after the first save to the file | no as a key (a version 1 backup may carry it) | moved into `listening-history-v1.json` | `src/constants.ts`:10-11, `src/history/history.ts`:57-110 |
| `@muse/library-cache/v1`, `@muse/library-cache/v2` (old) | — | Where old versions kept the library copy | — | removed at start | no | replaced by the file below | `src/constants.ts`:34-38, `src/library/library.ts`:160-174 |
| File `listening-history-v1.json` (app document folder); beside it `listening-history-v1.json.tmp` while saving and `listening-history-v1.json.bad` after damage | JSON list, newest first, of `{trackId: string, title: string, artist: string\|null, folderTitle: string, playedAt: number (ms), album?: string\|null, genre?: string\|null, duration?: number (seconds, the song's length), listenedSeconds?: number (whole seconds heard)}` | The listening history (F89–F93) | no file = empty | 5,000 plays, oldest dropped. On load an entry is kept only if `trackId`, `title`, `folderTitle` are text, `artist` is text or null, `playedAt` is a number, `duration` and `listenedSeconds` are absent or a number ≥ 0, and `album` and `genre` are absent, null or text; a file that is not a list counts as damaged | yes (as the header's `history` text) | the old key above; plays without the optional fields load | `src/types.ts`:49-62, `src/constants.ts`:12-13, :40, `src/history/history.ts`:11-145 |
| File `library-cache-v6.json` (app document folder) | `{folders: [{id: string, title: string, trackCount: number}], tracks: [{id, title, folderId, folderTitle, artist\|null, album\|null, albumArtist\|null, year\|null, trackNumber\|null, genre\|null (first genre), filename, path, uri\|null, albumArtUri\|null, dateAdded\|null (seconds), dateModified\|null (seconds), duration (seconds)}]}` | The saved copy of the library (F52) | no file = scan | whole library | no | `library-cache-v2.json` … `-v5.json` are deleted at start and the library is scanned again | `src/types.ts`:3-24, :41, :64-67, `src/constants.ts`:21-33, `src/library/library.ts`:110-193 |
| Folder `song-covers/` | files `<songId>-<time in base 36>.<ending, or jpg>` | Pictures chosen for songs: downloads, photos, the copy of a file picture in use (F69, F70) | — | a replaced copy of a file picture is deleted; downloads and photos stay until removed in Change cover | yes | — | `src/library/covers.ts`:26, :78-115, `src/library/playlists.ts`:163-197 |
| Folder `playlist-covers/` | files `<playlistId>-<time in base 36>.<ending, or jpg>` | Playlist photos (F81) | — | the old photo is deleted when replaced, cleared, or the playlist is deleted | yes | — | `src/library/playlists.ts`:97-101, :163-197 |
| Folder `mix-covers/` | files `<mixId>-<time in base 36>.<ending, or jpg>` | Mix photos (F87) | — | the old photo is deleted when replaced or cleared | yes | — | `src/library/mixCovers.ts`:18-33 |
| Kept by the Kotlin side | Hi-Res, Bit-perfect and DoP switches | Audio output (F34) | Hi-Res on, others off | — | no | — | `src/playback/output.ts`:11-81 (storage itself: the native file of this folder) |
| Memory only | sleep timer; Library's search text; Search's text; open pages; "allowed to write into this song" for covers; cover colours (64) | Lost when Muse's process ends | — | — | no | — | PC:913-922, App:335, App:401, `src/library/coverFiles.ts`:49-50, `src/library/covers.ts`:117-162 |

Entries that belong to other areas but that this area reads, resets or carries in the backup (shapes are in those areas' files):

| Where | Owner | Used here for | In backup? | Source |
|---|---|---|---|---|
| `@muse/preferences/v1` | settings | start tab, skip short audio and its length, Leave out, pause on disconnect, resume on reconnect, haptics, crossfade, sleep fade, Previous button, continue songs, dynamic accent, cover settings, player skin and seek bars, mini player style, Pause history, app icon, hidden file types per folder, audio details | yes | prefs:86-167, prefs:243 |
| `@muse/pulse/v1` | settings | first day of the week (default Saturday) | yes | `src/settings/pulse.ts`:7-18, `src/settings/pulseBoard.ts`:76-142 |
| `@muse/glass-style/v1` | theme | solid or blur dock | yes | `src/theme/glassStyle.ts`:19 |
| `@muse/profile/v1` and folder `profile/` | settings | listening name in the greeting; profile photo | yes | `src/settings/profile.ts`:31 |
| `@muse/update-prompt/v1`, `@muse/welcome-seen/v1`, `@muse/update-checked/v1` | components / settings | what's-new and update check | yes | `src/settings/updatePrompt.ts`:34, `src/components/UpdatePrompt.tsx`:665, `src/screens/SettingsTab.tsx`:227 |
| `@muse/backup-made/v1` | settings page | when the last backup was made | yes | `src/screens/SettingsTab.tsx`:225 |

### 2.2 The backup file (must still be readable by the new app)

**Name and place** — `Muse backup YYYY-MM-DD.json` (the day in UTC), made as `application/json` in a folder the person picks. When restoring, the file picker offers `application/json`, `application/octet-stream` and `text/plain` files. Source: `src/settings/backup.ts`:140-159, :215-216.

**Version 2 (what 2.1.1 writes)** — plain text, every line ending in a line feed (`\n`), every byte ASCII (any other character is written as a `\uXXXX` escape inside JSON strings), so it can be read in pieces.

1. Line 1: exactly `muse-backup 2`
2. Line 2: the header, one JSON object on one line:
   - `format`: `"muse-backup"`
   - `version`: `2`
   - `createdAt`: number, milliseconds
   - `documentUri`: text, the app document folder's address on the phone that made the backup (photo paths saved inside the entries start with it)
   - `stores`: object of `"<entry name>": "<its saved text, exactly as stored>"` — every entry whose name starts with `@muse/`, except names starting with `@muse/library-cache`, `@muse/library-version`, `@muse/playback-state` (this also leaves out `@muse/playback-state-position/v1`) and `@muse/listening-history/v1`
   - `history`: optional text — the whole content of `listening-history-v1.json` (left out when there is no history file)
   - `paths`: object of `"<song id>": "<the song's path below its storage volume>"` for every song in the library when the backup was made (the leading `/storage/emulated/<number>/` or `/storage/<volume name>/` removed)
   - `photoCount`: number of photo lines that follow
3. Lines 3…: one JSON object per photo: `{"path": "<folder>/<file name>", "base64": "<the file's bytes in base64>"}`, where folder is `song-covers`, `mix-covers`, `playlist-covers` or `profile`. Empty lines are skipped.

**Version 1 (older Muse; must still restore)** — the whole file is one JSON object: `format: "muse-backup"`, `version: 1`, `createdAt`, `documentUri`, `stores`, `photos: [{"path", "base64"}]`, and optionally `history` and `paths`. The history may instead sit inside `stores` under `@muse/listening-history/v1`.

**Telling them apart** — the first 14 bytes are `muse-backup 2` plus a line feed → version 2 (read line 2 as the header). Anything else → read the whole file as one JSON object (version 1).

**What makes a header valid** — `format` is `muse-backup`; `version` is 1 or 2; `createdAt` is a number; `stores` is an object whose values are all text; `history`, if there, is text; `paths`, if there, is an object of texts; version 2 has a number `photoCount`; version 1 has a list `photos`. Anything else, or a file that cannot be parsed: "That file is not a Muse backup."

**The summary shown before restoring** — playlists, favorites and ratings = number of items in `stores` under `@muse/playlists/v1`, `@muse/favorites/v1`, `@muse/ratings/v1` (0 when missing or unreadable); plays = items in the history (`history`, or the old entry in `stores`); photos = `photoCount`, or the length of `photos`.

**Restoring, step by step**
1. Photos: for each photo, the path is split at `/` into folder and file name. It is written only if the folder is one of the four, the file name is not empty and has no `..`, and `base64` is text; an existing file of that name is deleted first. Version 2 reads the file 512 KB at a time and handles one photo line at a time.
2. Every entry in `stores` whose name passes the rule above is adapted and written in one go: (a) every occurrence of the old `documentUri` text is replaced by this phone's; (b) song ids are swapped (next paragraph).
3. Entries on this phone that the rule covers but the backup does not have are removed.
4. If the backup has a history, it is adapted the same way, checked, and written as the new history file; the running app stops saving history afterwards so nothing overwrites it. If the history text is not valid, restore fails with "Saved listening history is not valid." A backup without history keeps this phone's history.
5. Muse closes (F121).

**Swapping song ids** — from `paths` and this phone's library: for each old id, if a song here has the same path below its storage volume, the old id maps to that song's id (no entry when they are already equal). If no song here has that path but the old id happens to be the id of some other song here, it maps to `gone:<old id>`. Otherwise it is left alone. The swap replaces, in one pass over the saved text, every JSON string that is exactly an old id — as a list item, an object's key, or a value. Without `paths` nothing is swapped.

Source: `src/settings/backup.ts`:8-65, :80-92, :161-311; `src/settings/backupFormat.ts`:6-59; `src/history/history.ts`:133-145.

## 3. Text the user can read

Only wording that this area's own files put on screen (or hand to Android). Words in {curly brackets} are filled in. Labels of settings rows, buttons and sheets that live in the screens, components, settings and player folders are in those areas' files.

**Notification, lock screen and other media surfaces** (PC:1889-1895)
- Title: the song's title. Artist: the song's artist, or "Unknown artist". Album line: the album, or the folder's name.

**Home-screen widgets** (`src/widgets/MuseWidgets.tsx`:55-213, `src/widgets/WidgetSync.tsx`:70-71, `src/widgets/state.ts`:31-47)
- No song: "Nothing playing" / "Open Muse to play". Song without artist: "Unknown artist".
- Muse today: "Today"; "{N}m"; "{N}m to go"; "Goal met"; "{N} day 🔥" / "{N} days 🔥"; "Play today to start a streak".
- For screen readers: "{title}, {artist}"; "Play" / "Pause"; "Next"; "Previous"; "Today {N} of {goal} minutes".
- In Android's widget picker (`app.json`:90-133): "Muse" — "The song playing, with play and pause"; "Muse bar" — "The song with previous, play and next"; "Muse player" — "A big cover, the song and its controls"; "Muse today" — "Minutes today, your goal and your streak".

**Playback error line** (mini player, full player, Home; PC:418, :473, :544, :633, :832, :1220, :1395, :1859, :1926, :1942)
- "This song is not available on your device."
- "This song could not be played."
- "Could not play this song." (or the system's own message)
- "Could not restore your player settings."
- "Saved player settings are not valid."
- "Could not save your player settings."

**Audio output line** (Settings › Audio output; `src/playback/output.ts`:60-81) — parts joined with " · ", unknown parts left out
- "Bit-perfect · {rate} kHz · {bits}-bit · {device name, or USB DAC}"
- "DSD as is (DoP) · {rate} kHz · {bits}-bit · {device name, or USB DAC}"
- "Hi-Res · {rate} kHz · through Android"
- "Hi-Res · {rate} kHz. This DAC has no bit-perfect mode at {rate} kHz"
- "16-bit · {rate} kHz · through Android"
- "The phone's audio chip · {rate} kHz · saves battery"
- "This DSD needs a DoP DAC, so Muse plays it silent. Turn DoP off to hear it"
- "Play a song to see"

**Toasts**
- "Playing" / "Playing next" / "Added to queue", each with the song's title or "{N} songs" underneath (`src/playback/queueActions.ts`:20-26)
- "That song is playing now"; "This song is not available" (`src/playback/queueActions.ts`:16)
- "Sleep timer set" with "Pausing when this song ends" (App:988)
- "Moved {N} songs to the trash" (App:952)
- "{folder name} is hidden" with "Turn it on again in Settings › Library" (App:1704)
- "Your library is ready" with "Every cover and seek bar is made" or "Every cover is made" (`src/library/getReady.ts`:48)

**Notice strip above the dock** (App:570, :694, :925-926, :937-940, :1442, :2063)
- "Could not check for new music. Your saved songs are still here."
- "Could not save your daily goal. It will reset next time."
- "This is a sample song built into Muse, so it cannot be deleted."
- "This is a sample song. Expo Go cannot read the music on your phone, so install the Muse app to delete your own songs." (test app only)
- "Deleting songs needs Android 11 or newer."
- "Could not delete "{title}". It is still on your phone."
- "Could not delete those {N} songs. They are still on your phone."
- Close button, for screen readers: "Dismiss message"

**Delete question** (App:908-917)
- "DELETE FROM PHONE"
- "Delete "{title}"?" or "Delete {N} songs?"
- "It goes to your phone's trash, which Android empties after 30 days." / "They go to your phone's trash, which Android empties after 30 days."
- "These files cannot go to the trash, so they are deleted for good."
- "{N} of them cannot go to the trash and are deleted for good. The rest go to the trash."
- Buttons: "Delete" / "Keep"

**Crash notice** (App:176-181)
- "SORRY" / "Muse closed by itself" / "Something went wrong last time and Muse had to close. Sharing the report shows what broke." / "Share report" / "Not now"

**Message pages** (App:2010-2032)
- "ANDROID ONLY" / "Music is not available here yet." (two lines, broken after "not") / "Muse can find music on Android phones for now." / "Back"
- "TRY AGAIN" / "We could not find your music." (two lines, broken after "find") / "Please try again. {reason}" / "Try again"
- Reasons this area can fill in: "An unexpected error occurred." (App:792, :1043, :1090); "Could not save your folder choices." (App:1136, :1194, :1218); "Could not restore your saved folder choices." (App:1239); "Could not open device settings." (App:1163); "Saved folder choices are invalid. Please choose your folders again." (`src/library/library.ts`:201); otherwise the system's own message.

**Listening history problems** (shown by Home and Stats; `src/history/listens.ts`:58, :111, `src/history/history.ts`:14)
- "Could not save your listening history." / "Could not load your listening history." / "Saved listening history is not valid."

**Appearance settings problems** (`App.tsx`:104, :116, :129, :139, :153, :164)
- "Could not load the saved appearance." / "Could not save the appearance." / "Could not save the color theme." / "Could not save the AMOLED setting." / "Could not load the full screen setting." / "Could not save the full screen setting."

**Home**
- Greeting (`src/utils/greeting.ts`:1-11): "Up late, {name}?" (without a name: "Up late?"), "Good morning", "Good afternoon", "Good evening", with ", {name}" when a listening name is set.
- Mixes (`src/history/mixes.ts`:87-115): "Shuffle all", "Favorites", "Heavy rotation", "Recently added", "Rediscover", "Never played"; under each "{N} songs" / "1 song".

**Lists**
- Groups without a tag (`src/library/browse.ts`:19-25): "Unknown album", "Unknown artist", "Unknown album artist", "No genre", "Unknown year".
- Song sorts (`src/constants.ts`:57-69): "Title", "Artist", "Album", "Album artist", "Date added" ("When the file arrived on this phone"), "Date modified" ("When the file itself last changed"), "Year", "Duration", "Track number", "File name", "Folder" ("Folder path, then file name").
- Sort directions (`src/library/sortTracks.ts`:41-54): "A to Z" / "Z to A"; "Newest first" / "Oldest first"; "Shortest first" / "Longest first"; "Low to high" / "High to low"; "Most first" / "Fewest first".
- A–Z index (`src/library/alphabet.ts`:1-22): the letters "A"–"Z" and "#" for everything else.
- File types on Choose your folders (`src/library/library.ts`:231-236): the file's ending in capitals ("MP3", "FLAC", "WAV"…), or "Other" when it has none or an odd one.
- Why a search row matched (`src/library/search.ts`:190-194): "Album artist", "File", "Folder", followed by the value.
- Online cover sources (`src/library/coverSearch.ts`:26): "Apple Music", "Deezer", "Cover Art Archive". A failed search carries "Search failed ({status number})" (`src/library/coverSearch.ts`:283).

**Stats labels** (`src/history/stats.ts`:3-4)
- Days "Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"; dates "{day} {month}" with "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec".

**Words for times, counts and sizes** (`src/utils/format.ts`:3-91)
- "Just now", "{N} min ago", "{N} hr ago", "Yesterday", "{N} days ago"; "0m", "Under 1m", "{N}m", "{N}h", "{N}h {N}m"; "{N} AM" / "{N} PM"; "{N} KB", "{N} MB", "{N} GB"; "1 play" / "{N} plays"; "1 song" / "{N} songs".

**Audio details** (`src/utils/format.ts`:93-188)
- Format names: "MP3", "FLAC", "AAC", "M4A", "ALAC", "Opus", "Vorbis", "OGG", "WAV", "AMR", "AIFF", "APE", "WavPack", "DSD" (otherwise the file's ending in capitals).
- Quality: "Lossless", "Hi-Res". Parts: "{N}-bit", "{N} kHz", "{N} kbps", "Mono", "{N} ch", "Stereo", "DSD64" / "DSD128"…; joined with " · ".

**Equalizer** (`src/equalizer/equalizerStore.ts`:64, `src/equalizer/sound.ts`:24-45, :81-91, `src/equalizer/ui/EqualizerSheets.tsx`:15, `src/equalizer/ui/Sliders.tsx`:290-300)
- "Off", "Custom", and the twenty preset names of F112.
- "+3.0 dB", "−1.5 dB", "0 dB"; band values "0", "+3", "−1.5"; band labels "31", "62", "125", "250", "500", "1k", "2k", "4k", "8k", "16k".
- Presets sheet: "EQUALIZER" / "Presets".
- For screen readers: "{N} hertz band" / "{N} kilohertz band"; "{value} decibels".

**Backup and restore** (wording is in `src/screens/SettingsTab.tsx`:1376-1444; only the first line comes from this area's reach: `src/settings/backup.ts`:243-246)
- "That file is not a Muse backup."
- File name: "Muse backup {YYYY-MM-DD}.json".
- From the page: "BACKUP" / "Back up Muse" / "{N} playlists, {N} favorites, {N} ratings, {N} plays, {N} photos and your settings go into one file. Next, pick where to save it." / "Pick a folder" / "Backup saved" / "Could not save the backup" / "Try a different folder" / "Could not make the backup" / "RESTORE" / "Restore this backup?" / "Made {when}: … This replaces everything Muse has saved on this phone now. Your music files are not touched. Muse closes when it is done; open it again to see everything." / "Replace everything" / "Could not restore the backup" / "Could not open that file".

**Test app only** (`src/library/demoTracks.ts`:49-70) — folder "Demo" with fifteen sample songs ("Morning Light", "Quiet Streets", "Paper Boats", "Neon River", "Slow Clouds" by Muse Demo on "Test Tones"; "Sunlit Avenue", "Saltwater Hearts", "Last Ferry Home" by Lumen Coast on "Golden Hour"; "2 AM Interstate", "Chrome Reflections on the Endless Coastal Highway (Extended Night Mix)", "Afterglow Exit" by Velvet Static on "Night Drive"; "Wildflower Map", "Café Lumière" by Ada Rowe on "Field Notes"; "Blue Rooms", "Late Train to Lisbon" by Ada Rowe on "Blue Rooms"). Not in the released app.

## 4. Talks to

### 4.1 Muse's own Kotlin module (through the wrappers in `modules/muse-audio-metadata/`)

Music library and pictures (`index.ts`):
- `getAudioLibrary` — scan the phone and hand back every song with its tags, folder, path, dates and length. Called by `src/library/library.ts`:26.
- `getLibraryVersion` — Android's fingerprint of its music list, so a check can tell "nothing changed" without scanning. App:59, App:660-691.
- `getArtworkFile` — the song's Android album art as a plain file. `src/playback/lockScreenArtwork.ts`:48.
- `getCoverThumb` — a list-size cover made from the best picture in the song's file. `src/playback/lockScreenArtwork.ts`:48, `src/library/covers.ts`:155.
- `getFullCover` — the full-size cover from the song's file (the biggest front picture when asked for "best"). `src/playback/lockScreenArtwork.ts`:46.
- `getLockScreenCover` — a copy of a picture at most 1,440 px, as a file. `src/playback/lockScreenArtwork.ts`:38, :47.
- `getWidgetCover` — a copy of a picture at most 320 px, as a file. `src/widgets/WidgetSync.tsx`:37.
- `getImageColor` — the main colour of a picture file. `src/library/covers.ts`:152, :156.
- `getArtworkColor` — the main colour of a song's Android album art. `src/library/covers.ts`:161.
- `writeCover` (and whether this build has it) — put a picture into a song's file as its first picture, or take Muse's picture out again; returns the check number of what was written. `src/library/coverFiles.ts`:4, :64.
- `clearImageMemory` — drop decoded pictures from memory when Muse is in the background. PC:297, PC:1514.

Phone events and app-level calls (`index.ts`):
- `addAudioBecomingNoisyListener` — "headphones or Bluetooth just went away". PC:219.
- `addHeadphonesConnectedListener` — "headphones or Bluetooth just connected". PC:221.
- `setAppIcon` — switch the launcher icon. App:612.
- `takeLastCrash` — the last crash report, read once and removed. App:173.
- `setNightMode` — tell Android which look (light, dark, follow the phone) Muse uses. `App.tsx`:91, :125.
- `systemColorScheme` — read the phone's light/dark setting now. `App.tsx`:29, :33.
- `closeApp` — close Muse after a restore (called from the Settings page; `src/screens/SettingsTab.tsx`:1406-1444).

Files and output (`files.ts`):
- `trashTracks` — move songs to Android's trash behind one system question (files from picked folders are deleted for good); answers whether the person agreed. `src/library/library.ts`:91.
- `filesSupported` — whether this build has the files part at all. `src/library/library.ts`:90.
- `askToEdit` — ask Android, once per song, for permission to change that song's file. `src/library/coverFiles.ts`:54.
- `hasAllFilesAccess` — whether Muse holds "All files access" (then no per-song question is needed). `src/library/coverFiles.ts`:101.
- `getOutputOptions` — the saved Hi-Res, Bit-perfect and DoP switches, and whether this phone can do bit-perfect. `src/playback/output.ts`:18-21.
- `setOutputOptions` — save those switches and apply them. `src/playback/output.ts`:51.
- `getOutputState` and `addOutputListener` — how the sound is going out right now (mode, rate, bits, device, a note), and every change of it. `src/playback/output.ts`:22, :31-34.
- `setNotificationButtons` — show the ♥ (filled or not) and shuffle (on or off) buttons in the notification, or hide them. `src/playback/notificationButtons.ts`:19.
- `addNotificationActionListener` — "the ♥ button was pressed" / "the shuffle button was pressed". `src/playback/notificationButtons.ts`:25.

Sound effects (`effects.ts`):
- `attachAudioEffects` — connect the equalizer to the player, once. `src/equalizer/equalizerStore.ts`:103.
- `applyAudioEffects` — set the effect: on or off, the ten band edges and the ten gains. `src/equalizer/equalizerStore.ts`:92.

### 4.2 The player engine (`expo-audio` 58.0.11, patched)

- Make one playlist player with a status report every second; set the sound session to: play in silent mode, do not mix with other apps, keep playing in the background, never the earpiece. PC:198-209, PC:383-397.
- Calls: add, insert and remove a song at a place; clear; jump to a place; seek; play; pause; release; read "is playing", "is buffering", "which place" and the latest status; set loop-one, volume and speed. PC:485-496, PC:607, PC:886, PC:1568-1636, PC:1702-1739.
- Events: status reports and "song changed". PC:208-209.
- Lock screen and notification: switch on with the song's details and Next/Previous shown, update the details and picture, switch off. PC:1122, PC:1770-1773, PC:1838.
- The patch (`patches/expo-audio+58.0.11.patch`) makes the notification open `muse://player`; calls, audio focus and the handling of lock-screen and headset buttons happen inside this engine.

### 4.3 Other packages

- `@react-native-async-storage/async-storage` — every `@muse/` entry of section 2.
- `expo-file-system` — the history and library files, photo folders, downloads of online covers, the cache size and clearing, the backup's folder and file pickers and chunked reading.
- `expo-media-library` — asking for and checking the music permission (App:721, App:1019, App:1071, App:1426); deleting a song where Muse's own files part is missing (`src/library/library.ts`:95).
- `react-native-android-widget` — drawing the four widgets, asking for redraws, and the background task that answers Android (`src/widgets/MuseWidgets.tsx`, `src/widgets/WidgetSync.tsx`:90, `src/widgets/taskHandler.tsx`:34).
- `expo-splash-screen` — holding and fading Android's start picture (`index.ts`:9-10, App:316).
- `expo-status-bar`, `expo-navigation-bar` — bar colours and full screen (App:1745-1756).
- `expo-haptics` — the three haptics (`src/utils/haptics.ts`).
- `expo-blur` — the page behind the glass dock (App:1764).
- `expo-asset` — the sample songs of the test app only (`src/library/demoTracks.ts`).
- `react-native-gesture-handler`, `react-native-reanimated`, `react-native-worklets`, `react-native-safe-area-context` — tab swipes, sliders, page and dock motion, screen edges.
- `@expo/vector-icons` (Ionicons) — the one icon font, loaded at start (`App.tsx`:18-20).
- React Native itself: app in front / in background (many places), Back button (App:1417), links (App:1272-1273), opening Android's settings page for the app (App:1160), the share sheet for the crash report (App:182), closing the keyboard (`App.tsx`:54).

### 4.4 The internet

Only for "Find cover online" (F70), only when the person asks: `itunes.apple.com` and `api.deezer.com` (search), `musicbrainz.org` (search, with the app's name as sender), `coverartarchive.org` (pictures), then the chosen picture is downloaded into `song-covers/`. Source: `src/library/coverSearch.ts`:37-43, :275-374, `src/library/covers.ts`:107-115.

### 4.5 Android

- Permissions declared in `app.json`:158-167: read audio files (`READ_MEDIA_AUDIO`, and `READ_EXTERNAL_STORAGE` for older Android), change audio settings (`MODIFY_AUDIO_SETTINGS`), show notifications (`POST_NOTIFICATIONS`), run a foreground service for media playback (`FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`), all files access (`MANAGE_EXTERNAL_STORAGE`), install the app's own updates (`REQUEST_INSTALL_PACKAGES`). Blocked on purpose (`app.json`:147-151): `WRITE_EXTERNAL_STORAGE` (which is why deleting needs Android 11), `READ_MEDIA_VISUAL_USER_SELECTED`, `SYSTEM_ALERT_WINDOW`. Of these, this area itself only asks the person for the music permission (F55).
- Android's own app-data backup is switched off (`app.json`:146), so the backup file of F120 is the only way data moves to another phone. Android's predictive Back gesture is switched off (`app.json`:157); Back is handled as in F129.
- Media notification and lock-screen player with Previous, Play/Pause, Next, ♥ and shuffle (F38–F40).
- Media session buttons from headsets, Bluetooth and the lock screen (F42).
- "Becoming noisy" and "headphones connected" events (F31, F32).
- Audio focus: not mixing with other apps (F43).
- Android's music list (MediaStore) and its fingerprint; Android's trash for deleted songs (Android 11 and newer); a per-file "allow Muse to change this song?" question.
- Folder picker and file picker (backup), share sheet (crash report), the app's page in Android's settings (permission).
- Four home-screen widgets (`app.json`:86-135), one of them refreshed by Android every 3 hours.
- Launcher icon switching; the system start picture; status and navigation bars.
- The link `muse://player` from the notification. No other links or "open with" entries: Muse does not take songs from other apps.

## 5. Looks unfinished, unused or wrong

Nothing here was changed. Items are things to decide on, not to copy blindly.

### 5.1 Reads like a bug or a race

- **Buttons outside the app** — Next and Previous pressed on the lock screen, a headset or the notification are carried out by the player engine by itself, and the app only notices that the song changed. Two things follow from the code: (a) with the sleep timer set to "end of this song", such a Next looks exactly like the song ending, so Muse pauses at once at the start of the next song (PC:1435-1449; the note there says skips never arrive this way, which holds only for the app's own buttons); (b) the "Previous button" setting and the wrap-around rules of F5 and F6 are not applied — the engine does what it does, and only inside the few songs it has loaded (1 behind, 3 ahead), so there is no wrap from the last song to the first. The widgets' buttons do use the app's rules. Not checked against the patch, which could reroute these buttons.
- **A play is written the moment a song starts** — also when the file then fails to play. The row stays with 0 seconds, counts as a play in every count, and counts as a skip (`src/history/listens.ts`:127-159, `src/history/stats.ts`:94-100).
- **Time heard at other speeds** — the time is counted in the song's seconds and compared with the clock within 1.5 s. At 2× a minute of listening counts as two; and when reports come slowly (background), the difference passes 1.5 s and the time is not counted at all (PC:1299-1315).
- **Repeat one** — all loops are one play, and its time heard can be many times the song's length; stats then show more time than the song has (PC:1436-1438, F89).
- **Turning "Pause history" off in the middle of a song** — the play is written then, and credited with the time heard since the song started, including the paused part (`src/history/listens.ts`:127-178, PC:285-289).
- **Delete toast** — always "Moved N songs to the trash", also when some or all were deleted for good; and a single song shows no toast at all (App:951-953).
- **Restore is not all-or-nothing** — photos and settings are replaced first; if the history in the file then turns out invalid, the restore stops with an error after everything else was already replaced, and Muse does not close (`src/settings/backup.ts`:272-311, `src/history/history.ts`:133-145).
- **Backup and folders** — only song ids are matched to the new phone. Folder ids (folders turned off, hidden file types per folder) are carried over as they are, so on another phone they point at nothing or at the wrong folder (`src/settings/backup.ts`:293-300, `src/settings/backupFormat.ts`:23-44).
- **Backup carries phone-only book-keeping** — `@muse/widget-state/v1` (with a whole cover picture as text) and `@muse/covers-in-songs/v1` (what Muse wrote into which file on the old phone) go into the backup and are restored on the new phone, where the second no longer matches the files (`src/settings/backup.ts`:25, :64-65).
- **Song-id swap by text** — on restore, any saved text that is exactly an old song id is swapped, even if it is not an id (the code calls this a shortcut that holds while ids are Android's numbers) (`src/settings/backupFormat.ts`:46-59).
- **Widget goal default** — with Muse never opened after install, widgets assume a goal of 30 minutes while the app's default is no goal. With no goal set in the app, "Muse today" shows "0m to go" under the minutes, an empty ring, and the screen-reader text "Today N of 0 minutes" (`src/widgets/state.ts`:44, `src/widgets/MuseWidgets.tsx`:189-202).
- **First widget tap after Muse was ended** — if Android ended Muse while the widget still showed working buttons, the first tap only redraws the widget (now with "open Muse" buttons) and the tap itself is lost (`src/widgets/taskHandler.tsx`:16-30).
- **App icon switch** — a pending icon change is applied whenever Muse goes to the background, also when that is only a share sheet or a file picker; Muse then closes behind it (noted in the code, App:594-599).
- **Cover colour that could not be read** — the note says a failed read is tried again, but an empty result is remembered like any other for as long as Muse runs (`src/library/covers.ts`:134-147).
- **Weeks in All-time stats, weekdays and the calendar** always start on Monday, whatever first day of the week is chosen (`src/history/stats.ts`:206-207, :431-457).
- **Removing the last queued song** stops the player but does not clear the saved queue; at the next start the saved songs are simply not found — harmless, but the old queue could return if the files were only briefly away (PC:1112-1128).
- **Backup file's date** is the UTC day, so near midnight it can differ from the phone's date (`src/settings/backup.ts`:150-151).

### 5.2 Dead or left-over

- The "build required" page: handled by Back and drawn, but nothing ever switches to it (`src/types.ts`:36, App:1347, App:2020-2022; the page is `src/screens`' `BuildRequiredScreen`).
- The flat slider's logarithmic mode, and the band sliders' sideways-scrolling mode for more than 12 bands: left from the older, bigger equalizer; nothing uses them with ten bands (`src/equalizer/ui/Sliders.tsx`:17-35, :44, :128-131, :185-204).
- Reading old equalizer saves (`graphic10`), old library copies (versions 2–5 and two old named entries), the old history entry, and old theme names: needed only for people updating from old versions (`src/equalizer/sound.ts`:96-111, `src/constants.ts`:28-38, `src/history/history.ts`:73-76, `App.tsx`:74-98).
- The sender name given to MusicBrainz still says "Muse/1.1" (`src/library/coverSearch.ts`:43).
- Sample songs and everything for the Expo Go test app and the web preview: the demo library, the "preview setup" mode, the delete notice for sample songs, history kept in settings storage on the web (`src/library/demoTracks.ts`, App:160-169, App:924-926, `src/history/history.ts`:101-105).
- Exports used only inside their own file or by the project's self-check scripts: listed in section 6.

### 5.3 Shortcuts the code itself admits

- Saved pictures of a song are found by "file name starts with the song's id" (`src/library/covers.ts`:84).
- Text sorting uses a home-made key because the built-in language-aware sorter is slow here; non-Latin text sorts by a simpler rule (`src/library/sortTracks.ts`:73-110).
- App icon switch and share sheets (above; App:597-598).
- Song-id swap (above; `src/settings/backupFormat.ts`:48-49).
- Web preview history (`src/history/history.ts`:101).

### 5.4 Exists only because of React Native, Expo or expo-audio

A Kotlin app has no reason to carry these over; each is named with what it works around.

- **Only 1 song behind and 3 ahead are loaded in the player**, with the full queue kept in the app (PC:33-54, PC:1523-1640): every call to the engine blocks the app, and loading a long queue froze it.
- **Ignoring the engine's reports for 1 s after each change**, and **showing play/pause as asked for 1.5 s** (PC:55-72, PC:328-341, PC:1472-1474): reports arrive late and describe the state before the tap.
- **Loading a tapped song two screen frames later**, and **muting during a run of quick skips** (PC:62-66, PC:518-519, PC:707-775): the blocking calls would stall the tap's own animation.
- **The sleep timer is checked on the player's reports, not by a timer of its own** (PC:500-503, PC:1233-1247): the app's timers stop in the background.
- **History and widgets are saved at once in the background** (`src/history/listens.ts`:46-91, `src/widgets/WidgetSync.tsx`:153-170): Android may end the app's script side at any moment.
- **Dropping decoded pictures when in the background** (PC:297, PC:1512-1515): memory held by the picture library.
- **The lock-screen picture is first copied to a plain, smaller file** (`src/playback/lockScreenArtwork.ts`:9-54): the engine cannot load `content://` pictures and decodes at full size; and Muse art can only be drawn while the screen is on.
- **Lock screen switched on at the first Play only; one update per song** (PC:1759-1845): each update is a blocking call.
- **Guards for the Expo Go test app** (PC:42-49, optional native functions in `modules/muse-audio-metadata/index.ts`): the test app has no playback service and none of Muse's Kotlin code.
- **One player kept across code reloads** (PC:1961-2004, PC:231-250): development-time hot reload.
- **History and library as JSON files** (`src/history/history.ts`:48-52, `src/constants.ts`:21-27): the settings storage cannot read back an entry over about 2 MB.
- **Fixed English month and day names, home-made text sort keys, one shared date formatter** (`src/history/stats.ts`:3-4, `src/library/sortTracks.ts`:61-110): the built-in formatters are slow in this JavaScript engine.
- **Reading the phone's light/dark setting again on return** (`App.tsx`:22-40): React Native misses changes made while the screen was closed.
- **Closing the keyboard when leaving** (`App.tsx`:49-58): hidden pages stay alive and keep focus.
- **App icon switched only in the background** (App:594-621): Android closes the app when its launcher entry changes — this one is Android's own rule and stays true.
- **Building hidden tabs and lists bit by bit, the launch cover, remembered sizes, first-layout reads, shrinking the app as one picture, hiding the dock under the player** (App:274-334, App:1574-1622, `src/utils/useBuiltInSteps.ts`, `src/utils/useFirstLayout.ts`, `src/utils/useRememberedSize.ts`): keeping React's rendering from dropping frames.
- **The full player subscribed apart and catching up late when closed** (App:2204-2236), **"today" as text so pages redraw once a day** (`src/history/useToday.ts`), **the equalizer's name as text** (`src/equalizer/equalizerStore.ts`:64-72): avoiding needless redraws.
- **Widgets drawn by the app's script side, with a saved copy of the state and the cover handed over as text** (`src/widgets/state.ts`:3-8, `src/widgets/WidgetSync.tsx`:20-47, `index.ts`:17-22): the widget package starts a small copy of the app to draw; widgets cannot read the app's files.
- **Android's start picture held by hand** (`index.ts`:7-10, App:274-318).
- **Muse must close after a restore** (`src/settings/backup.ts`:266-271): open pages hold the old values in memory and would save them back.
- **Cover written into the song file only when the phone has been quiet for 3 s** (`src/library/coverFiles.ts`:80-124): the player may still hold the file.

## 6. Coverage

Every file of the area was read in full. The last column says where each thing a file offers to the rest of the app is written up; "internal" means used only inside its own file or by the project's self-check scripts, with no behaviour of its own for the user.

| File | Lines | Read in full | What it offers → where it is covered |
|---|---|---|---|
| `src/playback/PlaybackController.ts` | 2004 | yes | The player (`PlaybackController`, `getPlaybackController`) → F1–F37; its public actions: `playTrack` F2, F3 · `togglePlayback`, `pause` F4 · `skipNext` F5 · `skipPrevious` F6 · `trackAfterSkip` F8 · `seekToRatio` F9 · `subscribe`, `getSnapshot`, `subscribeProgress`, `getProgress`, `getEstimatedTime` F10, F37 · `toggleShuffle` F12 · `cycleRepeatMode` F13 · `startSleepTimer`, `sleepAtTrackEnd`, `clearSleepTimer` F17–F19 · `enqueue` F21 · `skipToQueueIndex` F22 · `playNow` F23 · `moveQueueItem` F24 · `removeFromQueue` F25 · `clearUpNext` F26 · `getPlaybackSpeed` F28 · `restore`, `enablePersistence` F30 · `handleDisconnect` F31 · `resumeAfterReconnect` F32 · `setFineGain` F33 · `setError` F35 · `syncTracks`, `removeTracks` F36 · `ensureAudioMode` F1 · `getListenSeconds`, `getFinishedListenSeconds` F90 · `isHeld` F71. `shuffleTracks` F3, F12. Types `PlaybackSnapshot`, `PlaybackProgress` F37. Internal: `PLAYBACK_STATE_KEY` (section 2), `dispose` (code reloads only) |
| `src/playback/lockScreenArtwork.ts` | 54 | yes | `lockScreenArtwork`, `lockScreenCoverKey` → F39 |
| `src/playback/notificationButtons.ts` | 33 | yes | `syncNotificationButtons` → F40 |
| `src/playback/output.ts` | 81 | yes | `bitPerfectSupported`, `subscribeOutput`, `useOutput`, `setOutput`, `isBitPerfectEngaged`, `describeOutput` → F34 |
| `src/playback/queueActions.ts` | 31 | yes | `playNext`, `addToQueue` → F21 |
| `src/playback/queueOrder.ts` | 26 | yes | `withQueued` → F21; `savedSpot` → F30 |
| `src/playback/usePlayback.ts` | 68 | yes | `usePlayback`, `usePlaybackValue`, `useCurrentTrackId`, `usePlaybackProgress`, `refreshHiddenProgress` → F10, F37 (how pages read the player) |
| `src/library/alphabet.ts` | 22 | yes | `indexLetter`, `letterPositions` → F65 |
| `src/library/appCache.ts` | 31 | yes | `cacheBytes`, `clearCache` → F77 |
| `src/library/browse.ts` | 258 | yes | `groupTracks`, `groupKeyFor`, `GroupKind`, `TrackGroup` → F62; `sortGroups`, `GroupSort` → F63; `folderGroups` → F64; `smartList`, `SmartListId`, `SongList` → F85 |
| `src/library/continueRules.ts` | 25 | yes | `spotToKeep`, `startSpot`, `ContinueTracks`, `LONG_TRACK_SECONDS` → F29 |
| `src/library/coverFiles.ts` | 124 | yes | `useCoversInSongs`, `allowCoverInSong`, `useCoverInSong`, `ORIGINAL_REF` → F71 (and F69) |
| `src/library/coverSearch.ts` | 374 | yes | `searchCovers`, `coverQuery`, `normalize`, `OnlineCover`, `CoverSearch`, `CoverSong` → F70. Internal: `cleanWords`, `splitArtistTitle`, `songWords`, `similarity`, `scoreCover`, `parseApple`, `parseDeezer`, `mergeCovers`, `rankCovers` (their rules are in F70) |
| `src/library/covers.ts` | 162 | yes | `getSongCover`, `useSongCover`, `setSongCover`, `songsWithCover`, `subscribeSongCovers`, `SongCover` → F68, F69; `savedCovers`, `removeSavedCover`, `saveImageCover` → F69; `saveOnlineCover` → F70; `coverColor`, `cachedCoverColor` → F72 |
| `src/library/demoTracks.ts` | 158 | yes | `DEMO_FOLDER`, `DEMO_TRACKS`, `demoWaveform`, `demoAudioDetails`, `demoCoverColor`, `loadLocalDemoTracks` → F78 |
| `src/library/favorites.ts` | 44 | yes | `toggleFavorite`, `isFavorite`, `useIsFavorite`, `useFavoriteIds`, `subscribeFavorites` → F83 |
| `src/library/getReady.ts` | 62 | yes | `getLibraryReady`, `useGettingReady`, `GettingReady` → F73 |
| `src/library/leaveOut.check.mjs` | 37 | yes | A self-check script for F58's folder rules; not part of the app |
| `src/library/leaveOut.ts` | 36 | yes | `isLeftOut`, `isOfKind`, `LEAVE_OUT_IDS`, `LeaveOutId` → F58, F59 |
| `src/library/library.ts` | 237 | yes | `loadMusicLibrary` → F51; `canRestoreSavedLibrary`, `readLibraryCache`, `writeLibraryCache`, `saveLibraryCache`, `updateLibraryCache`, `removeLegacyLibraryCaches`, `parseCachedLibrary` → F52; `parseFolderRules` → F56; `formatOf` → F57; `canDeleteTrack`, `deleteTrackFiles` → F76; `parseLibraryView` → F145 |
| `src/library/listSorts.ts` | 31 | yes | `useListSorts`, `setListSort`, `ListSort` → F88 |
| `src/library/lyrics.ts` | 68 | yes | `parseLyrics`, `activeLyricsLine`, `Lyrics`, `LyricsLine` → F74 |
| `src/library/mixCovers.ts` | 33 | yes | `useMixCover`, `setMixCoverPhoto`, `clearMixCover` → F87 |
| `src/library/playlists.ts` | 197 | yes | `usePlaylists`, `createPlaylist`, `renamePlaylist`, `deletePlaylist`, `Playlist` → F79; `addToPlaylist`, `movePlaylistTrack`, `removeFromPlaylist`, `removeFromAllPlaylists` → F80; `setPlaylistCoverTrack`, `setPlaylistCoverPhoto`, `saveCoverPhoto`, `removeCoverFile` → F81 (the last two also serve F69 and F87); `setPlaylistShown`, `shownPlaylists` → F82. Internal: `SHOWN_PLAYLISTS` |
| `src/library/ratings.ts` | 34 | yes | `setRating`, `useRatings`, `Ratings` → F84 |
| `src/library/savedStore.ts` | 92 | yes | `createSavedStore`, `KeyValueStorage` → section 2 (how saved entries behave) |
| `src/library/search.ts` | 310 | yes | `searchLibrary`, `EMPTY_RESULTS`, `SearchSource`, `SearchResults`, `TopResult` → F66; `normalizeSearch`, `searchWords`, `matchesAllWords`, `matchRanges`, `buildSearchIndex`, `searchIndexFor`, `hiddenMatch` → F67. Internal: `matchScore` (its scoring is in F66) |
| `src/library/sortTracks.ts` | 170 | yes | `sortMusicTracks`, `textSortKey`, `sortKindOf`, `directionLabelsFor`, `defaultDirectionFor`, `LibrarySort`, `SortDirection`, `SortKind` → F61; `formatShortDate` → F108 |
| `src/library/trackSpeeds.ts` | 50 | yes | `SPEED_OPTIONS`, `getTrackSpeed`, `useTrackSpeed`, `setTrackSpeed`, `subscribeTrackSpeeds` → F28 |
| `src/library/trackSpots.ts` | 43 | yes | `loadTrackSpots`, `getStartSpot`, `keepSpot` → F29 |
| `src/history/history.ts` | 145 | yes | `loadListeningHistory`, `saveListeningHistory` → F93; `listeningHistoryText` → F120; `replaceListeningHistory` → F121; `listeningHistoryBytes` → F123. Internal: `parseListeningHistory` (its rules are in section 2) |
| `src/history/listens.ts` | 199 | yes | `recordListens` → F89–F91; `useListens`, `getListens`, `subscribeListens` → F89, F93; `clearListens` → F92 |
| `src/history/mixes.ts` | 131 | yes | `getMixes`, `Mix`, `MixId` → F86. Internal: `pickMixCovers` (F87) |
| `src/history/stats.ts` | 545 | yes | `computeStats`, `StatsRange`, `Bucket`, `RankedTrack`, `RankedName`, `ListeningStats` → F95–F100; `listenedSeconds`, `withListenedSeconds` → F90; `visibleListens` → F94; `getStreaks`, `startOfDay`, `dayKey` → F101; `getGoalSummary`, `getDailySeconds` → F102; `getWeek`, `WeekStart` → F103; `getCalendar` → F104; `getLibraryCoverage` → F105; `getRecentTracks` → F106; `peakIndex`, `busiestHours` → F100. Internal: `isSkip` (F97) |
| `src/history/useToday.ts` | 29 | yes | `useToday` → F107 |
| `src/equalizer/equalizerStore.ts` | 148 | yes | `useEqualizer`, `setEqualizerEnabled`, `EqualizerState`, `EqualizerSnapshot` → F110; `useEqualizerLabel` → F115; `editSound`, `applySound`, `startEqualizer` → F111–F113, F116, F117 |
| `src/equalizer/sound.ts` | 111 | yes | `BANDS`, `GAIN_RANGE`, `shortFreq`, `formatDb`, `Sound` → F111; `PRESETS`, `withPreset` → F112; `BASS_BOOST_MAX` → F113; `buildEffects` → F114; `DEFAULT_SOUND`, `parseSound` → F117. Internal: `shapedGains`, `headroom` (F113, F114) |
| `src/equalizer/ui/EqualizerSheets.tsx` | 39 | yes | `PresetSheet` → F119 |
| `src/equalizer/ui/Sliders.tsx` | 317 | yes | `EqSlider`, `BandSliders` → F118 |
| `src/widgets/MuseWidgets.tsx` | 228 | yes | `renderMuseWidget`, `WIDGET_NAMES`, `WidgetName` → F44–F47 |
| `src/widgets/WidgetSync.tsx` | 173 | yes | `WidgetSync` → F49 |
| `src/widgets/state.ts` | 74 | yes | `loadWidgetState`, `saveWidgetState`, `WidgetState` → F49; `setWidgetPlayer`, `getWidgetPlayer`, `WidgetPlayer` → F48. Internal: `EMPTY_WIDGET_STATE` (section 2) |
| `src/widgets/taskHandler.tsx` | 35 | yes | `registerMuseWidgets` → F48, F49 |
| `src/widgets/today.ts` | 20 | yes | `localDay`, `freshForToday` → F47 |
| `src/utils/format.ts` | 188 | yes | `formatTrackDuration`, `formatSleepTimer`, `formatTimeAgo`, `formatListeningTime`, `formatHour`, `percentChange`, `formatBytes`, `formatPlayCount`, `formatSongCount` → F108; `summarizeAudio`, `formatAudioDetails` → F75 |
| `src/utils/greeting.ts` | 11 | yes | `greeting`, `greetingParts` → F109 |
| `src/utils/haptics.ts` | 28 | yes | `hapticSelection`, `hapticImpact`, `hapticSuccess` → F142 |
| `src/utils/useBuiltInSteps.ts` | 53 | yes | `noteTouch`, `whenLeftAlone`, `useBuiltInSteps`, `STEP_MS` → F127 and section 5.4 (smoothness only) |
| `src/utils/useFirstLayout.ts` | 21 | yes | `useFirstLayout` → section 5.4 (smoothness only) |
| `src/utils/useRememberedSize.ts` | 50 | yes | `useRememberedSize`, `PLAYER_SEEK`, `SizeFamily` → section 5.4 (smoothness only) |
| `src/MuseApp.tsx` | 2236 | yes | `MuseApp` → F124–F133, F138–F141, F144, F145; it also wires F2, F3, F17–F19, F36, F41, F51–F60, F76, F94, F102, F106 |
| `src/constants.ts` | 70 | yes | Entry and file names (`FOLDER_RULES_KEY`, `THEME_KEY`, `ACCENT_KEY`, `AMOLED_KEY`, `FULL_SCREEN_KEY`, `LISTENING_HISTORY_KEY`, `LISTENING_HISTORY_FILE_NAME`, `LIBRARY_VIEW_KEY`, `LIBRARY_VERSION_KEY`, `LISTENING_GOAL_KEY`, `LIBRARY_CACHE_FILE_NAME`, `LEGACY_LIBRARY_CACHE_FILE_NAMES`, `LEGACY_LIBRARY_CACHE_KEYS`) → section 2; `LISTENING_GOAL_OPTIONS` → F102; `LIBRARY_SORT_OPTIONS`, `LibrarySortOption` → F61; `TABS`, `DEFAULT_LIBRARY_VIEW` → F125, F145; `MAX_LISTENING_EVENTS` → F89 |
| `src/types.ts` | 68 | yes | `MusicTrack`, `MusicFolder`, `CachedLibrary`, `ListeningEvent`, `LibraryView` → section 2; `RepeatMode` → F13; `Screen` → F126; `Tab` → F127 |
| `App.tsx` | 236 | yes | `App` → F134–F137, F143 |
| `index.ts` | 22 | yes | No exports; start picture and widget registration → F124, F49 |

Read outside the area, only to understand it: `src/settings/backup.ts` (311 lines, in full), `src/settings/backupFormat.ts` (59, in full), `src/settings/preferences.ts` (285, in full), `modules/muse-audio-metadata/index.ts` (413, in full), `files.ts` (204, in full), `effects.ts` (40, in full); parts of `src/screens/SettingsTab.tsx` (backup and restore flow), `src/screens/EqualizerTab.tsx` (which equalizer calls the page makes), `src/components/SleepTimerModal.tsx` (the minute choices), `src/components/CoverSheets.tsx` (the cover choice names), `app.json` (widgets, permissions) and `patches/expo-audio+58.0.11.patch` (the notification link).

Checks done before finishing:
1. Every export of every file above is placed in the table: with a feature, with section 2 or 5, or marked internal.
2. Every `@muse/` entry found in the whole `src` folder, every file and every folder this area writes is in section 2, with those owned by other areas listed apart.
3. Every piece of wording in this area's files is in section 3; wording that this area only passes on (settings rows, sheets) is pointed to where it lives.
4. Every timer, limit and threshold named in this area's files is in section 1.9.

Not checked: nothing was run. What the lock screen, headset and notification buttons really do, and what happens on calls, was read from this area's side only (the engine and its patch belong to the native part); on-screen labels of settings rows were taken from the other areas' files where quoted and not checked row by row.
