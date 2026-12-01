/**
 * Chords: puts the two listeners together.
 *
 * Stagehand's own detector (transcribe.js) says when each pick happened, to
 * the millisecond, and which single note it was. Basic Pitch (basicpitch.js)
 * says which notes sounded together. At each pick we keep:
 *  - the detector's note (it's the more reliable one for single notes);
 *  - Basic Pitch's other notes that started with that pick, except a note
 *    sitting exactly on an overtone of another (an octave, an octave and a
 *    fifth, two octaves up): those are what an overtone looks like, so they're
 *    only kept when heard clearly. Otherwise they're listed as "maybe" for
 *    you to check, not charted;
 *  - only notes picked at this moment, not ones still ringing from before.
 * Which notes can be fingered together is decided later (tabfit.js), so a
 * new tuning re-decides it without listening again.
 */

import { struckNow } from './polyphony.js';

/** How clearly a note on another note's overtone must be heard to be charted. */
export const OVERTONE_AMP = 0.42;

/** Is `hi` exactly on an overtone of `lo` (octave, octave + fifth, two octaves…)? */
export function onOvertone(lo, hi) {
  const d = hi - lo;
  return [12, 19, 24, 28, 31, 36].includes(d);
}

/**
 * mono: transcribe() result (times are recording seconds); bp: basicpitch notes.
 * Returns events: single notes as before, chords as { …, chord: [{ midi, amp, dt }], maybe: [...] }.
 */
export function mergeChords(x, sr, mono, bp, { lowest = 28, highest = 100 } = {}) {
  const evs = mono.events.map((e) => ({ ...e }));
  // A slow strum can look like two picks: the second, landing mid-strum where no single
  // clear note is heard, is the same strum.
  for (let i = 1; i < evs.length; i++) {
    const p = evs[i - 1];
    const e = evs[i];
    if (!e.merged && !p.merged && e.t - p.t < 0.07 && (e.midi === null || !e.keep) && p.dur + p.t >= e.t - 0.002) {
      e.merged = true;
      e.keep = false;
      p.dur = Math.max(p.dur, e.t + e.dur - p.t);
    }
  }
  const anchors = evs.filter((e) => !e.merged && (e.keep || e.midi === null));
  const groups = new Map(anchors.map((e) => [e, []]));
  const loose = [];
  for (const n of bp) {
    // The pick this note belongs to: the nearest one, Basic Pitch hears a little late.
    let best = null;
    let bd = Infinity;
    for (const e of anchors) {
      const d = n.t - e.t;
      if (d < -0.05 || d > 0.07) continue;
      if (Math.abs(d) < bd) {
        bd = Math.abs(d);
        best = e;
      }
    }
    if (best) groups.get(best).push(n);
    else loose.push(n);
  }
  // Out of the instrument's range: not something you played on it.
  for (const e of evs) {
    if (e.keep && e.midi !== null && (e.midi < lowest || e.midi > highest)) {
      e.keep = false;
      e.unsure = { ...(e.unsure || {}), pitch: 'Out of your instrument’s range' };
      e.outOfRange = true;
    }
  }
  // A slow strum heard as two picks: new strings still arriving at the strum's own pace.
  let prev = null;
  for (const e of anchors) {
    const g = groups.get(e);
    if (prev) {
      const pg = groups.get(prev);
      const pAtt = pg.filter((n) => n.attack);
      const lastStart = pAtt.length ? Math.max(...pAtt.map((n) => n.t)) : -1;
      const first = g.length ? Math.min(...g.map((n) => n.t)) : Infinity;
      const fresh = g.some((n) => n.attack && !pg.some((q) => q.midi === n.midi));
      // …or the last string of a chord's strum, already heard with the chord.
      const tail = !g.length && pAtt.length >= 3 && e.midi !== null && pg.some((q) => q.midi === e.midi);
      if (e.t - prev.t < 0.16 && ((pAtt.length >= 2 && first - lastStart < 0.045 && fresh) || tail)) {
        pg.push(...g);
        groups.set(e, []);
        e.merged = true;
        e.keep = false;
        prev.dur = Math.max(prev.dur, e.t + e.dur - prev.t);
        continue;
      }
    }
    prev = e;
  }
  for (const [e, g] of groups) {
    if (e.merged) continue;
    // A note already ringing (heard starting earlier, still sounding) that doesn't get
    // louder here wasn't picked again: a ringing chord's level wobbles, that's all.
    if (e.keep && e.midi !== null && !g.some((n) => n.midi === e.midi && n.attack)) {
      const ringing = bp.some((n) => n.midi === e.midi && n.t < e.t - 0.03 && n.end > e.t);
      if (ringing && !struckNow(x, sr, Math.round(e.t * sr), [{ midi: e.midi }])[0]) {
        e.keep = false;
        e.unsure = { ...(e.unsure || {}), timing: 'Still ringing, not picked again' };
        continue;
      }
    }
    const cand = new Map();
    for (const n of g) {
      if (n.midi < lowest || n.midi > highest) continue;
      const c = cand.get(n.midi);
      if (!c || n.amp > c.amp) cand.set(n.midi, { midi: n.midi, amp: n.amp, end: n.end, bpT: n.t });
    }
    // A shadow under a note: a low note with no pick of its own (or weaker) sitting an
    // octave or more below another one heard here. That's how an overtone ghost looks from below.
    for (const c of [...cand.values()]) {
      const bpN = g.find((n) => n.midi === c.midi);
      const over = [...cand.values()].find((h) => h.midi > c.midi && onOvertone(c.midi, h.midi));
      if (over && (!(bpN && bpN.attack) || c.amp < over.amp * 0.8)) cand.delete(c.midi);
    }
    // The detector's own note stands when the chord listener heard nothing else, or heard it too
    // (two notes together can fool it into a low note that isn't there).
    if (e.keep && !e.outOfRange && e.midi !== null && (cand.size === 0 || cand.has(e.midi))) {
      const c = cand.get(e.midi);
      cand.set(e.midi, { midi: e.midi, amp: Math.max(0.6, c ? c.amp : 0), end: e.t + e.dur, own: true });
    }
    let list = [...cand.values()].sort((a, b) => a.midi - b.midi);
    // One clean note from the detector, and the rest all sit on its overtones: a single note.
    const own = list.find((c) => c.own);
    if (own && !(e.unsure && e.unsure.pitch) && list.every((c) => c === own || (c.midi > own.midi && onOvertone(own.midi, c.midi)))) {
      const extra = list.filter((c) => c !== own);
      if (extra.length) e.maybe = extra.map((m) => ({ midi: m.midi, amp: m.amp }));
      list = [own];
    }
    if (list.length < 2) {
      // One note: if only Basic Pitch heard it (the detector couldn't), it's a note, marked.
      if (!e.keep && list.length === 1 && list[0].amp >= 0.45) {
        e.midi = list[0].midi;
        e.keep = true;
        e.unsure = { pitch: 'Heard by the chord listener only' };
      }
      continue;
    }
    const keep = [];
    const maybe = [];
    // Still ringing from before, not picked now: its overtones don't get louder at this pick.
    const picked = struckNow(x, sr, Math.round(e.t * sr), list);
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c.own && !picked[i]) continue;
      // Sitting on an overtone of a lower note heard here: only real if heard clearly
      // (strength measured on test chords: real octaves 0.42 and up, overtones 0.41 and under).
      const parent = list.find((p) => p.midi < c.midi && onOvertone(p.midi, c.midi));
      if (parent && !c.own && (c.amp < OVERTONE_AMP || c.amp < parent.amp * 0.55)) maybe.push(c);
      else keep.push(c);
    }
    if (keep.length < 2) {
      if (maybe.length) e.maybe = maybe.map((m) => ({ midi: m.midi, amp: m.amp }));
      // The two listeners disagree on a single note: the chord listener heard a clear pick
      // of another note, so that's the note, marked for you to check.
      if (keep.length === 1 && !keep[0].own && e.midi !== keep[0].midi) {
        e.midi = keep[0].midi;
        e.cents = 0;
        e.keep = true;
        e.unsure = { ...(e.unsure || {}), pitch: 'The two listeners disagree' };
        delete e.bend;
      }
      continue;
    }
    e.chord = keep.map((c) => ({ midi: c.midi, amp: Math.round(c.amp * 100) / 100, ...(c.sep !== undefined ? { sep: c.sep } : {}) }));
    if (maybe.length) e.maybe = maybe.map((m) => ({ midi: m.midi, amp: m.amp }));
    e.midi = keep[0].midi;
    e.keep = true;
    // A chord rings until its strings stop (Basic Pitch hears that better than the level does).
    const end = Math.max(...keep.map((c) => c.end || 0));
    if (end > e.t + e.dur) e.dur = Math.round((end - e.t) * 10000) / 10000;
    if (e.unsure && e.unsure.pitch) delete e.unsure.pitch;
    if (e.unsure && !Object.keys(e.unsure).length) delete e.unsure;
    delete e.bend; // a chord's pitch line is several lines; not kept yet
  }
  return { ...mono, events: evs, loose: loose.length };
}
