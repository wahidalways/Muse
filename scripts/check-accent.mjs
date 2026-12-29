// Self-check for src/theme/accentEngine.ts. Run: node scripts/check-accent.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DARK_SURFACES, LIGHT_SURFACES, PALETTE, accentTones, contrast, hexToHsv, hexToOklch, hsvToHex, oklch, parseHex } from '../src/theme/accentEngine.ts';

const reads = (fg, bgs, min, what) => bgs.forEach((bg) => assert.ok(contrast(fg, bg) >= min, `${what}: ${fg} on ${bg} is ${contrast(fg, bg).toFixed(2)}`));
const AMOLED = ['#000000', '#161618', '#262629'];

// Every hue, at several lightnesses and colourfulnesses, plus greys, black and white.
const seeds = [...PALETTE, '#000000', '#FFFFFF', '#777777', '#E2558A', '#FFFF00', '#00FFFF', '#0000FF'];
for (let hue = 0; hue < 360; hue += 15) for (const L of [0.35, 0.6, 0.85]) for (const C of [0.05, 0.12, 0.25]) seeds.push(oklch(L, C, hue));

let pairs = 0;
for (const seed of seeds) {
  const t = accentTones(seed);
  reads(t.light.primary, LIGHT_SURFACES, 4.5, `${seed} light text`);
  reads(t.light.icon, [...LIGHT_SURFACES, t.lightSurface], 3, `${seed} light icon`);
  reads(t.light.onAction, [t.light.action], 4.5, `${seed} light button text`);
  reads(t.light.primary, [t.light.surface, t.light.tint, t.lightSurface], 4.5, `${seed} light text on tint`);
  reads(t.dark.primary, [...DARK_SURFACES, ...AMOLED], 4.5, `${seed} dark text`);
  reads(t.dark.onAction, [t.dark.action], 4.5, `${seed} dark button text`);
  reads(t.dark.primary, [t.dark.surface], 4.5, `${seed} dark text on tint`);
  reads(t.dark.action, [DARK_SURFACES[1]], 3, `${seed} dark button on card`);
  reads(t.dark.muted, [DARK_SURFACES[1]], 3, `${seed} dark muted on card`);
  // A switch track or widget in the fill colour stands apart from the page in both themes, as the presets do.
  reads(t.fill, ['#FFFFFF'], 1.6, `${seed} fill on light`);
  reads(t.fill, [DARK_SURFACES[1]], 3.5, `${seed} fill on dark card`);
  pairs += 21;
}

// The hue carries over (colourful seeds only), and a grey seed stays grey.
const lime = accentTones('#A4D65E');
assert.ok(Math.abs(hexToOklch(lime.dark.primary).h - hexToOklch('#A4D65E').h) < 12);
assert.equal(accentTones('#808080').light.primary, '#26302A');
// Light fills: a pale accent keeps its own colour (Muse Lime stays lime), a mid one its deep text tone under white.
assert.equal(lime.light.action, lime.fill);
assert.notEqual(lime.light.onAction, '#FFFFFF');
// Sunset stays orange (deepened it is brown); a blue deepens just enough for white.
assert.equal(accentTones('#FF8A1F').light.action, '#FF8A1F');
assert.equal(accentTones('#4D9DD1').light.onAction, '#FFFFFF');
assert.ok(hexToOklch(accentTones('#808080').dark.surface).C < 0.01);

// Built once per seed, whatever the case.
assert.equal(accentTones('#a4d65e'), accentTones('#A4D65E'));
assert.equal(new Set(PALETTE).size, PALETTE.length, 'palette has duplicates');

// The picker's HSV round-trips every palette colour, and pasted hex is read like people type it.
for (const hex of PALETTE) {
  const { h, s, v } = hexToHsv(hex);
  assert.equal(hsvToHex(h, s, v), hex);
}
assert.equal(hsvToHex(0, 1, 1), '#FF0000');
assert.equal(hsvToHex(120, 1, 0.5), '#008000');
assert.equal(parseHex(' a4d65e '), '#A4D65E');
assert.equal(parseHex('#abc'), '#AABBCC');
assert.equal(parseHex('#12345'), null);
assert.equal(parseHex('#GGGGGG'), null);

// Surfaces stand apart: a card from the page, a raised fill from both, an accent's tint from both.
const apart = (a, b, min, what) => assert.ok(contrast(a, b) >= min, `${what}: ${a} against ${b} is ${contrast(a, b).toFixed(3)}`);
const styles = readFileSync(new URL('../src/theme/styles.ts', import.meta.url), 'utf8');
const [lightPage, lightCard] = LIGHT_SURFACES;
const lightRaised = '#E6E6E9';
for (const [page, card, raised, what] of [[lightPage, lightCard, lightRaised, 'Light'], [...DARK_SURFACES, 'Dark'], [...AMOLED, 'AMOLED']]) {
  for (const tone of [page, card, raised]) assert.ok(styles.includes(`'${tone}'`), `${what}: styles.ts no longer uses ${tone}`);
  apart(card, page, 1.11, `${what} card`);
  apart(raised, page, 1.11, `${what} raised on the page`);
  apart(raised, card, 1.18, `${what} raised on a card`);
}
const theme = readFileSync(new URL('../src/theme/theme.ts', import.meta.url), 'utf8');
const all = (name) => [...theme.matchAll(new RegExp(`${name}: '(#[0-9A-F]{6})'`, 'g'))].map((match) => match[1]);
const [lightText, darkText, lightTint, darkTint, lightFill, onLightFill, darkFill, onDarkFill] = ['lightText', 'darkText', 'lightSurface', 'darkSurface', 'lightFill', 'onLightFill', 'darkFill', 'onDarkFill'].map(all);
assert.equal(lightText.length, 7);
const tints = [...seeds.map(accentTones).map((t) => [t.lightSurface, t.darkSurface]), ...lightTint.map((tint, i) => [tint, darkTint[i]])];
for (const [light, dark] of tints) {
  for (const under of LIGHT_SURFACES) apart(light, under, 1.08, 'light tint');
  for (const under of [DARK_SURFACES[0], DARK_SURFACES[1], AMOLED[0], AMOLED[1]]) apart(dark, under, 1.15, 'dark tint');
}
lightText.forEach((text, i) => {
  reads(text, [...LIGHT_SURFACES, lightTint[i]], 4.5, 'preset light text');
  reads(darkText[i], [...DARK_SURFACES, ...AMOLED, darkTint[i]], 4.5, 'preset dark text');
  reads(onLightFill[i], [lightFill[i]], 4.5, 'preset light button text');
  reads(all('lightIcon')[i], [...LIGHT_SURFACES, lightTint[i]], 3, 'preset light icon');
  reads(onDarkFill[i], [darkFill[i]], 4.5, 'preset dark button text');
  reads(darkFill[i], [DARK_SURFACES[1]], 3, 'preset dark button on card');
});
// The white glyph on Settings' coloured tiles.
const tiles = [...readFileSync(new URL('../src/components/SettingsList.tsx', import.meta.url), 'utf8').matchAll(/^  \w+: '(#[0-9A-F]{6})',/gm)].map((match) => match[1]);
assert.equal(tiles.length, 10);
tiles.forEach((tile) => reads('#FFFFFF', [tile], 3, 'settings tile'));

console.log(`accent engine: ${seeds.length} seeds, ${pairs} contrast pairs, all pass`);
