/* Piano: the rules a part is written by (grid, keys, chord names, the key), and scoring a keyboard. `node test/keys.test.mjs` */
import assert from 'node:assert';
import { makeGrid, bestChord, chordName, findKey, spell, keyAccidentals, KeysJudge, TPB, partEvents, concertMidi } from '../src/renderer/js/piano-arrange.js';

let passed = 0;
const test = (name, fn) => {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
};

// bars of 4/4 at 120 a minute
const beats = [];
for (let i = 0; i <= 20; i++) beats.push({ t: 1 + i * 0.5, m: i % 4 === 0 ? i / 4 : -1 });

test('the grid follows the song’s beats and bars', () => {
  const g = makeGrid(beats);
  assert.strictEqual(g.stepOf(1), 0);
  assert.strictEqual(g.stepOf(1.25), TPB / 2);
  assert.strictEqual(g.timeOf(TPB * 3), 2.5);
  assert.strictEqual(g.bars.length, 5);
  assert.deepStrictEqual(g.bars.slice(0, 2).map((b) => [b.k0, b.k1, b.beats]), [[0, 16, 4], [16, 32, 4]]);
  assert.strictEqual(g.barAt(17), 1);
});

test('a guitar note sounds the right piano key (tuning, capo)', () => {
  assert.strictEqual(concertMidi({ type: 'lead', tuning: [0, 0, 0, 0, 0, 0] }, 5, 0), 64);
  assert.strictEqual(concertMidi({ type: 'lead', tuning: [-2, 0, 0, 0, 0, 0] }, 0, 0), 38); // drop D
  assert.strictEqual(concertMidi({ type: 'lead', tuning: [0, 0, 0, 0, 0, 0], capo: 2 }, 1, 0), 47);
  assert.strictEqual(concertMidi({ type: 'bass', tuning: [0, 0, 0, 0] }, 0, 5), 33);
  // muted strums are left out
  assert.strictEqual(partEvents({ type: 'lead', tuning: [], notes: [{ t: 0, s: 0, f: 3, mute: true }], chordEvents: [] }).length, 0);
});

test('chords are named as on a lead sheet', () => {
  const w = (pcs, bassPc = null) => {
    const a = new Array(12).fill(0);
    pcs.forEach((p) => (a[p] += 1));
    return bestChord(a, bassPc);
  };
  assert.strictEqual(chordName(w([0, 4, 7, 0])), 'C');
  assert.strictEqual(chordName(w([9, 0, 4, 9])), 'Am');
  assert.strictEqual(chordName(w([4, 11, 4])), 'E5');
  assert.strictEqual(chordName(w([7, 11, 2, 5], 7)), 'G7');
  assert.strictEqual(chordName(w([10, 2, 5], 10), -2), 'B♭');
});

test('the key comes from the song', () => {
  const major = [6, 0, 3, 0, 4, 3, 0, 5, 0, 3, 0, 2]; // C major scale, weighted
  assert.strictEqual(findKey(major).name, 'C major');
  const minor = [3, 0, 2, 0, 3, 0, 0, 2, 0, 6, 0, 2]; // A minor
  assert.strictEqual(findKey(minor).name, 'A minor');
  assert.strictEqual(findKey(minor).fifths, 0);
});

test('notes are spelled in the key', () => {
  assert.deepStrictEqual([spell(66, 1).letter, spell(66, 1).acc], [3, 1]); // F♯ in G major
  assert.deepStrictEqual([spell(70, -1).letter, spell(70, -1).acc], [6, -1]); // B♭ in F major
  assert.strictEqual(spell(60, 0).step, 28); // middle C
  assert.deepStrictEqual(keyAccidentals(2), [1, 0, 0, 1, 0, 0, 0]); // D major: F♯ C♯
  assert.deepStrictEqual(keyAccidentals(-1), [0, 0, 0, 0, 0, 0, -1]); // F major: B♭
});

test('scoring a keyboard: on time hits, late misses, wrong keys noted, held notes fill', () => {
  const notes = [{ t: 1, d: 0.5, midi: 60 }, { t: 1, d: 0.5, midi: 64 }, { t: 2, d: 1, midi: 67 }, { t: 3, d: 0.25, midi: 65 }];
  const j = new KeysJudge(notes);
  j.press(1.03, 60);
  j.press(0.95, 64);
  j.press(1.5, 61); // a wrong key
  j.tick(1.6);
  j.press(2.3, 67); // too late for G
  j.tick(3.5);
  assert.deepStrictEqual(j.result, ['hit', 'hit', 'miss', 'miss']);
  assert.strictEqual(j.wrong.length, 2); // the wrong key, and the late G
  assert.strictEqual(j.accuracy, 0.5);
  assert.strictEqual(j.bestStreak, 2);
  // holding: C held to 1.4 (released), E held through to the note's end
  j.reset(0);
  j.press(1, 60);
  j.press(1, 64);
  j.tick(1.4);
  j.release(1.4, 60);
  j.tick(1.7);
  assert.ok(Math.abs(j.heldTo[0] - 1.4) < 1e-6);
  assert.ok(Math.abs(j.heldTo[1] - 1.5) < 1e-6);
  // jumping back forgets from there
  j.rewind(0.5);
  assert.deepStrictEqual(j.result, [null, null, null, null]);
  assert.strictEqual(j.judged, 0);
});

console.log(`keys: ${passed} passed`);
