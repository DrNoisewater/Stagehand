// What the band's harmony is, for the Pianist part: one chord for every half beat of the song.
// Rock charts are mostly power chords and single notes, which have no major or minor note in them.
// A pianist fills that in from the rest of the song: the names on the chart's own chord shapes, what the
// singer, the lead and the bass play while that chord sounds, and the key. That is what this does.
import { TPB, partEvents, concertMidi, findKey, chordName } from './piano-arrange.js';

const pc = (m) => ((m % 12) + 12) % 12;

/** The chords a pianist reaches for, simplest first. `extra` is what a fancier name has to earn. */
const KINDS = [
  { q: '', iv: [0, 4, 7], extra: 0 },
  { q: 'm', iv: [0, 3, 7], extra: 0 },
  { q: '7', iv: [0, 4, 7, 10], extra: 0.16 },
  { q: 'm7', iv: [0, 3, 7, 10], extra: 0.16 },
  { q: 'maj7', iv: [0, 4, 7, 11], extra: 0.2 },
  { q: 'sus4', iv: [0, 5, 7], extra: 0.14 },
  { q: 'sus2', iv: [0, 2, 7], extra: 0.18 },
  { q: 'dim', iv: [0, 3, 6], extra: 0.28 },
];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function readName(name) {
  const m = /^\s*([A-G])([#b♯♭]?)([^/]*)/.exec(String(name || ''));
  if (!m) return null;
  const root = pc(LETTER[m[1]] + (/[#♯]/.test(m[2]) ? 1 : m[2] ? -1 : 0));
  const rest = m[3];
  if (/^\s*(5|no3)/.test(rest)) return { root, q: '5' };
  if (/dim|°|m7b5/.test(rest)) return { root, q: 'dim' };
  if (/sus2/.test(rest)) return { root, q: 'sus2' };
  if (/sus/.test(rest)) return { root, q: 'sus4' };
  const minor = /^\s*(m(?!aj)|min|-)/.test(rest);
  return { root, q: minor ? 'm' : '' };
}

/** A chart's named chord shape as it sounds (names follow the shape, so a song tuned down half a step sounds lower than its names). */
function shapeOf(tab, id) {
  const c = tab?.chords?.[id];
  const named = c && readName(c.name);
  if (!named || !c.frets) return null;
  const open = [40, 45, 50, 55, 59, 64];
  const on = c.frets.map((f, s) => [f, s]).filter(([f, s]) => f >= 0 && s < 6);
  if (!on.length) return null;
  const sounds = on.map(([f, s]) => pc(concertMidi(tab, s, f)));
  const written = on.map(([f, s]) => pc(open[s] + f));
  const fits = (list, root) => (list.includes(root) ? 1 : 0) + (list.includes((root + 7) % 12) ? 0.5 : 0);
  if (fits(sounds, named.root) >= fits(written, named.root)) return named;
  return { ...named, root: pc(named.root + concertMidi(tab, on[0][1], on[0][0]) - open[on[0][1]] - on[0][0]) };
}

/** The scale in use at each half beat. Many songs change key (up a tone for the last chorus), so it's read bar by bar and only moves for a good reason. */
function keysThrough(W, bassAt, grid, slot, home) {
  const sets = [];
  for (let t = 0; t < 12; t++) sets.push(new Set(MAJOR.map((x) => (t + x) % 12)));
  const bars = grid.bars.map((bar) => {
    const w = new Float64Array(12);
    for (let i = Math.floor(bar.k0 / slot); i < Math.min(W.length, bar.k1 / slot); i++) for (let p = 0; p < 12; p++) w[p] += W[i][p] + bassAt[i][p];
    const total = w.reduce((a, b) => a + b, 0);
    return sets.map((set) => {
      if (total < 0.5) return 0;
      let inside = 0;
      for (const p of set) inside += w[p];
      return inside / total;
    });
  });
  const homeMajor = home.minor ? (home.tonic + 3) % 12 : home.tonic;
  let best = sets.map((_, t) => (t === homeMajor ? 0 : -0.3));
  const from = [];
  for (const fit of bars) {
    const top = best.indexOf(Math.max(...best));
    const row = [];
    best = best.map((b, t) => {
      const move = best[top] - 1.1;
      row.push(b >= move ? t : top);
      return Math.max(b, move) + fit[t] + (t === homeMajor ? 0.01 : 0);
    });
    from.push(row);
  }
  let t = best.indexOf(Math.max(...best));
  const path = new Array(bars.length);
  for (let b = bars.length - 1; b >= 0; b--) {
    path[b] = t;
    t = from[b][t];
  }
  return (i) => sets[path[grid.barAt(i * slot)] ?? homeMajor];
}

/**
 * The song's chords.
 * @returns {{ chords: [{ k, len, root, q, pcs }], key, slot }} spans on the grid (sixteenths), `slot` steps wide at least
 */
export function songHarmony({ lead, rhythm, low = [], tune = [] }, grid) {
  const beat = (grid.timeOf(grid.steps) - grid.timeOf(0)) / Math.max(1, grid.steps / TPB);
  const slot = beat < 0.36 ? TPB : TPB / 2;
  const N = Math.max(1, Math.ceil(grid.steps / slot));
  const W = Array.from({ length: N }, () => new Float64Array(12));
  const bassAt = Array.from({ length: N }, () => new Float64Array(12));
  const named = Array.from({ length: N }, () => []);

  /** Adds one note name for as long as it sounds, strongest where it's struck. */
  const add = (to, p, t0, t1, weight) => {
    const a = grid.stepOf(t0) / slot;
    const b = Math.max(a + 0.5, grid.stepOf(t1) / slot);
    for (let i = Math.max(0, Math.floor(a + 0.15)); i < Math.min(N, Math.ceil(b - 0.1)); i++) {
      const cover = Math.min(i + 1, b) - Math.max(i, a);
      if (cover > 0.12) to[i][p] += weight * Math.min(1, cover) * (i - a < 1 ? 1 : 0.7);
    }
  };
  for (const [tab, chordW, noteW] of [[rhythm, 1, 0.75], [lead, 0.7, 0.4]]) {
    const ev = partEvents(tab, { followPitch: true });
    ev.forEach((e, i) => {
      // a picked note rings about a beat, or until the hand moves on
      const next = ev[i + 1]?.t ?? Infinity;
      const stop = Math.max(e.end, Math.min(e.t + beat, Math.max(next, e.t + beat / 2)));
      const w = e.midis.length > 1 ? chordW : noteW;
      for (const p of new Set(e.midis.map(pc))) add(W, p, e.t, stop, w);
      const shape = e.midis.length > 1 && shapeOf(tab, e.chord);
      if (shape) for (let s = Math.floor(grid.stepOf(e.t) / slot + 0.15); s < Math.min(N, grid.stepOf(stop) / slot - 0.1); s++) if (s >= 0) named[s].push(shape);
    });
    // a held shape under picked strings (an arpeggio) carries the chart's own chord name
    for (const hs of tab?.handShapes || []) {
      const shape = shapeOf(tab, hs.chord);
      if (!shape) continue;
      for (let s = Math.max(0, Math.floor(grid.stepOf(hs.start) / slot + 0.15)); s < Math.min(N, grid.stepOf(hs.end) / slot - 0.1); s++) named[s].push(shape);
    }
  }
  low.forEach((e, i) => {
    const next = low[i + 1]?.t ?? Infinity;
    add(bassAt, pc(e.low), e.t, Math.min(Math.max(e.end, e.t + beat), next), 1);
  });
  for (const n of tune) if (n.d > beat * 0.4) add(W, pc(n.midi), n.t, n.t + n.d, 0.3);

  // the key, from everything heard
  const all = Array(12).fill(0);
  for (let i = 0; i < N; i++) for (let p = 0; p < 12; p++) all[p] += W[i][p] + bassAt[i][p];
  const key = findKey(all);
  const scaleAt = keysThrough(W, bassAt, grid, slot, key);

  // what each root's third is around here (sixteen bars either way), from every moment the bass or a power
  // chord sits on it: running totals of [minor, major] for each root
  const sums = [new Float64Array(24)];
  for (let i = 0; i < N; i++) {
    const t = Float64Array.from(sums[i]);
    for (let r = 0; r < 12; r++) {
      if (bassAt[i][r] < 0.4 && !(W[i][r] > 0.6 && W[i][(r + 7) % 12] > 0.6)) continue;
      t[r * 2] += W[i][(r + 3) % 12];
      t[r * 2 + 1] += W[i][(r + 4) % 12];
    }
    for (const s of named[i]) if (s.q === 'm') t[s.root * 2] += 0.6; else if (s.q === '') t[s.root * 2 + 1] += 0.6;
    sums.push(t);
  }
  const reach = Math.round((TPB * 4 * 16) / slot);
  const thirdAt = (i, r) => {
    const a = sums[Math.max(0, i - reach)];
    const b = sums[Math.min(N, i + reach)];
    return [b[r * 2] - a[r * 2], b[r * 2 + 1] - a[r * 2 + 1]];
  };
  const lean = (i, r) => {
    const [m, M] = thirdAt(i, r);
    const scale = scaleAt(i);
    // the key's own third counts for a little: it decides only where the song itself says nothing
    const a = m + (scale.has((r + 3) % 12) ? 1.2 : 0) + 0.4;
    const b = M + (scale.has((r + 4) % 12) ? 1.2 : 0) + 0.4;
    return Math.log(b / a); // above 0: major
  };

  // each half beat's fit to each chord, then the smoothest path through the song
  const S = 12 * KINDS.length;
  const fit = Array.from({ length: N }, () => null);
  for (let i = 0; i < N; i++) {
    const w = new Float64Array(12);
    let total = 0;
    for (let p = 0; p < 12; p++) total += w[p] = Math.min(1.4, W[i][p]) + bassAt[i][p] * 0.7;
    if (total < 0.2) continue;
    const scaleBy = Math.min(1.6, total) / total;
    const out = (fit[i] = new Float64Array(S));
    const scale = scaleAt(i);
    for (let r = 0; r < 12; r++) {
      const leans = lean(i, r);
      for (let q = 0; q < KINDS.length; q++) {
        const { iv, extra } = KINDS[q];
        let inside = 0;
        for (const x of iv) inside += w[(r + x) % 12];
        let s = inside - (total - inside) * 0.9 + w[r] * 0.35 + bassAt[i][r] * 0.55;
        // a fancier chord needs the note it's named for
        if (iv.length > 3 && w[(r + iv[3]) % 12] < 0.25) s -= 0.5;
        if (KINDS[q].q.startsWith('sus') && w[(r + iv[1]) % 12] < 0.3) s -= 0.6;
        if (KINDS[q].q === 'dim' && w[(r + 6) % 12] < 0.4) s -= 0.6;
        const t3 = iv.includes(4) ? 1 : iv.includes(3) ? -1 : 0;
        if (t3) s += 0.3 * Math.tanh(leans * t3);
        for (const x of iv) if (!scale.has((r + x) % 12) && w[(r + x) % 12] < 0.2) s -= 0.15;
        for (const nm of named[i]) {
          if (nm.root === r) s += 0.25 / named[i].length;
          if (nm.root === r && (nm.q === KINDS[q].q || (nm.q === '' && iv.includes(4)) || (nm.q === 'm' && iv.includes(3) && q !== 7))) s += 0.35 / named[i].length;
        }
        out[r * KINDS.length + q] = s * scaleBy - extra;
      }
    }
  }
  const barStart = new Set(grid.bars.map((b) => b.k0));
  const turn = (i) => {
    const k = i * slot;
    if (barStart.has(k)) return 0.5;
    if (k % TPB) return 1.7;
    const bar = grid.bars[grid.barAt(k)];
    return bar && bar.beats % 2 === 0 && k - bar.k0 === (bar.beats / 2) * TPB ? 0.75 : 1.05;
  };
  let best = new Float64Array(S);
  const from = Array.from({ length: N }, () => new Int16Array(S));
  for (let i = 0; i < N; i++) {
    let top = 0;
    for (let s = 1; s < S; s++) if (best[s] > best[top]) top = s;
    const move = best[top] - turn(i);
    const nextBest = new Float64Array(S);
    for (let s = 0; s < S; s++) {
      const stay = best[s];
      from[i][s] = stay >= move ? s : top;
      nextBest[s] = Math.max(stay, move) + (fit[i] ? fit[i][s] : 0);
    }
    best = nextBest;
  }
  let s = 0;
  for (let x = 1; x < S; x++) if (best[x] > best[s]) s = x;
  const path = new Int16Array(N);
  for (let i = N - 1; i >= 0; i--) {
    path[i] = s;
    s = from[i][s];
  }

  const chords = [];
  let quiet = 0;
  for (let i = 0; i < N; i++) {
    quiet = fit[i] ? 0 : quiet + slot;
    if (quiet > TPB * 4) continue; // nobody playing for over four beats: no chord to play
    const r = Math.floor(path[i] / KINDS.length);
    const kind = KINDS[path[i] % KINDS.length];
    const last = chords[chords.length - 1];
    if (last && last.root === r && last.q === kind.q && last.k + last.len === i * slot) last.len += slot;
    else chords.push({ k: i * slot, len: slot, root: r, q: kind.q, pcs: kind.iv.map((x) => (r + x) % 12) });
  }
  // a third nobody plays and the key can't vouch for stays out: root and fifth are never wrong
  for (const c of chords) {
    if (c.q !== '' && c.q !== 'm') continue;
    const mid = Math.floor((c.k + c.len / 2) / slot);
    const [m, M] = thirdAt(mid, c.root);
    const x = c.q === 'm' ? 3 : 4;
    const sure = c.q === 'm' ? m > M : M > m;
    if (!sure && !scaleAt(mid).has((c.root + x) % 12)) Object.assign(c, { q: '5', pcs: [c.root, (c.root + 7) % 12] });
  }
  for (const c of chords) c.name = chordName(c, key.fifths);
  return { chords, key, slot, scaleAt: (k) => scaleAt(Math.max(0, Math.min(N - 1, Math.floor(k / slot)))) };
}
