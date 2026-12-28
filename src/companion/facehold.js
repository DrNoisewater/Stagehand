/**
 * Pinch and hold: everything comes round to where you're looking. Thumb and index finger together (or the thumbstick
 * pressed in) and kept there; a ring at your fingers fills, and at the full ring it happens. A pinch that moves, or lets
 * go, was something else. Pure: test/companion-feel.test.mjs.
 */
export const HOLD = 1000; // ms until it happens
export const SHOW = 220; // ms before the ring says anything: a quick pinch is no question
const STILL = 0.06; // metres the hand may wander meanwhile

export class FaceHold {
  constructor() {
    this.who = -1; // which hand (or controller) is at it
    this.k = 0; // how full the ring is, 0 to 1 (0: not shown)
    this.at = [0, 0, 0]; // where the fingers are
    this.from = [0, 0, 0];
    this.since = 0;
    this.last = 0; // which one it was, when it happened
    this.spent = [false, false, false, false]; // held on after it happened, moved, or began as something else
  }
  /**
   * Every picture. t: ms. held(i): is it holding, for i 0–3 (two hands, two controllers): 0 no, 1 yes, 2 yes but it isn't
   * asking for this. where(i, out): where it is. → true, once, when the ring is full.
   */
  step(t, held, where) {
    let on = false;
    for (let i = 0; i < 4; i++) {
      const h = held(i);
      if (!h) this.spent[i] = false;
      else if (h === 2) this.spent[i] = true;
      if (h !== 1 || this.spent[i] || (this.who >= 0 && this.who !== i)) {
        if (this.who === i) this.who = -1;
        continue;
      }
      where(i, this.at);
      if (this.who !== i) {
        this.who = i;
        this.since = t;
        for (let k = 0; k < 3; k++) this.from[k] = this.at[k];
      }
      if (Math.hypot(this.at[0] - this.from[0], this.at[1] - this.from[1], this.at[2] - this.from[2]) > STILL) {
        this.spent[i] = true;
        this.who = -1;
        continue;
      }
      on = true;
    }
    const age = on ? t - this.since : 0;
    this.k = age < SHOW ? 0 : Math.min(1, (age - SHOW) / (HOLD - SHOW));
    if (!on || age < HOLD) return false;
    this.spent[this.who] = true;
    this.last = this.who;
    this.who = -1;
    this.k = 0;
    return true;
  }
  /** It has come round by itself (the headset's own recentre): whoever is holding has to let go first. */
  stop() {
    this.spent.fill(true);
    this.who = -1;
    this.k = 0;
  }
}
