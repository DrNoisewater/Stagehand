// The ocarina's rules (js/ocarina.js, js/ocarina-songs.js): the fingering chart, hearing a made-up ocarina in
// breath noise, turning other sounds away, waiting note by note, and scoring a whole song. About 5 s.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHART, HOLES, LOW, HIGH, covered, change, tellChange, keyFrom, KeyFinder, hearTone, NoteEar, QuickEar, Waiter, Performance, tuneFrom, starsFor, EAR_LAG, ClockMatch, soundOf } from '../src/renderer/js/ocarina.js';
import { Finger, Knocks, pulled, LAND, HEARD } from '../src/renderer/js/ocarina-moves.js';
import { SONGS, songById, recognise, wholeSong } from '../src/renderer/js/ocarina-songs.js';
import { engrave, spell, ledgers, values, shape, keyFor, WRITTEN } from '../src/renderer/js/ocarina-notes.js';

const SR = 48000;
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff - 1);
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

/** A made-up ocarina: notes [{ n, s, len }] in seconds, `out` semitones off, breath noise, a soft start and end. */
function play(notes, secs, { out = 0, loud = 0.12, breathy = 0.05 } = {}) {
  const a = new Float32Array(Math.ceil(secs * SR));
  for (let i = 0; i < a.length; i++) a[i] = rnd() * 0.0012;
  for (const x of notes) {
    const from = Math.floor(x.s * SR);
    const len = Math.floor(x.len * SR);
    let ph = 0;
    for (let i = 0; i < len && from + i < a.length; i++) {
      const env = Math.min(1, i / (0.02 * SR), (len - i) / (0.02 * SR));
      const vib = 0.08 * Math.sin((2 * Math.PI * 5 * i) / SR);
      ph += (2 * Math.PI * hz(x.n + out + vib - 0.4 * Math.exp(-i / (0.012 * SR)))) / SR;
      a[from + i] += loud * env * (Math.sin(ph) + 0.05 * Math.sin(2 * ph) + 0.02 * Math.sin(3 * ph) + breathy * rnd());
    }
  }
  return a;
}
/** Listens as the app does: the quick ear on every 128 samples, then the note ear. each(t, note, the quick note) */
function listen(a, ear, each, range) {
  const q = new QuickEar(SR, range);
  for (let i = 0; i + 128 <= a.length; i += 128) {
    const t = (i + 128) / SR;
    const { quick, tone, level } = q.push(a.subarray(i, i + 128));
    const best = quick && { midi: tone && Math.abs(tone.midi - quick.midi) < 0.5 ? tone.midi : quick.midi, level };
    each(t, ear.push(t, best, level), quick ? ear.name(quick.midi - ear.shift - ear.cents / 100) : null);
  }
}

test('the chart: every note has its own fingers, and the scale lifts one at a time', () => {
  const seen = new Set();
  for (let n = LOW; n <= HIGH; n++) {
    const c = CHART[n];
    assert.ok(c.every((x) => HOLES.includes(x)) && new Set(c).size === c.length, `note ${n}`);
    const k = [...c].sort().join();
    assert.ok(!seen.has(k), `note ${n} has fingers of its own`);
    seen.add(k);
  }
  const up = [72, 74, 76, 77, 79, 81, 83];
  for (let i = 1; i < up.length; i++) assert.deepEqual([change(up[i - 1], up[i]).up.length, change(up[i - 1], up[i]).down.length], [1, 0]);
  assert.deepEqual(change(84, 86), { down: [], up: ['LT'] });
  assert.equal(tellChange(change(81, 83)), 'Lift left middle finger');
  assert.equal(tellChange(change(79, 78)), 'Put down right ring finger');
  assert.equal(tellChange({ up: [], down: ['LT', 'LI', 'LM'] }), 'Put down left thumb, index and middle');
  assert.equal(tellChange({ up: ['LT', 'RT'], down: [] }), 'Lift left thumb and right thumb');
  assert.ok(covered(89).size === 0 && covered(72).size === 10);
});

test('every song can be played, and the Zelda ones are the games’ own notes', () => {
  assert.equal(new Set(SONGS.map((s) => s.id)).size, SONGS.length);
  for (const s of SONGS) {
    assert.ok(s.notes.length > 4, s.id);
    for (const x of s.notes) {
      assert.ok(CHART[x.n] && x.d > 0, `${s.id} ${x.n}`);
      if (s.zelda) assert.ok([74, 77, 81, 83, 86].includes(x.n), `${s.id} uses the five notes`);
    }
    // bars come out whole in the old tunes (a pickup and the last bar make one together)
    if (s.shelf === 'more') {
      const last = s.notes[s.notes.length - 1];
      assert.equal((last.t + last.d) % s.bar, 0, `${s.id}: ${last.t + last.d} beats in ${s.bar}`);
    }
  }
  assert.equal(SONGS.filter((s) => s.shelf === 'oot').length, 13);
  assert.equal(recognise([72, 74, 77, 86, 74, 77, 86]).id, 'storms');
  assert.equal(recognise([83, 86, 81, 83, 86, 81]).id, 'lullaby');
  assert.equal(recognise([83, 86, 81, 83, 86]), null);
  assert.equal(wholeSong(songById('lullaby')).length, 12);
  assert.equal(wholeSong(songById('lullaby'))[6].t, 12);
});

test('hearing: right to a few cents over the whole range, and not fooled by other sounds', () => {
  for (const [shift, opts] of [[0, undefined], [12, { lo: 760, hi: 3200 }], [-12, { lo: 190, hi: 800 }]]) {
    for (let n = LOW; n <= HIGH; n++) {
      const a = play([{ n: n + shift, s: 0, len: 0.3 }], 0.3);
      const r = hearTone(a.subarray(8000, 10048), SR, opts);
      assert.ok(r && Math.abs(r.midi - n - shift) < 0.15, `${n + shift}: heard ${r && r.midi.toFixed(2)}`);
    }
  }
  const buf = new Float32Array(2048);
  for (let i = 0; i < buf.length; i++) buf[i] = rnd() * 0.1;
  assert.equal(hearTone(buf, SR), null, 'a hiss');
  // a voice or a guitar: many overtones, low
  for (const f of [110, 165, 220, 330]) {
    for (let i = 0; i < buf.length; i++) buf[i] = [1, 2, 3, 4, 5, 6].reduce((s, h) => s + (0.1 / h) * Math.sin((2 * Math.PI * f * h * i) / SR + h), 0);
    assert.equal(hearTone(buf, SR), null, `a string at ${f} Hz`);
  }
  assert.equal(hearTone(new Float32Array(2048), SR), null, 'silence');
});

test('fast: a note is seen within 17 ms and the one you were asked for counts within 35; other sounds aren’t notes', () => {
  for (let n = LOW; n <= HIGH; n++) {
    const next = n === HIGH ? 84 : n + 1;
    const ear = new NoteEar();
    ear.next = n;
    let seen = null, counted = null, changed = null;
    listen(play([{ n, s: 0.1, len: 0.2 }, { n: next, s: 0.3, len: 0.2 }], 0.5, { breathy: 0.12 }), ear, (t, note, quick) => {
      if (quick === n && seen === null) seen = t - 0.1;
      if (note && note.n === n && counted === null) counted = t - 0.1;
      if (t > 0.3 && quick === next && changed === null) changed = t - 0.3;
    });
    assert.ok(seen > 0 && seen < 0.017, `${n} seen after ${seen}`);
    assert.ok(counted < 0.035, `${n} counted after ${counted}`);
    assert.ok(changed < 0.03, `${n} to ${next} seen after ${changed}`);
  }
  const b = new Float32Array(128);
  for (const f of [0, 110, 165, 220, 330, 400]) {
    const q = new QuickEar(SR);
    for (let i = 0; i < 500; i++) {
      for (let k = 0; k < 128; k++) b[k] = f ? [1, 2, 3, 4, 5, 6].reduce((s, h) => s + (0.1 / h) * Math.sin((2 * Math.PI * f * h * (i * 128 + k)) / SR + h), 0) : rnd() * 0.1;
      assert.equal(q.push(b).quick, null, f ? `a string at ${f} Hz` : 'a hiss');
    }
  }
});

test('any fingers make a sound: the chart’s own notes come out right, and one more hole open is always higher', () => {
  for (let n = LOW; n <= HIGH; n++) assert.ok(Math.abs(soundOf(covered(n)) - n) < 0.6, `${n}: ${soundOf(covered(n))}`);
  const all = covered(72);
  for (const h of all) assert.ok(soundOf(new Set([...all].filter((x) => x !== h))) > 72.4, h);
});

test('which ocarina: its key and how far it is out', () => {
  assert.deepEqual(keyFrom(72.3), { id: 'alto-c', cents: 30 });
  assert.deepEqual(keyFrom(66.8), { id: 'alto-g', cents: -20 });
  assert.equal(keyFrom(75), null);
  const k = new KeyFinder();
  const a = play([{ n: 65, s: 0.2, len: 1.6 }], 2, { out: 0.2 });
  for (let f = 4; f < 118; f++) k.push(f / 60, hearTone(a.subarray(f * 800 - 2048, f * 800), SR, { lo: 190, hi: 3200 }));
  assert.equal(k.result.id, 'alto-f');
  assert.ok(Math.abs(k.result.cents - 20) < 8);
});

test('note by note: a whole song, a flat ocarina, tongued notes, and a wrong one', () => {
  const s = songById('serenade'); // D F A A B: the same note twice
  const notes = s.notes.map((x, i) => ({ n: x.n, s: 0.3 + i * 0.5, len: 0.45 }));
  const run = (list, out, cents = 0) => {
    const ear = new NoteEar({ cents });
    ear.wanted = new Set(s.notes.map((x) => x.n));
    const w = new Waiter(s.notes);
    const said = [];
    listen(play(list, 3.6, { out }), ear, (_t, c) => {
      const r = w.push(c);
      if (r) said.push(r);
    });
    return { w, said };
  };
  for (const out of [0, -0.4, 0.35]) {
    const { w, said } = run(notes, out);
    assert.ok(w.done && said.every((x) => x === 'hit') && w.clean === 1, `${out} out: ${said}`);
  }
  assert.ok(run(notes, 0.8, 80).w.done, 'set for one that’s 80 cents sharp');
  // the A held on instead of tongued again: it waits
  const held = notes.filter((_, i) => i !== 3).map((x, i) => (i === 2 ? { ...x, len: 1.2 } : x)).slice(0, 3);
  const { w, said } = run(held, 0);
  assert.equal(w.i, 3);
  assert.equal(said.at(-1), 'again');
  // a wrong note in the way is counted once, and the right one still lands
  const { w: w2, said: s2 } = run([{ n: 74, s: 0.3, len: 0.4 }, { n: 79, s: 0.8, len: 0.4 }, { n: 77, s: 1.3, len: 0.4 }], 0);
  assert.deepEqual(s2, ['hit', 'wrong', 'hit']);
  assert.deepEqual(w2.miss.slice(0, 2), [0, 1]);
});

test('the whole song: in time, late, missed notes, points and stars', () => {
  const s = songById('storms');
  const notes = wholeSong(s);
  const run = (edit) => {
    const p = new Performance(notes, s.bpm);
    const ear = new NoteEar();
    ear.wanted = new Set(notes.map((x) => x.n));
    const lead = 1;
    const list = p.notes.map((x) => ({ n: x.n, s: lead + x.s, len: x.len * 0.88 })).map(edit).filter(Boolean);
    listen(play(list, lead + p.secs + 0.6), ear, (t, c) => p.push(t - lead - EAR_LAG, c));
    assert.ok(p.done);
    return p.result();
  };
  const good = run((x) => x);
  assert.equal(good.hit, 12);
  assert.ok(good.spot >= 11 && good.held > 0.8 && Math.abs(good.drift) < 0.04 && starsFor(good.acc) === 3, JSON.stringify(good));
  assert.ok(good.points > 1200 && good.streak === 12);
  const late = run((x) => ({ ...x, s: x.s + 0.13 }));
  assert.ok(late.hit === 12 && late.drift > 0.08 && late.spot < 3, JSON.stringify(late));
  const holes = run((x, i) => (i === 2 || i === 7 ? null : x));
  assert.deepEqual([holes.hit, holes.missed], [10, [2, 7]]);
  const wrong = run((x) => ({ ...x, n: 79 }));
  assert.equal(wrong.hit, 0);
  assert.equal(run(() => null).acc, 0);
});

test('a tune of your own: the top line of a piece, moved to where an ocarina can play it', () => {
  const N = [];
  // E major, low, with chords under it
  [64, 66, 68, 69, 71, 73, 75, 76].forEach((n, i) => N.push(i * 24, 24, n, 1, 90, i * 24, 24, n - 16, 0, 60, i * 24, 24, n - 4, 1, 70));
  const t = tuneFrom({ div: 24, notes: N, tempo: [[0, 110]], sigs: [[0, 4, 4, 0]] });
  assert.equal(t.notes.length, 8);
  assert.deepEqual(t.notes.map((x) => x.n - t.notes[0].n), [0, 2, 4, 5, 7, 9, 11, 12]);
  assert.ok(t.notes.every((x) => CHART[x.n] && [0, 2, 4, 5, 7, 9, 11].includes(x.n % 12)), 'no sharps');
  assert.equal(t.bpm, 110);
  assert.equal(tuneFrom({ notes: [] }), null);
});

test('the clocks: late messages don’t move a note, and a hiccup in the sound is over within a second', () => {
  const c = new ClockMatch();
  let worst = 0, after = 0;
  for (let i = 0; i < 3000; i++) {
    const at = i / 190;
    const stall = i >= 1000 ? 0.4 : 0; // the sound stood still for 0.4 s
    const real = at + 5 + stall;
    const t = c.push(at, real + 0.004 + Math.abs(rnd()) * 0.02 + (i % 200 < 20 ? 0.1 : 0));
    const off = Math.abs(t - real);
    if (i > 100 && i < 1000) worst = Math.max(worst, off);
    if (i > 1200) after = Math.max(after, off);
  }
  assert.ok(worst < 0.01, `off by ${worst}`);
  assert.ok(after < 0.01, `still off by ${after}`);
});
test('the fingers: every cover and lift ends where it should, in time, also when it changes its mind halfway', () => {
  for (const f of 'TIMRP') {
    const x = new Finger(f);
    assert.equal(x.go(1), true);
    assert.equal(x.go(1), false);
    const run = (ms) => {
      let top = -9;
      let low = 9;
      for (let t = 0; t < ms; t += 4) {
        x.step(0.004);
        top = Math.max(top, x.root);
        low = Math.min(low, x.root);
      }
      return [low, top];
    };
    run(600);
    assert.deepEqual([x.root, x.mid, x.end, x.press].map((v) => +v.toFixed(3)), [1, 1, 1, 0]);
    x.go(0);
    const [low] = run(LAND * x.pace + 4);
    assert.ok(Math.abs(x.root) < 0.03, `${f} is down when its note starts: ${x.root}`);
    assert.ok(low > -0.03, 'not into the clay');
    run(40);
    assert.ok(x.press > 0.9, 'and presses');
    // heard: it was already on its way
    x.go(1);
    run(30);
    const at = x.root;
    x.go(0, HEARD);
    x.step(0.004);
    assert.ok(Math.abs(x.root - at) < 0.75);
    const [, top] = run(500);
    assert.ok(top <= at + 0.01);
    assert.equal(+x.root.toFixed(3), 0);
    assert.equal(x.moving, false);
  }
  // the ring finger brings the little one along, and it all dies away
  const hand = Object.fromEntries([...'TIMRP'].map((f) => [f, new Finger(f)]));
  hand.R.go(1);
  hand.R.step(0.1);
  assert.ok(pulled(hand, 'P') > 0.02 && pulled(hand, 'P') < 0.2 && pulled(hand, 'I') === 0);
  const k = new Knocks();
  k.add({ x: 1, z: 1, up: 1, wait: 20 });
  assert.equal(k.step(0.01).x, 0);
  assert.ok(k.step(0.03).x > 0.1);
  for (let i = 0; i < 80; i++) k.step(0.01);
  assert.equal(k.list.length, 0);
});

test('written music: lines, ledger lines, sharps and flats', () => {
  assert.deepEqual([64, 71, 77, 69, 89].map((n) => spell(n).step), [0, 4, 8, 3, 15]); // E4 B4 F5 A4 F6
  assert.deepEqual([spell(78).alter, spell(78).step, spell(70).alter, spell(70).step], [1, 8, -1, 4]);
  assert.deepEqual(spell(78, 1), { step: 8, letter: 3, alter: 1 });
  assert.deepEqual([ledgers(8), ledgers(9), ledgers(10), ledgers(15), ledgers(-3)], [[], [], [10], [10, 12, 14], [-2]]);
  assert.equal(keyFor(songById('greensleeves').notes), 0);
  assert.equal(keyFor([78, 78, 78, 78, 79].map((n) => ({ n }))), 1);
});

test('written music: lengths, ties, rests, bar lines and beams', () => {
  assert.deepEqual([values(4), values(5), values(20), values(6)], [[4], [4, 1], [16, 4], [6]]);
  assert.deepEqual(shape(6), { base: 4, dots: 1, flags: 0 });
  // four eighths in 4/4: beamed a beat at a time; a long note over the bar line is tied
  const w = engrave([0, 0.5, 1, 1.5].map((t) => ({ n: 76, t, d: 0.5 })).concat({ n: 76, t: 3, d: 2 }), [{ t: 0, num: 4, den: 4 }]);
  assert.deepEqual(w.beams, [[0, 1], [2, 3]]);
  assert.deepEqual(w.bars, [16]);
  assert.deepEqual(w.items.slice(4).map((x) => [x.rest, x.s, x.len, x.tie, x.tied]), [[true, 8, 4, false, false], [false, 12, 4, true, false], [false, 16, 4, false, true]]);
  // no time signature: no bar lines
  assert.deepEqual(engrave([{ n: 72, t: 0, d: 9 }]).bars, []);
  // a pickup is found from the tune itself
  const grace = engrave(songById('grace').notes, [{ t: 0, num: 3, den: 4 }]);
  assert.equal(grace.bars[0], 4);
  // every tune writes each of its notes once (plus ties)
  for (const s of SONGS) assert.equal(engrave(s.notes, [{ t: 0, num: s.bar, den: 4 }]).items.filter((x) => !x.rest && !x.tied).length, s.notes.length, s.id);
});

test('written music: every tune sits on the staff, nothing above it', () => {
  for (const song of SONGS) {
    for (const x of song.notes) {
      const { step } = spell(x.n + WRITTEN);
      assert.ok(step <= 8 && step >= -2, `${song.title}: a note at step ${step}`); // the top line is 8; -2 is middle C
    }
  }
  assert.equal(spell(89 + WRITTEN).step, 8); // the ocarina's highest note: on the top line
  assert.equal(spell(83 + WRITTEN).step, 4); // B: the middle line
});
