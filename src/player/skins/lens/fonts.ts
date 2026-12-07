/**
 * Font files the Lens skin uses, loaded once at startup: { fontFamily: require('…ttf') }.
 * Static Roboto Flex instances (React Native cannot use its variable axes). The "Dark" ones
 * have a lower grade: light text on true black looks heavier, so dark mode thins it a touch.
 */
export const FONTS: Record<string, number> = {
  'RobotoFlex-Regular': require('../../../../assets/fonts/RobotoFlex-Regular.ttf'),
  'RobotoFlex-Medium': require('../../../../assets/fonts/RobotoFlex-Medium.ttf'),
  'RobotoFlex-SemiBold': require('../../../../assets/fonts/RobotoFlex-SemiBold.ttf'),
  'RobotoFlex-MediumDark': require('../../../../assets/fonts/RobotoFlex-MediumDark.ttf'),
  'RobotoFlex-SemiBoldDark': require('../../../../assets/fonts/RobotoFlex-SemiBoldDark.ttf'),
};
