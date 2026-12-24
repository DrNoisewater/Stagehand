// 4.65: the headset's drums, without a headset: stick hits, the pads, moving them, and what goes to and from the PC.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { layout, lanePoint, kickPoint, Stick, drag, loadKit, airOn, HOME, KICK, IDS } from '../src/companion/drumhit.js';
import { PIECES } from '../src/renderer/js/kitpieces.js';
import { layout as menu, menuModel } from '../src/companion/menu.js';

const require = createRequire(import.meta.url);
const { Companion } = require('../src/main/services/companion');

test('the same pieces as the PC, in its order', () => {
  assert.deepEqual(IDS, PIECES.map((p) => p.id));
});

/** Swings a stick from `up` above a pad to 4 cm under it over `n` frames of 1/72 s. */
function swing(stick, L, i, { up = 0.15, n = 4, wall = 1000, off = 0 } = {}) {
  const hits = [];
  const { c, n: nn } = L.pads[i];
  for (let k = 0; k <= n; k++) {
    const d = up - ((up + 0.04) * k) / n;
    const h = stick.step(L.pads, c[0] + nn[0] * d + off, c[1] + nn[1] * d, c[2] + nn[2] * d, 1 / 72, wall + (k * 1000) / 72);
    if (h) hits.push({ ...h });
  }
  return hits;
}

test('a stick coming down through a pad hits it once, harder when faster', () => {
  const L = layout(true);
  for (let i = 0; i < 8; i++) {
    const fast = swing(new Stick(), L, i, { n: 4 });
    assert.equal(fast.length, 1, IDS[i]);
    assert.equal(fast[0].pad, i);
    const slow = swing(new Stick(), L, i, { n: 14 });
    assert.equal(slow.length, 1);
    assert.ok(slow[0].vel < fast[0].vel);
    assert.ok(fast[0].vel <= 1 && slow[0].vel >= 0.25);
  }
});

test('no hit beside a pad, resting on it, coming up through it, or bouncing', () => {
  const L = layout(true);
  assert.equal(swing(new Stick(), L, KICK, { off: 0.3 }).length, 0, 'beside it');
  assert.equal(swing(new Stick(), L, 2, { n: 60 }).length, 0, 'laid on it gently');
  const s = new Stick();
  assert.equal(swing(s, L, 2).length, 1);
  const { c } = L.pads[2];
  let again = 0;
  // shaking about the face, never lifting off: nothing more
  for (let k = 0; k < 20; k++) if (s.step(L.pads, c[0], c[1] + (k % 2 ? 0.008 : -0.008), c[2], 1 / 72, 1100 + k * 14)) again++;
  assert.equal(again, 0);
  // coming up from underneath
  const u = new Stick();
  for (let k = 0; k <= 6; k++) assert.equal(u.step(L.pads, c[0], c[1] - 0.1 + k * 0.04, c[2], 1 / 72, k * 14), null);
  // a jump of the tracking is no swing
  const j = new Stick();
  j.step(L.pads, c[0], c[1] + 0.5, c[2], 1 / 72, 0);
  assert.equal(j.step(L.pads, c[0], c[1] - 0.05, c[2], 1 / 72, 14), null);
});

test('each lane lands on its own pad; the kick bar goes right across and narrows onto its pad', () => {
  for (const air of [true, false]) {
    const L = layout(air);
    for (let i = 0; i < 7; i++) {
      const at = lanePoint(L, i, 0, [0, 0, 0]);
      at.forEach((v, k) => assert.ok(Math.abs(v - L.pads[i].c[k]) < 1e-9));
      const far = lanePoint(L, i, L.len, [0, 0, 0]);
      assert.ok(Math.abs(far[0] - (i - 3) * L.lane) < 1e-9 && far[2] < -3);
    }
    assert.ok(kickPoint(L, L.len, [0, 0, 0, 0])[3] >= L.lane * 7 - 1e-9);
  }
});

test('the grips move the kit as one, two of them size and turn it', () => {
  const one = drag(HOME, [[0, -0.5, -0.4]], [[0.2, -0.4, -0.4]]);
  assert.ok(Math.abs(one.x - 0.2) < 1e-9 && Math.abs(one.y - 0.1) < 1e-9 && one.s === 1);
  const two = drag(HOME, [[-0.2, -0.5, -0.4], [0.2, -0.5, -0.4]], [[-0.25, -0.5, -0.4], [0.25, -0.5, -0.4]]);
  assert.ok(Math.abs(two.s - 1.25) < 1e-9 && Math.abs(two.yaw) < 1e-9);
  assert.equal(loadKit({ s: 9, x: 'a' }).s, 1.6);
});

test('a kit plugged in: air drums start off, and your choice is kept for each', () => {
  assert.equal(airOn({}, false), true);
  assert.equal(airOn({}, true), false);
  assert.equal(airOn({ kit: true }, true), true);
  assert.equal(airOn({ none: false }, false), false);
});

test('the menu: play on drums, and a page for them', () => {
  const m = menuModel();
  m.tab = 'play';
  assert.ok(menu(m, { songId: 's1', parts: [], prefs: {} }).some((b) => b.id === 'drums' && !b.off));
  m.tab = 'drums';
  const ids = menu(m, { songId: 's1', parts: [], prefs: {}, drums: { air: true, kit: false, opts: { level: 'easy', limbs: 'all', read: true } } }).map((b) => b.id);
  for (const id of ['tab:drums', 'dlv:easy', 'dlm:feet', 'drd:off', 'air:off', 'padsHome']) assert.ok(ids.includes(id), id);
});

test('what the headset may ask of the PC about drums', () => {
  const got = [];
  const self = { emit: (_, c) => got.push(c), library: { get: (id) => id === 's1' }, parts: null };
  const say = (m) => Companion.prototype._message.call(self, { device: { name: "q" }, send() {} }, m);
  say({ type: 'drum-hit', piece: 'snare', vel: 4, at: 123.5 });
  say({ type: 'drum-hit', piece: 'gong', vel: 1, at: 1 });
  say({ type: 'drum-set', k: 'level', v: 'hard' });
  say({ type: 'drum-set', k: 'level', v: 'silly' });
  say({ type: 'drum-set', k: 'read', v: false });
  say({ type: 'mode', mode: 'drums', id: 's1' });
  assert.deepEqual(got.map((c) => c.type), ['drum-hit', 'drum-set', 'drum-set', 'mode']);
  assert.equal(got[0].vel, 1);
});

test('the headset gets the drum kit’s sounds, and the app carries them', async () => {
  const { codeFiles } = require('../src/main/services/vrcode');
  const root = new URL('../src/', import.meta.url);
  const list = await codeFiles({ staticDir: new URL('companion', root).pathname, rendererDir: new URL('renderer', root).pathname });
  assert.ok(list.some(([at]) => at === '/renderer/js/drumsound.js'));
});
