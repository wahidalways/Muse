import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { EASE_OUT } from '../motion/motion';

type From = { opacity?: number; x?: number; y?: number; scale?: number };

/**
 * Comes in from `from` as it mounts (a new key plays it again), as a plain animated style.
 * Not a Reanimated layout animation (`entering`): in the design rails, Reanimated 4.7 can mount
 * one in the middle of Android's draw while the rail settles, and ColorOS phones (OnePlus, Oppo,
 * Realme) crash with an NPE in ViewGroup.dispatchGetDisplayList (Muse 1.7, What's new › Try it).
 */
export function Appear({ from, duration, delay = 0, style, children }: { from: From; duration: number; delay?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.set(withDelay(delay, withTiming(1, { duration, easing: EASE_OUT })));
  }, [delay, duration, shown]);
  const { opacity = 1, x = 0, y = 0, scale = 1 } = from;
  const look = useAnimatedStyle(() => {
    const p = shown.get();
    return {
      opacity: opacity + (1 - opacity) * p,
      transform: [{ translateX: x * (1 - p) }, { translateY: y * (1 - p) }, { scale: scale + (1 - scale) * p }],
    };
  });
  return <Animated.View style={[style, look]}>{children}</Animated.View>;
}
