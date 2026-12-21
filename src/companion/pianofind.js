/**
 * 4.58: finds your piano, and keeps the picture on it. Your piano says (by USB, through the PC) which key went
 * down and when; the headset sees all ten fingertips. Put together, every note you play says where one key is:
 * a handful of notes, low and high, fix the whole keyboard, and every note after that corrects any drift, so
 * nothing ever has to be lined up by hand. Pure: no page, no 3D (test/companion-pianofind.test.mjs).
 *
 * A pose is { x, y, z, yaw, scale }: the middle of the keys' tops in the room (metres, y up), turned about up,
 * and your keys' size against a standard one. On the keyboard itself x runs from low to high from its middle,
 * z towards you from the middle of the keys' length.
 */
import { keyLayout, isBlack, WHITE_L } from './pianolay.js';

/** Where a finger lands along the key's length (z, from the middle), and how far either way it may. */
const LAND = { white: [0.03, 0.026], black: [-0.012, 0.022] };
const KEY = 0.0235;
const SX = 0.006; // how far from the middle of the key a fingertip lands, seen by the headset
const SY = 0.009;
const HISTORY = 0.7; // seconds of fingertips kept

/** x of every key's middle, from the keyboard's middle: midi → metres. */
export function keyMiddles(lo, hi) {
  const lay = keyLayout(lo, hi);
  const m = new Map();
  for (const k of lay.keys) m.set(k.midi, k.x - lay.width / 2);
  return m;
}

/** A point of the room on the keyboard: { x, y, z } from the middle of the keys. */
export function toKeys(p, q) {
  const dx = q[0] - p.x;
  const dz = q[2] - p.z;
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  const k = 1 / (p.scale || 1);
  return { x: (c * dx - s * dz) * k, y: (q[1] - p.y) * k, z: (s * dx + c * dz) * k };
}
/** The other way: a point of the keyboard in the room. */
export function toRoom(p, x, y, z) {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  const k = p.scale || 1;
  return [p.x + k * (c * x + s * z), p.y + k * y, p.z + k * (-s * x + c * z)];
}

/** The last moment of all ten fingertips, so a note can be matched with where they were when it sounded. */
export class Tips {
  constructor() {
    this.frames = [];
  }
  /** t in seconds; pts: up to ten [x, y, z] (null: not seen). */
  add(t, pts) {
    this.frames.push({ t, pts: pts.map((p) => (p ? [p[0], p[1], p[2]] : null)) });
    while (this.frames.length && this.frames[0].t < t - HISTORY) this.frames.shift();
  }
  /** Where fingertip i was at t (between the two pictures around it), or null. */
  at(i, t) {
    const f = this.frames;
    let j = f.length - 1;
    while (j > 0 && f[j].t > t) j--;
    const a = f[j];
    if (!a || !a.pts[i] || Math.abs(a.t - t) > 0.08) return null;
    const b = f[j + 1];
    if (!b || !b.pts[i] || a.t >= t) return a.pts[i];
    const u = Math.min(1, (t - a.t) / Math.max(1e-6, b.t - a.t));
    return [0, 1, 2].map((k) => a.pts[i][k] + (b.pts[i][k] - a.pts[i][k]) * u);
  }
  /**
   * The fingertips when a key went down at t, with how sure it is that each one pressed it: the one that
   * pressed was on its way down and ends below where it was, the others hover.
   */
  pressed(t) {
    const out = [];
    const n = this.frames.length ? this.frames[this.frames.length - 1].pts.length : 0;
    for (let i = 0; i < n; i++) {
      const p = this.at(i, t);
      if (!p) continue;
      const before = this.at(i, t - 0.07) || p;
      const drop = before[1] - p[1];
      out.push({ i, p, w: 0.03 + 0.97 / (1 + Math.exp(-(drop - 0.0045) / 0.0014)) });
    }
    const sum = out.reduce((a, x) => a + x.w, 0) || 1;
    for (const x of out) x.w /= sum;
    return out;
  }
}

const gauss = (e, s) => -0.5 * (e / s) * (e / s);
const FLOOR = -9; // a note no finger explains costs this much, no more

/** How well a pose explains a note: { score, tip } (the best finger for it). */
function explain(pose, note, mid) {
  const x = mid.get(note.midi);
  if (x == null) return { score: FLOOR, tip: null };
  const [z0, sz] = isBlack(note.midi) ? LAND.black : LAND.white;
  let best = FLOOR;
  let tip = null;
  for (const c of note.tips) {
    const k = toKeys(pose, c.p);
    const s = gauss(k.x - x, SX) + gauss(k.y, SY) + gauss(k.z - z0, sz) + Math.log(c.w);
    if (s > best) (best = s), (tip = c);
  }
  return { score: best, tip };
}

/** The pose that fits the matched fingertips best, held near `from` by how sure it already is (sig); size: the keys' known size. */
function fit(from, pairs, mid, sig, rounds = 4, size = from.scale || 1) {
  let p = { ...from };
  for (let r = 0; r < rounds; r++) {
    // unknowns: along the keys, towards you, turn, size; each finger gives two equations
    const A = [0, 1, 2, 3].map(() => [0, 0, 0, 0, 0]);
    const add = (row, e, w) => {
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) A[i][j] += w * row[i] * row[j];
        A[i][4] += w * row[i] * e;
      }
    };
    let ys = 0;
    let yw = 0;
    for (const { note, tip, w: w0 = 1 } of pairs) {
      const x = mid.get(note.midi);
      const [z0, sz] = isBlack(note.midi) ? LAND.black : LAND.white;
      const k = toKeys(p, tip.p);
      const ex = k.x - x;
      const ez = k.z - z0;
      const hx = w0 * Math.min(1, (1.5 * SX) / Math.max(1e-6, Math.abs(ex))); // a stray finger pulls no harder than a near one
      const hz = w0 * Math.min(1, (1.5 * sz) / Math.max(1e-6, Math.abs(ez)));
      // moving the keyboard by (a, b), turning it by g and growing it by h moves the finger on it by:
      add([1, 0, z0, x], ex, hx / (SX * SX));
      add([0, 1, -x, z0], ez, hz / (sz * sz));
      const hy = w0 * Math.min(1, (1.5 * SY) / Math.max(1e-6, Math.abs(k.y)));
      ys += hy * k.y;
      yw += hy;
    }
    // hold on to where it was
    const back = toKeys(p, [from.x, p.y, from.z]);
    add([1, 0, 0, 0], back.x, 1 / (sig.x * sig.x));
    add([0, 1, 0, 0], back.z, 1 / (sig.z * sig.z));
    add([0, 0, 1, 0], from.yaw - p.yaw, 1 / (sig.yaw * sig.yaw));
    add([0, 0, 0, 1], size - p.scale, // (always against the size it's known to have, or it would creep)
      1 / (sig.scale * sig.scale));
    const d = solve4(A);
    if (!d) return p;
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    const k = p.scale;
    p = {
      x: p.x + k * (c * d[0] + s * d[1]),
      z: p.z + k * (-s * d[0] + c * d[1]),
      y: p.y + (yw ? (ys / (yw + (SY * SY) / (sig.y * sig.y))) * k : 0),
      yaw: p.yaw + d[2],
      scale: Math.max(0.8, Math.min(1.25, p.scale + d[3])),
    };
  }
  return p;
}
function solve4(A) {
  const n = 4;
  for (let i = 0; i < n; i++) {
    let m = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r;
    if (Math.abs(A[m][i]) < 1e-12) return null;
    [A[i], A[m]] = [A[m], A[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = A[r][i] / A[i][i];
      for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c];
    }
  }
  return A.map((row, i) => row[n] / row[i]);
}

const LOOSE = { x: 0.2, z: 0.2, yaw: 0.6, scale: 0.0015, y: 1 };

/**
 * Finds the keyboard from scratch: notes [{ midi, tips: [{ p, w }] }] (from Tips.pressed), your head's place
 * (you sit in front of it), the keyboard's ends, and its keys' size if known.
 * → { pose, sure (0–1), used } or null.
 */
export function findPiano(notes, { lo = 21, hi = 108, head = null, scale = 1 } = {}) {
  const mid = keyMiddles(lo, hi);
  const list = notes.filter((n) => n.tips.length && mid.has(n.midi)).slice(-28);
  if (list.length < 4) return null;
  // guesses: two notes a good way apart and a finger for each say where the whole keyboard would be
  const pairs = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const d = Math.abs(mid.get(list[i].midi) - mid.get(list[j].midi));
      if (d > 0.14) pairs.push([d, i, j]);
    }
  if (!pairs.length) return null;
  pairs.sort((a, b) => b[0] - a[0]);
  const tried = pairs.slice(0, 36);
  const top = (n) => n.tips.slice().sort((a, b) => b.w - a.w).slice(0, 4);
  const guesses = [];
  for (const [, i, j] of tried) {
    const a = list[i];
    const b = list[j];
    const ax = mid.get(a.midi);
    const bx = mid.get(b.midi);
    const az = (isBlack(a.midi) ? LAND.black : LAND.white)[0];
    const bz = (isBlack(b.midi) ? LAND.black : LAND.white)[0];
    const len = Math.hypot(bx - ax, bz - az);
    for (const ta of top(a))
      for (const tb of top(b)) {
        if (ta === tb || Math.abs(ta.p[1] - tb.p[1]) > 0.05) continue;
        const dx = tb.p[0] - ta.p[0];
        const dz = tb.p[2] - ta.p[2];
        if (Math.abs(Math.hypot(dx, dz) / scale - len) > 0.035) continue;
        // (three.js turns: x' = x cos + z sin, z' = −x sin + z cos)
        const yaw = Math.atan2(bz - az, bx - ax) - Math.atan2(dz, dx);
        const g = { x: 0, y: (ta.p[1] + tb.p[1]) / 2, z: 0, yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)), scale };
        const m = toRoom(g, (ax + bx) / 2, 0, (az + bz) / 2);
        g.x = (ta.p[0] + tb.p[0]) / 2 - m[0];
        g.z = (ta.p[2] + tb.p[2]) / 2 - m[2];
        if (head && toKeys(g, head).z < 0.05) continue; // you'd be behind it
        guesses.push(g);
      }
  }
  if (!guesses.length) return null;
  const rate = (g) => list.reduce((s, n) => s + explain(g, n, mid).score, 0);
  const ranked = guesses.map((g) => ({ g, s: rate(g) })).sort((a, b) => b.s - a.s).slice(0, 14);
  for (const r of ranked) {
    for (let k = 0; k < 3; k++) {
      const fitted = [];
      for (const n of list) {
        const e = explain(r.g, n, mid);
        if (e.tip) fitted.push({ note: n, tip: e.tip });
      }
      if (fitted.length < 3) break;
      r.g = fit(r.g, fitted, mid, LOOSE, 2, scale);
    }
    r.s = rate(r.g);
  }
  ranked.sort((a, b) => b.s - a.s);
  const best = ranked[0];
  const used = list.filter((n) => explain(best.g, n, mid).tip).length;
  // the runner-up: most likely one key to the side; it must explain the notes clearly worse. Fingers next to each
  // other make that the easy mistake, so it is tried on purpose
  let second = -Infinity;
  for (const k of [-2, -1, 1, 2]) {
    const m = toRoom(best.g, k * KEY, 0, 0);
    second = Math.max(second, rate({ ...best.g, x: m[0], z: m[2] }));
  }
  for (const r of ranked) if (Math.abs(toKeys(best.g, [r.g.x, r.g.y, r.g.z]).x) > KEY * 0.5) second = Math.max(second, r.s);
  const span = Math.max(...list.map((n) => mid.get(n.midi))) - Math.min(...list.map((n) => mid.get(n.midi)));
  const lead = Math.max(0, best.s - second);
  const sure = Math.min(1, lead / 14) * Math.min(1, used / list.length / 0.8) * Math.min(1, span / 0.3) * Math.min(1, list.length / 6);
  return { pose: best.g, sure, used, notes: list.length, span };
}

/** The hold each note's correction has on the pose: sure of the room's anchor, a little unsure of all the rest. */
const FIRM = { x: 0.006, z: 0.012, yaw: 0.006, scale: 0.0015, y: 0.008 };

/**
 * Keeps a found piano found: give it every note you play; `pose` is where the keyboard is now. A shift too big to
 * slide (you moved the piano, the headset lost the room) is noticed and found again by itself.
 */
export class PianoKeeper {
  constructor({ lo = 21, hi = 108 } = {}) {
    this.range(lo, hi);
    this.pose = null;
    this.scale = 1; // your keys against a standard key (only lining it up by hand measures another size)
    this.notes = [];
    this.missed = 0;
    this.head = null;
    this.error = null; // how far off the last fingertips were (metres, a running middle)
    this.sure = 0;
  }
  range(lo, hi) {
    if (this.lo === lo && this.hi === hi) return;
    this.lo = lo;
    this.hi = hi;
    this.mid = keyMiddles(lo, hi);
  }
  set(pose) {
    this.pose = pose ? { ...pose, scale: pose.scale || 1 } : null;
    this.scale = (pose && pose.scale) || 1;
    this.notes = [];
    this.missed = 0;
    this.error = null;
  }
  /** Moved with the room (a recentre, the anchor); fn moves a pose. The notes remembered move along. */
  move(fn) {
    if (this.pose) this.pose = fn(this.pose);
    for (const n of this.notes)
      n.tips = n.tips.map((c) => {
        const m = fn({ x: c.p[0], y: c.p[1], z: c.p[2], yaw: 0, scale: 1 });
        return { ...c, p: [m.x, m.y, m.z] };
      });
  }
  /**
   * A key went down: { midi, t (seconds, for ageing), tips (Tips.pressed) }.
   * → 'found' (from scratch, or found again), 'kept' (nudged), 'stray' (no finger was near), or null (still looking).
   */
  note(n) {
    if (!n.tips.length || !this.mid.has(n.midi)) return null;
    this.notes.push(n);
    this.notes = this.notes.filter((x) => x.t > n.t - 90).slice(-40);
    if (!this.pose) return this._find(0.75);
    const e = explain(this.pose, n, this.mid);
    const k = e.tip ? toKeys(this.pose, e.tip.p) : null;
    const x = this.mid.get(n.midi);
    const good = k && Math.abs(k.x - x) < 0.017 && Math.abs(k.y) < 0.035 && e.tip.w > 0.12;
    if (!good) {
      this.missed++;
      // most of the last notes out of place: it isn't a slip, the keyboard is somewhere else
      if (this.missed >= 5) {
        const was = this.pose;
        const r = this._find(0.7, 14);
        if (r) return r;
        this.pose = was;
      }
      return 'stray';
    }
    this.missed = Math.max(0, this.missed - 0.5);
    const off = Math.abs(k.x - x);
    this.error = this.error == null ? off : this.error + (off - this.error) * 0.15;
    // recent notes count most; the same few keys over and over don't outvote the rest
    const seen = new Map();
    const pairs = [];
    for (let i = this.notes.length - 1; i >= 0; i--) {
      const m = this.notes[i];
      const c = seen.get(m.midi) || 0;
      if (c >= 4) continue;
      const f = explain(this.pose, m, this.mid);
      if (!f.tip || f.tip.w < 0.12) continue;
      seen.set(m.midi, c + 1);
      pairs.push({ note: m, tip: f.tip, w: Math.exp((m.t - n.t) / 25) });
    }
    if (pairs.length >= 3) {
      this.pose = fit(this.pose, pairs, this.mid, FIRM, 2, this.scale);
      // every so often: would the keyboard one key to the side explain the last notes better? (the easy mistake)
      if (++this.count % 8 === 0 && this.notes.length >= 12) this._slip();
    }
    return 'kept';
  }
  count = 0;
  _slip() {
    const last = this.notes.slice(-20);
    const rate = (g) => last.reduce((s, x) => s + explain(g, x, this.mid).score, 0);
    const here = rate(this.pose);
    let best = null;
    for (const k of [-2, -1, 1, 2]) {
      const m = toRoom(this.pose, k * KEY, 0, 0);
      const g = { ...this.pose, x: m[0], z: m[2] };
      const s = rate(g);
      if (s > here + 14 && (!best || s > best.s)) best = { g, s };
    }
    if (best) this.pose = best.g;
  }
  _find(need, last = 28) {
    const r = findPiano(this.notes.slice(-last), { lo: this.lo, hi: this.hi, head: this.head, scale: this.scale });
    this.sure = r ? r.sure : 0;
    if (!r || r.sure < need) return null;
    this.pose = r.pose;
    this.missed = 0;
    this.error = null;
    return 'found';
  }
}

/** The length of a key that sticks out in front of the black ones, for drawing the landing spots. */
export const LANDS = LAND;
export { WHITE_L };
