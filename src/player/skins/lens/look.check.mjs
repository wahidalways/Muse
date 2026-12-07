// Self-check for the Lens skin's pure helpers. Run: node src/player/skins/lens/look.check.mjs (Node 22.18+).
import assert from 'node:assert/strict';
import { WAVE_H, wavePath, withAlpha } from './look.ts';

assert.equal(withAlpha('#C4F27A', 0.17, 'x'), '#C4F27A2b');
assert.equal(withAlpha('rgb(78, 125, 18)', 0.13, 'x'), 'rgba(78, 125, 18, 0.13)');
assert.equal(withAlpha('rgba(1,2,3,1)', 0.5, 'x'), 'rgba(1, 2, 3, 0.5)');
assert.equal(withAlpha('lime', 0.5, 'x'), 'x');

// No waveform yet: one plain line across the middle.
assert.deepEqual(wavePath(null, 300), { d: `M1.5 ${WAVE_H / 2}H298.5`, stroke: 3 });
assert.equal(wavePath([0.5], 300).stroke, 3);

// 96 bars: one segment each, inside the strip, quiet and loud alike (bad values clamp).
const bars = Array.from({ length: 96 }, (_, i) => [0, 1, 0.5, -2, 9, Number.NaN][i % 6]);
const { d, stroke } = wavePath(bars, 326);
const segments = [...d.matchAll(/M([\d.]+) ([\d.]+)V([\d.]+)/g)];
assert.equal(segments.length, 96);
for (const [, x, top, bottom] of segments) {
  assert.ok(+x > 0 && +x < 326);
  assert.ok(+top - stroke / 2 >= 0 && +bottom + stroke / 2 <= WAVE_H, `bar ${top}-${bottom} leaves the strip`);
  assert.ok(+bottom - +top + stroke >= 4 - 1e-9, 'every bar is at least 4 tall');
}
console.log('lens look checks passed');
