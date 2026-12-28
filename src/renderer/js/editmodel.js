/**
 * The edit screen's rules (charteditor.js draws them): what each correction
 * does to a part's events. Pure, so every edit is tested on its own.
 *
 * An event is a pick: one note { t, dur, midi } or a chord { t, dur, chord: [{ midi }] }.
 * A note you placed on a string by hand keeps it: ev.pos = [{ s, f, midi }] (tabfit.js
 * honours it). How it's played is ev.tech (tabfit.js, played()) and ev.attack 'legato'.
 * Every edit marks the part edited, so a fresh analysis never overwrites it, and the
 * pick `touched`, so "more notes, fewer notes" leaves it alone.
 */
import { openStrings, fitShapes } from './tabfit.js';

const r3 = (x) => Math.round(x * 1000) / 1000;
const copy = (x) => JSON.parse(JSON.stringify(x));
export const midisOf = (ev) => (ev.chord ? ev.chord.map((c) => c.midi) : ev.midi == null ? [] : [ev.midi]);

/** The notes on screen: one per string per pick, with where they're played. */
export function flatten(events, o) {
  const live = events.map((e, i) => ({ e, i })).filter(({ e }) => e.keep !== false && midisOf(e).length);
  const fits = fitShapes(live.map(({ e }) => e), o);
  const out = [];
  live.forEach(({ e, i }, k) => {
    const pos = e.pos || (fits[k] && fits[k].pos) || [];
    for (const p of pos) out.push({ ev: i, t: e.t, dur: e.dur, s: p.s, f: p.f, midi: p.midi, unsure: !!e.unsure, c: e.c, tech: e.tech || null, legato: e.attack === 'legato' });
    // notes heard but not charted (an octave Stagehand wasn't sure of): offered to add
    for (const m of e.maybe || []) {
      const spot = freeSpot(m.midi, pos, o);
      if (spot) out.push({ ev: i, t: e.t, dur: e.dur, s: spot.s, f: spot.f, midi: m.midi, maybe: true });
    }
  });
  return out;
}

/** A string not used by this pick that plays `midi` within reach of the hand. */
function freeSpot(midi, pos, o) {
  const open = openStrings(o.kind, o.tuning || [], 0);
  const used = new Set(pos.map((p) => p.s));
  const hand = pos.filter((p) => p.f > 0).map((p) => p.f);
  const lo = hand.length ? Math.min(...hand) : 0;
  let best = null;
  open.forEach((om, s) => {
    const f = midi - om;
    if (used.has(s) || f < 0 || f > (o.maxFret || 24)) return;
    const d = f === 0 ? 0 : Math.abs(f - lo);
    if (!best || d < best.d) best = { s, f, d };
  });
  return best;
}

/** Everywhere on the neck this pitch can be played: [{ s, f }]. */
export function placesFor(midi, o) {
  return openStrings(o.kind, o.tuning || [], 0)
    .map((om, s) => ({ s, f: midi - om }))
    .filter((p) => p.f >= 0 && p.f <= (o.maxFret || 24));
}

/** Fixes every pick's strings as they are now, so editing one note doesn't move the others. */
function pin(events, o) {
  const flat = flatten(events, o).filter((n) => !n.maybe);
  for (const [i, e] of events.entries()) {
    if (e.pos || !midisOf(e).length) continue;
    const mine = flat.filter((n) => n.ev === i);
    if (mine.length) e.pos = mine.map((n) => ({ s: n.s, f: n.f, midi: n.midi }));
  }
}

function setNotes(ev, pos) {
  ev.pos = pos.map((p) => ({ s: p.s, f: p.f, midi: p.midi })).sort((a, b) => a.s - b.s);
  if (pos.length > 1) {
    ev.chord = pos.map((p) => ({ midi: p.midi, amp: 1, ...(ev.c !== undefined ? { c: ev.c } : {}) })).sort((a, b) => a.midi - b.midi);
    ev.midi = ev.chord[0].midi;
  } else {
    delete ev.chord;
    ev.midi = pos[0].midi;
  }
}

/**
 * One correction. events: the part's events (copied, never changed in place).
 * op: { kind: 'move'|'string'|'pitch'|'fret'|'spot'|'delete'|'add'|'length'|'checked'|'maybe'|'tech'|'times'|'paste'|'level'|'place', … }
 * Returns { events, picked?, error? } (an impossible edit is refused with a plain reason).
 */
export function edit(events0, op, o) {
  if (op.kind === 'place') return { events: place(events0, op.evs, op.hand, o) };
  if (op.kind === 'level') return { events: listenAt(events0, op.at) };
  const events = copy(events0);
  pin(events, o);
  const open = openStrings(o.kind, o.tuning || [], 0);
  const maxF = o.maxFret || 24;
  const ev = op.ev !== undefined ? events[op.ev] : null;
  const find = () => (ev && ev.pos ? ev.pos.findIndex((p) => p.s === op.s) : -1);
  if (ev) ev.touched = true;
  switch (op.kind) {
    case 'move': {
      ev.t = r3(Math.max(0, op.t));
      break;
    }
    case 'length': {
      ev.dur = r3(Math.max(0.05, op.dur));
      break;
    }
    case 'string': {
      // same pitch, another string
      const k = find();
      if (k < 0) return { events: events0, error: 'No note there' };
      const p = ev.pos[k];
      const f = p.midi - open[op.to];
      if (op.to < 0 || op.to >= open.length) return { events: events0, error: 'No string there' };
      if (f < 0 || f > maxF) return { events: events0, error: 'That note isn’t on that string' };
      if (ev.pos.some((q, j) => j !== k && q.s === op.to)) return { events: events0, error: 'That string is already played in this chord' };
      ev.pos[k] = { s: op.to, f, midi: p.midi };
      setNotes(ev, ev.pos);
      break;
    }
    case 'pitch': {
      // up or down a fret on the same string
      const k = find();
      if (k < 0) return { events: events0, error: 'No note there' };
      const p = ev.pos[k];
      const f = p.f + op.by;
      if (f < 0 || f > maxF) return { events: events0, error: f < 0 ? 'Already the open string' : 'Past the last fret' };
      ev.pos[k] = { s: p.s, f, midi: p.midi + op.by };
      setNotes(ev, ev.pos);
      break;
    }
    case 'fret': {
      const k = find();
      if (k < 0) return { events: events0, error: 'No note there' };
      if (op.f < 0 || op.f > maxF) return { events: events0, error: 'No such fret' };
      ev.pos[k] = { s: op.s, f: op.f, midi: open[op.s] + op.f };
      setNotes(ev, ev.pos);
      break;
    }
    case 'delete': {
      const k = find();
      if (k < 0) return { events: events0, error: 'No note there' };
      const was = ev.pos.splice(k, 1)[0];
      if (!ev.pos.length) {
        // something heard stays on the list as gone, so "more notes" doesn't bring it back
        if (ev.rt === undefined) events.splice(op.ev, 1);
        else {
          ev.pos = [was];
          ev.keep = false;
          ev.gone = true;
        }
      } else setNotes(ev, ev.pos);
      break;
    }
    case 'add': {
      // a new note: joins a pick within 30 ms (a chord), else a pick of its own
      const midi = open[op.s] + op.f;
      const near = events.findIndex((e) => e.keep !== false && midisOf(e).length && Math.abs(e.t - op.t) < 0.03);
      if (near >= 0) {
        const e = events[near];
        e.touched = true;
        if ((e.pos || []).some((p) => p.s === op.s)) return { events: events0, error: 'That string is already played there' };
        setNotes(e, [...(e.pos || []), { s: op.s, f: op.f, midi }]);
      } else {
        const e = { t: r3(op.t), dur: op.dur || 0.3, midi, keep: true, attack: 'pick', added: true };
        if (op.tech) e.tech = { ...op.tech };
        setNotes(e, [{ s: op.s, f: op.f, midi }]);
        events.push(e);
        events.sort((a, b) => a.t - b.t);
      }
      break;
    }
    case 'maybe': {
      // take a "maybe" note into the chord
      const m = (ev.maybe || []).findIndex((x) => x.midi === op.midi);
      if (m < 0) return { events: events0, error: 'Not offered here' };
      const spot = freeSpot(op.midi, ev.pos || [], o);
      if (!spot) return { events: events0, error: 'No free string for it' };
      ev.maybe.splice(m, 1);
      setNotes(ev, [...(ev.pos || []), { s: spot.s, f: spot.f, midi: op.midi }]);
      break;
    }
    case 'checked': {
      // you listened and it's right: no longer marked, and scored again
      delete ev.unsure;
      delete ev.maybe;
      break;
    }
    case 'spot': {
      // this note, there: any string, any fret
      const k = find();
      if (k < 0) return { events: events0, error: 'No note there' };
      if (op.f < 0 || op.f > maxF || !(op.to in open)) return { events: events0, error: 'No such fret' };
      if (ev.pos.some((q, j) => j !== k && q.s === op.to)) return { events: events0, error: 'That string is already played in this chord' };
      ev.pos[k] = { s: op.to, f: op.f, midi: open[op.to] + op.f };
      setNotes(ev, ev.pos);
      break;
    }
    case 'tech': {
      // how it's played: { set: { vibrato: true, bend: 1, slide: 2, legato: true … } }; a falsy value takes it off
      // an open string can't be bent, slid or shaken: the same note, held down somewhere else
      if (op.set.bend || op.set.slide || op.set.vibrato) {
        for (const p of ev.pos || []) {
          if (p.f) continue;
          const spot = placesFor(p.midi, o).filter((q) => q.f > 0 && !ev.pos.some((x) => x.s === q.s)).sort((a, b) => a.f - b.f)[0];
          if (!spot) return { events: events0, error: 'That’s an open string: it can only ring' };
          p.s = spot.s;
          p.f = spot.f;
        }
        if (ev.pos) setNotes(ev, ev.pos);
      }
      for (const [k, v] of Object.entries(op.set)) {
        if (k === 'legato') {
          ev.attack = v ? 'legato' : 'pick';
          continue;
        }
        ev.tech = ev.tech || {};
        if (v) ev.tech[k] = v;
        else delete ev.tech[k];
        if (v && k === 'bend') delete ev.tech.slide;
        if (v && k === 'slide') delete ev.tech.bend;
        if (v && k === 'mute') ev.tech = { mute: true, ...(ev.tech.accent ? { accent: true } : {}) };
        else if (v && k !== 'accent') delete ev.tech.mute;
      }
      if (ev.tech && !Object.keys(ev.tech).length) delete ev.tech;
      if (ev.unsure && ev.unsure.technique) {
        delete ev.unsure.technique;
        if (!Object.keys(ev.unsure).length) delete ev.unsure;
      }
      return { events, picked: (ev.pos || []).map((p) => ({ ev: op.ev, s: p.s })) };
    }
    case 'times': {
      // several picks to new times at once: { list: [{ ev, t }] }
      for (const x of op.list) {
        events[x.ev].t = r3(Math.max(0, x.t));
        events[x.ev].touched = true;
      }
      break;
    }
    case 'paste': {
      // what copyOf() took, from op.at on
      const born = [];
      for (const it of op.items) {
        const t = r3(Math.max(0, op.at + it.dt));
        const e = events.find((x) => x.keep !== false && !born.includes(x) && midisOf(x).length && Math.abs(x.t - t) < 0.03);
        const pos = it.pos.map((p) => ({ s: p.s, f: p.f, midi: open[p.s] + p.f }));
        if (e) {
          e.touched = true;
          setNotes(e, [...(e.pos || []).filter((p) => !pos.some((q) => q.s === p.s)), ...pos]);
          born.push(e);
          continue;
        }
        const n = { t, dur: it.dur, keep: true, attack: it.attack || 'pick', added: true, ...(it.tech ? { tech: { ...it.tech } } : {}) };
        setNotes(n, pos);
        events.push(n);
        born.push(n);
      }
      events.sort((a, b) => a.t - b.t);
      return { events, picked: born.flatMap((e) => e.pos.map((p) => ({ ev: events.indexOf(e), s: p.s }))) };
    }
    default:
      return { events: events0, error: 'Unknown edit' };
  }
  return { events };
}

/** The picked notes, to paste: timed from the first one. picked: [{ ev, s }]. */
export function copyOf(events, picked, o) {
  const flat = flatten(events, o).filter((n) => !n.maybe && picked.some((p) => p.ev === n.ev && p.s === n.s));
  if (!flat.length) return [];
  const t0 = Math.min(...flat.map((n) => n.t));
  const by = new Map();
  for (const n of flat) {
    if (!by.has(n.ev)) by.set(n.ev, { dt: r3(n.t - t0), dur: n.dur, attack: events[n.ev].attack || 'pick', tech: n.tech ? { ...n.tech } : null, pos: [] });
    by.get(n.ev).pos.push({ s: n.s, f: n.f });
  }
  return [...by.values()].sort((a, b) => a.dt - b.dt);
}

/**
 * More notes or fewer: charts everything heard at least this surely (at: 0–1). Picks you
 * touched, added or took out stay as you left them. Needs events from the guitar ear
 * (guitarear.js), which says how sure it was of each note (c).
 */
export function listenAt(events0, at, sure = 0.7) {
  return copy(events0).map((e) => {
    if (e.touched || e.gone || e.added || e.c === undefined) return e;
    const all = [...(e.chord || [{ midi: e.midi, c: e.c }]), ...(e.quiet || [])];
    const say = all.filter((n) => (n.c ?? e.c) >= at).sort((a, b) => a.midi - b.midi);
    const rest = all.filter((n) => (n.c ?? e.c) < at);
    const had = e.keep === false ? '' : midisOf(e).join();
    if (!say.length) return { ...e, keep: false, soft: true };
    if (say.map((n) => n.midi).join() !== had) delete e.pos;
    e.keep = true;
    e.midi = say[0].midi;
    e.c = Math.min(...say.map((n) => n.c ?? e.c));
    if (say.length > 1) {
      e.chord = say.map((n) => ({ midi: n.midi, amp: n.amp ?? n.c, c: n.c }));
      delete e.bend;
    } else delete e.chord;
    if (rest.length) e.quiet = rest.map((n) => ({ midi: n.midi, c: n.c }));
    else delete e.quiet;
    const u = { ...(e.unsure || {}) };
    delete u.pitch;
    if (e.c < sure) u.pitch = say.length > 1 ? 'One of these was heard faintly' : 'Heard faintly';
    if (Object.keys(u).length) e.unsure = u;
    else delete e.unsure;
    return e;
  });
}

/**
 * Moves notes to where your hand is: every pick in `evs` (all when null) is placed
 * afresh around fret `hand` (0: open strings and low frets, null: Stagehand picks),
 * even ones you placed by hand. The others stay exactly where they are.
 */
export function place(events0, evs, hand, o) {
  const events = copy(events0);
  pin(events, o);
  const pick = evs ? new Set(evs) : null;
  for (const [i, e] of events.entries()) if (!pick || pick.has(i)) delete e.pos;
  pin(events, { ...o, hand });
  return events;
}

/** Where your hand sat in the notes you placed: the middle fret of their box (null: open, or none placed). */
export function handOf(events) {
  const fr = events.filter((e) => e.pos && e.keep !== false).flatMap((e) => e.pos.map((p) => p.f)).filter((f) => f > 0).sort((a, b) => a - b);
  if (fr.length < 3) return null;
  const mid = fr[Math.floor(fr.length / 2)];
  return mid <= 3 ? 0 : Math.max(1, mid - 1);
}

/** What the chart sounds like, note by note, for playing it back: [{ t, dur, midi, … how it's played }]. */
export function soundsOf(events) {
  const out = [];
  for (const e of events) {
    if (e.keep === false) continue;
    const k = e.tech || {};
    for (const m of midisOf(e))
      out.push({
        t: e.t,
        dur: k.mute || k.palm ? Math.min(0.16, e.dur || 0.16) : Math.max(0.12, e.dur || 0.25),
        midi: m,
        ...(k.mute ? { mute: true } : {}),
        ...(k.bend ? { bend: k.bend } : {}),
        ...(k.slide ? { slideTo: m + k.slide } : {}),
        ...(e.attack === 'legato' ? { legato: true } : {}),
      });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** The chart, played on a plucked string (Karplus–Strong), into L/R at `rate` from song time `from`. */
export function synth(notes, from, seconds, rate, gain = 0.32) {
  const n = Math.ceil(seconds * rate);
  const out = new Float32Array(n);
  let seed = 1;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
  for (const nt of notes) {
    const start = Math.round((nt.t - from) * rate);
    if (start >= n) continue;
    const hz = 440 * 2 ** ((nt.midi - 69) / 12);
    const L = Math.max(2, Math.round(rate / hz));
    const buf = new Float32Array(L);
    for (let k = 0; k < L; k++) buf[k] = rnd();
    for (let k = 1; k < L; k++) buf[k] = 0.5 * buf[k] + 0.5 * buf[k - 1]; // a softer pick
    const len = Math.round((nt.dur + 0.08) * rate);
    const rel = Math.round(0.06 * rate);
    let p = 0;
    for (let i = 0; i < len; i++) {
      const j = start + i;
      const a = buf[p];
      buf[p] = 0.996 * 0.5 * (a + buf[(p + 1) % L]);
      p = (p + 1) % L;
      if (j < 0 || j >= n) continue;
      const g = i > len - rel ? (len - i) / rel : 1;
      out[j] += a * gain * g;
    }
  }
  return out;
}
