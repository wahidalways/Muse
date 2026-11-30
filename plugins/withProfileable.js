/**
 * Lets `adb shell` profile the release app (Perfetto heapprofd, simpleperf),
 * so memory and CPU can be measured on a connected phone. It changes nothing
 * for users and gives no access to other apps; only someone with adb on the
 * phone can use it.
 * https://developer.android.com/guide/topics/manifest/profileable-element
 */
const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withProfileable(config) {
  return withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (app) {
      app.profileable = [{ $: { 'android:shell': 'true' } }];
    }
    return mod;
  });
};
