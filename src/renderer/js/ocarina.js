/**
 * The ocarina: which fingers each note needs, hearing it through the microphone, waiting for you note by note, and
 * scoring a whole song. No page and no microphone here, only the rules, so they can be tested on their own.
 * The page is ocarinapage.js, the hands ocarina-stage.js, the music bar ocarina-bar.js, the songs ocarina-songs.js.
 *
 * Notes are the names on a 12-hole alto C ocarina (A4 = 69 to F6 = 89), whatever key yours is in: the fingers are the
 * same, so an ocarina in G is only a number of semitones away (KEYS).
 */

// ------------------------------------------------------------ the fingers --
/** Every hole: hand + finger (T thumb, I index, M middle, R ring, P little), and the two small ones beside the middle fingers. */
export const HOLES = ['LT', 'LI', 'LM', 'LR', 'LP', 'RT', 'RI', 'RM', 'RR', 'RP', 'SL', 'SR'];
export const FINGER = { LT: 'left thumb', LI: 'left index finger', LM: 'left middle finger', LR: 'left ring finger', LP: 'left little finger', RT: 'right thumb', RI: 'right index finger', RM: 'right middle finger', RR: 'right ring finger', RP: 'right little finger', SL: 'left middle finger', SR: 'right middle finger' };
const TEN = ['LT', 'LI', 'LM', 'LR', 'LP', 'RT', 'RI', 'RM', 'RR', 'RP'];
const but = (...up) => TEN.filter((x) => !up.includes(x));
const R4 = ['RI', 'RM', 'RR', 'RP'];
/**
 * The holes covered for each note (the Asian 12-hole system nearly every 12-hole ocarina uses, the Zelda ones too).
 * Sharps: the note above it with the right ring finger put back down; the two lowest ones use the small right hole.
 */
export const CHART = {
  69: [...TEN, 'SL', 'SR'],
  70: [...TEN, 'SL'],
  71: [...TEN, 'SR'],
  72: TEN,
  73: [...but('RP'), 'SR'],
  74: but('RP'),
  75: [...but('RP', 'RR'), 'SR'],
  76: but('RP', 'RR'),
  77: but('RP', 'RR', 'RM'),
  78: but('RP', 'RM', 'RI'),
  79: but(...R4),
  80: but('RP', 'RM', 'RI', 'LR'),
  81: but(...R4, 'LR'),
  82: but('RP', 'RM', 'RI', 'LR', 'LM'),
  83: but(...R4, 'LR', 'LM'),
  84: ['LT', 'LP', 'RT'],
  85: ['LP', 'RT', 'RR'],
  86: ['LP', 'RT'],
  87: ['LP', 'RR'],
  88: ['LP'],
  89: [],
};
export const LOW = 69;
export const HIGH = 89;
const NATURAL = new Set([0, 2, 4, 5, 7, 9, 11]);
export const isNatural = (n) => NATURAL.has(((n % 12) + 12) % 12);
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
/** 'D', and which one of the two when there are two: low, or high. */
export const noteName = (n) => NAMES[((n % 12) + 12) % 12];
export const noteTell = (n) => (n < 72 ? 'Low ' : n >= 84 ? 'High ' : '') + noteName(n);
export const covered = (n) => new Set(CHART[Math.max(LOW, Math.min(HIGH, Math.round(n)))]);

/**
 * What any fingers at all sound like: an ocarina goes by how much hole is open, not by which ones. How big each hole
 * is comes from the chart: the step it makes where the scale opens it. holes: the covered ones → a note (69…89).
 */
const OPENS = { RP: [72, 74], RR: [74, 76], RM: [76, 77], RI: [77, 79], LR: [79, 81], LM: [81, 83], LI: [83, 84], LT: [84, 86], RT: [86, 88], LP: [88, 89], SR: [71, 72], SL: [70, 72] };
const air = (n) => 2 ** ((n - 72) / 6);
export function soundOf(holes) {
  const step = ([a, b]) => air(b) - air(a);
  // from the ten covered and the small ones open (72): shut those two, then open what's open
  let open = air(72) - step(OPENS.SL) - step(OPENS.SR);
  for (const h of Object.keys(OPENS)) if (!holes.has(h)) open += step(OPENS[h]);
  return Math.max(LOW, Math.min(HIGH, 72 + 6 * Math.log2(open)));
}

/** From the fingers on one note to the fingers on another: { down: [holes], up: [holes] }. */
export function change(from, to) {
  const a = from === null || from === undefined ? new Set() : covered(from);
  const b = covered(to);
  return { down: [...b].filter((x) => !a.has(x)), up: [...a].filter((x) => !b.has(x)) };
}
/** "Lift your left ring finger", "Put down your right ring finger": the first thing to put right, in words. */
export function tellChange({ down, up }) {
  const say = (list) => {
    const names = [...new Set(list.map((x) => FINGER[x]))];
    if (names.length > 3) return `${names.length} fingers`;
    if (names.length < 2) return names.join('');
    // several: "left thumb, index and middle", the hand said once
    let hand = '';
    const short = names.map((n) => {
      const [side, ...rest] = n.replace(' finger', '').split(' ');
      const said = side === hand ? rest.join(' ') : `${side} ${rest.join(' ')}`;
      hand = side;
      return said;
    });
    return `${short.slice(0, -1).join(', ')} and ${short.at(-1)}`;
  };
  const parts = [];
  if (up.length) parts.push(`Lift ${say(up)}`);
  if (down.length) parts.push(`${parts.length ? 'put' : 'Put'} down ${say(down)}`);
  return parts.join(', ');
}

/**
 * When a reading from the sound thread really happened, on this page's clock. The quickest message tells the two clocks
 * apart; a busy page only makes a message late. When every message has been late for half a second, the sound itself
 * stood still for a moment, and the clocks are matched afresh.
 */
export class ClockMatch {
  constructor() {
    this.ahead = null;
    this.low = Infinity;
    this.from = 0;
  }
  push(at, now) {
    const gap = now - at;
    if (this.ahead === null) this.from = now;
    this.ahead = this.ahead === null ? gap : Math.min(gap, this.ahead + 0.00001);
    this.low = Math.min(this.low, gap);
    if (now - this.from > 0.5) {
      if (this.low > this.ahead + 0.015) this.ahead = this.low;
      this.low = Infinity;
      this.from = now;
    }
    return at + this.ahead;
  }
}

/** What kinds there are: id, name, semitones from alto C. */
export const KEYS = [
  ['sop-c', 'Soprano C', 12],
  ['sop-g', 'Soprano G', 7],
  ['sop-f', 'Soprano F', 5],
  ['alto-c', 'Alto C', 0],
  ['alto-g', 'Alto G', -5],
  ['alto-f', 'Alto F', -7],
  ['bass-c', 'Bass C', -12],
];
export const keyOf = (id) => KEYS.find((k) => k[0] === id) || KEYS[3];
/**
 * Which ocarina this is, from its lowest big-hole note (all ten covered, the two small ones open): { id, cents }.
 * cents: how far yours sits from the piano's tuning; clay ocarinas are often a little out, and that's fine.
 */
export function keyFrom(midi) {
  let best = null;
  for (const [id, , shift] of KEYS) {
    const off = midi - (72 + shift);
    if (!best || Math.abs(off) < Math.abs(best.off)) best = { id, off };
  }
  if (Math.abs(best.off) > 1.6) return null; // (nothing like a 12-hole ocarina's C)
  return { id: best.id, cents: Math.round(best.off * 100) };
}

// ------------------------------------------------------------ hearing it --
/**
 * The note in a stretch of microphone sound: { midi, level, pure } or null. An ocarina is nearly a pure tone, so
 * anything that isn't one (talking, a fan, a click, a guitar) is turned away: pure is how much of the sound the one
 * tone explains, 0 to 1.
 */
export function hearTone(buf, sr, { lo = 380, hi = 1600 } = {}) {
  const N = buf.length;
  // rumble and hum out: a one-pole filter, twice
  const x = new Float32Array(N);
  const a = Math.exp((-2 * Math.PI * Math.min(260, lo * 0.55)) / sr);
  let p1 = 0, q1 = 0, p2 = 0, q2 = 0;
  for (let i = 0; i < N; i++) {
    const v = buf[i];
    q1 = a * (q1 + v - p1);
    p1 = v;
    q2 = a * (q2 + q1 - p2);
    p2 = q1;
    x[i] = q2;
  }
  const skip = Math.min(256, N >> 3); // (the filter settling)
  let e = 0;
  for (let i = skip; i < N; i++) e += x[i] * x[i];
  const level = Math.sqrt(e / (N - skip));
  if (level < 0.003) return null;
  const minT = Math.max(2, Math.floor(sr / hi) - 1);
  const maxT = Math.min(Math.floor((N - skip) / 2) - 2, Math.ceil(sr / lo) + 1);
  const W = Math.min(1024, N - skip - maxT - 2);
  if (W < 256) return null;
  const from = N - W - maxT - 1; // the newest sound there is
  const diff = (t) => {
    let s = 0;
    for (let i = from; i < from + W; i++) {
      const d = x[i] - x[i + t];
      s += d * d;
    }
    return s;
  };
  const d = new Float32Array(maxT + 2);
  const c = new Float32Array(maxT + 2);
  let run = 0;
  c[0] = 1;
  for (let t = 1; t <= maxT + 1; t++) {
    d[t] = diff(t);
    run += d[t];
    c[t] = run ? (d[t] * t) / run : 1;
  }
  let at = -1;
  for (let t = minT; t <= maxT; t++) {
    if (c[t] < 0.2) {
      while (t < maxT && c[t + 1] < c[t]) t++;
      at = t;
      break;
    }
  }
  if (at < 0) return null;
  const den = d[at - 1] - 2 * d[at] + d[at + 1];
  const tau = at + (den > 0 ? Math.max(-0.5, Math.min(0.5, (d[at - 1] - d[at + 1]) / (2 * den))) : 0);
  const hz = sr / tau;
  if (hz < lo || hz > hi) return null;
  // how much of the sound is that one tone
  const w = (2 * Math.PI * hz) / sr;
  const n0 = N - W;
  let re = 0, im = 0, all = 0, ww = 0;
  for (let i = 0; i < W; i++) {
    const g = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (W - 1));
    const v = x[n0 + i];
    re += g * v * Math.cos(w * i);
    im += g * v * Math.sin(w * i);
    all += g * v * v;
    ww += g;
  }
  const pure = all > 0 ? Math.min(1, (2 * (re * re + im * im)) / (ww * all)) : 0;
  if (pure < 0.55) return null;
  return { midi: 69 + 12 * Math.log2(hz / 440), level, pure };
}
/** How loud the last hundredth of a second was: a tongued note shows as a dip here. */
export function levelNow(buf, n = 512) {
  let e = 0;
  for (let i = buf.length - n; i < buf.length; i++) e += buf[i] * buf[i];
  return Math.sqrt(e / n);
}

/**
 * The quick ear: hears a note about a hundredth of a second after it starts. It runs on the sound thread
 * (worklets/ocarina-worklet.js), 128 samples at a time, and looks only at the last few thousandths of a second; the
 * longer look (hearTone) then gives the exact pitch. push(block) → { quick, tone, level }, each tone { midi, level } or null.
 */
export class QuickEar {
  constructor(sr, range = {}) {
    this.sr = sr;
    this.buf = new Float32Array(2048); // the newest sound, as it came
    this.clean = new Float32Array(2048); // …and with the rumble taken out
    this.f = [0, 0, 0, 0];
    this.n = 0;
    this.was = null; // the last look's pitch: two looks have to agree
    this.quick = null;
    this.gone = 0;
    this.tone = null;
    this.setRange(range);
  }
  setRange({ lo = 380, hi = 1600 }) {
    this.lo = lo;
    this.hi = hi;
    this.a = Math.exp((-2 * Math.PI * Math.min(260, lo * 0.55)) / this.sr);
    this.minT = Math.max(2, Math.floor(this.sr / hi) - 1);
    this.maxT = Math.ceil(this.sr / lo) + 1;
    this.w = Math.max(150, Math.round(this.maxT * 1.2));
    this.d = new Float32Array(this.maxT + 2);
  }
  push(block) {
    const { buf, clean, f, a, sr } = this;
    const L = block.length;
    buf.copyWithin(0, L);
    clean.copyWithin(0, L);
    let e = 0;
    for (let i = 0; i < L; i++) {
      const v = block[i];
      f[1] = a * (f[1] + v - f[0]);
      f[0] = v;
      f[3] = a * (f[3] + f[1] - f[2]);
      f[2] = f[1];
      buf[2048 - L + i] = v;
      clean[2048 - L + i] = f[3];
    }
    for (let i = 2048 - 256; i < 2048; i++) e += clean[i] * clean[i];
    const level = Math.sqrt(e / 256);
    this.n += L;
    const now = level < 0.0035 ? null : this.look(level);
    if (now && this.was && Math.abs(now.midi - this.was.midi) < 0.3) {
      this.quick = now;
      this.gone = 0;
    } else if (this.quick && (this.gone += L / sr) > (now ? 0.03 : 0.018)) this.quick = null; // (a blink between two notes isn't a rest)
    this.was = now;
    if (this.n >= sr / 100) {
      this.n = 0;
      this.tone = level < 0.003 ? null : hearTone(buf, sr, this);
    }
    return { quick: this.quick, tone: this.tone, level };
  }
  look(level) {
    const { clean: x, d, w: W, minT, maxT, sr } = this;
    const from = 2048 - W - maxT - 1;
    let run = 0;
    let at = -1;
    let prev = 1;
    let low = false;
    for (let t = 1; t <= maxT + 1; t++) {
      let s = 0;
      for (let i = from; i < from + W; i++) {
        const q = x[i] - x[i + t];
        s += q * q;
      }
      d[t] = s;
      run += s;
      const c = run ? (s * t) / run : 1;
      if (low && c >= prev) {
        at = t - 1;
        break;
      }
      if (t >= minT && c < 0.16) low = true;
      prev = c;
    }
    if (at < minT) return null;
    const den = d[at - 1] - 2 * d[at] + d[at + 1];
    const hz = sr / (at + (den > 0 ? Math.max(-0.5, Math.min(0.5, (d[at - 1] - d[at + 1]) / (2 * den))) : 0));
    if (hz < this.lo || hz > this.hi) return null;
    // one pure tone and nothing else: a voice or a guitar isn't
    const m = Math.min(W + maxT, Math.max(2, Math.round((W * hz) / sr)) * (sr / hz)) | 0;
    const w = (2 * Math.PI * hz) / sr;
    let re = 0, im = 0, all = 0;
    for (let i = 0; i < m; i++) {
      const v = x[2048 - m + i];
      re += v * Math.cos(w * i);
      im += v * Math.sin(w * i);
      all += v * v;
    }
    if (all <= 0 || (2 * (re * re + im * im)) / (m * all) < 0.8) return null;
    return { midi: 69 + 12 * Math.log2(hz / 440), level };
  }
}

const STEADY = 0.045; // a note must last this long to be one (fingers land one after another)…
const SURE = 0.012; // …but the one you're asked for counts at once
const GAP = 0.05; // quiet for this long: the note is over
/** From blowing to being heard, about (seconds): the sound card and the look at it (a note's start is set back already). */
export const EAR_LAG = 0.035;
/**
 * Turns readings into notes. push(t, tone or null, level now) → { n, x, cents, onset, t0, held, level }, or null for quiet.
 *   n: the note (a chart number); x: exactly what was heard, as a chart number with a fraction; cents: how far off n
 *   onset: true once, when a note starts: a new one, or the same one tongued again
 */
export class NoteEar {
  constructor({ shift = 0, cents = 0 } = {}) {
    this.shift = shift;
    this.cents = cents;
    this.wanted = null; // the notes of the song that's on: they win over their neighbours
    this.next = null; // the note being waited for: heard at once
    this.reset();
  }
  reset() {
    this.now = null;
    this.cand = null;
    this.quiet = 0;
    this.last = null;
    this.top = 0;
    this.dip = Infinity;
  }
  /** The chart note nearest x. The song's own notes reach further, then plain notes, then sharps; the one sounding holds on. */
  name(x) {
    let best = null;
    const lo = Math.max(LOW, Math.floor(x) - 1);
    for (let n = lo; n <= Math.min(HIGH, lo + 3); n++) {
      let off = Math.abs(x - n);
      if (this.wanted && this.wanted.has(n)) off -= 0.35;
      else if (isNatural(n)) off -= 0.12;
      if (this.now && this.now.n === n) off -= 0.12;
      if (!best || off < best.off) best = { n, off };
    }
    return best && Math.abs(x - best.n) <= 0.9 ? best.n : null;
  }
  push(t, tone, level = tone ? tone.level : 0) {
    const dt = this.last === null ? 0 : Math.max(0, Math.min(0.2, t - this.last));
    this.last = t;
    const x = tone ? tone.midi - this.shift - this.cents / 100 : null;
    const n = x === null ? null : this.name(x);
    if (n === null) {
      this.quiet += dt;
      this.cand = null;
      if (this.quiet > GAP) this.now = null;
      else if (this.now) this.now.onset = false;
      return this.now;
    }
    const wasQuiet = this.quiet > GAP;
    this.quiet = 0;
    if (this.now && !wasQuiet && n === this.now.n) {
      this.cand = null;
      const c = this.now;
      c.onset = false;
      c.x += (x - c.x) * 0.35;
      c.cents = (c.x - c.n) * 100;
      c.level = tone.level;
      c.held = t - c.t0;
      // tongued again: the sound dips and comes back
      this.top = Math.max(level, this.top * 0.985);
      if (level < this.top * 0.5) this.dip = Math.min(this.dip, level);
      else if (this.dip < Infinity && level > this.dip * 1.7 && c.held > 0.09) {
        this.dip = Infinity;
        this.top = level;
        Object.assign(c, { onset: true, t0: t, held: 0 });
      }
      return c;
    }
    if (!this.cand || this.cand.n !== n) this.cand = { n, t0: t, x };
    this.cand.x += (x - this.cand.x) * 0.5;
    if (t - this.cand.t0 >= (n === this.next ? SURE : STEADY)) {
      this.now = { n, x: this.cand.x, cents: (this.cand.x - n) * 100, onset: true, t0: this.cand.t0, held: t - this.cand.t0, level: tone.level };
      this.cand = null;
      this.top = level;
      this.dip = Infinity;
      return this.now;
    }
    if (this.now) this.now.onset = false;
    return this.now;
  }
}

/** Finding out which ocarina it is: cover the ten big holes and hold one note. push(t, tone) → 0…1 done; then .key and .cents. */
export class KeyFinder {
  constructor() {
    this.run = [];
    this.result = null;
    this.odd = false; // heard a steady note that isn't any 12-hole ocarina's C
  }
  push(t, tone) {
    if (this.result) return 1;
    if (!tone) {
      if (this.run.length && t - this.run[this.run.length - 1][0] > 0.15) this.run = [];
      return this.run.length ? Math.min(1, (t - this.run[0][0]) / 1.2) : 0;
    }
    const mid = this.run.length ? median(this.run.map((r) => r[1])) : tone.midi;
    if (Math.abs(tone.midi - mid) > 0.5) this.run = [];
    this.run.push([t, tone.midi]);
    const k = (t - this.run[0][0]) / 1.2;
    if (k < 1) return k;
    this.result = keyFrom(median(this.run.slice(this.run.length >> 2).map((r) => r[1])));
    if (!this.result) {
      this.odd = true;
      this.run = [];
      return 0;
    }
    return 1;
  }
}
const median = (a) => [...a].sort((p, q) => p - q)[a.length >> 1];

/** Blowing too softly makes every note flat, too hard sharp: -1 softly, 0 fine, 1 hard. */
export const breath = (cents) => (cents < -35 ? -1 : cents > 35 ? 1 : 0);

// ---------------------------------------------------------- note by note --
/**
 * Waits for each note. push(ear's note or null) → 'hit', 'wrong' (once for each wrong note), 'again' (it's the same
 * note: tongue it) or null. i: the note it's waiting for; miss[i]: wrong notes before it came.
 */
export class Waiter {
  constructor(notes) {
    this.notes = notes;
    this.restart();
  }
  restart(i = 0) {
    this.i = i;
    this.fresh = true; // the note sounding now started after the last one was hit
    this.miss = this.notes.map(() => 0);
    this.told = null;
  }
  get done() {
    return this.i >= this.notes.length;
  }
  get want() {
    return this.done ? null : this.notes[this.i].n;
  }
  /** Notes that came right away, 0 to 1. */
  get clean() {
    return this.notes.length ? this.miss.filter((m) => !m).length / this.notes.length : 0;
  }
  push(c) {
    if (this.done) return null;
    if (!c) {
      this.fresh = true;
      this.told = null;
      return null;
    }
    if (c.onset) {
      this.fresh = true;
      this.told = null;
    }
    if (c.n === this.want) {
      if (!this.fresh) {
        if (this.told !== 'again' && c.held > 0.9) return (this.told = 'again');
        return null;
      }
      this.i++;
      this.fresh = false;
      this.told = null;
      return 'hit';
    }
    // still on the note just played: that's not a mistake, only a slow finger
    if (!this.fresh) return null;
    if (c.held < 0.12 || this.told === c.n) return null;
    this.told = c.n;
    this.miss[this.i]++;
    return 'wrong';
  }
}

// --------------------------------------------------------- the whole song --
/** How a hit's timing is named, by how far off it was (seconds at full speed). */
const SPOT = 0.08;
const EARLY = 0.24; // a note may come this much early…
const LATE = 0.3; // …or late, and still count (never past the middle of the way to its neighbour)
/**
 * Plays along in time. notes in beats; bpm: the speed it's played at. at(beat) → seconds from the start.
 * push(t, ear's note) and tick(t) with t in seconds from the start → events [{ i, kind: 'hit' | 'miss', off, spot }].
 */
export class Performance {
  constructor(notes, bpm) {
    this.spb = 60 / bpm;
    this.notes = notes.map((x) => ({ ...x, s: x.t * this.spb, len: x.d * this.spb, got: null, off: 0, held: 0 }));
    this.i = 0; // first note not settled yet
    this.streak = 0;
    this.best = 0;
    this.points = 0;
    this.secs = this.notes.length ? Math.max(...this.notes.map((x) => x.s + x.len)) : 0;
    this.prev = null;
  }
  reach(i) {
    const x = this.notes[i];
    const p = this.notes[i - 1];
    const q = this.notes[i + 1];
    return [x.s - Math.min(EARLY, p ? (x.s - p.s) * 0.5 : EARLY), x.s + Math.min(LATE, q ? (q.s - x.s) * 0.55 : LATE)];
  }
  _settle(i, hit, off) {
    const x = this.notes[i];
    x.got = hit;
    x.off = off;
    this.streak = hit ? this.streak + 1 : 0;
    this.best = Math.max(this.best, this.streak);
    // the same points as on the highway: 100 a note, up to four times that on a streak
    if (hit) this.points += 100 * Math.min(4, 1 + Math.floor(this.streak / 10)) + (Math.abs(off) <= SPOT ? 25 : 0);
    return { i, kind: hit ? 'hit' : 'miss', off, spot: hit && Math.abs(off) <= SPOT };
  }
  /** c: what the ear hears at time t (already set back by EAR_LAG). */
  push(t, c) {
    const out = [];
    // how much of each note was held, for the finish card
    if (c && this.prev !== null) for (const x of this.notes) if (x.got && c.n === x.n && t >= x.s && t <= x.s + x.len) x.held += Math.min(0.1, t - this.prev);
    this.prev = t;
    if (c) {
      const start = t - c.held;
      for (let i = this.i; i < this.notes.length; i++) {
        const x = this.notes[i];
        const [a, b] = this.reach(i);
        if (a > t) break;
        if (x.got !== null || x.n !== c.n) continue;
        // a held note only counts for the next one of the same pitch when it was tongued again
        if (c.used && c.used === c.t0) continue;
        if (start >= a - 0.02 && start <= b) {
          c.used = c.t0;
          out.push(this._settle(i, true, start - x.s));
          break;
        }
      }
    }
    return out.concat(this.tick(t));
  }
  tick(t) {
    const out = [];
    while (this.i < this.notes.length) {
      if (this.notes[this.i].got === null) {
        if (t <= this.reach(this.i)[1] + STEADY + 0.03) break; // (a note that just started may still be settling)
        out.push(this._settle(this.i, false, 0));
      }
      this.i++;
    }
    return out;
  }
  get done() {
    return this.i >= this.notes.length;
  }
  result() {
    const hit = this.notes.filter((x) => x.got);
    const n = this.notes.length;
    const offs = hit.map((x) => x.off);
    return {
      acc: n ? hit.length / n : 0,
      hit: hit.length,
      notes: n,
      spot: hit.filter((x) => Math.abs(x.off) <= SPOT).length,
      held: hit.length ? Math.min(1, hit.reduce((a, x) => a + Math.min(1, x.held / Math.max(0.05, x.len * 0.8)), 0) / hit.length) : 0,
      drift: offs.length ? median(offs) : 0, // + late, - early
      points: this.points,
      streak: this.best,
      missed: this.notes.map((x, i) => (x.got ? -1 : i)).filter((i) => i >= 0),
    };
  }
}
/** Stars as in the Coach's lessons. */
export const starsFor = (acc) => (acc >= 0.97 ? 3 : acc >= 0.9 ? 2 : acc >= 0.8 ? 1 : 0);

/** The three ways through a song, easiest first; good: how well you did the one before for the next to be suggested. */
export const STEPS = [
  { id: 'learn', name: 'Note by note', tell: 'It waits for you', good: 0.8 },
  { id: 'slow', name: 'Slowly', tell: 'In time, at an easy speed', speed: 0.6, good: 0.85 },
  { id: 'play', name: 'Play it', tell: 'Full speed, for the stars', speed: 1, good: 0.9 },
];

// ------------------------------------------------------ tunes of your own --
/**
 * The tune of a piece of sheet music (core/piece.js) as an ocarina song: the top line, moved to the key that fits an
 * ocarina with the fewest sharps. { notes, bpm, bar, moved (octaves folded) } or null when there's nothing to play.
 */
export function tuneFrom(piece, max = 400) {
  const N = piece.notes || [];
  const div = piece.div || 24;
  const all = [];
  for (let i = 0; i + 4 < N.length; i += 5) all.push({ k: N[i], len: N[i + 1], n: N[i + 2], hand: N[i + 3] });
  if (!all.length) return null;
  const right = all.filter((x) => x.hand === 1);
  const src = (right.length >= all.length * 0.2 ? right : all).sort((a, b) => a.k - b.k || b.n - a.n);
  // the top note wherever a chord starts; a lower note under a long one is left out
  const line = [];
  for (const x of src) {
    const p = line[line.length - 1];
    if (p && x.k === p.k) continue;
    if (p && x.k < p.k + p.len * 0.9 && x.n < p.n - 4) continue;
    if (p) p.len = Math.min(p.len, x.k - p.k);
    line.push({ ...x });
  }
  const cut = line.filter((x) => x.len > div / 12).slice(0, max);
  if (!cut.length) return null;
  let best = null;
  const mid = median(cut.map((x) => x.n));
  for (let up = 72 - mid - 12; up <= 89 - mid + 12; up++) {
    const cost = cut.reduce((a, x) => a + (x.n + up < 72 || x.n + up > 88 ? 4 : 0) + (x.n + up < LOW || x.n + up > HIGH ? 12 : 0) + (isNatural(x.n + up) ? 0 : 1), 0) + Math.abs(up) * 0.01;
    if (!best || cost < best.cost) best = { up, cost };
  }
  const k0 = cut[0].k;
  let moved = 0;
  const notes = cut.map((x) => {
    let n = x.n + best.up;
    if (n < LOW || n > HIGH) moved++;
    while (n < LOW) n += 12;
    while (n > HIGH) n -= 12;
    return { n, t: (x.k - k0) / div, d: x.len / div };
  });
  const bpm = Math.max(50, Math.min(160, Math.round((piece.tempo && piece.tempo[0] && piece.tempo[0][1]) || 96)));
  return { notes, bpm, bar: (piece.sigs && piece.sigs[0] && piece.sigs[0][1]) || 4, moved };
}
