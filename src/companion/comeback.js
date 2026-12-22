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
