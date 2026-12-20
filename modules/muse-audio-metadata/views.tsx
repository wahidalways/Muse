import { requireNativeView } from 'expo';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { ComponentType } from 'react';
import { View, type ViewProps } from 'react-native';

type HideViewProps = ViewProps & {
  /** Out of drawing (Android INVISIBLE) while still mounted and laid out. */
  hidden: boolean;
  /** Clips its children to its edges, so a change inside repaints only this box (default off, as React Native). */
  clip?: boolean;
  /** Also out of drawing while its opacity is 0 (the closed player); `hidden` still wins. */
  hideAtZeroAlpha?: boolean;
  /** Keeps drawing at opacity 0 anyway, so the next fade-in does not record everything in its first frame. */
  warm?: boolean;
};

/** Expo Go has no Muse native views: a plain View there, always drawn. */
function PlainHideView({ hidden: _hidden, clip: _clip, hideAtZeroAlpha: _hideAtZeroAlpha, warm: _warm, ...props }: HideViewProps) {
  return <View {...props} />;
}

const museViews = requireOptionalNativeModule<{ setPerfFlag(name: string, on: boolean): void }>('MuseViews');

/** A page that can leave drawing without unmounting (MuseViewsModule.kt). */
export const HideView: ComponentType<HideViewProps> = museViews
  ? requireNativeView<HideViewProps>('MuseViews')
  : PlainHideView;

/** Tells native code whether a round-two fix is on (src/perf/round2.ts). Nothing to tell in Expo Go. */
export function setPerfFlag(name: string, on: boolean) {
  museViews?.setPerfFlag(name, on);
}
