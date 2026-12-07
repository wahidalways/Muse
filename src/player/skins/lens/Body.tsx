import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { AlbumArtwork } from '../../../components/AlbumArtwork';
import { FavoriteButton } from '../../../components/FavoriteButton';
import { HoldToView } from '../../../components/HoldToView';
import { MarqueeText } from '../../../components/MarqueeText';
import { Pressable } from '../../../components/Pressable';
import { usePlayerPlayButton } from '../../../components/icons';
import { PressableScale } from '../../../components/PressableScale';
import { useTrackSpeed } from '../../../library/trackSpeeds';
import { usePreferences, useSeekBar } from '../../../settings/preferences';
import type { RepeatMode } from '../../../types';
import { formatPlayCount, formatSleepTimer } from '../../../utils/format';
import { hapticSelection } from '../../../utils/haptics';
import { MiniProgressLine } from '../../MiniPlayer';
import { ProgressSlider } from '../../progress';
import { HEART_PULL, PLAYER_HEADER } from '../../playerFrame';
import { useSecondsLeft } from '../../useSecondsLeft';
import { VolumeSlider } from '../../VolumeSlider';
import { PaneLookProvider } from '../PaneLook';
import type { PlayerBodyProps } from '../types';
import { LensIcon, type LensIconName } from './LensIcon';
import { LensSeek } from './LensSeek';
import { LYRIC_INSET, lensColors, lensPaneLook, type LensColors } from './look';

export const ART_RADIUS = 18;
/** The cover rests this far down into the deck's top edge. */
const OVERLAP = 30;
const DECK_RADIUS = 30;
/** The deck's glass in Lyrics / Up Next: just the bar and a little around it. */
const BAR_GLASS = 66;
// The player already keeps 14 clear at the bottom (styles.fullPlayer), so the deck sits on that.
const PANE_BOTTOM = BAR_GLASS + 6;
const THUMB = 52;
const LINK_SLOP = { top: 9, bottom: 9 };
/** A new song's cover rises out of the deck and overshoots a touch. */
const SONG_RISE = { duration: 560, easing: Easing.bezier(0.22, 1.18, 0.36, 1) };
/**
 * The least room between the header and the cover: Classic's 12, so the cover starts where it does
 * in the other skins. Extra height opens the deck's three gaps first, up to GAP_MAX each.
 */
const TOP_ROOM = 12;
const GAP_MAX = 28;
/** The deck's three gaps (title to seek, seek to keys, keys to bar) for a cover area `room` tall with them shut. */
export const deckGap = (room: number, art: number) => Math.round(Math.min(GAP_MAX, Math.max(0, (room - art - TOP_ROOM) / 3)));

type AnimStyle = PlayerBodyProps['restStyle'];

/** The cover fills the deck's inner width (one left edge with the words), shrinking only where Classic's would. */
export const lensArt = (contentWidth: number, classicSize: number) => Math.round(Math.min(contentWidth - 16, classicSize));

export const glassFill = (c: LensColors) => ({
  backgroundColor: c.glass,
  borderColor: c.glassEdge,
  borderTopColor: c.glassTop,
  borderBottomColor: c.glassBottom,
});

/**
 * Lens ("Muse, grown up"): the glass dock grown into a deck that holds the
 * title, the waveform and the buttons, with the cover resting on its top edge
 * and everything on one left edge. The Lens rides the waveform as the
 * playhead. Lyrics / Up Next: the deck sinks to its bar, the song moves into
 * a glass card at the top and the list sits between them.
 */
export function LensBody({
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
  upNextCount,
  theme,
  accent,
  showVolume,
  heroArtSize,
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
  const c = useMemo(() => lensColors(theme, accent), [theme, accent]);
  // Memoized: a new look would re-render every lyric line and queue row.
  const look = useMemo(() => lensPaneLook(c), [c]);
  // Wave and Straight are Muse's own sliders in Lens's colours and type; the lens belongs to Waveform.
  const sliderTint = useMemo(() => ({ active: c.text, inactive: c.waveOff, time: c.muted }), [c]);
  const sliderTime = useMemo(() => ({ fontFamily: c.medium }), [c]);
  const art = heroArtSize;
  const { width } = useWindowDimensions();
  const isCover = mode === 'cover';
  const decorate = isOpen && isCover && !reduceMotion;
  const seekBar = useSeekBar('lens');
  // The cover area's height with the deck's gaps shut: what is spare beyond TOP_ROOM opens them.
  const [room, setRoom] = useState(0);
  const gap = deckGap(room, art);
  const spacer = gap > 0 ? <View style={{ height: gap }} /> : null;
  // The audio line keeps its place while a new song's details are read, so the deck never shrinks and the cover never jumps.
  const { showAudioDetails } = usePreferences();
  const hasDetailsRow = showAudioDetails || playCount !== null;

  // Lyrics / Up Next: the deck's glass sinks to the bar; the top card and the header's circles come in.
  const paneShown = pane.progress;
  const deckHeight = useSharedValue(0);
  const deckGlassStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: paneShown.get() * Math.max(0, deckHeight.get() + OVERLAP - BAR_GLASS) }],
  }));
  const cardGlassStyle = useAnimatedStyle(() => ({
    opacity: paneShown.get(),
    transform: [{ translateY: (paneShown.get() - 1) * 10 }],
  }));
  const circleStyle = useAnimatedStyle(() => ({ opacity: paneShown.get() }));

  // A new song: its cover rises out of the deck with a little overshoot and the words roll in.
  const change = useSharedValue(0);
  const lastSong = useRef(track.id);
  // A layout effect, so the rise starts with the swap's commit, not a frame after the cover showed at rest.
  useLayoutEffect(() => {
    if (lastSong.current === track.id) {
      return;
    }
    lastSong.current = track.id;
    if (decorate) {
      change.set(1);
      change.set(withTiming(0, SONG_RISE));
    }
  }, [change, decorate, track.id]);
  const riseStyle = useAnimatedStyle(() => ({
    opacity: interpolate(change.get(), [0.55, 1], [1, 0], Extrapolation.CLAMP),
    transform: [{ translateY: change.get() * 46 }, { scale: 1 - change.get() * 0.07 }],
  }));
  const rollStyle = useAnimatedStyle(() => ({
    opacity: interpolate(change.get(), [0, 0.6], [1, 0], Extrapolation.CLAMP),
    transform: [{ translateY: change.get() * 10 }],
  }));

  const hidden = isCover ? 'auto' : 'no-hide-descendants';
  return (
    <View style={b.fill}>
      <GestureDetector gesture={dismissGesture}>
        <View style={b.fill}>
          {/* The top card's glass, under the cover, so the cover lands on it as it flies to the thumb. */}
          <Animated.View pointerEvents="none" style={[b.cardGlass, glassFill(c), { top: pane.top + 6 }, cardGlassStyle]} />
          <Header c={c} queueSource={queueSource} onClose={onClose} onOpenMenu={onOpenMenu} onLayout={onHeaderLayout} circleStyle={circleStyle} />
          <GestureDetector gesture={swipe.gesture}>
            <Animated.View
              pointerEvents={isCover ? 'auto' : 'none'}
              importantForAccessibility={hidden}
              onLayout={(event) => setRoom(Math.round(event.nativeEvent.layout.height) + 3 * gap)}
              style={[b.coverArea, swipe.style]}
            >
              <View ref={heroArtRef} onLayout={onHeroArtLayout} collapsable={false}>
                <Animated.View style={heroArtStyle}>
                  <Animated.View style={[{ borderRadius: ART_RADIUS, boxShadow: c.coverShadow }, riseStyle]}>
                    <HoldToView size={art} radius={ART_RADIUS} label={`Cover of ${track.title}`} onOpen={onViewCover}>
                      <AlbumArtwork track={track} size={art} radius={ART_RADIUS} full />
                    </HoldToView>
                    <View pointerEvents="none" style={[b.coverEdge, { borderColor: c.coverEdge }]} />
                  </Animated.View>
                </Animated.View>
              </View>
            </Animated.View>
          </GestureDetector>

          <View style={b.deck} onLayout={(event) => deckHeight.set(event.nativeEvent.layout.height)}>
            <View pointerEvents="none" style={b.deckGlassClip}>
              <Animated.View style={[b.deckGlass, glassFill(c), deckGlassStyle]} />
            </View>
            <Animated.View pointerEvents={isCover ? 'box-none' : 'none'} importantForAccessibility={hidden} style={restStyle}>
              <Animated.View style={rollStyle}>
                <Pressable accessibilityRole="button" accessibilityLabel={track.title} accessibilityHint="Opens song info" onPress={onOpenInfo}>
                  <View importantForAccessibility="no-hide-descendants">
                    <MarqueeText
                      text={track.title}
                      style={[b.title, { fontFamily: c.semibold, color: c.text }]}
                      paused={!isOpen || !isCover || !isPlaying}
                      fadeColor={c.glass}
                    />
                  </View>
                </Pressable>
                <View style={b.artistRow}>
                  <View style={b.links}>
                    {track.artist ? (
                      <Pressable accessibilityRole="link" accessibilityLabel={`Go to ${track.artist}`} hitSlop={LINK_SLOP} onPress={() => onOpenGroup('artist')} style={b.artistLink}>
                        <Text numberOfLines={1} style={[b.artist, { fontFamily: c.medium, color: c.text }]}>
                          {track.artist}
                        </Text>
                      </Pressable>
                    ) : (
                      <Text numberOfLines={1} style={[b.artist, { fontFamily: c.regular, color: c.muted }]}>
                        Unknown artist
                      </Text>
                    )}
                    {track.album ? (
                      <>
                        <Text style={[b.artist, b.dot, { fontFamily: c.regular, color: c.muted }]}>·</Text>
                        <Pressable accessibilityRole="link" accessibilityLabel={`Go to ${track.album}`} hitSlop={LINK_SLOP} onPress={() => onOpenGroup('album')} style={b.albumLink}>
                          <Text numberOfLines={1} style={[b.artist, { fontFamily: c.regular, color: c.muted }]}>
                            {track.album}
                          </Text>
                        </Pressable>
                      </>
                    ) : null}
                  </View>
                  <View style={b.heart}>
                    <FavoriteButton trackId={track.id} title={track.title} size={22} />
                  </View>
                </View>
                {error.length > 0 ? (
                  // Says why the song cannot play, in place of its audio details (they matter little then).
                  <View style={[b.errorRow, { backgroundColor: c.errSoft }]}>
                    <LensIcon name="alert" size={19} color={c.err} />
                    <Text accessibilityLiveRegion="polite" numberOfLines={1} style={[b.errorText, { fontFamily: c.medium, color: c.err }]}>
                      {error}
                    </Text>
                    {trackAfterSkip(1) ? (
                      <Pressable accessibilityRole="button" accessibilityLabel="Skip to the next song" onPress={() => onSkip(1)} style={[b.skip, { borderColor: c.err }]}>
                        <Text style={[b.skipText, { fontFamily: c.semibold, color: c.err }]}>Skip</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : audio || playCount !== null ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={[audio && [audio.format, audio.quality, ...audio.specs].filter(Boolean).join(', '), playCount !== null && formatPlayCount(playCount)]
                      .filter(Boolean)
                      .join('. ')}
                    accessibilityHint="Opens song info"
                    hitSlop={{ top: 8, bottom: 8 }}
                    onPress={onOpenInfo}
                    style={b.details}
                  >
                    {audio?.format ? (
                      <View style={[b.badge, { borderColor: c.faint }]}>
                        <Text style={[b.badgeText, { fontFamily: c.semibold, color: c.text }]}>{audio.format}</Text>
                      </View>
                    ) : null}
                    {audio?.quality ? <Text style={[b.meta, { fontFamily: c.semibold, color: c.text }]}>{audio.quality}</Text> : null}
                    {audio && audio.specs.length > 0 ? (
                      <Text numberOfLines={1} style={[b.meta, b.specs, { fontFamily: c.regular, color: c.muted }]}>
                        {audio.specs.join(' · ')}
                      </Text>
                    ) : null}
                    {playCount !== null ? (
                      <Text style={[b.meta, b.plays, { fontFamily: c.regular, color: c.muted }]}>{formatPlayCount(playCount)}</Text>
                    ) : null}
                  </Pressable>
                ) : hasDetailsRow ? (
                  <View style={b.details} />
                ) : null}
              </Animated.View>
              {spacer}
              {seekBar === 'waveform' ? (
                <LensSeek track={track} c={c} isOpen={isOpen} live={isOpen && isCover} decorate={decorate} onSeek={onSeek} />
              ) : (
                <ProgressSlider
                  fallbackDuration={track.duration}
                  onSeek={onSeek}
                  variant="full"
                  animate={isOpen && isCover}
                  look={seekBar}
                  tint={sliderTint}
                  timeStyle={sliderTime}
                />
              )}
              {spacer}
              <Transport
                c={c}
                isPlaying={isPlaying}
                isBuffering={isBuffering}
                shuffle={shuffle}
                repeatMode={repeatMode}
                onToggleShuffle={onToggleShuffle}
                onSkip={onSkip}
                onTogglePlayback={onTogglePlayback}
                onCycleRepeat={onCycleRepeat}
              />
              {showVolume && (
                <View style={b.volume}>
                  <VolumeSlider active={isOpen} />
                </View>
              )}
            </Animated.View>
            {spacer}
            <Bar
              c={c}
              trackId={track.id}
              mode={mode}
              hasLyrics={hasLyrics}
              upNextCount={upNextCount}
              screenWidth={width}
              sleepTimerEndsAt={sleepTimerEndsAt}
              sleepAtTrackEnd={sleepAtTrackEnd}
              onChooseMode={onChooseMode}
              onOpenSpeed={onOpenSpeed}
              onOpenSleepTimer={onOpenSleepTimer}
            />
          </View>
        </View>
      </GestureDetector>

      {(pane.shown || pane.kept) && (
        <Animated.View
          pointerEvents={isCover ? 'none' : 'box-none'}
          importantForAccessibility={isCover ? 'no-hide-descendants' : 'auto'}
          // The pane moves when the header is measured; the thumb moves with it.
          onLayout={onThumbLayout}
          style={[b.pane, { top: pane.top }, pane.style]}
        >
          <View style={b.topRow}>
            <Animated.View ref={thumbRef} onLayout={onThumbLayout} collapsable={false} style={[b.thumb, thumbStyle]}>
              <AlbumArtwork track={track} size={THUMB} radius={12} />
            </Animated.View>
            <View accessible accessibilityLabel={`${track.title}, ${track.artist ?? 'Unknown artist'}`} style={b.topCopy}>
              <View importantForAccessibility="no-hide-descendants">
                <MarqueeText text={track.title} style={[b.topTitle, { fontFamily: c.semibold, color: c.text }]} paused={!isOpen || isCover || !isPlaying} fadeColor={c.glass} />
              </View>
              <Text numberOfLines={1} style={[b.topArtist, { fontFamily: c.regular, color: c.muted }]}>
                {track.artist ?? 'Unknown artist'}
              </Text>
            </View>
            <PlayButton size={46} glyph={20} isPlaying={isPlaying} isBuffering={isBuffering} onPress={onTogglePlayback} />
            <MiniProgressLine fallbackDuration={track.duration} isPlaying={isPlaying} live={isOpen && !isCover} />
          </View>
          <Animated.View style={[b.fill, pane.shown === 'lyrics' && { marginHorizontal: -LYRIC_INSET }, pane.bodyStyle]}>
            <PaneLookProvider look={look}>{pane.content}</PaneLookProvider>
          </Animated.View>
        </Animated.View>
      )}
    </View>
  );
}

export function Header({
  c,
  queueSource,
  onClose,
  onOpenMenu,
  onLayout,
  circleStyle,
}: {
  c: LensColors;
  queueSource: string | null;
  onClose: () => void;
  onOpenMenu: () => void;
  onLayout?: PlayerBodyProps['onHeaderLayout'];
  /** Glass circles behind the buttons (Lyrics / Up Next). */
  circleStyle?: AnimStyle;
}) {
  return (
    <View onLayout={onLayout} style={b.header}>
      <HeaderButton c={c} icon="chevron" label="Collapse full player" onPress={onClose} circleStyle={circleStyle} />
      <View accessible accessibilityLabel={queueSource ? `Playing from ${queueSource}` : 'Now playing'} style={b.headerCopy}>
        {queueSource ? <Text style={[b.headerSmall, { fontFamily: c.regular, color: c.muted }]}>Playing from</Text> : null}
        <Text numberOfLines={1} style={[b.headerSource, { fontFamily: c.semibold, color: c.text }]}>
          {queueSource ?? 'Now playing'}
        </Text>
      </View>
      <HeaderButton c={c} icon="more" label="Song and player options" onPress={onOpenMenu} circleStyle={circleStyle} />
    </View>
  );
}

function HeaderButton({ c, icon, label, onPress, circleStyle }: { c: LensColors; icon: LensIconName; label: string; onPress: () => void; circleStyle?: AnimStyle }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress} style={b.headerButton}>
      {circleStyle && <Animated.View style={[b.circle, glassFill(c), circleStyle]} />}
      <LensIcon name={icon} size={25} color={c.text} />
    </Pressable>
  );
}

/** The neutral play circle: the same in the deck and the top card. */
export function PlayButton({
  size,
  glyph,
  isPlaying,
  isBuffering,
  onPress,
}: {
  size: number;
  glyph: number;
  isPlaying: boolean;
  isBuffering: boolean;
  onPress: () => void;
}) {
  // As chosen in Settings › Player (accent or neutral); the big one is lifted by its soft shadow.
  const play = usePlayerPlayButton();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={isPlaying ? 'Pause song' : 'Play song'}
      accessibilityState={{ busy: isBuffering }}
      hitSlop={Math.max(0, (48 - size) / 2)}
      onPress={onPress}
      style={[b.play, { width: size, height: size, borderRadius: size / 2, backgroundColor: play.background }, size >= 56 && { boxShadow: play.shadow }]}
    >
      {isBuffering ? (
        <ActivityIndicator color={play.glyph} size="small" />
      ) : (
        <LensIcon name={isPlaying ? 'pause' : 'play'} size={glyph} color={play.glyph} />
      )}
    </PressableScale>
  );
}

export function Transport({
  c,
  isPlaying,
  isBuffering,
  shuffle,
  repeatMode,
  onToggleShuffle,
  onSkip,
  onTogglePlayback,
  onCycleRepeat,
}: {
  c: LensColors;
  isPlaying: boolean;
  isBuffering: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  onToggleShuffle: () => void;
  onSkip: (direction: 1 | -1) => void;
  onTogglePlayback: () => void;
  onCycleRepeat: () => void;
}) {
  const repeatOn = repeatMode !== 'none';
  return (
    <View style={b.transport}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={shuffle ? 'Turn shuffle off' : 'Turn shuffle on'}
        accessibilityState={{ selected: shuffle }}
        onPress={onToggleShuffle}
        style={[b.mode, shuffle && { backgroundColor: c.accentSoft }]}
      >
        <LensIcon name="shuffle" size={23} color={shuffle ? c.accent : c.muted} />
      </PressableScale>
      <PressableScale accessibilityRole="button" accessibilityLabel="Previous song" onPress={() => onSkip(-1)} style={b.skipButton}>
        <LensIcon name="previous" size={31} color={c.text} />
      </PressableScale>
      <PlayButton size={68} glyph={28} isPlaying={isPlaying} isBuffering={isBuffering} onPress={onTogglePlayback} />
      <PressableScale accessibilityRole="button" accessibilityLabel="Next song" onPress={() => onSkip(1)} style={b.skipButton}>
        <LensIcon name="next" size={31} color={c.text} />
      </PressableScale>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={repeatMode === 'none' ? 'Repeat off' : repeatMode === 'all' ? 'Repeat all' : 'Repeat one'}
        accessibilityState={{ selected: repeatOn }}
        onPress={onCycleRepeat}
        style={[b.mode, repeatOn && { backgroundColor: c.accentSoft }]}
      >
        <LensIcon name="repeat" size={23} color={repeatOn ? c.accent : c.muted} />
        {repeatMode === 'single' && <Text style={[b.one, { fontFamily: c.semibold, color: c.accent }]}>1</Text>}
      </PressableScale>
    </View>
  );
}

export function Bar({
  c,
  trackId,
  mode,
  hasLyrics,
  upNextCount,
  screenWidth,
  sleepTimerEndsAt,
  sleepAtTrackEnd,
  onChooseMode,
  onOpenSpeed,
  onOpenSleepTimer,
}: {
  c: LensColors;
  trackId: string;
  mode: PlayerBodyProps['mode'];
  hasLyrics: boolean | null;
  /** Left out in the picker's still picture. */
  upNextCount?: number;
  screenWidth: number;
  sleepTimerEndsAt: number | null;
  sleepAtTrackEnd: boolean;
  onChooseMode: (mode: 'lyrics' | 'queue') => void;
  onOpenSpeed: () => void;
  onOpenSleepTimer: () => void;
}) {
  const speed = useTrackSpeed(trackId);
  const secondsLeft = useSecondsLeft(sleepTimerEndsAt);
  const sleep = sleepAtTrackEnd ? 'Song end' : secondsLeft > 0 ? formatSleepTimer(secondsLeft) : '';
  // Narrow phones (or a long sleep label) tighten the bar and drop "Off" and the words "Up Next" (its count stays), so all four fit.
  const compact = screenWidth < (sleep.length > 5 ? 420 : 384);
  return (
    <View accessibilityRole="toolbar" style={b.bar}>
      <BarButton
        c={c}
        compact={compact}
        icon="lyrics"
        label="Lyrics"
        on={mode === 'lyrics'}
        dim={hasLyrics === false}
        a11yLabel={hasLyrics === false ? 'Lyrics, none in this song' : 'Lyrics'}
        onPress={() => onChooseMode('lyrics')}
      />
      <BarButton
        c={c}
        compact={compact}
        label={`${speed}×`}
        set={speed !== 1}
        a11yLabel={`Speed for this song, ${speed} times`}
        onPress={() => {
          hapticSelection();
          onOpenSpeed();
        }}
      />
      <BarButton
        c={c}
        compact={compact}
        icon="moon"
        label={sleep || (compact ? '' : 'Off')}
        set={sleep.length > 0}
        a11yLabel={sleep ? `Sleep timer, ${sleepAtTrackEnd ? 'pauses when this song ends' : `${sleep} left`}` : 'Sleep timer, off'}
        onPress={() => {
          hapticSelection();
          onOpenSleepTimer();
        }}
      />
      <BarButton
        c={c}
        compact={compact}
        icon="queue"
        label={compact ? '' : 'Up Next'}
        count={upNextCount}
        on={mode === 'queue'}
        a11yLabel={upNextCount === undefined ? 'Up Next' : `Up Next, ${upNextCount} songs`}
        onPress={() => onChooseMode('queue')}
      />
    </View>
  );
}

function BarButton({
  c,
  compact,
  icon,
  label,
  count,
  on = false,
  set = false,
  dim = false,
  a11yLabel,
  onPress,
}: {
  c: LensColors;
  compact: boolean;
  icon?: LensIconName;
  label: string;
  count?: number;
  /** Lyrics or Up Next showing: the soft accent pill. */
  on?: boolean;
  /** A speed or sleep timer set: accent words. */
  set?: boolean;
  dim?: boolean;
  a11yLabel: string;
  onPress: () => void;
}) {
  const color = on || set ? c.accent : c.muted;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[b.barButton, compact && b.barButtonCompact, !icon && b.barSpeed, on && { backgroundColor: c.accentSoft }, dim && b.dim]}
    >
      {icon && <LensIcon name={icon} size={19} color={color} />}
      {label.length > 0 && (
        <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={[b.barLabel, { fontFamily: c.medium, color }]}>
          {label}
        </Text>
      )}
      {count !== undefined && (
        <View style={[b.count, { backgroundColor: on ? c.accent : c.faint }]}>
          <Text maxFontSizeMultiplier={1.15} style={[b.countText, { fontFamily: c.semibold, color: on ? c.bg : c.text }]}>
            {count}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export const b = StyleSheet.create({
  fill: {
    flex: 1,
  },
  header: {
    ...PLAYER_HEADER,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    ...StyleSheet.absoluteFill,
    borderRadius: 22,
    borderWidth: 1,
  },
  headerCopy: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  headerSmall: {
    fontWeight: 'normal',
    fontSize: 12,
    lineHeight: 15,
  },
  headerSource: {
    fontWeight: 'normal',
    fontSize: 15,
    lineHeight: 19,
  },
  cardGlass: {
    position: 'absolute',
    left: -12,
    right: -12,
    height: 80,
    borderRadius: 26,
    borderWidth: 1,
  },
  coverArea: {
    flex: 1,
    zIndex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  coverEdge: {
    ...StyleSheet.absoluteFill,
    borderRadius: ART_RADIUS,
    borderWidth: 1,
  },
  deck: {
    marginHorizontal: -12,
    paddingTop: 20,
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  deckGlassClip: {
    position: 'absolute',
    top: -OVERLAP,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: DECK_RADIUS,
    overflow: 'hidden',
  },
  deckGlass: {
    ...StyleSheet.absoluteFill,
    borderRadius: DECK_RADIUS,
    borderWidth: 1,
  },
  title: {
    fontWeight: 'normal',
    fontSize: 26,
    lineHeight: 31,
    letterSpacing: -0.57,
  },
  artistRow: {
    height: 26,
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  links: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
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
    fontWeight: 'normal',
    fontSize: 15.5,
    lineHeight: 21,
  },
  dot: {
    paddingHorizontal: 7,
  },
  heart: {
    marginRight: HEART_PULL,
  },
  details: {
    height: 22,
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingTop: 2,
    paddingBottom: 1,
  },
  badgeText: {
    fontWeight: 'normal',
    fontSize: 10.5,
    lineHeight: 13,
    letterSpacing: 0.7,
  },
  meta: {
    fontWeight: 'normal',
    fontSize: 13,
    lineHeight: 17,
  },
  specs: {
    flexShrink: 1,
  },
  plays: {
    marginLeft: 'auto',
  },
  errorRow: {
    height: 40,
    marginTop: 14,
    paddingLeft: 12,
    paddingRight: 6,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  errorText: {
    flex: 1,
    fontWeight: 'normal',
    fontSize: 14,
  },
  skip: {
    height: 30,
    paddingHorizontal: 14,
    borderRadius: 15,
    borderWidth: 1.5,
    justifyContent: 'center',
  },
  skipText: {
    fontWeight: 'normal',
    fontSize: 13.5,
  },
  // Pulled out by the shuffle and repeat buttons' padding, so their icons line up with the title.
  transport: {
    height: 78,
    marginTop: 12,
    marginHorizontal: -16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mode: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  one: {
    position: 'absolute',
    right: 9,
    bottom: 8,
    fontWeight: 'normal',
    fontSize: 9.5,
    lineHeight: 11,
  },
  skipButton: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  play: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  volume: {
    marginTop: 4,
  },
  // Pulled out by the buttons' padding, so Lyrics and Up Next line up with the title.
  bar: {
    height: 50,
    marginTop: 10,
    marginHorizontal: -14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  barButton: {
    height: 40,
    flexShrink: 1,
    minWidth: 0,
    paddingHorizontal: 11,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  barButtonCompact: {
    paddingHorizontal: 9,
  },
  barSpeed: {
    minWidth: 48,
    justifyContent: 'center',
  },
  barLabel: {
    flexShrink: 1,
    fontWeight: 'normal',
    fontSize: 13.5,
    fontVariant: ['tabular-nums'],
  },
  count: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    fontWeight: 'normal',
    fontSize: 11.5,
    lineHeight: 14,
  },
  dim: {
    opacity: 0.4,
  },
  pane: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: PANE_BOTTOM,
  },
  topRow: {
    height: 80,
    marginTop: 6,
    marginHorizontal: -12,
    paddingHorizontal: 14,
    paddingBottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  thumb: {
    borderRadius: 12,
  },
  topCopy: {
    flex: 1,
    minWidth: 0,
  },
  topTitle: {
    fontWeight: 'normal',
    fontSize: 17,
    lineHeight: 22,
  },
  topArtist: {
    fontWeight: 'normal',
    fontSize: 14,
    lineHeight: 19,
  },
});
