import test from 'node:test';
import assert from 'node:assert/strict';
import { singerTune, keyFor, scaleOf } from '../src/renderer/js/piano-tune.js';
import { melodyArrangement, vocalOnly } from '../src/renderer/js/piano-melody.js';
import { partEvents } from '../src/renderer/js/piano-arrange.js';

// a singer's line, 10 ms a frame: [from s, to s, pitch] pieces, silence elsewhere
function line(pieces, length = 12) {
  const T = Math.round(length / 0.01);
  const midi = new Float32Array(T).fill(NaN);
  const conf = new Float32Array(T);
  for (const [a, b, p] of pieces) {
    for (let f = Math.round(a / 0.01); f < Math.round(b / 0.01); f++) {
      midi[f] = typeof p === 'function' ? p(f * 0.01) : p;
      conf[f] = 0.9;
    }
  }
  return { t0: 0, hop: 0.01, midi, conf };
}

test('in-between notes lean toward the key; clear blue notes stay', () => {
  const C = scaleOf({ tonic: 0, minor: false });
  assert.equal(keyFor(63.6, C), 64); // a flat E is still E
  assert.equal(keyFor(63.4, C), 64); // between E flat and E: E, the one in the key
  assert.equal(keyFor(62.6, C), 62); // between D and E flat: D
  assert.equal(keyFor(63.05, C), 63); // a squarely sung E flat is kept
  assert.equal(keyFor(66.5, C), 67);
});

test('one key per sung word, scoops and vibrato are not keys, a held run is', () => {
  const words = [{ t: 1, d: 0.4, w: 'la' }, { t: 1.5, d: 0.9, w: 'long' }, { t: 3, d: 0.4, w: 'end' }];
  const tr = line([
    [1.0, 1.04, 57], [1.04, 1.45, 60], // a quick scoop into C
    [1.5, 1.9, (t) => 64 + 0.4 * Math.sin(t * 2 * Math.PI * 6)], // E with vibrato
    [1.9, 2.4, 62], // the same word moves down to D
    [3.0, 3.4, 67.45], // a sharp-ish G
  ]);
  const tune = singerTune(tr, { words, key: { tonic: 0, minor: false } });
  assert.deepEqual(tune.map((n) => n.midi), [60, 64, 62, 67]);
  assert.equal(tune[0].t, 1);
  assert.equal(tune[0].word, 'la');
  assert.equal(tune[1].t, 1.5);
  assert.equal(tune[2].word, undefined);
  assert.ok(Math.abs(tune[2].t - 1.9) < 0.05);
});

const beats = Array.from({ length: 81 }, (_, i) => ({ t: i * 0.5, m: i % 4 ? -1 : i / 4 }));
const tab = (type, notes) => ({ type, beats, tuning: [0, 0, 0, 0, 0, 0], notes, length: 40 });

test('while someone sings, the right hand plays only the tune; the lead guitar fills the gaps', () => {
  const words = Array.from({ length: 8 }, (_, i) => ({ t: 8 + i * 0.5, d: 0.4, w: 'w' + i }));
  const tune = words.map((w, i) => ({ t: w.t, d: 0.45, midi: 60 + (i % 3) * 2, word: w.w }));
  // the lead plays all the way through: an intro, under the singing, and after
  const lead = tab('lead', Array.from({ length: 60 }, (_, i) => ({ t: 2 + i * 0.25, s: 2, f: 5 + (i % 5) })));
  const bass = tab('bass', Array.from({ length: 40 }, (_, i) => ({ t: 2 + i * 0.5, s: 0, f: i % 4 === 0 ? 5 : 7 })));
  const a = melodyArrangement({ lead, bass: { ...bass, tuning: [0, 0, 0, 0] }, lyrics: words, tune, beats, length: 40 });
  for (const [id, notes] of Object.entries(a.levels)) {
    let last = -Infinity;
    for (const n of notes) {
      assert.ok(n.t >= last && n.d > 0 && Number.isInteger(n.midi) && n.midi >= 21 && n.midi <= 108, id);
      last = n.t;
    }
    const right = notes.filter((n) => n.hand === 'R');
    const singing = right.filter((n) => n.t >= 7.7 && n.t < 12);
    assert.ok(singing.length > 0 && singing.every((n) => n.from === 'voice'), `${id}: only the tune while singing`);
    assert.ok(right.some((n) => n.from === 'guitar' && n.t < 7), `${id}: the guitar before the singing`);
    if (id !== 'easy') assert.ok(notes.some((n) => n.hand === 'L'), `${id}: a left hand`);
  }
  // the tune keeps its intervals, only moved by octaves
  const sung = a.levels.expert.filter((n) => n.from === 'voice').map((n) => n.midi);
  assert.deepEqual(sung.map((m) => m - sung[0]), tune.map((n) => n.midi - tune[0].midi));
  assert.ok(a.levels.expert.filter((n) => n.from === 'voice').every((n) => n.word));
});

test('a guitar leaking into the vocals track is not a singer', () => {
  const lead = tab('lead', [{ t: 1, s: 2, f: 5 }, { t: 2, s: 2, f: 7 }, { t: 3, s: 2, f: 9 }]);
  const played = partEvents(lead).map((e) => e.top);
  const echoes = played.map((m, i) => ({ t: 1 + i + 0.02, d: 0.5, midi: m + 12 }));
  const singer = played.map((m, i) => ({ t: 1 + i, d: 0.5, midi: m + 1 }));
  assert.equal(vocalOnly(echoes, lead).length, 0);
  assert.equal(vocalOnly(singer, lead).length, 3);
});
