// Expo's Metro config, with one change: modules start on first use instead of
// all at launch (inline requires). Muse's bundle has about 1,500 modules and
// most screens are not needed for the first frame.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.transformer.getTransformOptions = async () => ({
  transform: {
    experimentalImportSupport: true,
    inlineRequires: true,
  },
});

module.exports = config;
