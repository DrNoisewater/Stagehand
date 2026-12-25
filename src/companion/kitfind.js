/**
 * 4.65: your own drum kit, the sums. You tap the middle of each drum; the kit says over USB which one and when, and
 * the fingertip that came down and stopped just then is where that drum is. From those places: which lane goes where
 * (left to right as they really stand), where a drum you haven't got sends its notes, and where the kick is.
 * Pure numbers, no 3D library: test/companion-drums.test.mjs runs it.
 */
import { KICK, CYM, clearLanes, gapSeen } from './drumhit.js';

const KEEP = 700; // ms of fingertips kept
const AROUND = 90; // ms either side of the hit the stop is looked for (the two clocks, and the tracking's own lead)
const SPAN = 25; // ms: how fast it was going is read over at least this
const DOWN = 0.15; // m/s: coming down slower than this is no tap
const TIPS = 4; // two fingers, two controllers
export const WAIT = 130; // ms after a hit: by then the stop is in the history
const AVG = 3; // taps of one drum averaged
const MOVED = 0.2; // metres: further than this and you've moved it

/** Where the tips have been lately, and which of them tapped. */
export class TipHistory {
  constructor() {
    this.tips = Array.from({ length: TIPS }, () => []);
  }
  add(i, t, x, y, z) {
    const h = this.tips[i];
    h.push([t, x, y, z]);
    while (h.length && h[0][0] < t - KEEP) h.shift();
  }
  clear() {
    for (const h of this.tips) h.length = 0;
  }
  /** → [x, y, z] of the finger that was moving down and stopped at `at`, or null. */
  find(at) {
    let best = null;
    let top = 0.12;
    for (const h of this.tips) {
      for (let k = 0; k < h.length; k++) {
        const off = Math.abs(h[k][0] - at);
        if (off > AROUND) continue;
        let j = k - 1;
        while (j >= 0 && h[k][0] - h[j][0] < SPAN) j--;
        let m = k + 1;
        while (m < h.length && h[m][0] - h[k][0] < SPAN) m++;
        if (j < 0 || m >= h.length || h[k][0] - h[j][0] > 100 || h[m][0] - h[k][0] > 100) continue;
        const before = ((h[j][2] - h[k][2]) / (h[k][0] - h[j][0])) * 1000; // m/s downwards
        const after = ((h[k][2] - h[m][2]) / (h[m][0] - h[k][0])) * 1000;
        if (before < DOWN) continue;
        const score = (before - Math.max(0, after)) * (1 - off / 300);
        if (score <= top) continue;
        let low = h[k];
        for (let n = k; n <= m; n++) if (h[n][2] < low[2]) low = h[n];
        top = score;
        best = [low[1], low[2], low[3]];
      }
    }
    return best;
  }
}

/** Finding the kit: hits come in, places come out. */
export class KitFind {
  constructor() {
    this.history = new TipHistory();
    this.clear();
  }
  clear() {
    this.history.clear();
    this.taps = Array.from({ length: 7 }, () => []);
    this.waiting = [];
    this.kick = false; // the pedal has been heard
    this.last = -1;
  }
  get count() {
    return this.taps.filter((l) => l.length).length;
  }
  /** A drum of the kit was hit, at `at` (this headset's clock, ms). */
  hit(piece, at) {
    if (piece === KICK) this.kick = true;
    else this.waiting.push([piece, at]);
  }
  /** Once a frame. head: your eyes [x, y, z]. → the piece just placed, or -1. */
  step(now, head) {
    let placed = -1;
    while (this.waiting.length && now - this.waiting[0][1] >= WAIT) {
      const [i, at] = this.waiting.shift();
      const p = this.history.find(at);
      // (in reach of where you sit: not the floor, not over your head)
      if (!p || Math.hypot(p[0] - head[0], p[2] - head[2]) > 1.4 || p[1] > head[1] + 0.1 || p[1] < head[1] - 1.1) continue;
      const list = this.taps[i];
      const was = this.place(i);
      if (was && Math.hypot(p[0] - was[0], p[1] - was[1], p[2] - was[2]) > MOVED) list.length = 0;
      list.push(p);
      if (list.length > AVG) list.shift();
      this.last = placed = i;
    }
    return placed;
  }
  /** Where a drum is (the last few taps of it, averaged), or null. */
  place(i) {
    const list = this.taps[i];
    if (!list || !list.length) return null;
    return [0, 1, 2].map((k) => list.reduce((a, p) => a + p[k], 0) / list.length);
  }
  places() {
    return Array.from({ length: 7 }, (_, i) => this.place(i));
  }
}

// a drum you haven't got: its notes go to the first of these you have
const FAMILY = [[6, 1], [6, 0], [3, 4, 5], [4, 5, 2], [3, 5, 2], [4, 3, 2], [0, 1]];
/** have: seven yes/no → to: the piece each of the eight goes to. */
export function fold(have) {
  const first = have.findIndex(Boolean);
  const to = FAMILY.map((list, i) => {
    if (have[i]) return i;
    const near = list.find((k) => have[k]);
    if (near !== undefined) return near;
    // (nothing of its kind: the nearest there is, as they usually stand)
    let best = first;
    for (let k = 0; k < 7; k++) if (have[k] && Math.abs(k - i) < Math.abs(best - i)) best = k;
    return best;
  });
  to.push(KICK);
  return to;
}

/**
 * The places found (room, seven of them or null) and your eyes → what is kept: the kit's own frame (under your eyes,
 * facing the middle of the kit) and every place in it. null with nothing found.
 */
export function keptKit(places, head) {
  const have = places.filter(Boolean);
  if (!have.length) return null;
  const cx = have.reduce((a, p) => a + p[0], 0) / have.length - head[0];
  const cz = have.reduce((a, p) => a + p[2], 0) / have.length - head[2];
  const yaw = Math.hypot(cx, cz) > 0.02 ? Math.atan2(-cx, -cz) : 0;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const local = (p) => {
    const x = p[0] - head[0];
    const z = p[2] - head[2];
    return [x * c - z * s, p[1] - head[1], x * s + z * c];
  };
  return { frame: { x: head[0], y: head[1], z: head[2], yaw }, pads: places.map((p) => p && local(p)) };
}

const KICK_R = 0.13;
const KICK_MIN = 0.07;
/**
 * The kick: low in front, between the snare and the toms, in a gap where none of your drums is in front of it as you
 * look down (your foot plays it, so it needn't be where the pedal is). pads: in the kit's frame; size: of the rings.
 * → { c, r }: in a tight kit it's drawn smaller, to fit the gap.
 */
export function kickSpot(pads, size = 1) {
  const have = pads.filter(Boolean);
  const between = [pads[2], pads[3] || pads[5] || pads[4]].filter(Boolean);
  const list = between.length ? between : have;
  const mid = (k) => list.reduce((a, p) => a + p[k], 0) / list.length;
  const low = Math.min(...have.map((p) => p[1]));
  const at = [mid(0), Math.max(-1.15, low - 0.12), mid(2) - 0.08];
  const gap = (p, r) => pads.reduce((a, q, i) => (q ? Math.min(a, gapSeen(p, r, q, (CYM[i] ? RING.cym : RING.drum) * size)) : a), 9);
  for (let r = KICK_R * size; ; r -= 0.01) {
    const small = r <= KICK_MIN;
    let best = null;
    let cost = 1e9;
    for (let x = -0.6; x <= 0.601; x += 0.03) {
      for (let z = -0.9; z <= -0.099; z += 0.03) {
        const p = [at[0] + x, at[1], z];
        const g = gap(p, r);
        // clear of them all, and as near as can be to where it belongs (nothing is clear: the clearest there is)
        const c = Math.hypot(x, z - at[2]) + (g < 0.02 ? (0.02 - g) * 20 : 0);
        if ((g >= 0.02 || small) && c < cost) (best = p), (cost = c);
      }
    }
    if (best) return { c: best, r };
  }
}

export const RING = { drum: 0.14, cym: 0.17 };
/** The layout for your own kit, as drumhit.js's layout(): the lanes bend to where your drums really are. */
export function mineLayout(pads, size = 1) {
  const to = fold(pads.map(Boolean));
  // left to right as you see them from where you sit: lanes never cross, left-handed kits too
  const lanes = [0, 1, 2, 3, 4, 5, 6].filter((i) => pads[i]).sort((a, b) => Math.atan2(pads[a][0], -pads[a][2]) - Math.atan2(pads[b][0], -pads[b][2]));
  const lane = 0.13;
  const width = lane * lanes.length;
  const drums = lanes.filter((i) => !CYM[i]);
  const level = (drums.length ? drums : lanes).map((i) => pads[i][1]);
  const out = [];
  lanes.forEach((i, k) => (out[i] = { c: pads[i], n: [0, 1, 0], r: (CYM[i] ? RING.cym : RING.drum) * size, x: (k - (lanes.length - 1) / 2) * lane }));
  for (let i = 0; i < 7; i++) if (!out[i]) out[i] = out[to[i]];
  out[KICK] = { ...kickSpot(pads, size), n: [0, 1, 0], x: 0 };
  return clearLanes({ air: true, mine: true, lane, width, lanes, to, pads: out, roadY: level.reduce((a, b) => a + b, 0) / level.length, start: Math.min(...out.map((p) => p.c[2])) - 0.35, bend: 0.6, len: 3.6 });
}

/** A hand closed round something (a drumstick): its middle and ring fingers are curled. pts: 25 joints × 3. */
export function gripping(pts) {
  const from = (j) => Math.hypot(pts[j * 3] - pts[0], pts[j * 3 + 1] - pts[1], pts[j * 3 + 2] - pts[2]);
  return from(14) < 1.45 * from(11) && from(19) < 1.45 * from(16); // (open, it is about twice as far)
}
