/**
 * Watches over the pictures in the Quest app (quest.js): whether they come, and what's wrong when they don't. A copy
 * of the VR code that can't draw must say so and make way within seconds, not leave you in the dark. Only time when
 * somebody could be looking counts: a headset lying asleep, or one that's slow to start, has done nothing wrong.
 * Pure: test/companion-app.test.mjs.
 */
const GOOD = 300; // pictures drawn in the headset, and this copy works
const PATIENCE = 5000; // ms somebody looks and not one picture comes: it doesn't
const SURE = 3000; // the same, when there never was one and it's known what goes wrong
const STEP = 1000; // the most one look counts for, ms (the headset slept in between, or was busy with one long picture)

export class Pictures {
  /**
   * drawn(): how many have been drawn so far. seen(): somebody's in there, looking. onTrouble(error): a picture went
   * wrong. onGood(): it works (once). onStuck(error or null): none has come for a while (once, until one comes).
   */
  constructor({ drawn, seen, onTrouble = () => {}, onGood = () => {}, onStuck = () => {}, now = () => performance.now(), good = GOOD, patience = PATIENCE }) {
    Object.assign(this, { drawn, seen, onTrouble, onGood, onStuck, now, need: good, patience });
    this.good = false;
    this.error = null; // the last thing that went wrong
    this._had = drawn();
    this._count = 0;
    this._dark = 0;
    this._told = false; // that none has come
    this._at = now();
  }
  /** The same drawing, but one that goes wrong doesn't end it: three.js only asks for the next one after a good one. */
  around(frame) {
    return (...a) => {
      try {
        frame(...a);
      } catch (e) {
        this.trouble(e);
      }
    };
  }
  trouble(e) {
    this.error = e;
    this.onTrouble(e);
  }
  /** Call this a few times a second. */
  look() {
    const t = this.now();
    const dt = Math.min(STEP, t - this._at);
    this._at = t;
    const n = this.drawn();
    const came = n - this._had;
    this._had = n;
    if (!this.seen()) return void (this._dark = 0);
    if (came > 0) {
      this._dark = 0;
      this._told = false;
      this._count += came;
      if (!this.good && this._count >= this.need) (this.good = true), this.onGood();
      return;
    }
    this._dark += dt;
    if (this._told || this._dark < (this.error && !this._count ? Math.min(SURE, this.patience) : this.patience)) return;
    this._told = true;
    this.onStuck(this.error);
  }
}
