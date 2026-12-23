// Self-check for Next, Previous and Pause in src/playback/PlaybackController.ts. Run: node scripts/check-skips.mjs
// Needs Node 22.18+ (runs TypeScript files directly). The real controller with a fake player on a fake clock: a pause
// must hold and a skip must play, however close together they come.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// ---- clock
let now = 1_800_000_000_000;
let nextId = 0;
const timers = new Map();
const startTimer = (run, ms = 0, every = 0) => {
  nextId += 1;
  timers.set(nextId, { at: now + Math.max(0, ms), run, every, id: nextId });
  return nextId;
};
Date.now = () => now;
globalThis.setTimeout = (run, ms) => startTimer(run, ms);
globalThis.setInterval = (run, ms) => startTimer(run, ms, ms);
globalThis.clearTimeout = globalThis.clearInterval = (id) => timers.delete(id);
globalThis.requestAnimationFrame = (run) => startTimer(run, 8);
const settlePromises = () => new Promise((resolve) => setImmediate(resolve));

async function wait(ms) {
  await settlePromises();
  const end = now + ms;
  for (;;) {
    const [next] = [...timers.values()].filter((timer) => timer.at <= end).sort((a, b) => a.at - b.at || a.id - b.id);
    if (!next) {
      break;
    }
    now = Math.max(now, next.at);
    if (next.every) {
      next.at = now + next.every;
    } else {
      timers.delete(next.id);
    }
    next.run();
    await settlePromises();
  }
  now = end;
}

// ---- player (AudioPlaylist.kt): plays on through a skip, pauses on clear, reports a few ms late
const LENGTH = 200;
class FakePlayer {
  items = [];
  currentIndex = 0;
  playing = false;
  volume = 1;
  from = 0;
  since = now;
  shownIndex = 0;
  lockTitle = null;
  listeners = { playlistStatusUpdate: new Set(), trackChanged: new Set() };
  constructor() {
    setInterval(() => this.playing && this.report(), 1000);
  }
  get uri() {
    return this.items[this.currentIndex] ?? null;
  }
  get time() {
    return this.playing ? this.from + (now - this.since) / 1000 : this.from;
  }
  set time(seconds) {
    this.from = seconds;
    this.since = now;
  }
  send(name, event) {
    setTimeout(() => this.listeners[name].forEach((listener) => listener(event)), 6);
  }
  report() {
    this.send('playlistStatusUpdate', {
      currentIndex: this.currentIndex,
      currentTime: this.time,
      duration: this.items.length ? LENGTH : 0,
      playing: this.playing,
      isBuffering: false,
      isLoaded: true,
    });
  }
  addListener(name, listener) {
    this.listeners[name].add(listener);
    return { remove: () => this.listeners[name].delete(listener) };
  }
  play() {
    if (!this.playing) {
      this.since = now;
      this.playing = true;
    }
    this.report();
  }
  pause() {
    this.from = this.time;
    this.playing = false;
    this.report();
  }
  clear() {
    this.items = [];
    this.currentIndex = 0;
    this.playing = false;
    this.time = 0;
    this.report();
  }
  add({ uri }) {
    this.items.push(uri);
    this.report();
  }
  insert({ uri }, index) {
    this.items.splice(index, 0, uri);
    this.currentIndex += index <= this.currentIndex ? 1 : 0;
    this.report();
  }
  remove(index) {
    this.items.splice(index, 1);
    this.currentIndex -= index < this.currentIndex ? 1 : 0;
    this.report();
  }
  skipTo(index) {
    this.currentIndex = index;
    this.time = 0;
    if (index !== this.shownIndex) {
      this.shownIndex = index;
      this.send('trackChanged', {});
    }
    this.report();
  }
  async seekTo(seconds) {
    this.time = seconds;
    this.report();
  }
  setActiveForLockScreen(_, metadata) {
    this.lockTitle = metadata?.title ?? null;
  }
  updateLockScreenMetadata(metadata) {
    this.lockTitle = metadata.title;
  }
}

// ---- everything else the controller imports
const phone = (globalThis.phone = { state: 'active', listeners: new Set(), player: null, FakePlayer });
const none = '() => () => {}';
const stubs = {
  '@react-native-async-storage/async-storage': 'export default { getItem: async () => null, setItem: async () => {} };',
  expo: 'export const isRunningInExpoGo = () => false;',
  'expo-audio': `export const createAudioPlaylist = () => (phone.player = new phone.FakePlayer());
    export const setAudioModeAsync = () => new Promise((resolve) => setTimeout(resolve, 5));`,
  'react-native': `export const AppState = { get currentState() { return phone.state; },
    addEventListener: (_, listener) => { phone.listeners.add(listener); return { remove() {} }; } };`,
  'muse-audio-metadata': 'export const clearImageMemory = () => {};',
  lockScreenArtwork: "export const lockScreenArtwork = async () => null; export const lockScreenCoverKey = () => '';",
  notificationButtons: 'export const syncNotificationButtons = () => {};',
  covers: `export const subscribeSongCovers = ${none};`,
  preferences: `export const getPreferences = () => ({ previousButton: 'restart', crossfadeSeconds: 0, sleepFade: false });
    export const SLEEP_FADE_SECONDS = 20; export const subscribePreferences = ${none};`,
  trackSpeeds: `export const getTrackSpeed = () => 1; export const subscribeTrackSpeeds = ${none};`,
  trackSpots: 'export const getStartSpot = () => 0; export const keepSpot = () => {}; export const loadTrackSpots = async () => {};',
  equalizerStore: 'export const startEqualizer = () => {};',
  output: `export const isBitPerfectEngaged = () => false; export const subscribeOutput = ${none};`,
};
registerHooks({
  resolve(name, context, next) {
    const stub = stubs[name] ? name : name.split('/').pop();
    if (stubs[stub]) {
      return { url: `stub:${stub}`, format: 'module', shortCircuit: true };
    }
    return next(name.startsWith('./') ? `${name}.ts` : name, context);
  },
  load(url, context, next) {
    return url.startsWith('stub:') ? { source: stubs[url.slice(5)], format: 'module', shortCircuit: true } : next(url, context);
  },
});
const { PlaybackController } = await import(new URL('../src/playback/PlaybackController.ts', import.meta.url).href);

const songs = Array.from({ length: 12 }, (_, index) => ({ id: `s${index}`, uri: `s${index}`, title: `s${index}`, duration: LENGTH }));

/** Song s0 playing for a while, the player holding the songs around it. */
async function playing() {
  timers.clear();
  phone.listeners.clear();
  phone.state = 'active';
  const controller = new PlaybackController();
  void controller.playTrack(songs[0], songs, { freshQueue: true });
  await wait(5000);
  return { controller, player: phone.player };
}

async function setAppState(state) {
  phone.state = state;
  phone.listeners.forEach((listener) => listener(state));
}

/** At rest: the screen, the player and the lock screen agree on the song and on playing. */
function check(name, { controller, player }, song, isPlaying) {
  const { currentTrack, isPlaying: shown } = controller.getSnapshot();
  assert.deepEqual(
    { shown: currentTrack.id, plays: player.uri, lock: player.lockTitle, button: shown, sound: player.playing, volume: player.volume },
    { shown: song, plays: song, lock: song, button: isPlaying, sound: isPlaying, volume: 1 },
    name,
  );
}

// ---- cases: [name, the song and state it must end in, taps]
const cases = [
  ['Next', 's1', true, ({ controller }) => controller.skipNext()],
  ['Next, Pause', 's1', false, async ({ controller }) => { controller.skipNext(); await wait(200); controller.togglePlayback(); }],
  ['Next, Previous', 's0', true, async ({ controller }) => { controller.skipNext(); await wait(300); controller.skipPrevious(); }],
  ['Next twice, Pause', 's2', false, async ({ controller }) => { controller.skipNext(); await wait(120); controller.skipNext(); await wait(150); controller.togglePlayback(); }],
  ['Next twice, Pause, Play', 's2', true, async ({ controller }) => { controller.skipNext(); await wait(120); controller.skipNext(); await wait(150); controller.togglePlayback(); await wait(200); controller.togglePlayback(); }],
  ['Next, paused from a headset', 's1', false, async ({ controller, player }) => { controller.skipNext(); await wait(300); player.pause(); }],
  ['Next, headphones out', 's1', false, async ({ controller, player }) => { controller.skipNext(); await wait(300); player.pause(); controller.handleDisconnect(false); }],
  ['Next twice, headphones out', 's2', false, async ({ controller, player }) => { controller.skipNext(); await wait(120); controller.skipNext(); await wait(150); player.pause(); controller.handleDisconnect(false); }],
  ['Next, headphones out, set to play on', 's1', true, async ({ controller, player }) => { controller.skipNext(); await wait(300); player.pause(); controller.handleDisconnect(true); }],
  ['paused, Next', 's1', false, async ({ controller }) => { controller.togglePlayback(); await wait(300); controller.skipNext(); }],
  ['paused, a song tapped in Up Next', 's4', true, async ({ controller }) => { controller.togglePlayback(); await wait(200); controller.skipToQueueIndex(4); }],
  ['Next, Home key', 's1', true, async ({ controller }) => { controller.skipNext(); await wait(100); setAppState('background'); }],
];
for (const [name, song, isPlaying, taps] of cases) {
  const session = await playing();
  await taps(session);
  await wait(6000);
  check(name, session, song, isPlaying);
}

// The time moves again with the first report after a skip, a second later.
{
  const { controller } = await playing();
  controller.skipNext();
  await wait(2050);
  assert(controller.getProgress().currentTime > 0.9, 'the time stands still after a skip');
}

// ---- random taps, always the same ones
let seed = 7919;
const random = (count) => {
  seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
  return (seed >> 8) % count;
};
const pauses = [0, 8, 50, 120, 250, 310, 450, 590, 700, 1100, 2100];
for (let run = 0; run < 300; run += 1) {
  const session = await playing();
  const { controller, player } = session;
  const taps = [];
  let song = 's0';
  let isPlaying = true;
  for (let count = 2 + random(6); count > 0; count -= 1) {
    const before = controller.getSnapshot();
    const tap = ['next', 'next', 'next', 'previous', 'button', 'button', 'queue', 'song', 'shuffle', 'repeat', 'unplug'][random(11)];
    if (tap === 'next') {
      song = controller.trackAfterSkip(1).id;
      controller.skipNext();
    } else if (tap === 'previous') {
      song = controller.trackAfterSkip(-1)?.id ?? song;
      controller.skipPrevious();
    } else if (tap === 'button') {
      isPlaying = !before.isPlaying;
      controller.togglePlayback();
    } else if (tap === 'queue') {
      const index = random(before.queue.length);
      song = before.queue[index].id;
      isPlaying = true;
      controller.skipToQueueIndex(index);
    } else if (tap === 'song') {
      const track = songs[random(songs.length)];
      song = track.id;
      isPlaying = true;
      void controller.playTrack(track, songs, { freshQueue: true });
    } else if (tap === 'shuffle') {
      controller.toggleShuffle();
    } else if (tap === 'repeat') {
      controller.cycleRepeatMode();
    } else if (player.playing) {
      isPlaying = false;
      player.pause();
      controller.handleDisconnect(false);
    }
    const pause = pauses[random(pauses.length)];
    taps.push(`${tap} ${pause}`);
    await wait(pause);
  }
  await wait(6000);
  check(`${taps.join(', ')} (run ${run})`, session, song, isPlaying);
}

console.log('skip checks passed');
process.exit(0);
