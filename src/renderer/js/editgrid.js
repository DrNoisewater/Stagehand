/**
 * The edit screen's sense of time: the grid notes snap to, tightening your
 * timing onto it, and finding the beat of something played to no click at
 * all. Pure; charteditor.js draws it.
 *
 * beats: [{ t, m }] as in every chart (m > 0 starts a bar).
 */

/** What notes can snap to: parts of a beat (a crotchet is one beat). */
export const SNAPS = [
  { id: 'off', label: 'Off', say: 'Free: notes go exactly where you put them', per: 0 },
  { id: '4', label: '1/4', say: 'Beats', per: 1 },
  { id: '8', label: '1/8', say: 'Eighths', per: 2 },
  { id: '8t', label: '1/8 T', say: 'Eighth triplets', per: 3 },
  { id: '16', label: '1/16', say: 'Sixteenths', per: 4 },
  { id: '16t', label: '1/16 T', say: 'Sixteenth triplets', per: 6 },
  { id: '32', label: '1/32', say: 'Thirty-seconds', per: 8 },
];
export const perBeat = (id) => (SNAPS.find((s) => s.id === id) || SNAPS[0]).per;

/** Which beat t falls in: [index, how far through it 0–1, its length]. Carries on past either end. */
function beatAt(beats, t) {
  const n = beats.length;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (beats[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  const len = lo + 1 < n ? beats[lo + 1].t - beats[lo].t : beats[n - 1].t - beats[n - 2].t;
  return [lo, (t - beats[lo].t) / len, len];
}

/** The grid line nearest t. */
export function snapTime(t, beats, per) {
  if (!per || !beats || beats.length < 2) return t;
  const [i, u, len] = beatAt(beats, t);
  return beats[i].t + (Math.round(u * per) / per) * len;
}

/** One grid step at t, in seconds (0 with no grid). */
export function stepAt(t, beats, per) {
  if (!per || !beats || beats.length < 2) return 0;
  return beatAt(beats, t)[2] / per;
}

/** The grid lines between a and b: [{ t, k }], k 0 a bar, 1 a beat, 2 a part of a beat. */
export function gridLines(beats, per, a, b) {
  const out = [];
  if (!beats || !beats.length) return out;
  for (let i = 0; i < beats.length; i++) {
    const t = beats[i].t;
    const len = i + 1 < beats.length ? beats[i + 1].t - t : 0;
    if (t > b) break;
    if (t >= a) out.push({ t, k: beats[i].m > 0 ? 0 : 1, m: beats[i].m });
    for (let j = 1; len && j < per; j++) {
      const x = t + (len * j) / per;
      if (x >= a && x <= b) out.push({ t: x, k: 2 });
    }
  }
  return out;
}

/** Notes pulled towards the grid. how: 0 leaves them, 1 puts them right on it. A note never passes the next one. */
export function tighten(times, beats, per, how = 1) {
  if (!per || !beats || beats.length < 2) return times.slice();
  const out = times.map((t) => Math.max(0, t + (snapTime(t, beats, per) - t) * how));
  for (let i = 1; i < out.length; i++) if (times[i] > times[i - 1] && out[i] <= out[i - 1] + 0.001) out[i] = Math.max(times[i], out[i - 1] + 0.001);
  return out;
}

/** Beats at a steady tempo from `first` (the 1 of a bar), across [0, seconds]. */
export function steadyBeats(first, bpm, seconds, inBar = 4) {
  const spb = 60 / bpm;
  const out = [];
  let bar = 0;
  for (let j = Math.ceil(-first / spb - 1e-9); first + j * spb < seconds; j++) {
    const down = ((j % inBar) + inBar) % inBar === 0;
    out.push({ t: Math.round((first + j * spb) * 1000) / 1000, m: down ? ++bar : -1 });
  }
  return out;
}

/**
 * The beat of something played freely. picks: [{ t, w }] (w: how much it counts). Tries every
 * tempo from 60 to 190 and keeps the one the picks sit on best; between a tempo and its double
 * or half, the one people would tap. Returns { bpm, first, fit 0–1 } or null when there's too little.
 */
export function findBeat(picks) {
  const p = picks.filter((x) => Number.isFinite(x.t)).sort((a, b) => a.t - b.t);
  if (p.length < 6 || p[p.length - 1].t - p[0].t < 2) return null;
  const W = p.reduce((s, x) => s + (x.w || 1), 0);
  // how well picks sit on a grid of `step` seconds, and where that grid starts
  const fitOf = (step) => {
    let re = 0;
    let im = 0;
    for (const x of p) {
      const a = (2 * Math.PI * x.t) / step;
      re += (x.w || 1) * Math.cos(a);
      im += (x.w || 1) * Math.sin(a);
    }
    return { fit: Math.hypot(re, im) / W, at: (Math.atan2(im, re) / (2 * Math.PI)) * step };
  };
  let best = null;
  for (let bpm = 60; bpm <= 190; bpm += 0.25) {
    const beat = 60 / bpm;
    const b = fitOf(beat);
    const h = fitOf(beat / 2);
    const q = fitOf(beat / 4);
    // picks on the beat count most, then halves, then quarters; people tap near 110
    const taste = Math.exp(-0.5 * (Math.log2(bpm / 110) / 0.75) ** 2);
    const score = (b.fit * 0.5 + h.fit * 0.8 + q.fit * 0.7) * (0.75 + 0.25 * taste);
    if (!best || score > best.score) best = { score, bpm, fit: Math.max(b.fit, h.fit, q.fit), b, h, q };
  }
  // settle the tempo finely, on the finest grid that fits well
  const div = best.q.fit > 0.45 ? 4 : best.h.fit > 0.45 ? 2 : 1;
  let fine = { fit: -1 };
  for (let d = -0.5; d <= 0.5; d += 0.01) {
    const f = fitOf(60 / (best.bpm + d) / div);
    if (f.fit > fine.fit) fine = { ...f, bpm: best.bpm + d };
  }
  const near = Math.round(fine.bpm);
  const whole = fitOf(60 / near / div);
  const bpm = Math.abs(near - fine.bpm) < 0.35 && whole.fit > fine.fit - 0.03 ? near : Math.round(fine.bpm * 10) / 10;
  const grid = (bpm === near ? whole : fine).at;
  const beat = 60 / bpm;
  // the 1: the grid line most picks land on, the first pick when it's close
  let first = null;
  for (let j = 0; j < div; j++) {
    const at = grid + (j * beat) / div;
    let sum = 0;
    for (const x of p) if (Math.abs(((x.t - at) / beat) - Math.round((x.t - at) / beat)) < 0.12) sum += x.w || 1;
    const lead = Math.abs(((p[0].t - at) / beat) - Math.round((p[0].t - at) / beat)) < 0.12 ? W * 0.12 : 0;
    if (!first || sum + lead > first.sum) first = { sum: sum + lead, at };
  }
  const one = first.at + Math.round((p[0].t - first.at) / beat) * beat;
  return { bpm, first: Math.round(one * 1000) / 1000, fit: Math.round(Math.max(fine.fit, whole.fit) * 100) / 100 };
}
