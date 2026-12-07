import { memo, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Pressable } from '../components/Pressable';
import { FlashList, type FlashListRef, type ListRenderItem } from '@shopify/flash-list';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { EASE_OUT } from '../motion/motion';
import { ThemeContext } from '../theme/theme';
import type { MusicTrack, RepeatMode } from '../types';
import { AlbumArtwork } from '../components/AlbumArtwork';
import { ControlIcon } from '../components/icons';
import { EqualizerBars } from '../components/EqualizerBars';
import { NamePrompt } from '../components/NamePrompt';
import { Sheet, SheetRow } from '../components/Sheet';
import { showToast } from '../components/Toast';
import { addToPlaylist, createPlaylist } from '../library/playlists';
import { getPlaybackController } from '../playback/PlaybackController';
import { usePlaybackValue } from '../playback/usePlayback';
import { useAppStyles } from '../theme/styles';
import { hapticSelection } from '../utils/haptics';
import { QueueDragGhost, QueueRow, ROW_NUMBER, useQueueDrag, type QueueScroller } from './UpNextList';
import { PANE_ROW_HEIGHT } from './playerFrame';
import { usePaneLook } from './skins/PaneLook';
import { withAlpha } from './skins/lens/look';
import { formatTrackDuration } from '../utils/format';

/** Songs played before, shown above the current one. */
const HISTORY_SHOWN = 30;
// Off: it follows an old row when history reorders while hidden, and undoes the reveal's scroll.
// Rows above the song playing are all one height, so a plain offset stays put.
const KEEP_OFFSET = { disabled: true };
const LIST_FADE = { duration: 160, easing: EASE_OUT };

type Item =
  | { kind: 'past'; key: string; track: MusicTrack }
  | { kind: 'now'; key: string; track: MusicTrack }
  | { kind: 'head'; key: string; count: number }
  | { kind: 'next'; key: string; track: MusicTrack; index: number }
  | { kind: 'empty'; key: string };
const getKey = (item: Item) => item.key;
const getType = (item: Item) => item.kind;

/**
 * Up Next, in the full player. Opens on the song playing (on a soft pill),
 * with what played before peeking above it, dimmed; a tap plays one again.
 * Then the heading (count, Shuffle, Repeat, more) and the whole queue in a
 * recycling list, so a queue of thousands costs the same as thirty. Hold a
 * song (or press its handle) and drag it to a new place, swipe left to remove.
 * The player builds it ahead and keeps it, hidden while another view shows;
 * hidden, it stays as it was (see sameWhileHidden) and catches up as it is shown.
 */
export const QueuePane = memo(function QueuePane({
  shown,
  queue,
  currentIndex,
  recent,
  shuffle,
  repeatMode,
  onSelect,
  onMove,
  onRemove,
  onToggleShuffle,
  onCycleRepeat,
}: QueuePaneProps) {
  const styles = useAppStyles();
  const look = usePaneLook();
  const { theme } = useContext(ThemeContext);
  // The song playing and switched-on buttons sit on the accent's soft tint, unless the skin has its own.
  const soft = useMemo(() => {
    const tint = { backgroundColor: withAlpha(String(styles.libraryTrackTitleCurrent.color), theme === 'dark' ? 0.17 : 0.13, 'transparent') };
    return { now: look.queueNowRow ?? tint, on: look.queueChipOn ?? tint };
  }, [look, styles, theme]);
  const [sheet, setSheet] = useState<'menu' | 'name' | null>(null);
  // The player closed or went back to the cover with the menu up: the list stays, its menu goes.
  if (!shown && sheet) {
    setSheet(null);
  }
  const current = queue[currentIndex];
  const upcoming = useMemo(() => queue.slice(currentIndex + 1), [currentIndex, queue]);
  const upcomingSeconds = useMemo(
    () => (look.queueTotal ? upcoming.reduce((sum, track) => sum + Math.max(0, track.duration), 0) : 0),
    [look.queueTotal, upcoming],
  );
  /** A skin's colour for an icon, off or on, or undefined for the app's own tones. */
  const modeColor = useCallback((on: boolean) => (on ? look.queueModeOnColor : look.queueModeColor), [look]);
  const firstQueueIndex = currentIndex + 1;
  const items = useMemo(() => {
    const list: Item[] = [];
    // Recent songs are unique. Keys follow the song, not its spot (see below).
    recent
      .filter((track) => track.id !== current?.id)
      .slice(0, HISTORY_SHOWN)
      .reverse()
      .forEach((track) => list.push({ kind: 'past', key: `past:${track.id}`, track }));
    if (current) {
      list.push({ kind: 'now', key: 'now', track: current });
    }
    list.push({ kind: 'head', key: 'head', count: upcoming.length });
    if (upcoming.length === 0) {
      list.push({ kind: 'empty', key: 'empty' });
    }
    // Keyed by song (counting repeats, as a song can be queued twice), not by
    // position: a reorder, a removal or the next song then moves rows instead
    // of handing every row below to another song, which redrew every cover.
    const seen = new Map<string, number>();
    upcoming.forEach((track, index) => {
      const repeat = seen.get(track.id) ?? 0;
      seen.set(track.id, repeat + 1);
      list.push({ kind: 'next', key: `next:${track.id}#${repeat}`, track, index });
    });
    return list;
  }, [current, recent, upcoming]);
  // Opens on the song playing, with up to a row and a half of what played before above it.
  const [opening] = useState(() => {
    const index = Math.max(0, items.findIndex((item) => item.kind === 'now'));
    return { index, params: { viewOffset: -Math.min(index, 1.5) * PANE_ROW_HEIGHT } };
  });
  // FlashList fills its first screen in batches and settles the scroll to
  // the song playing over a few frames. The list fades in once that is done,
  // so rows never pop in or jump while the pane comes in.
  const listShown = useSharedValue(0);
  const visible = useSharedValue(shown ? 1 : 0);
  const listStyle = useAnimatedStyle(() => ({ opacity: listShown.get() * visible.get() }));
  const showList = useCallback(() => listShown.set(withTiming(1, LIST_FADE)), [listShown]);

  const move = useCallback(
    (from: number, to: number) => onMove(firstQueueIndex + from, firstQueueIndex + to),
    [firstQueueIndex, onMove],
  );
  // Where the list is scrolled to and how far it goes, for a drag that scrolls it at the edges.
  const listRef = useRef<FlashListRef<Item>>(null);
  const scroll = useRef({ offset: 0, content: 0, view: 0 });
  const trackScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    scroll.current = { offset: contentOffset.y, content: contentSize.height, view: layoutMeasurement.height };
  }, []);
  const scroller = useMemo<QueueScroller>(
    () => ({
      offset: () => scroll.current.offset,
      max: () => scroll.current.content - scroll.current.view,
      scrollTo: (offset) => {
        scroll.current.offset = offset;
        listRef.current?.scrollToOffset({ offset, animated: false });
      },
    }),
    [],
  );
  // Dragging a song (see useQueueDrag): rows start it, this pane's wrapper keeps the finger.
  const { values, ghost, wrapperRef, startDrag, responder, dragging, reset } = useQueueDrag(upcoming.length, move, scroller, PANE_ROW_HEIGHT);
  // A song ending mid-drag shifts Up Next too, so a held song is let go then as well.
  useLayoutEffect(reset, [reset, queue, currentIndex]);
  // Shown again: on the song playing, as when it was built. Songs played since
  // came in above it, so it is moved once the list has laid them out: sooner, the
  // list is still the old length and the scroll stops short. A frame on, as Android
  // runs a scroll before the resize sent with it. Only played songs (one row height each) are above.
  const wasShown = useRef(shown);
  const revealAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    // Faded in, as it can come in late in the cover's flight while React catches up.
    visible.set(shown ? withTiming(1, LIST_FADE) : 0);
    if (shown && !wasShown.current) {
      const played = Math.max(0, items.findIndex((item) => item.kind === 'now'));
      revealAt.current = Math.max(0, played - 1.5) * PANE_ROW_HEIGHT;
    }
    wasShown.current = shown;
  }, [items, shown, visible]);
  // Runs after every settled layout: this pane's own re-render on reveal brings one.
  const placeReveal = useCallback(() => {
    const offset = revealAt.current;
    if (offset === null) {
      return;
    }
    revealAt.current = null;
    requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset, animated: false }));
  }, []);

  const saveAsPlaylist = (name: string) => {
    setSheet(null);
    const songs = [current, ...upcoming].filter((track): track is MusicTrack => Boolean(track));
    addToPlaylist(createPlaylist(name), songs.map((track) => track.id));
    showToast('Saved as playlist', { detail: `${name} · ${songs.length} ${songs.length === 1 ? 'song' : 'songs'}`, icon: 'playlist' });
  };

  const renderItem = useCallback<ListRenderItem<Item>>(
    ({ item }) => {
      switch (item.kind) {
        case 'past':
        case 'now': {
          const past = item.kind === 'past';
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={past ? `Play ${item.track.title} again` : `Now playing, ${item.track.title}`}
              disabled={!past}
              onPress={() => {
                hapticSelection();
                getPlaybackController().playNow(item.track);
              }}
              style={[styles.playerPaneRow, past ? styles.playerPaneRowPast : soft.now]}
            >
              {look.queueNumbered && <Text style={[ROW_NUMBER, look.queueNumber]}>{past ? '' : currentIndex + 1}</Text>}
              <View style={[styles.libraryArtWrap, look.queueArtRadius !== undefined && { borderRadius: look.queueArtRadius }]}>
                <AlbumArtwork track={item.track} size={46} radius={look.queueArtRadius} />
                {!past && (
                  <View style={styles.libraryArtOverlay}>
                    <NowBars />
                  </View>
                )}
              </View>
              <View style={styles.playerQueueCopy}>
                <Text
                  numberOfLines={1}
                  style={[styles.playerQueueTitle, styles.playerPaneSong, look.queueTitle, !past && styles.libraryTrackTitleCurrent, !past && look.queueNowTitle]}
                >
                  {item.track.title}
                </Text>
                <Text numberOfLines={1} style={[styles.playerQueueArtist, styles.playerPaneArtist, look.queueArtist]}>
                  {item.track.artist || item.track.folderTitle}
                </Text>
              </View>
              {item.track.duration > 0 && <Text style={[styles.playerPaneLength, look.queueDuration]}>{formatTrackDuration(item.track.duration)}</Text>}
            </Pressable>
          );
        }
        case 'head': {
          const repeats = repeatMode !== 'none';
          return (
            <View style={styles.playerPaneHead}>
              <Text style={[styles.playerPaneHeadTitle, look.queueLabel]}>{look.queueLabelCase === 'sentence' ? 'Up next' : 'Up Next'}</Text>
              <Text numberOfLines={1} style={[styles.playerPaneCount, look.queueCount]}>
                {item.count} {item.count === 1 ? 'song' : 'songs'}
                {look.queueTotal && upcomingSeconds > 0 ? `  ·  ${formatTrackDuration(upcomingSeconds)}` : ''}
              </Text>
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel="Shuffle"
                accessibilityState={{ checked: shuffle }}
                onPress={onToggleShuffle}
                style={[styles.playerPaneMode, look.queueChip, shuffle && soft.on]}
              >
                <ControlIcon name="shuffle" size={16} tone={shuffle ? 'accent' : 'muted'} color={modeColor(shuffle)} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={repeatMode === 'none' ? 'Repeat off' : repeatMode === 'all' ? 'Repeat all' : 'Repeat one'}
                onPress={onCycleRepeat}
                style={[styles.playerPaneMode, look.queueChip, repeats && soft.on]}
              >
                <ControlIcon name="repeat" size={16} tone={repeats ? 'accent' : 'muted'} showOne={repeatMode === 'single'} color={modeColor(repeats)} />
              </Pressable>
              {item.count > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="More for Up Next: save as playlist, clear"
                  onPress={() => setSheet('menu')}
                  style={[styles.playerPaneMode, look.queueChip]}
                >
                  <ControlIcon name="more" size={16} tone="muted" color={modeColor(false)} />
                </Pressable>
              )}
            </View>
          );
        }
        case 'empty':
          return (
            <Text style={[styles.playerPaneEmptyText, look.emptyText, styles.playerPaneQueueEmpty]}>
              Nothing after this song. Swipe songs in Library to add them.
            </Text>
          );
        case 'next':
          return (
            <QueueRow
              track={item.track}
              index={item.index}
              count={upcoming.length}
              queueIndex={firstQueueIndex + item.index}
              drag={values}
              last={item.index === upcoming.length - 1}
              onStartDrag={startDrag}
              onSelect={onSelect}
              onMove={move}
              onRemove={onRemove}
              removeLabel="Remove from Up Next"
              plain
              number={look.queueNumbered ? firstQueueIndex + item.index + 1 : undefined}
            />
          );
      }
    },
    [currentIndex, look, modeColor, soft, startDrag, values, firstQueueIndex, move, onCycleRepeat, onRemove, onSelect, onToggleShuffle, repeatMode, shuffle, styles, upcoming.length, upcomingSeconds],
  );

  return (
    <>
      <Animated.View
        ref={wrapperRef}
        collapsable={false}
        pointerEvents={shown ? 'auto' : 'none'}
        importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
        style={[styles.playerPaneQueue, listStyle]}
        {...responder}
      >
        <FlashList
          ref={listRef}
          data={items}
          keyExtractor={getKey}
          getItemType={getType}
          renderItem={renderItem}
          // Still while a song is dragged, so the drag keeps the finger.
          scrollEnabled={!dragging}
          initialScrollIndex={opening.index}
          initialScrollIndexParams={opening.params}
          maintainVisibleContentPosition={KEEP_OFFSET}
          onCommitLayoutEffect={placeReveal}
          onLoad={showList}
          onScroll={trackScroll}
          onContentSizeChange={(_width, height) => {
            scroll.current.content = height;
          }}
          onLayout={(event) => {
            scroll.current.view = event.nativeEvent.layout.height;
          }}
          contentContainerStyle={styles.playerPaneList}
          showsVerticalScrollIndicator={false}
        />
        {/* The song being dragged floats here, above the list and its recycling. */}
        <QueueDragGhost ghost={ghost} plain />
      </Animated.View>
      <Sheet
        visible={sheet === 'menu'}
        eyebrow="UP NEXT"
        title={`${upcoming.length} ${upcoming.length === 1 ? 'song' : 'songs'}`}
        onClose={() => setSheet(null)}
      >
        <View style={styles.sheetBody}>
          <SheetRow icon={<ControlIcon name="playlist-add" size={18} tone="accent" />} label="Save as playlist" onPress={() => setSheet('name')} />
          <SheetRow
            icon={<ControlIcon name="delete" size={18} tone="muted" />}
            label="Clear Up Next"
            danger
            onPress={() => {
              setSheet(null);
              hapticSelection();
              getPlaybackController().clearUpNext();
              showToast('Up Next cleared', { icon: 'queue' });
            }}
          />
        </View>
      </Sheet>
      <NamePrompt
        visible={sheet === 'name'}
        title="Save Up Next"
        initialName="Up Next"
        actionLabel="Save playlist"
        onClose={() => setSheet(null)}
        onSubmit={saveAsPlaylist}
      />
    </>
  );
}, sameWhileHidden);

type QueuePaneProps = {
  /** Up Next is the view showing (or fading out). */
  shown: boolean;
  queue: MusicTrack[];
  currentIndex: number;
  /** Recently played songs, newest first. */
  recent: MusicTrack[];
  /** Read by the playing row's bars on their own (NowBars), so play and pause do not redraw every row. */
  isPlaying: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  onSelect: (queueIndex: number) => void;
  onMove: (fromQueueIndex: number, toQueueIndex: number) => void;
  onRemove: (queueIndex: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
};

/** Hidden, songs changing do not redraw the list: it would only cost each song change, unseen. */
function sameWhileHidden(before: QueuePaneProps, after: QueuePaneProps) {
  if (!before.shown && !after.shown) {
    return true;
  }
  return (Object.keys(after) as (keyof QueuePaneProps)[]).every((key) => Object.is(before[key], after[key]));
}

/** The playing row's bars. They follow play and pause by themselves. */
function NowBars() {
  const isPlaying = usePlaybackValue((snapshot) => snapshot.isPlaying);
  return <EqualizerBars playing={isPlaying} size={14} />;
}
