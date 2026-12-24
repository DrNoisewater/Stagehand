// 4.62: what your keys did, as the headset shows it the moment a key's message arrives; how long that takes; and the
// headset coming off and going back on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PianoHits, chordsOf, Delay, LASTS, EARLY, LATE } from '../src/companion/pianohits.js';
import { Comeback, Worn } from '../src/companion/comeback.js';
import { KeysJudge } from '../src/renderer/js/piano-arrange.js';

const N = [[1, 0.5, 60, 1], [1, 0.5, 64, 1], [1, 0.5, 67, 1], [1.02, 2, 48, 0], [2, 0.2, 60, 1], [2.25, 0.2, 60, 1], [4, 1, 72, 1]];

test('hits, wrong keys, misses, held and let go early', () => {
  const h = new PianoHits();
  h.part(N);
  h.step(0.9, 900);
  assert.equal(h.press(60, 0.95, 950), 'hit');
  assert.equal(h.press(61, 0.95, 950), 'wrong');
  assert.equal(h.press(64, 1.1, 1100), 'hit');
  assert.equal(h.press(48, 1.0, 1000), 'hit');
  h.step(1.15, 1150);
  assert.deepEqual(h.fx.map((f) => f.kind), ['hit', 'wrong', 'hit', 'hit']);
  h.step(1.22, 1220);
  assert.ok(!h.fx.some((f) => f.midi === 60), 'the first one’s mark is over already');
  assert.equal(h.of(N[2]), 'miss', 'the chord’s third key never came');
  assert.equal(h.of(N[0]), 'hit');
  h.release(48, 1.5);
  assert.equal(h.of(N[3]), 'let', 'let go long before its end');
  h.release(60, 1.45);
  assert.equal(h.of(N[0]), 'hit', 'about at its end: fine');
  // the same key twice: each press its own note
  h.step(1.99, 1990);
  assert.equal(h.press(60, 2.0, 2000), 'hit');
  h.release(60, 2.1);
  assert.equal(h.press(60, 2.24, 2240), 'hit');
  assert.equal(h.of(N[4]) + h.of(N[5]), 'hithit');
  assert.equal(h.press(60, 2.3, 2300), 'wrong', 'nothing left to hit');
  // back a bit: from there on it's all still to play
  h.step(0.5, 9000);
  assert.equal(h.of(N[0]), undefined);
  for (const k in LASTS) assert.ok(LASTS[k] <= 0.45, 'short');
});

test('just listening: notes going by aren’t misses; a stopped song asks for nothing', () => {
  const h = new PianoHits();
  h.part(N);
  for (let t = 0; t < 5; t += 0.1) h.step(t, t * 1000);
  assert.equal(h.did.size, 0);
  assert.equal(h.press(61, 5, 5000, { asked: false }), 'free');
  assert.equal(h.fx.length, 0);
});

test('the headset and the PC call a press the same', () => {
  const j = new KeysJudge(N.map(([t, d, midi, hand]) => ({ t, d, midi, hand })));
  const h = new PianoHits();
  h.part(N);
  assert.equal(EARLY, j.early0);
  assert.equal(LATE, j.late0);
  let x = 7;
  const R = () => ((x = (x * 16807) % 2147483647) / 2147483647);
  let at = 0;
  for (let t = 0; t < 5; t += 0.02) {
    j.tick(t);
    h.step(t, t * 1000);
    if (R() < 0.35) {
      const n = N[Math.floor(R() * N.length)];
      at = t + 0.005;
      assert.equal(h.press(n[2], at, at * 1000) === 'hit', j.press(at, n[2]) >= 0, `${n[2]} at ${at}`);
    }
  }
});

test('chords are tied together, hand by hand', () => {
  assert.deepEqual(chordsOf(N), [{ t: 1, lo: 60, hi: 67, hand: 1, n: 3 }]);
});

test('how long from key to light', () => {
  const d = new Delay();
  assert.equal(d.now, null);
  for (let i = 0; i < 5; i++) d.arrived(1000 + i, 1008 + i + i), d.shown(1040 + i);
  assert.deepEqual(d.now, { way: 10, all: 40 });
  d.arrived(0, 99999); // nonsense (a clock not known yet) is left out
  assert.equal(d.wait.length, 0);
});

test('the headset off and on: paused once, its own prompt first, then one card', () => {
  const c = new Comeback();
  assert.equal(c.see('hidden', 1000, true), 'pause');
  assert.equal(c.tick(1500, { playing: false }), null);
  // back on: the headset's own question is up; nothing of ours, however long it takes
  assert.equal(c.see('visible-blurred', 60000, false), null);
  for (let t = 60000; t < 75000; t += 500) assert.equal(c.tick(t, {}), null);
  assert.ok(c.quiet);
  c.see('visible', 75000, false);
  assert.equal(c.tick(75100, {}), null, 'a moment first');
  assert.equal(c.tick(76000, { ready: false }), null, 'the room isn’t back yet');
  assert.equal(c.tick(76100, { ready: true }), 'card');
  for (let t = 76200; t < 90000; t += 500) assert.equal(c.tick(t, {}), null, 'once');
  assert.ok(!c.quiet);
  // the room never comes back: the card shows all the same
  c.see('hidden', 1e5, true);
  c.see('visible', 2e5, false);
  assert.equal(c.tick(2e5 + 3900, { ready: false }), null);
  assert.equal(c.tick(2e5 + 4100, { ready: false }), 'card');
});

test('its own menu up for a moment leaves the song alone; longer pauses it; a stopped song gets no card', () => {
  const c = new Comeback();
  c.see('visible-blurred', 0, true);
  assert.equal(c.tick(200, { playing: true }), null);
  c.see('visible', 300, true);
  assert.equal(c.tick(2000, { playing: true }), null);
  c.see('visible-blurred', 3000, true);
  assert.equal(c.tick(3500, { playing: true }), 'pause');
  assert.equal(c.tick(3600, { playing: true }), null, 'said once');
  c.see('visible', 5000, false);
  assert.equal(c.tick(5800, {}), 'card');
  c.see('hidden', 6000, false);
  c.see('visible', 7000, false);
  assert.equal(c.tick(8000, {}), 'back');
  // you pressed play on the PC meanwhile: no card
  c.see('hidden', 9000, true);
  c.see('visible', 10000, true);
  assert.equal(c.tick(11000, { playing: true }), null);
  assert.equal(c.tick(12000, { playing: false }), null);
});

test('4.65: a headset that wakes up on a desk is never on a head; a real head is, within a few seconds', () => {
  const q = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
  const run = (w, from, to, at) => {
    let turned = 0;
    for (let t = from; t < to; t += 14) if (w.frame(t, ...at(t))) turned = turned || t;
    return turned;
  };
  // on the desk for two minutes: its own trembling (a third of a millimetre), and it finds the room again every few seconds
  const desk = new Worn();
  run(desk, 0, 120000, (t) => [[0.3 * Math.floor(t / 6000) + 0.00015 * Math.sin(t / 9), 0.8, 0], q(0.001 * Math.sin(t / 13))]);
  assert.equal(desk.on, false);
  // sitting still with a guitar, a head sways a little
  const head = (t) => [[0.012 * Math.sin(t / 900), 1.2, 0.006 * Math.sin(t / 700)], q(0.03 * Math.sin(t / 800))];
  const w = new Worn();
  const at = run(w, 0, 60000, head);
  assert.ok(w.on && at < 4000, `after ${at} ms`);
  // put down without a word: it stops counting
  run(w, 60000, 85000, () => [[0, 0.8, 0], q(0)]);
  assert.equal(w.on, false);
  // and taken off
  run(w, 85000, 90000, head);
  assert.equal(w.on, true);
  w.off();
  assert.equal(w.on, false);
});
