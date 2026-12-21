import type { ViewProps } from 'react-native';

import { HideView } from '../../modules/muse-audio-metadata/views';

/**
 * Keeps a small part that moves while music plays (the bars, the mini line, a scrolling title, the record)
 * from repainting the whole screen: fix B, artifacts/performance/08.
 *
 * React Native's views never clip their children, so Android counts any change inside one as anywhere on
 * screen and repaints all of it. This box is a native view that clips (Muse's HideView with `clip`), so a
 * change inside it repaints only the box. It cuts off whatever it holds at its edges: make it hold all of it.
 *
 * Put the moving part in a plain view inside the box (`collapsable={false}`), not straight in it. The glass
 * draws the page a second time, and on that pass a changed view counts as changed everywhere up to the
 * nearest view that clips; the box makes its child clip, not itself (artifacts/performance/10, Home).
 */
export function RepaintBox(props: ViewProps) {
  return <HideView hidden={false} clip {...props} />;
}
