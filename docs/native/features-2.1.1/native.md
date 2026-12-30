# Muse 2.1.1 — Native side and app setup

This area is everything in Muse that is not TypeScript screens: the Kotlin module `modules/muse-audio-metadata` (tag, cover and lyrics reading, Muse's own decoders for APE, WavPack, ALAC, DSD and AIFF, the sound output path, waveforms, the equalizer, file operations, one native view and the in-app update installer), plus the app's build setup (`app.json`, `eas.json`, `package.json`, `metro.config.js`, `plugins/`, `patches/`).
The new native app is checked against this list. Section 1 is written for the owner; code names are kept to the Source lines and the tables.

Path short forms used in every Source line:
- `K/` = `modules/muse-audio-metadata/android/src/main/java/expo/modules/musemetadata/`
- `M/` = `modules/muse-audio-metadata/`

## 1. What it does

### 1.1 Formats and decoding

**F1 · What Muse can play** — everything the stock Android player reads (MP3, AAC/M4A, FLAC, WAV, Ogg Vorbis, Opus and the rest of its built-in list), plus five kinds Muse decodes or reads with its own code: Monkey's Audio (.ape), WavPack (.wv), DSD (.dsf, .dff), AIFF (.aif, .aiff, .aifc) and Apple Lossless (ALAC in .m4a). The full table is in section 3.
- States and failure cases: a file of a refused variant (listed under each format below) fails to open; the player then skips it (S10).
- Rules: a file is recognised by its first bytes, never by its name: AIFF = "FORM…AIFF/AIFC"; DSD = "DSD " or "FRM8…DSD "; APE = "MAC " or "MACF", also behind an ID3 tag of up to 1 MB; WavPack = "wvpk" plus a believable block header. Muse's four readers are asked first, then the stock ones. Muse's readers decode inside the reader and hand the player plain sound at the file's own depth: up to 8 bits as 8-bit, up to 16 as 16-bit, up to 24 as 24-bit, above as 32-bit, float as float (odd depths are moved up into whole bytes). Header reading looks at most 4 MB ahead (16 MB for APE), so a parser never pulls a whole song into memory.
- Source: K/playback/MusePlayback.kt:91-101; K/playback/PcmOut.kt:12-32, 161-181; K/playback/AiffExtractor.kt:22-25; K/playback/DsdExtractor.kt:36-39; K/playback/ApeExtractor.kt:32-49, 85-87; K/playback/WavPackExtractor.kt:35-38

**F2 · Monkey's Audio (.ape)** — played by Muse's own decoder, a port of the Monkey's Audio SDK 13.46, bit-exact with the original.
- States and failure cases: refused: files made by versions before 3.93 ("too old"), unknown compression levels, the "insane" level in files older than 3.95, more than 32 channels, depths other than 8/16/24/32 bits, frames too large to hold, a seek table that is too short or runs backwards, a file cut off inside its header. A file cut short in its sound plays up to where it stops. A frame that fails its checksum plays as silence (S11). No waveform is made for APE (W1). Android does not list .ape files: they come only from picked folders or All files access (L3).
- Rules: compression levels fast, normal, high, extra high and insane; 8, 16, 24 and 32-bit whole-number sound and 32-bit float; mono, stereo and multichannel. Every frame is verified by its checksum. 24-bit files written by Monkey's Audio 5.01–8.51 need slightly different maths: when a frame's first decode fails its check it is tried the other way and the decoder remembers which worked. A leading ID3 tag is skipped and the header is searched for within 1 MB. Files above 4 GB are handled. At the insane level, each channel is decoded on its own worker thread when the phone has more than one core. A frame holds seconds of sound and decodes only whole.
- Source: K/formats/ApeFile.kt:1-197; K/formats/ApeDecoder.kt:1-268; K/formats/ApePredictor.kt:1-405; K/playback/ApeExtractor.kt:16-126

**F3 · WavPack (.wv)** — played by Muse's own decoder, a port of libwavpack.
- States and failure cases: refused: WavPack older than 4.0, DSD stored in WavPack, a file whose first sound block is not the start of a frame, no sound block within the first 16 blocks, no block found within the first 1 MB, a block that fails its checksum or layout check. A damaged frame during playback fails the song (S11). A file with no stated length gets its length from the last sound block in the file's final 1 MB; if still unknown, the song plays but cannot be seeked.
- Rules: WavPack 4 and 5; lossless and "hybrid" lossy (the separate correction file is not used, so a hybrid file plays its lossy part); 8, 16, 24, 32-bit whole numbers and 32-bit float; mono, stereo and multichannel; standard and custom sample rates (44,100 assumed when the file states none). Both the block checksum of WavPack 5 and the checksum of the decoded samples are verified. Tags at the end of the file are skipped. Android does not list .wv files (L3).
- Source: K/formats/WavPackFile.kt:1-285; K/formats/WavPackDecoder.kt:1-946; K/playback/WavPackExtractor.kt:16-194

**F4 · Apple Lossless (ALAC, .m4a)** — decoded by Muse's own decoder (a port of Apple's open-source one) on every phone, at the file's own depth. Many phones have no ALAC decoder and some cut it to 16-bit; Muse's is placed before theirs.
- States and failure cases: refused (the phone's own decoder is then tried): a newer incompatible ALAC version, depths other than 16/20/24/32 bits, more than 8 channels, a frame length outside 1–65,536, a missing or too-short setup block. A damaged packet fails the song (S11). Channels a packet does not carry are silent.
- Rules: 16, 20, 24 and 32-bit; 1 to 8 channels, re-ordered from Apple's order to the standard speaker order for 3 or more channels. The stock reader finds the packets in the MP4 file; only decoding is Muse's.
- Source: K/formats/AlacDecoder.kt:1-420; K/playback/AlacRenderer.kt:20-132; K/playback/MusePlayback.kt:76-88

**F5 · AIFF and AIFF-C** — read by Muse's own reader (the stock player has none).
- States and failure cases: refused: compressed AIFF-C (u-law, IMA and others), files without the format or sound chunk, whole-number samples wider than 4 bytes. A file whose stated length is longer than the data plays the whole frames that are there.
- Rules: uncompressed big-endian and little-endian ("sowt") whole numbers of 8 to 32 bits (a 20-bit file plays as 24-bit), 32-bit float, and 64-bit float (played as 32-bit float). Seeking is exact to the sample.
- Source: K/formats/Aiff.kt:1-149; K/playback/AiffExtractor.kt:14-83

**F6 · DSD (.dsf and .dff)** — read by Muse's own reader and played as PCM (S4) or passed to a DAC as DoP (S5).
- States and failure cases: refused: DST-compressed DFF, a DSF with an unknown format id, rates below DSD64 (2,822,400), fewer than 1 or more than 8 channels, a rate that is not a whole multiple of the output rate. Android does not list these files (L3).
- Rules: DSD64 and above, 1 to 8 channels. DSF stores each channel in blocks (normally 4096 bytes) and usually the lowest bit first; DFF stores channels byte by byte, highest bit first. The last DSF block's padding is not played.
- Source: K/formats/Dsd.kt:1-150; K/playback/DsdExtractor.kt:17-137

### 1.2 Sound output (hi-res, bit-perfect, offload, gapless, Bluetooth, buffers)

The player itself is the expo-audio library's (Android's Media3 player inside it). Muse changes it in two ways: a patch on the library (`patches/expo-audio+58.0.11.patch`, short form `P-audio` below) makes it build the player from Muse's own parts, and those parts live in `K/playback/`.

**S1 · The player is built from Muse's own parts** — Muse's decoders, file readers and output stage are put into the player when it is created, before any screen code runs.
- States and failure cases: if Muse's module is missing, the player falls back to the stock parts (no APE/WavPack/DSD/AIFF, no hi-res, no bit-perfect).
- Rules: Muse's ALAC decoder is placed before the phone's own decoders. Muse's file readers (AIFF, DSD, APE, WavPack) are tried before the stock ones; their check is a few bytes. The player wakes only when the sound buffer needs a refill instead of every 10 ms. The player's 1-second progress ticker runs only while playing.
- Source: P-audio:5-21, 26-38, 65-79; K/playback/MusePlayback.kt:17-29, 61-101

**S2 · Hi-Res output** — 24-bit and float songs reach Android at full precision instead of being cut to 16-bit. On by default.
- States and failure cases: off → everything plays through the 16-bit path. The choice is read when the player is built, so a change needs the player to be built again to take effect.
- Rules: with it on, the sound path is 32-bit float; playback speed is then applied by Android's audio track (the player's own speed step does not run on the float path). The app can see which path is in use: "standard" (16-bit) or "hiRes" (float).
- Source: K/playback/MusePlayback.kt:61-74; K/playback/MuseOutput.kt:21-36, 161-182

**S3 · Bit-perfect to a USB DAC** — on Android 14 and later with a USB DAC, the song's own samples go to the DAC untouched, at the song's exact sample rate and bit depth.
- States and failure cases: Android 13 or older → not offered ("not supported"). Switched on but no USB DAC connected → normal playback, with the note "no DAC". DAC connected but it has no bit-perfect mode at this song's rate and channel count, or Android refuses the mode → normal playback, with the note "DAC rate" and the DAC's name. Songs that the phone's audio chip decodes itself (S6) or that are not plain PCM are not affected. One known limit: the player fades in the first 20 ms after a start or seek, which Muse cannot turn off.
- Rules: a USB DAC is the first output of kind "USB device" or "USB headset". For each song Muse asks Android which bit-perfect formats the DAC offers at the song's rate and channels and picks: for 16-bit songs 16-bit, else 24-bit, else 32-bit; for deeper songs 24-bit, else 32-bit, else float (never down to 16). That format is set as Android's preferred mixer for the DAC and cleared again when it no longer applies or the player is released. The sound is sent to that device in that exact format; each sample is converted exactly (a 24-bit sample carried as float comes back as the same 24 bits; float to integer rounds and clamps at full scale). The track's volume is pinned to 1 so nothing scales the samples. Bit-perfect turns S6 (offload) off. The decision for each output format is remembered so the track that is opened next gets it: at most 8 are kept, the oldest is dropped (see 6.1 item 16 for a flaw in this memory).
- Source: K/playback/MuseOutput.kt:27-31, 83-92, 123-261, 263-326; K/formats/PcmConverter.kt:5-49, 80-90

**S4 · DSD played as PCM** — DSD files (.dsf, .dff) play on any phone: Muse turns the DSD stream into 88.2 kHz float sound (96 kHz for DSD rates of the 48 kHz family).
- States and failure cases: DST-compressed DFF and unknown DSF variants are refused (the song fails, see S13). Fewer than 1 or more than 8 channels, or a rate below DSD64 (2,822,400), is refused.
- Rules: one low-pass filter that also reduces the rate, flat to 20 kHz, at unity gain so the loudest DSD is full scale and nothing clips; filter length 1024 taps for DSD64, 2048 for DSD128/256, 4096 above. After a seek the filter starts from DSD silence, so there is no click.
- Source: K/playback/DsdExtractor.kt:17-108; K/formats/Dsd.kt:10-14, 50-51, 152-260

**S5 · DSD over PCM (DoP) for DACs that take native DSD** — with bit-perfect on and the DoP switch on, the DSD bits travel untouched inside 24-bit frames that a DoP DAC unpacks.
- States and failure cases: used only when Hi-Res, bit-perfect and DoP are all on, Android is 14+, a USB DAC is connected and it offers a bit-perfect format at the DoP rate (DSD rate ÷ 16, so DSD64 = 176.4 kHz) with the song's channels in 24 or 32 bits; otherwise the song plays as PCM (S4). If a DoP stream later cannot reach a bit-perfect DAC (for example the DAC is unplugged), silence is played instead of noise and the state says "DoP blocked". Any frame whose marker is not intact (the player's start-up fade, or anything else that touched it) is replaced by DSD silence; an output format with no room for the marker gets plain silence.
- Rules: 16 DSD bits per 24-bit sample under a marker byte alternating 0x05 / 0xFA, the same marker on all channels; DSD silence is the byte 0x69. The decision is taken when the song is opened.
- Source: K/playback/DsdExtractor.kt:86-96; K/playback/MuseOutput.kt:94-104, 199-203, 328-354; K/playback/PcmOut.kt:15-16; K/formats/Dsd.kt:53-54, 262-293; K/formats/PcmConverter.kt:51-78

**S6 · Battery-saving "offload" playback** — when nothing of Muse's sits in the sound's path, the phone's audio chip decodes MP3, AAC or FLAC by itself while the processor sleeps (the biggest battery saving for screen-off listening).
- States and failure cases: turned off while the equalizer is on or bit-perfect is on (a short gap as the track is rebuilt). The phone's chip decides what it can take; if it refuses, normal decoding continues by itself.
- Rules: allowed only when the chip supports gapless playback and speed changes. Re-evaluated every time the equalizer settings are applied (after the player attaches, after each equalizer change and after each output change). The state reads "offload" while it is in use.
- Source: K/MuseAudioEffectsModule.kt:173-224; K/playback/MuseOutput.kt:176-181

**S7 · What the output is doing right now** — Song info and the Audio output settings page can show the live state, and are told when it changes.
- States and failure cases: "idle" before anything has played.
- Rules: mode (idle, standard, hiRes, bitPerfect, offload, dopBlocked), sample rate, channels, the bits of the internal path (16 or 32), whether it is float, whether it is DoP, the bits sent to the DAC, the DAC's name, and a note ("noDac" or "dacRate"). A message is sent only when something really changed. The connected USB DAC's product name can be read at any time.
- Source: K/playback/MuseOutput.kt:38-46, 77-92, 161-207; K/MuseFilesModule.kt:205-228

**S8 · The output choices are remembered natively** — Hi-Res (default on), bit-perfect (default off) and DoP (default off) are saved on the native side too, because the player is built before the app's script runs.
- Source: K/playback/MuseOutput.kt:52-75; K/MuseFilesModule.kt:39-41, 214-218

**S9 · Buffers and seeking** — sound starts quickly after play or a seek, small seeks back are instant, and seeks in Muse's own formats land on the exact sample.
- States and failure cases: a WavPack file with no stated length, or read from a source of unknown size, cannot be seeked.
- Rules: the audio track's buffer is sized for Muse's top speed of 2× instead of the player's 8× limit (which meant 2 s of sound had to be filled before anything was heard); the player's own minimum of 250 ms stays. The last 15 s played are kept in memory, so a small seek back does not re-read the file (APE frames are seconds long and decode only whole). The player may hold up to 32 MB of sound (decoded APE and DSD are large; the stock 13 MB left little ahead). Muse's own readers hand over sound in pieces of at most 4096 samples (about 90 ms at 44.1 kHz). After a seek, the samples before the target are decoded and dropped: AIFF jumps straight to the sample; APE lands on the frame holding the target; DSD lands on a whole block (DSF) or an even byte (DFF); WavPack (no seek index) guesses a byte position, finds the next block and, if it landed past the target, steps back 1 MB, then 2 MB, 4 MB… for up to 24 tries.
- Source: K/playback/MuseOutput.kt:134-146; P-audio:81-89; K/playback/PcmOut.kt:34-159; K/playback/AiffExtractor.kt:64-80; K/playback/ApeExtractor.kt:16-22, 99-123; K/playback/DsdExtractor.kt:98-129; K/playback/WavPackExtractor.kt:16-21, 100-128, 154-193

**S10 · A broken song does not stop the music** — a song that fails is skipped, and the player never stays dead.
- States and failure cases: the failing song is the last one → playback pauses. Five failures in a row → playback pauses (a queue of only broken files stops). Playback was already paused → stays paused. The sound output failed (a Bluetooth or headphone switch), not the song → the same song carries on where it was. After any failure, pressing play prepares the player again.
- Rules: output failures are the player's error codes 5000–5999. The failure counter returns to 0 as soon as something plays or play is pressed on an idle player.
- Source: K/MuseAudioEffectsModule.kt:32, 62-107

**S11 · Damaged parts inside a song** — an APE frame that will not decode plays as silence so the rest of the song keeps its timing; a WavPack file cut short ends at its last whole frame; tags at the end of a WavPack file are skipped, not played.
- States and failure cases: a damaged WavPack frame or ALAC packet fails the song (then S10 applies).
- Source: K/playback/ApeExtractor.kt:70-78; K/playback/WavPackExtractor.kt:54-98; K/playback/AlacRenderer.kt:92-96

**S12 · Gapless playback and Bluetooth** — there is no code of Muse's own for either. Gapless comes from the player's playlist (and Muse's readers give exact sample times so nothing is padded); offload is allowed only when gapless still works (S6). For Bluetooth, Muse only reacts: it recovers from an output switch (S10) and tells the app when headphones leave or arrive (H2, H3). The player also pauses by itself when sound would move to the speaker.
- Source: K/MuseAudioEffectsModule.kt:82-85, 216-221; P-audio:12-13

**S13 · ♥ and shuffle in the playback notification** — the notification and lock-screen player carry a favourite button and a shuffle button that show the current state and act on a tap.
- States and failure cases: no song → both buttons hidden. The app not listening → a tap does nothing.
- Rules: each button is hidden, off or on. Labels: "Add to Favorites" / "Remove from Favorites", "Turn shuffle on" / "Turn shuffle off". Android 13+: shown in the two extra spots after the transport buttons. Android 12 and older: in the expanded notification only. A change of state redraws the buttons at once.
- Source: K/playback/MusePlayback.kt:31-58; K/MuseFilesModule.kt:230-240; P-audio:93-97, 110-160, 232-239, 285-297, 443-458

**S14 · The playback notification itself** — the notification shows Muse's four-bar icon, sits in a channel named "Playback", and a tap on it opens Muse's full player.
- States and failure cases: icon not found → the stock play icon.
- Rules: the tap opens the link `muse://player` in Muse's own screen. The channel is (re)created on every start so a channel made by older versions under a technical name gets the proper name; importance low (silent). The notification's cover is scaled to about 720 px on its longest side (a 1440 px cover would hold 8 MB instead of 2).
- Source: P-audio:99-108, 221-227, 244-271, 275-277, 344-371; M/android/src/main/res/drawable/muse_notification_icon.xml:1-11; M/android/src/main/res/raw/muse_keep.xml:1-4

**S15 · Notification behaviour** — a playing song keeps playing when Muse is swiped away from the recent apps (paused, Muse closes as before); a notification swiped away while paused stays away until music plays again; pausing while a song still loads shows Play on the lock screen instead of an endless loading circle; after a song changes by itself the lock screen's clock and speed are right.
- States and failure cases: while Muse itself is in front and has focus, notification updates are held back and sent as one, 700 ms after the last request (a song change asks for about ten in half a second); in the background, under the notification shade and on the lock screen each update still goes at once.
- Rules: quick skips could crash the app inside the player library's own notification controller (issue androidx/media#3239); that controller is no longer given the song list, only the current song.
- Source: P-audio:178-190, 195-215, 301-331, 374-391, 405-421, 429-439, 478-490

### 1.3 Tags, covers and lyrics

**T1 · Song details from Android's music list** — every song Android knows gets its title, artist, album, album artist, year, track number, genre, length, folder, the date it arrived and the date its file last changed.
- States and failure cases: a blank value or Android's `<unknown>` counts as missing. A year, track number or album id of 0 or less counts as missing. Album artist and the folder path exist only on Android 10 and later; on older phones they are empty (the folder path is then cut from the file's full path). Genre comes from a column on Android 11 and later; on Android 10 and older it is looked up in Android's separate genre list, the first genre found for a song wins, and any failure there just leaves songs without a genre.
- Rules: length is Android's milliseconds divided by 1000. A row with no id, no folder id or no folder name is skipped (kept the same as the library Muse used before, so saved folder rules, history and queues stay valid).
- Source: K/MuseAudioMetadataModule.kt:521-609, 611-722, 1436-1454

**T2 · Muse reads the tags itself when Android did not** — WAV and AIFF files, and any song Android left untagged, get their title, artist, album and the rest from Muse's own reader (the formats it understands are in 1.1 and section 3).
- States and failure cases: a file Muse cannot read keeps Android's values. Nothing is shown as an error.
- Rules: Muse reads the tags itself when the extension is wav, wave, aif, aiff or aifc, or when Android found no artist and the title is missing or equal to the file name without its extension. Field by field, Muse's own value wins over Android's. For WAV and AIFF the album is taken only from Muse's read (Android fills it with the folder's name). Length: Android's when above 0, else Muse's. The result is remembered between scans in one file, per song, and reused while the file's change time (for picked or storage files: change time and size) is the same; songs not seen in the newest scan drop out of it.
- Source: K/LibraryFiles.kt:31-32, 76-122; K/MuseAudioMetadataModule.kt:559-584

**T3 · The cover for lists, from the best picture in the file** — a song's cover is made from the best picture stored inside the song file, not just the one Android picks.
- States and failure cases: no readable picture in the file, or it will not decode → Android's own cover is used (T4). The copy cannot be saved → no cover. A cover saved by an older version without its small row copy gets the row copy the next time it is asked for.
- Rules: best picture = the biggest (width × height) picture marked "front cover"; when none is marked front, the biggest of all. Saved once per song as a JPEG at about 512 px (quality 90) plus a 192 px copy for list rows (quality 88, file name ending in `-s.jpg`; the app builds that name itself). Decoded at the smallest halving step that stays at or above 512 px. Files are written under a temporary name and renamed, so a half-written cover is never shown.
- Source: K/MuseAudioMetadataModule.kt:53-55, 455-460, 774-809, 824-838; K/FilePictures.kt:42-47

**T4 · Android's own cover for a song** — the fallback cover: the song's embedded picture as Android sees it, else its album's picture.
- States and failure cases: nothing found → Muse's own picture reader is tried once more → still nothing → no cover (the app then draws its stand-in art). A song from a picked folder (no Android row) goes straight to T3.
- Rules: saved per song, not per album (Android groups untagged files of one folder into one album, which showed the first song's cover on all). Android 10 and later: Android's thumbnail of the song at 512 px, then of its album. Android 9 and older: the embedded picture scaled near 512 px, then the album-art file.
- Source: K/MuseAudioMetadataModule.kt:449-453, 724-744, 989-1031

**T5 · The cover at its full stored size** — for the full player and the lock screen, the picture exactly as stored in the file, never re-compressed.
- States and failure cases: no picture in the file → the album's picture as big as Android has it (asked for at up to 4096 px, saved as JPEG quality 95). Nothing at all → none. A picture with more than 16,000,000 pixels (4000 × 4000) is halved until under that and saved as JPEG quality 95, because Android cannot draw bigger bitmaps.
- Rules: two variants, each saved once: "best" (Muse's best picture, see T3) and "file" (the one Android picks). Kept as .jpg or .png according to the picture's first bytes. Returns the file with its width and height.
- Source: K/MuseAudioMetadataModule.kt:56-59, 462-467, 840-865, 887-904, 960-987

**T6 · Every picture inside a song file** — the "Change cover" sheet can show all pictures a file holds (front, back, booklet…), full size, in file order, each with its type and which one is "best".
- States and failure cases: a picture that will not decode (width or height 0) is left out; one that cannot be saved is left out; a file with none gives an empty list.
- Rules: picture type is the ID3/FLAC number (3 = front, 4 = back…), −1 where the format has none (MP4, Ogg COVERART).
- Source: K/MuseAudioMetadataModule.kt:487-492, 867-885; K/FilePictures.kt:24-66

**T7 · Which files Muse can find pictures in** — MP3 (ID3v2.2, 2.3, 2.4), FLAC (also FLAC with an ID3 tag in front), Ogg Vorbis and Opus, M4A/MP4, and through Muse's own tag reader WAV, AIFF, APE, WavPack and DSD.
- States and failure cases: a tag bigger than 16,000,000 bytes is not read (the file gets Android's picture); a compressed or encrypted ID3 picture frame is skipped; anything that does not parse cleanly counts as "no picture".
- Rules: ID3: APIC and PIC frames, "unsynchronised" tags and frames are undone, the extended header is skipped. FLAC: PICTURE blocks, up to 128 blocks looked at. Ogg/Opus: the comment packet (second packet) is joined across up to 20,000 pages; METADATA_BLOCK_PICTURE and the older COVERART comments (base64), up to 10,000 comments. MP4: every picture in the cover box; the movie header must be 16,000,000 bytes or less. Only the tag area is read, never the sound.
- Source: K/FilePictures.kt:14-22, 49-357; K/TagBytes.kt:9-79

**T8 · Smaller copies for the lock screen and the home-screen widgets** — a cover is handed to the lock screen at most 1440 px on its longest side, and to widgets at most 320 px.
- States and failure cases: the picture is missing or unreadable → none. A picture already that small is used as it is (no copy).
- Rules: the copy is a JPEG (quality 92), made once and named by the picture's folder, name and change time, so a replaced picture gets a new copy. Halved while decoding first, then scaled to the exact size.
- Source: K/MuseAudioMetadataModule.kt:60-63, 499-511, 906-958

**T9 · A cover's colours** — the main colour of a cover (for the "Dynamic" accent and the share cards): its hue, how colourful and how saturated it is, how bright the picture is, and a second clearly different hue when there is one.
- States and failure cases: no cover, an unreadable picture, or a picture with no colour at all (pure grey) → no colour.
- Rules: measured on a copy of about 32 px a side. The colour wheel is cut into 24 slices of 15°; every pixel adds to its slice by how colourful it is (saturation × brightness); the main hue is the slice (with its two neighbours) holding the most, averaged around the wheel. A second hue counts only when it is at least 3 slices (45°) away and covers at least 25% of the main one's area. Works on a song's cover (the T4 file) or on any picture file.
- Source: K/MuseAudioMetadataModule.kt:64-65, 68-69, 442-447, 494-497, 1175-1256

**T10 · The saved-covers folder looks after itself** — all saved covers live in one cache folder that is kept under 300 MB.
- States and failure cases: a trimmed cover is simply made again the next time it shows. Clearing the cache in Settings has the same effect.
- Rules: checked at most once every 24 hours, at app start, on a background thread: above 300 MB, the oldest files go until it is back under 250 MB. Every cover read of that session waits until the check has finished, so no file is deleted after it was handed out.
- Source: K/ArtworkCacheTrim.kt:5-47; K/MuseAudioMetadataModule.kt:90-95, 179-187, 767-772

**T11 · Lyrics stored inside the song file** — the player shows lyrics saved in the file's tags.
- States and failure cases: no lyrics, a tag that does not parse, an unreadable file → "no lyrics", never an error. Not read at all: Ogg/Opus, WAV, AIFF, APE, WavPack, DSD files; FLAC files that start with an ID3 tag; timed (synced) lyrics frames; separate lyrics files next to the song.
- Rules: MP3 (ID3v2.2/2.3/2.4): the first unsynchronised-lyrics frame (USLT, or ULT in v2.2), in its stated text encoding; the tag must be 32,000,000 bytes or less. FLAC: the LYRICS or UNSYNCEDLYRICS comment (first 64 blocks, up to 10,000 comments). M4A/MP4: the lyrics item; the movie header must be 16,000,000 bytes or less. Zero bytes are removed and the text trimmed; empty text counts as none. Read on its own background lane so the player never waits behind list covers.
- Source: K/MuseAudioMetadataModule.kt:96-100, 332-337, 1266-1433

**T12 · A song's technical details** — the player's info line: container type, codec, bitrate, sample rate, channels, bit depth and file size.
- States and failure cases: Android cannot open the file (APE, WavPack, DSD, some AIFF) → Muse's own readers supply codec, sample rate, channels, bit depth, size and an average bitrate; if those fail too, only type and size are returned. A song not found → nothing. Any single value may be unknown.
- Rules: type, size and length come from Android's music list (bitrate too on Android 11+); codec, sample rate and channels from the file's first audio track. Bitrate missing → the track's own, else file size × 8 ÷ length. Bit depth: what Android's reader reports (4–64 accepted), else the encoding of PCM files (8, 16, 24, 32), else read straight from a FLAC or WAV header (T13). Lossy formats have no bit depth.
- Source: K/MuseAudioMetadataModule.kt:382-387, 1045-1173

**T13 · Bit depth straight from the file header** — for phones whose reader does not report it.
- States and failure cases: anything that does not parse → unknown.
- Rules: FLAC: from the first block of the file, also when an ID3 tag sits in front; accepted range 4–32. WAV: from the format chunk (first 64 chunks looked at); for the "extensible" kind, the real (valid) bits; accepted range 4–64.
- Source: K/BitDepth.kt:9-52

**T14 · Which tags Muse's own reader understands** — used by T2 and for every APE, WavPack and DSD file: title, artist, album, album artist, genre, year and track number; and from the sound header the length, sample rate, bit depth, channels and a format name ("AIFF", "APE", "WavPack", "DSD").
- States and failure cases: the reader never fails: anything unreadable gives empty values. A tag above 16,000,000 bytes is not read. Compressed or encrypted ID3 frames are skipped. Not read anywhere: disc number, composer, comments, ratings, loudness (ReplayGain) values.
- Rules: WAV (also the large-file kinds RF64 and BW64): the INFO list (title, artist, album/product, genre, creation date, track) and an embedded ID3 tag; where both exist ID3 wins. AIFF: an embedded ID3 tag, else the old name and author chunks. DSD: the ID3 tag the file points to. APE and WavPack: the APEv2 tag at the end of the file (also when an old ID3v1 tag follows it), keys title, artist, album, album artist, genre, year or date, track; several values in one field are joined with ", "; an APE file may also carry an ID3v2 tag in front, which fills what is still empty. Any file starting with an ID3v2 tag (2.2, 2.3 or 2.4): title, artist, album, album artist, genre, year, track. If title, artist and album are all still empty, the old ID3v1 tag in the last 128 bytes is used (its genre number is turned into a name for numbers 0–79). Text without a stated encoding is read as UTF-8 when that decodes cleanly, else as Windows-1252. Year = the first four digits found, accepted from 1000 to 2999. Track = the leading number ("3/12" gives 3), above 0. A genre written as "(17)", "17" or "(17)Rock" becomes its name. Pictures in these tags (ID3 picture frames; APEv2 "Cover Art (Front)", "(Back)" and others) feed T7.
- Source: K/formats/Tags.kt:11-424

### 1.4 Waveforms

**W1 · A song's loudness picture for the seek bar** — the waveform seek bar gets one loudness value per bar (0 to 1) for any song.
- States and failure cases: the file cannot be read, has no sound track, states no usable length, or is silent → no waveform (the app draws its plain bar). APE files never get one (their frames hold 2–27 s and only decode whole, so sampling costs a full decode). A decoder that neither takes nor gives anything for 2 s is treated as stuck and the bars made so far are kept. A damaged WavPack frame just leaves its bar empty. More than 1024 bars or fewer than 1 → none.
- Rules: the whole file is never decoded. Each bar decodes one short window (75 ms; 25 ms for DSD) from the middle of its share of the song and takes its RMS level; 60 ms of sound before each window is decoded but not counted, to settle the decoder. A length above 7 days is treated as broken and the song's length is counted from its packets instead. For ordinary formats the bars are split into 6 shares measured at the same time by 6 decoders, each opening the file again; a share that fails is measured again on its own. Work runs on low-priority background threads: one for the song shown, one for songs "ahead" (neighbours of the one shown, measured single-threaded), so the song on screen never waits. Two asks for the same song join into one measurement.
- Source: K/Waveform.kt:31-134, 150-301, 446-448; K/MuseAudioMetadataModule.kt:339-346

**W2 · How each kind of file is measured** — ordinary formats (MP3, AAC, FLAC, WAV, Ogg, Opus) through Android's decoders; ALAC, AIFF, DSD and WavPack through Muse's own readers.
- States and failure cases: see W1.
- Rules: ALAC: Android finds the packets, Muse's decoder decodes them. AIFF: samples are read straight from the file. DSD: each window goes through the same filter the player uses; DSF windows start on a whole block. WavPack has no seek index: each bar guesses a spot by bytes, searches up to 1 MB ahead (64 KB at a time) for the next frame start and decodes that whole frame (up to 16 blocks, at most 16 MB).
- Source: K/Waveform.kt:136-148, 303-444

**W3 · The shape of the bars** — bars show loudness the way the ear hears it, so verses sit under choruses.
- States and failure cases: silence → no waveform.
- Rules: decibels between the song's own quiet end (its 5th-percentile bar minus 3 dB, never below −36 dB) and its loudest bar; raised to the power 1.15; the lowest bar is 6% of full height. Saved as one byte per bar.
- Source: K/Waveform.kt:455-472

**W4 · A song is measured only once** — results are kept on the phone and found again in a few milliseconds, also by a separate "only if saved" ask that never starts a measurement.
- States and failure cases: a saved file with the wrong number of bars is ignored and measured again. After the cache is cleared in Settings, songs are measured again.
- Rules: saved in the cache, named by song id, file size, file change time and bar count (so a changed file is measured again). At most 8000 saved songs (about 1 MB); beyond that the oldest go, at app start. The old storage place used by version 1.9.1 and before is deleted at app start. Written under a temporary name and renamed.
- Source: K/Waveform.kt:84-95, 115-134, 474-488; K/MuseAudioMetadataModule.kt:348-352

### 1.5 Audio effects

**E1 · Muse's equalizer** — the equalizer changes only Muse's sound, never other apps'.
- States and failure cases: the phone lacks the effect, or another app holds it → nothing changes and nothing crashes. No audio session yet → the settings are kept and applied as soon as the player has one; they are applied again every time the player gets a new session. Equalizer off → no effect object exists at all.
- Rules: the app hands over ready-made bands: for each band its upper edge in Hz and its gain in dB (headroom already included). Android 9 and later: the bands are set exactly (a two-channel pre-equalizer, tuned for frequency resolution, no compressor, no limiter). Older phones: the basic system equalizer; each of its fixed bands takes the gain of the Muse band whose range holds its centre frequency, limited to the range the phone allows. The effect is rebuilt when the session or the number of bands changes. Session 0 (the whole phone's output) is never touched.
- Source: K/MuseAudioEffectsModule.kt:34-63, 109-126, 173-191, 226-297; M/effects.ts:3-31

**E2 · The phone's own equalizer knows Muse's sound** — system equalizers and apps such as Wavelet are told which audio session is Muse's music, so they can act on it.
- States and failure cases: told again (old session closed, new one opened) whenever the session changes; closed when the module goes away.
- Rules: standard "open/close audio effect session" broadcasts with Muse's package name and content type music.
- Source: K/MuseAudioEffectsModule.kt:58-69, 142-171

**E3 · "Open the phone's equalizer"** — one button opens, in this order, the phone's equalizer panel for Muse's session, else the phone maker's Dolby app, else the phone's sound settings.
- States and failure cases: none of the three opens → the app is told "nothing opened".
- Rules: four Dolby app ids are tried (com.dolby.daxappui, com.dolby.dax2appUI, com.dolby.ds1appUI, com.motorola.dolby.dolbyui); the manifest lists them so Android 11+ lets Muse see them.
- Source: K/MuseAudioEffectsModule.kt:24-30, 128-140; M/android/src/main/AndroidManifest.xml:2-8

### 1.6 Files (scan, delete, rename, write tags or covers, share)

Not in the native code at all: renaming files, writing text tags, and sharing files (sharing is done in TypeScript with a library; see section 5).

**L1 · The whole music library in one call** — one scan returns every audio file with its id, address, file name, folder, tags (T1, T2), dates and a cover address.
- States and failure cases: Android's list cannot be read → the scan fails with "Muse could not read your music library." The picked-folder part failing → those songs are silently left out, the rest still comes back. No app context → fails.
- Rules: two database reads for Android's list, then the extra files of L3 are added. A song's id is Android's row number (digits); its address is "file://" plus its path (or a content address when Android gives no path). Date changed: Android's value, else read from the file itself. Cover address: Android's album-art address for the song's album.
- Source: K/MuseAudioMetadataModule.kt:389-394, 514-609

**L2 · "Did the library change?" without a rescan** — a short fingerprint tells the app whether music was added, changed or removed since the last scan, so photos and downloads no longer cause a rescan.
- States and failure cases: Android 10 and older → unknown (the app scans every time). A query failing → the fingerprint falls back to "any file change on any storage counts".
- Rules: Android 11+. Made of Android's media version, the newest change number and the row count of audio files (a removal lowers the count), the same for unclassified files ending in .ape, .wv, .dsf, .dff when "All files access" is on, each storage's change number when any folder is picked (or a query failed), and the list of picked folders.
- Source: K/MuseAudioMetadataModule.kt:396-440, 746-754

**L3 · Finding APE, WavPack and DSD files** — Android's music list never lists .ape, .wv, .dsf and .dff files, so Muse finds them itself, either in folders the person picked or, with "All files access", anywhere on the phone and its SD cards.
- States and failure cases: a folder that cannot be listed is skipped. With All files access on, picked folders are not scanned separately (they are inside storage and would only add doubles). Tags unreadable → the song is listed with file name only.
- Rules: only those four extensions are taken. Hidden files and folders (name starting with ".") are skipped. Picked folders: walked up to 16 levels deep. All files access: one query of Android's index of all files (paths containing "/." and everything under "Android/" left out); if the query fails, the folders are walked up to 20 levels deep (the top-level "Android" folder skipped). Ids are "doc-" plus 16 hex characters (hash of the file's address), so they stay the same across scans and history, playlists and queues keep working. The folder id is a hash too; a file in the storage root gets the folder name "Storage". Date added = date changed = the file's change time. Their cover address is a made-up `content://muse.covers/<id>` that sends cover requests to the native side.
- Source: K/LibraryFiles.kt:22-36, 136-340

**L4 · Pick, list and remove music folders** — Android's folder picker adds a folder Muse may read from then on; Settings lists the picked folders and can remove one.
- States and failure cases: the person backs out of the picker → nothing added. A picker that grants read only is accepted. A second pick started while one is open closes the first as "nothing picked". A folder whose name cannot be read shows as "Folder".
- Rules: the grant is kept across restarts (read and write when offered). Removing gives the grant back to Android.
- Source: K/MuseFilesModule.kt:17, 27, 43-54, 70-88, 142-161; K/LibraryFiles.kt:250-253, 332-336

**L5 · "All files access"** — Muse can tell whether the phone's All files access is on, and open Android's switch for it.
- States and failure cases: Android 10 and older has no such switch → "cannot open" (there the ordinary storage permission already allows reading any file, and counts as "on"). Muse's own page not available → Android's general list of apps opens instead. The app re-checks each time it returns to the screen.
- Rules: Android 11+.
- Source: K/MuseFilesModule.kt:56-68; K/LibraryFiles.kt:124-134; M/files.ts:74-104

**L6 · Song ids that always lead back to a file** (for the rest of the app) — a song id made of digits is a row in Android's music list; an id starting with "doc-" is a picked-folder or storage file, looked up in a small saved table that every scan rewrites.
- States and failure cases: an id that is neither, or a "doc-" id no longer in the table → the song counts as not found everywhere (no cover, no details, no waveform, cannot be deleted).
- Rules: the table is kept in memory and in one file in the app's private storage.
- Source: K/LibraryFiles.kt:38-69

**L7 · Deleting songs** — songs from Android's music list go to Android's trash (restorable for 30 days) behind one Android prompt; picked-folder and storage files are deleted for good.
- States and failure cases: the person says no → nothing is deleted and the app is told "no". Android 10 and older: songs from Android's list cannot be deleted (answer "no"). The prompt cannot be opened → the call fails with an error. When the selection holds only picked-folder/storage files there is no Android prompt: they are deleted at once. In a mixed selection the picked-folder files are deleted only after the prompt says yes. A second delete started while a prompt is open answers the first as "no".
- Rules: one prompt for all songs of the selection.
- Source: K/MuseFilesModule.kt:18, 28-31, 90-115, 162-169, 243-253

**L8 · Asking Android for permission to change a song** — before Muse writes into a song's file it asks Android, which shows its own "allow Muse to modify this audio file?" prompt.
- States and failure cases: with All files access, or for picked-folder/storage files, no prompt is needed (answer "yes"). Android 10 and older without that access → "no". Prompt cannot open or the person declines → "no".
- Rules: one song per ask.
- Source: K/MuseFilesModule.kt:19, 29, 117-134, 138-141

**L9 · Putting a chosen cover into the song's own file** — a cover picked in Muse is written into the song as its front cover, so other players show it too; taking it out again brings the file's earlier pictures back.
- States and failure cases: song not found; less free space than the song's size plus the picture plus 50 MB ("Not enough free space."); a kind of file Muse cannot verify, i.e. one Android cannot take apart such as APE, WavPack or DSD ("Muse cannot check this kind of file."); the written copy does not read back exactly, the new cover is not the first picture, or the sound would have changed; Android refuses to open the song for writing. In every one of these the song is left exactly as it was and the app gets an error. If the file already is the way it should be, nothing is written.
- Rules: the song is never edited where it lies. A private copy is changed, then checked: the pictures must read back identical, the new cover must be the first picture Muse's own reader finds, and a fingerprint of every sound packet (count, last time stamp, checksum) must be unchanged. Only then is the copy written over the song in place (same file, so the song keeps its id, plays, playlists and rating), flushed to disk, given back the song's old change date (so it does not jump to the top of date-sorted lists) and re-indexed by Android. The new cover becomes the only "front cover"; existing front covers are re-marked "other" and kept behind it. Removing: the picture Muse wrote earlier (recognised by its checksum) is taken out, and if no front cover is left the first remaining picture becomes the front. Pictures Muse can see but the tag library overlooks (for example untyped covers in some M4A files) are carried over so they are not lost. The call answers with the checksum of the cover now in the file (0 for none), which the app stores to remove it later. After a write, the song's saved covers (T3–T6) are deleted so they are made again. File kinds the tag library writes: MP3, M4A, FLAC, Ogg, Opus, WAV, AIFF.
- Source: K/CoverWriter.kt:19-93, 112-185; K/MuseAudioMetadataModule.kt:469-485; M/android/build.gradle:16-17

**L10 · An interrupted cover write is finished at the next start** — if the phone dies while the checked copy is being written over the song, the next app start completes it.
- States and failure cases: the song is no longer where it was (moved, deleted, id changed) → the leftover copy is dropped and the song left alone. Writing fails again → the copy is kept for the following start. Unfinished, unchecked copies are deleted.
- Rules: runs once at app start on the background start-up thread.
- Source: K/CoverWriter.kt:95-115; K/MuseAudioMetadataModule.kt:186

### 1.7 Native views

**V1 · A page that can leave drawing without being closed** — tab pages other than the one showing, and the closed full player, stay built but cost nothing to draw; switching back is instant and their pictures are not reloaded.
- States and failure cases: without Muse's native code (Expo Go) it is an ordinary box that is always drawn.
- Rules: three switches. "Hidden": the page is skipped in drawing; it cannot hold keyboard focus (focus is cleared and blocked), and any list still coasting inside it is stopped. "Hide when fully see-through": the same skipping whenever its opacity is 0.001 or less, decided on the UI thread from the opacity itself so the first frame of an opening already draws. "Clip": on, children are cut at the box's edges so a change inside repaints only the box; off, children may reach past its edges. Children are placed by the app's layout, and a fade is applied to each child separately (so parts reaching outside the box do not get cut in mid-fade).
- Source: K/MuseViewsModule.kt:21-52, 89-137, 310-361; M/views.tsx:6-28

**V2 · Hidden pages are kept ready so reopening is smooth** — while a page is skipped, its drawing instructions are quietly rebuilt in small steps, and the closed player's pictures are sent to the graphics chip ahead of time.
- States and failure cases: Android 9 and older: none of this runs (pages still work, the first frame after opening is just slower). A view still being built throws → the step is given up for this round and logged. A screen that never rests (for example a turning record) never gets the picture pre-load.
- Rules: rebuilding starts 40 ms after a page becomes hidden (300 ms after returning from the background), in groups of at least 8 views, at most 2 ms per frame, one box at a time. Pictures: only for the "hide when see-through" kind (the player), 1.5 s after it hides, only when the screen has been still for 34 ms (re-checked every 100 ms), drawn invisibly for exactly one frame; done again after returning from the background.
- Source: K/MuseViewsModule.kt:53-87, 139-276, 326-338

**V3 · Hidden pages give their covers back when Muse is in the background** — when Muse has left the screen, pages out of sight release their pictures so memory can be freed (the closed player alone held 16 MB); they load again on return.
- States and failure cases: the page last seen keeps its pictures.
- Rules: triggered by H10 (memory clear), only for skipped pages while the window is not visible.
- Source: K/MuseViewsModule.kt:278-308, 326-327

### 1.8 Updates and installing

**U1 · Downloading a new version inside Muse** — the release's install file downloads into Muse's cache with a progress figure, and is checked before it can be installed.
- States and failure cases: the address is not under Muse's own GitHub releases → refused. The release has no SHA-256 fingerprint → refused. Server answers anything but success → "Download failed (code)". Size differs from the stated size → "The download was incomplete". Fingerprint differs → "The download does not match the release". Cannot be saved → "Could not save the update". Cancelled → a distinct "cancelled" result. In every failure the partial file is deleted.
- Rules: only addresses starting with `https://github.com/wahidalways/Muse/releases/download/`. 15 s to connect, 30 s read timeout, redirects followed. Read in 64 KB pieces. Progress is reported at each whole percent (when the total is unknown, every 256 KB). Only the newest download is kept (the folder is emptied first). The file name is cleaned to letters, digits, dot, dash and underscore and must end in .apk, else "Muse-update.apk". Runs on its own thread.
- Source: K/UpdateInstaller.kt:15-92; K/MuseFilesModule.kt:173-193

**U2 · Installing the download** — the checked file is handed to Android's installer, which asks the person to confirm (and, the first time, to allow installs from Muse).
- States and failure cases: the app is told one of four outcomes: Android's prompt is up; installed (Android then replaces and closes Muse); the person said no; failed, with Android's message. Android shows no prompt → failed "Android did not show its install prompt". The file cannot be handed over → the install session is abandoned and the call fails. A file not signed with Muse's own key is refused by Android.
- Rules: a full install for Muse's own package only; on Android 12+ the person's confirmation is always required.
- Source: K/UpdateInstaller.kt:94-166; K/MuseFilesModule.kt:195-201

**U3 · Old downloads are removed at start** — the downloaded install file (about 30 MB) is deleted at the next app start; no download outlives a launch.
- Source: K/UpdateInstaller.kt:32-35; K/MuseAudioMetadataModule.kt:184

### 1.9 App setup (icons, permissions, build settings)

The repo holds no `android/` folder: the Android project is generated at build time from `app.json`, the plugins in `plugins/` and each library's own plugin. Section 4 lists every resulting entry; this group says what the person gets.

**A1 · The app's identity** — the app is called "Muse", its Android id is `com.muse.offlineplayer`, this version is 2.1.1 and its build number is 20.
- States and failure cases: an update is accepted by Android only with the same id, a build number that is not lower, and the same signing key (U2).
- Rules: the build number must go up with every release; saved data lives under this id.
- Source: app.json:3-5, 144-145

**A2 · Which phones can install Muse** — Android 7.0 and newer, 64-bit ARM phones only.
- States and failure cases: a 32-bit phone or an x86 device cannot install the build. Features that need a newer Android switch themselves off on older ones (each is listed where it is described: bit-perfect needs Android 14, the equalizer needs Android 9, deleting needs Android 11, and so on).
- Rules: lowest Android = 7.0 (level 24), built against level 37 and declared for level 36. None of the three is written in Muse's own files: they are the defaults of Expo SDK 58 and React Native 0.88.1.
- Source: app.json:54-56; node_modules/expo-modules-autolinking/android/expo-gradle-plugin/expo-autolinking-plugin/src/main/kotlin/expo/modules/plugin/ExpoRootProjectPlugin.kt:204-207; node_modules/react-native/gradle/libs.versions.toml:3-5; README.md:121

**A3 · Upright only, light or dark with the phone** — the app never turns sideways; it starts in the phone's light or dark mode unless Muse's own choice says otherwise (H7).
- Source: app.json:6, 8

**A4 · Six launcher icons, one of them on** — six icons exist in the installed app: Muse (dark, the default), Light, Lime, Mono, Paper and Ocean. Exactly one is switched on at a time (H4 does the switching). Every icon also has a one-colour form for Android's themed icons.
- States and failure cases: on Android 7 the five extra icons are a coloured disc with the bars on it (no adaptive icon there).
- Rules: colours (background / bars): Muse #141712 / #C4F27A; Light #F5F6F0 / #5E8A2E; Lime #C4F27A / #141712; Mono #000000 / #FFFFFF; Paper #FFFFFF / #141712; Ocean #0E2233 / #8BD7FF. The default icon is drawn from two pictures (foreground and one-colour) on #141712; the other five are drawn from the same four rounded bars as vector shapes (bar width 6.54 in a 108-unit square; bars centred at 34.81, 47.04, 59.17 and 71.4 with tops at 53.79, 44.4, 34.91 and 48.1; shared bottom at 68.77). The label under the icon is always "Muse". The main screen itself has no launcher entry: the icons are the only way in from the launcher, so one must always be on.
- Source: plugins/app-icons.json:1-8; plugins/withAppIcons.js:1-131; app.json:152-156

**A5 · The start screen** — while Muse loads, Android shows a plain page with Muse's bars in the middle: light (#F2F2F5) or dark (#0B0B0C), matching A3/H7. It stays until Muse knows what comes next (Home, Welcome or its own launch screen) and then fades out.
- Rules: the bars picture is 46 units wide and is never cropped; the fade lasts 200 ms.
- Source: app.json:70-82; index.ts:7-10

**A6 · Muse asks only for what it uses** — permissions: read music; notifications; play in the background; change audio settings; All files access (optional, L5); install apps (U2); internet (update check and cover search); vibrate. It deliberately removes: writing to shared storage, the "selected photos only" permission, drawing over other apps, the camera and the microphone.
- States and failure cases: what happens when each is refused is the screens' business (other parts of this list); natively, a refused music permission means an empty library (L1).
- Rules: full list with reasons in section 4.
- Source: app.json:14-21, 32-38, 43-48, 147-151, 158-167; SECURITY.md:48-57

**A7 · Nothing is backed up by Android** — Muse's data is left out of Android's automatic backup and of device-to-device transfer copies made through it; uninstalling removes everything. The person's own backup file (made by the app) is the only copy.
- Source: app.json:146; SECURITY.md:44

**A8 · Four home-screen widgets are offered** — "Muse" (2×2: the song playing, with play and pause), "Muse bar" (4×1: the song with previous, play and next), "Muse player" (4×2: a big cover, the song and its controls) and "Muse today" (2×2: minutes today, the goal and the streak).
- States and failure cases: what each shows when nothing is playing is decided by the widget code (another part of this list).
- Rules: smallest sizes 110×110, 250×60, 250×110 and 110×110 units. "Muse bar" can be stretched sideways only, the other three both ways. The three player widgets are never refreshed by a timer (Muse pushes changes); "Muse today" is also refreshed by Android every 3 hours. Widgets are for the home screen only, have no set-up screen and no preview picture. Taps reach Muse even when it is closed.
- Source: app.json:86-136; node_modules/react-native-android-widget/app.plugin.js:32-47, 95-131, 193-216; index.ts:17-22

**A9 · What can open Muse** — a launcher icon (A4), a tap on the playback notification (opens the full player, S14), and a tap on a widget. Nothing else.
- States and failure cases: Muse does not offer itself to open a music file from a file manager ("Open with"), has no share target, and no web or app links. A headset button cannot start Muse when it is not running (no media-button entry is declared).
- Rules: the notification's link is `muse://player`, sent straight to Muse's own screen, so the link is not registered with Android and other apps cannot use it.
- Source: app.json:1-181 (no `scheme`, no `intentFilters`); patches/expo-audio+58.0.11.patch:104-108, 266-268; node_modules/expo-audio/plugin/build/withAudio.js:56-99

**A10 · System bars and the back gesture** — Muse draws behind the status and navigation bars; the navigation bar stays visible; Android may put its own contrast shade behind a three-button bar. Android's "peek at the previous screen while swiping back" animation is off: Muse handles back itself.
- Source: app.json:23-30, 157, 169-174

**A11 · A small download** — the install file carries only 64-bit ARM code, unused code and unused resources are stripped, native code is stored compressed, and two unused picture add-ons (GIF, WebP) and one library's unused data files are left out.
- States and failure cases: stripping removes anything that is only looked up by name, so three things are protected by hand: the 3D library's classes, the playback entry point that the patched player finds by name, and the notification icon. If a protection is lost the release build breaks while test builds still work.
- Rules: a GIF chosen as a picture shows its first frame; still WebP pictures still work (Android reads them itself).
- Source: app.json:50-68; plugins/withoutGifWebp.js:1-17; M/android/src/main/res/raw/muse_keep.xml:1-4; README.md:287-300

**A12 · Two kinds of build** — "preview" makes an install file (APK) for sharing directly, which is what is published on GitHub and what the in-app updater downloads; "production" makes a Play Store bundle.
- Source: eas.json:1-15; README.md:260-262

**A13 · The release app can be measured from a computer** — memory and processor use of the released app can be recorded over a USB cable with Android's tools. It changes nothing for the person using the app.
- Source: plugins/withProfileable.js:1-18

### 1.10 Phone and app helpers (small native services the screens rely on)

**H1 · The phone's media volume** — the player's volume slider reads and sets the same volume the phone's buttons move, and follows changes made anywhere else.
- States and failure cases: a phone with a locked (fixed) volume simply does not move. No change message is sent when another kind of volume (ring, alarm) changes.
- Rules: volume is 0 to 1 = current step ÷ number of steps; setting rounds to the nearest step and shows no system volume panel. The number of steps (often 15 to 30) is available so the slider can show the step under the finger. Changes are heard through Android's "volume changed" broadcast, only while the app listens.
- Source: K/MuseAudioMetadataModule.kt:276-330, 1258-1264

**H2 · Headphones unplugged / Bluetooth lost** — the app is told the moment sound would start coming out of the speaker, so it can pause.
- Rules: Android's "audio becoming noisy" broadcast, only while the app listens.
- Source: K/MuseAudioMetadataModule.kt:354-380

**H3 · Headphones or Bluetooth connected** — the app is told when headphones come back, so it can resume.
- States and failure cases: devices already connected when listening starts are not reported.
- Rules: counts wired headset, wired headphones, Bluetooth A2DP, USB headset and Bluetooth LE headset. Not the speaker, HDMI, or a plain USB audio device.
- Source: K/MuseAudioMetadataModule.kt:73-81, 105-135

**H4 · Choosing the app icon** — the launcher icon can be switched between six looks: muse, light, lime, mono, paper, ocean.
- States and failure cases: a build without the icon entries (Expo Go) → "cannot switch", nothing changes. An unknown icon name → nothing changes.
- Rules: the chosen entry is turned on first, then the others off, so there is never a moment without a launcher icon; only entries whose state really changes are touched (rewriting all of them on a fresh install was the likely cause of Muse closing at the first permission dialog). The app is not killed by the switch.
- Source: K/MuseAudioMetadataModule.kt:71-72, 137-169, 265-274

**H5 · Why Muse crashed last time** — a crash's reason is written to a file and offered once at the next start (Muse has no crash reporting service).
- States and failure cases: no crash → nothing. Reading it deletes it.
- Rules: phone maker and model, Android version, thread name and the error trace, at most 20,000 characters. After writing, the crash proceeds as usual.
- Source: K/MuseAudioMetadataModule.kt:171-178, 197-206, 1457, 1495-1507

**H6 · Smoothest screen refresh** — each time Muse comes to the front it asks for the screen's fastest refresh rate at the current resolution (many 90/120 Hz phones keep unknown apps at 60 Hz).
- States and failure cases: Android 11 and older → not asked. A switch that would blank the screen (not "seamless") → not asked. Battery saver, heat or the phone's own 60 Hz setting still win.
- Source: K/MuseAudioMetadataModule.kt:190-195, 1459-1493

**H7 · The start screen follows Muse's own light/dark choice** — Android draws the start screen before Muse runs; told Muse's choice (light, dark, or as the phone is), it remembers it for the next starts.
- States and failure cases: Android 11 and older → the start screen follows the phone.
- Source: K/MuseAudioMetadataModule.kt:222-234

**H8 · The phone's dark mode, read fresh** — the phone's own dark/light setting can be read at any moment, also while Muse plays in the background.
- Source: K/MuseAudioMetadataModule.kt:215-220

**H9 · Is this a low-memory phone?** — Home draws a lighter look on small phones.
- Rules: Android's own low-RAM flag, or less than 3,500,000,000 bytes of memory (a "3 GB" phone reports about 3.0, a "4 GB" one about 3.9).
- Source: K/MuseAudioMetadataModule.kt:256-263

**H10 · Giving memory back when Muse leaves the screen** — two seconds after being asked, if Muse's window is really hidden, the pictures held in memory are released (hidden pages first, V3), the image memory is emptied, the script engine is told to tidy up, and a clean-up is run.
- States and failure cases: Muse is back on screen within the 2 s → nothing happens.
- Source: K/MuseAudioMetadataModule.kt:66-67, 236-254

**H11 · Closing Muse completely** — after restoring a backup the app ends its own process, so old values still in memory cannot be written back over the restored ones.
- Source: K/MuseAudioMetadataModule.kt:208-213

## 2. Native functions the app can call

All four modules are Android-only and are loaded as optional: when missing (Expo Go), every wrapper returns a harmless default. "Wrapper" is the TypeScript function the app actually imports.

### MuseAudioMetadata (wrapper: `M/index.ts`)

| module | function / event / view | what it takes | what it returns | called from | source |
|---|---|---|---|---|---|
| MuseAudioMetadata | `getAudioLibrary` (async) | — | list of tracks: id, uri, filename, folderId, folderTitle, directory, title, artist, album, albumArtist, year, trackNumber, genre, duration (s), dateAdded (s), dateModified (s), albumArtUri | src/library/library.ts:26 | K/MuseAudioMetadataModule.kt:390-394; M/index.ts:110-117 |
| MuseAudioMetadata | `getLibraryVersion` (async) | — | fingerprint string, or null (Android ≤ 10) | src/MuseApp.tsx:668 | K/MuseAudioMetadataModule.kt:403-440; M/index.ts:124-130 |
| MuseAudioMetadata | `getArtworkFile` (async) | trackId | file:// uri of a 512 px JPEG, or null | src/components/AlbumArtwork.tsx:64; src/playback/lockScreenArtwork.ts:48 | K/MuseAudioMetadataModule.kt:449-453; M/index.ts:136-145 |
| MuseAudioMetadata | `getCoverThumb` (async) | trackId | file:// uri of a 512 px JPEG from the best picture, or null | src/components/AlbumArtwork.tsx:63; src/library/covers.ts:155; src/playback/lockScreenArtwork.ts:48 | K/MuseAudioMetadataModule.kt:456-460; M/index.ts:151-160 |
| MuseAudioMetadata | `getFullCover` (async) | trackId, best (bool) | { uri, width, height } or null | src/components/AlbumArtwork.tsx:61; src/playback/lockScreenArtwork.ts:46 | K/MuseAudioMetadataModule.kt:463-467; M/index.ts:167-173 |
| MuseAudioMetadata | `getFilePictures` (async) | trackId | list of { uri, width, height, type, best } | src/components/CoverSheets.tsx:151 | K/MuseAudioMetadataModule.kt:488-492; M/index.ts:203-209 |
| MuseAudioMetadata | `writeCover` (async) | trackId, uri of picture or null, remove (checksum of the cover Muse wrote before, 0 for none) | checksum (CRC-32) of the cover now written, 0 for none; rejects when the song was left as it was | src/library/coverFiles.ts:64 (wrapper constant `canWriteCovers`: src/components/CoverSheets.tsx:287; src/library/coverFiles.ts:54, 89) | K/MuseAudioMetadataModule.kt:471-485; M/index.ts:394-404 |
| MuseAudioMetadata | `getImageColor` (async) | file:// uri of any picture | { hue, colorfulness, saturation, lightness, secondHue? } or null | src/library/covers.ts:152, 156 | K/MuseAudioMetadataModule.kt:495-497; M/index.ts:212-218 |
| MuseAudioMetadata | `getArtworkColor` (async) | trackId | same as above, from the song's cover; null without a cover | src/library/covers.ts:161; src/screens/pulse/ShareSheet.tsx:58 | K/MuseAudioMetadataModule.kt:443-447; M/index.ts:327-333 |
| MuseAudioMetadata | `getLockScreenCover` (async) | file:// uri | file:// uri of a copy at most 1440 px (or the same file), or null | src/playback/lockScreenArtwork.ts:20, 38, 47 | K/MuseAudioMetadataModule.kt:500-504; M/index.ts:182-191 |
| MuseAudioMetadata | `getWidgetCover` (async) | file:// uri | file:// uri of a copy at most 320 px (or the same file), or null | src/widgets/WidgetSync.tsx:37 | K/MuseAudioMetadataModule.kt:507-511; M/index.ts:194-200 |
| MuseAudioMetadata | `getAudioDetails` (async, own queue) | trackId | { mimeType, codec, bitrate, sampleRate, channels, bitDepth, size } or null | src/player/readAhead.ts:25 | K/MuseAudioMetadataModule.kt:383-387; M/index.ts:221-227 |
| MuseAudioMetadata | `getLyrics` (async, own queue) | trackId | lyrics text or null | src/player/FullPlayer.tsx:549 | K/MuseAudioMetadataModule.kt:333-337; M/index.ts:372-378 |
| MuseAudioMetadata | `getWaveform` (async, resolves later) | trackId, bars (1–1024), ahead (bool) | list of `bars` numbers 0–1, or null | src/player/waveform.ts:32, 96 | K/MuseAudioMetadataModule.kt:343-346; M/index.ts:386-392 |
| MuseAudioMetadata | `getSavedWaveform` (async, own queue) | trackId, bars | saved list or null at once | src/player/waveform.ts:93, 143 | K/MuseAudioMetadataModule.kt:349-352; M/index.ts:407-413 |
| MuseAudioMetadata | `getVolume` (sync) | — | 0–1 or null | src/player/volumeControl.tsx:46, 49 (wrapper `getMediaVolume`) | K/MuseAudioMetadataModule.kt:277-280; M/index.ts:336-342 |
| MuseAudioMetadata | `getVolumeSteps` (sync) | — | number of steps or null | src/player/volumeControl.tsx:67 (`getMediaVolumeSteps`) | K/MuseAudioMetadataModule.kt:283-285; M/index.ts:345-351 |
| MuseAudioMetadata | `setVolume` (sync) | volume 0–1 | — | src/player/volumeControl.tsx:52 (`setMediaVolume`) | K/MuseAudioMetadataModule.kt:287-293; M/index.ts:354-360 |
| MuseAudioMetadata | event `onVolumeChange` | — | { volume } | src/player/volumeControl.tsx:60 (`addMediaVolumeListener`) | K/MuseAudioMetadataModule.kt:105, 295-330; M/index.ts:363-369 |
| MuseAudioMetadata | event `onAudioBecomingNoisy` | — | empty | src/playback/PlaybackController.ts:219 (`addAudioBecomingNoisyListener`) | K/MuseAudioMetadataModule.kt:105, 354-380; M/index.ts:233-235 |
| MuseAudioMetadata | event `onHeadphonesConnected` | — | empty | src/playback/PlaybackController.ts:221 (`addHeadphonesConnectedListener`) | K/MuseAudioMetadataModule.kt:105-135; M/index.ts:241-247 |
| MuseAudioMetadata | `setAppIcon` (sync) | icon id: muse, light, lime, mono, paper, ocean | — (throws when the build has no such icon; wrapper returns true/false) | src/MuseApp.tsx:612 | K/MuseAudioMetadataModule.kt:144-169; M/index.ts:314-324 |
| MuseAudioMetadata | `canSetAppIcon` (sync) | — | bool | src/components/AppIconSheet.tsx:95 | K/MuseAudioMetadataModule.kt:266-274; M/index.ts:305-311 |
| MuseAudioMetadata | `takeLastCrash` (sync) | — | crash text or null (deleted once read) | src/MuseApp.tsx:173 | K/MuseAudioMetadataModule.kt:198-206; M/index.ts:296-302 |
| MuseAudioMetadata | `closeApp` (sync) | — | never returns (process ends); wrapper returns false when missing | src/screens/SettingsTab.tsx:1431 | K/MuseAudioMetadataModule.kt:211-213; M/index.ts:250-256 |
| MuseAudioMetadata | `isSystemDark` (sync) | — | bool | App.tsx:29, 33 (`systemColorScheme`) | K/MuseAudioMetadataModule.kt:217-220; M/index.ts:259-266 |
| MuseAudioMetadata | `setNightMode` (sync) | 'light' / 'dark' / 'system' | — | App.tsx:91, 125 | K/MuseAudioMetadataModule.kt:224-234; M/index.ts:269-275 |
| MuseAudioMetadata | `isLowEndDevice` (sync) | — | bool | src/screens/HomeTab.tsx:73 | K/MuseAudioMetadataModule.kt:258-263; M/index.ts:278-284 |
| MuseAudioMetadata | `clearImageMemory` (sync, acts 2 s later) | — | nothing (the wrapper's "true/false" is therefore always false) | src/playback/PlaybackController.ts:297, 1514 | K/MuseAudioMetadataModule.kt:239-254; M/index.ts:287-293 |
| MuseAudioMetadata | lifecycle: on create | — | installs the crash recorder; starts the start-up clean-up thread (cover cache trim, old update downloads, waveform trim, unfinished cover writes) | automatic | K/MuseAudioMetadataModule.kt:173-188 |
| MuseAudioMetadata | lifecycle: app enters foreground | — | asks for the fastest refresh rate | automatic | K/MuseAudioMetadataModule.kt:193-195 |

### MuseFiles (wrapper: `M/files.ts`)

| module | function / event / view | what it takes | what it returns | called from | source |
|---|---|---|---|---|---|
| MuseFiles | `pickMusicFolder` (async, main thread) | — | { uri, name } or null | src/screens/SettingsTab.tsx:1110 | K/MuseFilesModule.kt:44-54, 142-161; M/files.ts:106-108 |
| MuseFiles | `getMusicFolders` (sync) | — | list of { uri, name } | src/screens/SettingsTab.tsx:1094, 1112, 1119 | K/MuseFilesModule.kt:70-78; M/files.ts:110-116 |
| MuseFiles | `removeMusicFolder` (sync) | uri | — | src/screens/SettingsTab.tsx:1118 | K/MuseFilesModule.kt:80-88; M/files.ts:118-120 |
| MuseFiles | `hasAllFilesAccess` (sync) | — | bool | src/library/coverFiles.ts:101; wrapper hook `useAllFilesAccess`: src/onboarding/Onboarding.tsx:727, 1350; src/screens/SettingsTab.tsx:1093 | K/MuseFilesModule.kt:56-58; M/files.ts:75-104 |
| MuseFiles | `openAllFilesAccess` (sync) | — | bool (false on Android ≤ 10 or when nothing opened) | src/onboarding/Onboarding.tsx:1371; src/screens/SettingsTab.tsx:1101 | K/MuseFilesModule.kt:61-68; M/files.ts:84-90 |
| MuseFiles | `trashTracks` (async) | list of track ids | bool (false = declined or cannot); rejects `ERR_TRASH` when the prompt cannot open | src/library/library.ts:91 | K/MuseFilesModule.kt:93-115, 162-169; M/files.ts:123-125 |
| MuseFiles | `askToEdit` (async) | track id | bool | src/library/coverFiles.ts:54 | K/MuseFilesModule.kt:118-134, 138-141; M/files.ts:128-130 |
| MuseFiles | `getOutputOptions` (sync) | — | { hiRes, bitPerfect, dop, bitPerfectSupported } | src/playback/output.ts:18; src/screens/SettingsTab.tsx:342 | K/MuseFilesModule.kt:205-212; M/files.ts:132-138 |
| MuseFiles | `setOutputOptions` (sync) | hiRes, bitPerfect, dop (bools) | — | src/playback/output.ts:51 | K/MuseFilesModule.kt:215-218; M/files.ts:140-142 |
| MuseFiles | `getOutputState` (sync) | — | { mode, sampleRate?, channels?, outputBits?, pipelineBits?, dop?, device?, note? } | src/playback/output.ts:22 | K/MuseFilesModule.kt:220; M/files.ts:144-150 |
| MuseFiles | `getUsbDacName` (sync) | — | product name of the connected USB audio device, or null | src/screens/SettingsTab.tsx:1034 | K/MuseFilesModule.kt:222-225; M/files.ts:152-158 |
| MuseFiles | event `onOutputChange` | — | same shape as `getOutputState` | src/playback/output.ts:31 (`addOutputListener`) | K/MuseFilesModule.kt:32, 37, 227-228; M/files.ts:160-162 |
| MuseFiles | `downloadUpdate` (async, own thread) | url, name, sha256 or null, size or null | path of the downloaded file; rejects `ERR_CANCELLED` or `ERR_UPDATE` | src/components/UpdatePrompt.tsx:280 | K/MuseFilesModule.kt:176-191; M/files.ts:168-173 |
| MuseFiles | `cancelUpdateDownload` (sync) | — | — | src/components/UpdatePrompt.tsx:298 | K/MuseFilesModule.kt:193; M/files.ts:175-177 |
| MuseFiles | `installUpdate` (async) | path | — (outcome arrives as `onUpdateStatus`) | src/components/UpdatePrompt.tsx:282 | K/MuseFilesModule.kt:196-201; M/files.ts:180-182 |
| MuseFiles | event `onUpdateProgress` | — | { received, total } (total −1 when unknown) | src/components/UpdatePrompt.tsx:215 | K/MuseFilesModule.kt:37, 181-183; M/files.ts:184-186 |
| MuseFiles | event `onUpdateStatus` | — | { status: confirm / installed / cancelled / failed, message } | src/components/UpdatePrompt.tsx:218 | K/MuseFilesModule.kt:37, 198-200; M/files.ts:188-190 |
| MuseFiles | `setNotificationButtons` (sync) | favorite, shuffle: −1 hidden, 0 off, 1 on | — | src/playback/notificationButtons.ts:19 | K/MuseFilesModule.kt:233-235; M/files.ts:193-200 |
| MuseFiles | event `onNotificationAction` | — | { action: 'favorite' / 'shuffle' } | src/playback/notificationButtons.ts:25 | K/MuseFilesModule.kt:37, 237-240; M/files.ts:202-204 |
| MuseFiles | lifecycle: on create | — | loads the saved output options | automatic | K/MuseFilesModule.kt:39-41 |
| MuseFiles | wrapper constants `filesSupported`, `canInstallUpdates` | — | true when the module is present | src/library/library.ts:90; src/onboarding/Onboarding.tsx:1371; src/screens/SettingsTab.tsx:1096, 1106; src/components/UpdatePrompt.tsx:274, 341 | M/files.ts:72, 165 |

### MuseAudioEffects (wrapper: `M/effects.ts`)

| module | function / event / view | what it takes | what it returns | called from | source |
|---|---|---|---|---|---|
| MuseAudioEffects | `attach` (async, main thread) | the expo-audio player object | bool (false when it is not a player) | src/equalizer/equalizerStore.ts:103 (`attachAudioEffects`) | K/MuseAudioEffectsModule.kt:112-120; M/effects.ts:25-27 |
| MuseAudioEffects | `apply` (async, main thread) | { enabled, cutoffs[] (Hz), gains[] (dB) } | bool (false when the player has no audio session yet) | src/equalizer/equalizerStore.ts:92 (`applyAudioEffects`) | K/MuseAudioEffectsModule.kt:123-126, 173-191; M/effects.ts:29-31 |
| MuseAudioEffects | `openPhoneEqualizer` (sync) | — | bool (false when nothing opened) | src/screens/EqualizerTab.tsx:39 | K/MuseAudioEffectsModule.kt:130-140; M/effects.ts:34-40 |
| MuseAudioEffects | lifecycle: on destroy | — | removes its player listener, releases the effect, closes the announced session | automatic | K/MuseAudioEffectsModule.kt:142-147 |
| MuseAudioEffects | wrapper constant `effectsSupported` | — | true when the module is present | src/screens/EqualizerTab.tsx:75 | M/effects.ts:22 |

### MuseViews (wrapper: `M/views.tsx`)

| module | function / event / view | what it takes | what it returns | called from | source |
|---|---|---|---|---|---|
| MuseViews | view `MuseViews` (Kotlin class `MuseHideView`, wrapper `HideView`) | props `hidden` (bool), `clip` (bool, optional), `hideAtZeroAlpha` (bool, optional), plus ordinary view props and children | a container view | src/components/BottomTabs.tsx:52, 445; src/components/RepaintBox.tsx:10, 18; src/components/TabLayer.tsx:48, 107, 109; src/player/FullPlayer.tsx:85; src/screens/LibraryTab.tsx:249-263 | K/MuseViewsModule.kt:340-361; M/views.tsx:6-28 |

## 3. Formats

"Android" in the tags column means Android's own media scanner filled the music list (T1); Muse's reader then only steps in under the T2 rule. "Android / Media3" in the decoded-by column means the stock player with the phone's decoders (and, when allowed, the phone's audio chip, S6). Bit depth shown to the user comes from T12/T13.

| format | containers / extensions | decoded by | tags read (and lyrics) | cover read | bit depths and sample rates | limits | source |
|---|---|---|---|---|---|---|---|
| MP3 | .mp3 | Android / Media3 | Android; Muse's ID3v2 (2.2–2.4) then ID3v1 reader when Android left the song untagged. Lyrics: ID3 USLT / ULT | Muse: ID3 APIC / PIC frames (all pictures, best one chosen); else Android's thumbnail | no bit depth (lossy); rates as the phone decodes | ID3 tag over 16,000,000 bytes: no pictures (32,000,000 for lyrics); compressed or encrypted frames skipped; lyrics reader does not undo unsynchronisation. Cover can be written into the file | K/FilePictures.kt:71-201; K/formats/Tags.kt:233-369; K/MuseAudioMetadataModule.kt:1292-1366; K/Waveform.kt:150-198 |
| AAC | .m4a, .mp4, .aac and other MP4-family files | Android / Media3 | Android. Lyrics: MP4 "©lyr" item | Muse: every picture in the MP4 "covr" item; else Android's | no bit depth (lossy) | movie header over 16,000,000 bytes: no pictures or lyrics. Cover can be written (M4A) | K/FilePictures.kt:250-279; K/MuseAudioMetadataModule.kt:1416-1433; K/TagBytes.kt:37-79 |
| Apple Lossless (ALAC) | .m4a (MP4) | **Muse** (ALAC decoder, placed before the phone's); MP4 container read by Media3 | Android. Lyrics: "©lyr" | Muse: "covr"; else Android's | 16, 20, 24, 32-bit; 1–8 channels; any rate above 0. Shown bit depth only when Android's reader reports it | frame length 1–65,536; version 0 only; damaged packet fails the song. Waveform through Muse's decoder. Cover can be written | K/formats/AlacDecoder.kt:45-75; K/playback/AlacRenderer.kt:26-54; K/Waveform.kt:303-328 |
| FLAC | .flac (also with an ID3 tag in front) | Android / Media3 | Android. Lyrics: LYRICS or UNSYNCEDLYRICS comment (not when an ID3 tag is in front) | Muse: PICTURE blocks (first 128 blocks), also ID3 pictures in front; else Android's | bit depth from the stream header, 4–32 bits; kept at full precision with Hi-Res on | lyrics: first 64 blocks, 10,000 comments. Cover can be written | K/FilePictures.kt:54-59, 203-248; K/BitDepth.kt:13-29; K/MuseAudioMetadataModule.kt:1368-1414 |
| WAV | .wav, .wave (RIFF, RF64, BW64) | Android / Media3 | **Muse always**: INFO list (INAM, IART, IPRD, IGNR, ICRD, ITRK/IPRT/TRCK) and "id3 " chunk; ID3 wins. Album only from Muse's read. Lyrics: none | Muse: pictures in the "id3 " chunk; else Android's | bit depth from the "fmt " chunk (valid bits for the extensible kind), 4–64 | up to 4096 chunks walked; INFO list up to 16,000,000 bytes. Cover can be written | K/formats/Tags.kt:107-153; K/BitDepth.kt:31-50; K/LibraryFiles.kt:31-32, 110-117 |
| Ogg Vorbis | .ogg | Android / Media3 | Android. Lyrics: none | Muse: METADATA_BLOCK_PICTURE and COVERART comments (base64) in the comment packet; else Android's | no bit depth (lossy) | comment packet over 16,000,000 bytes, more than 20,000 pages or 10,000 comments: stops. Cover can be written | K/FilePictures.kt:281-357 |
| Opus | .opus, .ogg | Android / Media3 | Android. Lyrics: none | Muse: same as Ogg Vorbis ("OpusTags" packet) | no bit depth (lossy) | as Ogg Vorbis. Waveform counts packets in order (the decoder keeps its own clock). Cover can be written | K/FilePictures.kt:284-290; K/Waveform.kt:216-217, 264 |
| AIFF / AIFF-C | .aif, .aiff, .aifc | **Muse** (own reader, plain PCM) | **Muse always**: "ID3 " chunk; else NAME and AUTH chunks (first 4096 bytes each). Lyrics: none | Muse: pictures in the "ID3 " chunk; else Android's | 8–32-bit whole numbers big- or little-endian (odd depths shown rounded up to whole bytes), 32-bit float, 64-bit float (played as 32-bit); rate from the header | compressed AIFF-C refused. Cover writing is offered by the tag library but the safety check needs Android's own reader, which normally cannot open AIFF (see 6.1) | K/formats/Aiff.kt:30-94; K/formats/Tags.kt:155-178; K/playback/AiffExtractor.kt:14-83 |
| Monkey's Audio (APE) | .ape (also behind an ID3v2 tag) | **Muse** (port of the Monkey's Audio SDK 13.46) | **Muse only** (Android does not list the file): APEv2 tag, ID3v2 in front, ID3v1. Lyrics: none | Muse: APEv2 "Cover Art (…)" items, ID3 pictures | 8, 16, 24, 32-bit and 32-bit float; 1–32 channels | file version 3.93+; levels fast to insane (insane needs 3.95+); no waveform; cover cannot be written; found only in picked folders or with All files access; a file starting with "MACF" plays but gets no tags (see 6.1) | K/formats/ApeFile.kt:31-132; K/formats/ApeDecoder.kt:13-52; K/formats/Tags.kt:83-88, 180-231 |
| WavPack | .wv | **Muse** (port of libwavpack) | **Muse only**: APEv2 tag, ID3v1. Lyrics: none | Muse: APEv2 "Cover Art (…)" items | 8, 16, 24, 32-bit and 32-bit float; mono to multichannel; 15 standard rates from 6,000 to 192,000 plus custom rates | WavPack 4 and 5 only; hybrid plays without its correction file; DSD-in-WavPack refused; not seekable when the length is unknown; cover cannot be written; found only in picked folders or with All files access | K/formats/WavPackFile.kt:61-63, 152-226; K/formats/WavPackDecoder.kt:13-17, 105-222; K/formats/Tags.kt:78-82 |
| DSD (DSF) | .dsf | **Muse**: turned into 88.2 kHz (or 96 kHz) float PCM, or passed as DoP | **Muse only**: ID3v2 tag the file points to. Lyrics: none | Muse: pictures in that ID3 tag | DSD64 (2,822,400) and above; 1–8 channels; shown as 1-bit at the DSD rate | format id 0 only; DoP only with a bit-perfect USB DAC on Android 14+; cover cannot be written; found only in picked folders or with All files access | K/formats/Dsd.kt:56-81, 152-293; K/formats/Tags.kt:69-77; K/playback/DsdExtractor.kt:17-137 |
| DSD (DFF) | .dff | **Muse**: as DSF | **Muse only**: "ID3 " chunk. Lyrics: none | Muse: pictures in that chunk | as DSF | DST-compressed refused; otherwise as DSF | K/formats/Dsd.kt:83-131 |
| Everything else the stock player reads (for example MKV/WebM audio, AMR, ADTS) | as Media3's built-in readers | Android / Media3 | Android only. Lyrics: none | Android's thumbnail only (Muse's readers find no pictures) | — | no Muse-specific handling; whether Android lists the file decides whether it appears | K/playback/MusePlayback.kt:91-101 |

Playback speed: Muse's top speed is 2× (the output buffer is sized for it). Waveforms exist for every format above except APE.

## 4. Android setup

There is no `android/` folder in the repo, and no build was run for this list. The entries below are what the generated manifest must contain, worked out from `app.json`, the three plugins in `plugins/`, each library's own plugin and each library's own manifest under `node_modules/`. Entries marked "expected" come from AndroidX libraries whose manifests are not in the repo and could not be checked.

### 4.1 Identity and Android levels

- Package `com.muse.offlineplayer`, version name 2.1.1, version code 20: the app's identity; updates must keep the package and raise the code (app.json:5, 144-145).
- Lowest Android 7.0 (level 24), target level 36, compiled against level 37, build tools 37.0.0, NDK 27.1.12297006, Kotlin 2.2.0: not set by Muse, the defaults of Expo SDK 58 and React Native 0.88.1 (node_modules/expo-modules-autolinking/android/expo-gradle-plugin/expo-autolinking-plugin/src/main/kotlin/expo/modules/plugin/ExpoRootProjectPlugin.kt:202-208; node_modules/react-native/gradle/libs.versions.toml:3-7, 33). README states "Android 7.0 or newer" (README.md:121).
- 64-bit ARM only (`arm64-v8a`): native code is built for one processor kind instead of four, which keeps the APK small; 32-bit phones and x86 devices cannot install it (app.json:54-56; README.md:289).
- New Architecture and Hermes on, edge-to-edge on: template defaults, React Native only (node_modules/expo/template.tgz → `android/gradle.properties`).

### 4.2 Permissions asked

| Permission | Why | Where it comes from |
| --- | --- | --- |
| `READ_MEDIA_AUDIO` | Read the phone's songs on Android 13+ | app.json:160; app.json:14-18 (media-library plugin, audio only) |
| `READ_EXTERNAL_STORAGE` | Read the phone's songs on Android 12 and older. The libraries cap it at Android 12L (`maxSdkVersion` 32) | app.json:159; node_modules/expo-media-library/android/src/main/AndroidManifest.xml |
| `MANAGE_EXTERNAL_STORAGE` | Optional "All files access": finding and reading APE, WavPack and DSD files, which Android's music list leaves out; also lets Muse delete and rewrite files by path (1.6) | app.json:165 |
| `POST_NOTIFICATIONS` | The playback notification on Android 13+ | app.json:162 |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK` | Keep playing with the screen off or the app in the background | app.json:163-164; node_modules/expo-audio/plugin/build/withAudio.js:46-51 |
| `MODIFY_AUDIO_SETTINGS` | Audio effects and audio settings (the equalizer, 1.5) | app.json:161; node_modules/expo-audio/android/src/main/AndroidManifest.xml |
| `REQUEST_INSTALL_PACKAGES` | Install a Muse update the person downloaded (U2) | app.json:166 |
| `INTERNET` | Update check and download (U1), cover search (in `src/`) | Expo's manifest template; node_modules/expo-file-system/android/src/main/AndroidManifest.xml |
| `VIBRATE` | Small taps the person can feel | Expo's manifest template; node_modules/expo-haptics/android/src/main/AndroidManifest.xml |
| `WAKE_LOCK`, `ACCESS_NETWORK_STATE`, `RECEIVE_BOOT_COMPLETED` (expected) | Not asked for by Muse: they arrive with the background-work library the widget library uses. README lists "Keep the phone awake" and "network state" | node_modules/react-native-android-widget/android/build.gradle:114; README.md:144, 147 |

None of these is a "tap to allow" permission except: music (`READ_MEDIA_AUDIO` / `READ_EXTERNAL_STORAGE`), notifications (`POST_NOTIFICATIONS`), All files access (a system settings page, L5) and "install unknown apps" (a system settings page, shown by Android at the first install, U2).

### 4.3 Permissions deliberately removed

| Permission | Why it would have appeared | Why removed | Source |
| --- | --- | --- | --- |
| `WRITE_EXTERNAL_STORAGE` | Template, media-library, file-system, image-picker | Muse never writes to shared storage with the old permission (deleting and rewriting go through Android's prompts, L7–L9) | app.json:148 |
| `READ_MEDIA_VISUAL_USER_SELECTED` | media-library | Photos access is not used; pictures are picked through Android's picker | app.json:149 |
| `SYSTEM_ALERT_WINDOW` | Template (developer overlay) | Not wanted in a release | app.json:150 |
| `CAMERA` | image-picker's manifest | No camera use (`cameraPermission: false`) | app.json:46; node_modules/expo-image-picker/plugin/build/withImagePicker.js:43-46 |
| `RECORD_AUDIO` | expo-audio and image-picker plugins | No recording (`recordAudioAndroid: false`, `microphonePermission: false`) | app.json:34-35, 47; node_modules/expo-audio/plugin/build/withAudio.js:39-42 |
| `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO` | media-library's default | Only audio is listed (`granularPermissions: ["audio"]`) | app.json:16-18 |

### 4.4 Application flags

- `allowBackup="false"`: nothing goes into Android's backup; uninstall removes everything (app.json:146).
- `requestLegacyExternalStorage="true"`: added by the media-library plugin for Android 10's storage rules; only matters on Android 10 (node_modules/expo-media-library/plugin/build/withMediaLibrary.js:41-48).
- `<profileable android:shell="true">`: lets adb profile the release app (plugins/withProfileable.js:10-17).
- `enableOnBackInvokedCallback` off (`predictiveBackGestureEnabled: false`): no predictive-back animation; back presses reach the app the old way (app.json:157).
- `supportsRtl="true"`, app theme `AppTheme`, application class `MainApplication`: template defaults.
- Meta-data `com.facebook.soloader.enabled` and the headless app loader: React Native / Expo plumbing (node_modules/expo-modules-core/android/src/main/AndroidManifest.xml).

### 4.5 Activities and launcher entries

- `.MainActivity`: the only screen. Exported, `singleTask`, portrait (app.json:6), resizes for the keyboard (`adjustResize`), handles its own configuration changes (so a rotation, dark-mode or size change does not restart it), starts with the splash theme. Its MAIN/LAUNCHER filter is **removed** (plugins/withAppIcons.js:57-71).
- Six `<activity-alias>` entries `.MuseIcon_muse`, `.MuseIcon_light`, `.MuseIcon_lime`, `.MuseIcon_mono`, `.MuseIcon_paper`, `.MuseIcon_ocean`, each targeting `.MainActivity`, exported, with a MAIN/LAUNCHER filter and its own icon. Only `.MuseIcon_muse` is enabled at install; it uses the app's main icon (`@mipmap/ic_launcher`). The others use `@mipmap/muse_icon_<id>`. Why: switching the launcher icon (H4) without the app losing its launcher entry (plugins/withAppIcons.js:61-97; K/MuseAudioMetadataModule.kt:137-169).
- `com.canhub.cropper.CropImageActivity` and `expo.modules.imagepicker.ExpoCropImageActivity`, both not exported: the crop step of the picture picker (node_modules/expo-image-picker/android/src/main/AndroidManifest.xml).
- No widget set-up activity: no widget declares one (app.json:89-134; node_modules/react-native-android-widget/app.plugin.js:48-76).

### 4.6 Services

- `expo.modules.audio.service.AudioControlsService`: not exported, foreground service type `mediaPlayback`, with the intent filter `androidx.media3.session.MediaSessionService`. Why: background playback, the media session (lock screen, Bluetooth and headset buttons while Muse runs) and the playback notification (node_modules/expo-audio/plugin/build/withAudio.js:72-89; app.json:36). Its behaviour is changed by Muse's patch (S13–S15).
- `com.reactnativeandroidwidget.RNWidgetCollectionService` with permission `BIND_REMOTEVIEWS`: list content inside widgets; required by the widget library whether or not a widget has a list (node_modules/react-native-android-widget/app.plugin.js:32-47).
- `com.google.android.gms.metadata.ModuleDependencies` (disabled, not exported): asks Google Play services to provide the photo picker on older phones (node_modules/expo-image-picker/android/src/main/AndroidManifest.xml).
- Background-work services of AndroidX WorkManager (expected): the widget library draws and handles widget taps through it while the app is closed (node_modules/react-native-android-widget/android/build.gradle:114).
- No recording service: `enableBackgroundRecording` is false (app.json:37).

### 4.7 Receivers

- Four widget receivers in package `com.muse.offlineplayer.widget`: `.widget.NowPlaying` (label "Muse"), `.widget.NowPlayingBar` ("Muse bar"), `.widget.NowPlayingLarge` ("Muse player"), `.widget.Today` ("Muse today"). Not exported. Each listens for `android.appwidget.action.APPWIDGET_UPDATE` and `com.muse.offlineplayer.WIDGET_CLICK`, and points to `@xml/widgetprovider_<name>` (node_modules/react-native-android-widget/app.plugin.js:95-131).
- Each widget's provider file: minimum size, target cells, resize mode, description text `@string/widget_<name>_description`, first layout `@layout/rn_widget`, category `home_screen`, refresh period 0 for the three player widgets and 10,800,000 ms (3 h) for Today; the plugin never allows less than 30 minutes (app.json:90-133; node_modules/react-native-android-widget/app.plugin.js:193-216).
- No media-button receiver and no boot receiver are declared by Muse or by the expo-audio plugin (node_modules/expo-audio/plugin/build/withAudio.js:56-99). WorkManager brings its own internal receivers (expected).
- Receivers registered in code, not in the manifest: volume changed, audio becoming noisy (H1, H2), the install result (U2) and the notification's ♥/shuffle actions (S13).

### 4.8 Providers and file-provider paths

| Provider | Authority | Exported | Paths it can hand out | Why |
| --- | --- | --- | --- | --- |
| `expo.modules.filesystem.FileSystemFileProvider` | `com.muse.offlineplayer.FileSystemFileProvider` | no (grants per address) | app files folder `.`, app cache folder `.` | Lets the file library give another app a readable address for one of Muse's own files |
| `expo.modules.sharing.SharingFileProvider` | `com.muse.offlineplayer.SharingFileProvider` | no (grants per address) | shared storage `.`, app files `.`, app cache `.` | Sharing a file through Android's share sheet (the stats share picture, in `src/screens/pulse/ShareSheet.tsx`) |
| `expo.modules.imagepicker.fileprovider.ImagePickerFileProvider` | `com.muse.offlineplayer.ImagePickerFileProvider` | no (grants per address) | app files `.`, app cache `.` | The picture picker's crop step and camera hand-off (camera is not used) |
| `com.reactnativeandroidwidget.RNWidgetImageProvider` | `com.muse.offlineplayer.rnwidget.imageprovider` | **yes** | pictures the widget library prepared for the launcher | The launcher process must read widget pictures (covers) |
| AndroidX start-up provider (expected) | `com.muse.offlineplayer.androidx-startup` | no | none | Starts WorkManager and other AndroidX parts |

Sources: node_modules/expo-file-system/android/src/main/AndroidManifest.xml and `res/xml/file_system_provider_paths.xml`; node_modules/expo-sharing/android/src/main/AndroidManifest.xml and `res/xml/sharing_provider_paths.xml`; node_modules/expo-image-picker/android/src/main/AndroidManifest.xml and `res/xml/image_picker_provider_paths.xml`; node_modules/react-native-android-widget/android/src/main/AndroidManifest.xml.

Muse's own Kotlin uses none of them: the update is installed through Android's package installer session, not through a file address (K/UpdateInstaller.kt:94-166), and the address `content://muse.covers/<id>` is a made-up label that no provider serves (K/LibraryFiles.kt:246-247).

### 4.9 Intent filters, links and what Muse may look up

- Launcher: MAIN/LAUNCHER on the six aliases only (4.5).
- Media session: `androidx.media3.session.MediaSessionService` on the playback service (4.6).
- Widgets: `APPWIDGET_UPDATE` and `com.muse.offlineplayer.WIDGET_CLICK` (4.7).
- `muse://player`: **not** an intent filter. The notification sends a VIEW intent with this address directly to `.MainActivity` by name; the app reads it as its opening link (patches/expo-audio+58.0.11.patch:104-108; `src/MuseApp.tsx:1262-1273`). `app.json` has no `scheme`.
- No filter for opening audio files, no share target, no web links.
- `<queries>` (which other apps Muse is allowed to see on Android 11+): four Dolby app packages `com.dolby.daxappui`, `com.dolby.dax2appUI`, `com.dolby.ds1appUI`, `com.motorola.dolby.dolbyui`, for "Open the phone's equalizer" (E3) (M/android/src/main/AndroidManifest.xml:1-9); https links (template; for opening GitHub and credit links); folder picker, document picker, "view any file", "send any file", camera capture (from the file, document-picker, sharing and image-picker libraries' manifests).
- `<uses-feature>` OpenGL ES 2, not required: from the 3D library used by the welcome scene (node_modules/expo-gl/android/src/main/AndroidManifest.xml).

### 4.10 Icons and other resources

- Main icon: adaptive, background #141712, foreground `assets/android-icon-foreground.png`, one-colour layer `assets/android-icon-monochrome.png`; legacy icon from `assets/icon.png` (app.json:7, 152-156).
- Five extra icons generated at build: `values/muse_icon_colors.xml` (one background colour each), `drawable/muse_icon_<id>_bars.xml` (bars in the icon's colour), `drawable/muse_icon_mono_bars.xml` (white bars for themed icons), `mipmap-anydpi-v26/muse_icon_<id>.xml` (adaptive icon) and `mipmap/muse_icon_<id>.xml` (Android 7: disc plus bars) (plugins/withAppIcons.js:99-127).
- Notification small icon `drawable/muse_notification_icon.xml` (Muse's four bars, 24 units, white), shipped by Muse's module and found by name (M/android/src/main/res/drawable/muse_notification_icon.xml:1-11; patches/expo-audio+58.0.11.patch:99-102).
- `raw/muse_keep.xml`: tells the resource shrinker to keep that icon, since nothing refers to it in code (M/android/src/main/res/raw/muse_keep.xml:1-4).
- Splash: light #F2F2F5 with `assets/splash-bars-light.png`, dark #0B0B0C with `assets/splash-bars-dark.png`, picture width 46, "contain" (app.json:70-82).
- Navigation bar: visible, "dark" style, contrast enforced (app.json:23-30, 169-174).
- Widget description strings `widget_nowplaying_description`, `widget_nowplayingbar_description`, `widget_nowplayinglarge_description`, `widget_today_description` (app.json:93, 104, 115, 126).
- Fonts and demo songs are bundled as app assets by the script side (`assets/fonts`, `assets/demo`); the demo songs are left out of release uploads (.easignore:93-94).

### 4.11 Build settings

- Code shrinking (R8) on in release builds: smaller APK (app.json:57).
- Unused-resource shrinking on in release builds (app.json:58).
- Keep rule `-keep class expo.modules.gl.** { *; }`: the 3D library is reached in ways the shrinker cannot follow (app.json:59).
- Keep rule `-keep class expo.modules.musemetadata.playback.MusePlayback { public static *; }`: the patched expo-audio finds Muse's playback entry point by name at run time, so the shrinker must not rename or remove it (app.json:59; patches/expo-audio+58.0.11.patch:57-160; K/playback/MusePlayback.kt:17-29).
- Packaging: leave out `/org/apache/commons/codec/language/**` (unused data files of a library) (app.json:60-64).
- `useLegacyPackaging: true`: native libraries are stored compressed in the APK, which halves the download; Android unpacks them at install (app.json:65; README.md:292-294).
- `expo.gif.enabled=false`, `expo.webp.enabled=false`: React Native's animated GIF and WebP decoders are left out, about 0.8 MB (plugins/withoutGifWebp.js:9-17).
- `buildFromSource: ["expo-audio", "expo-blur"]`: these two libraries are compiled from `node_modules` instead of using Expo's ready-made binaries, because Muse's patches change their Kotlin/Java code (package.json:8-13).
- `nativeModulesDir: ./modules`: where Expo finds Muse's own module (package.json:6-7; M/expo-module.config.json:1-13).
- `install.exclude: ["expo-audio"]`: stops Expo's version check from moving expo-audio off 58.0.11, the version the patch is written for (Expo SDK 58 now recommends ~58.0.12) (package.json:15-19; node_modules/expo/bundledNativeModules.json:25).
- Muse's module build: an Android library named `expo.modules.musemetadata`; compiles against Media3 1.9.1, Fresco 3.7.0 and React Native without shipping them (the app already has them); ships one extra library, TagLib 1.0.6 (about 0.5 MB), for writing covers (M/android/build.gradle:1-20).
- Media3 1.9.1 itself (player, session, DASH/HLS/SmoothStreaming, OkHttp data source) is brought by expo-audio (node_modules/expo-audio/android/build.gradle:30-37). Muse plays only local files; the streaming parts are unused weight.
- `postinstall`: applies the five patches, then runs `scripts/check-press.mjs`, which fails the install if the React Native press patch no longer works (package.json:69).
- Build profiles: `preview` = APK, internal distribution; `production` = app bundle (eas.json:3-13). `.easignore` keeps `credentials.json`, `/credentials/`, `/scripts/`, `/docs/`, `/assets/demo/` and the generated `/android` out of the upload (.easignore:23-25, 69, 93-97).

### 4.12 Script-side build settings (React Native only)

- Metro `inlineRequires` and `experimentalImportSupport`: each script module starts on first use instead of all at launch; the bundle has about 1,500 modules (metro.config.js:1-14).
- React Compiler on (app.json:9-11).
- Reanimated flag `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS: true` (package.json:71-75).
- Entry file `index.ts`: holds the splash, registers the app, registers the widget handler outside Expo Go (package.json:4; index.ts:1-22).
- `npm start` runs the web version (`expo start --web`), which is why `react-dom`, `react-native-web` and `@expo/metro-runtime` are installed (package.json:65).
- iOS entries (`bundleIdentifier`, `supportsTablet`) exist in `app.json` but every native module is Android-only (app.json:139-142; M/expo-module.config.json:2-4).

## 5. Packages and patches

### 5.1 Runtime packages

"Imported by" was checked by searching `src/`, `App.tsx`, `index.ts` and the module's own TypeScript for each package name (`package.json:21-55`). The count is the number of files that import it.

| Package (version) | What Muse uses it for | Imported by |
| --- | --- | --- |
| `expo` (~58.1.1) | The framework: app registration, "is this Expo Go?", and the native-module system all four Muse modules are written against | `index.ts`, `src/playback/PlaybackController.ts`, `M/*.ts` |
| `react` (19.3.0), `react-native` (0.88.1) | The screens | everywhere |
| `expo-audio` (~58.0.11, patched) | The player: playlist playback, background service, media session, lock screen and notification. Only `createAudioPlaylist` and `setAudioModeAsync` are imported | 1 file: `src/playback/PlaybackController.ts` |
| `expo-blur` (~58.0.6, patched) | The frosted-glass look (blur views over a blur target) | 3 files: `src/components/Glass.tsx`, `src/MuseApp.tsx`, `src/onboarding/previews.tsx` |
| `expo-media-library` (~58.0.14) | Asking for the music permission; deleting songs by Android address; saving the stats share picture to the gallery. Not used for scanning (Muse's own module does that, L1) | 4 files: `src/library/library.ts`, `src/MuseApp.tsx`, `src/onboarding/Onboarding.tsx`, `src/screens/pulse/ShareSheet.tsx` |
| `expo-file-system` (~58.0.16) | Reading and writing Muse's own files: saved covers, history, playlists, backup, profile, cache sizes, the widget's cover | 9 files (covers, history, appCache, library, playlists, backup, profile, AlbumArtwork, WidgetSync) |
| `expo-document-picker` (~58.0.5) | Choosing a profile picture from the Files app (any image file), as the other way next to the gallery picker | 2 files: `src/onboarding/Onboarding.tsx`, `src/screens/pulse/ProfileSheet.tsx` |
| `expo-image-picker` (~58.0.10) | Choosing a picture from the phone's gallery, with a square crop step (covers, profile picture); only `launchImageLibraryAsync` | 5 files |
| `expo-sharing` (~58.0.24) | Android's share sheet for the stats picture | 1 file: `src/screens/pulse/ShareSheet.tsx` |
| `react-native-view-shot` (6.1.1) | Turning a drawn view into a picture file (share picture, generated cover art) | 2 files: `src/components/MuseArtCapture.tsx`, `src/screens/pulse/ShareSheet.tsx` |
| `react-native-android-widget` (^0.26.0) | The four home-screen widgets: drawing, updates and taps while the app is closed | 3 files in `src/widgets/` (registered from `index.ts:17-22`) |
| `expo-haptics` (~58.0.8) | Small vibrations on taps | 1 file: `src/utils/haptics.ts` |
| `expo-navigation-bar` (~58.0.4) | The navigation bar's look at build time (`app.json`) and at run time | 1 file: `src/MuseApp.tsx` |
| `expo-status-bar` (~58.0.5) | The status bar's light/dark icons | 1 file: `src/MuseApp.tsx` |
| `expo-splash-screen` (~58.0.15) | The start screen (A5): hold it, fade it, hide it | 2 files: `index.ts`, `src/MuseApp.tsx` |
| `expo-system-ui` (~58.0.7) | Not imported. Installed so Android follows `userInterfaceStyle: "automatic"` from `app.json` (Expo applies that setting through this package) | not imported |
| `expo-font` (~58.0.12) | Loading the fonts of the player skins | 1 file: `src/player/skins/fonts.ts` |
| `expo-asset` (~58.0.21) | The bundled demo songs (development only) | 1 file: `src/library/demoTracks.ts` |
| `expo-gl` (~58.0.4) | The 3D drawing surface of the welcome scene | 1 file: `src/onboarding/WelcomeScene.tsx` |
| `three` (^0.160.0) | The 3D library drawing the welcome scene | 1 file: `src/onboarding/WelcomeScene.tsx` |
| `expo-build-properties` (~58.0.12) | Build settings only (section 4.11); a plugin in `app.json` | not imported |
| `@expo/vector-icons` (^15.0.2) | Icons (imported per icon set to keep the APK small, README.md:299-300) | 29 files |
| `@react-native-async-storage/async-storage` (2.2.0) | Saved settings and state (key/value) | 24 files |
| `@shopify/flash-list` (2.3.2) | Long, fast lists (library, queue, add-songs, More) | 4 files |
| `react-native-gesture-handler` (~3.3.0, patched) | Swipes, drags and presses | 32 files |
| `react-native-reanimated` (4.7.1, patched) | Animations | 70 files |
| `react-native-worklets` (0.13.0) | Running animation code on the UI thread (needed by Reanimated) | 30 files |
| `react-native-safe-area-context` (~5.11.1) | Keeping content clear of the status bar, notch and navigation bar | 13 files |
| `react-native-svg` (15.16.0) | Vector drawing: charts, rings, icons, the tab bar | 14 files |
| `react-dom` (19.3.0), `react-native-web` (^0.21.4), `@expo/metro-runtime` (~58.0.19) | Running the app in a browser during development (`npm start` = `expo start --web`) | not imported |

Native libraries that come in without being listed in `package.json`: Media3 1.9.1 (through expo-audio), Fresco 3.7.0 (React Native's image loader, which Muse's Kotlin calls directly), TagLib 1.0.6 (Muse's module, cover writing), BlurView 3.1.0 (through expo-blur), AndroidX WorkManager 2.12.0 and AndroidSVG 1.4 (through the widget library), the image cropper (through expo-image-picker). Sources: node_modules/expo-audio/android/build.gradle:30-37; M/android/build.gradle:11-20; node_modules/react-native-android-widget/android/build.gradle:113-115; THIRD_PARTY_NOTICES.md:5-55.

Development-only: `patch-package` (applies the patches below at install), `typescript`, `eslint`, `eslint-config-expo`, type packages (package.json:56-63).

### 5.2 Patches

Five patches are applied to libraries in `node_modules` after every install (package.json:69). Each is tied to an exact library version.

**1. `patches/expo-audio+58.0.11.patch`** (494 lines; 5 files changed, 1 file added)
- What it changes:
  - `AudioPlaylist.kt` (lines 1-21): the player is built with Muse's renderers, Muse's file readers, Muse's buffer settings and "dynamic scheduling".
  - `BaseAudioPlayer.kt` (22-40): the once-a-second position report runs only while playing.
  - `MuseHooks.kt`, new (41-161): the single meeting point between the library and Muse's module. It finds Muse's playback entry point by its name at run time (so the library needs no build dependency on Muse), and holds the notification's channel name "Playback", its small icon, the `muse://player` tap link, and the ♥ and shuffle buttons with their labels.
  - `AudioControlsService.kt` (162-424): ♥ and shuffle in the notification; notification updates while Muse is on screen are bundled into one after 700 ms; the notification channel is always (re)created at low importance; a notification swiped away while paused stays away; the cover handed to the notification is shrunk to at most 720 px; a playing song keeps playing when Muse is swiped out of the recent apps; a pause while a song is still loading is told to Android.
  - `AudioMediaSessionCallback.kt` (425-461): Media3's own notification controller is no longer given the "read the playlist" command; ♥ and shuffle are accepted as session commands.
  - `MetadataInjectingPlayer.kt` (462-494): seek jumps and speed changes are passed on to the media session.
- Which Muse problems it solves: without it Muse's own decoders, Hi-Res/bit-perfect/DoP output and buffer sizes cannot reach the player at all (F1–F6, S1–S9); a paused app kept waking once a second; the notification had no ♥ or shuffle, showed a generic icon and opened the app's last screen instead of the player; a skip posted about ten notifications in half a second and made the cover slide stutter; a 1440 px cover cost 8 MB in the notification; music stopped when Muse was swiped away from recents; the lock screen showed an endless loading spinner after "pause while loading"; quick skips could close the app (a Media3 fault, androidx/media issue 3239); the lock screen's clock and speed were wrong after a seek or a speed change.

**2. `patches/expo-blur+58.0.6.patch`** (741 lines; 2 files changed, 2 files added)
- What it changes: adds `CroppedBlurView` and `CroppedRenderNodeBlurController` (a changed copy of BlurView 3.1.0's controller, Apache 2.0) and makes Expo's blur view use them. On Android 12+ only the strip of the screen behind the glass (full width, plus a margin wider than the blur reaches, on a 64-pixel grid) is captured and blurred instead of the whole screen; glass pieces over the same background with the same blur share one strip; rounded corners are cut by the blur itself with a mask made once per size, so no clipping runs every frame; a see-through or disabled glass asks for nothing; the glass's position is measured in the background's own units so a shrinking parent (the app receding behind a sheet) does not shift or re-record it. Older Android keeps the library's software path. The script file `build/BlurView.js` stops adding `overflow: hidden` on Android.
- Which Muse problem it solves: the frosted-glass bars and docks redrew and blurred the whole screen every frame, once per glass piece, which cost frames while scrolling and animating.
- Limits in numbers: grid 64 px; margin = blur radius × scale × 2 + 4 px; a strip is re-recorded when it no longer covers its views or is more than 3 grid steps (192 px) too tall; "see-through" means opacity 0.001 or less anywhere up the view tree; noise at 15% (alpha 38).
- Source: patches/expo-blur+58.0.6.patch:1-741 (grid 151; margin 378; too tall 212; see-through 396-405; noise 485)

**3. `patches/react-native+0.88.1.patch`** (21 lines; 1 file)
- What it changes: in React Native's press handling (`Pressability.js`), a finger that is still within 20 units of where it landed always counts as "on the button", whatever the button's stored position says.
- Which Muse problem it solves: Reanimated moves views without telling React's layout for up to 1.5 s, so a tap whose finger slipped slightly was judged to have left the button and was lost (missed taps on buttons that had just animated).
- Guard: `scripts/check-press.mjs` runs at every install and fails if the patched behaviour is gone (package.json:69).
- Source: patches/react-native+0.88.1.patch:9-18

**4. `patches/react-native-gesture-handler+3.3.0.patch`** (35 lines; 1 file)
- What it changes: when a finger lands, the gesture library (a) asks only views actually under the finger for their touch target, and (b) no longer walks the whole view tree a second time.
- Which Muse problem it solves: every text on screen measured itself to find the letter at the finger's x position; this was most of the cost of a finger landing on a song list.
- Source: patches/react-native-gesture-handler+3.3.0.patch:9-33

**5. `patches/react-native-reanimated+4.7.1.patch`** (55 lines; 2 files)
- What it changes: when deciding whether an animated style changed, a `transform` is compared by its values instead of by identity (new helper `sameStyle`).
- Which Muse problem it solves: a `transform` is a new list on every run, so a view that had just appeared and was standing still counted as moving; its style was re-sent with every screen update for over a second and then drawn once more.
- Source: patches/react-native-reanimated+4.7.1.patch:18-22, 30-51

None of the five patches changes what the app can do for the person except patch 1 (♥ and shuffle in the notification, tap opens the player, music survives a swipe from recents, Muse's formats and output). Patches 2–5 are speed and touch fixes for React Native libraries.

## 6. Looks unfinished, unused or wrong

### 6.1 Reads like a bug, a race or a crash risk

1. **Endless loop for a picked-folder song without a cover.** For a "doc-" id, the list-cover function and the Android-cover function call each other: `readArtworkFile` hands a non-numeric id to `readBestThumb` (K/MuseAudioMetadataModule.kt:730), and `readBestThumb` hands a song with no readable picture back to `readArtworkFile` (K/MuseAudioMetadataModule.kt:833-834). Nothing breaks the cycle, and every round opens the file and reads its tags again. It ends only in a stack overflow. Every APE, WavPack or DSD file without an embedded cover hits this each time its cover (or cover colour) is asked for.
2. **The first cover of a session can wait behind heavy work.** Every cover read joins the start-up thread (K/MuseAudioMetadataModule.kt:769), which does not only trim the cover cache: it also deletes old update downloads, lists up to 8000 waveform files, and finishes an interrupted cover write, which copies a whole song file (K/MuseAudioMetadataModule.kt:181-187). Covers stay blank until all of it is done.
3. **`clearImageMemory` always reports "false".** The native function returns nothing (K/MuseAudioMetadataModule.kt:239-254) while the wrapper promises a true/false (M/index.ts:287-293). No caller uses the result today.
4. **Deleting picked-folder files has no native confirmation.** With only "doc-" songs selected they are deleted at once and for good (K/MuseFilesModule.kt:97-100), though the comment above says "only once that prompt says yes". Any confirmation must come from the app's own dialog.
5. **Songs cannot be deleted on Android 10 and older** (K/MuseFilesModule.kt:101): the call just answers "no".
6. **The update download's cancel flag is one shared switch** (K/UpdateInstaller.kt:26-30, 39). A cancel that arrives before the download thread starts is lost (the download resets the flag), and two downloads started together would share the flag and delete each other's files (K/UpdateInstaller.kt:46).
7. **The "installed" update status is rarely seen**: on success Android replaces Muse and closes it (K/UpdateInstaller.kt:121-124), usually before the message reaches the screen.
8. **The equalizer is built for exactly two channels** (K/MuseAudioEffectsModule.kt:231-239). Mono and surround songs go through an effect configured for stereo.
9. **A waveform asked for both "ahead" and "not ahead" is measured twice at the same time** (the wait-list key includes the flag, K/Waveform.kt:99) and both write the same temporary file (K/Waveform.kt:478-485). The result is still correct; work is doubled.
10. **Waveform trimming keeps the newest-measured, not the most recently used** (K/Waveform.kt:91-95): reading a saved waveform does not refresh its date.
11. **Lyrics reader is narrower than the picture reader**: it does not undo ID3 "unsynchronisation", ignores per-frame flags, and does not handle a FLAC file with an ID3 tag in front (K/MuseAudioMetadataModule.kt:1281-1327) although the picture and bit-depth readers do (K/FilePictures.kt:54-58, 82-85; K/BitDepth.kt:14).
12. **Cover write: finishing after a crash for picked-folder files** writes an empty path into its note (K/CoverWriter.kt:49) and later asks Android to re-index the path "" and sets the date of file "" (K/CoverWriter.kt:103-105, 133). Harmless but wrong.
13. **Old sized copies are never removed on their own**: lock-screen and widget copies are named by the source's change time (K/MuseAudioMetadataModule.kt:924-928), so each replaced picture leaves its old copy until the 300 MB trim.
14. **Two list covers per song**: `track-<id>.jpg` (Android's pick) and `best-<id>.jpg` (Muse's pick), each with a row copy, can both exist for the same song (K/MuseAudioMetadataModule.kt:733, 829).
15. **With All files access on, picked folders are ignored** (K/LibraryFiles.kt:262-265). A picked folder that is not on the phone's own storage volumes (a USB drive or a cloud provider's folder) then disappears from the library.

16. **A stale output plan can outlive its reason.** The output stage keeps a plan per output format (K/playback/MuseOutput.kt:150-153) and only ever adds or replaces one (K/playback/MuseOutput.kt:204); it never removes a plan when the new answer is "no plan". If the player later asks for the same output format again, the old plan is used (K/playback/MuseOutput.kt:209-222). Reading the code, this looks possible: after bit-perfect is switched off or the DAC is unplugged, songs of a format that played bit-perfect before still go through the bit-perfect converter (volume pinned to 1, sent to the old device); and after a DoP song was blocked, an ordinary song with the same output format (for example 176.4 kHz float) would get the "silence" plan and play silent. Up to 8 plans are kept until the app restarts.
17. **APE files that start with "MACF" get no tags.** The player and the waveform accept "MAC " and "MACF" (K/playback/ApeExtractor.kt:48; K/formats/ApeFile.kt:164-165; K/Waveform.kt:145) but the tag reader checks only "MAC " (K/formats/Tags.kt:83). Such a file plays but shows no title, artist, length or format name (only an old ID3v1 tag would be read).
18. **Covers probably cannot be written into AIFF files.** The tag library's note lists AIFF (M/android/build.gradle:16), but the safety check takes the sound apart with Android's own reader (K/CoverWriter.kt:153-184), which by the module's own note cannot open AIFF (K/MuseAudioMetadataModule.kt:1136). The write then stops with "Muse cannot check this kind of file."
19. **Several genres in one ID3 tag come joined by an invisible zero byte** (K/formats/Tags.kt:269, 402-410), not by ", " like the other fields.
20. **Speaker layouts of Muse's own formats are read but never used.** WavPack, DSD and ALAC headers give a speaker mask (K/formats/Pcm.kt:16-17; K/formats/WavPackFile.kt:223; K/formats/Dsd.kt:78, 128), but the reader hands the player only a channel count (K/playback/PcmOut.kt:59-67). Only ALAC channels are re-ordered (K/playback/AlacRenderer.kt:71-72, 122-130). A multichannel WavPack, APE, AIFF or DSD file with an unusual layout may play with channels in the wrong speakers.
21. **Android's track number can carry the disc number.** The native side passes Android's "track" value through unchanged (K/MuseAudioMetadataModule.kt:668-670); Android can store disc and track together in it (disc × 1000 + track). Muse's own tag reader reads no disc number at all (K/formats/Tags.kt:16-30). Worth checking how the script side treats values above 1000.
22. **Hi-Res, bit-perfect and DoP are decided when the player or the song is opened.** Hi-Res is read once when the player is built (K/playback/MusePlayback.kt:63-64); DoP is decided when a DSD file is opened (K/playback/DsdExtractor.kt:86-96). Changing a switch mid-song changes nothing for the current song; a DoP song whose DAC went away plays silence until it is reopened.
23. **Nothing native keeps the equalizer away from bit-perfect.** The output's notes say volume, EQ and fades must not touch the samples (K/playback/MuseOutput.kt:29-31), but applying the equalizer does not look at bit-perfect (K/MuseAudioEffectsModule.kt:173-191). It depends on the script side never applying both.
24. **An unusual DSD rate fails with the wrong kind of error.** The converter rejects it with a plain argument error (K/formats/Dsd.kt:172) outside the reader's "bad file" handling (K/playback/DsdExtractor.kt:79-93). The song still just fails; only the error text differs.
25. **Tag walkers keep looping after the end of a WAV or AIFF file.** Inside a 4096-round loop, "stop" only skips one round (K/formats/Tags.kt:114-131, 165-176), so up to 4096 failed reads follow the last chunk. Harmless, but it runs for every WAV and AIFF file on each scan that is not cached.
26. **WavPack seeking allocates 1 MB per step** (K/playback/WavPackExtractor.kt:91, 102, 191), up to 24 times per seek, and again whenever a tag at the file's end is skipped.
27. **Shortcuts the code itself admits**: WavPack length is looked for only in the file's last 1 MB (K/formats/WavPackFile.kt:267-271); a screen that never rests never gets the picture pre-load (K/MuseViewsModule.kt:205).

28. **If the shrinker ever removes or renames Muse's playback entry point, nothing fails loudly.** The patched player looks it up by name and, when it is not found, quietly builds the stock player (patches/expo-audio+58.0.11.patch:65-79). The only protection is one keep rule in `app.json` (app.json:59). Without it a release build would lose APE, WavPack, DSD, AIFF, Muse's ALAC, Hi-Res, bit-perfect and offload control, with no error anywhere; test builds would still work. The same goes for the notification icon, found by name (patches/expo-audio+58.0.11.patch:99-102) and kept by `muse_keep.xml`; if lost, the notification falls back to Media3's play icon.
29. **Nothing takes a wake lock for playback.** A search of expo-audio's Android code and of Muse's patch finds no wake lock and no `setWakeMode` call; playback in the background relies on the foreground service alone. README says "Keep the phone awake: stop the music from cutting out while it plays" (README.md:144), but that permission appears to arrive with the widget library's background-work dependency (node_modules/react-native-android-widget/android/build.gradle:114), not with the player. Worth a deliberate decision in the new app.
30. **Saving the stats share picture on Android 7–9 may always be refused.** The save asks for a write permission (`src/screens/pulse/ShareSheet.tsx:106-112`), while `WRITE_EXTERNAL_STORAGE` is removed from the manifest (app.json:148). Android 10+ needs no permission to add a picture. Not checked on a phone.
31. **A headset or car button cannot start Muse when it is not running.** No media-button receiver is declared (node_modules/expo-audio/plugin/build/withAudio.js:56-99; app.json has none). Buttons work only while the playback service is alive.
32. **The gesture patch removes a whole second pass over the view tree** (patches/react-native-gesture-handler+3.3.0.patch:27-33) on the claim that it repeats the first. If a later library version relies on that second pass, some gesture would silently stop being found. Only a React Native concern.
33. **The press patch accepts any lift within 20 units of the landing point** (patches/react-native+0.88.1.patch:9-18), also when the button really has moved away under the finger. Only a React Native concern.
34. **expo-audio is pinned one patch version behind what Expo SDK 58 recommends** (package.json:15-19, 28; node_modules/expo/bundledNativeModules.json:25), because the patch only applies to 58.0.11.
35. **Widget pictures are served by an exported provider** (4.8): any app on the phone that knows an address can read a picture the widget library prepared (covers). It is the widget library's design; a native app can hand pictures to the launcher without it.
36. **The streaming parts of Media3 (DASH, HLS, SmoothStreaming, OkHttp) ship although Muse plays only local files** (node_modules/expo-audio/android/build.gradle:32-37). Shrinking removes most of the unused code; in a native app they need not be included at all.

### 6.2 Unused or left over
- `sourceBits` is computed and never used in the output stage (K/playback/MuseOutput.kt:166).
- The output state carries a `float` field (K/playback/MuseOutput.kt:171) that the TypeScript type does not list (M/files.ts:25-34).

- `Waveform.samplesIn` is never called (K/Waveform.kt:450-451).
- An orphan comment about "Android's back swipe (Android 14+)" with no code under it (M/files.ts:60): the feature it described is gone.
- A doubled doc comment on the cover colour type (M/index.ts:46-51).
- Comments say cover writing, the edit prompt and row copies are "missing from builds made before 2.2" (M/index.ts:67; M/files.ts:43; K/MuseAudioMetadataModule.kt:803) while `app.json` says 2.1.1: the source tree already holds work meant for the next version (writing covers into files).
- The comment `Plain tries: no <queries> needed` (K/MuseAudioEffectsModule.kt:129) is out of date: the Dolby lookup does need the manifest's package list (M/android/src/main/AndroidManifest.xml:3-8).

### 6.3 Exists only because of React Native / Expo / expo-audio (a native app will not need it)

- Every wrapper's "is the module there?" and "is this function there?" guard (M/index.ts, M/files.ts, M/effects.ts, M/views.tsx): for Expo Go and for older Muse builds running newer script.
- A separate background lane for lyrics, details and saved waveforms (K/MuseAudioMetadataModule.kt:96-100): Expo runs all async native calls on one shared thread, where the player's reads waited behind list covers.
- `getLockScreenCover` (K/MuseAudioMetadataModule.kt:499-504) and the need for file:// covers at all (K/MuseAudioMetadataModule.kt:724-728): expo-audio loads lock-screen art through a plain URL loader that cannot open content addresses and decodes it at full size.
- `getWidgetCover` (K/MuseAudioMetadataModule.kt:506-511): the widget library receives the cover as a data URI and decodes it at full size.
- `clearImageMemory` and `letPicturesGo` (K/MuseAudioMetadataModule.kt:236-254; K/MuseViewsModule.kt:278-296): React Native's image loader (Fresco) keeps decoded covers until the app closes, and React Native skips Android's "you are hidden" memory warning.
- `isSystemDark` (K/MuseAudioMetadataModule.kt:215-220): React Native hears of a dark-mode change only while its screen is open.
- `closeApp` after a restore (K/MuseAudioMetadataModule.kt:208-213): values held in the script's memory would be written back over the restored ones.
- The whole hide-view (K/MuseViewsModule.kt): it works around React Native keeping every tab page and the closed player mounted and drawn; it knows React Native's scroll view and image view classes and reaches into the SVG library's view by name (K/MuseViewsModule.kt:14-15, 236-250, 338).
- Playback error recovery living in the equalizer module (K/MuseAudioEffectsModule.kt:65-107): expo-audio prepares the player only once, so after any failed song the player would stay dead until restart. See 1.2.
- `attach` receiving the expo-audio player as a shared reference (K/MuseAudioEffectsModule.kt:112-120): the only way for Muse's code to reach the player object.
- The made-up cover address `content://muse.covers/<id>` (K/LibraryFiles.kt:246-247) and the `-s.jpg` naming rule shared with a TypeScript component (K/MuseAudioMetadataModule.kt:787-788): conventions between script and native side.
- Song identity kept identical to expo-media-library's (K/MuseAudioMetadataModule.kt:514-520, 546): so data saved by early versions stays valid. A native app must keep the same ids (Android row number, "doc-" hash) or migrate saved history, playlists and queues.

- The whole expo-audio patch as a patch (section 5.2): the name lookup in `MuseHooks`, the keep rule that protects it, building two libraries from source, and pinning expo-audio's version exist only because the player belongs to a library. The behaviours themselves (S1–S15) must be kept; a native app sets them directly on its own player and service.
- Inside that patch, three items repair expo-audio's own code and have no native counterpart: the once-a-second ticker that ran while paused, the missing forwarding of seek jumps and speed changes to the media session, and the "pause while loading" state never reaching Android. One item repairs Media3 itself and may still matter natively: the notification controller's crash on quick skips (androidx/media issue 3239, patches/expo-audio+58.0.11.patch:433-447). The 700 ms bundling of notification posts exists because expo-audio posts about ten per song change (patches/expo-audio+58.0.11.patch:182-190, 300-304, 420-421).
- The expo-blur patch (section 5.2): a native app that wants the same frosted glass needs its own answer for blurring only the strip behind each glass piece on Android 12+ and for the software path below it; the numbers are in 5.2.
- The React Native press patch with its install-time check, the gesture-handler patch and the Reanimated patch (section 5.2): they repair those libraries and have nothing to carry over.
- Script-side build settings (section 4.12): inline requires, React Compiler, the Reanimated flag, Hermes and New Architecture switches, the web-only packages.
- `requestLegacyExternalStorage`, the headless app loader meta-data, the three Expo file providers, the disabled Google "module dependencies" service and the crop activities (section 4): they come with Expo libraries. A native app needs a file provider only where it really hands a file to another app (sharing the stats picture).
- GIF/WebP switches, the commons-codec exclusion and the `expo.modules.gl` keep rule (section 4.11): they trim or protect React Native and Expo libraries.
- The widget library's collection service, exported picture provider and WorkManager dependency (section 4.6–4.8): the four widgets (A8) must be kept; how they are built is the library's.

## 7. Which Kotlin files depend on Expo or React Native

The module has 32 Kotlin files, 9,197 lines. "Expo/RN" means the file imports the Expo Modules system (`expo.modules.kotlin…`) or React Native (`com.facebook.react…`, Fresco). The package name `expo.modules.musemetadata` is only a name and does not count. Checked by listing every file's imports.

**Summary:** 5 files depend on Expo or React Native (2,957 lines, about a third). 27 files do not (6,240 lines): 15 of them use nothing but plain Kotlin/Java and run on a desktop computer, 8 need Media3, 4 need only the Android SDK (one of those also TagLib).

### 7.1 Depend on Expo or React Native: must be rewritten or re-wrapped

| File | Lines | Expo/RN | What ties it | What is inside that is not tied |
| --- | --- | --- | --- | --- |
| `K/MuseAudioMetadataModule.kt` | 1507 | yes | Expo module definition, `Promise`; calls Fresco by full name (line 246) | Almost all of it: cover reading and caching, colours, lyrics, details, volume, receivers, icon switch, crash recorder, refresh rate. Nearly all of it sits inside the one module class (lines 83-1455) and uses the module's Android context; the functions must be lifted out |
| `K/MuseFilesModule.kt` | 254 | yes | Expo module definition, `Promise`, `Queues`, activity-result plumbing | Thin: it forwards to `LibraryFiles`, `CoverWriter`, `UpdateInstaller`, `MuseOutput`, `MusePlayback`. The delete / write-request / folder-picker flows live here |
| `K/MuseAudioEffectsModule.kt` | 297 | yes | Expo module definition, `Record`/`Field` for the settings, `SharedRef` to reach expo-audio's player; also Media3 | The equalizer builder (`DynamicsProcessing` / `Equalizer`), the Dolby lookup and the playback error recovery are plain Android/Media3 code inside it |
| `K/MuseViewsModule.kt` | 361 | yes | `ExpoView`, React Native's image and scroll view classes, the SVG library's view by name | Nothing to carry over: it exists for React Native's view tree (section 6.3) |
| `K/Waveform.kt` | 538 | yes (one import) | Only `expo.modules.kotlin.Promise`, used to answer the caller | Everything else (measuring, cache, share of the processor) is Android `MediaExtractor`/`MediaCodec` plus Muse's `formats/`; replacing the `Promise` parameter with a callback frees the file |

### 7.2 No Expo, no React Native, no Android: can move as they are

Plain Kotlin/Java only. The 12 files in `formats/` were checked bit for bit against ffmpeg on a desktop computer (scripts/native-tests/README.md:1-15); the 7 test harnesses in `scripts/native-tests/` can move with them.

| File | Lines | Expo/RN | Contents |
| --- | --- | --- | --- |
| `K/formats/Aiff.kt` | 149 | no | AIFF / AIFF-C header reader |
| `K/formats/AlacDecoder.kt` | 420 | no | ALAC decoder |
| `K/formats/ApeDecoder.kt` | 442 | no | APE frame decoder and range decoder (uses Java threads for the insane level) |
| `K/formats/ApeFile.kt` | 197 | no | APE header and seek table |
| `K/formats/ApePredictor.kt` | 405 | no | APE predictors and filters |
| `K/formats/Dsd.kt` | 293 | no | DSF/DFF headers, DSD→PCM converter, DoP packer |
| `K/formats/FormatBytes.kt` | 22 | no | Byte-order helpers |
| `K/formats/Pcm.kt` | 32 | no | Shared types: stream description, "bad file" error, random-access reader interface |
| `K/formats/PcmConverter.kt` | 91 | no | Exact sample conversion for bit-perfect output, DoP guard |
| `K/formats/Tags.kt` | 424 | no | Tag reader: ID3v2/v1, APEv2, RIFF INFO, AIFF chunks |
| `K/formats/WavPackDecoder.kt` | 946 | no | WavPack decoder |
| `K/formats/WavPackFile.kt` | 285 | no | WavPack block headers and length |
| `K/ArtworkCacheTrim.kt` | 47 | no | Trims the saved-covers folder (plain file calls) |
| `K/BitDepth.kt` | 52 | no | Bit depth from a FLAC / WAV header |
| `K/TagBytes.kt` | 79 | no | Bounded byte reading for tags |

### 7.3 No Expo, no React Native; need Media3: can move as they are into a Media3 player

| File | Lines | Expo/RN | Contents |
| --- | --- | --- | --- |
| `K/playback/MusePlayback.kt` | 101 | no | Entry point: renderers factory, extractors factory, notification ♥/shuffle state. Its static methods are today called by name from the patched library |
| `K/playback/MuseOutput.kt` | 354 | no | Output stage: Hi-Res, bit-perfect, DoP, offload decisions and state |
| `K/playback/PcmOut.kt` | 181 | no | Shared "decoded sound out" helper for Muse's readers |
| `K/playback/AiffExtractor.kt` | 83 | no | AIFF reader for the player |
| `K/playback/ApeExtractor.kt` | 126 | no | APE reader for the player |
| `K/playback/DsdExtractor.kt` | 137 | no | DSD reader for the player |
| `K/playback/WavPackExtractor.kt` | 194 | no | WavPack reader for the player |
| `K/playback/AlacRenderer.kt` | 132 | no | ALAC decoder plugged into the player |

They are written against Media3 1.9.1 and use APIs Media3 marks as unstable; a different Media3 version may need small changes.

### 7.4 No Expo, no React Native; need the Android SDK: can move as they are

| File | Lines | Expo/RN | Contents |
| --- | --- | --- | --- |
| `K/LibraryFiles.kt` | 340 | no | MediaStore scan, picked folders, All files scan, song ids |
| `K/FilePictures.kt` | 357 | no | Pictures inside song files |
| `K/CoverWriter.kt` | 185 | no | Writing a cover into a file, with the safety check (also needs TagLib 1.0.6) |
| `K/UpdateInstaller.kt` | 166 | no | Update download, fingerprint check, install session |

One shape they share with the Expo side: several return their results as maps with the exact key names the TypeScript side expects (for example `K/LibraryFiles.kt:229-250`). The code moves as it is; a Kotlin app would likely want typed results instead.

## 8. Coverage

Every file in the area, with its length and whether it was read from first line to last.

| File | Lines | Read in full |
| --- | --- | --- |
| `K/ArtworkCacheTrim.kt` | 47 | yes |
| `K/BitDepth.kt` | 52 | yes |
| `K/CoverWriter.kt` | 185 | yes |
| `K/FilePictures.kt` | 357 | yes |
| `K/LibraryFiles.kt` | 340 | yes |
| `K/MuseAudioEffectsModule.kt` | 297 | yes |
| `K/MuseAudioMetadataModule.kt` | 1507 | yes |
| `K/MuseFilesModule.kt` | 254 | yes |
| `K/MuseViewsModule.kt` | 361 | yes |
| `K/TagBytes.kt` | 79 | yes |
| `K/UpdateInstaller.kt` | 166 | yes |
| `K/Waveform.kt` | 538 | yes |
| `K/formats/Aiff.kt` | 149 | yes |
| `K/formats/AlacDecoder.kt` | 420 | yes |
| `K/formats/ApeDecoder.kt` | 442 | yes |
| `K/formats/ApeFile.kt` | 197 | yes |
| `K/formats/ApePredictor.kt` | 405 | yes |
| `K/formats/Dsd.kt` | 293 | yes |
| `K/formats/FormatBytes.kt` | 22 | yes |
| `K/formats/Pcm.kt` | 32 | yes |
| `K/formats/PcmConverter.kt` | 91 | yes |
| `K/formats/Tags.kt` | 424 | yes |
| `K/formats/WavPackDecoder.kt` | 946 | yes |
| `K/formats/WavPackFile.kt` | 285 | yes |
| `K/playback/AiffExtractor.kt` | 83 | yes |
| `K/playback/AlacRenderer.kt` | 132 | yes |
| `K/playback/ApeExtractor.kt` | 126 | yes |
| `K/playback/DsdExtractor.kt` | 137 | yes |
| `K/playback/MuseOutput.kt` | 354 | yes |
| `K/playback/MusePlayback.kt` | 101 | yes |
| `K/playback/PcmOut.kt` | 181 | yes |
| `K/playback/WavPackExtractor.kt` | 194 | yes |
| `M/android/build.gradle` | 20 | yes |
| `M/android/src/main/AndroidManifest.xml` | 9 | yes |
| `M/android/src/main/res/drawable/muse_notification_icon.xml` | 11 | yes |
| `M/android/src/main/res/raw/muse_keep.xml` | 4 | yes |
| `M/index.ts` | 413 | yes |
| `M/files.ts` | 204 | yes |
| `M/effects.ts` | 40 | yes |
| `M/views.tsx` | 28 | yes |
| `M/expo-module.config.json` | 13 | yes |
| `M/package.json` | 6 | yes |
| `app.json` | 181 | yes |
| `eas.json` | 15 | yes |
| `package.json` | 77 | yes |
| `metro.config.js` | 14 | yes |
| `plugins/app-icons.json` | 8 | yes |
| `plugins/withAppIcons.js` | 131 | yes |
| `plugins/withProfileable.js` | 18 | yes |
| `plugins/withoutGifWebp.js` | 17 | yes |
| `patches/expo-audio+58.0.11.patch` | 494 | yes |
| `patches/expo-blur+58.0.6.patch` | 741 | yes |
| `patches/react-native+0.88.1.patch` | 21 | yes |
| `patches/react-native-gesture-handler+3.3.0.patch` | 35 | yes |
| `patches/react-native-reanimated+4.7.1.patch` | 55 | yes |

Totals: 55 files, 11,752 lines, all read in full. The module holds 32 Kotlin files (9,197 lines); the repo's other 7 Kotlin files are the test harnesses in `scripts/native-tests/`, outside this area.

Outside the area, used as supporting evidence only:

| File | Lines | Read |
| --- | --- | --- |
| `index.ts` (app entry) | 22 | in full |
| `.easignore` | 98 | in full |
| `SECURITY.md` | 64 | in full |
| `README.md` | 319 | in part (permissions table, build and size notes, headings) |
| `THIRD_PARTY_NOTICES.md` | 265 | headings only |
| `PRODUCT.md` | 50 | not read |
| `scripts/native-tests/README.md` | 15+ | first 15 lines; the 7 Kotlin harnesses and `run.sh` not read |
| `scripts/check-press.mjs` | — | first 40 lines |
| `src/**` | — | searched only (who calls which native function, which package is imported where); a few lines read around `muse://player` and the share sheet's save |
| Library files under `node_modules/` | — | each library's Android manifest, the plugins of expo-audio, expo-media-library, expo-image-picker, expo-navigation-bar (in part) and react-native-android-widget, expo-audio's `build.gradle`, React Native's version catalogue, the manifest and Gradle properties inside Expo's project template |

Not opened, as instructed: `credentials.json` and everything under `credentials/`.

Not available: the generated `android/` project and its merged manifest (no build was run). Section 4 is derived from the sources above; entries marked "expected" are the ones that could not be confirmed.

Stray files under `M/android/.gradle/` (12 Gradle cache files) are build leftovers, not source, and were not read.

