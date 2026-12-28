/**
 * Which string a note was played on, from the string's stiffness.
 *
 * A real string isn't perfectly bendy, so its overtones sit a little sharp of
 * exact multiples, and the thicker (or shorter) the string, the sharper they
 * run: overtone k sits at k·f·√(1 + B·k²). The same D is about three times
 * stiffer on the A string's 5th fret than on the open D string, so B tells
 * them apart where the pitch can't. Only for one note at a time. Pure.
 */
import { makeFft } from './guitarear.js';

const SIZE = 16384;
const RATE = 24000; // overtones up to 11 kHz are plenty
const STEPS = 84;
export const LOW = 6e-6;
export const STEP = 1.085; // from 0.000006 to 0.005
export const bAt = (i) => LOW * STEP ** i;
export const stepOf = (b) => Math.log(b / LOW) / Math.log(STEP);

let fft = null;
let re = null;
let im = null;

/** One look at a note: how well its overtones fit each stiffness, added to `curve`. */
function look(x, sr, i0, len, midi, curve) {
  if (!fft) {
    fft = makeFft(SIZE);
    re = new Float64Array(SIZE);
    im = new Float64Array(SIZE);
  }
  const by = Math.max(1, Math.round(sr / RATE));
  const rate = sr / by;
  const n = Math.min(SIZE, Math.floor(len / by));
  re.fill(0);
  im.fill(0);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let j = 0; j < by; j++) v += x[i0 + i * by + j];
    re[i] = (v / by) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n));
  }
  fft(re, im);
  const half = SIZE / 2;
  const hz = rate / SIZE;
  const guess = 440 * 2 ** ((midi - 69) / 12);
  const last = Math.min(half - 2, Math.floor((rate * 0.44) / hz));
  const mag = new Float64Array(last + 2);
  let top = 0;
  for (let i = 0; i <= last; i++) top = Math.max(top, (mag[i] = Math.hypot(re[i], im[i])));
  if (!top) return false;
  // how far each frequency stands out from what's around it; the noise's own little peaks count for nothing
  const w = Math.max(4, Math.round((guess * 0.5) / hz));
  const out = new Float32Array(last + 2);
  const near = [];
  for (let c = w; c <= last; c += w >> 1) {
    near.length = 0;
    for (let i = c - w; i < Math.min(last, c + w); i += 2) near.push(mag[i]);
    near.sort((p, q) => p - q);
    const floor = Math.log(near[near.length >> 1] + top * 1e-4);
    for (let i = c - (w >> 2); i <= Math.min(last, c + (w >> 2) + 1); i++) out[i] = Math.max(0, Math.min(6, Math.log(mag[i] + 1e-12) - floor - 1.8));
  }
  // The stiffness whose overtones all land on peaks. (The pickup also makes exact multiples of its own: those
  // fit no real string's stiffness, so nothing below LOW is asked about.)
  const wide = Math.max(1, Math.round((0.25 * rate) / n / hz));
  const best = new Float64Array(STEPS);
  for (let u = -33; u <= 33; u += 3) {
    const f0 = guess * 2 ** (u / 1200);
    for (let q = 0; q < STEPS; q++) {
      const b = bAt(q);
      let sum = 0;
      for (let k = 1; k <= 24; k++) {
        const at = Math.round((k * f0 * Math.sqrt(1 + b * k * k)) / hz);
        if (at > last - wide) break;
        let v = 0;
        for (let i = at - wide; i <= at + wide; i++) if (out[i] > v) v = out[i];
        sum += v;
      }
      if (sum > best[q]) best[q] = sum;
    }
  }
  for (let q = 0; q < STEPS; q++) curve[q] += best[q];
  return true;
}

/**
 * x: the clean signal; t: when the note was picked (s); to: when it stops or another is picked.
 * Returns the curve of how well each stiffness (bAt(i)) fits, or null when there's too little to go on.
 */
export function stiffCurve(x, sr, t, to, midi) {
  const at = (s) => Math.round(s * sr);
  const end = Math.min(to, x.length / sr);
  if (end - t < 0.075) return null;
  const curve = new Float64Array(STEPS);
  // early, while the high overtones still ring (they go first on a wound string)
  if (!look(x, sr, at(t + 0.005), at(Math.min(0.1, end - t - 0.01)), midi, curve)) return null;
  return Math.max(...curve) > 8 ? curve : null; // fewer overtones than that say nothing
}

// Each open string's stiffness (×0.00001) on the sets people use: an everyday electric set (plain third
// string), an acoustic one, an electric one with a wound third. give: how far your own may be from it (as a
// ratio's logarithm). edge: how much likelier a set is to begin with.
const SETS = {
  guitar: [
    { b: [14, 8.5, 5.6, 10.4, 4.3, 1.45], edge: 1 },
    { b: [14, 9.5, 5.2, 3, 6.5, 1.95], edge: 0 },
    { b: [16, 12.5, 7.2, 4.5, 5.8, 1.75], edge: 0 },
  ],
};
const GIVE = [0.3, 0.22, 0.15, 0.2, 0.15, 0.15];
const NEAR = 3; // a note may sit this many steps off its string's stiffness
const LEAN = 0.004; // and loses this much per step
export const K = { sharp: 0.01, most: 5 };

const up = Math.log(2) / 6 / Math.log(STEP); // steps stiffer per fret: a shorter string is a stiffer one

/** How well a curve fits a string whose stiffness at that fret is at step `at` (1: nothing fits better). */
function fits(curve, top, at) {
  let v = 0;
  for (let i = Math.max(0, Math.ceil(at - NEAR)); i <= Math.min(STEPS - 1, Math.floor(at + NEAR)); i++) v = Math.max(v, curve[i] / top - Math.abs(i - at) * LEAN);
  return v;
}

/**
 * Adds `stiff` to every single note long enough to tell: { midi, on: [per string, 0 the likeliest and up] }.
 * It learns your own strings from the take as it goes: `place(events)` says where the notes would be played so
 * far and how hard that is ({ at: [{ s, f } | null], cost }), and each string is then set to what its notes showed. Returns the strings' stiffness.
 */
export function feelStrings(x, sr, events, open, place, { kind = 'guitar', known = null } = {}) {
  const sets = SETS[kind];
  if (!sets) return null;
  const list = [...events].sort((a, b) => a.t - b.t);
  const got = [];
  list.forEach((e, i) => {
    delete e.stiff;
    if (e.midi === null || e.midi === undefined || e.chord) return;
    // (a pick right on the heels of this one, even a soft one, would muddle it)
    let to = e.t + e.dur;
    for (let j = i + 1; j < list.length && list[j].t < to; j++) if (list[j].keep !== false || list[j].midi !== e.midi) to = Math.min(to, list[j].t);
    const curve = stiffCurve(x, sr, e.t, to, e.midi);
    if (curve) got.push({ e, curve, top: Math.max(...curve) });
  });
  return settle(got, events, open, place, sets, known);
}

/** The second half of feelStrings: from the curves to the strings. known: how they were last time, if you know. */
export function settle(got, events, open, place, sets = SETS.guitar, known = null) {
  if (!got.length) return null;
  const at = new Map(events.map((e, i) => [e, i]));
  const slack = open.map((o, s) => (o - [40, 45, 50, 55, 59, 64][s]) * up); // a slacker string is a stiffer one
  const mark = (mine, say) => {
    for (const { e, curve, top } of got) {
      const v = open.map((o, s) => (e.midi - o < 0 || e.midi - o > 24 ? null : fits(curve, top, mine[s] + (e.midi - o) * up)));
      e.stiff = { midi: e.midi, on: v.map((q) => (q === null ? 0 : Math.round(Math.min(K.most, (1 - q) / K.sharp) * say * 100) / 100)) };
    }
  };
  const starts = sets.map((k) => ({ home: k.b.map((b, s) => stepOf(b * 1e-5) - slack[s]), edge: k.edge }));
  if (known) starts.push({ home: known.map((b, s) => stepOf(b) - slack[s]), edge: 1 });
  let win = null;
  for (const { home, edge } of starts) {
    let mine = home;
    let where = null;
    for (let pass = 0; pass < 3; pass++) {
      mark(mine, pass ? 1 : 0.5);
      where = place(events);
      mine = home.map((h, s) => {
        const on = got.filter(({ e }) => { const p = where.at[at.get(e)]; return p && p.s === s; });
        let best = -Infinity;
        let to = h;
        const far = Math.floor((2 * GIVE[s]) / Math.log(STEP)); // no string is further off than this
        for (let d = -far; d <= far; d++) {
          let v = -0.5 * ((d * Math.log(STEP)) / GIVE[s]) ** 2;
          for (const { e, curve, top } of on) v -= Math.min(K.most, (1 - fits(curve, top, h + d + (e.midi - open[s]) * up)) / K.sharp);
          if (v > best) (best = v), (to = h + d);
        }
        return to;
      });
    }
    // The likeliest strings are the ones on which it's also the likeliest thing to have played: on the wrong
    // ones, a run in one place turns into a crooked walk down the neck.
    mark(mine, 1);
    let cost = place(events).cost - edge;
    mine.forEach((m, s) => (cost += 0.5 * (((m - home[s]) * Math.log(STEP)) / GIVE[s]) ** 2));
    if (!win || cost < win.cost) win = { mine, cost };
  }
  mark(win.mine, 1);
  return win.mine.map((i, s) => bAt(i + slack[s]));
}
