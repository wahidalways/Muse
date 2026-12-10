// Self-check for the slider's 1-100 volume on a phone with fewer steps.
// Run: node src/player/fineVolume.check.mjs (Node 22.18+ runs TypeScript directly).
import assert from 'node:assert/strict';
import { curveDb, fineGain, phoneStep } from './fineVolume.ts';

// The curve's own points.
assert.equal(curveDb(1), -58);
assert.equal(curveDb(20), -40);
assert.equal(curveDb(100), 0);
assert.equal(curveDb(0), -58);

// 15 steps: each level goes to the step at or above it.
assert.equal(phoneStep(0, 15), 0);
assert.equal(phoneStep(1, 15), 1);
assert.equal(phoneStep(40, 15), 6);
assert.equal(phoneStep(41, 15), 7);
assert.equal(phoneStep(100, 15), 15);

// On a step Muse adds nothing; between steps it only turns down, a little.
assert.equal(fineGain(40, 6, 15), 1);
assert.equal(fineGain(100, 15, 15), 1);
assert.equal(fineGain(0, 0, 15), 1);
const between = fineGain(41, 7, 15);
assert.ok(between > 0.5 && between < 1, `41% on 15 steps: ${between}`);

// Every level 1-100 is louder than the one before it, on 15, 25 and 30 steps.
for (const steps of [15, 25, 30]) {
  let before = 0;
  for (let percent = 1; percent <= 100; percent += 1) {
    const step = phoneStep(percent, steps);
    const loudness = curveDb((step / steps) * 100) + 20 * Math.log10(fineGain(percent, step, steps));
    assert.ok(loudness > before - 1e-9 || percent === 1, `${percent}% on ${steps} steps is not louder`);
    before = loudness;
  }
}

console.log('fine volume checks passed');
