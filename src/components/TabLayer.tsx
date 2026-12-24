import { createContext, memo, useContext, useLayoutEffect, useState, type ReactNode, type RefObject } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { HideView } from '../../modules/muse-audio-metadata/views';
import { useAppStyles } from '../theme/styles';
import { EASE_OUT } from '../motion/motion';

/** One dissolve, either way. Search's own fade (MuseApp PAGE_FADE, SEARCH_FADE_OUT) matches it. */
const FADE = { duration: 180, easing: EASE_OUT };

/**
 * False while a page cannot be seen (a hidden tab, or under the full
 * player), so looping animations on it rest instead of drawing every frame.
 */
export const PageVisible = createContext(true);

type Props = {
  active: boolean;
  /** Mount now while hidden, so the first visit is instant too. */
  warm?: boolean;
  /**
   * Non-zero while a page swipe commits. A swiped page already slid away, so
   * it vanishes at once; after a tap it dissolves over the new page. Read in
   * the effect, which runs before the parent's effect clears it.
   */
  swipe?: RefObject<number>;
  /** This page's place in the stack, bottom first: render order, never changed. */
  order: number;
  /** The switch in progress: the place of the page leaving and of the page arriving. */
  from: number;
  to: number;
  children: ReactNode;
};

/**
 * One tab's page. It mounts the first time it shows (or when warm) and then
 * stays mounted while hidden, so coming back costs no rebuild and keeps the
 * scroll spot.
 *
 * A switch never dips through the empty background: of the two pages, the
 * upper one dissolves while the lower one stays whole. Leaving from above, the
 * old page dissolves away over the new one; arriving from above, the new page
 * dissolves in over the old one, which leaves once it is covered. Pages are
 * opaque, so both look the same. The stack order never changes: a zIndex swap
 * made React Native detach and re-attach whole pages on every switch (about
 * 30 ms of main thread a tap). Once it has faded, a hidden page also leaves
 * drawing (HideView), so the render thread stops walking it on every frame.
 */
function TabLayerBase({ active, warm = false, swipe, order, from, to, children }: Props) {
  const styles = useAppStyles();
  const reduceMotion = useReducedMotion();
  const visible = useContext(PageVisible) && active;
  const [hasMounted, setHasMounted] = useState(active);
  if ((active || warm) && !hasMounted) {
    setHasMounted(true);
  }
  const opacity = useSharedValue(active ? 1 : 0);
  // True once a hidden page has finished fading out. A page warmed while
  // hidden starts false too, so it is drawn once (see-through) before it
  // leaves drawing, and its first visit stays instant.
  const [faded, setFaded] = useState(false);
  if (active && faded) {
    setFaded(false);
  }
  // In the commit itself: a plain effect waits until every page's own effects have run, and the page showed that much later.
  useLayoutEffect(() => {
    const instant = reduceMotion || (swipe?.current ?? 0) !== 0;
    if (active) {
      // Above the page it replaces, it dissolves in; below, it is there at once.
      opacity.set(!instant && order > from ? withTiming(1, FADE) : 1);
      return;
    }
    if (!hasMounted) {
      // Nothing to hide yet; the countdown starts when a warm page mounts.
      return;
    }
    if (instant) {
      opacity.set(0);
      const frame = requestAnimationFrame(() => setFaded(true));
      return () => cancelAnimationFrame(frame);
    }
    const leave = (finished?: boolean) => {
      'worklet';
      // Not when the page came back mid-fade.
      if (finished) {
        scheduleOnRN(setFaded, true);
      }
    };
    // Above the new page it dissolves away; below, it stays whole until the new page covers it.
    opacity.set(order > to ? withTiming(0, FADE, leave) : withDelay(FADE.duration, withTiming(0, { duration: 0 }, leave)));
    // Only the moment of leaving (or of a warm mount) matters, not later changes to reduceMotion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, opacity, hasMounted]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  if (!hasMounted) {
    return null;
  }
  return (
    <Animated.View
      pointerEvents={active ? 'auto' : 'none'}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
      style={[StyleSheet.absoluteFill, styles.screen, fadeStyle]}
    >
      <HideView hidden={!active && faded} style={StyleSheet.absoluteFill}>
        <PageVisible.Provider value={visible}>{children}</PageVisible.Provider>
      </HideView>
    </Animated.View>
  );
}

// A hidden page skips re-renders until it shows again, so typing in search
// or a song change does not rebuild every tab behind the current one.
export const TabLayer = memo(
  TabLayerBase,
  (prev, next) => !prev.active && !next.active && prev.warm === next.warm,
);
