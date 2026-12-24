// Self-check for Next, Previous, Play and Pause in src/playback/PlaybackController.ts. Run: node scripts/check-skips.mjs
// Needs Node 22.18+ (runs TypeScript files directly). The real controller with a fake player on a fake clock: a pause
// must hold and a skip must play, however close together they come, from Muse's own buttons or from a headset. And
// src/history/listens.ts: each listen is written down once, with its time, though no screen is open here at all.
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

// ---- player (AudioPlaylist.kt): plays on through a skip, pauses on clear, reports a few ms late, a pause while a song loads not at all
const LENGTH = 200;
class FakePlayer {
  items = [];
  currentIndex = 0;
  playWhenReady = false;
  volume = 1;
  /** What its reports say while a song loads: the last state before that. */
  intended = false;
  /** How long a song loads, in ms: told to play by then, but not playing yet. */
  loads = 0;
  readyAt = 0;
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
  get isBuffering() {
    return now < this.readyAt;
  }
  get playing() {
    return this.playWhenReady && !this.isBuffering;
  }
  get time() {
    return this.playing ? this.from + (now - Math.max(this.since, this.readyAt)) / 1000 : this.from;
  }
  set time(seconds) {
    this.from = seconds;
    this.since = now;
  }
  send(name, event) {
    setTimeout(() => this.listeners[name].forEach((listener) => listener(event)), 6);
  }
  /** How often Muse asked for the state itself: a blocking call, so not on a path that must be quick. */
  asked = 0;
  get currentStatus() {
    this.asked += 1;
    return this.status;
  }
  get status() {
    return {
      currentIndex: this.currentIndex,
      currentTime: this.time,
      duration: this.items.length ? LENGTH : 0,
      playing: this.isBuffering ? this.intended : this.playWhenReady,
      isBuffering: this.isBuffering,
      isLoaded: !this.isBuffering,
    };
  }
  report() {
    this.send('playlistStatusUpdate', this.status);
  }
  addListener(name, listener) {
    this.listeners[name].add(listener);
    return { remove: () => this.listeners[name].delete(listener) };
  }
  play() {
    if (!this.playWhenReady) {
      this.since = now;
      this.playWhenReady = true;
    }
    this.tell();
  }
  pause() {
    this.from = this.time;
    this.playWhenReady = false;
    this.tell();
  }
  tell() {
    if (!this.isBuffering) {
      this.intended = this.playWhenReady;
      this.report();
    }
  }
  clear() {
    this.items = [];
    this.currentIndex = 0;
    this.playWhenReady = false;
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
    if (this.loads) {
      this.readyAt = now + this.loads;
      // Loaded into a pause, nothing started or stopped: what it says while the next songs load stays as it was.
      setTimeout(() => (this.playWhenReady ? this.tell() : this.report()), this.loads);
    }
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
const phone = (globalThis.phone = {
  state: 'active', listeners: new Set(), player: null, saved: null, FakePlayer,
  settings: { previousButton: 'restart', crossfadeSeconds: 0, sleepFade: false, pauseOnDisconnect: true, resumeOnConnect: false, historyPaused: false },
  settingListeners: new Set(), headphones: {}, loadHistory: async () => [], historySaves: [],
});
const none = '() => () => {}';
const stubs = {
  react: 'export const startTransition = (run) => run(); export const useEffect = () => {}; export const useState = () => [];',
  '@react-native-async-storage/async-storage': `export default { setItem: async () => {}, multiSet: async () => {},
    getItem: async (key) => (key.includes('playback-state') ? phone.saved : null) };`,
  expo: 'export const isRunningInExpoGo = () => false;',
  'expo-audio': `export const createAudioPlaylist = () => (phone.player = new phone.FakePlayer());
    export const setAudioModeAsync = () => new Promise((resolve) => setTimeout(resolve, 5));`,
  'react-native': `export const AppState = { get currentState() { return phone.state; },
    addEventListener: (_, listener) => { phone.listeners.add(listener); return { remove() {} }; } };`,
  'muse-audio-metadata': `export const clearImageMemory = () => {};
    export const addAudioBecomingNoisyListener = (listener) => { phone.headphones.out = listener; return { remove() {} }; };
    export const addHeadphonesConnectedListener = (listener) => { phone.headphones.in = listener; return { remove() {} }; };`,
  lockScreenArtwork: "export const lockScreenArtwork = async () => null; export const lockScreenCoverKey = () => '';",
  notificationButtons: 'export const syncNotificationButtons = () => {};',
  covers: `export const subscribeSongCovers = ${none};`,
  preferences: `export const getPreferences = () => phone.settings; export const SLEEP_FADE_SECONDS = 20;
    export const subscribePreferences = (listener) => { phone.settingListeners.add(listener); return () => {}; };`,
  history: `export const loadListeningHistory = () => phone.loadHistory();
    export const saveListeningHistory = async (history) => { phone.historySaves.push(history); };`,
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
    return next(name.startsWith('.') ? `${name}.ts` : name, context);
  },
  load(url, context, next) {
    return url.startsWith('stub:') ? { source: stubs[url.slice(5)], format: 'module', shortCircuit: true } : next(url, context);
  },
});
const { PlaybackController } = await import(new URL('../src/playback/PlaybackController.ts', import.meta.url).href);
/** The listening history as a newly started Muse has it: empty, with nothing loaded. */
let copies = 0;
const freshListens = () => import(new URL(`../src/history/listens.ts?${(copies += 1)}`, import.meta.url).href);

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

/** Muse just opened, paused on the song it was left on, s3. */
async function justOpened() {
  timers.clear();
  phone.listeners.clear();
  phone.state = 'active';
  phone.saved = JSON.stringify({ trackIds: songs.map(({ id }) => id), currentTrackId: 's3', position: 0, shuffle: false, repeatMode: 'none' });
  const controller = new PlaybackController();
  await controller.restore(songs, []);
  await wait(3000);
  return { controller, player: phone.player };
}

function set(settings) {
  Object.assign(phone.settings, settings);
  phone.settingListeners.forEach((listener) => listener());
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
  ['Next twice, paused from a headset', 's2', false, async ({ controller, player }) => { controller.skipNext(); await wait(120); controller.skipNext(); await wait(150); player.pause(); }],
  ['Next twice, paused from a headset just before the second song loads', 's2', false, async ({ controller, player }) => { controller.skipNext(); await wait(120); controller.skipNext(); await wait(297); player.pause(); }],
  ['Next twice, paused from a headset as the second song loads', 's2', false, async ({ controller, player }) => { controller.skipNext(); await wait(120); controller.skipNext(); const { skipTo } = player; player.skipTo = (index) => { skipTo.call(player, index); player.pause(); }; }],
  ['Next twice, the songs loading slowly, paused from a headset', 's2', false, async ({ controller, player }) => { player.loads = 900; controller.skipNext(); await wait(120); controller.skipNext(); await wait(150); player.pause(); }],
  ['Next to a song far off, paused from a headset', 's5', false, async ({ controller, player }) => { for (let tap = 0; tap < 5; tap += 1) { controller.skipNext(); await wait(120); } player.pause(); }],
  ['Pause, Play, Next twice, the songs loading slowly', 's2', true, async ({ controller, player }) => { player.loads = 900; controller.togglePlayback(); await wait(400); controller.togglePlayback(); await wait(100); controller.skipNext(); await wait(150); controller.skipNext(); }],
  ['Next, headphones out', 's1', false, async ({ controller, player }) => { controller.skipNext(); await wait(300); player.pause(); controller.handleDisconnect(false); }],
  ['Next twice, headphones out', 's2', false, async ({ controller, player }) => { controller.skipNext(); await wait(120); controller.skipNext(); await wait(150); player.pause(); controller.handleDisconnect(false); }],
  ['Next, headphones out, set to play on', 's1', true, async ({ controller, player }) => { controller.skipNext(); await wait(300); player.pause(); controller.handleDisconnect(true); }],
  ['paused, Next', 's1', false, async ({ controller }) => { controller.togglePlayback(); await wait(300); controller.skipNext(); }],
  ['paused, a song tapped in Up Next', 's4', true, async ({ controller }) => { controller.togglePlayback(); await wait(200); controller.skipToQueueIndex(4); }],
  // A headset's or the lock screen's Next moves the player itself. Its reports can come within the second after Muse
  // edited the queue, when they are dropped as old, and a paused player sends no more.
  ['Next twice and Pause from a headset within a moment', 's2', false, async ({ player }) => { player.skipTo(player.currentIndex + 1); await wait(40); player.skipTo(player.currentIndex + 1); await wait(40); player.pause(); }],
  ['Next twice and Pause from a headset at once', 's2', false, async ({ player }) => { player.skipTo(player.currentIndex + 1); player.skipTo(player.currentIndex + 1); player.pause(); }],
  ['paused, Next twice from a headset within a moment', 's2', false, async ({ controller, player }) => { controller.togglePlayback(); await wait(3000); player.skipTo(player.currentIndex + 1); await wait(200); player.skipTo(player.currentIndex + 1); }],
  ['Next, Home key', 's1', true, async ({ controller }) => { controller.skipNext(); await wait(100); setAppState('background'); }],
];
for (const [name, song, isPlaying, taps] of cases) {
  const session = await playing();
  await taps(session);
  await wait(6000);
  check(name, session, song, isPlaying);
}

// ---- Play from a headset or the lock screen is a Play like Muse's own: the lock screen shows the song, the listen counts.
const starts = [
  ["just opened, Muse's own Play", justOpened, 's3', ({ controller }) => controller.togglePlayback()],
  ['just opened, Play from a headset', justOpened, 's3', ({ player }) => player.play()],
  ['paused, Next, Play from the lock screen', playing, 's1', async ({ controller, player }) => { controller.togglePlayback(); await wait(2000); controller.skipNext(); await wait(2000); player.play(); }],
  ['paused, Next, then Next twice and Play from a headset before that song loads', playing, 's3', async ({ controller, player }) => { controller.togglePlayback(); await wait(2000); controller.skipNext(); await wait(2000); controller.skipNext(); await wait(120); controller.skipNext(); await wait(100); player.play(); }],
  ['Next twice, headphones out, set to play on', playing, 's2', async ({ controller, player }) => { controller.skipNext(); await wait(120); controller.skipNext(); await wait(150); player.pause(); await wait(20); controller.handleDisconnect(true); }],
];
for (const [name, open, song, taps] of starts) {
  const session = await open();
  const before = session.controller.getSnapshot().playRequestId;
  await taps(session);
  await wait(6000);
  check(name, session, song, true);
  assert.equal(session.controller.getSnapshot().playRequestId - before, 1, `${name}: listens counted`);
}

// ---- Paused while a song loads, the player goes on saying "playing" for every song that loads after it. Songs passed
// while paused are not listens, and the button stays on Play.
{
  const session = await playing();
  const { controller, player } = session;
  player.loads = 60;
  controller.skipNext();
  await wait(120);
  controller.skipNext();
  await wait(150);
  controller.togglePlayback();
  await wait(3000);
  const before = controller.getSnapshot().playRequestId;
  let shownPlaying = false;
  const stop = controller.subscribe(() => { shownPlaying ||= controller.getSnapshot().isPlaying; });
  for (const skip of [controller.skipNext, controller.skipNext, controller.skipPrevious]) {
    skip();
    await wait(2500);
  }
  stop();
  check('paused as a song loads, then three skips', session, 's3', false);
  assert.equal(controller.getSnapshot().playRequestId - before, 0, 'a song passed while paused counted as a listen');
  assert.equal(shownPlaying, false, 'the button showed Pause for a song loading while paused');
}

// ---- Next, Next and Pause from a headset before Muse hears of any of them: the song it stops on never sounded.
{
  const session = await playing();
  const { controller, player } = session;
  const before = controller.getSnapshot().playRequestId;
  player.skipTo(player.currentIndex + 1);
  player.skipTo(player.currentIndex + 1);
  player.pause();
  await wait(6000);
  check('Next twice and Pause from a headset at once, its listens', session, 's2', false);
  assert.equal(controller.getSnapshot().playRequestId - before, 0, 'a song that never sounded counted as a listen');
}

// A song that follows by itself, or by a headset's Next, is a listen: also while it still loads.
for (const loads of [0, 900]) {
  const session = await playing();
  const { controller, player } = session;
  const before = controller.getSnapshot().playRequestId;
  player.loads = loads;
  player.skipTo(player.currentIndex + 1);
  await wait(6000);
  check(`the next song by itself, loading ${loads} ms`, session, 's1', true);
  assert.equal(controller.getSnapshot().playRequestId - before, 1, `the next song by itself, loading ${loads} ms: listens counted`);
}

// Muse's own queue edits end with a report that agrees with it, so it does not ask the player after them: not as
// Muse opens, for a tapped song, for its own skips, nor for a song that follows by itself.
for (const [name, open, taps] of [
  ['Muse opens', justOpened, () => {}],
  ['a song is tapped', playing, () => {}],
  ['Next', playing, ({ controller }) => controller.skipNext()],
  ['paused, Next', playing, async ({ controller }) => { controller.togglePlayback(); await wait(300); controller.skipNext(); }],
  ['a song far off is tapped in Up Next', playing, ({ controller }) => controller.skipToQueueIndex(8)],
  ['the next song by itself', playing, ({ player }) => player.skipTo(player.currentIndex + 1)],
]) {
  const session = await open();
  await taps(session);
  await wait(6000);
  assert.equal(session.player.asked, 0, `${name}: Muse asked the player for its state`);
}

// The time moves again with the first report after a skip, a second later.
{
  const { controller } = await playing();
  controller.skipNext();
  await wait(2050);
  assert(controller.getProgress().currentTime > 0.9, 'the time stands still after a skip');
}

// ---- headphones out and in again, with their two settings
for (const [name, pauseOnDisconnect, resumeOnConnect, afterOut, afterIn] of [
  ['headphones out', true, false, false, false],
  ['headphones out, set to resume', true, true, false, true],
  ['headphones out, set to play on', false, true, true, true],
]) {
  set({ pauseOnDisconnect, resumeOnConnect });
  const session = await playing();
  session.player.pause(); // Android's own pause.
  phone.headphones.out();
  await wait(3000);
  check(name, session, 's0', afterOut);
  phone.headphones.in();
  await wait(3000);
  check(`${name}, back in`, session, 's0', afterIn);
}
set({ pauseOnDisconnect: true, resumeOnConnect: false });

// ---- the listening history
const heard = (history) => history.map(({ trackId, listenedSeconds }) => [trackId, listenedSeconds]);
const old = { trackId: 'old', title: 'old', artist: null, folderTitle: '', playedAt: 1, listenedSeconds: 100 };
{
  // Played while the saved history still loads: nothing is written over it, and both are kept.
  let loaded;
  phone.loadHistory = () => new Promise((resolve) => { loaded = resolve; });
  phone.historySaves = [];
  const { controller } = await playing();
  const { recordListens, getListens, clearListens } = await freshListens();
  recordListens(controller);
  await wait(35_000);
  controller.skipNext();
  await wait(20_000);
  setAppState('background');
  await wait(1000);
  assert.equal(phone.historySaves.length, 0, 'saved over a history that was not read yet');
  assert.equal(getListens().isLoaded, false);
  loaded([old]);
  await wait(10);
  assert.equal(getListens().isLoaded, true);
  assert.deepEqual(heard(getListens().history).map(([id]) => id), ['s1', 's0', 'old']);
  assert.deepEqual(phone.historySaves.at(-1), getListens().history, 'songs played while it loaded are not saved');

  // In the background each change is saved at once: timers stand still there.
  const saves = phone.historySaves.length;
  controller.skipNext();
  await settlePromises();
  assert(phone.historySaves.length > saves, 'not saved at once in the background');
  await wait(40_000);
  phone.player.pause();
  await wait(1000);
  const [[id, seconds], [, before], [, first]] = heard(phone.historySaves.at(-1));
  assert.equal(id, 's2');
  assert(Math.abs(seconds - 40) <= 2 && Math.abs(before - 21) <= 2 && Math.abs(first - 40) <= 2, `heard ${first}, ${before}, ${seconds} s`);

  // A pause and a play are one listen. Quick skips are written in one go, a moment later.
  setAppState('active');
  controller.togglePlayback();
  await wait(5000);
  assert.equal(getListens().history.length, 4, 'a resumed song counted again');
  const quiet = phone.historySaves.length;
  for (let tap = 0; tap < 4; tap += 1) {
    controller.skipNext();
    await wait(700);
  }
  assert(phone.historySaves.length <= quiet + 2, `${phone.historySaves.length - quiet} saves for four quick skips`);
  await wait(4000);
  assert.deepEqual(phone.historySaves.at(-1), getListens().history, 'the last skip is not saved');

  // Pause history: nothing new, and the skipped song's time does not land on the last one. On again: from then on.
  const count = getListens().history.length;
  set({ historyPaused: true });
  controller.skipNext();
  await wait(50_000);
  controller.skipNext();
  await wait(5000);
  assert.equal(getListens().history.length, count, 'written down while paused');
  assert(getListens().history[0].listenedSeconds < 15, "a paused song's time landed on the last one");
  set({ historyPaused: false });
  await settlePromises();
  assert.equal(getListens().history.length, count + 1, 'on again in the middle of a song');

  // Cleared: the song still playing does not come back.
  clearListens();
  await wait(5000);
  phone.player.pause();
  await wait(4000);
  assert.deepEqual([getListens().history, phone.historySaves.at(-1)], [[], []], 'cleared');
}
{
  // Could not be read: shown, and never written over.
  phone.loadHistory = async () => { throw new Error('no file'); };
  phone.historySaves = [];
  const { controller } = await playing();
  const { recordListens, getListens } = await freshListens();
  recordListens(controller);
  await wait(5000);
  controller.skipNext();
  await wait(5000);
  setAppState('background');
  await wait(1000);
  assert.deepEqual([getListens().error, getListens().isLoaded, phone.historySaves.length], ['no file', true, 0]);
  phone.loadHistory = async () => [];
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
  const { recordListens, getListens } = await freshListens();
  recordListens(controller);
  await settlePromises();
  const listensBefore = controller.getSnapshot().playRequestId;
  player.loads = [0, 0, 40, 400][random(4)];
  const taps = [`loads ${player.loads}`];
  let song = 's0';
  let isPlaying = true;
  for (let count = 2 + random(6); count > 0; count -= 1) {
    const before = controller.getSnapshot();
    const tap = ['next', 'next', 'next', 'previous', 'button', 'button', 'queue', 'song', 'shuffle', 'repeat', 'unplug', 'headset'][random(12)];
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
      if (tap === 'unplug') {
        controller.handleDisconnect(false);
      }
    }
    // A headset's pause takes a moment to be reported: a tap within it still sees a playing song.
    const pause = Math.max(tap === 'headset' ? 8 : 0, pauses[random(pauses.length)]);
    taps.push(`${tap} ${pause}`);
    await wait(pause);
  }
  await wait(6000);
  check(`${taps.join(', ')} (run ${run})`, session, song, isPlaying);
  // One line for each song that really played, the newest for the one heard last. Shown and left again at once is no listen.
  const { history } = getListens();
  const counted = controller.getSnapshot().playRequestId - listensBefore;
  assert(history.length - 1 <= counted, `more lines than listens: ${taps.join(', ')} (run ${run})`);
  if (isPlaying) {
    assert.equal(history[0].trackId, song, `last listen: ${taps.join(', ')} (run ${run})`);
    assert(history[0].playedAt <= now - 5000, `last listen written late: ${taps.join(', ')} (run ${run})`);
  }
}

console.log('skip checks passed');
process.exit(0);
