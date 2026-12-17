import { View, type ViewProps } from 'react-native';

import { HideView } from '../../modules/muse-audio-metadata/views';
import { fixOn } from '../perf/round2';

/**
 * Keeps a small part that moves while music plays (the bars, the mini line, a scrolling title, the record)
 * from repainting the whole screen: fix B, artifacts/performance/08.
 *
 * React Native's views never clip their children, so Android counts any change inside one as anywhere on
 * screen and repaints all of it. This box is a native view that clips (Muse's HideView with `clip`), so a
 * change inside it repaints only the box. It cuts off whatever it holds at its edges: make it hold all of it.
 */
export function RepaintBox(props: ViewProps) {
  return fixOn('B') ? <HideView hidden={false} clip {...props} /> : <View {...props} />;
}
