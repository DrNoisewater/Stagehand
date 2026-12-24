/**
 * How a finger covers a hole and how it leaves it: one fixed little animation for each, played from wherever the finger
 * is (the user: “fixed animations of each hole being covered, and switch between them”). Pure: no 3D in here
 * (test/ocarina.test.mjs). ocarina-stage.js puts the joints where these say.
 *
 * A track is [ms, how far] pairs, 0 where it starts and 1 where it ends, smooth in between. Taken from how people play:
 *   cover: the big knuckle drops the finger, its end hangs back, the pad touches, squashes, and the last joint gives.
 *   lift:  the pad lets go first, the big knuckle pulls, the finger's end trails and swings a little too far.
 */
const COVER = {
  root: [[0, 0], [16, 0.1], [40, 0.62], [62, 0.97], [76, 1.015], [120, 1]],
  mid: [[0, 0], [22, 0.06], [50, 0.6], [70, 0.95], [92, 1.03], [150, 1]],
  end: [[0, 0], [30, -0.1], [56, 0.35], [74, 0.9], [96, 1.16], [170, 1]],
  press: [[0, 0], [60, 0], [78, 0.75], [104, 1.22], [180, 1]],
};
const LIFT = {
  root: [[0, 0], [18, 0.07], [46, 0.52], [82, 0.95], [116, 1.05], [190, 0.99], [270, 1]],
  mid: [[0, 0], [26, 0.03], [58, 0.42], [98, 0.92], [138, 1.07], [220, 0.99], [310, 1]],
  end: [[0, 0], [14, -0.12], [44, 0.05], [90, 0.72], [142, 1.14], [230, 0.97], [330, 1]],
  press: [[0, 0], [22, 0.75], [40, 1]],
};
/** How long each finger takes: the ring and little fingers are the slow ones, the thumb is heavy. */
const PACE = { T: 1.15, I: 1, M: 1.02, R: 1.14, P: 1.2 };
/** The finger beside it comes along a little: they share their strings. [neighbour, how much] */
const WITH = { T: [['I', 0.02]], I: [['M', 0.05]], M: [['R', 0.1], ['I', 0.04]], R: [['P', 0.13], ['M', 0.09]], P: [['R', 0.15]] };
export const LAND = 76; // ms from the start of a cover until the pad is down: shown to you, it starts this much early
export const HEARD = 34; // ms a finger is already on its way by the time its note is heard

/** Where a track is at ms: through its points without corners, never past them in between. */
export function along(track, ms) {
  const n = track.length - 1;
  if (ms <= 0) return track[0][1];
  if (ms >= track[n][0]) return track[n][1];
  let i = 0;
  while (track[i + 1][0] < ms) i++;
  const [t0, a] = track[i];
  const [t1, b] = track[i + 1];
  const slope = (j) => {
    if (j <= 0 || j >= n) return 0;
    const l = (track[j][1] - track[j - 1][1]) / (track[j][0] - track[j - 1][0]);
    const r = (track[j + 1][1] - track[j][1]) / (track[j + 1][0] - track[j][0]);
    return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
  };
  const h = t1 - t0;
  const u = (ms - t0) / h;
  const m0 = slope(i) * h;
  const m1 = slope(i + 1) * h;
  return a + (b - a) * u * u * (3 - 2 * u) + m0 * u * (1 - u) * (1 - u) - m1 * u * u * (1 - u);
}

const PARTS = ['root', 'mid', 'end'];
/** One finger. up: 0 on its hole, 1 in the air (0.45: resting just over it), for each part of it; press: how hard it's down. */
export class Finger {
  constructor(f) {
    this.pace = PACE[f];
    this.root = this.mid = this.end = 0.45;
    this.press = 0;
    this.to = 0.45;
    this.ms = Infinity;
    this.from = { root: 0.45, mid: 0.45, end: 0.45, press: 0 };
    this.track = LIFT;
    this.size = 0;
  }
  /** Go there. early: how far into the animation it starts, ms. → true when it's a new move. */
  go(to, early = 0) {
    if (to === this.to) return false;
    this.from = { root: this.root, mid: this.mid, end: this.end, press: this.press };
    this.track = to < this.root ? COVER : LIFT;
    this.size = Math.abs(to - this.root);
    this.to = to;
    this.ms = early;
    return true;
  }
  step(dt) {
    if (this.ms === Infinity) return;
    this.ms += dt * 1000;
    const ms = this.ms / this.pace;
    for (const p of PARTS) this[p] = this.from[p] + (this.to - this.from[p]) * along(this.track[p], ms);
    this.press = this.from.press + ((this.to === 0 ? 1 : 0) - this.from.press) * along(this.track.press, ms);
    if (ms > 340) this.ms = Infinity;
  }
  get moving() {
    return this.ms !== Infinity;
  }
}

/**
 * What a move does to the rest: the ocarina and both hands take a little knock when a pad lands, and the fingers
 * beside it come along. Each knock is a fixed swing that dies away.
 */
export class Knocks {
  constructor() {
    this.list = [];
  }
  add(kick) {
    this.list.push({ ...kick, ms: 0 });
    if (this.list.length > 24) this.list.shift();
  }
  /** → the sum now: { x, y, z } (turns, degrees), up (cm). */
  step(dt) {
    const out = { x: 0, z: 0, up: 0 };
    for (const k of this.list) {
      k.ms += dt * 1000;
      const t = k.ms - (k.wait || 0);
      if (t <= 0) continue;
      const w = Math.sin(t / 34) * Math.exp(-t / 80);
      out.x += k.x * w;
      out.z += k.z * w;
      out.up += k.up * w;
    }
    this.list = this.list.filter((k) => k.ms < 700);
    return out;
  }
}
/** How much a finger is pulled along by the ones beside it: moves: { T: Finger, … } of one hand. */
export function pulled(moves, f) {
  let s = 0;
  for (const [g, x] of Object.entries(moves)) {
    if (!x.moving) continue;
    for (const [n, k] of WITH[g]) if (n === f) s += k * x.size * (x.to > x.from.root ? 1 : -1) * Math.sin(Math.min(1, x.ms / 260) * Math.PI);
  }
  return s;
}
