// 4.63.1: the piano's tool bar in the headset: every button can be hit, a tap presses once, a hand going past presses
// nothing, a held step repeats. node --test test/companion-toolbar.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { layout, at, Tap, STEPS, W, ROW, PX } from '../src/companion/toolbar.js';

const mid = (b) => [(b.x + b.w / 2 - W / 2) * PX, (ROW / 2 - (b.y + b.h / 2)) * PX];
/** A fingertip along a path of [x, y, z], ms seconds long, 72 pictures a second → what it pressed. */
function go(tap, buttons, path, ms, t0 = 0) {
  const out = [];
  const n = Math.max(1, Math.round((ms / 1000) * 72));
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * (path.length - 1);
    const k = Math.min(path.length - 2, Math.floor(u));
    const p = path[k].map((v, j) => v + (path[k + 1][j] - v) * (u - k));
    const b = at(buttons, p[0], p[1]);
    if (tap.step(b, ...p, t0 + (i / n) * ms)) out.push(b.id);
  }
  return out;
}

test('every button is big enough for a finger, on the bar, clear of the others, and hit in its middle', () => {
  for (const o of [{}, { going: true }, { open: 'move' }, { going: true, open: 'move' }, { open: 'sound' }, { open: 'sound', mix: { song: 0.8, piano: 0.5, ms: 180 } }, { open: 'sound', mix: { match: { step: 'tap', n: 2, of: 6 } } }]) {
    const list = layout(o);
    assert.deepEqual(list.slice(0, 6).map((b) => b.id), ['#go', '#menu', '#sound', '#move', '#hands', '#set']);
    assert.equal(list.length, 6 + (o.open === 'move' ? STEPS.length : !o.open ? 0 : o.mix && o.mix.match ? 2 : 5));
    for (const b of list) {
      assert.ok(Math.min(b.w, b.h) * PX > 0.045, `${b.id} ${(b.w * PX * 100).toFixed(1)} cm`);
      assert.ok(b.x >= 0 && b.x + b.w <= W + 1e-6 && b.y >= 0 && b.y + b.h <= ROW * 2);
      assert.equal(at(list, ...mid(b)).id, b.id);
    }
    for (const a of list) for (const b of list) if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
  }
  assert.equal(layout({ going: true })[0].label, 'Pause');
  assert.equal(at(layout(), 0, 0.2), null);
});

test('Pause: a quick tap presses it, once, and again once the finger has been away', () => {
  const list = layout({ going: true });
  const [x, y] = mid(list[0]);
  const tap = new Tap();
  for (const ms of [120, 250, 600]) assert.deepEqual(go(tap, list, [[x, y, 0.09], [x + 0.012, y - 0.01, -0.01], [x, y, 0.09]], ms, ms * 100), ['#go'], `${ms} ms`);
  assert.deepEqual(go(tap, list, [[x, y, 0.09], [x, y, 0], [x, y, 0]], 3000, 1e6), ['#go'], 'left on it: still once');
});

test('a hand going past to your lap presses nothing; one that comes to rest there does', () => {
  const list = layout({ going: true, open: 'move' });
  for (const b of list) {
    const [x] = mid(b);
    assert.deepEqual(go(new Tap(), list, [[x, 0.12, 0.05], [x, -0.2, -0.03]], 350), [], b.id);
    assert.deepEqual(go(new Tap(), list, [[x - 0.2, 0, 0.02], [x + 0.2, 0, 0.0]], 400), [], `${b.id} sideways`);
  }
  const [x, y] = mid(list[0]);
  const tap = new Tap();
  go(tap, list, [[x - 0.3, y, 0.005], [x, y, 0.005]], 300);
  assert.deepEqual(go(tap, list, [[x, y, 0.005], [x, y, 0.005]], 400, 300), ['#go']);
});

test('a step held repeats; a finger that held something presses nothing until it has been away', () => {
  const list = layout({ open: 'move' });
  const b = list.find((k) => k.id === '#n:x+');
  const [x, y] = mid(b);
  const got = go(new Tap(), list, [[x, y, 0.06], [x, y, 0], [x, y, 0], [x, y, 0], [x, y, 0]], 2000);
  assert.ok(got.length > 8 && got.length < 16 && got.every((id) => id === '#n:x+'), `${got.length} steps in 2 s`);
  const tap = new Tap();
  tap.spent();
  assert.deepEqual(go(tap, list, [[x, y, 0], [x, y, 0]], 1000), []);
  assert.deepEqual(go(tap, list, [[x, y, 0], [x, y, 0.06], [x, y, 0]], 400, 2000), ['#n:x+']);
});
