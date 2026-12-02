/**
 * From note events (pitches and times) to a playable chart: picks a string
 * and fret for each note across the whole phrase, the way a player's hand
 * would move, then builds the chart the highway, scorer and tab view use.
 *
 * Pure logic, re-run whenever the tuning changes; the audio is never re-read.
 */

import { chordName } from './polyphony.js';

const OPEN = { bass: [28, 33, 38, 43], guitar: [40, 45, 50, 55, 59, 64] };

/** Where you usually play (the last Neck you chose in the edit screen, per instrument): new takes start there. */
export function neckHabit(kind) {
  try {
    const v = JSON.parse(localStorage.getItem(`stagehand.neck.${kind}`) ?? 'null');
    return Number.isFinite(v) ? v : null;
  } catch (_) {
    return null;
  }
}
export function setNeckHabit(kind, hand) {
  try {
    localStorage.setItem(`stagehand.neck.${kind}`, JSON.stringify(hand));
  } catch (_) {}
}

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

/** Every way to play these notes at once, one note per string, in a hand-sized shape. */
export function shapesFor(midis, open, { capo = 0, maxFret = 24, span = 4 } = {}) {
  const out = [];
  const notes = [...midis].sort((x, y) => x - y);
  const used = new Array(open.length).fill(false);
  const pick = [];
  const walk = (i) => {
    if (i === notes.length) {
      const fr = pick.filter((p) => p.f > 0).map((p) => p.f);
      const lo = fr.length ? Math.min(...fr) : 0;
      const hi = fr.length ? Math.max(...fr) : 0;
      if (hi - lo <= (lo >= 7 ? span + 1 : span)) out.push(pick.map((p) => ({ ...p })));
      return;
    }
    open.forEach((o, s) => {
      if (used[s]) return;
      let f = notes[i] - o;
      if (f < 0 || f > maxFret) return;
      if (capo && f > 0 && f < capo) return;
      if (capo && f === capo) f = 0;
      used[s] = true;
      pick.push({ s, f, midi: notes[i] });
      walk(i + 1);
      pick.pop();
      used[s] = false;
    });
  };
  walk(0);
  return out;
}

/** The ways to play one event: [{ pos: [{ s, f, midi }], hand, dropped: [midi], cost }], best first. */
function choices(ev, open, o) {
  const midis = ev.chord ? ev.chord.map((c) => c.midi) : ev.midi == null ? [] : [ev.midi];
  if (!midis.length) return [];
  const amp = new Map((ev.chord || []).map((c) => [c.midi, c.amp ?? 1]));
  // All the notes if they fit; else leave out the weakest, one at a time (never more than half).
  const tries = [{ keep: midis, dropped: [] }];
  const byWeak = [...midis].sort((x, y) => (amp.get(x) ?? 1) - (amp.get(y) ?? 1));
  for (let k = 1; k <= Math.floor(midis.length / 2); k++) {
    const drop = byWeak.slice(0, k);
    tries.push({ keep: midis.filter((m) => !drop.includes(m)), dropped: drop });
  }
  const out = [];
  for (const t of tries) {
    for (const pos of shapesFor(t.keep, open, o)) {
      const fr = pos.filter((p) => p.f > 0).map((p) => p.f);
      const hand = fr.length ? Math.min(...fr) : null;
      let cost = t.dropped.length * 4;
      for (const p of pos) {
        if (p.f > 12) cost += (p.f - 12) * 0.35;
        cost += p.f === 0 ? 0.05 : p.f * 0.04;
        // you told us where your hand was: notes outside that four-fret box (or open strings, up the neck) cost more
        if (o.hand != null) {
          const far = p.f === 0 ? (o.hand >= 3 ? o.hand : 0) : p.f < o.hand ? o.hand - p.f : p.f > o.hand + 4 ? p.f - o.hand - 4 : 0;
          cost += far * 0.8;
        }
      }
      if (fr.length) cost += (Math.max(...fr) - Math.min(...fr)) * 0.15; // a wide stretch is less likely
      // strings in a chord sit together: gaps between used strings are unusual
      if (pos.length > 1) {
        const ss = pos.map((p) => p.s).sort((x, y) => x - y);
        cost += (ss[ss.length - 1] - ss[0] + 1 - ss.length) * 0.4;
      }
      out.push({ pos, hand, dropped: t.dropped, cost, s: pos.reduce((n, p) => n + p.s, 0) / pos.length });
    }
    if (out.length) break; // the fullest version that fits wins
  }
  return out.sort((x, y) => x.cost - y.cost).slice(0, 24);
}

/**
 * Picks strings and frets for every event across the phrase (single notes and
 * chords), the way a hand moves. events: [{ t, dur, midi } | { t, dur, chord: [{ midi, amp }] }].
 * Returns, per event, { pos: [{ s, f, midi }], dropped: [midi] } or null (out of range).
 */
export function fitShapes(events, { kind = 'guitar', tuning = [], capo = 0, maxFret = 24, hand = null } = {}) {
  const open = openStrings(kind, tuning, 0);
  const cands = events.map((ev) => choices(ev, open, { capo, maxFret, hand }));
  const move = (a, b, gap) => {
    let cost = 0;
    if (a.hand !== null && b.hand !== null) {
      const d = Math.abs(b.hand - a.hand);
      if (d > 3) cost += (d - 3) * (gap > 0.4 ? 0.5 : 1.2);
    }
    cost += Math.abs(a.s - b.s) * 0.15;
    if (a.pos.length === 1 && b.pos.length === 1 && a.pos[0].s === b.pos[0].s && a.pos[0].f === b.pos[0].f) cost -= 0.3;
    return cost;
  };
  const n = events.length;
  const best = [];
  const from = [];
  for (let i = 0; i < n; i++) {
    const cs = cands[i];
    best.push(cs.map((c) => c.cost));
    from.push(cs.map(() => -1));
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
    const c = cands[i][j];
    out[i] = { pos: c.pos, dropped: c.dropped };
    const k = from[i][j];
    let p = i - 1;
    while (p >= 0 && !cands[p].length) p--;
    if (p < 0 || k < 0) break;
    i = p;
    j = k;
  }
  return out;
}

/** Single notes only (kept for callers that want just { s, f }). */
export function fitFrets(events, o = {}) {
  return fitShapes(events, o).map((r) => (r ? { s: r.pos[0].s, f: r.pos[0].f } : null));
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
const KEYS = ['E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B', 'C', 'C♯', 'D', 'E♭'];
/** A tuning's everyday name from its offsets: E Standard, E♭ Standard, Drop D…, else Custom tuning. */
export function tuningName(tun, kind = 'guitar') {
  const t = Array.from({ length: kind === 'bass' ? 4 : 6 }, (_, i) => Number(tun[i]) || 0);
  const key = (n) => KEYS[((n % 12) + 12) % 12];
  if (t.every((x) => x === t[0])) return `${key(t[0])} Standard`;
  if (t[0] === t[1] - 2 && t.slice(1).every((x) => x === t[1])) return `Drop ${key(t[0])}`; // the low string a whole step down
  return 'Custom tuning';
}

export function buildTab(part) {
  const kind = part.kind === 'bass' ? 'bass' : 'guitar';
  const evs = part.events.filter((e) => e.keep !== false && (e.midi != null || e.chord)).sort((a, b) => a.t - b.t);
  const fits = fitShapes(evs, { kind, tuning: part.physical, capo: part.capo || 0, maxFret: part.maxFret || 24, hand: part.hand ?? null });
  const notes = [];
  const chordEvents = [];
  const chords = [];
  const handShapes = [];
  const shapeId = new Map();
  let prevSingle = null;
  evs.forEach((ev, i) => {
    const fit = ev.pos ? { pos: ev.pos, dropped: [] } : fits[i]; // strings you chose by hand win
    if (!fit) return;
    const sus = ev.dur >= 0.25 ? r3(ev.dur) : 0;
    if (fit.pos.length === 1) {
      const p = fit.pos[0];
      const n = { t: r3(ev.t), s: p.s, f: p.f, sus };
      if (ev.attack === 'legato' && prevSingle && prevSingle.s === n.s) {
        if (n.f > prevSingle.f) n.hammerOn = true;
        else n.pullOff = true;
      }
      if (ev.unsure || fit.dropped.length) n.unsure = true;
      notes.push(n);
      prevSingle = n;
      return;
    }
    prevSingle = null;
    const frets = Array.from({ length: 6 }, (_, s) => {
      const p = fit.pos.find((q) => q.s === s);
      return p ? p.f : -1;
    });
    const key = frets.join(',');
    if (!shapeId.has(key)) {
      shapeId.set(key, chords.length);
      chords.push({ name: chordName(fit.pos.map((p) => p.midi)), frets, fingers: frets.map(() => -1), arpeggio: false });
    }
    const id = shapeId.get(key);
    const ce = { t: r3(ev.t), chord: id, sus, strings: fit.pos.map((p) => ({ s: p.s, f: p.f })).sort((a, b) => a.s - b.s) };
    if (ev.unsure || fit.dropped.length || (ev.maybe && ev.maybe.length)) ce.unsure = true;
    chordEvents.push(ce);
    handShapes.push({ chord: id, start: r3(ev.t), end: r3(ev.t + Math.max(ev.dur, 0.1)) });
  });
  const lastT = Math.max(notes.length ? notes[notes.length - 1].t : 0, chordEvents.length ? chordEvents[chordEvents.length - 1].t : 0);
  const length = r3(Math.max(part.length || 0, notes.length || chordEvents.length ? lastT + 2 : 0));
  const all = [...notes.map((n) => ({ t: n.t, f: n.f })), ...chordEvents.map((c) => ({ t: c.t, f: Math.min(...c.strings.map((x) => x.f).filter((f) => f > 0), 99) }))]
    .map((x) => ({ ...x, f: x.f === 99 ? 0 : x.f }))
    .sort((a, b) => a.t - b.t);
  return {
    name: part.name || 'My part',
    type: kind === 'bass' ? 'bass' : part.type || 'lead',
    strings: kind === 'bass' ? 4 : 6,
    tuning: chartTuning(part.physical, part.drop),
    tuningName: tuningName(chartTuning(part.physical, part.drop), kind),
    capo: part.capo || 0,
    length,
    beats: part.beats || [],
    sections: part.sections || [],
    chords,
    notes,
    chordEvents,
    anchors: anchorsFor(all, length),
    handShapes,
    events: [],
    mine: true,
  };
}

function r3(x) {
  return Math.round(x * 1000) / 1000;
}
