import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Pressable } from '../components/Pressable';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSaveBattery, setPreference, usePreferences } from '../settings/preferences';
import { useGlassChoice } from '../theme/glassStyle';
import { isLowEndDevice } from '../../modules/muse-audio-metadata';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import Animated, {
  FadeOut,
  LinearTransition,
  ReduceMotion,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import type { MusicTrack, ListeningEvent, MusicFolder } from '../types';
import {
  computeStats,
  dayKey,
  getLibraryCoverage,
  getRecentTracks,
  getStreaks,
  getWeek,
} from '../history/stats';
import { getMixes } from '../history/mixes';
import { useToday } from '../history/useToday';
import { useFavoriteIds } from '../library/favorites';
import { markGoalCelebrated, openRecapCard, markRecapSeen, usePulse } from '../settings/pulse';
import { getPlaybackController } from '../playback/PlaybackController';
import { useAppStyles } from '../theme/styles';
import { EASE_OUT } from '../motion/motion';
import { hapticSuccess } from '../utils/haptics';
import { PulseBoard, type DetailRequest } from './pulse/PulseBoard';
import { CustomizeSheet } from './pulse/CustomizeSheet';
import { DetailSheet } from './pulse/DetailSheet';
import { RecapStory, recapCard, useRecap } from './pulse/RecapStory';
import { ProfileSheet } from './pulse/ProfileSheet';
import { ShareSheet } from './pulse/ShareSheet';
import { Avatar } from '../components/Avatar';
import { BrandMark } from '../components/Brand';
import { RollingLine } from '../components/RollingText';
import { greetingParts } from '../utils/greeting';
import { useProfile } from '../settings/profile';
import { RevealContext, RevealView, RiseIn, useLite } from './pulse/reveal';

/**
 * Home: your listening at a glance, as a board of widgets you can show,
 * hide, reorder and resize. Its entrance plays once per launch, not on every
 * tab switch, and only once it is really on screen.
 *
 * Battery: nothing loops unless it shows something live (the spinning record,
 * playing bars) and Home is on screen; live numbers step every 15 s, not
 * every frame; every entrance plays once and stops.
 */
let hasPlayedIntro = false;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
/** A load quicker than this never shows the skeleton. */
const SKELETON_DELAY_MS = 300;
/** Built once: a new transition each render (every live tick) is re-sent to the UI thread. */
const FOOTER_LAYOUT = LinearTransition.duration(320).easing(EASE_OUT);
/** How often live numbers step while a song plays. */
const LIVE_STEP_MS = 15_000;
/** The lighter Home reads the live seconds once a minute. */
const LITE_STEP_MS = 60_000;
/** Read once: a phone's memory doesn't change. */
const LOW_END = isLowEndDevice();
/** The large title folds into the compact bar over this stretch of scroll. */
const COLLAPSE_FROM = 60;
const COLLAPSE_OVER = 50;

/** Settings › Listening › Pause history leaves a ruled note here, so it is never forgotten. */
function HistoryPausedNote() {
  const styles = useAppStyles();
  const { historyPaused } = usePreferences();
  if (!historyPaused) {
    return null;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Turns listening history back on"
      onPress={() => setPreference('historyPaused', false)}
      style={({ pressed }) => [styles.lnPaused, pressed && { opacity: 0.7 }]}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.lnTitle}>History is paused</Text>
        <Text style={styles.lnMeta}>Plays are not counted toward stats, your goal or mixes. Tap to resume.</Text>
      </View>
      <Text style={styles.lnPausedGo}>Resume</Text>
    </Pressable>
  );
}

// Memoized: the app's other state (search, library, player sheet) does not redraw Home.

export const HomeTab = memo(function HomeTab({
  trackCount,
  tracks,
  folders,
  blockedFolderIds,
  tracksById,
  history: liveHistory,
  historyLoaded: liveLoaded,
  historyError,
  playbackError,
  currentTrack,
  isPlaying,
  queueSource,
  revealed,
  active,
  contentContainerStyle,
  onBarScroll,
  onPlayTrack,
  onPlayMix,
  onPlayFromList,
  onOpenPlayer,
  onOpenStats,
  goalMinutes,
  onChangeGoal,
  onRefresh,
  isLoading,
}: {
  trackCount: number;
  /** Playable songs in included folders. */
  tracks: MusicTrack[];
  folders: MusicFolder[];
  blockedFolderIds: string[];
  tracksById: Map<string, MusicTrack>;
  /** Plays, already without hidden folders. */
  history: ListeningEvent[];
  historyLoaded: boolean;
  historyError: string;
  playbackError: string;
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  /** What the queue was started from, such as a mix's title. */
  queueSource: string | null;
  /** Home is the page on screen and the launch screen has gone. */
  revealed: boolean;
  /** Home can be seen right now (not under the player, another tab or the background). */
  active: boolean;
  contentContainerStyle: StyleProp<ViewStyle>;
  /** The glass bar's shrink-on-scroll, fed a position now and then. */
  onBarScroll: (y: number, contentHeight: number, viewHeight: number) => void;
  onPlayTrack: (track: MusicTrack) => void;
  onPlayMix: (tracks: MusicTrack[], shuffle: boolean, source?: string) => void;
  onPlayFromList: (track: MusicTrack, list: MusicTrack[], source: string) => void;
  onOpenPlayer: () => void;
  onOpenStats: () => void;
  goalMinutes: number;
  onChangeGoal: (minutes: number) => void;
  onRefresh: () => void;
  isLoading: boolean;
}) {
  const styles = useAppStyles();
  const [playIntro] = useState(() => !hasPlayedIntro);
  const preferences = usePreferences();
  const glass = useGlassChoice();
  const lite = LOW_END || isSaveBattery(glass, preferences);
  const scrollY = useSharedValue(0);
  const isRevealed = useSharedValue(revealed);
  useEffect(() => {
    isRevealed.set(revealed);
    if (revealed) {
      hasPlayedIntro = true;
    }
  }, [isRevealed, revealed]);
  // The lighter Home has no entrances: everything is just there.
  const reveal = useMemo(() => ({ scrollY, revealed: isRevealed, playIntro: playIntro && !lite, lite }), [isRevealed, lite, playIntro, scrollY]);

  // Scroll runs on the UI thread (the compact bar follows it); the glass bar
  // only hears about it every few points.
  const lastSent = useSharedValue(-1000);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      const y = event.contentOffset.y;
      scrollY.set(y);
      if (Math.abs(y - lastSent.get()) >= 6 || y <= 0) {
        lastSent.set(y);
        scheduleOnRN(onBarScroll, y, event.contentSize.height, event.layoutMeasurement.height);
      }
    },
  });

  const favorites = useFavoriteIds();
  const { board, weekStart, recapSeen, recapOpen, goalCelebrated } = usePulse();
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [isRecapOpen, setIsRecapOpen] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [detail, setDetail] = useState<DetailRequest | null>(null);
  const profile = useProfile();
  const name = profile.name.trim();
  // Stats rebuild at low priority, so a new song's title and button show
  // first and the numbers catch up a moment later.
  const history = useDeferredValue(liveHistory);
  // Deferred with the history, so the board never draws once with the empty
  // history from before loading (a "0m" week, missing mixes, then a jump).
  const historyLoaded = useDeferredValue(liveLoaded);
  const goalSeconds = goalMinutes * 60;
  // Rebuilds the stats when the day turns, even with no new play.
  const today = useToday();

  const data = useMemo(() => {
    const lookup = (id: string) => tracksById.get(id);
    const month = computeStats(history, '30d', lookup);
    const week = getWeek(history, lookup, weekStart);
    // The top artist's albums, one cover each, so the tile shows the artist rather than one song.
    const topArtist = month.topArtists[0]?.name;
    const albums = new Map<string, MusicTrack>();
    tracks.forEach((track) => {
      const album = track.album || track.title;
      if (topArtist && track.artist === topArtist && !albums.has(album)) {
        albums.set(album, track);
      }
    });
    return {
      week,
      month,
      artistAlbums: [...albums.values()],
      goalSeconds,
      // Today is the week's last day so far (later days are null).
      todaySeconds: week.days.filter((day) => day.seconds !== null).at(-1)?.seconds ?? 0,
      streak: getStreaks(history),
      coverage: getLibraryCoverage(history, tracks),
      recent: getRecentTracks(history, 12),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `today`: the stats read the clock, so they rebuild when the day turns.
  }, [goalSeconds, history, today, tracks, tracksById, weekStart]);
  // Apart from the stats, so liking a song only rebuilds the mixes.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `today`, as above.
  const mixes = useMemo(() => getMixes(history, tracks, favorites), [favorites, history, today, tracks]);
  // The lighter Home's shelf stops at 8.
  const boardData = useMemo(() => ({ ...data, mixes, recent: lite ? data.recent.slice(0, 8) : data.recent }), [data, lite, mixes]);

  const live = useLiveSeconds(liveHistory, currentTrack, isPlaying, active, lite ? LITE_STEP_MS : LIVE_STEP_MS);

  // The goal moment: once a day, when the goal is reached while Home is open.
  const [goalMoment, setGoalMoment] = useState(0);
  const goalMet = goalSeconds > 0 && data.todaySeconds + live >= goalSeconds;
  const wasMet = useRef<boolean | null>(null);
  useEffect(() => {
    if (!historyLoaded) {
      return;
    }
    const before = wasMet.current;
    wasMet.current = goalMet;
    const today = dayKey(Date.now());
    if (before === false && goalMet && active && goalCelebrated !== today) {
      hapticSuccess();
      markGoalCelebrated(today);
      setGoalMoment((count) => count + 1);
    }
  }, [active, goalCelebrated, goalMet, historyLoaded]);

  // A new best streak gets a success tick when it happens.
  const isNewBest = data.streak.previousBest > 0 && data.streak.current > data.streak.previousBest;
  const wasNewBest = useRef<boolean | null>(null);
  useEffect(() => {
    if (!historyLoaded) {
      return;
    }
    if (wasNewBest.current === false && isNewBest && active) {
      hapticSuccess();
    }
    wasNewBest.current = isNewBest;
  }, [active, historyLoaded, isNewBest]);

  const recap = useRecap(history, tracksById, goalSeconds, weekStart);
  // Built once per recap, not on every render (the live listening time ticks every 15 s).
  const recapShare = useMemo(
    () => (recap ? recapCard(recap, tracksById, goalSeconds) : null),
    [goalSeconds, recap, tracksById],
  );

  // The skeleton only comes when loading is still going a moment after Home shows.
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    if (historyLoaded || !revealed) {
      return;
    }
    const timer = setTimeout(() => setIsSlow(true), SKELETON_DELAY_MS);
    return () => clearTimeout(timer);
  }, [historyLoaded, revealed]);

  const hiddenFolderCount = folders.filter((folder) => blockedFolderIds.includes(folder.id)).length;
  // The mini player has no room for errors, so Home says them under the greeting.
  // The live flag: the words go the moment history is read; the board follows with its numbers.
  const notice = playbackError || (!liveLoaded ? 'Loading your listening...' : historyError);
  const noticeIsError = Boolean(playbackError) || (liveLoaded && Boolean(historyError));
  const openProfile = useCallback(() => setIsProfileOpen(true), []);
  // Stable, so the memoized cards only redraw when their own numbers change.
  const openCustomize = useCallback(() => setIsCustomizing(true), []);
  const openRecap = useCallback(() => {
    if (recap) {
      markRecapSeen(recap.key);
      setIsRecapOpen(true);
    }
  }, [recap]);
  const onFoldRecap = useCallback((folded: boolean) => recap && openRecapCard(folded ? null : recap.key), [recap]);
  const helloText = greetingText(name);
  // Only built while a sheet is open, so a live tick with no sheet costs nothing here.
  const detailContext = useMemo(
    () => ({
      history,
      tracks,
      tracksById,
      weekStart,
      data: boardData,
      live,
      goalMoment,
      currentTrack,
      isPlaying,
      queueSource,
      onPlayMix,
      onPlayFromList,
      onPlayTrack,
      onOpenPlayer,
      onOpenStats,
      onChangeGoal,
    }),
    [boardData, currentTrack, goalMoment, history, isPlaying, live, onChangeGoal, onOpenPlayer, onOpenStats, onPlayFromList, onPlayMix, onPlayTrack, queueSource, tracks, tracksById, weekStart],
  );

  return (
    <RevealContext.Provider value={reveal}>
      <View style={styles.mainScroll}>
        <Animated.ScrollView
          style={styles.mainScroll}
          contentContainerStyle={contentContainerStyle}
          showsVerticalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
        >
          <View style={[styles.screenBody, styles.tabBody]}>
            {/* The masthead: the mark in ink and your picture. Customize lives in your profile and at the end. */}
            <View style={styles.lnMastRow}>
              <BrandMark ink />
              <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={openProfile} style={styles.lnAvatarButton}>
                <Avatar profile={profile} size={40} />
              </Pressable>
            </View>
            <Hello name={name} notice={notice} isError={noticeIsError} />
            <HistoryPausedNote />

            {historyLoaded ? (
              <>
                <PulseBoard
                  board={board}
                  data={boardData}
                  tracksById={tracksById}
                  currentTrack={currentTrack}
                  isPlaying={isPlaying}
                  active={active}
                  live={live}
                  goalMoment={goalMoment}
                  queueSource={queueSource}
                  onPlayTrack={onPlayTrack}
                  onOpenPlayer={onOpenPlayer}
                  onOpenDetail={setDetail}
                  onCustomize={openCustomize}
                  recap={recap}
                  recapNew={recap !== null && recap.key !== recapSeen}
                  recapFolded={recap !== null && recap.key !== recapOpen}
                  onOpenRecap={openRecap}
                  onFoldRecap={onFoldRecap}
                />
                <Animated.View layout={FOOTER_LAYOUT}>
                  <Colophon
                    trackCount={trackCount}
                    folderCount={folders.length - hiddenFolderCount}
                    hiddenFolderCount={hiddenFolderCount}
                    isLoading={isLoading}
                    onRefresh={onRefresh}
                    onCustomize={openCustomize}
                  />
                </Animated.View>
              </>
            ) : (
              isSlow && <Skeleton />
            )}
          </View>
        </Animated.ScrollView>

        <CompactBar scrollY={scrollY} first={helloText.first} second={helloText.second} profile={profile} onOpenProfile={openProfile} />

        {recap && (
          <RecapStory
            visible={isRecapOpen}
            recap={recap}
            tracksById={tracksById}
            goalSeconds={goalSeconds}
            onPlayTrack={onPlayTrack}
            onClose={() => setIsRecapOpen(false)}
            onShare={() => {
              setIsRecapOpen(false);
              setIsSharing(true);
            }}
          />
        )}
        {recapShare && (
          <ShareSheet
            visible={isSharing}
            title="Share your week"
            data={recapShare}
            onClose={() => setIsSharing(false)}
          />
        )}
        <ProfileSheet
          visible={isProfileOpen}
          onClose={() => setIsProfileOpen(false)}
          onCustomize={() => {
            setIsProfileOpen(false);
            setIsCustomizing(true);
          }}
        />
        <CustomizeSheet visible={isCustomizing} onClose={() => setIsCustomizing(false)} />
        <DetailSheet
          request={detail}
          onClose={() => setDetail(null)}
          ctx={detailContext}
        />
      </View>
    </RevealContext.Provider>
  );
});

/**
 * Seconds heard of the song playing now that are not in the history yet, so
 * the goal, today's bar and This week move while you listen. Read every 15 s
 * while a song plays and Home is on screen, and once whenever anything changes.
 */
function useLiveSeconds(history: ListeningEvent[], currentTrack: MusicTrack | null, isPlaying: boolean, active: boolean, step: number): number {
  const [live, setLive] = useState(0);
  useEffect(() => {
    const read = () => {
      const latest = history[0];
      // The current listen is the newest event; what it already saved is counted by the stats.
      if (!currentTrack || !latest || latest.trackId !== currentTrack.id || dayKey(latest.playedAt) !== dayKey(Date.now())) {
        setLive(0);
        return;
      }
      setLive(Math.max(0, Math.floor(getPlaybackController().getListenSeconds() - (latest.listenedSeconds ?? 0))));
    };
    const first = setTimeout(read, 0);
    const timer = isPlaying && active ? setInterval(read, step) : undefined;
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [active, currentTrack, history, isPlaying, step]);
  return live;
}

/** "Good evening," / "Wahid" as the two lines of the title, or one line without a name. */
function greetingText(name: string, hour = new Date().getHours()) {
  const hello = greetingParts(hour);
  return name
    ? { first: `${hello.before},`, second: `${name}${hello.after}`, full: `${hello.before}, ${name}${hello.after}` }
    : { first: `${hello.before}${hello.after}`, second: '', full: `${hello.before}${hello.after}` };
}

/** The greeting stops growing with the phone's text size here, so "Good afternoon," keeps to one line. */
const GREET_SCALE = 1.15;

/**
 * The masthead's words: the date as a quiet overline (the status bar already
 * shows the time), then the greeting in two weights of one face, the name in
 * the accent. The size fits the screen: "Good afternoon," at the largest text
 * size still clears both 24 dp margins. On launch the lines rise in one after
 * another; when the time of day changes on screen the words roll and the name
 * stays put. One timer an hour. A notice (an error, loading) sits under it.
 */
const Hello = memo(function Hello({ name, notice, isError }: { name: string; notice: string; isError: boolean }) {
  const styles = useAppStyles();
  const { width } = useWindowDimensions();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // The next local hour: the greeting and the date only change on the hour.
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1).getTime();
    const timer = setTimeout(() => setNow(new Date()), next - Date.now() + 500);
    return () => clearTimeout(timer);
  }, [now]);
  const hello = greetingText(name, now.getHours());
  const after = greetingParts(now.getHours()).after;
  // "Good afternoon," is about 6.7 em wide in this face; at the largest text size it must still fit the page.
  const size = Math.min(Number(styles.lnGreet.fontSize), Math.floor((width - 2 * Number(styles.content.paddingHorizontal)) / (6.7 * GREET_SCALE)));
  const fit = { fontSize: size, lineHeight: Math.round(size * 1.1) };
  return (
    <RevealView order={0} frame={false}>
      <RiseIn delay={150} style={styles.lnOverline}>
        <Text style={styles.lnOverlineText}>{`${DAYS[now.getDay()]} ${now.getDate()} ${MONTHS[now.getMonth()]}`}</Text>
      </RiseIn>
      <View accessible accessibilityRole="header" accessibilityLabel={hello.full} style={{ marginTop: 8 }}>
        <RiseIn delay={230}>
          <RollingLine text={hello.first} maxScale={GREET_SCALE} style={[styles.lnGreet, fit, !hello.second && styles.lnGreetOne]} />
        </RiseIn>
        {hello.second ? (
          <RiseIn delay={320}>
            <Text numberOfLines={2} maxFontSizeMultiplier={GREET_SCALE} style={[styles.lnGreet, fit]}>
              <Text style={styles.lnGreetName}>{name}</Text>
              {after}
            </Text>
          </RiseIn>
        ) : null}
      </View>
      {notice ? (
        <View style={styles.lnMastNote} accessibilityRole={isError ? 'alert' : undefined}>
          {isError && <Ionicons accessible={false} name="alert-circle-outline" size={18} color={String(styles.lnNoticeError.color)} />}
          <Text style={[styles.lnNotice, isError && styles.lnNoticeError]}>{notice}</Text>
        </View>
      ) : null}
    </RevealView>
  );
});

/**
 * The bar the large title folds into once it scrolls away: the Muse bars,
 * "Good evening, Wahid" and your picture. Follows the scroll on the UI thread.
 */
const CompactBar = memo(function CompactBar({
  scrollY,
  first,
  second,
  profile,
  onOpenProfile,
}: {
  scrollY: SharedValue<number>;
  first: string;
  second: string;
  profile: ReturnType<typeof useProfile>;
  onOpenProfile: () => void;
}) {
  const styles = useAppStyles();
  const insets = useSafeAreaInsets();
  const barStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, (scrollY.get() - COLLAPSE_FROM) / COLLAPSE_OVER)),
  }));
  const titleStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - Math.min(1, Math.max(0, (scrollY.get() - COLLAPSE_FROM) / COLLAPSE_OVER))) * 8 }],
  }));
  return (
    <Animated.View
      pointerEvents="box-none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.pulseCompact, { paddingTop: insets.top, height: insets.top + 56 }, barStyle]}
    >
      <BrandMark size={14} withName={false} ink />
      <Animated.Text numberOfLines={1} style={[styles.pulseCompactTitle, titleStyle]}>
        {second ? (
          <>
            {first} <Text style={styles.lnAcc}>{second}</Text>
          </>
        ) : (
          first
        )}
      </Animated.Text>
      <Pressable onPress={onOpenProfile} hitSlop={6}>
        <Avatar profile={profile} size={34} />
      </Pressable>
    </Animated.View>
  );
});

/** The colophon: Customize Home, the library line with Scan, the copyright. */
function Colophon({
  trackCount,
  folderCount,
  hiddenFolderCount,
  isLoading,
  onRefresh,
  onCustomize,
}: {
  trackCount: number;
  folderCount: number;
  hiddenFolderCount: number;
  isLoading: boolean;
  onRefresh: () => void;
  onCustomize: () => void;
}) {
  const styles = useAppStyles();
  return (
    <View style={styles.lnSection}>
      <View style={styles.lnSectionRule} />
      <View style={styles.lnColophon}>
        <Pressable
          accessibilityRole="button"
          onPress={onCustomize}
          style={({ pressed }) => [styles.lnButtonLine, { alignSelf: 'center' }, pressed && { opacity: 0.7 }]}
        >
          <Ionicons accessible={false} name="options-outline" size={18} color={String(styles.lnButtonLineText.color)} />
          <Text style={styles.lnButtonLineText}>Customize Home</Text>
        </Pressable>
        <View style={styles.lnColophonLine}>
          <Text style={[styles.lnMeta, { textAlign: 'center' }]}>
            {trackCount} {trackCount === 1 ? 'song' : 'songs'} · {folderCount} {folderCount === 1 ? 'folder' : 'folders'}
            {hiddenFolderCount > 0 ? ` · ${hiddenFolderCount} hidden` : ''} ·
          </Text>
          {/* Its own button, so it is big enough to tap and screen readers can reach it. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isLoading ? 'Scanning for new music' : 'Scan for new music'}
            accessibilityState={{ busy: isLoading, disabled: isLoading }}
            disabled={isLoading}
            onPress={onRefresh}
            style={styles.lnScan}
          >
            <Text style={[styles.lnMeta, styles.lnAccStrong]}>{isLoading ? 'Scanning...' : 'Scan'}</Text>
          </Pressable>
        </View>
        <Text style={styles.lnMicro}>© {new Date().getFullYear()} Muse</Text>
      </View>
    </View>
  );
}

/**
 * The page's shapes while a slow load runs: the recap, mixes, the shelf and
 * the first cards. One soft breathing fade for the whole thing (no shimmer),
 * still under Reduce Motion and in the lighter Home, and gone the moment the data is in.
 */
function Skeleton() {
  const styles = useAppStyles();
  const { width } = useWindowDimensions();
  const lite = useLite();
  const breath = useSharedValue(1);
  useEffect(() => {
    if (!lite) {
      breath.set(withRepeat(withTiming(0.5, { duration: 1100 }), -1, true, undefined, ReduceMotion.System));
    }
  }, [breath, lite]);
  const breathe = useAnimatedStyle(() => ({ opacity: breath.get() }));
  const mix = Math.floor((width - 2 * Number(styles.content.paddingHorizontal) - 2 * Number(styles.lnMixGrid.columnGap)) / 3);
  const head = (size: number) => <View style={[styles.pulseSkel, { width: size, height: 20, borderRadius: 8 }]} />;
  return (
    <Animated.View exiting={FadeOut.duration(180)} accessible accessibilityLabel="Loading your listening" accessibilityState={{ busy: true }} style={breathe}>
      <View style={styles.lnBlock}>
        <View style={styles.lnBlockHead}>{head(140)}</View>
        <View style={styles.lnMixGrid}>
          {Array.from({ length: 6 }, (_, index) => (
            <View key={index} style={[styles.pulseSkel, { width: mix, height: mix, borderRadius: 10 }]} />
          ))}
        </View>
      </View>
      <View style={styles.lnBlock}>
        <View style={styles.lnBlockHead}>{head(120)}</View>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {Array.from({ length: 3 }, (_, index) => (
            <View key={index} style={[styles.pulseSkel, { width: 116, height: 116, borderRadius: 8 }]} />
          ))}
        </View>
      </View>
      <View style={styles.lnSection}>
        <View style={styles.lnSectionHead}>{head(160)}</View>
        <View style={[styles.pulseSkelCard, { height: 246, borderRadius: 24 }]} />
      </View>
    </Animated.View>
  );
}

export function SectionHeading({ title, hint }: { title: string; hint?: string }) {
  const styles = useAppStyles();
  return (
    <View style={styles.homeHeading}>
      <Text accessibilityRole="header" style={styles.homeHeadingTitle}>
        {title}
      </Text>
      {hint ? <Text style={styles.homeHeadingHint}>{hint}</Text> : null}
    </View>
  );
}
