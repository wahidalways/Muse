/**
 * The volume slider's workings, shared by every look (VolumeSlider.tsx and the skins' own): the phone's volume,
 * the strip a finger moves it on, and the speaker. Kept apart from the looks so a skin's look can use it
 * without the two files importing each other.
 */
import { memo, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { addMediaVolumeListener, getMediaVolume, setMediaVolume } from '../../modules/muse-audio-metadata';
import { hapticImpact, hapticSelection } from '../utils/haptics';

/** The phone sets volume in steps (often 15); sending more often than this is wasted. */
const SEND_STEP = 0.02;
/** How long the look under a finger takes to come and go. */
const HOLD_MS = 180;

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
  const width = useSharedValue(0);
  const isDragging = useSharedValue(false);
  const lastSent = useSharedValue(-1);

  // Follows the system volume only while shown: the observer wakes on every system setting change.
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
      setPercent(Math.round(next * 100));
      // The buttons move the slider, except under a finger.
      if (!isDragging.get()) {
        volume.set(withTiming(next, { duration: 120 }));
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      subscription.remove();
    };
  }, [active, isDragging, volume]);

  const setFromTouch = (x: number) => {
    'worklet';
    const total = width.get();
    if (total <= 0) {
      return;
    }
    const ratio = Math.min(1, Math.max(0, x / total));
    volume.set(ratio);
    if (Math.abs(ratio - lastSent.get()) >= SEND_STEP || ratio === 0 || ratio === 1) {
      lastSent.set(ratio);
      scheduleOnRN(writeVolume, ratio);
    }
  };
  const drag = usePanGesture({
    minDistance: 0,
    hitSlop: { top: 14, bottom: 14 },
    onBegin: (event) => {
      'worklet';
      isDragging.set(true);
      held.set(withTiming(1, { duration: HOLD_MS }));
      setFromTouch(event.x);
    },
    onUpdate: (event) => {
      'worklet';
      setFromTouch(event.x);
    },
    onFinalize: () => {
      'worklet';
      isDragging.set(false);
      held.set(withTiming(0, { duration: HOLD_MS }));
    },
  });
  const step = (delta: number) => writeVolume(Math.min(1, Math.max(0, percent / 100 + delta)));
  return { shown: initial !== null, percent, volume, held, dragging: isDragging, width, drag, step };
}

export type VolumeControl = {
  percent: number;
  /** 0 to 1: under a finger, where it is; otherwise the phone's volume. */
  volume: SharedValue<number>;
  /** 0 to 1 while a finger is down, eased, for the look under the finger. */
  held: SharedValue<number>;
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
  const dragging = useSharedValue(false);
  const width = useSharedValue(0);
  return children({ percent: Math.round(level * 100), volume, held, dragging, width, drag: null, step: noop });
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
/**
 * The fader's shapes. Key: Instrument's, a square key cap on an 8 dp slot with the level a line inside it. Console:
 * every other skin's, a tall slim cap on a 3 dp groove lit up to it, ticks above and below. The rail is inset by
 * half the cap, so the cap stops at the ends.
 */
const CAP_WIDTH = { key: 22, console: 14 } as const;
export type FaderShape = keyof typeof CAP_WIDTH;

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
 * Bar: a fader. A slot with the level lit, a cap riding it and a tick every 10%; under a finger the cap presses in,
 * its index lights, and each tick passed clicks like a detent (firmer at 0, 50 and 100). 30 tall, so it sits in a
 * 24 row's middle.
 */
export function FaderRail({ control, look, shape = 'key' }: { control: VolumeControl; look: FaderLook; shape?: FaderShape }) {
  const { volume, held, dragging, width } = control;
  const capWidth = CAP_WIDTH[shape];
  const slim = shape === 'console';
  const levelStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (volume.get() - 1) * width.get() }] }));
  const capStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: volume.get() * width.get() - capWidth / 2 }, { translateY: held.get() }],
  }));
  const litStyle = useAnimatedStyle(() => ({ opacity: held.get() }));
  // Only under a finger: the phone's buttons, and the level settling after a lift, move it silently.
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
  const ticks = (style: StyleProp<ViewStyle>) => (
    <View style={style}>
      {FADER_TICKS.map((long, index) => (
        <View key={index} style={[faderStyles.tick, look.tick, long && [faderStyles.tickLong, look.tickLong]]} />
      ))}
    </View>
  );
  return (
    <View style={[faderStyles.box, { paddingHorizontal: capWidth / 2 }]}>
      <VolumeTouch control={control} style={faderStyles.rail}>
        {slim && ticks([faderStyles.ticks, faderStyles.ticksAbove])}
        {ticks(faderStyles.ticks)}
        <View style={[faderStyles.slot, slim && faderStyles.groove, look.slot]}>
          <Animated.View style={[faderStyles.level, slim && faderStyles.grooveLevel, look.level, levelStyle]} />
        </View>
        <Animated.View pointerEvents="none" style={[faderStyles.cap, slim && faderStyles.consoleCap, { width: capWidth }, look.cap, capStyle]}>
          <View style={[faderStyles.index, slim && faderStyles.consoleIndex, look.index]} />
          <Animated.View style={[faderStyles.index, slim && faderStyles.consoleIndex, faderStyles.indexLit, look.indexLit, litStyle]} />
        </Animated.View>
      </VolumeTouch>
    </View>
  );
}

const faderStyles = StyleSheet.create({
  box: { flex: 1, height: FADER_H },
  rail: { flex: 1, justifyContent: 'center' },
  ticks: { position: 'absolute', left: 0, right: 0, top: 22, flexDirection: 'row', justifyContent: 'space-between' },
  // Above the groove, their feet on one line.
  ticksAbove: { top: 3, height: 5, alignItems: 'flex-end' },
  tick: { width: 1, height: 3 },
  tickLong: { height: 5 },
  slot: { height: 8, borderRadius: 4, overflow: 'hidden' },
  groove: { height: 3, borderRadius: 1.5 },
  level: { position: 'absolute', left: 0, top: 3, width: '100%', height: 2, borderRadius: 1 },
  grooveLevel: { top: 0, height: 3, borderRadius: 1.5 },
  cap: { position: 'absolute', left: 0, top: 3, height: 24, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  consoleCap: { top: 1, height: 28, borderRadius: 4 },
  index: { width: 2, height: 12, borderRadius: 1 },
  consoleIndex: { height: 14 },
  indexLit: { position: 'absolute' },
});

const lampStyles = StyleSheet.create({
  row: { flex: 1, height: 10, flexDirection: 'row', gap: LAMP_GAP },
  lamp: { flex: 1 },
  window: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  lit: { ...StyleSheet.absoluteFill, flexDirection: 'row', gap: LAMP_GAP },
});
