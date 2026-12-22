/**
 * 4.61: writes a piece of sheet music (piano-piece.js) for piano-sheet.js to draw. Songs are written on a grid of
 * sixteenths there; real sheet music needs more: 32nds, triplets, two lines in one hand, any time signature, a hand
 * that changes clef, notes an octave higher than they're drawn (8va), and the right name for each black key.
 *
 * notatePiece() gives one hand's bars: { k0, k1, clef 'G'|'F', oct (octaves it's drawn off by), items }, an item as in
 * piano-sheet.js with also: tup (group id, 0 none), tn (the number over it, on the group's first note), voice (0 upper, 1 lower).
 */
import { keyAccidentals } from './piano-arrange.js';

const Q = 24; // steps in a quarter note
const PLAIN = [[144, 'w', 1], [96, 'w', 0], [84, 'h', 2], [72, 'h', 1], [48, 'h', 0], [42, 'q', 2], [36, 'q', 1], [24, 'q', 0], [21, 'e', 2], [18, 'e', 1], [12, 'e', 0], [9, 's', 1], [6, 's', 0], [3, 't', 0]];
const THIRDS = [[32, 'h'], [16, 'q'], [8, 'e'], [4, 's'], [2, 't']];
const BY_LEN = new Map([...PLAIN.map(([l, v, d]) => [l, { len: l, value: v, dots: d, tup: false }]), ...THIRDS.map(([l, v]) => [l, { len: l, value: v, dots: 0, tup: true }])]);
const LETTERS = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B, as steps above C

/** The written name of a key in a key signature: the nearest one round the circle of fifths (so F♯ major gets its E♯, A minor its G♯). */
export function spellIn(midi, fifths, minor) {
  const m = Math.round(midi);
  const pc = ((m % 12) + 12) % 12;
  let p = fifths - (minor ? 2 : 3);
  while ((((p * 7) % 12) + 12) % 12 !== pc) p++;
  const letter = LETTERS[(((p + 1) % 7) + 7) % 7];
  const acc = Math.floor((p + 1) / 7);
  const oct = Math.floor((m - acc) / 12) - 1;
  return { step: oct * 7 + letter, acc, letter, oct };
}

/** Where strikes may be written within a beat: sixteenths or triplets; 32nds or sextuplets only when the playing needs them. */
const LATTICES = [[6, 0], [8, 0.3], [4, 0.9], [3, 1]];
/** Moves one hand's strikes onto places that can be written (a recorded MIDI file is never exactly on them). */
function settle(list, bar) {
  const beats = new Map();
  for (const n of list) {
    const b = Math.floor((n.k - bar.k0) / Q);
    (beats.get(b) || beats.set(b, []).get(b)).push(n);
  }
  const grid = new Map();
  for (const [b, ns] of beats) {
    let best = null;
    for (const [step, dear] of LATTICES) {
      let off = 0;
      const seen = new Map(); // two different strikes on one place: too coarse
      let clash = 0;
      for (const n of ns) {
        const p = n.k - bar.k0 - b * Q;
        const at = Math.round(p / step) * step;
        off += Math.abs(p - at);
        if (seen.has(at) && Math.abs(seen.get(at) - p) > 1.5) clash++;
        seen.set(at, p);
      }
      const cost = off / ns.length + dear + clash * 2;
      if (!best || cost < best.cost - 1e-6) best = { cost, step };
    }
    grid.set(b, best.step);
    for (const n of ns) n.p = Math.min(bar.k1 - bar.k0 - 1, b * Q + Math.round((n.k - bar.k0 - b * Q) / best.step) * best.step);
  }
  return grid;
}

/** A stretch (from p in the bar, n steps) as note values that read well, tied together. */
function write(p, n, barLen, out = []) {
  let guard = 0;
  while (n > 0.5 && guard++ < 24) {
    const one = BY_LEN.get(n);
    const off = p % Q;
    // one value says it all, unless it would hide the beat
    if (one && (one.tup ? off % Math.min(8, n) === 0 : off === 0 || off + n <= Q || (off % 12 === 0 && n <= 48))) {
      out.push(one);
      return out;
    }
    if (off && n > Q - off) {
      write(p, Q - off, barLen, out);
      n -= Q - off;
      p += Q - off;
      continue;
    }
    const thirds = off % 3 !== 0 || (n < Q && n % 3 !== 0);
    let v = null;
    for (const [l, value, dots] of PLAIN) if (l <= n && !thirds && dots < 2 && (l < Q || off === 0)) { v = { len: l, value, dots, tup: false }; break; }
    if (!v) for (const [l, value] of THIRDS) if (l <= n) { v = { len: l, value, dots: 0, tup: true }; break; }
    if (!v) v = { len: n, value: 't', dots: 0, tup: false };
    out.push(v);
    p += v.len;
    n -= v.len;
  }
  return out;
}

/** One bar's strikes of one hand as one line, or two when notes are held through others: [[chord…], [chord…]], a chord { p, len, notes }. */
function voices(list, barLen) {
  const at = new Map();
  for (const n of list) (at.get(n.p) || at.set(n.p, []).get(n.p)).push(n);
  const groups = [...at].sort((a, b) => a[0] - b[0]).map(([p, ns]) => ({ p, ns: ns.sort((a, b) => b.midi - a.midi) }));
  // one line: everything struck together ends together, and before the next strike (or as good as)
  let one = true;
  groups.forEach((g, i) => {
    const next = groups[i + 1] ? groups[i + 1].p : barLen;
    const lens = g.ns.map((n) => n.len);
    const slack = Math.max(3, (next - g.p) * 0.3);
    if (Math.max(...lens) > next - g.p + slack) one = false;
    else if (Math.max(...lens) - Math.min(...lens) > slack && Math.min(...lens) < (next - g.p) * 0.7) one = false;
  });
  if (one) return [groups.map((g) => ({ p: g.p, len: Math.max(...g.ns.map((n) => n.len)), notes: g.ns })), []];
  const out = [[], []];
  const end = (v) => (out[v].length ? out[v][out[v].length - 1].p + out[v][out[v].length - 1].len : 0);
  const pitch = (v) => (out[v].length ? out[v][out[v].length - 1].notes[0].midi : null);
  const put = (v, p, notes) => {
    const last = out[v][out[v].length - 1];
    if (last && last.p === p) return void last.notes.push(...notes);
    if (last && last.p + last.len > p) last.len = p - last.p;
    out[v].push({ p, len: Math.max(...notes.map((n) => n.len)), notes });
  };
  groups.forEach((g, i) => {
    const long = Math.max(...g.ns.map((n) => n.len));
    const short = g.ns.filter((n) => n.len < long * 0.75);
    if (short.length && short.length < g.ns.length) {
      // struck together, held differently: the held ones on their own line
      const held = g.ns.filter((n) => n.len >= long * 0.75);
      const mean = (x) => x.reduce((a, n) => a + n.midi, 0) / x.length;
      const heldUp = mean(held) > mean(short);
      put(heldUp ? 0 : 1, g.p, held);
      put(heldUp ? 1 : 0, g.p, short);
      return;
    }
    const busy = [end(0) > g.p + 2, end(1) > g.p + 2];
    let v;
    if (busy[0] !== busy[1]) v = busy[0] ? 1 : 0;
    else if (busy[0]) v = Math.abs(g.ns[0].midi - pitch(0)) <= Math.abs(g.ns[0].midi - pitch(1)) ? 0 : 1;
    else {
      // held through what comes next: above it or below it?
      const next = groups[i + 1];
      if (next && g.p + long > next.p + 2) v = next.ns[0].midi > g.ns[0].midi ? 1 : 0;
      else v = pitch(1) !== null && (pitch(0) === null || Math.abs(g.ns[0].midi - pitch(1)) < Math.abs(g.ns[0].midi - pitch(0))) ? 1 : 0;
    }
    put(v, g.p, g.ns);
  });
  return out[0].length ? out : [out[1], []];
}

/** Which clef a hand's bars are written in: it changes only when several bars sit far out of the one it's in. */
function clefs(bars, inBar, home) {
  let now = home;
  const mean = (i) => (inBar[i] && inBar[i].length ? inBar[i].reduce((a, n) => a + n.midi, 0) / inBar[i].length : null);
  bars.forEach((bar, i) => {
    const near = [mean(i), mean(i + 1)].filter((x) => x !== null);
    if (mean(i) !== null && near.length) {
      const m = near.reduce((a, b) => a + b, 0) / near.length;
      if (now === 'G' && m < 53 && mean(i) < 55) now = 'F';
      else if (now === 'F' && m > 65 && mean(i) > 63) now = 'G';
      else if (now !== home && (home === 'G' ? m > 59 : m < 60)) now = home;
    }
    bar.clef = now;
  });
}

export function notatePiece(notes, grid, key, { hand = 'R' } = {}) {
  const bars = grid.bars.map((b) => ({ k0: b.k0, k1: b.k1, beats: b.beats, clef: hand === 'R' ? 'G' : 'F', oct: 0, items: [] }));
  if (!bars.length) return bars;
  const inBar = bars.map(() => []);
  for (const n of notes) {
    let k = n.k;
    const end = n.k + n.len;
    for (let bi = grid.barAt(k), first = true; k < end && bars[bi]; bi++, first = false) {
      const stop = Math.min(bars[bi].k1, end);
      // (a sliver over the bar line is a note held a touch long, not a tie)
      if (!first && stop - k < 4) break;
      inBar[bi].push({ k, len: stop - k, midi: n.midi, tie: end - stop >= 4, from: !first, word: first ? n.word : undefined, src: n });
      k = stop;
    }
  }
  clefs(bars, inBar, hand === 'R' ? 'G' : 'F');
  let beamId = 0;
  let tupId = 0;
  let same = 0; // bars in a row that are all triplets: the 3s are written over the first ones only
  bars.forEach((bar, bi) => {
    const barLen = bar.k1 - bar.k0;
    const { fifths, minor } = grid.bars[bi].key || key;
    const sig = keyAccidentals(fifths);
    const list = inBar[bi];
    if (!list.length) {
      bar.items.push({ k: bar.k0, len: barLen, value: 'w', dots: 0, rest: true, whole: true, keys: [], beam: -1, voice: 0, tup: 0 });
      same = 0;
      return;
    }
    // very high (or low) bars are written an octave nearer the staff
    const hi = Math.max(...list.map((n) => n.midi));
    const lo = Math.min(...list.map((n) => n.midi));
    const mean = list.reduce((a, n) => a + n.midi, 0) / list.length;
    if (bar.clef === 'G' && (hi > 96 || mean > 90) && lo > 76) bar.oct = 1;
    if (bar.clef === 'F' && (lo < 29 || mean < 33) && hi < 50) bar.oct = -1;
    settle(list, bar);
    const lines = voices(list, barLen);
    const two = lines[1].length > 0;
    const cover = [];
    lines.forEach((chords, voice) => {
      chords.forEach((c, ci) => {
        const next = chords[ci + 1] ? chords[ci + 1].p : barLen;
        const room = next - c.p;
        // played shorter than it's written: the note lasts to the next one, or to the nearest value under it
        let len = Math.min(c.len, room);
        if (!BY_LEN.has(len) || room - len < 3) {
          if (len > room * 0.6 || room <= 6) len = room;
          else len = [...BY_LEN.keys()].filter((l) => l <= room && (c.p % 3 || BY_LEN.get(l).tup === false)).sort((a, b) => Math.abs(a - len) - Math.abs(b - len))[0] || room;
        }
        cover.push([c.p, c.p + len]);
        const pieces = write(c.p, len, barLen);
        let p = c.p;
        const low = c.notes.slice().sort((a, b) => a.midi - b.midi);
        pieces.forEach((v, pi) => {
          const last = pi === pieces.length - 1;
          const seen = new Set();
          const keys = [];
          for (const n of low) {
            if (seen.has(n.midi)) continue;
            seen.add(n.midi);
            const sp = spellIn(n.midi, fifths, minor);
            keys.push({ midi: n.midi, step: sp.step - bar.oct * 7, real: sp.step, letter: sp.letter, acc: sp.acc, show: null, first: pi === 0 && !n.from, tie: !last || (n.tie && p + v.len >= barLen - 0.5) });
          }
          bar.items.push({ k: bar.k0 + p, len: v.len, value: v.value, dots: v.dots, rest: false, keys, word: pi === 0 ? (c.notes.find((n) => n.word) || {}).word : undefined, src: c.notes.map((n) => n.src), beam: -1, voice, third: v.tup, tup: 0 });
          p += v.len;
        });
      });
    });
    // rests where neither line sounds
    cover.sort((a, b) => a[0] - b[0]);
    let at = 0;
    const gap = (a, b) => {
      let p = a;
      for (const v of write(a, b - a, barLen).flatMap((x) => (x.dots === 1 && !x.tup ? [{ ...BY_LEN.get((x.len / 3) * 2) }, { ...BY_LEN.get(x.len / 3) }] : x.dots ? [{ ...x, dots: 0 }] : [x]))) {
        bar.items.push({ k: bar.k0 + p, len: v.len, value: v.value, dots: 0, rest: true, keys: [], beam: -1, voice: 0, third: v.tup, tup: 0 });
        p += v.len;
      }
    };
    for (const [a, b] of cover) {
      if (a - at >= 2) gap(at, a);
      at = Math.max(at, b);
    }
    if (barLen - at >= 2) gap(at, barLen);
    bar.items.sort((a, b) => a.k - b.k || a.voice - b.voice);

    // accidentals: written when a note differs from the key signature or from earlier in the bar
    const alter = new Map();
    for (const it of bar.items) for (const x of it.keys) {
      const now = alter.has(x.real) ? alter.get(x.real) : sig[x.letter];
      if (x.first && now !== x.acc) x.show = x.acc;
      if (x.first) alter.set(x.real, x.acc);
    }

    // beams: within the beat as the time signature counts it; plain eighths by the half bar (or the whole of a 3/4)
    const [top, under] = grid.bars[bi].sig || [4, 4];
    const compound = under >= 8 && top % 3 === 0;
    const beat = compound ? 36 : under === 2 ? 48 : Q;
    const wide = under === 4 && top === 4 ? 48 : under === 4 && top <= 3 ? barLen : beat;
    const short = (it) => !it.rest && 'est'.includes(it.value);
    for (const voice of [0, 1]) {
      const line = bar.items.filter((it) => it.voice === voice);
      const eighths = (a) => line.filter((it) => it.k - bar.k0 >= a && it.k - bar.k0 < a + wide).every((it) => it.value === 'e' && !it.rest && !it.dots && !it.third);
      let run = [];
      const flush = () => {
        if (run.length > 1) {
          beamId++;
          for (const it of run) it.beam = beamId;
        }
        run = [];
      };
      let win = null;
      for (const it of line) {
        const p = it.k - bar.k0;
        const w = Math.floor(p / wide) * wide;
        const here = wide > beat && eighths(w) ? `w${w}` : `b${Math.floor(p / beat)}`;
        if (here !== win || !short(it) || (run.length && it.k - (run[run.length - 1].k + run[run.length - 1].len) > 1)) flush();
        win = here;
        if (short(it)) run.push(it);
      }
      flush();
      // triplets: threes (or sixes) within a beat, quarter-note ones over two
      let group = [];
      const close = () => {
        if (group.length) {
          tupId++;
          for (const it of group) it.tup = tupId;
          const small = group.every((it) => it.len === 4);
          group[0].tn = small && group.length === 6 ? 6 : 3;
        }
        group = [];
      };
      for (const it of line) {
        if (!it.third) {
          close();
          continue;
        }
        const p = it.k - bar.k0;
        if (group.length) {
          const g0 = group[0].k - bar.k0;
          const span = group.some((x) => x.len >= 16) && g0 % 48 === 0 && !group.some((x) => x.len < 16) ? 48 : Q;
          if (p >= Math.floor(g0 / Q) * Q + span || it.k - (group[group.length - 1].k + group[group.length - 1].len) > 1) close();
        }
        group.push(it);
      }
      close();
    }
    const all = bar.items.every((it) => it.third || it.len >= Q);
    const some = bar.items.some((it) => it.third);
    same = all && some ? same + 1 : 0;
    if (same > 2) for (const it of bar.items) delete it.tn;

    // stems: two lines point apart; one line follows where it sits on the staff
    const middle = bar.clef === 'G' ? 34 : 22;
    const mid = (it) => it.keys.reduce((a, x) => a + x.step, 0) / Math.max(1, it.keys.length);
    const beams = new Map();
    for (const it of bar.items) {
      if (it.rest) continue;
      if (two) it.up = it.voice === 0;
      else if (it.beam >= 0) (beams.get(it.beam) || beams.set(it.beam, []).get(it.beam)).push(it);
      else it.up = mid(it) < middle;
    }
    for (const g of beams.values()) {
      const up = g.reduce((a, it) => a + mid(it), 0) / g.length < middle;
      for (const it of g) it.up = up;
    }
  });
  return bars;
}

/** How wide a second should be drawn: the piece's quick notes far enough apart to read. */
export function pieceWidth(notes, grid) {
  const at = [...new Set(notes.map((n) => n.k))].sort((a, b) => a - b);
  const gaps = [];
  for (let i = 1; i < at.length; i++) {
    const d = grid.timeOf(at[i]) - grid.timeOf(at[i - 1]);
    if (d > 0.03) gaps.push(d);
  }
  gaps.sort((a, b) => a - b);
  const quick = gaps.length ? gaps[Math.floor(gaps.length * 0.15)] : 0.25;
  return Math.max(90, Math.min(330, 23 / quick));
}
