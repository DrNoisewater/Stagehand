/**
 * The guitar ear: a trained listener that hears every note you pick, chords
 * and fast runs too, and says how sure it is of each (vendor/guitar-ear).
 * It only says when notes start; mergeEar() puts that together with the
 * other two listeners:
 *  - Stagehand's own detector (transcribe.js): the pick to the millisecond,
 *    how the pitch moved (bends, vibrato), hammer-ons;
 *  - Basic Pitch (basicpitch.js): how long each note rang.
 *
 * Every note keeps `c`, how sure the ear was (0–1): SURE and up is charted,
 * under it it's charted and marked to check, and under SHOW it's kept out of
 * the chart but not thrown away (`soft`), so the edit screen can bring it in.
 */
import { resample, frameAt, timeAt } from './basicpitch.js';

const SR = 16000;
const HOP = 160; // 10 ms
const N = 2048;
const BINS = N / 2 + 1;
const PIECE = 900; // frames read at a time (9 s)…
const SIDE = 100; // …with a second of company either side
const LOW = 21;
const NOTES = 88;
const LATE = 0.012; // it answers this much ahead of the pick (measured on GuitarSet)

export const SURE = 0.7;
export const SHOW = 0.2;
const FAINT = 0.05;

const HANN = Float64Array.from({ length: N }, (_, k) => 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / N));

/** An in-place FFT of `size` points (a power of two). */
export function makeFft(size) {
  const cos = Float64Array.from({ length: size / 2 }, (_, k) => Math.cos((2 * Math.PI * k) / size));
  const sin = Float64Array.from({ length: size / 2 }, (_, k) => Math.sin((2 * Math.PI * k) / size));
  return (re, im) => {
    for (let i = 1, j = 0; i < size; i++) {
      let bit = size >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        let r = re[i];
        re[i] = re[j];
        re[j] = r;
        r = im[i];
        im[i] = im[j];
        im[j] = r;
      }
    }
    for (let len = 2; len <= size; len <<= 1) {
      const half = len >> 1;
      const turn = size / len;
      for (let i = 0; i < size; i += len) {
        for (let k = 0; k < half; k++) {
          const wr = cos[k * turn];
          const wi = -sin[k * turn];
          const a = i + k;
          const b = a + half;
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  };
}
const fft = makeFft(N);

/** The power spectrum of frames [from, to), one every 10 ms, centred, ends mirrored. Two frames per FFT. */
export function powerFrames(x, from, to) {
  const out = new Float32Array((to - from) * BINS);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const last = x.length - 1;
  const at = (i) => {
    if (i < 0) i = -i;
    if (i > last) i = 2 * last - i;
    return i < 0 || i > last ? 0 : x[i];
  };
  for (let f = from; f < to; f += 2) {
    const a = f * HOP - N / 2;
    for (let i = 0; i < N; i++) {
      re[i] = at(a + i) * HANN[i];
      im[i] = at(a + HOP + i) * HANN[i];
    }
    fft(re, im);
    const o = (f - from) * BINS;
    for (let k = 0; k < BINS; k++) {
      const m = (N - k) & (N - 1);
      const ar = (re[k] + re[m]) / 2;
      const ai = (im[k] - im[m]) / 2;
      const br = (im[k] + im[m]) / 2;
      const bi = (re[m] - re[k]) / 2;
      out[o + k] = ar * ar + ai * ai;
      if (f + 1 < to) out[o + BINS + k] = br * br + bi * bi;
    }
  }
  return out;
}

/** Where each note starts: the peaks of the ear's answer. on: frames × 88. → [{ t, midi, c }] in time order. */
export function peaksOf(on, T, least = FAINT) {
  const out = [];
  for (let n = 0; n < NOTES; n++) {
    const v = (i) => on[i * NOTES + n];
    for (let i = 2; i < T - 2; i++) {
      const b = v(i);
      if (b <= least) continue;
      const a = v(i - 1);
      const c = v(i + 1);
      if (b < a || a < v(i - 2) || b < c || c < v(i + 2)) continue;
      const base = Math.min(a, c);
      const shift = b > base ? Math.max(-0.5, Math.min(0.5, (c - a) / (b - base) / 2)) : 0;
      out.push({ t: ((i + shift) * HOP) / SR + LATE, midi: n + LOW, c: Math.round(b * 1000) / 1000 });
      i += 2;
    }
  }
  return out.sort((p, q) => p.t - q.t || p.midi - q.midi);
}

/**
 * Listens to the whole recording. onPart(done 0–1) after each piece.
 * bass: it knows guitars, so a bass is played to it an octave up (twice as fast).
 */
export async function earNotes(session, ort, x, sr, { bass = false, onPart = null } = {}) {
  const fast = bass ? 2 : 1;
  const y = resample(x, sr * fast, SR);
  const T = 1 + Math.floor(y.length / HOP);
  const on = new Float32Array(T * NOTES);
  for (let a = 0; a < T; a += PIECE) {
    const lo = Math.max(0, a - SIDE);
    const hi = Math.min(T, a + PIECE + SIDE);
    const r = await session.run({ power: new ort.Tensor('float32', powerFrames(y, lo, hi), [1, hi - lo, BINS]) });
    const end = Math.min(T, a + PIECE);
    on.set(r.onset.data.subarray((a - lo) * NOTES, (end - lo) * NOTES), a * NOTES);
    if (onPart) onPart(end / T);
  }
  const notes = peaksOf(on, T);
  return bass ? notes.map((n) => ({ ...n, t: Math.max(0, n.t - LATE) * fast, midi: n.midi - 12 })) : notes;
}

/**
 * How long a note rang: until Basic Pitch stops hearing it, or it's picked again. Vibrato and bends carry it
 * into the next notes up, so it's followed there, unless a note of its own starts there (starts(midi, a, b)).
 */
function rang(heard, midi, t, next, starts) {
  const b = midi - LOW;
  const end = Math.min(heard.length, frameAt(next));
  const from = Math.round(frameAt(t + 0.02));
  let at = b;
  let i = from;
  let quiet = 0;
  while (i < end) {
    const f = heard[i];
    let to = at;
    for (const k of [at - 1, at + 1]) if (k >= b - 1 && k <= b + 3 && f[k] > f[to] && f[k] >= 0.4) to = k;
    if (to !== at) {
      const s = timeAt(i);
      if (to !== b && starts(to + LOW, Math.max(t + 0.03, s - 0.08), s + 0.08)) break;
      at = to;
    }
    // (once it rings it's followed down further: a held note fades)
    quiet = f[at] < (i - from < 12 ? 0.4 : 0.25) ? quiet + 1 : 0;
    if (quiet > (i - from < 12 ? 9 : 4)) break;
    i++;
  }
  return Math.max(0.05, Math.min(next, timeAt(i - quiet)) - t);
}

/** Notes picked together: a strum's strings follow each other closely and never repeat one. */
export function strums(notes) {
  const out = [];
  for (const n of notes) {
    const g = out[out.length - 1];
    if (g && n.t - g[g.length - 1].t < 0.034 && n.t - g[0].t < 0.12 && !g.some((q) => q.midi === n.midi)) g.push(n);
    else out.push([n]);
  }
  return out;
}

/** What a moving pitch was: { vibrato } or { bend: semitones }, or null when it can't be told. moves: [[dt, semitones]]. */
export function moveKind(moves) {
  if (!moves || moves.length < 6) return null;
  const v = moves.map((m) => m[1]);
  const top = Math.max(...v);
  const low = Math.min(...v);
  const mid = (top + low) / 2;
  let turns = 0;
  let side = 0;
  for (const x of v) {
    const s = x > mid + (top - low) * 0.15 ? 1 : x < mid - (top - low) * 0.15 ? -1 : 0;
    if (s && side && s !== side) turns++;
    if (s) side = s;
  }
  if (turns >= 4 && top - low < 1.6) return { vibrato: true };
  const start = Math.min(...v.slice(0, 2));
  if (turns <= 3 && top - start >= 0.7 && top <= 3.2 && low > -0.6) return { bend: Math.round(top * 2) / 2 };
  return null;
}

/**
 * Puts the three listeners together. mono: transcribe()'s result; heard: Basic
 * Pitch's frames (frames × 88) or null; ear: earNotes(). Returns the same kind
 * of events as transcribe(), chords as { chord: [{ midi, amp, c }] }.
 */
export function mergeEar(mono, heard, ear, { lowest = 28, highest = 100 } = {}) {
  const inRange = ear.filter((n) => n.midi >= lowest && n.midi <= highest);
  const nextOf = new Map(); // when each note is picked again
  const later = new Map();
  for (let i = inRange.length - 1; i >= 0; i--) {
    const n = inRange[i];
    nextOf.set(n, later.get(n.midi) ?? Infinity);
    if (n.c >= SHOW) later.set(n.midi, n.t);
  }
  const starts = (midi, a, b) => inRange.some((n) => n.midi === midi && n.c >= SHOW && n.t > a && n.t < b);
  const picks = mono.events.filter((e) => e.midi !== null || e.peakDb > mono.gateDb);
  let pi = 0;
  const near = (t) => {
    while (pi < picks.length && picks[pi].t < t - 0.05) pi++;
    let best = null;
    for (let k = pi; k < picks.length && picks[k].t < t + 0.05; k++) if (!best || Math.abs(picks[k].t - t) < Math.abs(best.t - t)) best = picks[k];
    return best;
  };
  const r4 = (v) => Math.round(v * 10000) / 10000;
  const events = [];
  const soft = [];
  let used = null;
  for (const g of strums(inRange.filter((n) => n.c >= SHOW))) {
    const first = g[0].t;
    let pick = near(first);
    if (pick === used) pick = null; // (one pick, one event)
    if (pick) used = pick;
    const t = pick && Math.abs(pick.t - first) < 0.035 ? pick.t : first;
    const length = (n) => (heard ? rang(heard, n.midi, n.t, nextOf.get(n), starts) : pick ? pick.dur : 0.3);
    const dur = Math.max(...g.map(length));
    const c = Math.min(...g.map((n) => n.c));
    const ev = { t: r4(t), dur: r4(dur), midi: Math.min(...g.map((n) => n.midi)), cents: 0, peakDb: pick ? pick.peakDb : null, attack: 'pick', keep: true, c };
    if (g.length > 1) ev.chord = g.map((n) => ({ midi: n.midi, amp: Math.round(n.c * 100) / 100, c: n.c })).sort((a, b) => a.midi - b.midi);
    const unsure = {};
    if (c < SURE) unsure.pitch = g.length > 1 ? 'One of these was heard faintly' : 'Heard faintly';
    if (g.length === 1 && pick && pick.midi === ev.midi) {
      ev.cents = pick.cents;
      if (pick.ring) ev.ring = pick.ring;
      if (pick.attack === 'legato') ev.attack = 'legato';
      if (pick.bend) {
        ev.bend = pick.bend;
        const kind = moveKind(pick.bend);
        if (kind) ev.tech = kind;
        unsure.technique = 'The pitch moves: a bend, slide or vibrato';
      }
    }
    if (Object.keys(unsure).length) ev.unsure = unsure;
    // halfway through a bend, the note it's on its way to isn't a pick of its own
    const over = !ev.chord && events.length ? events[events.length - 1] : null;
    if (over && over.bend && c < 0.9 && !(pick && pick.t > over.t + 0.03) && over.bend.some(([dt, d]) => Math.abs(over.t + dt - t) < 0.04 && Math.abs(over.midi + d - ev.midi) < 0.6)) {
      soft.push({ ...ev, keep: false, soft: true });
      continue;
    }
    events.push(ev);
  }
  // too faint to chart, kept for the edit screen's "more notes": with the pick they came with, else on their own
  const lone = [];
  let k = 0;
  for (const n of inRange) {
    if (n.c >= SHOW) continue;
    while (k < events.length - 1 && Math.abs(events[k + 1].t - n.t) <= Math.abs(events[k].t - n.t)) k++;
    const e = events[k];
    if (!e || Math.abs(e.t - n.t) > 0.05) lone.push(n);
    else if (e.midi !== n.midi && !(e.chord || []).some((q) => q.midi === n.midi)) (e.quiet = e.quiet || []).push({ midi: n.midi, c: n.c });
  }
  for (const g of strums(lone)) {
    const ev = { t: r4(g[0].t), dur: r4(Math.max(...g.map((n) => (heard ? rang(heard, n.midi, n.t, nextOf.get(n), starts) : 0.2)))), midi: Math.min(...g.map((n) => n.midi)), cents: 0, peakDb: null, attack: 'pick', keep: false, soft: true, c: Math.max(...g.map((n) => n.c)), unsure: { pitch: 'Heard very faintly' } };
    if (g.length > 1) ev.chord = g.map((n) => ({ midi: n.midi, amp: n.c, c: n.c })).sort((a, b) => a.midi - b.midi);
    soft.push(ev);
  }
  // a pick with a clear pitch the ear didn't take for a note: right one time in three, so it's kept back too
  for (const e of mono.events) {
    if (!e.keep || e.midi === null || e.midi < lowest || e.midi > highest) continue;
    if ([...events, ...soft].some((q) => Math.abs(q.t - e.t) < 0.06)) continue;
    soft.push({ ...e, keep: false, soft: true, c: !e.unsure && e.dur > 0.12 ? 0.18 : 0.08, unsure: { pitch: 'Heard very faintly' } });
  }
  return { ...mono, events: [...events, ...soft].sort((a, b) => a.t - b.t || a.midi - b.midi) };
}
