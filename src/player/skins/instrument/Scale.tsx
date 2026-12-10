import { memo, useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { PixelRatio, Text, View } from 'react-native';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { getPlaybackController } from '../../../playback/PlaybackController';
import { formatTrackDuration } from '../../../utils/format';
import { useFirstLayout } from '../../../utils/useFirstLayout';
import { PLAYER_SEEK, useRememberedSize } from '../../../utils/useRememberedSize';
import { PPS, type Kit } from './kit';
import { Roll } from './parts';

/** A short slide to a new spot: a seek, or settling exactly where a pause left it. */
/** The tape's played half: half a seek bar's width. */
const HALF_SEEK = { ...PLAYER_SEEK, share: 0.5 };
const STEP = { duration: 240, easing: Easing.bezier(0.3, 0.7, 0.2, 1) };
/** The glide is re-aimed only when it has drifted this far from the player's reports. */
const MAX_DRIFT_SECONDS = 0.35;
/** A song change or restart rewinds the tape to 0:00. */
const REWIND = { duration: 750, easing: Easing.bezier(0.16, 0.84, 0.24, 1) };
/** Seconds of tape drawn either side of the spot (about 43 show), moved in WINDOW_STEP jumps. */
const REACH = 80;
const WINDOW_STEP = 16;
/** A long jump starts its slide at most this far out, so the strip never has to be long. */
const JUMP_REACH = 60;
/** A report this far from the tape is a jump (seek, song change), not playback moving on. */
const JUMP_SECONDS = 4;

/** The span of tape to draw so that both `from` and `to` (and the way between) are covered. */
function windowAround(from: number, to: number) {
  return {
    lo: Math.max(0, Math.floor((Math.min(from, to) - REACH) / WINDOW_STEP) * WINDOW_STEP),
    hi: Math.ceil((Math.max(from, to) + REACH) / WINDOW_STEP) * WINDOW_STEP,
  };
}

function clamp(value: number, min: number, max: number) {
  'worklet';
  return Math.min(max, Math.max(min, value));
}

/**
 * The tape's points per second: PPS, or more for a song too short to reach the
 * tape's edge from the pointer at that scale, so the whole song always spans it.
 */
export function tapeScale(length: number, halfWidth: number) {
  return length > 0 && halfWidth > 0 ? Math.max(PPS, halfWidth / length) : PPS;
}

/**
 * The seek scale: a tape marked every 2 seconds slides under a fixed lit
 * pointer, with the elapsed time above it. Drag the tape to scrub precisely or
 * tap a tick to go there; the whole-song rail below takes big jumps. While it
 * is on screen the tape glides continuously in real time on the UI thread (re-aimed
 * only when the player's once-a-second reports say it drifted), kept to whole
 * screen pixels so a frame is drawn only when it really moves (about ten a
 * second); the time above it turns over as the tape passes each second. Only a
 * window of ticks around the spot is drawn.
 */
export const Scale = memo(function Scale({
  kit,
  fallbackDuration,
  isPlaying,
  live,
  animate,
  fades = true,
  onSeek,
}: {
  kit: Kit;
  fallbackDuration: number;
  isPlaying: boolean;
  /** On screen (player open, cover showing): follows playback. */
  live: boolean;
  /** Slides between positions (off with reduced motion). */
  animate: boolean;
  /** The ticks fade into the panel at the ends; off over the cover wash, where a flat panel colour would show as patches. */
  fades?: boolean;
  onSeek: (ratio: number) => void;
}) {
  const { s, p } = kit;
  const controller = getPlaybackController();
  const [initial] = useState(controller.getProgress);
  const startLength = initial.duration > 0 ? initial.duration : fallbackDuration;
  const pos = useSharedValue(initial.currentTime);
  const length = useSharedValue(startLength);
  const { size: halfWidth, value: half, onSize: onHalfWidth } = useRememberedSize('instrument-half', HALF_SEEK);
  const { value: railWidth, onSize: onRailWidth } = useRememberedSize('instrument-rail', PLAYER_SEEK);
  const scrubbing = useSharedValue(false);
  const scrubStart = useSharedValue(0);
  const shownSecond = useSharedValue(-1);
  /** The second shown above the tape; `jump` rolls it (rewinds), plain ticks just change. */
  const [clock, setClock] = useState({ sec: Math.floor(initial.currentTime), jump: false });
  const [span, setSpan] = useState(() => windowAround(initial.currentTime, initial.currentTime));
  const [shownLength, setShownLength] = useState(Math.floor(startLength));
  // Both widths as early as can be, so the tape's spacing and the rail's fill never jump in.
  const halfRef = useRef<ComponentRef<typeof View>>(null);
  const railRef = useRef<ComponentRef<typeof View>>(null);
  useFirstLayout(halfRef, onHalfWidth);
  useFirstLayout(railRef, onRailWidth);
  const pps = tapeScale(shownLength, halfWidth);
  const ppsValue = useSharedValue(pps);
  useEffect(() => ppsValue.set(pps), [pps, ppsValue]);
  const fallback = useRef(fallbackDuration);
  useEffect(() => {
    fallback.current = fallbackDuration;
  }, [fallbackDuration]);

  const show = useCallback((sec: number, jump: boolean) => {
    setClock((current) => (current.sec === sec && current.jump === jump ? current : { sec, jump }));
  }, []);
  const cover = useCallback((from: number, to: number) => {
    const next = windowAround(from, to);
    setSpan((current) => (current.lo === next.lo && current.hi === next.hi ? current : next));
  }, []);

  // The running glide, as song length over speed; null while still (paused, closed, jumping).
  const glideKey = useRef<number | null>(null);
  const syncRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!live) {
      glideKey.current = null;
      syncRef.current = null;
      return;
    }
    // Coming on screen it jumps straight to the spot; after that it glides on in real time.
    let first = true;
    const sync = () => {
      if (scrubbing.get()) {
        return;
      }
      const { currentTime, duration } = controller.getProgress();
      const total = duration > 0 ? duration : fallback.current;
      const to = Math.max(0, total > 0 ? Math.min(currentTime, total) : currentTime);
      const playing = controller.getSnapshot().isPlaying && total > to;
      const speed = controller.getPlaybackSpeed();
      const from = pos.get();
      const jump = Math.abs(to - from) > JUMP_SECONDS;
      length.set(total);
      setShownLength(Math.floor(total));
      // On to the song's end at the playing speed: a progress readout, so it keeps moving with reduced motion too.
      const glide = () =>
        withTiming(total, { duration: ((total - to) * 1000) / speed, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
      const key = playing ? total / speed : null;
      if (first || (jump && !animate)) {
        cancelAnimation(pos);
        pos.set(to);
        if (playing) {
          pos.set(glide());
        }
        cover(to, to);
        show(Math.floor(to), false);
      } else if (jump) {
        // A song change rewinds; a seek glides. Both start close enough that the strip covers the way.
        const start = clamp(from, to - JUMP_REACH, to + JUMP_REACH);
        cover(start, to);
        cancelAnimation(pos);
        pos.set(start);
        const move = withTiming(to, to < 1 ? REWIND : STEP);
        pos.set(playing ? withSequence(move, glide()) : move);
        show(Math.floor(to), true);
      } else if (!playing) {
        // Paused: settle exactly where the music stopped.
        if (glideKey.current !== null || Math.abs(from - to) > 0.05) {
          cancelAnimation(pos);
          pos.set(withTiming(to, STEP));
        }
        show(Math.floor(to), false);
        cover(to, to);
      } else {
        if (glideKey.current !== key || Math.abs(from - to) > MAX_DRIFT_SECONDS) {
          cancelAnimation(pos);
          pos.set(to);
          pos.set(glide());
        }
        cover(to, to);
      }
      glideKey.current = jump && !first ? null : key;
      first = false;
    };
    syncRef.current = sync;
    sync();
    const offProgress = controller.subscribeProgress(sync);
    // Play, pause and speed changes start or stop the glide at once, not at the next report.
    const offState = controller.subscribe(sync);
    return () => {
      offProgress();
      offState();
      cancelAnimation(pos);
    };
  }, [animate, controller, cover, length, live, pos, scrubbing, show]);

  // The time above the tape turns over as the tape passes each second (scrubbing and jumps report their own).
  useAnimatedReaction(
    () => Math.floor(pos.get()),
    (second, before) => {
      if (before !== null && second === before + 1 && !scrubbing.get()) {
        scheduleOnRN(show, second, false);
      }
    },
  );

  // Closed (or behind Lyrics / Up Next): no motion, but the drawn window of ticks keeps up (a redraw at most
  // every WINDOW_STEP seconds), so opening the player never rebuilds the whole tape mid-animation.
  useEffect(() => {
    if (live) {
      return;
    }
    const sync = () => {
      const { currentTime } = controller.getProgress();
      cover(currentTime, currentTime);
    };
    sync();
    return controller.subscribeProgress(sync);
  }, [controller, cover, live]);

  // Scrubbing: the tape follows the finger on the UI thread; the time above
  // changes once per second passed, and the player seeks once, on release.
  const onScrubSecond = useCallback(
    (sec: number) => {
      show(sec, false);
      cover(sec, sec);
    },
    [cover, show],
  );
  const commit = useCallback(
    (ratio: number) => {
      scrubbing.set(false);
      shownSecond.set(-1);
      onSeek(clamp(ratio, 0, 1));
      // The tape glides on from the new spot at once.
      glideKey.current = null;
      syncRef.current?.();
    },
    [onSeek, scrubbing, shownSecond],
  );
  const cancel = useCallback(() => {
    scrubbing.set(false);
    shownSecond.set(-1);
    const { currentTime } = controller.getProgress();
    onScrubSecond(Math.floor(currentTime));
    // Back to where the music is, gliding on from there.
    glideKey.current = null;
    syncRef.current?.();
  }, [controller, onScrubSecond, scrubbing, shownSecond]);
  const report = (seconds: number) => {
    'worklet';
    const second = Math.floor(seconds);
    if (second !== shownSecond.get()) {
      shownSecond.set(second);
      scheduleOnRN(onScrubSecond, second);
    }
  };
  const release = (canceled: boolean) => {
    'worklet';
    if (!scrubbing.get()) {
      return;
    }
    if (canceled || length.get() <= 0) {
      scheduleOnRN(cancel);
    } else {
      scheduleOnRN(commit, pos.get() / length.get());
    }
  };
  const lastSecond = () => {
    'worklet';
    return Math.max(0, length.get() - 1);
  };

  const tapePan = usePanGesture({
    activeOffsetX: [-4, 4],
    failOffsetY: [-12, 12],
    onActivate: (event) => {
      'worklet';
      if (length.get() <= 0) {
        return;
      }
      scrubbing.set(true);
      cancelAnimation(pos);
      scrubStart.set(pos.get() + event.translationX / ppsValue.get());
    },
    onUpdate: (event) => {
      'worklet';
      if (scrubbing.get()) {
        pos.set(clamp(scrubStart.get() - event.translationX / ppsValue.get(), 0, lastSecond()));
        report(pos.get());
      }
    },
    onDeactivate: (event) => {
      'worklet';
      release(event.canceled);
    },
  });
  // A tap on a tick goes there (the seek's report then slides the tape across).
  const tapeTap = useTapGesture({
    onDeactivate: (event) => {
      'worklet';
      if (!event.canceled && length.get() > 0 && half.get() > 0) {
        scheduleOnRN(commit, clamp(pos.get() + (event.x - half.get()) / ppsValue.get(), 0, lastSecond()) / length.get());
      }
    },
  });
  const railAt = (x: number) => {
    'worklet';
    return clamp(x / railWidth.get(), 0, 1) * lastSecond();
  };
  const railPan = usePanGesture({
    activeOffsetX: [-4, 4],
    failOffsetY: [-12, 12],
    onActivate: (event) => {
      'worklet';
      if (railWidth.get() <= 0 || length.get() <= 0) {
        return;
      }
      scrubbing.set(true);
      cancelAnimation(pos);
      pos.set(railAt(event.x));
      report(pos.get());
    },
    onUpdate: (event) => {
      'worklet';
      if (scrubbing.get()) {
        pos.set(railAt(event.x));
        report(pos.get());
      }
    },
    onDeactivate: (event) => {
      'worklet';
      release(event.canceled);
    },
  });
  const railTap = useTapGesture({
    onDeactivate: (event) => {
      'worklet';
      if (!event.canceled && railWidth.get() > 0 && length.get() > 0) {
        scheduleOnRN(commit, railAt(event.x) / length.get());
      }
    },
  });
  const tapeGesture = useCompetingGestures(tapePan, tapeTap);
  const railGesture = useCompetingGestures(railPan, railTap);

  // Whole screen pixels: an unchanged value updates nothing, so a frame is drawn only when the tape really moves.
  const scale = PixelRatio.get();
  const tapeX = useDerivedValue(() => Math.round(pos.get() * ppsValue.get() * scale) / scale);
  const railX = useDerivedValue(() =>
    length.get() > 0 ? Math.round(clamp(pos.get() / length.get(), 0, 1) * railWidth.get() * scale) / scale : 0,
  );
  const playedStrip = useAnimatedStyle(() => ({ transform: [{ translateX: half.get() - tapeX.get() }] }));
  const aheadStrip = useAnimatedStyle(() => ({ transform: [{ translateX: -tapeX.get() }] }));
  const railFill = useAnimatedStyle(() => ({
    transform: [{ scaleX: railWidth.get() > 0 ? railX.get() / railWidth.get() : 0 }],
  }));
  const railMark = useAnimatedStyle(() => ({ transform: [{ translateX: railX.get() }] }));

  const seekBy = (seconds: number) => {
    if (shownLength > 0) {
      onSeek(clamp((clock.sec + seconds) / shownLength, 0, 1));
    }
  };
  return (
    <View>
      <View style={s.elapsedRow}>
        <Roll text={formatTrackDuration(clock.sec)} height={22} delay={100} animate={clock.jump} style={s.elapsed} />
      </View>
      <GestureDetector gesture={tapeGesture}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Song position"
          accessibilityValue={{
            min: 0,
            max: shownLength,
            now: clock.sec,
            text: `${formatTrackDuration(clock.sec)} of ${formatTrackDuration(shownLength)}`,
          }}
          accessibilityActions={[
            { name: 'increment', label: 'Forward 10 seconds' },
            { name: 'decrement', label: 'Back 10 seconds' },
          ]}
          onAccessibilityAction={(event) => seekBy(event.nativeEvent.actionName === 'increment' ? 10 : -10)}
          style={s.tape}
        >
          <View
            ref={halfRef}
            style={[s.half, s.halfPlayed]}
            onLayout={(event) => onHalfWidth(event.nativeEvent.layout.width)}
          >
            <Animated.View style={[s.strip, playedStrip]}>
              <TapeTicks kit={kit} lo={span.lo} hi={span.hi} length={shownLength} pps={pps} played />
            </Animated.View>
          </View>
          <View style={[s.half, s.halfAhead]}>
            <Animated.View style={[s.strip, aheadStrip]}>
              <TapeTicks kit={kit} lo={span.lo} hi={span.hi} length={shownLength} pps={pps} played={false} />
            </Animated.View>
          </View>
          {fades && <View pointerEvents="none" style={s.fadeStart} />}
          {fades && <View pointerEvents="none" style={s.fadeEnd} />}
          <View pointerEvents="none" style={[s.index, { backgroundColor: isPlaying ? p.litFill : p.ink2 }]} />
        </View>
      </GestureDetector>
      <GestureDetector gesture={railGesture}>
        <View
          ref={railRef}
          importantForAccessibility="no-hide-descendants"
          onLayout={(event) => onRailWidth(event.nativeEvent.layout.width)}
          style={s.rail}
        >
          <View style={s.railTrack} />
          <Animated.View style={[s.railFill, railFill]} />
          <Animated.View style={[s.railMark, railMark]} />
        </View>
      </GestureDetector>
      <View style={s.times}>
        <Text maxFontSizeMultiplier={1.15} style={s.time}>
          {formatTrackDuration(clock.sec)}
        </Text>
        <Roll text={formatTrackDuration(shownLength)} height={15} delay={160} animate={animate} style={s.time} />
      </View>
    </View>
  );
});

/**
 * The tape's marks from `lo` to `hi` seconds, placed in song time (x = seconds x `pps`):
 * a tick every 2 s (every second on a stretched short song), taller every 10 s, a labelled
 * major every 30 s, and the song's end. Played ticks are ink, those ahead are faint.
 * Redrawn only when the window moves.
 */
export const TapeTicks = memo(function TapeTicks({
  kit,
  lo,
  hi,
  length,
  pps = PPS,
  played,
}: {
  kit: Kit;
  lo: number;
  hi: number;
  length: number;
  pps?: number;
  played: boolean;
}) {
  const { s, p } = kit;
  const color = played ? p.ink : p.faint;
  const labelColor = played ? p.ink : p.muted;
  const marks = [];
  const label = (key: string, at: number) => (
    <Text key={key} maxFontSizeMultiplier={1.2} style={[s.tickLabel, { left: at * pps - 30, color: labelColor }]}>
      {formatTrackDuration(at)}
    </Text>
  );
  // Ticks stay about as close as at PPS: every second once the scale is twice as wide.
  const every = pps >= 2 * PPS ? 1 : 2;
  for (let at = Math.ceil(lo / every) * every; at <= Math.min(hi, length); at += every) {
    const major = at % 30 === 0;
    const width = major ? 1.5 : 1;
    const height = at === 0 ? 26 : major ? 22 : at % 10 === 0 ? 14 : 8;
    marks.push(<View key={at} style={[s.tick, { left: at * pps - width / 2, width, height, backgroundColor: color }]} />);
    // The last label before the end would crowd the end's own.
    if (major && length - at >= 12) {
      marks.push(label(`l${at}`, at));
    }
  }
  if (length > 0 && length <= hi) {
    marks.push(<View key="end" style={[s.tick, { left: length * pps - 1, width: 2, height: 26, backgroundColor: color }]} />);
    marks.push(label('lend', length));
  }
  return marks;
});
