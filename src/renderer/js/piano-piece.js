// 4.61: sheet music as something to play. A piece (src/main/core/piece.js: a MIDI or MusicXML file, or one from
// the library) becomes the same thing the Pianist makes from a song: notes per level on a ruler of beats, chord
// names, words, pedal. Its ruler is finer (24 steps a beat), so triplets and 32nds sit exactly where they're written.
import { bestChord, chordName, findKey, noteName } from './piano-arrange.js';

const pc = (m) => ((m % 12) + 12) % 12;

/** What the simpler levels leave out. gap: the shortest time (seconds) between two strikes of one hand; keys: the most it presses at once. */
const SIMPLER = {
  hard: { R: { gap: 0.11, keys: 3 }, L: { gap: 0.16, keys: 3 } },
  medium: { R: { gap: 0.2, keys: 2 }, L: { gap: 0.38, keys: 2 } },
  easy: { R: { gap: 0.3, keys: 1 }, L: { gap: 0.9, keys: 1 } },
};

/** Steps ↔ seconds through the piece's tempo changes, and its bars. `lead`: steps of silence before the music (you're counted in). */
export function pieceGrid(piece, lead = 0) {
  const div = piece.div;
  const tempo = (piece.tempo.length ? piece.tempo : [[0, 100]]).map(([k, q], i) => [i ? k + lead : 0, q]);
  const segs = [];
  let t = 0;
  tempo.forEach(([k, q], i) => {
    const per = 60 / q / div; // seconds a step
    segs.push({ k, t, per });
    const next = tempo[i + 1];
    if (next) t += (next[0] - k) * per;
  });
  const find = (test) => {
    let a = 0;
    let b = segs.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (test(segs[m])) a = m;
      else b = m - 1;
    }
    return segs[a];
  };
  const timeOf = (k) => {
    const s = find((x) => x.k <= k);
    return s.t + (k - s.k) * s.per;
  };
  const stepOf = (x) => {
    const s = find((y) => y.t <= x);
    return s.k + (x - s.t) / s.per;
  };
  const steps = piece.end + lead;
  const sigs = (piece.sigs.length ? piece.sigs : [[0, 4, 4, 0]]).map(([k, a, b, bar]) => [k + lead, a, b, bar || 0]);
  if (lead) sigs.unshift([0, sigs[0][1], sigs[0][2], 0]); // (you're counted in on whole bars, even before a pickup)
  const keys = piece.keys && piece.keys.length ? piece.keys.map(([k, f, m], i) => [i ? k + lead : 0, f, m]) : [[0, piece.key ? piece.key.fifths : 0, piece.key && piece.key.minor]];
  let ki = 0;
  const bars = [];
  for (let i = 0, k = 0; k < steps && bars.length < 4000; ) {
    while (sigs[i + 1] && sigs[i + 1][0] <= k) i++;
    const [, a, b, odd] = sigs[i];
    const full = Math.max(1, Math.round((a * div * 4) / b));
    const len = odd || full;
    const stop = sigs[i + 1] ? Math.min(sigs[i + 1][0], k + len) : k + len;
    while (keys[ki + 1] && keys[ki + 1][0] <= k + 1) ki++;
    const compound = a % 3 === 0 && a > 3 && b >= 8;
    bars.push({ k0: k, k1: stop, beats: a, sig: [a, b], beat: compound ? (div * 12) / b : (div * 4) / b, pickup: k === lead && stop - k < full, key: { fifths: keys[ki][1], minor: !!keys[ki][2] } });
    k = stop;
  }
  const barAt = (k) => {
    let a = 0;
    let b = bars.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (bars[m].k0 <= k) a = m;
      else b = m - 1;
    }
    return a;
  };
  return { tpb: div, timeOf, stepOf, bars, barAt, q: (x) => Math.round(stepOf(x)), steps: bars.length ? bars[bars.length - 1].k1 : steps };
}

/** How strong a step is in its bar: the first beat, then the beats, then their halves, quarters and thirds. */
function weight(k, bar, div) {
  const p = k - bar.k0;
  if (!p) return 5;
  if (p % bar.beat === 0) return bar.sig[0] === 4 && p === bar.beat * 2 ? 4.5 : 4;
  if (p % (div / 2) === 0) return 3;
  if (p % (div / 3) === 0 || p % (div / 4) === 0) return 2;
  return 1;
}

/** One hand made simpler: fewer strikes (the strong ones stay), fewer keys (the outside ones stay). */
function simpler(notes, hand, rule, grid) {
  const at = new Map();
  for (const n of notes) if (n.hand === hand) (at.get(n.k) || at.set(n.k, []).get(n.k)).push(n);
  const rows = [...at].sort((a, b) => a[0] - b[0]).map(([k, list]) => {
    list.sort((a, b) => (hand === 'R' ? b.midi - a.midi : a.midi - b.midi));
    // a high (or, in the left hand, a low) note stands out, and so does a long one
    const w = weight(k, grid.bars[grid.barAt(k)], grid.tpb) + Math.min(1.5, list[0].d);
    return { k, t: list[0].t, w, list };
  });
  // take the strongest first; a strike goes in where there's room for it
  const kept = [];
  const taken = [];
  const free = (t) => {
    let a = 0;
    let b = taken.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (taken[m] < t) a = m + 1;
      else b = m;
    }
    if ((a < taken.length && taken[a] - t < rule.gap * 0.95) || (a > 0 && t - taken[a - 1] < rule.gap * 0.95)) return -1;
    return a;
  };
  for (const r of [...rows].sort((a, b) => b.w - a.w || a.k - b.k)) {
    const i = free(r.t);
    if (i < 0) continue;
    taken.splice(i, 0, r.t);
    kept.push(r);
  }
  kept.sort((a, b) => a.k - b.k);
  const out = [];
  kept.forEach((r, i) => {
    const next = kept[i + 1];
    r.list.slice(0, rule.keys).forEach((n) => {
      // notes left out are held through, so the line stays joined up
      let len = n.len;
      let d = n.d;
      const gone = rows.find((x) => x.k > r.k && x.k <= n.k + n.len + 1);
      if (gone && next && gone.k < next.k) (len = Math.max(len, Math.min(next.k - n.k, grid.tpb * 4))), (d = Math.max(d, grid.timeOf(n.k + len) - n.t - 0.02));
      if (next && rule.keys === 1) (len = Math.min(len, next.k - n.k)), (d = Math.min(d, next.t - n.t));
      out.push({ ...n, len, d });
    });
  });
  return out;
}

/** The chord names over the staff, read beat by beat from everything that sounds. */
function chordsOf(notes, grid, fifths) {
  const out = [];
  for (const bar of grid.bars) {
    const cells = Math.max(1, Math.round((bar.k1 - bar.k0) / bar.beat));
    for (let i = 0; i < cells; i++) out.push({ k: bar.k0 + i * bar.beat, k1: Math.min(bar.k1, bar.k0 + (i + 1) * bar.beat), w: new Array(12).fill(0), low: null });
  }
  let from = 0;
  for (const n of notes) {
    while (from < out.length && out[from].k1 <= n.k) from++;
    for (let i = from; i < out.length && out[i].k < n.k + n.len; i++) {
      const c = out[i];
      const over = Math.min(n.k + n.len, c.k1) - Math.max(n.k, c.k);
      if (over <= 0) continue;
      // a note struck on the beat says more about the chord than one passing by
      c.w[pc(n.midi)] += over * (n.k <= c.k ? 1.4 : 0.8);
      if (!c.low || n.midi < c.low) c.low = n.midi;
    }
  }
  const named = [];
  for (const c of out) {
    const b = bestChord(c.w, c.low ? pc(c.low) : null);
    if (!b) continue;
    const last = named[named.length - 1];
    if (last && last.k + last.len === c.k && (last.root === b.root && last.q === b.q)) last.len = c.k1 - last.k;
    else named.push({ k: c.k, len: c.k1 - c.k, t: grid.timeOf(c.k), root: b.root, q: b.q, pcs: b.pcs, name: chordName(b, fifths) });
  }
  return named;
}

/** A piece as the piano part keys.js plays: { grid, key, chords, feel, levels, sources, words, pedals, ticks }. */
export function pieceArrangement(piece) {
  const lead = piece.lead || 0;
  const grid = pieceGrid(piece, lead);
  const all = [];
  for (let i = 0; i < piece.notes.length; i += 5) {
    const k = piece.notes[i] + lead;
    const len = piece.notes[i + 1];
    const t = grid.timeOf(k);
    all.push({ k, len, t, d: Math.max(0.05, grid.timeOf(k + len) - t), midi: piece.notes[i + 2], hand: piece.notes[i + 3] ? 'R' : 'L', role: 'chord', from: 'score', vel: piece.notes[i + 4] });
  }
  all.sort((a, b) => a.k - b.k || a.midi - b.midi);
  // the tune is the right hand's top line, the bass the left hand's bottom one; a key struck again is let go first
  const top = new Map();
  const low = new Map();
  const last = new Map();
  for (const n of all) {
    if (n.hand === 'R' && (!top.has(n.k) || top.get(n.k).midi < n.midi)) top.set(n.k, n);
    if (n.hand === 'L' && (!low.has(n.k) || low.get(n.k).midi > n.midi)) low.set(n.k, n);
    const p = last.get(n.midi);
    if (p && p.t + p.d > n.t - 0.03) p.d = Math.max(0.03, Math.min(p.d, n.t - 0.03 - p.t));
    last.set(n.midi, n);
  }
  for (const n of top.values()) n.role = 'melody';
  for (const n of low.values()) n.role = 'bass';
  const words = (piece.words || []).map(([k, text]) => ({ k: k + lead, text }));
  for (const w of words) if (top.has(w.k)) top.get(w.k).word = w.text;

  let key;
  if (piece.key) {
    const f = piece.key.fifths;
    const tonic = (((f * 7 + (piece.key.minor ? 9 : 0)) % 12) + 12) % 12;
    key = { tonic, minor: !!piece.key.minor, fifths: f, name: `${noteName(tonic, f)} ${piece.key.minor ? 'minor' : 'major'}` };
  } else {
    const w = new Array(12).fill(0);
    for (const n of all) w[pc(n.midi)] += n.len;
    key = findKey(w);
  }

  const levels = { expert: all };
  for (const [id, rule] of Object.entries(SIMPLER)) levels[id] = [...simpler(all, 'R', rule.R, grid), ...simpler(all, 'L', rule.L, grid)].sort((a, b) => a.k - b.k || a.midi - b.midi);
  const foot = (piece.pedals || []).map(([k, len]) => {
    const t = grid.timeOf(k + lead) + 0.03;
    return { k: k + lead, len, t, d: Math.max(0.05, grid.timeOf(k + lead + len) - t) };
  });

  // the clicks: you're counted in, then one a beat if you want them
  const ticks = [];
  for (const bar of grid.bars) for (let k = bar.k0; k < bar.k1; k += bar.beat) ticks.push({ t: grid.timeOf(k), strong: k === bar.k0, count: k < lead });
  const sources = { voice: false, words: words.length > 0, tuneless: false, riff: false, bass: true, stemBass: false, stemVoice: false, rhythm: true };
  return { grid, key, chords: chordsOf(all, grid, key.fifths), feel: 'straight', levels, sources, words, pedals: { easy: [], medium: foot, hard: foot, expert: foot }, spans: [], sections: [], ticks };
}
