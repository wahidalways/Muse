import { useContext, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useAppStyles } from '../theme/styles';
import { PageVisible } from './TabLayer';

/** Each bar bounces at its own pace (ms up, then as long down) so the three never move in step. */
const BAR_SPEEDS = [420, 560, 360];
const REST = 0.3;
/**
 * The bars step this often rather than every frame. Under the glass blur any change redraws the
 * whole screen, so bars moving every frame kept the phone redrawing 120 times a second (load test,
 * 2026-12-09); 20 steps a second, each a pixel or two at these sizes, look the same.
 */
const STEP_MS = 50;
/** One turn of the shared clock: a multiple of every bar's bounce (2 × speed), so the loop is seamless. */
const LOOP_MS = 10080;

/** Three small bars that bounce while music plays and rest when paused or out of sight. */
export function EqualizerBars({ playing, size = 12 }: { playing: boolean; size?: number }) {
  const visible = useContext(PageVisible);
  const moving = playing && visible;
  const clock = useSharedValue(0);
  // 0 at rest, 1 bouncing: the bars glide between the two.
  const motion = useSharedValue(0);

  useEffect(() => {
    if (moving) {
      clock.set(0);
      clock.set(withRepeat(withTiming(LOOP_MS, { duration: LOOP_MS, easing: Easing.linear, reduceMotion: ReduceMotion.System }), -1));
    } else {
      cancelAnimation(clock);
    }
    motion.set(withTiming(moving ? 1 : 0, { duration: 200 }));
    return () => cancelAnimation(clock);
  }, [clock, motion, moving]);

  // The clock reports every frame; this changes only once a step.
  const step = useDerivedValue(() => Math.floor(clock.get() / STEP_MS) * STEP_MS);

  return (
    <View style={[barStyles.row, { height: size }]} accessible={false}>
      {BAR_SPEEDS.map((speed, index) => (
        <Bar key={index} step={step} motion={motion} speed={speed} height={size} />
      ))}
    </View>
  );
}

/** A bar's height at a time on the clock: up from a quarter to full and back, eased at both ends. */
function bounceAt(time: number, speed: number) {
  'worklet';
  const phase = (time % (2 * speed)) / speed;
  const x = phase < 1 ? phase : 2 - phase;
  const eased = x < 0.5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2;
  return 0.25 + 0.75 * eased;
}

function Bar({ step, motion, speed, height }: { step: SharedValue<number>; motion: SharedValue<number>; speed: number; height: number }) {
  const styles = useAppStyles();
  const style = useAnimatedStyle(() => ({
    transform: [{ scaleY: REST + (bounceAt(step.get(), speed) - REST) * motion.get() }],
  }));

  return <Animated.View style={[styles.chartFill, barStyles.bar, { height }, style]} />;
}

const barStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
  },
  bar: {
    width: 3,
    borderRadius: 2,
    transformOrigin: 'bottom',
  },
});
