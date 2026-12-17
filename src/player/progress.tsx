import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { AppState, PixelRatio, StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Pressable } from '../components/Pressable';
import { useFirstLayout } from '../utils/useFirstLayout';
import { PLAYER_SEEK, useRememberedSize } from '../utils/useRememberedSize';
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type DerivedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { EASE_OUT, clamp } from '../motion/motion';
import { usePlayStepFrames } from '../motion/playStep';
import { getPlaybackController } from '../playback/PlaybackController';
import { usePlaybackProgress } from '../playback/usePlayback';
import { fixOn } from '../perf/round2';
import { JUMP_SECONDS, lineTime, msToNextPixel, pixelOffset } from './pixelClock';
import { RepaintBox } from '../components/RepaintBox';
import { useAppStyles } from '../theme/styles';
import { formatTrackDuration } from '../utils/format';
import { setPreference, usePreferences } from '../settings/preferences';
import { hapticSelection } from '../utils/haptics';

/** How far (in seconds) the glide may drift from the player before resyncing. */
const MAX_DRIFT_SECONDS = 0.35;
/** The shortest a correction eases onto the player's line over. */
const CATCH_UP_MS = 800;
/** A thin bar is hard to hit. This widens the touch area, not the visual. */
const HOME_SLIDER_HIT_SLOP = { top: 14, bottom: 14 };
const SCRUB_FEEDBACK = { duration: 120, easing: EASE_OUT };

/**
 * Playback position with the track's scanned length as a fallback until the
 * player reports its own. Re-renders once per status tick, so it is only used
 * for text: time labels and accessibility values.
 */
function useTrackProgress(fallbackDuration: number, live = true) {
  const { currentTime, duration } = usePlaybackProgress(live);
  return {
    currentTime,
    duration: duration > 0 ? duration : fallbackDuration,
  };
}

/** Where the song is now, 0 to 1. */
export function progressRatio(fallbackDuration: number): number {
  const { currentTime, duration: reported } = getPlaybackController().getProgress();
  const duration = reported > 0 ? reported : fallbackDuration;
  return duration > 0 ? clamp(currentTime / duration, 0, 1) : 0;
}

/**
 * Song position from 0 to 1, as a value the UI thread animates.
 *
 * The player reports its position once a second. Instead of jumping on each
 * report, the bar glides linearly towards the end of the song on the UI
 * thread, so it moves every frame with no JS or React work. Reports only
 * correct the glide when it has drifted, the song changed, or playback
 * paused or resumed. A small drift is met over a beat, the bar slowing or
 * hurrying onto the player's line: jumping to each report showed as a stutter.
 */
export function useSmoothProgress(
  fallbackDuration: number,
  isScrubbing?: SharedValue<boolean>,
  /** False while hidden (the closed player): the bar steps once a report instead of gliding every frame. */
  live = true,
): { ratio: SharedValue<number>; resync: () => void } {
  // Starts where the song is: set later from JS, a bar mounted mid-song would show 0 until JS is free.
  const ratio = useSharedValue(progressRatio(fallbackDuration));
  // The song and the length and speed the running glide was planned for; null while it isn't gliding.
  const glide = useRef<{ track: string | undefined; plan: string } | null>(null);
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
      const { isPlaying, currentTrack } = controller.getSnapshot();
      if (!live || !isPlaying) {
        glide.current = null;
        cancelAnimation(ratio);
        ratio.set(actual);
        return;
      }

      // At 1.5x the song ends in two thirds of the time, so the glide must too.
      const speed = controller.getPlaybackSpeed();
      const track = currentTrack?.id;
      const plan = `${duration}|${speed}`;
      // In seconds of the song: above 0 the bar is ahead of the player.
      const drift = (ratio.get() - actual) * duration;
      const sameSong = glide.current !== null && glide.current.track === track;
      if (sameSong && glide.current?.plan === plan && Math.abs(drift) < MAX_DRIFT_SECONDS) {
        return;
      }
      glide.current = { track, plan };
      const rest = Math.max(0, ((duration - currentTime) * 1000) / speed);
      // A progress bar reports state, so it keeps moving with reduced motion
      // on. Jumping to the end would be wrong.
      const linear = { easing: Easing.linear, reduceMotion: ReduceMotion.Never };
      if (sameSong && Math.abs(drift) < JUMP_SECONDS) {
        // A song still loading as its glide started, a report held up by a busy moment, a length the player
        // corrected: the bar meets the player's line over a beat, at least 1.5 times the drift so when ahead it
        // slows to no less than a third and never runs backwards.
        const catchUp = Math.min(rest, Math.max(CATCH_UP_MS, (1500 * Math.abs(drift)) / speed));
        const meet = clamp(actual + (catchUp * speed) / 1000 / duration, 0, 1);
        ratio.set(withSequence(withTiming(meet, { duration: catchUp, ...linear }), withTiming(1, { duration: rest - catchUp, ...linear })));
        return;
      }
      ratio.set(actual);
      ratio.set(withTiming(1, { duration: rest, ...linear }));
    };

    syncRef.current = sync;
    sync();
    const unsubscribeProgress = controller.subscribeProgress(sync);
    const unsubscribeState = controller.subscribe(sync);
    return () => {
      unsubscribeProgress();
      unsubscribeState();
      cancelAnimation(ratio);
    };
  }, [fallbackDuration, isScrubbing, live, ratio]);

  // A scrub cancels the glide, so it must restart even when nothing drifted.
  const resync = useCallback(() => {
    glide.current = null;
    syncRef.current?.();
  }, []);
  return { ratio, resync };
}

/**
 * Fill translated across a clipped track: transform only, no layout per frame.
 * The glide moves a fraction of a pixel each frame, so the offset is kept to
 * whole screen pixels: an unchanged value updates nothing, and a frame is only
 * drawn when the line really moves (a few times a second for a song, instead
 * of at the screen's full refresh rate).
 */
export function useFillStyle(ratio: SharedValue<number>, width: SharedValue<number>) {
  const scale = PixelRatio.get();
  const offset = useDerivedValue(() => Math.round((ratio.get() - 1) * width.get() * scale) / scale);
  return useAnimatedStyle(() => ({
    transform: [{ translateX: offset.get() }],
  }));
}

type MiniProgressProps = {
  fallbackDuration: number;
  isPlaying: boolean;
  live?: boolean;
  trackStyle?: StyleProp<ViewStyle>;
};

export function MiniPlayerProgress(props: MiniProgressProps) {
  // Read once a launch (src/perf/round2.ts): the test build can switch fix A off to measure it.
  return fixOn('A') ? <PixelTimerProgress {...props} /> : <SteppedProgress {...props} />;
}

/**
 * The mini player's line, moved by a JS timer that wakes only when it shifts a whole screen pixel
 * (pixelClock.ts): no per-frame work on either thread while a song plays. Paused, hidden or in the
 * background it is set once and no timer runs.
 */
function PixelTimerProgress({ fallbackDuration, isPlaying, live = true, trackStyle }: MiniProgressProps) {
  const styles = useAppStyles();
  const offset = useSharedValue(0);
  const width = useRef(0);
  const replan = useRef(() => {});
  useEffect(() => {
    const controller = getPlaybackController();
    const scale = PixelRatio.get();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // What the line last showed while moving: a report a little behind it must not pull the line back (lineTime).
    let shown: { track: string | undefined; time: number } | null = null;
    const plan = () => {
      clearTimeout(timer);
      timer = undefined;
      const { currentTime, duration: reported } = controller.getProgress();
      const duration = reported > 0 ? reported : fallbackDuration;
      const moving = live && isPlaying && controller.getSnapshot().isPlaying && AppState.currentState === 'active';
      const track = controller.getSnapshot().currentTrack?.id;
      const time = moving ? lineTime(controller.getEstimatedTime(), shown, track) : currentTime;
      shown = moving ? { track, time } : null;
      const next = pixelOffset(time, duration, width.current, scale);
      if (next !== offset.get()) {
        offset.set(next);
      }
      const wait = moving ? msToNextPixel(time, duration, controller.getPlaybackSpeed(), width.current, scale) : Infinity;
      if (Number.isFinite(wait)) {
        timer = setTimeout(plan, wait);
      }
    };
    replan.current = plan;
    plan();
    // Reports, seeks and speed changes come as progress; songs, play and pause as state.
    const unsubscribeProgress = controller.subscribeProgress(plan);
    const unsubscribeState = controller.subscribe(plan);
    const appState = AppState.addEventListener('change', plan);
    return () => {
      clearTimeout(timer);
      unsubscribeProgress();
      unsubscribeState();
      appState.remove();
      replan.current = () => {};
    };
  }, [fallbackDuration, isPlaying, live, offset]);
  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.get() }],
  }));
  return (
    <View
      style={[styles.miniPlayerTrack, trackStyle]}
      onLayout={(event: LayoutChangeEvent) => {
        width.current = event.nativeEvent.layout.width;
        replan.current();
      }}
    >
      {/* Each move repaints the track only. */}
      <RepaintBox style={StyleSheet.absoluteFill}>
        <Animated.View style={[styles.miniPlayerProgress, progressStyles.fill, fillStyle]} />
      </RepaintBox>
    </View>
  );
}

/** Before fix A: the glide on the UI thread, stepped on the shared play grid. Kept for the test build's off switch. */
function SteppedProgress({ fallbackDuration, isPlaying, live = true, trackStyle }: MiniProgressProps) {
  const styles = useAppStyles();
  const { ratio } = useSmoothProgress(fallbackDuration, undefined, live);
  const width = useSharedValue(0);
  const fillStyle = useSteppedFill(ratio, width, live && isPlaying);
  return (
    <View
      style={[styles.miniPlayerTrack, trackStyle]}
      onLayout={(event: LayoutChangeEvent) => width.set(event.nativeEvent.layout.width)}
    >
      <RepaintBox style={StyleSheet.absoluteFill}>
        <Animated.View
          style={[styles.miniPlayerProgress, progressStyles.fill, fillStyle]}
        />
      </RepaintBox>
    </View>
  );
}

/**
 * The mini player's fill: while it glides it moves only on the shared play grid (motion/playStep), on the
 * same frames as the playing bars and the record, so under the glass their redraws don't add up. A whole
 * pixel at a time, as useFillStyle. Otherwise (paused, a new song, hidden) it follows at once.
 */
function useSteppedFill(ratio: SharedValue<number>, width: SharedValue<number>, gliding: boolean) {
  const scale = PixelRatio.get();
  const offset = useSharedValue(0);
  const place = () => {
    'worklet';
    const pixel = Math.round((ratio.get() - 1) * width.get() * scale) / scale;
    if (pixel !== offset.get()) {
      offset.set(pixel);
    }
  };
  usePlayStepFrames(gliding, place);
  useAnimatedReaction(
    () => Math.round((ratio.get() - 1) * width.get() * scale) / scale,
    () => {
      if (!gliding) {
        place();
      }
    },
    [gliding],
  );
  return useAnimatedStyle(() => ({
    transform: [{ translateX: offset.get() }],
  }));
}

/**
 * Size of each slider. The full player gets a taller wave and a time bubble;
 * the Home card keeps it compact so the card stays calm.
 */
const SLIDER = {
  full: { height: 44, stroke: 4, amplitude: 3.2, wavelength: 30, handleHeight: 28, handleWidth: 4, gap: 8 },
  home: { height: 22, stroke: 3, amplitude: 2.2, wavelength: 22, handleHeight: 16, handleWidth: 3, gap: 6 },
} as const;
/** One full wave cycle. Slow enough to feel like a current, not a buzz. */
const FLOW_CYCLE_MS = 1800;
const SETTLE = { duration: 420, easing: EASE_OUT };
const TWO_PI = Math.PI * 2;
const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * A sine wave `total` long, sampled every 1 dp, starting on the line. Drawn once and slid sideways
 * to flow; rebuilt only while its height changes (growing in, settling flat).
 */
function flowPath(total: number, middle: number, amplitude: number, wavelength: number): string {
  'worklet';
  if (amplitude < 0.05) {
    return `M0 ${middle} L${total} ${middle}`;
  }
  let path = `M0 ${middle}`;
  for (let x = 1; x <= total; x += 1) {
    path += ` L${x} ${(middle + amplitude * Math.sin((x / wavelength) * TWO_PI)).toFixed(2)}`;
  }
  return path;
}

/** The position in quarter screen pixels: it reads as a glide, yet a playing song moves it some 16 times a second, not every frame. */
function useGlidePosition(ratio: SharedValue<number>, width: SharedValue<number>) {
  const step = PixelRatio.get() * 4;
  return useDerivedValue(() => Math.round(ratio.get() * width.get() * step) / step);
}

/**
 * A Material 3 style seek bar. While music plays, the played part flows as a
 * gentle wave; it settles flat when paused, while dragging, and with reduced
 * motion on. A tall handle sits in a gap in the track, a dot marks the end,
 * and dragging shows the time in a bubble over the handle.
 */
function ProgressSliderBase({
  fallbackDuration,
  onSeek,
  variant,
  animate = true,
  look = 'wave',
  tint,
  timeStyle,
}: {
  fallbackDuration: number;
  onSeek: (ratio: number) => void;
  variant: 'full' | 'home';
  /** Off while the slider is hidden, for example under the full player. */
  animate?: boolean;
  /** The flowing wave or a straight line (Settings › Player › Seek bar; Waveform is the Lens seek bar). */
  look?: 'wave' | 'straight';
  /** A designed skin's own colours; Muse's otherwise. */
  tint?: SliderTint;
  /** A designed skin's own time type (its colour comes from `tint`). */
  timeStyle?: StyleProp<TextStyle>;
}) {
  const styles = useAppStyles();
  const size = SLIDER[variant];
  const active = tint?.active ?? String(styles.sliderActive.backgroundColor);
  const inactive = tint?.inactive ?? String(styles.sliderInactive.backgroundColor);
  // Kept between renders, so a song change does not redraw the track and its dots.
  const colors = useMemo(() => ({ active, inactive }), [active, inactive]);
  const controller = getPlaybackController();

  const { size: layoutWidth, value: width, onSize: onWidth } = useRememberedSize(`slider-${variant}`, variant === 'full' ? PLAYER_SEEK : undefined);
  const isScrubbing = useSharedValue(false);
  const { ratio, resync } = useSmoothProgress(fallbackDuration, isScrubbing, animate);
  const durationValue = useSharedValue(fallbackDuration);
  const shownSecond = useSharedValue(-1);
  /** The time under the finger while dragging, or null. */
  const [scrubSeconds, setScrubSeconds] = useState<number | null>(null);

  // The bubble needs the length on the UI thread, without a re-render.
  useEffect(() => {
    const sync = () => {
      const { duration } = controller.getProgress();
      durationValue.set(duration > 0 ? duration : fallbackDuration);
    };
    sync();
    return controller.subscribeProgress(sync);
  }, [controller, durationValue, fallbackDuration]);

  // 0 to 1 as the finger holds the slider. Its own value: an animation started inside the styles below
  // would start again on every frame of the glide and push the styles to the screen each frame.
  const held = useDerivedValue((): number => withTiming(isScrubbing.get() ? 1 : 0, SCRUB_FEEDBACK));
  // Follows the glide only while shown: reading the glide in the style would push the hidden bubble every frame.
  const bubbleX = useDerivedValue(() =>
    held.get() > 0 ? clamp(ratio.get() * width.get(), 24, Math.max(24, width.get() - 24)) - 28 : 0,
  );
  const bubbleStyle = useAnimatedStyle(() => ({
    opacity: held.get(),
    transform: [
      { translateX: bubbleX.get() },
      { translateY: 6 * (1 - held.get()) },
      { scale: 0.85 + 0.15 * held.get() },
    ],
  }));

  /** Shows the time under the finger, re-rendering only when the second changes. */
  const reportScrub = (value: number) => {
    'worklet';
    const second = Math.floor(value * durationValue.get());
    if (second !== shownSecond.get()) {
      shownSecond.set(second);
      scheduleOnRN(setScrubSeconds, second);
    }
  };

  // The handle follows the finger on the UI thread. The player seeks once, on
  // release, instead of on every move.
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

  // Always on: seeking a song with no known length does nothing anyway.
  const hitSlop = variant === 'home' ? HOME_SLIDER_HIT_SLOP : undefined;
  const pan = usePanGesture({
    hitSlop,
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
    hitSlop,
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

  return (
    <View
      style={[
        styles.playerProgressWrap,
        variant === 'home' && styles.homeNowPlayingSliderWrap,
      ]}
    >
      {variant === 'full' && (
        <Animated.View pointerEvents="none" style={[styles.sliderBubble, bubbleStyle]}>
          <Text style={styles.sliderBubbleText}>{formatTrackDuration(scrubSeconds ?? 0)}</Text>
        </Animated.View>
      )}
      <SeekArea
        gesture={gesture}
        height={size.height}
        fallbackDuration={fallbackDuration}
        onSeek={onSeek}
        onWidth={onWidth}
        live={animate}
      >
        {layoutWidth > 0 &&
          (look === 'wave' ? (
            <WaveTrack size={size} ratio={ratio} width={width} layoutWidth={layoutWidth} held={held} colors={colors} isScrubbing={isScrubbing} animate={animate} />
          ) : (
            <PlainTrack size={size} ratio={ratio} width={width} layoutWidth={layoutWidth} held={held} colors={colors} />
          ))}
      </SeekArea>
      {variant === 'full' && (
        <SliderTimes fallbackDuration={fallbackDuration} scrubSeconds={scrubSeconds} live={animate} tint={tint} timeStyle={timeStyle} />
      )}
    </View>
  );
}

type SliderSize = (typeof SLIDER)[keyof typeof SLIDER];
/** A designed skin's colours for the slider: the played part and handle, the rest, and the times. */
export type SliderTint = { active: string; inactive: string; time: string };
type SliderColors = { active: string; inactive: string };

/** The handle at `at` (its middle), thinner and a little taller while held, as in Material. */
function Handle({ size, at, held, color }: { size: SliderSize; at: DerivedValue<number>; held: DerivedValue<number>; color: string }) {
  const styles = useAppStyles();
  const handleStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: at.get() - size.handleWidth / 2 }, { scaleX: 1 - 0.5 * held.get() }, { scaleY: 1 + 0.12 * held.get() }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.sliderHandle,
        { width: size.handleWidth, height: size.handleHeight, top: size.height / 2 - size.handleHeight / 2, borderRadius: size.handleWidth / 2, backgroundColor: color },
        handleStyle,
      ]}
    />
  );
}

type TrackProps = {
  size: SliderSize;
  ratio: SharedValue<number>;
  width: SharedValue<number>;
  layoutWidth: number;
  held: DerivedValue<number>;
  colors: SliderColors;
};

/**
 * The played part flows as a wave while music plays. The wave is drawn once, a wavelength longer than
 * the track, and slides a wavelength every FLOW_CYCLE_MS: the flow is a transform, so a playing song
 * redraws nothing (the old wave rebuilt and redrew its path every frame). The path is rebuilt only
 * while the wave grows in or settles flat (play, pause, a drag). It shows through a clip that ends
 * before the handle, and a dot riding the wave rounds its end.
 */
const WaveTrack = memo(function WaveTrack({ size, ratio, width, layoutWidth, held, colors, isScrubbing, animate }: TrackProps & { isScrubbing: SharedValue<boolean>; animate: boolean }) {
  const middle = size.height / 2;
  const controller = getPlaybackController();
  // Re-renders on play and pause only.
  const isPlaying = useSyncExternalStore(controller.subscribe, () => controller.getSnapshot().isPlaying);
  const reduceMotion = useReducedMotion();
  // How far the wave has slid; it repeats every wavelength, and holds where it is when the music stops.
  const flowing = isPlaying && animate && !reduceMotion;
  const flow = useSharedValue(0);
  const isFlowing = useSharedValue(flowing);
  useEffect(() => {
    isFlowing.set(flowing);
    if (flowing) {
      const from = flow.get() % size.wavelength;
      flow.set(from);
      flow.set(
        withRepeat(withTiming(from + size.wavelength, { duration: FLOW_CYCLE_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never }), -1),
      );
    } else {
      cancelAnimation(flow);
    }
    return () => cancelAnimation(flow);
  }, [flow, flowing, isFlowing, size.wavelength]);

  // Height of the wave: grows in when music flows, flattens when it stops or is dragged.
  const amplitude = useDerivedValue<number>(() =>
    withTiming(isFlowing.get() && !isScrubbing.get() ? size.amplitude : 0, SETTLE),
  );
  const total = layoutWidth + size.wavelength;
  // Reads the height only, so it is rebuilt while the height changes, never as the wave flows.
  const waveProps = useAnimatedProps(() => ({ d: flowPath(total, middle, amplitude.get(), size.wavelength) }));
  const at = useGlidePosition(ratio, width);
  // The drawn strip shows between the two tapers: a fixed clip for the start, one sliding with the song for the end.
  const clipStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.max(TAPER_IN, at.get() - size.gap - TAPER_OUT) - TAPER_IN - width.get() }],
  }));
  const waveStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: width.get() - Math.max(TAPER_IN, at.get() - size.gap - TAPER_OUT) - (flow.get() % size.wavelength) }],
  }));
  const dot = { size, at, flow, amplitude, color: colors.active };
  return (
    <>
      <StraightLine size={size} at={at} width={width} layoutWidth={layoutWidth} colors={colors} played={false} />
      <View pointerEvents="none" style={{ position: 'absolute', left: TAPER_IN, top: 0, width: Math.max(0, layoutWidth - TAPER_IN), height: size.height, overflow: 'hidden' }}>
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: layoutWidth, height: size.height, overflow: 'hidden' }, clipStyle]}>
          <Animated.View style={waveStyle}>
            <Svg width={total} height={size.height}>
              <AnimatedPath stroke={colors.active} strokeWidth={size.stroke} strokeLinejoin="round" fill="none" animatedProps={waveProps} />
            </Svg>
          </Animated.View>
        </Animated.View>
      </View>
      {taperInDots(size.stroke).map((x) => (
        <TaperDot key={`in${x}`} {...dot} offset={x} fromEnd={false} />
      ))}
      {TAPER_OUT_DOTS.map((x) => (
        <TaperDot key={`out${x}`} {...dot} offset={x} fromEnd />
      ))}
      <Handle size={size} at={at} held={held} color={colors.active} />
    </>
  );
});

/**
 * The wave's ends ease to the line, as the first wave did: it starts on the line at the track's start and
 * meets the handle level at the played end. The strip slides, so its ends can't carry the ease; these
 * round dots, 2 dp apart along the same curve, draw the two short ends instead (transform only, no redraw).
 */
const TAPER_IN = 10;
const TAPER_OUT = 14;
// The dots run 2 dp past each clip edge: a slanted stroke cut square there would otherwise show a small bite.
const SEAM = 2;
// Each dot moves every frame: 2 dp apart halves them, and dots at least 3 dp wide still overlap.
const DOT_STEP = 2;
/** Dots from `from` to `to`, DOT_STEP apart, the last one on `to`. */
const dotsBetween = (from: number, to: number) =>
  Array.from({ length: Math.ceil((to - from) / DOT_STEP) + 1 }, (_, index) => Math.min(to, from + index * DOT_STEP));
/** The first dot's round end sits at the track's start, where Straight's played line starts. */
const taperInDots = (stroke: number) => dotsBetween(stroke / 2, TAPER_IN + SEAM);
const TAPER_OUT_DOTS = dotsBetween(0, TAPER_OUT + SEAM);

/** How far from the line the wave is at `x` (0 at both ends, full height between the tapers). */
function taperedRise(x: number, end: number, amplitude: number, shift: number, wavelength: number): number {
  'worklet';
  const ease = Math.max(0, Math.min(1, x / TAPER_IN, (end - x) / TAPER_OUT));
  return amplitude * ease * Math.sin(((x + shift) / wavelength) * TWO_PI);
}

/** The wave as a still: the playing wave's curve and eased ends, drawn once (from `from`, the first round end). */
function stillWavePath(from: number, end: number, middle: number, amplitude: number, wavelength: number): string {
  if (end <= from) {
    return '';
  }
  const y = (x: number) => (middle + taperedRise(x, end, amplitude, 0, wavelength)).toFixed(2);
  let path = `M${from} ${y(from)}`;
  for (let x = Math.floor(from) + 1; x < end; x += 1) {
    path += ` L${x} ${y(x)}`;
  }
  return `${path} L${end} ${middle}`;
}

/** One dot of a tapered end: `offset` dp from the start, or back from the played end (`fromEnd`). */
const TaperDot = memo(function TaperDot({
  size,
  at,
  flow,
  amplitude,
  color,
  offset,
  fromEnd,
}: {
  size: SliderSize;
  at: DerivedValue<number>;
  flow: SharedValue<number>;
  amplitude: DerivedValue<number>;
  color: string;
  offset: number;
  fromEnd: boolean;
}) {
  const half = size.stroke / 2;
  const style = useAnimatedStyle(() => {
    const end = at.get() - size.gap;
    const x = fromEnd ? end - offset : offset;
    const rise = taperedRise(x, end, amplitude.get(), flow.get() % size.wavelength, size.wavelength);
    // From `half` on: an end dot nearer the start would poke out past it, and twitch as the song moves.
    return { opacity: end > 0 && x >= half && x <= end ? 1 : 0, transform: [{ translateX: x - half }, { translateY: rise }] };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: 0, top: size.height / 2 - half, width: size.stroke, height: size.stroke, borderRadius: half, backgroundColor: color }, style]}
    />
  );
});

/** A straight line: views moved by transform in quarter pixels, so nothing is redrawn as the song plays. */
function PlainTrack({ size, ratio, width, layoutWidth, held, colors }: TrackProps) {
  const at = useGlidePosition(ratio, width);
  return (
    <>
      <StraightLine size={size} at={at} width={width} layoutWidth={layoutWidth} colors={colors} />
      <Handle size={size} at={at} held={held} color={colors.active} />
    </>
  );
}

type PartProps = { size: SliderSize; at: DerivedValue<number>; width: SharedValue<number>; layoutWidth: number; colors: SliderColors };

/** Rounded bars slid along a rounded track: the ends at the handle's gap stay round. `played` false: the rest only (the wave draws the played part). */
function StraightLine({ size, at, width, layoutWidth, colors, played = true }: PartProps & { played?: boolean }) {
  const half = size.stroke / 2;
  const playedStyle = useAnimatedStyle(() => ({ transform: [{ translateX: at.get() - size.gap + half - width.get() }] }));
  const restStyle = useAnimatedStyle(() => ({ transform: [{ translateX: at.get() + size.gap - half }] }));
  // The end dot hides once the handle reaches it.
  const stopStyle = useAnimatedStyle(() => ({ opacity: at.get() < width.get() - size.gap * 2 ? 1 : 0 }));
  const bar = { position: 'absolute', left: 0, top: 0, width: layoutWidth, height: size.stroke, borderRadius: half } as const;
  return (
    <>
      <View pointerEvents="none" style={[bar, { top: size.height / 2 - half, overflow: 'hidden' }]}>
        <Animated.View style={[bar, { backgroundColor: colors.inactive }, restStyle]} />
        {played && <Animated.View style={[bar, { backgroundColor: colors.active }, playedStyle]} />}
      </View>
      <Animated.View pointerEvents="none" style={[bar, { backgroundColor: colors.active, left: layoutWidth - size.stroke, top: size.height / 2 - half, width: size.stroke }, stopStyle]} />
    </>
  );
}

/**
 * The touch area. It re-renders every second so screen readers hear the
 * position, but the drawing passed in as `children` is the same element each
 * time, so React leaves it alone.
 */
function SeekArea({
  gesture,
  height,
  fallbackDuration,
  onSeek,
  onWidth,
  live,
  children,
}: {
  gesture: ReturnType<typeof useCompetingGestures>;
  height: number;
  fallbackDuration: number;
  onSeek: (ratio: number) => void;
  onWidth: (width: number) => void;
  /** False while hidden: position ticks do not re-render it. */
  live: boolean;
  children: ReactNode;
}) {
  const { currentTime, duration } = useTrackProgress(fallbackDuration, live);
  const seekBy = (seconds: number) => {
    if (duration > 0) {
      onSeek(clamp((currentTime + seconds) / duration, 0, 1));
    }
  };
  // Its width before the first paint: the track draws nothing until it has one.
  const area = useRef<ComponentRef<typeof View>>(null);
  useFirstLayout(area, (width) => onWidth(width));
  return (
    <GestureDetector gesture={gesture}>
      <View
        accessibilityRole="adjustable"
        accessibilityLabel="Song position"
        accessibilityValue={{
          min: 0,
          max: Math.floor(duration),
          now: Math.floor(currentTime),
          text: `${formatTrackDuration(currentTime)} of ${formatTrackDuration(duration)}`,
        }}
        accessibilityActions={[
          { name: 'increment', label: 'Forward 10 seconds' },
          { name: 'decrement', label: 'Back 10 seconds' },
        ]}
        onAccessibilityAction={(event) =>
          seekBy(event.nativeEvent.actionName === 'increment' ? 10 : -10)
        }
        ref={area}
        onLayout={(event: LayoutChangeEvent) => onWidth(event.nativeEvent.layout.width)}
        style={{ height, justifyContent: 'center' }}
      >
        {children}
      </View>
    </GestureDetector>
  );
}

/** Elapsed and total time under the full player's slider. */
function SliderTimes({
  fallbackDuration,
  scrubSeconds,
  live,
  tint,
  timeStyle,
}: {
  fallbackDuration: number;
  scrubSeconds: number | null;
  /** False while hidden: position ticks do not re-render it. */
  live: boolean;
  tint?: SliderTint;
  timeStyle?: StyleProp<TextStyle>;
}) {
  const styles = useAppStyles();
  const { currentTime, duration } = useTrackProgress(fallbackDuration, live);
  const { showTimeRemaining } = usePreferences();
  const shown = scrubSeconds ?? currentTime;
  const left = Math.max(0, duration - shown);
  return (
    <View style={styles.playerTimeRow}>
      <Text style={[styles.playerTimeText, timeStyle, tint && { color: tint.time }, scrubSeconds !== null && (tint ? { color: tint.active } : styles.playerTimeTextActive)]}>
        {formatTrackDuration(shown)}
      </Text>
      {/* Tap to switch between the song's length and the time left. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          showTimeRemaining ? `${formatTrackDuration(left)} left` : `Length ${formatTrackDuration(duration)}`
        }
        accessibilityHint={showTimeRemaining ? 'Shows the song length' : 'Shows the time left'}
        hitSlop={12}
        onPress={() => {
          hapticSelection();
          setPreference('showTimeRemaining', !showTimeRemaining);
        }}
      >
        <Text style={[styles.playerTimeText, timeStyle, tint && { color: tint.time }]}>
          {showTimeRemaining ? `-${formatTrackDuration(left)}` : formatTrackDuration(duration)}
        </Text>
      </Pressable>
    </View>
  );
}

const progressStyles = StyleSheet.create({
  still: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '100%',
  },
});

// Skips the full player's renders (song details, lyrics, tint) when its own props did not change.
export const ProgressSlider = memo(ProgressSliderBase);

/**
 * The full player's seek bar as a still, for the skin picker: Wave or Straight with the handle at
 * `ratio` of `width`, and the times, in the same sizes and colours as the real one. Drawn once.
 */
export function StillSlider({
  look,
  ratio,
  width,
  times,
  tint,
  timeStyle: ownTimeStyle,
}: {
  look: 'wave' | 'straight';
  ratio: number;
  width: number;
  times: [string, string];
  tint?: SliderTint;
  timeStyle?: StyleProp<TextStyle>;
}) {
  const styles = useAppStyles();
  const size = SLIDER.full;
  const active = tint?.active ?? String(styles.sliderActive.backgroundColor);
  const inactive = tint?.inactive ?? String(styles.sliderInactive.backgroundColor);
  const middle = size.height / 2;
  const half = size.stroke / 2;
  const at = Math.round(ratio * width);
  const played = Math.max(0, at - size.gap);
  const line = { position: 'absolute', top: middle - half, height: size.stroke, borderRadius: half } as const;
  const timeStyle = [styles.playerTimeText, ownTimeStyle, tint && { color: tint.time }];
  return (
    <View pointerEvents="none" style={styles.playerProgressWrap}>
      <View style={{ width, height: size.height }}>
        {look === 'wave' ? (
          <Svg width={width} height={size.height} style={progressStyles.still}>
            <Path
              d={stillWavePath(half, played, middle, size.amplitude, size.wavelength)}
              stroke={active}
              strokeWidth={size.stroke}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        ) : (
          <View style={[line, { left: 0, width: played, backgroundColor: active }]} />
        )}
        <View style={[line, { left: at + size.gap, width: Math.max(0, width - at - size.gap), backgroundColor: inactive }]} />
        <View style={[line, { left: width - size.stroke, width: size.stroke, backgroundColor: active }]} />
        <View
          style={[
            styles.sliderHandle,
            { top: middle - size.handleHeight / 2, width: size.handleWidth, height: size.handleHeight, borderRadius: size.handleWidth / 2, backgroundColor: active },
            { transform: [{ translateX: at - size.handleWidth / 2 }] },
          ]}
        />
      </View>
      <View style={styles.playerTimeRow}>
        <Text style={timeStyle}>{times[0]}</Text>
        <Text style={timeStyle}>{times[1]}</Text>
      </View>
    </View>
  );
}
