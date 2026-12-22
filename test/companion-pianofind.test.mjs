// 4.58: the headset finds your piano from the keys you press and your fingertips. A pretend player, seen a few
// millimetres off as a headset sees hands. (What keeps it there once it's locked: companion-room.test.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { Tips, PianoKeeper, toRoom, toKeys, keyMiddles } from '../src/companion/pianofind.js';
import { compose, relative } from '../src/companion/pianoroom.js';
import { isBlack } from '../src/companion/pianolay.js';

const mid = keyMiddles(21, 108);
function rng(seed) {
  let x = seed >>> 0;
  const R = () => {
    x = (x + 0x6d2b79f5) | 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { R, G: () => Math.sqrt(-2 * Math.log(R() + 1e-12)) * Math.cos(6.283 * R()) };
}
/** Two hands, five fingers each; play() presses a key and gives every picture of the hands on the way to `each`. */
function player(seed, { noise = 0.003, bias = 0.005, late = 0.006 } = {}) {
  const { R, G } = rng(seed);
  const hands = [48, 67].map((c) => ({ c, b: [G() * bias, G() * bias * 0.6, G() * bias] }));
  let t = 0;
  return {
    R,
    G,
    get t() {
      return t;
    },
    play(midi, pose, each) {
      const h = midi < 58 ? 0 : 1;
      const H = hands[h];
      if (Math.abs(midi - H.c) > 7) H.c = midi + Math.round(G() * 2);
      const x = mid.get(midi);
      const f = Math.max(0, Math.min(4, Math.round(2 + (x - mid.get(Math.max(21, Math.min(108, H.c)))) / 0.0235)));
      const hz = G() * 0.012;
      const hx = G() * 0.004;
      const hov = [0, 1].map(() => [0, 1, 2, 3, 4].map(() => 0.003 + R() * 0.013));
      const land = isBlack(midi) ? -0.012 : 0.03;
      const down = t + 0.2;
      const hit = down + G() * late;
      let told = false;
      for (const end = t + 0.35; t < end; t += 1 / 72) {
        const pts = [];
        for (let i = 0; i < 2; i++)
          for (let k = 0; k < 5; k++) {
            let q;
            if (i === h) {
              const u = (t - (down - 0.09)) / 0.09;
              const y = k !== f ? hov[i][k] + 0.002 * Math.sin(t * 9 + k) : u < 0 ? hov[i][k] : u < 1 ? hov[i][k] + (-0.007 - hov[i][k]) * u * u : -0.007;
              q = [x + hx + (k - f) * 0.0225, y, land + hz - (k === f ? 0 : Math.abs(k - 2) * 0.006)];
            } else q = [mid.get(Math.max(21, Math.min(108, hands[i].c))) + (k - 2) * 0.0225, hov[i][k], 0.03 - Math.abs(k - 2) * 0.006];
            const w = toRoom(pose, ...q);
            const b = hands[i].b;
            pts.push([w[0] + b[0] + G() * noise, w[1] + b[1] + G() * noise * 0.7, w[2] + b[2] + G() * noise]);
          }
        const now = !told && t >= down + 0.02;
        told = told || now;
        each(t, pts, now ? hit : null);
      }
    },
  };
}
const tune = (P) => (P.R() < 0.45 ? 36 + Math.floor(P.R() * 22) : 60 + Math.floor(P.R() * 24));
/** How far off a key's middle is drawn, along the keys: the worst of a low, a middle and a high one. */
const off = (a, b) => Math.max(...[30, 60, 96].map((k) => Math.abs(toKeys(a, toRoom(b, mid.get(k), 0, 0.03)).x - mid.get(k))));
const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];

function session(seed, { jump = 0, n = 90 } = {}) {
  const P = player(seed);
  let real = { x: P.G() * 0.4, y: -0.45, z: -0.45 + P.G() * 0.15, yaw: P.G() * 0.5, scale: 1 };
  const K = new PianoKeeper();
  const tips = new Tips();
  K.head = toRoom(real, 0, 0.5, 0.5);
  const out = { found: null, errs: [], back: null };
  for (let i = 1; i <= n; i++) {
    // the headset's idea of the room slips a little all the time, and once it jumps
    real = { ...real, x: real.x + P.G() * 0.0009 + (jump && i === 45 ? jump : 0), z: real.z + P.G() * 0.0009, yaw: real.yaw + P.G() * 0.0004 };
    const midi = tune(P);
    P.play(midi, real, (t, pts, hit) => {
      tips.add(t, pts);
      if (hit != null) K.note({ midi, t: hit, tips: tips.pressed(hit) });
    });
    if (!K.pose) continue;
    if (!out.found) out.found = i;
    const e = off(K.pose, real);
    out.errs.push(e);
    if (jump && i >= 45 && out.back == null && e < 0.01) out.back = i - 45;
  }
  return out;
}

test('a handful of notes finds the piano, and playing on keeps it there while the room slips', () => {
  const all = Array.from({ length: 20 }, (_, i) => session(i + 1, { n: 70 }));
  assert.ok(all.every((r) => r.found), 'found every time');
  assert.ok(pct(all.map((r) => r.found), 0.5) <= 7, 'in a handful of notes');
  assert.ok(Math.max(...all.map((r) => r.found)) <= 16);
  const errs = all.flatMap((r) => r.errs.slice(8));
  assert.ok(pct(errs, 0.5) < 0.006, `middle ${pct(errs, 0.5)}`);
  assert.ok(pct(errs, 0.95) < 0.0145, `95%: ${pct(errs, 0.95)}`); // (a white key is 23.5 mm across)
});

test('the piano pushed 5 cm along: noticed and found again within a couple of bars', () => {
  const all = Array.from({ length: 12 }, (_, i) => session(i + 60, { jump: 0.05 }));
  assert.ok(all.every((r) => r.back != null && r.back <= 30), JSON.stringify(all.map((r) => r.back)));
});

test('poses put together and taken apart again', () => {
  const a = { x: 1, y: 0.2, z: -3, yaw: 1.1 };
  const p = { x: -0.4, y: -0.5, z: 0.7, yaw: -2.2, scale: 1.01 };
  const back = compose(a, relative(a, p));
  for (const k of ['x', 'y', 'z', 'yaw', 'scale']) assert.ok(Math.abs(back[k] - p[k]) < 1e-9, k);
});
