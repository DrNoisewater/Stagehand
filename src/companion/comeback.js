/**
 * 4.62: the headset comes off and goes back on. The song pauses when it does; when you're back, first the headset's own
 * questions (its menu and boundary are over everything until you've answered), then, once it has the room again, one
 * card with one way to go on. Never two things at once. Pure (test/companion-playing.test.mjs).
 *
 * The browser says: 'visible', 'visible-blurred' (the headset's own menu is up) or 'hidden' (it's off your head).
 */
const BLINK = 400; // ms the headset's own menu may flash up without stopping the song
const SETTLE = 700; // ms after you're back before anything is said
const PATIENCE = 4000; // ms the room gets to come back before the card shows anyway

export class Comeback {
  constructor() {
    this.clear();
  }
  clear() {
    this.view = 'visible';
    this.at = 0;
    this.stopped = false; // it stopped the song: a card is owed
    this.away = false;
  }
  /** The view changed at t (ms). playing: the song is. → 'pause' when it should stop now. */
  see(view, t, playing) {
    if (view === this.view) return null;
    this.view = view;
    this.at = t;
    if (view === 'hidden') {
      this.away = true;
      if (playing) return (this.stopped = true), 'pause';
    }
    return null;
  }
  /** Every picture (and every message while there are none). ready: the room is known again. → 'pause', 'card' or null. */
  tick(t, { playing = false, ready = true } = {}) {
    if (this.view === 'visible-blurred' && playing && !this.stopped && t - this.at > BLINK) return (this.stopped = true), 'pause';
    if (this.view !== 'visible' || !(this.stopped || this.away)) return null;
    if (playing && t - this.at > SETTLE) return (this.stopped = this.away = false), null; // you've started it again yourself
    if (t - this.at < (ready ? SETTLE : PATIENCE)) return null;
    const owed = this.stopped;
    this.stopped = this.away = false;
    return owed ? 'card' : 'back';
  }
  /** The song was stopped for another reason of the same kind (the headset lost the room). */
  stop(t) {
    this.stopped = true;
    this.at = t;
  }
  /** Nothing of ours may show: the headset's own menu is up, or you've only just come back. */
  get quiet() {
    return this.view !== 'visible' || this.stopped || this.away;
  }
}

const LOOK = 250; // ms per look
const MOVES = 5; // looks with a little movement in them before it's on a head
const PAUSE = 1000; // ms between two of them at most, or it starts counting again
const STILL = 20000; // ms without any: it's lying somewhere

/**
 * 4.65: is it on a head? One on a desk wakes up now and then, all by itself, and used to count as being in the song: when
 * it fell asleep again the song on the computer stopped (the user: “the song randomly pauses”). A head always moves a
 * little; a desk doesn't. One jump (the headset finding the room again) isn't a head.
 */
export class Worn {
  constructor() {
    this.off();
  }
  off() {
    this.on = false;
    this.was = null;
    this.moves = 0;
    this.still = 0;
  }
  /** Every picture: t ms, p where it is in metres, q how it's turned. → true when `on` changed. */
  frame(t, p, q) {
    const w = this.was;
    if (!w) return (this.was = { t, p, q }), (this.still = t), false;
    if (t - w.t < LOOK) return false;
    const by = Math.hypot(p[0] - w.p[0], p[1] - w.p[1], p[2] - w.p[2]);
    const turn = 2 * Math.acos(Math.min(1, Math.abs(q[0] * w.q[0] + q[1] * w.q[1] + q[2] * w.q[2] + q[3] * w.q[3])));
    this.was = { t, p, q };
    if (by > 0.002 || turn > 0.005) {
      this.moves = t - this.still > PAUSE ? 1 : this.moves + 1;
      this.still = t;
      if (this.on || this.moves < MOVES) return false;
      return (this.on = true);
    }
    if (!this.on || t - this.still <= STILL) return false;
    this.on = false;
    return true;
  }
}
