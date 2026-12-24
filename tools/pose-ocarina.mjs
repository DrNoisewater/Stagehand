/**
 * Works out how the two hands hold the ocarina (js/ocarina-shape.js): where each wrist is, and how every finger bends
 * when it covers its hole, when it's lifted, and (middle fingers) when it slides forward over the small hole too.
 * Fingertips land on their holes, stay out of the clay and of each other, and bend as fingers do.
 * Writes src/renderer/js/ocarina-hands.js. Run again only when the shape or a hole moves:  node tools/pose-ocarina.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from '../src/renderer/vendor/three/three.module.min.js';
import { openHand, restOf } from '../src/renderer/js/ocarina-hand.js';
import { HOLE_AT, faceY, faceNormal, clearance, MOUTH } from '../src/renderer/js/ocarina-shape.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'renderer');
const D = Math.PI / 180;
const HAND = 0.9; // the hands a little smaller than life, so more of the ocarina shows (ocarina-hands.js says it to the picture)
const V = (a) => new THREE.Vector3(...a);
const FINGERS = { T: ['T1', 'T2', 'T3', 'T4'] };
for (const k of ['I', 'M', 'R', 'P']) FINGERS[k] = [0, 1, 2, 3, 4].map((x) => k + x);

/** Every joint of a hand relative to the one before it, in centimetres. */
const file = fs.readFileSync(path.join(ROOT, 'art/ocarina/hand.bin'));
const { head } = openHand(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
function skeleton(side) {
  const at = restOf(head, side, HAND);
  const rel = {};
  for (const list of Object.values(FINGERS)) list.forEach((n, i) => (rel[n] = at[i ? list[i - 1] : 'wrist'].clone().invert().multiply(at[n])));
  return rel;
}

/** Angles of a finger: [spread, first joint, middle joint, end joint] in degrees; + bends it. For the thumb: [across, base, middle, end]. */
function reach(rel, wrist, f, a) {
  const names = FINGERS[f];
  const out = [];
  let m = wrist.clone();
  names.forEach((n, i) => {
    m = m.clone().multiply(rel[n]);
    let e = null;
    if (f === 'T') e = i === 0 ? [-a[1], a[0], 0] : i === 1 ? [-a[2], 0, 0] : i === 2 ? [-a[3], 0, 0] : null;
    else e = i === 1 ? [-a[1], a[0], 0] : i === 2 ? [-a[2], 0, 0] : i === 3 ? [-a[3], 0, 0] : null;
    if (e) m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(e[0] * D, e[1] * D, e[2] * D, 'YXZ')));
    out.push(m);
  });
  return out;
}
const pos = (m) => new THREE.Vector3().setFromMatrixPosition(m);
/** The soft pad of each fingertip that lies over a hole: from the bone's end, in cm on a hand of life size, and which way it faces. */
const PAD = {
  T: [[-0.01, -0.93, 0.85], [0, -1, 0]],
  I: [[0.12, -0.8, 0.88], [-0.12, -0.99, 0]],
  M: [[-0.08, -0.77, 0.88], [-0.22, -0.97, 0]],
  R: [[-0.24, -0.77, 0.88], [-0.32, -0.95, 0]],
  P: [[-0.11, -0.81, 0.72], [-0.12, -0.99, 0]],
};
let mirror = 1; // the right hand's pads are the left's, flipped
const pad = (tip, f) => new THREE.Vector3(PAD[f][0][0] * mirror, PAD[f][0][1], PAD[f][0][2]).multiplyScalar(HAND).applyMatrix4(tip);

const over = (v, lo, hi) => (v < lo ? lo - v : v > hi ? v - hi : 0);
const LIMITS = { T: [[-35, 35], [-30, 40], [-10, 55], [-15, 60]], F: [[-14, 14], [-30, 65], [-2, 80], [-4, 45]] };
const EASY = { T: [0, 5, 18, 15], F: [0, 14, 30, 16] };

function fingerCost(M, f, a, target, normal, { lift = false } = {}) {
  const tip = M[M.length - 1];
  const p = pad(tip, f);
  // (lifted, how high it is matters; it may drift back a little, as a knuckle lifts it)
  const off = p.clone().sub(target);
  const up = off.dot(normal);
  let c = lift ? up * up * 8 + (off.lengthSq() - up * up) * 0.8 : off.lengthSq() * 60;
  const palm = new THREE.Vector3(PAD[f][1][0] * mirror, PAD[f][1][1], 0).transformDirection(tip);
  const face = -palm.dot(normal);
  c += Math.max(0, (lift ? 0.5 : 0.96) - face) ** 2 * (lift ? 30 : 160);
  const L = LIMITS[f === 'T' ? 'T' : 'F'];
  const E = EASY[f === 'T' ? 'T' : 'F'];
  a.forEach((v, i) => {
    c += over(v, ...L[i]) ** 2 * 0.2;
    c += (i === 0 ? 3 : 1) * (v - E[i]) ** 2 * 0.00035;
  });
  if (f !== 'T') c += (a[3] - a[2] * 0.55) ** 2 * 0.002; // the end joint follows the middle one
  // out of the clay
  const pts = M.map(pos);
  for (let i = f === 'T' ? 1 : 1; i < pts.length - 1; i++) {
    for (const k of [0, 0.5]) {
      const q = pts[i].clone().lerp(pts[i + 1], k);
      const need = (i === 1 ? 0.95 : 0.72) + (lift ? 0.1 : 0);
      c += Math.max(0, need - clearance(q.x, q.y, q.z)) ** 2 * 25;
    }
  }
  return c;
}
const mouthDist = (q) => {
  const z = Math.max(MOUTH.z0, Math.min(MOUTH.z1 + 1, q.z));
  return Math.hypot(Math.max(0, Math.abs(q.x - MOUTH.x) - MOUTH.w0 * 0.8), Math.max(0, Math.abs(q.y - 0.3) - 1.1), q.z - z);
};

const names = ['T', 'I', 'M', 'R', 'P'];
function solve(side) {
  const S = side === 'left' ? 'L' : 'R';
  const sgn = side === 'left' ? -1 : 1;
  const rel = skeleton(side);
  mirror = -sgn;
  const goal = {};
  for (const f of names) {
    const h = HOLE_AT[S + f];
    goal[f] = { at: V([h.x, faceY(h.x, h.z, h.side), h.z]), n: V(faceNormal(h.x, h.z, h.side)) };
  }
  const wristOf = (x) => new THREE.Matrix4().compose(V(x.slice(0, 3)), new THREE.Quaternion().setFromEuler(new THREE.Euler(x[3] * D, x[4] * D, x[5] * D, 'YXZ')), V([1, 1, 1]));
  // spread is mirrored between the hands, so the same numbers mean the same thing on both
  const ang = (x, i) => [x[6 + i * 4] * -sgn, x[7 + i * 4], x[8 + i * 4], x[9 + i * 4]];
  const cost = (x) => {
    const w = wristOf(x);
    let c = 0;
    const all = {};
    names.forEach((f, i) => {
      const a = [x[6 + i * 4], x[7 + i * 4], x[8 + i * 4], x[9 + i * 4]];
      const M = (all[f] = reach(rel, w, f, ang(x, i)));
      c += fingerCost(M, f, a, goal[f].at, goal[f].n);
    });
    // the palm out of the clay and off the mouthpiece, fingers side by side and not through each other
    for (const f of ['I', 'M', 'R', 'P']) {
      const k = pos(all[f][1]);
      c += Math.max(0, 1.5 - clearance(k.x, k.y, k.z)) ** 2 * 12;
      const mid = pos(all[f][0]).lerp(k, 0.5);
      c += Math.max(0, 1.9 - clearance(mid.x, mid.y, mid.z)) ** 2 * 12;
    }
    for (const f of names) for (const m of all[f]) c += Math.max(0, 1.3 - mouthDist(pos(m))) ** 2 * 6;
    for (const [p, q] of [['I', 'M'], ['M', 'R'], ['R', 'P']]) for (let i = 1; i < 5; i++) c += Math.max(0, 1.5 - pos(all[p][i]).distanceTo(pos(all[q][i]))) ** 2 * 10;
    // arms come from you and from the sides, a little low
    const arm = new THREE.Vector3(0, 0, 1).transformDirection(w);
    const want = V(side === 'left' ? [-0.86, -0.34, 0.38] : [0.8, -0.36, 0.48]).normalize();
    c += (1 - arm.dot(want)) * 40;
    c += over(arm.y, -0.75, -0.05) ** 2 * 10;
    return c;
  };
  let best = null;
  for (const [yaw, y, spin] of [[45, 1, 0], [60, 2, 20], [55, 0, 30], [70, 1, -10], [60, 3, 10], [50, -1, 35]]) {
    const x0 = [sgn * 11, y, 6, 10, sgn * yaw, sgn * -spin * -1];
    for (const f of names) x0.push(...EASY[f === 'T' ? 'T' : 'F']);
    const r = minimise(cost, x0, [1.5, 1.5, 1.5, 12, 12, 12, ...names.flatMap(() => [5, 12, 12, 8])]);
    if (!best || r.c < best.c) best = r;
  }
  const w = wristOf(best.x);
  const out = { wrist: { p: w.elements.slice(12, 15), q: new THREE.Quaternion().setFromRotationMatrix(w).toArray() }, fingers: {} };
  let worst = 0;
  names.forEach((f, i) => {
    const down = [0, 1, 2, 3].map((k) => best.x[6 + i * 4 + k]);
    const flip = (a) => [a[0] * -sgn, a[1], a[2], a[3]];
    const err = pad(reach(rel, w, f, flip(down))[f === 'T' ? 3 : 4], f).distanceTo(goal[f].at);
    worst = Math.max(worst, err);
    const near = (a, target, o) => minimise((v) => fingerCost(reach(rel, w, f, flip(v)), f, v, target, goal[f].n, o) + v.reduce((s, q, k) => s + (q - a[k]) ** 2 * (o.lift ? [0.002, 0.0001, 0.0016, 0.0022] : [0.0006, 0.0006, 0.0006, 0.0006])[k], 0), a, [3, 8, 8, 5]).x;
    // lifted, it draws back a little too: the open hole shows past the fingertip
    const back = (k) => {
      const M = reach(rel, w, k, flip(down));
      const d = pos(M[1]).sub(pos(M[4])).setY(0).normalize();
      return d.multiplyScalar(0.7);
    };
    const lifted = near(down, goal[f].at.clone().addScaledVector(goal[f].n, f === 'T' ? 1.7 : 1.9).add(f === 'T' ? V([sgn * 0.9, 0, 0]) : back(f)), { lift: true });
    out.fingers[f] = { down: flip(down), up: flip(lifted) };
    if (f === 'M') {
      const s = HOLE_AT[`S${S}`];
      const h = HOLE_AT[S + f];
      const [mx, mz] = [h.x * 0.45 + s.x * 0.55, h.z * 0.45 + s.z * 0.55];
      out.fingers[f].slide = flip(near(down, V([mx, faceY(mx, mz) + 0.02, mz]), {}));
    }
  });
  const arm = new THREE.Vector3(0, 0, 1).transformDirection(w);
  console.log(side, 'cost', best.c.toFixed(2), 'worst miss', worst.toFixed(2), 'cm; wrist', out.wrist.p.map((v) => v.toFixed(1)).join(' '), 'arm', arm.toArray().map((v) => v.toFixed(2)).join(' '));
  for (const f of names) console.log('  ', f, 'down', out.fingers[f].down.map((v) => Math.round(v)).join(' '), '| up', out.fingers[f].up.map((v) => Math.round(v)).join(' '), out.fingers[f].slide ? `| slide ${out.fingers[f].slide.map((v) => Math.round(v)).join(' ')}` : '');
  return out;
}

/** Downhill by trying each number a little either way, then smaller steps; restarts itself where it gets stuck. */
function minimise(fn, x0, step) {
  let x = [...x0];
  let c = fn(x);
  let v = x.map(() => 0);
  // slopes by small differences, with momentum
  for (const [n, rate] of [[500, 0.1], [500, 0.03], [300, 0.008]]) {
    let s = x.map(() => 1e-8);
    for (let it = 0; it < n; it++) {
      const g = x.map((_, i) => {
        const e = step[i] * 0.002;
        const a = [...x];
        a[i] += e;
        return ((fn(a) - fn(x)) / e) * step[i];
      });
      v = v.map((q, i) => q * 0.9 + g[i] * 0.1);
      s = s.map((q, i) => q * 0.99 + g[i] * g[i] * 0.01);
      x = x.map((q, i) => q - (rate * step[i] * v[i]) / Math.sqrt(s[i] + 1e-9));
      const k = fn(x);
      if (k < c) c = k;
    }
  }
  return { x, c: fn(x) };
}

const round = (o) => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)));
const hands = { scale: HAND, left: round(solve('left')), right: round(solve('right')) };
fs.writeFileSync(
  path.join(ROOT, 'js/ocarina-hands.js'),
  `/**
 * How the hands hold the ocarina, worked out by tools/pose-ocarina.mjs (run it again when ocarina-shape.js changes; don't
 * edit this by hand). wrist: where it is (cm) and how it's turned. Each finger: how far every joint turns, in degrees,
 * [spread, first, middle, end], when it covers its hole (down), when it's lifted (up), and slid over the small hole (slide).
 */
export const HANDS = ${JSON.stringify(hands, null, 2).replace(/\[\s+([^\]]+?)\s+\]/g, (_m, a) => `[${a.replace(/\s+/g, ' ')}]`)};
`
);
