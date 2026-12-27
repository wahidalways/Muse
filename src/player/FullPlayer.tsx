import { memo, useCallback, useContext, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  PixelRatio,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Pressable } from '../components/Pressable';
import { useFirstLayout } from '../utils/useFirstLayout';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  ReduceMotion,
  cancelAnimation,
  interpolate,
  Extrapolation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import type { MusicTrack, RepeatMode } from '../types';
import { AlbumArtwork, generatedArtHue } from '../components/AlbumArtwork';
import {
  ControlIcon,
  PlaybackGlyph,
  usePlayerPlayButton,
} from '../components/icons';
import { FavoriteButton } from '../components/FavoriteButton';
import { MarqueeText } from '../components/MarqueeText';
import { PageVisible } from '../components/TabLayer';
import { PressableScale } from '../components/PressableScale';
import { showToast } from '../components/Toast';
import { EASE_OUT, project, rubberband } from '../motion/motion';
import { SongStage, useSongChange } from './SongStage';
import { ProgressSlider, useFillStyle, useSmoothProgress } from './progress';
import { PLAYER_SETTLE_MS, SHEET_OPAQUE_AT, settlePlayer, sheetTravel, type PlayerTransition } from './playerTransition';
import { CARD_RADIUS, MINI_ART_RADIUS } from './MiniPlayer';
import { useAppStyles } from '../theme/styles';
import { AudioSeal, PlayTally } from './DetailsMarks';
import { formatPlayCount, formatSleepTimer, summarizeAudio } from '../utils/format';
import { getLyrics } from '../../modules/muse-audio-metadata';
import { cachedAudioDetails, readAhead, readAudioDetails } from './readAhead';
import { cachedCoverColor, coverColor, useSongCover } from '../library/covers';
import { tintTones, washImage, type CoverColor } from '../theme/dynamicAccent';
import { HoldToView } from '../components/HoldToView';
import { openCoverViewer } from '../components/CoverSheets';
import { ThemeContext } from '../theme/theme';
import { usePreferences, useSeekBar, useVolumeBar, type PlayerSkin } from '../settings/preferences';
import { groupKeyFor } from '../library/browse';
import { parseLyrics, type Lyrics } from '../library/lyrics';
import { getPlaybackController } from '../playback/PlaybackController';
import type { MoreRoute } from '../screens/MoreTab';
import { VOLUME_ROOM, VolumeSlider, canShowVolumeSlider } from './VolumeSlider';
import { hapticImpact, hapticSelection } from '../utils/haptics';
import { SPEED_OPTIONS, setTrackSpeed, useTrackSpeed } from '../library/trackSpeeds';
import { MINIMAL_TITLE_LINES, minimalTitleSize, minimalTitleStyle } from './minimalType';
import { HideView } from '../../modules/muse-audio-metadata/views';

import { Sheet, SheetRow } from '../components/Sheet';
import { SongMenu } from '../components/SongMenu';
import { useSecondsLeft } from './useSecondsLeft';
import { LyricsView } from './LyricsView';
import { QueuePane } from './QueuePane';
import { playerSwipeEnabled } from './UpNextList';
import { VinylDisc } from './VinylDisc';
import { useCoverColor } from './skins/useCoverColor';
import { PlayerSkinSheet, skinLabel } from './PlayerSkinSheet';
import { GROUP_GAP_MAX, SEEK_EVEN, classicArtSize, volumeDrop } from './playerFrame';
import { LensSeek } from './skins/lens/LensSeek';
import { lensColors, withAlpha } from './skins/lens/look';
import { useBodySkin } from './skins/registry';
import type { PlayerBodyProps } from './skins/types';

// The player's root: the native box that leaves drawing while closed (fix C), animated like an Animated.View.
const AnimatedHideView = Animated.createAnimatedComponent(HideView);

// Module scope: layout-animation builders are not rebuilt on every render.
/**
 * A new song's wash blends over the last one's, like the light changing: the new one rises early and
 * the old lets go late, so the blend never dips through the plain background, whichever is drawn on top.
 */
const WASH_IN = FadeIn.duration(800).easing(Easing.out(Easing.cubic));
const WASH_OUT = FadeOut.duration(800).easing(Easing.in(Easing.cubic));
/** A song's details land after its title (they are read once it shows): they fade in rather than pop. */
const META_IN = FadeIn.duration(200).easing(EASE_OUT);
/** The playing song's details are read this long after it starts: long enough that quick skips read only the last. */
const DETAILS_EARLY_MS = 250;
/** Below this a cover is close to grey, so the background stays plain. */
export const MIN_TINT_COLORFULNESS = 0.12;
// shortcut: one sheet closing and the next opening can clash on Android, so the next waits this long; switch to a single sheet with pages if it ever flickers.
const SHEET_HANDOFF_MS = 260;
/** Side padding of the player; the big cover's position is measured inside it. */
const SHEET_PADDING = 24;
/** Artwork size while paused, as in Apple Music: it settles back on play. */
const PAUSED_ARTWORK_SCALE = 0.86;
/** A soft spring with a little give, for the artwork growing and shrinking. */
const ARTWORK_SPRING = { duration: 500, dampingRatio: 0.72, reduceMotion: ReduceMotion.System } as const;
/** Cover to Lyrics / Up Next and back: the cover flies to (or from) the top row. */
const MODE_TIMING = { duration: 340, easing: Easing.bezier(0.3, 0.9, 0.25, 1), reduceMotion: ReduceMotion.System } as const;
/** Up Next is built this long after the first open, once the opening's last motion is over (Sleeve's obi lands
 * 260 ms after the player settles). Built at the settle, its ~290 views landed mid-drop: two 30 ms frames. */
const QUEUE_BUILD_MS = PLAYER_SETTLE_MS + 290;
/** The record turns once in this long: slow, like a calm 33. */
const VINYL_TURN_MS = 7200;
/** Minimal type's title is already display size, so the phone's text size grows it at most this much. */
const MINIMAL_FONT_SCALE = 1.3;
/** The record fills this share of the space a cover would. */
const VINYL_SHARE = 0.92;
/** The top row's cover in Lyrics and Up Next. */
const THUMB = 56;

const PIXEL = PixelRatio.get();
/**
 * Whole device pixels for a slide. Skia keeps a blurred shadow per subpixel offset, so a sheet moving by
 * fractions of a pixel left it a new copy of every shadow on the sheet each frame, held until its budget filled.
 * Above its users: a worklet takes the values it names when it is declared.
 */
function toPixel(value: number) {
  'worklet';
  return Math.round(value * PIXEL) / PIXEL;
}

/**
 * The sheet's top edge: the mini card's top at 0, the screen top at 1. At
 * module scope, so the morph's animated styles keep the same worklet across
 * renders (a new one each render rebuilt them, mid-morph included).
 */
function sheetTop(open: number, transition: PlayerTransition, windowHeight: number) {
  'worklet';
  return toPixel(interpolate(open, [0, 1], [sheetTravel(transition, windowHeight), 0], Extrapolation.EXTEND));
}

type PlayerMode = 'cover' | 'lyrics' | 'queue';

/**
 * The full player, as a sheet over the app. It stays mounted (invisible
 * while closed) so opening never waits for it to build.
 *
 * It morphs out of the mini player, as in Apple Music: the sheet grows from
 * the mini card and the cover flies up into place, all driven by one shared
 * progress value (see playerTransition.ts). Drags move it with the finger
 * and hand the release velocity to the spring, so a flick finishes and a
 * slow drag settles back. Sideways drags on the artwork change the song.
 *
 * The bar at the bottom turns the player into Lyrics or Up Next in place:
 * the cover flies to a small top row and the words or the queue fill the
 * rest. Four skins (Settings › Appearance › Player skin) lay out the same
 * parts differently. All motion runs on the UI thread, transform and
 * opacity only, and nothing animates while the player is closed.
 */
export const FullPlayer = memo(function FullPlayer({
  track,
  queue,
  currentIndex,
  isPlaying,
  isBuffering,
  shuffle,
  repeatMode,
  error,
  isOpen,
  onOpenChange,
  transition,
  plays,
  showAudioDetails,
  onOpenGroup,
  onTogglePlayback,
  onPrevious,
  onNext,
  onToggleShuffle,
  onCycleRepeat,
  onSeek,
  onSelectQueueTrack,
  onMoveQueueItem,
  onRemoveFromQueue,
  onOpenSleepTimer,
  onOpenEqualizer,
  onDeleteTrack,
  trackAfterSkip,
  queueSource,
  equalizerPreset,
  sleepTimerEndsAt,
  sleepAtTrackEnd,
  recentTracks,
}: {
  track: MusicTrack;
  queue: MusicTrack[];
  currentIndex: number;
  isPlaying: boolean;
  isBuffering: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  error: string;
  /** Open or closed as the app sees it; the morph animates to match. */
  isOpen: boolean;
  /** A drag or the close button asks to open or close. */
  onOpenChange: (open: boolean) => void;
  transition: PlayerTransition;
  /** How often each song was played, by its id. */
  plays: ReadonlyMap<string, number>;
  /** Format, bitrate and sample rate under the artist (Settings). */
  showAudioDetails: boolean;
  /** Opens the artist's or album's page (the player closes first). */
  onOpenGroup: (route: MoreRoute) => void;
  onTogglePlayback: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onSeek: (ratio: number) => void;
  onSelectQueueTrack: (index: number) => void;
  onMoveQueueItem: (from: number, to: number) => void;
  onRemoveFromQueue: (index: number) => void;
  onOpenSleepTimer: () => void;
  /** Shows the Equalizer page, which the player reveals as it closes. */
  onOpenEqualizer: () => void;
  /** Deletes the song's file, from the menu. */
  onDeleteTrack: (track: MusicTrack) => void;
  /** The song a skip would land on, or null when Previous would restart. */
  trackAfterSkip: (direction: 1 | -1) => MusicTrack | null;
  /** Where the queue came from, for "Playing from". Null when unknown. */
  queueSource: string | null;
  /** The equalizer preset's name, shown in the player options. */
  equalizerPreset: string;
  sleepTimerEndsAt: number | null;
  /** The sleep timer pauses at the end of this song. */
  sleepAtTrackEnd: boolean;
  /** Recently played songs, newest first, for Up Next's history. */
  recentTracks: MusicTrack[];
}) {
  const styles = useAppStyles();
  const { width: windowWidth, height: windowHeight, fontScale: windowFontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const playButton = usePlayerPlayButton();
  const preferences = usePreferences();
  const skin: PlayerSkin = preferences.playerSkin;
  const seekBar = useSeekBar(skin);
  const volumeBar = useVolumeBar(skin);
  const reduceMotion = useReducedMotion();
  // One menu for the song and the player: 'actions', or straight on 'info'.
  const [menu, setMenu] = useState<'actions' | 'info' | null>(null);
  const [sheet, setSheet] = useState<'speed' | 'skin' | null>(null);
  // Lyrics or Up Next in place of the cover. Closing the player goes back to the cover.
  const [mode, setMode] = useState<PlayerMode>('cover');
  /** The pane on screen: stays set while it fades out, so it does not go blank. */
  const [pane, setPane] = useState<Exclude<PlayerMode, 'cover'> | null>(null);
  // Up Next's list is built a beat after the player first opens, then kept (hidden,
  // and still while away): built on the tap, its rows held the JS thread, the
  // cover's flight started late and the songs came in long after it landed.
  const [queueKept, setQueueKept] = useState(false);
  if (!isOpen && (menu || sheet || mode !== 'cover' || pane)) {
    setMenu(null);
    setSheet(null);
    setMode('cover');
    setPane(null);
  }
  if (mode !== 'cover' && pane !== mode) {
    setPane(mode);
  }
  // Song changes (swipes on the cover, the skip buttons, a song ending) hand off: the old song stays until the
  // new one is ready, then slides out as the new one slides in (each skin wraps its picture and words in a
  // SongStage). The cover, title and everything about the song follow `shown`.
  const swipe = useSongChange({ track, onNext, onPrevious, trackAfterSkip, still: !isOpen || mode !== 'cover', fadeOnly: reduceMotion });
  const shown = swipe.shownTrack;
  // Song info in the menu counts plays whether or not the setting shows them; null = not shown under the artist.
  const totalPlays = plays.get(shown.id) ?? 0;
  const playCount = preferences.showPlayCount ? totalPlays : null;
  // Where the song on screen sits in the queue: its "7 of 15" and "next up" change with it, not ahead of it.
  const shownAt = shown.id === track.id ? currentIndex : queue.findIndex((song) => song.id === shown.id);
  const shownIndex = shownAt >= 0 ? shownAt : currentIndex;
  const showVolume = preferences.showVolumeSlider && canShowVolumeSlider();
  // Every skin keeps the slider's room even while it is off, so turning it on or off moves nothing; only where it
  // can never appear is there no room for it.
  const volumeRoom = canShowVolumeSlider();
  const { theme } = useContext(ThemeContext);
  const artworkSize = classicArtSize(windowWidth, windowHeight, insets, volumeRoom ? VOLUME_ROOM : 0);
  const bodyTop = 18 + insets.top;
  // The title sits with the seek bar and buttons (Classic, Full-bleed, Vinyl). The room between the picture
  // and the title, with the gaps shut, opens title-seek, seek-buttons and buttons-bar first; the rest stays above the title.
  const [heroSpare, setHeroSpare] = useState(0);
  /** Minimal type: the title's box, above the credits; its size is the biggest that fits. */
  const [minimalRoom, setMinimalRoom] = useState(0);
  // The spacer above the title can't go below 0, so when the open gaps leave too little room the words run past
  // the hero area instead; how far they run is taken off, or the gaps would stay open (and the layout would
  // depend on the skin you came from).
  const heroFit = useRef({ spacer: 0, area: 0, wordsEnd: 0 });
  const fitFrame = useRef(0);
  const fitHero = (part: Partial<typeof heroFit.current>) => {
    Object.assign(heroFit.current, part);
    // One answer per layout: its three reports (area, spacer, words) arrive one by one, and an answer from half
    // of them moved the gaps, which moved the reports again.
    cancelAnimationFrame(fitFrame.current);
    fitFrame.current = requestAnimationFrame(() => {
      const { spacer, area, wordsEnd } = heroFit.current;
      const next = Math.round(spacer - (area > 0 ? Math.max(0, wordsEnd - area) : 0)) + 3 * groupGap;
      // Pixel snapping measures the same room a fraction apart from one layout to the next; on a rounding edge
      // that flipped the gaps a dp each way, over and over (the player shook). Under 2 dp is not a change.
      setHeroSpare((now) => (Math.abs(next - now) < 2 ? now : next));
    });
  };
  useEffect(() => () => cancelAnimationFrame(fitFrame.current), []);
  // Full-bleed's picture stops at the screen's width, so a tall phone leaves much more room: it is shared evenly
  // four ways (above the title and the three gaps), so the title neither hugs the picture nor floats off it.
  const groupGap =
    skin === 'minimal' ? 0 : skin === 'bleed' ? Math.round(Math.max(0, heroSpare) / 4) : Math.round(Math.min(GROUP_GAP_MAX, Math.max(0, heroSpare / 3)));
  const groupSpacer = groupGap > 0 ? <View style={{ height: groupGap }} /> : null;
  // Each skin's main picture, and its size: the cover, the whole width or the record (Minimal type has none).
  /** Where the header ends, its margins included: Lyrics and Up Next start there, and Full-bleed reaches above it. */
  const [headerBottom, setHeaderBottom] = useState(68);
  const bleedSize = Math.round(Math.min(windowWidth, artworkSize + bodyTop + headerBottom));
  // A designed skin (Sleeve, Instrument, Lens) draws its own body and says how big its cover is.
  const bodySkin = useBodySkin(skin);
  const bodyVisual = bodySkin ? bodySkin.visual(windowWidth - 2 * SHEET_PADDING, artworkSize) : null;
  const visualSize = bodyVisual
    ? bodyVisual.size
    : skin === 'bleed'
      ? bleedSize
      : skin === 'vinyl'
        ? Math.round(artworkSize * VINYL_SHARE)
        : artworkSize;
  const heroRadius = Math.min(24, Math.max(10, artworkSize * 0.085));
  /** The flying cover is drawn as big as a designed skin's own, so both show one picture: at two sizes each song's was read and sent to the GPU twice. */
  const flySize = bodyVisual ? visualSize : artworkSize;
  /** Its corners at that size, so it lands with the skin's own. */
  const flyRadius = bodyVisual
    ? bodyVisual.radius
    : skin === 'bleed'
      ? 0
      : skin === 'vinyl'
        ? flySize / 2
        : heroRadius;

  // ---------------------------------------------------------------------------
  // Morph from the mini player. `progress`: 0 mini, 1 full, a little over 1
  // while rubber-banding up.

  const { progress } = transition;

  // Taps, back and the Equalizer button. Drags settle the spring themselves
  // (with their velocity) and set `target` first, so this does not restart it.
  useEffect(() => {
    if (transition.target.get() !== (isOpen ? 1 : 0)) {
      settlePlayer(transition, isOpen);
    }
  }, [isOpen, transition]);

  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  useEffect(() => {
    if (!isOpen || queueKept) {
      return;
    }
    const timer = setTimeout(() => setQueueKept(true), QUEUE_BUILD_MS);
    return () => clearTimeout(timer);
  }, [isOpen, queueKept]);

  // Where this player sits in the window, to place the mini player's
  // window-measured rects in its own coordinates.
  const rootRef = useRef<ComponentRef<typeof View>>(null);
  const measureOrigin = useCallback(() => {
    rootRef.current?.measureInWindow((x, y) => transition.origin.set({ x, y }));
  }, [transition]);

  // Unmounted while open (its last song removed): the app must not stay receded.
  useEffect(
    () => () => {
      transition.target.set(0);
      transition.progress.set(0);
    },
    [transition],
  );

  const dragStart = useSharedValue(1);
  const dismissPan = usePanGesture({
    // Off while a song is dragged in Up Next, so the player holds still.
    enabled: playerSwipeEnabled,
    // Downward drags only, and only once clearly vertical.
    activeOffsetY: 12,
    failOffsetX: [-14, 14],
    onActivate: () => {
      'worklet';
      dragStart.set(progress.get());
    },
    onUpdate: (event) => {
      'worklet';
      const travel = sheetTravel(transition, windowHeight);
      const next = dragStart.get() - event.translationY / travel;
      // Past fully open it resists, like the edge of a scroll view.
      progress.set(
        next <= 1
          ? Math.max(0, next)
          : 1 + rubberband((next - 1) * travel, windowHeight) / travel,
      );
    },
    onDeactivate: (event) => {
      'worklet';
      const travel = sheetTravel(transition, windowHeight);
      const projected = event.translationY + project(event.velocityY);
      const shouldClose = !event.canceled && projected > travel * 0.3;
      settlePlayer(transition, !shouldClose, -event.velocityY / travel);
      if (shouldClose) {
        scheduleOnRN(hapticImpact);
        scheduleOnRN(onOpenChange, false);
      }
    },
  });

  const rootStyle = useAnimatedStyle(() => ({
    // Fully closed draws nothing, so the hidden player costs no frames.
    opacity: progress.get() > 0.001 ? 1 : 0,
  }));
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 1], [0, 0.45], Extrapolation.CLAMP),
  }));
  // The card grows out of the mini player: its width, corners and top edge at
  // 0, the full screen at 1. Scaled, not resized, so nothing relays out.
  const cardStyle = useAnimatedStyle(() => {
    const open = progress.get();
    const card = transition.miniCard.get();
    const hasCard = card.width > 0;
    const startScale = hasCard ? card.width / windowWidth : 1;
    const startShift = hasCard
      ? card.x - transition.origin.get().x + card.width / 2 - windowWidth / 2
      : 0;
    const scaleX = interpolate(open, [0, 1], [startScale, 1], Extrapolation.CLAMP);
    // Transform and opacity only: corners stay fixed (sheetLayout.card), as an
    // animated radius waits behind React and stutters while the player opens.
    return {
      opacity: interpolate(open, [0, SHEET_OPAQUE_AT], [0, 1], Extrapolation.CLAMP),
      transform: [
        { translateY: sheetTop(open, transition, windowHeight) },
        { translateX: interpolate(open, [0, 1], [startShift, 0], Extrapolation.CLAMP) },
        { scaleX },
      ],
    };
  });
  // The controls ride the sheet and fade in once it is mostly open.
  const contentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0.45, 0.95], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: sheetTop(progress.get(), transition, windowHeight) }],
  }));

  // Where the big picture and the top row's cover rest, measured against the
  // player body, which never moves: the sliding layer around it would add
  // its own offset.
  const bodyRef = useRef<ComponentRef<typeof View>>(null);
  const heroArtRef = useRef<ComponentRef<typeof View>>(null);
  const thumbRef = useRef<ComponentRef<typeof View>>(null);
  const heroArt = useSharedValue({ x: 0, y: 0, size: 0 });
  const thumb = useSharedValue({ x: 0, y: 0, size: 0 });
  const measureHeroArt = useCallback(() => {
    const body = bodyRef.current;
    if (body) {
      heroArtRef.current?.measureLayout(body, (x, y, width) => {
        heroArt.set({ x: SHEET_PADDING + x, y: bodyTop + y, size: width });
      });
    }
  }, [bodyTop, heroArt]);
  // Minimal type has no picture: the opening cover must not fly to where the last skin's was.
  useEffect(() => {
    if (skin === 'minimal') {
      heroArt.set({ x: 0, y: 0, size: 0 });
    }
  }, [heroArt, skin]);
  const measureThumb = useCallback(() => {
    const body = bodyRef.current;
    if (body) {
      thumbRef.current?.measureLayout(body, (x, y, width) => {
        thumb.set({ x: SHEET_PADDING + x, y: bodyTop + y, size: width });
      });
    }
  }, [bodyTop, thumb]);

  // ---------------------------------------------------------------------------
  // Audio details and play count, under the artist (both from Settings).
  // Details are read from the file only while the player is open.

  /**
   * Runs a read once the player has finished opening (at once if it already
   * has): a result landing mid-way re-rendered the player and the opening
   * stuttered. Returns the cancel.
   */
  const afterOpening = useCallback(
    (read: () => void) => {
      const timer = setTimeout(read, transition.progress.get() < 0.999 ? PLAYER_SETTLE_MS : 0);
      return () => clearTimeout(timer);
    },
    [transition],
  );
  const [audioDetails, setAudioDetails] = useState<{ trackId: string; summary: ReturnType<typeof summarizeAudio> } | null>(
    null,
  );
  const audioDetailsFor = audioDetails?.trackId;
  // Lyrics saved in the file, read only while the player is open.
  const [lyrics, setLyrics] = useState<{ trackId: string; lyrics: Lyrics | null } | null>(null);
  const lyricsFor = lyrics?.trackId;
  const lyricsKnown = lyrics?.trackId === shown.id;
  const trackLyrics = lyricsKnown ? lyrics.lyrics : null;
  const hasNoLyrics = lyricsKnown && trackLyrics === null;
  // The Lyrics button keeps the last song's look until this song's lyrics are read: no flicker on a song change.
  const lyricsLook = lyricsKnown ? { has: trackLyrics !== null, synced: trackLyrics?.synced ?? null } : null;
  const [lastLyricsLook, setLastLyricsLook] = useState(lyricsLook);
  if (lyricsLook && (lyricsLook.has !== lastLyricsLook?.has || lyricsLook.synced !== lastLyricsLook.synced)) {
    setLastLyricsLook(lyricsLook);
  }
  const shownLyricsLook = lyricsLook ?? lastLyricsLook;
  const seekToSeconds = useCallback(
    (seconds: number) => {
      const { duration } = getPlaybackController().getProgress();
      if (duration > 0) {
        onSeek(Math.min(1, seconds / duration));
      }
    },
    [onSeek],
  );

  // The cover's color, for the hint of it behind the player. It
  // follows the cover the song shows: one chosen in Change cover, or the file's.
  const ownCover = useSongCover(shown.id);
  // Muse art (everywhere, or chosen for this song) has a known colour, so no cover is read for it.
  const showsMuseArt = preferences.artworkStyle === 'generated' || ownCover?.kind === 'muse';
  const coverKey = `${shown.id}|${ownCover?.kind === 'image' ? ownCover.uri : ''}|${preferences.bestFileCover}`;
  const [coverTint, setCoverTint] = useState<{ key: string; color: CoverColor | null } | null>(null);
  const tintFor = coverTint?.key;
  // The song's audio details, lyrics and cover colour, read once per song (reopening re-renders nothing)
  // and landed together: three separate landings re-rendered the whole player three times as a song starts.
  useEffect(() => {
    const wantsDetails = showAudioDetails && audioDetailsFor !== shown.id;
    const wantsLyrics = lyricsFor !== shown.id;
    const wantsTint = preferences.coverBackground && !showsMuseArt && tintFor !== coverKey;
    if (!isOpen || (!wantsDetails && !wantsLyrics && !wantsTint)) {
      return;
    }
    let isActive = true;
    // Read at once (the reads run off the JS thread) while the player opens; land once it has opened.
    let landing: (() => void) | null = null;
    let opened = false;
    void Promise.all([
      wantsDetails ? readAudioDetails(shown.id) : null,
      wantsLyrics ? getLyrics(shown.id).catch(() => null) : null,
      wantsTint ? coverColor(shown.id).catch(() => null) : null,
    ]).then(([details, text, color]) => {
      landing = () => {
        if (wantsDetails) {
          setAudioDetails({ trackId: shown.id, summary: summarizeAudio(details, shown.filename) });
        }
        if (wantsLyrics) {
          const parsed = text ? parseLyrics(text) : null;
          setLyrics({ trackId: shown.id, lyrics: parsed && parsed.lines.length > 0 ? parsed : null });
        }
        if (wantsTint) {
          setCoverTint({ key: coverKey, color: color && color.colorfulness >= MIN_TINT_COLORFULNESS ? color : null });
        }
      };
      if (opened && isActive) {
        landing();
      }
    });
    const cancel = afterOpening(() => {
      opened = true;
      if (landing && isActive) {
        landing();
      }
    });
    return () => {
      isActive = false;
      cancel();
    };
  }, [afterOpening, audioDetailsFor, coverKey, isOpen, lyricsFor, preferences.coverBackground, showAudioDetails, showsMuseArt, shown.filename, shown.id, tintFor]);
  // The playing song's details are read as it starts, with the player closed too (a quick read of the file's
  // header), so opening the player shows them with the title. Quick skips read only where they stop.
  useEffect(() => {
    if (!showAudioDetails) {
      return;
    }
    const timer = setTimeout(() => void readAudioDetails(shown.id), DETAILS_EARLY_MS);
    return () => clearTimeout(timer);
  }, [showAudioDetails, shown.id]);
  // The songs either side, read ahead: a skip then shows its details, wash and board with the title, not after it.
  const nextId = queue[currentIndex + 1]?.id;
  const previousId = queue[currentIndex - 1]?.id;
  // Several quick skips land on a measured song. One string, so an equal list does not read again.
  const waveformIds =
    seekBar === 'waveform'
      ? [...queue.slice(currentIndex + 1, currentIndex + 5), ...queue.slice(Math.max(0, currentIndex - 1), currentIndex)].map((item) => item.id).join('\n')
      : '';
  const readsColor = preferences.coverBackground && preferences.artworkStyle !== 'generated';
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    return afterOpening(() =>
      readAhead([nextId, previousId].filter((id): id is string => id !== undefined), {
        details: showAudioDetails,
        color: readsColor,
      }, waveformIds.split('\n').filter(Boolean)),
    );
  }, [afterOpening, isOpen, nextId, previousId, readsColor, showAudioDetails, waveformIds]);
  // A colour read ahead (or for an earlier visit), until this song's own read lands.
  const aheadColor = preferences.coverBackground && !showsMuseArt && coverTint?.key !== coverKey ? cachedCoverColor(shown.id) : undefined;
  const tintColor = !preferences.coverBackground
    ? null
    : showsMuseArt
      ? { hue: generatedArtHue(shown, preferences.artSet) }
      : coverTint?.key === coverKey
        ? coverTint.color
        : aheadColor && aheadColor.colorfulness >= MIN_TINT_COLORFULNESS
          ? aheadColor
          : null;
  const tint = tintColor === null ? null : tintTones(tintColor, theme);
  // The wash shown: held while the next song's colour is read, so it blends from this one, never from nothing.
  const tintKnown = !preferences.coverBackground || showsMuseArt || coverTint?.key === coverKey || aheadColor !== undefined;
  const [wash, setWash] = useState(tint);
  if (tintKnown && (wash?.[0] ?? null) !== (tint?.[0] ?? null)) {
    setWash(tint);
  }
  // The record's light colour: read on its own, so it lands with the record, not with the song's details.
  const vinylColor = useCoverColor(shown, skin === 'vinyl');
  // See-through chips and lines that read on the tinted background.
  const chip = theme === 'light' ? 'rgba(25, 34, 24, 0.08)' : 'rgba(255, 255, 255, 0.12)';
  // Lyrics or Up Next showing: the accent's soft tint, as on the song playing in Up Next.
  const barOn = withAlpha(String(styles.libraryTrackTitleCurrent.color), theme === 'dark' ? 0.17 : 0.13, chip);
  const upNextCount = Math.max(0, queue.length - currentIndex - 1);

  const openGroup = (group: 'artist' | 'album') => {
    hapticSelection();
    onOpenGroup({ kind: 'group', group, key: groupKeyFor(shown, group) });
  };

  // This song's details: read for it, or read ahead before the skip.
  const aheadDetails = showAudioDetails && audioDetails?.trackId !== shown.id ? cachedAudioDetails(shown.id) : undefined;
  const audio = !showAudioDetails
    ? null
    : audioDetails?.trackId === shown.id
      ? audioDetails.summary
      : aheadDetails !== undefined
        ? summarizeAudio(aheadDetails, shown.filename)
        : null;
  // Details there as the song shows, or as the player opens, come with its title; only ones read after it fade in.
  const [metaStart, setMetaStart] = useState({ id: shown.id, open: isOpen, audio: audio !== null, plays: playCount !== null });
  if (metaStart.id !== shown.id || metaStart.open !== isOpen) {
    setMetaStart({ id: shown.id, open: isOpen, audio: audio !== null, plays: playCount !== null });
  }
  // Closed, nothing fades: no one sees it, and under the glass each faded frame redraws the window.
  const audioIn = !isOpen || (metaStart.id === shown.id && metaStart.audio) ? undefined : META_IN;
  const playsIn = !isOpen || (metaStart.id === shown.id && metaStart.plays) ? undefined : META_IN;

  // Starts at its resting size, so opening the player does not animate it.
  // Settings › Now Playing can keep it full size while paused.
  const shrinks = preferences.shrinkArtworkOnPause && !isPlaying;
  const artworkScale = useSharedValue(shrinks ? PAUSED_ARTWORK_SCALE : 1);
  useEffect(() => {
    artworkScale.set(withSpring(shrinks ? PAUSED_ARTWORK_SCALE : 1, ARTWORK_SPRING));
  }, [artworkScale, shrinks]);

  // 0: the cover; 1: Lyrics or Up Next. The pane's content unmounts once it has faded out.
  const modeProgress = useSharedValue(0);
  // Where it is heading. The bar's buttons start the flight on the press, before
  // React redraws for it (which took long enough to hold the cover still).
  const modeTarget = useRef(0);
  const flyMode = useCallback(
    (toPane: boolean) => {
      if (modeTarget.current === (toPane ? 1 : 0)) {
        return;
      }
      modeTarget.current = toPane ? 1 : 0;
      modeProgress.set(
        withTiming(toPane ? 1 : 0, MODE_TIMING, (finished) => {
          if (finished) {
            // Up Next chosen before it was built: it builds now the cover has landed.
            if (toPane) {
              scheduleOnRN(setQueueKept, true);
            } else {
              scheduleOnRN(setPane, null);
            }
          }
        }),
      );
    },
    [modeProgress],
  );
  useEffect(() => {
    if (!isOpen) {
      modeTarget.current = 0;
      modeProgress.set(0);
      return;
    }
    flyMode(mode !== 'cover');
  }, [flyMode, isOpen, mode, modeProgress]);
  // Back from Lyrics or Up Next shows the cover; Back again closes the player
  // (MuseApp). Added after MuseApp's listener, so it is asked first.
  useEffect(() => {
    if (!isOpen || mode === 'cover') {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      flyMode(false);
      setMode('cover');
      return true;
    });
    return () => subscription.remove();
  }, [flyMode, isOpen, mode]);
  const chooseMode = (wanted: Exclude<PlayerMode, 'cover'>) => {
    if (wanted === 'lyrics' && hasNoLyrics && mode !== 'lyrics') {
      showToast('No lyrics in this file', { detail: 'Lyrics in a song’s tags show up here', icon: 'lyrics' });
      return;
    }
    hapticSelection();
    const next = mode === wanted ? 'cover' : wanted;
    flyMode(next !== 'cover');
    setMode(next);
  };

  // The record turns while music plays and the player shows it; it holds its angle otherwise.
  const spin = useSharedValue(0);
  const spins = skin === 'vinyl' && isOpen && isPlaying && mode === 'cover' && !reduceMotion;
  useEffect(() => {
    if (spins) {
      const from = spin.get() % 360;
      spin.set(from);
      spin.set(withRepeat(withTiming(from + 360, { duration: VINYL_TURN_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never }), -1));
    } else {
      cancelAnimation(spin);
    }
    return () => cancelAnimation(spin);
  }, [spin, spins]);

  // The big picture: hidden while the opening flight shows it, and flying to
  // the top row (move and scale only) as Lyrics or Up Next comes in.
  const visualStyle = useAnimatedStyle(() => {
    const p = modeProgress.get();
    const hero = heroArt.get();
    const top = thumb.get();
    const canFly = hero.size > 0 && top.size > 0;
    const dx = canFly ? top.x + top.size / 2 - (hero.x + hero.size / 2) : 0;
    const dy = canFly ? top.y + top.size / 2 - (hero.y + hero.size / 2) : 0;
    const ratio = canFly ? top.size / hero.size : 1;
    const opening = hero.size !== 0 && progress.get() < 0.999;
    return {
      opacity: opening || p >= 0.999 ? 0 : 1,
      transform: [
        { translateX: dx * p },
        { translateY: dy * p },
        { scale: artworkScale.get() * (1 + (ratio - 1) * p) },
      ],
    };
  });
  // Everything else about the cover view fades as the pane comes in.
  const heroRestStyle = useAnimatedStyle(() => ({
    opacity: 1 - modeProgress.get(),
    transform: [{ translateY: toPixel(modeProgress.get() * 10) }],
  }));
  const paneStyle = useAnimatedStyle(() => ({
    opacity: interpolate(modeProgress.get(), [0.2, 1], [0, 1], Extrapolation.CLAMP),
  }));
  const paneBodyStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: toPixel((1 - modeProgress.get()) * 14) }],
  }));
  const thumbStyle = useAnimatedStyle(() => ({ opacity: modeProgress.get() >= 0.999 ? 1 : 0 }));

  // The cover in flight: from the mini player's cover to the big one, along
  // with the sheet. Drawn once at full size and scaled, so it stays sharp.
  // Its corners travel with it, from the mini cover's to the big one's: kept
  // fixed they shrank with the scale, so it landed square and then snapped round.
  const flyStyle = useAnimatedStyle(() => {
    const open = progress.get();
    const hero = heroArt.get();
    if (hero.size === 0 || open <= 0.001 || open >= 0.999) {
      return { opacity: 0, borderRadius: flyRadius, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] };
    }
    const mini = transition.miniArt.get();
    const origin = transition.origin.get();
    const hasMini = mini.width > 0;
    const heroCx = hero.x + hero.size / 2;
    const heroCy = hero.y + hero.size / 2 + sheetTop(open, transition, windowHeight);
    const landScale = (hero.size / flySize) * artworkScale.get();
    // Without a mini player on screen, it simply rides up with the sheet.
    const fromCx = hasMini ? mini.x - origin.x + mini.width / 2 : heroCx;
    const fromCy = hasMini ? mini.y - origin.y + mini.height / 2 : heroCy;
    const fromScale = hasMini ? mini.width / flySize : landScale;
    const scale = interpolate(open, [0, 1], [fromScale, landScale]);
    return {
      opacity: 1,
      // The radius seen on screen, over the scale this view is drawn at. A record stays round.
      borderRadius:
        hasMini && skin !== 'vinyl'
          ? interpolate(open, [0, 1], [MINI_ART_RADIUS, flyRadius * landScale]) / scale
          : flyRadius,
      transform: [
        { translateX: interpolate(open, [0, 1], [fromCx, heroCx]) - flySize / 2 },
        { translateY: interpolate(open, [0, 1], [fromCy, heroCy]) - flySize / 2 },
        { scale },
      ],
    };
  });

  const isCover = mode === 'cover';
  const overCover = skin === 'bleed' && isCover;
  // ---------------------------------------------------------------------------
  // The skin's picture and words.

  const heart = (
    <View style={styles.playerHeart}>
      <FavoriteButton trackId={shown.id} title={shown.title} size={22} />
    </View>
  );
  const artistLine = (
    <Text
      numberOfLines={1}
      style={styles.fullPlayerTrackArtist}
      accessibilityActions={[
        ...(shown.artist ? [{ name: 'artist', label: `Go to ${shown.artist}` }] : []),
        ...(shown.album ? [{ name: 'album', label: `Go to ${shown.album}` }] : []),
      ]}
      onAccessibilityAction={(event) =>
        openGroup(event.nativeEvent.actionName === 'album' ? 'album' : 'artist')
      }
    >
      {shown.artist ? (
        <Text style={styles.fullPlayerLink} onPress={() => openGroup('artist')}>
          {shown.artist}
        </Text>
      ) : (
        'Unknown artist'
      )}
      {shown.album ? (
        <>
          {'  ·  '}
          <Text style={styles.fullPlayerLink} onPress={() => openGroup('album')}>
            {shown.album}
          </Text>
        </>
      ) : null}
    </Text>
  );
  const metaColor = String(styles.fullPlayerTrackMeta.color);
  const metaLine =
    error.length > 0 ? (
      // A song that cannot play says so here, in the details' place, so nothing around it moves.
      <View style={styles.playerMetaRow}>
        <Text numberOfLines={1} accessibilityLiveRegion="polite" style={styles.playerMetaError}>
          {error}
        </Text>
        {trackAfterSkip(1) && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip to the next song"
            hitSlop={{ top: 14, bottom: 14, left: 8, right: 8 }}
            onPress={() => swipe.skip(1)}
          >
            <Text style={styles.playerMetaSkip}>Skip</Text>
          </Pressable>
        )}
      </View>
    ) : audio || playCount !== null ? (
      // A format badge, the quality, quiet specs, then plays right after them;
      // tap the row for the full Song info.
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[
          audio && [audio.format, audio.quality, ...audio.specs].filter(Boolean).join(', '),
          playCount !== null && formatPlayCount(playCount),
        ]
          .filter(Boolean)
          .join('. ')}
        accessibilityHint="Opens song info"
        hitSlop={{ top: 8, bottom: 8 }}
        onPress={() => {
          hapticSelection();
          setMenu('info');
        }}
        style={styles.playerMetaRow}
      >
        {audio ? (
          <Animated.View entering={audioIn} style={styles.playerMetaAudio}>
            <AudioSeal format={audio.format} quality={audio.quality} badgeColor={metaColor} />
            {audio.specs.length > 0 ? (
              <Text numberOfLines={1} style={[styles.fullPlayerTrackMeta, styles.playerMetaSpecs]}>
                {audio.specs.join(' · ')}
              </Text>
            ) : null}
          </Animated.View>
        ) : null}
        {/* The file on the left, your listening at the right end, under the heart; the specs give way first. */}
        {playCount !== null ? (
          <Animated.View entering={playsIn} style={styles.playerMetaPlays}>
            <PlayTally count={playCount} />
          </Animated.View>
        ) : null}
      </Pressable>
    ) : (
      // Its place, kept while the details are read and when they are off, so the words above never shift.
      <View style={styles.playerMetaRow} />
    );
  // The heart is centred on the title and artist, not the details under them, so it stays put when they are off.
  const titleRow = (
    <View style={[styles.fullPlayerTrackBlock, skin === 'bleed' && styles.playerBleedInfo]}>
      <View style={styles.fullPlayerTrackInfo}>
        <View style={styles.fullPlayerTrackCopy}>
          <MarqueeText
            text={shown.title}
            style={[styles.fullPlayerTrackTitle, skin === 'bleed' && styles.playerBleedTitle]}
            paused={!isOpen || !isCover || !isPlaying}
            // Then "…", as the mini player: a title that scrolls on keeps the open player drawing every frame.
            passes={1}
          />
          {artistLine}
        </View>
        {heart}
      </View>
      {metaLine}
    </View>
  );
  // The cover exactly as stored (never the small list copy), and held for a second to see it full size.
  const visualRadius = skin === 'bleed' ? 0 : skin === 'vinyl' ? visualSize / 2 : heroRadius;
  const visual = (
    <HoldToView
      size={visualSize}
      radius={visualRadius}
      // Full-bleed runs off the screen's edges, so its ring sits just inside.
      inside={skin === 'bleed'}
      label={`Cover of ${shown.title}`}
      onOpen={() => openCoverViewer(shown)}
    >
      {skin === 'vinyl' ? (
        <VinylDisc track={shown} size={visualSize} spin={spin} color={vinylColor} />
      ) : (
        <AlbumArtwork track={shown} size={visualSize} radius={skin === 'bleed' ? visualRadius : undefined} full />
      )}
    </HoldToView>
  );
  const visualBlock = (
    <View
      ref={heroArtRef}
      onLayout={measureHeroArt}
      collapsable={false}
      style={skin === 'bleed' ? [styles.playerBleedArt, { marginTop: -(bodyTop + headerBottom) }] : undefined}
    >
      <Animated.View style={visualStyle}>
        {/* A new song's picture slides in as the old one's leaves; Full-bleed's (as wide as the screen) cross-fades, Vinyl's record rolls. */}
        <SongStage motion={swipe.motion} songKey={shown.id} look={skin === 'bleed' ? 'fade' : 'slide'} roll={skin === 'vinyl' ? visualSize / 2 : undefined}>
          <View
            style={[
              skin === 'classic' && {
                borderRadius: heroRadius,
                // A soft, deep shadow lifts the cover off the backdrop.
                boxShadow: '0px 14px 30px rgba(0, 0, 0, 0.25)',
              },
              skin === 'vinyl' && {
                borderRadius: visualSize / 2,
                boxShadow: '0px 22px 40px rgba(0, 0, 0, 0.35)',
              },
            ]}
          >
            {visual}
          </View>
        </SongStage>
      </Animated.View>
    </View>
  );
  let hero;
  if (skin === 'minimal') {
    // The words alone, no picture: the title as big as its room allows at the top, the credits and details at the
    // foot. Holding the title shows the cover; the mini player and the Lyrics / Up Next row still show it.
    const fontScale = Math.min(windowFontScale, MINIMAL_FONT_SCALE);
    const titleSize = minimalTitleSize(shown.title, (windowWidth - 2 * SHEET_PADDING) / fontScale, minimalRoom / fontScale);
    hero = (
      <>
        <Animated.View
          style={[styles.playerMinimalTitleBox, heroRestStyle]}
          onLayout={(event) => setMinimalRoom(Math.floor(event.nativeEvent.layout.height))}
        >
          <SongStage motion={swipe.motion} songKey={shown.id}>
            {/* Too long for four lines: it ends in "…", and a tap shows it whole in Song info. */}
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Opens song info. Hold to see the cover"
              onPress={() => {
                hapticSelection();
                setMenu('info');
              }}
              onLongPress={() => {
                hapticSelection();
                openCoverViewer(shown);
              }}
              style={styles.playerMinimalLink}
            >
              <Text
                numberOfLines={MINIMAL_TITLE_LINES}
                textBreakStrategy="balanced"
                maxFontSizeMultiplier={MINIMAL_FONT_SCALE}
                style={[styles.playerMinimalTitle, minimalTitleStyle(titleSize)]}
              >
                {shown.title}
              </Text>
            </Pressable>
          </SongStage>
        </Animated.View>
        <Animated.View style={[styles.playerMinimalWords, heroRestStyle]}>
          <SongStage motion={swipe.motion} songKey={shown.id}>
            {/* The heart is centred on the artist and album; a song without an album keeps that line's room. */}
            <View style={styles.playerMinimalCredits}>
              <View style={styles.playerMinimalCopy}>
                {/* Links to the artist and album; the slop reaches each tap area away from the other. */}
                <Pressable
                  accessibilityRole={shown.artist ? 'link' : 'text'}
                  disabled={!shown.artist}
                  hitSlop={{ top: 12 }}
                  onPress={() => openGroup('artist')}
                  style={styles.playerMinimalLink}
                >
                  <Text numberOfLines={1} style={styles.playerMinimalArtist}>
                    {shown.artist ?? 'Unknown artist'}
                  </Text>
                </Pressable>
                {shown.album ? (
                  <Pressable accessibilityRole="link" hitSlop={{ bottom: 12 }} onPress={() => openGroup('album')} style={styles.playerMinimalLink}>
                    <Text numberOfLines={1} style={styles.playerMinimalAlbum}>
                      {shown.album}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {heart}
            </View>
            {metaLine}
          </SongStage>
        </Animated.View>
      </>
    );
  } else {
    hero = (
      <>
        {visualBlock}
        <HeroSpare onHeight={(height) => fitHero({ spacer: height })} />
        <Animated.View
          style={[styles.playerTitleGroup, heroRestStyle]}
          onLayout={(event) => fitHero({ wordsEnd: event.nativeEvent.layout.y + event.nativeEvent.layout.height })}
        >
          {skin === 'bleed' && (
            <Text numberOfLines={1} style={styles.playerBleedFrom}>
              {queueSource ? `PLAYING FROM ${queueSource.toUpperCase()}` : 'NOW PLAYING'}
            </Text>
          )}
          <SongStage motion={swipe.motion} songKey={shown.id}>
            {titleRow}
          </SongStage>
        </Animated.View>
      </>
    );
  }

  // Lyrics or Up Next, built once for whichever body places it.
  const paneContent = (
    <>
      {pane === 'lyrics' && isOpen && lyricsKnown && <LyricsView lyrics={trackLyrics} onSeekTo={seekToSeconds} />}
      {queueKept && (
        // Kept mounted once built: its playing bars must rest unless Up Next is actually on screen.
        <PageVisible.Provider value={isOpen && pane === 'queue'}>
          <QueuePane
            shown={pane === 'queue'}
            queue={queue}
            currentIndex={currentIndex}
            recent={recentTracks}
            isPlaying={isPlaying}
            shuffle={shuffle}
            repeatMode={repeatMode}
            onSelect={onSelectQueueTrack}
            onMove={onMoveQueueItem}
            onRemove={onRemoveFromQueue}
            onToggleShuffle={onToggleShuffle}
            onCycleRepeat={onCycleRepeat}
          />
        </PageVisible.Provider>
      )}
    </>
  );
  const bodyProps: PlayerBodyProps | null = bodySkin
    ? {
        track: shown,
        queue,
        currentIndex: shownIndex,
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
        coverColor: tintColor,
        theme,
        accent: String(styles.libraryTrackTitleCurrent.color),
        showVolume,
        isOpen,
        reduceMotion,
        sleepTimerEndsAt,
        sleepAtTrackEnd,
        onClose: close,
        onOpenMenu: () => {
          hapticSelection();
          setMenu('actions');
        },
        onOpenInfo: () => {
          hapticSelection();
          setMenu('info');
        },
        onOpenGroup: openGroup,
        onTogglePlayback,
        onSkip: swipe.skip,
        onToggleShuffle,
        onCycleRepeat,
        onSeek,
        onOpenSpeed: () => setSheet('speed'),
        onOpenSleepTimer,
        onChooseMode: chooseMode,
        onViewCover: () => openCoverViewer(shown),
        dismissGesture: dismissPan,
        swipe: { gesture: swipe.gesture, motion: swipe.motion },
        heroArtRef,
        onHeroArtLayout: measureHeroArt,
        heroArtStyle: visualStyle,
        heroArtSize: visualSize,
        heroArtRadius: bodyVisual?.radius ?? 0,
        thumbRef,
        onThumbLayout: measureThumb,
        thumbStyle,
        restStyle: heroRestStyle,
        onHeaderLayout: (event) => {
          const { y, height } = event.nativeEvent.layout;
          setHeaderBottom(Math.round(y + height));
        },
        mode,
        hasLyrics: shownLyricsLook ? shownLyricsLook.has : null,
        lyricsSynced: shownLyricsLook?.synced ?? null,
        pane: {
          shown: pane,
          style: paneStyle,
          top: headerBottom,
          bodyStyle: paneBodyStyle,
          content: paneContent,
          kept: queueKept,
          progress: modeProgress,
        },
      }
    : null;

  return (
    <View
      ref={rootRef}
      onLayout={measureOrigin}
      style={StyleSheet.absoluteFill}
      collapsable={false}
      // Closed, it is invisible: taps go to the app, screen readers skip it. Kept on this plain view: React
      // Native reads pointerEvents only from its own views, not from the native box below.
      pointerEvents={isOpen ? 'box-none' : 'none'}
      importantForAccessibility={isOpen ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!isOpen}
    >
    {/* Fully closed it draws nothing; with fix C it also leaves the render thread's walk (MuseViewsModule.kt). */}
    <AnimatedHideView hidden={false} hideAtZeroAlpha style={[StyleSheet.absoluteFill, rootStyle]}>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, sheetLayout.scrim, scrimStyle]}
      />
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.screen, sheetLayout.card, cardStyle]}
      >
        {bodySkin && (
          <bodySkin.Backdrop radius={CARD_RADIUS} track={shown} theme={theme} coverColor={tintColor} isPlaying={isPlaying} isOpen={isOpen} motion={swipe.motion} />
        )}
        {/* Every design gets the wash over its own background, but Sleeve: its whole board is already the cover's colour. */}
        {skin !== 'sleeve' && wash && (
          // A hint of the cover's colour at the top, fading into the background; drawn once per song.
          // Drawn by Android's gradient shader on the GPU: as an SVG it was a
          // full-screen bitmap (about 10 MB) painted on the UI thread per tint.
          <Animated.View
            key={wash[0]}
            entering={isOpen ? WASH_IN : undefined}
            exiting={isOpen ? WASH_OUT : undefined}
            style={[StyleSheet.absoluteFill, { backgroundImage: washImage(wash), borderRadius: CARD_RADIUS }]}
          />
        )}
      </Animated.View>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          sheetLayout.sheet,
          {
            paddingTop: bodyTop,
            paddingBottom: insets.bottom,
          },
          contentStyle,
        ]}
      >
        <View ref={bodyRef} collapsable={false} style={[styles.fullPlayer, sheetLayout.content]}>
          {bodySkin && bodyProps ? (
            <bodySkin.Body {...bodyProps} />
          ) : (
          <>
          <View style={sheetLayout.stage}>
            <GestureDetector gesture={dismissPan}>
              <View style={sheetLayout.stage}>
                <View
                  onLayout={(event) => {
                    const { y, height } = event.nativeEvent.layout;
                    setHeaderBottom(Math.round(y + height + Number(styles.fullPlayerHeader.marginBottom ?? 0)));
                  }}
                  style={[styles.fullPlayerHeader, overCover && styles.playerHeaderOver]}
                >
                  <View style={styles.fullPlayerHeaderSide}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Collapse full player"
                      onPress={close}
                      hitSlop={8}
                      style={[styles.fullPlayerClose, overCover && styles.playerBleedButton]}
                    >
                      <ControlIcon name="chevron-down" size={22} color={overCover ? '#FFFFFF' : undefined} />
                    </Pressable>
                  </View>
                  {/* Where the next songs come from, as music apps do. Full-bleed shows it over the title. */}
                  <View
                    accessible
                    accessibilityLabel={queueSource ? `Playing from ${queueSource}` : 'Now playing'}
                    style={[styles.fullPlayerHeaderCopy, overCover && styles.playerHidden]}
                  >
                    <Text style={styles.fullPlayerHeaderTitle}>
                      {queueSource ? 'PLAYING FROM' : 'NOW PLAYING'}
                    </Text>
                    {queueSource && (
                      <Text numberOfLines={1} style={styles.fullPlayerHeaderSource}>
                        {queueSource}
                      </Text>
                    )}
                  </View>
                  <View style={[styles.fullPlayerHeaderSide, styles.fullPlayerHeaderSideEnd]}>
                    <Pressable
                      accessibilityRole="button"
                      // The one menu: song actions, Song info and player settings.
                      accessibilityLabel="Song and player options"
                      onPress={() => {
                        hapticSelection();
                        setMenu('actions');
                      }}
                      hitSlop={8}
                      style={[styles.fullPlayerClose, overCover && styles.playerBleedButton]}
                    >
                      <ControlIcon name="more" size={20} color={overCover ? '#FFFFFF' : undefined} />
                    </Pressable>
                  </View>
                </View>

                <GestureDetector gesture={swipe.gesture}>
                  <Animated.View
                    pointerEvents={isCover ? 'auto' : 'none'}
                    importantForAccessibility={isCover ? 'auto' : 'no-hide-descendants'}
                    style={[styles.playerHeroArea, skin === 'minimal' && styles.playerHeroAreaMinimal]}
                    onLayout={(event) => fitHero({ area: event.nativeEvent.layout.height })}
                  >
                    {hero}
                  </Animated.View>
                </GestureDetector>

                <Animated.View
                  pointerEvents={isCover ? 'auto' : 'none'}
                  importantForAccessibility={isCover ? 'auto' : 'no-hide-descendants'}
                  style={[styles.fullPlayerPlayback, heroRestStyle]}
                >
                  {groupSpacer}
                  {/* Settings › Player › Seek bar, per skin. Waveform is the Lens skin's own seek bar, lens and all. */}
                  {seekBar === 'waveform' ? (
                    <LensSeek
                      track={track}
                      c={lensColors(theme, String(styles.libraryTrackTitleCurrent.color), String(styles.lnAccFill.backgroundColor))}
                      live={isOpen && isCover}
                      decorate={isOpen && isCover && !reduceMotion}
                      onSeek={onSeek}
                      timeStyle={styles.playerTimeText}
                      style={{ marginTop: 0 }}
                      sizeKey="player"
                    />
                  ) : (
                    <View style={{ paddingBottom: SEEK_EVEN }}>
                      <ProgressSlider
                        fallbackDuration={track.duration}
                        onSeek={onSeek}
                        variant="full"
                        // Still while the player is closed or the cover is away: no frames spent unseen.
                        animate={isOpen && isCover}
                        look={seekBar}
                      />
                    </View>
                  )}

                  {groupSpacer}
                  <View style={styles.fullPlayerControls}>
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel={shuffle ? 'Turn shuffle off' : 'Turn shuffle on'}
                      accessibilityState={{ selected: shuffle }}
                      hitSlop={12}
                      onPress={onToggleShuffle}
                      style={styles.fullPlayerModeButton}
                    >
                      <ControlIcon name="shuffle" size={18} tone={shuffle ? 'accent' : 'muted'} />
                      {shuffle && <View style={styles.fullPlayerModeDot} />}
                    </PressableScale>
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel="Previous song"
                      onPress={() => swipe.skip(-1)}
                      style={styles.playerControlSkip}
                    >
                      <PlaybackGlyph mode="previous" color="text" size={22} />
                    </PressableScale>
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel={isPlaying ? 'Pause song' : 'Play song'}
                      onPress={onTogglePlayback}
                      style={[styles.fullPlayerPlayButton, styles.fullPlayerPlayAccent, { backgroundColor: playButton.background, boxShadow: playButton.shadow }]}
                    >
                      {isBuffering ? (
                        <ActivityIndicator color={playButton.glyph} size="small" />
                      ) : (
                        <PlaybackGlyph mode={isPlaying ? 'pause' : 'play'} color="inverse" tint={playButton.glyph} size={24} />
                      )}
                    </PressableScale>
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel="Next song"
                      onPress={() => swipe.skip(1)}
                      style={styles.playerControlSkip}
                    >
                      <PlaybackGlyph mode="next" color="text" size={22} />
                    </PressableScale>
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel={
                        repeatMode === 'none' ? 'Repeat off' : repeatMode === 'all' ? 'Repeat all' : 'Repeat one'
                      }
                      accessibilityState={{ selected: repeatMode !== 'none' }}
                      hitSlop={12}
                      onPress={onCycleRepeat}
                      style={styles.fullPlayerModeButton}
                    >
                      <ControlIcon
                        name="repeat"
                        size={18}
                        tone={repeatMode !== 'none' ? 'accent' : 'muted'}
                        showOne={repeatMode === 'single'}
                      />
                      {repeatMode !== 'none' && <View style={styles.fullPlayerModeDot} />}
                    </PressableScale>
                  </View>

                  {/* Inside the stage, so Lyrics and Up Next still reach the bar. The slider sits midway down it. */}
                  {volumeRoom ? (
                    <View style={{ height: VOLUME_ROOM + groupGap }}>
                      {showVolume && (
                        <View style={{ marginTop: volumeDrop(groupGap) }}>
                          <VolumeSlider active={isOpen} look={volumeBar} />
                        </View>
                      )}
                    </View>
                  ) : (
                    groupSpacer
                  )}
                </Animated.View>
              </View>
            </GestureDetector>

            {/* Lyrics or Up Next, in place: a small top row, then the words or the queue. */}
            <Animated.View
              pointerEvents={isCover ? 'none' : 'box-none'}
              importantForAccessibility={isCover ? 'no-hide-descendants' : 'auto'}
              // The pane moves when the header is measured; the top row's cover moves with it.
              onLayout={measureThumb}
              style={[sheetLayout.pane, { top: headerBottom }, paneStyle]}
            >
              <View style={styles.playerTopRow}>
                <Animated.View
                  ref={thumbRef}
                  onLayout={measureThumb}
                  collapsable={false}
                  // No picture flies here in Minimal type, so its cover fades in with the pane.
                  style={[styles.playerTopRowArt, skin === 'vinyl' && { borderRadius: THUMB / 2 }, skin !== 'minimal' && thumbStyle]}
                >
                  {skin === 'vinyl' ? (
                    <VinylDisc track={shown} size={THUMB} color={vinylColor} />
                  ) : (
                    <AlbumArtwork track={shown} size={THUMB} radius={10} />
                  )}
                </Animated.View>
                <View style={styles.flexSpacer}>
                  <Text numberOfLines={1} style={styles.playerTopRowTitle}>
                    {shown.title}
                  </Text>
                  <Text numberOfLines={1} style={styles.playerTopRowArtist}>
                    {shown.artist ?? 'Unknown artist'}
                  </Text>
                </View>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={isPlaying ? 'Pause song' : 'Play song'}
                  onPress={onTogglePlayback}
                  style={[styles.playerTopRowPlay, { backgroundColor: playButton.background }]}
                >
                  <PlaybackGlyph mode={isPlaying ? 'pause' : 'play'} color="inverse" tint={playButton.glyph} size={17} />
                </PressableScale>
              </View>
              {pane && isOpen && <PaneProgress track={track} color={chip} />}
              <Animated.View style={[sheetLayout.paneBody, paneBodyStyle]}>{paneContent}</Animated.View>
            </Animated.View>
          </View>

          {/* Lyrics, this song's speed, the sleep timer and Up Next. */}
          <View accessibilityRole="toolbar" style={styles.playerBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={shownLyricsLook?.has === false ? 'Lyrics, none in this song' : 'Lyrics'}
              accessibilityState={{ selected: mode === 'lyrics' }}
              onPress={() => chooseMode('lyrics')}
              style={({ pressed }) => [
                styles.playerBarButton,
                pressed && { backgroundColor: chip },
                mode === 'lyrics' && { backgroundColor: barOn },
                shownLyricsLook?.has === false && styles.playerBarDim,
              ]}
            >
              <ControlIcon name="lyrics" size={18} tone={mode === 'lyrics' ? 'accent' : 'muted'} />
              <Text style={[styles.playerBarLabel, mode === 'lyrics' && styles.playerBarLabelOn]}>Lyrics</Text>
            </Pressable>
            {/* Fixed slots: "1.25×" or a running timer widens only its own button, the others never slide. */}
            <View style={styles.playerBarSlot}>
              <SpeedChip trackId={shown.id} chip={chip} onPress={() => setSheet('speed')} />
            </View>
            <View style={styles.playerBarSlot}>
              <SleepButton
                endsAt={sleepTimerEndsAt}
                atTrackEnd={sleepAtTrackEnd}
                chip={chip}
                onPress={onOpenSleepTimer}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Up Next, ${upNextCount} songs`}
              accessibilityState={{ selected: mode === 'queue' }}
              onPress={() => chooseMode('queue')}
              style={({ pressed }) => [styles.playerBarButton, pressed && { backgroundColor: chip }, mode === 'queue' && { backgroundColor: barOn }]}
            >
              <ControlIcon name="queue" size={18} tone={mode === 'queue' ? 'accent' : 'muted'} />
              <Text style={[styles.playerBarLabel, mode === 'queue' && styles.playerBarLabelOn]}>Up Next</Text>
            </Pressable>
          </View>
          </>
          )}
        </View>
      </Animated.View>
      <SongMenu
        track={menu ? track : null}
        playCount={totalPlays}
        initialView={menu === 'info' ? 'info' : undefined}
        onDelete={onDeleteTrack}
        onClose={() => setMenu(null)}
        extra={
          <PlayerMenuSection
            skin={skin}
            equalizerPreset={equalizerPreset}
            onOpenSkins={() => {
              setMenu(null);
              setTimeout(() => setSheet('skin'), SHEET_HANDOFF_MS);
            }}
            onOpenEqualizer={() => {
              setMenu(null);
              onOpenEqualizer();
              close();
            }}
          />
        }
      />
      <SpeedSheet trackId={shown.id} title={shown.title} visible={sheet === 'speed'} onClose={() => setSheet(null)} />
      <PlayerSkinSheet visible={sheet === 'skin'} track={shown} tint={tint} onClose={() => setSheet(null)} />
      <Animated.View
        pointerEvents="none"
        style={[sheetLayout.flyingArt, { width: flySize, height: flySize, borderRadius: flyRadius }, flyStyle]}
      >
        {skin === 'vinyl' ? (
          <VinylDisc track={shown} size={flySize} color={vinylColor} />
        ) : (
          <AlbumArtwork track={shown} size={flySize} radius={0} full />
        )}
      </Animated.View>
    </AnimatedHideView>
    </View>
  );
});

/** A thin line under the top row: where the song is. Glides on the UI thread like the mini player's line. */
/**
 * The room left around the cover in Classic, Full-bleed and Vinyl, which opens the gaps between the groups.
 * Measured before its first paint (a skin switch otherwise showed the groups jump apart a moment later).
 */
function HeroSpare({ onHeight }: { onHeight: (height: number) => void }) {
  const styles = useAppStyles();
  const ref = useRef<ComponentRef<typeof View>>(null);
  useFirstLayout(ref, (_width, height) => onHeight(height));
  return <View ref={ref} style={styles.playerHeroSpare} onLayout={(event) => onHeight(event.nativeEvent.layout.height)} />;
}

function PaneProgress({ track, color }: { track: MusicTrack; color: string }) {
  const styles = useAppStyles();
  const { ratio } = useSmoothProgress(track.duration);
  const width = useSharedValue(0);
  const fillStyle = useFillStyle(ratio, width);
  return (
    <View
      style={[styles.playerTopLine, { backgroundColor: color }]}
      onLayout={(event) => width.set(event.nativeEvent.layout.width)}
    >
      <Animated.View style={[styles.playerTopLineFill, fillStyle]} />
    </View>
  );
}

/** "1×" in the bar; accent when this song plays at another speed. */
function SpeedChip({ trackId, chip, onPress }: { trackId: string; chip: string; onPress: () => void }) {
  const styles = useAppStyles();
  const speed = useTrackSpeed(trackId);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Speed for this song, ${speed} times`}
      onPress={() => {
        hapticSelection();
        onPress();
      }}
      style={({ pressed }) => [styles.playerBarButton, styles.playerBarSpeed, styles.playerBarSlotted, pressed && { backgroundColor: chip }]}
    >
      <Text style={[styles.playerBarLabel, speed !== 1 && styles.playerBarLabelSet]}>{speed}×</Text>
    </Pressable>
  );
}

/** The moon, with the time left (or "Song end") while a timer runs. Re-renders each second only then. */
function SleepButton({
  endsAt,
  atTrackEnd,
  chip,
  onPress,
}: {
  endsAt: number | null;
  atTrackEnd: boolean;
  chip: string;
  onPress: () => void;
}) {
  const styles = useAppStyles();
  const secondsLeft = useSecondsLeft(endsAt);
  const text = atTrackEnd ? 'Song end' : secondsLeft > 0 ? formatSleepTimer(secondsLeft) : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text ? `Sleep timer, ${atTrackEnd ? 'pauses when this song ends' : `${text} left`}` : 'Sleep timer, off'}
      onPress={() => {
        hapticSelection();
        onPress();
      }}
      style={({ pressed }) => [styles.playerBarButton, styles.playerBarSlotted, pressed && { backgroundColor: chip }]}
    >
      <ControlIcon name="moon" size={18} tone={text ? 'accent' : 'muted'} />
      {text.length > 0 && <Text style={[styles.playerBarLabel, styles.playerBarLabelSet]}>{text}</Text>}
    </Pressable>
  );
}

function SpeedSheet({
  trackId,
  title,
  visible,
  onClose,
}: {
  trackId: string;
  title: string;
  visible: boolean;
  onClose: () => void;
}) {
  const styles = useAppStyles();
  const speed = useTrackSpeed(trackId);
  return (
    <Sheet visible={visible} eyebrow="PLAYBACK" title="Speed" onClose={onClose}>
      <Text numberOfLines={1} style={styles.speedSong}>
        For {title}
      </Text>
      {/*
        The same rows as the sort sheet, slowest first. A tap plays the song at
        that speed right away and the sheet stays open, so you can try a few.
        The list bleeds into the sheet's padding so the speeds line up with the title.
      */}
      <View accessibilityRole="radiogroup" style={styles.speedList}>
        {SPEED_OPTIONS.map((option) => {
          const selected = option === speed;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={`${option} times, ${speedWord(option)}`}
              onPress={() => {
                if (!selected) {
                  hapticSelection();
                  setTrackSpeed(trackId, option);
                }
              }}
              style={({ pressed }) => [
                styles.sortSheetOption,
                selected && styles.sortSheetOptionSelected,
                pressed && !selected && styles.sortSheetOptionPressed,
              ]}
            >
              <Text style={[styles.sortSheetOptionLabel, styles.speedValue, selected && styles.sortSheetOptionLabelSelected]}>
                {option}×
              </Text>
              <Text style={[styles.speedWord, selected && styles.speedWordSelected]}>
                {speedWord(option)}
              </Text>
              {selected ? <ControlIcon name="check" size={18} tone="accent" /> : <View style={styles.sortSheetRadio} />}
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.speedHint}>Saved for this song only. Voices keep their normal pitch.</Text>
      <Pressable
        accessibilityRole="button"
        onPress={onClose}
        style={[styles.primaryButton, styles.speedDone]}
      >
        <Text style={styles.primaryButtonLabel}>Done</Text>
      </Pressable>
    </Sheet>
  );
}

/** Each speed in plain words. */
function speedWord(speed: number): string {
  if (speed === 1) return 'Normal';
  if (speed === 0.5) return 'Half speed';
  if (speed === 2) return 'Twice as fast';
  if (speed < 1) return 'A little slower';
  return speed <= 1.25 ? 'A little faster' : 'Faster';
}

/**
 * The player's part of the song menu: the equalizer and the player skin.
 * Lyrics, speed and the sleep timer have their own buttons in the bar.
 */
function PlayerMenuSection({
  skin,
  equalizerPreset,
  onOpenSkins,
  onOpenEqualizer,
}: {
  skin: PlayerSkin;
  equalizerPreset: string;
  onOpenSkins: () => void;
  onOpenEqualizer: () => void;
}) {
  const styles = useAppStyles();
  return (
    <>
      <Text style={[styles.sortSheetSectionTitle, styles.songMenuSectionGap]}>PLAYER</Text>
      <SheetRow
        icon={<ControlIcon name="equalizer" size={18} tone="accent" />}
        label="Equalizer"
        detail={equalizerPreset}
        onPress={onOpenEqualizer}
      />
      <SheetRow
        icon={<ControlIcon name="skin" size={18} tone="accent" />}
        label="Player skin"
        detail={skinLabel(skin)}
        onPress={onOpenSkins}
      />
    </>
  );
}

const sheetLayout = StyleSheet.create({
  scrim: {
    backgroundColor: '#000000',
  },
  card: {
    // Fixed, like a sheet's: animating it would make the morph stutter.
    // The mini player card's, so the sheet grows out of its exact shape.
    // No clip: a rounded clip was cut again at every width as the card grew (a third
    // of the frames ran late), so each fill inside rounds its own corners.
    borderRadius: CARD_RADIUS,
  },
  flyingArt: {
    position: 'absolute',
    left: 0,
    top: 0,
    overflow: 'hidden',
  },
  sheet: {
    paddingHorizontal: SHEET_PADDING,
  },
  content: {
    flex: 1,
  },
  stage: {
    flex: 1,
  },
  pane: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  paneBody: {
    flex: 1,
    marginTop: 4,
  },
});
