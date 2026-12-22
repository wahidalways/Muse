import { useContext, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { PLAY_STEP_MS, usePlayStep } from '../motion/playStep';
import { useAppStyles } from '../theme/styles';
import { PageVisible } from './TabLayer';
import { RepaintBox } from './RepaintBox';

/** Each bar bounces at its own pace (ms up, then as long down) so the three never move in step. */
const BAR_SPEEDS = [420, 560, 360];
const REST = 0.3;

/** Three small bars that bounce while music plays and rest when paused or out of sight. */
export function EqualizerBars({ playing, size = 12, color }: { playing: boolean; size?: number; /** The accent unless set. */ color?: string }) {
  const visible = useContext(PageVisible);
  const reduceMotion = useReducedMotion();
  const moving = playing && visible;
  // On the shared play grid (motion/playStep): they step on the same frames as the record and the line.
  const step = usePlayStep(moving && !reduceMotion);
  // 0 at rest, 1 bouncing: the bars glide between the two.
  const motion = useSharedValue(0);
  useEffect(() => {
    // Out of sight (the player over the page, or another tab) they take their place at once: gliding there
    // redrew the whole receding app, and blurred the glass again, every frame of the player's slide.
    motion.set(visible ? withTiming(playing ? 1 : 0, { duration: 200 }) : playing ? 1 : 0);
  }, [motion, playing, visible]);

  return (
    // The bars bounce inside their own box, so each step repaints only them. They sit in a view inside it
    // (RepaintBox explains why), or on Home each step blurred the glass bar again.
    <RepaintBox accessible={false}>
      <View collapsable={false} style={[barStyles.row, { height: size }]}>
        {BAR_SPEEDS.map((speed, index) => (
          <Bar key={index} step={step} motion={motion} speed={speed} height={size} color={color} />
        ))}
      </View>
    </RepaintBox>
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

function Bar({ step, motion, speed, height, color }: { step: SharedValue<number>; motion: SharedValue<number>; speed: number; height: number; color?: string }) {
  const styles = useAppStyles();
  const style = useAnimatedStyle(() => ({
    // The clock stands at 0 with Android's animations off: a moment later in the bounce, the bars stand at three heights.
    transform: [{ scaleY: REST + (bounceAt(step.get() * PLAY_STEP_MS || 250, speed) - REST) * motion.get() }],
  }));

  return <Animated.View style={[styles.chartFill, barStyles.bar, { height }, color !== undefined && { backgroundColor: color }, style]} />;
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
