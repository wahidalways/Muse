/**
 * Font files the Instrument skin uses, loaded once at startup: { fontFamily: require('…ttf') }.
 * Static cuts of Archivo's width axis (React Native cannot use variable axes): semi-condensed
 * for content, semi-expanded for engraved legends, expanded for the format badge. Martian Mono
 * is for numbers only, so it keeps just ASCII and a few signs.
 */
export const FONTS: Record<string, number> = {
  'Archivo-SemiCondensedSemiBold': require('../../../../assets/fonts/Archivo-SemiCondensedSemiBold.ttf'),
  'Archivo-Regular': require('../../../../assets/fonts/Archivo-Regular.ttf'),
  'Archivo-SemiExpandedMedium': require('../../../../assets/fonts/Archivo-SemiExpandedMedium.ttf'),
  'Archivo-ExpandedBold': require('../../../../assets/fonts/Archivo-ExpandedBold.ttf'),
  'MartianMono-SemiCondensed': require('../../../../assets/fonts/MartianMono-SemiCondensed.ttf'),
};
