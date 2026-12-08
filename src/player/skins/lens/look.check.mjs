// Self-check for the Lens skin's pure helpers. Run: node src/player/skins/lens/look.check.mjs (Node 22.18+).
import assert from 'node:assert/strict';
import { REFLECTION_TOP, WAVE_BASE, WAVE_DROP, WAVE_H, wavePath, withAlpha } from './look.ts';

assert.equal(withAlpha('#C4F27A', 0.17, 'x'), '#C4F27A2b');
assert.equal(withAlpha('rgb(78, 125, 18)', 0.13, 'x'), 'rgba(78, 125, 18, 0.13)');
assert.equal(withAlpha('rgba(1,2,3,1)', 0.5, 'x'), 'rgba(1, 2, 3, 0.5)');
assert.equal(withAlpha('lime', 0.5, 'x'), 'x');

// No waveform yet: one plain line on the base, no reflection.
assert.deepEqual(wavePath(null, 300), { bars: `M0.75 ${WAVE_BASE}H299.25`, reflection: '', stroke: 1.5 });
assert.equal(wavePath([0.5], 300).reflection, '');

const segments = (d) => [...d.matchAll(/M([\d.]+) ([\d.]+)V([\d.]+)/g)].map(([, x, from, to]) => [+x, +from, +to]);

// 120 bars, bad values clamped: one line each, standing on the base and inside the strip with their round caps;
// reflections hang under the base and end inside the strip.
const shape = wavePath(Array.from({ length: 120 }, (_, i) => [0, 1, 0.5, -2, 9, Number.NaN][i % 6]), 376);
const bars = segments(shape.bars);
assert.equal(bars.length, 120);
for (const [x, foot, top] of bars) {
  assert.ok(x > 0 && x < 376);
  assert.ok(Math.abs(foot + shape.stroke / 2 - WAVE_BASE) < 0.01, 'every bar stands on the base');
  assert.ok(top - shape.stroke / 2 >= -1e-9 && top <= foot, `bar ${top}-${foot} leaves the strip`);
}
for (const [, from, to] of segments(shape.reflection)) {
  assert.ok(from === REFLECTION_TOP && to <= Math.min(WAVE_H, REFLECTION_TOP + WAVE_DROP) + 1e-9, 'a reflection leaves the strip');
}

// Each song fills the strip: its loudest bar reaches the top, a steady song stays full, a quiet half drops low and
// silence stays a floor.
const heights = (values) => segments(wavePath(values, 376).bars).map(([, foot, top]) => foot - top);
const tallest = Math.max(...heights([...Array(60).fill(0.5), ...Array(60).fill(0.1)]));
assert.ok(WAVE_BASE - tallest - shape.stroke < 1, 'the loudest bar reaches the top');
const steady = heights(Array(120).fill(0.7));
assert.ok(Math.min(...steady) > tallest - 1, 'a steady song stays full');
assert.ok(Math.min(...heights([...Array(60).fill(0.5), ...Array(60).fill(0.1)])) < tallest / 3, 'a quiet half drops low');
assert.ok(heights(Array(120).fill(0)).every((height) => height < 0.5), 'silence stays a floor');
console.log('lens look checks passed');
