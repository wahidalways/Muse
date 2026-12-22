import { useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { AlbumArtwork } from '../../../components/AlbumArtwork';
import { FavoriteButton } from '../../../components/FavoriteButton';
import { HoldToView } from '../../../components/HoldToView';
import { ControlIcon } from '../../../components/icons';
import { MarqueeText } from '../../../components/MarqueeText';
import { Pressable } from '../../../components/Pressable';
import { useTrackSpeed } from '../../../library/trackSpeeds';
import { usePreferences, useSeekBar, useVolumeBar } from '../../../settings/preferences';
import { formatSleepTimer } from '../../../utils/format';
import { hapticSelection } from '../../../utils/haptics';
import { ProgressSlider } from '../../progress';
import { SongStage } from '../../SongStage';
import { useSecondsLeft } from '../../useSecondsLeft';
import { LensSeek } from '../lens/LensSeek';
import { lensColors } from '../lens/look';
import { PaneLookProvider } from '../PaneLook';
import type { PlayerBodyProps } from '../types';
import { ART_RADIUS, DECK_GAP, useKit, type Kit } from './kit';
import { Clock, Glyph, InstrumentVolume, Key, Lamp, PlayGlyph, ProgressLine } from './parts';
import { VOLUME_ROOM, VolumeSlider, canShowVolumeSlider } from '../../VolumeSlider';
import { Readout } from './Readout';
import { Scale } from './Scale';

const THUMB = 56;
/** FullPlayer's side padding: the body is this much narrower than the window on each side. */
const SHEET_PADDING = 24;

/**
 * The full player as a precision audio component: the cover beside a
 * smoked-glass readout column, the title, a tape scale under a fixed lit
 * pointer, the transport keys in a recessed tray, and function keys along the
 * bottom that show their current value. The accent only ever means "lit".
 */
export function InstrumentBody({
  heroArtSize,
  track,
  isPlaying,
  isBuffering,
  shuffle,
  repeatMode,
  error,
  trackAfterSkip,
  audio,
  playCount,
  queueSource,
  queue,
  currentIndex,
  upNextCount,
  theme,
  accent,
  coverColor,
  showVolume,
  isOpen,
  reduceMotion,
  sleepTimerEndsAt,
  sleepAtTrackEnd,
  onClose,
  onOpenMenu,
  onOpenInfo,
  onOpenGroup,
  onTogglePlayback,
  onSkip,
  onToggleShuffle,
  onCycleRepeat,
  onSeek,
  onOpenSpeed,
  onOpenSleepTimer,
  onChooseMode,
  onViewCover,
  dismissGesture,
  swipe,
  heroArtRef,
  onHeroArtLayout,
  heroArtStyle,
  restStyle,
  onHeaderLayout,
  mode,
  hasLyrics,
  lyricsSynced,
  thumbRef,
  onThumbLayout,
  thumbStyle,
  pane,
}: PlayerBodyProps) {
  const kit = useKit(theme, accent);
  // Long titles fade into the panel at their edges; over the cover wash a flat panel colour would show as patches.
  const titleFade = coverColor ? undefined : kit.p.face;
  const { s, p } = kit;
  const seekBar = useSeekBar('instrument');
  const volumeBar = useVolumeBar('instrument');
  const { width } = useWindowDimensions();
  const size = heroArtSize;
  const isCover = mode === 'cover';
  // Details are read per song; keep the last ones until the new song's arrive, so the cells tick over instead of blinking out.
  const { showAudioDetails } = usePreferences();
  const [keptAudio, setKeptAudio] = useState(audio);
  if (audio !== null && audio !== keptAudio) {
    setKeptAudio(audio);
  }
  const details = showAudioDetails ? (audio ?? keptAudio) : null;
  const titleResting = !isOpen || !isPlaying || !isCover;
  const thumbRadius = (ART_RADIUS * THUMB) / size;

  return (
    <View style={s.fill}>
      <View style={s.fill}>
        <GestureDetector gesture={dismissGesture}>
          <View style={s.fill}>
            <View onLayout={onHeaderLayout} style={s.header}>
              <Pressable accessibilityRole="button" accessibilityLabel="Collapse full player" hitSlop={8} onPress={onClose} style={s.iconButton}>
                <ControlIcon name="chevron-down" size={22} color={p.ink} />
              </Pressable>
              <View accessible accessibilityLabel={queueSource ? `Playing from ${queueSource}` : 'Now playing'} style={s.from}>
                <Text maxFontSizeMultiplier={1.3} style={s.fromLegend}>
                  {queueSource ? 'Playing from' : 'Now playing'}
                </Text>
                {queueSource ? (
                  <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={s.fromSource}>
                    {queueSource}
                  </Text>
                ) : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Song and player options" hitSlop={8} onPress={onOpenMenu} style={s.iconButton}>
                <ControlIcon name="more" size={20} color={p.ink} />
              </Pressable>
            </View>

            <View
              pointerEvents={isCover ? 'box-none' : 'none'}
              importantForAccessibility={isCover ? 'auto' : 'no-hide-descendants'}
              style={[s.deck, { height: size }]}
            >
              <View ref={heroArtRef} onLayout={onHeroArtLayout} collapsable={false}>
                <Animated.View style={[s.cover, { width: size, height: size }, heroArtStyle]}>
                  {/* The cover's window: a song change slides the picture through it. */}
                  <View style={[s.coverWindow, { width: size, height: size }]}>
                    <GestureDetector gesture={swipe.gesture}>
                      <View collapsable={false}>
                        <SongStage motion={swipe.motion} songKey={track.id} look="window" span={size}>
                          <HoldToView size={size} radius={ART_RADIUS} inside label={`Cover of ${track.title}`} onOpen={onViewCover}>
                            <AlbumArtwork track={track} size={size} radius={ART_RADIUS} full />
                          </HoldToView>
                        </SongStage>
                      </View>
                    </GestureDetector>
                  </View>
                </Animated.View>
              </View>
              {/* With details and plays both off it stays, unlit, so the cover never moves. */}
              <Animated.View style={[s.fill, restStyle]}>
                <Readout
                  kit={kit}
                  audio={details}
                  playCount={playCount}
                  width={width - 2 * SHEET_PADDING - size - DECK_GAP}
                  animate={isOpen && !reduceMotion}
                  onOpenInfo={onOpenInfo}
                />
              </Animated.View>
            </View>

            <Animated.View
              pointerEvents={isCover ? 'box-none' : 'none'}
              importantForAccessibility={isCover ? 'auto' : 'no-hide-descendants'}
              style={[s.fill, restStyle]}
            >
              {/* The words hand off with the picture. */}
              <SongStage motion={swipe.motion} songKey={track.id} look="rise" style={s.titles}>
                <View style={s.titleLine}>
                  <View style={s.titleBox}>
                    <MarqueeText text={track.title} style={s.title} paused={titleResting} fadeColor={titleFade} passes={1} />
                  </View>
                  <View style={s.heart}>
                    <FavoriteButton trackId={track.id} title={track.title} size={22} />
                  </View>
                </View>
                <View style={s.byline}>
                  {error.length > 0 ? (
                    // Why it won't play, where the artist was (as in every skin): nothing moves, and Skip moves on.
                    <>
                      <Lamp kit={kit} style={s.lampFault} />
                      <Text accessibilityLiveRegion="polite" numberOfLines={1} style={s.bylineError}>
                        {error}
                      </Text>
                      {trackAfterSkip(1) && (
                        <Pressable accessibilityRole="button" accessibilityLabel="Skip to the next song" hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }} onPress={() => onSkip(1)} style={s.errorSkip}>
                          <Text style={s.errorSkipText}>Skip</Text>
                        </Pressable>
                      )}
                    </>
                  ) : (
                    <>
                      <Pressable
                        accessibilityRole={track.artist ? 'link' : 'text'}
                        disabled={!track.artist}
                        hitSlop={{ top: 8, bottom: 8 }}
                        onPress={() => onOpenGroup('artist')}
                        style={s.artistLink}
                      >
                        <Text numberOfLines={1} style={s.artist}>
                          {track.artist ?? 'Unknown artist'}
                        </Text>
                      </Pressable>
                      {track.album ? (
                        <>
                          <View style={s.bylineRule} />
                          <Pressable accessibilityRole="link" hitSlop={{ top: 8, bottom: 8 }} onPress={() => onOpenGroup('album')} style={s.albumLink}>
                            <Text numberOfLines={1} style={s.album}>
                              {track.album}
                            </Text>
                          </Pressable>
                        </>
                      ) : null}
                    </>
                  )}
                </View>
              </SongStage>
              <View style={s.spacer} />
              {/* Settings › Player › Seek bar: Straight is the tape scale; the others in the panel's colours. */}
              <View style={s.seekBox}>
                {seekBar === 'straight' ? (
                  <Scale
                    kit={kit}
                    fallbackDuration={track.duration}
                    isPlaying={isPlaying}
                    live={isOpen && isCover}
                    animate={isOpen && isCover && !reduceMotion}
                    fades={!coverColor}
                    onSeek={onSeek}
                  />
                ) : seekBar === 'wave' ? (
                  <ProgressSlider
                    fallbackDuration={track.duration}
                    onSeek={onSeek}
                    variant="full"
                    animate={isOpen && isCover}
                    look="wave"
                    tint={{ active: p.litFill, inactive: p.rule, time: p.muted }}
                    timeStyle={s.time}
                  />
                ) : (
                  <LensSeek
                    track={track}
                    c={{ ...lensColors(theme, p.lit, p.litFill), text: p.ink, waveOff: p.faint, muted: p.muted, lens: p.key }}
                    live={isOpen && isCover}
                    decorate={isOpen && isCover && !reduceMotion}
                    onSeek={onSeek}
                    timeStyle={s.time}
                    style={{ marginTop: 0 }}
                    sizeKey="instrument"
                  />
                )}
              </View>
              <View style={s.spacer} />
              <Transport
                kit={kit}
                isPlaying={isPlaying}
                isBuffering={isBuffering}
                shuffle={shuffle}
                repeatMode={repeatMode}
                onTogglePlayback={onTogglePlayback}
                onSkip={onSkip}
                onToggleShuffle={onToggleShuffle}
                onCycleRepeat={onCycleRepeat}
              />
              {/* Off, its room stays (FullPlayer sized the cover for it), so turning it on or off moves nothing. */}
              {showVolume ? (
                volumeBar === 'line' ? (
                  <VolumeSlider active={isOpen} look="line" tone={kit.volumeTone} />
                ) : (
                  <InstrumentVolume kit={kit} look={volumeBar} active={isOpen} />
                )
              ) : (
                canShowVolumeSlider() && <View style={{ height: VOLUME_ROOM }} />
              )}
              <View style={s.spacerEnd} />
            </Animated.View>
          </View>
        </GestureDetector>

        {(pane.shown || pane.kept) && (
          <Animated.View
            pointerEvents={isCover ? 'none' : 'box-none'}
            importantForAccessibility={isCover ? 'no-hide-descendants' : 'auto'}
            // The pane moves when the header is measured; the top row's cover moves with it.
            onLayout={onThumbLayout}
            style={[s.paneEdges, { top: pane.top }, pane.style]}
          >
            <View style={s.topRow}>
              <Animated.View ref={thumbRef} onLayout={onThumbLayout} collapsable={false} style={[s.thumb, { borderRadius: thumbRadius }, thumbStyle]}>
                <AlbumArtwork track={track} size={THUMB} radius={thumbRadius} />
              </Animated.View>
              <View style={s.topCopy}>
                <MarqueeText text={track.title} style={s.topTitle} paused={!isOpen || !isPlaying || isCover} fadeColor={titleFade} passes={1} />
                <Text numberOfLines={1} style={s.topArtist}>
                  {track.artist ?? 'Unknown artist'}
                </Text>
              </View>
              <Clock style={s.topTime} live={isOpen && !isCover} />
              <Key
                kit={kit}
                play
                style={s.topPlay}
                label={isPlaying ? 'Pause song' : 'Play song'}
                state={{ busy: isBuffering }}
                onPress={onTogglePlayback}
              >
                <PlayGlyph kit={kit} isPlaying={isPlaying} isBuffering={isBuffering} size={22} />
              </Key>
            </View>
            <ProgressLine kit={kit} fallbackDuration={track.duration} isPlaying={isPlaying} live={isOpen && !isCover} style={s.paneLine} />
            <Animated.View style={[s.paneBody, pane.bodyStyle]}>
              <PaneLookProvider look={kit.look}>{pane.content}</PaneLookProvider>
            </Animated.View>
          </Animated.View>
        )}
      </View>

      <FunctionKeys
        kit={kit}
        trackId={track.id}
        mode={mode}
        hasLyrics={hasLyrics}
        lyricsSynced={lyricsSynced}
        upNextCount={upNextCount}
        nextTitle={queue[currentIndex + 1]?.title}
        sleepTimerEndsAt={sleepTimerEndsAt}
        sleepAtTrackEnd={sleepAtTrackEnd}
        onChooseMode={onChooseMode}
        onOpenSpeed={onOpenSpeed}
        onOpenSleepTimer={onOpenSleepTimer}
      />
    </View>
  );
}

/** Shuffle, previous, play, next and repeat as keys in a recessed tray; shuffle and repeat carry lamps. */
export function Transport({
  kit,
  isPlaying,
  isBuffering,
  shuffle,
  repeatMode,
  onTogglePlayback,
  onSkip,
  onToggleShuffle,
  onCycleRepeat,
}: Pick<
  PlayerBodyProps,
  'isPlaying' | 'isBuffering' | 'shuffle' | 'repeatMode' | 'onTogglePlayback' | 'onSkip' | 'onToggleShuffle' | 'onCycleRepeat'
> & { kit: Kit }) {
  const { s, p } = kit;
  return (
    <View style={s.tray}>
      <Key
        kit={kit}
        style={[s.bigKey, s.modeKey]}
        label={shuffle ? 'Turn shuffle off' : 'Turn shuffle on'}
        state={{ selected: shuffle }}
        lamp={shuffle}
        onPress={onToggleShuffle}
      >
        <Glyph name="shuffle" size={24} color={p.ink} />
      </Key>
      <Key kit={kit} style={[s.bigKey, s.skipKey]} label="Previous song" onPress={() => onSkip(-1)}>
        <Glyph name="previous" size={24} color={p.ink} />
      </Key>
      <Key
        kit={kit}
        play
        style={[s.bigKey, s.bigPlayKey]}
        label={isPlaying ? 'Pause song' : 'Play song'}
        state={{ busy: isBuffering }}
        onPress={onTogglePlayback}
      >
        <PlayGlyph kit={kit} isPlaying={isPlaying} isBuffering={isBuffering} size={28} />
      </Key>
      <Key kit={kit} style={[s.bigKey, s.skipKey]} label="Next song" onPress={() => onSkip(1)}>
        <Glyph name="next" size={24} color={p.ink} />
      </Key>
      <Key
        kit={kit}
        style={[s.bigKey, s.modeKey]}
        label={repeatMode === 'none' ? 'Repeat off' : repeatMode === 'all' ? 'Repeat all' : 'Repeat one'}
        state={{ selected: repeatMode !== 'none' }}
        lamp={repeatMode !== 'none'}
        one={repeatMode === 'single'}
        onPress={onCycleRepeat}
      >
        <Glyph name="repeat" size={24} color={p.ink} />
      </Key>
    </View>
  );
}

/** One function key: an engraved legend with its lamp, and the current value under it. */
function FnKey({
  kit,
  legend,
  value,
  mono = false,
  lit,
  dim = false,
  first = false,
  label,
  selected,
  onPress,
}: {
  kit: Kit;
  legend: string;
  value: string;
  mono?: boolean;
  lit: boolean;
  dim?: boolean;
  first?: boolean;
  label: string;
  selected?: boolean;
  onPress: () => void;
}) {
  const { s, p } = kit;
  return (
    <Pressable
      feedback="none"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [s.fk, first && s.fkFirst, pressed && s.pressedDown]}
    >
      {!first && <View style={s.fkRule} />}
      <View style={[s.fkLegend, dim && s.dim]}>
        <Lamp kit={kit} style={lit && { backgroundColor: p.litFill }} />
        <Text maxFontSizeMultiplier={1.2} style={s.fkLegendText}>
          {legend}
        </Text>
      </View>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[s.fkValue, mono && s.fkMono, dim && s.dim]}>
        {value}
      </Text>
    </Pressable>
  );
}

/** Lyrics, speed, sleep and Up next (the next song), each showing its current value; a lamp lights when engaged. */
export function FunctionKeys({
  kit,
  trackId,
  mode,
  hasLyrics,
  lyricsSynced,
  upNextCount,
  nextTitle,
  sleepTimerEndsAt,
  sleepAtTrackEnd,
  onChooseMode,
  onOpenSpeed,
  onOpenSleepTimer,
}: Pick<
  PlayerBodyProps,
  'mode' | 'hasLyrics' | 'lyricsSynced' | 'upNextCount' | 'sleepTimerEndsAt' | 'sleepAtTrackEnd' | 'onChooseMode' | 'onOpenSpeed' | 'onOpenSleepTimer'
> & { kit: Kit; trackId: string; /** The song after this one, as Up Next lists it; left out in the picker's still picture. */ nextTitle?: string }) {
  const { s } = kit;
  return (
    <View accessibilityRole="toolbar" style={s.fkeys}>
      <FnKey
        kit={kit}
        first
        legend="Lyrics"
        value={hasLyrics === false ? 'None' : lyricsSynced === true ? 'Synced' : lyricsSynced === false ? 'Plain' : '–'}
        lit={mode === 'lyrics'}
        dim={hasLyrics === false}
        label={hasLyrics === false ? 'Lyrics, none in this song' : 'Lyrics'}
        selected={mode === 'lyrics'}
        onPress={() => onChooseMode('lyrics')}
      />
      <SpeedKey kit={kit} trackId={trackId} onPress={onOpenSpeed} />
      <SleepKey kit={kit} endsAt={sleepTimerEndsAt} atTrackEnd={sleepAtTrackEnd} onPress={onOpenSleepTimer} />
      <FnKey
        kit={kit}
        legend="Up next"
        value={nextTitle || '–'}
        lit={mode === 'queue'}
        label={`Up Next, ${upNextCount} songs`}
        selected={mode === 'queue'}
        onPress={() => onChooseMode('queue')}
      />
    </View>
  );
}

/** This song's speed, lit when it is not 1×. */
function SpeedKey({ kit, trackId, onPress }: { kit: Kit; trackId: string; onPress: () => void }) {
  const speed = useTrackSpeed(trackId);
  return (
    <FnKey
      kit={kit}
      legend="Speed"
      value={`${speed.toFixed(2)}×`}
      mono
      lit={speed !== 1}
      label={`Speed for this song, ${speed} times`}
      onPress={() => {
        hapticSelection();
        onPress();
      }}
    />
  );
}

/** The sleep timer's time left (or "Song end"), lit while it runs. Re-renders each second only then. */
function SleepKey({ kit, endsAt, atTrackEnd, onPress }: { kit: Kit; endsAt: number | null; atTrackEnd: boolean; onPress: () => void }) {
  const secondsLeft = useSecondsLeft(endsAt);
  const text = atTrackEnd ? 'Song end' : secondsLeft > 0 ? formatSleepTimer(secondsLeft) : '';
  return (
    <FnKey
      kit={kit}
      legend="Sleep"
      value={text || 'Off'}
      mono={!atTrackEnd && text.length > 0}
      lit={text.length > 0}
      label={text ? `Sleep timer, ${atTrackEnd ? 'pauses when this song ends' : `${text} left`}` : 'Sleep timer, off'}
      onPress={() => {
        hapticSelection();
        onPress();
      }}
    />
  );
}
