import { useCallback, useEffect, useId, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { PixelRatio, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  Keyframe,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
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
import { LENS_TIME_TEXT, REFLECTION_TOP, WAVE_BASE, WAVE_DROP, WAVE_H, wavePath, type LensColors } from './look';

/** The loupe that rises above the finger while scrubbing, and how much it magnifies the moment under it. */
const LOUPE_W = 84;
const LOUPE_H = 52;
const LOUPE_RADIUS = 16;
const MAGNIFY = 2.6;
/** The magnified bars are a little shorter, so the loudest still fit the loupe. */
const BIG_H = WAVE_H * 0.85;
/** How far the loupe may run past either end, so it can follow the finger to 0:00 and the last second. */
const LOUPE_OVERHANG = 8;
const PLAYHEAD_W = 2;
/** The played bars, and their reflection, in the accent; the rest quiet. */
const PLAYED_REFLECTION = 0.3;
const REST_REFLECTION = 0.45;
const SCRUB_FEEDBACK = { duration: 220, easing: Easing.bezier(0.32, 0.72, 0, 1) };
/** Back to 0:00 on a new song (or a restart): the playhead glides home instead of jumping, landing with the new cover. */
const REWIND = { duration: 300, easing: Easing.bezier(0.32, 0.72, 0, 1) };
/** A tap moves the playhead there, not in one jump. */
const TAP_GLIDE = { duration: 260, easing: Easing.bezier(0.22, 1, 0.36, 1) };
/** Opening the player: the waveform rises out of its line, a touch past, then settles. */
const RISE = { duration: 420, easing: Easing.bezier(0.34, 1.36, 0.64, 1) };
/**
 * A song change breathes: the last shape sinks into the line (140 ms), then the new one rises from it (420 ms).
 * The new one's keyframes cover both, hidden on the line for the first quarter, so neither waits on the other.
 */
const FLAT = 0.06;
const SINK = new Keyframe({
  0: { opacity: 1, transform: [{ scaleY: 1 }] },
  100: { opacity: 0, transform: [{ scaleY: FLAT }], easing: Easing.in(Easing.cubic) },
}).duration(140);
const BREATHE_IN = new Keyframe({
  0: { opacity: 0, transform: [{ scaleY: FLAT }] },
  25: { opacity: 1, transform: [{ scaleY: FLAT }] },
  100: { opacity: 1, transform: [{ scaleY: 1 }], easing: Easing.bezier(0.34, 1.36, 0.64, 1) },
}).duration(560);
/** Swells and breaths grow from the line the bars stand on. */
const FROM_BASE = { transformOrigin: ['50%', WAVE_BASE, 0] as (string | number)[] };

type WaveShape = ReturnType<typeof wavePath>;

/** A colour's rgb and its own alpha apart: an SVG gradient stop drops an rgba's alpha, so it goes in stopOpacity. */
function splitAlpha(color: string): { rgb: string; alpha: number } {
  const rgba = /^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/i.exec(color);
  return rgba ? { rgb: `rgb(${rgba[1]}, ${rgba[2]}, ${rgba[3]})`, alpha: Number(rgba[4]) } : { rgb: color, alpha: 1 };
}

function Wave({ shape, width, viewWidth, height, color, reflect }: { shape: WaveShape; width: number; viewWidth: number; height: number; color: string; reflect: number }) {
  const fade = useId();
  const stop = splitAlpha(color);
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${viewWidth} ${WAVE_H}`} preserveAspectRatio="none">
      {shape.reflection !== '' && (
        <>
          {/* The reflection fades out as it drops, like one on glass, rather than a second row of bars. */}
          <Defs>
            <LinearGradient id={fade} x1="0" y1={REFLECTION_TOP} x2="0" y2={REFLECTION_TOP + WAVE_DROP} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={stop.rgb} stopOpacity={stop.alpha * reflect} />
              <Stop offset="1" stopColor={stop.rgb} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d={shape.reflection} stroke={`url(#${fade})`} strokeWidth={shape.stroke} strokeLinecap="butt" fill="none" />
        </>
      )}
      <Path d={shape.bars} stroke={color} strokeWidth={shape.stroke} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

/**
 * The seek: the song's waveform, hairline bars standing on a line with a soft
 * reflection under it, played in the accent up to a slim playhead. Drag it (or
 * anywhere along the wave) to scrub, and a loupe rises above the finger with the
 * moment under it magnified; tap to glide there. Everything moves by transform
 * on the UI thread in quarter-pixel steps: fine enough to read as a glide, and a
 * playing song still redraws only some 16 times a second. The shape itself is
 * drawn once per song.
 */
export function LensSeek({
  track,
  c,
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
  /** Shown: the playhead glides every frame; otherwise it steps once a report. */
  live: boolean;
  /** The rise, breaths and glides (off while hidden and with reduced motion). */
  decorate: boolean;
  onSeek: (ratio: number) => void;
}) {
  // Measured even while the player is closed, so it opens on the song's shape, never a line.
  const measured = useWaveform(track, true);
  // What is drawn. While shown, a new song keeps the last song's shape until its own is measured (never a
  // flat line in between); each new shape is a new layer (key), which breathes in as the old one sinks.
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
  // Opening the player, or back from Lyrics / Up Next: the waveform rises out of the line. Not on a song
  // change (that breathes), nor when it is first drawn already shown (a skin switch left a hairline).
  const swell = useSharedValue(1);
  const hasBars = bars !== null;
  const wasDecorated = useRef(decorate);
  useEffect(() => {
    if (decorate && !wasDecorated.current && hasBars) {
      swell.set(FLAT);
      swell.set(withTiming(1, RISE));
    }
    wasDecorated.current = decorate;
  }, [decorate, hasBars, swell]);

  // Quarter pixels: whole-pixel steps showed as a tick about four times a second. Playhead, played part and
  // loupe all read this one value.
  const step = PixelRatio.get() * 4;
  const x = useDerivedValue(() => Math.round(clamp(ratio.get() + rewind.get(), 0, 1) * widthValue.get() * step) / step);
  const swellStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: swell.get() }] }));
  const playedClipStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() - widthValue.get() }] }));
  const playedStyle = useAnimatedStyle(() => ({ transform: [{ translateX: widthValue.get() - x.get() }] }));
  const playheadStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() - PLAYHEAD_W / 2 }] }));
  // Its own value: an animation started inside a style would start again each time the playhead moves a pixel.
  const held = useDerivedValue(() => withTiming(isScrubbing.get() ? 1 : 0, SCRUB_FEEDBACK));
  // The loupe's styles stand still while it is away, so a playing song moves only the playhead and the played part.
  // A style wakes for every value it names, so the loupe's styles name this copy of x, still while it is away.
  const loupeX = useDerivedValue(() => (held.get() === 0 ? 0 : x.get()));
  // The magnified waves exist only while the loupe is up: kept built, each song change rasterised both (about
  // 2 MB) even with no one scrubbing. They come in under the loupe's fade, and go once it has faded out.
  const [isLoupeUp, setIsLoupeUp] = useState(false);
  useAnimatedReaction(
    () => isScrubbing.get() || held.get() > 0,
    (up, before) => {
      if (up !== before) {
        scheduleOnRN(setIsLoupeUp, up);
      }
    },
  );
  const loupeLeft = useDerivedValue(() =>
    held.get() === 0 ? 0 : clamp(loupeX.get() - LOUPE_W / 2, -LOUPE_OVERHANG, widthValue.get() - LOUPE_W + LOUPE_OVERHANG),
  );
  const loupeStyle = useAnimatedStyle(() => {
    const k = held.get();
    return {
      opacity: k,
      transform: [{ translateX: loupeLeft.get() }, { translateY: (1 - k) * 10 }, { scale: 0.7 + 0.3 * k }],
    };
  });
  // Inside the loupe the moment under the playhead sits at the playhead's own place, so the loupe can stop at
  // either end while its contents still follow the finger.
  const loupeRestStyle = useAnimatedStyle(() =>
    held.get() === 0 ? { transform: [{ translateX: 0 }] } : { transform: [{ translateX: loupeX.get() - loupeLeft.get() - loupeX.get() * MAGNIFY }] },
  );
  const loupeClipStyle = useAnimatedStyle(() =>
    held.get() === 0 ? { transform: [{ translateX: 0 }] } : { transform: [{ translateX: loupeX.get() - loupeLeft.get() - LOUPE_W }] },
  );
  const loupePlayedStyle = useAnimatedStyle(() =>
    held.get() === 0 ? { transform: [{ translateX: 0 }] } : { transform: [{ translateX: LOUPE_W - loupeX.get() * MAGNIFY }] },
  );
  const loupeIndexStyle = useAnimatedStyle(() =>
    held.get() === 0 ? { transform: [{ translateX: 0 }] } : { transform: [{ translateX: loupeX.get() - loupeLeft.get() - 0.75 }] },
  );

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
        const from = clamp(ratio.get() + rewind.get(), 0, 1);
        grab(event.x);
        if (glides.get()) {
          // The song jumps at once; the playhead and played part glide there from where they were.
          rewind.set(from - ratio.get());
          rewind.set(withTiming(0, TAP_GLIDE));
        }
        scheduleOnRN(commitSeek, ratio.get());
      }
    },
  });
  const gesture = useCompetingGestures(pan, tap);

  // Kept between renders: the player re-renders on every song change and play/pause, the shape doesn't.
  const path = useMemo(() => wavePath(bars, width), [bars, width]);
  const strip = (color: string, reflect: number) => <Wave shape={path} width={width} viewWidth={width} height={WAVE_H} color={color} reflect={reflect} />;
  const big = (color: string, reflect: number) => <Wave shape={path} width={width * MAGNIFY} viewWidth={width} height={BIG_H} color={color} reflect={reflect} />;
  const breathes = decorate && shape.key > 0;
  const drawing =
    width > 0 ? (
      <>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, FROM_BASE, swellStyle]}>
          {/* Breathes only while shown, and never as it is first drawn (opening on it, or a skin switch). */}
          <Animated.View
            key={shape.key}
            entering={breathes ? BREATHE_IN : undefined}
            exiting={decorate ? SINK : undefined}
            style={[StyleSheet.absoluteFill, seekStyles.clipped, FROM_BASE]}
          >
            {strip(c.waveOff, REST_REFLECTION)}
            {/* The played part: the same wave in the accent, shown up to the playhead by a clip that slides with it. */}
            <Animated.View style={[seekStyles.clip, playedClipStyle]}>
              <Animated.View style={playedStyle}>{strip(c.fill, PLAYED_REFLECTION)}</Animated.View>
            </Animated.View>
          </Animated.View>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[seekStyles.playhead, hasBars ? seekStyles.playheadTall : seekStyles.playheadShort, { backgroundColor: c.text }, playheadStyle]} />
        <Animated.View pointerEvents="none" style={[seekStyles.loupe, loupeStyle]}>
          {/* The shadow on its own view: one that also clips is redrawn on the CPU as it moves. */}
          <View style={[seekStyles.loupeBody, { backgroundColor: c.lens, boxShadow: c.lensShadow }]}>
            <View style={seekStyles.loupeClip}>
              <Animated.View style={[seekStyles.big, loupeRestStyle]}>{isLoupeUp && big(c.waveOff, REST_REFLECTION)}</Animated.View>
              <Animated.View style={[seekStyles.clip, loupeClipStyle]}>
                <Animated.View style={[seekStyles.big, loupePlayedStyle]}>{isLoupeUp && big(c.fill, PLAYED_REFLECTION)}</Animated.View>
              </Animated.View>
              <Animated.View style={[seekStyles.loupeIndex, { backgroundColor: c.text }, loupeIndexStyle]} />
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

/** Stand-in bars for a still when the song has no measured waveform (the sample song, Expo Go): song-like, not the song. */
const SAMPLE_BARS = Array.from({ length: WAVEFORM_BARS }, (_, index) => 0.28 + 0.62 * Math.abs(Math.sin(index * 0.45) * Math.sin(index * 0.105 + 1)));

/**
 * The bars a still of `track` shows: its waveform once measured, the stand-in otherwise. Measured whatever
 * seek bar is chosen, so picking Waveform in a picker finds the player's song ready rather than a line.
 */
export function useStillBars(track: MusicTrack): number[] {
  return useWaveform(track, true) ?? SAMPLE_BARS;
}

/** The waveform seek as a still, for the skin picker: played in the accent up to the playhead at `ratio`, and the times. Drawn once. */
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
  const path = wavePath(bars, width);
  const time = timeStyle ?? [seekStyles.time, { fontFamily: c.medium, color: c.muted }];
  return (
    <>
      <View pointerEvents="none" style={[seekStyles.seek, style]}>
        <Wave shape={path} width={width} viewWidth={width} height={WAVE_H} color={c.waveOff} reflect={REST_REFLECTION} />
        <View style={[seekStyles.stillClip, { width: at }]}>
          <Wave shape={path} width={width} viewWidth={width} height={WAVE_H} color={c.fill} reflect={PLAYED_REFLECTION} />
        </View>
        <View style={[seekStyles.playhead, bars ? seekStyles.playheadTall : seekStyles.playheadShort, { backgroundColor: c.text, transform: [{ translateX: at - PLAYHEAD_W / 2 }] }]} />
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
  playhead: {
    position: 'absolute',
    left: 0,
    width: PLAYHEAD_W,
    borderRadius: PLAYHEAD_W / 2,
  },
  // Down to the line the bars stand on, not through their reflection.
  playheadTall: {
    top: 0,
    height: WAVE_BASE + 1,
  },
  // On the plain line (no waveform): a short mark across it.
  playheadShort: {
    top: WAVE_BASE - 9,
    height: 18,
  },
  loupe: {
    position: 'absolute',
    left: 0,
    top: -LOUPE_H - 8,
    width: LOUPE_W,
    height: LOUPE_H,
    transformOrigin: 'bottom',
  },
  loupeBody: {
    flex: 1,
    borderRadius: LOUPE_RADIUS,
  },
  loupeClip: {
    ...StyleSheet.absoluteFill,
    borderRadius: LOUPE_RADIUS,
    overflow: 'hidden',
  },
  big: {
    position: 'absolute',
    left: 0,
    top: (LOUPE_H - BIG_H) / 2 - 2,
  },
  loupeIndex: {
    position: 'absolute',
    left: 0,
    top: 7,
    bottom: 7,
    width: 1.5,
    borderRadius: 0.75,
  },
  ring: {
    ...StyleSheet.absoluteFill,
    borderRadius: LOUPE_RADIUS,
    borderWidth: 1,
  },
  times: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 7,
  },
  time: LENS_TIME_TEXT,
  stillClip: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    overflow: 'hidden',
  },
});
