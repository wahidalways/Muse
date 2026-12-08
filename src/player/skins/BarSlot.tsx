import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

/** For a slot's unseen resting copy: it is never pressed. */
export const noop = () => {};

/**
 * Holds a bar button's resting width (an unseen copy at rest), with the live button centred over it: a longer label
 * (1.25×, 29:59, Song end) grows the button both ways into the space around it, and its neighbours never slide.
 */
export function BarSlot({ rest, children }: { rest: ReactNode; children: ReactNode }) {
  return (
    <View style={styles.slot}>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={styles.ghost}>
        {rest}
      </View>
      <View style={styles.slotted}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  ghost: {
    opacity: 0,
  },
  // Out of the row's flow, so its width never moves the others; measured at its full width, centred on the slot.
  slotted: {
    position: 'absolute',
  },
});
