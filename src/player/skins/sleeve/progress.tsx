import { memo, useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { PixelRatio, StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { clamp } from '../../../motion/motion';
import { getPlaybackController } from '../../../playback/PlaybackController';
import { usePlaybackProgress } from '../../../playback/usePlayback';
import { formatTrackDuration } from '../../../utils/format';
import { useFirstLayout } from '../../../utils/useFirstLayout';
import { PLAYER_SEEK, useRememberedSize } from '../../../utils/useRememberedSize';
import { progressRatio } from '../../progress';
import { VolumeTouch, WithVolume, type VolumeControl, type VolumeTone } from '../../volumeControl';
import { withAlpha } from './edition';
import { TYPE } from './fonts';

const MAX_DRIFT_SECONDS = 0.35;

/**
 * Song position, 0-1, for the UI thread. The same glide as the app's own
 * progress (player/progress.tsx, not exported): reports come once a second,
 * and between them the line glides linearly on the UI thread with no JS work.
 * Not `live` (hidden): it steps once a report instead.
 */
function useSongRatio(fallbackDuration: number, live: boolean, isScrubbing?: SharedValue<boolean>) {
  // Starts where the song is: set later from JS, a line mounted mid-song would show 0 until JS is free.
  const ratio = useSharedValue(progressRatio(fallbackDuration));
  const glide = useRef<number | null>(null);
  const syncRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const controller = getPlaybackController();
    const sync = () => {
      if (isScrubbing?.get()) {
        return;
      }
      const { currentTime, duration: reported } = controller.getProgress();
      const duration = reported > 0 ? reported : fallbackDuration;
      if (duration <= 0) {
        glide.current = null;
        cancelAnimation(ratio);
        ratio.set(0);
        return;
      }
      const actual = clamp(currentTime / duration, 0, 1);
      if (!live || !controller.getSnapshot().isPlaying) {
        glide.current = null;
        cancelAnimation(ratio);
        ratio.set(actual);
        return;
      }
      const speed = controller.getPlaybackSpeed();
      const key = duration / speed;
      if (glide.current === key && Math.abs(ratio.get() - actual) * duration < MAX_DRIFT_SECONDS) {
        return;
      }
      glide.current = key;
      ratio.set(actual);
      ratio.set(
        withTiming(1, {
          duration: Math.max(0, ((duration - currentTime) * 1000) / speed),
          easing: Easing.linear,
          // Progress reports state: it keeps moving with reduced motion on.
          reduceMotion: ReduceMotion.Never,
        }),
      );
    };
    syncRef.current = sync;
    sync();
    const offProgress = controller.subscribeProgress(sync);
    const offState = controller.subscribe(sync);
    return () => {
      offProgress();
      offState();
      cancelAnimation(ratio);
    };
  }, [fallbackDuration, isScrubbing, live, ratio]);
  const resync = useCallback(() => {
    glide.current = null;
    syncRef.current?.();
  }, []);
  return { ratio, resync };
}

/** How far a full-width fill sits left of its place, kept to whole pixels so a frame is only drawn when the line really moves. */
function usePixelOffset(ratio: SharedValue<number>, width: SharedValue<number>) {
  const scale = PixelRatio.get();
  return useDerivedValue(() => Math.round((ratio.get() - 1) * width.get() * scale) / scale);
}

function useFillStyle(ratio: SharedValue<number>, width: SharedValue<number>) {
  const offset = usePixelOffset(ratio, width);
  return useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));
}

/**
 * A thin progress line in the ink (the spine's and the Lyrics / Up Next top
 * row's). Dimmed while paused. Screen readers hear the position.
 */
export const InkLine = memo(function InkLine({
  fallbackDuration,
  live,
  isPlaying,
  color,
  style,
}: {
  fallbackDuration: number;
  live: boolean;
  isPlaying: boolean;
  color: string;
  style: StyleProp<ViewStyle>;
}) {
  const { ratio } = useSongRatio(fallbackDuration, live);
  const { value: width, onSize: onWidth } = useRememberedSize('sleeve-ink-line');
  const fillStyle = useFillStyle(ratio, width);
  const { currentTime, duration } = usePlaybackProgress(live);
  const length = duration > 0 ? duration : fallbackDuration;
  const elapsed = Math.min(currentTime, length);
  return (
    <View
      accessible
      accessibilityLabel={
        length > 0 ? `${formatTrackDuration(elapsed)} played, ${formatTrackDuration(length - elapsed)} left` : 'Song position'
      }
      onLayout={(event: LayoutChangeEvent) => onWidth(event.nativeEvent.layout.width)}
      style={[styles.line, { backgroundColor: withAlpha(color, 0.18) }, style]}
    >
      <Animated.View style={[styles.fill, { backgroundColor: color, opacity: isPlaying ? 1 : 0.38 }, fillStyle]} />
    </View>
  );
});

/**
 * The seek ruler: a hairline with a tick every minute, a heavier played part
 * and a slim upright knob. Tap or drag; the song seeks once, on release.
 * Elapsed time and the song's length sit under it.
 */
export const Ruler = memo(function Ruler({
  fallbackDuration,
  onSeek,
  live,
  ink,
}: {
  fallbackDuration: number;
  onSeek: (ratio: number) => void;
  live: boolean;
  ink: string;
}) {
  const controller = getPlaybackController();
  const isScrubbing = useSharedValue(false);
  const { ratio, resync } = useSongRatio(fallbackDuration, live, isScrubbing);
  const { size: layoutWidth, value: width, onSize: onWidth } = useRememberedSize('sleeve-ruler', PLAYER_SEEK);
  const durationValue = useSharedValue(fallbackDuration);
  const shownSecond = useSharedValue(-1);
  const [scrubSeconds, setScrubSeconds] = useState<number | null>(null);
  const offset = usePixelOffset(ratio, width);
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));
  const knobStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() + width.get() - KNOB / 2 }] }));
  // Its own style, so the per-frame glide above never restarts this.
  const gripStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: withTiming(isScrubbing.get() ? 1.3 : 1, { duration: 150 }) }] }));

  useEffect(() => {
    const sync = () => {
      const { duration } = controller.getProgress();
      durationValue.set(duration > 0 ? duration : fallbackDuration);
    };
    sync();
    return controller.subscribeProgress(sync);
  }, [controller, durationValue, fallbackDuration]);

  const reportScrub = (value: number) => {
    'worklet';
    const second = Math.floor(value * durationValue.get());
    if (second !== shownSecond.get()) {
      shownSecond.set(second);
      scheduleOnRN(setScrubSeconds, second);
    }
  };
  const commitSeek = useCallback(
    (value: number) => {
      isScrubbing.set(false);
      shownSecond.set(-1);
      setScrubSeconds(null);
      onSeek(value);
      resync();
    },
    [isScrubbing, onSeek, resync, shownSecond],
  );
  const cancelScrub = useCallback(() => {
    isScrubbing.set(false);
    shownSecond.set(-1);
    setScrubSeconds(null);
    resync();
  }, [isScrubbing, resync, shownSecond]);
  const pan = usePanGesture({
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],
    onActivate: (event) => {
      'worklet';
      if (width.get() <= 0) {
        return;
      }
      isScrubbing.set(true);
      cancelAnimation(ratio);
      ratio.set(clamp(event.x / width.get(), 0, 1));
      reportScrub(ratio.get());
    },
    onUpdate: (event) => {
      'worklet';
      if (isScrubbing.get()) {
        ratio.set(clamp(event.x / width.get(), 0, 1));
        reportScrub(ratio.get());
      }
    },
    onDeactivate: (event) => {
      'worklet';
      if (!isScrubbing.get()) {
        return;
      }
      if (event.canceled) {
        scheduleOnRN(cancelScrub);
      } else {
        scheduleOnRN(commitSeek, ratio.get());
      }
    },
  });
  const tap = useTapGesture({
    onDeactivate: (event) => {
      'worklet';
      if (event.canceled || width.get() <= 0) {
        return;
      }
      const value = clamp(event.x / width.get(), 0, 1);
      isScrubbing.set(true);
      cancelAnimation(ratio);
      ratio.set(value);
      scheduleOnRN(commitSeek, value);
    },
  });
  const gesture = useCompetingGestures(pan, tap);

  // A tick each minute; every five on long songs, none on very long ones.
  const length = fallbackDuration;
  const step = length / 60 > 24 ? 300 : 60;
  const ticks: number[] = [];
  if (layoutWidth > 0 && length > 0 && length / step <= 24) {
    for (let second = step; second < length; second += step) {
      ticks.push(Math.round((second / length) * layoutWidth));
    }
  }
  const faint = withAlpha(ink, 0.3);
  return (
    <>
      <SeekArea
        gesture={gesture}
        fallbackDuration={fallbackDuration}
        onSeek={onSeek}
        live={live}
        onWidth={onWidth}
      >
        <View style={[styles.rule, { backgroundColor: faint }]} />
        {ticks.map((x) => (
          <View key={x} style={[styles.tick, { left: x, backgroundColor: withAlpha(ink, 0.4) }]} />
        ))}
        <View style={styles.played}>
          <Animated.View style={[styles.fill, { backgroundColor: ink }, fillStyle]} />
        </View>
        <Animated.View style={[styles.knob, knobStyle]}>
          <Animated.View style={[styles.grip, { backgroundColor: ink }, gripStyle]} />
        </Animated.View>
      </SeekArea>
      <Times fallbackDuration={fallbackDuration} scrubSeconds={scrubSeconds} live={live} ink={ink} />
    </>
  );
});

/** The touch area; re-renders each second for screen readers while the drawing (children) stays the same element. */
function SeekArea({
  gesture,
  fallbackDuration,
  onSeek,
  onWidth,
  live,
  children,
}: {
  gesture: ReturnType<typeof useCompetingGestures>;
  fallbackDuration: number;
  onSeek: (ratio: number) => void;
  onWidth: (width: number) => void;
  live: boolean;
  children: ReactNode;
}) {
  const progress = usePlaybackProgress(live);
  const duration = progress.duration > 0 ? progress.duration : fallbackDuration;
  const seekBy = (seconds: number) => {
    if (duration > 0) {
      onSeek(clamp((progress.currentTime + seconds) / duration, 0, 1));
    }
  };
  // Its width before the first paint: the ruler draws its ticks from it.
  const area = useRef<ComponentRef<typeof View>>(null);
  useFirstLayout(area, (width) => onWidth(width));
  return (
    <GestureDetector gesture={gesture}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Song position"
        accessibilityValue={{
          min: 0,
          max: Math.floor(duration),
          now: Math.floor(progress.currentTime),
          text: `${formatTrackDuration(progress.currentTime)} of ${formatTrackDuration(duration)}`,
        }}
        accessibilityActions={[
          { name: 'increment', label: 'Forward 10 seconds' },
          { name: 'decrement', label: 'Back 10 seconds' },
        ]}
        onAccessibilityAction={(event) => seekBy(event.nativeEvent.actionName === 'increment' ? 10 : -10)}
        ref={area}
        onLayout={(event: LayoutChangeEvent) => onWidth(event.nativeEvent.layout.width)}
        style={styles.seek}
      >
        {children}
      </View>
    </GestureDetector>
  );
}

function Times({ fallbackDuration, scrubSeconds, live, ink }: { fallbackDuration: number; scrubSeconds: number | null; live: boolean; ink: string }) {
  const { currentTime, duration } = usePlaybackProgress(live);
  const length = duration > 0 ? duration : fallbackDuration;
  const style = [styles.time, { color: withAlpha(ink, 0.72) }];
  return (
    <View style={styles.times} importantForAccessibility="no-hide-descendants">
      <Text style={[style, scrubSeconds !== null && { color: ink }]}>{formatTrackDuration(scrubSeconds ?? currentTime)}</Text>
      <Text style={style}>{formatTrackDuration(length)}</Text>
    </View>
  );
}

/** Every 10%, with the ends and the middle drawn longer. */
const VOLUME_TICKS = Array.from({ length: 11 }, (_, index) => index % 5 === 0);
const MARK = 11;

/**
 * Volume as a printed rule, the seek ruler's sibling: a hairline with a tick every 10%, the ink drawn up to a
 * square marker (the play key's shape), and "VOL 62" in the stamp type. Grows a little under a finger.
 */
export const SleeveVolume = memo(function SleeveVolume({ active, ink, still }: { active: boolean; ink: string; still?: number }) {
  return (
    <WithVolume active={active} still={still}>
      {(control) => <SleeveRule control={control} ink={ink} />}
    </WithVolume>
  );
});

/** Bar (and Line's number) in the sleeve's print: the ink on its board. */
export const sleeveVolumeTone = (ink: string, board: string): VolumeTone => ({ fill: ink, track: withAlpha(ink, 0.18), muted: withAlpha(ink, 0.72), onFill: board });

function SleeveRule({ control, ink }: { control: VolumeControl; ink: string }) {
  const { volume, held, width, percent } = control;
  const inkStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (volume.get() - 1) * width.get() }] }));
  const markStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: volume.get() * width.get() - MARK / 2 }, { scale: 1 + 0.35 * held.get() }],
  }));
  const faint = withAlpha(ink, 0.4);
  return (
    <View style={styles.volume}>
      <Text style={[styles.volumeKey, { color: ink }]}>VOL</Text>
      <VolumeTouch control={control} style={styles.volumeRule}>
        <View style={[styles.volumeHairline, { backgroundColor: withAlpha(ink, 0.55) }]} />
        <View style={styles.volumeTicks}>
          {VOLUME_TICKS.map((long, index) => (
            <View key={index} style={[styles.volumeTick, long && styles.volumeTickLong, { backgroundColor: faint }]} />
          ))}
        </View>
        <View style={styles.volumeInk}>
          <Animated.View style={[styles.fill, { backgroundColor: ink }, inkStyle]} />
        </View>
        <Animated.View pointerEvents="none" style={[styles.volumeMark, { backgroundColor: ink }, markStyle]} />
      </VolumeTouch>
      <Text style={[styles.volumeValue, { color: ink }]}>{percent}</Text>
    </View>
  );
}

const KNOB = 3;

const styles = StyleSheet.create({
  line: {
    height: 2,
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '100%',
  },
  seek: {
    height: 30,
    marginTop: 16,
  },
  rule: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 14,
    height: 1,
  },
  tick: {
    position: 'absolute',
    top: 18,
    width: 1,
    height: 5,
  },
  played: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 13,
    height: 3,
    overflow: 'hidden',
  },
  knob: {
    position: 'absolute',
    left: 0,
    top: 5,
    width: KNOB,
    height: 20,
  },
  grip: {
    flex: 1,
    borderRadius: 2,
  },
  times: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 1,
  },
  time: {
    fontFamily: TYPE.sans,
    fontSize: 12.5,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  // 40 tall with its margin: the room FullPlayer keeps for it.
  volume: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 24,
    marginTop: 16,
  },
  volumeKey: {
    fontFamily: TYPE.stamp,
    fontSize: 11,
    letterSpacing: 1.4,
  },
  volumeRule: {
    flex: 1,
    height: 24,
  },
  volumeHairline: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 10,
    height: 1,
  },
  volumeTicks: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 13,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  volumeTick: {
    width: 1,
    height: 4,
  },
  volumeTickLong: {
    height: 7,
  },
  volumeInk: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 9,
    height: 3,
    overflow: 'hidden',
  },
  volumeMark: {
    position: 'absolute',
    left: 0,
    top: 5,
    width: MARK,
    height: MARK,
    borderRadius: 2.5,
  },
  volumeValue: {
    fontFamily: TYPE.stamp,
    fontSize: 15,
    minWidth: 30,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
});
