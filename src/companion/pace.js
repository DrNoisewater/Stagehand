/**
 * Keeping the pictures coming evenly. A headset that misses its pictures feels slow and swims, long before you can say
 * why; so when some are missed, a little is given up where you hardly look (the edges get coarser), then the rate itself
 * comes down to one it can keep. An even 72 beats a stumbling 90. It goes down as far as it must, and up again only when
 * no song is on, once: never back and forth. Pure: test/companion-feel.test.mjs.
 */
export const LOOK = 2000; // ms a judgement takes
const MISS = 0.06; // this share of the pictures missed is one look too many
const BAD = 0.2; // and this many can't wait for a second look
const REST = 3000; // ms after a change (or the start) before it's judged again
const WELL = 60000; // ms without trouble before it tries for more

/** The steps down from the best this headset does: [pictures a second, how coarse the edges are (0 to 1)]. */
export function stepsFor(rates) {
  const can = (rates || []).filter((r) => r >= 60).sort((a, b) => a - b);
  // (90 is smooth; 120 asks for half as much again and nothing here moves that fast)
  const top = can.filter((r) => r <= 90).pop() || can[0] || 0;
  const low = can.filter((r) => r < top && r >= 72)[0] || top;
  const out = [[top, 0.4], [top, 0.7], [top, 1]];
  if (low !== top) out.push([low, 0.7], [low, 1]);
  return out;
}

export class Pace {
  constructor(rates, from = 0) {
    this.steps = stepsFor(rates);
    this.at = Math.min(from, this.steps.length - 1);
    this.lowest = 0; // it has been as far down as this: no use trying above it twice
    this.tried = false;
    this.rest(0);
  }
  get now() {
    return this.steps[this.at];
  }
  /** Something heavy is going on (it just started, a new song came in): nothing's judged for a moment. */
  rest(t) {
    this.quiet = t + REST;
    this.from = 0;
    this.n = this.span = this.strikes = 0;
    this.well = t;
  }
  /** Every picture: t ms (the picture's own time). playing: a song is on; rate: what the headset says it runs at. → true when the step changed. */
  frame(t, playing, rate = this.now[0]) {
    const gap = t - (this.last ?? t);
    this.last = t;
    if (t < this.quiet || gap <= 0 || gap > 1000) return (this.n = this.span = 0), (this.from = t), false; // (it was away)
    // (one long stop is something opening, not a headset that can't keep up)
    if (gap < 100) (this.span += gap), this.n++;
    if (t - this.from < LOOK) return false;
    // (counted over the whole look: a picture a little early or late is not a missed one)
    const due = Math.max(1, (this.span * (rate || 72)) / 1000);
    const share = 1 - this.n / due;
    this.n = this.span = 0;
    this.from = t;
    if (share > MISS) {
      this.well = t;
      this.strikes++;
      if ((this.strikes < 2 && share < BAD) || this.at >= this.steps.length - 1) return false;
      this.at++;
      this.lowest = Math.max(this.lowest, this.at);
      this.quiet = t + REST;
      this.strikes = 0;
      return true;
    }
    this.strikes = 0;
    if (playing || this.at === 0 || this.tried || t - this.well < WELL) return false;
    this.tried = true;
    this.at--;
    this.quiet = t + REST;
    this.well = t;
    return true;
  }
}
