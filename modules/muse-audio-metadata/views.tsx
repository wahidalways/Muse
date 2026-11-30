import { requireNativeView } from 'expo';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { ComponentType } from 'react';
import { View, type ViewProps } from 'react-native';

type HideViewProps = ViewProps & {
  /** Out of drawing (Android INVISIBLE) while still mounted and laid out. */
  hidden: boolean;
};

/** Expo Go has no Muse native views: a plain View there, always drawn. */
function PlainHideView({ hidden: _hidden, ...props }: HideViewProps) {
  return <View {...props} />;
}

/** A page that can leave drawing without unmounting (MuseViewsModule.kt). */
export const HideView: ComponentType<HideViewProps> = requireOptionalNativeModule('MuseViews')
  ? requireNativeView<HideViewProps>('MuseViews')
  : PlainHideView;
