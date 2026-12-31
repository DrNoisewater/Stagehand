// Uneven pictures in a fast song: noticed, blamed on the right thing, and given up for in the right order (evenpace.js).
import assert from 'node:assert/strict';
import { createEvenPace, nextEase } from '../src/renderer/js/evenpace.js';

/** Plays `secs` on a pretend screen of `hz`, where every `nth` picture is late. Returns how often it asked for less. */
function play(E, hz, nth, secs, { behind = 0.3, work = 1.4 } = {}) {
  const beat = 1000 / hz;
  let asked = 0;
  for (let t = 0, i = 1; t < secs * 1000; i++) {
    const late = nth && i % nth === 0;
    const gap = beat * (late ? 2 : 1);
    t += gap;
    if (E.push(gap, late ? behind : 0.3, late ? work : 1.4)) asked++;
  }
  return asked;
}
for (const hz of [60, 120, 144, 165]) {
  let E = createEvenPace();
  assert.equal(play(E, hz, 0, 30), 0, `${hz} Hz on time: nothing changes`);
  assert.ok(Math.abs(E.refresh - 1000 / hz) < 0.01);
  E = createEvenPace();
  assert.equal(play(E, hz, 50, 30), 0, `${hz} Hz: one late in fifty isn't choppy`);
  E = createEvenPace();
  assert.ok(play(E, hz, 3, 4) >= 1, `${hz} Hz, every third late: noticed within 4 seconds`);
  // the app busy (songs loading, a panel being built): drawing less wouldn't help
  assert.equal(play(createEvenPace(), hz, 3, 30, { behind: 5 }), 0);
  assert.equal(play(createEvenPace(), hz, 3, 30, { work: 1000 / hz }), 0);
}
// one bad moment isn't enough, and a pause forgets it
const E = createEvenPace();
assert.equal(play(E, 60, 3, 1.6), 0);
E.clear();
assert.equal(play(E, 60, 3, 1.6), 0);

// what goes first, on a slow 60 Hz PC and on a fast screen
function order(st) {
  const out = [];
  for (let s; (s = nextEase(st)) && out.length < 12; ) {
    out.push(s);
    if (s === 'sharp') st.scale = 1;
    if (s === 'background') st.moving = false;
    if (s === 'effects') st.effects = --st.left > 0;
    if (s === 'pace') st.every = 2;
    if (s === 'soft') st.scale = 0.75;
  }
  return out.join(' ');
}
const pc = { auto: true, scale: 1.5, moving: true, effects: true, left: 2, refresh: 16.7, late: 0.3, every: 1, capped: false };
assert.equal(order({ ...pc }), 'sharp background effects effects soft');
assert.equal(order({ ...pc, late: 0.1 }), 'sharp background effects effects', 'a little uneven: never softer than the screen');
assert.equal(order({ ...pc, refresh: 6.9 }), 'sharp background effects effects pace');
assert.equal(order({ ...pc, refresh: 6.9, auto: false }), 'pace', 'graphics you picked stay as they are');
assert.equal(order({ ...pc, auto: false }), '');
assert.equal(order({ ...pc, refresh: 6.9, auto: false, capped: true }), '', 'your own frame rate cap stays');
console.log('Even pictures: noticed, blamed right, eased in order. Passed.');
