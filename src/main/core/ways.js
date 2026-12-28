'use strict';
/**
 * How players get around the neck, learned from charts: after this string and
 * fret, which string and fret comes next? Charts made by people already know;
 * this counts it up. src/renderer/js/ways.js reads the counts when a riff's notes
 * are placed on the neck. Pure: no files here.
 */
const STR = 6;
const FR = 25; // frets 0–24
const NP = STR * FR;
const OPEN = { guitar: [40, 45, 50, 55, 59, 64], bass: [28, 33, 38, 43] };
const CAP = 6; // one song's loop says a thing at most this many times

const id = (s, f) => s * FR + Math.min(FR - 1, f);
/** From one place to the next, wherever it is on the neck: strings, frets, and whether either is open. */
const stepId = (s1, f1, s2, f2) => ((s2 - s1 + 5) * 49 + (Math.min(24, f2) - Math.min(24, f1) + 24)) * 4 + (f1 ? 0 : 2) + (f2 ? 0 : 1);

function newWays() {
  return { songs: 0, pair: new Float64Array(NP * NP), step: new Float64Array(11 * 49 * 4), shape: {} };
}

/** The picks of a chart (sng.js or xmlarr.js toTab): [{ t, pos: [[s, f, midi]] }] in order. */
function picksOf(tab, kind) {
  const open = (OPEN[kind] || OPEN.guitar).map((m, s) => m + (Number((tab.tuning || [])[s]) || 0));
  const at = new Map();
  const put = (t, s, f, muted) => {
    if (muted || s >= open.length || f < 0 || f > 24) return;
    const k = Math.round(t * 1000);
    if (!at.has(k)) at.set(k, { t, pos: [] });
    const p = at.get(k).pos;
    if (!p.some((q) => q[0] === s)) p.push([s, f, open[s] + f]);
  };
  for (const n of tab.notes || []) put(n.t, n.s, n.f, n.mute);
  for (const c of tab.chordEvents || []) {
    const shape = (tab.chords || [])[c.chord];
    if (c.strings && c.strings.length) for (const n of c.strings) put(c.t, n.s, n.f, n.mute);
    else if (shape && shape.frets) shape.frets.forEach((f, s) => f >= 0 && put(c.t, s, f, false));
  }
  return [...at.values()].filter((e) => e.pos.length).sort((a, b) => a.t - b.t);
}

/** A chord by its pitches, and one way of holding it: "0.7.12" → "012/111" (strings, low note first; 0 for an open one). */
const chordKey = (pos) => {
  const m = pos.map((p) => p[2]).sort((a, b) => a - b);
  return m.map((v) => v - m[0]).join('.');
};
const holding = (pos) => {
  const q = [...pos].sort((a, b) => a[2] - b[2]);
  return `${q.map((p) => p[0]).join('')}/${q.map((p) => (p[1] ? 1 : 0)).join('')}`;
};

/** Counts one song's picks in. */
function teach(W, picks) {
  const seen = new Map();
  const count = (k, w) => {
    const c = (seen.get(k) || 0) + w;
    seen.set(k, c);
    return c <= CAP;
  };
  let prev = null;
  for (const e of picks) {
    const ps = e.pos;
    if (ps.length > 1) {
      const k = chordKey(ps);
      const v = holding(ps);
      if (count(`${k}|${v}|${Math.min(...ps.map((p) => p[2]))}`, 1)) {
        const m = W.shape[k] || (W.shape[k] = {});
        m[v] = (m[v] || 0) + 1;
      }
    }
    if (prev && e.t - prev.t < 2) {
      const w = 1 / (prev.pos.length * ps.length);
      for (const [s1, f1] of prev.pos) for (const [s2, f2] of ps) {
        const k = id(s1, f1) * NP + id(s2, f2);
        if (!count(k, w)) continue;
        W.pair[k] += w;
        W.step[stepId(s1, f1, s2, f2)] += w;
      }
    }
    prev = e;
  }
  W.songs++;
  return W;
}

/** Small enough to keep in a file: whole quarters, gaps between the filled places. least: leave rarer ones out. */
function pack(W, least = 0.25) {
  const thin = (a) => {
    const out = [];
    let last = 0;
    a.forEach((v, i) => {
      const q = Math.round(v * 4);
      if (q < least * 4 || !q) return;
      out.push(i - last, q);
      last = i;
    });
    return out;
  };
  const shape = {};
  for (const [k, m] of Object.entries(W.shape)) {
    const keep = Object.entries(m).filter(([, n]) => n >= Math.max(1, least * 2));
    if (keep.length) shape[k] = Object.fromEntries(keep);
  }
  return { v: 1, songs: W.songs, pair: thin(W.pair), step: thin(W.step), shape };
}

/** The other way round; adds onto `into` if given. */
function unpack(p, into = newWays()) {
  if (!p || p.v !== 1) return into;
  const fill = (list, a) => {
    let i = 0;
    for (let k = 0; k + 1 < list.length; k += 2) {
      i += list[k];
      if (i >= 0 && i < a.length) a[i] += list[k + 1] / 4;
    }
  };
  fill(p.pair || [], into.pair);
  fill(p.step || [], into.step);
  for (const [k, m] of Object.entries(p.shape || {})) {
    const to = into.shape[k] || (into.shape[k] = {});
    for (const [v, n] of Object.entries(m)) to[v] = (to[v] || 0) + n;
  }
  into.songs += p.songs || 0;
  return into;
}

module.exports = { newWays, picksOf, teach, pack, unpack, NP, id, stepId };
