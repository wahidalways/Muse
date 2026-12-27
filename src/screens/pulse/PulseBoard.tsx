import { memo, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PixelRatio, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View, type TextStyle } from 'react-native';
// The gesture library's ScrollView claims sideways drags before the tab swipe.
import { ScrollView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  LinearTransition,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { PLAY_STEP_MS, usePlayStep } from '../../motion/playStep';
import Svg, { Circle, Path } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ListeningEvent, MusicTrack } from '../../types';
import { busiestHours, peakIndex, type ListeningStats, type getWeek } from '../../history/stats';
import type { Mix } from '../../history/mixes';
import { groupBoard, packRows, WIDGETS, type BoardItem, type WidgetId } from '../../settings/pulseBoard';
import { AlbumArtwork } from '../../components/AlbumArtwork';
import { MixCover } from '../../components/CoverCollage';
import { EqualizerBars } from '../../components/EqualizerBars';
import { RepaintBox } from '../../components/RepaintBox';
import { RollingLine, RollingText } from '../../components/RollingText';
import { PressableScale } from '../../components/PressableScale';
import { PageVisible } from '../../components/TabLayer';
import { formatHour, formatListeningTime, formatTimeAgo, percentChange } from '../../utils/format';
import { hapticImpact, hapticSelection } from '../../utils/haptics';
import { STEP_MS, whenLeftAlone } from '../../utils/useBuiltInSteps';
import { useAppStyles } from '../../theme/styles';
import { EASE_OUT, SNAP_BACK_SPRING } from '../../motion/motion';
import type { Recap } from './RecapStory';
import { RevealView, part, useIntro, useLite, usePart, useTileClock, useTileStarted } from './reveal';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
/** Waits this long before a touch counts as a press, so starting a scroll on a tile does not buzz it. */
const PRESS_DELAY = 100;
/** The Muse bars, for the goal moment. */
const MUSE_BARS = [15, 26, 40, 24];
/** How far entrances rise from, in points, as RiseIn does. */
const RISE = 12;
/** Big figures stop growing with the phone's text size here, so they never break their cell. */
const FIG_SCALE = 1.15;
/** The goal dial's ticks. */
const TICKS = 27;

export type PulseData = {
  week: ReturnType<typeof getWeek>;
  /** The last 30 days. */
  month: ListeningStats;
  goalSeconds: number;
  todaySeconds: number;
  /** `last7`: which of the last seven days had a play, today last. */
  streak: { current: number; best: number; previousBest: number; playedToday: boolean; last7: boolean[] };
  coverage: { played: number; total: number };
  recent: ListeningEvent[];
  mixes: Mix[];
};

export type DetailKey = Exclude<WidgetId, 'recap' | 'mixes' | 'jump'> | 'mix';
/** What a tap opens: a card's sheet, or a mix's. The sheet slides up with its content in place. */
export type DetailRequest = { key: DetailKey; mix?: Mix };

type BoardProps = {
  board: BoardItem[];
  data: PulseData;
  tracksById: Map<string, MusicTrack>;
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  /** Home is on screen: loops (spinning record, playing bars) only run then. */
  active: boolean;
  /** Seconds heard of the song playing now that are not saved yet. */
  live: number;
  /** Bumps when the daily goal is reached while Home is open. */
  goalMoment: number;
  /** What the queue was started from, such as a mix's title. */
  queueSource: string | null;
  onPlayTrack: (track: MusicTrack) => void;
  onOpenPlayer: () => void;
  /** Opens a song in the full player, starting it if it is not the one playing. */
  onOpenTrack: (track: MusicTrack) => void;
  onTogglePlayback: () => void;
  onOpenDetail: (request: DetailRequest) => void;
  onCustomize: () => void;
  /** Last week's recap; null when there were no plays. */
  recap: Recap | null;
  recapNew: boolean;
  recapFolded: boolean;
  onOpenRecap: () => void;
  onFoldRecap: (folded: boolean) => void;
};

/** Rows drawn in Home's first frame (about a screen); the rest follow two per frame, long before you can scroll to them. */
const FIRST_ROWS = 3;
/** One instance for every row: a new one each render re-sends each row's layout animation to the UI thread. */
const ROW_LAYOUT = LinearTransition.duration(320).easing(EASE_OUT);

type Unnumbered =
  | { key: string; kind: 'music'; item: BoardItem }
  | { key: string; kind: 'head'; title: string; right: string }
  | { key: string; kind: 'row'; row: BoardItem[]; first: boolean; ruled: boolean };
/** `order`: the entrance order of the entry's first tile; a pair's second tile is next. */
type Entry = Unnumbered & { order: number };

/**
 * Home reads like the liner notes of your own listening. Music sits open at
 * the top; then each section opens with a thick ink rule and its title, and
 * its cells are parted by hairlines, never boxed. This week is the one card.
 */
export const PulseBoard = memo(function PulseBoard(props: BoardProps) {
  const styles = useAppStyles();
  const { board, data, recap, tracksById } = props;
  // Kept between renders, so drawing the next rows leaves the drawn ones alone.
  const entries = useMemo(() => {
    // A widget with nothing to show yet takes no space.
    const ready: Record<WidgetId, boolean> = {
      recap: recap !== null,
      mixes: data.mixes.length > 0,
      jump: data.recent.length > 0,
      week: true,
      goal: true,
      streak: true,
      artist: data.month.topArtists.length > 0,
      // Plays of 0 seconds leave every hour empty, and no peak (-1) reads as "-1 AM".
      hour: peakIndex(data.month.hours) >= 0,
      repeat: Boolean(data.month.topTracks[0] && tracksById.get(data.month.topTracks[0].id)),
      album: data.month.topAlbums.length > 0,
      session: data.month.sessions.count > 0,
      // Plays with no genre tags still show the card, with a line that says so.
      genre: data.month.plays > 0,
      explore: data.coverage.total > 0,
    };
    // Today is this week's last day so far: the week was read at the same moment as the rest.
    const sofar = data.week.days.filter((day) => day.seconds !== null);
    const today = sofar[sofar.length - 1].time;
    return boardEntries(
      board.filter((item) => item.on && ready[item.id]),
      shortRange(today - 29 * 86_400_000, today),
    );
  }, [board, data, recap, tracksById]);
  // Built ahead while another page or the player is in front, it goes one row at a time, and not while the screen is
  // touched: those frames are theirs.
  const visible = useContext(PageVisible);
  const [shown, setShown] = useState(visible ? FIRST_ROWS : 0);
  if (visible && shown < FIRST_ROWS) {
    setShown(FIRST_ROWS);
  }
  useEffect(() => {
    if (shown >= entries.length) {
      return;
    }
    if (!visible) {
      return whenLeftAlone(() => setShown((count) => count + 1), STEP_MS);
    }
    const frame = requestAnimationFrame(() => setShown((count) => count + 2));
    return () => cancelAnimationFrame(frame);
  }, [entries.length, shown, visible]);
  // A pair's cell: half the page, less the rule and the gaps either side of it.
  const { width } = useWindowDimensions();
  const half = (width - 2 * Number(styles.content.paddingHorizontal) - 2 * Number(styles.lnRule.marginHorizontal) - 1) / 2;

  return (
    <View>
      {entries.slice(0, shown).map((entry) => (
        <BoardRow key={entry.key} entry={entry} half={half} props={props} />
      ))}
    </View>
  );
});

/** One entry of the board: a music block, a section head, or a row of one wide or two squares. */
const BoardRow = memo(function BoardRow({ entry, half, props }: { entry: Entry; half: number; props: BoardProps }) {
  const styles = useAppStyles();
  const cell = (item: BoardItem, side: number, order: number) => (
    <RevealView key={item.id} order={order} style={side > 0 ? styles.lnCell : undefined}>
      <Widget item={item} side={side} {...propsFor(item.id, props)} />
    </RevealView>
  );
  return (
    <Animated.View layout={ROW_LAYOUT}>
      {entry.kind === 'music' ? (
        <RevealView order={entry.order} frame={entry.item.id === 'recap'}>
          <Widget item={entry.item} side={0} {...propsFor(entry.item.id, props)} />
        </RevealView>
      ) : entry.kind === 'head' ? (
        <RevealView order={entry.order} style={styles.lnSection}>
          <View style={styles.lnSectionRule} />
          <View style={styles.lnSectionHead}>
            {/* The row's width, not its own: sized to itself, 720p phones drew "Today & this" and hid "week". */}
            <Text accessibilityRole="header" style={[styles.lnHead, { flex: 1 }]}>
              {entry.title}
            </Text>
            {entry.right ? <Text style={styles.lnMeta}>{entry.right}</Text> : null}
          </View>
        </RevealView>
      ) : (
        <View
          style={[
            styles.lnRow,
            entry.first && styles.lnRowFirst,
            entry.ruled && styles.lnRowRuled,
            entry.row[0].id === 'week' && styles.lnRowPlate,
          ]}
        >
          {entry.row.length === 1 && entry.row[0].size === 'wide' ? (
            cell(entry.row[0], 0, entry.order)
          ) : (
            <View style={styles.lnPair}>
              {cell(entry.row[0], half, entry.order)}
              <View style={styles.lnRule} />
              {entry.row[1] ? cell(entry.row[1], half, entry.order + 1) : <View style={styles.lnCell} />}
            </View>
          )}
        </View>
      )}
    </Animated.View>
  );
});

/** Music widgets one by one; each other section as its head, then rows of one wide or two squares. */
function boardEntries(board: BoardItem[], monthRange: string): Entry[] {
  let next = 1;
  const entries = groupBoard(board).flatMap(({ group, items }): Unnumbered[] => {
    if (items.length === 0) {
      return [];
    }
    if (group.id === 'music') {
      return items.map((item) => ({ key: item.id, kind: 'music', item }));
    }
    const rows = packRows(items);
    return [
      { key: `head-${group.id}`, kind: 'head', title: group.title ?? '', right: group.id === 'month' ? monthRange : '' },
      ...rows.map((row, index): Unnumbered => ({
        key: row.map((item) => item.id).join('+'),
        kind: 'row',
        row,
        first: index === 0,
        // The card needs no rule under it.
        ruled: index > 0 && rows[index - 1][0].id !== 'week',
      })),
    ];
  });
  return entries.map((entry) => {
    const order = next;
    next += entry.kind === 'row' ? entry.row.length : 1;
    return { ...entry, order };
  });
}

/** Live numbers and playback only reach the cards that show them, so a tick or a new song redraws one card, not the board. */
const LIVE_WIDGETS: WidgetId[] = ['week', 'goal'];
const PLAYING_WIDGETS: WidgetId[] = ['mixes', 'jump', 'repeat'];
function propsFor(id: WidgetId, props: BoardProps): BoardProps {
  const playing = PLAYING_WIDGETS.includes(id);
  return {
    ...props,
    live: LIVE_WIDGETS.includes(id) ? props.live : 0,
    goalMoment: id === 'goal' ? props.goalMoment : 0,
    currentTrack: playing ? props.currentTrack : null,
    isPlaying: playing ? props.isPlaying : false,
    active: playing ? props.active : false,
    queueSource: playing ? props.queueSource : null,
  };
}

type WidgetProps = BoardProps & { item: BoardItem; side: number };

const Widget = memo(function Widget({ item, side, ...props }: WidgetProps) {
  const styles = useAppStyles();
  const { width } = useWindowDimensions();
  const wide = item.size === 'wide';
  // A figure's room: its cell, or the page for a wide one.
  const room = side || width - 2 * Number(styles.content.paddingHorizontal);
  const name = WIDGETS.find((widget) => widget.id === item.id)?.name ?? '';
  const { data, live } = props;
  const tile = (key: DetailKey, children: ReactNode, summary: string, plate = false) => (
    <Tile label={`${name}, ${summary}`} plate={plate} onPress={() => props.onOpenDetail({ key })} onLongPress={props.onCustomize}>
      {children}
    </Tile>
  );
  switch (item.id) {
    case 'recap':
      return <RecapCard room={room} {...props} />;
    case 'mixes':
      return <Mixes {...props} />;
    case 'jump':
      return <JumpBackIn {...props} />;
    case 'week': {
      const total = data.week.seconds + live;
      return tile('week', <Week room={room} {...props} />, `${formatListeningTime(total)}${weekCompare(total, data.week.previousSeconds).spoken}`, true);
    }
    case 'goal': {
      const today = data.todaySeconds + live;
      return tile(
        'goal',
        <Goal {...props} />,
        data.goalSeconds === 0 ? 'no goal yet. Tap to set one' : `${Math.floor(today / 60)} of ${Math.round(data.goalSeconds / 60)} minutes today`,
      );
    }
    case 'streak':
      return tile('streak', <Streak {...props} />, `${data.streak.current} days in a row, best ${data.streak.best}`);
    case 'artist': {
      const shown = data.month.topArtists.slice(0, wide ? 4 : 3);
      return tile('artist', <TopArtists wide={wide} room={room} {...props} />, shown.map((artist) => `${artist.name}, ${artist.plays} plays`).join('; '));
    }
    case 'hour': {
      const busy = busiestHours(data.month.hours, BUSY_SPAN);
      return tile('hour', <PeakHour wide={wide} {...props} />, `${formatHour(peakIndex(data.month.hours))}. ${busy.share}% of your time is ${hourSpan(busy.start)}`);
    }
    case 'repeat':
      return tile('repeat', <OnRepeat wide={wide} {...props} />, data.month.topTracks.slice(0, 3).map((song) => `${song.title}, ${song.plays} plays`).join('; '));
    case 'album':
      return tile('album', <TopAlbums room={room} {...props} />, data.month.topAlbums.slice(0, 3).map((album) => `${album.name}, ${album.plays} plays`).join('; '));
    case 'session': {
      const { longestSeconds, averageSeconds } = data.month.sessions;
      return tile('session', <Session {...props} />, `${formatListeningTime(longestSeconds)}, your longest listen. Your average is ${formatListeningTime(averageSeconds)}`);
    }
    case 'genre':
      return tile('genre', <Genre wide={wide} {...props} />, genreShares(data.month).map((share) => `${share.name} ${share.percent}%`).join(', ') || NO_GENRE_TAGS);
    case 'explore': {
      const { played, total } = data.coverage;
      const fresh = data.month.firstListens;
      return tile(
        'explore',
        <Explorer wide={wide} {...props} />,
        `${Math.floor((played / total) * 100)}%, ${played} of ${total} songs heard${fresh > 0 ? `, ${fresh} new to you in 30 days` : ''}`,
      );
    }
  }
});

/**
 * Every tile's press: it sinks a little; holding keeps it sinking until
 * Customize opens at 450 ms with a tick. A tap opens the tile's sheet. No
 * frame: rules part the tiles, and only This week is a card (`plate`).
 */
function Tile({
  label,
  plate = false,
  onPress,
  onLongPress,
  children,
}: {
  /** What a screen reader says: the name and its numbers. */
  label: string;
  plate?: boolean;
  onPress: () => void;
  onLongPress: () => void;
  children: ReactNode;
}) {
  const styles = useAppStyles();
  const scale = useSharedValue(1);
  const held = useRef(false);
  const sink = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens details. Press and hold to customize Home"
      unstable_pressDelay={PRESS_DELAY}
      delayLongPress={450}
      onPressIn={() => {
        held.current = false;
        scale.set(
          withSequence(
            withTiming(0.97, { duration: 100, easing: EASE_OUT }),
            withTiming(0.955, { duration: 350, easing: Easing.in(Easing.quad) }),
          ),
        );
      }}
      onPressOut={() => {
        if (!held.current) {
          scale.set(withTiming(1, { duration: 160, easing: EASE_OUT }));
        }
      }}
      onLongPress={() => {
        held.current = true;
        hapticImpact();
        scale.set(withSpring(1, SNAP_BACK_SPRING));
        onLongPress();
      }}
      onPress={() => {
        hapticSelection();
        onPress();
      }}
      style={styles.lnTile}
    >
      <Animated.View style={[styles.lnTile, plate && styles.lnPlate, sink]}>{children}</Animated.View>
    </Pressable>
  );
}

function Label({ children, right, accent = false, roll = false }: { children: string; right?: string; accent?: boolean; roll?: boolean }) {
  const styles = useAppStyles();
  const rightStyle = [styles.lnLabel, accent && styles.lnAccStrong];
  return (
    <View style={styles.lnLab}>
      <Text style={styles.lnLabel}>{children}</Text>
      {right ? roll ? <RollingLine text={right} style={rightStyle} /> : <Text style={rightStyle}>{right}</Text> : null}
    </View>
  );
}

/** A big figure: its digits roll up from 0 on the launch's first visit, then roll on each change. The lighter Home swaps them. */
function Fig({ text, style }: { text: string; style: TextStyle }) {
  const started = useTileStarted();
  const intro = useIntro();
  const lite = useLite();
  return lite ? (
    <Text maxFontSizeMultiplier={FIG_SCALE} style={style}>
      {text}
    </Text>
  ) : (
    <RollingText text={text} style={style} fromZero={intro} start={started} maxScale={FIG_SCALE} />
  );
}

/**
 * The biggest of `sizes` whose figure fits `room`, so a long one ("12h 45m")
 * steps down instead of running past its cell. Judged at 0.6 em a character,
 * a little wider than Roboto's figures, at the largest text size figures take.
 */
function fitFig(text: string, room: number, sizes: TextStyle[]): TextStyle {
  const scale = Math.min(PixelRatio.getFontScale(), FIG_SCALE);
  return sizes.find((size) => text.length * 0.6 * Number(size.fontSize) * scale <= room) ?? sizes[sizes.length - 1];
}

/** "+12%": a change said once, in an accent outline (neither way is good or bad news). */
export function Delta({ change }: { change: number }) {
  const styles = useAppStyles();
  return (
    <View style={styles.lnDelta} accessible accessibilityLabel={`${change < 0 ? 'Down' : 'Up'} ${Math.abs(change)}%`}>
      <Text style={styles.lnDeltaText}>
        {change > 0 ? '+' : change < 0 ? '−' : ''}
        {Math.abs(change)}%
      </Text>
    </View>
  );
}

/** "↓ 3% · 4m less than the same days last week", and the same for a screen reader. */
function weekCompare(total: number, previous: number) {
  if (previous <= 0) {
    return { strong: '', rest: total > 0 ? 'Nothing to compare with last week yet' : 'Fills in as you play', spoken: '' };
  }
  const change = percentChange(total, previous) ?? 0;
  const diff = total - previous;
  if (Math.abs(diff) < 60) {
    return { strong: 'Level', rest: ' with the same days last week', spoken: ', level with the same days last week' };
  }
  const percent = Math.abs(change) || '<1';
  const words = `${formatListeningTime(Math.abs(diff))} ${diff < 0 ? 'less' : 'more'} than the same days last week`;
  return {
    strong: `${diff < 0 ? '↓' : '↑'} ${percent}%`,
    rest: ` · ${words}`,
    spoken: `, ${diff < 0 ? 'down' : 'up'} ${percent}%, ${words}`,
  };
}

/** Your week in music: a slim ruled row (folded), or the open spread. */
function RecapCard({ recap, recapNew, recapFolded, tracksById, onFoldRecap, onOpenRecap, onCustomize, room }: BoardProps & { room: number }) {
  const styles = useAppStyles();
  const { stats, short, days, range } = recap as Recap;
  // Show/Hide sit beside the tile, not in it: web HTML forbids a button inside a button.
  const tile = (children: ReactNode) => (
    <Tile label={`Your week in music, ${range}. Plays your week as a story`} onPress={onOpenRecap} onLongPress={onCustomize}>
      {children}
    </Tile>
  );
  const covers = stats.topTracks.map((item) => tracksById.get(item.id)).filter(Boolean).slice(0, 3) as MusicTrack[];
  const change = stats.previous && stats.previous.seconds > 0 ? percentChange(stats.seconds, stats.previous.seconds) : null;
  const playedDays = days.filter((day) => day.played).length;
  const goalDays = days.filter((day) => day.metGoal).length;
  const letters = stats.buckets.map((bucket) => bucket.label.slice(0, 1));
  const newMark = recapNew ? (
    <>
      <Text style={styles.lnAccStrong}>New</Text> ·{' '}
    </>
  ) : null;

  if (recapFolded) {
    return (
      <View style={styles.lnRecapFold}>
        <View style={{ flex: 1, minWidth: 0, alignSelf: 'stretch' }}>
          {tile(
            <View style={{ flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Fan covers={covers} size={40} spots={FAN3} box={styles.lnFan3} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={styles.lnTitle}>Your week in music</Text>
                <Text numberOfLines={1} style={styles.lnMeta}>
                  {newMark}
                  {short} · {formatListeningTime(stats.seconds)}
                </Text>
              </View>
            </View>,
          )}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Show your week in music" onPress={() => onFoldRecap(false)} hitSlop={8} style={styles.lnPillButton}>
          <Text style={styles.lnPillButtonText}>Show</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.lnRecapOpen}>
      <StorySegments count={days.length} />
      <View style={styles.lnRecapTop}>
        <Text style={styles.lnMeta}>
          {newMark}
          {short}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Hide recap, keep a slim row" onPress={() => onFoldRecap(true)} style={styles.lnRecapHide}>
          <Text style={styles.lnPillButtonText}>Hide</Text>
        </Pressable>
      </View>
      {tile(
        <>
          <View style={styles.lnRecapMain}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.lnHead}>Your week in music</Text>
              <View style={[styles.lnFigRow, { gap: 10, marginTop: 12 }]}>
                {/* Beside the fan (104) and its gap (12). */}
                <Fig text={formatListeningTime(stats.seconds)} style={fitFig(formatListeningTime(stats.seconds), room - 116, [styles.lnFigL, styles.lnFigM])} />
                {change !== null && <Delta change={change} />}
              </View>
              <View style={styles.lnDots} accessible={false}>
                {days.map((day, index) => (
                  <View key={index} style={styles.lnDotDay}>
                    <View style={[styles.lnDot, !day.played && styles.lnDotNone, day.metGoal && styles.lnInk]} />
                    <Text style={styles.lnMicro}>{letters[index]}</Text>
                  </View>
                ))}
              </View>
              <Text style={[styles.lnMeta, { marginTop: 12 }]}>
                Played {playedDays} of 7 days{goalDays > 0 ? ` · goal on ${goalDays}` : ''}
              </Text>
            </View>
            <Fan covers={covers} size={76} spots={FAN_BIG} box={styles.lnFanBig} />
          </View>
          <View style={[styles.lnButtonAcc, { marginTop: 20 }]}>
            <Ionicons accessible={false} name="play" size={18} color={String(styles.lnButtonAccText.color)} />
            <Text style={styles.lnButtonAccText}>Play story</Text>
          </View>
        </>,
      )}
    </View>
  );
}

/** The recap's story segments: the first lit, the rest waiting, drawn in from the left as one. */
function StorySegments({ count }: { count: number }) {
  const styles = useAppStyles();
  const drawn = usePart(120, 520);
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: drawn.get() }] }));
  return (
    <Animated.View style={[styles.lnSegs, { transformOrigin: 'left' }, fill]} accessible={false}>
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={[styles.lnSeg, index === 0 && styles.lnInk]} />
      ))}
    </Animated.View>
  );
}

// Covers fanned like cards in a hand: left, top, tilt.
const FAN3 = [
  { x: 0, y: 2, rotate: -7 },
  { x: 13, y: 2, rotate: 0 },
  { x: 26, y: 2, rotate: 7 },
];
const FAN_BIG = [
  { x: 0, y: 34, rotate: -8 },
  { x: 14, y: 16, rotate: -1 },
  { x: 28, y: 0, rotate: 7 },
];

/** Covers fanned out; they rise in and turn to their tilt on first view, top card last. One style for the fan. */
function Fan({ covers, size, spots, box }: { covers: MusicTrack[]; size: number; spots: { x: number; y: number; rotate: number }[]; box: object }) {
  const styles = useAppStyles();
  const dealt = usePart(200, 560);
  const deal = useAnimatedStyle(() => {
    const progress = dealt.get();
    return { opacity: progress, transform: [{ translateY: (1 - progress) * RISE }] };
  });
  // A lone cover sits straight: a tilt only reads as a fan when there are two.
  const lone = covers.length === 1;
  return (
    <Animated.View style={[box, deal]} accessible={false}>
      {covers.map((track, index) => (
        <View
          key={track.id}
          style={[
            styles.lnFanCover,
            { left: lone ? 0 : spots[index].x, top: spots[index].y, zIndex: index, transform: [{ rotate: `${lone ? 0 : spots[index].rotate}deg` }] },
          ]}
        >
          <AlbumArtwork track={track} size={size} radius={4} />
        </View>
      ))}
    </Animated.View>
  );
}

/**
 * Every mix as a cover grid, always three across so a cover keeps one size
 * whether there are two mixes or six. A tap opens the mix's sheet; nothing
 * plays until you ask.
 */
function Mixes({ data, currentTrack, isPlaying, active, queueSource, onOpenDetail }: BoardProps) {
  const styles = useAppStyles();
  const { width } = useWindowDimensions();
  const gap = Number(styles.lnMixGrid.columnGap);
  const size = Math.floor((width - 2 * Number(styles.content.paddingHorizontal) - 2 * gap) / 3);
  // The lighter Home shows each mix by one cover: six pictures, not twenty-four.
  const lite = useLite();
  return (
    <View style={styles.lnBlock}>
      <Text accessibilityRole="header" style={[styles.lnHead, styles.lnBlockHead]}>
        Mixes for you
      </Text>
      <View style={styles.lnMixGrid}>
        {data.mixes.map((mix, index) => (
          <MixItem
            key={mix.id}
            mix={mix}
            index={index}
            size={size}
            single={lite}
            isCurrent={currentTrack !== null && queueSource === mix.title}
            isPlaying={isPlaying}
            animate={active}
            onOpen={() => onOpenDetail({ key: 'mix', mix })}
          />
        ))}
      </View>
    </View>
  );
}

/** "Playing now" with the moving bars, in the accent: the one thing here happening now. Still bars in the lighter Home. */
function NowLine({ isPlaying, animate }: { isPlaying: boolean; animate: boolean }) {
  const styles = useAppStyles();
  const lite = useLite();
  return (
    <View style={styles.lnItemMeta}>
      <EqualizerBars playing={isPlaying && animate && !lite} size={11} />
      <Text numberOfLines={1} style={[styles.lnMeta, styles.lnAcc]}>
        {isPlaying ? 'Playing now' : 'Paused'}
      </Text>
    </View>
  );
}

function MixItem({
  mix,
  index,
  size,
  single,
  isCurrent,
  isPlaying,
  animate,
  onOpen,
}: {
  mix: Mix;
  index: number;
  size: number;
  single: boolean;
  isCurrent: boolean;
  isPlaying: boolean;
  animate: boolean;
  onOpen: () => void;
}) {
  const styles = useAppStyles();
  const entered = usePart(index * 60, 420);
  const enter = useAnimatedStyle(() => {
    const progress = entered.get();
    return { opacity: progress, transform: [{ translateY: (1 - progress) * RISE }] };
  });
  return (
    <Animated.View style={enter}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${mix.title}, ${mix.hint}${isCurrent ? ', playing now' : ''}. Opens the mix`}
        onPress={onOpen}
        unstable_pressDelay={PRESS_DELAY}
        style={{ width: size }}
      >
        <MixCover mix={mix} size={size} radius={10} single={single} />
        <Text numberOfLines={1} style={styles.lnItemTitle}>
          {mix.title}
        </Text>
        {isCurrent ? (
          <NowLine isPlaying={isPlaying} animate={animate} />
        ) : (
          <Text numberOfLines={1} style={[styles.lnMeta, { marginTop: 1 }]}>
            {mix.hint}
          </Text>
        )}
      </PressableScale>
    </Animated.View>
  );
}

function JumpBackIn({ data, tracksById, currentTrack, isPlaying, active, onPlayTrack, onOpenPlayer }: BoardProps) {
  const styles = useAppStyles();
  return (
    <View style={styles.lnBlock}>
      <Text accessibilityRole="header" style={[styles.lnHead, styles.lnBlockHead]}>
        Jump back in
      </Text>
      {/* No stretch at its ends: once it stuck mid-pull, and a stretched shelf redraws the whole screen under the glass every frame. */}
      <ScrollView
        horizontal
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        style={styles.lnShelf}
        contentContainerStyle={styles.lnShelfContent}
      >
        {data.recent.map((event, index) => {
          const track = tracksById.get(event.trackId);
          const isCurrent = currentTrack?.id === event.trackId;
          return (
            <RiseItem key={event.trackId} index={index}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={isCurrent ? `Now playing, ${event.title}` : `Play ${event.title}`}
                accessibilityState={{ disabled: !track?.uri }}
                disabled={!track?.uri}
                onPress={() => track && (isCurrent ? onOpenPlayer() : onPlayTrack(track))}
                unstable_pressDelay={PRESS_DELAY}
                style={styles.lnShelfItem}
              >
                {track ? <AlbumArtwork track={track} size={116} radius={8} /> : <View style={[styles.homeArtFallback, { width: 116, height: 116, borderRadius: 8 }]} />}
                <Text numberOfLines={1} style={styles.lnItemTitle}>
                  {event.title}
                </Text>
                {isCurrent ? (
                  <NowLine isPlaying={isPlaying} animate={active} />
                ) : (
                  <Text numberOfLines={1} style={[styles.lnMeta, { marginTop: 1 }]}>
                    {formatTimeAgo(event.playedAt)}
                  </Text>
                )}
              </PressableScale>
            </RiseItem>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Shelf items rise in, one after another, on first view; only the first few animate. Nothing on Home moves sideways at launch. */
function RiseItem({ index, children }: { index: number; children: ReactNode }) {
  const risen = usePart(Math.min(index, 4) * 60, 420);
  const rise = useAnimatedStyle(() => {
    const progress = risen.get();
    return { opacity: progress, transform: [{ translateY: (1 - progress) * RISE }] };
  });
  // Only the first few on screen rise; the rest are off to the right anyway.
  return index > 4 ? <>{children}</> : <Animated.View style={rise}>{children}</Animated.View>;
}

function shortRange(from: number, to: number): string {
  const a = new Date(from);
  const b = new Date(to);
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${MONTHS[b.getMonth()]}`
    : `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]}`;
}

/**
 * This week, the plate: the total, the change said in words, and each day's
 * bar beside the same day last week (grey, on the left). Days still ahead
 * show only last week's. Today's bar is the accent and grows while you listen.
 */
function Week({ board, data, live, room }: BoardProps & { room: number }) {
  const styles = useAppStyles();
  const { week, goalSeconds } = data;
  // The Daily goal dial already shows today's minutes until the goal is met, so the chart doesn't repeat them.
  const dialShowsToday = goalSeconds > 0 && data.todaySeconds + live < goalSeconds && board.some((item) => item.id === 'goal' && item.on);
  const todayIndex = week.days.reduce((last, day, index) => (day.seconds !== null ? index : last), 0);
  const values = week.days.map((day, index) => (day.seconds === null ? null : day.seconds + (index === todayIndex ? live : 0)));
  const total = week.seconds + live;
  // One scale for both weeks, at least 45 minutes, so a quiet week looks quiet.
  const max = Math.max(45 * 60, ...values.map((value) => value ?? 0), ...week.days.map((day) => day.previous));
  const hasLast = week.days.some((day) => day.previous > 0);
  const compare = weekCompare(total, week.previousSeconds);
  return (
    <>
      {/* The section title already says "this week", so the card names its dates. */}
      <Label>{shortRange(week.start, week.days[6].time)}</Label>
      <View style={{ marginTop: 12 }}>
        {/* Inside the plate's padding and border. */}
        <Fig text={formatListeningTime(total)} style={fitFig(formatListeningTime(total), room - 42, [styles.lnFigXL, styles.lnFigL])} />
      </View>
      <Text style={[styles.lnMeta, { marginTop: 4 }]}>
        {compare.strong ? <Text style={styles.lnStrong}>{compare.strong}</Text> : null}
        {compare.rest}
      </Text>
      <View style={styles.lnWeekPlot} accessible={false}>
        {week.days.map((day, index) => {
          const value = values[index];
          const isToday = index === todayIndex;
          return (
            <View key={day.time} style={styles.lnWeekCol}>
              {hasLast && day.previous > 0 && <LastBar ratio={day.previous / max} delay={420 + index * 40} />}
              {value ? (
                <WeekBar ratio={value / max} delay={index * 60} today={isToday} paired={hasLast} />
              ) : day.previous === 0 ? (
                <View style={[styles.lnWeekStub, isToday && styles.lnAccFill]} />
              ) : null}
              {isToday && value !== null && !dialShowsToday && <TodayValue ratio={Math.max(value, day.previous) / max} text={formatListeningTime(value)} />}
            </View>
          );
        })}
      </View>
      <View style={styles.lnWeekBase} />
      <View style={styles.lnWeekDays}>
        {week.days.map((day, index) => (
          <Text key={day.time} style={[styles.lnWeekDay, index === todayIndex && styles.lnWeekToday]}>
            {DAY_LETTERS[new Date(day.time).getDay()]}
          </Text>
        ))}
      </View>
      {hasLast && (
        <View style={styles.lnKey} accessible={false}>
          <View style={styles.lnKeyItem}>
            <View style={[styles.lnKeySwatch, styles.lnInk]} />
            <Text style={styles.lnMicro}>This week</Text>
          </View>
          <View style={styles.lnKeyItem}>
            <View style={[styles.lnKeySwatch, styles.lnFaint]} />
            <Text style={styles.lnMicro}>Last week</Text>
          </View>
        </View>
      )}
    </>
  );
}

/** A day's bar: its height is its value (live steps just set it); it grows from the baseline once, on first view. */
function WeekBar({ ratio, delay, today, paired }: { ratio: number; delay: number; today: boolean; paired: boolean }) {
  const styles = useAppStyles();
  const grown = usePart(delay, 700);
  const grow = useAnimatedStyle(() => ({ transform: [{ scaleY: grown.get() }] }));
  return (
    <Animated.View
      style={[styles.lnWeekBar, paired && styles.lnWeekBarPaired, today && styles.lnAccFill, { height: `${Math.max(3, ratio * 100)}%` }, grow]}
    />
  );
}

/** Last week's bar for the same day, beside this week's. Fades in after the bars have grown. */
function LastBar({ ratio, delay }: { ratio: number; delay: number }) {
  const styles = useAppStyles();
  const clock = useTileClock();
  const fade = useAnimatedStyle(() => ({ opacity: clock ? part(clock.get(), delay, 360) : 1 }));
  return <Animated.View style={[styles.lnWeekLast, { height: `${Math.max(3, ratio * 100)}%` }, fade]} />;
}

/** Today's time, standing over the taller of its two bars. */
function TodayValue({ ratio, text }: { ratio: number; text: string }) {
  const styles = useAppStyles();
  const clock = useTileClock();
  const fade = useAnimatedStyle(() => ({ opacity: clock ? part(clock.get(), 600, 300) : 1 }));
  return <Animated.Text style={[styles.lnWeekValue, { bottom: `${Math.max(3, ratio * 100)}%` }, fade]}>{text}</Animated.Text>;
}

/**
 * The daily goal as a printed dial: 27 ticks round an open circle, gap at the
 * bottom. Each tick is a View turned once; the lit ones are the accent and
 * fade in on first view. Nothing is redrawn as a path. Also the Goal sheet's.
 */
export function TickDial({
  ratio,
  size,
  off = false,
  tick = { width: 3, height: 11 },
  children,
  gap,
}: {
  ratio: number;
  size: number;
  /** No goal: every tick grey. */
  off?: boolean;
  tick?: { width: number; height: number };
  children?: ReactNode;
  /** What sits in the open gap at the bottom. */
  gap?: ReactNode;
}) {
  const styles = useAppStyles();
  const clock = useTileClock();
  const glow = useAnimatedStyle(() => ({ opacity: clock ? part(clock.get(), 100, 700) : 1 }));
  const lit = off ? 0 : Math.min(TICKS, Math.round(Math.max(0, ratio) * TICKS));
  const radius = size * 0.4375;
  const place = (index: number) => ({
    left: (size - tick.width) / 2,
    top: (size - tick.height) / 2,
    width: tick.width,
    height: tick.height,
    borderRadius: tick.width / 2,
    transform: [{ rotate: `${-135 + (index * 270) / (TICKS - 1)}deg` }, { translateY: -radius }],
  });
  return (
    <View style={[styles.lnDial, { width: size, height: size }]} accessible={false}>
      {Array.from({ length: TICKS - lit }, (_, index) => (
        <View key={index + lit} style={[styles.lnTick, place(index + lit), off ? styles.lnGhost : [styles.lnAccFill, { opacity: 0.28 }]]} />
      ))}
      <Animated.View style={[StyleSheet.absoluteFill, glow]}>
        {Array.from({ length: lit }, (_, index) => (
          <View key={index} style={[styles.lnTick, place(index), styles.lnAccFill]} />
        ))}
      </Animated.View>
      <View style={styles.lnDialMid} pointerEvents="none">
        {children}
      </View>
      {gap ? (
        <View style={styles.lnDialGap} pointerEvents="none">
          {gap}
        </View>
      ) : null}
    </View>
  );
}

/** The Muse bars that stand in the dial once the goal is met. They rise like a meter for the moment. */
export function DoneBars({ moment, scale = 1 }: { moment: number; scale?: number }) {
  const styles = useAppStyles();
  return (
    <View style={styles.pulseDoneBars} accessible={false}>
      {MUSE_BARS.map((height, index) => (
        <DoneBar key={index} index={index} height={height * scale} width={6 * scale} moment={moment} />
      ))}
    </View>
  );
}

function DoneBar({ index, height, width, moment }: { index: number; height: number; width: number; moment: number }) {
  const styles = useAppStyles();
  const level = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const step = (to: number, duration: number) => withTiming(to, { duration, easing: Easing.inOut(Easing.quad) });
    level.set(0);
    level.set(withDelay(180 + index * 70, withSequence(step(1, 300), step(0.5, 200), step(1, 200), step(0.75, 150), step(1, 150))));
  }, [index, level, moment]);
  const bar = useAnimatedStyle(() => ({ transform: [{ scaleY: level.get() }] }));
  return <Animated.View style={[styles.pulseDoneBar, { height, width, borderRadius: width / 2 }, bar]} />;
}

function Goal({ data, live, goalMoment }: BoardProps) {
  const styles = useAppStyles();
  const { goalSeconds } = data;
  const today = data.todaySeconds + live;
  const pulse = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    pulse.set(withSequence(withTiming(1.06, { duration: 200, easing: EASE_OUT }), withTiming(1, { duration: 360, easing: EASE_OUT })));
  }, [goalMoment, pulse]);
  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.get() }] }));
  if (goalSeconds === 0) {
    return (
      <>
        <Label>Daily goal</Label>
        <TickDial ratio={0} size={128} off gap={<Text style={[styles.lnMeta, styles.lnAccStrong]}>Tap to set one</Text>}>
          <Text style={[styles.lnTitle, { fontSize: 14, textAlign: 'center' }]}>No goal yet</Text>
        </TickDial>
      </>
    );
  }
  const met = today >= goalSeconds;
  return (
    <>
      <Label right={`${Math.round(goalSeconds / 60)} min`} roll>
        Daily goal
      </Label>
      <Animated.View style={pulseStyle}>
        <TickDial
          ratio={today / goalSeconds}
          size={128}
          gap={
            <RollingLine
              text={met ? 'Goal met' : `${formatListeningTime(goalSeconds - today)} to go`}
              style={[styles.lnMeta, met && styles.lnAccStrong]}
            />
          }
        >
          {met ? (
            <DoneBars moment={goalMoment} />
          ) : (
            <>
              <Fig text={String(Math.floor(today / 60))} style={fitFig(String(Math.floor(today / 60)), 84, [styles.lnFigL, styles.lnFigM])} />
              <Text style={styles.lnUnit}>min</Text>
            </>
          )}
        </TickDial>
      </Animated.View>
    </>
  );
}

/** The run in days, and a tally of the last seven: ink for a day played, the accent for today. */
function Streak({ data }: BoardProps) {
  const styles = useAppStyles();
  const grown = usePart(120, 600);
  const grow = useAnimatedStyle(() => ({ transform: [{ scaleY: grown.get() }] }));
  const { current, best, previousBest, playedToday, last7 } = data.streak;
  const isNewBest = current > previousBest && previousBest > 0;
  const line =
    current === 0
      ? 'Play today to start one'
      : !playedToday
        ? 'Play today to keep it going'
        : current >= best
          ? 'Your longest run yet'
          : `${best - current} more to beat your best`;
  return (
    <>
      <Label right={isNewBest ? 'New best' : current || best ? `Best ${best}` : undefined} accent={isNewBest} roll>
        Streak
      </Label>
      <View style={[styles.lnFigRow, { marginTop: 12 }]} accessible accessibilityLabel={`${current} days in a row`}>
        <Fig text={String(current)} style={styles.lnFigV} />
        <Text style={styles.lnUnit}>{current === 1 ? 'day' : 'days'}</Text>
      </View>
      <Animated.View style={[styles.lnTally, grow]} accessible={false}>
        {last7.map((played, index) => {
          const isToday = index === last7.length - 1;
          return (
            <View
              key={index}
              style={[
                styles.lnTallyPill,
                isToday ? (played ? styles.lnAccFill : current > 0 ? styles.lnTallyWait : styles.lnGhost) : !played && styles.lnGhost,
              ]}
            />
          );
        })}
      </Animated.View>
      {/* Up to two lines in a narrow cell; both are kept, so the card never changes height. */}
      <Text numberOfLines={2} style={[styles.lnMeta, styles.lnStreakLine]}>
        {line}
      </Text>
    </>
  );
}

/** The artist by their albums, fanned; the name at the value size (only This week and the goal are big). */
const plays = (count: number) => `${count} ${count === 1 ? 'play' : 'plays'}`;

/** A cover, or a blank of its size when the song is gone from the library. */
function Cover({ track, size, radius }: { track: MusicTrack | undefined; size: number; radius: number }) {
  const styles = useAppStyles();
  return track ? (
    <AlbumArtwork track={track} size={size} radius={radius} />
  ) : (
    <View style={[styles.homeArtFallback, { width: size, height: size, borderRadius: radius }]} />
  );
}

/** A line under a block's #1: rank, title (and with a cover, the artist), and plays. */
function RankRow({
  rank,
  title,
  artist,
  track,
  count,
  ruled,
  onPress,
}: {
  rank: number;
  title: string;
  artist?: string;
  track?: MusicTrack;
  count: number;
  ruled: boolean;
  /** A song row opens its song in the player. */
  onPress?: () => void;
}) {
  const styles = useAppStyles();
  const rowStyle = [styles.lnRankRow, !artist && styles.lnRankRowTight, ruled && styles.lnRankRowRule];
  const content = (
    <>
      <Text style={styles.lnRank}>{rank}</Text>
      {artist !== undefined && <Cover track={track} size={40} radius={6} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={styles.lnRankTitle}>
          {title}
        </Text>
        {artist !== undefined && (
          <Text numberOfLines={1} style={styles.lnMeta}>
            {artist}
          </Text>
        )}
      </View>
      <Text style={styles.lnMeta}>{count}</Text>
    </>
  );
  return onPress ? (
    <PressableScale
      // Web: the tile is already a <button> and HTML can't nest one; Android keeps the role.
      accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
      accessibilityLabel={`${rank}, ${title}, ${count} plays`}
      accessibilityHint="Opens it in the player"
      onPress={onPress}
      unstable_pressDelay={PRESS_DELAY}
      style={rowStyle}
    >
      {content}
    </PressableScale>
  ) : (
    <View style={rowStyle}>{content}</View>
  );
}

/** Where the square's stacked covers sit: #1 biggest and in front, all standing on one line. */
const PODIUM = [
  { size: 64, left: 0 },
  { size: 52, left: 50 },
  { size: 42, left: 90 },
];

/**
 * Your top artists. Square: their covers stacked by rank, then a ranked list;
 * wide: four across. An artist's picture is the cover of their most-played song.
 */
function TopArtists({ wide, room, data, tracksById }: BoardProps & { wide: boolean; room: number }) {
  const styles = useAppStyles();
  const lite = useLite();
  if (wide) {
    const size = Math.floor((room - 3 * 12) / 4);
    return (
      <>
        <Label>Top artists</Label>
        <View style={styles.lnArtists}>
          {data.month.topArtists.slice(0, 4).map((artist) => (
            <View key={artist.name} style={{ width: size }}>
              <Cover track={tracksById.get(artist.trackId)} size={size} radius={size / 2} />
              <Text numberOfLines={1} style={[styles.lnRankTitle, { marginTop: 8 }]}>
                {artist.name}
              </Text>
              <Text style={styles.lnMeta}>{plays(artist.plays)}</Text>
            </View>
          ))}
        </View>
      </>
    );
  }
  const three = data.month.topArtists.slice(0, 3);
  // The lighter Home draws only #1's cover.
  const stacked = lite ? three.slice(0, 1) : three;
  return (
    <>
      <Label>Top artists</Label>
      <View style={styles.lnPodium} accessible={false}>
        {stacked.map((artist, index) => (
          // A ring of the page's colour parts each cover from the one behind it.
          <View key={artist.name} style={[styles.lnPodiumCover, { left: PODIUM[index].left, borderRadius: PODIUM[index].size / 2 + 2, zIndex: 3 - index }]}>
            <Cover track={tracksById.get(artist.trackId)} size={PODIUM[index].size} radius={PODIUM[index].size / 2} />
          </View>
        ))}
      </View>
      <View style={styles.lnArtistList}>
        {three.map((artist, index) => (
          <View key={artist.name} style={styles.lnArtistLine}>
            <Text style={styles.lnRank}>{index + 1}</Text>
            <Text numberOfLines={1} style={[styles.lnListName, index === 0 && { fontWeight: '600' }, { flex: 1 }]}>
              {artist.name}
            </Text>
            <Text style={styles.lnMeta}>{artist.plays}</Text>
          </View>
        ))}
      </View>
    </>
  );
}

/** The hour you listen most, its bar in ink among the day's 24, and where now is. */
function PeakHour({ wide, data }: BoardProps & { wide: boolean }) {
  const styles = useAppStyles();
  const grown = usePart(150, 700);
  const grow = useAnimatedStyle(() => ({ transform: [{ scaleY: grown.get() }] }));
  const { hours } = data.month;
  const peak = peakIndex(hours);
  const max = Math.max(...hours, 1);
  const now = useHourNow();
  const busy = busiestHours(hours, BUSY_SPAN);
  const span = hourSpan(busy.start);
  // The square's line is one short row: the strip's shading already shows which hours.
  const line = now === peak ? "It's your peak hour" : wide ? `${busy.share}% of your time, ${span}` : `${span} · ${busy.share}%`;
  const lineStyle = [styles.lnLabel, now === peak && styles.lnAccStrong];
  const at = (hour: number) => `${((hour + 0.5) / 24) * 100}%` as const;
  // Hour marks step aside for the now mark.
  const marks = ([[0, '12 AM'], [6, '6 AM'], [12, '12 PM'], [18, '6 PM']] as const).filter(([hour]) => Math.abs(hour - now) > (wide ? 2 : 4));
  return (
    <>
      <Label>Peak hour</Label>
      <View style={styles.lnHourTop}>
        <Text maxFontSizeMultiplier={FIG_SCALE} style={styles.lnFigV}>
          {formatHour(peak)}
        </Text>
        {/* The gap goes outside the line's one-line clip, or it would cut the words. */}
        {wide && (
          <View style={{ flexShrink: 1, paddingBottom: 4 }}>
            <RollingLine text={line} style={[lineStyle, { textAlign: 'right' }]} />
          </View>
        )}
      </View>
      <Animated.View style={[styles.lnStrip, grow]} accessible={false}>
        {hours.map((value, hour) => (
          <View key={hour} style={styles.lnHourCol}>
            <View
              style={[
                styles.lnHourBar,
                !wide && { width: 3 },
                // Three tones: the peak in ink, the rest of the busiest hours in the middle tone, the others faint.
                hour === peak ? styles.lnInk : (hour - busy.start + 24) % 24 < BUSY_SPAN ? null : styles.lnGhost,
                { height: `${Math.max(3, (value / max) * 100)}%` },
              ]}
            />
          </View>
        ))}
      </Animated.View>
      <View style={styles.lnLine} />
      <View style={styles.lnAxis} accessible={false}>
        {marks.map(([hour, label]) => (
          <Text
            key={hour}
            style={[styles.lnMicro, styles.lnAxisLabel, hour === 0 ? { left: 0, marginLeft: 0, textAlign: 'left' } : { left: at(hour) }]}
          >
            {wide ? label : label.replace(' ', '').replace('M', '').toLowerCase()}
          </Text>
        ))}
        <View style={[styles.lnNow, { left: at(now) }]}>
          <View style={styles.lnNowDot} />
          <Text style={[styles.lnMicro, styles.lnAccStrong]}>now</Text>
        </View>
      </View>
      {!wide && <RollingLine text={line} style={[styles.lnMeta, now === peak && styles.lnAccStrong]} />}
    </>
  );
}

/** Peak hour's busiest stretch, in hours. */
const BUSY_SPAN = 4;

/** "7–11 PM", or "10 PM–2 AM" when the span crosses noon or midnight. */
function hourSpan(start: number): string {
  const end = (start + BUSY_SPAN) % 24;
  return (start < 12) === (end < 12) ? `${start % 12 || 12}–${formatHour(end)}` : `${formatHour(start)}–${formatHour(end)}`;
}

/** The hour of the day, updated when the hour turns (one timer an hour). */
function useHourNow(): number {
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1).getTime() - now.getTime();
    const timer = setTimeout(() => setHour(new Date().getHours()), next + 500);
    return () => clearTimeout(timer);
  }, [hour]);
  return hour;
}

/**
 * On repeat: the cover as a sleeve with the record peeking out. The record
 * turns only while that song plays and Home is on screen, and stops where it is.
 */
function OnRepeat({ wide, data, tracksById, currentTrack, isPlaying, active, onPlayTrack, onOpenTrack, onTogglePlayback }: BoardProps & { wide: boolean }) {
  const styles = useAppStyles();
  const lite = useLite();
  const top = data.month.topTracks[0];
  const track = tracksById.get(top.id) as MusicTrack;
  const playingThis = currentTrack?.id === top.id && isPlaying;
  const button = (
    <PressableScale
      // Web: the tile is already a <button> and HTML can't nest one; Android keeps the role.
      accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
      accessibilityLabel={playingThis ? `Pause ${top.title}` : `Play ${top.title}`}
      // Already the current song: pause or resume in place; otherwise start it.
      onPress={() => (currentTrack?.id === top.id ? onTogglePlayback() : onPlayTrack(track))}
      unstable_pressDelay={PRESS_DELAY}
      // The margin goes on the touch area: style only reaches the scaled view inside it.
      containerStyle={{ marginLeft: 'auto' }}
      style={styles.lnPlay}
    >
      <Ionicons accessible={false} name={playingThis ? 'pause' : 'play'} size={18} color={String(styles.lnButtonAccText.color)} />
    </PressableScale>
  );
  const text = (
    <View style={{ flex: wide ? 1 : undefined, alignSelf: wide ? undefined : 'stretch', minWidth: 0 }}>
      <Text numberOfLines={1} style={[styles.lnTitle, { fontSize: 16 }]}>
        {top.title}
      </Text>
      <Text numberOfLines={1} style={styles.lnMeta}>
        {top.artist || 'Unknown artist'}
      </Text>
      <View style={[styles.lnFigRow, { marginTop: 12, alignItems: 'center', flexWrap: 'nowrap' }]}>
        <Fig text={String(top.plays)} style={styles.lnFigV} />
        <Text style={styles.lnUnit}>{top.plays === 1 ? 'play' : 'plays'}</Text>
        {button}
      </View>
    </View>
  );
  // #2 and #3 follow: with covers when wide, as text rows in a square or on the lighter Home.
  const covers = wide && !lite;
  const next = data.month.topTracks.slice(1, 3);
  return (
    <>
      <Label>On repeat</Label>
      {/* The song opens in the full player (started first if another plays); Play/Pause beside it never does. */}
      <PressableScale
        // Web: the tile is already a <button> and HTML can't nest one; Android keeps the role.
        accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
        accessibilityLabel={`${top.title}, ${top.artist || 'Unknown artist'}, ${top.plays} plays`}
        accessibilityHint="Opens it in the player"
        disabled={!track.uri}
        onPress={() => onOpenTrack(track)}
        unstable_pressDelay={PRESS_DELAY}
        style={wide ? styles.lnRepeat : [styles.lnRepeat, styles.lnRepeatSquare]}
      >
        {/* The lighter Home's record stays still. */}
        <Record track={track} size={wide ? 124 : 96} spinning={playingThis && active && !lite} />
        {text}
      </PressableScale>
      {next.length > 0 && (
        <View style={styles.lnRanks}>
          {next.map((song, index) => {
            const rowTrack = tracksById.get(song.id);
            return (
              <RankRow
                key={song.id}
                rank={index + 2}
                title={song.title}
                artist={covers ? song.artist || 'Unknown artist' : undefined}
                track={rowTrack}
                count={song.plays}
                ruled={index > 0}
                onPress={rowTrack?.uri ? () => onOpenTrack(rowTrack) : undefined}
              />
            );
          })}
        </View>
      )}
    </>
  );
}

const GROOVES = [46, 42, 38.5, 35, 31.5, 28, 24.5];
const RECORD_TURN_MS = 2400;
/**
 * The record turns in steps on the shared play grid (motion/playStep), on the same frames as the playing bars
 * and the line: under the glass every change redraws the whole screen, and turning every frame did so 120 times
 * a second while the month's top song played. The grooves are circles, so only the label shows the steps.
 */
const RECORD_STEP_DEG = (360 * PLAY_STEP_MS) / RECORD_TURN_MS;

function Record({ track, size, spinning }: { track: MusicTrack; size: number; spinning: boolean }) {
  const styles = useAppStyles();
  const angle = useSharedValue(0);
  const entered = usePart(120, 760);
  const reduceMotion = useReducedMotion();
  // One notch each time the step moves (either clock); stopped, it stays where it is, like a record lifted
  // off the platter. A notch per change, not the steps since it started: a step held through a player open
  // would otherwise turn it a quarter at once.
  const step = usePlayStep(spinning && !reduceMotion);
  useAnimatedReaction(
    () => step.get(),
    (now, previous) => {
      if (previous !== null && now !== previous) {
        angle.set(angle.get() + RECORD_STEP_DEG);
      }
    },
  );
  const disc = Math.round(size * 0.9);
  const label = Math.round(size * 0.32);
  const left = Math.round(size * 0.39);
  // The rise-in moves the box; only the turn happens inside it, so the box never cuts the record off.
  const enterStyle = useAnimatedStyle(() => {
    const enter = entered.get();
    return { opacity: enter, transform: [{ translateY: (1 - enter) * RISE }] };
  });
  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${angle.get() - (1 - entered.get()) * 90}deg` }],
  }));
  const groove = String(styles.lnGroove.color);
  return (
    // A row: the cover's frame centres itself (alignSelf), which in a column pushed it off the label's edge and over the record.
    <View style={{ width: left + disc + 8, height: size, flexDirection: 'row' }} accessible={false}>
      <Animated.View style={[{ position: 'absolute', left, top: (size - disc) / 2, width: disc, height: disc }, enterStyle]}>
      {/* The record turns inside its own box: each notch repaints the record only. */}
      <RepaintBox style={StyleSheet.absoluteFill}>
      <View collapsable={false} style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.lnDisc, { left: 0, top: 0, width: disc, height: disc, borderRadius: disc / 2 }, spinStyle]}>
        {/* Drawn once; the whole disc turns, the drawing never changes. */}
        <Svg width={disc} height={disc} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
          {GROOVES.map((radius) => (
            <Circle key={radius} cx={50} cy={50} r={radius} fill="none" stroke={groove} strokeWidth={0.6} />
          ))}
          {/* A round disc turning looks still; this arc off the centre is what shows the spin. */}
          <Path d="M50 6a44 44 0 0 1 31 13" fill="none" stroke={groove} strokeWidth={1.6} strokeLinecap="round" />
        </Svg>
        <AlbumArtwork track={track} size={label} radius={label / 2} />
        <View style={styles.lnDiscHole} />
      </Animated.View>
      </View>
      </RepaintBox>
      </Animated.View>
      <AlbumArtwork track={track} size={size} radius={6} />
    </View>
  );
}

/** Your top albums: #1 big, #2 and #3 beside it at a third of the size, #1's name below. */
function TopAlbums({ room, data, tracksById }: BoardProps & { room: number }) {
  const styles = useAppStyles();
  const lite = useLite();
  const [album, ...next] = data.month.topAlbums.slice(0, 3);
  const track = tracksById.get(album.trackId);
  // #1 is two small covers and the gap tall, so all three stay square.
  const small = Math.floor((Math.min(room, 156) - 16) / 3);
  // The lighter Home draws only #1.
  const solo = lite || next.length === 0;
  return (
    <>
      <Label>Top albums</Label>
      <View style={styles.lnMosaic} accessible={false}>
        <Cover track={track} size={solo ? Math.min(room, 104) : small * 2 + 8} radius={8} />
        {!solo && (
          <View style={{ gap: 8 }}>
            {next.map((other) => (
              <Cover key={other.name} track={tracksById.get(other.trackId)} size={small} radius={6} />
            ))}
          </View>
        )}
      </View>
      <View style={styles.lnBelow}>
        <Text numberOfLines={1} style={styles.lnTitle}>
          {album.name}
        </Text>
        <Text numberOfLines={1} style={styles.lnMeta}>
          {`${track?.artist || 'Unknown artist'} · ${plays(album.plays)}`}
        </Text>
      </View>
    </>
  );
}

/** "9:41 PM", or "9:41" when the other end of a range shares its AM/PM. */
function clockTime(time: number, suffix = true): string {
  const date = new Date(time);
  const hours = date.getHours();
  const base = `${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`;
  return suffix ? `${base} ${hours < 12 ? 'AM' : 'PM'}` : base;
}

/** Your longest listen in one go, its bar against your average session's, and when it was. */
function Session({ data }: BoardProps) {
  const styles = useAppStyles();
  const drawn = usePart(100, 640);
  const draw = useAnimatedStyle(() => ({ transform: [{ scaleX: drawn.get() }] }));
  const { longestSeconds, averageSeconds, longestStart, longestEnd } = data.month.sessions;
  const start = new Date(longestStart);
  const sameHalf = start.getHours() < 12 === new Date(longestEnd).getHours() < 12;
  return (
    <>
      <Label>Longest session</Label>
      <View style={{ marginTop: 12 }}>
        <Fig text={formatListeningTime(longestSeconds)} style={styles.lnFigV} />
      </View>
      <Animated.View style={[styles.lnCmpBars, draw]} accessible={false}>
        <View style={[styles.lnCmpBar, styles.lnInk]} />
        <View style={[styles.lnCmpBar, styles.lnHourBar, { width: `${Math.max(4, (averageSeconds / Math.max(1, longestSeconds)) * 100)}%` }]} />
      </Animated.View>
      <Text style={[styles.lnMeta, { marginTop: 6 }]}>{`Your average: ${formatListeningTime(averageSeconds)}`}</Text>
      <View style={styles.lnBelow}>
        <Text style={styles.lnTitle}>{`${DAY_SHORT[start.getDay()]} ${start.getDate()} ${MONTHS[start.getMonth()]}`}</Text>
        <Text style={styles.lnMeta}>{`${clockTime(longestStart, !sameHalf)}–${clockTime(longestEnd)}`}</Text>
      </View>
    </>
  );
}

/** The top 3 genres' tones, darkest first; "The rest" is the ghost tone. */
const GENRE_TONES = [1, 0.55, 0.3];

/** The top 3 genres' shares of tagged plays, then "The rest" when there are more genres. */
function genreShares({ topGenres, genrePlays }: ListeningStats): { name: string; percent: number; rest: boolean }[] {
  const top = topGenres
    .slice(0, GENRE_TONES.length)
    .map((genre) => ({ name: genre.name, percent: Math.round((genre.plays / Math.max(1, genrePlays)) * 100), rest: false }));
  const rest = topGenres.length > top.length ? Math.max(0, 100 - top.reduce((sum, genre) => sum + genre.percent, 0)) : 0;
  return rest > 0 ? [...top, { name: 'The rest', percent: rest, rest: true }] : top;
}

const NO_GENRE_TAGS = 'The songs you played lately have no genre tags';

/** Your genres as one bar, and a key that names its parts. */
function Genre({ wide, data }: BoardProps & { wide: boolean }) {
  const styles = useAppStyles();
  const drawn = usePart(100, 640);
  const draw = useAnimatedStyle(() => ({ transform: [{ scaleX: drawn.get() }] }));
  const shares = genreShares(data.month);
  if (shares.length === 0) {
    return (
      <>
        <Label>Genre mix</Label>
        <Text style={[styles.lnMeta, { marginTop: 12 }]}>{NO_GENRE_TAGS}</Text>
      </>
    );
  }
  const tone = (share: (typeof shares)[number], index: number) => (share.rest ? styles.lnGhost : [styles.lnInk, { opacity: GENRE_TONES[index] }]);
  return (
    <>
      <Label right={wide ? 'Share of plays' : undefined}>Genre mix</Label>
      <Animated.View style={[styles.lnMeter, styles.lnMeterThick, draw]} accessible={false}>
        {shares.map((share, index) => (
          <View key={share.name} style={[styles.lnMeterPart, styles.lnMeterPartThick, tone(share, index), { width: `${share.percent}%` }]} />
        ))}
      </Animated.View>
      {/* Wide: two columns. A genre can be long ("Progressive House"), so a name cuts short rather than push its share out. */}
      <View style={[styles.lnGenreKey, wide && styles.lnGenreKeyWide]}>
        {shares.map((share, index) => (
          <View key={share.name} style={[styles.lnGenreKeyRow, wide && styles.lnGenreKeyHalf]}>
            <View style={[styles.lnGenreKeyDot, tone(share, index)]} />
            <Text numberOfLines={1} style={[share.rest ? styles.lnMeta : styles.lnListName, index === 0 && { fontWeight: '600' }, { flex: 1 }]}>
              {share.name}
            </Text>
            <Text style={styles.lnMeta}>{share.percent}%</Text>
          </View>
        ))}
      </View>
    </>
  );
}

/**
 * How much of your library you've heard: a 10x10 grid, one square per 1%, that
 * fills in row by row. The squares of songs new to you in the last 30 days are the accent.
 */
function Explorer({ wide, data }: BoardProps & { wide: boolean }) {
  const styles = useAppStyles();
  const { played, total } = data.coverage;
  const fresh = data.month.firstListens;
  const percent = Math.floor((played / total) * 100);
  const old = percent - Math.min(percent, Math.round((fresh / total) * 100));
  const lit = (from: number, row: number) => Math.max(0, Math.min(10, from - row * 10));
  const waffle = (
    <View style={[styles.lnWaffle, !wide && { width: '100%', marginTop: 16 }]} accessible={false}>
      {Array.from({ length: 10 }, (_, row) => (
        <WaffleRow key={row} row={row} lit={lit(percent, row)} inked={lit(old, row)} />
      ))}
    </View>
  );
  const copy = (
    <>
      <Label>Explorer</Label>
      <View style={{ marginTop: 12 }}>
        <Fig text={`${percent}%`} style={styles.lnFigV} />
      </View>
      <Text style={[styles.lnMeta, { marginTop: 4 }]}>
        {played.toLocaleString()} of {total.toLocaleString()} songs heard
      </Text>
      {fresh > 0 && (
        <View style={styles.lnFreshNote}>
          <View style={[styles.lnFreshDot, styles.lnFresh]} />
          <Text style={[styles.lnMeta, { flexShrink: 1 }]}>{`${fresh.toLocaleString()} new to you in 30 days`}</Text>
        </View>
      )}
    </>
  );
  return wide ? (
    <View style={styles.lnExplorer}>
      <View style={{ flex: 1, minWidth: 0 }}>{copy}</View>
      {waffle}
    </View>
  ) : (
    <>
      {copy}
      {waffle}
    </>
  );
}

/** One row of the grid; rows light up one after another (10 views per row, one animation per row). `lit` squares, the first `inked` in ink, the rest in the accent. */
function WaffleRow({ row, lit, inked }: { row: number; lit: number; inked: number }) {
  const styles = useAppStyles();
  const clock = useTileClock();
  const fill = useAnimatedStyle(() => ({ opacity: 0.25 + 0.75 * (clock ? part(clock.get(), 150 + row * 45, 260) : 1) }));
  return (
    <Animated.View style={[styles.lnWaffleRow, fill]}>
      {Array.from({ length: 10 }, (_, column) => (
        <View key={column} style={[styles.lnWaffleCell, column < inked ? styles.lnInk : column < lit && styles.lnFresh]} />
      ))}
    </Animated.View>
  );
}
