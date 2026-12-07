import { useLayoutEffect, type ComponentRef, type RefObject } from 'react';
import type { View } from 'react-native';

/**
 * Hands a view's first size (whole points) to `onSize` as it mounts, ahead of onLayout, which right after a
 * skin switch in Expo Go came over a second late. Layout can be read here (New Architecture), but state set
 * here still renders only after the new skin's effects have run: for the very first frame, start from
 * useRememberedSize. Keep onLayout too: it follows later size changes.
 */
export function useFirstLayout(ref: RefObject<ComponentRef<typeof View> | null>, onSize: (width: number, height: number) => void) {
  useLayoutEffect(() => {
    const view = ref.current;
    // offset sizes leave transforms out (the player's card scales as it opens), as onLayout does.
    // Either side: a spacer can be zero wide and still have the height that is wanted.
    if (view && (view.offsetWidth > 0 || view.offsetHeight > 0)) {
      onSize(view.offsetWidth, view.offsetHeight);
    }
    // Once, as the view first appears: onLayout follows from there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
