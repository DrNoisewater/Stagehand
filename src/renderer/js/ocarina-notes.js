/**
 * Real music for the Ocarina page's bar (ocarina-bar.js): the pure part. Which line a note sits on, what needs a
 * sharp or a flat, how long each note is written, where the bar lines go and which notes are beamed together.
 * Lengths here are counted in sixteenths (a beat of the songs is a quarter note: 4).
 */
// letter (C=0 … B=6) and sharp (1) or flat (-1) for each of the twelve, spelled as ocarina.js names them
const SPELL = [[0, 0], [0, 1], [1, 0], [2, -1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [6, -1], [6, 0]];
const SHARPS = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B
const FLATS = [6, 2, 5, 1, 4, 0, 3];
/** Where they're written in a key signature, as steps above the bottom line. */
export const SIG_STEPS = { sharp: [8, 5, 9, 6], flat: [4, 7, 3, 6] };
const BASE = [0, 2, 4, 5, 7, 9, 11];
const mod = (a, m) => ((a % m) + m) % m;

/** What a key signature does to each letter. fifths: sharps (+) or flats (-). */
export function keyAlter(fifths) {
  const out = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < Math.abs(fifths); i++) out[(fifths > 0 ? SHARPS : FLATS)[i]] = fifths > 0 ? 1 : -1;
  return out;
}
/** A note on the treble staff → { step (0 = bottom line, E4; one per line or space), letter, alter } */
export function spell(n, fifths = 0) {
  const pc = mod(n, 12);
  const key = keyAlter(fifths);
  let letter = BASE.findIndex((b, i) => mod(b + key[i], 12) === pc);
  let alter = letter >= 0 ? key[letter] : 0;
  if (letter < 0) [letter, alter] = SPELL[pc];
  const octave = Math.floor((n - alter) / 12) - 1;
  return { step: letter + 7 * octave - 30, letter, alter };
}
/** The ledger lines a note at this step needs. */
export function ledgers(step) {
  const out = [];
  for (let s = 10; s <= step; s += 2) out.push(s);
  for (let s = -2; s >= step; s -= 2) out.push(s);
  return out;
}
/**
 * How printed ocarina and recorder music does it: written an octave lower than it sounds (a small 8 over the clef)
 * when that takes fewer ledger lines in all. → what to add to a note to write it: -12, or 0
 */
export function octaveFor(notes) {
  const count = (by) => notes.reduce((a, x) => a + ledgers(spell(x.n + by).step).length, 0);
  return count(-12) < count(0) ? -12 : 0;
}
/** A key signature only when it saves a good few accidentals: else none. */
export function keyFor(notes) {
  const odd = (f) => {
    const key = keyAlter(f);
    return notes.reduce((a, x) => {
      const s = spell(x.n, f);
      return a + (s.alter !== key[s.letter] ? 1 : 0);
    }, 0);
  };
  const plain = odd(0);
  let best = 0;
  let cost = plain - 2;
  for (const f of [1, -1, 2, -2, 3]) {
    const c = odd(f);
    if (c < cost) [best, cost] = [f, c];
  }
  return best;
}

const VALUES = [16, 12, 8, 6, 4, 3, 2, 1];
/** A length in sixteenths as written values, longest first: 5 → [4, 1] (tied). */
export function values(len) {
  const out = [];
  let left = Math.max(1, Math.round(len));
  while (left > 0) {
    const v = VALUES.find((x) => x <= left);
    out.push(v);
    left -= v;
  }
  return out;
}
/** 6 → { base: 4 (a quarter), dots: 1, flags: 0 } */
export function shape(v) {
  const dots = v === 12 || v === 6 || v === 3 ? 1 : 0;
  const base = dots ? (v * 2) / 3 : v;
  return { base, dots, flags: base === 2 ? 1 : base === 1 ? 2 : 0 };
}

/**
 * Where a tune's first whole bar starts when nothing says (a tune with a pickup, like Amazing Grace): bars tend to
 * start on the long notes. Only for tunes of four bars or more, and only when it's clearly better. → sixteenths
 */
export function pickupFor(spans, len) {
  if (!spans.length || spans[spans.length - 1].e - spans[0].s < len * 4) return 0;
  // how long the notes on the downbeats are, a bar
  const weight = (off) => {
    const on = spans.reduce((a, x) => a + (mod(x.s - off, len) === 0 ? x.e - x.s : 0), 0);
    return on / Math.ceil((spans[spans.length - 1].e - off) / len);
  };
  let best = 0;
  let top = weight(0) * 1.25;
  // a pickup is short: less than half a bar
  for (let off = 4; off < len / 2; off += 4) {
    const w = weight(off);
    if (w > top) [best, top] = [off, w];
  }
  return best;
}

/**
 * Turns a tune into what's written. notes: [{ n, t, d }] in beats. sections: [{ t, num, den, off? }], the time
 * signatures (off: beats to the first bar line, for a pickup), or null when the tune has none: no bar lines then.
 * → { items, bars, sigs, beams }. items: { rest, s, len, i (which note), n, bar, start, whole, tie (to the next),
 * tied (from the last), beam }. bars: the bar lines. All times in sixteenths.
 */
export function engrave(notes, sections = null) {
  const spans = notes.map((x, i) => ({ i, n: x.n, s: Math.round(x.t * 4), e: Math.round((x.t + x.d) * 4) }));
  for (let k = 0; k < spans.length; k++) {
    const x = spans[k];
    const next = spans[k + 1];
    if (next && next.s <= x.s) next.s = x.s + 1;
    x.e = Math.max(x.s + 1, x.e);
    if (next) {
      x.e = Math.min(x.e, next.s);
      // a note let go a hair early is still written its full length
      if (next.s - x.e === 1 && values(x.e - x.s).length > 1 && values(next.s - x.s).length === 1) x.e = next.s;
    }
  }
  const end = spans.length ? spans[spans.length - 1].e : 0;

  // the bar lines, and how far each section is written
  const bars = [];
  const sigs = [];
  const windows = []; // { from, to, len, beat, padded }
  const list = sections && sections.length ? sections : null;
  if (list) {
    list.forEach((sec, k) => {
      const from = Math.round(sec.t * 4);
      const next = list[k + 1] ? Math.round(list[k + 1].t * 4) : Infinity;
      const len = Math.round((sec.num * 16) / sec.den);
      const mine = spans.filter((x) => x.s >= from && x.s < next);
      if (!mine.length || len < 1) return;
      const off = mod(sec.off === undefined ? pickupFor(mine.map((x) => ({ s: x.s - from, e: x.e - from })), len) : Math.round(sec.off * 4), len);
      const first = from + off;
      const last = mine[mine.length - 1].e;
      const full = first + Math.ceil((last - first) / len) * len;
      const to = Math.min(next, full);
      if (from > 0) bars.push(from);
      for (let b = off ? first : first + len; b < to; b += len) bars.push(b);
      if (!sigs.length || sigs[sigs.length - 1].num !== sec.num || sigs[sigs.length - 1].den !== sec.den) sigs.push({ s: from, num: sec.num, den: sec.den });
      windows.push({ from, first, to, len, beat: sec.den === 8 && sec.num % 3 === 0 ? 6 : 4, padded: next !== Infinity });
    });
  }
  const windowAt = (s) => {
    let w = null;
    for (const x of windows) if (x.from <= s) w = x;
    return w;
  };
  const lines = [...new Set(bars)].sort((a, b) => a - b);
  const barOf = (s) => lines.filter((b) => b <= s).length;

  const items = [];
  const write = (s, e, note) => {
    let at = s;
    while (at < e) {
      const stop = Math.min(e, lines.find((b) => b > at) ?? e);
      const w = windowAt(at);
      const whole = !note && w && stop - at === w.len;
      for (const v of whole ? [stop - at] : values(stop - at)) {
        const start = w ? (at >= w.first ? w.first + Math.floor((at - w.first) / w.len) * w.len : w.first - w.len) : 0;
        items.push({ rest: !note, s: at, len: v, i: note ? note.i : -1, n: note ? note.n : null, bar: barOf(at), start, whole: !!whole, tie: !!note && at + v < e, tied: !!note && at > s, beam: -1 });
        at += v;
      }
    }
  };
  let t = 0;
  for (const x of spans) {
    if (x.s > t) {
      // the breath left at the end of one tune of a medley is only written up to its last bar line
      const w = windowAt(t);
      const stop = w && w.padded && x.s >= w.to ? Math.max(t, w.to) : x.s;
      write(t, stop, null);
      const after = windowAt(x.s);
      if (stop < x.s && after && after.from > stop) write(after.from, x.s, null);
    }
    write(x.s, x.e, x);
    t = x.e;
  }
  return { items, bars: lines.filter((b) => b < end), sigs, beams: beamGroups(items, windowAt) };
}

/** Eighths and sixteenths next to each other in one beat share a beam. → [[item index, …]], and marks each item. */
function beamGroups(items, windowAt) {
  const beams = [];
  let group = [];
  let key = null;
  const shut = () => {
    if (group.length > 1) {
      for (const k of group) items[k].beam = beams.length;
      beams.push(group);
    }
    group = [];
    key = null;
  };
  items.forEach((x, k) => {
    if (x.rest || !shape(x.len).flags) return shut();
    const beat = windowAt(x.s)?.beat || 4;
    const from = x.s - x.start;
    const id = `${x.bar}:${Math.floor(from / beat)}`;
    const inside = Math.floor(from / beat) === Math.floor((from + x.len - 1) / beat);
    if (id !== key || !inside) shut();
    if (!inside) return;
    group.push(k);
    key = id;
  });
  shut();
  return beams;
}
