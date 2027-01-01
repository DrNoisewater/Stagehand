// 4.74: songs with a capo: which shapes and numbers are shown, and where (capo.js). node test/capo.test.mjs
import assert from 'node:assert/strict';
import { markCapo, fretText, capoChord, moveChord, chordPicture, capoPicture } from '../src/renderer/js/capo.js';

const tab = { type: 'lead', strings: 6, capo: 2, tuning: [0, 0, 0, 0, 0, 0] };
const G = [5, 4, 0, 0, 0, 5];
// however the chart names it, the shape and the sound come out right
assert.deepEqual(capoChord('A', G, tab), { shape: 'G', sounds: 'A' });
assert.deepEqual(capoChord('G', G, tab), { shape: 'G', sounds: 'A' });
assert.deepEqual(capoChord('', G, tab), { shape: 'G', sounds: 'A' });
assert.equal(capoChord('A', G, { ...tab, capo: 0 }), null);
// a guitar tuned down a half step keeps its shapes' names
assert.equal(capoChord('', G, { ...tab, tuning: [-1, -1, -1, -1, -1, -1] }).shape, 'G');
assert.equal(moveChord('G/B', 2), 'A/C#');

const at = (fret, t) => ({ t, end: t + 1, fret, width: 4 });
const song = (...a) => ({ ...tab, anchors: a });
const near = (t) => t.anchors.map((a) => a.near);
assert.deepEqual(near(markCapo(song(at(3, 0), at(5, 10), at(9, 20)))), [true, true, false]);
assert.deepEqual(near(markCapo(song(at(3, 0), at(7, 10), at(3, 11)))), [true, true, true], 'a short trip up keeps the numbers as they are');
assert.deepEqual(near(markCapo(song(at(3, 0), at(9, 10)), 'off')), [false, false]);
assert.deepEqual(near(markCapo(song(at(3, 0), at(9, 10)), 'all')), [true, true]);
assert.deepEqual(near(markCapo({ ...song(at(1, 0)), capo: 0 })), [false]);
assert.equal(fretText(5, { near: true }, 2), 3);
assert.equal(fretText(9, { near: false }, 2), 9);
assert.equal(fretText(0, { near: true }, 2), 0);
for (const svg of [capoPicture(2), capoPicture(7, 4, { off: true, lowTop: true }), chordPicture(G, [2, 1, 0, 0, 0, 3], { capo: 2 })]) assert.ok(/^<svg .*<\/svg>$/s.test(svg) && !/NaN|undefined/.test(svg));
console.log('ok   capo: shapes, sounds, numbers near it and up the neck');
