# Muse 2.1.1 — Pages

This area is every full page of the app: Home (its cards and the sheets that open from them), Library, Collections, Search, Stats, Settings, Equalizer, and the three setup pages (Included folders, permission refused, APK needed).
The full player, the bottom bar, shared sheets and the saved data behind the pages belong to other areas; where a page leans on them, the file is named so the two lists can be joined.

How to read the sources: a bare file name such as `HomeTab.tsx:340` means `src/screens/HomeTab.tsx`, and `pulse/…` means `src/screens/pulse/…`. Anything outside this area is written with its full path from `src/`.

## 1. Features

### 1.0 Moving between pages

**1. Tabs and hidden pages** — Home, Library, Collections and Settings sit side by side. They are reached from the bottom bar or by swiping sideways. Three more pages are not tabs: Search (opens over the current tab from the bar's search button), Stats (takes Home's place inside the Home tab) and Equalizer (opens from Settings › Sound or from the player).
- Options: "Open on launch" in Settings › App & data picks the first tab: Last used (default), Home, Library, Collections.
- Rules: tab order is Home, Library, Collections, Settings. Tapping the Collections or Settings tab while one of its inner pages is open returns to its first page. Every page change brings the bottom bar back to full size.
- Source: src/MuseApp.tsx:201, 1466–1575; SettingsTab.tsx:132–136, 1497–1506

**2. Swiping between tabs** — a sideways drag anywhere on a tab page moves to the tab beside it.
- Gestures and motion: the drag starts after 24 pt sideways and is given up after 14 pt up or down. It commits when the drag plus its thrown speed passes 30% of the screen width. The old page slides out in 170 ms; the new one springs in from a quarter of the width. At the first and last tab the page stretches like rubber and comes back. A tab tapped in the bar slides in 28 pt.
- Rules: on an inner page (a Collections page, a Settings page) a swipe to the right goes back instead of changing tab. Swiping is off while Search or the full player is open and while songs are being selected in Library.
- Source: src/MuseApp.tsx:1466–1575; LibraryTab.tsx:700–715

**3. Back button** — what Android Back does, in this order: close the full player → close Search → go up one Collections page (back to the player if the page was opened from it) → close the open Settings page → leave Equalizer (to the player or the tab it came from) → close Stats and show Home → from any other tab go to Home → on Home with nothing open, leave the app.
- States: while songs are selected in Library, Back first ends the selection. During a scan Back does nothing. Each sheet and full-screen layer (card sheet, week story, share page, profile, Customize) closes itself on Back before any of the above.
- Source: src/MuseApp.tsx:1251–1419; LibraryTab.tsx:707; pulse/DetailSheet.tsx:111; pulse/RecapStory.tsx:125; pulse/ShareSheet.tsx:29

**4. How inner pages arrive** — Collections pages, Settings pages and Stats grow out of the place that was touched; going back uses the shared "pop" entrance; Search fades.
- Gestures and motion: forward — the page scales up from 0.86 at the touch point on a 460 ms spring (damping 0.86) and fades in over 180 ms. Search fades in 180 ms. A Collections page opened with a flying cover (item 94) only fades in, 200 ms.
- Source: MoreTab.tsx:227, 488; SettingsTab.tsx:350; src/motion/origin.ts; src/motion/motion.ts (POP_IN)

### 1.1 Home

**5. Top row** — the Muse mark on the left and the person's picture in a round 40 pt button on the right. Tapping the picture opens "Your profile" (item 57).
- States: no picture chosen → the default avatar (drawn by src/components/Avatar.tsx).
- Source: HomeTab.tsx:340–345

**6. Date line and greeting** — a small line with the date ("Wednesday 30 Dec") and under it a large greeting.
- States: with a name saved, two lines: "Good evening," then the name in the accent colour (the name may wrap to two lines). Without a name, one line. Very late at night the greeting is a question ("Up late?").
- Rules: before 5:00 "Up late" + "?"; before 12:00 "Good morning"; before 17:00 "Good afternoon"; otherwise "Good evening". The text changes by itself at the next full hour (one timer set for the hour plus half a second). Month names are short, with "Sept" for September. The greeting stops growing with the phone's text size at 1.15×.
- Gestures and motion: on the first visit after launch the date, first line and name rise in one after another (150, 230 and 320 ms into the entrance; each 12 pt up, 420 ms).
- Source: HomeTab.tsx:62–63, 461–513; src/utils/greeting.ts:2–5

**7. Notice under the greeting** — one quiet line for problems or loading.
- States: a playback error (with a warning icon); otherwise "Loading your listening..." until the history is read; otherwise a history error (with a warning icon); otherwise nothing.
- Source: HomeTab.tsx:292–293, 508–513

**8. "History is paused" note** — shown at the top of Home whenever Pause history is on. Tapping it (or "Resume") turns history back on.
- Options: Settings › Listening › Pause history (default off).
- Source: HomeTab.tsx:79–99

**9. Compact bar** — once the page is scrolled, a slim bar fades in at the top with the Muse bars, the greeting on one line and a smaller profile button (34 pt).
- Gestures and motion: fades in between 60 and 110 pt of scroll while its text rises 8 pt; height is the status-bar space plus 56 pt. The bottom bar is told about the scroll only every 6 pt (and at the very top).
- Source: HomeTab.tsx:75–76, 188–197, 522–565

**10. Loading placeholder** — grey shapes in place of the board while the history is still being read.
- States: only appears if reading takes longer than 300 ms after Home shows, so a fast start never flashes it. Spoken as "Loading your listening".
- Gestures and motion: the shapes breathe between full and half strength every 1100 ms and fade out in 180 ms. Shapes: three 116 pt squares, six mix squares, one 246 pt card. With "reduce motion" on the phone, no breathing.
- Source: HomeTab.tsx:65, 280–288, 623–660

**11. The board** — everything below the greeting is a board of cards in four sections: an untitled first section (music), "Today & this week", "Last 30 days" and "Your library".
- States: a card with nothing to show is left out without a gap: the week card needs a finished week with plays; Mixes needs at least one mix; Jump back in needs at least one played song still in the library; Top artists, Top albums, On repeat, Peak hour, Longest session and Genre mix need plays in the last 30 days (On repeat also needs its top song to still be in the library); Explorer needs at least one song in the library. This week, Daily goal and Streak always show. A section with no cards has no heading.
- Options: which cards show, their order inside a section and their size are set in Customize Home (item 60). Defaults, in order: Your week in music (wide), Jump back in (wide), Mixes for you (wide), This week (wide), Daily goal (square), Streak (square), On repeat (wide), Top artists (square), Top albums (square), then four that start switched off: Peak hour, Longest session, Genre mix, Explorer.
- Rules: one wide card fills a row; two square cards share a row; a single square card keeps its half and leaves the other half empty. The "Last 30 days" heading shows the dates on its right (today minus 29 days to today, e.g. "1–30 Dec" or "20 Nov – 19 Dec").
- Gestures and motion: when a card appears, disappears or changes size the rows glide to their new places in 320 ms.
- Source: pulse/PulseBoard.tsx:102, 116–163, 178–256; src/settings/pulseBoard.ts:31–61, 88–106, 154

**12. Pressing a card** — a tap opens that card's detail sheet; a long press opens Customize Home.
- Gestures and motion: the press starts counting after 100 ms (so a scroll does not dim cards). The card sinks to 97% in 100 ms and on to 95.5% over 350 ms. At 450 ms the long press fires with a firm buzz and the card springs back (400 ms spring, damping 0.8). A tap gives a light tick. On release the card returns in 160 ms.
- Rules: the week card's tap opens the week story instead of a sheet; Jump back in and the inner parts of On repeat have their own taps (items 18, 23).
- Source: pulse/PulseBoard.tsx:43, 343–397, 472

**13. Entrances** — the first time Home is seen after the app opens, each card plays a short entrance; later visits in the same launch show everything already finished.
- Gestures and motion: each card runs its own 1300 ms clock that starts when the card first comes onto the screen (its top at least 90 pt above the bottom edge) and the launch cover is gone. Cards already in view when Home appears start one after another, 70 ms apart (at most 5 steps); cards met later by scrolling start at once. A card fades in and rises 14 pt over 380 ms; inside it, bars, dials and numbers play at set times on the same clock (numbers roll up from zero). Cards further down are checked once per 24 pt of scroll.
- Rules: plays once per launch. Off in the lighter Home (item 14).
- Source: pulse/reveal.tsx:27–31, 45–159; HomeTab.tsx:61, 170–183

**14. Lighter Home** — a calmer Home for weak phones and for Save battery.
- Options: on by itself on low-end phones; also on whenever Save battery is on (Settings › Look & feel › Battery).
- Rules: no entrances; numbers swap instead of rolling; nothing spins or loops; sheets fade instead of sliding; Jump back in keeps 8 songs instead of 12; mixes show one cover instead of a four-cover collage; Top artists (square) shows only the first picture; Top albums shows only the first album; On repeat's 2nd and 3rd rows drop their covers; live numbers refresh every 60 s instead of 15 s.
- Source: HomeTab.tsx:69–73, 173, 183, 229; pulse/reveal.tsx:33–43, 59; pulse/PulseBoard.tsx:660–708, 1142–1191, 1284–1362, 1430–1462

**15. Numbers that move while music plays** — today's minutes on Daily goal and the total and today's bar on This week grow while a song is playing.
- Rules: every 15 s (60 s in the lighter Home), and only while music plays and Home is on screen, Home asks the player how long the current song has really been heard and adds the part not yet saved in history. It only does this when the newest history entry is the playing song and was started today.
- Source: HomeTab.tsx:69–71, 438–458; pulse/PulseBoard.tsx:257

**16. Goal moment and best-streak buzz** — the first time each day that today's listening reaches the goal while Home is on screen, the phone gives a success buzz and the goal card celebrates (item 21). A new longest streak also gives a success buzz.
- Rules: the goal moment happens once per day (the day is saved). It waits until Home is the page on screen.
- Source: HomeTab.tsx:243–271; src/settings/pulse.ts:37

**17. Your week in music (card)** — the recap of the last full week. It has two looks.
- States: *Folded* (the default for every new week): a slim row with three fanned covers (40 pt), "Your week in music", the dates and time listened, a "New · " mark in the accent colour until the story has been opened once, and a "Show" pill. *Open*: seven thin story bars, the dates, a "Hide" pill, the heading, the week's listening time, a ± percent against the week before, seven day dots with day letters, "Played N of 7 days" (plus " · goal on N" when a goal is set), a larger fan of covers (76 pt) and a "Play story" button.
- Rules: tapping the card (either look) plays the week story and removes the "New" mark. "Show" and "Hide" only change the look. The open look is remembered for that week only, so each new week arrives folded. A day dot is filled when the goal was met that day, plain when music was played, and empty when nothing was played. The card only exists when the last full week had at least one play. The week runs from the chosen "Week starts on" day.
- Gestures and motion: story bars draw in one after another over 520 ms starting at 120 ms; covers rise 12 pt over 560 ms starting at 200 ms; with only one cover it sits straight instead of fanned.
- Source: pulse/PulseBoard.tsx:467–612; pulse/RecapStory.tsx:71–103; src/settings/pulse.ts:27–35

**18. Jump back in** — a sideways shelf of the songs played most recently, newest first.
- What one item shows: cover (116 pt), title, and how long ago it was played ("2 h ago"); the song that is playing shows moving bars and "Playing now" or "Paused" instead.
- Rules: up to 12 songs (8 in the lighter Home), each song once, songs no longer in the library left out. A tap plays the song with the whole library as the queue; tapping the song that is already playing opens the full player. A song whose file is gone cannot be tapped. No long press of its own (the card's long press opens Customize).
- Gestures and motion: the first five covers rise in during the entrance.
- Source: pulse/PulseBoard.tsx:647–657, 710–757; HomeTab.tsx:229; src/history/stats.ts (getRecentTracks)

**19. Mixes for you** — a grid, three across, of ready-made mixes.
- What one item shows: a cover made of up to four album covers, the mix name and "N songs"; when the queue was started from that mix, bars and "Playing now" or "Paused".
- Rules: a tap opens the mix sheet (item 45); nothing plays yet. Which mixes exist is in item 47.
- Gestures and motion: tiles rise in 60 ms apart, 420 ms each.
- Source: pulse/PulseBoard.tsx:615–708

**20. This week** — the dates of the week, total time listened so far, a line comparing with last week, and seven bars (one per day) with last week's bar in grey beside each.
- States: no plays last week → "Nothing to compare with last week yet" (or "Fills in as you play" when this week is empty too). Days still to come have no bar; days with nothing played show a small stub.
- Rules: the comparison uses the *same days* of last week, so a half-finished week is never compared with a whole one. Less than one minute apart → "Level with the same days last week". Otherwise "↑ 23% · 1h 5m more than the same days last week" (or "↓ … less"); when the percent rounds to zero it reads "<1%". Bars are scaled to the largest value, but never to less than 45 minutes, so a few minutes do not fill the chart. Today's bar is in the accent colour and its value is written above it — except when the Daily goal card is on and the goal is not met yet, because that card already shows today. The "This week / Last week" key shows only when last week has data.
- Gestures and motion: bars grow over 700 ms, 60 ms apart; last week's bars fade in over 360 ms from 420 ms, 40 ms apart; today's value fades in at 600 ms over 300 ms.
- Source: pulse/PulseBoard.tsx:448–463, 770–873; src/history/stats.ts:345–368

**21. Daily goal** — a dial of 27 ticks around three quarters of a circle that fills as today's minutes approach the goal.
- States: no goal → "No goal yet" and "Tap to set one". Goal set → the goal on the right of the title ("30 min"), today's whole minutes in the middle with "min", and under the dial "12m to go" or "Goal met". When the goal is met the middle shows the four Muse bars instead of the number.
- Options: the goal is Off, 15m, 30m, 45m, 1h, 1h 30m or 2h; default Off. Changed in this card's sheet, on Stats, or in Settings › Listening.
- Gestures and motion: on the goal moment (item 16) the dial swells to 106% in 200 ms and settles in 360 ms, and the four bars bounce (each starts 70 ms after the last, from 180 ms; steps of 300, 200, 200, 150 and 150 ms).
- Source: pulse/PulseBoard.tsx:45, 51, 881–1015; src/constants.ts:19

**22. Streak** — how many days in a row music was played, with a seven-pill tally of the last seven days.
- States: nothing yet → "Play today to start one". Streak alive but nothing played today → "Play today to keep it going". At or past the best → "Your longest run yet" and a "New best" mark in the accent colour. Otherwise "N more to beat your best" and "Best N" on the right.
- Rules: a streak still counts when today has no play yet but yesterday had one. "New best" appears only when the current run has passed the best earlier run. Today's pill is accent when played, outlined while the streak is still alive, faint otherwise.
- Source: pulse/PulseBoard.tsx:1018–1061; src/history/stats.ts:386–423

**23. On repeat** — the most played song of the last 30 days as a record half out of its sleeve, with its title, artist, play count and a round play/pause button; the 2nd and 3rd songs follow as small rows.
- States: wide or square. In the wide card the 2nd and 3rd rows also show cover and artist. No artist → "Unknown artist".
- Rules: the round button plays the song, or pauses/resumes it when it is the one playing. Tapping the song itself, or a 2nd/3rd row, opens that song in the full player (starting it first when it is not the one playing).
- Gestures and motion: the record turns only while that song is playing, Home is on screen, the lighter Home is off and the phone's "reduce motion" is off: one full turn every 2400 ms, moved in small steps on the same beat the player uses. On entrance the record swings in from a quarter turn back and rises 12 pt over 760 ms.
- Source: pulse/PulseBoard.tsx:1077–1140, 1284–1428; src/motion/playStep.ts

**24. Top artists** — the most played artists of the last 30 days.
- States: wide → four round pictures in a row, each with name and "N plays". Square → three overlapping pictures (64, 52 and 42 pt) above a numbered list of three with play counts.
- Rules: an artist's picture is the cover of their most played song.
- Source: pulse/PulseBoard.tsx:1132–1191

**25. Top albums** — the most played album large, with the 2nd and 3rd small beside it, then the top album's name and "Artist · N plays".
- States: only one album → just the large cover (up to 104 pt). Artist unknown → "Unknown artist".
- Source: pulse/PulseBoard.tsx:1430–1462

**26. Peak hour** — the hour of the day with the most listening in the last 30 days, above 24 small bars (one per hour).
- States: wide or square. When the current hour is the peak hour the line reads "It's your peak hour" in the accent colour.
- Rules: the peak bar is darkest, the busiest four hours in a row are mid-tone, the rest faint. The line under the figure is "41% of your time, 8–11 PM" (wide) or "8–11 PM · 41%" (square). The axis marks 12 AM, 6 AM, 12 PM, 6 PM (as "12a", "6a", "12p", "6p" in the square card); a mark is hidden when the "now" dot would sit on it. The "now" dot moves at each full hour.
- Source: pulse/PulseBoard.tsx:1194–1281; src/history/stats.ts:527–545

**27. Longest session** — the longest unbroken listen of the last 30 days: its length, two bars comparing the average session with the longest, "Your average: 42m", the day ("Sat 6 Dec") and the clock times ("9:41–11:02 PM").
- Rules: AM/PM is written once when both times are in the same half of the day. The average bar is never thinner than 4%.
- Source: pulse/PulseBoard.tsx:1465–1497

**28. Genre mix** — one bar split into the three most played genres of the last 30 days plus "The rest", with a key giving each share in percent.
- States: wide adds "Share of plays" on the right and puts the key in two columns. No genre tags in what was played → "The songs you played lately have no genre tags".
- Rules: shares are of plays that have a genre tag; plays without one are left out.
- Source: pulse/PulseBoard.tsx:1500–1550

**29. Explorer** — how much of the library has ever been played: a percent, "812 of 2,340 songs heard", a grid of 100 squares (10 × 10) and, when there are any, "37 new to you in 30 days".
- Rules: the percent is rounded down. Filled squares are songs heard; the accent-coloured ones are the share first heard in the last 30 days.
- Gestures and motion: rows of squares light up one after another (from 150 ms, 45 ms apart).
- Source: pulse/PulseBoard.tsx:1556–1612; src/history/stats.ts:449–456

**30. Foot of Home** — a thin rule, a "Customize Home" button, and one line about the library: "2,340 songs · 3 folders · 1 hidden ·" followed by a "Scan" button.
- States: while scanning the button reads "Scanning..." and cannot be pressed. " · N hidden" shows only when folders are switched off.
- Rules: "Scan" rescans the music folders (the same as Rescan now in Settings).
- Gestures and motion: the foot glides to its new place in 320 ms when the board above changes height.
- Source: HomeTab.tsx:67, 568–616

**31. What each card says aloud** — for screen readers each card is read as its name plus a one-line summary of its numbers, with the hint "Opens details. Press and hold to customize Home".
- Source: pulse/PulseBoard.tsx:283–333, 364–365

### 1.2 Card sheets and the mix sheet (opened from Home)

**32. The sheet** — a panel that rises from the bottom to 90% of the screen, with a small heading ("Your listening" for cards, "Mixes for you" for a mix), the card's name, and a close button.
- Gestures and motion: opens in 280 ms and closes in 220 ms; in the lighter Home it fades in 120 ms instead. Dragging the header down moves the panel (the drag starts after 8 pt down and is given up after 20 pt sideways); letting go past one third of the panel height, counting the thrown speed, closes it in 200 ms, otherwise it springs back. Tapping the dimmed area, the close button and Android Back all close it with the same motion. The panel has 32 pt of extra length hidden below the screen so a drag upward shows no gap.
- States: the body is drawn one frame after the panel starts moving, so the opening does not stutter.
- Source: pulse/DetailSheet.tsx:39–44, 107–232

**33. Time tabs** — some sheets have tabs to change the period.
- Options: This week sheet → This week, 30 days, All time (starts on This week). Daily goal → Today, 30 days (starts on Today). Top artists, On repeat, Top albums, Genre mix → This week, 30 days, All time (start on 30 days). Peak hour, Longest session → 30 days, All time (start on 30 days). Streak, Explorer and mixes have no tabs.
- Rules: the choice is not saved; every opening starts on the default.
- Source: pulse/DetailSheet.tsx:56–68, 260–283

**34. What every card sheet contains** — a large headline, sometimes a ± percent chip, one line of explanation, a chart, a short list of facts (name on the left, value on the right), sometimes a Play button, and always "Open full stats" at the bottom, which closes the sheet and opens Stats.
- States: nothing to show for the chosen period → "Nothing yet" and "Play some music and this fills in."
- Source: pulse/DetailSheet.tsx:257–318, 564–566

**35. This week sheet** — headline: time listened. Chart: bars, 150 pt tall.
- Rules: *This week* → ± percent with "vs the same days last week"; facts "Daily average", "Best day" (day · time, or "None yet"), "Days played" (x of y). *30 days* → ± percent with "vs the 30 days before"; same facts. *All time* → "N plays"; bars are weeks, facts become "Weekly average" and "Best week".
- Source: pulse/DetailSheet.tsx:336–372

**36. Daily goal sheet** — *Today*: headline "12 of 30 min" (or "No goal yet"); line "Pick a goal below", "18m to go" or "Goal met. Nice."; a large dial (200 pt) with the percent in the middle, or the Muse bars at one and a half size when met; "Change your goal" with the goal chips (Off, 15m, 30m, 45m, 1h, 1h 30m, 2h); facts "Goal days this week" (x of y) and "Goal streak" (N days). *30 days*: headline "Met on N days"; line "Goal: 30 min a day, last 30 days"; a five-week calendar with the key "Filled: goal met · Pale: played"; facts "Best goal streak" and "Average day".
- Rules: the calendar's first column is the chosen "Week starts on" day. Choosing a goal chip saves at once.
- Source: pulse/DetailSheet.tsx:374–424, 569–610

**37. Streak sheet** — headline "N days"; line "A new best!" or "Your best is N days"; a five-week calendar with the key "Bright: your current run · Pale: other days you played"; facts "Best streak", "Days played, last 30" (x of 30), "Today" (Played / Not yet).
- Source: pulse/DetailSheet.tsx:426–446

**38. Top artists sheet** — headline: the top artist; line "N plays · time"; the top five artists as a ranked list; facts "Albums in your library" and "Share of your plays"; button "Play {artist}".
- Rules: the button plays every song by that artist in the library, in order, and closes the sheet. Songs are matched by the artist's name.
- Source: pulse/DetailSheet.tsx:448–465, 612–649

**39. Peak hour sheet** — headline: the hour; line "When you listen most"; a 24-bar chart; facts "Busiest day" ("Mondays" … "Sundays") and "After 9 PM" (percent of your time).
- Source: pulse/DetailSheet.tsx:37, 467–488

**40. On repeat sheet** — headline: the song; line "Artist · N plays"; the top five songs; fact "Time on this song"; button "Play {title}" (only when the song is still in the library).
- Source: pulse/DetailSheet.tsx:490–500

**41. Top albums sheet** — headline: the album; line "Artist · N plays"; the top five albums; facts "Songs heard" (x of y) and "Time"; button "Play album".
- Rules: the album's songs are found by album name alone. The button plays them in order with the album's name as the source.
- Source: pulse/DetailSheet.tsx:502–517

**42. Longest session sheet** — headline: the longest session; line "Your longest listen in one go"; two bars, Longest and Average, each with its time; facts "Sessions" and "Average session".
- Source: pulse/DetailSheet.tsx:519–529, 651–669

**43. Genre mix sheet** — headline: the top genre; line "X% of plays with a genre tag"; the top five genres as percents; facts "Genres heard" and "Plays without a genre tag" (percent).
- Source: pulse/DetailSheet.tsx:531–543

**44. Explorer sheet** — headline: percent of the library heard; line "812 of 2,340 songs heard"; a large 10 × 10 grid with "Each square is 1% of your library"; facts "New to you, last 30 days" (N songs) and "Never played" (N songs); button "Play Never played", which shuffles the songs never played.
- States: the button is missing when the Never played mix does not exist (fewer than three unheard songs).
- Source: pulse/DetailSheet.tsx:545–558, 671–685

**45. Mix sheet** — the mix's cover (112 pt), one sentence saying what the mix is, "N songs · total time", cover links, play buttons and a list of its songs.
- What one song row shows: cover (44 pt), title, artist (or "Unknown artist") and length as m:ss.
- States: this mix is the one playing → the main button is "Open player". Otherwise "Shuffle play" for the two shuffled mixes (Shuffle all, Never played) and "Play" for the others; the others also get a second, quieter "Shuffle" button. The list heading is "A few of the songs" for shuffled mixes and "Up first" for the others.
- Rules: the list shows the first 8 songs; "Show all N songs" extends it to 100; beyond that a line reads "And N more. Play the mix to hear them all." Tapping a song plays the mix from that song as a fresh queue named after the mix. The sheet keeps following the same mix while it is open even when the mixes are recalculated.
- Source: pulse/DetailSheet.tsx:47–54, 687–816

**46. A photo as a mix cover** — "Add cover" opens the phone's photo picker, lets the person crop a square and uses the photo as that mix's cover everywhere. With a photo set the link reads "Change cover" and a "Remove" link puts the song covers back.
- States: failure → "Could not use that photo. Please try another one."
- Rules: square crop, saved at 85% quality.
- Source: pulse/DetailSheet.tsx:700–739; src/library/mixCovers.ts

**47. How each mix is made** — six mixes, each shown only when it has enough songs.
- Rules: *Shuffle all* — every song, shuffled (needs 1 song). *Favorites* — songs marked favourite (needs 1). *Heavy rotation* — the 25 most played songs of the last 30 days (needs 3). *Recently added* — the 30 newest files (needs 3). *Rediscover* — up to 30 songs played before but not in the last 30 days (needs 3). *Never played* — songs with no play, shuffled (needs 3). A mix cover uses up to four covers, one per album, and avoids covers another mix already uses.
- Source: src/history/mixes.ts; pulse/DetailSheet.tsx:47–54

### 1.3 Week story

**48. Story player** — a full-screen, dark, tap-through story of the last full week. Each slide has its own background colour, a row of progress bars at the top, the week's dates and a close (✕) button.
- Gestures and motion: each slide lasts 5 seconds and its bar fills evenly. A tap on the right two thirds goes to the next slide (on the last slide it closes). A tap on the left third goes back (on the first slide it restarts that slide). Holding a finger down for more than a quarter of a second pauses; letting go continues from the same place. Slide content rises in over 420 ms. The whole story fades in and out. Android Back closes it.
- Rules: seven fixed background colours, one per slide in order. Opening the story marks the week as seen.
- Source: pulse/RecapStory.tsx:22–26, 123–206

**49. Story slides** — up to seven, in this order; a slide is skipped when it has nothing to say.
- Rules: (1) *Time* — "Your week in music 🎧", the time listened, and one of: "Your first full week here. Welcome in ✨", "Good to have you back. Welcome in ✨" (no plays the week before), "N% more than the week before. Turn it up 📈", "N% less than the week before. Quality over quantity 😌". (2) *Song* — "Song of the week 🔁", its cover (220 pt), title, "Artist · N plays", and a "Play it again" button that plays the song and closes the story (only when the file is still there). (3) *Artist* — "Artist of the week 💞", picture, name, "N plays · time". (4) *Peak hour* — the hour and a line by time of day: 5–12 "Morning person, clearly ☀️", 12–17 "Afternoons had the soundtrack 🎧", 17–21 "Evenings are for music 🌆", otherwise "Late nights were your thing 🌙". (5) *Days* — with a goal: "Daily goal 🎯", "N of 7", "days you hit your 30m goal"; without: "Music days", "N of 7", "days with music on"; both with seven day dots. (6) *New* — "New to you 🧭", "N songs", "heard for the first time" (only when N > 0). (7) *Summary* — "That was your week ✨", a grid of the week's facts (time listened, top song, top artist, peak hour, goal days or music days, new songs), a "Share" button (opens the share page for the week) and "Done".
- Source: pulse/RecapStory.tsx:105–110, 208–381

**50. Which week the story covers** — the last *finished* week, counted from the chosen "Week starts on" day.
- States: no plays in that week → no story and no card. A person's very first week is recognised (no history before it) and worded differently on slide 1.
- Rules: the week is named by the date of its first day; that name is what "seen" and "open" are remembered against.
- Source: pulse/RecapStory.tsx:28–103

### 1.4 Share image

**51. Share page** — a full-screen dark page that slides up, showing a picture of the person's listening that can be saved or shared. Top row: close, title ("Share your week", "Share this week", "Share 30 days", "Share all time"), the dates, and a size switch.
- Options: size — Story (9:16, default) or Square (1:1). Style — Cover, Lime (default) or Paper, chosen by swiping the picture sideways or tapping a swatch under it. None of these choices is saved; each opening starts on the defaults.
- Gestures and motion: the three styles sit in a sideways carousel that snaps to each; the ones to the sides are dimmed to 45% and shrunk to 88%. The picture's parts animate in when the page opens (bars grow over 900 ms, the cover drops in over 900 ms, text rises in over 700 ms, 80 ms apart from 140 ms).
- Rules: the Cover style takes its background colour from the top song's cover (when the cover is colourful enough; otherwise a warm yellow).
- Source: pulse/ShareSheet.tsx:16–24, 27–230; pulse/ShareCard.tsx:70–124

**52. Facts on the card** — chips under "On the card" switch facts on and off: Listened, Top song, Top artist, Peak hour, Goal days, New songs, Top genre.
- States: a fact with no data has no chip (no goal → no "Goal days"; no new songs → no "New songs"; no genre tags → no "Top genre").
- Rules: the first five that have data start switched on. At least one must stay on; trying to remove the last shows "Keep at least one fact 🙂". The first fact switched on becomes the large headline; a Story card shows up to five more beneath it, a Square card four.
- Source: pulse/ShareCard.tsx:16–66; pulse/ShareSheet.tsx:86–101, 232–250

**53. Name and photo on the card** — with a profile saved, a switch "Show {name} on the card" (or "Show my photo on the card"); default on. Without a profile, a line "Add your name and photo" with an "Add" link that opens Your profile.
- Source: pulse/ShareSheet.tsx:252–278

**54. Caption** — a text field "Add a caption (optional)", up to 80 characters, with a counter. The caption is printed on the card in quotation marks.
- Source: pulse/ShareSheet.tsx:22, 280–293

**55. Save and Share** — "Save" puts the picture in the phone's photos; "Share" opens Android's share panel with the picture.
- States: making the picture → the Share button reads "Making image..." and both buttons wait. Save: permission refused → "Muse needs permission to save to your photos."; done → "Saved to your photos ✅"; failed → "Could not save the image. Please try again." Share: no share panel on the phone → "Sharing is not available on this phone."; failed → "Could not share the image. Please try again."
- Rules: the saved or shared picture is a PNG exactly 1080 px wide (1920 px tall for Story, 1080 px for Square), whatever the phone's screen size. Saving asks only for permission to add photos, not to read them.
- Source: pulse/ShareSheet.tsx:24, 103–141, 295–308

**56. What is printed on the card** — the "muse" word and bars; the person's picture and name (when switched on); a small heading ("My week in music", "My last 30 days" or "My music so far"); the headline fact; the other chosen facts, each with a small line and an emoji; a small chart of the period's listening (up to the last 30 bars); the caption; and a foot with the dates and "© {year} Muse".
- States: the Paper style adds a top strip with "Weekly", "Monthly" or "All time" and the short dates, and numbers its facts "01", "02"…. The Cover style shows the top song's cover as a tilted sticker instead of the chart.
- Rules: fact wording — Listened: time + "of music" 🎧; Top song: title + "Artist · N plays" 🔁; Top artist: name + plays; Peak hour: hour + "when I listen most" 🦉; Goal days: "N of 7" (week) or "N of {days}" + "{goal} a day" 🎯; New songs: number + "first listens" 🧭; Top genre: name + "N% of plays" 🎸.
- Source: pulse/ShareCard.tsx:27–298; pulse/RecapStory.tsx:60–69; StatsScreen.tsx:568–592

### 1.5 Your profile

**57. Your profile sheet** — a sheet ("Home" · "Your profile") to set an optional name and picture. At the top a preview labelled "On Home" shows the picture and the greeting as Home will draw them.
- Options: Name — up to 24 characters, placeholder "Your name", with a counter and a clear (✕) button while typing. "Surprise me" (a dice button) fills in a playful made-up name and, if no picture has been chosen yet, a random character too.
- Rules: nothing is saved until "Save". The notes read "Or use your own from Photos or Files. Muse only sees the picture you choose." and "Optional. Stays on this phone and only goes on a share card if you switch it on."
- Source: pulse/ProfileSheet.tsx:38–84, 86–230, 262–276; src/settings/profile.ts:15–62

**58. Picture choices** — a grid, five across: "Your picture" (only when a photo is set), "Pick from Photos", "Pick from Files", "No picture", then twelve ready-made characters: Vinyl Vic, Headphone Cat, Sleepy Tape, DJ Bot, Little Quaver, Moon Buds, Cool Sun, Singing Ghost, Boombox Bo, Mic Mo, Drum Dee, Tweet.
- States: errors — "Could not open your photos. Please try again.", "Could not open that file. Please try another one.", "Could not save that photo. Please pick another one."
- Rules: a photo from Photos is cropped square and saved at 85% quality; a file from Files is taken as it is. Tapping the preview picture also opens Photos. Choosing a character or "No picture" drops the photo.
- Source: pulse/ProfileSheet.tsx:104–170, 232–260; src/components/Avatar.tsx

**59. Save, and leaving without saving** — "Save" ("Saving..." while it works) stores the name and picture, gives a success buzz and closes. Closing with unsaved changes asks first: "Discard changes?" — "Your new name and picture are not saved yet." — "Discard" / "Keep editing".
- States: opened from Home, the sheet also has a "Customize Home" row ("Cards, order, sizes") that closes it and opens Customize Home. Opened from the share page, that row is missing.
- Source: pulse/ProfileSheet.tsx:52–84, 150–166, 264–288; HomeTab.tsx:412–420

### 1.6 Customize Home

**60. Customize Home sheet** — a tall sheet ("Home" · "Customize Home") listing every card by section: Music, Today & this week, Last 30 days, Your library. Intro: "Turn parts on or off, pick a size, drag to reorder within a section."
- What one row shows: a drag handle, the card's name, its size choice, and an on/off switch. Rows are 72 pt tall.
- Options: size chips "Square" / "Wide" for cards that have both (On repeat, Top artists, Peak hour, Genre mix, Explorer). Cards with one size show "Wide only" (Your week in music — with the note "Arrives on your week's start day" —, Jump back in, Mixes for you, This week) or "Square only" (Daily goal, Streak, Top albums, Longest session).
- Rules: every change is saved at once and Home redraws behind the sheet. Opened from the foot of Home, from a long press on any card, or from Your profile.
- Source: pulse/CustomizeSheet.tsx:38–117, 144–273; src/settings/pulseBoard.ts:44–59

**61. Week starts on** — three chips at the top of Customize Home: Sat, Sun, Mon.
- Options: Saturday (default), Sunday, Monday. Also in Settings › Listening.
- Rules: sets which days "This week" covers and the day the weekly recap arrives.
- Source: pulse/CustomizeSheet.tsx:26–30, 66–82; src/settings/pulse.ts:17

**62. Drag to reorder** — dragging a row by its handle moves the card up or down inside its own section.
- Gestures and motion: the lifted row follows the finger, grows to 102% and sits on a soft accent background with rounded corners; the rows it passes step aside in 180 ms. A light tick when the drag starts and each time the landing place changes. The row cannot leave its section. Row text stops growing with the phone's text size at 1.3× so rows keep their fixed height.
- Source: pulse/CustomizeSheet.tsx:19–24, 178–232

**63. Reset to default** — a button at the bottom that puts every card back to its starting order, size and on/off state and folds the week card.
- Rules: "Week starts on" is kept.
- Source: pulse/CustomizeSheet.tsx:104–113; src/settings/pulse.ts:22–25

### 1.7 Library

**64. Heading and summary** — the large title "Library" and one line under it.
- States: normally "2,340 songs · 3 folders" (singular "song" / "folder" for one). While Muse is still preparing covers or seek-bar pictures in the background the line reads "Getting covers ready · 120 of 2,340" (or "Getting seek bars ready · …").
- Source: LibraryTab.tsx:1262–1270, 1753–1766; src/library/getReady.ts

**65. Tabs** — Songs first, then two more out of Albums, Artists and Folders. A line under the chosen tab slides to it.
- Options: "Library tabs" — Albums and Artists (default), Albums and Folders, Artists and Folders. Changed by holding any tab (firm buzz, opens the Library tabs sheet) or in Settings › Library. The view left out is found in Collections › Browse.
- States: each view keeps its own list, scroll position and (until the app closes) its own search text once it has been opened. If the open tab is removed by the setting, Library falls back to Songs.
- Gestures and motion: the underline moves in 320 ms on a curve (0.25, 0.9, 0.3, 1); its trailing edge starts 90 ms later, so it stretches and then catches up. Changing tab ends any selection, closes the keyboard and gives a light tick.
- Source: LibraryTab.tsx:139–143, 154, 236–262, 780–835, 1280–1300; src/settings/preferences.ts:59–63

**66. Sorting** — a small arrow button that flips the order with one tap, and beside it the name of the current sort, which opens a "Sort {songs|albums|artists|folders}" sheet.
- Options, Songs: Title (default, A to Z), Artist, Album, Album artist, Date added ("When the file arrived on this phone"), Date modified ("When the file itself last changed"), Year, Duration, Track number, File name, Folder ("Folder path, then file name").
- Options, Albums: Name (default), Artist, Year ("Of its newest song"), Date added ("Of its newest song"). Artists: Name (default), Number of songs. Folders: Name (default), Number of songs, Date added ("Of its newest song").
- Rules: every sort can go either way; the two directions are named by what is sorted — text "A to Z / Z to A", dates "Newest first / Oldest first", lengths "Shortest first / Longest first", numbers "Low to high / High to low", counts "Most first / Fewest first". Songs with the value missing always go last, whichever way the sort runs; ties are settled by title, then by file path. The Songs sort and the three group sorts are each remembered separately.
- Source: LibraryTab.tsx:164–182, 281–295, 660–690, 838–866, 1306–1330, 1645–1653; src/constants.ts:57–69; src/library/sortTracks.ts; src/library/listSorts.ts; src/components/SortSheet.tsx

**67. Search inside Library** — a field under the tabs: "Search songs, artists, albums" on Songs, "Search albums" / "Search artists" / "Search folders" on the others. It filters the open view as letters are typed.
- Rules: every word typed must be found. Songs are matched on title, artist, album, album artist, file name (without its ending) and folder name; accents are ignored; a word shorter than three letters must be the start of a word. Albums, artists and folders are matched on their name and second line. Matching letters are highlighted in the rows. When a song matches only through something the row does not show, a small note under it says why: "Album artist: …", "File: …" or "Folder: …". While searching, a count line reads "12 of 2,340 songs" (or "3 of 210 albums"). Scrolling the list closes the keyboard.
- Source: LibraryTab.tsx:297–320, 672–684, 860, 1120–1130, 1244–1256, 1350–1360; src/library/search.ts

**68. Shuffle button** — beside the search field. Plays exactly what is on screen, shuffled: the shown songs, or all songs of the shown albums, artists or folders.
- States: nothing shown → disabled. Spoken as "Shuffle N songs". Light tick on tap.
- Source: LibraryTab.tsx:1362–1378

**69. Slim bar** — when the page is scrolled, a slim bar (52 pt plus the status-bar space) stays at the top.
- Gestures and motion: its background appears after 8 pt of scroll; the small title "Library" fades in once the large title has gone under it; a search button and a sort button fade in once the search row has gone under it (in 160 ms, out 110 ms).
- Rules: the slim search button scrolls the list to the top and, 300 ms later, puts the cursor in the search field. The slim sort button opens the same sort sheet.
- Source: LibraryTab.tsx:120, 145–148, 870–925, 1538–1578

**70. A–Z strip** — a column of letters down the right edge to jump through the list.
- States: shown on Songs when sorted by Title, Artist, Album or Album artist; on Albums when sorted by Name or Artist; on Artists and Folders when sorted by Name. Hidden when the list has only one letter and while songs are being selected. While it shows, each row's ⋯ button moves inward so the two do not overlap.
- Rules: a jump lands without animation. On Albums the jump lands on the start of the row of two.
- Source: LibraryTab.tsx:940–965, 1580–1588; src/components/AlphabetIndex.tsx

**71. Songs list** — every song in the included folders.
- What one row shows: cover (52 pt); title (a " | " inside a title is drawn fainter); a second line with a small heart when the song is a favourite, then "Artist · Album" (written once when both are the same; a song with no tags shows its folder name, or "Unknown artist"), then " · " and either the length or the value the list is sorted by (year, date, track number, file name…); a ⋯ button on the right.
- States: the playing song's row sits on a soft tinted card, shows moving bars over its cover (a pause icon when paused) and counts down the time left ("−2:14") each second. A song whose file is missing is greyed and cannot be tapped.
- Rules: a tap plays the song with the list as shown (same order, same filter) as the queue, named "Library". Tapping the song that is already playing opens the full player. The ⋯ button opens the song menu (the shared song menu, see src/components — not listed here). A long press starts selecting (item 73).
- Source: LibraryTab.tsx:113–118, 322–351, 380–554, 1105–1140

**72. Swiping a song row** — swipe right for "Play next", swipe left for "Add to queue".
- States: off for songs whose file is missing and while selecting.
- Source: LibraryTab.tsx:548–550; src/components/SwipeQueue.tsx

**73. Selecting several songs** — a long press on a song row starts a selection with that song ticked (firm buzz). After that a tap ticks or unticks a row (light tick).
- States: a bar at the top shows "Cancel", "N selected" and "Select all" (ticks everything currently shown, respecting the search). A bar at the bottom, where the mini player and tabs normally are, offers Play, Play next, Queue, Playlist and Delete (red). The bottom bar and mini player are hidden and tab swiping is locked while selecting.
- Rules: Play starts the ticked songs in list order (queue named "Library"); Play next and Queue add them; Playlist opens the "add to playlist" picker; Delete asks before moving the files to the trash (item 80). Every action ends the selection. Unticking the last song, "Cancel", Android Back and changing tab also end it. Only the Songs view has selection.
- Gestures and motion: the top bar fades in 200 ms / out 160 ms; the bottom bar rises 24 pt in 280 ms and drops away in 180 ms.
- Source: LibraryTab.tsx:134–137, 700–745, 1145–1158, 1590–1643, 1724–1750

**74. Albums grid** — two albums per row.
- What one tile shows: cover (corner radius 16), album name, artist, and "2019 · 12 songs" (the year is that of the album's newest song; no year → just the count).
- Rules: a tap opens the album's page in Collections. A long press opens the album menu (item 76).
- Source: LibraryTab.tsx:948, 1143, 1160–1200

**75. Artists and Folders lists** — one row each.
- What one row shows: a collage of up to four covers (56 pt; a circle for an artist, a rounded square for a folder), the name, a second line — artists: "34 songs · 5 albums"; folders: "34 songs · {where the folder sits}" — and a › arrow.
- Rules: a tap opens that artist's or folder's page in Collections. A long press opens its menu (item 76).
- Source: LibraryTab.tsx:1201–1232

**76. Album, artist and folder menu** — a sheet headed ALBUM, ARTIST or FOLDER and the name, opened by a long press.
- Rules: entries — Play; Shuffle; Play next; Add to queue; Add to playlist (the playlist picker opens a quarter of a second after the sheet closes). Folders have two more: "Exclude from Muse" (note: "Turn it on again in Settings › Library"; a message then says "{folder} is hidden") and "Delete from phone" (note: "34 songs. Other files stay"; asks before deleting, item 80).
- Source: LibraryTab.tsx:1488–1494, 1655–1716

**77. Finding the playing song** — the first time Library is opened after the app starts, the Songs list is already scrolled so the playing (or last played) song sits in the middle. Later, whenever that row is out of view, a small "Playing song" chip with an up or down arrow floats over the list; tapping it scrolls back to the song, centred.
- States: the chip shows only on Songs, only when the song is in the shown list, and only once the row is really off screen (it waits 450 ms after a song change and 180 ms after scrolling stops before deciding). A row counts as on screen when at least half of it is visible.
- Rules: the first-visit jump does not fold the bottom bar and does not animate. If the song is near the top, the list simply stays at the top.
- Gestures and motion: the chip fades in 160 ms and out 140 ms; light tick on tap.
- Source: LibraryTab.tsx:368–377, 966–1100, 1512–1536

**78. Rows arriving** — when a view is opened for the first time, or its sort changes, the first 12 rows arrive one after another.
- Gestures and motion: each row takes 380 ms, 32 ms after the one before; rows rise 10 pt for a first opening or a new sort, or slide 12 pt in from the side the new tab is on. The effect is switched off again after 650 ms so scrolling never triggers it.
- Source: LibraryTab.tsx:122–133, 750–770, 1118

**79. When there is nothing to show** —
- States: no music at all → "No music in your library" / "Turn on a music folder in Settings › Library to see its songs here." An empty Albums, Artists or Folders view → "No albums found" (etc.) / "Rescan your music in Settings › Library to look for songs." A search with no match → `Nothing matches "abc"` with "Try a shorter word, or an artist or album name." on Songs, or "Try a shorter word, or look in Artists." / "…look in Albums." on the others — plus a "Search everywhere" button that opens the app's Search with the same text (it also looks in playlists, genres and folders).
- Source: LibraryTab.tsx:1386–1424

**80. Deleting songs from the phone** — reached from the selection bar, the folder menu and the song menu. A question sheet headed "DELETE FROM PHONE" asks `Delete "{title}"?` or "Delete N songs?" with "Delete" and "Keep"; afterwards a message such as "Moved N songs to the trash".
- Rules: the wording, the Android permission step and what happens to the queue live with the app shell, not with this page.
- Source: src/MuseApp.tsx:900–972; LibraryTab.tsx:1641, 1701–1712

### 1.8 Collections

**81. Collections, first page** — title "Collections" and "4 playlists · 27 favorites", then three parts: Playlists, Smart lists, Browse.
- Source: MoreTab.tsx:603–800

**82. Playlists part** — a grid, two across. The first tile is always "New playlist" (a plus sign); after it come up to three playlists.
- What one tile shows: the playlist's cover, a small pin mark when the person chose to show it here, its name, and one line that follows the sort: "12 songs"; "12 songs · 3 Dec 2026" when sorted by Date created; or the total time when sorted by Length.
- Options: a sort control appears when there is more than one playlist — Date created (default, newest first), Name, Number of songs, Length. Remembered.
- Rules: playlists the person pinned with "Show on Collections" come first (oldest pin first), then the rest in sort order, up to three in all. "New playlist" asks for a name ("New playlist" / "Create playlist") and then opens the new, empty playlist's page. A tap on a tile opens the playlist with its cover flying to the top (item 94). A long press (light tick) opens the playlist menu (item 84).
- Source: MoreTab.tsx:172–177, 197–217, 715–730, 808–850, 864–922; src/library/playlists.ts:20, 66–92

**83. "See all playlists"** — when more than three playlists exist, a row under the grid shows a collage, "See all N playlists" and the first three hidden names ("… and 4 more"). It opens the Playlists page: title "Playlists", "N playlists", the same sort control, a "Find a playlist" search field and the full grid.
- States: search with no match → "No playlist called “abc”."
- Source: MoreTab.tsx:690–708, 730–752

**84. Playlist menu** — a sheet headed PLAYLIST and the playlist's name.
- Rules: entries from a tile's long press — Play and Shuffle (only when the playlist has songs), Add songs, Rename, Change cover, "Show on Collections" or "Move to See all", Delete playlist (red). Entries from the ⋯ on the playlist's own page — Reorder songs (only with more than one song), Add songs, Rename, Change cover, "Show on Collections" / "Move to See all", Delete playlist. Rename asks with "Rename playlist" / "Save name". "Show on Collections" pins the playlist to the first page; only three fit, so pinning a fourth unpins the oldest and the message says so ("{name} shows on Collections" with the detail "{other} moved to See all"; unpinning says "{name} moved to See all"). Delete asks: "Delete playlist?" — `"{name}" will be removed. Your songs stay on your phone.` — "Delete".
- Source: MoreTab.tsx:1270–1356; src/library/playlists.ts:66–82; src/components/AddSongsSheet.tsx; src/components/CoverPickerSheet.tsx; src/components/NamePrompt.tsx

**85. Smart lists** — a sideways shelf of seven lists that fill themselves: Favorites, Most played, Top rated, Low rated, Recently added, Recently played, Longest songs.
- What one tile shows: a collage (132 pt) or the list's icon, the name, and "N songs" — or "Nothing yet", faded, when empty.
- Rules: a tap opens the list's page (item 91). No long press.
- Source: MoreTab.tsx:128–154, 754–765, 924–948

**86. Browse** — rows for the other ways to look through the library: Genres, Years, Album artists, and whichever of Albums, Artists and Folders is not a Library tab.
- What one row shows: a collage, the name, the first three names inside ("Rock, Pop, Jazz") or "None yet", a count, and a › arrow.
- Rules: a tap opens the list page (item 87).
- Source: MoreTab.tsx:610–690, 766–790

**87. List pages (Genres, Years, Album artists, Albums, Artists, Folders)** — a back arrow with the title, "N genres" (etc.), a sort control, and one row per entry.
- What one row shows: a collage (56 pt), the name, "34 songs · 5 albums", a › arrow.
- Options: sort by Name or Number of songs; Years sort by Year or Number of songs. Remembered separately for each kind.
- Rules: a tap opens that entry's songs page with the collage flying to the top. No long press and no menu.
- Source: MoreTab.tsx:178–182, 979–1065

**88. Songs page (shared by albums, artists, genres, years, album artists, folders, smart lists and playlists)** — a back arrow; a large cover (220 pt, corner radius 18); the title (up to two lines); a line such as "Album · 12 songs · 48m"; "Play" and "Shuffle" buttons; then the songs.
- What one row shows: the same row as in Library (item 71), with one difference in the value at the end of the second line: smart lists show their own figure ("14 plays", stars, "2 h ago", a date) while in their own order, and any list sorted by Date added shows the date.
- States: no songs → the buttons are replaced by a sentence: "These songs are no longer in your library." (album, artist, genre…), "No songs from this folder are in your library.", the smart list's own sentence (item 91), "Add songs to fill this playlist." (with an "Add songs" button), or — for a playlist that no longer exists — the title "Playlist removed" and "This playlist was deleted." A group that cannot be found is titled "Not found".
- Rules: Play and Shuffle start a fresh queue named after the page. A tap on a row plays from that song with the page's list as the queue. A long press on a row and its ⋯ both open the song menu (on a playlist the menu also knows which playlist, so it can offer removing the song from it). No swipes and no selection on these pages. A sort control shows when there is more than one song.
- Source: MoreTab.tsx:219–225, 398–480, 951–977, 1067–1268

**89. Sorting on songs pages** — the same small control as elsewhere: an arrow to flip the order, the sort's name, and a sheet headed COLLECTIONS.
- Options: Title, Artist, Album, Date added, Duration — plus the page's own order, which comes first and is the default: playlists "Playlist order" (As arranged / Reversed; note "The order you arranged"); albums "Track order" (First to last / Last to first); artists, genres, years, album artists and folders start on Album; smart lists start on their own order (item 91).
- Rules: remembered per kind of page, not per page: one choice for all albums, one for all other groups, one for all folders, one for each smart list, and one shared by all playlists. The control hides the direction words when the order is the plain default (for example it reads "Playlist order", not "Playlist order, As arranged"). Light tick on each change.
- Source: MoreTab.tsx:157–171, 185–196, 510–601

**90. Album, group and folder pages** — the line under the title starts with the artist for an album (or "Album"), with "Artist" / "Genre" / "Year" / "Album artist" for those, and with "Folder" for a folder.
- Rules: a folder page lists only songs from that one folder that are in the library.
- Source: MoreTab.tsx:105–115, 398–462

**91. Smart list pages** — the line under the title is the list's short description, then the count and total time.
- Rules: *Favorites* — "Songs you loved"; empty: "Tap the heart on any song to keep it here." *Most played* — "Your top 100 by plays"; own order Plays (Most first / Fewest first); empty: "Songs show up here as you listen." *Top rated* — "4 and 5 stars", highest first; own order Rating (Highest first / Lowest first); empty: "Songs you rate 4 or 5 stars show up here." *Low rated* — "1 and 2 stars", lowest first; own order Rating (Lowest first / Highest first); empty: "Songs you rate 1 or 2 stars show up here." *Recently added* — "Newest files first", the 100 newest; own order Date added (Newest first / Oldest first), and the ordinary "Date added" sort is left out because it would be the same; empty: "New songs on your phone show up here." *Recently played* — "Last songs you heard", the last 100 different songs; own order Last played (Latest first / Earliest first); empty: "Songs show up here as you listen." *Longest songs* — "Longest first", the 100 longest; own order Duration (Longest first / Shortest first), ordinary "Duration" left out; empty: "Nothing here yet."
- Source: MoreTab.tsx:122–154, 430–448; src/library/browse.ts:174–239

**92. Playlist page** — the songs page with a ⋯ "Playlist options" button at the top right and an "Add songs" button beside the sort control.
- Rules: songs whose files are gone, or that sit in a folder switched off, are left out of the list (they stay in the playlist). The line under the title is "12 songs · 48m" or "No songs yet".
- Source: MoreTab.tsx:1358–1418

**93. Reorder songs** — from the playlist's ⋯ menu. The list turns into a drag list with the hint "Drag to reorder, swipe left to remove" and a "Done" button.
- Rules: starting it switches the page to "Playlist order" (and saves that as the sort for all playlists). Swiping a row left removes the song from the playlist ("Remove from playlist"). The page cannot scroll while a row is being dragged.
- Source: MoreTab.tsx:1185–1215, 1375–1384, 1410; src/components/UpNextList.tsx

**94. Flying cover** — tapping a playlist tile, a smart list or a row on a list page lifts its picture and flies it to the top of the page that opens, where it becomes the large cover.
- Gestures and motion: one spring, 480 ms, damping 0.86; the new page fades in under it in 200 ms. If the landing spot has not been measured within 900 ms the flight is dropped and the page just shows. With the phone's "reduce motion" on there is no flight.
- Source: MoreTab.tsx:227–231, 296–360, 488

### 1.9 Search

**95. Search page** — opens over the current tab when the search button in the bottom bar is tapped; the text is typed in the bar's own search field. Title "Search" and one line under it.
- States: nothing typed → "2,340 songs in your library". Typed with results → `Results for "abc"`. Typed without → `Nothing found for "abc"` and "Check the spelling, or try a song, artist or album name."
- Rules: results follow the typing with a slight lag so typing stays smooth. Opening any result that is a page (artist, album, playlist, genre, folder) closes Search and opens that page in Collections, with Back leading to Collections' first page. Android Back and the bar's close button close Search. The page fades in 180 ms. Songs in folders that are switched off are not searched.
- Source: SearchScreen.tsx:32–47, 63–160; src/MuseApp.tsx:2095–2106

**96. Before anything is typed** — three parts.
- Rules: *Recently played* — the last 8 different songs. *Your songs* — the first 40 songs in A-to-Z order, with the note "A to Z. Type to find any of your 2,340 songs." (just "A to Z" when there are 40 or fewer); a tap plays the song with the whole A-to-Z library as the queue. *Browse genres* — chips for the 12 genres with the most songs (songs with no genre are not a chip); a tap opens the genre's page.
- What one song row shows: cover, title, "Artist · Album" (or the folder name when untagged), and moving bars when it is the song playing.
- Source: SearchScreen.tsx:49–51, 301–393, 395–419

**97. Filter chips** — above the results: "All", then one chip per kind that has results, each with its count ("Songs 14", "Artists 2", "Albums 3", "Playlists 1", "Genres 1", "Folders 2").
- Rules: a chosen kind shows only that part, in full. If the typing changes so that the chosen kind has no results any more, the page shows All again. The choice is not saved.
- Source: SearchScreen.tsx:53–61, 160–178, 421–433

**98. Top result** — a large card for the single best match (only under "All").
- What it shows: picture, name, and a line: "Song · Artist", "Artist · 34 songs", "Album · Artist" or "Playlist · 12 songs".
- Rules: only songs, artists, albums and playlists can be the top result (never a genre or a folder). When several kinds match equally well, an artist wins over an album, an album over a playlist, a playlist over a song. Tapping a song plays it; tapping anything else opens its page.
- Source: SearchScreen.tsx:178–192, 435–483; src/library/search.ts

**99. Result parts** — Songs, Artists, Albums, Playlists, Genres, Folders, in that order; a part with no results is missing.
- What one row shows: picture or icon, name, a second line (songs: "Artist · Album"; artists, genres, folders and playlists: "N songs"; albums: "Artist · N songs"), and a › arrow — songs show moving bars instead when playing.
- Rules: under "All" the Songs part shows 5 songs and a "See all N songs" link that switches to the Songs chip. At most 50 songs and 8 of each other kind are found. Tapping a song plays it with all the found songs as the queue, named "Search"; tapping anything else opens its page.
- Source: SearchScreen.tsx:49, 193–298, 485–551

**100. How matches are ranked** — best first.
- Rules: a name that is exactly the typed text scores highest (4), then a name that starts with it (3), then a name where a later word starts with it (2), then a name that merely contains it (1). A song can also match through its artist (worth 80%), its album (60%) or its file name (50%). Accents and capitals are ignored.
- Source: src/library/search.ts

### 1.10 Stats

**101. Stats page** — opened by "Open full stats" on any card sheet; takes Home's place inside the Home tab. Top row: a back arrow ("Back to Home"), the title "Your stats", and a share button.
- States: the share button shows only when the chosen period has plays. Reading history → "Loading your history..."; a history error → its text instead of the cards.
- Rules: the share button opens the share page (item 51) titled "Share this week", "Share 30 days" or "Share all time". Back (arrow or Android Back) returns to Home.
- Source: StatsScreen.tsx:100–135, 168–174, 560–598

**102. Period tabs** — This week, 30 days, All time.
- Options: starts on This week each time; not saved.
- Gestures and motion: the cards under the tabs fade in over 220 ms when the period changes.
- Source: StatsScreen.tsx:37–44, 136–150, 175

**103. "Your week in music" row** — when a recap exists, a row with the week's dates and "Play ›" that opens the week story (item 48).
- Source: StatsScreen.tsx:152–168, 556–566

**104. Listening time** — a card labelled LISTENING TIME with the total time, a chip such as "↑ 12% vs the same days last week" (or "vs the 30 days before"; none for All time), four small facts ("214 plays", "96 songs", "31 artists", "1h 5m a day") and a chart.
- Rules: the chart is bars for This week and a filled line otherwise; 130 pt tall; its read-out line starts with "Today" (or "This week" when the points are weeks). For All time each point is a week ("Week of 3 Nov"). When a daily goal is set and the chart shows days, a goal line is drawn across it.
- Source: StatsScreen.tsx:176–218; src/components/charts (TimeChart)

**105. Daily goal** — with a goal: "DAILY GOAL · 30M", "12 of 30 days", a meter, "4 days in a row now", "9 best run" and the note "Change your goal in Settings or on Home." Without a goal: "DAILY GOAL", "Set a goal to see how often you reach it." and the goal chips (Off, 15m, 30m, 45m, 1h, 1h 30m, 2h), which save at once.
- Source: StatsScreen.tsx:220–258; src/components/GoalPicker.tsx

**106. Nothing played in the period** — "No plays in this time yet" / "Play some songs and your charts will fill in here." takes the place of everything from "Your rhythm" down to "How you listen".
- Source: StatsScreen.tsx:260–267

**107. Your rhythm** — heading with the note "You listen most around 9 PM, and most on Sat"; a BY HOUR clock chart (230 pt) and a BY DAY OF THE WEEK bar chart (Mon to Sun) whose read-out starts "Top day: Sat".
- Source: StatsScreen.tsx:42, 268–302

**108. Top songs** — "Top songs", "Ranked by plays": up to 10 rows.
- What one row shows: rank number, cover, title, "Artist · time listened" ("Unknown artist" when there is none), and "N plays".
- Rules: a tap plays the song. A song no longer in the library cannot be tapped.
- Source: StatsScreen.tsx:304–346

**109. Top artists, albums, genres, folders** —
- Rules: *Top artists* — up to 8, as ranked bars with "N plays". *Top albums* — a sideways shelf of up to 10 covers (120 pt) with name and plays; not tappable. *Top genres* — up to 8 as ranked bars with percents of the plays that have a genre; a footnote says "{n} of {N} plays had no genre in the song file, so they are left out."; with no genre anywhere: "None of these songs have a genre saved in their files yet. Muse reads the genre tag from each song." *Top folders* — "Where your music comes from", up to 6 as ranked bars.
- Source: StatsScreen.tsx:348–443; src/history/stats.ts

**110. How you listen** — three cards.
- Rules: FINISHED OR SKIPPED — a split bar of Finished and Skipped with "A skip is a song you left in under 30 seconds." (or, while there is nothing to count yet, "Skips are counted for new plays. Check back after a few songs."). A skip is a play that lasted less than 30 seconds, or less than 80% of the song when the song itself is shorter. NEW OR FAMILIAR — a split bar of "First listens" and "Replays". SESSIONS — "N sessions", "{time} on average", "{time} longest" and "A session ends after 10 minutes with no music."
- Source: StatsScreen.tsx:445–503; src/history/stats.ts

**111. Activity and library explored** — shown for all history, whatever period is chosen.
- Rules: "Activity", "The last 18 weeks": "N days in a row now", "N best streak" and a calendar of small squares, one per day, darker for more listening, weeks as columns starting on Monday. LIBRARY EXPLORED: a percent, a meter and "You have played 812 of your 2,340 songs." (only when the library has songs). When some old listening times had to be guessed from song length, a last note reads "Some older times are a best guess based on song length. New plays are timed exactly."
- Source: StatsScreen.tsx:43, 506–552; src/history/stats.ts:425–447

### 1.11 Settings

**112. Settings, first page** — title "Settings", the line "Make Muse look, sound and play your way.", a round search button, and seven rows in three groups.
- What the rows are: Look & feel ("Theme, accent, app icon, covers"); Player ("Skin, cover, song details, controls"); Sound ("Equalizer, crossfade, sleep timer") — Library ("Folders, rescan, short audio"); Listening ("Daily goal, week, history") — App & data ("Backup, storage, start page, help"); About & updates ("Version 2.1.1", or "Version 2.1.1 · Muse 2.2 is ready" when a newer version is known).
- Rules: each row opens a page with a back arrow, a title and a line under it: Look & feel "How Muse looks, everywhere"; Player "The full-screen player"; Sound "What you hear, and when"; Library "Where your songs come from"; Listening "Your goal, your week, your history"; App & data "Backup, storage and help"; About & updates "Your version, new versions and credits".
- Source: SettingsTab.tsx:105–113, 386–440

**113. Search settings** — a page with a text field ("Try sleep, dark or bluetooth") that opens with the keyboard up.
- States: nothing typed → a "Popular" list: Equalizer, Crossfade, Fade out before sleep, Back up now, Pause history, Light or dark. Typed → "N results" and the matching settings, each with its page name under it. No match → `Nothing called "abc". Try sleep, cover or bluetooth.`
- Rules: 53 settings can be found. Every typed word must appear in the setting's name, its page name or its list of extra words (for example "bluetooth" finds Pause on disconnect; "new phone" finds Back up now).
- Source: SettingsTab.tsx:164–224, 442–489

**114. Jump to a found setting** — tapping a search result opens the setting's page, scrolls it so the setting sits 160 pt from the top, and makes it glow briefly.
- Gestures and motion: the scroll starts 380 ms after the page opens; the glow is the accent colour at one fifth strength, fading in over 220 ms, holding 700 ms, fading out over 900 ms.
- Rules: three settings are only visible in some states; for those the glow goes to the setting that reveals them: Short audio limit → Skip short audio; Mini player → Bar style; DSD over PCM → Bit-perfect USB.
- Source: SettingsTab.tsx:224, 287–345

**115. Look & feel › Theme** — "Light or dark": System, Light, Dark. Under it a switch "AMOLED black".
- Options: default System. AMOLED black default off; note "Pure black. Easier on battery with OLED screens"; while the app is not dark the switch is disabled and reads "Turn on Dark to use this".
- States: a save error for either is shown under the group.
- Source: SettingsTab.tsx:115–119, 540–560

**116. Look & feel › Accent** — a row of ready-made colour dots (the chosen one is ringed and named above the row), a last dot that opens the full palette sheet, and a switch "Match cover art" ("Takes the Muse color closest to the playing cover").
- Options: default colour lime; Match cover art default off. With it on, a note reads "Grey covers use the color above."
- Rules: light tick when a different colour is tapped.
- Source: SettingsTab.tsx:561–605; src/theme (accent options); src/components/PaletteSheet.tsx

**117. Look & feel › Bar** — a small live preview of Home with the bottom bar, then "Style": Blur or Solid; then, only for Blur, "Mini player": Joined or Floating.
- Options: Style default Blur ("See-through glass that blurs what scrolls behind it."); Solid ("No blur, easier on older phones. The mini player sits on the bar."). Mini player: Joined ("Joined to the tabs") or Floating ("Floating above the tabs"); the stored default is Floating, but new installs are given Joined during setup.
- Source: SettingsTab.tsx:128–131, 606–640; src/theme/glassStyle.ts:12–15; src/components/HomePreview.tsx

**118. Look & feel › Covers** — "Cover art": Covers or Muse art; "Muse art style" (opens a sheet: Shapes, Bauhaus, Stripes, Orbit, Letter); switch "Best cover in the file".
- Options: Cover art default Covers ("Muse art only shows when a song has no cover"); Muse art ("Muse art for every song, playlist and mix"). Muse art style default Shapes. Best cover default on ("If a song holds several pictures, show the biggest front cover"); with Muse art chosen it is disabled and reads "Not used while Muse art is on".
- Source: SettingsTab.tsx:120–123, 641–681; src/components/ArtStyleSheet.tsx

**119. Look & feel › Display** — "App icon" (shows the chosen icon's name; opens the app icon sheet) and a switch "Full screen" ("Hides the status bar while Muse is open").
- Options: App icon default Muse. Full screen default off.
- Source: SettingsTab.tsx:683–703; src/components/AppIconSheet.tsx

**120. Look & feel › Battery** — one switch, "Save battery" ("Solid bar, simpler covers, no cover colors. Lighter on older phones").
- Rules: it is not a setting of its own but a shortcut. On: bar style Solid, Best cover in the file off, Cover color wash off, Match cover art off. Off: bar style Blur, Best cover on, Cover color wash on, Match cover art off. The switch shows as on only while all four match the "on" set, so changing any of them by hand turns it off. On also makes Home lighter (item 14). Notes: off → "Changes the bar, covers and cover colors above, the color wash in Player, and calms Home: no entrances or spinning."; on → "Turn it off to bring back the full Muse look."
- Source: SettingsTab.tsx:535–539, 705–725; src/settings/preferences.ts:126–131

**121. Player › skin card** — a small picture of the player in the chosen skin beside "SKIN", the skin's name, a line about it, a tag such as "Wave seek bar" and a "Change skin" button; under it "{N} skins, all with the same controls, lyrics and Up Next."
- Rules: the card or the button opens the skin sheet (light tick). The preview uses the playing song, or a sample when nothing has played, and is tinted like the real player.
- Options: default skin Classic.
- Source: SettingsTab.tsx:730–806; src/components/PlayerSkinSheet.tsx

**122. Player › Seek bar** — "Style in {skin}": Wave, Straight or Waveform, with a line describing the chosen one.
- Rules: remembered separately for each skin; a skin that has not been changed uses its own built-in style.
- Source: SettingsTab.tsx:807–819; src/player (seek bar styles)

**123. Player › Cover** — two switches: "Cover color wash" ("A hint of the cover's color behind the player"; default on) and "Shrink cover when paused" (default off).
- Source: SettingsTab.tsx:821–839

**124. Player › Under the title** — switches "Audio details" ("Format, bitrate, sample rate"; default on) and "Play count" (default on); and "End time": Song length (default) or Time left ("You can also tap it in the player").
- Source: SettingsTab.tsx:160–163, 841–869

**125. Player › Controls** — "Play button": Accent (default; "In your accent color, so it stands out") or Neutral ("White in dark mode, black in light"; in the Sleeve skin "In the sleeve’s own ink"). Switch "Volume slider" (default off) and, when on, "Volume slider in {skin}": Line, Bar or Lamps, remembered per skin. "Previous button": Restart first (default; "Past 3 seconds it starts the song again. Tap again to go back") or Always go back ("Always goes to the song before").
- Source: SettingsTab.tsx:124–127, 143–146, 871–925; src/components/VolumeSlider.tsx

**126. Sound › Equalizer row** — shows the name of the chosen preset and opens the Equalizer page (item 146).
- Source: SettingsTab.tsx:929–940

**127. Sound › Between songs** — "Crossfade": Off, 2s, 4s, 6s, 8s, 12s.
- Options: default Off ("One song ends, the next starts"); otherwise "Each song fades out over N seconds as the next fades in". Note: "Skipping always cuts over at once."
- Source: SettingsTab.tsx:148–152, 942–962; src/settings/preferences.ts:122

**128. Sound › Audio output** — switches "Hi-Res audio", "Bit-perfect USB" and (only while Bit-perfect is on) "DSD over PCM (DoP)", then a line "Playing through" that describes what the sound is going out of right now.
- Options: Hi-Res default on ("24-bit songs keep every bit. Changes apply when Muse starts again"; off: "Every song plays as 16-bit"). Bit-perfect default off; its line is "Needs Android 14 or newer", "{DAC name} connected" or "Plug in a USB DAC to use it". DoP default off ("DSD plays as PCM. Turn on if your DAC plays DSD"; on: "DSD reaches the DAC as it is").
- Rules: note with Bit-perfect on: "While a song plays bit-perfect, the equalizer, crossfade, speed and fades are off, and the DAC sets the volume. The first moment after play or a seek fades in."; off: "Bluetooth always re-encodes sound, so bit-perfect works over USB only."
- Source: SettingsTab.tsx:1030–1086; src/playback/output.ts

**129. Sound › Headphones** — switches "Pause on disconnect" ("Headphones or Bluetooth"; default on) and "Resume on reconnect" (default off; "Plays again when they come back, if Muse paused for them").
- States: Resume needs Pause to be on, otherwise it is disabled and reads "Needs Pause on disconnect".
- Source: SettingsTab.tsx:964–990

**130. Sound › Coming back to a song** — "Start over or continue": Start over (default; "Every song starts from the beginning"), Over 10 min ("Songs over 10 minutes go on where you left them"), Every song ("Every song goes on where you left it"). Note: "A finished song always starts from the beginning."
- Source: SettingsTab.tsx:138–142, 992–1012; src/library/continueRules.ts:5

**131. Sound › Sleep timer** — switch "Fade out before sleep" ("Lowers the volume over the last 30 seconds"; default on).
- Source: SettingsTab.tsx:1014–1026; src/settings/preferences.ts:123

**132. Library › Rescan, Included folders, Library tabs** — "Rescan now" with the song count under it ("Scanning…" / "Looking through your folders" while it runs; note "Muse also checks for new music each time it opens."); "Included folders" (opens item 150); "Library tabs" showing "Songs, Albums and Artists" (opens the same sheet as holding a Library tab; note "Songs comes first. The view you leave out is in Collections › Browse. Or hold a tab in Library.").
- Source: SettingsTab.tsx:1161–1194; src/components/LibraryTabsSheet.tsx

**133. Library › APE, WavPack and DSD** — Android does not list these file types as music, so Muse needs help to find them. A switch "Find them automatically" ("Uses Android's All files access"; on: "Muse looks for them all over your phone"); without it, a list of folders the person picked, each with "Remove", and a "Pick a folder" row.
- States: on Android 10 and older the switch is not needed: "Already on" / "Android 10 and older let Muse find these files". Messages: "Added {folder}" / "Looking for songs in it"; "Removed {folder}" / "Its songs leave Muse. The files stay on your phone". Notes: "Android does not list these files. Let Muse find them, or pick the folders that hold them." and, with automatic on, "Muse only reads these files. Folders you turned off stay off."
- Rules: adding or removing a folder rescans.
- Source: SettingsTab.tsx:1091–1159; modules/muse-audio-metadata (folder picking, All files access)

**134. Library › Skip audio from** — a group for leaving out sound that is not music. The group is drawn by a shared part and is listed with the components; this page only places it and lets settings search find it (with the words whatsapp, telegram, voice notes, call recordings, ringtones, alarms, notifications, exclude).
- Source: SettingsTab.tsx:1196–1198; src/components/FolderPicker.tsx (SkipAudioFrom)

**135. Library › Short audio** — switch "Skip short audio" ("Leaves out voice notes and ringtones"; default off) and, only while it is on, "Shorter than": 15s, 30s (default), 1 min, 2 min.
- Rules: notes — off: "Voice notes and ringtones are usually under 30 seconds."; on: "Short files stay on the phone. Muse just does not list them."
- Source: SettingsTab.tsx:153–159, 1199–1230; src/settings/preferences.ts:121

**136. Library › Access** — "Audio permission" opens Android's settings page for Muse ("Opens Android settings for Muse.").
- Source: SettingsTab.tsx:1232–1243

**137. Listening › Daily goal and Week starts on** — the goal chips (Off, 15m, 30m, 45m, 1h, 1h 30m, 2h) under the heading "30 minutes a day" or "No goal set" (note "Your progress shows on Home."); and "Week starts on": Saturday (default), Sunday, Monday (note `Sets "This week" on Home and the day your weekly recap arrives.`).
- Source: SettingsTab.tsx:1264–1289

**138. Listening › History** — switch "Pause history" (default off; "Nothing gets recorded while this is on"; on: "Paused. Home reminds you") and a row "Clear listening history" showing "N plays".
- Rules: notes — "History stays on this phone. It powers stats, play counts, your goal, the recap and mixes." / while paused "While paused, stats, play counts, your goal, the recap and mixes all stand still." Clearing asks: "Clear listening history?" — "This removes N plays. Stats, play counts, goal streaks, the weekly recap and mixes start over. Playlists, favorites and ratings stay." — "Clear history"; then the message "Listening history cleared".
- Source: SettingsTab.tsx:1245–1262, 1290–1317

**139. App & data › Backup and restore** — "Back up now" ("Last backup {date}" or "Not backed up yet") and "Restore from a backup". Note: "One file with your playlists, favorites, ratings, history, photos and settings. Your music files are not included."
- Rules: *Back up* first shows what will go in: "Back up Muse" — "N playlists, N favorites, N ratings, N plays, N photos and your settings go into one file. Next, pick where to save it." — "Pick a folder"; then Android's folder picker; then "Backup saved" with the file name. Failures: "Could not save the backup" / "Try a different folder"; "Could not make the backup". *Restore* opens Android's file picker, then asks: "Restore this backup?" — "Made {date}: N playlists, N favorites, N ratings, N plays and N photos. This replaces everything Muse has saved on this phone now. Your music files are not touched. Muse closes when it is done; open it again to see everything." — "Replace everything". Playback is paused, the data is swapped, and the app closes itself. Failures: "Could not restore the backup"; "Could not open that file" (or the file's own error text). Each row shows a busy spinner while it works.
- Source: SettingsTab.tsx:225, 1338–1445, 1463–1480; src/settings/backup (pickBackup, restoreBackup)

**140. App & data › Storage** — "Cache" with its size ("Tap to clear. Covers and waveforms come back as songs show up", or "Empty"), and two plain lines: "Covers and photos you picked" and "Listening history", each with its size. Note: "Your music files are never touched."
- States: sizes show "…" until they have been measured (measured after the page appears).
- Rules: clearing asks: "Clear the cache?" — "Covers and waveforms are made again, one by one, as songs show up. Covers you picked and your music are not touched." — "Clear". Failure: "Could not clear the cache".
- Source: SettingsTab.tsx:1341–1375, 1482–1495

**141. App & data › General** — "Open on launch": Last used (default), Home, Library, Collections; switch "Haptic feedback" ("A light tap on buttons and switches"; default on).
- Source: SettingsTab.tsx:132–137, 1497–1517

**142. App & data › Help** — "Set up Muse again" ("Look, player, battery and a quick tour") reruns the setup steps without touching folders; "Reset settings" (red) asks: "Reset settings?" — "Look, player, sound, library and listening settings go back to how Muse starts. Your music, playlists, favorites, ratings, history and equalizer stay." — "Reset"; then "Settings reset". Note: "Your folders and music stay as they are."
- Rules: reset puts back every preference (Pause history is kept as it is), bar style Blur, week start Saturday, goal Off, theme System, accent lime, AMOLED black off, Full screen off.
- Source: SettingsTab.tsx:1446–1460, 1519–1527; src/MuseApp.tsx:579–592

**143. About & updates › Updates** — a card with the app icon, "Muse 2.1.1", a line saying when updates were last checked, a status dot with a word, and one button.
- States: checked line — "Checking GitHub…", "Checked just now", "Checked 12 min ago", "Checked 3 h ago", "Checked on {date}" (after a day), "Not checked yet". Status — "Up to date", "Update ready", "No release", "Offline" (none before the first check, unless the daily check already found a newer version). Button — "Check for updates", "Checking…", or "Get Muse {version}" (which reopens the update sheet instead of checking again).
- Rules: every check ends in a sheet: a newer version → the update sheet (see src/components/UpdatePopup); newest already → "You're up to date" / "Muse 2.1.1 is the newest version." / "Done"; nothing published → "No release yet" / "Muse has not published a release on GitHub yet. Check again later." / "Done"; no connection → "Couldn't check" / "Muse could not reach GitHub. Check your connection and try again." / "Try again" / "Close". A check that got an answer saves the time and the version found.
- Source: SettingsTab.tsx:227, 1323–1337, 1531–1662; src/settings/updatePrompt.ts

**144. About & updates › Tell me about updates** — a switch (default on).
- States: on → "Shows what's new when a version comes out" (or "Reminders paused until 4 Jan" after "remind me later"); off → "Off. Check here when you like". Notes: on → "Muse asks GitHub for the newest version once a day. Nothing about you or your music is sent."; off → "Muse asks GitHub for the newest version only when you tap. Nothing about you or your music is sent."
- Rules: flipping the switch either way ends a paused reminder.
- Source: SettingsTab.tsx:1608–1616, 1662–1680

**145. About & updates › About** — the Muse mark, the line "All your music. Right on your phone.", three pills ("Version 2.1.1", "Works offline", "No account"), the sentence "Muse is free for everyone. To share a changed copy, upload it somewhere else or sell it, ask {maker} first.", a "Read the license" link (opens the license on GitHub in the browser), an "Open-source notices" link (opens a sheet: "Open-source notices" — "Muse plays APE, WavPack and Apple Lossless with decoders from these projects." — a scrolling, selectable list — "Done"), the maker's credit with links, and "© {year} Muse".
- Source: SettingsTab.tsx:1682–1745; src/components (MakerCredit, Brand)

**146. Equalizer page** — a back arrow with "Equalizer"; a switch "Equalizer" (its line is the preset's name, or "Off. Your music plays as recorded."); a "Preset" row showing the preset's name (opens the preset sheet); a "Bands" card; "Bass boost"; and "Phone equalizer".
- Rules: Back returns to where the page was opened from: Settings › Sound, or the full player (which reopens).
- Source: EqualizerTab.tsx:20–100; src/MuseApp.tsx:1251–1419; src/components (PresetSheet)

**147. Bands** — ten vertical sliders, one per band from 31 Hz to 16 kHz, each from −12 to +12 dB, 200 pt tall, with a "Flat" button in the card's corner.
- States: "Flat" is disabled when every band is already at 0.
- Rules: "Flat" sets every band to 0 and names the preset "Flat" (light tick). Moving a band by hand turns the preset's name into "Custom". The sound changes while the slider is still being dragged.
- Source: EqualizerTab.tsx:100–133; src/equalizer/sound.ts; src/components (band sliders)

**148. Bass boost** — one slider from 0 to 10 dB in half steps; reads "Off" at 0. Changing it keeps the preset's name. Note: "Muse lowers the level by your biggest boost, so loud parts never distort."
- Source: EqualizerTab.tsx:135–146

**149. Phone equalizer** — a row that opens the phone's own sound effects panel. Note: "Your phone's own sound effects, such as Dolby Atmos or the maker's equalizer, if it has them."
- States: the phone has no such panel → a notice: "Could not open the phone equalizer" — "Open your phone settings and look for Sound quality and effects." — "OK".
- Source: EqualizerTab.tsx:36–48, 147–150

### 1.12 Setup pages

**150. Included folders** — a page listing the phone's music folders with a switch each, "Save" and "Cancel". Title "Included folders" and the line "Muse plays songs from the folders you keep on".
- States: during first setup (no choice saved yet) the title is "Choose your folders", there is no "Cancel", and Back returns to setup. While saving, the button reads "Saving..." and is disabled.
- Rules: nothing changes until "Save". "Cancel" and Back put the switches (and the "Skip audio from" choices) back to what was saved and return to Settings. The folder list itself is drawn by src/components/FolderPicker.tsx.
- Source: SetupScreens.tsx:12–66; src/MuseApp.tsx (screen "folders")

**151. Permission refused** — shown when the person said no to audio access. A picture labelled "YOUR CHOICE", "NO PROBLEM", the heading "You are in control.", "Muse needs audio access to find your music. You can try again or turn it on in Settings.", a main button "Open Settings" (Android's settings for Muse) and a text button "Try again" (asks again).
- Source: SetupScreens.tsx:68–105

**152. APK needed** — shown only when the app runs inside Expo Go, which cannot read the phone's music. "APK REQUIRED", "QUICK NOTE", "Install Muse on your phone.", "Expo Go cannot scan your phone's music library. Build and install the APK to use your songs.", and two buttons, "Back to permission" and "Back".
- Source: SetupScreens.tsx:107–134

## 2. Settings and saved data

Everything the pages read or change that outlives the page. "Storage key" is the name the data is saved under on the phone; a field is one value inside it.

| Key or field | What it holds | Default | Choices or range | Where the user changes it | Source |
|---|---|---|---|---|---|
| `@muse/pulse/v1` → `board` | Home's cards: which are on, their order, their size | Order and sizes in item 11; Peak hour, Longest session, Genre mix, Explorer off | on/off; Square or Wide where a card has both | Customize Home | src/settings/pulseBoard.ts:44–104; src/settings/pulse.ts:7–15 |
| `@muse/pulse/v1` → `layout` | Version number of the board layout, used to bring an older saved board up to date | 3 | — | not shown | src/settings/pulseBoard.ts:61, 106–152 |
| `@muse/pulse/v1` → `weekStart` | First day of the week | 6 (Saturday) | 6 Saturday, 0 Sunday, 1 Monday | Customize Home; Settings › Listening | src/settings/pulse.ts:17; pulse/CustomizeSheet.tsx:26–30; SettingsTab.tsx:1276–1289 |
| `@muse/pulse/v1` → `recapSeen` | The week whose story was last opened (drives the "New" mark) | none | a week's first day | opening the week story | src/settings/pulse.ts:27; HomeTab.tsx:392–400 |
| `@muse/pulse/v1` → `recapOpen` | The week whose card is shown open instead of folded | none (folded) | a week's first day or none | "Show" / "Hide" on the week card; Reset to default | src/settings/pulse.ts:22–35; pulse/PulseBoard.tsx:467–520 |
| `@muse/pulse/v1` → `goalCelebrated` | The day the goal moment last played | none | a day | automatic | src/settings/pulse.ts:37; HomeTab.tsx:243–258 |
| `@muse/profile/v1` | Name, chosen character, photo | empty name, no character (−1), no photo | name up to 24 characters; character 0–11; one photo | Your profile | src/settings/profile.ts:7–62; pulse/ProfileSheet.tsx |
| `@muse/listening-goal/v1` | Daily goal in minutes | 0 (Off) | 0, 15, 30, 45, 60, 90, 120 | Daily goal sheet; Stats; Settings › Listening | src/constants.ts:18–19; src/components/GoalPicker.tsx |
| `@muse/library-view/v1` → `sortBy`, `sortDirection` | Sort of the Songs list in Library | Title, A to Z | 11 sorts × 2 directions (item 66) | Library sort control | src/constants.ts:14, 57–69; LibraryTab.tsx:838–866; src/MuseApp.tsx |
| `@muse/library-view/v1` → `tab` | The Library tab last open | Songs | Songs, Albums, Artists, Folders | tapping a Library tab | src/constants.ts:14; src/MuseApp.tsx |
| `@muse/list-sorts/v1` → `library:albums`, `library:artists`, `library:folders` | Sort of each Library group view | Name, A to Z | item 66 | Library sort control | LibraryTab.tsx:164–182, 667, 854; src/library/listSorts.ts:14–31 |
| `@muse/list-sorts/v1` → `collections:playlists` | Sort of the playlist grid | Date created, newest first | Date created, Name, Number of songs, Length | Collections › Playlists sort control | MoreTab.tsx:172–177, 197–217 |
| `@muse/list-sorts/v1` → `collections:groups:{album, artist, albumArtist, genre, year, folders}` | Sort of each Browse list page | Name, A to Z (Years: Year) | Name, Number of songs (Years: Year, Number of songs) | list page sort control | MoreTab.tsx:178–182, 998 |
| `@muse/list-sorts/v1` → `collections:album`, `collections:group`, `collections:folder`, `collections:smart:{id}`, `collections:playlist` | Sort of the songs on album pages, other group pages, folder pages, each smart list, and all playlists | the page's own order (item 89) | own order, Title, Artist, Album, Date added, Duration | songs page sort control; "Reorder songs" sets the playlist one to Playlist order | MoreTab.tsx:157–171, 398–480, 1381 |
| `@muse/playlists/v1` → `pinnedAt` (and name, songs, cover, date created) | Playlists; `pinnedAt` marks "Show on Collections" | not pinned | at most 3 pinned | playlist menu | src/library/playlists.ts:20–92; MoreTab.tsx:1270–1356 |
| `@muse/glass-style/v1` | Bar style | Blur | Blur, Solid | Settings › Look & feel › Bar; Save battery | src/theme/glassStyle.ts:12–34; SettingsTab.tsx:606–640 |
| `@muse/theme/v1` | Light or dark | System | System, Light, Dark | Settings › Look & feel › Theme | src/constants.ts:6; SettingsTab.tsx:115–119, 540–560 |
| `@muse/amoled/v1` | AMOLED black | off | on/off (only used in dark) | Settings › Look & feel › Theme | src/constants.ts:8; SettingsTab.tsx:548–558 |
| `@muse/accent/v1` | Accent colour | lime | ready-made colours or any palette colour | Settings › Look & feel › Accent | src/constants.ts:7; SettingsTab.tsx:561–597 |
| `@muse/full-screen/v1` | Full screen | off | on/off | Settings › Look & feel › Display | src/constants.ts:9; SettingsTab.tsx:692–701 |
| `@muse/folder-rules/v1` | Folders switched off | none | any folder | Included folders; "Exclude from Muse" in Library's folder menu | src/constants.ts:5; SetupScreens.tsx:12–66; LibraryTab.tsx:1695–1700 |
| `@muse/preferences/v1` → `startTab` | Open on launch | Last used | Last used, Home, Library, Collections | Settings › App & data | SettingsTab.tsx:132–137, 1499; src/settings/preferences.ts:243 |
| … → `haptics` | Haptic feedback | on | on/off | Settings › App & data | SettingsTab.tsx:1508–1516 |
| … → `dynamicAccent` | Match cover art | off | on/off | Settings › Look & feel › Accent; Save battery | SettingsTab.tsx:596–604 |
| … → `miniDock` | Mini player | Floating (new installs are saved as Joined during setup) | Joined, Floating | Settings › Look & feel › Bar (Blur only) | SettingsTab.tsx:128–131, 626–638 |
| … → `artworkStyle` | Cover art | Covers | Covers, Muse art | Settings › Look & feel › Covers | SettingsTab.tsx:120–123, 642–658 |
| … → `artSet` | Muse art style | Shapes | Shapes, Bauhaus, Stripes, Orbit, Letter | Settings › Look & feel › Covers | SettingsTab.tsx:659–665 |
| … → `bestFileCover` | Best cover in the file | on | on/off | Settings › Look & feel › Covers; Save battery | SettingsTab.tsx:666–680 |
| … → `appIcon` | App icon | Muse | the icons in the app icon sheet | Settings › Look & feel › Display | SettingsTab.tsx:684–691 |
| … → `playerSkin` | Player skin | Classic | the skins in the skin sheet | Settings › Player | SettingsTab.tsx:759–806 |
| … → `seekBars` | Seek bar style, one per skin | each skin's own | Wave, Straight, Waveform | Settings › Player › Seek bar | SettingsTab.tsx:807–819 |
| … → `coverBackground` | Cover color wash | on | on/off | Settings › Player › Cover; Save battery | SettingsTab.tsx:822–830 |
| … → `shrinkArtworkOnPause` | Shrink cover when paused | off | on/off | Settings › Player › Cover | SettingsTab.tsx:831–838 |
| … → `showAudioDetails` | Audio details | on | on/off | Settings › Player › Under the title | SettingsTab.tsx:842–850 |
| … → `showPlayCount` | Play count | on | on/off | Settings › Player › Under the title | SettingsTab.tsx:851–858 |
| … → `showTimeRemaining` | End time | Song length | Song length, Time left | Settings › Player › Under the title (and by tapping it in the player) | SettingsTab.tsx:160–163, 859–868 |
| … → `playButton` | Play button colour | Accent | Accent, Neutral | Settings › Player › Controls | SettingsTab.tsx:124–127, 872–885 |
| … → `showVolumeSlider` | Volume slider | off | on/off | Settings › Player › Controls | SettingsTab.tsx:886–895 |
| … → `volumeBars` | Volume slider style, one per skin | each skin's own | Line, Bar, Lamps | Settings › Player › Controls (when the slider is on) | SettingsTab.tsx:896–906 |
| … → `previousButton` | Previous button | Restart first | Restart first, Always go back | Settings › Player › Controls | SettingsTab.tsx:143–146, 907–923 |
| … → `crossfadeSeconds` | Crossfade | 0 (Off) | 0, 2, 4, 6, 8, 12 s | Settings › Sound › Between songs | SettingsTab.tsx:148–152, 943–960; src/settings/preferences.ts:122 |
| … → `pauseOnDisconnect` | Pause on disconnect | on | on/off | Settings › Sound › Headphones | SettingsTab.tsx:965–973 |
| … → `resumeOnConnect` | Resume on reconnect | off | on/off (needs the one above) | Settings › Sound › Headphones | SettingsTab.tsx:974–989 |
| … → `continueTracks` | Start over or continue | Start over | Start over, Over 10 min, Every song | Settings › Sound › Coming back to a song | SettingsTab.tsx:138–142, 993–1011 |
| … → `sleepFade` | Fade out before sleep | on | on/off | Settings › Sound › Sleep timer | SettingsTab.tsx:1015–1025 |
| … → `libraryTabs` | The two Library tabs after Songs | Albums and Artists | Albums and Artists, Albums and Folders, Artists and Folders | holding a Library tab; Settings › Library | src/settings/preferences.ts:59–63; LibraryTab.tsx:1291; SettingsTab.tsx:1184–1190 |
| … → `skipShortAudio` | Skip short audio | off | on/off | Settings › Library › Short audio | SettingsTab.tsx:1209–1218 |
| … → `shortAudioSeconds` | Shorter than | 30 s | 15, 30, 60, 120 s | Settings › Library › Short audio | SettingsTab.tsx:153–159, 1219–1228; src/settings/preferences.ts:121 |
| … → `hiddenFormats`, `leaveOut` | "Skip audio from" choices | (see components list) | (see components list) | Settings › Library › Skip audio from; restored on Cancel in Included folders | SettingsTab.tsx:1196–1198; SetupScreens.tsx:12–40; src/components/FolderPicker.tsx |
| … → `historyPaused` | Pause history | off | on/off | Settings › Listening; "Resume" on Home | SettingsTab.tsx:1299–1307; HomeTab.tsx:79–99 |
| `@muse/listening-history/v1` | Every play (read by Home, Stats, mixes, smart lists) | empty | — | emptied by "Clear listening history" | src/constants.ts:11; SettingsTab.tsx:1245–1262 |
| `@muse/backup-made/v1` | When the last backup was made | none | a time | "Back up now" | SettingsTab.tsx:225, 1349, 1388–1396 |
| `@muse/update-checked/v1` | When "Check for updates" last got an answer | none | a time | "Check for updates" | SettingsTab.tsx:227, 1539–1543, 1586–1592 |
| `@muse/update-prompt/v1` → `autoCheck`, `lastCheck`, `snoozeUntil`, `waitingVersion`, `seenVersion` | Tell me about updates, last daily check, reminder pause, newer version known, last "what's new" seen | on; the rest empty | on/off | Settings › About & updates; the update sheet | src/settings/updatePrompt.ts:11–66; SettingsTab.tsx:1593–1600, 1662–1680 |
| Equalizer (saved by src/equalizer) → on/off, ten band levels, bass boost, preset name | The Equalizer page's state | all bands 0, bass boost 0, preset "Flat" look (the on/off default is with the equalizer's own list) | bands −12…+12 dB; bass boost 0…10 dB in 0.5 steps | Equalizer page | EqualizerTab.tsx:31–35, 80–146; src/equalizer/sound.ts |
| Output options (saved by the native module) → `hiRes`, `bitPerfect`, `dop` | Hi-Res audio, Bit-perfect USB, DSD over PCM | on, off, off | on/off | Settings › Sound › Audio output | SettingsTab.tsx:1030–1086; src/playback/output.ts |
| Picked music folders and "All files access" (kept by Android and the native module) | Where APE, WavPack and DSD files are looked for | none; off | any folders; on/off | Settings › Library › APE, WavPack and DSD | SettingsTab.tsx:1091–1159 |
| Mix cover photos (src/library/mixCovers.ts) | A photo per mix | none | one photo per mix | mix sheet "Add cover" / "Remove" | pulse/DetailSheet.tsx:700–739 |
| Not saved — lost when the app closes | "Entrances already played" flag; search text and scroll place of each Library view; Search's chosen chip; Stats period; a card sheet's period; "Show all" in a mix sheet; share page's size, style, facts, caption and name switch; Settings search text | — | — | — | HomeTab.tsx:61; LibraryTab.tsx:660–700; SearchScreen.tsx:92; StatsScreen.tsx:60–70; pulse/DetailSheet.tsx:260; pulse/ShareSheet.tsx:35–60 |

## 3. Text the user can read

Exact wording. `{…}` marks a part filled in by the app. Text that comes from shared parts (song menu, sort sheet, folder list, skin sheet, palette, update sheet, presets, charts) is listed with those parts, not here. Lines marked (spoken) are only read out by a screen reader.

**Used on several pages** — "{N} song" / "{N} songs" (with thousands commas) · "Unknown artist" · "{N} play" / "{N} plays" · times such as "45m", "1h 5m" · hours such as "9 PM" · months "Jan Feb Mar Apr May Jun Jul Aug Sept Oct Nov Dec".

**Home** — "{Weekday} {day} {Mon}" · "Up late?" / "Up late, {name}?" · "Good morning" / "Good afternoon" / "Good evening" (with a name: "Good evening," then "{name}") · "Loading your listening..." · "History is paused" · "Plays are not counted toward stats, your goal or mixes. Tap to resume." · "Resume" · "Customize Home" · "{N songs} · {n} folder|folders · {n} hidden ·" · "Scan" / "Scanning..." · (spoken) "Your profile", "Turns listening history back on", "Scan for new music" / "Scanning for new music", "Loading your listening".

**Home board** — section names: "Today & this week", "Last 30 days", "Your library" · card names: "Your week in music", "Jump back in", "Mixes for you", "This week", "Daily goal", "Streak", "On repeat", "Top artists", "Top albums", "Peak hour", "Longest session", "Genre mix", "Explorer".
- Week card: "New" · "Show" · "Hide" · "Played {n} of 7 days" · " · goal on {n}" · "Play story" · day letters "S M T W T F S".
- Mixes / Jump back in: "Playing now" · "Paused" · time ago (from src/utils/format.ts) · mix names "Shuffle all", "Favorites", "Heavy rotation", "Recently added", "Rediscover", "Never played".
- This week: "Nothing to compare with last week yet" · "Fills in as you play" · "Level with the same days last week" · "↑ {n}% · {time} more than the same days last week" · "↓ {n}% · {time} less than the same days last week" · "<1" in place of the percent · "This week" · "Last week" · date ranges "{d}–{d} {Mon}" / "{d} {Mon} – {d} {Mon}".
- Daily goal: "No goal yet" · "Tap to set one" · "{n} min" · "min" · "{time} to go" · "Goal met".
- Streak: "day" / "days" · "New best" · "Best {n}" · "Play today to start one" · "Play today to keep it going" · "Your longest run yet" · "{n} more to beat your best".
- Peak hour: "It's your peak hour" · "{n}% of your time, {hours}" · "{hours} · {n}%" · "12 AM" "6 AM" "12 PM" "6 PM" / "12a" "6a" "12p" "6p" · "now".
- Longest session: "Your average: {time}" · "{Sat} {6} {Dec}" · "{9:41}–{11:02 PM}".
- Genre mix: "Share of plays" · "The rest" · "The songs you played lately have no genre tags".
- Explorer: "{n}%" · "{n} of {N} songs heard" · "{n} new to you in 30 days".
- (spoken) "Opens details. Press and hold to customize Home" · "Your week in music, {dates}. Plays your week as a story" · "Show your week in music" · "Hide recap, keep a slim row" · "{mix}, {N songs}, playing now. Opens the mix" · "Now playing, {title}" / "Play {title}" · "Pause {title}" · "Opens it in the player" · "Up {n}%" / "Down {n}%" · "{n} days in a row, best {n}" · "no goal yet. Tap to set one" · "{n} of {n} minutes today".

**Card sheets** — "Your listening" · "Mixes for you" · titles as the card names, plus "Mix" · tabs "Today", "This week", "30 days", "All time" · "Open full stats" · "Nothing yet" · "Play some music and this fills in." · (spoken) "Close".
- This week: "vs the same days last week" · "vs the 30 days before" · "{n} plays" · "Daily average" · "Weekly average" · "Best day" · "Best week" · "None yet" · "Days played" · "{x} of {y}".
- Daily goal: "{m} of {g} min" · "No goal yet" · "Pick a goal below" · "Goal met. Nice." · "{time} to go" · "Change your goal" · "Goal days this week" · "Goal streak" · "Met on {n} day|days" · "Goal: {g} min a day, last 30 days" · "Filled: goal met · Pale: played" · "Best goal streak" · "Average day".
- Streak: "{n} day|days" · "A new best!" · "Your best is {n} day|days" · "Bright: your current run · Pale: other days you played" · "Best streak" · "Days played, last 30" · "{n} of 30" · "Today" · "Played" / "Not yet".
- Top artists: "{n} plays · {time}" · "Albums in your library" · "Share of your plays" · "Play {artist}".
- Peak hour: "When you listen most" · "Busiest day" · "Mondays" … "Sundays" · "After 9 PM" · "{n}% of your time".
- On repeat: "{artist} · {n} plays" · "Time on this song" · "Play {title}".
- Top albums: "Songs heard" · "Time" · "Play album".
- Longest session: "Your longest listen in one go" · "Longest" · "Average" · "Sessions" · "Average session".
- Genre mix: "{n}% of plays with a genre tag" · "Genres heard" · "Plays without a genre tag".
- Explorer: "{n} of {N} songs heard" · "Each square is 1% of your library" · "New to you, last 30 days" · "Never played" · "{n} songs" · "Play Never played".
- Mix sheet: "Every song in your library, shuffled." · "The songs you marked as favorites." · "Your most played songs of the last 30 days." · "The newest songs in your library." · "Songs you played before, but not in the last 30 days." · "Songs you haven't played yet, shuffled." · "{N songs} · {time}" · "Add cover" / "Change cover" · "Remove" · "Could not use that photo. Please try another one." · "Open player" / "Shuffle play" / "Play" · "Shuffle" · "A few of the songs" / "Up first" · "Show all {N songs}" · "And {n} more. Play the mix to hear them all." · (spoken) "Choose a cover photo for {mix}", "Use song covers for {mix}", "Play {title}, from {mix}".

**Week story** — "{Mon} {3} {Nov} – {Sun} {9} {Nov}" · "Your week in music 🎧" · "Your first full week here. Welcome in ✨" · "Good to have you back. Welcome in ✨" · "{n}% more than the week before. Turn it up 📈" · "{n}% less than the week before. Quality over quantity 😌" · "Song of the week 🔁" · "{artist} · {n} play|plays" · "Play it again" · "Artist of the week 💞" · "{n} play|plays · {time}" · "Peak hour" · "Morning person, clearly ☀️" · "Afternoons had the soundtrack 🎧" · "Evenings are for music 🌆" · "Late nights were your thing 🌙" · "Daily goal 🎯" · "{n} of 7" · "days you hit your {goal} goal" · "Music days" · "days with music on" · "New to you 🧭" · "{n} song|songs" · "heard for the first time" · "That was your week ✨" · fact labels "top song", "top artist", "peak hour", "goal days", "music days", "new songs" · "Share" · "Done" · (spoken) "Next", "Tap the left side to go back. Hold to pause."

**Share page and card** — titles "Share your week", "Share this week", "Share 30 days", "Share all time" · styles "Cover", "Lime", "Paper" · swatch letters "Aa" · "On the card" · chips "Listened", "Top song", "Top artist", "Peak hour", "Goal days", "New songs", "Top genre" · "Show {name} on the card" / "Show my photo on the card" · "Add your name and photo" · "Add" · "Add a caption (optional)" · "Save" · "Share" / "Making image..." · "Keep at least one fact 🙂" · "Muse needs permission to save to your photos." · "Saved to your photos ✅" · "Could not save the image. Please try again." · "Sharing is not available on this phone." · "Could not share the image. Please try again." · (spoken) "Story, 9 by 16", "Square, 1 by 1", "{style} style", "Show my name and photo", "Caption".
- On the card: "muse" · "My week in music" / "My last 30 days" / "My music so far" · "Weekly" / "Monthly" / "All time" · "of music" · "{artist} · {n} plays" · "when I listen most" · "{n} of 7" / "{n} of {days}" · "{goal} a day" · "first listens" · "{n}% of plays" · "01" "02" … · "© {year} Muse" · emoji 🎧 🔁 🦉 🎯 🧭 🎸.

**Your profile** — "Home" · "Your profile" · "On Home" · "Name" · "Your name" · "Surprise me" · "Picture" · "Your picture" · "Pick from Photos" · "Pick from Files" · "No picture" · "Vinyl Vic", "Headphone Cat", "Sleepy Tape", "DJ Bot", "Little Quaver", "Moon Buds", "Cool Sun", "Singing Ghost", "Boombox Bo", "Mic Mo", "Drum Dee", "Tweet" · "Or use your own from Photos or Files. Muse only sees the picture you choose." · "Customize Home" · "Cards, order, sizes" · "Optional. Stays on this phone and only goes on a share card if you switch it on." · "Save" / "Saving..." · "Could not open your photos. Please try again." · "Could not open that file. Please try another one." · "Could not save that photo. Please pick another one." · "PROFILE" · "Discard changes?" · "Your new name and picture are not saved yet." · "Discard" · "Keep editing" · (spoken) "Change photo" / "Choose a photo", "Your name", "Clear name".

**Customize Home** — "Home" · "Customize Home" · "Turn parts on or off, pick a size, drag to reorder within a section." · "Week starts on" · "Sat" "Sun" "Mon" · section names "Music", "Today & this week", "Last 30 days", "Your library" · "Square" · "Wide" · "Wide only" · "Square only" · "Wide only · Arrives on your week's start day" · "Reset to default" · (spoken) "Saturday" "Sunday" "Monday", "Sets This week and when your recap arrives", "Drag to move {card}", "{card} size", "Show {card}".

**Library** — "Library" · "{N songs} · {n} folder|folders" · "Getting {covers|seek bars} ready · {n} of {N}" · tabs "Songs", "Albums", "Artists", "Folders" · sort names: "Title", "Artist", "Album", "Album artist", "Date added", "Date modified", "Year", "Duration", "Track number", "File name", "Folder", "Name", "Number of songs" · sort notes: "When the file arrived on this phone", "When the file itself last changed", "Folder path, then file name", "Of its newest song" · "Sort songs" / "Sort albums" / "Sort artists" / "Sort folders" · "Search songs, artists, albums" · "Search albums" / "Search artists" / "Search folders" · "{x} of {N songs}" · "{x} of {N} album|albums" (also artist, folder) · "Album artist: {…}" · "File: {…}" · "Folder: {…}" · "−{m:ss}" · "{year} · {N songs}" · "{N songs} · {n} album|albums" · "No music in your library" · "Turn on a music folder in Settings › Library to see its songs here." · "No {songs|albums|artists|folders} found" · "Rescan your music in Settings › Library to look for songs." · `Nothing matches "{text}"` · "Try a shorter word, or an artist or album name." · "Try a shorter word, or look in Artists." / "Try a shorter word, or look in Albums." · "Search everywhere" · "Playing song" · "Cancel" · "{n} selected" · "Select all" · "Play" · "Play next" · "Queue" · "Playlist" · "Delete" · menu: "ALBUM" / "ARTIST" / "FOLDER" · "Play" · "Shuffle" · "Play next" · "Add to queue" · "Add to playlist" · "Exclude from Muse" · "Turn it on again in Settings › Library" · "Delete from phone" · "{N songs}. Other files stay" · message "{folder} is hidden".
- (spoken) "Play {song…}" / "Open player for {song…}" · "Favorite" · "{n} of 5 stars" · "Song options" · "More options for {title}" · "Options" · "Hold for Play next, Add to queue and more" · "Hold to change the tabs" · "Reverse order. Now {direction}" · "Sorted by {sort}, {direction}. Change sorting" · "Search {view}" · "Search: {text}. Edit search" · "Shuffle {N songs}" · "Also looks in playlists, genres and folders" · "Go to the playing song, {title}" · "{n} selected songs" · "Add to queue" · "Add to playlist".
- Direction names (from src/library/listSorts.ts and the sort sheet): "A to Z" / "Z to A" · "Newest first" / "Oldest first" · "Shortest first" / "Longest first" · "Low to high" / "High to low" · "Most first" / "Fewest first".

**Collections** — "Collections" · "{n} playlist|playlists · {n} favorite|favorites" · "Playlists" · "New playlist" · "Create playlist" · "See all {n} playlists" · "{name}, {name}, {name} and {n} more" · "Smart lists" · "Favorites", "Most played", "Top rated", "Low rated", "Recently added", "Recently played", "Longest songs" · "Nothing yet" · "Browse" · "Albums", "Artists", "Folders", "Genres", "Years", "Album artists" · "None yet" · "{n} album|artist|album artist|genre|year|…s" · "Find a playlist" · "No playlist called “{text}”." · "{N songs} · {n} album|albums" · page lines: "Album", "Artist", "Album artist", "Genre", "Year", "Folder", "{…} · {N songs} · {time}", "No songs yet" · "Play" · "Shuffle" · "Add songs" · "Drag to reorder, swipe left to remove" · "Done" · "Not found" · "Playlist removed" · "These songs are no longer in your library." · "No songs from this folder are in your library." · "This playlist was deleted." · "Add songs to fill this playlist."
- Smart list lines: "Songs you loved" · "Tap the heart on any song to keep it here." · "Your top 100 by plays" · "Songs show up here as you listen." · "4 and 5 stars" · "Songs you rate 4 or 5 stars show up here." · "1 and 2 stars" · "Songs you rate 1 or 2 stars show up here." · "Newest files first" · "New songs on your phone show up here." · "Last songs you heard" · "Longest first" · "Nothing here yet."
- Sorts: "COLLECTIONS" · "Sort {page name}" · "Date created", "Name", "Number of songs", "Length", "Year" · "Title", "Artist", "Album", "Date added", "Duration" · "Playlist order" ("As arranged" / "Reversed"; "The order you arranged") · "Track order" ("First to last" / "Last to first") · "Plays" ("Most first" / "Fewest first") · "Rating" ("Highest first" / "Lowest first") · "Date added" ("Newest first" / "Oldest first") · "Last played" ("Latest first" / "Earliest first") · "Duration" ("Longest first" / "Shortest first").
- Playlist menu: "PLAYLIST" · "Play" · "Shuffle" · "Reorder songs" · "Add songs" · "Rename" · "Change cover" · "Show on Collections" / "Move to See all" · "Delete playlist" · "Rename playlist" · "Save name" · "Delete playlist?" · `"{name}" will be removed. Your songs stay on your phone.` · "Delete" · messages "{name} shows on Collections", "{name} moved to See all", "{other} moved to See all".
- (spoken) "Back" · "Playlist options" · "Hold for options" · "{playlist}, {line}, shows on Collections" · "{list}, nothing yet" · "Play {title}" · "Shuffle {title}" · "Reverse order. Now {direction}" · "Sorted by {sort}, {direction}. Change sorting".

**Search** — "Search" · "{N songs} in your library" · `Results for "{text}"` · `Nothing found for "{text}"` · "Check the spelling, or try a song, artist or album name." · "All" · "Songs {n}", "Artists {n}", "Albums {n}", "Playlists {n}", "Genres {n}", "Folders {n}" · "Top result" · "Song · {artist}" · "Artist · {N songs}" · "Album · {artist}" · "Playlist · {N songs}" · "Songs", "Artists", "Albums", "Playlists", "Genres", "Folders" · "See all {N songs}" · "Recently played" · "Your songs" · "A to Z. Type to find any of your {N songs}." / "A to Z" · "Browse genres" · (spoken) "Play {title} by {artist}", "Open {name}, {line}".

**Stats** — "Your stats" · "This week" · "30 days" · "All time" · "Your week in music" · "Play ›" · "Loading your history..." · "LISTENING TIME" · "↑ {n}% vs the same days last week" / "↓ {n}% vs the 30 days before" · "{n} plays" · "{n} songs" · "{n} artists" · "{time} a day" · "Week of {date}" · "This week" / "Today" (chart read-out) · "DAILY GOAL · {GOAL}" · "{n} of {N} days" · "{n} day|days in a row now" · "{n} best run" · "Change your goal in Settings or on Home." · "DAILY GOAL" · "Set a goal to see how often you reach it." · "No plays in this time yet" · "Play some songs and your charts will fill in here." · "Your rhythm" · "You listen most around {hour}, and most on {day}" · "BY HOUR" · "BY DAY OF THE WEEK" · "Mon Tue Wed Thu Fri Sat Sun" · "Top day: {day}" · "Top songs" · "Ranked by plays" · "{artist} · {time}" · "Top artists" · "Top albums" · "Top genres" · "{n} of {N} plays had no genre in the song file, so they are left out." · "None of these songs have a genre saved in their files yet. Muse reads the genre tag from each song." · "Top folders" · "Where your music comes from" · "How you listen" · "FINISHED OR SKIPPED" · "Finished" · "Skipped" · "A skip is a song you left in under 30 seconds." · "Skips are counted for new plays. Check back after a few songs." · "NEW OR FAMILIAR" · "First listens" · "Replays" · "SESSIONS" · "{n} sessions" · "{time} on average" · "{time} longest" · "A session ends after 10 minutes with no music." · "Activity" · "The last 18 weeks" · "{n} best streak" · "LIBRARY EXPLORED" · "You have played {n} of your {N songs}." · "Some older times are a best guess based on song length. New plays are timed exactly." · (spoken) "Back to Home", "Share {this week|30 days|all time} as an image", "Play your week in music, {dates}", "Play {title}, played {n} times", "{album}, {n} plays".

**Settings, first page and search** — "Settings" · "Make Muse look, sound and play your way." · "Look & feel" / "Theme, accent, app icon, covers" · "Player" / "Skin, cover, song details, controls" · "Sound" / "Equalizer, crossfade, sleep timer" · "Library" / "Folders, rescan, short audio" · "Listening" / "Daily goal, week, history" · "App & data" / "Backup, storage, start page, help" · "About & updates" / "Version {x}" / "Version {x} · Muse {y} is ready" · page lines: "How Muse looks, everywhere", "The full-screen player", "What you hear, and when", "Where your songs come from", "Your goal, your week, your history", "Backup, storage and help", "Your version, new versions and credits" · "Search" · "Try sleep, dark or bluetooth" · "Popular" · "{n} result|results" · `Nothing called "{text}". Try sleep, cover or bluetooth.` · search names that differ from the row they lead to: "Light or dark", "Accent color", "Bar style", "Player skin", "APE, WavPack and DSD folders", "Short audio limit", "About Muse" · (spoken) "Search settings", "Back to Settings".

**Settings › Look & feel** — "Theme" · "Light or dark" · "System" "Light" "Dark" · "AMOLED black" · "Pure black. Easier on battery with OLED screens" · "Turn on Dark to use this" · "Accent" · "Match cover art" · "Takes the Muse color closest to the playing cover" · "Grey covers use the color above." · "Bar" · "Style" · "Blur" "Solid" · "See-through glass that blurs what scrolls behind it." · "No blur, easier on older phones. The mini player sits on the bar." · "Mini player" · "Joined" "Floating" · "Covers" · "Cover art" · "Covers" "Muse art" · "Muse art for every song, playlist and mix" · "Muse art only shows when a song has no cover" · "Muse art style" · "Best cover in the file" · "Not used while Muse art is on" · "If a song holds several pictures, show the biggest front cover" · "Display" · "App icon" · "Full screen" · "Hides the status bar while Muse is open" · "Battery" · "Save battery" · "Solid bar, simpler covers, no cover colors. Lighter on older phones" · "Turn it off to bring back the full Muse look." · "Changes the bar, covers and cover colors above, the color wash in Player, and calms Home: no entrances or spinning." · (spoken) "Match the phone", "Always light", "Always dark", "Accent color", "Real covers, Muse art when a song has none", "Muse art for every song", "Joined to the tabs", "Floating above the tabs".

**Settings › Player** — "SKIN" · "{Wave|Straight|Waveform} seek bar" · "Change skin" · "{n} skins, all with the same controls, lyrics and Up Next." · "Seek bar" · "Style in {skin}" · "Cover" · "Cover color wash" · "A hint of the cover's color behind the player" · "Shrink cover when paused" · "Under the title" · "Audio details" · "Format, bitrate, sample rate" · "Play count" · "End time" · "You can also tap it in the player" · "Song length" "Time left" · "Controls" · "Play button" · "Accent" "Neutral" · "In your accent color, so it stands out" · "In the sleeve’s own ink" · "White in dark mode, black in light" · "Volume slider" · "Volume slider in {skin}" · "Previous button" · "Restart first" "Always go back" · "Past 3 seconds it starts the song again. Tap again to go back" · "Always goes to the song before" · (spoken) "Skin: {skin}, {bar} seek bar", "Opens the skins to choose from".

**Settings › Sound** — "Equalizer" · "Between songs" · "Crossfade" · "Off" "2s" "4s" "6s" "8s" "12s" · "Each song fades out over {n} seconds as the next fades in" · "One song ends, the next starts" · "Skipping always cuts over at once." · "Audio output" · "Hi-Res audio" · "24-bit songs keep every bit. Changes apply when Muse starts again" · "Every song plays as 16-bit" · "Bit-perfect USB" · "Needs Android 14 or newer" · "{DAC} connected" · "Plug in a USB DAC to use it" · "DSD over PCM (DoP)" · "DSD reaches the DAC as it is" · "DSD plays as PCM. Turn on if your DAC plays DSD" · "Playing through" · "While a song plays bit-perfect, the equalizer, crossfade, speed and fades are off, and the DAC sets the volume. The first moment after play or a seek fades in." · "Bluetooth always re-encodes sound, so bit-perfect works over USB only." · "Headphones" · "Pause on disconnect" · "Headphones or Bluetooth" · "Resume on reconnect" · "Plays again when they come back, if Muse paused for them" · "Needs Pause on disconnect" · "Coming back to a song" · "Start over or continue" · "Start over" "Over 10 min" "Every song" · "Songs over 10 minutes go on where you left them" · "Every song goes on where you left it" · "Every song starts from the beginning" · "A finished song always starts from the beginning." · "Sleep timer" · "Fade out before sleep" · "Lowers the volume over the last 30 seconds" · (spoken) "No fade", "{n} seconds".

**Settings › Library** — "Rescan now" / "Scanning…" · "Looking through your folders" · "Muse also checks for new music each time it opens." · "Included folders" · "Library tabs" · "Songs, {Albums and Artists|Albums and Folders|Artists and Folders}" · "Songs comes first. The view you leave out is in Collections › Browse. Or hold a tab in Library." · "APE, WavPack and DSD" · "Find them automatically" · "Muse looks for them all over your phone" · "Uses Android's All files access" · "Remove" · "Pick a folder" · "Muse only reads these files. Folders you turned off stay off." · "Android does not list these files. Let Muse find them, or pick the folders that hold them." · messages "Already on" / "Android 10 and older let Muse find these files", "Added {folder}" / "Looking for songs in it", "Removed {folder}" / "Its songs leave Muse. The files stay on your phone" · "Short audio" · "Skip short audio" · "Leaves out voice notes and ringtones" · "Shorter than" · "15s" "30s" "1 min" "2 min" · "Short files stay on the phone. Muse just does not list them." · "Voice notes and ringtones are usually under 30 seconds." · "Access" · "Audio permission" · "Opens Android settings for Muse." · (spoken) "Stops Muse reading this folder", "Opens the phone's settings for Muse", "{n} seconds" / "{n} minutes".

**Settings › Listening** — "Daily goal" · "{n} minutes a day" / "No goal set" · "Your progress shows on Home." · "Week starts on" · "Saturday" "Sunday" "Monday" · `Sets "This week" on Home and the day your weekly recap arrives.` · "History" · "Pause history" · "Paused. Home reminds you" · "Nothing gets recorded while this is on" · "While paused, stats, play counts, your goal, the recap and mixes all stand still." · "History stays on this phone. It powers stats, play counts, your goal, the recap and mixes." · "Clear listening history" · "{n} play|plays" · "HISTORY" · "Clear listening history?" · "This removes {n} play|plays. Stats, play counts, goal streaks, the weekly recap and mixes start over. Playlists, favorites and ratings stay." · "Clear history" · message "Listening history cleared".

**Settings › App & data** — "Backup" · "Back up now" · "Last backup {date}" / "Not backed up yet" · "Restore from a backup" · "One file with your playlists, favorites, ratings, history, photos and settings. Your music files are not included." · "BACKUP" · "Back up Muse" · "{n} playlists, {n} favorites, {n} ratings, {n} plays, {n} photos and your settings go into one file. Next, pick where to save it." · "Pick a folder" · "Backup saved" · "Could not save the backup" / "Try a different folder" · "Could not make the backup" · "RESTORE" · "Restore this backup?" · "Made {date}: {n} playlists, {n} favorites, {n} ratings, {n} plays and {n} photos." + "This replaces everything Muse has saved on this phone now. Your music files are not touched. Muse closes when it is done; open it again to see everything." · "Replace everything" · "Could not restore the backup" · "Could not open that file" · "Storage" · "Cache" · "Empty" · "Tap to clear. Covers and waveforms come back as songs show up" · "…" · "Covers and photos you picked" · "Listening history" · "Your music files are never touched." · "STORAGE" · "Clear the cache?" · "Covers and waveforms are made again, one by one, as songs show up. Covers you picked and your music are not touched." · "Clear" · "Could not clear the cache" · "General" · "Open on launch" · "Last used" "Home" "Library" "Collections" · "Haptic feedback" · "A light tap on buttons and switches" · "Help" · "Set up Muse again" · "Look, player, battery and a quick tour" · "Reset settings" · "Your folders and music stay as they are." · "HELP" · "Reset settings?" · "Look, player, sound, library and listening settings go back to how Muse starts. Your music, playlists, favorites, ratings, history and equalizer stay." · "Reset" · message "Settings reset" · (spoken) "Where you left off".

**Settings › About & updates** — "Updates" · "Muse {version}" · "Checking GitHub…" · "Checked just now" · "Checked {n} min ago" · "Checked {n} h ago" · "Checked on {date}" · "Not checked yet" · "Up to date" · "Update ready" · "No release" · "Offline" · "Check for updates" · "Checking…" · "Get Muse {version}" · "Muse asks GitHub for the newest version once a day. Nothing about you or your music is sent." · "Muse asks GitHub for the newest version only when you tap. Nothing about you or your music is sent." · "Tell me about updates" · "Off. Check here when you like" · "Reminders paused until {4 Jan}" · "Shows what's new when a version comes out" · "UPDATES" · "You're up to date" · "Muse {version} is the newest version." · "Done" · "No release yet" · "Muse has not published a release on GitHub yet. Check again later." · "Couldn't check" · "Muse could not reach GitHub. Check your connection and try again." · "Try again" · "Close" · "All your music. Right on your phone." · "Version {x}" · "Works offline" · "No account" · "Muse is free for everyone. To share a changed copy, upload it somewhere else or sell it, ask {maker} first." · "Read the license" · "Open-source notices" · "ABOUT" · "Muse plays APE, WavPack and Apple Lossless with decoders from these projects." · "© {year} Muse" · (spoken) "Opens in your browser".

**Settings, preview rows (Expo Go and web only)** — "Preview update popup" / "Expo Go and web only: the popup people see, with a pretend download" · "Preview What's new" / "Expo Go and web only: the sheet after updating" · "Preview onboarding" / "Expo Go and web only: setup from Welcome, as on a first run" · "Needs the Muse app. Not available in Expo Go." · messages "Needs the Muse app" / "Not available in Expo Go" / "Expo Go cannot open folders".

**Equalizer** — "Equalizer" · "Off. Your music plays as recorded." · "Preset" · "Custom" · "Bands" · "Flat" · "Bass boost" · "Off" · "Muse lowers the level by your biggest boost, so loud parts never distort." · "Phone equalizer" · "Your phone's own sound effects, such as Dolby Atmos or the maker's equalizer, if it has them." · "EQUALIZER" · "Could not open the phone equalizer" · "Open your phone settings and look for Sound quality and effects." · "OK" · "This is a preview. Sound changes work in the installed Muse app, not in Expo Go." (Expo Go only) · (spoken) "Back", "Reset bands to flat".

**Setup pages** — "Included folders" / "Choose your folders" · "Muse plays songs from the folders you keep on" · "Save" / "Saving..." · "Cancel" · "YOUR CHOICE" · "NO PROBLEM" · "You are in control." · "Muse needs audio access to find your music. You can try again or turn it on in Settings." · "Open Settings" · "Try again" · "APK REQUIRED" · "QUICK NOTE" · "Install Muse on your phone." · "Expo Go cannot scan your phone's music library. Build and install the APK to use your songs." · "Back to permission" · "Back" · (spoken) "Back to Settings" / "Back".

**Deleting songs (asked from Library; worded in the app shell)** — "DELETE FROM PHONE" · `Delete "{title}"?` / "Delete {n} songs?" · "Delete" · "Keep" · "Moved {n} songs to the trash" — full wording in src/MuseApp.tsx:900–972.

## 4. Talks to

- **Player and queue** (src/playback, through src/MuseApp.tsx) — every "play", "shuffle", "play next", "add to queue" on these pages; which song is playing and whether it is paused; how long the current song has been heard (Home's live numbers); pause before a restore.
- **Full player** (src/player) — opened by tapping the playing song in Library, Jump back in or On repeat, and by "Open player" in a mix sheet; reopened when leaving Equalizer or a Collections page that was opened from it.
- **Bottom bar and mini player** (src/components, src/MuseApp.tsx) — holds Search's text field; is told how far each page has scrolled so it can fold; is hidden while selecting in Library.
- **Listening history and statistics** (src/history) — Home cards, card sheets, week story, share card, Stats, mixes, smart lists "Most played" and "Recently played", play counts in rows.
- **Library data** (src/library) — songs, albums, artists, folders, genres, years; sorting; searching; favourites; ratings; playlists; smart lists; covers and "getting ready" progress; continue rules.
- **Saved settings** (src/settings, src/theme) — everything in section 2.
- **Shared sheets and parts** (src/components) — song menu, sort sheet, Library tabs sheet, add-to-playlist picker, add songs sheet, cover picker, name prompt, confirm sheet, messages (toasts), folder list, skin sheet, palette sheet, Muse art sheet, app icon sheet, preset sheet, update sheet, "What's new" sheet, goal chips, charts, A–Z strip, swipe-to-queue row, drag list.
- **Motion helpers** (src/motion) — page entrances, the shared spring, the shared beat for the turning record.
- **Onboarding** (src/onboarding) — "Set up Muse again", and Back from "Choose your folders".
- **Native audio module** (modules/muse-audio-metadata) — output options and the connected DAC's name; the equalizer and bass boost; opening the phone's equalizer panel; picking extra music folders and "All files access"; cover colours for the share card and player preview; closing the app after a restore.
- **Android: permissions** — audio (music) permission and its settings page; permission to add photos (share image "Save"); "All files access" settings page; delete permission prompt when moving songs to the trash (in the app shell).
- **Android: other apps and system panels** — photo picker (profile picture, mix cover); file picker (profile picture from Files, restore a backup); folder picker (backup destination, extra music folders); share panel (share image); browser (license link, update download); the phone's equalizer panel; Back button; vibration (haptics); status bar (Full screen); launcher icon (App icon).
- **Internet** — only GitHub, only to ask for the newest version (daily when "Tell me about updates" is on, otherwise only on tap) and to open the license or a download in the browser.

## 5. Looks unfinished, unused or wrong

**Unused or left over**
- `GrowBar` in pulse/reveal.tsx:171–183 is exported and never used (the board's bars animate on their own).
- `SectionHeading` is defined in HomeTab.tsx:662–672 but Home does not use it; only Search and Stats do.
- The APK-needed page has two buttons, "Back to permission" and "Back", that do exactly the same thing (SetupScreens.tsx:123–131).
- Settings search offers "About Muse" (SettingsTab.tsx:218) although no row has that name; it leads to the About card.

**Exists only for Expo Go or the web preview (a native app has no such mode)**
- The whole APK-needed page (SetupScreens.tsx:107–134).
- The three "Preview …" rows on the Settings first page and the `IS_PREVIEW` switch (SettingsTab.tsx:100, 424–433).
- "This is a preview. Sound changes work in the installed Muse app, not in Expo Go." on Equalizer (EqualizerTab.tsx:74–79).
- "Needs the Muse app" messages and the "Needs the Muse app. Not available in Expo Go." line under Resume on reconnect (SettingsTab.tsx:979, 1097, 1107).
- Removing the "button" role on the web for nested buttons (pulse/PulseBoard.tsx:1117, 1293, 1329).

**Workarounds for React Native limits (say what they work around)**
- Home builds its board a few rows per frame (first 3 rows, then 2 more each frame; one row every 32 ms while the page is hidden) because building all cards at once blocks the screen (pulse/PulseBoard.tsx:100, 150–163; src/utils/useBuiltInSteps.ts).
- Library keeps each visited view alive but hidden and frozen, so switching tabs does not rebuild a list of thousands of rows (LibraryTab.tsx:198–262).
- The Library tab underline is measured from the real tab positions after layout, and is drawn as a 100 pt bar scaled to size, because layout cannot be animated cheaply (LibraryTab.tsx:139–143, 780–800).
- The first-visit jump to the playing song goes straight to a calculated offset because the list's own "scroll to row" draws several steps on the way; the bottom bar is held open for 300 ms or up to 5 s so the jump does not fold it (LibraryTab.tsx:1001–1005).
- A quarter-second wait between closing one sheet and opening the next ("add to playlist", delete question) because two sheets clash on Android (LibraryTab.tsx:1691, 1711).
- The share picture is drawn a second time off screen at full size so the saved image is exactly 1080 px wide whatever the phone (pulse/ShareSheet.tsx:24, 103–105).
- A gesture root is placed inside the card sheet and other full-screen layers because gestures do not work inside a system modal otherwise (pulse/DetailSheet.tsx:111–120).
- The record on On repeat turns in small timed steps on a shared beat rather than as one smooth native animation (pulse/PulseBoard.tsx:1364–1428).
- A 100 ms press delay on cards so scrolling does not flash them (pulse/PulseBoard.tsx:43).
- A 900 ms safety timer ends the flying cover if the landing place was never measured (MoreTab.tsx:322).
- Typed text and big recalculations are deliberately run a moment late so typing and tab changes stay smooth (SearchScreen.tsx:90; LibraryTab.tsx:672–690; HomeTab.tsx:218–238).
- Month and weekday names are fixed lists in the code, to avoid slow system date formatting (HomeTab.tsx:62–63; pulse/PulseBoard.tsx:39–41; pulse/RecapStory.tsx:23–24).
- Cache and data sizes in Settings are measured only after the page has appeared because measuring walks every cached file on the main thread (SettingsTab.tsx:1341–1352).
- After a restore the app closes itself because the open pages still hold old values and would save them back (SettingsTab.tsx:1421–1434).

**Reads like a bug or an inconsistency**
- One saved sort is shared by all playlists (`collections:playlist`), and starting "Reorder songs" in any playlist silently changes that shared sort to "Playlist order" for every playlist (MoreTab.tsx:1381).
- Albums are matched by name alone in the Top albums card sheet and in Stats: two different albums with the same name are counted and played as one (pulse/DetailSheet.tsx:502–517). The Top artists sheet likewise matches by artist name alone.
- The album count in a row is worked out differently in two places for songs without an album tag: Library's artist rows count all untagged songs as one album, while Collections' list rows count each untagged song as its own album (LibraryTab.tsx:1201–1204 against MoreTab.tsx:1036–1041), so the same artist can show different album counts.
- Library builds the singular of a view's name by cutting off the last letter ("albums" → "album"), which only works for these English words (LibraryTab.tsx:1253).
- The collection's count words are made by adding "s" ("{n} favorites", "{n} album artists"), also English-only (MoreTab.tsx:219).
- Numbers are written with commas in some places (`'en-US'`) and in the phone's own format in others — Explorer card and several card-sheet facts use the phone's format (pulse/PulseBoard.tsx:1582; pulse/DetailSheet.tsx:362, 550–554) — so the same count can look different on Home and in Library on a phone set to another language.
- Dates disagree the same way: "Last backup {date}" and "Checked on {date}" use the phone's format, while "Reminders paused until …" is forced to British short form (SettingsTab.tsx:1323–1337, 1669); September is "Sept" in the hand-written lists.
- Settings search suggests "dark" in its hint but "cover" in its no-result message (SettingsTab.tsx:468, 475) — harmless, but the two lines were clearly meant to match.
- The Top result in Search never shows a genre or a folder even when it is the only match (SearchScreen.tsx:435–447); they appear only in their own parts.
- "A skip is a song you left in under 30 seconds." is not the whole rule: for short songs the limit is 80% of the song (StatsScreen.tsx:460; src/history/stats.ts).
- Stats' "Top albums" covers cannot be tapped while "Top songs" rows can (StatsScreen.tsx:366–400) — may be intended, but it is the only list of covers in the app that does nothing.
- The week story builds its date line from the first and seventh day of the week without checking there are seven (pulse/RecapStory.tsx:94); safe today because a recap is only made for a full week.
- "Mini player: Floating" is the stored default while setup saves "Joined" for new installs, so "Reset settings" gives a different bar from a fresh install (src/settings/preferences.ts; src/MuseApp.tsx:579–592).
- "Reset settings" keeps Pause history as it is, though its question says listening settings go back to the start (src/MuseApp.tsx:579–592; src/settings/preferences.ts:284; SettingsTab.tsx:1451).

## 6. Coverage

| File | Lines | Read in full |
|---|---|---|
| src/screens/EqualizerTab.tsx | 157 | yes |
| src/screens/HomeTab.tsx | 672 | yes |
| src/screens/LibraryTab.tsx | 1766 | yes |
| src/screens/MoreTab.tsx | 1418 | yes |
| src/screens/SearchScreen.tsx | 551 | yes |
| src/screens/SettingsTab.tsx | 1748 | yes |
| src/screens/SetupScreens.tsx | 134 | yes |
| src/screens/StatsScreen.tsx | 600 | yes |
| src/screens/pulse/CustomizeSheet.tsx | 273 | yes |
| src/screens/pulse/DetailSheet.tsx | 816 | yes |
| src/screens/pulse/ProfileSheet.tsx | 311 | yes |
| src/screens/pulse/PulseBoard.tsx | 1612 | yes |
| src/screens/pulse/RecapStory.tsx | 429 | yes |
| src/screens/pulse/reveal.tsx | 183 | yes |
| src/screens/pulse/ShareCard.tsx | 298 | yes |
| src/screens/pulse/ShareSheet.tsx | 365 | yes |
| **Total: 16 files** | **11,333** | **all** |

Everything these files export, and where it is covered: `HomeTab` (items 5–16, 30), `SectionHeading` (section 5), `PulseBoard`, `Delta`, `TickDial`, `DoneBars` (items 11–29, 31, 36), `DetailSheet` (32–47), `RecapStory`, `useRecap`, `recapCard`, `dateFromKey`, `shortRange` (17, 48–50, 56), `ShareSheet`, `ShareCard`, `cardFromStats`, `FACTS`, `DEFAULT_FACTS` (51–56), `ProfileSheet` (57–59), `CustomizeSheet`, `WEEK_STARTS` (60–63), `RevealContext`, `RevealView`, `RiseIn`, `useTileClock`, `useIntro`, `useLite`, `useTileStarted`, `part`, `usePart` (13–14), `GrowBar` (section 5, unused), `LibraryTab`, `LibraryTrackRow` (64–80, 88), `MoreTab` and the `MoreRoute` page list (81–94), `SearchScreen` (95–100), `StatsScreen` (101–111), `SettingsTab` and the `SettingsPage` list (112–145), `EqualizerTab` (146–149), `FoldersScreen`, `DeniedScreen`, `BuildRequiredScreen` (150–152). Types exported only for other files to use (`PulseData`, `DetailKey`, `DetailRequest`, `DetailContext`, `Recap`, `CardStyle`, `CardFormat`, `FactId`, `CardData`) carry no behaviour of their own.

Files outside this area were opened only far enough to understand a page (the app shell's navigation and Back, the option lists, the saved-data keys, the statistics and mix rules); their full inventories belong to the other lists.
