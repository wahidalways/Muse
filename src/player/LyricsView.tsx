import { memo, useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Pressable } from '../components/Pressable';
import { getPlaybackController } from '../playback/PlaybackController';
import { activeLyricsLine, type Lyrics } from '../library/lyrics';
import { useAppStyles } from '../theme/styles';
import { hapticSelection } from '../utils/haptics';
import { formatTrackDuration } from '../utils/format';
import { usePaneLook } from './skins/PaneLook';

/** After you scroll the lyrics yourself, they stop following the song for this long. */
const HANDS_OFF_MS = 2500;

/**
 * Lyrics in the full player, in place of the cover. Time-stamped lyrics
 * follow the song: the line playing is bright and kept near the top third,
 * and tapping a line plays from there. Plain lyrics are shown as text.
 */
function LyricsViewBase({
  lyrics,
  onSeekTo,
}: {
  /** Null: the song's file has none. */
  lyrics: Lyrics | null;
  onSeekTo: (seconds: number) => void;
}) {
  const styles = useAppStyles();
  const look = usePaneLook();
  if (!lyrics) {
    return (
      <View style={styles.playerPaneEmpty}>
        <Text style={[styles.playerPaneEmptyTitle, look.emptyTitle]}>No lyrics in this file</Text>
        <Text style={[styles.playerPaneEmptyText, look.emptyText]}>Lyrics saved in a song’s tags show up here.</Text>
      </View>
    );
  }
  if (!lyrics.synced) {
    return (
      <ScrollView contentContainerStyle={styles.playerLyricsContent} showsVerticalScrollIndicator={false}>
        <Text selectable style={[styles.playerLyricsPlain, look.lyricPlain]}>
          {lyrics.lines.map((line) => line.text).join('\n')}
        </Text>
      </ScrollView>
    );
  }
  return <SyncedLines lyrics={lyrics} onSeekTo={onSeekTo} />;
}

function SyncedLines({ lyrics, onSeekTo }: { lyrics: Lyrics; onSeekTo: (seconds: number) => void }) {
  const styles = useAppStyles();
  const look = usePaneLook();
  const controller = getPlaybackController();
  // Reports come once a second, so a timer moves to the next line on time.
  const [active, setActive] = useState(() => activeLyricsLine(lyrics.lines, controller.getEstimatedTime()));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      clearTimeout(timer);
      const seconds = controller.getEstimatedTime();
      const index = activeLyricsLine(lyrics.lines, seconds);
      setActive(index);
      const next = lyrics.lines[index + 1]?.time;
      if (next != null && controller.getSnapshot().isPlaying) {
        timer = setTimeout(update, ((next - seconds) * 1000) / controller.getPlaybackSpeed() + 20);
      }
    };
    update();
    const unsubscribeProgress = controller.subscribeProgress(update);
    const unsubscribeState = controller.subscribe(update);
    return () => {
      clearTimeout(timer);
      unsubscribeProgress();
      unsubscribeState();
    };
  }, [controller, lyrics]);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const lineTops = useRef<number[]>([]);
  const viewHeight = useRef(0);
  const handsOffUntil = useRef(0);
  const placeLine = useCallback((index: number, top: number) => {
    lineTops.current[index] = top;
  }, []);
  const playFromLine = useCallback(
    (time: number | null) => {
      if (time !== null) {
        hapticSelection();
        handsOffUntil.current = 0;
        onSeekTo(time);
      }
    },
    [onSeekTo],
  );

  useEffect(() => {
    const top = lineTops.current[active];
    if (top !== undefined && Date.now() > handsOffUntil.current) {
      scrollRef.current?.scrollTo({ y: Math.max(0, top - viewHeight.current * 0.3), animated: true });
    }
  }, [active]);

  return (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={styles.playerLyricsContent}
      showsVerticalScrollIndicator={false}
      onLayout={(event) => {
        viewHeight.current = event.nativeEvent.layout.height;
      }}
      onScrollBeginDrag={() => {
        handsOffUntil.current = Date.now() + HANDS_OFF_MS;
      }}
      onScrollEndDrag={() => {
        handsOffUntil.current = Date.now() + HANDS_OFF_MS;
      }}
    >
      {lyrics.lines.map((line, index) => (
        <LyricLine
          key={`${index}:${line.time}`}
          index={index}
          text={line.text}
          time={line.time}
          active={index === active}
          onPlace={placeLine}
          onPlay={playFromLine}
        />
      ))}
      <Text style={[styles.playerLyricsNote, look.lyricNote]}>From the song file. Tap a line to play from there.</Text>
    </ScrollView>
  );
}

/** One line. Only the line that lights up and the one that dims re-render when the song moves on. */
const LyricLine = memo(function LyricLine({
  index,
  text,
  time,
  active,
  onPlace,
  onPlay,
}: {
  index: number;
  text: string;
  time: number | null;
  active: boolean;
  onPlace: (index: number, top: number) => void;
  onPlay: (time: number | null) => void;
}) {
  const styles = useAppStyles();
  // A designed skin's look (see skins/PaneLook): its own type, a pill behind the line playing, times in a margin.
  const look = usePaneLook();
  const line = (
    <Text style={[styles.playerLyricsLine, look.lyricLine, active && styles.playerLyricsLineActive, active && look.lyricActive]}>
      {text || '♪'}
    </Text>
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text || 'Instrumental'}
      accessibilityHint="Plays from this line"
      accessibilityState={{ selected: active }}
      onLayout={(event) => onPlace(index, event.nativeEvent.layout.y)}
      onPress={() => onPlay(time)}
      style={[look.lyricTimes && LINE_WITH_TIME, active && look.lyricActiveRow]}
    >
      {look.lyricTimes ? (
        <>
          <Text style={[LINE_TIME, look.lyricTime, active && look.lyricTimeActive]}>{time === null ? '' : formatTrackDuration(time)}</Text>
          <View style={LINE_TEXT}>{line}</View>
        </>
      ) : (
        line
      )}
    </Pressable>
  );
});

const LINE_WITH_TIME = { flexDirection: 'row', alignItems: 'baseline', gap: 12 } as const;
const LINE_TIME = { width: 40, fontVariant: ['tabular-nums'] } as const;
const LINE_TEXT = { flex: 1, minWidth: 0 } as const;

// Skips the full player's renders unless the lyrics themselves change.
export const LyricsView = memo(LyricsViewBase);
