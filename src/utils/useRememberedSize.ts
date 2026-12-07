import { useCallback, useState } from 'react';
import { Dimensions } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';

const lastSizes = new Map<string, number>();

/** Sizes that match across skins: the full player's seek bars all run the content's width. */
export type SizeFamily = {
  name: string;
  share?: number;
  /** The size before any in the family is measured. */
  estimate?: () => number;
};

/**
 * A measured size (a seek bar's width, a cover area's height), as state and as a shared value, starting at the
 * last one measured under `key` this session. A view mounted again (a skin switch, the player opening) then
 * draws right in its first frame: a shared value created with the size has it on the UI thread at once, while
 * one set later from JS waits until JS is free, which in Expo Go was over half a second after a skin switch.
 *
 * A key never measured yet starts from its `family`'s last size (times `share`), or the family's estimate, so the
 * first switch to a skin in a session (or after a reload) draws its seek bar at once too, instead of leaving it
 * blank until layout. Layout then corrects it in place.
 */
export function useRememberedSize(key: string, family?: SizeFamily) {
  const [size, setSize] = useState(
    () => lastSizes.get(key) ?? (family ? (lastSizes.get(family.name) ?? family.estimate?.() ?? 0) * (family.share ?? 1) : 0),
  );
  const value = useSharedValue(size);
  const familyName = family?.name;
  const share = family?.share ?? 1;
  const onSize = useCallback(
    (next: number) => {
      if (next > 0) {
        lastSizes.set(key, next);
        if (familyName) {
          lastSizes.set(familyName, next / share);
        }
      }
      value.set(next);
      // Under half a point is the rounding between a first-frame read and onLayout: not worth a redraw.
      setSize((current) => (Math.abs(current - next) < 0.5 ? current : next));
    },
    [familyName, key, share, value],
  );
  return { size, value, onSize };
}

/** The full player's seek bars, whichever skin draws them: the sheet's width inside its 24 dp sides. */
export const PLAYER_SEEK: SizeFamily = { name: 'player-seek', estimate: () => Dimensions.get('window').width - 48 };
