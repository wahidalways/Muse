import type { ComponentRef, ComponentType, ReactNode, RefObject } from 'react';
import type { LayoutChangeEvent, TextStyle, View, ViewStyle } from 'react-native';
import type { usePanGesture } from 'react-native-gesture-handler';
import type { SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import type { SeekBar, VolumeBar } from '../../settings/preferences';
import type { MusicTrack, RepeatMode } from '../../types';
import type { summarizeAudio } from '../../utils/format';
import type { CoverColor } from '../../theme/dynamicAccent';
import type { Theme } from '../../theme/theme';
import type { SongMotion, useSongChange } from '../SongStage';

/**
 * The three designed skins (Sleeve, Instrument, Lens). Unlike Classic,
 * Full-bleed, Vinyl and Minimal type, which are branches inside FullPlayer,
 * each draws its own player body and picker preview from its own folder (src/player/skins/<id>/). FullPlayer and
 * MiniPlayer keep the shared machinery: the open/close morph, the cover's
 * flight to the Lyrics / Up Next top row, song swipes, menus and sheets.
 */
export type BodySkinId = 'sleeve' | 'instrument' | 'lens';

export type AudioSummary = ReturnType<typeof summarizeAudio>;
type AnimStyle = ReturnType<typeof useAnimatedStyle>;
type DismissGesture = ReturnType<typeof usePanGesture>;
type SwipeGesture = ReturnType<typeof useSongChange>['gesture'];
type ViewRef = ComponentRef<typeof View>;

/** Optional style hooks for the shared Lyrics and Up Next panes; unset keys keep today's look. */
export type PaneLook = {
  /** Lyrics: every line, the line playing, and a background behind the playing line (e.g. a soft pill). */
  lyricLine?: TextStyle;
  lyricActive?: TextStyle;
  lyricActiveRow?: ViewStyle;
  /** Shows each synced line's start time in a margin column. */
  lyricTimes?: boolean;
  lyricTime?: TextStyle;
  lyricTimeActive?: TextStyle;
  /** The note under the lyrics, and plain (unsynced) lyrics. */
  lyricNote?: TextStyle;
  lyricPlain?: TextStyle;
  /** "No lyrics in this file". */
  emptyTitle?: TextStyle;
  emptyText?: TextStyle;
  /** Up Next: its heading, song rows, the playing row (default: a pill in the accent's soft tint) and quiet labels (time left, "Played before"). */
  queueLabel?: TextStyle;
  /** The heading as "Up next"; default "Up Next". */
  queueLabelCase?: 'title' | 'sentence';
  queueTitle?: TextStyle;
  queueArtist?: TextStyle;
  queueNowRow?: ViewStyle;
  queueNowTitle?: TextStyle;
  queueCount?: TextStyle;
  /** The heading's round buttons (Shuffle, Repeat, more), and switched on (default: the accent's soft tint). */
  queueChip?: ViewStyle;
  queueChipOn?: ViewStyle;
  /** Up Next's icons (those buttons, the drag handles), off and on. */
  queueModeColor?: string;
  queueModeOnColor?: string;
  /** Each song's length at the row's end. */
  queueDuration?: TextStyle;
  /** The time Up Next will take, in its heading. */
  queueTotal?: boolean;
  /** Numbers rows by their place in the queue, like a tracklist. */
  queueNumbered?: boolean;
  queueNumber?: TextStyle;
  /** Corner radius of the small covers in the queue (default: the app's own). */
  queueArtRadius?: number;
};

/** Everything a designed skin's full-player body needs. FullPlayer builds it; the skin only lays it out. */
export type PlayerBodyProps = {
  // ---- The song and playback ----
  /** The song on screen (trails the real one during a swipe, so the swap happens out of sight). */
  track: MusicTrack;
  queue: MusicTrack[];
  currentIndex: number;
  isPlaying: boolean;
  isBuffering: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  /** Why the song cannot play; empty when fine. */
  error: string;
  /** The song a skip would land on, or null when Previous would restart. */
  trackAfterSkip: (direction: 1 | -1) => MusicTrack | null;
  /** Null when Settings hides audio details or they are not read yet. */
  audio: AudioSummary | null;
  /** Null when Settings hides the play count. */
  playCount: number | null;
  /** Where the queue came from, for "Playing from"; null when unknown. */
  queueSource: string | null;
  /** Songs left after this one, for screen-reader labels. */
  upNextCount: number;
  /** The cover's colour (Muse art has a known hue); null when grey, unknown or Settings turns cover colours off. */
  coverColor: Pick<CoverColor, 'hue' | 'saturation' | 'lightness' | 'secondHue'> & { colorfulness?: number } | null;
  theme: Theme;
  /** The app's accent in this theme, as a colour. */
  accent: string;
  /** Show the volume slider (a setting, and only when the phone allows it). */
  showVolume: boolean;
  /** The player is open (closed, nothing should animate). */
  isOpen: boolean;
  reduceMotion: boolean;
  sleepTimerEndsAt: number | null;
  sleepAtTrackEnd: boolean;

  // ---- Actions ----
  onClose: () => void;
  /** The ⋯ menu: song actions, Song info, Equalizer, Player skin. */
  onOpenMenu: () => void;
  /** Song info (tapping the audio details or the title). */
  onOpenInfo: () => void;
  onOpenGroup: (group: 'artist' | 'album') => void;
  onTogglePlayback: () => void;
  /** Previous / next, through the swipe so the cover slides like a swipe. Previous restarts past 3 s. */
  onSkip: (direction: 1 | -1) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  /** Seek to a share of the song, 0-1. */
  onSeek: (ratio: number) => void;
  onOpenSpeed: () => void;
  onOpenSleepTimer: () => void;
  /** Lyrics / Up Next in place; a second press goes back to the cover. Lyrics says "No lyrics" itself. */
  onChooseMode: (mode: 'lyrics' | 'queue') => void;
  /** Hold the cover: the full-size viewer. */
  onViewCover: () => void;

  // ---- Shared motion, which the skin must wire up ----
  /** Wrap the header and the cover view (not the pane) in <GestureDetector gesture={dismissGesture}>: drag down closes. */
  dismissGesture: DismissGesture;
  /**
   * Wrap the cover picture's area in <GestureDetector gesture={swipe.gesture}>: sideways = previous / next. Put the
   * song's picture and its words each in <SongStage motion={swipe.motion} songKey={track.id}> (inside `heroArtStyle`
   * for the picture, shadow included), so a song change hands off: the old slides out as the new slides in.
   */
  swipe: { gesture: SwipeGesture; motion: SongMotion };
  /**
   * The big cover: put `heroArtRef` + `onHeroArtLayout` on the View holding it (collapsable={false}) and
   * `heroArtStyle` on an Animated.View inside, around the picture. It hides while the opening flight shows it and
   * flies to the top row for Lyrics / Up Next. Its size and corners must match `skin.visual()`.
   * Refs are top-level `…Ref` props and must be destructured, or the React Compiler lint flags every read.
   */
  heroArtRef: RefObject<ViewRef | null>;
  onHeroArtLayout: () => void;
  heroArtStyle: AnimStyle;
  /** The cover's drawn size and corner radius on this screen: exactly what `skin.visual()` returned. */
  heroArtSize: number;
  heroArtRadius: number;
  /** Everything else in the cover view fades and drops with this as Lyrics / Up Next comes in. */
  restStyle: AnimStyle;
  /** The header's onLayout: Lyrics and Up Next start where it ends. */
  onHeaderLayout: (event: LayoutChangeEvent) => void;
  /** 'cover', or the pane being shown. */
  mode: 'cover' | 'lyrics' | 'queue';
  /** Lyrics in this song: true / false, or null while still reading. */
  hasLyrics: boolean | null;
  /** The song's lyrics follow the music (time-stamped): true / false, or null while reading or when it has none. */
  lyricsSynced: boolean | null;

  // ---- Lyrics and Up Next, in place ----
  /** The top row's small cover: `thumbRef` + `onThumbLayout` on an Animated.View (collapsable={false}) with `thumbStyle`, size 56. */
  thumbRef: RefObject<ViewRef | null>;
  onThumbLayout: () => void;
  thumbStyle: AnimStyle;
  pane: {
    /** The pane on screen (stays set while it fades out), or null. */
    shown: 'lyrics' | 'queue' | null;
    /** Absolute container style: top at the header's end, fading in. Use it on an Animated.View with { position: 'absolute', left: 0, right: 0, bottom: 0, top }. */
    style: AnimStyle;
    top: number;
    /** The pane body's slide-in. */
    bodyStyle: AnimStyle;
    /** LyricsView or QueuePane, ready to place; wrap it in <PaneLookProvider look={...}> for the skin's look. */
    content: ReactNode;
    /** Up Next is built and kept: mount the pane while this is true too (it is hidden on the cover). */
    kept: boolean;
    /** 0 on the cover, 1 with the pane in. A skin's own pane motion follows it, so it starts with the cover's flight. */
    progress: SharedValue<number>;
  };
};

export type SkinModule = {
  id: BodySkinId;
  label: string;
  hint: string;
  /** The big cover's drawn size and corner radius for a given content width (24 dp padding each side) and the
   *  Classic cover size FullPlayer computed for this screen; the opening flight lands on exactly this. */
  visual: (contentWidth: number, classicSize: number) => { size: number; radius: number };
  /** Drawn inside the player's card, behind everything (it grows with the card when the player opens). */
  Backdrop: ComponentType<{
    /** The card's corners. The card does not clip (too slow while it grows), so every fill rounds its own. */
    radius: number;
    track: MusicTrack;
    theme: Theme;
    coverColor: PlayerBodyProps['coverColor'];
    isPlaying: boolean;
    isOpen: boolean;
    /** How the song on screen last changed, for a backdrop that moves with it. */
    motion: SongMotion;
  }>;
  /** The full player's body: header, cover view, panes and bottom bar. */
  Body: ComponentType<PlayerBodyProps>;
  /** A still, scaled-down picture of the player for the skin picker (no motion), with the seek bar and volume slider chosen for it (none: hidden). */
  Preview: ComponentType<{ track: MusicTrack; theme: Theme; accent: string; width: number; height: number; seekBar: SeekBar; volume: VolumeBar | null }>;
};
