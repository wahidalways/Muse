# Muse 2.1.1 — Full player and mini player

This area is everything a listener sees of the song that is playing: the small mini player above the tab bar, the full-screen player with its seven skins, the seek bars and volume sliders, Lyrics and Up Next inside the player, the sheets the player opens (speed, sleep timer, player skin), and the way all of it moves when a song changes or the player opens and closes. It also covers the small shared motion kit (`src/motion`) the whole app borrows its springs, curves and tab-bar folding from.

All paths below are inside `D:\Muse Audio\`. "dp" means Android density-independent points. "Reduce motion" means the phone's own *Remove animations* setting.

## 1. Features

### 1A. Mini player

**1. Mini player bar** — A small bar above the tab bar that shows the song that is loaded: its cover (48 dp, corners 12 dp), the title, one line under it, and Previous, Play/Pause and Next buttons, with a thin progress line along the bottom.
- States: nothing loaded → the bar is not there at all. Long title → it scrolls sideways once, then rests; it does not scroll while paused, while the full player covers it, or while the glass tab bar is folded. Loading (buffering) → a spinner replaces the play icon. A song that cannot play → the line under the title shows the error text in a soft red (#EAA38E) instead of the artist. The line under the title is the first of these that exists: artist, album artist, album, folder name, "Unknown artist".
- Options: Settings › Look › *Bar style* (glass or solid) and *Mini player* (Joined / Floating, shown only for glass) change its shape, see item 2.
- Rules: it disappears once the full player is opaque over it (the opening is a quarter done); its own cover is hidden while the cover is "flying" to the full player, except in the Minimal type skin, which has no big cover to fly to.
- Source: src/player/MiniPlayer.tsx:35, 103–119, 172–230; src/MuseApp.tsx:2072–2091; sizes in src/theme/styles.ts:245–328

**2. The mini player's three shapes** — *Floating*: its own rounded glass card (corners 22 dp) above the tab bar. *Joined*: the top shelf of one glass card it shares with the tabs (68 dp tall, corners 28 dp); in this shape the mini player draws no progress line of its own, the tab bar draws it. *Solid* bar style: a flat full-width block sitting flush on the tab bar with a hairline on top.
- Options: *Mini player* = Joined or Floating (key `miniDock`); Solid bar style always uses the flush block. Joined is only used while a song is loaded and Search is not open.
- Source: src/player/MiniPlayer.tsx:24–33, 138–152, 232–239, 288; src/MuseApp.tsx:425

**3. Progress line on the mini player** — A 2 dp line, 16 dp in from each side and 5 dp above the bottom edge, filled in the accent up to the song's position.
- States: paused → dimmed to 45 %. No known length → empty line. Screen readers hear "{elapsed} played, {left} left", or "Song position" when the length is unknown.
- Gestures and motion: it only ever moves by one whole screen pixel at a time; a timer wakes exactly when the next pixel is due (never sooner than 50 ms, never later than 5 s), and only while music plays and Muse is on screen.
- Rules: the line never steps backwards for a small correction (under 2.5 s); a real jump (seek, new song) moves it at once. Playback speed is taken into account.
- Source: src/player/MiniPlayer.tsx:250–280; src/player/progress.tsx:193–263; src/player/pixelClock.ts:8–47

**4. Tap to open, hold for the song menu** — Tapping the cover/title part opens the full player. Holding it opens the song's menu (the same menu as "⋯" on a song row).
- Rules: screen readers hear "Open full music player for {title} by {artist}".
- Source: src/player/MiniPlayer.tsx:157–170; src/MuseApp.tsx:2083–2085

**5. Previous, Play/Pause and Next on the mini player** — Three buttons at the right: Previous (icon 16), Play or Pause (icon 20, in a 44 dp circle), Next (icon 16).
- States: buffering → spinner in the play button. Labels: "Previous song", "Play song" / "Pause song", "Next song".
- Rules: Previous and Next use the same slide as a swipe (item 6). When Previous will only restart the current song (decided by playback, see Settings › *Previous button*), nothing slides: the progress line jumping back is the only sign.
- Source: src/player/MiniPlayer.tsx:198–230; src/player/useTrackSwipe.ts:208–218

**6. Swipe the mini player sideways to change song** — Drag the cover-and-title part left for the next song, right for the previous one.
- Gestures and motion: starts after 12 dp sideways (gives up if the finger moves 12 dp up or down first). The row follows the finger with growing resistance (rubber-band over 160 dp). On release, finger distance plus the flick's momentum decides: more than 70 dp → the song changes with a short vibration; less → the row springs back (400 ms spring, damping 0.8, carrying the finger's speed).
- Rules: left = next, right = previous. If Previous would only restart the song, the song restarts and the row comes straight back. A new drag is ignored while a change is still in flight.
- Source: src/player/useTrackSwipe.ts:22–33, 188–206, 222–250

**7. How the mini player shows any song change** — Whenever the song changes (swipe, button, a song ending on its own, a pick from a list) the old cover and words slide 48 dp further and fade out in 100 ms, the row swaps to the new song while invisible, and the new song slides in 28 dp from the other side and fades in over 200 ms.
- Rules: the new song is only shown once its cover is ready, but the cover may hold things up for at most 100 ms. If no new song arrives within 600 ms the old one comes back. A change that was not started here (song ended, picked elsewhere) always moves as "next". Skipping away and straight back restores the same row without a swap. The covers of the songs on either side are read ahead so a skip rarely waits. A tag edit on the same song updates the words without any motion.
- Source: src/player/useTrackSwipe.ts:86–186, 285–287

**8. Swipe up on the mini player to pull the full player open** — Dragging the mini player upward drags the full player out of it, following the finger.
- Gestures and motion: starts after 12 dp upward (gives up after 12 dp sideways). On release the player opens if distance plus momentum is more than 30 % of the way; a short vibration marks it. Otherwise it settles shut. The finger's speed is handed to the settling spring.
- Source: src/player/useTrackSwipe.ts:252–278; src/player/playerTransition.ts:62–74

**9. Now-playing row in the folded tab bar** — When the glass tab bar is folded small, its now-playing row uses the same sideways-swipe engine as items 6–7 and the same progress line as item 3. (The upward pull of item 8 is something each user of the engine switches on or leaves out; it is meant to be left out inside anything that scrolls.) After the bar unfolds, the mini player measures its place again 320 ms later so the opening animation starts from the right spot.
- Source: src/player/useTrackSwipe.ts:48–64; src/player/MiniPlayer.tsx:33, 128–136; drawn by src/components/BottomTabs.tsx (other area)

### 1B. Opening and closing the full player

**10. Opening: the mini player grows into the full player** — The full player rises out of the mini player's own card: the card widens from the mini player's width to the screen's, moves up, and becomes solid during the first quarter of the way; the cover "flies" from the small cover to the big one (its corners easing from 12 dp to the skin's radius); the rest of the player's content fades in between 45 % and 95 % of the way.
- States: Minimal type has no flying cover. Vinyl's flying cover stays round. When there is no mini player on screen (measured size zero) the player rises from the bottom of the screen and the cover rides up with it.
- Gestures and motion: one value from 0 (mini) to 1 (full) drives everything; it settles on a spring with no overshoot (critically damped, about 360 ms), following the phone's Reduce motion setting. Behind it the app is covered by a black veil up to 45 %.
- Rules: the distance travelled is from the mini card's top to the top of the screen, or the screen's height when there is no mini card.
- Source: src/player/FullPlayer.tsx:350–354, 417–450, 774–804; src/player/playerTransition.ts:18–74

**11. Closing: chevron, drag down, or Back** — The down-chevron at top left ("Collapse full player") closes the player. So does dragging the player down, or the phone's Back button/gesture.
- Gestures and motion: the drag starts after 12 dp downward (gives up after 14 dp sideways) and the whole player follows the finger; pulling upward past fully open stretches with resistance. On release it closes if distance plus momentum is more than 30 % of the way (short vibration), otherwise it springs back open; the finger's speed carries into the spring.
- Rules: Back first leaves Lyrics / Up Next and returns to the cover; only a second Back closes the player. While a finger is dragging a row in Up Next, the drag-down-to-close is switched off so the two never fight.
- Source: src/player/FullPlayer.tsx:383–415, 701–711, 1216–1230; src/player/UpNextList.tsx:62

**12. The player is kept ready while closed** — The full player is built once a song is loaded and stays built, invisible, while closed, so opening it is instant. Closed, it takes no touches and screen readers skip it.
- Rules: each time it closes it goes back to the cover (not Lyrics / Up Next), and any open menu or sheet from it is dismissed. Nothing inside animates or ticks while it is closed (titles stop scrolling, seek bars stand still, the sleep countdown stops redrawing).
- Source: src/player/FullPlayer.tsx:260–265, 374–380, 1159–1172; src/MuseApp.tsx:2112–2140

### 1C. Full player: parts every skin has
(The numbers given are the Classic skin's; section 1H lists what each skin changes.)

**13. Header row** — Top row, 56 dp tall: the close chevron on the left, "PLAYING FROM" with the source's name under it in the middle (for example an album, playlist or "Library"), and a "⋯" button on the right ("Song and player options").
- States: no known source → just "NOW PLAYING". Screen readers hear "Playing from {source}" or "Now playing".
- Source: src/player/FullPlayer.tsx:1216–1264; src/player/playerFrame.ts:13; src/theme/styles.ts:373–415

**14. Cover** — The song's picture, as large as the screen allows: the smaller of (screen width − 48), 520, and what the height leaves after the controls, never under 160 dp. Corners are 8.5 % of its size (between 10 and 24 dp), with a soft shadow.
- States: no picture in the file → Muse's own generated art (Settings › Look, other area). Settings › *Best cover in the file* and the cover style are respected.
- Source: src/player/FullPlayer.tsx:285, 323–340, 925–968; src/player/playerFrame.ts:41

**15. Hold the cover to see it full size** — Pressing and holding the cover for one second opens the full-size cover viewer. Screen readers hear "Cover of {title}".
- Source: src/player/FullPlayer.tsx:925–940; hold timing in src/components/HoldToView.tsx:21 (other area)

**16. Shrink cover when paused** — With this setting on, the cover shrinks to 86 % while paused and springs back on play (500 ms spring, damping 0.72).
- Options: Settings › Player › *Shrink cover when paused*, default off.
- Rules: opening the player never animates it; it starts at the size it should have.
- Source: src/player/FullPlayer.tsx:105–107, 657–663

**17. Title** — The song's title, 24 pt bold, on one line.
- States: too long → it scrolls sideways once and rests; it does not scroll while paused, while Lyrics / Up Next shows, or while the player is closed.
- Source: src/player/FullPlayer.tsx:905–922; src/theme/styles.ts:433–439

**18. Artist and album links** — Under the title: the artist, a " · ", and the album. Tapping the artist opens that artist's page; tapping the album opens the album. A light tick is felt on tap.
- States: no artist → "Unknown artist" (not a link). No album → the artist alone. Screen readers get the actions "Go to {artist}" and "Go to {album}".
- Source: src/player/FullPlayer.tsx:634–637, 816–844

**19. Favourite heart** — A heart to the right of the title adds the song to, or removes it from, favourites.
- Source: src/player/FullPlayer.tsx:811–815; button in src/components/FavoriteButton (other area)

**20. Details line under the artist (Audio details and Play count)** — One line: a badge with the file format, the technical specs joined by " · " (for example "24-bit · 96 kHz · 4,608 kbps"), and at the right end the number of plays with a small repeat mark. Tapping the line opens Song info.
- States: lossless or Hi-Res file → the format and the quality word (in capitals) sit together in a red seal, red whatever the accent colour. Lossy file → a plain outlined format badge. Details still being read, or both settings off → the line's room is kept empty so nothing below moves. Details that arrive after the title fade in over 200 ms; details known in time simply appear with the title. Play count uses thousands separators ("1,234").
- Options: Settings › Player › *Audio details* (default on) and *Play count* (default on).
- Rules: screen readers hear format, quality, specs and "{n} plays", with the hint "Opens song info".
- Source: src/player/FullPlayer.tsx:864–903, 639–655; src/player/DetailsMarks.tsx:9–35; src/theme/styles.ts:547–628

**21. A song that cannot play** — The details line is replaced by the reason, in soft red, and a "Skip" button that goes to the next song.
- States: "Skip" only shows when there is a next song to go to. Screen readers are told the error as it appears; the button reads "Skip to the next song".
- Source: src/player/FullPlayer.tsx:847–863; src/theme/styles.ts:1255–1268

**22. Cover color wash** — A hint of the cover's main colour at the top of the player, fading into the background.
- States: grey or near-grey covers (colourfulness under 0.12) → no wash. Muse's generated art → the wash uses that art's own hue. Setting off → plain background.
- Options: Settings › Player › *Cover color wash*, default on.
- Gestures and motion: a new song's wash fades in over 800 ms while the old one fades out over 800 ms. The old wash is held until the new song's colour is known, so it blends from one colour to the next, never through "no colour".
- Rules: the Sleeve skin does not use the wash (its whole background is the cover's colour). The colour of the next and previous songs is read ahead.
- Source: src/player/FullPlayer.tsx:92–93, 99, 536–578, 608–625, 1184–1195

**23. Seek bar: Wave** — A line that ripples gently in the part already played and is flat ahead, with a small upright handle at the position and a dot at the far end.
- States: paused, Reduce motion, or player not showing → the ripple flattens into a straight line (over 420 ms) and stands still; it grows back the same way on play. It also flattens while being dragged. Held → the handle narrows to half width and grows 12 % taller (120 ms). The end dot hides when the handle reaches it.
- Gestures and motion: drag (starts after 6 dp sideways, gives up after 12 dp up/down) or tap anywhere to move. The song jumps once, when the finger lifts; a cancelled drag puts the handle back. While dragging, a small bubble with the time rises 6 dp above the handle and grows from 85 % to full size (kept at least 24 dp from each edge). The ripple travels one full cycle every 1.8 s; its height is 3.2 dp, one wave every 30 dp, easing in over the first 10 dp and out over the last 14 dp; stroke 4 dp; handle 28 × 4 dp; touch area 44 dp tall.
- Rules: a smaller copy of this bar (22 dp tall, stroke 3 dp, ripple 2.2 dp every 22 dp, handle 16 × 3 dp, touch area widened 14 dp above and below, no time bubble) is what the Home tab's now-playing card uses.
- Options: chosen per skin in the Player skin sheet or Settings › Player › *Seek bar*. It is the default in Classic, Full-bleed and Vinyl.
- Source: src/player/progress.tsx:269–272, 356–368, 486–494, 591–602, 677, 812

**24. Seek bar: Straight** — The same bar as Wave but a still, plain line.
- Options: default in Minimal type. (In Sleeve and Instrument "Straight" means their own ruler and tape scale, items 79 and 83.)
- Source: src/player/progress.tsx:812; src/player/PlayerSkinSheet.tsx:49–70

**25. Seek bar: Waveform** — The song's own loudness shape drawn as 120 fine upright bars standing on a line, with a soft reflection underneath; the played part is in the accent up to a slim playhead.
- States: shape not measured yet → while the player is showing, the last song's shape stays until the new one is ready; if a file cannot be measured → a plain hairline with a short playhead. 
- Gestures and motion: drag (6 dp / 12 dp as above) or tap. While dragging, a "loupe" (84 × 52 dp, corners 16 dp) rises above the finger showing the moment under it magnified 2.6 times; it may overhang the bar's ends by 8 dp; it fades and grows in over 220 ms. A tap makes the playhead glide to the spot in 260 ms (the music jumps at once). A jump back to the start (new song, Repeat one, Previous) glides home in 300 ms. On a song change the old shape sinks into the line (140 ms) and the new one rises from it (560 ms in all). Opening the player, or coming back from Lyrics / Up Next, makes the shape rise out of the line with a slight overshoot (420 ms). With Reduce motion none of these extras play.
- Rules: quiet songs are scaled up so they still fill the height (up to 2.2 times). The shape is measured once per song and kept on the phone (item 88). Default in Lens.
- Source: src/player/skins/lens/LensSeek.tsx:31–65, 106–363; src/player/skins/lens/look.ts:99–155; src/player/waveform.ts:123–177

**26. Times under the seek bar, and the End time tap** — Elapsed time on the left; on the right the song's length. Tapping the right-hand time switches it between the length and the time left (shown with a minus sign), with a light tick. While dragging the seek bar, the left time shows where you are dragging to and turns brighter.
- Options: the same choice is in Settings › Player › *End time* ("You can also tap it in the player"); default is the song's length. The tap saves the setting.
- Rules: times read m:ss, or h:mm:ss past an hour. Screen readers hear "{time} left" or "Length {time}", with the hint "Shows the song length" / "Shows the time left".
- Source: src/player/progress.tsx:751–794; src/player/skins/lens/LensSeek.tsx:393–447; format in src/utils/format.ts:4

**27. Seek bar for screen readers** — Every seek bar is announced as an adjustable control named "Song position" with the value "{elapsed} of {length}", and offers "Forward 10 seconds" and "Back 10 seconds".
- Source: src/player/progress.tsx:725–739; src/player/skins/lens/LensSeek.tsx:409–427; src/player/skins/sleeve/progress.tsx:312–331; src/player/skins/instrument/Scale.tsx:376–391

**28. How the position glides** — The position does not tick once a second: it glides continuously at the song's real speed (including the per-song playback speed), and is only re-aimed when the player's once-a-second report shows it has drifted more than 0.35 s.
- Rules: a small drift is caught up smoothly (at least 800 ms; longer for bigger drift); a jump of more than 2.5 s moves at once. It keeps gliding under Reduce motion (it is a readout, not decoration). It stands still while paused, while being dragged, and while not on screen.
- Source: src/player/progress.tsx:51–169, 178–184

**29. Shuffle** — Left-most control. Tap to turn shuffle on or off; on, the icon takes the accent colour and a small dot appears under it.
- Rules: labels "Turn shuffle on" / "Turn shuffle off".
- Source: src/player/FullPlayer.tsx:1309–1325; src/theme/styles.ts:832–845

**30. Previous and Next** — Skip buttons either side of Play (56 dp circles). They start the song-change motion of item 44 at once.
- Rules: labels "Previous song" / "Next song". Whether Previous restarts the song or goes back is decided by playback (Settings › *Previous button*).
- Source: src/player/FullPlayer.tsx:1326–1352

**31. Play / Pause** — The large round button in the middle (72 dp).
- States: buffering → a spinner. Labels "Play song" / "Pause song".
- Options: Settings › Player › *Play button*: Accent (in the accent colour, default) or Neutral (white in dark mode, black in light; in Sleeve "in the sleeve's own ink").
- Source: src/player/FullPlayer.tsx:1333–1345; src/theme/styles.ts:1237–1254

**32. Repeat** — Right-most control. Each tap moves through off → repeat all → repeat one. On, it takes the accent and the dot; repeat one shows a "1".
- Rules: labels "Repeat off" / "Repeat all" / "Repeat one".
- Source: src/player/FullPlayer.tsx:1353–1367

**33. Volume slider (how every look behaves)** — An optional row under the controls: a speaker icon and a slider that sets the phone's media volume from 0 to 100.
- States: speaker icon shows a cross at 0, one wave up to 50, two waves above. Setting off → the row's 40 dp of room is still kept, so switching it on or off moves nothing. Not available in Expo Go (development only).
- Options: Settings › Player › *Volume slider*, default off; its note reads "Moves the phone's media volume". The look (Line / Bar / Lamps) is chosen per skin.
- Gestures and motion: touch or drag anywhere on it, it reacts at once with no dead zone; the touch area reaches 14 dp above and below. The number is shown while you hold it and for at least 400 ms (in over 90 ms, out over 120 ms). While dragging, a light tick is felt each time a multiple of 10 % is crossed, and a firmer one at 0, 50 and 100. A change made elsewhere (the phone's volume keys) glides the slider there in 120 ms.
- Rules: see item 89 for how 100 levels are reached on a phone with only 15 or 30 steps. Screen readers: adjustable "Volume", value "{n} percent", steps of 10.
- Source: src/player/volumeControl.tsx:27–40, 118–128, 180–226, 262–324, 391–412; src/player/FullPlayer.tsx:280–283, 1370–1380

**34. Volume look: Line** — A thin 4 dp line with a round 18 dp thumb. Under a finger the line doubles in thickness, the thumb grows, and a bubble with the number rises above it.
- Options: default look in every skin except Instrument. (In Sleeve "Line" is its own printed rule, item 80.)
- Source: src/player/VolumeSlider.tsx:12–27, 53–83; src/theme/styles.ts:448–518

**35. Volume look: Bar** — A solid 12 dp pill filled in the accent to the level; under a finger it grows to 18 dp and the number bubble shows. The 10 % ticks are felt.
- Rules: the number's text is white or near-black, whichever reads better on the accent.
- Source: src/player/VolumeSlider.tsx:112–139; src/theme/styles.ts:519–534

**36. Volume look: Lamps** — A row of 24 small lamps in a soft sunken well, lit in the accent up to the level, with the number at the right end.
- Source: src/player/VolumeSlider.tsx:89–105; src/player/volumeControl.tsx:329–360

**37. Bottom bar: Lyrics** — Left button of the bottom bar. Opens the song's lyrics in place of the cover; tapping it again returns to the cover. When showing, the button sits on a soft accent pill.
- States: this song has no lyrics → the button is dimmed and tapping it shows the message "No lyrics in this file" / "Lyrics in a song's tags show up here" instead of opening. Screen readers: "Lyrics", or "Lyrics, none in this song".
- Source: src/player/FullPlayer.tsx:713–720, 1430–1440, 1540–1560

**38. Bottom bar: Speed** — A chip showing this song's speed, for example "1×". Opens the Speed sheet (item 66). It turns accent-coloured when the speed is not 1×.
- Rules: screen readers: "Speed for this song, {n} times".
- Source: src/player/FullPlayer.tsx:1441–1450, 1540–1556

**39. Bottom bar: Sleep timer** — A moon. Opens the Sleep timer sheet (item 67). While a timer runs it shows the time left as mm:ss, counting down each second, or "Song end".
- Rules: screen readers: "Sleep timer, off", "Sleep timer, {time} left", or "Sleep timer, pauses when this song ends". The other buttons do not shift when the label appears.
- Source: src/player/FullPlayer.tsx:1451–1458, 1563–1587; src/player/useSecondsLeft.ts:13; src/player/skins/BarSlot.tsx:11

**40. Bottom bar: Up Next** — Right button. Opens the Up Next list in place of the cover; tapping again returns to the cover.
- Rules: screen readers: "Up Next, {n} songs" where n is the number of songs after this one.
- Source: src/player/FullPlayer.tsx:632, 1459–1468

**41. Nothing jumps** — The player is laid out so that turning options on or off, or a song with more or fewer details, never moves the controls: the details line, the volume row, the album line (Minimal type) and the speed/sleep buttons all keep their room when empty. Spare height is shared out as even gaps (up to 28 dp each) between the title, seek bar, controls and bottom bar.
- Source: src/player/FullPlayer.tsx:297–319, 900–903, 1370–1380; src/player/playerFrame.ts:16–52

**42. What is read for each song, and read ahead** — For the song showing, the player reads its audio details (if that setting is on), its lyrics, and its cover colour (if the wash is on), and shows them together. If the player is still opening it waits for the opening to finish (360 ms) so they land in one go.
- Rules: audio details are also read 250 ms after a song starts even with the player closed, so they are there when it opens. For the next and the previous song, details and colour are read ahead (after 400 ms of calm), and with the Waveform seek bar the shapes of the next four songs and the previous one are measured ahead. The last 32 songs' details are kept in memory.
- Source: src/player/FullPlayer.tsx:97, 536–607; src/player/readAhead.ts:12–56

### 1D. Changing song inside the full player

**43. Swipe the cover sideways** — Drag the cover (and, in most skins, the words under it) left for the next song, right for the previous one. The cover follows the finger.
- Gestures and motion: starts after 12 dp sideways (gives up after 12 dp up/down), then the cover follows the finger exactly. On release, distance plus momentum over 70 dp changes the song: a short vibration, and the thrown cover drifts 32 dp further (140 ms) while the next song gets ready. Otherwise it springs back (400 ms spring, damping 0.8, carrying the finger's speed).
- Rules: left = next, right = previous. Only works on the cover view, not in Lyrics / Up Next. A new swipe is ignored while a change is still in flight, so one throw is one skip. If Previous would only restart the song, the song restarts and the cover comes straight back.
- Source: src/player/SongStage.tsx:13–22, 286–299, 367–394; src/player/FullPlayer.tsx:272, 1266–1275

**44. Skip buttons (and songs that change on their own) lean the cover** — Pressing Next or Previous makes the song on screen lean 30 dp away at once and keep drifting, slower and slower (600 ms), until the next one is ready, so a busy moment reads as the start of the change and never as a freeze. A song that ends by itself, or one picked from somewhere else, leans the same way (as "next").
- Rules: a Previous that only restarts the song does not move anything; the seek bar jumping to the start says enough.
- Source: src/player/SongStage.tsx:14–19, 64–70, 227–233, 349–365

**45. Hand-off rules** — The old song stays on screen until the new one is ready; nothing ever goes blank.
- Rules: the new cover may hold the change up for at most 100 ms. When the next song's cover is already loaded, the new song is shown first and playback is told to move a moment later, so the motion never waits for playback. If playback has not reached the new song within 2 s, the song playback is really on comes back and any taps made meanwhile are dropped. Taps made while a change is in flight are counted (Next +1, Previous −1) and applied in one go when it lands: three quick Nexts make one more change straight to the third song; as many back as forward changes nothing and the song settles back. At most two leaving covers are kept on screen at once. With the player closed, or Lyrics / Up Next showing, the song swaps with no motion. The covers of the songs either side are loaded ahead. A tag edit on the same song updates the words with no motion.
- Source: src/player/SongStage.tsx:55–60, 88–347, 396–399

**46. The six ways a song change can look** — Each skin picks one for its cover and one for its words (see 1H):
- *Slide* (Classic, Vinyl, Minimal type's words): old goes out 56 dp and fades (240 ms / fade 200 ms), new comes in from 40 dp on the other side (320 ms, shown over 240 ms). Vinyl's record also rolls as it slides.
- *Fade* (Full-bleed): a plain cross-fade.
- *Lift* (Sleeve's cover): Next pulls the old sleeve 110 dp up and away (320 ms, fading over 220 ms after an 80 ms wait) off the one under it, which comes forward from 94 % size (380 ms). Previous does the reverse: the last sleeve is put back on top.
- *Rise* (the words in Lens, Sleeve, Instrument): the old words move 8 dp up and fade out in 150 ms; the new words rise 14 dp into place over 360 ms after a 70 ms wait. The other way round for Previous.
- *Deck* (Lens's cover): the old cover sinks 29 dp into the glass deck (220 ms, shrinking to 94 %); the new one rises 52 dp out of it from 93 % size with a slight overshoot (520 ms, after 80 ms).
- *Window* (Instrument's cover): the picture slides through a fixed window, old out and new in, over 420 ms.
- Rules: a finger swipe always slides sideways whatever the look (except Window, and Deck's new cover still rises). The lean of item 44 follows the look: Lift leans upward, Rise leans 40 % as far, Deck sinks half as far, Window does not lean.
- Source: src/player/SongStage.tsx:13–60, 415–693

**47. Song changes with Reduce motion** — With the phone's Remove animations on, every song change is a simple fade with no travel, in every skin. (In Instrument the new picture fades in over the old one rather than cross-fading, so the window's dark back never shows through.)
- Source: src/player/SongStage.tsx:84–85, 432–444; src/player/FullPlayer.tsx:248, 272

### 1E. Lyrics inside the player

**48. Switching to Lyrics or Up Next in place** — The cover flies up and shrinks into a small thumbnail in a new top row, the title and controls fade out and drop 10 dp, and the pane fades in and slides up 14 dp; all in 340 ms (curve bezier 0.3, 0.9, 0.25, 1; follows Reduce motion). The bottom bar stays. Going back reverses it.
- Rules: a light tick is felt. Tapping the other bar button switches straight from Lyrics to Up Next. The Up Next list is first built 650 ms after the player's first opening and then kept ready; Lyrics is only built while showing.
- Source: src/player/FullPlayer.tsx:109–112, 358–364, 665–768, 1065–1084

**49. Top row while Lyrics or Up Next shows** — A compact row: the cover thumbnail (56 dp, corners 10 dp), the title on one line (it does not scroll here), the artist (or "Unknown artist"), a small Play/Pause button (44 dp, in the Play button's colours), and a thin 3 dp progress line under the row.
- States: Vinyl shows a small round record as the thumbnail. In Minimal type the thumbnail fades in with the pane instead of flying. The progress line is only drawn while the pane is showing and the player is open.
- Source: src/player/FullPlayer.tsx:1393–1425, 1524–1537; src/theme/styles.ts:993–1031

**50. Synced lyrics** — Lyrics with timings show as large lines (26 pt, bold); the line being sung is at full strength, the others at 32 %. The view scrolls by itself to keep the current line about 30 % down from the top.
- States: an empty (instrumental) line shows "♪", read to screen readers as "Instrumental". A note at the end reads "From the song file. Tap a line to play from there."
- Gestures and motion: tap a line to play from that line (light tick; hint "Plays from this line"). Scrolling by hand pauses the automatic following for 2.5 s.
- Rules: the wait for the next line allows for the song's playback speed. Skins can add a small time in front of each line.
- Source: src/player/LyricsView.tsx:12, 49–176; src/theme/styles.ts:1032–1058

**51. Plain lyrics** — Lyrics without timings show as one scrolling text (18 pt) that can be selected and copied.
- Source: src/player/LyricsView.tsx:37–45

**52. No lyrics** — Shows "No lyrics in this file" and "Lyrics saved in a song's tags show up here." (Normally not reached, because the Lyrics button refuses to open for a song without lyrics; it is seen when the song changes to one without lyrics while Lyrics is open.)
- Source: src/player/LyricsView.tsx:29–36; src/player/FullPlayer.tsx:713–716

### 1F. Up Next inside the player

**53. The Up Next list** — One scrolling list: a folded "Played before" row, the song playing now, a heading "Up Next" with the queue's controls, then the songs to come.
- Rules: every visit starts folded and scrolled to the top. Rows are 64 dp tall. Each row shows cover (46 dp), title, artist (or folder name), and the song's length when known. A song can be in the queue twice. The list fades in over 160 ms once its first screen is built. While Lyrics shows instead, the hidden list is not redrawn or recoloured. If the player closes or goes back to the cover while the "⋯" sheet is up, the sheet goes too.
- Source: src/player/QueuePane.tsx:52–65, 89–142, 170–177, 186–309, 396–401; src/theme/styles.ts:1073–1153

**54. Played before** — A slim row "Played before" that unfolds the songs played recently (up to 30, oldest at the top, the latest just above the song playing), dimmed to 42 %; folded again with "Hide played". Tapping a played song plays it again (light tick).
- States: no recent songs → the row is not shown.
- Rules: the song playing now is left out of this list. Screen readers: "Show played songs" / "Hide played songs"; each played row reads "Play {title} again".
- Source: src/player/QueuePane.tsx:28, 186–235

**55. The song playing now** — Shown on a soft accent pill with small moving bars over its cover and its title in the accent; it cannot be tapped. Reads "Now playing, {title}".
- Source: src/player/QueuePane.tsx:83–87, 205–242

**56. Heading row: Shuffle, Repeat and More** — Next to "Up Next": a shuffle button, a repeat button (same three states as item 32), and a "⋯" button "More for Up Next: save as playlist, clear".
- States: "⋯" only shows when at least one song is waiting. The Instrument skin also shows, beside the heading, the total length of the songs still to come.
- Rules: the shuffle button is announced as a switch named "Shuffle"; repeat as "Repeat off" / "Repeat all" / "Repeat one".
- Source: src/player/QueuePane.tsx:99–103, 243–281

**57. Save Up Next as a playlist** — "⋯" → a sheet headed "UP NEXT" with the number of songs → "Save as playlist" → a name box titled "Save Up Next", pre-filled "Up Next", with the button "Save playlist". Saves the current song and everything after it as a new playlist. Confirms with "Saved as playlist" and "{name} · {n} songs".
- Source: src/player/QueuePane.tsx:179–184, 344–372

**58. Clear Up Next** — "⋯" → "Clear Up Next" (shown as a destructive action) removes every waiting song at once; confirms with "Up Next cleared".
- Rules: there is no "are you sure" step. A light tick is felt.
- Source: src/player/QueuePane.tsx:352–362

**59. Tap a song in Up Next to play it now** — Jumps straight to that song.
- Source: src/player/UpNextList.tsx:471, 612–632

**60. Hold and drag to reorder** — Hold a waiting song for 300 ms (or grab its handle at the right, which picks up at once) and drag it up or down; the other rows make way.
- Gestures and motion: on pick-up a firm vibration, the row lifts (scale 1.04, shadow; spring 320 ms, damping 0.6); a light tick for each place crossed; neighbours slide aside (spring 300 ms, damping 0.82); on release it drops into place (spring 320 ms, no bounce). Within 72 dp of the list's top or bottom edge the list scrolls by itself, up to 1100 dp per second.
- Rules: the list cannot be scrolled by hand while a song is held. If the song playing ends in the middle of a drag (which shifts the list), the held song is let go.
- Source: src/player/UpNextList.tsx:25–55, 98–345, 351; src/player/QueuePane.tsx:166–169, 328

**61. Swipe left to remove** — Drag a waiting song left; a "Remove" strip shows behind it. Released with distance plus momentum over 110 dp, the row slides off, a vibration is felt, the gap closes in 150 ms and the song is removed.
- Gestures and motion: starts after 14 dp sideways (gives up after 10 dp up/down).
- Source: src/player/UpNextList.tsx:527–558, 591–611

**62. Nothing in Up Next** — Under the heading: "Nothing after this song. Swipe songs in Library to add them."
- Source: src/player/QueuePane.tsx:301–309

**63. Up Next for screen readers** — Each waiting song reads "Play now: {title} by {artist}" with the hint "Hold and drag to move it", and offers the actions "Move up", "Move down" and "Remove from Up Next".
- Source: src/player/UpNextList.tsx:612–632

**64. The Up Next list on the More tab** — The same rows, drag-to-reorder and swipe-to-remove are used by the More tab's Up Next list, with 60 dp rows on cards.
- Source: src/player/UpNextList.tsx:26, 408–465; used by src/screens/MoreTab.tsx (other area)

### 1G. Menus and sheets opened from the player

**65. Song and player options ("⋯")** — Opens the usual song menu for the song playing, with an extra section headed "PLAYER": "Equalizer" (shows the current preset's name; closes the player and opens the Equalizer) and "Player skin" (shows the current skin's name; opens the skin sheet 260 ms later, once the menu has gone). Deleting the song from here is supported. "Song info" (opened from the details line, a title, the obi or the readout) is this same menu opened straight on its info view.
- Rules: Song info always shows the play count, even when *Play count* is switched off for the player.
- Source: src/player/FullPlayer.tsx:101, 274–276, 1473–1494, 1669–1698; menu itself in src/components/SongMenu (other area)

**66. Speed sheet** — Headed "PLAYBACK" / "Speed" / "For {title}". Six choices as radio rows: 0.5× "Half speed", 0.75× "A little slower", 1× "Normal", 1.25× "A little faster", 1.5× "Faster", 2× "Twice as fast". A choice applies at once and the sheet stays open; "Done" closes it. Note: "Saved for this song only. Voices keep their normal pitch."
- Rules: the speed is remembered per song. A light tick on each choice.
- Source: src/player/FullPlayer.tsx:1589–1663; choices in src/library/trackSpeeds.ts:6 (other area)

**67. Sleep timer sheet** — Headed "PLAYBACK" / "Sleep timer", with a "×" close button and the line "Pause your music after a set time." Choices: "15 min", "30 min", "45 min", "1 hour", "End of this song".
- States: a timer running → a card "Pauses in {mm:ss}" or "Pauses when this song ends", and the bottom button reads "Turn off timer"; no timer → the bottom button reads "Not now".
- Source: src/player/SleepTimerModal.tsx:13–131; shown by src/MuseApp.tsx:2152–2160; timing itself lives in playback (other area)

**68. Player skin sheet** — Headed "PLAYER SKIN" / "Choose a skin". A sideways pager of live-looking previews, one per skin, in this order: Classic, Lens, Full-bleed, Vinyl, Minimal type, Sleeve, Instrument. Under it the skin's name and one-line description, "IN USE" on the current one, a row of name chips, a *Seek bar* choice (Wave / Straight / Waveform) with a one-line description, a *Volume slider* choice (Line / Bar / Lamps, only when the volume slider is switched on), and one button.
- States: the button reads "Use {skin}" for a different skin, "Save" when only the seek bar or volume choice changed on the skin in use, and "Keep {skin}" when nothing changed.
- Gestures and motion: swipe between previews (they snap; neighbours are shown smaller at 92 % and half faded); tapping a chip scrolls to it. Previews are built one after another once the sheet has risen (340 ms, then one every 16 ms) so the sheet opens fast.
- Rules: choosing in the sheet changes the preview only; nothing is saved until the button. Only the skin being saved keeps its seek-bar and volume choice; choices tried on other skins are dropped. One confirmation follows, whichever fits: "Player skin changed" (with the skin's name), "Seek bar and volume slider changed" (with the skin's name), "Seek bar changed" (with "{bar} in {skin}"), or "Volume slider changed" (with "{look} in {skin}"). Opened from the player's "⋯", from Settings › Player, and from the "what's new" prompt after an update.
- Source: src/player/PlayerSkinSheet.tsx:38–70, 106–357, 360

**69. Skin previews** — A small, still picture of each skin showing either the song playing or a sample song ("Harbour Lights" by "Nadia Dune", 3:34) when nothing is loaded. Used in the skin sheet, in Settings › Player and in first-run setup. The preview's bottom bar reads "Lyrics", "1×", a moon and "Up Next"; its header reads "PLAYING FROM" / "Library".
- Source: src/player/PlayerSkinSheet.tsx:81–100, 402–630; src/player/progress.tsx:818–876; src/player/skins/lens/LensSeek.tsx:452–581; per-skin previews in src/player/skins/*/index.tsx and src/player/skins/instrument/Preview.tsx

### 1H. The seven skins: what each one changes
The mini player looks the same in every skin. The only thing a skin changes there is the cover's flight when the player opens (none in Minimal type; the flying picture takes the skin's cover size and corner shape). The Speed, Sleep timer and Player skin sheets, the "⋯" menu, and the rules of Lyrics and Up Next are the same in all skins; only their type and colours change in Lens, Sleeve and Instrument.

**70. Classic** ("Big cover, controls below") — The layout described in 1C.
- Layout: header; square cover with rounded corners (8.5 % of its size, 10–24 dp) and a soft shadow; title with heart; artist · album; details line; seek bar; five controls; volume row; bottom bar.
- Defaults: seek bar Wave; volume look Line.
- Cover: hold to view; shrinks on pause if that setting is on; flies from the mini player with corners easing from 12 dp.
- Song change: cover and words both Slide; the swipe works on the cover and the words.
- Source: src/player/FullPlayer.tsx:905–969, 1041–1059, 1212–1470

**71. Full-bleed** ("Cover edge to edge") — The cover fills the screen's width and reaches up behind the header to the very top of the screen, with square corners.
- Layout: the header floats over the cover: its middle text is hidden and its two buttons sit on dark see-through circles. A small capital line "PLAYING FROM {SOURCE}" (or "NOW PLAYING") sits above the title instead. The title is larger (28 pt). Spare height is shared four ways (above the title and in the three gaps) rather than capped at 28 dp.
- Defaults: seek bar Wave; volume look Line.
- Cover: its size is the smaller of the screen's width and (Classic's cover + the header's height + the top inset). The flying cover has square corners.
- Song change: the cover cross-fades (Fade); the words Slide.
- Source: src/player/FullPlayer.tsx:311–340, 807, 906–911, 924–950, 1049–1053, 1229–1259; src/theme/styles.ts:870–896

**72. Vinyl** ("A record that turns") — The cover becomes the round label in the middle of a black record with grooves and a lamp's reflection.
- Layout: as Classic, with the record at 92 % of Classic's cover size and a deeper shadow. The label is 42 % of the record's width.
- States: the label turns one full turn every 7.2 s, only while music plays, the player is open on the cover, and Reduce motion is off; when it stops it holds its angle. The record's light is a soft shade of the cover's colour when *Cover color wash* is on, and white when it is off or the cover is grey. The record is black in both light and dark mode.
- Defaults: seek bar Wave; volume look Line.
- Cover: hold to view; the flying cover and the Lyrics / Up Next thumbnail are round (a small record).
- Song change: Slide, and the record rolls as it slides (it turns by the distance moved divided by its radius).
- Source: src/player/FullPlayer.tsx:114–118, 627, 724–735, 934–961, 1399–1403; src/player/VinylDisc.tsx:11–87; src/player/vinylLook.ts:1–51

**73. Minimal type** ("No picture, just the title") — No cover at all: the title is set as large as the space allows.
- Layout: the title fills the area from the header down, in the largest of five sizes (88, 72, 56, 40, 32 pt) that fits, on up to 8 balanced lines (line height 1.02, letters set slightly tight at −0.032 em), ending in "…" if still too long. Above the controls: the artist (17 pt) and the album on a line of its own, with the heart beside them, then the details line. A song without an album keeps the album line's room.
- Gestures: tap the title → Song info; hold the title → the full-size cover viewer (hint: "Opens song info. Hold to see the cover"). Artist and album are separate links.
- Rules: the phone's large-text setting enlarges it by at most 1.3 times. No cover flies from the mini player, and the mini player keeps showing its own cover during the opening. The Lyrics / Up Next thumbnail still shows the cover but does not fly.
- Defaults: seek bar Straight; volume look Line. No extra gaps between the control groups.
- Song change: the title and the words Slide.
- Source: src/player/FullPlayer.tsx:116, 313–314, 971–1039, 1399; src/player/minimalType.ts:6–79; src/player/MiniPlayer.tsx:116; src/theme/styles.ts:897–936

**74. Lens** ("A clear lens rides the song's waveform") — A glass "deck" holds the words and every control, with the cover resting on the deck's top edge and everything on one left edge. Pure black background in dark mode (#000000), light grey in light mode (#EDEDF0). Own typeface (Roboto Flex).
- Layout: header in sentence case ("Playing from" small, the source under it; or "Now playing"), with its own icons. Cover: the smaller of (content width − 16) and Classic's size, corners 18 dp, shadow and a thin edge, overlapping the deck by 30 dp. In the deck (corners 30 dp): title (scrolls once; tap → Song info), artist · album links, heart, the details line (same seal, specs and play count; tap → Song info), seek bar, controls, volume, bottom bar. Spare height opens three gaps of up to 28 dp (title–seek, seek–controls, controls–bar); at least 12 dp stays above the cover.
- Controls: Shuffle and Repeat are 48 dp circles that fill with a soft accent when on (repeat one adds a "1"); Play is a 68 dp circle with a soft shadow, following the *Play button* setting.
- Bottom bar: "Lyrics", "{speed}×", a moon with "Off" / the time left / "Song end", and "Up Next". On phones narrower than 384 dp the word "Off" and the words "Up Next" are dropped (icons stay). Showing = soft accent pill; a set speed or running timer = accent words.
- States: a song that cannot play → an alert icon, the reason and "Skip", in the details line's place.
- Defaults: seek bar Waveform (item 25); volume look Line in Lens's own colours (its Lamps are round).
- Song change: the cover uses Deck; the words use Rise. The swipe works on the cover area.
- Source: src/player/skins/lens/Body.tsx:34–57, 73–326, 360–610; src/player/skins/lens/look.ts:11–95, 163–189; src/player/skins/lens/index.tsx:19–169; src/player/skins/lens/LensIcon.tsx:4–33

**75. Lens: Lyrics and Up Next** — The deck's glass sinks until only the bottom bar is left on it (66 dp of glass); a glass card appears at the top (fading in and moving 10 dp) holding the thumbnail (52 dp), the scrolling title, the artist, a 46 dp play circle and a thin progress line; glass circles appear behind the two header buttons. The list sits between the card and the bar.
- Lyrics look: lines at 25 pt, 50 % strength; the current line sits in a soft accent pill (corners 18 dp).
- Source: src/player/skins/lens/Body.tsx:142–152, 328–355; src/player/skins/lens/look.ts:163–189

**76. Sleeve** ("Each song printed in its own colours, like a record sleeve") — The whole player is one flat "board" in a colour taken from the cover, printed in a matching ink, with a paper band (the "obi") down the cover's left edge. Own typefaces (Archivo and the Newsreader serif).
- Layout: header in italic ("Playing from" / the source; or "Now playing"). Cover: the smaller of the content width and (Classic's size + 24), corners 6 dp. Title set as large as its length allows (38 pt up to 10 letters, 34 up to 14, 30 up to 18, otherwise 28; scaled between 82 % and 115 % with the screen's width), scrolling once if long; tap → Song info. Its own heart in the ink. Credits: the artist, and the album in italic, both links. There is no details line: the obi carries the details (item 78).
- States: no artist → album artist → folder name → "Unknown artist". A song that cannot play → the reason replaces the credits; there is no Skip button in this skin (see section 5).
- Controls: Shuffle and Repeat are plain marks at half strength when off, full strength with a dot when on; repeat one has its own mark. Play is a rounded square (74 dp, corners 17 dp): in the sleeve's ink with *Play button* = Neutral, in the accent with Accent.
- Bottom bar: pills "Lyrics", "{speed}×" (a thin ring at 1×, filled when changed), a moon with "Sleep" / the time left / "Song end" (the word "Sleep" is dropped under 380 dp wide), and "Up next". A pill that is on is printed in reverse (ink fill, board-coloured words).
- Defaults: seek bar Straight = the ruler (item 79); volume look Line = the printed rule (item 80). Wave and Waveform are drawn in the ink; Bar and Lamps are the shared looks in the ink.
- Song change: the cover uses Lift, the words Rise, and the board's colour slides (item 77). The swipe works on the cover and the words.
- Lyrics and Up Next: top row with the thumbnail (corners 5 dp), title (one line, no scrolling), artist or the error text, a square play button (48 dp) and a 2 dp ink line (dimmed while paused). Lyrics are set in the serif at 22 pt, 55 % strength, with a small time shown only beside the current line. Up Next reads "Up next", numbers its rows by their place in the queue (played rows carry no number), and marks the current song with a faint ink wash.
- Source: src/player/skins/sleeve/Body.tsx:41–72, 74–431, 434–464, 561–672; src/player/skins/sleeve/index.tsx:23–284; src/player/skins/sleeve/fonts.ts:5–20

**77. Sleeve: colours from the cover, and the sliding board** — Each song gets five colours worked out from its cover: the board, the ink, the obi, the obi's ink and an error colour.
- States: dark mode → a deep board with pale ink and a paper-coloured obi. Light mode → pale paper with deep ink, and the obi in a bright "spot" colour taken from the cover's second colour (lifted in lightness until dark ink reads on it). Grey cover, no known colour, or *Cover color wash* off → a plain edition (dark: #141517 board, #ecebe6 ink; light: #e7e6e0 board, #1c1d1a ink). Muse's generated art → its hue at medium saturation.
- Gestures and motion: on a song change the new board colour slides in over the old one in 460 ms: from the right after a swipe to the next song, from the left after a swipe back, from below after pressing Next, from above after Previous; with Reduce motion it fades in 300 ms.
- Rules: while a new song's colour is being read the last colours are held for up to 300 ms, so the board never flashes grey. The cover colour wash is not drawn in this skin.
- Source: src/player/skins/sleeve/edition.ts:10–93; src/player/skins/sleeve/look.tsx:24–103; src/player/skins/useCoverColor.ts:10–64

**78. Sleeve: the obi band** — A paper band wrapped over the cover's left edge (13.2 % of the cover's width, between 34 and 52 dp). At its head a cap with the file format; then, running down the band, the quality word and the specs; at its foot the play count. Tap → Song info.
- States: lossless or Hi-Res → the cap is deep red (#C3121C) with pale lettering; lossy → the cap is in the band's ink. No format → no cap. Nothing to show (details and play count both off or unread) → no band.
- Gestures and motion: when the player opens on a song for the first time, the cover lands bare and the band slips down onto it afterwards (260 ms); opening again on the same song only fades it in (100 ms); on a song change each new cover arrives bare and its band drops on 200 ms later (420 ms). No motion with Reduce motion.
- Source: src/player/skins/sleeve/Body.tsx:44–58, 142–179, 466–559

**79. Sleeve: the ruler (its Straight seek bar)** — A hairline with a small tick for every minute of the song, a heavier line for the part played, and a slim upright knob (3 × 20 dp). Elapsed time and the song's length sit under it.
- States: songs longer than 24 minutes → a tick every 5 minutes; very long ones (more than 24 such ticks) → no ticks. While dragging, the knob grows 30 % taller and the elapsed time turns to full ink.
- Gestures and motion: drag (starts after 6 dp, gives up after 12 dp up/down) or tap; the song jumps once on release.
- Rules: the right-hand time always shows the length here; it cannot be tapped to show time left (see section 5).
- Source: src/player/skins/sleeve/progress.tsx:26–102, 146–348

**80. Sleeve: the printed volume rule (its Line look)** — "VOL", a hairline with a tick every 10 % (longer at 0, 50 and 100), ink drawn up to a small square marker (11 dp, growing 35 % under a finger), and the number at the right.
- Source: src/player/skins/sleeve/progress.tsx:350–394

**81. Instrument** ("Hi-fi readouts and keys that press down") — The player as a piece of hi-fi equipment: the cover beside a column of readouts, a tape scale that slides under a fixed pointer, keys in a sunken tray, and four function keys along the bottom that each show their current value. The accent colour only ever means "lit". Own typefaces (Archivo and Martian Mono). Panel colour #1D2023 in dark mode, #DCDEDD in light.
- Layout: header aligned left ("Playing from" + source, or "Now playing"). Cover: at least 140 dp, otherwise the smaller of (content width − 84 − 10) and Classic's size, corners 6 dp, with the 84 dp readout column beside it (item 82). Title at 30 pt scrolling once, with the heart. One line under it: artist | album (both links). Seek area 118 dp tall. Keys. Volume. Function keys (item 86).
- States: no artist → "Unknown artist" (not a link). A song that cannot play → a fault lamp, the reason and a "Skip" key replace the artist line.
- Defaults: seek bar Straight = the tape scale (item 83); volume look Lamps = the lamp ladder (item 85). Wave and Waveform are drawn in the panel's colours; Line is the shared look in the panel's colours.
- Song change: the cover uses Window (the picture slides through a fixed opening); the words use Rise. The swipe works on the cover only.
- Lyrics and Up Next: top row with the thumbnail, scrolling title, artist, a running elapsed-time clock, a play key, and a progress line with a tick every minute (every 10 minutes for songs over 30 minutes, every 30 minutes for songs over 2 hours). Lyrics show each line's time in the margin. Up Next reads "Up next", shows the total length of the songs still to come beside the heading, and marks the current song with a key-plate.
- Source: src/player/skins/instrument/Body.tsx:28–339; src/player/skins/instrument/kit.ts:9–294; src/player/skins/instrument/parts.tsx:221–277; src/player/skins/instrument/Preview.tsx:21–192; src/player/skins/instrument/index.tsx:11

**82. Instrument: the readout column** — A smoked-glass column of cells beside the cover: the format (inside the red seal with the quality word on a lossless or Hi-Res file), the sample rate with its unit ("kHz" or "DSD"), the bit depth ("bit") or bitrate ("kbps"), and the play count ("play" / "plays"). Tap → Song info.
- States: a value the file has but that was not read → an unlit "–". DSD files leave the bit-depth cell blank. Details off → only the play count cell. Details and play count both off → the column stays, empty and unlit, so the cover never moves. Long numbers step down in size to fit.
- Gestures and motion: on a song change each value rolls over (320 ms), top to bottom, 60 ms apart. The last song's values stay until the new ones are read, so the cells tick over instead of blinking out.
- Source: src/player/skins/instrument/Readout.tsx:9–105; src/player/skins/instrument/fields.ts:6–35; src/player/skins/instrument/parts.tsx:144–219; src/player/skins/instrument/Body.tsx:98–104

**83. Instrument: the tape scale (its Straight seek bar)** — A tape of tick marks slides under a fixed pointer in the middle; the elapsed time is shown large above it, a thin whole-song rail runs below it, and the elapsed time and length sit under that.
- Layout: a tick every 2 seconds, taller every 10 seconds, a labelled mark every 30 seconds, and a tall labelled mark at the song's end (a label that would fall within 12 s of the end is left out). Played ticks are in full ink, those ahead are faint. The tape moves 4 dp per second of music; a song too short to reach the tape's edge at that scale is stretched so it always spans it, and once stretched to double it gets a tick every second.
- States: the pointer is lit in the accent while playing and plain while paused. Over a cover color wash the ticks do not fade out at the tape's ends.
- Gestures and motion: drag the tape (starts after 4 dp, gives up after 12 dp up/down) to scrub precisely; tap a tick to go there; drag or tap the rail below for big jumps. The song jumps once on release. A jump of more than 4 s slides the tape there in 240 ms (750 ms when rewinding to the start), starting from at most 60 s away; the time above rolls over. With Reduce motion jumps are instant. Between jumps the tape glides in real time and the time above turns over as each second passes.
- Rules: the right-hand time always shows the length here; no tap for time left (see section 5).
- Source: src/player/skins/instrument/Scale.tsx:25–58, 70–432, 440–481

**84. Instrument: keys that press down** — Shuffle, Previous, Play, Next and Repeat are keys in a sunken tray. A key drops 1 dp under the finger (no shrinking) and a firm tick is felt the moment it is touched. Shuffle and Repeat carry a small lamp that lights when on; repeat one adds a "1". The play key follows the *Play button* setting.
- Source: src/player/skins/instrument/Body.tsx:341–398; src/player/skins/instrument/parts.tsx:59–142

**85. Instrument: fader and lamp ladder (its Bar and Lamps volume looks)** — *Bar* is a fader: "VOL", a sunken slot 30 dp tall with a tick every 10 % (longer at 0, 50, 100), the level as a thin lit line, a 22 dp key cap that presses in 1 dp under a finger with its index mark lighting, and the number in a small well. *Lamps* is a ladder: a speaker icon, 24 lamps in a sunken well, and "VOL" with the number.
- Source: src/player/skins/instrument/parts.tsx:14–56; src/player/volumeControl.tsx:329–445

**86. Instrument: function keys** — Four keys along the bottom, each an engraved name with a lamp and the current value under it: "Lyrics" ("None", "Synced", "Plain", or "–" while unknown), "Speed" (two decimals, for example "1.00×"), "Sleep" ("Off", the time left, or "Song end") and "Up next" (the title of the next song, or "–").
- States: lamps light for Lyrics or Up Next showing, a speed other than 1×, and a running sleep timer. No lyrics → the Lyrics key is dimmed.
- Source: src/player/skins/instrument/Body.tsx:400–532

**87. Skin typefaces, and the look while they load** — Lens, Sleeve and Instrument bring their own typefaces. Until a skin's typefaces are loaded, the player shows the Classic layout instead of a half-styled skin; the typefaces of the chosen skin are loaded at app start.
- Source: src/player/skins/fonts.ts:14–70; src/player/skins/registry.ts:8–21; src/player/skins/lens/fonts.ts:6; src/player/skins/sleeve/fonts.ts:5; src/player/skins/instrument/fonts.ts:7; called from src/App.tsx:181

### 1I. Behind the scenes, but felt

**88. Measuring a song's waveform** — The Waveform seek bar needs each song's loudness shape (120 values). It is measured once per song by Muse's own decoder and saved on the phone.
- States: saved before → shown at once. Not saved → measured now; the bar shows the previous shape or a plain line meanwhile. Cannot be decoded → a plain line, and it is tried again next time.
- Rules: during a run of quick skips (a song asked for within 600 ms of the last) an unsaved song waits 250 ms, so only the song the run stops on is measured. Nothing is measured while Muse is not on screen; a song that changed unseen is measured when Muse comes back. The last 50 shapes are kept in memory. The whole library can be measured ahead in the background, a few songs between looks at the screen, pausing 5 s at a time while Muse is behind another app; progress is only reported once more than 10 songs needed measuring (this is the "seek bars" step of getting the library ready).
- Source: src/player/waveform.ts:14–177; started by src/library/getReady.ts (other area)

**89. Fine volume: 100 levels on any phone** — Phones only have 15 to 30 media-volume steps. The slider still offers 1–100: Muse sets the phone to the step at or above the level asked for, and turns its own output down by the small difference.
- Rules: the loudness curve is not a straight line (level 1 is −58 dB, 20 is −40 dB, 60 is −17 dB, 100 is 0 dB). The fine trim is dropped as soon as the phone's volume is changed some other way (volume keys, another app), and the slider follows. The fine level is not remembered when Muse restarts (see section 5).
- Source: src/player/volumeControl.tsx:67–115; src/player/fineVolume.ts:10–42

### 1J. Shared motion (`src/motion`), used all over the app

**90. Standard curves and springs** — One set of timings for the whole app: a strong ease-out for things entering or leaving (bezier 0.23, 1, 0.32, 1); the sheet curve (0.32, 0.72, 0, 1); "settle" spring (400 ms, no bounce); "snap back" after a drag (400 ms, damping 0.8); press-in (160 ms, no bounce) and press-out (420 ms, damping 0.55); the heart's "pop" (450 ms, damping 0.45); "glide" for the tab lens or a switch (420 ms, damping 0.72). All follow the phone's Reduce motion setting.
- Source: src/motion/motion.ts:16–63

**91. Flick momentum and rubber-banding** — Every swipe in this area decides by where the finger *would* come to rest (speed turned into distance with a 0.998 slow-down rate), so a short fast flick counts and a long slow drag does not. Dragging past an edge follows the finger less and less (factor 0.55).
- Source: src/motion/motion.ts:66–91

**92. Page push, page pop and sheet rise** — A page pushed on top comes in from the right on a spring (420 ms, damping 0.86); the page underneath comes back from the left the same way; switching tabs does not slide. A bottom sheet rises in 340 ms on the sheet curve.
- Source: src/motion/motion.ts:93–125

**93. Pages grow from where you touched** — A page opened by a tap grows out of the spot the finger last touched: it starts at 86 % size there and springs to full (460 ms, damping 0.86) while fading in over 180 ms. Before any touch it slides in from the right instead.
- Source: src/motion/origin.ts:11–58

**94. The tab bar folds while you scroll** — Scrolling a page down by 48 dp in one direction shrinks the glass tab bar to its small form; scrolling up 48 dp brings it back.
- Rules: within 80 dp of a page's top the bar is always full. The bounce at the end of a list (last 4 dp) is ignored. Turning around restarts the count. Each list keeps its own position, so switching tabs is never read as a scroll. When the app itself moves a list, the bar is held as it is for a moment.
- Source: src/motion/barScroll.ts:5–124

**95. Dock hidden while picking songs** — While Library is in "select songs" mode, the tab bar and mini player make way for its action bar.
- Source: src/motion/barScroll.ts:28–49

**96. The app steps back behind a sheet** — While any bottom sheet is open, the app behind recedes, the same way it does behind the full player; with one sheet over another it stays back until both have closed. It settles on the "settle" spring.
- Source: src/motion/depth.ts:5–18; applied by src/MuseApp.tsx (other area)

**97. Sideways drag lock** — While a finger is scrubbing something sideways (a chart), the page-wide swipe between tabs leaves the drag alone.
- Source: src/motion/gestureLock.ts:3–8

**98. One shared beat for things that move while music plays** — The small playing bars and the "On repeat" record all step on one shared clock of 20 steps a second (every 50 ms), so they move on the same frames. The clock only runs while something needs it and Muse is on screen, and it waits for about half a second while the full player or a sheet is opening or closing.
- Source: src/motion/playStep.ts:9–81; src/motion/stepClock.ts:2–11

## 2. Settings and saved data

Settings live in the app's one saved preferences record (`src/settings/preferences.ts`, other area). This area reads the ones below and writes four of them.

| Key or field | What it holds | Default | Choices or range | Where the user changes it | Source |
|---|---|---|---|---|---|
| `playerSkin` | Which skin the full player wears | `classic` | classic, lens, bleed (Full-bleed), vinyl, minimal (Minimal type), sleeve, instrument | Player skin sheet (player "⋯" › Player skin; Settings › Player › Player skin; the update prompt) | written src/player/PlayerSkinSheet.tsx:339; read src/player/FullPlayer.tsx:245, src/player/MiniPlayer.tsx:116; default src/settings/preferences.ts:152 |
| `seekBars` | The seek bar picked for each skin; only skins the user changed are stored | Classic, Full-bleed, Vinyl: wave. Minimal type, Sleeve, Instrument: straight. Lens: waveform | wave, straight, waveform | Player skin sheet; Settings › Player › Seek bar | written src/player/PlayerSkinSheet.tsx:333; read through src/settings/preferences.ts:23, 261 |
| `volumeBars` | The volume look picked for each skin; only skins the user changed are stored | line everywhere, except Instrument: lamps | line, bar, lamps (an old saved "capsule" reads as the skin's default) | Player skin sheet; Settings › Player (shown when Volume slider is on) | written src/player/PlayerSkinSheet.tsx:336; read through src/settings/preferences.ts:34–37, 266 |
| `showTimeRemaining` | Whether the right-hand time shows time left instead of the length | off (shows length) | on / off | Tapping the right-hand time under the seek bar; Settings › Player › End time | written src/player/progress.tsx:785 and src/player/skins/lens/LensSeek.tsx:441; default src/settings/preferences.ts:147 |
| `showVolumeSlider` | Volume slider row in the player | off | on / off | Settings › Player › Volume slider | read src/player/FullPlayer.tsx:280, src/player/PlayerSkinSheet.tsx:129, 427 |
| `shrinkArtworkOnPause` | Cover shrinks to 86 % while paused | off | on / off | Settings › Player › Shrink cover when paused | read src/player/FullPlayer.tsx:659 |
| `coverBackground` | Cover color wash (and Vinyl's coloured light, Sleeve's colours) | on | on / off | Settings › Player › Cover color wash | read src/player/FullPlayer.tsx:539, 596, 609–621; src/player/skins/useCoverColor.ts:29 |
| `showAudioDetails` | Format and specs under the title / on the obi / in the readout | on | on / off | Settings › Player › Audio details | passed in at src/MuseApp.tsx:2120; read src/player/skins/instrument/Body.tsx:99 |
| `showPlayCount` | Play count beside the details | on | on / off | Settings › Player › Play count | read src/player/FullPlayer.tsx:276 |
| `playButton` | Colour of the Play button | `accent` | accent, neutral | Settings › Player › Play button | read src/player/skins/sleeve/Body.tsx:128, src/player/skins/sleeve/index.tsx:62, and through src/components/icons (other area) |
| `miniDock` | Mini player joined to the tab bar or floating above it | `floating` | joined, floating (glass bar style only) | Settings › Look › Mini player | read src/MuseApp.tsx:425, passed to src/player/MiniPlayer.tsx:35 |
| `artworkStyle`, `artSet`, `bestFileCover` | Cover style, Muse art set, "Best cover in the file": decide which colour the wash and the skins use | (other area) | (other area) | Settings › Look | read src/player/FullPlayer.tsx:530–531, 596, 613; src/player/skins/useCoverColor.ts:26–27, 52 |
| Previous button behaviour | Whether Previous restarts the song; the player only asks playback "what would a skip land on" | (other area) | (other area) | Settings › Player › Previous button | src/player/SongStage.tsx:99; src/player/useTrackSwipe.ts:59–60 |
| Per-song speed | The playback speed saved for one song (only speeds other than 1× are stored) | 1× | 0.5, 0.75, 1, 1.25, 1.5, 2 | Speed sheet in the player | written from src/player/FullPlayer.tsx:1589–1663; store in src/library/trackSpeeds.ts:6–50 |
| Favourites | Whether the song is a favourite | not a favourite | on / off | The heart in the player | src/player/FullPlayer.tsx:811–815; src/player/skins/sleeve/look.tsx:209 |
| Playlists | A new playlist made from Up Next | none | any name | Up Next "⋯" › Save as playlist | src/player/QueuePane.tsx:179–184 |
| Queue order and contents | Reordering, removing, clearing and "play now" in Up Next (held by playback) | — | — | Up Next in the player and on the More tab | src/player/QueuePane.tsx:144–147, 215, 359; src/player/UpNextList.tsx:109 |
| Saved waveforms | Each song's 120-value loudness shape, kept on the phone by the native module | none until measured | 120 values from 0 to 1 | Not a setting; filled as songs are shown or the library is prepared | src/player/waveform.ts:31–39, 93–96, 143 |
| Fine volume level | The 1–100 level and Muse's own output trim | follows the phone's volume | 0–100 | Volume slider. **Memory only: lost when Muse restarts** | src/player/volumeControl.tsx:67–115 |
| Audio details memory | Details of the last 32 songs read. Memory only | empty | 32 songs | — | src/player/readAhead.ts:12–31 |
| Waveform memory | Shapes of the last 50 songs shown. Memory only | empty | 50 songs | — | src/player/waveform.ts:16–29 |
| Remembered sizes | Measured widths/heights of seek bars and skin parts, so a skin draws right on its first frame. Memory only | estimate: screen width − 48 | names: `slider-full`, `slider-home`, `lens-seek-player`, `lens-seek-lens`, `lens-seek-instrument`, `lens-seek-sleeve`, `lens-room`, `instrument-half`, `instrument-rail`, `sleeve-ruler`, `sleeve-ink-line`; family `player-seek` | — | src/utils/useRememberedSize.ts:5–50 (other area) |
| Player view state | Cover / Lyrics / Up Next, open menus, "Played before" unfolded. Not saved: resets to the cover each time the player closes; "Played before" folds on each visit | cover, folded | — | — | src/player/FullPlayer.tsx:260–265; src/player/QueuePane.tsx:89–97 |

Phone settings this area obeys: *Remove animations* (Reduce motion), the font size setting (Minimal type caps it at 1.3×; several small labels cap at 1.15–1.3×), light/dark theme and accent (from the theme, other area), and the app's own vibration setting (in `src/utils/haptics`, other area).

## 3. Text the user can read

Exact wording. Curly braces mark a value filled in. "Spoken" means a label only screen readers read.

**Mini player**
- Line under the title when nothing better is known: "Unknown artist"
- Spoken: "Open full music player for {title} by {artist}" · "Previous song" · "Play song" · "Pause song" · "Next song" · "{elapsed} played, {left} left" · "Song position"

**Full player header**
- Classic, Vinyl, Minimal type: "PLAYING FROM" with the source under it, or "NOW PLAYING"
- Full-bleed (above the title): "PLAYING FROM {SOURCE IN CAPITALS}" or "NOW PLAYING"
- Lens, Sleeve, Instrument: "Playing from" with the source, or "Now playing"
- Spoken: "Collapse full player" · "Playing from {source}" · "Now playing" · "Song and player options"

**Song and details**
- "Unknown artist" · separator "  ·  " between artist and album (Classic) · "·" (Lens)
- Details: the format (for example "FLAC"), the quality word in capitals inside the seal, specs joined with " · ", the play count as a number with commas
- Error line: the error text from playback, and "Skip"
- Spoken: "Go to {artist}" · "Go to {album}" · "Opens song info" · "Opens song info. Hold to see the cover" · "Cover of {title}" · "Skip to the next song" · the details as "{format}, {quality}, {specs}. {n} plays" (or "1 play") · (Lens top card) "{title}, {artist or Unknown artist}" · (Sleeve heart) "Add {title} to favorites" / "Remove {title} from favorites"

**Seek bar and times**
- Times as m:ss or h:mm:ss; time left as "-{time}" (Wave and Straight) or "−{time}" (Waveform)
- Spoken: "Song position" · "{elapsed} of {length}" · "Forward 10 seconds" · "Back 10 seconds" · "{time} left" · "Length {time}" · "Shows the song length" · "Shows the time left"

**Controls**
- Repeat one mark: "1"
- Spoken: "Turn shuffle on" · "Turn shuffle off" · "Previous song" · "Play song" · "Pause song" · "Next song" · "Repeat off" · "Repeat all" · "Repeat one"

**Volume**
- "VOL" (Sleeve's rule; Instrument's fader and lamp ladder) · the level as a number 0–100
- Spoken: "Volume" · "{n} percent"
- Notes for the Settings switch: "Moves the phone's media volume" · "Needs the Muse app. Not available in Expo Go." · "Expo Go demo: the phone's volume stays as it is"

**Bottom bar**
- Classic, Full-bleed, Vinyl, Minimal type, Lens: "Lyrics" · "{speed}×" (for example "1×", "1.25×") · the time left as mm:ss or "Song end" · "Up Next". Lens also shows "Off" beside the moon when no timer runs.
- Sleeve: "Lyrics" · "{speed}×" · "Sleep" / mm:ss / "Song end" · "Up next"
- Instrument function keys: "Lyrics" with "None" / "Synced" / "Plain" / "–" · "Speed" with "{speed to two decimals}×" · "Sleep" with "Off" / mm:ss / "Song end" · "Up next" with the next song's title or "–"
- Spoken: "Lyrics" · "Lyrics, none in this song" · "Speed for this song, {speed} times" · "Sleep timer, off" · "Sleep timer, {time} left" · "Sleep timer, pauses when this song ends" · "Up Next, {n} songs"

**Lyrics**
- Message when the Lyrics button is pressed on a song without lyrics: "No lyrics in this file" with "Lyrics in a song’s tags show up here"
- Empty view: "No lyrics in this file" · "Lyrics saved in a song’s tags show up here."
- Instrumental line: "♪" (spoken: "Instrumental")
- Note under synced lyrics: "From the song file. Tap a line to play from there."
- Spoken hint on a line: "Plays from this line"

**Up Next**
- "Played before" · "Hide played" · "Up Next" (Sleeve and Instrument: "Up next") · "Nothing after this song. Swipe songs in Library to add them." · "Remove" (behind a row being swiped)
- Sheet: "UP NEXT" · "{n} songs" / "1 song" · "Save as playlist" · "Clear Up Next"
- Name box: "Save Up Next" · pre-filled "Up Next" · "Save playlist"
- Confirmations: "Saved as playlist" with "{name} · {n} songs" · "Up Next cleared"
- Spoken: "Show played songs" · "Hide played songs" · "Play {title} again" · "Now playing, {title}" · "Shuffle" · "Repeat off" / "Repeat all" / "Repeat one" · "More for Up Next: save as playlist, clear" · "Play now: {title} by {artist}" · "Hold and drag to move it" · "Move up" · "Move down" · "Remove from Up Next"

**"⋯" menu (extra section)**
- "PLAYER" · "Equalizer" (with the preset's name) · "Player skin" (with the skin's name)

**Speed sheet**
- "PLAYBACK" · "Speed" · "For {title}"
- "0.5×" "Half speed" · "0.75×" "A little slower" · "1×" "Normal" · "1.25×" "A little faster" · "1.5×" "Faster" · "2×" "Twice as fast"
- "Saved for this song only. Voices keep their normal pitch." · "Done"

**Sleep timer sheet**
- "PLAYBACK" · "Sleep timer" · "×" (spoken: "Close sleep timer") · "Pause your music after a set time."
- "15 min" · "30 min" · "45 min" · "1 hour" · "End of this song"
- "Pauses in {mm:ss}" · "Pauses when this song ends" · "Turn off timer" · "Not now"

**Player skin sheet**
- "PLAYER SKIN" · "Choose a skin" · "IN USE" · "Seek bar" · "Volume slider"
- Skins and their lines: "Classic" — "Big cover, controls below" · "Lens" — "A clear lens rides the song’s waveform" · "Full-bleed" — "Cover edge to edge" · "Vinyl" — "A record that turns" · "Minimal type" — "No picture, just the title" · "Sleeve" — "Each song printed in its own colours, like a record sleeve" · "Instrument" — "Hi-fi readouts and keys that press down"
- Seek bars: "Wave" · "Straight" · "Waveform". Their lines: "Flows gently while music plays" (Wave) · "A still, plain line" (Straight) · "The sleeve's printed ruler" (Straight in Sleeve) · "The tape scale under a lit pointer" (Straight in Instrument) · "The song's own shape in fine bars; a loupe rises while you scrub" (Waveform)
- Volume sliders: "Line" · "Bar" · "Lamps". Their lines: "A thin line; the number shows while you drag" (Line) · "The sleeve's printed ruler, a tick every 10%" (Line in Sleeve) · "A solid bar in your accent; the number shows while you drag" (Bar) · "A fader with a key cap, the level lit in your accent" (Bar in Instrument) · "A row of lamps in a soft well, lit in your accent" (Lamps) · "Instrument's row of lamps in a sunk well, lit in your accent" (Lamps in Instrument)
- Button: "Use {skin}" · "Save" · "Keep {skin}"
- Confirmations: "Player skin changed" with "{skin}" · "Seek bar and volume slider changed" with "{skin}" · "Seek bar changed" with "{bar} in {skin}" · "Volume slider changed" with "{look} in {skin}"
- Spoken: "Player skins" · "Preview of {skin}" · "Shows this skin" · "Player skin" · "{skin}, in use" · "Seek bar in {skin}" · "Volume slider in {skin}"
- In the previews: sample song "Harbour Lights" by "Nadia Dune" · "PLAYING FROM" "Library" · "PLAYING FROM LIBRARY" · "Lyrics" · "1×" · "Up Next"

**Instrument readout**
- Units: "kHz" · "DSD" · "bit" · "kbps" · "play" / "plays" · unlit "–"

## 4. Talks to

- **Playback (`src/playback`, the playback controller)** — asks for position, length, speed and playing state (once a second and on every change); asks what a skip would land on; sends seek, play/pause, next/previous, shuffle, repeat, "play this now", move/remove in the queue, "clear Up Next", and Muse's own output trim for fine volume.
- **App shell (`src/MuseApp.tsx`)** — puts the mini player, full player and Sleep timer sheet on screen; owns "is the player open", the open/close value, the sleep timer, the queue's source name, the play counts and the recent songs; moves toasts under the header while the player is open; makes the app recede behind the player and sheets; pauses the shared beat while doing so.
- **Tab bar (`src/components/BottomTabs.tsx`)** — draws the joined shelf and the folded bar's now-playing row using this area's sizes, progress line and swipe engine; folds on scroll using `src/motion/barScroll.ts`.
- **Settings and first-run setup (`src/screens/SettingsTab.tsx`, `src/onboarding`)** — reuse the skin list, the previews, the seek bar and volume lists with their one-line descriptions, the volume switch's note and the "is this cover colourful enough" limit.
- **Update prompt (`src/components/UpdatePrompt.tsx`)** — can open the Player skin sheet.
- **More tab (`src/screens/MoreTab.tsx`)** — shows the same Up Next list.
- **Song info (`src/components/SongInfo`)** — opened from the details line, title, obi or readout; shares this area's audio-details reader and its memory.
- **Song menu, cover viewer, toasts, sheets, name prompt (`src/components`)** — the "⋯" menu with the extra PLAYER rows (and delete song), the full-size cover viewer, confirmations, bottom sheets and the playlist name box.
- **Shared pieces from `src/components`** — cover pictures (and loading them ahead), the heart, the scrolling title, hold-to-view, press feedback, the small playing bars, icons and the Play button's colours.
- **Library (`src/library`)** — favourites, per-song speeds, playlists (create and add), lyrics parsing, cover colours and their cache, Muse art hues, artist/album page keys, and the "getting ready" job that measures waveforms for the whole library.
- **Equalizer (`src/equalizer`)** — the current preset's name is shown in the "⋯" menu; "Equalizer" there closes the player and opens it.
- **History (`src/history`)** — play counts and the recently played songs arrive through the app shell.
- **Theme (`src/theme/styles.ts`)** — most sizes and colours of the Classic-family skins, the accent, light and dark.
- **Utilities (`src/utils`)** — time and count formats, vibration (light tick, firm tick), remembered sizes, early layout, "build in steps", "when the screen is left alone".
- **Native module (`modules/muse-audio-metadata`)** — reads lyrics from the file's tags, the audio details, the cover's colour, and the waveform (measure, and fetch a saved one); reads and sets the phone's media volume, reports how many volume steps the phone has, and tells the player when the volume changes; provides the "hide completely" view the closed player sits in.
- **Android** — media volume (read, set, listen for changes); the Back button; vibration; the *Remove animations* setting; font size; whether Muse is in front (timers, the shared beat and waveform measuring stop when it is not); screen insets. No permissions, notifications, files or media keys are handled in this area itself; those belong to playback and the native module.
- **Bundled typeface files** — Roboto Flex (Lens), Archivo and Martian Mono (Instrument), Archivo and Newsreader (Sleeve).

## 5. Looks unfinished, unused or wrong

**Unused**
- `src/player/skins/placeholder.tsx` (188 lines) is not used by anything: a stand-in skin body and preview kept as a reference. Its bottom bar says "Speed" and it has "Shuffle" / "Repeat" labels that never reach the screen.
- The "follow the finger exactly" option of the mini player's swipe is never switched on (src/player/useTrackSwipe.ts:54, 64, 233). Its comment says it was meant for the full player's big cover, which now has its own engine.
- Six `.check.mjs` files (stepClock, fineVolume, pixelClock, instrument/fields, lens/look, sleeve/edition) are small self-tests run by hand with Node; they are not part of the app. They are worth keeping as worked examples of the exact numbers expected.

**Reads like a bug or an inconsistency**
- **Sleeve has no "Skip" on a song that cannot play.** Classic, Full-bleed, Vinyl, Minimal type (src/player/FullPlayer.tsx:847–863), Lens (src/player/skins/lens/Body.tsx:237–249) and Instrument (src/player/skins/instrument/Body.tsx:182–194) show the reason plus "Skip"; Sleeve shows only the reason (src/player/skins/sleeve/Body.tsx:258–262).
- **Sleeve's ruler and Instrument's tape scale ignore *End time*.** Their right-hand time always shows the length and cannot be tapped (src/player/skins/sleeve/progress.tsx:338–348; src/player/skins/instrument/Scale.tsx:424–429), although Settings says "You can also tap it in the player".
- **Two different minus signs** for time left: "-" in Wave/Straight (src/player/progress.tsx:789), "−" in Waveform (src/player/skins/lens/LensSeek.tsx:444).
- **"Up Next, 1 songs"** is what a screen reader hears with one song waiting (src/player/skins/lens/Body.tsx:563; src/player/skins/sleeve/Body.tsx:424; src/player/skins/instrument/Body.tsx:487; the same wording in src/player/FullPlayer.tsx:1459–1468). Elsewhere the app says "1 song".
- **Sleeve's minute ticks use the scanned length only** (src/player/skins/sleeve/progress.tsx:251) while the knob uses the length playback reports; when the two differ the ticks sit slightly off.
- **The artist line falls back differently in different places**: mini player → artist, album artist, album, folder, "Unknown artist" (src/player/MiniPlayer.tsx:181–194); Sleeve → artist, album artist, folder, "Unknown artist" (src/player/skins/sleeve/Body.tsx:140); Classic, Lens, Instrument, Minimal type → artist or "Unknown artist"; Up Next rows → artist or folder name, with no "Unknown artist" (src/player/QueuePane.tsx:236).
- **Only Sleeve shows the error in the Lyrics / Up Next top row** (src/player/skins/sleeve/Body.tsx:382–384); the others keep showing the artist there.
- **Artist and album links have no spoken "Go to …" label in Instrument and Minimal type** (src/player/skins/instrument/Body.tsx:197–215; src/player/FullPlayer.tsx:1014–1030), unlike Classic, Lens and Sleeve.
- **A comment says "four lines" where the limit is eight** (src/player/FullPlayer.tsx:983 against src/player/minimalType.ts:7). The code uses eight.
- **The mini player slides every outside song change as "next"**, even when the change went backwards, for example Previous pressed from the notification (src/player/useTrackSwipe.ts:181–184).
- **During a song hand-off the "⋯" menu and the seek bar belong to the new song while the title still shows the old one** for a fraction of a second: the menu is given the real current song but the play count of the song still on screen (src/player/FullPlayer.tsx:273, 1284–1304, 1473–1494).
- **Fine volume is forgotten on restart**: Muse then plays at the phone's own step, up to one step louder than the slider last showed. Marked in the code as a known shortcut (src/player/volumeControl.tsx:69).
- **A failed read of audio details is remembered as "this song has none"** until the song drops out of the 32-song memory. Marked as a known shortcut (src/player/readAhead.ts:24).
- **Vinyl's light changes colour at once** when a cover's colour arrives late, instead of fading. Marked as a known shortcut (src/player/VinylDisc.tsx:39–40).
- **"Hold the tab bar still" is a time window, not a finger check**, so a real fling inside the window will not fold the bar. Marked as a known shortcut (src/motion/barScroll.ts:55–63).
- **The Player skin sheet opens a fixed 260 ms after the menu is asked to close**, because one sheet closing and the next opening can clash on Android. Marked as a known shortcut (src/player/FullPlayer.tsx:100–101).

**Deliberate differences that look like mistakes but are not**
- "Up Next" (Classic family, Lens) against "Up next" (Sleeve, Instrument), and "PLAYING FROM" against "Playing from": each skin's own typography.
- Speed reads "1×" in most skins and "1.00×" in Instrument.
- Two song-change engines with different numbers: the mini player's (48/28 dp, 100/200 ms, gives up after 600 ms) and the full player's (56/40 dp, 240/320 ms, gives up after 2 s).

**Duplicated code** (same rule written more than once, so the copies can drift)
- The "glide and correct after 0.35 s drift" logic exists three times: src/player/progress.tsx:51–169, src/player/skins/sleeve/progress.tsx:26–102, src/player/skins/instrument/Scale.tsx:126–200.
- The "is this cover colourful enough" limit (0.12) is written twice: src/player/FullPlayer.tsx:99 and src/player/skins/useCoverColor.ts:10.
- Small helpers repeated per skin (clamp, colour-with-alpha): src/player/skins/lens/look.ts:87, src/player/skins/sleeve/edition.ts:53, src/player/skins/instrument/Scale.tsx:47.

**Development-only paths**
- A pretend volume (50 %) and demo waveforms when running inside Expo Go, with their own texts (src/player/volumeControl.tsx:46–64, 123–128; src/player/waveform.ts:33). A native app has no Expo Go.

**Workarounds that exist only because of React Native / Expo / Reanimated** (a native app will not need them; each says what it works around)
- The full player is built once and kept invisible while closed, inside a special native "hide" view (src/player/FullPlayer.tsx:1159–1172): building the screen on demand was too slow.
- Up Next is built 650 ms after the first opening, a row at a time, kept hidden, and frozen (not redrawn, not recoloured) while hidden (src/player/FullPlayer.tsx:112, 358–364; src/player/QueuePane.tsx:52–65, 135–142, 396–401): list building cost.
- The skin sheet builds its previews one by one after rising (src/player/PlayerSkinSheet.tsx:127–200): mounting cost.
- Progress is snapped to whole (or quarter) screen pixels, and the mini line is driven by a per-pixel timer (src/player/progress.tsx:178–263; src/player/pixelClock.ts; src/player/skins/lens/LensSeek.tsx:181–184; src/player/skins/instrument/Scale.tsx:352–357): under the glass blur any changed value redraws the whole screen.
- One shared 50 ms beat, paused while the player or a sheet moves (src/motion/playStep.ts): the same redraw cost.
- "Draw into a GPU texture", "shadow on its own view", "all four corners equal so the clip stays off the CPU" notes (src/player/VinylDisc.tsx:49–50; src/player/skins/lens/LensSeek.tsx:333; src/theme/styles.ts:576–580): renderer limits.
- The wash is a platform gradient because as a vector picture it was a 10 MB bitmap painted on the main thread (src/player/FullPlayer.tsx:1186–1188).
- Sizes are remembered between mounts and read before first paint (src/utils/useRememberedSize.ts:15–24; `useFirstLayout`): a value set from script arrives up to half a second late.
- Reordering uses React Native's own touch system instead of the gesture library, plus a shared "player swipe allowed" flag (src/player/UpNextList.tsx:62, 98–108): gesture handlers lost the touch to Android's scroll view.
- An invisible "resting" copy of the Speed and Sleep buttons holds their width (src/player/skins/BarSlot.tsx:5–35): layout engine workaround.
- One font file per weight and width with weight forced to "normal", and the Classic look until fonts load (src/player/skins/fonts.ts; src/player/skins/registry.ts:18; src/player/skins/lens/look.ts:157): no variable-font axes, and Android would fake bold.
- Sheets rise by transform, not by layout (src/motion/motion.ts:101–108): an Android modal re-lays out just after opening.
- Reads are held until the opening has finished, and song changes are driven entirely off the script thread (src/player/FullPlayer.tsx:536–578; src/player/useTrackSwipe.ts:37–47): a busy script thread would otherwise freeze the motion.
- The cover-area measuring is batched to one answer per frame with a 2 dp dead-band (src/player/FullPlayer.tsx:292–309): rounding made the layout shake.
- Sleeve's obi is hidden while the player is closed (src/player/skins/sleeve/Body.tsx:144–147): thread ordering made it sit on the cover for two frames.
- The loupe's magnified waveform is only built while the loupe is up, and a gradient's transparency is passed separately (src/player/skins/lens/LensSeek.tsx:69–73, 194–196): vector-drawing memory cost and an SVG limitation.
- The tab bar's scroll tracking also records "a touch happened" (src/motion/barScroll.ts:96–99): React Native reports no touches while a list is being dragged.

## 6. Coverage

59 files, 14,386 lines, all read in full. The last column says where each file's exported pieces are covered (item numbers in section 1), which answers "is every export accounted for".

| File | Lines | Read in full | Exports → covered by |
|---|---|---|---|
| src/motion/barScroll.ts | 124 | yes | setBarMinimized, useBarMinimized, useBarScroll, useBarScrollAt, holdBar → 94; setDockHidden, useDockHidden → 95 |
| src/motion/depth.ts | 18 | yes | sheetDepth, settleSheetDepth → 96 |
| src/motion/gestureLock.ts | 8 | yes | sidewaysDragLock → 97 |
| src/motion/motion.ts | 125 | yes | EASE_OUT, EASE_SHEET, SETTLE_SPRING, SNAP_BACK_SPRING, PRESS_IN_SPRING, PRESS_OUT_SPRING, POP_SPRING, GLIDE_SPRING → 90; project, rubberband, clamp → 91; PUSH_IN, POP_IN, SHEET_RISE_MS, SHEET_IN, useNavDirection → 92 |
| src/motion/origin.ts | 58 | yes | noteTouch, openFromTouch → 93 |
| src/motion/playStep.ts | 81 | yes | PLAY_STEP_MS, playStepsHeld, usePlayStep → 98 |
| src/motion/stepClock.check.mjs | 50 | yes | self-test, not shipped → 98 |
| src/motion/stepClock.ts | 11 | yes | PLAY_STEP_MS, msToNextStep → 98 |
| src/player/DetailsMarks.tsx | 35 | yes | AudioSeal, PlayTally → 20 |
| src/player/FullPlayer.tsx | 1736 | yes | FullPlayer → 10–49, 65, 66, 70–73; MIN_TINT_COLORFULNESS → 22. Internal parts (bar buttons, speed sheet, top-row line) → 37–40, 49, 66 |
| src/player/LyricsView.tsx | 183 | yes | LyricsView → 50–52 |
| src/player/MiniPlayer.tsx | 288 | yes | MiniPlayer → 1–8; MiniProgressLine → 3; MINI_ART_SIZE, MINI_ART_RADIUS, JOINED_RADIUS, JOINED_MINI_HEIGHT, CARD_RADIUS, SETTLED_MS → 1, 2, 9 |
| src/player/PlayerSkinSheet.tsx | 630 | yes | PLAYER_SKINS, skinLabel, SEEK_BARS, seekBarHint, PlayerSkinSheet, Page → 68; SKIN_SAMPLE, SkinPreview → 69 |
| src/player/QueuePane.tsx | 407 | yes | QueuePane → 53–58, 62 |
| src/player/SleepTimerModal.tsx | 131 | yes | SleepTimerModal → 67 |
| src/player/SongStage.tsx | 697 | yes | useSongChange, SongMotion → 43–45, 47; SongStage, StageLook → 46 |
| src/player/UpNextList.tsx | 646 | yes | UpNextList, QUEUE_ROW_HEIGHT → 64; playerSwipeEnabled → 11; useQueueDrag, QueueDragGhost, QueueDragValues, QueueScroller → 60; QueueRow, ROW_NUMBER → 59, 61, 63 |
| src/player/VinylDisc.tsx | 87 | yes | VinylDisc, VINYL_LABEL → 72 |
| src/player/VolumeSlider.tsx | 139 | yes | VolumeSlider, VOLUME_BARS, volumeBarHint (and re-exports of volumeControl) → 33–36, 68 |
| src/player/fineVolume.check.mjs | 37 | yes | self-test, not shipped → 89 |
| src/player/fineVolume.ts | 42 | yes | curveDb, phoneStep, fineGain → 89 |
| src/player/minimalType.ts | 79 | yes | MINIMAL_TITLE_SIZES, MINIMAL_TITLE_LINES, minimalTitleSize, minimalTitleStyle → 73 |
| src/player/pixelClock.check.mjs | 62 | yes | self-test, not shipped → 3 |
| src/player/pixelClock.ts | 47 | yes | JUMP_SECONDS, pixelOffset, msToNextPixel, lineTime → 3, 28 |
| src/player/playerFrame.ts | 52 | yes | PLAYER_HEADER → 13; classicArtSize → 14; GROUP_GAP_MAX, volumeDrop, SEEK_EVEN, HEART_PULL → 41; PANE_ROW_HEIGHT → 53; PREVIEW_AT → 69 |
| src/player/playerTransition.ts | 74 | yes | PlayerTransition, Rect, NO_RECT, usePlayerTransition, SHEET_OPAQUE_AT, PLAYER_SETTLE_MS, settlePlayer, sheetTravel → 1, 8, 10, 11 |
| src/player/progress.tsx | 876 | yes | progressRatio, useSmoothProgress, useFillStyle → 28; MiniPlayerProgress → 3; ProgressSlider, SliderTint → 23, 24, 26, 27; StillSlider → 69 |
| src/player/readAhead.ts | 56 | yes | cachedAudioDetails, readAudioDetails, readAhead → 42 |
| src/player/useSecondsLeft.ts | 27 | yes | useSecondsLeft → 39 |
| src/player/useTrackSwipe.ts | 288 | yes | useTrackSwipe → 5–9 |
| src/player/vinylLook.ts | 51 | yes | GROOVES, EDGE_SHADE, LAMP_TURN, lamp → 72 |
| src/player/volumeControl.tsx | 465 | yes | canShowVolumeSlider, volumeSwitchNote, WithVolume, VolumeTouch, VolumeControl, VolumeTone, VOLUME_ROOM, speakerLevel, Speaker, useVolumeDetents → 33; LampRow → 36, 85; FaderRail, FaderLook → 85; STILL_VOLUME → 69; VOLUME_DEMO → section 5; fine volume → 89 |
| src/player/waveform.ts | 177 | yes | WAVEFORM_BARS, useWaveform → 25, 88; measureWaveform → 42; measureAllAhead → 88 |
| src/player/skins/BarSlot.tsx | 35 | yes | BarSlot, noop → 39, 41 |
| src/player/skins/PaneLook.tsx | 12 | yes | PaneLookProvider, usePaneLook → how a skin restyles Lyrics and Up Next: 50, 53, 75, 76, 81 |
| src/player/skins/fonts.ts | 70 | yes | preloadSkinFonts, useSkinFonts → 87 |
| src/player/skins/placeholder.tsx | 188 | yes | PlaceholderBody, PlaceholderPreview, placeholderSkin → unused (section 5) |
| src/player/skins/registry.ts | 21 | yes | BODY_SKINS, isBodySkin, useBodySkin → 68, 87 |
| src/player/skins/types.ts | 203 | yes | BodySkinId, AudioSummary, PaneLook, PlayerBodyProps, SkinModule → type definitions only: the list of what the player hands a skin (internal) |
| src/player/skins/useCoverColor.ts | 64 | yes | useCoverColor → 22, 72, 77 |
| src/player/skins/instrument/Body.tsx | 532 | yes | InstrumentBody → 81; Transport → 84; FunctionKeys → 86 |
| src/player/skins/instrument/Preview.tsx | 192 | yes | InstrumentBackdrop → 81; InstrumentPreview → 69 |
| src/player/skins/instrument/Readout.tsx | 105 | yes | Readout → 82 |
| src/player/skins/instrument/Scale.tsx | 481 | yes | Scale, tapeScale, TapeTicks → 83 |
| src/player/skins/instrument/fields.check.mjs | 29 | yes | self-test, not shipped → 82 |
| src/player/skins/instrument/fields.ts | 35 | yes | readoutFields → 82 |
| src/player/skins/instrument/fonts.ts | 13 | yes | FONTS → 87 |
| src/player/skins/instrument/index.tsx | 19 | yes | INSTRUMENT → 81 |
| src/player/skins/instrument/kit.ts | 294 | yes | useKit, Kit, Palette, FONT, faceColor, ART_RADIUS, READOUT_WIDTH, DECK_GAP, coverVisual → 81; PPS → 83 |
| src/player/skins/instrument/parts.tsx | 277 | yes | InstrumentVolume → 85; Key, Lamp, Glyph, GlyphName, PlayGlyph → 84; Roll → 82, 83; ProgressLine, Clock → 81 |
| src/player/skins/lens/Body.tsx | 859 | yes | LensBody, Header, PlayButton, Transport, Bar, ART_RADIUS, deckGap, lensArt, glassFill, b → 74, 75 |
| src/player/skins/lens/LensIcon.tsx | 33 | yes | LensIcon, LensIconName → 74 |
| src/player/skins/lens/LensSeek.tsx | 581 | yes | LensSeek → 25–27; useStillBars, StillSeek → 69 |
| src/player/skins/lens/fonts.ts | 12 | yes | FONTS → 87 |
| src/player/skins/lens/index.tsx | 169 | yes | LENS → 74, 69 |
| src/player/skins/lens/look.check.mjs | 39 | yes | self-test, not shipped → 25 |
| src/player/skins/lens/look.ts | 189 | yes | lensColors, LensColors, LENS_TIME_TEXT, lensVolumeTone, withAlpha → 74; WAVE_H, WAVE_BASE, WAVE_DROP, REFLECTION_TOP, wavePath → 25; LYRIC_INSET, lensPaneLook → 75 |
| src/player/skins/sleeve/Body.tsx | 956 | yes | SleeveBody, COVER_RADIUS, coverSize, titleSize → 76; Obi, obiWidth → 78 |
| src/player/skins/sleeve/edition.check.mjs | 26 | yes | self-test, not shipped → 77 |
| src/player/skins/sleeve/edition.ts | 93 | yes | editionFor, Edition, hsl, luminance, contrast, withAlpha → 77 |
| src/player/skins/sleeve/fonts.ts | 20 | yes | FONTS, TYPE → 87 |
| src/player/skins/sleeve/index.tsx | 284 | yes | SLEEVE → 76, 69 |
| src/player/skins/sleeve/look.tsx | 249 | yes | useEdition, Board → 77; Glyph, GlyphName, PlayState, Heart → 76 |
| src/player/skins/sleeve/progress.tsx | 519 | yes | Ruler → 79; SleeveVolume, sleeveVolumeTone → 80; InkLine → 76 |

Read outside the area, for context only (not inventoried): `src/settings/preferences.ts` (defaults and per-skin tables), `src/theme/styles.ts` lines 245–628 and 823–1394 (player sizes), `src/utils/useRememberedSize.ts`, `src/utils/format.ts` (time and count formats), parts of `src/MuseApp.tsx` (how the players are mounted), and single lines of `src/library/trackSpeeds.ts`, `src/components/HoldToView.tsx` and `src/screens/SettingsTab.tsx` (setting names).

Not checked by running anything: this list comes from reading the code only. No build, test, self-test script or device was used, so nothing here was seen on a phone.


