'use strict';
/**
 * 4.61: sheet music for the piano, from a file: MIDI (.mid) or MusicXML (.musicxml, .xml, .mxl). Both become one
 * plain shape, a "piece", which the renderer (piano-piece.js) turns into falling notes and written music:
 *
 *   { title, by, div: 24, end, key: { fifths, minor }, tempo: [[k, bpm]], sigs: [[k, top, bottom, bar]],
 *     notes: [k, length, key, hand (0 left, 1 right), loudness, …], pedals: [[k, length]], words: [[k, text]] }
 *
 * (bar: how long the bars from there really are, when that isn't what the time signature says: a pickup; else 0)
 * keys: [[k, fifths, minor 0|1]] when the key changes on the way (key is the one it's in the longest).
 * k counts steps of a 24th of a quarter note, so eighths, sixteenths, 32nds and triplets are all exact. Repeats
 * and second endings are played out. A file with no hands marked gets them worked out (splitHands).
 */
const zlib = require('zlib');

const DIV = 24;
const MAX_NOTES = 60000;
const fail = (msg) => {
  throw Object.assign(new Error(msg), { code: 'BAD_SCORE' });
};

// ---------------------------------------------------------------- hands --
/**
 * Which hand plays each note: { k, len, midi } → hand 0 or 1. Looks at the whole piece at once: a hand reaches an
 * octave or so, has five fingers, and would rather stay where it is than leap.
 */
function splitHands(notes) {
  const list = [...notes].sort((a, b) => a.k - b.k || a.midi - b.midi);
  const groups = [];
  for (const n of list) {
    const g = groups[groups.length - 1];
    if (g && n.k === g.k) g.notes.push(n);
    else groups.push({ k: n.k, notes: [n] });
  }
  const reach = (lo, hi) => (hi - lo > 12 ? (hi - lo - 12) * 6 + 4 : 0);
  // one state per way to cut each chord in two: [cost, where it came from, each hand's place, what each still holds]
  let states = [{ cost: 0, from: null, cut: 0, at: [45, 69], when: [-999, -999], held: [[], []] }];
  const trail = [];
  for (const g of groups) {
    const next = [];
    for (let cut = 0; cut <= g.notes.length; cut++) {
      const part = [g.notes.slice(0, cut), g.notes.slice(cut)];
      let best = null;
      for (const s of states) {
        let cost = s.cost;
        const at = [...s.at];
        const when = [...s.when];
        const held = [null, null];
        for (const h of [0, 1]) {
          const still = s.held[h].filter((n) => n.k + n.len > g.k + 1);
          held[h] = still;
          const now = part[h];
          if (!now.length) continue;
          const lo = now[0].midi;
          const hi = now[now.length - 1].midi;
          cost += reach(lo, hi);
          if (now.length > 5) cost += (now.length - 5) * 20;
          // a key still held stretches the hand too (less: it may be let go)
          for (const n of still) cost += reach(Math.min(lo, n.midi), Math.max(hi, n.midi)) * 0.35;
          const mid = (lo + hi) / 2;
          const gap = Math.max(1, g.k - when[h]);
          cost += Math.max(0, Math.abs(mid - at[h]) - 3) * Math.min(1, 14 / gap) * 0.3;
          cost += h === 0 ? Math.max(0, mid - 60) * 0.22 : Math.max(0, 60 - mid) * 0.22;
          at[h] = mid;
          when[h] = g.k;
          held[h] = [...still.slice(-5), ...now];
        }
        // the hands don't cross
        if (part[0].length && held[1].length && part[0][cut - 1].midi > held[1][0].midi + 2) cost += 3;
        if (!best || cost < best.cost) best = { cost, from: s, cut, at, when, held };
      }
      next.push(best);
    }
    next.sort((a, b) => a.cost - b.cost);
    states = next.slice(0, 8);
    trail.push(states);
  }
  let s = states[0];
  for (let i = groups.length - 1; i >= 0; i--) {
    groups[i].notes.forEach((n, j) => (n.hand = j < s.cut ? 0 : 1));
    s = s.from;
  }
  return list;
}

// ------------------------------------------------------------ finishing --
/** Tidies the notes and works out what's missing; everything a piece needs, or an error a player can read. */
function finish({ title, by, notes, tempo, sigs, key, keys = [], pedals = [], words = [], end = 0, hands = false }) {
  let list = notes.filter((n) => Number.isFinite(n.k) && n.k >= 0 && n.midi >= 21 && n.midi <= 108);
  if (list.length < 4) fail('There are no piano notes in this file.');
  if (list.length > MAX_NOTES) fail('This file is too long to be a piano piece.');
  // the same key twice at once is one note; a key struck again lets the last one go
  list.sort((a, b) => a.k - b.k || a.midi - b.midi || b.len - a.len);
  const last = new Map();
  list = list.filter((n) => {
    n.len = Math.max(1, Math.round(n.len));
    const p = last.get(n.midi);
    if (p && p.k === n.k) return false;
    if (p && p.k + p.len > n.k) p.len = Math.max(1, n.k - p.k);
    last.set(n.midi, n);
    return true;
  });
  if (!hands) list = splitHands(list);
  // no empty minute at the start: the music begins in its first bar with notes
  const S = (sigs.length ? sigs : [[0, 4, 4, 0]]).map((x) => [x[0], x[1], x[2], x[3] || 0]);
  if (S[0][0] > 0) S.unshift([0, 4, 4, 0]);
  const barOf = (k) => {
    const s = [...S].reverse().find((x) => x[0] <= k) || S[0];
    const len = s[3] || (s[1] * DIV * 4) / s[2];
    return s[0] + Math.floor((k - s[0]) / len) * len;
  };
  const cut = barOf(list[0].k);
  const at = (rows) => {
    const before = rows.filter((r) => r[0] <= cut).pop();
    const rest = rows.filter((r) => r[0] > cut).map((r) => [r[0] - cut, ...r.slice(1)]);
    return before ? [[0, ...before.slice(1)], ...rest] : rest;
  };
  const T = (tempo.length ? tempo : [[0, 100]]).filter((r, i, a) => r[1] > 0 && (i === a.length - 1 || a[i + 1][0] > r[0]));
  const flat = [];
  let stop = 0;
  for (const n of list) {
    flat.push(n.k - cut, n.len, n.midi, n.hand, Math.max(1, Math.min(127, Math.round(n.vel || 72))));
    stop = Math.max(stop, n.k - cut + n.len);
  }
  // the keys it's in: the one it stays in longest is its key
  const music = Math.max(stop, 1);
  const K = at(keys.filter((r, i, a) => i === a.length - 1 || a[i + 1][0] > r[0])).filter((r, i, a) => r[0] < music && (!i || a[i - 1][1] !== r[1]));
  const inKey = (f) => {
    const spans = K.map((r, i) => [r[0] + cut, (K[i + 1] ? K[i + 1][0] : music) + cut, r[1]]).filter((s) => s[2] === f);
    const some = list.filter((n) => spans.some((s) => n.k >= s[0] && n.k < s[1]));
    return some.length > 3 ? some : list;
  };
  if (K.length > 1) {
    const stay = new Map();
    K.forEach((r, i) => stay.set(r[1], (stay.get(r[1]) || 0) + (K[i + 1] ? K[i + 1][0] : music) - r[0]));
    const f = [...stay].sort((a, b) => b[1] - a[1])[0][0];
    key = { fifths: f, minor: (K.find((r) => r[1] === f) || [])[2] };
  }
  const piece = {
    title: String(title || 'Untitled').trim().slice(0, 160) || 'Untitled',
    by: String(by || '').trim().slice(0, 120),
    div: DIV,
    end: Math.max(stop, end - cut > stop + DIV * 16 ? stop : end - cut),
    key: key ? { fifths: key.fifths, minor: key.minor === undefined ? mode(inKey(key.fifths), key.fifths) : !!key.minor } : findKey(list),
    keys: K.length > 1 ? K.map(([k, f, m]) => [k, f, (m === undefined ? mode(inKey(f), f) : m) ? 1 : 0]) : [],
    tempo: at(T).map(([k, q]) => [k, Math.round(Math.max(10, Math.min(400, q)) * 100) / 100]),
    sigs: at(S),
    notes: flat,
    pedals: pedals.map(([k, l]) => [k - cut, l]).filter(([k, l]) => k >= 0 && l > 0).sort((a, b) => a[0] - b[0]),
    words: words.map(([k, w]) => [k - cut, w]).filter(([k]) => k >= 0),
  };
  piece.secs = Math.round(seconds(piece, piece.end) * 10) / 10;
  piece.level = difficulty(piece);
  return piece;
}

/** Steps → seconds through the tempo changes. */
function seconds(piece, k) {
  let t = 0;
  for (let i = 0; i < piece.tempo.length; i++) {
    const [k0, q] = piece.tempo[i];
    const k1 = piece.tempo[i + 1] ? piece.tempo[i + 1][0] : Infinity;
    if (k <= k0) break;
    t += ((Math.min(k, k1) - k0) / piece.div) * (60 / q);
  }
  return t;
}

/**
 * How hard a piece is, 1 (first steps) to 4 (hard): how fast each hand strikes, how many keys at once, how far the hand
 * stretches and jumps, how far from the key's own notes, how much of the keyboard, how long. The weights were fitted to
 * 75 well-known pieces' published grades (Henle's 1–9): within about 0.8 of a grade on ones it hadn't seen.
 */
const GRADE = { fast: 0.903, slow: -0.034, thick: -0.038, thin: 0.242, span: 0.563, jump: 0.45, strange: 0.049, key: 0.247, range: 0.832, notes: 1.053, base: -6.442 };
function difficulty(piece) {
  const N = piece.notes;
  const n = N.length / 5;
  if (!n) return 1;
  const hands = [new Map(), new Map()];
  const count = new Array(12).fill(0);
  let lo = 127;
  let hi = 0;
  for (let i = 0; i < N.length; i += 5) {
    const m = hands[N[i + 3]];
    const midi = N[i + 2];
    (m.get(N[i]) || m.set(N[i], []).get(N[i])).push(midi);
    count[midi % 12]++;
    lo = Math.min(lo, midi);
    hi = Math.max(hi, midi);
  }
  const at = (list, q) => (list.length ? list.sort((x, y) => x - y)[Math.min(list.length - 1, Math.floor(q * list.length))] : 0);
  const two = hands.map((h) => {
    const rows = [...h].sort((x, y) => x[0] - y[0]);
    const windows = new Map(); // strikes in each 4 seconds
    for (const [k] of rows) windows.set(Math.floor(seconds(piece, k) / 4), (windows.get(Math.floor(seconds(piece, k) / 4)) || 0) + 1);
    const low = rows.map((r) => Math.min(...r[1]));
    return {
      rate: at([...windows.values()], 0.8) / 4,
      chord: rows.length ? rows.reduce((t, r) => t + r[1].length, 0) / rows.length : 0,
      span: at(rows.map((r) => Math.max(...r[1]) - Math.min(...r[1])), 0.9),
      jump: at(low.slice(1).map((m, i) => Math.abs(m - low[i])), 0.9),
    };
  });
  const of = (k, f) => f(two[0][k], two[1][k]);
  const fifths = piece.key ? piece.key.fifths : 0;
  const own = new Set([0, 2, 4, 5, 7, 9, 11].map((x) => (x + fifths * 7 + 84) % 12));
  const strange = count.reduce((t, c, pc) => t + (own.has(pc) ? 0 : c), 0) / n;
  const G = GRADE;
  const grade =
    G.base + G.fast * Math.sqrt(of('rate', Math.max)) + G.slow * Math.sqrt(of('rate', Math.min)) + G.thick * Math.log2(of('chord', Math.max) + 0.5) + G.thin * Math.log2(of('chord', Math.min) + 0.5) +
    (G.span * of('span', Math.max)) / 12 + G.jump * Math.sqrt(Math.min(36, of('jump', Math.max))) + G.strange * strange * 5 + (G.key * Math.abs(fifths)) / 3 + (G.range * (hi - lo)) / 24 + (G.notes * Math.log2(1 + n)) / 2;
  return grade < 2.95 ? 1 : grade < 4.55 ? 2 : grade < 6.4 ? 3 : 4;
}

/** The key from the notes themselves (Krumhansl's profiles), when the file doesn't say. */
function findKey(list) {
  const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const w = new Array(12).fill(0);
  for (const n of list) w[n.midi % 12] += Math.min(n.len, DIV * 2);
  const corr = (p, r) => {
    const a = w.reduce((x, y) => x + y, 0) / 12;
    const b = p.reduce((x, y) => x + y, 0) / 12;
    let s = 0;
    let q = 0;
    for (let i = 0; i < 12; i++) (s += (w[(i + r) % 12] - a) * (p[i] - b)), (q += (w[(i + r) % 12] - a) ** 2);
    return s / Math.sqrt(q || 1);
  };
  let best = { c: -9 };
  for (let r = 0; r < 12; r++) for (const minor of [false, true]) {
    const c = corr(minor ? MIN : MAJ, r);
    if (c > best.c) best = { c, r: minor ? (r + 3) % 12 : r, minor };
  }
  return { fifths: ((best.r * 7 + 5) % 12) - 5, minor: best.minor };
}
/** Major or minor, for a key signature that doesn't say: which of its two home notes the piece leans on, and starts and ends on. */
function mode(list, fifths) {
  const maj = (((fifths * 7) % 12) + 12) % 12;
  const min = (maj + 9) % 12;
  const w = new Array(12).fill(0);
  let first = null;
  let last = null;
  for (const n of list) {
    w[n.midi % 12] += Math.min(n.len, DIV * 2);
    if (!first || n.k < first.k || (n.k === first.k && n.midi < first.midi)) first = n;
  }
  const end = Math.max(...list.map((n) => n.k));
  for (const n of list) if (n.k >= end - DIV && (!last || n.midi < last.midi)) last = n;
  const all = w.reduce((x, y) => x + y, 0) || 1;
  const at = (r) => w[r % 12] / all;
  // home, its third and fifth, and the raised seventh that only the minor key writes
  const major = at(maj) + at(maj + 7) * 0.7 + at(maj + 4) * 0.3;
  const minor = at(min) + at(min + 7) * 0.7 + at(min + 3) * 0.3 + at(min + 11) * 1.5;
  const lean = (n, r) => (n && n.midi % 12 === r ? 0.08 : 0);
  return minor + lean(first, min) + lean(last, min) * 3 > major + lean(first, maj) + lean(last, maj) * 3;
}

/** The silence before the music while you're counted in: whole bars, two seconds or more. */
function leadOf(piece) {
  const nominal = piece.sigs[0];
  const bar = Math.round((nominal[1] * DIV * 4) / nominal[2]);
  const secs = (bar / DIV) * (60 / piece.tempo[0][1]);
  return bar * Math.max(1, Math.ceil(1.9 / secs));
}

// ----------------------------------------------------------------- MIDI --
function fromMidi(buf, name = '') {
  const b = Buffer.from(buf);
  // (some files are wrapped in RIFF, or start with a few stray bytes)
  let p = b.indexOf('MThd');
  if (p < 0 || p > 4096) fail('This isn’t a MIDI file Stagehand can read.');
  const headLen = b.readUInt32BE(p + 4);
  const count = b.readUInt16BE(p + 10);
  const division = b.readUInt16BE(p + 12);
  const smpte = division & 0x8000;
  const ppq = smpte ? (256 - (division >> 8)) * (division & 255) * 0.5 : division || 480; // (time code: as if at 120 a minute)
  p += 8 + headLen;
  const S = (tick) => Math.round((tick / ppq) * DIV);
  const tempo = [];
  const sigs = [];
  const keys = [];
  let title = '';
  const tracks = new Map(); // track:channel → { name, program, drum, notes, foot }
  for (let tr = 0; tr < count + 8 && p + 8 <= b.length; tr++) {
    const id = b.toString('latin1', p, p + 4);
    const len = b.readUInt32BE(p + 4);
    p += 8;
    const stop = Math.min(b.length, p + len);
    if (id !== 'MTrk') {
      p = stop;
      continue;
    }
    let tick = 0;
    let status = 0;
    let trackName = '';
    const program = new Array(16).fill(0);
    const on = new Map();
    const vlq = () => {
      let v = 0;
      for (let i = 0; i < 4 && p < stop; i++) {
        const c = b[p++];
        v = (v << 7) | (c & 127);
        if (!(c & 128)) break;
      }
      return v;
    };
    const track = (ch) => {
      const k = `${tr}:${ch}`;
      if (!tracks.has(k)) tracks.set(k, { tr, ch, name: () => trackName, program: program[ch], drum: ch === 9, notes: [], foot: [] });
      return tracks.get(k);
    };
    const off = (ch, m) => {
      const q = on.get(ch * 128 + m);
      if (!q || !q.length) return;
      const n = q.shift();
      n.to = tick;
    };
    while (p < stop) {
      tick += vlq();
      if (b[p] & 128) status = b[p++];
      const kind = status & 0xf0;
      const ch = status & 15;
      if (status === 0xff) {
        const type = b[p++];
        const n = vlq();
        const d = b.subarray(p, p + n);
        p += n;
        if (type === 0x51 && n === 3) tempo.push([S(tick), 60000000 / Math.max(1, d.readUIntBE(0, 3))]);
        else if (type === 0x58 && n >= 2 && d[0] > 0 && d[1] <= 5) sigs.push([S(tick), d[0], 2 ** d[1]]);
        else if (type === 0x59 && n >= 2) keys.push([S(tick), Math.max(-7, Math.min(7, d.readInt8(0))), !!d[1]]);
        else if (type === 0x03) {
          const s = text(d);
          if (!trackName) trackName = s;
          if (tr === 0 && !title) title = s;
        } else if (type === 0x2f) break;
        status = 0;
      } else if (status === 0xf0 || status === 0xf7) {
        p += vlq();
        status = 0;
      } else if (kind === 0x90 || kind === 0x80) {
        const m = b[p++];
        const v = b[p++];
        if (kind === 0x90 && v > 0) {
          const n = { from: tick, to: null, midi: m, vel: v };
          track(ch).notes.push(n);
          const q = on.get(ch * 128 + m);
          if (q) q.push(n);
          else on.set(ch * 128 + m, [n]);
        } else off(ch, m);
      } else if (kind === 0xb0) {
        const c = b[p++];
        const v = b[p++];
        if (c === 64) track(ch).foot.push([tick, v >= 64]);
      } else if (kind === 0xc0) {
        program[ch] = b[p++];
        const t = tracks.get(`${tr}:${ch}`);
        if (t && !t.notes.length) t.program = program[ch];
      } else if (kind === 0xa0 || kind === 0xe0) p += 2;
      else if (kind === 0xd0) p++;
      else p++; // not an event we know: step over it
    }
    for (const q of on.values()) for (const n of q) n.to = Math.min(tick, n.from + ppq * 4);
    p = stop;
  }
  const all = [...tracks.values()].filter((t) => !t.drum && t.notes.length);
  if (!all.length) fail('There are no notes in this MIDI file.');
  // a band's file: the piano's own tracks if it has any to speak of, else everyone, thinned to two hands
  const total = all.reduce((a, t) => a + t.notes.length, 0);
  const piano = all.filter((t) => t.program <= 7 || /piano|right|left|\brh\b|\blh\b/i.test(t.name()));
  const enough = piano.reduce((a, t) => a + t.notes.length, 0) >= Math.min(total, Math.max(60, total * 0.12));
  const use = enough ? piano : all;
  const band = !enough && all.length > 2;
  const right = use.filter((t) => /right|\brh\b|\br\.?h\.?\b|treble|upper|diskant/i.test(t.name()));
  const left = use.filter((t) => /left|\blh\b|\bl\.?h\.?\b|bass|lower/i.test(t.name()));
  const mean = (t) => t.notes.reduce((a, n) => a + n.midi, 0) / t.notes.length;
  let handOf = null;
  if (right.length && left.length && right.length + left.length === use.length) handOf = (t) => (right.includes(t) ? 1 : 0);
  else if (use.length === 2 && Math.abs(mean(use[0]) - mean(use[1])) > 7 && Math.min(...use.map((t) => t.notes.length)) > total * 0.08) {
    const hi = mean(use[0]) > mean(use[1]) ? use[0] : use[1];
    handOf = (t) => (t === hi ? 1 : 0);
  }
  let notes = [];
  for (const t of use) for (const n of t.notes) {
    const k = S(n.from);
    notes.push({ k, len: Math.max(1, S(n.to ?? n.from + ppq) - k), midi: n.midi, vel: n.vel, hand: handOf ? handOf(t) : undefined });
  }
  if (band) notes = twoHands(notes);
  const pedals = [];
  const foot = use.map((t) => t.foot).sort((a, c) => c.length - a.length)[0] || [];
  let down = null;
  for (const [tick, on] of foot) {
    if (on && down === null) down = S(tick);
    else if (!on && down !== null) {
      if (S(tick) > down) pedals.push([down, S(tick) - down]);
      down = null;
    }
  }
  // most files leave the key at "C": believe that only if the notes agree
  keys.sort((a, c) => a[0] - c[0]);
  const key = keys.length && (keys.length > 1 || keys[0][1] !== 0) ? { fifths: keys[0][1], minor: keys[0][2] } : null;
  sigs.sort((a, c) => a[0] - c[0]);
  tempo.sort((a, c) => a[0] - c[0]);
  const named = title && title.length > 2 && !/^(track|piano|right|left|untitled|staff|tempo|control|conductor|grand|new song|rh|lh|upper|lower|midi|\d)/i.test(title) ? title : name;
  return finish({ title: named, by: '', notes, tempo, sigs, key, keys: key ? keys : [], pedals, hands: !!handOf && !band });
}

/** A whole band's notes as something two hands could play: the top line, the bass, and up to three notes between. */
function twoHands(notes) {
  const at = new Map();
  for (const n of notes) (at.get(n.k) || at.set(n.k, []).get(n.k)).push(n);
  const out = [];
  for (const list of at.values()) {
    list.sort((a, b) => a.midi - b.midi);
    const keep = new Set([list[0], list[list.length - 1]]);
    const seen = new Set([...keep].map((n) => n.midi % 12));
    for (let i = list.length - 2; i > 0 && keep.size < 5; i--) {
      if (seen.has(list[i].midi % 12)) continue;
      seen.add(list[i].midi % 12);
      keep.add(list[i]);
    }
    out.push(...keep);
  }
  return out;
}

function text(d) {
  const utf = d.toString('utf8');
  return (utf.includes('\ufffd') ? d.toString('latin1') : utf).replace(/[\x00-\x1f]+/g, ' ').trim();
}

// ------------------------------------------------------------- MusicXML --
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) || 32) : ENT[e] || m));
/** A small XML reader: { name, at: {…}, kids: […], text }. Enough for MusicXML; no outside files are ever read. */
function parseXml(src) {
  const root = { name: '', at: {}, kids: [], text: '' };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?[^>]*>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    const top = stack[stack.length - 1];
    if (m[6] !== undefined) top.text += plain(m[6]);
    else if (m[1] !== undefined) top.text += m[1];
    else if (m[3]) {
      if (m[2]) {
        const i = stack.map((x) => x.name).lastIndexOf(m[3]);
        if (i > 0) stack.length = i;
        continue;
      }
      const el = { name: m[3], at: {}, kids: [], text: '' };
      for (const a of m[4].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) el.at[a[1]] = plain(a[2] ?? a[3]);
      top.kids.push(el);
      if (!m[5]) stack.push(el);
      if (stack.length > 200) fail('This MusicXML file can’t be read.');
    }
  }
  return root;
}
const kid = (el, name) => (el ? el.kids.find((x) => x.name === name) : undefined);
const kids = (el, name) => (el ? el.kids.filter((x) => x.name === name) : []);
const val = (el, name) => {
  const k = kid(el, name);
  return k ? k.text.trim() : '';
};
const num = (s, d) => (s !== '' && s !== undefined && Number.isFinite(Number(s)) ? Number(s) : d);

/** One file out of a zip, in memory. */
function unzip(buf, want) {
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (buf.readUInt32LE(i) === 0x06054b50) {
    e = i;
    break;
  }
  if (e < 0) fail('This file is damaged. Try downloading it again.');
  const n = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  const files = new Map();
  for (let i = 0; i < n && p + 46 <= buf.length && buf.readUInt32LE(p) === 0x02014b50; i++) {
    const nl = buf.readUInt16LE(p + 28);
    files.set(buf.toString('utf8', p + 46, p + 46 + nl), { how: buf.readUInt16LE(p + 10), size: buf.readUInt32LE(p + 20), real: buf.readUInt32LE(p + 24), at: buf.readUInt32LE(p + 42) });
    p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  const read = (name) => {
    const f = files.get(name);
    if (!f || f.real > 80e6) return null;
    const s = f.at + 30 + buf.readUInt16LE(f.at + 26) + buf.readUInt16LE(f.at + 28);
    const d = buf.subarray(s, s + f.size);
    return f.how === 8 ? zlib.inflateRawSync(d, { maxOutputLength: 80e6 }) : f.how === 0 ? d : null;
  };
  return want([...files.keys()], read);
}

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function fromMusicXml(buf, name = '') {
  let b = Buffer.from(buf);
  if (b.length > 4 && b.readUInt32LE(0) === 0x04034b50) {
    b = unzip(b, (names, read) => {
      const c = read('META-INF/container.xml');
      const root = c && kids(kid(kid(parseXml(c.toString('utf8')), 'container'), 'rootfiles'), 'rootfile').map((r) => r.at['full-path'])[0];
      return (root && read(root)) || read(names.find((x) => /\.(musicxml|xml)$/i.test(x) && !x.startsWith('META-INF')) || '');
    });
    if (!b) fail('There’s no sheet music in this file.');
  }
  const src = b[0] === 0xff && b[1] === 0xfe ? b.toString('utf16le') : b[0] === 0xfe && b[1] === 0xff ? Buffer.from(b).swap16().toString('utf16le') : b.toString('utf8');
  const doc = parseXml(src.replace(/^\ufeff/, ''));
  const score = kid(doc, 'score-partwise');
  if (!score) fail(kid(doc, 'score-timewise') ? 'This MusicXML file is laid out in a way Stagehand can’t read yet.' : 'This isn’t sheet music Stagehand can read (it needs MusicXML or MIDI).');
  const info = new Map(kids(kid(score, 'part-list'), 'score-part').map((x) => [x.at.id, { name: val(x, 'part-name'), program: num(val(kid(x, 'midi-instrument'), 'midi-program'), 1) }]));
  const parts = kids(score, 'part');
  if (!parts.length) fail('There are no notes in this file.');
  // the piano's part: by name, else the one on two staves, else everything together
  const staves = (part) => Math.max(1, ...kids(part, 'measure').slice(0, 40).flatMap((m) => kids(m, 'attributes').map((a) => num(val(a, 'staves'), 1))));
  const named = parts.filter((x) => /piano|klavier|keyboard|pianoforte|clavier/i.test((info.get(x.at.id) || {}).name || ''));
  const two = parts.filter((x) => staves(x) >= 2);
  const use = two.filter((x) => named.includes(x)).length ? two.filter((x) => named.includes(x)).slice(0, 1) : two.length ? two.slice(0, 1) : named.length ? named.slice(0, 2) : parts.length <= 2 ? parts : parts.slice(0, 12);
  const order = playOrder(kids(use[0], 'measure'));

  const notes = [];
  const words = [];
  const tempo = [];
  const sigs = [];
  const pedals = [];
  const keys = [];
  let end = 0;
  let hands = true;
  use.forEach((part, pi) => {
    const ms = kids(part, 'measure');
    const st = staves(part);
    if (!(st >= 2 || use.length === 2)) hands = false;
    let div = 1;
    let shift = 0;
    const tied = new Map();
    let from = 0; // where this bar starts, in steps
    let down = null;
    let vel = 72;
    let sig = '';
    // what holds at the start of each written bar (after a repeat, the bar gone back to has its own)
    const holds = [];
    {
      let now = { div: 1, shift: 0, sig: '', key: null };
      for (const m of ms) {
        holds.push(now);
        for (const el of kids(m, 'attributes')) now = attributes(el, now);
        if (now.key && !holds[holds.length - 1].key) holds[holds.length - 1] = { ...holds[holds.length - 1], key: now.key };
      }
    }
    order.forEach((mi, played) => {
      const m = ms[mi];
      if (!m) return;
      ({ div, shift, sig } = holds[mi]);
      const ky = (holds[mi + 1] || kids(m, 'attributes').reduce((a, el) => attributes(el, a), holds[mi])).key;
      if (pi === 0 && ky && (!keys.length || keys[keys.length - 1][1] !== ky[0])) keys.push([from, ...ky]);
      let at = 0; // in quarter notes, from the bar's start
      let most = 0;
      let lastAt = 0;
      const k = (q) => from + Math.round(q * DIV);
      for (const el of m.kids) {
        if (el.name === 'attributes') {
          ({ div, shift, sig } = attributes(el, { div, shift, sig }));
        } else if (el.name === 'backup') at = Math.max(0, at - num(val(el, 'duration'), 0) / div);
        else if (el.name === 'forward') at += num(val(el, 'duration'), 0) / div;
        else if (el.name === 'direction' || el.name === 'sound') {
          const snd = el.name === 'sound' ? el : kid(el, 'sound');
          const met = el.name === 'direction' ? kids(el, 'direction-type').map((d) => kid(d, 'metronome')).find(Boolean) : null;
          const here = at + num(val(el, 'offset'), 0) / div;
          let q = snd && num(snd.at.tempo, 0);
          if (!q && met) {
            const unit = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 }[val(met, 'beat-unit')] || 1;
            q = num((val(met, 'per-minute').match(/[\d.]+/) || [])[0], 0) * unit * (kid(met, 'beat-unit-dot') ? 1.5 : 1);
          }
          if (q > 0 && pi === 0) tempo.push([k(here), q]);
          if (snd && num(snd.at.dynamics, 0)) vel = Math.max(20, Math.min(120, num(snd.at.dynamics, 80) * 0.9));
          if (el.name === 'direction') for (const d of kids(el, 'direction-type')) {
            const dy = kid(d, 'dynamics');
            if (dy && dy.kids[0]) vel = { ppp: 30, pp: 40, p: 52, mp: 64, mf: 76, f: 90, ff: 104, fff: 114, sf: 100, sfz: 104, fp: 90 }[dy.kids[0].name] || vel;
            const pd = kid(d, 'pedal');
            if (!pd) continue;
            const what = pd.at.type;
            if (what === 'start' || what === 'resume') down = k(here);
            else if ((what === 'stop' || what === 'change' || what === 'discontinue') && down !== null) {
              if (k(here) > down) pedals.push([down, k(here) - down]);
              down = what === 'change' ? k(here) : null;
            }
          }
        } else if (el.name === 'note') {
          const dur = num(val(el, 'duration'), 0) / div;
          const chord = !!kid(el, 'chord');
          const start = chord ? lastAt : at;
          const grace = !!kid(el, 'grace');
          if (!chord && !grace) {
            lastAt = at;
            at += dur;
          }
          most = Math.max(most, at);
          const pt = kid(el, 'pitch');
          if (!pt || kid(el, 'cue')) continue;
          const midi = STEP[val(pt, 'step')] + num(val(pt, 'alter'), 0) + 12 * (num(val(pt, 'octave'), 4) + 1) + shift;
          if (!Number.isFinite(midi)) continue;
          const staff = num(val(el, 'staff'), 1);
          const hand = st >= 2 ? (staff >= 2 ? 0 : 1) : use.length === 2 ? (pi === 0 ? 1 : 0) : undefined;
          const ties = kids(el, 'tie').map((t) => t.at.type);
          const id = `${Math.round(midi)}|${staff}`;
          if (grace) {
            // just before the beat, and quick
            const g = Math.max(0, k(chord ? lastAt : at) - 3);
            notes.push({ k: g, len: 3, midi: Math.round(midi), hand, vel: vel - 8 });
            continue;
          }
          if (ties.includes('stop') && tied.has(id)) {
            const n = tied.get(id);
            n.len = k(start + dur) - n.k;
            if (!ties.includes('start')) tied.delete(id);
            continue;
          }
          const n = { k: k(start), len: Math.max(1, k(start + dur) - k(start)), midi: Math.round(midi), hand, vel };
          // staccato is short; the written length is for the page
          const art = kids(kid(el, 'notations'), 'articulations');
          if (art.some((a) => kid(a, 'staccato') || kid(a, 'staccatissimo'))) n.short = true;
          if (art.some((a) => kid(a, 'accent') || kid(a, 'strong-accent'))) n.vel = Math.min(120, vel + 14);
          notes.push(n);
          if (ties.includes('start')) tied.set(id, n);
          else tied.delete(id);
          const ly = kids(el, 'lyric')[0];
          if (ly && val(ly, 'text') && !chord) words.push([n.k, val(ly, 'text') + (/^(begin|middle)$/.test(val(ly, 'syllabic')) ? '-' : '')]);
        }
      }
      // a bar is as long as its music (a pickup is short), or its time signature when it's silent or broken
      const [a, c] = (sig || '4/4').split('/').map(Number);
      const full = (a * 4) / c;
      const len = most > 0 && (m.at.implicit === 'yes' || played === 0 || most > full) ? most : full;
      const bar = Math.max(1, Math.round((most > 0 && most < full && (m.at.implicit === 'yes' || played === 0) ? most : len) * DIV));
      if (pi === 0) {
        const odd = bar === Math.round(full * DIV) ? 0 : bar;
        const was = sigs[sigs.length - 1];
        if (!was || was[1] !== a || was[2] !== c || was[3] !== odd) sigs.push([from, a, c, odd]);
        bars.push(bar);
      }
      from += pi === 0 ? bar : bars[played] || bar;
    });
    end = Math.max(end, from);
  });
  for (const n of notes) if (n.short) n.len = Math.max(2, Math.round(n.len * 0.55));
  tempo.sort((a, c) => a[0] - c[0]);
  words.sort((a, c) => a[0] - c[0]);
  const key = keys.length ? { fifths: keys[0][1], minor: keys[0][2] } : null;
  const work = val(kid(score, 'work'), 'work-title') || val(score, 'movement-title');
  const credit = kids(score, 'credit').map((c) => ({ type: val(c, 'credit-type'), text: kids(c, 'credit-words').map((w) => w.text).join(' ').trim() }));
  const by = kids(kid(score, 'identification'), 'creator').find((c) => c.at.type === 'composer');
  const title = [work, (credit.find((c) => c.type === 'title') || {}).text, name].find((t) => t && !/^(untitled|title|new score)/i.test(t));
  return finish({ title, by: by ? by.text.replace(/\s+/g, ' ') : (credit.find((c) => c.type === 'composer') || {}).text, notes, tempo, sigs, key, keys, pedals, words, end, hands });
}
const bars = [];

/** A bar's <attributes> on top of what held before: { div, shift, sig: '3/4', key: [fifths, minor or undefined] }. */
function attributes(el, was) {
  const now = { ...was };
  now.div = num(val(el, 'divisions'), was.div) || 1;
  const ky = kid(el, 'key');
  if (ky) {
    const m = val(ky, 'mode');
    now.key = [Math.max(-7, Math.min(7, num(val(ky, 'fifths'), 0))), m === 'minor' ? true : m === 'major' ? false : undefined];
  }
  const tm = kid(el, 'time');
  if (tm) {
    const top = val(tm, 'beats').split('+').reduce((a, x) => a + num(x, 0), 0);
    const bot = num(val(tm, 'beat-type'), 4);
    if (top > 0 && bot > 0) now.sig = `${top}/${bot}`;
  }
  const tr = kid(el, 'transpose');
  if (tr) now.shift = num(val(tr, 'chromatic'), 0) + 12 * num(val(tr, 'octave-change'), 0);
  return now;
}

/** The bars in the order they're played: repeats, first and second endings, D.C. and D.S. with Fine and Coda. */
function playOrder(ms) {
  const info = ms.map((m) => {
    const o = { start: false, end: 0, volta: null, voltaEnd: false };
    for (const bl of kids(m, 'barline')) {
      const r = kid(bl, 'repeat');
      if (r && r.at.direction === 'forward') o.start = true;
      if (r && r.at.direction === 'backward') o.end = Math.max(2, Math.min(4, num(r.at.times, 2)));
      const e = kid(bl, 'ending');
      if (e && e.at.type === 'start') o.volta = (e.at.number || '1').split(/[\s,]+/).map(Number).filter(Boolean);
      if (e && (e.at.type === 'stop' || e.at.type === 'discontinue')) o.voltaEnd = true;
    }
    const sounds = [...kids(m, 'sound'), ...kids(m, 'direction').map((d) => kid(d, 'sound')).filter(Boolean)];
    for (const s of sounds) for (const w of ['dacapo', 'dalsegno', 'segno', 'coda', 'tocoda', 'fine']) if (s.at[w]) o[w] = true;
    return o;
  });
  const out = [];
  let i = 0;
  let from = 0; // where the repeat goes back to
  let pass = 1;
  let volta = null;
  let jumped = false;
  const most = ms.length * 6 + 8;
  while (i < ms.length && out.length < most) {
    const o = info[i];
    if (o.start && i !== from) (from = i), (pass = 1);
    if (o.volta) volta = o.volta;
    const skip = volta && !volta.includes(jumped ? Math.max(...volta) : pass) && !(jumped && !info.slice(i).some((x) => x.volta && Math.max(...x.volta) > Math.max(...volta)));
    if (!skip) out.push(i);
    const wasVolta = volta;
    if (o.voltaEnd || (wasVolta && o.end)) volta = null;
    if (skip) {
      i++;
      continue;
    }
    if (jumped && o.fine) break;
    if (jumped && o.tocoda) {
      const c = info.findIndex((x, j) => j > i && x.coda);
      if (c > 0) {
        i = c;
        continue;
      }
    }
    if (o.end && !jumped && pass < o.end) {
      pass++;
      i = from;
      volta = null;
      continue;
    }
    if (o.end) (from = i + 1), (pass = 1);
    if (!jumped && (o.dacapo || o.dalsegno)) {
      jumped = true;
      const s = o.dalsegno ? info.findIndex((x) => x.segno) : 0;
      i = Math.max(0, s);
      volta = null;
      continue;
    }
    i++;
  }
  return out;
}

/** Any file of sheet music, by what's in it. name: the file's name without its ending. */
function readScore(buf, fileName = '') {
  const name = String(fileName).replace(/^.*[\\/]/, '').replace(/\.(midi?|kar|mxl|musicxml|xml)$/i, '').replace(/[_]+/g, ' ').replace(/\s*\(\d+\)$/, '').trim();
  const b = Buffer.from(buf);
  if (b.length < 14) fail('This file is empty.');
  if (b.toString('latin1', 0, 5) === '%PDF-') fail('A PDF is a picture of sheet music. Get the MIDI or MusicXML version instead.');
  if (b.indexOf('MThd') >= 0 && b.indexOf('MThd') < 4096) return fromMidi(b, name);
  bars.length = 0;
  return fromMusicXml(b, name);
}

module.exports = { readScore, fromMidi, fromMusicXml, splitHands, finish, seconds, difficulty, findKey, mode, leadOf, playOrder, parseXml, DIV };
