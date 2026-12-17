// Self-check for the mini progress line's pixel timer.
// Run: node src/player/pixelClock.check.mjs (Node 22.18+ runs TypeScript directly).
import assert from 'node:assert/strict';
import { lineTime, msToNextPixel, pixelOffset } from './pixelClock.ts';

// The fill sits a whole screen pixel off the track's end, as useFillStyle rounds it.
assert.equal(pixelOffset(0, 100, 300, 3), -300);
assert.equal(pixelOffset(100, 100, 300, 3), 0);
assert.equal(pixelOffset(50, 100, 300, 3), -150);

// A 3-hour story on 900 px moves a pixel every 12 s: the wait is capped, a later wake re-plans.
assert.equal(msToNextPixel(0, 10800, 1, 300, 3), 5000);
assert.equal(msToNextPixel(5400, 10800, 1, 300, 3), 5000);

// A 4-minute song moves a pixel about every 267 ms.
assert.ok(msToNextPixel(10, 240, 1, 300, 3) <= 300);

// At 1.5x the song, so the line, moves 1.5 times as fast.
const at1x = msToNextPixel(10.1, 240, 1, 300, 3);
const at15x = msToNextPixel(10.1, 240, 1.5, 300, 3);
assert.ok(Math.abs(at15x - (at1x * 2) / 3) <= 1, `1x ${at1x} ms, 1.5x ${at15x} ms`);

// Never a busy wait, and no timer at all for a song with no length or a stopped speed.
assert.ok(msToNextPixel(3, 10, 1, 300, 3) >= 50);
assert.equal(msToNextPixel(0, 0, 1, 300, 3), Infinity);
assert.equal(msToNextPixel(0, 100, 0, 300, 3), Infinity);

/** Steps a clip from 0 to its end on the timer's own waits; returns each step's pixel move and wait. */
function walk(duration) {
  const steps = [];
  let t = 0;
  let pixel = Math.round(pixelOffset(t, duration, 300, 3) * 3);
  while (pixel < 0) {
    const wait = msToNextPixel(t, duration, 1, 300, 3);
    t += wait / 1000;
    const next = Math.round(pixelOffset(t, duration, 300, 3) * 3);
    steps.push({ moved: next - pixel, wait });
    pixel = next;
  }
  return steps;
}
// 111 ms a pixel: every wake moves the line exactly one pixel.
for (const { moved } of walk(100)) {
  assert.equal(moved, 1);
}
// 11 ms a pixel: the 50 ms floor skips pixels, but a wake never repeats one, and only the floor skips.
for (const { moved, wait } of walk(10)) {
  assert.ok(moved >= 1);
  assert.ok(moved === 1 || wait === 50, `moved ${moved} px after ${wait} ms`);
}

// Reports re-anchor the estimate, so one can land a little behind what the line shows (a tapped song starts a
// moment late, a report is held up): in the same song the line waits for the song to catch up, never steps back.
const shown = { track: 'a', time: 10.4 };
assert.equal(lineTime(10.1, shown, 'a'), 10.4);
assert.equal(lineTime(10.6, shown, 'a'), 10.6);
// A seek back further than a glide would meet, another song, or nothing shown yet: it follows the song.
assert.equal(lineTime(6, shown, 'a'), 6);
assert.equal(lineTime(10.1, shown, 'b'), 10.1);
assert.equal(lineTime(10.1, null, 'a'), 10.1);

console.log('pixelClock ok');
