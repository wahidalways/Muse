// Runs the full player's real song-change hook (useSongChange, src/player/SongStage.tsx) under random swipes and taps on
// a fake clock: at rest the song on screen is the player's, back in its place and ready for the next swipe. A swipe back
// that only restarted the song used to leave the cover pushed aside, deaf to every swipe after. Run: node scripts/check-swipes.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const file = new URL('../src/player/SongStage.tsx', import.meta.url);
const { code } = require('@babel/core').transformSync(readFileSync(file, 'utf8'), {
  filename: 'SongStage.tsx', babelrc: false, configFile: false, presets: [[require.resolve('@react-native/babel-preset'), { enableBabelRuntime: false }]],
});

// ---- clock
let now = 0;
let nextId = 0;
const timers = new Map();
const later = (run, ms = 0) => (timers.set((nextId += 1), { at: now + ms, run, id: nextId }), nextId);
const settlePromises = () => new Promise((resolve) => setImmediate(resolve));
async function wait(ms) {
  await settlePromises();
  for (const end = now + ms; ; ) {
    const [next] = [...timers.values()].filter(({ at }) => at <= end).sort((a, b) => a.at - b.at || a.id - b.id);
    if (!next) {
      now = end;
      return;
    }
    now = next.at;
    timers.delete(next.id);
    next.run();
    await settlePromises();
  }
}

// ---- just enough React for one hook: state, refs, effects after each render, renders one at a time
let slots, at, effects, queuedRender, rerender;
const changed = (a, b) => !a || !b || a.some((value, index) => !Object.is(value, b[index]));
const effect = (list) => (run, deps) => {
  const slot = (slots[at] ??= {});
  at += 1;
  if (changed(slot.deps, deps)) {
    slot.deps = deps;
    effects[list].push(() => {
      slot.stop?.();
      slot.stop = run() ?? undefined;
    });
  }
};
const memo = (make, deps) => {
  const slot = (slots[at] ??= {});
  at += 1;
  if (changed(slot.deps, deps)) {
    Object.assign(slot, { deps, value: make() });
  }
  return slot.value;
};
const askRender = () => {
  queuedRender ??= later(() => {
    queuedRender = null;
    rerender();
  }, 8);
};
const react = {
  Component: class {},
  useRef: (value) => memo(() => ({ current: value }), []),
  useCallback: (run, deps) => memo(() => run, deps),
  useEffect: effect('late'),
  useLayoutEffect: effect('early'),
  useState: (first) => {
    const slot = memo(() => ({ value: first }), []);
    return [slot.value, (next) => {
      const value = typeof next === 'function' ? next(slot.value) : next;
      if (value !== slot.value) {
        slot.value = value;
        askRender();
      }
    }];
  },
};
let ready = () => true;
// Worklets run on the UI thread, in the order they were sent; a value set from React's side is sent there too.
let onUI = false;
const runOnUI = (run) => {
  onUI = true;
  run();
  onUI = false;
};
const toUI = (run) => (onUI ? run() : later(() => runOnUI(run), 2));
const shared = (value) => memo(() => ({ get: () => value, set: (next) => toUI(() => { value = next; }) }), []);
const stubs = {
  react,
  'react-native': { StyleSheet: { create: (styles) => styles }, View: 'View' },
  'react-native-gesture-handler': { usePanGesture: (config) => config },
  'react-native-reanimated': {
    default: { View: 'View' }, useSharedValue: shared, useAnimatedStyle: () => ({}), withTiming: (to) => to, withSpring: (to) => to, withDelay: (_, to) => to,
    Easing: { out: () => null, in: () => null, bezier: () => null, quad: null },
  },
  'react-native-worklets': { scheduleOnRN: (run, ...args) => later(() => run(...args), 2), scheduleOnUI: (run, ...args) => toUI(() => run(...args)) },
  '../components/AlbumArtwork': { artworkReady: () => ready(), preloadArtwork: () => new Promise((resolve) => later(resolve, 40)) },
  '../motion/motion': { EASE_OUT: null, SNAP_BACK_SPRING: {}, project: (speed) => speed * 0.2 },
  '../utils/haptics': { hapticImpact: () => {} },
};
const module = { exports: {} };
new Function('module', 'exports', 'require', 'setTimeout', 'clearTimeout', code)(
  module, module.exports, (name) => stubs[name] ?? require(name), later, (id) => timers.delete(id),
);

/** A player of `count` songs. As PlaybackController: Previous restarts a song past 3 s, and a long song opens where it was left. */
function open(count, startsAt) {
  timers.clear();
  slots = [];
  queuedRender = null;
  const songs = Array.from({ length: count }, (_, index) => ({ id: `s${index}`, startsAt: startsAt(index) }));
  const player = { index: 0, time: songs[0].startsAt };
  const trackAfterSkip = (direction) =>
    count < 2 || (direction === -1 && player.time > 3) ? null : songs[(player.index + direction + count) % count];
  const move = (direction) => () => {
    if (!trackAfterSkip(direction)) {
      player.time = 0;
      return;
    }
    player.index = (player.index + direction + count) % count;
    // The place it was left at is known only once the player has loaded it.
    player.time = 0;
    const { index } = player;
    later(() => {
      if (player.index === index) {
        player.time = songs[index].startsAt;
      }
    }, 120);
    askRender();
  };
  const [onNext, onPrevious] = [move(1), move(-1)];
  const session = { player, songs };
  rerender = () => {
    at = 0;
    effects = { early: [], late: [] };
    session.hook = module.exports.useSongChange({ track: songs[player.index], onNext, onPrevious, trackAfterSkip, still: false, fadeOnly: false });
    effects.early.forEach((run) => run());
    effects.late.forEach((run) => run());
  };
  rerender();
  return session;
}
const swipe = ({ hook }, direction) =>
  runOnUI(() => {
    hook.gesture.onUpdate({ translationX: -direction * 200 });
    hook.gesture.onDeactivate({ translationX: -direction * 200, velocityX: -direction * 900, canceled: false });
  });
async function check(name, session) {
  // The song and its place come at once, not when a safety timer gives up (2 s).
  await wait(1000);
  const { hook, player, songs } = session;
  assert.deepEqual({ shown: hook.shownTrack.id, pushed: hook.motion.drag.get() }, { shown: songs[player.index].id, pushed: 0 }, `at rest: ${name}`);
  const before = player.index;
  swipe(session, 1);
  await wait(5000);
  assert.equal(player.index, (before + 1) % songs.length, `the next swipe does nothing: ${name}`);
}

let seed = 7919;
const random = (count) => {
  seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
  return (seed >> 8) % count;
};
const pauses = [0, 5, 12, 30, 60, 120, 200, 260, 500, 1200, 2100];
for (let run = 0; run < 1500; run += 1) {
  const long = random(3);
  const session = open(2 + random(6), (index) => (long && index % (long + 1) === 0 ? 1102 : 0));
  ready = run % 3 ? () => true : () => random(2) === 0;
  const mostly = random(2) ? 1 : -1;
  const done = [];
  for (let count = 1 + random(12); count > 0; count -= 1) {
    const direction = random(5) ? mostly : -mostly;
    const bySwipe = random(4) > 0;
    const pause = pauses[random(pauses.length)];
    done.push(`${bySwipe ? 'swipe' : 'tap'} ${direction} ${pause}`);
    if (bySwipe) {
      swipe(session, direction);
    } else {
      session.hook.skip(direction);
    }
    await wait(pause);
  }
  await check(`${done.join(', ')} (run ${run}, ${session.songs.length} songs, long ${long})`, session);
}
console.log('swipe checks passed');
