/**
 * Held notes stay one note. A long note with vibrato, a bend, or a hole in the
 * recording can sound to the listeners as if it was picked again.
 *
 *  - mendGaps(): when the guitar cable falls behind the speakers, the sound
 *    engine puts a few milliseconds of silence in the recording. In a ringing
 *    note that's an end and a new start: the silence is taken out again.
 *  - joinHeld(): the same note again, or one a bend is on its way to, is only a
 *    note of its own when the sound says the string was picked: the trained ear
 *    was sure, or it got louder. What's joined isn't thrown away: it waits with
 *    the faint ones, for the edit screen's "more notes".
 */
import { detectPitch } from './pitch.js';

const HOLE = 0.0007; // seconds: a run of exact silence longer than this is no sound a guitar makes…
const LONGEST = 0.09; // …and longer than this it's a real stop
const SETTLE = 3; // samples the engine takes to find the wave again after one
export const SURELY = 0.6; // the ear this sure of a repeat is nearly always right (943 marked repeats)
const LIFT = 4; // dB louder after than before: picked again
const REACH = 3.3; // semitones: as far as a bend goes

const rms = (x, a, b) => {
  let e = 0;
  const i0 = Math.max(0, a);
  const i1 = Math.min(x.length, b);
  for (let i = i0; i < i1; i++) e += x[i] * x[i];
  return Math.sqrt(e / Math.max(1, i1 - i0));
};

/**
 * The recording with the holes taken out: the engine loses nothing in one, the note goes on right after it.
 * { x (the same array when there are none), seams: where they were (seconds in x), back(seconds in x) →
 * seconds in the recording }.
 */
export function mendGaps(x, sr) {
  const least = Math.round(HOLE * sr);
  const most = Math.round(LONGEST * sr);
  const near = Math.round(0.01 * sr);
  const cuts = []; // [from, to]
  for (let i = 1; i < x.length; i++) {
    if (x[i] !== 0) continue;
    const a = i;
    while (i < x.length && x[i] === 0) i++;
    if (i - a < least || i - a > most || i >= x.length) continue;
    // sound both sides, or it's only quiet
    const before = rms(x, a - near, a);
    if (before < 0.0015 || rms(x, i, i + near) < before * 0.1) continue;
    cuts.push([a, i + SETTLE]);
  }
  if (!cuts.length) return { x, seams: [], back: (t) => t };
  const y = new Float32Array(x.length - cuts.reduce((n, [a, b]) => n + b - a, 0));
  const joins = []; // [where in y, samples left out up to there]
  let from = 0;
  let at = 0;
  let out = 0;
  for (const [a, b] of [...cuts, [x.length, x.length]]) {
    y.set(x.subarray(from, a), at);
    at += a - from;
    from = b;
    out += b - a;
    if (b > a) joins.push([at, out]);
  }
  // the two ends seldom meet exactly: the step is spread over a millisecond, so there's no click
  const ease = Math.round(0.001 * sr);
  for (const [j] of joins) {
    if (j < 2 || j + ease >= y.length) continue;
    const step = 2 * y[j - 1] - y[j - 2] - y[j];
    for (let k = 0; k < ease; k++) y[j + k] += step * (1 - (k + 1) / ease);
  }
  const back = (t) => {
    let add = 0;
    for (const [j, n] of joins) {
      if (j > t * sr) break;
      add = n;
    }
    return t + add / sr;
  };
  return { x: y, seams: joins.map(([j]) => j / sr), back };
}

/** How much louder it is just after t than just before (dB). */
export function lift(x, sr, t) {
  const at = (from, to) => 20 * Math.log10(rms(x, Math.round((t + from) * sr), Math.round((t + to) * sr)) + 1e-6);
  return at(0.03, 0.075) - at(-0.065, -0.02);
}

/** Did the pitch travel from one note to the other, as a bend does? A hammer-on or a new note jumps. */
export function glides(x, sr, t, from, to) {
  const lo = Math.min(from, to);
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);
  const W = Math.min(4096, Math.max(1024, 2 ** Math.ceil(Math.log2((4.4 * sr) / hz(lo)))));
  let between = 0;
  for (let d = -0.12; d <= 0.1; d += 0.01) {
    const a = Math.round((t + d) * sr) - (W >> 1);
    if (a < 0 || a + W > x.length) continue;
    const p = detectPitch(x.subarray(a, a + W), sr, { minHz: hz(lo - 3), maxHz: hz(Math.max(from, to) + 4), threshold: 0.15 });
    if (!p) continue;
    const m = 69 + 12 * Math.log2(p.hz / 440);
    if (m > lo + 0.25 && m < Math.max(from, to) - 0.25) between++;
  }
  return between >= 4;
}

const pitches = (e) => (e.chord ? e.chord.map((c) => c.midi) : [e.midi]);

/** events: what was heard, in time order; seams: mendGaps(). Returns them with every held note in one piece. */
export function joinHeld(x, sr, events, seams = []) {
  const out = events.map((e) => ({ ...e }));
  let held = null;
  let joined = 0;
  for (const e of out) {
    if (!e.keep || e.midi === null) continue;
    const p = held;
    held = e;
    if (!p || e.t - p.t < 0.04) continue;
    // (the older listeners don't say how sure; and right on a mended hole nobody can be)
    const sure = seams.some((q) => Math.abs(q - e.t) < 0.05) ? 0 : e.c ?? 0.5;
    const was = pitches(p);
    const now = pitches(e);
    const same = now.every((m) => was.includes(m));
    const step = !same && now.length === 1 && was.length === 1 ? e.midi - p.midi : 0;
    if (sure >= SURELY || (!same && (!step || Math.abs(step) > REACH))) continue;
    if (lift(x, sr, e.t) > LIFT) continue;
    if (step && !glides(x, sr, e.t, p.midi, e.midi)) continue;
    p.dur = Math.round(Math.max(p.dur, e.t + e.dur - p.t) * 10000) / 10000;
    if (step > 0 && !p.tech) p.tech = { bend: step };
    e.keep = false;
    e.soft = true;
    e.c = Math.min(e.c ?? 0.15, 0.15);
    e.unsure = { pitch: 'The same note, still ringing' };
    held = p;
    joined++;
  }
  return { events: out, joined };
}
