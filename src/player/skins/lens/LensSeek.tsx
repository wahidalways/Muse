import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { PixelRatio, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { Pressable } from '../../../components/Pressable';
import { clamp } from '../../../motion/motion';
import { getPlaybackController } from '../../../playback/PlaybackController';
import { usePlaybackProgress } from '../../../playback/usePlayback';
import { setPreference, usePreferences } from '../../../settings/preferences';
import type { MusicTrack } from '../../../types';
import { formatTrackDuration } from '../../../utils/format';
import { hapticSelection } from '../../../utils/haptics';
import { useFirstLayout } from '../../../utils/useFirstLayout';
import { PLAYER_SEEK, useRememberedSize } from '../../../utils/useRememberedSize';
import { useSmoothProgress } from '../../progress';
import { WAVEFORM_BARS, useWaveform } from '../../waveform';
import { WAVE_H, wavePath, type LensColors } from './look';

/** The lens riding the wave's strip (taller than the strip, as in the mock). */
const LENS_W = 30;
const LENS_H = 54;
/** The lens magnifies the moment under it this much, the same both ways: the bars keep their shape and the loud ones run past its edge, like a loupe. */
const MAGNIFY = 1.6;
const BIG_H = WAVE_H * MAGNIFY;
const SCRUB_FEEDBACK = { duration: 220, easing: Easing.bezier(0.32, 0.72, 0, 1) };
/** Back to 0:00 on a new song (or a restart): the lens glides home instead of jumping, landing with the new cover. */
const REWIND = { duration: 300, easing: Easing.bezier(0.32, 0.72, 0, 1) };
/** A new song's waveform cross-fades with the last one's, in the cover's time. */
const SHAPE_IN = FadeIn.duration(300);
const SHAPE_OUT = FadeOut.duration(300);
/** A new waveform swells out of the hairline. */
const SWELL = { duration: 620, easing: Easing.bezier(0.22, 1, 0.36, 1) };

function Wave({ d, stroke, width, viewWidth, height, color }: { d: string; stroke: number; width: number; viewWidth: number; height: number; color: string }) {
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${viewWidth} ${WAVE_H}`} preserveAspectRatio="none">
      <Path d={d} stroke={color} strokeWidth={stroke} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

/**
 * The seek: the song's waveform (played part in ink), and the Lens, a clear
 * capsule that is the playhead and magnifies the moment you are on. Drag it
 * (or anywhere along the wave) to scrub; tap to jump. Everything moves by
 * transform on the UI thread in quarter-pixel steps: fine enough to read as a
 * glide, and a playing song still redraws only some 16 times a second.
 */
export function LensSeek({
  track,
  c,
  isOpen,
  live,
  decorate,
  onSeek,
  timeStyle,
  style,
  sizeKey,
}: {
  track: MusicTrack;
  c: LensColors;
  /** Its width is remembered under this between mounts: one per skin, as their bars differ in width. */
  sizeKey: string;
  /** Another skin's time text; Lens's own type otherwise. */
  timeStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
  isOpen: boolean;
  /** Shown: the lens glides every frame; otherwise it steps once a report. */
  live: boolean;
  /** The swell and glide home (off while hidden and with reduced motion). */
  decorate: boolean;
  onSeek: (ratio: number) => void;
}) {
  const measured = useWaveform(track, isOpen);
  // What is drawn. While shown, a new song keeps the last song's shape until its own is measured (never a
  // flat line in between); each new shape is a new layer (key), which cross-fades with the old one.
  const [shape, setShape] = useState(() => ({ bars: measured ?? null, key: 0 }));
  const nextBars = measured === undefined && decorate ? shape.bars : (measured ?? null);
  if (nextBars !== shape.bars) {
    setShape({ bars: nextBars, key: shape.key + 1 });
  }
  const bars = shape.bars;
  const { size: width, value: widthValue, onSize: onWidth } = useRememberedSize(`lens-seek-${sizeKey}`, PLAYER_SEEK);
  const isScrubbing = useSharedValue(false);
  const { ratio, resync } = useSmoothProgress(track.duration, isScrubbing, live);
  const [scrubSeconds, setScrubSeconds] = useState<number | null>(null);
  const shownSecond = useSharedValue(-1);
  const durationValue = useSharedValue(track.duration);
  useEffect(() => {
    const controller = getPlaybackController();
    const sync = () => {
      const { duration } = controller.getProgress();
      durationValue.set(duration > 0 ? duration : track.duration);
    };
    sync();
    return controller.subscribeProgress(sync);
  }, [durationValue, track.duration]);

  // A jump back to the start (a new song, Repeat one, Previous) glides home.
  const glides = useSharedValue(decorate);
  useEffect(() => glides.set(decorate), [decorate, glides]);
  const rewind = useSharedValue(0);
  useAnimatedReaction(
    () => ratio.get(),
    (now, before) => {
      if (before !== null && glides.get() && !isScrubbing.get() && now < 0.02 && before - now > 0.02) {
        rewind.set(rewind.get() + before - now);
        rewind.set(withTiming(0, REWIND));
      }
    },
  );
  // Opening the player, or back from Lyrics / Up Next: the waveform swells out of the line. Not on a song
  // change (that cross-fades), nor when it is first drawn already shown (a skin switch left a hairline).
  const swell = useSharedValue(1);
  const hasBars = bars !== null;
  const wasDecorated = useRef(decorate);
  useEffect(() => {
    if (decorate && !wasDecorated.current && hasBars) {
      swell.set(0.05);
      swell.set(withTiming(1, SWELL));
    }
    wasDecorated.current = decorate;
  }, [decorate, hasBars, swell]);

  // Quarter pixels: whole-pixel steps showed as a tick about four times a second, and the magnified bars
  // (moving 1.7 times as far) shimmered between pixels. Lens, fill and magnified bars all read this one value.
  const step = PixelRatio.get() * 4;
  const x = useDerivedValue(() => Math.round(clamp(ratio.get() + rewind.get(), 0, 1) * widthValue.get() * step) / step);
  const swellStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: swell.get() }] }));
  const playedClipStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() - widthValue.get() }] }));
  const playedStyle = useAnimatedStyle(() => ({ transform: [{ translateX: widthValue.get() - x.get() }] }));
  // Its own value: an animation started inside lensStyle would start again each time the lens moves a pixel.
  const held = useDerivedValue(() => withTiming(isScrubbing.get() ? 1 : 0, SCRUB_FEEDBACK));
  const lensStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() - LENS_W / 2 }, { scale: 1 + 0.16 * held.get() }],
  }));
  const beforeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: LENS_W / 2 - x.get() * MAGNIFY }] }));
  const afterStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -x.get() * MAGNIFY }] }));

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
  const grab = (at: number) => {
    'worklet';
    isScrubbing.set(true);
    cancelAnimation(ratio);
    cancelAnimation(rewind);
    rewind.set(0);
    ratio.set(clamp(at / widthValue.get(), 0, 1));
  };
  const pan = usePanGesture({
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],
    onActivate: (event) => {
      'worklet';
      if (widthValue.get() > 0) {
        grab(event.x);
        reportScrub(ratio.get());
      }
    },
    onUpdate: (event) => {
      'worklet';
      if (isScrubbing.get()) {
        ratio.set(clamp(event.x / widthValue.get(), 0, 1));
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
      if (!event.canceled && widthValue.get() > 0) {
        grab(event.x);
        scheduleOnRN(commitSeek, ratio.get());
      }
    },
  });
  const gesture = useCompetingGestures(pan, tap);

  // Kept between renders: the player re-renders on every song change and play/pause, the shape doesn't.
  const { d, stroke } = useMemo(() => wavePath(bars, width), [bars, width]);
  const strip = (color: string) => <Wave d={d} stroke={stroke} width={width} viewWidth={width} height={WAVE_H} color={color} />;
  const big = (color: string) => <Wave d={d} stroke={stroke} width={width * MAGNIFY} viewWidth={width} height={BIG_H} color={color} />;
  const drawing =
    width > 0 ? (
      <>
        {/* Fades only while shown, and never as it is first drawn (opening on it, or a skin switch). */}
        <Animated.View
          key={shape.key}
          entering={decorate && shape.key > 0 ? SHAPE_IN : undefined}
          exiting={decorate ? SHAPE_OUT : undefined}
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, seekStyles.clipped, swellStyle]}
        >
          {strip(c.waveOff)}
          {/* The played part: the same wave in ink, shown up to the lens by a clip that slides with it. */}
          <Animated.View style={[seekStyles.clip, playedClipStyle]}>
            <Animated.View style={playedStyle}>{strip(c.text)}</Animated.View>
          </Animated.View>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[seekStyles.lens, lensStyle]}>
          {/* The shadow on its own view: one that also clips is redrawn on the CPU as it moves. */}
          <View style={[seekStyles.lensBody, { backgroundColor: c.lens, boxShadow: c.lensShadow }]}>
            <View style={[seekStyles.lensClip, { backgroundColor: c.accentSoft }]}>
              {/* Magnified: played in the accent left of centre, the rest faint to the right. */}
              <View style={[seekStyles.half, seekStyles.halfBefore]}>
                <Animated.View style={[seekStyles.big, beforeStyle]}>{big(c.accent)}</Animated.View>
              </View>
              <View style={[seekStyles.half, seekStyles.halfAfter]}>
                <Animated.View style={[seekStyles.big, afterStyle]}>{big(c.waveOff)}</Animated.View>
              </View>
              <Shine c={c} />
            </View>
            <View style={[seekStyles.ring, { borderColor: c.lensRing }]} />
          </View>
        </Animated.View>
      </>
    ) : null;

  return (
    <SeekLive
      gesture={gesture}
      c={c}
      fallbackDuration={track.duration}
      scrubSeconds={scrubSeconds}
      live={live}
      onSeek={onSeek}
      timeStyle={timeStyle}
      style={style}
      onWidth={onWidth}
    >
      {drawing}
    </SeekLive>
  );
}

/**
 * The touch area and the times under it. It re-renders once a second (for the
 * times and screen readers), but the drawing comes in as the same `children`,
 * so React leaves it alone.
 */
function SeekLive({
  gesture,
  c,
  fallbackDuration,
  scrubSeconds,
  live,
  onSeek,
  onWidth,
  timeStyle: ownTimeStyle,
  style,
  children,
}: {
  gesture: ReturnType<typeof useCompetingGestures>;
  c: LensColors;
  fallbackDuration: number;
  scrubSeconds: number | null;
  live: boolean;
  onSeek: (ratio: number) => void;
  onWidth: (width: number) => void;
  timeStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { currentTime, duration: reported } = usePlaybackProgress(live);
  const duration = reported > 0 ? reported : fallbackDuration;
  const { showTimeRemaining } = usePreferences();
  const shown = scrubSeconds ?? currentTime;
  const left = Math.max(0, duration - shown);
  const timeStyle = ownTimeStyle ?? [seekStyles.time, { fontFamily: c.medium, color: c.muted }];
  const seekBy = (seconds: number) => {
    if (duration > 0) {
      onSeek(clamp((currentTime + seconds) / duration, 0, 1));
    }
  };
  // Its width before the first paint: the waveform draws nothing until it has one.
  const area = useRef<ComponentRef<typeof View>>(null);
  useFirstLayout(area, (width) => onWidth(width));
  return (
    <>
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
          onAccessibilityAction={(event) => seekBy(event.nativeEvent.actionName === 'increment' ? 10 : -10)}
          ref={area}
          onLayout={(event) => onWidth(event.nativeEvent.layout.width)}
          style={[seekStyles.seek, style]}
        >
          {children}
        </View>
      </GestureDetector>
      <View style={seekStyles.times}>
        <Text style={[timeStyle, scrubSeconds !== null && { color: c.text }]}>{formatTrackDuration(shown)}</Text>
        {/* Tap to switch between the song's length and the time left, as in the other skins. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showTimeRemaining ? `${formatTrackDuration(left)} left` : `Length ${formatTrackDuration(duration)}`}
          accessibilityHint={showTimeRemaining ? 'Shows the song length' : 'Shows the time left'}
          hitSlop={12}
          onPress={() => {
            hapticSelection();
            setPreference('showTimeRemaining', !showTimeRemaining);
          }}
        >
          <Text style={timeStyle}>{showTimeRemaining ? `−${formatTrackDuration(left)}` : formatTrackDuration(duration)}</Text>
        </Pressable>
      </View>
    </>
  );
}

/** The glass's shine over the top and its faint lower edge: drawn once, it moves with the lens and is never redrawn. */
function Shine({ c }: { c: LensColors }) {
  return <View style={[seekStyles.shine, { backgroundImage: c.lensShine, boxShadow: c.lensLow }]} />;
}

/** Stand-in bars for a still when the song has no measured waveform (the sample song, Expo Go): song-like, not the song. */
const SAMPLE_BARS = Array.from({ length: WAVEFORM_BARS }, (_, index) => 0.28 + 0.62 * Math.abs(Math.sin(index * 0.9) * Math.sin(index * 0.21 + 1)));

/** The bars a still of `track` shows: its waveform once measured, the stand-in otherwise. */
export function useStillBars(track: MusicTrack, enabled: boolean): number[] {
  return useWaveform(track, enabled) ?? SAMPLE_BARS;
}

/**
 * The Lens seek as a still, for the skin picker: the waveform, played in ink up to the lens at `ratio`,
 * the lens magnifying the moment under it, and the times. Drawn once.
 */
export function StillSeek({
  c,
  ratio,
  width,
  bars = null,
  times,
  timeStyle,
  style,
}: {
  c: LensColors;
  ratio: number;
  width: number;
  /** The waveform's bars (useStillBars). */
  bars?: number[] | null;
  /** Elapsed and length, under the line. */
  times?: [string, string];
  /** Another skin's time text; Lens's own type otherwise. */
  timeStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
}) {
  const at = Math.round(ratio * width);
  const { d, stroke } = wavePath(bars, width);
  const big = (color: string, shift: number) => (
    <View style={[seekStyles.big, { transform: [{ translateX: shift }] }]}>
      <Wave d={d} stroke={stroke} width={width * MAGNIFY} viewWidth={width} height={BIG_H} color={color} />
    </View>
  );
  const time = timeStyle ?? [seekStyles.time, { fontFamily: c.medium, color: c.muted }];
  return (
    <>
      <View pointerEvents="none" style={[seekStyles.seek, style]}>
        <Wave d={d} stroke={stroke} width={width} viewWidth={width} height={WAVE_H} color={c.waveOff} />
        <View style={[seekStyles.stillClip, { width: at }]}>
          <Wave d={d} stroke={stroke} width={width} viewWidth={width} height={WAVE_H} color={c.text} />
        </View>
        <View style={[seekStyles.lens, { transform: [{ translateX: at - LENS_W / 2 }] }]}>
          <View style={[seekStyles.lensBody, { backgroundColor: c.lens, boxShadow: c.lensShadow }]}>
            <View style={[seekStyles.lensClip, { backgroundColor: c.accentSoft }]}>
              <View style={[seekStyles.half, seekStyles.halfBefore]}>{big(c.accent, LENS_W / 2 - at * MAGNIFY)}</View>
              <View style={[seekStyles.half, seekStyles.halfAfter]}>{big(c.waveOff, -at * MAGNIFY)}</View>
              <Shine c={c} />
            </View>
            <View style={[seekStyles.ring, { borderColor: c.lensRing }]} />
          </View>
        </View>
      </View>
      {times && (
        <View style={seekStyles.times}>
          <Text style={time}>{times[0]}</Text>
          <Text style={time}>{times[1]}</Text>
        </View>
      )}
    </>
  );
}

const seekStyles = StyleSheet.create({
  seek: {
    height: WAVE_H,
    marginTop: 20,
  },
  clip: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  clipped: {
    overflow: 'hidden',
  },
  lens: {
    position: 'absolute',
    top: (WAVE_H - LENS_H) / 2,
    left: 0,
    width: LENS_W,
    height: LENS_H,
  },
  lensBody: {
    flex: 1,
    borderRadius: LENS_W / 2,
  },
  lensClip: {
    ...StyleSheet.absoluteFill,
    borderRadius: LENS_W / 2,
    overflow: 'hidden',
  },
  half: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: LENS_W / 2,
    overflow: 'hidden',
  },
  halfBefore: {
    left: 0,
  },
  halfAfter: {
    left: LENS_W / 2,
  },
  big: {
    position: 'absolute',
    left: 0,
    top: (LENS_H - BIG_H) / 2,
  },
  shine: {
    ...StyleSheet.absoluteFill,
    borderRadius: LENS_W / 2,
  },
  ring: {
    ...StyleSheet.absoluteFill,
    borderRadius: LENS_W / 2,
    borderWidth: 1,
  },
  times: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 7,
  },
  time: {
    fontWeight: 'normal',
    fontSize: 12.5,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  stillClip: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    overflow: 'hidden',
  },
});
