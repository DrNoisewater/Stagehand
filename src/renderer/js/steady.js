/**
 * One bar for a job made of steps (writing a piano part, finding the tune to sing), true to how far it really is.
 * How long each step takes is remembered from the last times on this PC, so a long step gets a long stretch of the bar.
 * Between two real reports it goes on at the speed measured so far, slower and slower towards where the next report
 * should be: it never stands still, never passes what isn't done, and never goes back.
 *
 *   const s = new Steady('piano', [['chart', 1], ['listen', 60, true]], { length })   [step, seconds the first time,
 *                                                                          goes by the song's length?]
 *   s.go('listen', 0.4)    the step it's on, and how much of that step is done (null: no telling)
 *   s.skip('listen')       that step isn't needed this time
 *   s.pause(true)          the job rests (a song is playing)
 *   s.at()                 { step, share: 0…1, left: seconds or null, says: "about 40 s left" }
 *   s.end()                all done: what was learnt is kept
 */
const KEY = 'stagehand.steady';
const USUAL = 240; // a song's usual length: how long a step takes is kept for that

const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
};

export function leftWords(secs) {
  if (!Number.isFinite(secs)) return '';
  if (secs < 4) return 'almost done';
  if (secs < 20) return `about ${Math.ceil(secs / 5) * 5} s left`;
  if (secs < 90) return `about ${Math.round(secs / 10) * 10} s left`;
  return `about ${Math.round(secs / 60)} min left`;
}

export class Steady {
  constructor(name, steps, { length = USUAL, now = () => performance.now() / 1000 } = {}) {
    this.name = name;
    this.now = now;
    this.size = Math.max(0.25, Math.min(4, (length || USUAL) / USUAL));
    const known = read()[name] || {};
    this.steps = steps.map(([id, first, long]) => {
      const k = Number(known[id]);
      return { id, long: !!long, known: k > 0, secs: (k > 0 ? k : first) * (long ? this.size : 1), skip: false };
    });
    this.i = -1;
    this.learnt = {};
    this.shown = 0;
    this.rested = 0; // seconds spent resting, taken off the clock
    this.rest = 0; // when this rest began (0: not resting)
  }

  /** The job's own clock: it stands still while the job rests. */
  clock() {
    return (this.rest || this.now()) - this.rested;
  }
  pause(on) {
    if (on && !this.rest) this.rest = this.now();
    else if (!on && this.rest) (this.rested += this.now() - this.rest), (this.rest = 0);
  }

  skip(...ids) {
    for (const s of this.steps) if (ids.includes(s.id)) s.skip = true;
  }

  go(id, part = null) {
    const i = this.steps.findIndex((s) => s.id === id);
    if (i < this.i || i < 0) return;
    const t = this.clock();
    if (i > this.i) {
      const was = this.steps[this.i];
      // only a step that ran to its end teaches how long it takes (one that was jumped out of doesn't)
      if (was && i === this.i + 1) this.learn(was, t);
      for (let k = this.i + 1; k < i; k++) this.steps[k].skip = true; // (passed over: it wasn't needed)
      this.i = i;
      this.joined = 0; // how much was done already when we came
      this.began = this.last = t;
      this.part = 0;
      this.every = null; // seconds between two reports
      this.next = 1; // how much a report brings
    }
    if (!Number.isFinite(part)) return;
    const p = Math.max(0, Math.min(1, part));
    if (p <= this.part + 1e-4) return;
    if (!this.part && p > 0.15 && t - this.began < 0.1 * p * this.steps[this.i].secs) {
      // far too soon to have done that much: it was under way before we came, so its pace isn't known yet
      this.joined = this.part = p;
      this.next = 0.05;
      this.every = this.steps[this.i].secs * 0.05;
      this.second = false;
      this.last = t;
      return;
    }
    // the first report of a step is slower than the rest (it warms up): its pace isn't the others'
    this.next = p - this.part;
    this.every = Math.max(0.05, t - this.last);
    this.second = this.part > 0;
    this.part = p;
    this.last = t;
  }

  learn(step, t) {
    if (this.joined < 0.9) this.learnt[step.id] = Math.max(0.05, (t - this.began) / (1 - this.joined));
  }

  /** How much of the step it's on is done by now, and how long is left of it (seconds). */
  inside(t) {
    const s = this.steps[this.i];
    const since = t - this.last;
    if (!this.part) {
      // no report yet: by the clock, never quite to the end
      const x = since / Math.max(0.05, s.secs);
      const f = x < 0.7 ? x : 0.7 + 0.25 * (1 - Math.exp(-(x - 0.7) / 0.6));
      return [f, s.secs * (1 - f)];
    }
    const every = this.second ? this.every : Math.min(this.every, s.secs * this.next || this.every);
    const next = Math.min(1 - this.part, this.next);
    const f = this.part + next * 0.95 * (1 - Math.exp((-1.6 * since) / every));
    const measured = (every / this.next) * (1 - this.part);
    return [f, Math.max(0, measured - since)];
  }

  at() {
    const s = this.steps[this.i];
    if (!s) return { step: null, share: 0, left: null, says: '' };
    const t = this.clock();
    const [f, here] = this.inside(t);
    let done = 0;
    let left = here;
    this.steps.forEach((x, i) => {
      if (x.skip && i !== this.i) return;
      if (i < this.i) done += x.secs;
      else if (i > this.i) left += x.secs;
    });
    done += f * s.secs;
    const rest = this.steps.reduce((a, x, i) => a + (i > this.i && !x.skip ? x.secs : 0), 0) + (1 - f) * s.secs;
    this.shown = Math.max(this.shown, Math.min(0.995, done / Math.max(0.01, done + rest)));
    // said only when there's something to go by: measured just now or known from before, for most of what's left
    const guess = this.steps.reduce((a, x, i) => a + (i > this.i && !x.skip && !x.known ? x.secs : 0), 0) + (s.known || (this.part > 0 && this.second) ? 0 : here);
    const sure = guess < left * 0.3;
    return { step: s.id, share: this.shown, left: sure ? left : null, says: sure ? leftWords(left) : '' };
  }

  end() {
    const s = this.steps[this.i];
    if (s && this.i === this.steps.length - 1) this.learn(s, this.clock());
    this.shown = 1;
    try {
      const all = read();
      const mine = (all[this.name] = all[this.name] || {});
      for (const x of this.steps) {
        const secs = this.learnt[x.id] / (x.long ? this.size : 1);
        if (secs > 0) mine[x.id] = Math.round((mine[x.id] > 0 ? (mine[x.id] + secs) / 2 : secs) * 100) / 100;
      }
      localStorage.setItem(KEY, JSON.stringify(all));
    } catch (_) {}
  }
}
