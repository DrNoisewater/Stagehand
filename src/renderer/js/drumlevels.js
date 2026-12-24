/**
 * A song's drum part, made ready to play: four levels of it, and what makes it easy to read at first sight.
 * No page code here, so the tests can load it in Node.
 *
 * Levels: each one only adds to the one before and never moves a hit, so what you learn stays right.
 *   Easy    kick and snare on the beat, one thing at a time
 *   Medium  adds the hi-hat or ride, crashes and simple fills
 *   Hard    all but the ghost notes and the doubtful ones, and runs thinned to what one hand or foot can do
 *   Expert  as played
 */
export const LEVELS = [
  { id: 'easy', name: 'Easy', hint: 'Kick and snare on the beat, one thing at a time' },
  { id: 'medium', name: 'Medium', hint: 'Adds the hi-hat or ride, crashes and simple fills' },
  { id: 'hard', name: 'Hard', hint: 'All but the ghost notes, with fast runs thinned out' },
  { id: 'expert', name: 'Expert', hint: 'Every hit, just as it’s played' },
];
export const LIMBS = [
  ['all', 'Hands and feet'],
  ['hands', 'Hands only'],
  ['feet', 'Kick only'],
];
export const levelOf = (id) => Math.max(0, LEVELS.findIndex((l) => l.id === id));

const near = (x, step) => Math.abs(x / step - Math.round(x / step)) * step; // how far from the grid, in beats
const TOM = /^(tom1|tom2|floor)$/;
const TIME = /^(hat|ride)$/; // the hand that keeps time
const EPS = 0.12; // beats: a hit this much before a bar line belongs to the bar

function lower(a, v) {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m] < v) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/**
 * Seconds to beats and back, from the song's own beats [{ t, m }] (m >= 0 starts a bar). The song goes on at the same
 * speed before the first beat and after the last. bars: [{ b, n }] the beat each bar starts on, and how many it has.
 */
export function makeClock(beats, end = 0) {
  let T = (beats || []).map((x) => x.t).filter((t, i, a) => Number.isFinite(t) && (!i || t > a[i - 1] + 0.05));
  let starts = (beats || []).filter((x) => x.m >= 0).map((x) => lower(T, x.t - 0.001));
  if (T.length < 2) (T = Array.from({ length: Math.max(8, Math.ceil(end * 2)) }, (_, i) => i / 2)), (starts = []);
  starts = [...new Set(starts)].filter((b) => b < T.length);
  if (starts.length < 2) starts = Array.from({ length: Math.ceil(T.length / 4) }, (_, i) => i * 4);
  const n = T.length;
  const first = T[1] - T[0];
  const last = T[n - 1] - T[n - 2];
  const of = (t) => {
    if (t <= T[0]) return (t - T[0]) / first;
    if (t >= T[n - 1]) return n - 1 + (t - T[n - 1]) / last;
    const i = lower(T, t + 1e-9) - 1;
    return i + (t - T[i]) / (T[i + 1] - T[i]);
  };
  const at = (b) => {
    if (b <= 0) return T[0] + b * first;
    if (b >= n - 1) return T[n - 1] + (b - n + 1) * last;
    const i = Math.floor(b);
    return T[i] + (b - i) * (T[i + 1] - T[i]);
  };
  const bars = [];
  const lead = starts[0];
  const usual = Math.max(1, (starts[1] || starts[0] + 4) - starts[0]);
  for (let b = lead - usual; b > -usual; b -= usual) bars.unshift({ b, n: usual });
  starts.forEach((b, i) => bars.push({ b, n: Math.max(1, (starts[i + 1] ?? b + usual) - b) }));
  const stop = Math.max(n, of(end || 0) + 1);
  for (let b = bars[bars.length - 1].b + bars[bars.length - 1].n; b < stop; b += usual) bars.push({ b, n: usual });
  const B = bars.map((x) => x.b);
  const barAt = (b) => Math.max(0, Math.min(bars.length - 1, lower(B, b + EPS + 1e-9) - 1));
  return { of, at, bars, barAt, beats: n };
}

/**
 * The song's beats, slid onto the drummer: a chart's beats often sit a hair off the recording. How far, in seconds.
 */
export function slide(notes, clock) {
  const d = [];
  for (const n of notes) {
    if (n.p !== 'kick' && n.p !== 'snare') continue;
    const g = clock.at(Math.round(clock.of(n.t)));
    if (Math.abs(n.t - g) < 0.07) d.push(n.t - g);
  }
  if (d.length < 12) return 0;
  d.sort((a, b) => a - b);
  return d[d.length >> 1];
}

/** The song: its part [{ t, p, v, o? }] on its beats. Works out once which level each hit belongs to. */
export function makeSong(part, beats, end) {
  const raw = [...part].sort((a, b) => a.t - b.t);
  let clock = makeClock(beats, end);
  const by = slide(raw, clock);
  if (Math.abs(by) > 0.004) clock = makeClock((beats || []).map((x) => ({ ...x, t: x.t + by })), end);
  const all = raw.map((n, i) => ({ i, t: n.t, p: n.p, v: n.v, c: n.c ?? 1, b: clock.of(n.t), open: n.o && n.p === 'hat' ? 1 : 0, lv: 3 }));
  for (const n of all) n.bar = clock.barAt(n.b);
  // an open hi-hat rings until the next one, a beat at most
  const hats = all.filter((n) => n.p === 'hat');
  hats.forEach((n, i) => n.open && (n.open = Math.max(0.12, Math.min((hats[i + 1] ? hats[i + 1].t : n.t + 9) - n.t - 0.03, clock.at(n.b + 1) - n.t))));
  const song = { all, clock, end: end || (all.length ? all[all.length - 1].t + 2 : 0) };
  rate(song);
  song.fills = findFills(song);
  return song;
}

const SURE = 0.62; // how sure the reader must be of a note for Easy, Medium and Hard to ask you for it

function rate(song) {
  const N = song.all;
  const { bars } = song.clock;
  // how strong a spot in the beat is: on it, halfway, a quarter (or a third), anywhere else
  const spot = (n) => (near(n.b, 1) < 0.09 ? 3 : near(n.b, 0.5) < 0.08 ? 2 : near(n.b, 0.25) < 0.06 || near(n.b, 1 / 3) < 0.05 ? 1 : 0);
  /** Of one drum's hits, keep the strongest that are at least `gap` seconds apart. */
  const thin = (list, gap) => {
    const kept = [];
    const taken = []; // times, in order
    for (const n of [...list].sort((a, b) => spot(b) - spot(a) || b.v - a.v || a.t - b.t)) {
      const i = lower(taken, n.t);
      if ((i < taken.length && taken[i] - n.t < gap - 0.004) || (i && n.t - taken[i - 1] < gap - 0.004)) continue;
      taken.splice(i, 0, n.t);
      kept.push(n);
    }
    return kept;
  };
  for (const p of new Set(N.map((n) => n.p))) {
    const foot = p === 'kick';
    const tick = TIME.test(p);
    const mine = N.filter((n) => n.p === p && n.c >= SURE && (n.v >= 0.4 || tick)); // (a doubtful one is only on Expert)
    const hard = thin(mine, foot ? 0.19 : tick ? 0.17 : 0.12); // one foot, one hand on the hi-hat
    for (const n of hard) n.lv = 2;
    const medium = thin(hard.filter((n) => spot(n) >= (p === 'crash' ? 3 : 2) || (p === 'crash' && n.v > 0.7)), foot ? 0.28 : tick ? 0.27 : 0.2);
    for (const n of medium) n.lv = 1;
  }
  // Easy, bar by bar: a hand on the beat, or a foot, never both
  const by = bars.map(() => []);
  for (const n of N) by[n.bar].push(n);
  by.forEach((bar, k) => {
    const taken = new Set();
    const at = (n) => Math.round(n.b) - bars[k].b;
    const take = (ok) => {
      for (const n of bar) if (n.lv <= 1 && near(n.b, 1) < 0.12 && ok(n) && !taken.has(at(n))) (taken.add(at(n)), (n.lv = 0));
    };
    take((n) => n.p === 'snare');
    take((n) => TOM.test(n.p));
    take((n) => n.p === 'kick' && at(n) % 2 === 0);
    if (taken.size < 2) take((n) => n.p === 'kick');
    if (taken.size < 2) take((n) => TIME.test(n.p));
  });
}

/** Where the drummer plays a fill: a bar with several toms, unless the groove itself is on the toms. */
function findFills(song) {
  const { bars } = song.clock;
  const toms = bars.map(() => []);
  for (const n of song.all) if (TOM.test(n.p) && n.v >= 0.35) toms[n.bar].push(n);
  return toms.flatMap((list, k) => {
    if (list.length < 3) return [];
    const around = [-3, -2, -1, 1, 2, 3].map((d) => (toms[k + d] ? toms[k + d].length : 0)).sort((a, b) => a - b);
    return around[3] >= 3 ? [] : [{ t: list[0].t, bar: k }];
  });
}

/** The part to play: a level, and hands, kick or both. What it leaves out is the drummer's. */
export function setPart(song, level = 0, limbs = 'all') {
  const mine = (n) => n.lv <= level && (limbs === 'all' || (limbs === 'feet') === (n.p === 'kick'));
  const { bars, of, at } = song.clock;
  const notes = song.all.filter(mine);
  notes.forEach((n, i) => (n.k = i));
  const by = bars.map(() => []);
  for (const n of notes) by[n.bar].push(n);
  // where each lane is needed, in half bars of two beats: that's when it lights up
  const use = new Set(notes.filter((n) => n.p !== 'kick').map((n) => `${n.p}|${Math.floor((n.b + 0.02) / 2)}`));
  const fills = song.fills.filter((f) => by[f.bar].some((n) => TOM.test(n.p) || n.p === 'snare'));
  const filled = new Set(fills.map((f) => f.bar));

  // fast runs of the same drum, four or more under 0.13 s apart: one block with a number on it, a half bar at most
  const rolls = [];
  for (const n of notes) n.roll = false;
  for (const p of ['kick', 'snare', 'tom1', 'tom2', 'floor']) {
    let run = [];
    const done = () => {
      if (run.length < 4) return;
      const parts = new Map();
      for (const n of run) {
        n.roll = true;
        const k = run.length > 8 ? Math.floor((n.b + 0.1) / 2) : 0;
        parts.set(k, [...(parts.get(k) || []), n]);
      }
      for (const q of parts.values()) if (q.length >= 3) rolls.push({ p, t0: q[0].t, t1: q[q.length - 1].t, n: q.length, bar: q[0].bar });
    };
    for (const n of notes) {
      if (n.p !== p) continue;
      if (run.length && n.t - run[run.length - 1].t > 0.13) (done(), (run = []));
      run.push(n);
    }
    done();
  }
  rolls.sort((a, b) => a.t0 - b.t0);

  // each bar against the one before: the same groove, a new one, or a fill
  const out = [];
  const from = notes.length ? notes[0].bar : 0;
  const to = notes.length ? notes[notes.length - 1].bar : -1;
  for (let k = from; k <= to; k++) {
    const b = bars[k];
    const g = new Set(by[k].filter((n) => (n.p === 'kick' || n.p === 'snare' || (filled.has(k) && TOM.test(n.p))) && n.v > 0.4 && !n.roll).map((n) => `${n.p}|${Math.round((n.b - b.b) * 4)}`));
    for (const r of rolls) if (r.bar === k) g.add(`roll ${r.p}|${Math.round(of(r.t0) - b.b)}`);
    const prev = out[out.length - 1];
    let hit = 0;
    if (prev) for (const x of g) if (prev.g.has(x)) hit++;
    const alike = prev ? (g.size || prev.g.size ? hit / Math.max(1, g.size, prev.g.size) : 1) : 0;
    const fill = filled.has(k);
    out.push({ b: b.b, n: b.n, k, g, fill, empty: !by[k].length, same: !fill && !!prev && !prev.fill && prev.n === b.n && alike >= 0.6 });
  }
  for (let i = out.length - 1; i >= 0; i--) out[i].left = out[i].same ? 1 + (out[i + 1] && out[i + 1].same ? out[i + 1].left : 0) : 0;

  // how busy each bar is, in hits a second
  const busy = bars.map((b, k) => by[k].length / Math.max(0.2, at(b.b + b.n) - at(b.b)));
  return Object.assign(song, { level, limbs, notes, use, showFills: fills, rolls, bars: out, busy });
}

/** The two bars to practise: where you slipped most, or else the busiest. slips: Map of bar → how many. */
export function toughest(song, slips = null) {
  const { bars, at } = song.clock;
  const any = !!slips && [...slips.values()].some((v) => v > 0);
  let best = 0;
  let top = -1;
  for (let k = 0; k + 1 < bars.length; k++) {
    const s = any ? (slips.get(k) || 0) + (slips.get(k + 1) || 0) + song.busy[k] * 0.001 : song.busy[k] + song.busy[k + 1];
    if (s > top + 1e-9) (top = s), (best = k);
  }
  const a = bars[best];
  const b = bars[Math.min(bars.length - 1, best + 1)];
  return { start: at(a.b), end: at(b.b + b.n), bar: best, slipped: any };
}

/** What counts as the same: a kit without a second tom or a ride still plays the song, and the part itself can mistake them. */
const FAMILY = { hat: ['ride'], ride: ['hat', 'crash'], crash: ['ride'], tom1: ['tom2'], tom2: ['tom1', 'floor'], floor: ['tom2'] };

/** Listens to you play a part. Times are the song's; `window` is in real seconds, so it doesn't widen when it's slowed. */
export class DrumJudge {
  constructor(notes, { window = 0.1 } = {}) {
    this.notes = notes;
    this.T = notes.map((n) => n.t);
    this.window = window;
    this.reset();
  }
  reset() {
    this.result = new Int8Array(this.notes.length); // 0 to come, 1 hit, -1 missed
    this.next = 0; // the first that isn't settled
    this.byFoot = new Set(); // hi-hat notes only the pedal has played so far
    this.hits = this.judged = this.streak = this.bestStreak = this.extra = 0;
    this.off = { hands: [], feet: [] }; // how early or late, in ms, the newest last
  }
  /** Jumped to t: what's ahead can be played again. */
  rewind(t) {
    const i = lower(this.T, t - 0.02);
    for (let k = 0; k < this.notes.length; k++) this.result[k] = k < i ? this.result[k] || 2 : 0; // 2: skipped, never counted
    for (const k of this.byFoot) if (k >= i) this.byFoot.delete(k);
    this.next = i;
    this.streak = 0;
  }
  /** Time has got to t: what's too late to play is missed. Returns the notes just missed. */
  tick(t, speed = 1) {
    const missed = [];
    const late = t - this.window * speed;
    while (this.next < this.notes.length && this.T[this.next] < late) {
      const k = this.next++;
      if (this.result[k]) continue;
      this.result[k] = -1;
      this.judged++;
      this.streak = 0;
      missed.push(this.notes[k]);
    }
    return missed;
  }
  /** Up to t the song's own drummer has it: nothing there is yours to miss. */
  skip(t) {
    while (this.next < this.notes.length && this.T[this.next] < t) {
      if (!this.result[this.next]) this.result[this.next] = 2;
      this.next++;
    }
  }
  /**
   * A drum was hit at t. Returns { note, ms } when it was one of the part's, or null.
   * foot: the hi-hat pedal on its own. It can play a hi-hat note but is never a wrong hit.
   */
  hit(piece, t, speed = 1, { foot = false } = {}) {
    const w = this.window * speed;
    const find = (ok) => {
      let best = -1;
      let bd = w + 1e-6;
      for (let k = lower(this.T, t - w); k < this.notes.length && this.T[k] <= t + w; k++) {
        const d = Math.abs(this.T[k] - t);
        if (!this.result[k] && ok(this.notes[k].p) && d < bd) (bd = d), (best = k);
      }
      return best;
    };
    let k = find((p) => p === piece);
    if (k < 0 && !foot && FAMILY[piece]) k = find((p) => FAMILY[piece].includes(p));
    // the pedal closed just as the stick landed: the note is the stick's, and it isn't counted twice
    if (!foot && (piece === 'hat' || FAMILY[piece]?.includes('hat')))
      for (const f of this.byFoot) {
        const d = Math.abs(this.T[f] - t);
        if (d <= w && (k < 0 || d < Math.abs(this.T[k] - t))) {
          this.byFoot.delete(f);
          return { note: this.notes[f], ms: Math.round(((t - this.T[f]) / speed) * 1000) };
        }
      }
    if (k < 0) {
      if (!foot) this.extra++;
      return null;
    }
    const ms = Math.round(((t - this.T[k]) / speed) * 1000);
    this.result[k] = 1;
    this.hits++;
    this.judged++;
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    if (foot) {
      this.byFoot.add(k);
      return { note: this.notes[k], ms };
    }
    const list = this.off[piece === 'kick' ? 'feet' : 'hands'];
    list.push(ms);
    if (list.length > 24) list.shift();
    return { note: this.notes[k], ms };
  }
  /** Share of the part played. Hits that aren't in it only cost you when there are a lot (hitting everything isn't playing). */
  get accuracy() {
    if (!this.judged) return 0;
    const wild = Math.max(0, this.extra - 4 - this.judged * 0.3);
    return this.hits / (this.judged + wild);
  }
  /** Only the part between a and b: { hit, notes }. */
  between(a, b) {
    let hit = 0;
    let notes = 0;
    for (let k = lower(this.T, a); k < this.T.length && this.T[k] < b; k++) {
      notes++;
      if (this.result[k] === 1) hit++;
    }
    return { hit, notes, acc: notes ? hit / notes : 0 };
  }
}
/** In a word: how your timing is, from the last hits (ms). '' until there's enough to say. */
export function feel(list) {
  if (list.length < 6) return '';
  const m = list.reduce((a, b) => a + b, 0) / list.length;
  const spread = Math.sqrt(list.reduce((a, b) => a + (b - m) ** 2, 0) / list.length);
  if (Math.abs(m) > 22) return m < 0 ? 'a little early' : 'a little late';
  return spread < 18 ? 'locked in' : spread < 32 ? 'on time' : 'uneven';
}

/**
 * Which hand plays what: the leading hand keeps time on the hi-hat or ride, the other plays the snare, and a run goes hand
 * to hand. Two kicks closer than one foot can manage go foot to foot. Sets h: 'R' or 'L' (kicks one foot plays: none).
 */
export function sticking(notes) {
  const hands = notes.filter((n) => n.p !== 'kick');
  const lane = { hat: 0, crash: 1, snare: 2, tom1: 3, tom2: 4, floor: 5, ride: 6 };
  let last = { h: 'L', t: -9 };
  let timeAt = -9; // when the leading hand last kept time
  for (let i = 0; i < hands.length; ) {
    let j = i + 1;
    while (j < hands.length && hands[j].t - hands[i].t < 0.03) j++;
    const g = hands.slice(i, j);
    const next = hands[j];
    const t = g[0].t;
    const run = t - last.t < 0.19;
    if (g.length > 1) {
      // together: the cymbal is the leading hand's, or else the drum further right
      const lead = g.find((n) => TIME.test(n.p)) || g.find((n) => n.p === 'crash') || g.reduce((a, b) => (lane[b.p] > lane[a.p] ? b : a));
      for (const n of g) n.h = n === lead ? 'R' : 'L';
      if (TIME.test(lead.p)) timeAt = t;
      last = { h: 'R', t };
    } else {
      const n = g[0];
      const other = last.h === 'R' ? 'L' : 'R';
      if (run && (t - last.t < 0.13 || !TIME.test(n.p))) n.h = other;
      else if (TIME.test(n.p) || n.p === 'crash') n.h = 'R';
      else if (n.p === 'snare') n.h = t - timeAt < 0.6 || (next && TIME.test(next.p) && next.t - t < 0.6) ? 'L' : 'R';
      else n.h = 'R';
      if (TIME.test(n.p)) timeAt = t;
      last = { h: n.h, t };
    }
    i = j;
  }
  const feet = notes.filter((n) => n.p === 'kick');
  feet.forEach((n, i) => {
    const near = (a, b) => a && b && b.t - a.t < 0.17;
    const run = near(feet[i - 1], n) || near(n, feet[i + 1]);
    n.h = run ? (near(feet[i - 1], n) && feet[i - 1].h === 'R' ? 'L' : 'R') : '';
  });
  return notes;
}

/* ------------------------------------------------------- a real kit -- */

/** Does Stagehand sound your own hit? Not when it came from a kit you said you hear for itself. own: { kit name: true }. */
export function stagehandSounds(from, kit, own = {}) {
  return !(from === 'midi' && own[kit] === true);
}

/** Two kicks close together start a stopped song. last: the kick before, in ms (null: none). Returns { start, last }. */
export function kickStart(last, at, playing) {
  if (playing) return { start: false, last: null };
  const gap = last === null ? Infinity : at - last;
  if (gap >= 80 && gap <= 700) return { start: true, last: null };
  return { start: false, last: at };
}

const median = (list) => {
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** How far off your hits are (ms, late is more than 0), when there are enough and they agree. Else 0. */
export function timingOff(list) {
  if (list.length < 40) return 0;
  const m = median(list);
  if (median(list.map((x) => Math.abs(x - m))) >= 28) return 0;
  return Math.abs(m) > 12 ? Math.round(m) : 0;
}
/** The shift to take off every hit: what was there plus what's still off, never more than 90 ms either way. */
export const lineUp = (shift, off) => Math.max(-90, Math.min(90, (shift || 0) + off));

/**
 * What a hit on the kit answers when Stagehand has a question up, while the song is stopped.
 * 'sound' and 'time': snare is yes, floor tom is no, once it has been up a second (so playing on doesn't answer it).
 * 'pad': the unknown pad again (piece null) is 'step', to the next piece; any known pad then says yes.
 */
export function cardAnswer(kind, { piece = null, at, since = 0, pick = -1, stepped = 0, foot = false, playing = false }) {
  if (playing || foot) return null;
  if (kind === 'pad') {
    if (piece === null) return at - stepped >= 250 ? 'step' : null;
    return pick >= 0 ? 'yes' : null;
  }
  if (at - since < 1000) return null;
  return piece === 'snare' ? 'yes' : piece === 'floor' ? 'no' : null;
}
