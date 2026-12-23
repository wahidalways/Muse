// Runs React Native's own press code: a tap must count although the button's stored position is out of date.
// Muse's animations move views without telling that store for up to 1.5 s, and React Native then took a finger
// that slipped a little for one that had left the button (patches/react-native+*.patch). Run: node scripts/check-press.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const file = require.resolve('react-native/package.json').replace('package.json', 'Libraries/Pressability/Pressability.js');
const { code } = require('@babel/core').transformSync(readFileSync(file, 'utf8'), {
  filename: file, babelrc: false, configFile: false, presets: [[require.resolve('@react-native/babel-preset'), { enableBabelRuntime: false }]],
});
const stubs = {
  Platform: { OS: 'android' },
  Rect: { normalizeRect: (rect) => (typeof rect === 'number' ? { top: rect, left: rect, bottom: rect, right: rect } : rect) },
  SoundManager: { playTouchSound() {} },
  ReactNativeFeatureFlags: { shouldPressibilityUseW3CPointerEventsForHover: () => false },
  HoverState: { isHoverEnabled: () => false },
  PressabilityPerformanceEventEmitter: { emitEvent() {} },
};
const module = { exports: {} };
new Function('module', 'exports', 'require', code)(module, module.exports, (name) => {
  if (name === 'invariant') return require(name);
  const stub = stubs[name.split('/').at(-1)] ?? {};
  return { __esModule: true, default: stub, ...stub };
});
const Pressability = module.exports.default;

/** A finger lands at `path[0]`, moves through the rest and lifts; the button's stored position is `top`. */
function tap(path, top) {
  let presses = 0;
  const button = { measure: (done) => done(0, 0, 44, 44, 100, top) };
  const on = new Pressability({ onPress: () => presses++ }).getEventHandlers();
  const event = ([pageX, pageY]) => ({ currentTarget: button, persist() {}, nativeEvent: { pageX, pageY, changedTouches: [], touches: [] } });
  on.onResponderGrant(event(path[0]));
  path.slice(1).forEach((point) => on.onResponderMove(event(point)));
  on.onResponderRelease(event(path.at(-1)));
  return presses;
}
// The button is really at 100, 600 to 144, 644.
assert.equal(tap([[120, 620]], 600), 1, 'a still tap');
assert.equal(tap([[120, 620], [122, 623]], 600), 1, 'a small slip');
assert.equal(tap([[120, 620], [122, 623]], 1500), 1, 'a small slip, the stored position still off screen');
assert.equal(tap([[120, 620], [122, 623]], 540), 1, 'a small slip, the stored position a little off');
assert.equal(tap([[120, 620], [120, 760]], 600), 0, 'slid off the button: no press');
assert.equal(tap([[120, 620], [120, 760], [121, 622]], 600), 1, 'slid off and back');
assert.equal(tap([[120, 620], [120, 760]], 1500), 0, 'slid away, the stored position off');
console.log('press checks passed');
