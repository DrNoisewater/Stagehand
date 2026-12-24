/**
 * 4.65: the headset's drums, the sums: where the seven pads and the kick are, where a falling note is on its way to
 * them, when a stick has hit one, and moving or sizing the whole kit with the grips. Pure numbers, no 3D library:
 * test/companion-drums.test.mjs runs it.
 */
// (the same pieces, order and colours as renderer/js/kitpieces.js)
export const IDS = ['crash', 'hat', 'snare', 'tom1', 'tom2', 'floor', 'ride', 'kick'];
export const NAMES = ['Crash', 'Hi-hat', 'Snare', 'Tom 1', 'Tom 2', 'Floor tom', 'Ride', 'Kick'];
export const HEX = ['#ff8f3a', '#ffd640', '#ff4458', '#4a8dff', '#22cfa4', '#8be04a', '#ff78b4', '#b27bff'];
export const CYM = [true, true, false, false, false, false, true, false];
export const KICK = 7;

const DEG = Math.PI / 180;
const smooth = (s) => s * s * (3 - 2 * s);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * The layout, from your eyes. air: pads round you at stick height, and the road bends at its near end so each lane lands
 * on its own pad. Else: a straight road like the other highways, the kit on its front line (it sits where they sit).
 */
export function layout(air) {
  const lane = air ? 0.14 : 0.13;
  const out = { air, lane, width: lane * 7, lanes: [0, 1, 2, 3, 4, 5, 6], to: [0, 1, 2, 3, 4, 5, 6, 7], roadY: air ? -0.66 : 0, start: air ? -1.0 : 0, bend: air ? 0.8 : 0.001, len: air ? 3.4 : 4.2, pads: [] };
  const ANGLE = [-63, -42, -21, 0, 21, 42, 63];
  const HIGH = [-0.4, -0.52, -0.6, -0.5, -0.5, -0.62, -0.44];
  for (let i = 0; i < 7; i++) {
    const a = ANGLE[i] * DEG;
    const c = air ? [Math.sin(a) * 0.55, HIGH[i], 0.08 - Math.cos(a) * 0.55] : [(i - 3) * lane, 0, 0];
    const n = air ? [-Math.sin(a) * 0.3, 1, Math.cos(a) * 0.3] : [0, 1, 0];
    const l = Math.hypot(n[0], n[1], n[2]);
    out.pads.push({ c, n: [n[0] / l, n[1] / l, n[2] / l], r: air ? (CYM[i] ? 0.096 : 0.09) : 0.06, x: (i - 3) * lane });
  }
  out.pads.push({ c: air ? [0, -0.82, -0.42] : [0, -0.01, 0.1], n: [0, 1, 0], r: air ? 0.13 : 0.06 });
  return air ? clearLanes(out) : out;
}

export const SEEN = 1.1; // metres before its pad a note is never behind another (half a second, in a fast song)
const bump = (u) => (u <= 0 ? 0 : u < 0.12 ? smooth(u / 0.12) : u < SEEN ? 1 : u < SEEN + 0.5 ? 1 - smooth((u - SEEN) / 0.5) : 0);

/** Is something at p behind one of the other pads, seen from your eyes (the layout's middle)? */
export function hidden(L, i, p) {
  for (const k of L.lanes) {
    const q = L.pads[k];
    if (k === i || q === L.pads[i]) continue;
    const t = p[1] < 0 ? q.c[1] / p[1] : -1; // how far along the line to it the pad's height is
    if (t > 0 && t < 0.99 && Math.hypot(p[0] * t - q.c[0], p[2] * t - q.c[2]) < q.r) return true;
  }
  return false;
}
/** A lane that would pass under another drum on its way rises over it: its last stretch is all in sight. */
export function clearLanes(L) {
  const pt = [0, 0, 0];
  for (const i of L.lanes) {
    const pad = L.pads[i];
    for (pad.lift = 0; pad.lift < 0.8; pad.lift += 0.02) {
      let ok = true;
      for (let u = 0.1; ok && u <= SEEN; u += 0.02) ok = !hidden(L, i, lanePoint(L, i, u, pt));
      if (ok) break;
    }
  }
  return L;
}

/** Where a note of lane i is with `u` metres still to go (under 0: past its pad). Writes into out[0..2]. */
export function lanePoint(L, i, u, out) {
  const p = L.pads[i].c;
  const x = L.pads[i].x;
  if (u >= L.bend) {
    out[0] = x;
    out[1] = L.roadY;
    out[2] = L.start - (u - L.bend);
  } else if (u <= 0) {
    out[0] = p[0];
    out[1] = p[1];
    out[2] = p[2] - u;
  } else {
    const s = u / L.bend;
    const k = smooth(s);
    out[0] = p[0] + (x - p[0]) * k;
    out[1] = p[1] + (L.roadY - p[1]) * k;
    out[2] = p[2] + (L.start - p[2]) * s;
  }
  out[1] += (L.pads[i].lift || 0) * bump(u);
  return out;
}

/** The kick's bar, `u` metres to go: [x of its middle, y, z, how wide]. Right across the road, narrowing into its pad. */
export function kickPoint(L, u, out) {
  const p = L.pads[KICK].c;
  const wide = L.width;
  const end = L.air ? L.pads[KICK].r * 2 : wide;
  const s = u >= L.bend ? 1 : Math.max(0, u / L.bend);
  const k = smooth(s);
  out[0] = p[0] * (1 - k);
  out[1] = u >= L.bend ? L.roadY : p[1] + (L.roadY - p[1]) * k;
  out[2] = u >= L.bend ? L.start - (u - L.bend) : u <= 0 ? p[2] - u : p[2] + (L.start - p[2]) * s;
  out[3] = end + (wide - end) * k;
  return out;
}

const SLOW = 0.35; // m/s into the face: less than this is resting the stick there, not a hit
const FAST = 2.8; // m/s: as hard as it gets
const LIFT = 0.02; // metres: the stick has to come this far off a pad before it can hit it again
const APART = 60; // ms between two hits of one stick on one pad

/** One stick's tip (a controller's, or a finger). step() once a frame, the tip in the kit's own space. */
export class Stick {
  constructor() {
    this.p = new Float64Array(3);
    this.has = false;
    this.armed = new Uint8Array(8);
    this.last = new Float64Array(8).fill(-1e9);
  }
  lost() {
    this.has = false;
  }
  /** → null, or { pad, vel (0.25–1), frac (when within this frame, 0–1) }. The object is reused. */
  step(pads, x, y, z, dt, wall) {
    const p = this.p;
    const was = this.has;
    const px = p[0];
    const py = p[1];
    const pz = p[2];
    p[0] = x;
    p[1] = y;
    p[2] = z;
    this.has = true;
    // (a jump is the tracking finding the hand again, not a swing)
    const jump = !was || !(dt > 0) || dt > 0.1 || Math.hypot(x - px, y - py, z - pz) > 0.45;
    let best = -1;
    let bestOff = 1e9;
    let speed = 0;
    let frac = 1;
    for (let i = 0; i < pads.length; i++) {
      const q = pads[i];
      const d = (x - q.c[0]) * q.n[0] + (y - q.c[1]) * q.n[1] + (z - q.c[2]) * q.n[2];
      if (!jump) {
        const d0 = (px - q.c[0]) * q.n[0] + (py - q.c[1]) * q.n[1] + (pz - q.c[2]) * q.n[2];
        const v = (d0 - d) / dt;
        if (this.armed[i] && d0 > 0 && d <= 0 && v >= SLOW && wall - this.last[i] >= APART) {
          const f = d0 / (d0 - d);
          const hx = px + (x - px) * f - q.c[0];
          const hy = py + (y - py) * f - q.c[1];
          const hz = pz + (z - pz) * f - q.c[2];
          const off = Math.hypot(hx, hy, hz) / q.r;
          if (off <= 1.15 && off < bestOff) (best = i), (bestOff = off), (speed = v), (frac = f);
        }
      }
      if (d > LIFT) this.armed[i] = 1;
      else if (d <= 0) this.armed[i] = 0;
    }
    if (best < 0) return null;
    this.last[best] = wall;
    const out = this.out || (this.out = { pad: 0, vel: 0, frac: 1 });
    out.pad = best;
    out.vel = 0.25 + 0.75 * clamp((speed - SLOW) / (FAST - SLOW), 0, 1);
    out.frac = frac;
    return out;
  }
}

export const HOME = Object.freeze({ x: 0, y: 0, z: 0, yaw: 0, s: 1 });
/** A kit kept from before, or where it starts. */
export function loadKit(o) {
  const n = (v, d, lo, hi) => (Number.isFinite(v) ? clamp(v, lo, hi) : d);
  return { x: n(o && o.x, 0, -1.5, 1.5), y: n(o && o.y, 0, -0.8, 0.8), z: n(o && o.z, 0, -1.5, 1.5), yaw: n(o && o.yaw, 0, -Math.PI, Math.PI), s: n(o && o.s, 1, 0.6, 1.6) };
}
/**
 * The kit taken hold of: from = where the grips were when they took it, to = where they are now (each a list of [x, y, z],
 * one or two). One moves it; two also turn it and size it, round the point between them.
 */
export function drag(kit, from, to) {
  const mid = (l, k) => (l.length > 1 ? (l[0][k] + l[1][k]) / 2 : l[0][k]);
  let turn = 0;
  let size = 1;
  if (from.length > 1 && to.length > 1) {
    const a = [from[1][0] - from[0][0], from[1][2] - from[0][2]];
    const b = [to[1][0] - to[0][0], to[1][2] - to[0][2]];
    const d0 = Math.hypot(a[0], a[1]);
    const d1 = Math.hypot(b[0], b[1]);
    if (d0 > 0.08 && d1 > 0.08) {
      turn = Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]);
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      size = d1 / d0;
    }
  }
  const s = clamp(kit.s * size, 0.6, 1.6);
  const k = s / kit.s;
  const c = Math.cos(turn);
  const sn = Math.sin(turn);
  const rx = (kit.x - mid(from, 0)) * k;
  const rz = (kit.z - mid(from, 2)) * k;
  return loadKit({
    x: mid(to, 0) + rx * c + rz * sn,
    y: mid(to, 1) + (kit.y - mid(from, 1)) * k,
    z: mid(to, 2) - rx * sn + rz * c,
    yaw: Math.atan2(Math.sin(kit.yaw + turn), Math.cos(kit.yaw + turn)),
    s,
  });
}

/** Do the pads start on? With a kit plugged into the computer they start off; your own choice is kept for each. */
export const airOn = (choice, kit) => (kit ? choice.kit === true : choice.none !== false);
