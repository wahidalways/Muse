import { useState } from 'react';
import { Dimensions } from 'react-native';
import {
  Easing,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  ReduceMotion,
} from 'react-native-reanimated';

/**
 * Shared motion values. Everything here runs on the UI thread through
 * Reanimated, so animations keep their frame rate while JS is busy.
 */

/** Strong ease-out for things entering, leaving or settling. */
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** The iOS sheet curve, used for the player sliding up and down. */
export const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);

/** Settle without overshoot. */
export const SETTLE_SPRING = {
  duration: 400,
  dampingRatio: 1,
  reduceMotion: ReduceMotion.System,
} as const;

/** Snap back after a drag. Pass the release velocity alongside. */
export const SNAP_BACK_SPRING = {
  duration: 400,
  dampingRatio: 0.8,
  reduceMotion: ReduceMotion.System,
} as const;

// ---- Flow: every touch answers with a spring (artifacts/flow-motion.html) ----

/** A press sinks fast, with no bounce, as the finger lands. */
export const PRESS_IN_SPRING = {
  duration: 160,
  dampingRatio: 1,
  reduceMotion: ReduceMotion.System,
} as const;

/** Lifting the finger: back with a little life. */
export const PRESS_OUT_SPRING = {
  duration: 420,
  dampingRatio: 0.55,
  reduceMotion: ReduceMotion.System,
} as const;

/** The one bit of delight: a heart filling. */
export const POP_SPRING = {
  duration: 450,
  dampingRatio: 0.45,
  reduceMotion: ReduceMotion.System,
} as const;

/** Something gliding to a new spot, like the tab lens or a switch: a hint of overshoot. */
export const GLIDE_SPRING = {
  duration: 420,
  dampingRatio: 0.72,
  reduceMotion: ReduceMotion.System,
} as const;


/**
 * Where a flick would come to rest if the finger kept decelerating, so a fast
 * short swipe commits and a slow long one does not.
 */
export function project(velocity: number, decelerationRate = 0.998): number {
  'worklet';
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/** The further past an edge, the less the element follows the finger. */
export function rubberband(
  overshoot: number,
  dimension: number,
  constant = 0.55,
): number {
  'worklet';
  return (
    (overshoot * dimension * constant) /
    (dimension + constant * Math.abs(overshoot))
  );
}

export function clamp(value: number, min: number, max: number): number {
  'worklet';
  return Math.min(max, Math.max(min, value));
}

// Layout animations follow the phone's reduce-motion setting by default.

/** A page pushed on top, as on iOS: it comes in from the right and settles on a spring (flow). */
export const PUSH_IN = FadeInRight.springify().duration(420).dampingRatio(0.86);
/** The page underneath, coming back after a pop: in from the left, on the same spring. */
export const POP_IN = FadeInLeft.springify().duration(420).dampingRatio(0.86);
/** How long a sheet takes to rise. */
export const SHEET_RISE_MS = 340;
/**
 * A bottom sheet rising on the iOS sheet curve; its backdrop fades. It moves
 * by transform, not SlideInDown's layout position: an Android modal re-lays
 * out just after it opens, and a layout slide snaps when that happens.
 */
export const SHEET_IN = FadeInDown.duration(SHEET_RISE_MS)
  .easing(EASE_SHEET)
  .withInitialValues({ opacity: 1, transform: [{ translateY: Dimensions.get('window').height }] });

/**
 * Whether `depth` (how many pages deep) last went up or down, for choosing
 * PUSH_IN or POP_IN. Null on first show, or after `scope` (such as the tab)
 * changes, so switching tabs does not slide.
 */
export function useNavDirection(depth: number, scope = ''): 'forward' | 'back' | null {
  const [nav, setNav] = useState({ depth, scope, direction: null as 'forward' | 'back' | null });
  if (nav.depth !== depth || nav.scope !== scope) {
    setNav({
      depth,
      scope,
      direction: nav.scope !== scope ? null : depth > nav.depth ? 'forward' : 'back',
    });
  }
  return nav.direction;
}
