import { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { RepaintBox } from './RepaintBox';

/** Reading speed for the mini player's letters, in points per second. Bigger letters move faster, to pass as many a second. */
const SCROLL_SPEED = 32;
/** The mini player's letter size, which SCROLL_SPEED is for. */
const SCROLL_LETTERS = 15;
/** Rest before each pass, so the start of the title can be read. */
const PAUSE_MS = 2000;
/** Space between the end of the title and its next copy. */
const GAP = 48;
/** Each pass eases in over this distance and time, so it sets off gently instead of jerking into motion. */
const EASE_IN_DISTANCE = 12;
const EASE_IN_MS = 600;
/** Stopping mid-pass glides back to the start this fast, instead of jumping. */
const RETURN_MS = 380;
/** Width of the soft fade at each edge (with `fadeColor`). */
const FADE = 18;
/** The least time between two moves: 60 a second, with 2 ms of slack for a frame that lands a little early. */
const MIN_STEP_MS = 1000 / 60 - 2;

/**
 * One line of text that scrolls when it is too long to fit, so the whole
 * title can be read. Short text stays still. It loops seamlessly with a
 * second copy, resting at the start between passes, and runs on the UI
 * thread. Each pass sets off gently; when it stops (paused, hidden), it glides
 * back to the start and the line ends in "…". With reduced motion on, long
 * text wraps onto two lines instead.
 */
export function MarqueeText({
  text,
  style,
  paused = false,
  passes,
  fadeColor,
}: {
  text: string;
  style: StyleProp<TextStyle>;
  /** Stops scrolling, for example while the view is hidden, so no frames are drawn. */
  paused?: boolean;
  /** Rests with "…" after this many passes, until the text changes or it is paused and resumes. Leave out to scroll on. */
  passes?: number;
  /** The solid colour behind the text: the scrolling line then fades out softly at the edges. Leave out on glass or pictures. */
  fadeColor?: string;
}) {
  const reduceMotion = useReducedMotion();
  const [containerWidth, setContainerWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const offset = useSharedValue(0);
  const [isRested, setRested] = useState(false);
  const [lastRun, setLastRun] = useState({ text, paused });
  if (lastRun.text !== text || lastRun.paused !== paused) {
    setLastRun({ text, paused });
    setRested(false);
  }
  const tooLong = containerWidth > 0 && textWidth > containerWidth + 1;
  const overflows = !paused && !reduceMotion && tooLong && !isRested;
  const distance = textWidth + GAP;
  // At one speed for all sizes, Sleeve's 31-point titles passed at half the mini player's pace: 47 s for a long one.
  const pace = Math.max(1, (StyleSheet.flatten(style)?.fontSize ?? SCROLL_LETTERS) / SCROLL_LETTERS);

  // What is drawn: `offset` copied over at most 60 times a second while a pass runs. Under the glass each
  // move redraws the whole screen; at reading speed 60 a second looks the same as the screen's 120.
  const x = useSharedValue(0);
  const shownAt = useSharedValue(0);
  const copy = useFrameCallback(({ timestamp }) => {
    const now = offset.get();
    if (now !== x.get() && timestamp - shownAt.get() >= MIN_STEP_MS) {
      x.set(now);
      shownAt.set(timestamp);
    }
  }, false);

  useEffect(() => {
    cancelAnimation(offset);
    if (!overflows) {
      copy.setActive(false);
      // Asked of the pass, not of what is drawn: a pass that ended has jumped back to 0 even if no move showed it yet.
      const midPass = offset.get() !== 0;
      offset.set(0);
      // Back to the start: a glide if it stopped mid-pass, so the title never jumps.
      x.set(midPass ? withTiming(0, { duration: RETURN_MS, easing: Easing.out(Easing.cubic) }) : 0);
      return;
    }
    cancelAnimation(x);
    const easeIn = EASE_IN_DISTANCE * pace;
    const run = Math.max(0, distance - easeIn);
    offset.set(
      withRepeat(
        withSequence(
          withDelay(
            PAUSE_MS,
            withTiming(-easeIn, {
              duration: EASE_IN_MS,
              easing: Easing.in(Easing.quad),
              reduceMotion: ReduceMotion.Never,
            }),
          ),
          withTiming(-distance, {
            duration: (run / (SCROLL_SPEED * pace)) * 1000,
            easing: Easing.linear,
            // Reduced motion is handled above, by not scrolling at all.
            reduceMotion: ReduceMotion.Never,
          }),
          // The copy is now exactly where the title started: jump back
          // invisibly and go again.
          withTiming(0, { duration: 0, reduceMotion: ReduceMotion.Never }),
        ),
        passes ?? -1,
        false,
        (finished) => {
          // Cancelled runs report false; only a run that used up its passes rests.
          if (finished) {
            scheduleOnRN(setRested, true);
          }
        },
      ),
    );
    copy.setActive(true);
    return () => {
      cancelAnimation(offset);
      copy.setActive(false);
    };
  }, [copy, distance, offset, overflows, pace, passes, text, x]);

  const scrollStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }],
  }));
  // The left fade only while the title is moving, so its first letter is never dimmed at rest.
  const leftFadeStyle = useAnimatedStyle(() => ({ opacity: x.get() < -1 ? 1 : 0 }));

  if (reduceMotion) {
    return (
      <Text numberOfLines={2} style={style}>
        {text}
      </Text>
    );
  }

  return (
    <View
      accessible
      accessibilityLabel={text}
      onLayout={(event: LayoutChangeEvent) => setContainerWidth(event.nativeEvent.layout.width)}
    >
      {/*
        A horizontal ScrollView does not limit its content's width, so the
        text lays out at its full length and can be measured. It never
        scrolls itself; the row inside is moved with a transform.
      */}
      {/* The scrolling line moves inside its own box: each move repaints the line only. */}
      <RepaintBox>
      <ScrollView
        horizontal
        scrollEnabled={false}
        showsHorizontalScrollIndicator={false}
        importantForAccessibility="no-hide-descendants"
        style={tooLong && !overflows ? marqueeStyles.measureOnly : undefined}
      >
        <Animated.View style={[marqueeStyles.row, scrollStyle]}>
          <Text
            numberOfLines={1}
            style={style}
            onLayout={(event: LayoutChangeEvent) => setTextWidth(event.nativeEvent.layout.width)}
          >
            {text}
          </Text>
          {overflows && (
            <Text numberOfLines={1} style={[style, marqueeStyles.copy]}>
              {text}
            </Text>
          )}
        </Animated.View>
      </ScrollView>
      </RepaintBox>
      {/* Too long but resting: the same line, cut with "…" at the edge instead of mid-letter. */}
      {tooLong && !overflows && (
        <Text numberOfLines={1} ellipsizeMode="tail" style={[style, marqueeStyles.resting]} importantForAccessibility="no-hide-descendants">
          {text}
        </Text>
      )}
      {overflows && fadeColor && (
        <>
          <View
            pointerEvents="none"
            style={[marqueeStyles.fadeRight, { backgroundImage: `linear-gradient(to right, ${transparent(fadeColor)}, ${fadeColor})` }]}
          />
          <Animated.View
            pointerEvents="none"
            style={[marqueeStyles.fadeLeft, { backgroundImage: `linear-gradient(to left, ${transparent(fadeColor)}, ${fadeColor})` }, leftFadeStyle]}
          />
        </>
      )}
    </View>
  );
}

/** The same colour, fully see-through (#RRGGBB only; anything else fades to transparent black). */
function transparent(color: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}00` : 'transparent';
}

const marqueeStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
  },
  copy: {
    marginLeft: GAP,
  },
  // Still measured (for when scrolling resumes), but the cut "…" line shows instead.
  measureOnly: {
    opacity: 0,
  },
  resting: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
  },
  fadeRight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: FADE,
  },
  fadeLeft: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: FADE,
  },
});
