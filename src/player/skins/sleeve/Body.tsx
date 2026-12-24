import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  LayoutAnimationConfig,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type EntryAnimationsValues,
} from 'react-native-reanimated';
import { AlbumArtwork } from '../../../components/AlbumArtwork';
import { HoldToView } from '../../../components/HoldToView';
import { MarqueeText } from '../../../components/MarqueeText';
import { Pressable } from '../../../components/Pressable';
import { usePlayerPlayButton } from '../../../components/icons';
import { PressableScale } from '../../../components/PressableScale';
import { useTrackSpeed } from '../../../library/trackSpeeds';
import { usePreferences, useSeekBar, useVolumeBar } from '../../../settings/preferences';
import { VOLUME_ROOM, VolumeSlider, canShowVolumeSlider } from '../../VolumeSlider';
import { EASE_OUT } from '../../../motion/motion';
import { hapticSelection } from '../../../utils/haptics';
import { formatPlayCount, formatSleepTimer } from '../../../utils/format';
import { HEART_PULL, PLAYER_HEADER } from '../../playerFrame';
import { PLAYER_SETTLE_MS } from '../../playerTransition';
import { ProgressSlider } from '../../progress';
import { SongStage } from '../../SongStage';
import { useSecondsLeft } from '../../useSecondsLeft';
import { BarSlot, noop } from '../BarSlot';
import { PaneLookProvider } from '../PaneLook';
import type { AudioSummary, PaneLook, PlayerBodyProps } from '../types';
import { withAlpha, type Edition } from './edition';
import { TYPE } from './fonts';
import { Glyph, Heart, PlayState, useEdition, type GlyphName } from './look';
import { LensSeek } from '../lens/LensSeek';
import { lensColors } from '../lens/look';
import { InkLine, Ruler, SleeveVolume, sleeveVolumeTone } from './progress';

/** The sleeve's corners: a printed card, barely rounded. */
export const COVER_RADIUS = 6;
const THUMB = 56;
const PANE_EDGES = { position: 'absolute', left: 0, right: 0, bottom: 0 } as const;
/** The obi slips down onto a new song's cover. */
const OBI_IN = { duration: 420, easing: EASE_OUT };
/** Opening: it slips down once the cover has landed, quicker, as the opening is only over when it has. */
const OBI_OPEN = { duration: 260, easing: EASE_OUT };
/** Opening again on the same song: no slip, only a fade as the cover lands, so the obi doesn't pop in. */
const OBI_FADE = { duration: 100, easing: EASE_OUT };
/** A song change: each new sleeve comes bare and its obi drops on as it settles. */
const OBI_DROP_DELAY = 200;
function obiDrop(values: EntryAnimationsValues) {
  'worklet';
  return {
    initialValues: { transform: [{ translateY: -values.targetHeight - 8 }] },
    animations: { transform: [{ translateY: withDelay(OBI_DROP_DELAY, withTiming(0, OBI_IN)) }] },
  };
}

/**
 * The cover's size: the content width, or a little more than Classic's cover
 * on short screens (the sleeve's controls are more compact than Classic's).
 */
export function coverSize(contentWidth: number, classicSize: number): number {
  return Math.round(Math.min(contentWidth, classicSize + 24));
}

/** The title as big as the measure allows: wide and large for short titles; long ones scroll. */
export function titleSize(title: string, contentWidth: number): number {
  const base = title.length <= 10 ? 38 : title.length <= 14 ? 34 : title.length <= 18 ? 30 : 28;
  return Math.round(base * Math.min(1.15, Math.max(0.82, contentWidth / 342)));
}

export function SleeveBody({
  heroArtSize,
  track,
  isPlaying,
  isBuffering,
  shuffle,
  repeatMode,
  error,
  audio,
  playCount,
  queueSource,
  upNextCount,
  coverColor,
  theme,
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
  thumbRef,
  onThumbLayout,
  thumbStyle,
  pane,
}: PlayerBodyProps) {
  const edition = useEdition(track, coverColor, theme, true);
  const { ink, board } = edition;
  const soft = withAlpha(ink, 0.72);
  const seekBar = useSeekBar('sleeve');
  const volumeBar = useVolumeBar('sleeve');
  const volumeTone = useMemo(() => sleeveVolumeTone(ink, board), [ink, board]);
  // Settings › Player › Play button: the accent, or (Neutral) the sleeve's own ink as it was designed.
  const accentPlay = usePlayerPlayButton();
  const inAccent = usePreferences().playButton === 'accent';
  const playFill = inAccent ? accentPlay.background : ink;
  const playInk = inAccent ? accentPlay.glyph : board;
  const { width } = useWindowDimensions();
  const contentWidth = width - 48;
  const size = heroArtSize;
  const isCover = mode === 'cover';
  const fontSize = titleSize(track.title, contentWidth);
  // The words' room as for the biggest title (a short one): the heart's 44 or that line with its 2 on top, then the
  // credits' 7 and 22 (and 1 more: their baselines line up a little past it). A smaller title leaves the rest under
  // the credits, so a song change never moves the keys.
  const wordsHeight = Math.max(44, Math.round(titleSize('', contentWidth) * 1.12) + 2) + 30;
  const artist = track.artist || track.albumArtist || track.folderTitle || 'Unknown artist';
  const look = usePaneLook(ink);
  const hasObi = Boolean(audio && (audio.format || audio.specs.length > 0)) || playCount !== null;

  // Out of sight while the player is closed: the cover lands on the UI thread, and with JavaScript busy the obi was
  // moved away only after the landing (it stood on the cover for two frames, then slid in again).
  const obiY = useSharedValue(0);
  const obiFade = useSharedValue(isOpen ? 1 : 0);
  // Opening: the picture that flies up from the mini player has no obi, so the cover lands bare. The first time a song
  // is seen, its obi slips down onto it after; later openings only fade it in.
  const wasOpen = useRef(isOpen);
  const obiSeenFor = useRef<string | null>(null);
  useLayoutEffect(() => {
    const isOpening = isOpen && !wasOpen.current;
    wasOpen.current = isOpen;
    if (!isOpen) {
      obiFade.set(0);
      return;
    }
    if (!isCover) {
      return;
    }
    // A song that changes while the player is open drops its own obi (obiDrop), so it counts as seen too.
    const isSeen = obiSeenFor.current === track.id;
    obiSeenFor.current = track.id;
    if (!isOpening) {
      return;
    }
    if (reduceMotion) {
      obiY.set(0);
      obiFade.set(1);
    } else if (isSeen) {
      obiY.set(0);
      obiFade.set(withSequence(withTiming(0, { duration: 0 }), withDelay(PLAYER_SETTLE_MS, withTiming(1, OBI_FADE))));
    } else {
      obiFade.set(withDelay(PLAYER_SETTLE_MS, withTiming(1, { duration: 0 })));
      obiY.set(withSequence(withTiming(-1, { duration: 0 }), withDelay(PLAYER_SETTLE_MS, withTiming(0, OBI_OPEN))));
    }
  }, [isCover, isOpen, obiFade, obiY, reduceMotion, track.id]);
  const obiSlide = useAnimatedStyle(() => ({ opacity: obiFade.get(), transform: [{ translateY: obiY.get() * (size + 8) }] }));

  const hidden = isCover ? 'auto' : 'no-hide-descendants';
  return (
    <View style={styles.fill}>
      <View style={styles.fill}>
        <GestureDetector gesture={dismissGesture}>
          <View style={styles.fill}>
            <View onLayout={onHeaderLayout} style={styles.header}>
              <Pressable accessibilityRole="button" accessibilityLabel="Collapse full player" hitSlop={8} onPress={onClose} style={styles.iconButton}>
                <Glyph name="chev" size={24} color={ink} />
              </Pressable>
              <View accessible accessibilityLabel={queueSource ? `Playing from ${queueSource}` : 'Now playing'} style={styles.from}>
                <Text numberOfLines={1} style={[styles.fromLabel, { color: soft }]}>
                  {queueSource ? 'Playing from' : 'Now playing'}
                </Text>
                {queueSource ? (
                  <Text numberOfLines={1} style={[styles.fromSource, { color: ink }]}>
                    {queueSource}
                  </Text>
                ) : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Song and player options" hitSlop={8} onPress={onOpenMenu} style={styles.iconButton}>
                <Glyph name="more" size={24} color={ink} />
              </Pressable>
            </View>

            <GestureDetector gesture={swipe.gesture}>
              <Animated.View pointerEvents={isCover ? 'auto' : 'none'} importantForAccessibility={hidden} style={styles.swipeArea}>
                <View style={[styles.coverArea, { height: size + 22 }]}>
                  <View ref={heroArtRef} onLayout={onHeroArtLayout} collapsable={false} style={{ width: size, height: size }}>
                    <Animated.View style={heroArtStyle}>
                      {/* The picture hands off on a song change, its shadow and obi with it: each cover carries its own obi.
                          Next lifts the sleeve off the one under it; the obi drops onto each new sleeve, not the first. */}
                      <LayoutAnimationConfig skipEntering>
                      <SongStage motion={swipe.motion} songKey={track.id} look="lift">
                        <View style={[styles.cover, theme === 'dark' ? styles.coverDark : styles.coverLight]}>
                          <HoldToView size={size} radius={COVER_RADIUS} label={`Cover of ${track.title}`} onOpen={onViewCover}>
                            <AlbumArtwork track={track} size={size} radius={COVER_RADIUS} full />
                          </HoldToView>
                        </View>
                        {hasObi && (
                          <Animated.View pointerEvents="box-none" style={[styles.obiClip, restStyle]}>
                            <Animated.View entering={reduceMotion ? undefined : obiDrop}>
                              <Animated.View style={obiSlide}>
                                <Obi audio={audio} playCount={playCount} size={size} edition={edition} onPress={onOpenInfo} />
                              </Animated.View>
                            </Animated.View>
                          </Animated.View>
                        )}
                      </SongStage>
                      </LayoutAnimationConfig>
                    </Animated.View>
                  </View>
                </View>
                <Animated.View style={[styles.meta, { minHeight: wordsHeight }, restStyle]}>
                  <SongStage motion={swipe.motion} songKey={track.id} look="rise">
                    <View style={styles.titleRow}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={track.title}
                        accessibilityHint="Opens song info"
                        feedback="none"
                        onPress={onOpenInfo}
                        style={styles.titleBox}
                      >
                        <MarqueeText
                          text={track.title}
                          style={[styles.title, { color: ink, fontSize, lineHeight: Math.round(fontSize * 1.12), letterSpacing: -0.02 * fontSize }]}
                          paused={!isOpen || !isPlaying || !isCover}
                          fadeColor={board}
                          passes={1}
                        />
                      </Pressable>
                      <View style={styles.heart}>
                        <Heart trackId={track.id} title={track.title} color={ink} />
                      </View>
                    </View>
                    <View style={styles.credits}>
                      {error.length > 0 ? (
                        // Why it won't play, where the credits were (as in the mini player): nothing moves, and Next moves on.
                        <Text numberOfLines={1} accessibilityLiveRegion="polite" style={[styles.errorLine, { color: edition.error }]}>
                          {error}
                        </Text>
                      ) : track.artist ? (
                        <Pressable accessibilityRole="link" accessibilityLabel={`Go to ${track.artist}`} hitSlop={{ top: 8, bottom: 12 }} onPress={() => onOpenGroup('artist')} style={styles.artistLink}>
                          <Text numberOfLines={1} style={[styles.artist, { color: ink }]}>
                            {track.artist}
                          </Text>
                        </Pressable>
                      ) : (
                        <Text numberOfLines={1} style={[styles.artist, { color: ink }]}>
                          {artist}
                        </Text>
                      )}
                      {track.album && error.length === 0 ? (
                        <Pressable accessibilityRole="link" accessibilityLabel={`Go to ${track.album}`} hitSlop={{ top: 8, bottom: 12 }} onPress={() => onOpenGroup('album')} style={styles.albumLink}>
                          <Text numberOfLines={1} style={[styles.album, { color: soft }]}>
                            {track.album}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </SongStage>
                </Animated.View>
              </Animated.View>
            </GestureDetector>

            <Animated.View pointerEvents={isCover ? 'auto' : 'none'} importantForAccessibility={hidden} style={[styles.rest, restStyle]}>
              <View style={styles.spaceAbove} />
              {/* Settings › Player › Seek bar: Straight is the ruler; the others in the sleeve's ink. */}
              <View style={styles.seekBox}>
                {seekBar === 'straight' ? (
                  <Ruler fallbackDuration={track.duration} onSeek={onSeek} live={isOpen && isCover} ink={ink} />
                ) : (
                  // Their line where the ruler's is, and the times in Sleeve's type.
                  <View style={styles.seekOther}>
                    {seekBar === 'wave' ? (
                      <ProgressSlider
                        fallbackDuration={track.duration}
                        onSeek={onSeek}
                        variant="full"
                        animate={isOpen && isCover}
                        look="wave"
                        tint={{ active: ink, inactive: withAlpha(ink, 0.22), time: soft }}
                        timeStyle={styles.seekTime}
                      />
                    ) : (
                      <LensSeek
                        track={track}
                        c={{ ...lensColors(theme, ink), text: ink, waveOff: withAlpha(ink, 0.22), muted: soft, lens: board }}
                        live={isOpen && isCover}
                        decorate={isOpen && isCover && !reduceMotion}
                        onSeek={onSeek}
                        timeStyle={[styles.seekTime, { color: soft }]}
                        style={{ marginTop: 0 }}
                        sizeKey="sleeve"
                      />
                    )}
                  </View>
                )}
              </View>
              <View style={styles.transport}>
                <Toggle
                  glyph="shuffle"
                  on={shuffle}
                  label={shuffle ? 'Turn shuffle off' : 'Turn shuffle on'}
                  ink={ink}
                  onPress={onToggleShuffle}
                />
                <PressableScale accessibilityRole="button" accessibilityLabel="Previous song" onPress={() => onSkip(-1)} style={styles.transportButton}>
                  <Glyph name="previous" size={31} color={ink} />
                </PressableScale>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={isPlaying ? 'Pause song' : 'Play song'}
                  accessibilityState={{ busy: isBuffering }}
                  onPress={onTogglePlayback}
                  style={[styles.play, { backgroundColor: playFill }]}
                >
                  <PlayState isPlaying={isPlaying} isBuffering={isBuffering} size={30} color={playInk} />
                </PressableScale>
                <PressableScale accessibilityRole="button" accessibilityLabel="Next song" onPress={() => onSkip(1)} style={styles.transportButton}>
                  <Glyph name="next" size={31} color={ink} />
                </PressableScale>
                <Toggle
                  glyph={repeatMode === 'single' ? 'repeatOne' : 'repeat'}
                  on={repeatMode !== 'none'}
                  label={repeatMode === 'none' ? 'Repeat off' : repeatMode === 'all' ? 'Repeat all' : 'Repeat one'}
                  ink={ink}
                  onPress={onCycleRepeat}
                />
              </View>
              {/* Off, its room stays (FullPlayer sized the cover for it), so turning it on or off moves nothing. */}
              {showVolume ? (
                volumeBar === 'line' ? (
                  <SleeveVolume active={isOpen} ink={ink} />
                ) : (
                  <VolumeSlider active={isOpen} look={volumeBar} tone={volumeTone} />
                )
              ) : (
                canShowVolumeSlider() && <View style={{ height: VOLUME_ROOM }} />
              )}
              <View style={styles.spaceBelow} />
            </Animated.View>
          </View>
        </GestureDetector>

        {(pane.shown || pane.kept) && (
          <Animated.View
            pointerEvents={isCover ? 'none' : 'box-none'}
            importantForAccessibility={isCover ? 'no-hide-descendants' : 'auto'}
            onLayout={onThumbLayout}
            style={[PANE_EDGES, { top: pane.top }, pane.style]}
          >
            <View style={styles.topRow}>
              <Animated.View ref={thumbRef} onLayout={onThumbLayout} collapsable={false} style={[styles.thumb, thumbStyle]}>
                <AlbumArtwork track={track} size={THUMB} radius={5} />
              </Animated.View>
              <View style={styles.topCopy}>
                <Text numberOfLines={1} style={[styles.topTitle, { color: ink }]}>
                  {track.title}
                </Text>
                <Text numberOfLines={1} style={error ? [styles.errorSmall, { color: edition.error }] : [styles.topArtist, { color: soft }]}>
                  {error || artist}
                </Text>
              </View>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={isPlaying ? 'Pause song' : 'Play song'}
                accessibilityState={{ busy: isBuffering }}
                onPress={onTogglePlayback}
                style={[styles.topPlay, { backgroundColor: playFill }]}
              >
                <PlayState isPlaying={isPlaying} isBuffering={isBuffering} size={21} color={playInk} />
              </PressableScale>
            </View>
            <InkLine fallbackDuration={track.duration} live={isOpen && !isCover} isPlaying={isPlaying} color={ink} style={styles.topLine} />
            <Animated.View style={[styles.fill, styles.paneBody, pane.bodyStyle]}>
              <PaneLookProvider look={look}>{pane.content}</PaneLookProvider>
            </Animated.View>
          </Animated.View>
        )}
      </View>

      <View accessibilityRole="toolbar" style={styles.bar}>
        <Pill
          glyph="lyrics"
          text="Lyrics"
          on={mode === 'lyrics'}
          dim={hasLyrics === false}
          label={hasLyrics === false ? 'Lyrics, none in this song' : 'Lyrics'}
          edition={edition}
          onPress={() => onChooseMode('lyrics')}
        />
        <BarSlot rest={<Pill text="1×" on={false} ring label="" edition={edition} onPress={noop} />}>
          <SpeedPill trackId={track.id} edition={edition} onPress={onOpenSpeed} />
        </BarSlot>
        <BarSlot rest={<Pill glyph="moon" text={width < 380 ? '' : 'Sleep'} on={false} label="" edition={edition} onPress={noop} />}>
          <SleepPill endsAt={sleepTimerEndsAt} atTrackEnd={sleepAtTrackEnd} edition={edition} compact={width < 380} onPress={onOpenSleepTimer} />
        </BarSlot>
        <Pill
          glyph="queue"
          text="Up next"
          on={mode === 'queue'}
          label={`Up Next, ${upNextCount} songs`}
          edition={edition}
          onPress={() => onChooseMode('queue')}
        />
      </View>
    </View>
  );
}

/** The lyric sheet and the tracklist: the shared panes set in the sleeve's type and ink. */
function usePaneLook(ink: string): PaneLook {
  return useMemo(
    () => ({
      lyricLine: { fontFamily: TYPE.serif, fontWeight: 'normal', fontSize: 22, lineHeight: 30, letterSpacing: -0.1, color: ink, opacity: 0.4, marginBottom: 14 },
      lyricActive: { opacity: 1 },
      lyricTimes: true,
      lyricTime: { fontFamily: TYPE.sans, fontSize: 12, color: 'transparent' },
      lyricTimeActive: { color: withAlpha(ink, 0.62) },
      lyricNote: { fontFamily: TYPE.italic, fontSize: 15, color: withAlpha(ink, 0.55) },
      lyricPlain: { fontFamily: TYPE.serif, fontWeight: 'normal', fontSize: 20, lineHeight: 30, color: ink },
      emptyTitle: { fontFamily: TYPE.italic, fontWeight: 'normal', fontSize: 24, lineHeight: 31, color: ink },
      emptyText: { fontFamily: TYPE.sans, fontSize: 14, lineHeight: 20, color: withAlpha(ink, 0.66) },
      queueLabel: { fontFamily: TYPE.italic, fontWeight: 'normal', fontSize: 20, lineHeight: 26, letterSpacing: 0, color: ink },
      queueLabelCase: 'sentence',
      queueTitle: { fontFamily: TYPE.sans, fontWeight: 'normal', fontSize: 16.5, lineHeight: 21, color: ink },
      queueArtist: { fontFamily: TYPE.italic, fontSize: 15, lineHeight: 19, color: withAlpha(ink, 0.7) },
      // A faint ink wash on the track playing, cornered like the printed card.
      queueNowRow: { backgroundColor: withAlpha(ink, 0.08), borderRadius: 8 },
      queueNowTitle: { color: ink },
      queueCount: { fontFamily: TYPE.sans, fontSize: 13, color: withAlpha(ink, 0.62) },
      queueChipOn: { backgroundColor: withAlpha(ink, 0.1) },
      queueNumbered: true,
      queueNumber: { fontFamily: TYPE.sans, fontSize: 13.5, color: withAlpha(ink, 0.62) },
      queueArtRadius: 4,
      queueDuration: { fontFamily: TYPE.sans, fontSize: 13.5, color: withAlpha(ink, 0.62) },
      queueModeColor: withAlpha(ink, 0.6),
      queueModeOnColor: ink,
    }),
    [ink],
  );
}

/** The obi's width on a cover of this size (46 on a 350 cover). */
export function obiWidth(size: number): number {
  return Math.round(Math.min(52, Math.max(34, size * 0.132)));
}

/** The obi's cap on a lossless or Hi-Res file: the seal's red (its deeper shade) with the format in its paper. */
const CAP_RED = '#C3121C';
const CAP_PAPER = '#F5F6F0';

/**
 * The obi: the paper band of a Japanese pressing, wrapped over the cover's
 * left edge. It carries the audio details like pressing notes: the format
 * reversed out of a cap at its head (Muse's seal red on a lossless or Hi-Res
 * file, the band's ink on a lossy one), then the quality word and specs
 * running down the band, the play count at its foot. Tap for Song info.
 */
export const Obi = memo(function Obi({
  audio,
  playCount,
  size,
  edition,
  onPress,
}: {
  audio: AudioSummary | null;
  playCount: number | null;
  size: number;
  edition: Edition;
  onPress?: () => void;
}) {
  const w = obiWidth(size);
  const k = Math.min(1.1, Math.max(0.8, w / 46));
  const hasCap = Boolean(audio?.format);
  const capHeight = Math.round(44 * k);
  const top = hasCap ? capHeight + Math.round(12 * k) : Math.round(14 * k);
  const length = size - top - Math.round(13 * k);
  const specs = audio ? audio.specs.join(' · ') : '';
  const ink = edition.obiInk;
  const label = [
    audio && [audio.format, audio.quality, ...audio.specs].filter(Boolean).join(', '),
    playCount !== null && formatPlayCount(playCount),
  ]
    .filter(Boolean)
    .join('. ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens song info"
      disabled={!onPress}
      feedback="none"
      onPress={onPress}
      style={[styles.obi, { width: w, height: size, backgroundColor: edition.obi }]}
    >
      {hasCap && (
        <View style={[styles.obiCap, { height: capHeight, backgroundColor: audio?.quality ? CAP_RED : ink }]}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            style={[styles.obiFormat, { color: audio?.quality ? CAP_PAPER : edition.obi, fontSize: 15 * k, lineHeight: 16 * k, width: w - 6 }]}
          >
            {audio?.format}
          </Text>
        </View>
      )}
      {/* The band's words run downwards: one row, turned a quarter. */}
      <View
        style={[
          styles.obiNotes,
          { width: length, height: w, left: (w - length) / 2, top: top + (length - w) / 2, gap: 11 * k },
        ]}
      >
        {audio?.quality ? <Text style={[styles.obiQuality, { color: ink, fontSize: 19 * k }]}>{audio.quality}</Text> : null}
        {specs ? (
          <Text numberOfLines={1} style={[styles.obiSmall, styles.obiSpecs, { color: ink, fontSize: 12.5 * k }]}>
            {specs}
          </Text>
        ) : null}
        <View style={styles.fill} />
        {playCount !== null ? (
          <View style={[styles.obiPlays, { gap: 4 * k }]}>
            {/* Upright, as the tally's mark is everywhere else. */}
            <View style={styles.obiPlaysMark}>
              <Glyph name="repeat" size={12 * k} color={ink} />
            </View>
            <Text numberOfLines={1} style={[styles.obiSmall, { color: ink, fontSize: 12.5 * k }]}>
              {playCount.toLocaleString('en-US')}
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
});

function Toggle({ glyph, on, label, ink, onPress }: { glyph: GlyphName; on: boolean; label: string; ink: string; onPress: () => void }) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      hitSlop={12}
      onPress={onPress}
      style={styles.transportButton}
    >
      <View style={{ opacity: on ? 1 : 0.5 }}>
        <Glyph name={glyph} size={25} color={ink} />
      </View>
      {on && <View style={[styles.toggleDot, { backgroundColor: ink }]} />}
    </PressableScale>
  );
}

/** A bar pill: plain words in the ink, or set in reverse (ink fill, board words) when on. */
function Pill({
  glyph,
  text,
  on,
  dim = false,
  ring = false,
  label,
  edition,
  onPress,
}: {
  glyph?: GlyphName;
  text: string;
  on: boolean;
  dim?: boolean;
  /** A thin ring (the speed pill at 1×). */
  ring?: boolean;
  label: string;
  edition: Edition;
  onPress: () => void;
}) {
  const color = on ? edition.board : edition.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[
        styles.pill,
        on && { backgroundColor: edition.ink },
        ring && !on && { borderWidth: 1, borderColor: withAlpha(edition.ink, 0.36) },
        ring && styles.speedPill,
        dim && styles.dim,
      ]}
    >
      {glyph && <Glyph name={glyph} size={19} color={color} />}
      {text ? (
        <Text numberOfLines={1} style={[styles.pillText, { color }]}>
          {text}
        </Text>
      ) : null}
    </Pressable>
  );
}

function SpeedPill({ trackId, edition, onPress }: { trackId: string; edition: Edition; onPress: () => void }) {
  const speed = useTrackSpeed(trackId);
  return (
    <Pill
      text={`${speed}×`}
      on={speed !== 1}
      ring
      label={`Speed for this song, ${speed} times`}
      edition={edition}
      onPress={() => {
        hapticSelection();
        onPress();
      }}
    />
  );
}

/** The moon with the time left (or "Song end") while a timer runs; re-renders each second only then. */
function SleepPill({
  endsAt,
  atTrackEnd,
  edition,
  compact,
  onPress,
}: {
  endsAt: number | null;
  atTrackEnd: boolean;
  edition: Edition;
  compact: boolean;
  onPress: () => void;
}) {
  const secondsLeft = useSecondsLeft(endsAt);
  const text = atTrackEnd ? 'Song end' : secondsLeft > 0 ? formatSleepTimer(secondsLeft) : '';
  return (
    <Pill
      glyph="moon"
      // On narrow phones the bar has no room for the word while the timer is off.
      text={text || (compact ? '' : 'Sleep')}
      on={text.length > 0}
      label={text ? `Sleep timer, ${atTrackEnd ? 'pauses when this song ends' : `${text} left`}` : 'Sleep timer, off'}
      edition={edition}
      onPress={() => {
        hapticSelection();
        onPress();
      }}
    />
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  header: {
    ...PLAYER_HEADER,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  from: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  fromLabel: {
    fontFamily: TYPE.italic,
    fontSize: 13.5,
    lineHeight: 17,
  },
  fromSource: {
    fontFamily: TYPE.sans,
    fontSize: 14,
    lineHeight: 18,
  },
  swipeArea: {
    flexShrink: 1,
  },
  coverArea: {
    flexShrink: 1,
    minHeight: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cover: {
    borderRadius: COVER_RADIUS,
  },
  coverDark: {
    boxShadow: '0px 30px 50px -26px rgba(0, 0, 0, 0.85)',
  },
  coverLight: {
    boxShadow: '0px 0px 0px 1px rgba(0, 0, 0, 0.06), 0px 24px 34px -24px rgba(20, 20, 40, 0.55)',
  },
  // The cover's own shape, all four corners alike: Android cuts that on the GPU. A clip (or a background or
  // shadow) with only some corners rounded is cut on the CPU on every frame the player draws.
  obiClip: {
    position: 'absolute',
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    borderRadius: COVER_RADIUS,
  },
  obi: {
    alignItems: 'center',
    boxShadow: '1px 0px 0px rgba(0, 0, 0, 0.16), 7px 0px 12px -7px rgba(0, 0, 0, 0.45)',
  },
  obiCap: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  obiFormat: {
    fontFamily: TYPE.stamp,
    textAlign: 'center',
    letterSpacing: 0.15,
  },
  obiNotes: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    transform: [{ rotate: '90deg' }],
  },
  obiQuality: {
    fontFamily: TYPE.italic,
  },
  obiPlays: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  obiPlaysMark: {
    transform: [{ rotate: '-90deg' }],
  },
  obiSmall: {
    fontFamily: TYPE.sans,
    fontVariant: ['tabular-nums'],
    opacity: 0.85,
  },
  obiSpecs: {
    flexShrink: 1,
  },
  meta: {
    marginTop: 20,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  titleBox: {
    flex: 1,
    minWidth: 0,
    paddingTop: 2,
  },
  heart: {
    marginRight: HEART_PULL,
  },
  title: {
    fontFamily: TYPE.title,
    includeFontPadding: false,
  },
  credits: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    marginTop: 7,
  },
  artistLink: {
    flexShrink: 0,
    maxWidth: '60%',
  },
  albumLink: {
    flexShrink: 1,
    minWidth: 0,
  },
  artist: {
    fontFamily: TYPE.sans,
    fontSize: 16.5,
    lineHeight: 22,
  },
  album: {
    fontFamily: TYPE.italic,
    fontSize: 18,
    lineHeight: 22,
  },
  // The credits' line height, so the line keeps its place.
  errorLine: {
    flexShrink: 1,
    fontFamily: TYPE.sans,
    fontSize: 15,
    lineHeight: 22,
  },
  errorSmall: {
    fontFamily: TYPE.sans,
    fontSize: 13,
    lineHeight: 21,
  },
  // Cover and words stay at the top; the ruler stays with the keys. A tall screen's spare height goes
  // three parts above them to one below, so they sit a little up from the bar instead of on it.
  rest: {
    flexGrow: 1,
  },
  spaceAbove: {
    flexGrow: 3,
  },
  spaceBelow: {
    flexGrow: 1,
  },
  // Waveform's height (8 down, its 44 bars, times 7 under them): the ruler (63) and Wave (70) sit in the same box,
  // so changing the seek bar never moves the keys.
  seekBox: {
    height: 75,
  },
  // Wave and Waveform draw their line 22 down; the ruler's sits 30 down (16 above it, 14 in), so they start 8 down.
  seekOther: {
    marginTop: 8,
  },
  // As the ruler's times.
  seekTime: {
    fontFamily: TYPE.sans,
    fontSize: 12.5,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  // Pulled out by the shuffle and repeat buttons' padding, so their glyphs line up with the title.
  transport: {
    height: 80,
    marginTop: 10,
    marginHorizontal: -16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  transportButton: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleDot: {
    position: 'absolute',
    bottom: 5,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  play: {
    width: 74,
    height: 74,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topRow: {
    height: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: 5,
    boxShadow: '0px 10px 22px -12px rgba(0, 0, 0, 0.6)',
  },
  topCopy: {
    flex: 1,
    minWidth: 0,
  },
  topTitle: {
    fontFamily: TYPE.sans,
    fontSize: 18,
    lineHeight: 23,
    letterSpacing: -0.18,
  },
  topArtist: {
    fontFamily: TYPE.italic,
    fontSize: 16,
    lineHeight: 21,
  },
  topPlay: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topLine: {
    marginTop: 14,
  },
  paneBody: {
    marginTop: 4,
  },
  // Pulled out by the pills' padding, so Lyrics and Up Next line up with the title.
  bar: {
    height: 56,
    marginHorizontal: -14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pill: {
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 19,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 1,
    minWidth: 0,
  },
  speedPill: {
    minWidth: 52,
    justifyContent: 'center',
  },
  pillText: {
    flexShrink: 1,
    fontFamily: TYPE.sans,
    fontSize: 13.5,
    fontVariant: ['tabular-nums'],
  },
  dim: {
    opacity: 0.36,
  },
});
