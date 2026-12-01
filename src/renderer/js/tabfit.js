/**
 * From note events (pitches and times) to a playable chart: picks a string
 * and fret for each note across the whole phrase, the way a player's hand
 * would move, then builds the chart the highway, scorer and tab view use.
 *
 * Pure logic, re-run whenever the tuning changes; the audio is never re-read.
 */

const OPEN = { bass: [28, 33, 38, 43], guitar: [40, 45, 50, 55, 59, 64] };

/** MIDI note of each open string as physically tuned. tuning: semitone offsets per string. */
export function openStrings(kind, tuning = [], capo = 0) {
  return OPEN[kind === 'bass' ? 'bass' : 'guitar'].map((m, s) => m + (Number(tuning[s]) || 0) + (capo || 0));
}

/**
 * The tuning the chart is written in. Your strings sound at `physical`
 * offsets; the Drop then lowers what you hear by `drop` semitones. The chart
 * is written as it sounds (physical − drop) with the frets you actually used,
 * so playing it back with the same Drop expects the same notes from you.
 */
export function chartTuning(physical = [], drop = 0) {
  return Array.from({ length: 6 }, (_, i) => (Number(physical[i]) || 0) - (drop || 0));
}

/**
 * Picks a string and fret for each note. events: [{ t, dur, midi }], sorted.
 * Returns [{ s, f } | null] (null: out of the instrument's range).
 */
export function fitFrets(events, { kind = 'guitar', tuning = [], capo = 0, maxFret = 24 } = {}) {
  const open = openStrings(kind, tuning, 0);
  const cands = events.map((ev) => {
    const out = [];
    if (ev.midi == null) return out;
    open.forEach((o, s) => {
      const f = ev.midi - o;
      if (f < 0 || f > maxFret) return;
      if (capo && f > 0 && f < capo) return; // behind the capo
      out.push({ s, f: f === capo && capo ? 0 : f });
    });
    return out;
  });
  // Where the hand is: the fret it covers (open strings don't move it).
  const handOf = (c) => (c.f === 0 ? null : c.f);
  const own = (c) => {
    let cost = 0;
    if (c.f > 12) cost += (c.f - 12) * 0.35; // high up the neck only when it helps
    if (c.f === 0) cost += 0.05; // open strings are fine
    cost += c.f * 0.04; // lower on the neck is a little more likely, all else equal
    return cost;
  };
  const move = (a, b, gap) => {
    const ha = handOf(a);
    const hb = handOf(b);
    let cost = 0;
    if (ha !== null && hb !== null) {
      const d = Math.abs(hb - ha);
      // A four-fret box is free; beyond that the hand shifts. More time = cheaper shift.
      if (d > 3) cost += (d - 3) * (gap > 0.4 ? 0.5 : 1.2);
    }
    cost += Math.abs(a.s - b.s) * 0.15; // string skips
    if (a.s === b.s && a.f === b.f) cost -= 0.3; // repeated notes stay put
    return cost;
  };
  const n = events.length;
  const best = [];
  const from = [];
  for (let i = 0; i < n; i++) {
    const cs = cands[i];
    best.push(cs.map((c) => own(c)));
    from.push(cs.map(() => -1));
    // Find the previous note that has candidates.
    let p = i - 1;
    while (p >= 0 && !cands[p].length) p--;
    if (p < 0 || !cs.length) continue;
    const gap = events[i].t - (events[p].t + (events[p].dur || 0));
    cs.forEach((c, j) => {
      let m = Infinity;
      let arg = -1;
      cands[p].forEach((pc, k) => {
        const v = best[p][k] + move(pc, c, gap);
        if (v < m) {
          m = v;
          arg = k;
        }
      });
      best[i][j] += m;
      from[i][j] = arg;
    });
  }
  const out = new Array(n).fill(null);
  let i = n - 1;
  while (i >= 0 && !cands[i].length) i--;
  if (i < 0) return out;
  let j = best[i].indexOf(Math.min(...best[i]));
  while (i >= 0) {
    out[i] = cands[i][j];
    const k = from[i][j];
    let p = i - 1;
    while (p >= 0 && !cands[p].length) p--;
    if (p < 0 || k < 0) break;
    i = p;
    j = k;
  }
  return out;
}

/** Fret-hand windows for the highway: one per stretch the hand stays in a four-fret box. */
export function anchorsFor(notes, length) {
  const out = [];
  let cur = null;
  for (const n of notes) {
    if (n.f === 0) continue;
    if (cur && n.f >= cur.fret && n.f <= cur.fret + 3) continue;
    if (cur && n.f < cur.fret && cur.fret + 3 - n.f <= 3 && cur.max - n.f <= 3) {
      cur.fret = n.f;
      continue;
    }
    if (cur) cur.end = n.t;
    cur = { t: n.t, end: length, fret: Math.max(1, n.f), width: 4, max: n.f };
    out.push(cur);
  }
  for (const a of out) {
    delete a.max;
    a.t = Math.round(a.t * 1000) / 1000;
    a.end = Math.round(a.end * 1000) / 1000;
  }
  if (out.length) out[0].t = 0;
  return out;
}

/**
 * Builds a chart from a part: { kind, physical (tuning), drop, capo, events
 * (song time), length, beats, sections, edits }. Notes left out on purpose
 * (keep false) or out of range aren't charted.
 */
export function buildTab(part) {
  const kind = part.kind === 'bass' ? 'bass' : 'guitar';
  const evs = part.events.filter((e) => e.keep !== false && e.midi != null).sort((a, b) => a.t - b.t);
  const frets = fitFrets(evs, { kind, tuning: part.physical, capo: part.capo || 0, maxFret: part.maxFret || 24 });
  const notes = [];
  evs.forEach((ev, i) => {
    const pos = ev.pos || frets[i]; // a string you chose by hand wins
    if (!pos) return;
    const n = { t: r3(ev.t), s: pos.s, f: pos.f, sus: ev.dur >= 0.25 ? r3(ev.dur) : 0 };
    if (ev.attack === 'legato' && i > 0 && notes.length && notes[notes.length - 1].s === n.s) {
      if (n.f > notes[notes.length - 1].f) n.hammerOn = true;
      else n.pullOff = true;
    }
    if (ev.unsure) n.unsure = true;
    notes.push(n);
  });
  const length = r3(Math.max(part.length || 0, notes.length ? notes[notes.length - 1].t + 2 : 0));
  return {
    name: part.name || 'My part',
    type: kind === 'bass' ? 'bass' : part.type || 'lead',
    strings: kind === 'bass' ? 4 : 6,
    tuning: chartTuning(part.physical, part.drop),
    capo: part.capo || 0,
    length,
    beats: part.beats || [],
    sections: part.sections || [],
    chords: [],
    notes,
    chordEvents: [],
    anchors: anchorsFor(notes, length),
    handShapes: [],
    events: [],
    mine: true,
  };
}

function r3(x) {
  return Math.round(x * 1000) / 1000;
}
