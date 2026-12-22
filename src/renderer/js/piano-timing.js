// 4.61: when things sound, for the Pianist part.
// A chart's notes are put on the recording by ear, one by one; its beats often aren't. They sit a little early or
// late, drift, run at one steady speed under a band that doesn't, or count at half or double the real speed. A
// piano that plays its rolls by the beats and its chords by the notes keeps two clocks, and sounds late.
// And a singer sings behind the beat: a pianist plays that word on the beat it belongs to.
// - trueBeats moves the chart's beats to where the band really plays them.
// - setClock works out how the band divides each beat (straight, swung) and when every sixteenth sounds.
// - lockTune finds the sixteenth each sung note belongs to, and plays it there.
import { TPB } from './piano-arrange.js';

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN;
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Where in the beat a band plays, and how often it's each of those: straight, swung eighths (or triplets), swung sixteenths. */
const FEELS = {
  straight: { at: [0, 0.25, 0.5, 0.75], w: [1, 0.35, 0.75, 0.4] },
  swing: { at: [0, 1 / 3, 2 / 3, 5 / 6], w: [1, 0.35, 0.8, 0] },
  swing16: { at: [0, 1 / 3, 0.5, 5 / 6], w: [1, 0.22, 0.75, 0.3] },
};
const NAMES = Object.keys(FEELS);

/** Strikes heard as one (a strum's strings, the bass with the guitar) as one time: { t, w }. */
function strikes(events) {
  const out = [];
  let last = -1;
  for (const t of events.map((e) => e.t).filter(Number.isFinite).sort((a, b) => a - b)) {
    if (last >= 0 && t - last < 0.028) {
      const s = out[out.length - 1];
      s.w = Math.min(2, s.w + 0.3);
      if (t - s.t0 < 0.02) s.sum += t, s.n++; // (a slow strum counts from its first strings)
    } else out.push({ t0: t, sum: t, n: 1, w: 1 });
    last = t;
  }
  return out.map((s) => ({ t: s.sum / s.n, w: s.w }));
}

/** Beats left out of the middle of a chart put back, where the gap is a whole number of beats. */
function fillGaps(B) {
  const out = [];
  B.forEach((b, i) => {
    out.push(b);
    const next = B[i + 1];
    if (!next) return;
    const near = [];
    for (let j = Math.max(0, i - 6); j < Math.min(B.length - 1, i + 7); j++) if (j !== i) near.push(B[j + 1].t - B[j].t);
    const beat = median(near);
    const x = (next.t - b.t) / beat;
    const n = Math.round(x);
    if (n < 2 || n > 16 || Math.abs(x - n) > 0.08 * Math.sqrt(n)) return;
    for (let j = 1; j < n; j++) out.push({ t: b.t + ((next.t - b.t) * j) / n, m: -1 });
  });
  return out;
}

/** A slow chart whose band (or singer) plays faster than sixteenths is counted at half speed: every beat becomes two, every bar two. */
function countTwice(B, hits, words) {
  const beat = median(B.slice(1).map((b, i) => b.t - B[i].t));
  if (!(beat >= 0.72)) return B;
  let quick = beat > 1.15;
  for (const [list, share] of [[hits.map((h) => h.t), 0.04], [words, 0.08]]) {
    let n = 0;
    let all = 0;
    for (let i = 1; i < list.length; i++) {
      const gap = (list[i] - list[i - 1]) / beat;
      if (gap > 2 || gap < 0.05) continue;
      all++;
      if (gap > 0.09 && gap < 0.155) n++;
    }
    if (n >= 8 && n > all * share) quick = true;
  }
  if (!quick) return B;
  const out = [];
  let from = B.findIndex((b) => b.m >= 0);
  if (from < 0) from = 0;
  let bar = 0;
  B.forEach((b, i) => {
    if (i > from && b.m >= 0) from = i;
    let size = 1;
    while (B[from + size] && !(B[from + size].m >= 0)) size++;
    for (let h = 0; h < 2; h++) {
      if (h && !B[i + 1]) break;
      const n = i < from ? -1 : (i - from) * 2 + h; // which half beat of the old bar
      const starts = n >= 0 && (n === 0 || (size > 1 && n === size));
      out.push({ t: h ? (b.t + B[i + 1].t) / 2 : b.t, m: starts ? bar++ : -1 });
    }
  });
  return out;
}

/**
 * How far the band plays from the chart's beats, beat by beat, and how it divides them. Read all at once, so one
 * odd note doesn't move anything: the offset may only creep from beat to beat, and the feel seldom changes.
 * @returns {{ off: Float64Array (seconds), feel: string[] }}
 */
function follow(T, hits) {
  const n = T.length;
  const beat = median(T.slice(1).map((t, i) => t - T[i]));
  const STEP = 0.005;
  const R = Math.round(Math.min(0.12, beat * 0.24) / STEP);
  const O = 2 * R + 1;
  const F = NAMES.length;
  const S = O * F;
  // each beat's strikes: from half a sixteenth before it to the same before the next
  const mine = Array.from({ length: n }, () => []);
  let b = 0;
  for (const h of hits) {
    while (b + 1 < n && T[b + 1] <= h.t) b++;
    if (h.t < T[0] - beat || h.t > T[n - 1] + beat) continue;
    mine[b].push(h);
  }
  const sigma = 0.012;
  let best = new Float64Array(S);
  for (let f = 0; f < F; f++) for (let o = 0; o < O; o++) best[f * O + o] = -0.02 * Math.abs(o - R) - (f ? 1 : 0);
  const from = Array.from({ length: n }, () => new Int16Array(S));
  const WALK = 5; // at most 25 ms from one beat to the next
  for (let i = 0; i < n; i++) {
    const len = i + 1 < n ? T[i + 1] - T[i] : beat;
    let top = 0;
    for (let s = 1; s < S; s++) if (best[s] > best[top]) top = s;
    const next = new Float64Array(S);
    for (let f = 0; f < F; f++) {
      const { at, w } = FEELS[NAMES[f]];
      for (let o = 0; o < O; o++) {
        const s = f * O + o;
        let v = -Infinity;
        let arg = s;
        for (let d = -WALK; d <= WALK; d++) {
          if (o + d < 0 || o + d >= O) continue;
          const x = best[s + d] - 0.35 * Math.abs(d);
          if (x > v) (v = x), (arg = s + d);
        }
        if (best[top] - 12 - 0.35 * Math.abs((top % O) - o) > v) (v = best[top] - 12 - 0.35 * Math.abs((top % O) - o)), (arg = top); // another feel
        from[i][s] = arg;
        for (const h of mine[i]) {
          const t = h.t - (o - R) * STEP - T[i];
          let p = 0.02;
          for (let j = 0; j <= 4; j++) {
            const e = (t - (j < 4 ? at[j] : 1) * len) / sigma;
            if (e < 4 && e > -4) p += (j < 4 ? w[j] : 1) * Math.exp(-0.5 * e * e);
          }
          v += h.w * Math.log(p);
        }
        next[s] = v - 0.012 * Math.abs(o - R); // no reason to be off, no offset
      }
    }
    best = next;
  }
  let s = 0;
  for (let x = 1; x < S; x++) if (best[x] > best[s]) s = x;
  const off = new Float64Array(n);
  const feel = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    off[i] = ((s % O) - R) * STEP;
    feel[i] = NAMES[Math.floor(s / O)];
    s = from[i][s];
  }
  // finer than those steps: the middle of what's left over around each beat
  const left = [];
  for (let i = 0; i < n; i++) {
    const len = i + 1 < n ? T[i + 1] - T[i] : beat;
    const next = i + 1 < n ? off[i + 1] : off[i];
    for (const h of mine[i]) {
      const u = (h.t - off[i] - T[i]) / (len + next - off[i]);
      let e = Infinity;
      for (const p of [...FEELS[feel[i]].at, 1]) if (Math.abs(u - p) * len < Math.abs(e)) e = (u - p) * len;
      if (Math.abs(e) < 0.028) left.push({ x: i + u, e });
    }
  }
  const fine = new Float64Array(n).fill(NaN);
  let a = 0;
  for (let i = 0; i < n; i++) {
    while (a < left.length && left[a].x < i - 4) a++;
    const near = [];
    for (let j = a; j < left.length && left[j].x <= i + 4; j++) {
      near.push(left[j].e);
      if (Math.abs(left[j].x - i) < 1.6) near.push(left[j].e, left[j].e); // the nearest count most
    }
    if (near.length >= 3) fine[i] = off[i] + median(near);
  }
  // where nobody plays, straight across from the last beat the band was heard on to the next
  let last = -1;
  for (let i = 0; i <= n; i++) {
    if (i < n && !Number.isFinite(fine[i])) continue;
    for (let j = last + 1; j < i; j++) {
      if (last < 0 && i === n) fine[j] = 0;
      else if (last < 0) fine[j] = fine[i];
      else if (i === n) fine[j] = fine[last];
      else fine[j] = fine[last] + ((fine[i] - fine[last]) * (j - last)) / (i - last);
    }
    last = i;
  }
  const out = Float64Array.from(fine, (x, i) => (fine[Math.max(0, i - 1)] + 2 * x + fine[Math.min(n - 1, i + 1)]) / 4);
  return { off: out, feel };
}

/** The bass reader (piano-bass.js) is sure of a new note about 25 ms after it's plucked. Measured on made-up bass lines of four kinds. */
const HEARD_LATE = 0.025;
export const heardBass = (events) => (events || []).map((e) => ({ ...e, t: Math.max(0, e.t - HEARD_LATE) }));

/**
 * How far the whole chart is from the recording (seconds to add to the chart; 0 when it's right, or can't be told).
 * Some charts are a little early or late all through, and a piano that follows such a chart is too. The split bass
 * track tells: the same notes, as charted and as heard. Only believed when most notes agree, in both halves of the song.
 */
export function chartOffset(chart, heard) {
  const pc = (m) => ((m % 12) + 12) % 12;
  const apart = [];
  let j = 0;
  chart.forEach((n, i) => {
    const prev = chart[i - 1];
    if (prev && pc(prev.low) === pc(n.low) && n.t - prev.t < 0.6) return; // (the same note again isn't always heard as new)
    while (j < heard.length && heard[j].t < n.t - 0.16) j++;
    let best = null;
    for (let h = j; h < heard.length && heard[h].t <= n.t + 0.16; h++) {
      const d = heard[h].t - n.t;
      if (pc(heard[h].low) === pc(n.low) && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    }
    if (best !== null) apart.push(best);
  });
  if (apart.length < 30) return 0;
  const by = median(apart);
  const half = apart.length >> 1;
  const agree = apart.filter((d) => Math.abs(d - by) < 0.022).length;
  if (Math.abs(by) < 0.025 || agree < apart.length * 0.6 || Math.abs(median(apart.slice(0, half)) - median(apart.slice(half))) > 0.015) return 0;
  return by;
}

/** A chart (its parts, beats and words) moved by that much. */
export function moveChart({ lead, rhythm, bass, beats, lyrics }, by) {
  const at = (list, ...keys) => list?.map((x) => ({ ...x, ...Object.fromEntries(keys.filter((k) => Number.isFinite(x[k])).map((k) => [k, x[k] + by])) }));
  const tab = (x) => x && { ...x, notes: at(x.notes, 't'), chordEvents: at(x.chordEvents, 't'), beats: at(x.beats, 't'), sections: at(x.sections, 'start', 'end'), handShapes: at(x.handShapes, 'start', 'end') };
  return { lead: tab(lead), rhythm: tab(rhythm), bass: tab(bass), beats: at(beats, 't'), lyrics: at(lyrics, 't') };
}

/**
 * The chart's beats where the band really plays them.
 * @param beats   [{ t, m }] as in the chart
 * @param events  what the guitars and the bass play (their times)
 * @param words   the sung words (only to tell a chart counted at half speed)
 */
export function trueBeats(beats, events, words = []) {
  let B = [];
  for (const b of beats || []) if (Number.isFinite(b?.t) && (!B.length || b.t - B[B.length - 1].t >= 0.05)) B.push(b);
  if (B.length < 4) return beats;
  const hits = strikes(events);
  B = countTwice(fillGaps(B), hits, words.map((w) => w.t).filter(Number.isFinite).sort((a, b) => a - b));
  if (hits.length < 8) return B;
  const { off } = follow(B.map((b) => b.t), hits);
  const out = B.map((b, i) => ({ ...b, t: b.t + off[i] }));
  for (let i = 1; i < out.length; i++) if (out[i].t < out[i - 1].t + 0.05) return B; // (never out of order)
  return out;
}

/**
 * Gives a grid the band's own clock:
 * - grid.q(t): the step a moment is written on
 * - grid.when(k): when that step sounds: with the bass or the strum that's there, else where the band would play it.
 *   It only ever moves forward.
 * - grid.swungAt(k), grid.feel: which bars are swung, and what most of the song is
 * - grid.struck(k): the band plays there; grid.even(k): the step's own place; grid.real(k): a step anyone uses
 * @param events  everything the band plays
 * @param strong  the bass and the strums: what the piano plays along with
 */
export function setClock(grid, events, strong) {
  const beats = grid.steps / TPB;
  const T = Array.from({ length: beats + 1 }, (_, b) => grid.timeOf(b * TPB));
  const hits = strikes(events);
  const { feel } = hits.length >= 8 && T.length >= 4 ? follow(T, hits) : { feel: T.map(() => 'straight') };
  // a bar has one feel
  const barFeel = grid.bars.map((bar) => {
    const n = {};
    for (let b = bar.k0 / TPB; b < bar.k1 / TPB; b++) n[feel[b]] = (n[feel[b]] || 0) + 1;
    return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || 'straight';
  });
  const feelAt = (k) => barFeel[grid.barAt(k)];
  // how far through the beat this band's own offbeat is (some lean only a little)
  const seen = { straight: [], swing: [], swing16: [] };
  for (const h of hits) {
    const x = grid.stepOf(h.t) / TPB;
    const b = Math.floor(x);
    const f = feelAt(b * TPB);
    if (Math.abs(x - b - FEELS[f].at[2]) < 0.08) seen[f].push(x - b);
  }
  const shape = {};
  for (const f of NAMES) {
    const at = [...FEELS[f].at];
    if (seen[f].length >= 16) {
      const by = clamp(median(seen[f]) - at[2], -0.05, 0.07);
      if (Math.abs(by) > 0.012) {
        at[2] += by;
        if (f === 'straight') (at[1] += by / 2), (at[3] += by / 2);
      }
    }
    shape[f] = at;
  }
  // a chart counted at double speed: sixteenths this short are nobody's notes, only strings a hair apart
  const step = (T[T.length - 1] - T[0]) / Math.max(1, grid.steps);
  let odd = 0;
  for (const h of hits) if (Math.round(grid.stepOf(h.t)) % 2) odd++;
  const coarse = step < 0.082 && odd < hits.length * 0.12;

  const base = (k) => {
    const b = Math.floor(k / TPB);
    const t0 = grid.timeOf(b * TPB);
    return t0 + shape[feelAt(k)][k - b * TPB] * (grid.timeOf((b + 1) * TPB) - t0);
  };
  const real = (k) => (feelAt(k) === 'swing' ? ((k % TPB) + TPB) % TPB < 3 : !coarse || k % 2 === 0);
  grid.q = (t) => {
    const b = Math.floor(grid.stepOf(t) / TPB) * TPB;
    let best = b;
    let d = Infinity;
    for (let k = b; k <= b + TPB; k++) {
      if (!real(k)) continue;
      const e = Math.abs(base(k) - t);
      if (e < d) (d = e), (best = k);
    }
    return best;
  };
  // every step's time, the band's own strike where there is one
  const own = new Map();
  for (const e of strong) {
    const k = grid.q(e.t);
    const g = base(k);
    const d = Math.abs(e.t - g);
    if (d > Math.max(0.1, step * 0.45)) continue;
    const was = own.get(k);
    if (!was || d < Math.abs(was - g)) own.set(k, e.t);
  }
  const from = -TPB * 8;
  const times = [];
  for (let k = from; k <= grid.steps + TPB * 8; k++) {
    const g = base(k);
    const t = own.get(k) ?? g;
    const last = times[times.length - 1];
    times.push(last === undefined ? t : Math.max(t, last + Math.min(0.03, step * 0.3)));
  }
  grid.when = (k) => times[k - from] ?? base(k);
  grid.even = base; // the step's own place, before anyone leans on it
  grid.real = real;
  grid.struck = (k) => own.has(k);
  grid.feelOf = feelAt;
  grid.swungAt = (k) => feelAt(k) === 'swing';
  const swung = grid.bars.filter((bar, b) => barFeel[b] === 'swing').length;
  grid.feel = swung > grid.bars.length / 2 ? 'swing' : 'straight';
  return grid;
}

/**
 * The singer's notes on the steps they belong to, sounding with the band.
 * Singers come in behind the beat, some by more than half a sixteenth: rounding each word to the nearest step put
 * the whole tune a sixteenth late. So how late this singer sings is found first (the lateness that puts their
 * words on beats and eighths the way tunes are written), then all the words are placed at once: each near where it
 * was sung less that lateness, spaced as they were sung, on a likely step. A word sung early on purpose, before
 * the beat, stays before the beat.
 * @param notes [{ t, d, ... }] in order; each comes back with t on its step, and `sang` (when it was really sung)
 */
export function lockTune(notes, grid) {
  if (!notes.length || !grid.when) return notes;
  const list = [...notes].sort((a, b) => a.t - b.t);
  const step = (grid.timeOf(grid.steps) - grid.timeOf(0)) / Math.max(1, grid.steps);
  // sixteenths are rare in a fast song's tune and common in a slow one's; the one before a beat is the likelier
  const odd = 0.045 + 0.255 / (1 + Math.exp((0.165 - step) / 0.012));
  const place = [0, Math.log(1.26 / odd), 0.24, Math.log(0.63 / odd)];
  const likely = (k) => {
    const s = ((k % TPB) + TPB) % TPB;
    const c = grid.swungAt(k) ? [0, 1.3, 0.3, 9][s] : place[s];
    return s && grid.struck(k) ? c * 0.7 : c; // the band pushes there too
  };
  const wide = Math.max(step * 1.4, 0.13);
  const WAY = 0.045; // how loosely words sit around the singer's own lateness (measured on 17 real singers)
  const GAP = 0.045; // and how loosely they're spaced
  const read = (late) => {
    let total = 0;
    let prev = null;
    const rows = [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i].t - late(i);
      const mid = Math.round(grid.stepOf(t));
      const row = [];
      for (let k = mid - 4; k <= mid + 4; k++) {
        if (!grid.real(k)) continue;
        const at = grid.even(k);
        const e = t - at;
        if (Math.abs(e) > wide) continue;
        const own = Math.min(9, 0.5 * (e / WAY) ** 2) + likely(k) * 1.25;
        let best = { cost: prev ? Infinity : 0, from: -1 };
        prev?.forEach((p, j) => {
          if (k < p.k) return;
          const gap = list[i].t - list[i - 1].t;
          const spaced = gap < 1.2 ? Math.min(4, 0.5 * ((gap - (at - p.at)) / GAP) ** 2) * 0.6 : 0;
          const c = p.cost + spaced + (k === p.k ? 5 : 0);
          if (c < best.cost) best = { cost: c, from: j };
        });
        row.push({ k, at, cost: own + best.cost, from: best.from });
      }
      if (!row.length || !row.some((r) => Number.isFinite(r.cost))) {
        // (out of the ordinary: on its own nearest step)
        const base = prev ? Math.min(...prev.map((p) => p.cost)) : 0;
        const j = prev ? prev.findIndex((p) => p.cost === base) : -1;
        row.length = 0;
        const k = Math.max(grid.q(t), prev ? prev[j].k : -Infinity);
        row.push({ k, at: grid.even(k), cost: base + 9, from: j });
      }
      rows.push(row);
      prev = row;
    }
    let j = prev.reduce((b, r, x) => (r.cost < prev[b].cost ? x : b), 0);
    total = prev[j].cost;
    const ks = new Array(list.length);
    for (let i = list.length - 1; i >= 0; i--) {
      ks[i] = rows[i][j];
      j = rows[i][j].from;
    }
    return { total, ks };
  };
  // how late this singer is, on the whole
  // (a tune a whole sixteenth out would be worse than one a little late, so an unlikely lateness must earn its place)
  let best = null;
  const doubt = Math.max(1, Math.sqrt(list.length) / 1.6);
  for (let ms = -60; ms <= 180; ms += 10) {
    const late = ms / 1000;
    const r = read(() => late);
    const cost = r.total + doubt * 0.5 * ((late - 0.015) / (late < 0.015 ? 0.035 : 0.045)) ** 2;
    if (!best || cost < best.cost) best = { cost, late, ks: r.ks };
  }
  // and around each line, which some lean on more than others
  const over = list.map((n, i) => n.t - best.ks[i].at);
  const around = over.map((_, i) => {
    const near = [];
    for (let j = Math.max(0, i - 6); j <= Math.min(list.length - 1, i + 6); j++) if (Math.abs(list[j].t - list[i].t) < 6) near.push(over[j]);
    return near.length < 5 ? best.late : clamp(median(near), best.late - 0.045, best.late + 0.045);
  });
  const { ks } = read((i) => around[i]);
  const out = list.map((n, i) => ({ ...n, t: grid.when(ks[i].k), sang: n.t }));
  out.forEach((n, i) => {
    const next = out[i + 1];
    const joined = next && list[i + 1].t - (list[i].t + list[i].d) < 0.012;
    n.d = Math.max(0.08, joined ? next.t - n.t : Math.min(list[i].t + list[i].d - around[i] - n.t, next ? next.t - n.t : Infinity));
  });
  grid.late = best.late;
  return out;
}
