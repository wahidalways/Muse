import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PixelRatio, Pressable, StyleSheet, Text, useWindowDimensions, View, type TextStyle } from 'react-native';
// The gesture library's ScrollView claims sideways drags before the tab swipe.
import { ScrollView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  LinearTransition,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ListeningEvent, MusicTrack } from '../../types';
import { peakIndex, type ListeningStats, type getWeek } from '../../history/stats';
import type { Mix } from '../../history/mixes';
import { groupBoard, packRows, WIDGETS, type BoardItem, type WidgetId } from '../../settings/pulseBoard';
import { AlbumArtwork } from '../../components/AlbumArtwork';
import { MixCover } from '../../components/CoverCollage';
import { EqualizerBars } from '../../components/EqualizerBars';
import { RollingLine, RollingText } from '../../components/RollingText';
import { PressableScale } from '../../components/PressableScale';
import { formatHour, formatListeningTime, formatTimeAgo, percentChange } from '../../utils/format';
import { hapticImpact, hapticSelection } from '../../utils/haptics';
import { useAppStyles } from '../../theme/styles';
import { EASE_OUT, SNAP_BACK_SPRING } from '../../motion/motion';
import type { Recap } from './RecapStory';
import { RevealView, part, useIntro, useLite, useTileClock, useTileStarted } from './reveal';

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
/** Below this cell width a square's figure steps down a size. */
const ROOMY = 160;
/** The goal dial's ticks. */
const TICKS = 27;

export type PulseData = {
  week: ReturnType<typeof getWeek>;
  /** The last 30 days. */
  month: ListeningStats;
  /** One song per album of the top artist, for its covers. */
  artistAlbums: MusicTrack[];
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
      genre: data.month.topGenres.length > 0,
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
  const [shown, setShown] = useState(FIRST_ROWS);
  useEffect(() => {
    if (shown >= entries.length) {
      return;
    }
    const frame = requestAnimationFrame(() => setShown((count) => count + 2));
    return () => cancelAnimationFrame(frame);
  }, [entries.length, shown]);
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
            <Text accessibilityRole="header" style={styles.lnHead}>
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
  // A square's figure steps down a size in a narrow cell.
  const roomy = wide || side >= ROOMY;
  switch (item.id) {
    case 'recap':
      return (
        <Tile label={`Your week in music, ${props.recap?.range}. Plays your week as a story`} onPress={props.onOpenRecap} onLongPress={props.onCustomize}>
          <RecapCard room={room} {...props} />
        </Tile>
      );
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
      return tile('streak', <Streak room={room} {...props} />, `${data.streak.current} days in a row, best ${data.streak.best}`);
    case 'artist': {
      const artist = data.month.topArtists[0];
      return tile('artist', <TopArtist wide={wide} {...props} />, `${artist.name}, ${artist.plays} plays`);
    }
    case 'hour':
      return tile('hour', <PeakHour wide={wide} roomy={roomy} {...props} />, formatHour(peakIndex(data.month.hours)));
    case 'repeat': {
      const top = data.month.topTracks[0];
      return tile('repeat', <OnRepeat wide={wide} {...props} />, `${top.title}, ${top.plays} plays`);
    }
    case 'album': {
      const album = data.month.topAlbums[0];
      return tile('album', <TopAlbum {...props} />, `${album.name}, ${album.plays} plays`);
    }
    case 'session':
      return tile('session', <Session roomy={roomy} room={room} {...props} />, `${formatListeningTime(data.month.sessions.longestSeconds)}, your longest listen`);
    case 'genre': {
      const genre = data.month.topGenres[0];
      return tile('genre', <Genre wide={wide} room={room} {...props} />, `${genre.name}, ${Math.round((genre.plays / data.month.genrePlays) * 100)}% of plays`);
    }
    case 'explore': {
      const { played, total } = data.coverage;
      return tile('explore', <Explorer wide={wide} room={room} {...props} />, `${Math.floor((played / total) * 100)}%, ${played} of ${total} songs heard`);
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
function RecapCard({ recap, recapNew, recapFolded, tracksById, onFoldRecap, room }: BoardProps & { room: number }) {
  const styles = useAppStyles();
  const { stats, short, days } = recap as Recap;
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
        <Fan covers={covers} size={40} spots={FAN3} box={styles.lnFan3} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={styles.lnTitle}>Your week in music</Text>
          <Text numberOfLines={1} style={styles.lnMeta}>
            {newMark}
            {short} · {formatListeningTime(stats.seconds)}
          </Text>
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
    </View>
  );
}

/** The recap's story segments: the first lit, the rest waiting, drawn in from the left as one. */
function StorySegments({ count }: { count: number }) {
  const styles = useAppStyles();
  const clock = useTileClock();
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: clock ? part(clock.get(), 120, 520) : 1 }] }));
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
  const clock = useTileClock();
  const deal = useAnimatedStyle(() => {
    const progress = clock ? part(clock.get(), 200, 560) : 1;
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
  const clock = useTileClock();
  const enter = useAnimatedStyle(() => {
    const progress = clock ? part(clock.get(), index * 60, 420) : 1;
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.lnShelf} contentContainerStyle={styles.lnShelfContent}>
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
  const clock = useTileClock();
  const rise = useAnimatedStyle(() => {
    const progress = clock ? part(clock.get(), Math.min(index, 4) * 60, 420) : 1;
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
function Week({ data, live, room }: BoardProps & { room: number }) {
  const styles = useAppStyles();
  const { week } = data;
  const todayIndex = week.days.reduce((last, day, index) => (day.seconds !== null ? index : last), 0);
  const values = week.days.map((day, index) => (day.seconds === null ? null : day.seconds + (index === todayIndex ? live : 0)));
  const total = week.seconds + live;
  // One scale for both weeks, at least 45 minutes, so a quiet week looks quiet.
  const max = Math.max(45 * 60, ...values.map((value) => value ?? 0), ...week.days.map((day) => day.previous));
  const hasLast = week.days.some((day) => day.previous > 0);
  const compare = weekCompare(total, week.previousSeconds);
  return (
    <>
      <Label right={shortRange(week.start, week.days[6].time)}>This week</Label>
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
              {isToday && value !== null && <TodayValue ratio={Math.max(value, day.previous) / max} text={formatListeningTime(value)} />}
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
  const clock = useTileClock();
  const grow = useAnimatedStyle(() => ({ transform: [{ scaleY: clock ? part(clock.get(), delay, 700) : 1 }] }));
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
function Streak({ data, room }: BoardProps & { room: number }) {
  const styles = useAppStyles();
  const clock = useTileClock();
  const grow = useAnimatedStyle(() => ({ transform: [{ scaleY: clock ? part(clock.get(), 120, 600) : 1 }] }));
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
        <Fig text={String(current)} style={fitFig(String(current), room, [styles.lnFigXL, styles.lnFigL])} />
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

/** The artist by their albums, fanned; the name in the display size. */
function TopArtist({ wide, data, tracksById }: BoardProps & { wide: boolean }) {
  const styles = useAppStyles();
  const artist = data.month.topArtists[0];
  const fallback = tracksById.get(artist.trackId);
  const covers = data.artistAlbums.length > 0 ? data.artistAlbums.slice(0, 2) : fallback ? [fallback] : [];
  const albums = data.artistAlbums.length;
  const meta = `${artist.plays} ${artist.plays === 1 ? 'play' : 'plays'}${albums > 0 ? ` · ${albums} ${albums === 1 ? 'album' : 'albums'}` : ''}`;
  if (wide) {
    return (
      <>
        <Label>Top artist</Label>
        <View style={styles.lnArtistRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={2} maxFontSizeMultiplier={FIG_SCALE} style={styles.lnName}>
              {artist.name}
            </Text>
            <Text style={[styles.lnMeta, { marginTop: 8 }]}>{meta}</Text>
          </View>
          <Fan covers={covers} size={92} spots={[{ x: 0, y: 4, rotate: -7 }, { x: 56, y: 4, rotate: 5 }]} box={{ width: 150, height: 104 }} />
        </View>
      </>
    );
  }
  return (
    <>
      <Label>Top artist</Label>
      <Text numberOfLines={2} maxFontSizeMultiplier={FIG_SCALE} style={styles.lnName}>
        {artist.name}
      </Text>
      <Fan covers={covers} size={72} spots={[{ x: 0, y: 4, rotate: -7 }, { x: 46, y: 4, rotate: 5 }]} box={styles.lnFan2} />
      <Text style={styles.lnMeta}>{meta}</Text>
    </>
  );
}

/** The hour you listen most, its bar in ink among the day's 24, and where now is. */
function PeakHour({ wide, roomy, data }: BoardProps & { wide: boolean; roomy: boolean }) {
  const styles = useAppStyles();
  const clock = useTileClock();
  const grow = useAnimatedStyle(() => ({ transform: [{ scaleY: clock ? part(clock.get(), 150, 700) : 1 }] }));
  const { hours } = data.month;
  const peak = peakIndex(hours);
  const max = Math.max(...hours, 1);
  const now = useHourNow();
  const line = now === peak ? "It's your peak hour" : 'When you listen most';
  const lineStyle = [styles.lnLabel, now === peak && styles.lnAccStrong];
  const at = (hour: number) => `${((hour + 0.5) / 24) * 100}%` as const;
  // Hour marks step aside for the now mark.
  const marks = ([[0, '12 AM'], [6, '6 AM'], [12, '12 PM'], [18, '6 PM']] as const).filter(([hour]) => Math.abs(hour - now) > (wide ? 2 : 4));
  return (
    <>
      <Label>Peak hour</Label>
      <View style={styles.lnHourTop}>
        <Text maxFontSizeMultiplier={FIG_SCALE} style={wide || roomy ? styles.lnFigL : styles.lnFigM}>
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
            <View style={[styles.lnHourBar, !wide && { width: 3 }, hour === peak && styles.lnInk, { height: `${Math.max(3, (value / max) * 100)}%` }]} />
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
function OnRepeat({ wide, data, tracksById, currentTrack, isPlaying, active, onPlayTrack, onOpenPlayer }: BoardProps & { wide: boolean }) {
  const styles = useAppStyles();
  const lite = useLite();
  const top = data.month.topTracks[0];
  const track = tracksById.get(top.id) as MusicTrack;
  const playingThis = currentTrack?.id === top.id && isPlaying;
  const button = (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={playingThis ? `${top.title} is playing. Open the player.` : `Play ${top.title}`}
      onPress={() => (currentTrack?.id === top.id ? onOpenPlayer() : onPlayTrack(track))}
      unstable_pressDelay={PRESS_DELAY}
      style={[styles.lnPlay, { marginLeft: 'auto' }]}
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
        <Fig text={String(top.plays)} style={wide ? styles.lnFigL : styles.lnFigM} />
        <Text style={styles.lnUnit}>{top.plays === 1 ? 'play' : 'plays'}</Text>
        {button}
      </View>
    </View>
  );
  return (
    <>
      <Label>On repeat</Label>
      <View style={wide ? styles.lnRepeat : [styles.lnRepeat, styles.lnRepeatSquare]}>
        {/* The lighter Home's record stays still. */}
        <Record track={track} size={wide ? 124 : 96} spinning={playingThis && active && !lite} />
        {text}
      </View>
    </>
  );
}

const GROOVES = [46, 42, 38.5, 35, 31.5, 28, 24.5];

function Record({ track, size, spinning }: { track: MusicTrack; size: number; spinning: boolean }) {
  const styles = useAppStyles();
  const angle = useSharedValue(0);
  const clock = useTileClock();
  useEffect(() => {
    if (spinning) {
      angle.set(withRepeat(withTiming(angle.get() + 360, { duration: 2400, easing: Easing.linear }), -1));
    } else {
      // Stops where it is, like a record lifted off the platter.
      cancelAnimation(angle);
    }
  }, [angle, spinning]);
  const disc = Math.round(size * 0.9);
  const label = Math.round(size * 0.32);
  const left = Math.round(size * 0.38);
  const discStyle = useAnimatedStyle(() => {
    const enter = clock ? part(clock.get(), 120, 760) : 1;
    return {
      opacity: enter,
      transform: [{ translateY: (1 - enter) * RISE }, { rotate: `${angle.get() - (1 - enter) * 90}deg` }],
    };
  });
  const groove = String(styles.lnGroove.color);
  return (
    <View style={{ width: left + disc + 6, height: size }} accessible={false}>
      <Animated.View style={[styles.lnDisc, { left, top: (size - disc) / 2, width: disc, height: disc, borderRadius: disc / 2 }, discStyle]}>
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
      <AlbumArtwork track={track} size={size} radius={6} />
    </View>
  );
}

/** The album you played most: its cover, the plays beside it, the name below. */
function TopAlbum({ data, tracksById }: BoardProps) {
  const styles = useAppStyles();
  const album = data.month.topAlbums[0];
  const track = tracksById.get(album.trackId);
  return (
    <>
      <Label>Top album</Label>
      <View style={styles.lnAlbumRow}>
        {track ? <AlbumArtwork track={track} size={84} radius={8} /> : <View style={[styles.homeArtFallback, { width: 84, height: 84, borderRadius: 8 }]} />}
        <View style={{ gap: 4 }}>
          <Fig text={String(album.plays)} style={styles.lnFigM} />
          <Text style={styles.lnUnit}>{album.plays === 1 ? 'play' : 'plays'}</Text>
        </View>
      </View>
      <View style={styles.lnBelow}>
        <Text numberOfLines={1} style={styles.lnTitle}>
          {album.name}
        </Text>
        <Text numberOfLines={1} style={styles.lnMeta}>
          {track?.artist || 'Unknown artist'}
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

/** Your longest listen in one go, and when it was. */
function Session({ roomy, room, data }: BoardProps & { roomy: boolean; room: number }) {
  const styles = useAppStyles();
  const { longestSeconds, longestStart, longestEnd } = data.month.sessions;
  const start = new Date(longestStart);
  const sameHalf = start.getHours() < 12 === new Date(longestEnd).getHours() < 12;
  return (
    <>
      <Label>Longest session</Label>
      <View style={{ marginTop: 12 }}>
        <Fig text={formatListeningTime(longestSeconds)} style={fitFig(formatListeningTime(longestSeconds), room, roomy ? [styles.lnFigL, styles.lnFigM] : [styles.lnFigM])} />
      </View>
      <View style={styles.lnBelow}>
        <Text style={styles.lnTitle}>{`${DAY_SHORT[start.getDay()]} ${start.getDate()} ${MONTHS[start.getMonth()]}`}</Text>
        <Text style={styles.lnMeta}>{`${clockTime(longestStart, !sameHalf)}–${clockTime(longestEnd)}`}</Text>
      </View>
    </>
  );
}

/** Your top genre, its share, and the mix of the rest in one meter. */
function Genre({ wide, room, data }: BoardProps & { wide: boolean; room: number }) {
  const styles = useAppStyles();
  const clock = useTileClock();
  const draw = useAnimatedStyle(() => ({ transform: [{ scaleX: clock ? part(clock.get(), 100, 640) : 1 }] }));
  const { topGenres, genrePlays } = data.month;
  const shares = topGenres.slice(0, 5).map((genre) => ({ name: genre.name, percent: Math.round((genre.plays / Math.max(1, genrePlays)) * 100) }));
  return (
    <>
      <Label right={wide ? 'Share of plays' : undefined}>Genre mix</Label>
      {/* A genre is a word, often long ("Synthwave"): it steps down to fit, and the share wraps under it if it must. */}
      <View style={[styles.lnFigRow, { marginTop: 12 }]}>
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={FIG_SCALE}
          style={[fitFig(shares[0].name, room, wide ? [styles.lnFigL, styles.lnFigM, styles.lnFigS] : [styles.lnFigM, styles.lnFigS]), { flexShrink: 1 }]}
        >
          {shares[0].name}
        </Text>
        <Text style={styles.lnUnit}>{shares[0].percent}%</Text>
      </View>
      <Animated.View style={[styles.lnMeter, draw]} accessible={false}>
        {shares.map((genre, index) => (
          <View key={genre.name} style={[styles.lnMeterPart, index === 0 ? styles.lnInk : styles.lnGhost, { width: `${genre.percent}%` }]} />
        ))}
      </Animated.View>
      {wide && shares.length > 1 && (
        <View style={{ marginTop: 16 }}>
          {shares.slice(1).map((genre) => (
            <View key={genre.name} style={styles.lnGenreRow}>
              <Text numberOfLines={1} style={[styles.lnMeta, { flex: 1 }]}>
                {genre.name}
              </Text>
              <Text style={styles.lnMeta}>{genre.percent}%</Text>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

/** How much of your library you've heard: a 10x10 grid, one square per 1%, that fills in row by row. */
function Explorer({ wide, room, data }: BoardProps & { wide: boolean; room: number }) {
  const styles = useAppStyles();
  const { played, total } = data.coverage;
  const percent = Math.floor((played / total) * 100);
  const waffle = (
    <View style={[styles.lnWaffle, !wide && { width: '100%', marginTop: 16 }]} accessible={false}>
      {Array.from({ length: 10 }, (_, row) => (
        <WaffleRow key={row} row={row} lit={Math.max(0, Math.min(10, percent - row * 10))} />
      ))}
    </View>
  );
  const copy = (
    <>
      <Label>Explorer</Label>
      <View style={{ marginTop: 12 }}>
        {/* A wide one shares the row with the grid (140) and its gap (20). */}
        <Fig text={`${percent}%`} style={wide ? fitFig(`${percent}%`, room - 160, [styles.lnFigXL, styles.lnFigL]) : fitFig(`${percent}%`, room, [styles.lnFigL, styles.lnFigM])} />
      </View>
      <Text style={[styles.lnMeta, { marginTop: 4 }]}>
        {played.toLocaleString()} of {total.toLocaleString()} songs heard
      </Text>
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

/** One row of the grid; rows light up one after another (10 views per row, one animation per row). */
function WaffleRow({ row, lit }: { row: number; lit: number }) {
  const styles = useAppStyles();
  const clock = useTileClock();
  const fill = useAnimatedStyle(() => ({ opacity: 0.25 + 0.75 * (clock ? part(clock.get(), 150 + row * 45, 260) : 1) }));
  return (
    <Animated.View style={[styles.lnWaffleRow, fill]}>
      {Array.from({ length: 10 }, (_, column) => (
        <View key={column} style={[styles.lnWaffleCell, column < lit && styles.lnInk]} />
      ))}
    </Animated.View>
  );
}
