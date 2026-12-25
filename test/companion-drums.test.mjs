// 4.65: the headset's drums, without a headset: stick hits, the pads, moving them, and what goes to and from the PC.
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { layout, lanePoint, hidden, SEEN, kickPoint, roadPoint, Stick, drag, loadKit, airOn, HOME, KICK, IDS, gapSeen } from '../src/companion/drumhit.js';
import { PIECES } from '../src/renderer/js/kitpieces.js';
import { layout as menu, menuModel } from '../src/companion/menu.js';
import { KitFind, keptKit, mineLayout, fold, gripping, WAIT } from '../src/companion/kitfind.js';
import { pretendHand } from '../src/companion/handpose.js';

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
    // level with the notes it's played with until its last stretch: lower would look nearer, so early
    for (let u = L.bend; u <= L.len; u += 0.2) {
      const [a, b] = [kickPoint(L, u, [0, 0, 0, 0]), roadPoint(L, u, [0, 0, 0])];
      assert.ok(Math.abs(a[1] - b[1]) < 1e-9 && Math.abs(a[2] - b[2]) < 1e-9, `the kick lies on the road at ${u.toFixed(1)} m`);
    }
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
  const list = await codeFiles({ staticDir: fileURLToPath(new URL('companion', root)), rendererDir: fileURLToPath(new URL('renderer', root)) });
  assert.ok(list.some(([at]) => at === '/renderer/js/drumsound.js'));
});

// ------------------------------------------------------------- your own kit --
const HEAD = [0, 0, 0];
const KIT = [[-0.45, -0.3, -0.45], [-0.5, -0.45, -0.2], [-0.2, -0.55, -0.4], [-0.05, -0.45, -0.6], [0.2, -0.45, -0.6], [0.45, -0.6, -0.3], [0.5, -0.35, -0.4]];

/** A finger taps at `p` at time `at` (the other keeps drifting down), at 72 pictures a second; then the hit is told. */
function tap(find, p, at, { late = 0, hand = 0 } = {}) {
  for (let t = at - 300; t <= at + 250; t += 1000 / 72) {
    const up = t < at ? Math.min(0.2, ((at - t) / 1000) * 0.6) : Math.min(0.1, ((t - at) / 1000) * 0.3);
    find.history.add(hand, t, p[0], p[1] + up, p[2]);
    find.history.add(1 - hand, t, 0.3, -0.2 - ((t - at) / 1000) * 0.25, -0.3); // moving, never stopping
  }
  find.hit(p.piece, at);
  return find.step(at + WAIT + late, HEAD);
}
const near = (a, b, by = 0.03) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < by;

test('a tap puts the drum where the finger stopped, even when the message is late', () => {
  for (const late of [0, 40, 80]) {
    for (const hand of [0, 1]) {
      const f = new KitFind();
      const p = Object.assign([...KIT[2]], { piece: 2 });
      assert.equal(tap(f, p, 5000, { late, hand }), 2, `late ${late} hand ${hand}`);
      assert.ok(near(f.place(2), KIT[2]), String(f.place(2)));
    }
  }
  // the kit's clock a little off from the headset's
  const f = new KitFind();
  tap(f, Object.assign([...KIT[5]], { piece: 5 }), 5000);
  f.waiting.push([5, 5060]);
  f.step(5300, HEAD);
  assert.ok(near(f.place(5), KIT[5]));
  // a hit with no finger coming down places nothing; the kick is only heard
  const g = new KitFind();
  g.hit(3, 1000);
  g.hit(7, 1000);
  assert.equal(g.step(2000, HEAD), -1);
  assert.ok(g.count === 0 && g.kick);
  // a second tap a long way off: you've moved it
  tap(f, Object.assign([0.1, -0.5, -0.5], { piece: 5 }), 9000);
  assert.ok(near(f.place(5), [0.1, -0.5, -0.5]));
});

test('lanes follow where the drums stand, left-handed too, and never cross', () => {
  const right = mineLayout(keptKit(KIT, HEAD).pads);
  assert.deepEqual(right.lanes, [1, 0, 2, 3, 4, 6, 5].filter((i, k, a) => a.indexOf(i) === k));
  const flip = KIT.map((p) => [-p[0], p[1], p[2]]);
  const left = mineLayout(keptKit(flip, HEAD).pads);
  assert.deepEqual(left.lanes, [...right.lanes].reverse());
  for (const L of [right, left]) {
    const xs = L.lanes.map((i) => L.pads[i].x);
    assert.ok(xs.every((x, k) => !k || x > xs[k - 1]));
    for (const i of L.lanes) assert.ok(near(lanePoint(L, i, 0, [0, 0, 0]), L.pads[i].c, 1e-6));
    assert.ok(L.start < Math.min(...L.pads.map((p) => p.c[2])));
    assert.ok(L.pads[7].c[1] < Math.min(...L.lanes.map((i) => L.pads[i].c[1])), 'the kick is on the floor');
  }
});

test('your own kit: no drum is in front of the kick as you look down, however tight the kit', () => {
  const tight = KIT.map((p) => [p[0] * 0.8, p[1], p[2] * 0.9]);
  for (const kit of [KIT, KIT.map((p) => [-p[0], p[1], p[2]]), KIT.map((p, i) => (i === 4 || i === 6 ? null : p)), tight]) {
    for (const size of [1, 1.2]) {
      const L = mineLayout(keptKit(kit, HEAD).pads, size);
      const k = L.pads[KICK];
      assert.ok(k.r >= 0.069, 'big enough to see');
      for (const i of L.lanes) assert.ok(gapSeen(k.c, k.r, L.pads[i].c, L.pads[i].r) > 0, `the ${IDS[i]} is over the kick (size ${size})`);
    }
  }
});

test('a kit with five pads: what is missing goes to its nearest like', () => {
  // no tom 2 and no ride
  const five = KIT.map((p, i) => (i === 4 || i === 6 ? null : p));
  const L = mineLayout(keptKit(five, HEAD).pads);
  assert.equal(L.lanes.length, 5);
  assert.deepEqual([L.to[4], L.to[6], L.to[7]], [3, 0, 7]);
  assert.equal(L.pads[4], L.pads[3]);
  assert.equal(fold([false, false, true, false, false, false, false])[6], 2);
  assert.equal(keptKit([null, null, null, null, null, null, null], HEAD), null);
});

test('a hand round a stick is not a pointing hand', () => {
  // the knuckles 9 cm from the wrist; the tips curled back beside them, or stretched out
  const hand = (tips) => {
    const p = new Float32Array(75);
    for (const [j, d] of [[11, 0.09], [16, 0.09], [14, tips], [19, tips]]) p[j * 3 + 2] = -d;
    return p;
  };
  assert.equal(gripping(hand(0.1)), true);
  assert.equal(gripping(hand(0.17)), false);
  assert.equal(gripping(pretendHand('right', { wrist: [0, 0, 0], point: [0, 0, -1], palm: [0, -1, 0], curl: 0.1 })), false);
});

test('the headset is sent everything its modules import', async () => {
  const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const served = [src('main/services/vrcode.js'), src('main/services/companion.js')];
  for (const [, name] of src('renderer/js/drumsound.js').matchAll(/^import .*'\.\/(\w+)\.js'/gm)) for (const s of served) assert.ok(s.includes(name), name);
});

test('no note is behind another pad on its last stretch, seen from your head', () => {
  // a kit where the snare's lane runs under tom 1, air drums, and five pads
  const under = KIT.map((p) => [...p]);
  under[3] = [-0.22, -0.45, -0.72];
  const layouts = [layout(true), mineLayout(keptKit(KIT, HEAD).pads), mineLayout(keptKit(under, HEAD).pads), mineLayout(keptKit(under, HEAD).pads, 1.4)];
  for (const [n, L] of layouts.entries()) {
    for (const i of L.lanes) {
      for (let u = 0.1; u <= SEEN; u += 0.01) assert.ok(!hidden(L, i, lanePoint(L, i, u, [0, 0, 0])), `layout ${n}, lane ${IDS[i]}, ${u.toFixed(2)} m off`);
      assert.ok(near(lanePoint(L, i, 0, [0, 0, 0]), L.pads[i].c, 1e-6), 'it still lands on its pad');
    }
  }
  assert.ok(layouts[2].pads[2].aside, 'the snare steps round tom 1');
});

test('no hill: seen from the side every lane is one straight line from the far end to its pad', () => {
  // air drums, a flat road, and three kits of your own
  const real = [[-0.55, -0.25, -0.55], [-0.45, -0.4, -0.35], [-0.12, -0.55, -0.4], [-0.12, -0.4, -0.68], [0.2, -0.4, -0.68], [0.45, -0.58, -0.35], [0.55, -0.3, -0.55]];
  const under = KIT.map((p, i) => (i === 3 ? [-0.22, -0.45, -0.72] : p));
  const layouts = [layout(true), layout(false), ...[KIT, under, real].map((k) => mineLayout(keptKit(k, HEAD).pads))];
  for (const [n, L] of layouts.entries()) {
    for (const i of L.lanes) {
      const a = lanePoint(L, i, 0, [0, 0, 0]);
      const b = lanePoint(L, i, L.len, [0, 0, 0]);
      for (let u = 0; u <= L.len; u += 0.05) {
        const p = lanePoint(L, i, u, [0, 0, 0]);
        const f = u / L.len;
        assert.ok(Math.abs(p[1] - (a[1] + (b[1] - a[1]) * f)) < 1e-9, `height, layout ${n}, lane ${IDS[i]}`);
        assert.ok(Math.abs(p[2] - (a[2] + (b[2] - a[2]) * f)) < 1e-9, `distance, layout ${n}, lane ${IDS[i]}`);
        if (L.air && u >= 0.1 && u <= SEEN) assert.ok(!hidden(L, i, p), `hidden, layout ${n}, lane ${IDS[i]}, ${u.toFixed(2)}`);
      }
    }
  }
});

test('light strokes and quick doubles count, each once', () => {
  const L = layout(true);
  const { c, n } = L.pads[2];
  const run = (heights) => {
    const s = new Stick();
    let got = 0;
    heights.forEach((d, k) => s.step(L.pads, c[0] + n[0] * d, c[1] + n[1] * d, c[2] + n[2] * d, 1 / 72, 1000 + (k * 1000) / 72) && got++);
    return got;
  };
  // ghost notes, lifting only a centimetre and a half between them
  const ghost = [0.015, 0.008, 0, -0.006, 0, 0.008, 0.015];
  assert.equal(run([...ghost, ...ghost, ...ghost]), 3);
  // a quick stroke that turns back just above the drum, between two pictures
  assert.equal(run([0.09, 0.06, 0.03, 0.006, 0.03, 0.06]), 1);
  // the same, going on through it: still once
  assert.equal(run([0.05, 0.03, 0.008, 0.012, -0.01, 0.02]), 1);
  // slowly down to it and away again is nothing
  assert.equal(run([0.03, 0.022, 0.015, 0.009, 0.015, 0.022]), 0);
});
