import {
  createContext,
  forwardRef,
  Fragment,
  memo,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type Ref,
} from 'react';
import {
  BackHandler,
  I18nManager,
  Keyboard,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
  type StyleProp,
  type TextInput,
  type ViewStyle,
} from 'react-native';
import { Pressable } from '../components/Pressable';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  FadeInUp,
  FadeOut,
  FadeOutDown,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useScrollOffset,
  useSharedValue,
  withDelay,
  withTiming,
  type AnimatedRef,
  type SharedValue,
} from 'react-native-reanimated';
import { HideView } from '../../modules/muse-audio-metadata/views';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EASE_OUT } from '../motion/motion';
import { FlashList, type FlashListRef, type ListRenderItem } from '@shopify/flash-list';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  searchIndexFor,
  hiddenMatch,
  matchesAllWords,
  matchRanges,
  normalizeSearch,
  searchWords,
} from '../library/search';
import { useGettingReady } from '../library/getReady';
import {
  directionLabelsFor,
  sortKindOf,
  sortMusicTracks,
  type LibrarySort,
  type SortDirection,
} from '../library/sortTracks';
import {
  folderGroups,
  groupTracks,
  sortGroups,
  type GroupSort,
  type TrackGroup,
} from '../library/browse';
import type { MusicTrack } from '../types';
import type { MoreRoute } from './MoreTab';
import { AlbumArtwork } from '../components/AlbumArtwork';
import { CoverCollage } from '../components/CoverCollage';
import { useFavoriteIds } from '../library/favorites';
import { ThemeContext } from '../theme/theme';
import { ControlIcon } from '../components/icons';
import { EqualizerBars } from '../components/EqualizerBars';
import { SearchInput } from '../components/SearchInput';
import { SortSheet, type SortChoice } from '../components/SortSheet';
import { LibraryTabsSheet } from '../components/LibraryTabsSheet';
import { libraryTabViews, usePreferences } from '../settings/preferences';
import { Sheet, SheetRow } from '../components/Sheet';
import { SwipeQueue } from '../components/SwipeQueue';
import { RepaintBox } from '../components/RepaintBox';
import { PlaylistPickerSheet } from '../components/PlaylistPickerSheet';
import { setListSort, useListSorts, type ListSort } from '../library/listSorts';
import { AlphabetIndex, letterPositions } from '../components/AlphabetIndex';
import { LIBRARY_SORT_OPTIONS } from '../constants';
import { useAppStyles } from '../theme/styles';
import { hapticImpact, hapticSelection } from '../utils/haptics';
import { STEP_MS, useBuiltInSteps, whenLeftAlone } from '../utils/useBuiltInSteps';
import { holdBar, setDockHidden, useBarScroll } from '../motion/barScroll';
import { PageVisible } from '../components/TabLayer';
import { sidewaysDragLock } from '../motion/gestureLock';
import { addToQueue, playNext } from '../playback/queueActions';
import { getPlaybackController } from '../playback/PlaybackController';
import { usePlaybackProgress, usePlaybackValue } from '../playback/usePlayback';
import { formatSongCount, formatTrackDuration } from '../utils/format';

const NO_ANCHOR = { disabled: true };
const ROW_ART = 52;
// Touch areas are not mirrored on right-to-left phones, so the longer side is picked here.
// shortcut: read once when Muse starts, so changing the phone's language moves it only after a restart.
const ROW_MENU_SLOP = { top: 4, bottom: 4, left: I18nManager.isRTL ? 16 : 4, right: I18nManager.isRTL ? 4 : 16 };
/** Right-to-left phones: marks that keep "12 plays" from turning its whole line around, into the artist's name. */
const setApart = (value: string) => (I18nManager.isRTL ? `\u2068${value}\u2069` : value);
/** Height of the slim bar under the status bar. */
const SLIM_BAR = 52;
/** View and sort changes: the first rows settle in, one after another. */
const INTRO_ROWS = 12;
const INTRO_MS = 650;
const rowIntro = (index: number, kind: 'rise' | 'left' | 'right') => {
  const delay = Math.min(index, INTRO_ROWS) * 32;
  // Short travel (10-12 points) and no bounce: lists should settle, not wobble.
  if (kind === 'rise') {
    return FadeInDown.duration(380).delay(delay).easing(EASE_OUT)
      .withInitialValues({ opacity: 0, transform: [{ translateY: 10 }] });
  }
  return (kind === 'left' ? FadeInLeft : FadeInRight).duration(380).delay(delay).easing(EASE_OUT)
    .withInitialValues({ opacity: 0, transform: [{ translateX: kind === 'left' ? -12 : 12 }] });
};
const BAR_IN = FadeInUp.duration(280).easing(EASE_OUT).withInitialValues({ opacity: 0, transform: [{ translateY: 24 }] });
const BAR_OUT = FadeOutDown.duration(180).withInitialValues({ opacity: 1, transform: [{ translateY: 0 }] });
const TOP_IN = FadeIn.duration(200);
const TOP_OUT = FadeOut.duration(160);
/** The line under the selected view: glides, no bounce. */
const UNDERLINE_TIMING = { duration: 320, easing: Easing.bezier(0.25, 0.9, 0.3, 1) };
/** The trailing edge waits this long, so the line stretches toward the new tab, then catches up. */
const UNDERLINE_TRAIL_DELAY = 90;
/** The line's drawn width; scaleX stretches it to each word's width. */
const UNDERLINE_BASE = 100;
/** Scrolled this far, the big title starts to pass behind the slim bar, which then shows its color and line. */
const TITLE_LEAVES = 8;
/** The slim bar's parts only fade, and leave quicker than they come: nothing of it may linger over the big title. */
const SLIM_IN = { duration: 160, easing: EASE_OUT };
const SLIM_OUT = { duration: 110, easing: EASE_OUT };

const getTrackKey = (track: MusicTrack) => track.id;
const getGroupKey = (group: TrackGroup) => group.key;

type LibraryView = 'songs' | 'albums' | 'artists' | 'folders';
const VIEW_LABELS: Record<LibraryView, string> = { songs: 'Songs', albums: 'Albums', artists: 'Artists', folders: 'Folders' };

/** Sorts whose order is alphabetical, so the A-Z strip makes sense. */
const LETTER_KEYS: Partial<Record<LibrarySort, (track: MusicTrack) => string | null>> = {
  title: (track) => track.title,
  artist: (track) => track.artist,
  album: (track) => track.album,
  albumArtist: (track) => track.albumArtist ?? track.artist,
};

const SONG_SORTS: SortChoice[] = LIBRARY_SORT_OPTIONS.map((option) => ({
  ...option,
  kind: sortKindOf(option.id),
}));
const ALBUM_SORTS: SortChoice[] = [
  { id: 'name', label: 'Name', kind: 'text' },
  { id: 'artist', label: 'Artist', kind: 'text' },
  { id: 'year', label: 'Year', kind: 'date', hint: 'Of its newest song' },
  { id: 'dateAdded', label: 'Date added', kind: 'date', hint: 'Of its newest song' },
];
const ARTIST_SORTS: SortChoice[] = [
  { id: 'name', label: 'Name', kind: 'text' },
  { id: 'songCount', label: 'Number of songs', kind: 'count' },
];
const FOLDER_SORTS: SortChoice[] = [
  { id: 'name', label: 'Name', kind: 'text' },
  { id: 'songCount', label: 'Number of songs', kind: 'count' },
  { id: 'dateAdded', label: 'Date added', kind: 'date', hint: 'Of its newest song' },
];
type GroupSortState = { by: GroupSort; direction: SortDirection };
const DEFAULT_GROUP_SORT: GroupSortState = { by: 'name', direction: 'ascending' };
/** A saved album or artist sort, if it is still one of the choices. */
const savedGroupSort = (saved: ListSort | undefined, choices: SortChoice[]): GroupSortState =>
  saved && choices.some((choice) => choice.id === saved.by)
    ? { by: saved.by as GroupSort, direction: saved.direction }
    : DEFAULT_GROUP_SORT;

/**
 * The list's scroll view, from Reanimated, so the title fold reads the
 * scroll offset on the UI thread (no JS work per frame). FlashList still
 * gets its own ref and plain onScroll; the animated ref rides alongside.
 */
type FoldScroll = { ref: AnimatedRef<Animated.ScrollView>; offset: SharedValue<number> };
const FoldScrollContext = createContext<FoldScroll | null>(null);
const FoldScrollView = forwardRef(function FoldScrollView(
  props: ScrollViewProps,
  ref: Ref<ComponentRef<typeof Animated.ScrollView>>,
) {
  const fold = useContext(FoldScrollContext);
  // A new list (first visit, or a new sort) starts at the top; the fold must not stay folded from the old one.
  useEffect(() => {
    fold?.offset.set(0);
  }, [fold]);
  const setRef = useCallback(
    (node: ComponentRef<typeof Animated.ScrollView> | null) => {
      fold?.ref(node);
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    },
    [fold, ref],
  );
  return <Animated.ScrollView {...props} ref={setRef} />;
});
const renderFoldScroll = (props: ScrollViewProps) => <FoldScrollView {...props} />;

const HIDDEN_SLOT = { opacity: 0 };
/** Skips renders while hidden, so a kept list costs nothing until it shows again. */
const Frozen = memo(
  function Frozen({ children }: { hidden: boolean; children: ReactNode }) {
    return children;
  },
  (_, next) => next.hidden,
);
/**
 * One view's list (Songs, Albums, Artists or Folders). It is built on the
 * first visit and then kept, hidden and frozen, so switching back costs no
 * rebuild: Artists to Songs spent ~350 ms building the songs list again.
 * Each keeps its own scroll offset; the title fold follows the one in front.
 */
function ListSlot({ hidden, scrollY, children }: { hidden: boolean; scrollY: SharedValue<number>; children: ReactNode }) {
  const ref = useAnimatedRef<Animated.ScrollView>();
  const offset = useScrollOffset(ref);
  const fold = useMemo(() => ({ ref, offset }), [ref, offset]);
  useAnimatedReaction(
    () => (hidden ? null : offset.get()),
    (y) => {
      if (y !== null) {
        scrollY.set(y);
      }
    },
    [hidden],
  );
  // Touches are refused by the plain View: RN's hit test ignores Android visibility, and HideView has no pointerEvents.
  return (
    <View
      collapsable={false}
      pointerEvents={hidden ? 'none' : 'auto'}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      // Opacity too: Expo Go's HideView is a plain View.
      style={[StyleSheet.absoluteFill, hidden && HIDDEN_SLOT]}
    >
      <HideView hidden={hidden} style={StyleSheet.absoluteFill}>
        <FoldScrollContext.Provider value={fold}>
          <Frozen hidden={hidden}>{children}</Frozen>
        </FoldScrollContext.Provider>
      </HideView>
    </View>
  );
}

type GroupView = Exclude<LibraryView, 'songs'>;
/** Albums, artists and folders, built once per library and sort: a kept list gets the same rows back on a revisit. */
const groupCache = new WeakMap<MusicTrack[], Partial<Record<GroupView, TrackGroup[]>>>();
const sortedGroupCache = new WeakMap<TrackGroup[], Map<string, TrackGroup[]>>();
function groupsOf(tracks: MusicTrack[], view: GroupView): TrackGroup[] {
  let byView = groupCache.get(tracks);
  if (!byView) {
    byView = {};
    groupCache.set(tracks, byView);
  }
  byView[view] ??= view === 'folders' ? folderGroups(tracks) : groupTracks(tracks, view === 'albums' ? 'album' : 'artist');
  return byView[view];
}
function sortedGroupsOf(groups: TrackGroup[], sort: GroupSortState): TrackGroup[] {
  let bySort = sortedGroupCache.get(groups);
  if (!bySort) {
    bySort = new Map();
    sortedGroupCache.set(groups, bySort);
  }
  const key = `${sort.by}:${sort.direction}`;
  let sorted = bySort.get(key);
  if (!sorted) {
    sorted = sortGroups(groups, sort.by, sort.direction);
    bySort.set(key, sorted);
  }
  return sorted;
}

/** `text` with the parts the search matched picked out in `matchStyle`. */
function withMatches(text: string, words: string[] | undefined, matchStyle: object): ReactNode {
  const ranges = words && words.length > 0 ? matchRanges(text, words) : [];
  if (ranges.length === 0) {
    return text;
  }
  const parts: ReactNode[] = [];
  let at = 0;
  ranges.forEach(([start, end], index) => {
    if (start > at) {
      parts.push(text.slice(at, start));
    }
    parts.push(
      <Text key={index} style={matchStyle}>
        {text.slice(start, end)}
      </Text>,
    );
    at = end;
  });
  if (at < text.length) {
    parts.push(text.slice(at));
  }
  return parts;
}

/** "Artist · Album", falling back to the folder for untagged files. */
function trackSubtitle(track: MusicTrack): string {
  const tagged = [track.artist, track.album].filter((value): value is string => Boolean(value));
  // An album named after its artist (common for stories and downloads) shows once, not twice.
  const shown = tagged.length === 2 && tagged[0].toLowerCase() === tagged[1].toLowerCase() ? [tagged[0]] : tagged;
  return shown.length > 0 ? shown.join(' · ') : track.folderTitle || 'Unknown artist';
}

/** `text` with its separators drawn faint, so the words read first; search words still picked out. */
function withFaintSeparators(
  text: string,
  separator: string,
  words: string[] | undefined,
  matchStyle: object,
  faintStyle: object,
): ReactNode {
  const parts = text.split(separator);
  if (parts.length === 1) {
    // Nested even with nothing to style: React Native's Text adds a wrapper around its view once it holds nested
    // text, so a recycled row going from a title with separators to one without threw its text view away and
    // built a new one (233 a Library scroll pass; artifacts/performance/10).
    return <Text>{withMatches(text, words, matchStyle)}</Text>;
  }
  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <Text style={faintStyle}>{separator}</Text>}
      {withMatches(part, words, matchStyle)}
    </Fragment>
  ));
}

/** A theme color made see-through (#RRGGBB plus alpha), or the color itself when it is not in that form. */
const seeThrough = (color: unknown, alpha: string) =>
  typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? `${color}${alpha}` : String(color);

/**
 * One song row, shared with More's lists. Memoized so a play/pause or song
 * change only re-renders the rows whose `isCurrent` or `isPlaying` changed.
 * The second line starts with a heart for favourites, then artist and album
 * (cut when long), then the length or the sort value (never cut). The playing
 * song sits on a soft grey card with moving bars (or a pause sign) on its cover and
 * the time left in its length's place; the mini player shows how far along it is.
 * Tap plays; the ⋯ button opens the song menu. With `swipeable`, a drag
 * right is Play next and left is Add to queue. While `selected` is set the
 * row is in a selection: tap toggles it, and a check replaces the ⋯.
 */
/** The Playing song chip waits this long after the song changes (a burst of skips is 600 ms apart at most, then 300 to settle). */
const LOCATE_SETTLE_MS = 450;

/** The Playing song chip follows scrolling once the list has been still this long, so rows passing the edge don't blink it. */
const SCROLL_SETTLE_MS = 180;

/**
 * A row counts as seen when half of it shows, reported at once: FlashList's default 250 ms wait reports, mid-scroll,
 * only the rows still on screen from a quarter second ago (often none), which hid and showed the chip by turns.
 */
const HALF_VISIBLE = { itemVisiblePercentThreshold: 50, minimumViewTime: 0 };

/** The playing row's time left. Its own component: it re-renders every second, the row does not. */
function PlayingTimeLeft({ duration, dot }: { duration: number; dot: ReactNode }) {
  // Hidden pages stop the clock (it catches up when shown). Read here, so only the playing row follows page changes.
  const live = useContext(PageVisible);
  const { currentTime, duration: known } = usePlaybackProgress(live);
  const length = known > 0 ? known : duration;
  // Some files (voice notes) have no length until the player opens them.
  return length > 0 ? <>{dot}{setApart(`−${formatTrackDuration(Math.max(0, length - Math.min(currentTime, length)))}`)}</> : null;
}

export const LibraryTrackRow = memo(function LibraryTrackRow({
  track,
  isCurrent,
  isPlaying,
  valueLabel,
  subtitle: subtitleOverride,
  highlight,
  note,
  isFavorite = false,
  swipeable = false,
  selected,
  besideLetters = false,
  onPlayTrack,
  onLongPress,
  onMenu,
}: {
  track: MusicTrack;
  isCurrent: boolean;
  isPlaying: boolean;
  /** A small accent heart at the start of the second line. */
  isFavorite?: boolean;
  /** Shown instead of the length, for example the date when sorting by date. */
  valueLabel: string | null;
  /** Replaces "Artist · Album", for example the file name when sorting by it. */
  subtitle?: string;
  /** Search words to pick out in the title and subtitle. */
  highlight?: string[];
  /** Why a search found this song when the row would not show it ("Folder: Downloads"). */
  note?: string;
  /** Drag sideways for Play next and Add to queue. */
  swipeable?: boolean;
  /** Undefined outside a selection; otherwise whether this row is picked. */
  selected?: boolean;
  /** The A-Z strip shows on the right edge: the ⋯ stays clear of the letters. */
  besideLetters?: boolean;
  onPlayTrack: (track: MusicTrack) => void;
  /** A long press: the song menu, or (Library) starting a selection. */
  onLongPress?: (track: MusicTrack) => void;
  /** The ⋯ button. Defaults to `onLongPress`. */
  onMenu?: (track: MusicTrack) => void;
}) {
  const styles = useAppStyles();
  const subtitle = [note, subtitleOverride ?? trackSubtitle(track)].filter(Boolean).join(' · ');
  const selecting = selected !== undefined;
  const openMenu = onMenu ?? onLongPress;
  const canQueue = swipeable && !selecting && Boolean(track.uri);
  const accent = String(styles.libraryTrackTitleCurrent.color);
  const faint = seeThrough(styles.libraryTrackSubtitle.color, '80');
  // A non-breaking space first: browsers drop a plain one at the start of a line.
  const dot = <Text style={{ color: faint }}>{'\u00A0· '}</Text>;
  // The row is read as one, so its label says the second line too; stars are said in words.
  const value = valueLabel ?? (track.duration > 0 ? formatTrackDuration(track.duration) : '');
  const spoken = [track.title, subtitle, isFavorite && 'Favorite', /^★+$/.test(value) ? `${value.length} of 5 stars` : value]
    .filter(Boolean)
    .join(', ');
  const row = (
      <Pressable
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityLabel={selecting ? spoken : `${isCurrent ? 'Open player for' : 'Play'} ${spoken}`}
        accessibilityState={selecting ? { checked: selected } : { selected: isCurrent, disabled: !track.uri }}
        disabled={!selecting && !track.uri}
        onPress={() => onPlayTrack(track)}
        onLongPress={onLongPress ? () => onLongPress(track) : undefined}
        accessibilityActions={[
          ...(openMenu && !selecting ? [{ name: 'menu', label: 'Song options' }] : []),
          ...(canQueue
            ? [
                { name: 'playNext', label: 'Play next' },
                { name: 'addToQueue', label: 'Add to queue' },
              ]
            : []),
        ]}
        onAccessibilityAction={(event) => {
          const action = event.nativeEvent.actionName;
          if (action === 'playNext') playNext([track]);
          else if (action === 'addToQueue') addToQueue([track]);
          else openMenu?.(track);
        }}
        style={({ pressed }) => [
          styles.libraryTrackRow,
          // An opaque row, so the swipe strip only shows where the row slid away.
          canQueue && styles.libraryTrackRowSolid,
          isCurrent && styles.libraryTrackRowPlaying,
          selected && styles.libraryTrackRowSelected,
          !selecting && !track.uri && styles.libraryTrackRowDisabled,
          pressed && styles.sortSheetOptionPressed,
        ]}
      >
        {/* Not while picking songs: a card means picked there. */}
        {isCurrent && !selecting && (
          // A child, not the row's own background, so a swipeable row stays opaque over its swipe strip.
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.libraryPlayingCard, { backgroundColor: seeThrough(styles.libraryTrackTitle.color, '12') }]}
          />
        )}
        <View style={styles.libraryArtWrap}>
          <AlbumArtwork track={track} size={ROW_ART} />
          {isCurrent && (
            <View style={styles.libraryArtOverlay}>
              {isPlaying ? <EqualizerBars playing size={16} color="#FFFFFF" /> : <Ionicons name="pause" size={20} color="#FFFFFF" />}
            </View>
          )}
        </View>
        <View style={styles.libraryTrackCopy}>
          <Text style={styles.libraryTrackTitle} numberOfLines={1}>
            {withFaintSeparators(track.title, ' | ', highlight, styles.libraryMatch, { color: faint })}
          </Text>
          <View style={styles.libraryTrackDetails}>
            {/* First on every row, so hearts line up down the list. */}
            {isFavorite && (
              <Ionicons accessibilityLabel="Favorite" name="heart" size={11} color={accent} style={styles.libraryTrackHeart} />
            )}
            <Text
              style={[styles.libraryTrackSubtitle, styles.libraryTrackDetailText]}
              numberOfLines={1}
              // A file name or path keeps its end (the name) in view.
              ellipsizeMode={subtitleOverride ? 'middle' : 'tail'}
            >
              {withFaintSeparators(subtitle, ' · ', highlight, styles.libraryMatch, { color: faint })}
            </Text>
            {(valueLabel !== null || isCurrent || track.duration > 0) && (
              <Text numberOfLines={1} style={[styles.libraryTrackDuration, valueLabel !== null && styles.libraryTrackSortValue]}>
                {valueLabel === null && isCurrent ? (
                  <PlayingTimeLeft duration={track.duration} dot={dot} />
                ) : (
                  <>{dot}{valueLabel !== null ? setApart(valueLabel) : formatTrackDuration(track.duration)}</>
                )}
              </Text>
            )}
          </View>
        </View>
        {selecting ? (
          // In the ⋯'s place, so nothing in the row moves.
          <View style={styles.libraryRowMenu}>
            <View style={[styles.libraryCheck, selected && styles.libraryCheckOn]}>
              {selected && <Ionicons name="checkmark" size={15} color={String(styles.primaryButtonLabel.color)} />}
            </View>
          </View>
        ) : openMenu ? (
          <Pressable
            // Web: the row is already a <button> and HTML can't nest one; the row's "Song options" action covers it.
            accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
            accessibilityLabel={`More options for ${track.title}`}
            // The dots sit at the right end of their box, so the touch area reaches on into the page's margin
            // (not beside the letters: a near miss on one would open a menu).
            hitSlop={besideLetters ? 4 : ROW_MENU_SLOP}
            onPress={() => openMenu(track)}
            style={[styles.libraryRowMenu, besideLetters && styles.libraryRowMenuBesideLetters]}
          >
            <ControlIcon name="more" size={16} tone="muted" />
          </Pressable>
        ) : (
          <View style={{ width: 6 }} />
        )}
      </Pressable>
  );
  // Only lists that offer the swipe pay for its gesture and strip.
  return swipeable ? (
    <SwipeQueue enabled={canQueue} onPlayNext={() => playNext([track])} onAddToQueue={() => addToQueue([track])}>
      {row}
    </SwipeQueue>
  ) : (
    row
  );
});

function LibraryTabBase({
  folderCount,
  tracks,
  blockedFolderIds,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onPlayAll,
  onOpenGroup,
  onOpenTrackMenu,
  onDeleteTracks,
  onExcludeFolder,
  onSearchEverywhere,
  searchText,
  onChangeSearchText: setSearchText,
  sortBy,
  onChangeSortBy: setSortBy,
  sortDirection,
  onChangeSortDirection: setSortDirection,
  onPlaced,
  contentContainerStyle,
}: {
  /** Folders with songs to show, as the Folders view lists them. */
  folderCount: number;
  tracks: MusicTrack[];
  blockedFolderIds: string[];
  currentTrackId: string | null;
  isPlaying: boolean;
  /** Plays `track` with the list as shown, sorted and filtered, as the queue. */
  onPlayTrack: (track: MusicTrack, list: MusicTrack[], freshQueue?: boolean, source?: string) => void;
  /** Play (in order) or Shuffle the songs shown. */
  onPlayAll: (list: MusicTrack[], shuffle: boolean, source?: string) => void;
  /** Opens an album or artist page (in More). */
  onOpenGroup: (route: MoreRoute) => void;
  onOpenTrackMenu: (track: MusicTrack) => void;
  /** Deletes the files of the songs picked in a selection (one Android dialog). */
  onDeleteTracks: (tracks: MusicTrack[]) => void;
  /** Hides a folder from Muse (Settings › Library › Included folders turns it back on). */
  onExcludeFolder: (folderId: string, title: string) => void;
  /** Opens the Search tab with this text, which also finds playlists and folders. */
  onSearchEverywhere: (query: string) => void;
  searchText: string;
  onChangeSearchText: (text: string) => void;
  sortBy: LibrarySort;
  onChangeSortBy: (sortBy: LibrarySort) => void;
  sortDirection: SortDirection;
  onChangeSortDirection: (direction: SortDirection) => void;
  /** The list shows the playing song, or has none to show: the launch cover waits for this. */
  onPlaced: (placed: true) => void;
  contentContainerStyle: StyleProp<ViewStyle>;
}) {
  const styles = useAppStyles();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  // A narrow phone or larger text: the gaps between the tabs and the sort close up first, so the sort's name stays whole longer.
  const isHeaderTight = windowWidth / fontScale < 390;
  // The tab row follows the tap at once; the heavy list swap renders behind it,
  // so the line keeps sliding instead of freezing while albums/artists build.
  const [tabView, setView] = useState<LibraryView>('songs');
  // Songs, then the two views picked in Settings › Library (or by holding a tab).
  const { libraryTabs } = usePreferences();
  const views = useMemo(
    () => (['songs', ...libraryTabViews(libraryTabs)] as LibraryView[]).map((id) => ({ id, label: VIEW_LABELS[id] })),
    [libraryTabs],
  );
  // A tab that was just taken away falls back to Songs.
  if (!views.some((option) => option.id === tabView)) {
    setView('songs');
  }
  const [isTabsSheetOpen, setIsTabsSheetOpen] = useState(false);
  // The tab lights up on the tap; the list follows straight after.
  const view = useDeferredValue(tabView);
  // The views built so far: each keeps its list after the first visit (ListSlot).
  const [built, setBuilt] = useState<LibraryView[]>([view]);
  if (!built.includes(view)) {
    setBuilt([...built, view]);
  }
  // Typing stays responsive; filtering catches up a moment later.
  const deferredSearchText = useDeferredValue(searchText);
  const [isSortSheetOpen, setIsSortSheetOpen] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  // One list and one search field per kept view; the one in front is `view`'s.
  const listRefs = useRef<Partial<Record<LibraryView, FlashListRef<MusicTrack | TrackGroup> | null>>>({});
  const searchInputs = useRef<Partial<Record<LibraryView, ComponentRef<typeof TextInput> | null>>>({});
  const blockedFolders = useMemo(() => new Set(blockedFolderIds), [blockedFolderIds]);
  const includedTracks = useMemo(
    () => tracks.filter((track) => !blockedFolders.has(track.folderId)),
    [blockedFolders, tracks],
  );
  // Sorting only reruns when the library or the sort choice changes, not on
  // every keystroke or playback update. Deferred, so the sheet closes and
  // the sort label updates at once while the list catches up.
  const listSortBy = useDeferredValue(sortBy);
  const listSortDirection = useDeferredValue(sortDirection);
  const sortedTracks = useMemo(
    () => sortMusicTracks(includedTracks, listSortBy, listSortDirection),
    [includedTracks, listSortBy, listSortDirection],
  );
  const words = useMemo(() => searchWords(deferredSearchText), [deferredSearchText]);
  const searching = words.length > 0;
  // The index is built on the first search word, not at launch.
  const filteredTracks = useMemo(() => {
    if (words.length === 0) {
      return sortedTracks;
    }
    const searchIndex = searchIndexFor(tracks);
    return sortedTracks.filter((track) => matchesAllWords(searchIndex.get(track.id) ?? '', words));
  }, [sortedTracks, tracks, words]);
  // Albums and artists are built only when their tab is open, and once per
  // library change, not on every keystroke or revisit.
  const allGroups = useMemo(() => (view === 'songs' ? [] : groupsOf(includedTracks, view)), [includedTracks, view]);
  const listSorts = useListSorts();
  const albumSort = savedGroupSort(listSorts['library:albums'], ALBUM_SORTS);
  const artistSort = savedGroupSort(listSorts['library:artists'], ARTIST_SORTS);
  const folderSort = savedGroupSort(listSorts['library:folders'], FOLDER_SORTS);
  const groupSort = view === 'albums' ? albumSort : view === 'folders' ? folderSort : artistSort;
  const sortedGroups = useMemo(
    () => (view === 'songs' ? [] : sortedGroupsOf(allGroups, { by: groupSort.by, direction: groupSort.direction })),
    [allGroups, groupSort.by, groupSort.direction, view],
  );
  const groups = useMemo(
    () =>
      words.length === 0
        ? sortedGroups
        : sortedGroups.filter((group) =>
            matchesAllWords(normalizeSearch(`${group.title} ${group.subtitle ?? ''}`), words),
          ),
    [sortedGroups, words],
  );
  // The sort for whichever tab is open: songs, albums or artists.
  const sortChoices =
    view === 'songs' ? SONG_SORTS : view === 'albums' ? ALBUM_SORTS : view === 'folders' ? FOLDER_SORTS : ARTIST_SORTS;
  const shownSortBy: string = view === 'songs' ? sortBy : groupSort.by;
  const shownDirection = view === 'songs' ? sortDirection : groupSort.direction;
  const shownChoice = sortChoices.find((choice) => choice.id === shownSortBy) ?? sortChoices[0];
  const selectedSortLabel = shownChoice.label;
  const directionLabels = directionLabelsFor(shownChoice.kind);
  const favoriteIds = useFavoriteIds();
  const { theme } = useContext(ThemeContext);

  // ---------------------------------------------------------------------------
  // Selection: hold a song to start; the dock steps aside for the action bar.

  const [selection, setSelection] = useState<Set<string> | null>(null);
  const isSelecting = selection !== null;
  useEffect(() => {
    setDockHidden(isSelecting);
    // The page-wide tab swipe waits too: the dock that would bring you back is gone.
    sidewaysDragLock.set(isSelecting);
    if (!isSelecting) {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelection(null);
      return true;
    });
    return () => subscription.remove();
  }, [isSelecting]);
  useEffect(
    () => () => {
      setDockHidden(false);
      sidewaysDragLock.set(false);
    },
    [],
  );
  const toggleSelected = useCallback((track: MusicTrack) => {
    hapticSelection();
    setSelection((current) => {
      const next = new Set(current ?? []);
      if (next.has(track.id)) {
        next.delete(track.id);
      } else {
        next.add(track.id);
      }
      // Android's way: picking the last one off ends the selection.
      return next.size === 0 ? null : next;
    });
  }, []);
  const startSelection = useCallback((track: MusicTrack) => {
    hapticImpact();
    setSelection(new Set([track.id]));
  }, []);
  /** The picked songs, in the order shown. */
  const selectedTracks = useMemo(
    () => (selection ? sortedTracks.filter((track) => selection.has(track.id)) : []),
    [selection, sortedTracks],
  );
  const [pickerTracks, setPickerTracks] = useState<MusicTrack[] | null>(null);
  const [groupMenu, setGroupMenu] = useState<TrackGroup | null>(null);
  const endSelectionWith = (action: (list: MusicTrack[]) => void) => {
    const list = selectedTracks;
    setSelection(null);
    if (list.length > 0) {
      action(list);
    }
  };

  // For a short moment after a view or sort change, the first rows settle in
  // one after another. Rows that mount later (scrolling) never animate.
  const [intro, setIntro] = useState<'rise' | 'left' | 'right' | null>(null);
  const introTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const startIntro = useCallback((kind: 'rise' | 'left' | 'right') => {
    clearTimeout(introTimer.current);
    setIntro(kind);
    introTimer.current = setTimeout(() => setIntro(null), INTRO_MS);
  }, []);
  useEffect(() => () => clearTimeout(introTimer.current), []);
  // A view switch starts its clock only once the new list is on screen; a
  // slow first build of albums or artists used to outlast it, so no intro.
  useEffect(() => {
    clearTimeout(introTimer.current);
    introTimer.current = setTimeout(() => setIntro(null), INTRO_MS);
  }, [view]);

  // The line under the shown view. Its place lives here, so the new list's
  // header (mounted again with the list) draws it where it was. Moved and
  // sized with transforms only (a fixed-width bar, scaled).
  const viewIndex = views.findIndex((option) => option.id === tabView);
  const shownIndex = views.findIndex((option) => option.id === view);
  // A ref, not state: the three tabs measure in the same frame, and state
  // updates from one stale copy kept only the last tab, so the line had
  // nowhere to go on the first switch.
  const tabFrames = useRef<({ x: number; width: number } | null)[]>([null, null, null]);
  // The line's two edges, animated apart: the edge on the side it travels
  // leads and the other trails, so it stretches over then settles.
  const lineLeft = useSharedValue(0);
  const lineRight = useSharedValue(0);
  const linePlaced = useRef(false);
  const placeLine = useCallback(
    (index: number, animate: boolean) => {
      const frame = tabFrames.current[index];
      if (!frame) {
        return;
      }
      const left = frame.x;
      const right = frame.x + frame.width;
      if (!animate) {
        lineLeft.set(left);
        lineRight.set(right);
        return;
      }
      const movingRight = left > lineLeft.get();
      const edge = (to: number, trails: boolean) =>
        trails ? withDelay(UNDERLINE_TRAIL_DELAY, withTiming(to, UNDERLINE_TIMING)) : withTiming(to, UNDERLINE_TIMING);
      lineLeft.set(edge(left, movingRight));
      lineRight.set(edge(right, !movingRight));
    },
    [lineLeft, lineRight],
  );
  const measureTab = (index: number, x: number, width: number) => {
    const known = tabFrames.current[index];
    if (known && known.x === x && known.width === width) {
      return;
    }
    tabFrames.current[index] = { x, width };
    // The selected tab: first time the line appears in place; later (a new
    // text size, renamed tabs) it follows the new width.
    if (index === shownIndex) {
      placeLine(index, linePlaced.current);
      linePlaced.current = true;
    }
  };
  // The line slides once the new list is on screen: building the list holds
  // Android's UI thread, which froze a line already on its way (a stutter).
  const slideLine = useCallback(() => placeLine(shownIndex, true), [placeLine, shownIndex]);
  const lineStyle = useAnimatedStyle(() => {
    const width = lineRight.get() - lineLeft.get();
    return {
      opacity: width > 0 ? 1 : 0,
      transform: [{ translateX: lineLeft.get() }, { scaleX: Math.max(width, 0) / UNDERLINE_BASE }],
    };
  });
  const chooseView = (next: LibraryView) => {
    if (next === tabView) {
      return;
    }
    hapticSelection();
    setSelection(null);
    // The field typed in stays behind with its list.
    Keyboard.dismiss();
    const nextIndex = views.findIndex((option) => option.id === next);
    clearTimeout(introTimer.current);
    if (built.includes(next)) {
      // A kept list shows as it was: no row intro, and nothing is built, so the line can go now.
      setIntro(null);
      placeLine(nextIndex, true);
    } else {
      setIntro(nextIndex > viewIndex ? 'right' : 'left');
    }
    setView(next);
  };

  const changeSort = useCallback(
    (nextSortBy: string, nextDirection: SortDirection) => {
      startIntro('rise');
      if (view === 'songs') {
        setSortBy(nextSortBy as LibrarySort);
        setSortDirection(nextDirection);
      } else {
        setListSort(`library:${view}`, { by: nextSortBy, direction: nextDirection });
      }
    },
    [setSortBy, setSortDirection, startIntro, view],
  );
  const sortButtonLabel = `Sorted by ${selectedSortLabel}, ${directionLabels[shownDirection]}. Change sorting`;
  const searchPlaceholder = view === 'songs' ? 'Search songs, artists, albums' : `Search ${view}`;
  const openSortSheet = () => {
    hapticSelection();
    setIsSortSheetOpen(true);
  };
  const reverseSort = () => {
    hapticSelection();
    changeSort(shownSortBy, shownDirection === 'ascending' ? 'descending' : 'ascending');
  };

  // ---------------------------------------------------------------------------
  // The large title scrolls away with the list, and a slim bar fades in over it.
  // The offset is read on the UI thread; JS only hears when the bar's tools appear or go.

  const insets = useSafeAreaInsets();
  const slimBarHeight = insets.top + SLIM_BAR;
  // The scroll offset of the list in front (each ListSlot feeds it).
  const scrollY = useSharedValue(0);
  /** Scroll offset where the header's search row has gone under the slim bar. */
  const searchGone = useSharedValue(Number.MAX_SAFE_INTEGER);
  const tools = useSharedValue(0);
  const [areToolsShown, setAreToolsShown] = useState(false);
  useAnimatedReaction(
    () => scrollY.get() > searchGone.get(),
    (shown, was) => {
      if (shown !== was) {
        tools.set(withTiming(shown ? 1 : 0, shown ? SLIM_IN : SLIM_OUT));
        scheduleOnRN(setAreToolsShown, shown);
      }
    },
  );
  // Faded by time, not by the scroll position: positions come every 32 ms, so a fling to the top jumped over
  // any fade tied to them, and the title popped in after the list had stopped.
  /** Scroll offset where the big title's letters are behind the bar and the small title takes over: one of them always shows. */
  const titleGone = useSharedValue(24);
  const slimBack = useSharedValue(0);
  const slimTitle = useSharedValue(0);
  useAnimatedReaction(
    () => (scrollY.get() > titleGone.get() ? 2 : scrollY.get() > TITLE_LEAVES ? 1 : 0),
    (now, was) => {
      if (now === was) return;
      // The color is quick both ways: rows already pass behind it.
      slimBack.set(withTiming(now > 0 ? 1 : 0, SLIM_OUT));
      slimTitle.set(withTiming(now > 1 ? 1 : 0, now > 1 ? SLIM_IN : SLIM_OUT));
    },
  );
  const slimBackStyle = useAnimatedStyle(() => ({ opacity: slimBack.get() }));
  const slimTitleStyle = useAnimatedStyle(() => ({ opacity: slimTitle.get() }));
  const toolsStyle = useAnimatedStyle(() => ({ opacity: tools.get() }));
  const barScroll = useBarScroll();
  const settleAfterFling = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      barScroll(event);
      // Some phones leave a list resting a few points past its top after a quick fling, until the next touch snaps it.
      if (event.nativeEvent.contentOffset.y < 0) {
        void listRefs.current[view]?.scrollToOffset({ offset: 0, animated: true });
      }
    },
    [barScroll, view],
  );
  /** The slim bar's search: back up to the real field, ready to type. */
  const jumpToSearch = () => {
    void listRefs.current[view]?.scrollToOffset({ offset: 0, animated: true });
    setTimeout(() => searchInputs.current[view]?.focus(), 300);
  };
  const playFromShown = useCallback(
    (track: MusicTrack) => onPlayTrack(track, filteredTracks, false, 'Library'),
    [filteredTracks, onPlayTrack],
  );

  // The A-Z strip: on Songs for alphabetical sorts, always on Albums/Artists.
  const letterKey = LETTER_KEYS[listSortBy];
  // Whichever view is in front, so coming back to Songs does not render its rows again.
  const songLetters = useMemo(
    () => (letterKey ? letterPositions(filteredTracks.map(letterKey)) : []),
    [filteredTracks, letterKey],
  );
  const besideLetters = songLetters.length > 1;
  const positions = useMemo(() => {
    if (view === 'songs') {
      return songLetters;
    }
    // Albums and artists: by name, or albums by artist; other orders are not A to Z.
    if (groupSort.by === 'name') {
      return letterPositions(groups.map((group) => group.title));
    }
    return groupSort.by === 'artist' ? letterPositions(groups.map((group) => group.subtitle)) : [];
  }, [groupSort.by, groups, songLetters, view]);
  const albumColumns = 2;
  const { paddingTop = 0, paddingBottom = 0, paddingHorizontal = 24 } =
    (StyleSheet.flatten(contentContainerStyle) ?? {}) as {
      paddingTop?: number;
      paddingBottom?: number;
      paddingHorizontal?: number;
    };
  const jumpTo = useCallback(
    (index: number) => {
      void listRefs.current[view]?.scrollToIndex({
        // Albums sit two to a row.
        index: view === 'albums' ? Math.floor(index / albumColumns) * albumColumns : index,
        animated: false,
        viewOffset: Number(paddingTop),
      });
    },
    [paddingTop, view],
  );
  // ---------------------------------------------------------------------------
  // The last played song: the first visit to Library finds the list on it (Songs only),
  // and a chip brings it back whenever it has scrolled out of view.

  const pageVisible = useContext(PageVisible);
  // Built ahead of the first visit, a row at a time.
  const builtTracks = useBuiltInSteps(filteredTracks, pageVisible, true);
  const currentIndex = useMemo(
    () => (currentTrackId ? filteredTracks.findIndex((track) => track.id === currentTrackId) : -1),
    [currentTrackId, filteredTracks],
  );
  /** Which way the playing song is when it is off screen; null when it shows (or there is none). */
  const [offScreen, setOffScreen] = useState<'up' | 'down' | null>(null);
  const visibleRange = useRef<[number, number] | null>(null);
  const currentIndexRef = useRef(currentIndex);
  const isVisited = useRef(false);
  /** Its onLoad came: moved before that, though it already reports rows in view, the list stays where it is. */
  const [isListUp, setIsListUp] = useState(false);
  /** The row the list was put on, and until when it may still be on its way there. */
  const placedAt = useRef(-1);
  const placingUntil = useRef(0);
  const placeOn = useCallback(
    (index: number) => {
      const list = listRefs.current.songs;
      const row = list?.getLayout(index);
      if (!list || !row) {
        return;
      }
      placedAt.current = index;
      currentIndexRef.current = index;
      const top = list.getFirstItemOffset() + row.y;
      const height = list.getWindowSize().height;
      // In view above the dock with the list at its top: there it stays, title and all.
      const isNearTop = top + row.height <= height - Number(paddingBottom);
      // The app opens with the full bar, and the jump must not fold it: held until the row is reported in view,
      // however long a slow phone takes for that.
      placingUntil.current = isNearTop ? 0 : Date.now() + 5000;
      holdBar(isNearTop ? 300 : 5000);
      // Straight to the offset, as every row is equally tall: scrollToIndex draws five steps on the way.
      list.scrollToOffset({ offset: isNearTop ? 0 : top - (height - row.height) / 2, animated: false });
      if (isNearTop) {
        onPlaced(true);
      }
    },
    [onPlaced, paddingBottom],
  );
  // Opened straight into Library, the list is up before the saved song is back: wait for it.
  const isRestored = usePlaybackValue((snapshot) => snapshot.restored);
  const isSongKnown = currentTrackId !== null || isRestored;
  useEffect(() => {
    // Once per launch: later visits keep wherever you scrolled.
    if (isVisited.current) {
      return;
    }
    if (pageVisible) {
      const isInPlace = currentIndex === placedAt.current || currentIndex < 0 || searching || view !== 'songs';
      if (!isSongKnown || (!isInPlace && !isListUp)) {
        return;
      }
      isVisited.current = true;
      if (isInPlace) {
        onPlaced(true);
      } else {
        placeOn(currentIndex);
      }
      return;
    }
    if (!isListUp || builtTracks !== filteredTracks) {
      return;
    }
    // Not visited yet: the list follows the playing song out of sight, so the visit doesn't open on a jump.
    // Asked here, as a hidden page gets no new props.
    const controller = getPlaybackController();
    let cancel = () => {};
    const follow = () => {
      const id = controller.getSnapshot().currentTrack?.id;
      const index = filteredTracks.findIndex((track) => track.id === id);
      cancel();
      if (index >= 0 && index !== placedAt.current) {
        cancel = whenLeftAlone(() => placeOn(index), STEP_MS);
      }
    };
    follow();
    const unsubscribe = controller.subscribe(follow);
    return () => {
      cancel();
      unsubscribe();
    };
  }, [builtTracks, currentIndex, filteredTracks, isListUp, isSongKnown, onPlaced, pageVisible, placeOn, searching, view]);

  const judgeOffScreen = useCallback(() => {
    // Not before the list has been put on the song: the button would show and go again.
    const range = isVisited.current && Date.now() >= placingUntil.current ? visibleRange.current : null;
    const index = currentIndexRef.current;
    setOffScreen(!range || index < 0 ? null : index < range[0] ? 'up' : index > range[1] ? 'down' : null);
  }, []);
  // One pending judgement at a time; it never comes sooner than one already waiting (a song change's longer settle).
  const judgeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const judgeAt = useRef(0);
  const judgeAfter = useCallback(
    (ms: number) => {
      const at = Math.max(Date.now() + ms, judgeAt.current);
      clearTimeout(judgeTimer.current);
      judgeAt.current = at;
      judgeTimer.current = setTimeout(() => {
        judgeAt.current = 0;
        judgeOffScreen();
      }, at - Date.now());
    },
    [judgeOffScreen],
  );
  useEffect(() => () => clearTimeout(judgeTimer.current), []);
  useEffect(() => {
    currentIndexRef.current = currentIndex;
    // Quick skips move the playing row in and out of view: the chip waits until they stop, so it doesn't blink.
    judgeAfter(LOCATE_SETTLE_MS);
  }, [currentIndex, judgeAfter]);
  const playingRow = currentIndex >= 0 ? filteredTracks[currentIndex] : null;
  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: { index: number | null }[] }) => {
      const indexes = viewableItems.map((token) => token.index).filter((index): index is number => index !== null);
      // A list with rows always has some on screen; an empty report is a moment mid-layout, not "nothing shows".
      if (indexes.length === 0) {
        return;
      }
      visibleRange.current = [Math.min(...indexes), Math.max(...indexes)];
      judgeAfter(SCROLL_SETTLE_MS);
      if (Date.now() < placingUntil.current && visibleRange.current[0] <= placedAt.current && placedAt.current <= visibleRange.current[1]) {
        placingUntil.current = 0;
        holdBar(300);
        onPlaced(true);
      }
    },
    [judgeAfter, onPlaced],
  );

  const listKey =
    view === 'songs' ? `songs:${listSortBy}:${listSortDirection}` : `${view}:${groupSort.by}:${groupSort.direction}`;

  // Each row in a clipping box (RepaintBox) as wide as the list, padding included: Android then skips whole rows
  // outside what it draws (the glass band, the rows kept off-screen) with one check, where React Native's unclipped
  // views made it walk every row's drawing. A box clips its direct child to that child's own edges, so the child
  // is a full-width view holding the padding (not flattened away): the playing row's wider card and a swiped row
  // are not cut.
  const rowBox = useMemo(() => ({ marginHorizontal: -Number(paddingHorizontal) }), [paddingHorizontal]);
  const rowPad = useMemo(() => ({ paddingHorizontal: Number(paddingHorizontal) }), [paddingHorizontal]);
  // Sorting only changes the order; rows look the same under every sort, but for the ⋯ making room for the A-Z strip.
  const renderTrack = useCallback<ListRenderItem<MusicTrack>>(
    ({ item, index }) => {
      const isCurrent = item.id === currentTrackId;
      const hidden = searching ? hiddenMatch(item, words) : null;
      return (
        <Animated.View entering={intro && index < INTRO_ROWS ? rowIntro(index, intro) : undefined}>
          <RepaintBox style={rowBox}>
            <View collapsable={false} style={rowPad}>
              <LibraryTrackRow
                track={item}
                isCurrent={isCurrent}
                isPlaying={isCurrent && isPlaying}
                isFavorite={favoriteIds.has(item.id)}
                valueLabel={null}
                highlight={searching ? words : undefined}
                note={hidden ? `${hidden.label}: ${hidden.value}` : undefined}
                swipeable
                selected={selection ? selection.has(item.id) : undefined}
                besideLetters={besideLetters}
                onPlayTrack={selection ? toggleSelected : playFromShown}
                onLongPress={selection ? toggleSelected : startSelection}
                onMenu={onOpenTrackMenu}
              />
            </View>
          </RepaintBox>
        </Animated.View>
      );
    },
    [besideLetters, currentTrackId, favoriteIds, intro, isPlaying, onOpenTrackMenu, playFromShown, rowBox, rowPad, searching, selection, startSelection, toggleSelected, words],
  );
  const albumArt = Math.floor((windowWidth - Number(paddingHorizontal) * 2 - 14) / 2);
  const renderGroup = useCallback<ListRenderItem<TrackGroup>>(
    ({ item, index }) => {
      const count = formatSongCount(item.tracks.length);
      const entering = intro && index < INTRO_ROWS ? rowIntro(index, intro) : undefined;
      const open = () => {
        hapticSelection();
        onOpenGroup(
          view === 'folders'
            ? { kind: 'folder', id: item.key }
            : { kind: 'group', group: view === 'albums' ? 'album' : 'artist', key: item.key },
        );
      };
      const openMenu = () => {
        hapticImpact();
        setGroupMenu(item);
      };
      const menuAction = [{ name: 'menu', label: 'Options' }];
      if (view === 'albums') {
        // The album's year is its newest song's, as the Year sort uses.
        let year: number | null = null;
        for (const track of item.tracks) {
          if (track.year !== null && (year === null || track.year > year)) {
            year = track.year;
          }
        }
        const detail = year === null ? count : `${year} · ${count}`;
        return (
          <Animated.View
            entering={entering}
            style={[styles.libraryAlbumCard, index % 2 === 0 ? styles.libraryAlbumCardLeft : styles.libraryAlbumCardRight]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.title}${item.subtitle ? `, ${item.subtitle}` : ''}, ${detail}`}
              accessibilityHint="Hold for Play next, Add to queue and more"
              accessibilityActions={menuAction}
              onAccessibilityAction={openMenu}
              onPress={open}
              onLongPress={openMenu}
            >
              <AlbumArtwork track={item.tracks[0]} size={albumArt} radius={16} />
              <Text numberOfLines={1} style={styles.libraryAlbumTitle}>
                {item.title}
              </Text>
              {item.subtitle ? (
                <Text numberOfLines={1} style={styles.libraryAlbumSubtitle}>
                  {item.subtitle}
                </Text>
              ) : null}
              <Text numberOfLines={1} style={styles.libraryAlbumDetail}>
                {detail}
              </Text>
            </Pressable>
          </Animated.View>
        );
      }
      const albumCount = new Set(item.tracks.map((track) => track.album ?? '')).size;
      const detail =
        view === 'folders'
          ? [count, item.subtitle].filter(Boolean).join(' · ')
          : `${count} · ${albumCount} ${albumCount === 1 ? 'album' : 'albums'}`;
      return (
        <Animated.View entering={entering}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.title}, ${detail}`}
            accessibilityActions={menuAction}
            onAccessibilityAction={openMenu}
            onPress={open}
            onLongPress={openMenu}
            style={({ pressed }) => [
              styles.libraryArtistRow,
              pressed && styles.sortSheetOptionPressed,
            ]}
          >
            {/* Up to four of the album covers inside: a circle for an artist, a rounded square for a folder. */}
            <CoverCollage tracks={item.tracks} size={56} radius={view === 'folders' ? 12 : 28} />
            <View style={styles.libraryTrackCopy}>
              <Text numberOfLines={1} style={styles.libraryTrackTitle}>
                {item.title}
              </Text>
              <Text numberOfLines={1} style={styles.libraryTrackSubtitle}>
                {detail}
              </Text>
            </View>
            <ControlIcon name="chevron-right" size={15} tone="muted" />
          </Pressable>
        </Animated.View>
      );
    },
    [albumArt, intro, onOpenGroup, styles, view],
  );
  // Song rows depend on the playing song and selection; album/artist rows don't, so a song change leaves them alone.
  const rowState = useMemo(
    () => ({ currentTrackId, isPlaying, favoriteIds, intro, selection }),
    [currentTrackId, favoriteIds, intro, isPlaying, selection],
  );
  /** What Shuffle plays: the songs shown, or the songs of the albums or artists shown. */
  const shuffleList = useMemo(
    () => (view === 'songs' ? filteredTracks : groups.flatMap((group) => group.tracks)).filter((track) => track.uri),
    [filteredTracks, groups, view],
  );
  const plural = (count: number, one: string, many: string) =>
    `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
  // The title's summary counts everything, so this line only shows while searching.
  const countLine = !searching
    ? null
    : view === 'songs'
      ? `${filteredTracks.length.toLocaleString('en-US')} of ${plural(includedTracks.length, 'song', 'songs')}`
      : `${groups.length.toLocaleString('en-US')} of ${plural(allGroups.length, view.slice(0, -1), view)}`;

  // The top, in order: the title and a one-line summary,
  // the views with the sort beside them, then search with Shuffle beside it.
  const listHeader = (
    <>
      <View style={styles.libraryIntro}>
        <Text
          accessibilityRole="header"
          style={styles.libraryHeading}
          // Its letters stand on a line four fifths down its height, at any text size.
          onLayout={(event) => {
            titleGone.set(Number(paddingTop) + Number(styles.libraryIntro.marginTop) + event.nativeEvent.layout.height * 0.8 - slimBarHeight);
          }}
        >
          Library
        </Text>
        <LibrarySummary
          summary={[
            plural(includedTracks.length, 'song', 'songs'),
            plural(folderCount, 'folder', 'folders'),
          ].join(' · ')}
        />
      </View>

      {/* Songs and two more views as text tabs (hold one to change them), the sort at the right of the same row. */}
      <View style={styles.libraryViewRow}>
        <View accessibilityRole="tablist" style={[styles.libraryViewTabs, isHeaderTight && styles.libraryViewTabsTight]}>
          {views.map((option, index) => {
            const selected = option.id === tabView;
            return (
              <Pressable
                key={option.id}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                hitSlop={{ left: 10, right: 10 }}
                accessibilityHint="Hold to change the tabs"
                onPress={() => chooseView(option.id)}
                onLongPress={() => {
                  hapticImpact();
                  setIsTabsSheetOpen(true);
                }}
                onLayout={(event) => measureTab(index, event.nativeEvent.layout.x, event.nativeEvent.layout.width)}
                style={styles.libraryViewTab}
              >
                <Text style={[styles.libraryViewTabLabel, selected && styles.libraryViewTabLabelActive]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
          <Animated.View
            pointerEvents="none"
            // Theme colors set here: the style converter has no light match for a light bar.
            style={[styles.libraryViewTabLine, { backgroundColor: theme === 'light' ? '#192218' : '#F5F5F7' }, lineStyle]}
          />
        </View>
        {/* The arrow reverses in one tap; the name opens the sheet. */}
        <View style={[styles.librarySortControls, styles.librarySortBesideTabs]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Reverse order. Now ${directionLabels[shownDirection]}`}
            hitSlop={{ top: 6, bottom: 6, left: 8, right: 2 }}
            onPress={reverseSort}
            style={[styles.librarySortReverse, isHeaderTight && styles.librarySortReverseTight]}
          >
            <ControlIcon name={shownDirection === 'ascending' ? 'sort-up' : 'sort-down'} size={14} tone="accent" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={sortButtonLabel}
            hitSlop={{ top: 6, bottom: 6 }}
            onPress={openSortSheet}
            style={[styles.librarySortLink]}
          >
            <Text numberOfLines={1} style={styles.librarySortButtonText}>
              {selectedSortLabel}
            </Text>
          </Pressable>
        </View>
      </View>

      <View
        style={styles.librarySearchRow}
        // Once scrolled past this row, the slim bar takes over search and sort.
        onLayout={(event) => {
          const { y, height } = event.nativeEvent.layout;
          searchGone.set(Number(paddingTop) + y + height - slimBarHeight);
        }}
      >
        <View
          style={[
            styles.searchPill,
            styles.librarySearchField,
            isSearchFocused && styles.librarySearchFieldFocused,
          ]}
        >
          <SearchInput
            inputRef={(input) => {
              searchInputs.current[view] = input;
            }}
            query={searchText}
            onChangeQuery={setSearchText}
            onFocusChange={setIsSearchFocused}
            placeholder={searchPlaceholder}
            accessibilityLabel={`Search ${view}`}
          />
        </View>
        {/* Shuffles exactly what is shown: after a search, just those songs. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Shuffle ${plural(shuffleList.length, 'song', 'songs')}`}
          disabled={shuffleList.length === 0}
          onPress={() => {
            hapticSelection();
            onPlayAll(shuffleList, true, 'Library');
          }}
          style={({ pressed }) => [
            styles.libraryShuffleButton,
            shuffleList.length === 0 && styles.libraryTrackRowDisabled,
            pressed && styles.libraryActionPressed,
          ]}
        >
          <ControlIcon name="shuffle" size={18} tone="accent" />
        </Pressable>
      </View>
      {countLine !== null && (
        <Text numberOfLines={1} style={styles.libraryCountLine} accessibilityLiveRegion="polite">
          {countLine}
        </Text>
      )}
      <View style={styles.libraryRows} />
    </>
  );

  const listEmpty =
    tracks.length > 0 && includedTracks.length === 0 ? (
      <View style={styles.emptyRotation}>
        <Text style={styles.emptyTitle}>No music in your library</Text>
        <Text style={styles.emptyDescription}>
          Turn on a music folder in Settings › Library to see its songs here.
        </Text>
      </View>
    ) : (
      <View style={styles.emptyRotation}>
        <Text style={styles.emptyTitle}>
          {searching ? `Nothing matches "${deferredSearchText.trim()}"` : `No ${view} found`}
        </Text>
        <Text style={styles.emptyDescription}>
          {searching
            ? view === 'songs'
              ? 'Try a shorter word, or an artist or album name.'
              : `Try a shorter word, or look in ${view === 'albums' ? 'Artists' : 'Albums'}.`
            : 'Rescan your music in Settings › Library to look for songs.'}
        </Text>
        {searching && (
          // Not a dead end: the Search tab also looks in playlists, genres and folders.
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Also looks in playlists, genres and folders"
            onPress={() => onSearchEverywhere(deferredSearchText.trim())}
            style={[
              styles.homeChip,
              styles.homeChipAction,
              styles.libraryEmptyAction,
            ]}
          >
            <Text style={styles.homeChipActionText}>Search everywhere</Text>
          </Pressable>
        )}
      </View>
    );

  // The list in front; ListSlot keeps the others as they were.
  const frontList =
    view === 'songs' ? (
      <FlashList
        // A new sort rebuilds the list, so the new order settles in from the top.
        key={listKey}
        ref={(songs: FlashListRef<MusicTrack> | null) => {
          listRefs.current.songs = songs as FlashListRef<MusicTrack | TrackGroup> | null;
        }}
        data={builtTracks}
        keyExtractor={getTrackKey}
        // Filtering must not scroll to wherever the old top row went (FlashList
        // keeps it in view by default, which suits chats, not search).
        maintainVisibleContentPosition={NO_ANCHOR}
        renderItem={renderTrack}
        renderScrollComponent={renderFoldScroll}
        // Rows depend on the current song, play state and selection as well as the data.
        extraData={rowState}
        ListHeaderComponent={listHeader}
        onLoad={() => {
          slideLine();
          setIsListUp(true);
        }}
        ListEmptyComponent={listEmpty}
        contentContainerStyle={contentContainerStyle}
        keyboardShouldPersistTaps="handled"
        // Scrolling the results puts the keyboard away, as in Search.
        keyboardDismissMode="on-drag"
        onScroll={barScroll}
        // Also turns on Android's fling-end event, which carries the final offset: a
        // throttled last scroll event left the titles folded with the list at the top.
        onMomentumScrollEnd={settleAfterFling}
        scrollEventThrottle={32}
        showsVerticalScrollIndicator={false}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={HALF_VISIBLE}
      />
    ) : (
      <FlashList
        key={listKey}
        ref={(groups: FlashListRef<TrackGroup> | null) => {
          listRefs.current[view] = groups as FlashListRef<MusicTrack | TrackGroup> | null;
        }}
        data={groups}
        keyExtractor={getGroupKey}
        numColumns={view === 'albums' ? albumColumns : 1}
        maintainVisibleContentPosition={NO_ANCHOR}
        renderItem={renderGroup}
        renderScrollComponent={renderFoldScroll}
        extraData={intro}
        ListHeaderComponent={listHeader}
        onLoad={slideLine}
        ListEmptyComponent={listEmpty}
        contentContainerStyle={contentContainerStyle}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onScroll={barScroll}
        // Also turns on Android's fling-end event, which carries the final offset: a
        // throttled last scroll event left the titles folded with the list at the top.
        onMomentumScrollEnd={settleAfterFling}
        scrollEventThrottle={32}
        showsVerticalScrollIndicator={false}
      />
    );

  const selectedCount = selection?.size ?? 0;
  const groupKind = view === 'albums' ? 'ALBUM' : view === 'folders' ? 'FOLDER' : 'ARTIST';
  const closeGroupMenu = (then?: () => void) => {
    setGroupMenu(null);
    then?.();
  };
  const playableOf = (group: TrackGroup) => group.tracks.filter((track) => track.uri);

  return (
    <View style={styles.mainScroll}>
      {/*
        FlashList reuses row views as they scroll off instead of creating new
        ones, which keeps scrolling smooth on slow phones. Rows must not set
        a `key` inside, or reuse is lost. Each tab is its own list, kept
        once built; only the one in front gets new props.
      */}
      {built
        .filter((id) => views.some((option) => option.id === id))
        .map((id) => (
          <ListSlot key={id} hidden={id !== view} scrollY={scrollY}>
            {id === view ? frontList : null}
          </ListSlot>
        ))}

      {/* Back to the playing song, only while it is out of view. */}
      {view === 'songs' && offScreen && playingRow && !selection ? (
        <Animated.View
          entering={FadeIn.duration(160)}
          exiting={FadeOut.duration(140)}
          pointerEvents="box-none"
          style={[styles.libraryLocateWrap, { bottom: Number(paddingBottom) - 8 }]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Go to the playing song, ${playingRow.title}`}
            onPress={() => {
              hapticSelection();
              void listRefs.current.songs?.scrollToIndex({ index: currentIndex, animated: true, viewPosition: 0.5 });
            }}
            style={[styles.homeChip, styles.homeChipAction, styles.libraryLocateChip]}
          >
            <ControlIcon name={offScreen === 'up' ? 'chevron-up' : 'chevron-down'} size={14} tone="accent" />
            <Text style={styles.homeChipActionText}>Playing song</Text>
          </Pressable>
        </Animated.View>
      ) : null}

      {/*
        The slim bar: the page color as the big title goes behind it, the name once its letters are gone,
        then search and sort join it once the header's own row has gone.
      */}
      <View
        pointerEvents="box-none"
        style={[
          styles.librarySlimBar,
          { height: slimBarHeight, paddingTop: insets.top, paddingHorizontal: Number(paddingHorizontal) },
        ]}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.librarySlimBack, slimBackStyle]} />
        <Animated.Text
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.librarySlimTitle, slimTitleStyle]}
        >
          Library
        </Animated.Text>
        <Animated.View
          pointerEvents={areToolsShown ? 'auto' : 'none'}
          importantForAccessibility={areToolsShown ? 'auto' : 'no-hide-descendants'}
          style={[styles.librarySlimTools, toolsStyle]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={searchText ? `Search: ${searchText}. Edit search` : `Search ${view}`}
            onPress={jumpToSearch}
            style={({ pressed }) => [styles.librarySlimTool, pressed && styles.libraryActionPressed]}
          >
            <ControlIcon name="search" size={18} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={sortButtonLabel}
            onPress={openSortSheet}
            style={({ pressed }) => [styles.librarySlimTool, pressed && styles.libraryActionPressed]}
          >
            <ControlIcon name={shownDirection === 'ascending' ? 'sort-up' : 'sort-down'} size={16} tone="accent" />
          </Pressable>
        </Animated.View>
      </View>

      {positions.length > 1 && !isSelecting && (
        <AlphabetIndex
          positions={positions}
          onJump={jumpTo}
          top={Number(paddingTop) + 120}
          bottom={Number(paddingBottom)}
        />
      )}

      {/* Selecting: a count with Cancel and Select all on top, the actions where the dock was. */}
      {isSelecting && (
        <Animated.View
          entering={TOP_IN}
          exiting={TOP_OUT}
          style={[styles.librarySelectBar, { height: slimBarHeight, paddingTop: insets.top }]}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => setSelection(null)}
            hitSlop={8}
            style={({ pressed }) => [styles.librarySelectButton, pressed && styles.libraryActionPressed]}
          >
            <Text style={styles.librarySelectButtonText}>Cancel</Text>
          </Pressable>
          <Text accessibilityLiveRegion="polite" style={styles.librarySelectCount}>
            {selectedCount.toLocaleString('en-US')} selected
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              hapticSelection();
              setSelection(new Set(filteredTracks.map((track) => track.id)));
            }}
            hitSlop={8}
            style={({ pressed }) => [styles.librarySelectButton, pressed && styles.libraryActionPressed]}
          >
            <Text style={styles.librarySelectButtonText}>Select all</Text>
          </Pressable>
        </Animated.View>
      )}
      {isSelecting && (
        <Animated.View
          entering={BAR_IN}
          exiting={BAR_OUT}
          accessibilityRole="toolbar"
          accessibilityLabel={`${selectedCount} selected songs`}
          style={[styles.librarySelectActions, { bottom: insets.bottom + 14 }]}
        >
          <SelectAction icon="play" label="Play" onPress={() => endSelectionWith((list) => onPlayAll(list, false, 'Library'))} />
          <SelectAction icon="play-next" label="Play next" onPress={() => endSelectionWith(playNext)} />
          <SelectAction icon="queue-add" label="Queue" onPress={() => endSelectionWith(addToQueue)} />
          <SelectAction
            icon="playlist-add"
            label="Playlist"
            onPress={() => {
              const list = selectedTracks;
              setSelection(null);
              setPickerTracks(list);
            }}
          />
          <SelectAction icon="delete" label="Delete" danger onPress={() => endSelectionWith(onDeleteTracks)} />
        </Animated.View>
      )}

      <LibraryTabsSheet visible={isTabsSheetOpen} onClose={() => setIsTabsSheetOpen(false)} />
      <SortSheet
        visible={isSortSheetOpen}
        title={`Sort ${view}`}
        choices={sortChoices}
        sortBy={shownSortBy}
        sortDirection={shownDirection}
        onChangeSort={changeSort}
        onClose={() => setIsSortSheetOpen(false)}
      />
      {/* Hold an album or artist: play it, queue it, or add it to a playlist. */}
      <Sheet
        visible={groupMenu !== null}
        eyebrow={groupKind}
        title={groupMenu?.title ?? ''}
        onClose={() => setGroupMenu(null)}
      >
        {groupMenu && (
          <View style={styles.sheetList}>
            <SheetRow
              icon={<ControlIcon name="play" size={18} tone="accent" />}
              label="Play"
              onPress={() => closeGroupMenu(() => onPlayAll(playableOf(groupMenu), false, groupMenu.title))}
            />
            <SheetRow
              icon={<ControlIcon name="shuffle" size={18} tone="accent" />}
              label="Shuffle"
              onPress={() => closeGroupMenu(() => onPlayAll(playableOf(groupMenu), true, groupMenu.title))}
            />
            <SheetRow
              icon={<ControlIcon name="play-next" size={18} tone="accent" />}
              label="Play next"
              onPress={() => closeGroupMenu(() => playNext(groupMenu.tracks))}
            />
            <SheetRow
              icon={<ControlIcon name="queue-add" size={18} tone="accent" />}
              label="Add to queue"
              onPress={() => closeGroupMenu(() => addToQueue(groupMenu.tracks))}
            />
            <SheetRow
              icon={<ControlIcon name="playlist-add" size={18} tone="accent" />}
              label="Add to playlist"
              onPress={() => {
                const list = groupMenu.tracks;
                setGroupMenu(null);
                // The menu fades out before the picker comes up (two sheets clash on Android).
                setTimeout(() => setPickerTracks(list), 260);
              }}
            />
            {view === 'folders' && (
              <>
                <SheetRow
                  icon={<ControlIcon name="hide" size={18} tone="muted" />}
                  label="Exclude from Muse"
                  detail="Turn it on again in Settings › Library"
                  onPress={() => closeGroupMenu(() => onExcludeFolder(groupMenu.key, groupMenu.title))}
                />
                <SheetRow
                  icon={<ControlIcon name="delete" size={18} tone="danger" />}
                  label="Delete from phone"
                  detail={`${formatSongCount(groupMenu.tracks.length)}. Other files stay`}
                  danger
                  onPress={() => {
                    const list = groupMenu.tracks;
                    setGroupMenu(null);
                    // After the menu has gone: the confirm comes up next.
                    setTimeout(() => onDeleteTracks(list), 260);
                  }}
                />
              </>
            )}
          </View>
        )}
      </Sheet>
      <PlaylistPickerSheet tracks={pickerTracks} onClose={() => setPickerTracks(null)} />
    </View>
  );
}

function SelectAction({
  icon,
  label,
  danger = false,
  onPress,
}: {
  icon: 'play' | 'play-next' | 'queue-add' | 'playlist-add' | 'delete';
  label: string;
  danger?: boolean;
  onPress: () => void;
}) {
  const styles = useAppStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label === 'Queue' ? 'Add to queue' : label === 'Playlist' ? 'Add to playlist' : label}
      onPress={() => {
        hapticSelection();
        onPress();
      }}
      style={({ pressed }) => [styles.librarySelectAction, pressed && styles.libraryActionPressed]}
    >
      <ControlIcon name={icon} size={20} tone={danger ? 'danger' : 'accent'} />
      <Text style={[styles.librarySelectActionText, danger && styles.sheetRowDanger]}>{label}</Text>
    </Pressable>
  );
}

// Skips renders when its props are unchanged (the app re-renders on every play, pause and song change).
export const LibraryTab = memo(LibraryTabBase);

/** The line under the title: how much music there is, or how far Muse is with its covers and seek bars after a scan. */
function LibrarySummary({ summary }: { summary: string }) {
  const styles = useAppStyles();
  const ready = useGettingReady();
  return (
    <Text numberOfLines={1} style={styles.libraryDescription}>
      {ready
        ? `Getting ${ready.what} ready · ${ready.done.toLocaleString('en-US')} of ${ready.total.toLocaleString('en-US')}`
        : summary}
    </Text>
  );
}
