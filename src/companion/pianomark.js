/**
 * 4.62: marking your own piano's two ends, once: touch the lowest key, then the highest. With the piano plugged into the
 * computer a pressed key says itself which one it is, so any size of piano works, and the finger on it is watched for a
 * moment and averaged. With a controller, its small ball is put on the key and the trigger pulled. Without either, both
 * index fingers are held still on the two ends. Pure: no page, no 3D (test/companion-room.test.mjs).
 */
import { fromEnds, isBlack } from './pianolay.js';

const HOLD = 0.35; // seconds a finger on a key is watched
const PAIR = { 88: [21, 108], 76: [28, 103], 61: [36, 96], 49: [36, 84] };
export const SIZES = Object.keys(PAIR).map(Number).sort((a, b) => b - a);
/** The end keys of a piano with this many keys. */
export const endsOf = (size) => PAIR[size] || PAIR[88];
/** Which size a pair of end keys means (or null: some other piano; its own two keys are used). */
export const sizeOf = (lo, hi) => SIZES.find((n) => PAIR[n][0] === lo && PAIR[n][1] === hi) || null;

const middle = (a) => {
  const b = a.slice().sort((x, y) => x - y);
  return b[b.length >> 1];
};
/** Of the fingertips when a key went down: the one that pressed it (it moved down, and is about the lowest there is). */
export function presser(tips) {
  if (!tips.length) return null;
  const low = Math.min(...tips.map((c) => c.p[1]));
  let best = null;
  for (const c of tips) if (c.p[1] < low + 0.008 && (!best || c.w > best.w)) best = c;
  return best;
}

export class PianoMark {
  constructor(size = 88) {
    this.size = size;
    this.start();
  }
  start() {
    this.low = null; // { midi, p, finger }
    this.high = null;
    this.miss = null; // why the last try didn't count
    this.watch = null; // the finger being watched: { midi, i, from, pts }
  }
  /** 'low', 'high', or 'done'. */
  get step() {
    return !this.low ? 'low' : !this.high ? 'high' : 'done';
  }
  /** One step back. */
  back() {
    if (this.high) this.high = null;
    else this.low = null;
    this.miss = this.watch = null;
  }
  /** A key went down on your piano at t; tips: the fingertips then (Tips.pressed). */
  press(midi, t, tips) {
    if (this.step === 'done') return;
    if (isBlack(midi)) return void (this.miss = 'white');
    const c = presser(tips);
    if (!c) return void (this.miss = 'finger');
    this.miss = null;
    this.watch = { midi, i: c.i, from: t, pts: [c.p] };
  }
  /** Every picture: all the fingertips now. A finger that lifts or slides off early doesn't count. */
  frame(t, pts) {
    const w = this.watch;
    if (!w) return;
    const p = pts[w.i];
    if (p && Math.hypot(p[0] - w.pts[0][0], p[2] - w.pts[0][2]) < 0.02) w.pts.push(p);
    if (t - w.from < HOLD) return;
    this.watch = null;
    if (w.pts.length < 6) return void (this.miss = 'finger');
    this._mark({ midi: w.midi, p: [0, 1, 2].map((k) => middle(w.pts.map((q) => q[k]))), finger: true });
  }
  /** The controller's ball, on the key this step asks for. */
  point(p) {
    if (this.step === 'done') return;
    this.miss = null;
    this._mark({ midi: endsOf(this.size)[this.low ? 1 : 0], p: [...p], finger: false });
  }
  /** Both index fingertips at once, on the two end keys. */
  both(left, right) {
    const [lo, hi] = endsOf(this.size);
    this.low = this.high = this.miss = null;
    if (!left || !right) return void (this.miss = 'hands');
    this._mark({ midi: lo, p: [...left], finger: true });
    this._mark({ midi: hi, p: [...right], finger: true });
    if (this.miss) this.low = null; // (both again)
  }
  _mark(m) {
    if (!this.low) return void (this.low = m);
    const r = fromEnds(this.low, m);
    if (r.miss) return void (this.miss = r.miss);
    this.high = m;
    this.pose = r.pose;
  }
  /** The keys your piano has: from the marks. */
  get range() {
    return this.low && this.high ? [this.low.midi, this.high.midi] : endsOf(this.size);
  }
}
