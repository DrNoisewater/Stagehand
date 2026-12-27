// Pieces the Pianist part is put together from (piano-pianist.js): telling the singer from the lead guitar,
// where the singing is, the guitar as right-hand notes, and fitting a line to a hand and to the grid.
import { TPB, partEvents } from './piano-arrange.js';

const pc = (m) => ((m % 12) + 12) % 12;
const byTime = (a, b) => a.t - b.t || a.midi - b.midi;
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : NaN;
};

/**
 * With no words charted, a split vocals track can still carry the lead guitar (a singing guitar leaks into
 * it). Notes that the lead chart plays at the same moment (same note name) are the guitar, not a singer;
 * if most of them are, there's no singer at all.
 */
export function vocalOnly(tune, lead) {
  const events = partEvents(lead);
  if (!events.length || !tune.length) return tune;
  let i = 0;
  const echo = tune.map((n) => {
    while (i < events.length && events[i].t < n.t - 0.15) i++;
    for (let j = i; j < events.length && events[j].t <= n.t + 0.15; j++) if (events[j].midis.some((m) => pc(m) === pc(n.midi))) return true;
    return false;
  });
  const echoed = echo.filter(Boolean).length;
  if (echoed > tune.length * 0.5) return [];
  return tune.filter((n, k) => !echo[k]);
}

/** Where the singer sings: lines of words (or tune notes) with less than `gap` seconds between them. */
export function singingSpans(tune, lyrics, gap = 1.6) {
  const marks = [];
  for (const n of tune) marks.push([n.t, n.t + n.d]);
  for (const w of lyrics) if (Number.isFinite(w.t)) marks.push([w.t, w.t + Math.max(0.2, w.d || 0.2)]);
  marks.sort((a, b) => a[0] - b[0]);
  const spans = [];
  for (const [a, b] of marks) {
    const last = spans[spans.length - 1];
    if (last && a - last[1] < gap) last[1] = Math.max(last[1], b);
    else spans.push([a, b]);
  }
  // a little room around each line: the breath before it, the last note's ring after it
  return spans.map(([a, b]) => [a - 0.35, b + 0.3]);
}

/** One octave shift for a whole source, so its middle sits near `center` (intervals stay exactly as played). */
export function shiftFor(midis, center) {
  const m = median(midis);
  return Number.isFinite(m) ? Math.round((center - m) / 12) * 12 : 0;
}

/** A note outside the hand's range moves by octaves into it. */
export function fold(m, lo, hi) {
  while (m < lo) m += 12;
  while (m > hi) m -= 12;
  return m;
}

/** The lead guitar as right-hand notes: the tune of each event, plus what else the guitar holds with it. */
export function riffNotes(events, shift) {
  const out = [];
  for (const e of events) {
    const ms = e.midis.map((m) => m + shift);
    const pcs = new Set(e.midis.map(pc));
    // a power chord's tune is its root; any other chord's is its top note
    const power = e.midis.length > 1 && pcs.size <= 2 && e.midis.some((m) => pcs.has(pc(e.low + 7)) && m !== e.low);
    const top = power ? e.low + shift : Math.max(...ms);
    const extra = power ? [top + 7] : ms.filter((m) => m < top && top - m <= 12);
    out.push({ t: e.t, end: e.end, midi: top, extra: [...new Set(extra)].filter((m) => m !== top), from: 'guitar' });
  }
  return out;
}

/** A line on the grid, one note per step (the higher wins on the right, the lower on the left). */
export function onSteps(list, grid, high) {
  const out = [];
  for (const n of [...list].sort(byTime)) {
    const k = grid.q(n.t);
    const stop = n.end > n.t ? grid.q(n.end) : k + TPB;
    const note = { ...n, k, len: Math.max(1, stop - k), dur: n.end > n.t ? n.end - n.t : null };
    const last = out[out.length - 1];
    if (last && last.k === k) {
      // two at once: the voice beats a guitar, then the hand's outside note
      const better = (note.from === 'voice') !== (last.from === 'voice') ? note.from === 'voice' : high ? note.midi > last.midi : note.midi < last.midi;
      if (better) out[out.length - 1] = note;
      continue;
    }
    out.push(note);
  }
  return out;
}
