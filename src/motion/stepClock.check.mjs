// Self-check for the play-step clock's timer.
// Run: node src/motion/stepClock.check.mjs (Node 22.18+ runs TypeScript directly).
import assert from 'node:assert/strict';
import { PLAY_STEP_MS, msToNextStep } from './stepClock.ts';

/**
 * React Native's timers on Android (JavaTimerManager): a timeout asked for at monotonic time t with a delay of d ms
 * fires on the first frame whose time, in whole ms, is past t + d (both whole ms); the JS callback runs a moment
 * after the frame starts and reads the wall clock (Date.now). Re-arms with msToNextStep each time, as playStep
 * does, for `seconds` of frames at `hz`; returns the steps a second and how far the step moved each time.
 */
function run(hz, seconds = 20) {
  const frameMs = 1000 / hz;
  const wallOffset = 1_700_000_000_123.37; // the wall clock against the monotonic one: any offset
  const jsLag = 1.5;
  const wallAt = (mono) => Math.floor(mono + wallOffset);
  let armedAt = 1000.4;
  let target = Math.floor(armedAt) + Math.floor(msToNextStep(wallAt(armedAt)));
  let last = Math.floor(wallAt(armedAt) / PLAY_STEP_MS);
  let ticks = 0;
  const moves = [];
  for (let frame = 1; frame * frameMs < seconds * 1000; frame++) {
    const frameTime = 1000 + frame * frameMs;
    if (Math.floor(frameTime) > target) {
      const now = wallAt(frameTime + jsLag);
      const step = Math.floor(now / PLAY_STEP_MS);
      moves.push(step - last);
      last = step;
      ticks += 1;
      armedAt = frameTime + jsLag + 0.2;
      target = Math.floor(armedAt) + Math.floor(msToNextStep(now));
    }
  }
  return { perSecond: ticks / seconds, moves };
}

// 20 steps a second at any refresh rate, each moving the step by exactly one (2.0's frame clock did the same).
for (const hz of [60, 90, 120]) {
  const { perSecond, moves } = run(hz);
  assert.ok(Math.abs(perSecond - 1000 / PLAY_STEP_MS) < 0.1, `${hz} Hz: ${perSecond.toFixed(2)} steps a second`);
  const odd = moves.find((move) => move !== 1);
  assert.equal(odd, undefined, `${hz} Hz: a step moved by ${odd}`);
}

// The wait runs to the next mark of the wall clock's 50 ms grid, never 0.
assert.equal(msToNextStep(1_000), 50);
assert.equal(msToNextStep(1_001), 49);
assert.equal(msToNextStep(1_049), 1);

console.log('stepClock ok');
