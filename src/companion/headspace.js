/**
 * 4.62: notices when the headset changes its own idea of where the room's middle is (Recenter view, the headset waking
 * up, the boundary drawn anew) and says how everything that belongs to the room has to move to stay where it is.
 * The browser tells that it happened, but mostly not by how much. Your head tells: it can't really have jumped between
 * two pictures, so the jump it seems to make is the room's. Only when the browser said so: a head that jumps by itself
 * is a quick turn in a slow moment, or the headset finding its own place again, and then nothing in the room may move.
 * Pure: no page, no 3D (test/companion-room.test.mjs).
 *
 * A head is { t (seconds), p: [x, y, z], q: [x, y, z, w] }.
 */
const GAP = 0.12; // seconds without a picture: too long to tell a jump from a move
const SAME = [0.02, 0.02]; // metres, radians: told of a change, but nothing moved more than this

const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const inv = (q) => [-q[0], -q[1], -q[2], q[3]];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** How far one way of looking is turned from another about up (whichever way up or down you look). */
export const turned = (from, to) => {
  const r = mul(to, inv(from));
  return wrap(2 * Math.atan2(r[1], r[3]));
};

/** Moves things in the room so that what was at `a` (a place, facing) is at `b`: poses { x, y, z, yaw, … }. */
export function mover(a, b, yaw) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return (p) => {
    const dx = p.x - a[0];
    const dz = p.z - a[2];
    return { ...p, x: b[0] + c * dx + s * dz, y: b[1] + p.y - a[1], z: b[2] - s * dx + c * dz, yaw: wrap((p.yaw || 0) + yaw) };
  };
}

export class HeadSpace {
  /**
   * onShift(move): what's in the room goes to move(pose); onLost(): it changed, and nobody can say by how much;
   * onSame(): it was asked to, but its middle was here already.
   */
  constructor({ onShift = () => {}, onLost = () => {}, onSame = () => {} } = {}) {
    this.onShift = onShift;
    this.onLost = onLost;
    this.onSame = onSame;
    this.away();
  }
  /** The pictures stopped (the headset came off, its own menu is up): the next head has nothing to be compared with. */
  away() {
    this.last = null;
    this.before = null;
    this.told = false;
  }
  /** The browser says the middle changed. move: by how much, if it knows (moves a pose), else null. */
  reset(move) {
    if (!move) return void (this.told = true);
    this.onShift(move);
    // the heads seen so far go along, or the next one would look like a jump
    for (const k of ['last', 'before']) {
      const h = this[k];
      if (!h) continue;
      const m = move({ x: h.p[0], y: h.p[1], z: h.p[2], yaw: 0 });
      const y = m.yaw / 2;
      this[k] = { t: h.t, p: [m.x, m.y, m.z], q: mul([0, Math.sin(y), 0, Math.cos(y)], h.q) };
    }
  }
  /** Every picture: your head now (null: the headset can't tell). */
  frame(h) {
    if (!h) {
      if (this.told) this.lostSoon = true;
      this.last = this.before = null;
      return;
    }
    const { last, before } = this;
    const near = last && h.t - last.t < GAP && h.t > last.t;
    if (near) {
      // where it would be if it went on as it was going
      let p = last.p;
      let spin = 0;
      if (before && last.t - before.t < GAP && last.t > before.t) {
        const k = Math.min(1.5, (h.t - last.t) / (last.t - before.t));
        p = last.p.map((v, i) => v + (v - before.p[i]) * k);
        spin = turned(before.q, last.q) * k;
      }
      const yaw = wrap(turned(last.q, h.q) - spin);
      const far = Math.hypot(h.p[0] - p[0], h.p[1] - p[1], h.p[2] - p[2]);
      if (this.told && (far > SAME[0] || Math.abs(yaw) > SAME[1])) {
        this.onShift(mover(p, h.p, yaw));
        this.before = null;
      } else {
        if (this.told) this.onSame();
        this.before = last;
      }
    } else {
      if (this.told || this.lostSoon) this.onLost();
      this.before = null;
    }
    this.told = this.lostSoon = false;
    this.last = h;
  }
}
