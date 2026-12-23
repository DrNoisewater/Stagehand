// The headset's song list under a finger: a tap, a drag, a flick that glides and stops, a touch that
// catches it, and the springy ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Flick, TAU } from '../src/companion/flick.js';

const make = (pos = 0, max = 30) => {
  const f = new Flick({ rowH: 100, slop: 25 });
  f.to(pos);
  f.step(0.01, max);
  return f;
};
/** A finger going up the panel `by` pixels in `ms`, a picture every 11 ms. */
const swipe = (f, by, ms, at = 0, from = 600) => {
  f.down(from, at);
  for (let t = 11; t <= ms; t += 11) f.move(from - (by * t) / ms, at + t);
  return at + Math.floor(ms / 11) * 11;
};
const settle = (f, max = 30) => {
  let n = 0;
  while (f.moving && n++ < 2000) f.step(1 / 72, max);
  return n / 72;
};

test('a short still touch is a tap; a long one isn’t', () => {
  const f = make(5);
  f.down(400, 0, 100);
  f.move(410, 50, 104);
  assert.deepEqual(f.up(120), { tap: true });
  assert.equal(f.pos, 5, 'the list didn’t move');
  assert.equal(f.moving, false);
  f.down(400, 1000);
  assert.deepEqual(f.up(1700), { tap: false });
});

test('a drag follows the finger one to one, and is no tap', () => {
  const f = make(5);
  f.down(600, 0);
  for (let t = 100, y = 600; y >= 300; t += 100, y -= 25) f.move(y, t);
  // (the still spot comes off the start, so it begins without a jump)
  assert.ok(Math.abs(f.pos - (5 + (300 - 25) / 100)) < 1e-9, `${f.pos}`);
  // the finger stops before letting go: no glide
  for (let t = 1400; t < 1600; t += 11) f.move(300, t);
  assert.deepEqual(f.up(1600), { tap: false });
  assert.equal(f.v, 0);
  assert.equal(f.moving, false);
});

test('a sideways slide isn’t a tap either', () => {
  const f = make(5);
  f.down(400, 0, 100);
  f.move(401, 60, 180);
  assert.deepEqual(f.up(80), { tap: false });
});

test('a flick glides on, slows down and stops', () => {
  const f = make(2);
  const t = swipe(f, 200, 110);
  const let_go = f.pos;
  assert.deepEqual(f.up(t), { tap: false });
  assert.ok(f.v > 10, `${f.v} rows a second`);
  const v = f.v;
  for (let i = 0; i < Math.round(TAU * 100); i++) f.step(0.01, 30);
  assert.ok(Math.abs(f.v - v / Math.E) < v * 0.02, 'a third as fast after the time constant');
  const took = settle(f);
  assert.equal(f.moving, false);
  assert.ok(took < 3, `${took} s`);
  assert.ok(Math.abs(f.pos - let_go - v * TAU) < 0.2, 'as far as its speed says');
});

test('touching a gliding list stops it, and that touch chooses nothing', () => {
  const f = make(2);
  f.up(swipe(f, 200, 110));
  f.step(0.05, 30);
  const at = f.pos;
  f.down(400, 1000);
  assert.deepEqual(f.up(1080), { tap: false });
  assert.equal(f.pos, at);
  assert.equal(f.moving, false);
  f.down(400, 2000);
  assert.deepEqual(f.up(2080), { tap: true }, 'the next one does');
});

test('the ends give a little and spring back', () => {
  const f = make(0);
  f.down(100, 0);
  f.move(500, 200);
  assert.ok(f.pos < 0 && f.pos >= -0.6, `${f.pos}`);
  f.up(500);
  assert.equal(f.moving, true);
  settle(f);
  assert.equal(f.pos, 0);
  // a hard flick into the far end
  const g = make(28);
  g.up(swipe(g, 400, 88));
  let past = 0;
  for (let i = 0; i < 300; i++) g.step(1 / 90, 30), (past = Math.max(past, g.pos - 30));
  assert.ok(past > 0 && past <= 1, `${past} rows past`);
  assert.equal(g.pos, 30);
  assert.equal(g.moving, false);
  // fewer songs than the page holds: it always comes back to the top
  const h = make(0, 0);
  h.up(swipe(h, 200, 100));
  settle(h, 0);
  assert.equal(h.pos, 0);
});

test('no time passing changes nothing, and nothing is ever not a number', () => {
  const f = make(3);
  f.down(400, 7);
  f.move(200, 7);
  f.move(100, 7);
  f.up(7);
  f.step(0, 30);
  f.step(NaN, 30);
  assert.ok(Number.isFinite(f.pos) && Number.isFinite(f.v));
  f.step(0.5, 30);
  assert.ok(Number.isFinite(f.pos) && Number.isFinite(f.v));
  f.cancel();
  assert.equal(f.v, 0);
});

test('a wheel pushes it on by about what it says', () => {
  const f = make(5);
  f.push(3);
  settle(f);
  assert.ok(Math.abs(f.pos - 8) < 0.1, `${f.pos}`);
});
