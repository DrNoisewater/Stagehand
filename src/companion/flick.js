/**
 * A list you scroll with a flick of a finger: it follows the finger, glides on when let go moving,
 * slows, and springs back from its ends. A short still touch is a tap. Pure: no page, no 3D
 * (test/companion-flick.test.mjs). pos counts rows (a real number); y and x are in whatever rowH is in;
 * t is ms; step() takes seconds.
 */
export const TAU = 0.35; // s: how fast a glide slows down
const BACK = 0.09; // s: the spring at the ends
const STOP = 0.15; // rows a second: slower than this is still
const FASTEST = 40; // rows a second
const PAST = 0.6; // rows: as far past an end as a finger can pull it
const RECENT = 90; // ms of the finger's way that say how fast it was going
const KEPT = 16;

export class Flick {
  constructor({ rowH = 100, slop = rowH / 4, tapMs = 600 } = {}) {
    this.rowH = rowH;
    this.slop = slop; // how far a tap may wander
    this.tapMs = tapMs;
    this.pos = 0;
    this.v = 0; // rows a second
    this.max = 0;
    this.held = false;
    this.dragging = false;
    this.caught = false; // this touch stopped a glide: it's no tap
    this.ys = new Float64Array(KEPT);
    this.ts = new Float64Array(KEPT);
    this.n = 0;
    this.x0 = this.y0 = this.t0 = this.from = this.anchor = 0;
  }

  /** Is it going anywhere on its own, or being dragged? */
  get moving() {
    if (this.held) return this.dragging;
    return this.v !== 0 || this.pos < 0 || this.pos > this.max;
  }

  stop() {
    this.v = 0;
    this.held = this.dragging = false;
  }

  to(pos) {
    this.stop();
    this.pos = Number(pos) || 0;
  }

  /** Sends it on by about so many rows (a wheel). */
  push(rows) {
    this.v = Math.max(-FASTEST, Math.min(FASTEST, this.v + rows / TAU));
  }

  down(y, t, x = 0) {
    this.caught = Math.abs(this.v) > 1; // (the last crawl of a glide is not worth catching)
    this.v = 0;
    this.held = true;
    this.dragging = false;
    this.x0 = x;
    this.y0 = y;
    this.t0 = t;
    this.from = this.#raw(this.pos);
    this.n = 0;
    this.#note(y, t);
  }

  move(y, t, x = 0) {
    if (!this.held) return;
    this.#note(y, t);
    if (!this.dragging) {
      if (Math.hypot(x - this.x0, y - this.y0) <= this.slop) return;
      this.dragging = true;
      // (from the edge of the still spot, so it starts without a jump)
      this.anchor = this.y0 + Math.max(-this.slop, Math.min(this.slop, y - this.y0));
    }
    this.pos = this.#rubber(this.from + (this.anchor - y) / this.rowH);
  }

  /** The finger is gone. → { tap } */
  up(t) {
    if (!this.held) return { tap: false };
    this.held = false;
    const tap = !this.dragging && !this.caught && t - this.t0 <= this.tapMs;
    this.v = this.dragging ? this.#speed(t) : 0;
    this.dragging = false;
    return { tap };
  }

  /** The touch doesn't count (the hand was lost, the finger went right through). */
  cancel() {
    this.v = 0;
    this.held = this.dragging = false;
  }

  step(dt, max = this.max) {
    this.max = Math.max(0, max);
    if (this.held || !(dt > 0)) return;
    const end = this.pos < 0 ? 0 : this.pos > this.max ? this.max : null;
    if (end != null) {
      this.v *= Math.exp(-dt / 0.05);
      this.pos += this.v * dt + (end - this.pos) * (1 - Math.exp(-dt / BACK));
      this.pos = Math.max(-1, Math.min(this.max + 1, this.pos));
      if (Math.abs(this.pos - end) < 0.004 && Math.abs(this.v) < 1) (this.pos = end), (this.v = 0);
      return;
    }
    if (!this.v) return;
    const left = Math.exp(-dt / TAU);
    this.pos += this.v * TAU * (1 - left);
    this.v *= left;
    if (Math.abs(this.v) < STOP) this.v = 0;
  }

  #note(y, t) {
    this.ys[this.n % KEPT] = y;
    this.ts[this.n % KEPT] = t;
    this.n++;
  }

  #speed(t) {
    const last = (this.n - 1) % KEPT;
    if (this.n < 2 || t - this.ts[last] > 100) return 0;
    let first = last;
    for (let i = 2; i <= Math.min(this.n, KEPT); i++) {
      const k = (this.n - i) % KEPT;
      // (at least one step back, however slow the pictures come)
      if (this.ts[last] - this.ts[k] > RECENT && first !== last) break;
      first = k;
    }
    const ms = this.ts[last] - this.ts[first];
    if (!(ms > 0)) return 0;
    const v = ((this.ys[first] - this.ys[last]) / this.rowH / ms) * 1000;
    return Math.max(-FASTEST, Math.min(FASTEST, v));
  }

  /** Past an end it gives less and less. */
  #rubber(raw) {
    const end = raw < 0 ? 0 : raw > this.max ? this.max : null;
    if (end == null) return raw;
    const over = Math.abs(raw - end);
    return end + Math.sign(raw - end) * ((PAST * over) / (2 * PAST + over));
  }

  /** The other way round: where the finger would have to be for the list to be at pos. */
  #raw(pos) {
    const end = pos < 0 ? 0 : pos > this.max ? this.max : null;
    if (end == null) return pos;
    const p = Math.min(PAST * 0.95, Math.abs(pos - end));
    return end + Math.sign(pos - end) * ((2 * PAST * p) / (PAST - p));
  }
}
