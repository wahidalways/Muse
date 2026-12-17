// Self-check for the hidden round-two test switches' link.
// Run: node src/perf/round2.check.mjs (Node 22.18+ runs TypeScript directly).
import assert from 'node:assert/strict';
import { parsePerfLink } from './perfLink.ts';

assert.deepEqual(parsePerfLink('muse://perf?off=B'), ['B']);
assert.deepEqual(parsePerfLink('muse://perf?off=A,C'), ['A', 'C']);
assert.deepEqual(parsePerfLink('muse://perf?off='), []);
assert.deepEqual(parsePerfLink('exp://192.168.137.1:8081/--/perf?off=a'), ['A']);
assert.deepEqual(parsePerfLink('muse://perf?off=A,X'), ['A']);
assert.equal(parsePerfLink('muse://player'), null);
assert.equal(parsePerfLink('muse://perfx?off=A'), null);
console.log('round2 ok');
