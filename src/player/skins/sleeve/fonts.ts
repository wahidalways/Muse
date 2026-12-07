/**
 * Font files the Sleeve skin uses, loaded once at startup: { fontFamily: require('…ttf') }.
 * Static instances of Archivo and Newsreader (React Native cannot use variable axes).
 */
export const FONTS: Record<string, number> = {
  'Archivo-SemiExpandedSemiBold': require('../../../../assets/fonts/Archivo-SemiExpandedSemiBold.ttf'),
  'Archivo-SemiBold': require('../../../../assets/fonts/Archivo-SemiBold.ttf'),
  'Archivo-CondensedExtraBold': require('../../../../assets/fonts/Archivo-CondensedExtraBold.ttf'),
  'Newsreader-Regular': require('../../../../assets/fonts/Newsreader-Regular.ttf'),
  'Newsreader-Italic': require('../../../../assets/fonts/Newsreader-Italic.ttf'),
};

/** The type pairing: a wide grotesque for titles, Archivo for labels, Newsreader for the words around them. */
export const TYPE = {
  title: 'Archivo-SemiExpandedSemiBold',
  sans: 'Archivo-SemiBold',
  stamp: 'Archivo-CondensedExtraBold',
  serif: 'Newsreader-Regular',
  italic: 'Newsreader-Italic',
} as const;
