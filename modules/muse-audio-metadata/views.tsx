import { requireNativeView } from 'expo';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { ComponentType } from 'react';
import { View, type ViewProps } from 'react-native';

type HideViewProps = ViewProps & {
  /** Out of drawing while still mounted and laid out. */
  hidden: boolean;
  /**
   * On: clips its children to its edges, so a change inside repaints only this box.
   * Off: they may reach past its edges, as in React Native. Left out, Expo's own view still cuts them there.
   */
  clip?: boolean;
  /** Also out of drawing while its opacity is 0 (the closed player). */
  hideAtZeroAlpha?: boolean;
};

/** Expo Go has no Muse native views: a plain View there, always drawn. */
function PlainHideView({ hidden: _hidden, clip: _clip, hideAtZeroAlpha: _hideAtZeroAlpha, ...props }: HideViewProps) {
  return <View {...props} />;
}

const museViews = requireOptionalNativeModule('MuseViews');

/** A page that can leave drawing without unmounting (MuseViewsModule.kt). */
export const HideView: ComponentType<HideViewProps> = museViews
  ? requireNativeView<HideViewProps>('MuseViews')
  : PlainHideView;
