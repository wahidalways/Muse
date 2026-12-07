// Self-check for the Sleeve skin's edition colours. Run: node src/player/skins/sleeve/edition.check.mjs
// Needs Node 22.18+ (runs TypeScript files directly).
import assert from 'node:assert/strict';
import { contrast, editionFor, hsl, withAlpha } from './edition.ts';

assert.equal(hsl(0, 100, 50), '#ff0000');
assert.equal(hsl(120, 100, 25), '#008000');
assert.equal(withAlpha('#102030', 0.5), '#10203080');

// Every hue, from grey-ish to vivid, with and without a second colour, reads in both themes.
for (const theme of ['dark', 'light']) {
  assert.ok(contrast(editionFor(null, theme).ink, editionFor(null, theme).board) >= 7, `neutral ${theme}`);
  for (let hue = 0; hue < 360; hue += 10) {
    for (const saturation of [undefined, 0, 0.5, 1]) {
      for (const secondHue of [undefined, (hue + 150) % 360, (hue + 220) % 360]) {
        const edition = editionFor({ hue, saturation, secondHue }, theme);
        const label = `${theme} hue ${hue} sat ${saturation} second ${secondHue}`;
        assert.match(edition.board, /^#[0-9a-f]{6}$/, label);
        assert.ok(contrast(edition.ink, edition.board) >= 7, `ink on board: ${label}`);
        assert.ok(contrast(edition.obiInk, edition.obi) >= 4.5, `ink on obi: ${label}`);
        assert.ok(contrast(edition.error, edition.board) >= 3, `error on board: ${label}`);
      }
    }
  }
}
console.log('Sleeve editions: ok');
