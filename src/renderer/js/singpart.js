/**
 * The part to sing, written from the singer's own recording.
 *
 * A voice slides into notes, wobbles on them and falls off the end. Drawn as it is, that's a squiggle nobody can
 * follow. So the line is read the way a singing teacher would write it down: real notes, held as long as the singer
 * holds them, starting when the singer starts them, on the pitches the band is tuned to.
 *
 * - singNotes(track, syl): the whole song at once. The best run of notes under the singer's line: staying on a note
 *   is free, moving costs, so a slide or a wobble doesn't pay for a note of its own and a real move does. A new word is
 *   the likeliest place to move; a sharp or flat the tune doesn't use has to be sung squarely to get in.
 * - each word starts when the singer is heard starting it and ends when the voice does (words in charts are placed by
 *   hand and their lengths are often made up).
 * - levels: every level sings the same tune. Medium leaves out the quickest little notes inside a word, Easy has one
 *   note a word (forLevel).
 *
 * No page here, so it runs in the tests.
 */
import { hasPitch, foldCents } from './sing.js';

/** Raise it when the part is written better: saved ones are then written again (from the saved reading, in a moment). */
export const SING_REV = 1;

const SURE = 0.3;
const pc = (m) => ((m % 12) + 12) % 12;
const mid = (a) => {
  const s = Array.from(a).sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : NaN;
};
const round3 = (x) => Math.round(x * 1000) / 1000;

/** How far this recording sits from standard tuning (−0.5…0.5 semitones), from where the voice rests. */
export function tuningOf(x, w) {
  let sx = 0;
  let sy = 0;
  let sw = 0;
  for (let f = 0; f < x.length; f++) {
    if (!(w[f] > 0.3)) continue;
    const a = (x[f] - Math.floor(x[f])) * 2 * Math.PI;
    sx += Math.cos(a) * w[f];
    sy += Math.sin(a) * w[f];
    sw += w[f];
  }
  if (sw < 200 || Math.hypot(sx, sy) / sw < 0.12) return 0;
  return Math.atan2(sy, sx) / (2 * Math.PI);
}

/** The line made ready: smoothed over 50 ms, with how steady the voice is at each moment. */
function ready(track) {
  const { hop, midi } = track;
  const conf = track.clear;
  const N = midi.length;
  const ok = new Uint8Array(N);
  for (let f = 0; f < N; f++) ok[f] = Number.isFinite(midi[f]) && conf[f] >= SURE ? 1 : 0;
  const x = new Float32Array(N).fill(NaN);
  const near = [];
  for (let f = 0; f < N; f++) {
    if (!ok[f]) continue;
    near.length = 0;
    for (let j = Math.max(0, f - 2); j <= Math.min(N - 1, f + 2); j++) if (ok[j]) near.push(midi[j]);
    near.sort((a, b) => a - b);
    x[f] = near[near.length >> 1];
  }
  const w = new Float32Array(N);
  const r = Math.max(2, Math.round(0.04 / hop));
  for (let f = 0; f < N; f++) {
    if (!ok[f]) continue;
    const a = f >= r && ok[f - r] ? f - r : f;
    const b = f + r < N && ok[f + r] ? f + r : f;
    const slope = a === b ? 12 : Math.abs(x[b] - x[a]) / ((b - a) * hop); // semitones a second
    w[f] = (0.12 + 0.88 / (1 + (slope / 9) ** 2)) * (0.4 + 0.6 * Math.min(1, conf[f]));
  }
  return { N, ok, x, w };
}

/** Which of the twelve notes the tune uses, 0 (never) to 1, from where the voice rests. */
function scaleOf(x, w, tuning) {
  const h = new Float64Array(12);
  for (let f = 0; f < x.length; f++) {
    if (!(w[f] > 0.4)) continue;
    const m = Math.round(x[f] - tuning);
    const off = Math.abs(x[f] - tuning - m);
    if (off < 0.35) h[pc(m)] += w[f] * (1 - off);
  }
  const top = [...h].sort((a, b) => b - a)[2] || 0; // (the third most sung: one droned note doesn't make the rest rare)
  return Array.from(h, (v) => (top ? Math.min(1, v / top) : 1));
}

export const TUNE = { sigma: 0.8, cap: 9, move: 17, word: 0.35, odd: 8, leap: 0.12, gap: 0.09 };

/**
 * The run of notes under the singer's line.
 * @returns {{ a:number, b:number, m:number }[]} frames [a, b) on key m (before tuning), in order, silences left out
 */
function runs(L, hop, starts, tuning, scale, K) {
  const { N, ok, x, w } = L;
  const out = [];
  const maxGap = Math.round(K.gap / hop);
  // near a word's start a move is cheap
  const cheap = new Float32Array(N + 1).fill(1);
  const reach = Math.round(0.07 / hop);
  for (const s of starts) for (let f = Math.max(0, s - reach); f <= Math.min(N, s + reach); f++) cheap[f] = Math.min(cheap[f], K.word);
  let f0 = 0;
  while (f0 < N) {
    if (!ok[f0]) {
      f0++;
      continue;
    }
    // one breath: up to a gap longer than a consonant
    let f1 = f0;
    let gap = 0;
    let lo = Infinity;
    let hi = -Infinity;
    for (let f = f0; f < N && gap <= maxGap; f++) {
      if (ok[f]) {
        f1 = f;
        gap = 0;
        lo = Math.min(lo, x[f]);
        hi = Math.max(hi, x[f]);
      } else gap++;
    }
    f1++;
    const base = Math.floor(lo - tuning) - 1;
    const S = Math.ceil(hi - tuning) + 2 - base;
    const enter = Float64Array.from({ length: S }, (_, i) => K.odd * (1 - scale[pc(base + i)]) ** 2);
    let cost = Float64Array.from(enter);
    const from = [];
    const next = new Float64Array(S);
    for (let f = f0; f < f1; f++) {
      const back = new Int16Array(S);
      // the cheapest note to come from, leaps costing a little more (worked out both ways along the keys)
      const mv = K.move * cheap[f];
      for (let i = 0; i < S; i++) {
        let b = cost[i];
        let bi = i;
        if (f > f0)
          for (let j = 0; j < S; j++) {
            if (j === i) continue;
            const c = cost[j] + mv + enter[i] + K.leap * Math.abs(i - j);
            if (c < b) (b = c), (bi = j);
          }
        const d = ok[f] ? (x[f] - tuning - base - i) / K.sigma : 0;
        next[i] = b + (ok[f] ? w[f] * Math.min(K.cap, d * d) : 0);
        back[i] = bi;
      }
      from.push(back);
      cost = Float64Array.from(next);
    }
    let s = 0;
    for (let i = 1; i < S; i++) if (cost[i] < cost[s]) s = i;
    const path = new Int16Array(f1 - f0);
    for (let f = f1 - 1; f >= f0; f--) {
      path[f - f0] = s;
      s = from[f - f0][s];
    }
    let a = f0;
    for (let f = f0 + 1; f <= f1; f++) {
      if (f < f1 && path[f - f0] === path[a - f0]) continue;
      out.push({ a, b: f, m: base + path[a - f0] });
      a = f;
    }
    f0 = f1;
  }
  return out;
}

/**
 * When each word is really heard: the voice coming in after a silence, or leaving the last note for this one. Each word
 * goes to the sound nearest its place (as this chart usually runs against the voice), words keeping their order; with
 * nothing to hear (the same note sung on), it keeps its place.
 */
function heard(syl, notes, L, { t0, hop }) {
  const { ok, w } = L;
  const time = (f) => t0 + f * hop;
  const at = [];
  let end = -99;
  for (const n of notes) {
    at.push({ t: time(n.a), s: n.a - end > 3 ? 1 : 0.6 });
    end = n.b;
  }
  // and inside a held note, the little dips a consonant leaves
  for (let f = 2; f < ok.length - 2; f++) if (!ok[f - 1] && ok[f] && !at.some((c) => Math.abs(c.t - time(f)) < 0.03)) at.push({ t: time(f), s: 0.7 });
  at.sort((a, b) => a.t - b.t);
  const place = (usual, wide) => {
    // dynamic programming over the words: each takes a sound within reach or none
    const rows = [];
    let prev = [{ c: 0, last: -Infinity, from: -1, k: -1 }];
    let lo = 0;
    for (const s of syl) {
      const want = s.t + usual;
      while (lo < at.length && at[lo].t < want - 0.3) lo++;
      const row = [];
      const add = (t, own, k) => {
        let b = Infinity;
        let bi = -1;
        prev.forEach((p, j) => {
          if (p.last + 0.04 < t && p.c < b) (b = p.c), (bi = j);
        });
        if (bi >= 0) row.push({ c: b + own, last: t, from: bi, k });
      };
      add(want, 1.15, -1);
      for (let k = lo; k < at.length && at[k].t < want + 0.3; k++) add(at[k].t, ((at[k].t - want) / wide) ** 2 * 0.5 + 0.55 * (1 - at[k].s), k);
      if (!row.length) {
        const j = prev.reduce((b, p, i) => (p.c < prev[b].c ? i : b), 0);
        row.push({ c: prev[j].c + 3, last: Math.max(want, prev[j].last + 0.05), from: j, k: -1 });
      }
      rows.push(row);
      prev = row;
    }
    let j = prev.reduce((b, p, i) => (p.c < prev[b].c ? i : b), 0);
    const out = new Array(syl.length);
    for (let i = syl.length - 1; i >= 0; i--) {
      out[i] = { t: rows[i][j].last, k: rows[i][j].k };
      j = rows[i][j].from;
    }
    return out;
  };
  let got = place(0, 0.09);
  const apart = got.map((g, i) => (g.k >= 0 ? g.t - syl[i].t : NaN)).filter(Number.isFinite);
  if (apart.length >= 12) got = place(mid(apart), 0.07);
  return got.map((g) => g.t);
}

/**
 * The notes of every word.
 * @param track { t0, hop, midi, clear } the singer's line (rmvpe.js or vocal-melody.js)
 * @param syl [{ t, d }] the words, in order
 * @returns {{ words: ({ t, d, q, n: { t, d, p }[] } | null)[], tuning:number }} per word: when it's really sung, how much
 *   of it was heard (q, 0…1), and its notes; null when the singer wasn't heard there
 */
export function singNotes(track, syl, opts = {}) {
  const K = { ...TUNE, ...opts };
  const { t0, hop } = track;
  const L = ready(track);
  const { N, ok, x, w } = L;
  const frame = (t) => Math.max(0, Math.min(N, Math.round((t - t0) / hop)));
  const time = (f) => t0 + f * hop;
  // only where words are sung: the band leaking in between lines says nothing about the singer
  const on = new Uint8Array(N);
  syl.forEach((s, i) => {
    const to = Math.min(s.t + Math.max(s.d, 0.3) + 1.5, (syl[i + 1]?.t ?? Infinity) + 0.4);
    for (let f = frame(s.t - 0.35); f < frame(to); f++) on[f] = 1;
  });
  for (let f = 0; f < N; f++) if (!on[f]) (ok[f] = 0), (x[f] = NaN), (w[f] = 0);
  // (the song's tuning and its notes are told by what's sung: a rapped verse, left out by the second look, says nothing)
  let clean = w;
  if (opts.sung) {
    clean = new Float32Array(N);
    syl.forEach((s, i) => opts.sung[i] && clean.set(w.subarray(frame(s.t), frame(s.t + s.d)), frame(s.t)));
  }
  const tuning = tuningOf(x, clean);
  const scale = scaleOf(x, clean, tuning);
  const first = runs(L, hop, syl.map((s) => frame(s.t)), tuning, scale, K);
  const at = heard(syl, first, L, track);
  const notes = runs(L, hop, at.map(frame), tuning, scale, K);
  let j = 0;
  const words = syl.map((s, i) => {
    const a = frame(at[i]);
    const stop = frame(Math.min(at[i + 1] ?? Infinity, at[i] + Math.max(s.d, 0.3) + 3));
    // the word ends where the voice stops for a breath
    let last = -1;
    let gap = 0;
    for (let f = a; f < stop; f++) {
      if (ok[f]) (last = f), (gap = 0);
      else if (last >= 0 ? ++gap * hop > 0.16 : (f - a) * hop > 0.2) break;
    }
    if (last < 0) return null;
    let b = last + 1;
    let got = 0;
    for (let f = a; f < b; f++) got += ok[f];
    while (j > 0 && notes[j - 1].b > a) j--;
    while (j < notes.length && notes[j].b <= a) j++;
    const list = [];
    for (let k = j; k < notes.length && notes[k].a < b; k++) {
      const A = Math.max(a, notes[k].a);
      const B = Math.min(b, notes[k].b);
      if (B - A < 1) continue;
      const p = list[list.length - 1];
      // an octave (or nearly) inside one word is the reader catching the voice doubled an octave away: any octave counts
      // when you sing, so it's the same tune with a leap taken out
      let m = notes[k].m;
      if (p && Math.abs(m - p.m) >= 10) m -= 12 * Math.round((m - p.m) / 12);
      // a far leap as the word ends, held on after it: that's a backing voice coming in, not this word
      if (p && Math.abs(m - p.m) >= 6 && time(A) > s.t + s.d * 0.8 && time(B) > s.t + s.d + 0.1) {
        b = p.b;
        break;
      }
      if (p && p.m === m) p.b = B;
      else list.push({ a: A, b: B, m });
    }
    // a sliver at either end belongs to the note beside it
    for (let k = 0; k < list.length && list.length > 1; k++) {
      if ((list[k].b - list[k].a) * hop >= 0.06) continue;
      const L2 = list[k - 1];
      const R = list[k + 1];
      if (L2 && (!R || L2.b - L2.a >= R.b - R.a)) L2.b = list[k].b;
      else R.a = list[k].a;
      list.splice(k--, 1);
    }
    if (!list.length || (b - a) * hop < 0.05) return null;
    return { t: round3(time(a)), d: round3((b - a) * hop), q: got / Math.max(1, b - a), n: list.map((n) => ({ t: round3(time(n.a)), d: round3((n.b - n.a) * hop), p: Math.round((n.m + tuning) * 100) / 100 })) };
  });
  return { words, tuning };
}

/** A word's notes as one line to follow: flat on each note, with a quick step between them. null when it holds one note. */
export function stepLine(n) {
  if (!n || n.length < 2) return null;
  const c = [];
  n.forEach((x, i) => {
    const e = i + 1 < n.length ? n[i + 1].t : x.t + x.d;
    c.push([round3(i ? x.t + 0.015 : x.t), x.p], [round3(i + 1 < n.length ? Math.max(x.t + 0.016, e - 0.015) : e), x.p]);
  });
  return c;
}
/** The note a word is really on: the one it's held on longest (a tie goes to the later, where the voice was heading). */
const mainOf = (n) => n.reduce((a, b) => (b.d >= a.d ? b : a)).p;

/**
 * Notes too quick for a level, given to their neighbours: the word keeps its length and its shape, with fewer turns.
 * short: the least a note may last; most: how many notes a word may have.
 */
export function simpler(n, { short, most }) {
  if (n.length < 2) return n;
  const L = n.map((x) => ({ ...x }));
  while (L.length > 1) {
    let k = 0;
    for (let i = 1; i < L.length; i++) if (L[i].d < L[k].d) k = i;
    if (L[k].d >= short && L.length <= most) break;
    const a = L[k - 1];
    const b = L[k + 1];
    const left = a && (!b || Math.abs(a.p - L[k].p) < Math.abs(b.p - L[k].p) || (Math.abs(a.p - L[k].p) === Math.abs(b.p - L[k].p) && a.d >= b.d));
    if (left) a.d = round3(L[k].t + L[k].d - a.t);
    else (b.d = round3(b.t + b.d - L[k].t)), (b.t = L[k].t);
    L.splice(k, 1);
    // the two either side may now be one note
    for (let i = L.length - 1; i > 0; i--) if (Math.abs(L[i].p - L[i - 1].p) < 0.5) (L[i - 1].d = round3(L[i].t + L[i].d - L[i - 1].t)), L.splice(i, 1);
  }
  return L;
}
/** What each level asks of a word sung over several notes. The tune is the same on all of them. */
const TURNS = { easy: { short: 9, most: 1 }, medium: { short: 0.13, most: 4 }, hard: { short: 0.075, most: 12 } };
/**
 * A word or three sung a whole octave away from the words round them (a dropped pick-up, a crack upwards) is somewhere no
 * ordinary voice wants to go: they come to the octave their neighbours are in. A verse and its high chorus stay as they are.
 */
export function nearer(syl) {
  const out = syl.slice();
  const pitched = (i, line) => (i >= 0 && i < out.length && out[i].line === line && out[i].p !== null ? out[i].p : null);
  // first those with neighbours on both sides, then a single word at either end of its line
  for (const ends of [false, true]) for (let i = 0; i < out.length; i++) {
    if (out[i].p === null) continue;
    for (let n = 1; n <= (ends ? 1 : 3); n++) {
      const to = i + n - 1;
      const line = out[i].line;
      if (pitched(to, line) === null) break;
      const a = pitched(i - 1, line);
      const b = pitched(to + 1, line);
      if (a === null && b === null) continue;
      if (!ends && (a === null || b === null)) continue;
      const leaps = (k) => [a === null ? null : Math.abs(out[i].p + k - a), b === null ? null : Math.abs(out[to].p + k - b)].filter((x) => x !== null);
      if (Math.min(...leaps(0)) < 8) continue;
      const k = [12, -12].find((x) => Math.max(...leaps(x)) <= 5);
      if (!k) continue;
      for (let j = i; j <= to; j++) out[j] = { ...out[j], p: out[j].p + k, n: out[j].n && out[j].n.map((x) => ({ ...x, p: x.p + k })), c: out[j].c && out[j].c.map(([t, p]) => [t, p + k]) };
      break;
    }
  }
  return out;
}

/** The part as a level asks for it: { ...syl, p, c } for every word (words and times never change between levels). */
export function forLevel(syl, level) {
  const T = TURNS[level] || TURNS.easy;
  if (level !== 'hard') syl = nearer(syl);
  return syl.map((s) => {
    if (!s.n || s.p === null) return s;
    const n = T.most === 1 ? s.n : simpler(s.n, T);
    return { ...s, p: mainOf(n), c: T.most === 1 ? null : stepLine(n) };
  });
}

/**
 * Is a word spoken, shouted or rapped? Then the voice never rests on a note: it falls through it. Asking a player to hit
 * those would be asking for the impossible, so they're about timing.
 * → 0 (sung) … 1 (spoken)
 */
export function talking(track, w, tuning) {
  const { t0, hop, midi, clear } = track;
  const a = Math.max(0, Math.round((w.t - t0) / hop));
  const b = Math.min(midi.length, Math.round((w.t + w.d - t0) / hop));
  let bad = 0;
  let n = 0;
  let k = 0;
  for (let f = a; f < b; f++) {
    if (!(clear[f] >= SURE) || !Number.isFinite(midi[f])) continue;
    while (k + 1 < w.n.length && t0 + f * hop >= w.n[k + 1].t) k++;
    n++;
    const off = Math.abs(midi[f] - w.n[k].p);
    const j = Math.min(b - 1, f + 4);
    const slope = Number.isFinite(midi[j]) && j > f ? Math.abs(midi[j] - midi[f]) / ((j - f) * hop) : 0;
    if (off > 0.9 || slope > 22) bad++;
  }
  return n ? bad / n : 0;
}

/**
 * The words with the singer's own notes, for checkNotes (sing.js): per word { p, c, q, t, d, n } or { p: null }.
 * A line that's mostly spoken comes back without notes (`talk`), as does a word heard too little to be sure of.
 */
export function readPart(track, syl, lines, opts) {
  let { words, tuning } = singNotes(track, syl, opts);
  const talk = words.map((w) => (w ? talking(track, w, tuning) : null));
  const spoken = (lines || []).map((l) => {
    let bad = 0;
    let all = 0;
    for (let i = l.from; i < l.to; i++) if (talk[i] !== null) (bad += talk[i] * words[i].d), (all += words[i].d);
    return all ? bad / all : null;
  });
  // (a verse is rapped or it's sung: each line leans on the ones beside it)
  const rapped = (lines || []).filter((l, k) => {
    if (spoken[k] === null) return false;
    let sum = spoken[k] * 2;
    let n = 2;
    for (const j of [k - 1, k + 1]) if (lines[j] && spoken[j] !== null && Math.abs(lines[j].t0 - l.t0) < 8) (sum += spoken[j]), n++;
    return sum / n > TALK;
  });
  if (rapped.length && rapped.length < lines.length) {
    const sung = new Uint8Array(syl.length).fill(1);
    for (const l of rapped) sung.fill(0, l.from, l.to);
    ({ words, tuning } = singNotes(track, syl, { ...opts, sung }));
  }
  const out = words.map((w) => {
    if (!w) return { p: null, c: null, q: 0 };
    if (w.q < 0.45 && w.q * w.d < 0.2) return { p: null, c: null, q: w.q };
    const p = mainOf(w.n);
    return hasPitch(p) ? { p, c: stepLine(w.n), q: w.q, t: w.t, d: w.d, n: w.n } : { p: null, c: null, q: 0 };
  });
  rapped.forEach((l) => {
    for (let i = l.from; i < l.to; i++) if (!words[i]) out[i].talk = true;
    else if (words[i].d < 1) out[i] = { p: null, c: null, q: words[i].q, t: words[i].t, d: words[i].d, talk: true };
  });
  shaky(out, syl, lines || []);
  return out;
}
/** The share of a line spent falling through notes that makes it spoken (sung lines are at 0.1 to 0.4, rapped ones at 0.45 to 0.8). */
export const TALK = 0.48;

/**
 * A chorus is sung the same way each time. Where the same words keep coming out as different tunes, the reader wasn't
 * hearing one singer (two shouting over each other, say), and those notes are guesses: timing only, rather than wrong.
 */
function shaky(out, syl, lines) {
  const same = new Map();
  for (const l of lines) {
    if (l.to - l.from < 3) continue;
    const k = syl.slice(l.from, l.to).map((s) => s.text || '').join(' ').toLowerCase();
    if (k.trim()) (same.get(k) || same.set(k, []).get(k)).push(l);
  }
  for (const list of same.values()) {
    if (list.length < 3) continue;
    for (const a of list) {
      let ok = 0;
      let n = 0;
      for (const b of list) {
        if (a === b) continue;
        for (let i = 0; i < a.to - a.from; i++) {
          const x = out[a.from + i].p;
          const y = out[b.from + i].p;
          if (x === null || y === null) continue;
          n++;
          if (Math.abs(foldCents(x, y)) <= 120) ok++;
        }
      }
      a.odd = n >= 6 && ok / n < 0.45;
    }
    for (const a of list) {
      if (!a.odd) continue;
      for (let i = a.from; i < a.to; i++) if (out[i].p !== null) out[i] = { p: null, c: null, q: out[i].q, t: out[i].t, d: out[i].d, talk: true };
    }
    for (const a of list) delete a.odd;
  }
}
