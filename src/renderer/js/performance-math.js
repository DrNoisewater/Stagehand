/** Deterministic helpers shared by the UI and tests. */
export function bendValue(note, time) {
  const pts = note.bends || [];
  if (!pts.length) return (note.bend || 0) * Math.min(1, Math.max(0, (time-note.t)/Math.max(.08,(note.sus||.3)*.3)));
  // bend times are song times; some charts give them from the note's start. Only the
  // latter can end before the note begins (a point a hair early is just rounding)
  const relative = pts[pts.length-1].t < note.t-.05;
  let t=note.t, v=0;
  for (const p of pts) {
    const next=relative ? note.t+p.t : p.t;
    if(time<=next) return next<=t ? p.step : v+(p.step-v)*Math.max(0,(time-t)/(next-t));
    t=next;v=p.step;
  }
  return v;
}
export function scoreHit(run, hit) {
  run.combo = hit ? run.combo+1 : 0;
  run.multiplier = Math.min(4,1+Math.floor(run.combo/10));
  run.points += hit ? 100*run.multiplier : 0;
  run.bestCombo=Math.max(run.bestCombo,run.combo);
  return run;
}

/** The biggest bend in a note's curve (steps; 2 = a whole tone). */
export function maxBendOf(note) {
  return note.bends && note.bends.length ? Math.max(...note.bends.map((p) => p.step)) : note.bend || 0;
}

/**
 * Links each note held on from the one before (Rocksmith "linkNext": pick once,
 * then bend, slide or shake it) to its parent, so the parent's gem can show
 * everything you'll do while holding it. Sets note.chain = [later notes] on parents.
 * @param {Array<{t:number, notes:object[]}>} targets in time order
 */
export function linkChains(targets) {
  for (const tg of targets) for (const nt of tg.notes) nt.chain = nt.parent = nt._tech = nt._b0 = undefined; // (safe to run again)
  const open = new Map(); // string -> parent still being held
  for (const tg of targets) {
    for (const nt of tg.notes) {
      const par = open.get(nt.s);
      if (nt.linked && par) {
        (par.chain || (par.chain = [])).push(nt);
        nt.parent = par;
        if (!nt.linkNext) open.delete(nt.s);
        continue;
      }
      if (nt.linkNext) open.set(nt.s, nt.parent || nt);
      else open.delete(nt.s);
    }
  }
}

/**
 * Everything a gem should say about how to play it, its held-on notes included:
 * { bend: biggest bend, release: comes back down, pre: already bent when picked,
 *   vibrato, slide: 'up'|'down'|null }.
 */
export function noteTech(note) {
  const all = [note, ...(note.chain || [])];
  let bend = 0;
  let release = false;
  let pre = false;
  for (const n of all) {
    const m = maxBendOf(n);
    if (m > bend) bend = m;
  }
  if (bend > 0) {
    // the whole curve over the held notes, in order
    const pts = [];
    for (const n of all) {
      if (n.bends && n.bends.length) for (const p of n.bends) pts.push(p.step);
      else if (n.bend) pts.push(n.bend);
    }
    const first = note.bends && note.bends.length ? note.bends[0] : null;
    pre = !!first && first.step >= 0.5 && Math.abs(first.t - note.t) < 0.03;
    release = pts.length > 1 && pts[pts.length - 1] <= bend - 0.5;
  }
  const vibrato = all.some((n) => n.vibrato);
  const last = all[all.length - 1];
  const to = last.slideTo !== undefined ? last.slideTo : last.slideUnpitchTo;
  const slide = to === undefined || to === last.f ? null : to > last.f ? 'up' : 'down';
  return { bend, release, pre, vibrato, slide };
}

/**
 * The bend a note starts at. A note held on from the one before (linkNext) starts
 * where that one left off: a bend picked once and then held (often with vibrato on
 * the held part) stays bent, even when the chart doesn't repeat the bend on it.
 */
export function bendStart(note) {
  if (note._b0 !== undefined) return note._b0;
  let v = 0;
  const par = note.parent;
  if (note.linked && par && par.chain) {
    const all = [par, ...par.chain];
    const i = all.indexOf(note);
    const prev = i > 0 ? all[i - 1] : null;
    if (prev) v = heldBend(prev, Math.max(prev.t, note.t - 0.001));
  }
  note._b0 = v;
  return v;
}

/** Like bendValue, but a held-on note carries on from the bend it was left at. */
export function heldBend(note, time) {
  const b0 = note.linked && note.parent ? bendStart(note) : 0;
  const pts = note.bends || [];
  if (!pts.length) {
    if (!note.bend) return b0;
    const k = Math.min(1, Math.max(0, (time - note.t) / Math.max(0.08, (note.sus || 0.3) * 0.3)));
    return b0 + (note.bend - b0) * k;
  }
  const relative = pts[pts.length - 1].t < note.t - 0.05;
  let t = note.t;
  let v = b0;
  for (const p of pts) {
    const next = relative ? note.t + p.t : p.t;
    if (time <= next) return next <= t ? p.step : v + (p.step - v) * Math.max(0, (time - t) / (next - t));
    t = next;
    v = p.step;
  }
  return v;
}

/**
 * Vibrato as what it is: the pitch going up and down a little, about 5.5 times a second. On a
 * straight note it pushes up and comes back; on a bent note it eases down from the bend and up
 * again. 4.60: charts say how strong it is (Rocksmith's 40, 80 or 120): `wide` is how far it
 * moves in half steps, `hz` how fast (a wide one is slower).
 */
export const VIBRATO_HZ = 5.5;
export const VIB = { 1: { hz: 5.8, wide: 0.3 }, 2: { hz: VIBRATO_HZ, wide: 0.5 }, 3: { hz: 4.8, wide: 0.9 } };
export const vibOf = (note) => VIB[note.vib] || VIB[2];

/** How far into a push the vibrato is at song time `time`: 0 at rest, 1 at the top. */
export function vibPulse(note, time) {
  if (!note.vibrato || note.f === 0) return 0;
  const age = time - note.t;
  if (age <= 0) return 0;
  return ((1 - Math.cos(age * Math.PI * 2 * vibOf(note).hz)) / 2) * Math.min(1, age / 0.12);
}

/** The vibrato's part of the pitch, in half steps, on a note bent to `bend`. */
export function vibratoAt(note, time, bend) {
  return (bend >= 0.75 ? -1 : 1) * vibOf(note).wide * vibPulse(note, time);
}

/** The pitch drawn for a note at a time: its (held) bend plus its vibrato. */
export function drawnBend(note, time) {
  const b = heldBend(note, time);
  return b + vibratoAt(note, time, b);
}

/**
 * Tremolo picking: pick strokes a second. A chart only says "as fast as you can", so this is the
 * even split of the beat nearest 12 strokes a second (sixteenths, triplets or thirty-seconds,
 * whichever fits the song's tempo at that spot).
 */
export function tremoloRate(beats, time) {
  const B = beats || [];
  let i = 0;
  while (i < B.length - 2 && B[i + 1].t <= time) i++;
  const len = B.length > 1 ? B[i + 1].t - B[i].t : 0.5;
  if (!(len > 0.1 && len < 3)) return 12;
  let best = 12;
  let off = Infinity;
  for (const n of [2, 3, 4, 6, 8, 12, 16]) {
    const d = Math.abs(Math.log(n / len / 12));
    if (d < off) {
      off = d;
      best = n / len;
    }
  }
  return best;
}

/**
 * Rakes and sweeps. Charts don't name them: a rake is dead strings brushed one after another
 * into a note, a sweep is four or more notes, one a string, in one go. Both are ONE move of the
 * pick, so the first target gets rake = { kind: 'rake'|'sweep', down, list: [targets] } and the
 * highway joins them up instead of showing a pile of separate notes.
 */
export function markRakes(targets) {
  const T = targets || [];
  for (const x of T) x.rake = undefined;
  const one = (x) => x && x.notes.length === 1 && !x.linked;
  for (let i = 0; i < T.length; i++) {
    if (!one(T[i])) continue;
    const list = [T[i]];
    let dir = 0;
    for (let j = i + 1; j < T.length; j++) {
      const a = list[list.length - 1];
      const b = T[j];
      if (!one(b) || b.t - a.t > (a.notes[0].mute ? 0.1 : 0.13) || b.t - a.t < 0.005) break;
      const d = b.notes[0].s - a.notes[0].s;
      if (Math.abs(d) !== 1 || (dir && d !== dir)) break;
      dir = d;
      list.push(b);
      if (a.notes[0].mute && !b.notes[0].mute) break; // it lands here
    }
    const dead = list.filter((x) => x.notes[0].mute).length;
    const lands = !list[list.length - 1].notes[0].mute;
    const kind = dead >= 2 && lands && dead === list.length - 1 ? 'rake' : dead === 0 && list.length >= 4 ? 'sweep' : null;
    if (!kind) continue;
    T[i].rake = { kind, down: dir > 0, list };
    i += list.length - (kind === 'sweep' ? 2 : 1); // (a sweep's top note can start the way back)
  }
  return T;
}

/** A bend's height the way players write it: ½, full, 1½ … (b in half steps). */
export function bendLabel(b0) {
  const b = Math.round(b0 * 2) / 2;
  return { 0.5: '¼', 1: '½', 1.5: '¾', 2: 'full', 2.5: '1¼', 3: '1½', 3.5: '1¾', 4: '2' }[b] || `${b / 2}`;
}
