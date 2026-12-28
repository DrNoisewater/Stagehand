/**
 * From note events (pitches and times) to a playable chart: picks a string
 * and fret for each note across the whole phrase, the way a player's hand
 * would move, then builds the chart the highway, scorer and tab view use.
 *
 * Pure logic, re-run whenever the tuning changes; the audio is never re-read.
 */

import { chordName } from './polyphony.js';
import { waysFor, unlikely, oddShape } from './ways.js';

const OPEN = { bass: [28, 33, 38, 43], guitar: [40, 45, 50, 55, 59, 64] };

/** Where you usually play (the last Neck you chose in the edit screen, per instrument): new bass takes start there. */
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

// Chord shapes players know (low string first, null = not played). They are about the hand, not the
// pitches (those are already right), so they count in any tuning. Open shapes are exact frets.
const OPEN_SHAPES = [
  [null, 3, 2, 0, 1, 0], [null, 0, 2, 2, 2, 0], [3, 2, 0, 0, 0, 3], [3, 2, 0, 0, 3, 3], [0, 2, 2, 1, 0, 0],
  [null, null, 0, 2, 3, 2], [null, 0, 2, 2, 1, 0], [0, 2, 2, 0, 0, 0], [null, null, 0, 2, 3, 1], [0, 2, 0, 1, 0, 0],
  [null, 0, 2, 0, 2, 0], [null, null, 0, 2, 1, 2], [null, 3, 2, 3, 1, 0], [3, 2, 0, 0, 0, 1],
];
// Moveable shapes: frets above the barre finger. Full ones sit on fixed strings; short ones start on any string.
const BARRE_SHAPES = [[0, 2, 2, 1, 0, 0], [0, 2, 2, 0, 0, 0], [0, 2, 0, 1, 0, 0], [null, 0, 2, 2, 2, 0], [null, 0, 2, 2, 1, 0], [null, 0, 2, 0, 2, 0]];
const SHORT_SHAPES = [[0, 2], [0, 2, 2], [0, 2, 2, 1], [0, 1, 2], [0, 0], [0, 2, 3, 2], [0, null, 0]];

/** Does this chord sit in a shape players know? */
export function knownShape(pos) {
  if (pos.length < 2) return false;
  const on = (sh, base, s0 = 0) => pos.every((p) => sh[p.s - s0] != null && sh[p.s - s0] + base === p.f);
  if (OPEN_SHAPES.some((sh) => on(sh, 0))) return true;
  if (pos.some((p) => p.f === 0)) return false;
  const b = Math.min(...pos.map((p) => p.f));
  const lo = Math.min(...pos.map((p) => p.s));
  return BARRE_SHAPES.some((sh) => on(sh, b)) || SHORT_SHAPES.some((sh) => on(sh, b, lo));
}

// What counts for how much when a note is given its place. Measured on real playing, on players left out of
// what was learned (ways.js); the same pitch is right there in several places, so every clue has a say.
const T = {
  stiff: 1.2, // which string's stiffness it had (stiffness.js)
  open: 0.04,
  high: 0.15, // per fret past the 12th
  wide: 0.12, // per fret of stretch
  shift: 0.8, // moving the hand at all
  far: 0.55, // and per fret it moves
  rest: 0.85, // of that, with time to spare
  string: 0.17, // per string crossed
  next: 0.35, // how players usually go on from the note before
  told: 2.5, // per fret from where you said your hand was (Neck in the edit screen)
  shape: 0.22, // how players usually hold these notes
};
export const tuneFit = (o) => Object.assign(T, o); // for the measuring scripts only
const SPAN = 4; // a hand covers four frets (index on the first), a fifth up the neck

/**
 * The ways to play one event, each with where the hand sits:
 * [{ pos: [{ s, f, midi }], hand (index finger's fret, null for open strings only), dropped: [midi], cost }].
 */
function choices(ev, open, o) {
  const midis = ev.chord ? ev.chord.map((c) => c.midi) : ev.midi == null ? [] : [ev.midi];
  if (!midis.length) return [];
  const amp = new Map((ev.chord || []).map((c) => [c.midi, c.amp ?? 1]));
  // How the note rang: a bend can't be an open string; a dead-steady, long ring sounds open.
  const bent = !ev.chord && Array.isArray(ev.bend);
  const ring = !ev.chord && ev.ring ? ev.ring : null;
  const openCue = ring ? (ring.wob <= 2 && ring.fade <= 25 ? -0.35 : ring.wob >= 6 ? 0.5 : 0) : 0;
  // All the notes if they fit; else leave out the weakest, one at a time (never more than half).
  const tries = [{ keep: midis, dropped: [] }];
  const byWeak = [...midis].sort((x, y) => (amp.get(x) ?? 1) - (amp.get(y) ?? 1));
  for (let k = 1; k <= Math.floor(midis.length / 2); k++) {
    const drop = byWeak.slice(0, k);
    tries.push({ keep: midis.filter((m) => !drop.includes(m)), dropped: drop });
  }
  const told = o.hand == null ? 0 : Math.max(1, o.hand);
  const out = [];
  for (const t of tries) {
    for (const pos of shapesFor(t.keep, open, { ...o, span: SPAN })) {
      const fr = pos.filter((p) => p.f > 0).map((p) => p.f);
      let cost = t.dropped.length * 4;
      for (const p of pos) {
        if (ev.stiff && ev.stiff.midi === p.midi) cost += (ev.stiff.on[p.s] ?? 0) * T.stiff * (o.hand == null ? 1 : 0.4); // what you say counts for more
        if (p.f > 12) cost += (p.f - 12) * T.high;
        if (p.f === 0) cost += T.open;
        if (p.f === 0) cost += bent ? 5 : openCue;
      }
      if (fr.length) cost += (Math.max(...fr) - Math.min(...fr)) * T.wide; // a wide stretch is less likely
      // strings in a chord sit together: gaps between used strings are unusual
      if (pos.length > 1) {
        const ss = pos.map((p) => p.s).sort((x, y) => x - y);
        cost += (ss[ss.length - 1] - ss[0] + 1 - ss.length) * 0.4;
        if (knownShape(pos)) cost -= 0.6;
        cost += oddShape(o.ways, pos) * T.shape;
      }
      const s = pos.reduce((n, p) => n + p.s, 0) / pos.length;
      if (!fr.length) {
        if (o.hand != null && o.hand >= 3) cost += o.hand * T.told; // you said your hand was up the neck
        out.push({ pos, hand: null, dropped: t.dropped, cost, s });
        continue;
      }
      // every place the hand could sit and still reach these frets
      const lo = Math.min(...fr);
      const hi = Math.max(...fr);
      for (let h = Math.max(1, Math.min(lo, hi - SPAN + 1 - (hi >= 7 ? 1 : 0))); h <= lo; h++) {
        let c = cost + (lo - h) * 0.05; // the index finger usually takes the lowest fret
        if (o.hand != null) c += (Math.abs(h - told) + Math.max(0, hi - told - SPAN + 1)) * T.told; // you told us where your hand was
        out.push({ pos, hand: h, dropped: t.dropped, cost: c, s });
      }
    }
    if (out.length) break; // the fullest version that fits wins
  }
  return out.sort((x, y) => x.cost - y.cost).slice(0, 40);
}

/** What it costs the hand to go from one way of playing to the next. */
function move(a, b, ha, gap, legato, o) {
  let cost = 0;
  if (b.hand === null) {
    // open strings only: the hand stays where it was; a long way up the neck it's a small reach back
    if (ha !== null && ha >= 5) cost += 0.1;
  } else if (ha !== null && b.hand !== ha) {
    const d = Math.abs(b.hand - ha);
    // a shift is a real move: worth it only when the notes ask for it; easier with time to spare
    cost += (T.shift + d * T.far) * (gap > 0.3 ? T.rest : 1);
  }
  cost += Math.abs(a.s - b.s) * T.string;
  let odd = 0;
  for (const p of a.pos) for (const q of b.pos) odd += unlikely(o.ways, p, q, o.open);
  cost += (T.next * odd * (gap > 1.5 ? 0.3 : 1)) / (a.pos.length * b.pos.length); // after a long rest it hardly matters where you were
  const one = a.pos.length === 1 && b.pos.length === 1;
  if (one && a.pos[0].s === b.pos[0].s && a.pos[0].f === b.pos[0].f) cost -= 0.3;
  // a hammer-on or pull-off stays on the string it started on
  if (legato && one && a.pos[0].s !== b.pos[0].s) cost += 5;
  return cost;
}

/**
 * Picks strings and frets for every event across the phrase (single notes and
 * chords), following one hand position through it: the hand stays put while the
 * notes fit under it and shifts only where a player would.
 * events: [{ t, dur, midi } | { t, dur, chord: [{ midi, amp }] }]; an event with pos (placed by you) keeps it.
 * Returns, per event, { pos: [{ s, f, midi }], dropped: [midi] } or null (out of range).
 */
export function fitShapes(events, { kind = 'guitar', tuning = [], capo = 0, maxFret = 24, hand = null } = {}) {
  const open = openStrings(kind, tuning, 0);
  const o = { capo, maxFret, hand, ways: waysFor(kind), open };
  const cands = events.map((ev) => {
    if (!ev.pos) return choices(ev, open, o);
    const fr = ev.pos.filter((p) => p.f > 0).map((p) => p.f);
    return [{ pos: ev.pos, hand: fr.length ? Math.max(1, Math.max(...fr) - SPAN + 1) : null, dropped: [], cost: 0, s: ev.pos.reduce((n, p) => n + p.s, 0) / ev.pos.length, pinned: true }];
  });
  // Each state is a way of playing plus where the hand ends up (open strings carry the hand over).
  const n = events.length;
  const states = [];
  for (let i = 0; i < n; i++) {
    let p = i - 1;
    while (p >= 0 && !cands[p].length) p--;
    const prev = p >= 0 ? states[p] : null;
    const gap = p >= 0 ? events[i].t - (events[p].t + (events[p].dur || 0)) : 0;
    const legato = events[i].attack === 'legato';
    const cur = [];
    const keyed = new Map();
    for (const c of cands[i]) {
      const add = (handAfter, total, back) => {
        const key = cands[i].indexOf(c) + ':' + handAfter;
        const had = keyed.get(key);
        if (had && had.total <= total) return;
        const st = { c, handAfter, total, back };
        if (had) cur[cur.indexOf(had)] = st;
        else cur.push(st);
        keyed.set(key, st);
      };
      if (!prev || !prev.length) {
        add(c.hand, c.cost, null);
        continue;
      }
      for (const ps of prev) {
        const v = ps.total + c.cost + move(ps.c, c, ps.handAfter, gap, legato, o);
        add(c.hand === null ? ps.handAfter : c.hand, v, ps);
      }
    }
    // keep the search small: the best few states per event
    cur.sort((x, y) => x.total - y.total);
    states.push(cur.slice(0, 60));
  }
  const out = new Array(n).fill(null);
  let i = n - 1;
  while (i >= 0 && !cands[i].length) i--;
  if (i < 0) return out;
  let st = states[i][0];
  out.cost = st.total;
  while (st) {
    out[i] = { pos: st.c.pos, dropped: st.c.dropped };
    st = st.back;
    i--;
    while (i >= 0 && !cands[i].length) i--;
  }
  return out;
}

/** Where the single notes go and what the whole of it costs the hand, for working out the strings (stiffness.js). */
export function placed(events, o) {
  const on = events.filter((e) => e.keep !== false && (e.chord || (e.midi !== null && e.midi !== undefined)));
  const fits = fitShapes(on, o);
  const by = new Map(on.map((e, i) => [e, fits[i]]));
  return { at: events.map((e) => { const f = by.get(e); return f && f.pos.length === 1 ? f.pos[0] : null; }), cost: fits.cost || 0 };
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

/**
 * How a note is played, as the chart says it, from what the edit screen keeps on a pick (ev.tech):
 * { bend: semitones, slide: frets, vibrato, mute, palm, harmonic, accent, tremolo, tap }. A slide is counted
 * in frets, so it goes with the note to another string. (Hammer-ons and pull-offs are ev.attack.)
 */
function played(ev, f, sus) {
  const k = ev.tech;
  if (!k) return null;
  const out = {};
  if (k.bend > 0 && f > 0) {
    out.bend = k.bend;
    const up = Math.max(0.05, Math.min(0.18, (sus || 0.3) * 0.4));
    // the bend you played, if it was heard; else up and held
    const heard = Array.isArray(ev.bend) && ev.bend.length > 3 ? ev.bend.filter((_, i, a) => i % Math.ceil(a.length / 10) === 0 || i === a.length - 1) : null;
    out.bends = (heard && Math.abs(Math.max(...heard.map((m) => m[1])) - k.bend) < 0.6 ? heard.map(([dt, d]) => ({ t: r3(ev.t + dt), step: Math.max(0, Math.round(d * 10) / 10) })) : [{ t: r3(ev.t), step: 0 }, { t: r3(ev.t + up), step: k.bend }]);
  }
  if (k.slide && f > 0 && f + k.slide > 0) out.slideTo = Math.min(24, f + k.slide);
  if (k.vibrato && f > 0) out.vibrato = 80;
  if (k.palm) out.palmMute = true;
  if (k.mute) out.mute = true;
  if (k.harmonic) out.harmonic = true;
  if (k.accent) out.accent = true;
  if (k.tremolo) out.tremolo = true;
  if (k.tap) out.tap = true;
  return out;
}
/** A held technique needs a note long enough to see it. */
const susOf = (ev) => (ev.dur >= 0.25 || (ev.tech && ev.dur >= 0.08 && (ev.tech.bend || ev.tech.slide || ev.tech.vibrato || ev.tech.tremolo)) ? r3(ev.dur) : 0);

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
    const sus = susOf(ev);
    if (fit.pos.length === 1) {
      const p = fit.pos[0];
      const n = { t: r3(ev.t), s: p.s, f: p.f, sus, ...played(ev, p.f, sus) };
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
    const ce = { t: r3(ev.t), chord: id, sus, strings: fit.pos.map((p) => ({ s: p.s, f: p.f, ...played(ev, p.f, sus) })).sort((a, b) => a.s - b.s) };
    if (ev.unsure || fit.dropped.length || (ev.maybe && ev.maybe.length)) ce.unsure = true;
    chordEvents.push(ce);
    handShapes.push({ chord: id, start: r3(ev.t), end: r3(ev.t + Math.max(ev.dur, 0.1)) });
  });
  // a string stops ringing when it's played again
  const next = new Array(6).fill(Infinity);
  for (const x of [...notes, ...chordEvents].sort((a, b) => b.t - a.t)) {
    const on = x.strings || [x];
    if (x.sus) {
      const room = Math.min(...on.map((p) => next[p.s])) - x.t;
      if (x.sus > room) x.sus = room > 0.12 ? r3(room - 0.02) : 0;
    }
    for (const p of on) next[p.s] = x.t;
  }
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
