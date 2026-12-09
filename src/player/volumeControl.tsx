/**
 * The volume slider's workings, shared by every look (VolumeSlider.tsx and the skins' own): the phone's volume,
 * the strip a finger moves it on, and the speaker. Kept apart from the looks so a skin's look can use it
 * without the two files importing each other.
 */
import { memo, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { GestureDetector, usePanGesture, type PanGestureConfig } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { addMediaVolumeListener, getMediaVolume, getMediaVolumeSteps, setMediaVolume } from '../../modules/muse-audio-metadata';
import { hapticImpact, hapticSelection } from '../utils/haptics';

/** How long the look under a finger takes to come and go. */
const HOLD_MS = 180;
/**
 * The number comes this fast under a finger and goes this fast once it lifts. A touch shows it at least READ_MIN_MS
 * (from the touch), so a quick tap's number is read in full; a drag's goes as the finger lifts.
 */
const READ_IN_MS = 90;
const READ_MIN_MS = 400;
const READ_OUT_MS = 120;
/**
 * A tap glides the level to the spot this fast; a drag then follows the finger with no lag at all (a spring that
 * chased every touch trailed it by about 50 ms). The volume buttons and a lift settle the same way.
 */
const GLIDE_MS = 120;
const GLIDE = { duration: GLIDE_MS, easing: Easing.out(Easing.cubic) };

/**
 * Expo Go cannot load Muse's native module, so there the slider moves a pretend volume instead of the
 * phone's: it can still be seen and tried. A release build folds `__DEV__` to false and never asks.
 */
export const VOLUME_DEMO = __DEV__ && getMediaVolume() === null;
let demoVolume = 0.5;
const demoListeners = new Set<(volume: number) => void>();
const readVolume = (): number | null => (VOLUME_DEMO ? demoVolume : getMediaVolume());
function writeVolume(volume: number) {
  if (!VOLUME_DEMO) {
    setMediaVolume(volume);
    return;
  }
  demoVolume = volume;
  demoListeners.forEach((listener) => listener(volume));
}
function listenToVolume(listener: (volume: number) => void): { remove(): void } {
  if (!VOLUME_DEMO) {
    return addMediaVolumeListener(listener);
  }
  demoListeners.add(listener);
  return { remove: () => demoListeners.delete(listener) };
}

/**
 * The phone sets media volume in steps (often 15 to 30). A finger picks a step: the volume is sent and the number
 * shown as it crosses each one, so the number is always the level the phone plays at.
 */
const STEPS = (VOLUME_DEMO ? null : getMediaVolumeSteps()) || 100;

/** Whether this build can read the phone's volume at all (or, in Expo Go, shows the demo). */
export function canShowVolumeSlider(): boolean {
  return readVolume() !== null;
}

/**
 * The phone's media volume as a control: the same one the volume buttons move, so each follows the other.
 * One behaviour for every skin (tap or drag anywhere along a VolumeTouch); each skin draws it its own way.
 * `shown` is false where the volume cannot be read.
 */
function useVolume(active: boolean): VolumeControl & { shown: boolean } {
  const [initial] = useState(readVolume);
  const [percent, setPercent] = useState(Math.round((initial ?? 0) * 100));
  const volume = useSharedValue(initial ?? 0);
  /** 0 to 1 while a finger is down, eased, for the look under the finger. */
  const held = useSharedValue(0);
  const reading = useSharedValue(0);
  const width = useSharedValue(0);
  const isDragging = useSharedValue(false);
  /** The step a finger last picked (-1 before it picks one). */
  const pickedStep = useSharedValue(-1);
  /** When the finger came down (ms since 1970). For GLIDE_MS a moving finger re-aims the tap's glide, then the level is the finger. */
  const touchedAt = useSharedValue(0);

  // Follows the system volume only while shown.
  useEffect(() => {
    if (!active) {
      return;
    }
    // Catches up on changes made while hidden (the volume buttons with the player closed).
    const now = readVolume();
    if (now !== null) {
      volume.set(now);
    }
    const frame = requestAnimationFrame(() => now !== null && setPercent(Math.round(now * 100)));
    const subscription = listenToVolume((next) => {
      // The buttons move the slider and its number, except under a finger: there the phone's reports trail it.
      if (!isDragging.get()) {
        setPercent(Math.round(next * 100));
        volume.set(withTiming(next, GLIDE));
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      subscription.remove();
    };
  }, [active, isDragging, volume]);

  const pickStep = useCallback((step: number) => {
    writeVolume(step / STEPS);
    setPercent(Math.round((step / STEPS) * 100));
  }, []);
  // The same object every render: the gesture library sends a new one to the phone and rebuilds its handlers,
  // which happened on every step of a drag while the number changed.
  const gesture = useMemo<PanGestureConfig>(() => {
    const follow = (x: number) => {
      'worklet';
      const total = width.get();
      if (total <= 0) {
        return;
      }
      const ratio = Math.min(1, Math.max(0, x / total));
      const left = touchedAt.get() + GLIDE_MS - Date.now();
      volume.set(left > 8 ? withTiming(ratio, { duration: left, easing: GLIDE.easing }) : ratio);
      // The phone and the number change once per step crossed, never more than once per touch.
      const step = Math.round(ratio * STEPS);
      if (step !== pickedStep.get()) {
        pickedStep.set(step);
        scheduleOnRN(pickStep, step);
      }
    };
    return {
      minDistance: 0,
      hitSlop: { top: 14, bottom: 14 },
      onBegin: (event) => {
        'worklet';
        isDragging.set(true);
        held.set(withTiming(1, { duration: HOLD_MS }));
        reading.set(withTiming(1, { duration: READ_IN_MS }));
        // Sent even when it is the step picked last time: the buttons may have moved the volume since.
        pickedStep.set(-1);
        touchedAt.set(Date.now());
        follow(event.x);
      },
      onUpdate: (event) => {
        'worklet';
        follow(event.x);
      },
      onFinalize: () => {
        'worklet';
        isDragging.set(false);
        held.set(withTiming(0, { duration: HOLD_MS }));
        reading.set(withDelay(Math.max(0, READ_MIN_MS - (Date.now() - touchedAt.get())), withTiming(0, { duration: READ_OUT_MS })));
        // Settles on the step the phone plays at, which the number already shows.
        if (pickedStep.get() >= 0) {
          volume.set(withTiming(pickedStep.get() / STEPS, GLIDE));
        }
      },
    };
  }, [held, isDragging, pickStep, pickedStep, reading, touchedAt, volume, width]);
  const drag = usePanGesture(gesture);
  const step = (delta: number) => writeVolume(Math.min(1, Math.max(0, percent / 100 + delta)));
  return { shown: initial !== null, percent, volume, held, reading, dragging: isDragging, width, drag, step };
}

export type VolumeControl = {
  percent: number;
  /** 0 to 1: under a finger, where it is; otherwise the phone's volume. */
  volume: SharedValue<number>;
  /** 0 to 1 while a finger is down, eased, for the look under the finger. */
  held: SharedValue<number>;
  /** 0 to 1: the number shown over the level. Comes at once under a finger and stays a moment after a lift. */
  reading: SharedValue<number>;
  /** Whether a finger is down, at once (held eases). */
  dragging: SharedValue<boolean>;
  /** The VolumeTouch's width: the whole range. */
  width: SharedValue<number>;
  /** None in a skin preview's still. */
  drag: ReturnType<typeof usePanGesture> | null;
  step: (delta: number) => void;
};

/** Where the skin previews hold the volume. */
export const STILL_VOLUME = 0.62;
const noop = () => undefined;

/**
 * `children` drawn with the phone's volume, or for a skin preview with a still one at `still` (no touches, no
 * listening). Nothing where the volume cannot be read.
 */
export function WithVolume({ active, still, children }: { active: boolean; still?: number; children: (control: VolumeControl) => ReactNode }) {
  return still === undefined ? <LiveVolume active={active}>{children}</LiveVolume> : <StillVolume level={still}>{children}</StillVolume>;
}

function LiveVolume({ active, children }: { active: boolean; children: (control: VolumeControl) => ReactNode }) {
  const control = useVolume(active);
  return control.shown ? children(control) : null;
}

function StillVolume({ level, children }: { level: number; children: (control: VolumeControl) => ReactNode }) {
  const volume = useSharedValue(level);
  const held = useSharedValue(0);
  const reading = useSharedValue(0);
  const dragging = useSharedValue(false);
  const width = useSharedValue(0);
  return children({ percent: Math.round(level * 100), volume, held, reading, dragging, width, drag: null, step: noop });
}

/** Where a finger sets the volume (its width is the whole range), and the screen reader's adjustable control. */
export function VolumeTouch({ control, style, children }: { control: VolumeControl; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const { percent, drag, step, width } = control;
  if (!drag) {
    return (
      <View onLayout={(event) => width.set(event.nativeEvent.layout.width)} style={style}>
        {children}
      </View>
    );
  }
  return (
    <GestureDetector gesture={drag}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Volume"
        accessibilityValue={{ min: 0, max: 100, now: percent, text: `${percent} percent` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => step(event.nativeEvent.actionName === 'increment' ? 0.1 : -0.1)}
        onLayout={(event) => width.set(event.nativeEvent.layout.width)}
        style={style}
      >
        {children}
      </View>
    </GestureDetector>
  );
}

/** The speaker for `percent`: crossed out when silent, one wave up to half, two above. */
export const speakerLevel = (percent: number) => (percent === 0 ? 0 : percent <= 50 ? 1 : 2);

const WAVES = ['M15.6 10l4 4M19.6 10l-4 4', 'M14.6 9.4a3.6 3.6 0 0 1 0 5.2', 'M14.6 9.4a3.6 3.6 0 0 1 0 5.2M17.2 7a7 7 0 0 1 0 10'];

/** A speaker with 0, 1 or 2 waves (speakerLevel); redrawn only when the level changes, not on every percent. */
export const Speaker = memo(function Speaker({ level, size, color }: { level: number; size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M3.6 9.4h3.1L11 5.8v12.4l-4.3-3.6H3.6z" fill={color} />
      <Path d={WAVES[level]} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
});

/** The room the slider takes in the player, margin included, in every look: the cover is sized to leave it free. */
export const VOLUME_ROOM = 40;

/** A skin's own colours for the shared looks; without them the app's theme. Lamps also take its time text and roundness. */
export type VolumeTone = { fill: string; track: string; muted: string; onFill: string; number?: TextStyle; round?: boolean };

const LAMPS = Array.from({ length: 24 }, (_, index) => index);
const LAMP_GAP = 3;

/**
 * Lamps' row (Instrument's and every skin's): 24 lamps in `lamp`, the first ones lit in `lit`. The lit copy shows
 * through a window whose edge sits in the gap after the last lit lamp, so it moves on the UI thread.
 */
export function LampRow({ control, lamp, lit }: { control: VolumeControl; lamp: StyleProp<ViewStyle>; lit: StyleProp<ViewStyle> }) {
  const { volume, width } = control;
  const edge = useDerivedValue(() => {
    const on = Math.round(volume.get() * LAMPS.length);
    const size = (width.get() - (LAMPS.length - 1) * LAMP_GAP) / LAMPS.length;
    // Capped at the end: past it the window would slide off the first lamp.
    return on === 0 ? 0 : Math.min(width.get(), on * (size + LAMP_GAP) - LAMP_GAP / 2);
  });
  const windowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: edge.get() - width.get() }] }));
  const litStyle = useAnimatedStyle(() => ({ transform: [{ translateX: width.get() - edge.get() }] }));
  return (
    <VolumeTouch control={control} style={lampStyles.row}>
      {LAMPS.map((index) => (
        <View key={index} style={[lampStyles.lamp, lamp]} />
      ))}
      <Animated.View pointerEvents="none" style={[lampStyles.window, windowStyle]}>
        <Animated.View style={[lampStyles.lit, litStyle]}>
          {LAMPS.map((index) => (
            <View key={index} style={[lampStyles.lamp, lamp, lit]} />
          ))}
        </Animated.View>
      </Animated.View>
    </VolumeTouch>
  );
}

const FADER_H = 30;
/** A tick every 10%, the ends and the middle longer. */
const FADER_TICKS = Array.from({ length: 11 }, (_, index) => index % 5 === 0);
/** The key cap's width; the rail is inset by half of it, so the cap stops at the ends. */
const CAP_WIDTH = 22;

/** A skin's colours for the fader: the slot, the level, the ticks, the cap, its index and the index lit under a finger. */
export type FaderLook = {
  slot: StyleProp<ViewStyle>;
  level: StyleProp<ViewStyle>;
  tick: StyleProp<ViewStyle>;
  tickLong: StyleProp<ViewStyle>;
  cap: StyleProp<ViewStyle>;
  index: StyleProp<ViewStyle>;
  indexLit: StyleProp<ViewStyle>;
};

function detent(major: boolean) {
  if (major) {
    hapticImpact();
  } else {
    hapticSelection();
  }
}

/**
 * Bar's feel in every skin: a click each 10% a finger passes, firmer at 0, 50 and 100, like a fader's detents.
 * Only under a finger: the phone's buttons, and the level settling after a lift, move it silently.
 */
export function useVolumeDetents({ volume, dragging }: VolumeControl) {
  useAnimatedReaction(
    () => volume.get(),
    (now, before) => {
      if (before === null || now === before || !dragging.get()) {
        return;
      }
      let passed = false;
      let major = false;
      for (let tick = 0; tick <= 10; tick += 1) {
        const at = tick / 10;
        if (now > before ? at > before && at <= now : at < before && at >= now) {
          passed = true;
          major = major || tick % 5 === 0;
        }
      }
      if (passed) {
        scheduleOnRN(detent, major);
      }
    },
  );
}

/**
 * Instrument's Bar: a fader. A slot sunk like the key tray with the level a line inside it, a square key cap riding
 * it and a tick every 10%; under a finger the cap presses in, its index lights, and each tick passed clicks. 30
 * tall, so it sits in a 24 row's middle.
 */
export function FaderRail({ control, look }: { control: VolumeControl; look: FaderLook }) {
  const { volume, held, width } = control;
  const levelStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (volume.get() - 1) * width.get() }] }));
  const capStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: volume.get() * width.get() - CAP_WIDTH / 2 }, { translateY: held.get() }],
  }));
  const litStyle = useAnimatedStyle(() => ({ opacity: held.get() }));
  useVolumeDetents(control);
  return (
    <View style={faderStyles.box}>
      <VolumeTouch control={control} style={faderStyles.rail}>
        <View style={faderStyles.ticks}>
          {FADER_TICKS.map((long, index) => (
            <View key={index} style={[faderStyles.tick, look.tick, long && [faderStyles.tickLong, look.tickLong]]} />
          ))}
        </View>
        <View style={[faderStyles.slot, look.slot]}>
          <Animated.View style={[faderStyles.level, look.level, levelStyle]} />
        </View>
        <Animated.View pointerEvents="none" style={[faderStyles.cap, look.cap, capStyle]}>
          <View style={[faderStyles.index, look.index]} />
          <Animated.View style={[faderStyles.index, faderStyles.indexLit, look.indexLit, litStyle]} />
        </Animated.View>
      </VolumeTouch>
    </View>
  );
}

const faderStyles = StyleSheet.create({
  box: { flex: 1, height: FADER_H, paddingHorizontal: CAP_WIDTH / 2 },
  rail: { flex: 1, justifyContent: 'center' },
  ticks: { position: 'absolute', left: 0, right: 0, top: 22, flexDirection: 'row', justifyContent: 'space-between' },
  tick: { width: 1, height: 3 },
  tickLong: { height: 5 },
  slot: { height: 8, borderRadius: 4, overflow: 'hidden' },
  level: { position: 'absolute', left: 0, top: 3, width: '100%', height: 2, borderRadius: 1 },
  cap: { position: 'absolute', left: 0, top: 3, width: CAP_WIDTH, height: 24, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  index: { width: 2, height: 12, borderRadius: 1 },
  indexLit: { position: 'absolute' },
});

const lampStyles = StyleSheet.create({
  row: { flex: 1, height: 10, flexDirection: 'row', gap: LAMP_GAP },
  lamp: { flex: 1 },
  window: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  lit: { ...StyleSheet.absoluteFill, flexDirection: 'row', gap: LAMP_GAP },
});
