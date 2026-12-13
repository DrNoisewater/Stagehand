// Solo piano reduction. Keep charted attacks in seconds for scoring and use
// the score grid only to decide what fits under each hand.
import { TPB, makeGrid, detectFeel, snapper, partEvents, readChords, findKey, chordName } from './piano-arrange.js';

const byStep = (a, b) => a.k - b.k || a.t - b.t;
const pitched = w => Number.isFinite(w.p) && w.p >= 36 && w.p <= 96;
const pc = m => (m % 12 + 12) % 12;
const end = n => n.k + n.len;

function attacks(events, grid, low = false) {
  const out = [];
  for (const e of events) {
    const midi = low ? e.low : e.top;
    if (!Number.isFinite(midi)) continue;
    const k = grid.q(e.t);
    const n = { k, t: e.t, midi, len: e.end > e.t ? Math.max(1, grid.q(e.end) - k) : TPB,
      duration: e.end > e.t ? Math.max(0.055, e.end - e.t) : null,
      from: low ? 'bass' : 'guitar', strum: e.midis.length > 1 };
    const last = out.at(-1);
    if (last?.k === k) {
      if (low ? midi >= last.midi : midi <= last.midi) continue;
      out.pop();
    }
    out.push(n);
  }
  return out;
}

// A charted syllable wins even when it is chromatic. Only use detections
// in uncovered time, including runs during otherwise unpitched words.
function vocals(lyrics, line, grid) {
  const notes = new Map();
  const occupied = new Set();
  function add(t, d, midi, word, from) {
    const k = grid.q(t);
    const len = Math.max(1, grid.q(t + d) - k);
    if ((notes.get(k)?.len || 0) >= len) return;
    notes.set(k, { k, len, t, duration: Math.max(0.055, d), midi: Math.round(midi), word, from });
    if (from === 'voice') for (let i = k; i < k + len; i++) occupied.add(i);
  }
  for (const w of lyrics) if (pitched(w)) add(w.t, w.d || 0.2, w.p, w.w, 'voice');
  for (const n of line || []) {
    if (!Number.isFinite(n.t) || !Number.isFinite(n.d) || n.d < 0.09 || !(n.midi >= 36 && n.midi <= 96)) continue;
    const k = grid.q(n.t);
    if (occupied.has(k) || occupied.has(grid.q(n.t + n.d / 2))) continue;
    const w = lyrics.find(x => !pitched(x) && Math.abs(x.t - n.t) < 0.12);
    add(n.t, n.d, n.midi, w?.w, 'stem');
  }
  return [...notes.values()].sort(byStep);
}

// Dynamic programming over octave choices. Preserve intervals within a
// phrase, plan ahead for register changes, and penalize fast wide jumps.
function register(line, lo, hi, center) {
  let row = [];
  let prev;
  for (const n of line) {
    const next = [];
    for (let m = lo + pc(n.midi - lo); m <= hi; m += 12) {
      let cost = row.length ? Infinity : 0;
      let parent;
      for (const p of row) {
        const jump = Math.abs(m - p.m);
        const continuous = n.from === prev.from && n.k - prev.k <= 2 * TPB;
        const changed = continuous && m - p.m !== n.midi - prev.midi;
        const price = p.cost + 0.18 * jump + (changed ? 5 : 0)
          + Math.max(0, jump - 7) ** 2 * (n.t - prev.t < 0.32 ? 0.45 : 0.06);
        if (price < cost) { cost = price; parent = p; }
      }
      next.push({ m, parent, cost: cost + 0.012 * (m - center) ** 2 });
    }
    row = next;
    prev = n;
  }
  let best = row.sort((a, b) => a.cost - b.cost)[0];
  for (let i = line.length - 1; i >= 0; i--) {
    line[i].midi = best.m;
    best = best.parent;
  }
}

// Keep the first attack even in a wholly syncopated phrase. Prefer an
// accented note over a nearby passing note, never a fill over a singer.
function reduce(line, spacing) {
  const out = [];
  const weight = n => (['voice', 'stem'].includes(n.from) ? 10 : 0)
    + (n.k % TPB === 0 ? 3 : n.k % 2 === 0 ? 1 : 0) + Math.min(n.len, TPB) / TPB;
  for (const n of line) {
    const last = out.at(-1);
    if (last && n.k - last.k < spacing) {
      if (weight(n) <= weight(last)) continue;
      out.pop();
    }
    out.push({ ...n });
  }
  return out;
}

function finish(line, hand, grid) {
  for (let i = 0; i < line.length; i++) {
    const n = line[i], next = line[i + 1];
    n.hand = hand;
    n.role = hand === 'L' ? 'bass' : 'melody';
    if (next) n.len = Math.min(n.len, next.k - n.k);
    // Retain actual release times, especially for swung notes and staccato.
    const duration = n.duration || grid.timeOf(end(n)) - grid.timeOf(n.k);
    n.d = Math.min(duration, next ? next.t - n.t : Infinity);
    delete n.duration;
    if (n.word) n.word = n.word.replace(/\+$/, '');
  }
}

// Place inner voices below the melody only on structural attacks. They
// release with the melody or the chord change, whichever comes first.
function harmonize(right, chords, expert, grid) {
  const out = [];
  let i = 0, previous = 62;
  for (const n of right) {
    while (i < chords.length && end(chords[i]) <= n.k) i++;
    const c = chords[i];
    if (!c || c.k > n.k || n.len < 2) continue;
    if (n.k !== c.k && grid.bars[grid.barAt(n.k)].k0 !== n.k && !(expert && n.strum)) continue;
    const candidates = [];
    for (let m = n.midi - 3; m >= Math.max(55, n.midi - 12); m--) {
      if (!c.pcs.includes(pc(m))) continue;
      const third = [3, 4].includes(pc(m - c.root));
      candidates.push({ m, cost: Math.abs(previous - m) + (third ? -3 : 0) });
    }
    candidates.sort((a, b) => a.cost - b.cost);
    if (!candidates.length) continue;
    previous = candidates[0].m;
    for (const { m } of candidates.slice(0, expert ? 2 : 1)) {
      if (m !== previous && Math.abs(m - previous) < 3) continue;
      out.push({ k: n.k, t: n.t, len: Math.min(n.len, end(c) - n.k),
        d: Math.min(n.d, grid.timeOf(end(c)) - n.t), midi: m, role: 'chord', hand: 'R' });
    }
  }
  return out;
}

export function soloArrangement({ lead, rhythm, bass, bassEvents = [], lyrics = [], singerLine, beats, length }) {
  const tabs = [lead, rhythm, bass].filter(Boolean);
  // Discard duplicate or backward beat markers before tempo interpolation.
  const timeline = [];
  for (const b of (beats?.length >= 2 ? beats : tabs.find(x => x.beats?.length >= 2)?.beats) || []) {
    if (Number.isFinite(b?.t) && (!timeline.length || b.t > timeline.at(-1).t)) timeline.push(b);
  }
  const grid = makeGrid(timeline, length || tabs[0]?.length);
  const guitar = partEvents(lead), backing = partEvents(rhythm), low = bass ? partEvents(bass) : bassEvents;
  const feel = detectFeel([...guitar, ...backing, ...low].map(e => e.t), grid);
  grid.q = snapper(grid, feel);
  // Use sounding pitches, since chord shape labels may precede capo or tuning changes.
  const band = [...backing, ...guitar.filter(e => !backing.length || e.midis.length > 1)].sort((a,b) => a.t - b.t);
  const chords = readChords({ rhythm: band, bass: low }, grid);
  const voice = vocals(lyrics, singerLine, grid);
  const tune = [...voice];
  const busy = new Set();
  function reserve(n, before, after) {
    for (let k = n.k - before; k < end(n) + after; k++) busy.add(k);
  }
  for (const n of voice) reserve(n, 2, 1);
  // Let the guitar answer in rests, including when lead drops out for a verse.
  for (const events of [guitar, backing]) {
    const fills = attacks(events, grid).filter(n => !busy.has(n.k));
    for (const n of fills) { tune.push(n); reserve(n, 0, 0); }
  }
  const left = attacks(low, grid, true);
  if (!guitar.length && !backing.length) {
    // A bass-only chart contains no evidence for a new vocal melody.
    for (const n of left) if (!busy.has(n.k)) tune.push({ ...n, from: 'bassRiff' });
  }
  tune.sort(byStep);
  if (!left.length) {
    for (const c of chords) {
      for (let k = c.k; k < end(c); k += TPB * 2) {
        left.push({ k, t: grid.timeOf(k), midi: c.root, len: Math.min(TPB * 2, end(c) - k), from: 'root' });
      }
    }
    // Support single-note passages even if other sections have chords.
    let last = -Infinity, i = 0;
    const accents = [];
    // Use the guitar itself, even when the singer owns the right hand.
    const accompaniment = attacks([...backing, ...guitar].sort((a,b) => a.t - b.t), grid, true);
    for (const n of accompaniment) {
      if (n.k - last < TPB * 2) continue;
      while (i < left.length && left[i].k <= n.k) i++;
      if (i && n.k < Math.max(end(left[i - 1]), left[i - 1].k + TPB * 2)) continue;
      if (i < left.length && left[i].k - n.k < TPB) continue;
      accents.push({ ...n, duration: null, len: Math.min(n.len, TPB), from: 'riff' });
      last = n.k;
    }
    left.push(...accents);
    left.sort(byStep);
  }
  register(tune, 58, 88, 70);
  register(left, 29, 52, 42);
  const weights = Array(12).fill(0);
  for (const n of [...tune, ...left]) weights[pc(n.midi)] += n.len;
  for (const c of chords) for (const p of c.pcs) weights[p] += c.len;
  const key = findKey(weights);
  for (const c of chords) { c.t = grid.timeOf(c.k); c.name = chordName(c, key.fifths); }
  const levels = {};
  for (const [id, r, l] of [['easy', 4, 0], ['medium', 2, 4], ['hard', 1, 2], ['expert', 1, 1]]) {
    const right = reduce(tune, r), bassNotes = l ? reduce(left, l) : [];
    finish(right, 'R', grid);
    finish(bassNotes, 'L', grid);
    const inner = r === 1 ? harmonize(right, chords, id === 'expert', grid) : [];
    levels[id] = [...right, ...bassNotes, ...inner].filter(n => n.d > 0).sort((a,b) => a.t - b.t || a.midi - b.midi);
  }
  const sources = { voice: !!voice.length, bass: !!low.length, rhythm: !!backing.length,
    riff: tune.some(n => n.from === 'guitar'), tuneless: !!lyrics.length && !voice.length };
  const words = lyrics.map(w => ({ k: grid.q(w.t), text: String(w.w || '').replace(/\+$/, '') }));
  const holds = chords.filter(c => c.len >= 2 * TPB &&
    !left.some(n => n.k >= c.k && n.k < end(c) && !c.pcs.includes(pc(n.midi))));
  const pedal = holds.map(c => ({ k: c.k, len: c.len, t: c.t + 0.04,
    d: Math.max(0.05, grid.timeOf(end(c)) - c.t - 0.08) }));
  return { grid, key, chords, feel, levels, sources, words,
    pedals: { easy: [], medium: pedal, hard: pedal, expert: pedal } };
}
