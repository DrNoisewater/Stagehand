// Where a riff goes on the neck: the way songs are played, the strings' stiffness, the library's count. node test/fretboard.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fitShapes, placed } from '../src/renderer/js/tabfit.js';
import { feelStrings } from '../src/renderer/js/stiffness.js';
import { waysFor, unlikely, useLibrary } from '../src/renderer/js/ways.js';

const require = createRequire(import.meta.url);
const { newWays, teach, picksOf, pack, unpack, id, stepId, NP } = require('../src/main/core/ways.js');
const { WaysBook } = require('../src/main/services/waysbook.js');

const OPEN = [40, 45, 50, 55, 59, 64];
const box = (per, down = false, gap = 0.25) => {
  const out = [];
  const S = per.map((_, i) => i);
  if (down) S.reverse();
  for (const s of S) for (const f of down ? [...per[s]].reverse() : per[s]) out.push({ t: out.length * gap, dur: gap - 0.03, midi: OPEN[s] + f, s, f });
  return out;
};
const all = (a, b) => Array(6).fill([a, b]);
const wrong = (run, o = {}) => fitShapes(run, { kind: 'guitar', ...o }).filter((r, i) => r.pos[0].s !== run[i].s).length;

// a run in one place stays there, up and down the strings: it once walked down to the open strings (4.67)
for (const f of [5, 7]) for (const down of [false, true]) assert.equal(wrong(box(all(f, f + 2), down)), 0, `${f}–${f + 2} ${down ? 'down' : 'up'}`);
for (const down of [false, true]) {
  assert.equal(wrong(box([[0, 1, 3], [0, 2, 3], [0, 2, 3], [0, 2], [0, 1, 3], [0, 1, 3]], down)), 0, 'an open scale stays open');
  assert.equal(wrong(box([[8, 10], [7, 8, 10], [7, 9, 10], [7, 9, 10], [8, 10], [7, 8, 10]], down)), 0, 'a scale at the 7th fret stays there');
}

// the same pitches, told apart by the strings: a made-up guitar whose strings are as stiff as real ones
const SR = 24000;
const B = [14e-5, 9e-5, 5.6e-5, 10.4e-5, 4.3e-5, 1.45e-5];
const play = (run) => {
  const x = new Float32Array(Math.ceil((run.at(-1).t + 0.6) * SR));
  for (const n of run) {
    const f0 = 440 * 2 ** ((n.midi - 69) / 12);
    const b = B[n.s] * 2 ** (n.f / 6);
    for (let k = 1; k < 26; k++) {
      const f = k * f0 * Math.sqrt(1 + b * k * k);
      if (f > SR * 0.46) break;
      for (let i = 0; i < n.dur * SR; i++) x[Math.round(n.t * SR) + i] += (Math.sin((2 * Math.PI * f * i) / SR) * Math.exp((-i / SR) * (3 + k * 0.4)) * Math.min(1, i / 40)) / k;
    }
  }
  return x;
};
const clean = (run) => run.map(({ t, dur, midi }) => ({ t, dur, midi, keep: true }));
for (const [name, run] of [['12th fret box', box([[12, 15], [12, 14], [12, 14], [12, 14], [12, 15], [12, 15]])], ['5–7', box(all(5, 7), true)], ['all along the A string', box([[], [0, 2, 3, 5, 7, 8, 10, 12]])]]) {
  const evs = clean(run);
  const mine = feelStrings(play(run), SR, evs, OPEN, (l) => placed(l, { kind: 'guitar' }));
  assert.equal(mine.length, 6);
  const bad = fitShapes(evs, { kind: 'guitar' }).filter((r, i) => r.pos[0].s !== run[i].s).length;
  assert.ok(bad <= 1, `${name}: ${bad} of ${run.length} on the wrong string`);
}

// counting a chart, keeping it, sending it: the page reads the same numbers
{
  const tab = { tuning: [-2, 0, 0, 0, 0, 0], notes: [{ t: 0, s: 0, f: 5 }, { t: 0.5, s: 0, f: 7 }, { t: 1, s: 1, f: 5 }, { t: 1.2, s: 1, f: 5, mute: true }, { t: 9, s: 1, f: 7 }], chordEvents: [{ t: 1.5, chord: 0, strings: [{ s: 0, f: 5 }, { s: 1, f: 5 }, { s: 2, f: 5 }] }], chords: [] };
  const picks = picksOf(tab, 'guitar');
  assert.equal(picks.length, 5, 'a dead note says nothing');
  assert.deepEqual(picks[0].pos, [[0, 5, 43]]);
  const W = teach(newWays(), picks);
  assert.equal(W.pair[id(0, 5) * NP + id(0, 7)], 1);
  assert.equal(W.step[stepId(0, 5, 0, 7)], 1);
  assert.deepEqual(W.shape['0.7.12'], { '012/111': 1 });
  assert.equal(W.pair[id(1, 5) * NP + id(1, 7)], 0, 'nor does a long rest');
  assert.deepEqual(pack(unpack(pack(W))), pack(W));
  // a hundred songs that all go 5 → 7 on one string: that's how it's played now
  const many = newWays();
  for (let i = 0; i < 100; i++) teach(many, picks);
  const go = () => unlikely(waysFor('guitar'), { s: 0, f: 5 }, { s: 0, f: 7, midi: 47 }, OPEN);
  const before = go();
  useLibrary({ guitar: pack(many) });
  assert.ok(go() < before);
  useLibrary(null);
}

// the book: each part once, kept in a file, a spoilt song skipped
{
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ways-')), 'c', 'book.json');
  const songs = [{ title: 'A', p: ['a1', 'a2'] }, { title: 'B', p: ['b1'] }];
  let reads = 0;
  const o = { file, songs: () => songs, parts: (s) => s.p.map((x) => ({ id: x, type: x === 'a2' ? 'bass' : 'lead' })), read: async (s, x) => { reads++; if (x === 'b1') throw new Error('spoilt'); return { notes: [{ t: 0, s: 0, f: 3 }, { t: 0.2, s: 0, f: 5 }] }; } };
  const book = new WaysBook(o);
  assert.equal(await book.get(), null);
  while (await book.step());
  await book.stop();
  assert.equal(reads, 3);
  const again = new WaysBook(o);
  assert.equal(await again.step(), false);
  const got = await again.get();
  assert.equal(reads, 3);
  assert.equal(got.guitar.songs, 1);
  assert.equal(got.bass.songs, 1);
}
console.log('fretboard: all passed');
