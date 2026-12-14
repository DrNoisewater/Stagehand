// Solo piano reduction. Keep charted attacks in seconds for scoring and use
// the score grid only to decide what fits under each hand.
import { TPB, makeGrid, detectFeel, snapper, partEvents, bestChord, readChords, findKey, chordName } from './piano-arrange.js';

const byStep = (a, b) => a.k - b.k || a.t - b.t;
const pitched = w => Number.isFinite(w.p) && w.p >= 36 && w.p <= 96;
const pc = m => (m % 12 + 12) % 12;
const end = n => n.k + n.len;

// A muted-only arrangement cannot carry a piano line. Keep trying the
// other charts (including bonus parts) before falling back to audio.
export async function loadPianoParts(list, read) {
  async function load(...types) {
    const candidates = list.filter(p => types.includes(p.type)).sort((a, b) =>
      Number(!!a.bonus) - Number(!!b.bonus) || Number(!!b.represent) - Number(!!a.represent)
      || types.indexOf(a.type) - types.indexOf(b.type));
    for (const p of candidates) {
      const tab = await read(p.id).catch(() => null);
      const playable = x => !x.mute && Number.isInteger(x.s) && x.s >= 0 && x.s < (p.type === 'bass' ? 4 : 6)
        && Number.isInteger(x.f) && x.f >= 0;
      if (tab?.notes?.some(playable) || tab?.chordEvents?.some(e => e.strings?.some(playable))) return tab;
    }
    return null;
  }
  const [lead, rhythm, bass] = await Promise.all([load('lead', 'combo'), load('rhythm'), load('bass')]);
  const tabs = [lead, rhythm, bass].filter(Boolean);
  if (!tabs.length) throw new Error('this song has no playable guitar or bass notes');
  return { lead, rhythm, bass, lyrics: tabs.find(t => t.lyrics?.length)?.lyrics || [],
    beats: tabs.find(t => t.beats?.length > 1)?.beats, length: Math.max(...tabs.map(t => t.length || 0)) };
}

// A partial beat map must not hide the pickup or the ending on the sheet.
// Extend at the local tempo only where there are notes beyond the map.
export function soloGrid(beats, length, events, lyrics, line) {
  const markers = [];
  for (const b of beats || []) {
    if (Number.isFinite(b?.t) && (!markers.length || b.t - markers.at(-1).t >= 0.05)) markers.push(b);
  }
  let first = Infinity, last = 0;
  for (const group of [events, lyrics, line || []]) {
    for (const n of group) {
      if (!Number.isFinite(n.t)) continue;
      first = Math.min(first, n.t);
      const release = n.end ?? n.t + (n.d || 0);
      last = Math.max(last, Number.isFinite(release) ? release : n.t);
    }
  }
  if (markers.length < 2) return makeGrid([], Math.max(length || 0, last));
  const start = markers[0].t, stop = markers.at(-1).t;
  const head = markers[1].t - start, tail = stop - markers.at(-2).t;
  if (first >= start && last < stop - tail / 8) return makeGrid(markers);
  const starts = [];
  markers.forEach((b, i) => { if (b.m >= 0) starts.push(i); });
  const meter = starts.length >= 2 ? starts.at(-1) - starts.at(-2) : 4;
  const before = Math.max(0, Math.ceil((start - first) / head));
  const extra = Math.max(0, Math.ceil((last - stop) / tail) + 1);
  const anchor = starts.at(-1) ?? 0;
  const at = i => ({ t: i < 0 ? start + i * head : stop + (i - markers.length + 1) * tail,
    m: (i - (i < 0 ? starts[0] || 0 : anchor)) % meter === 0 ? 0 : -1 });
  const padded = Array.from({ length: before }, (_, i) => at(i - before));
  if (starts.length === 0) markers.forEach((b, i) => { if (i % meter === 0) markers[i] = { ...b, m: i / meter }; });
  return makeGrid(padded.concat(markers, Array.from({ length: extra }, (_, i) => at(markers.length + i))));
}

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

// A single disagreement could be a harmony or a scoop. Correct a pitched
// lyric only when several nearby clear syllables contradict the chart.
function unreliable(words, reads, index) {
  let heard = 0, wrong = 0;
  for (let i = Math.max(0, index - 3); i <= Math.min(words.length - 1, index + 3); i++) {
    const w = words[i], r = reads[i];
    if (Math.abs(w.t - words[index].t) > 4 || !pitched(w) || !(r?.q >= 0.7) || !pitched(r)) continue;
    heard++;
    if (Math.abs(pc(r.p - w.p + 6) - 6) > 1.5) wrong++;
  }
  return wrong >= 3 && wrong >= heard * 0.7;
}

// Respect an intentional rest in the bass chart. Only fill a substantial
// hole if the isolated track supports a phrase of distinct stable pitches.
export function bassLine(chart, audio) {
  if (!audio.length) return chart;
  const stem = audio.map(n => ({ ...n, stem: true }));
  if (!chart.length) return stem;
  const out = [...chart];
  let start = 0, cursor = 0;
  for (let i = 0; i <= chart.length; i++) {
    const stop = chart[i]?.t ?? Infinity;
    const fill = [];
    while (cursor < stem.length && stem[cursor].t < stop) {
      const n = stem[cursor++];
      if (n.t >= start + 0.12 && n.end <= stop - 0.08 && n.end - n.t >= 0.11) fill.push(n);
    }
    if (stop - start >= 1.5 && fill.length >= 3 && fill.some(n => n.low !== fill[0].low)) out.push(...fill);
    if (chart[i]) start = Math.max(start, chart[i].end, chart[i].t + 0.2);
  }
  return out.sort((a,b) => a.t - b.t);
}

// With no lyrics the reader receives consecutive time windows. Their
// padded edges can overlap, and a window start is not a new syllable.
// Merge only touching portions of one pitch. Preserve actual silence.
function joinWindows(line) {
  const joined = [];
  for (const n of [...line].sort((a,b) => a.t - b.t)) {
    const prev = joined.at(-1);
    if (prev && prev.midi === n.midi && n.t <= prev.t + prev.d + 0.011)
      prev.d = Math.max(prev.d, n.t + n.d - prev.t);
    else joined.push({ ...n });
  }
  return joined;
}

function vocals(lyrics, line, grid, singerWords) {
  if (!lyrics.length && line?.length) line = joinWindows(line);
  const notes = new Map();
  const occupied = new Set();
  function add(t, d, midi, word, from) {
    if (!Number.isFinite(t) || !Number.isFinite(d) || d <= 0) return;
    const k = grid.q(t);
    const len = Math.max(1, grid.q(t + d) - k);
    const old = notes.get(k);
    if (old && (old.from === from ? old.len >= len : old.from === 'voice')) return;
    notes.set(k, { k, len, t, duration: Math.max(0.055, d), midi: Math.round(midi), word, from });
    if (from === 'voice') for (let i = k; i < k + len; i++) occupied.add(i);
  }
  for (let i = 0; i < lyrics.length; i++) {
    const w = lyrics[i], r = singerWords?.[i];
    // A vowel can take hundreds of milliseconds to settle. Use the
    // word timestamp when the reader can identify its main note, even
    // when the pitch trace broke into several short, identical pieces.
    const inferred = !pitched(w);
    if (inferred && !(r?.q >= 0.25 && pitched(r))) continue;
    const d = w.d || 0.2;
    const clear = r?.q >= 0.7 && pitched(r);
    const corrected = !inferred && clear && Math.abs(pc(r.p - w.p + 6) - 6) > 1.5 && unreliable(lyrics, singerWords, i);

    // Retain the chart onset, then follow stable extra pitches on the
    // same syllable. A short bend or vibrato is not a new piano key.
    const run = (clear || inferred) && line?.length && d >= 0.3 ? line.filter(n =>
      n.d >= 0.12 && n.t >= w.t - 0.08 && n.t < Math.min(w.t + d - 0.1, lyrics[i + 1]?.t ?? Infinity) && n.midi >= 36 && n.midi <= 96) : [];
    // On an unpitched lyric the first note of a run need not be the
    // dominant pitch of the whole word. Require an early, stable onset.
    const opening = inferred && run.length > 1 && run[0].t <= w.t + 0.12 &&
      run.some(n => n.midi === Math.round(r.p)) && Math.abs(run[0].midi - r.p) <= 12;
    const pitch = opening ? run[0].midi : inferred || corrected ? Math.round(r.p) : w.p;
    add(w.t, d, pitch, w.w, inferred || corrected ? 'stem' : 'voice');
    if (inferred || corrected) for (let k = grid.q(w.t); k < grid.q(w.t + d); k++) occupied.add(k);
    if (run.length < 2 || run[0].t > w.t + 0.12 || pc(run[0].midi) !== pc(pitch)) continue;
    const shift = pitch - run[0].midi;
    let previous = pitch;
    for (const n of run.slice(1)) {
      const midi = n.midi + shift;
      if (midi === previous || Math.abs(midi - previous) > 12 || grid.q(n.t) <= grid.q(w.t)) continue;
      add(n.t, Math.min(w.t + d - n.t, n.d), midi, '', 'stem');
      previous = midi;
    }
  }
  for (const n of line || []) {
    if (!Number.isFinite(n.t) || !Number.isFinite(n.d) || n.d < 0.09 || !(n.midi >= 36 && n.midi <= 96)) continue;
    const k = grid.q(n.t);
    if (occupied.has(k) || occupied.has(grid.q(n.t + n.d / 2))) continue;
    const w = lyrics.find(x => !pitched(x) && Math.abs(x.t - n.t) < 0.12);
    add(n.t, n.d, n.midi, w?.w, 'stem');
  }
  // The reader can recover an individual word when its contour is too
  // short or fragmented to form a run. Never double a detected attack.
  if (singerWords?.length) {
    for (const n of notes.values()) for (let i = n.k; i < end(n); i++) occupied.add(i);
    lyrics.forEach((w, i) => {
      if (pitched(w) || !singerWords[i] || !pitched(singerWords[i])) return;
      const k = grid.q(w.t), d = w.d || 0.2;
      for (let j = k; j < Math.max(k + 1, grid.q(w.t + d)); j++) if (occupied.has(j)) return;
      add(w.t, d, singerWords[i].p, w.w, 'stem');
    });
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
        // Chord roots are pitch classes, not an actual recorded interval.
        // A written octave is a comfortable alternating thumb/pinky figure.
        const continuous = n.from !== 'root' && n.from === prev.from && n.k - prev.k <= 2 * TPB;
        const interval = n.midi - prev.midi;
        const octave = continuous && Math.abs(interval) === 12;
        const changed = continuous && m - p.m !== interval;
        const reach = octave ? 12 : 7;
        const price = p.cost + 0.18 * jump + (changed ? (octave ? 10 : 5) : 0)
          + Math.max(0, jump - reach) ** 2 * (n.t - prev.t < 0.32 ? 0.45 : 0.06);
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

// Pick the best spaced set for the whole phrase. Greedily replacing
// pickups with the next accent can wipe out syncopated lines. Give the
// vocal melody priority over guitar fills when they compete for a slot.
function reduce(line, spacing) {
  // Two strings of one slightly rolled attack may round to different
  // sixteenths. Do not ask for a second strike only milliseconds later.
  const minGap = 0.05;
  const score = new Float64Array(line.length + 1);
  const take = new Int32Array(line.length);
  let j = 0;
  for (let i = 0; i < line.length; i++) {
    const n = line[i];
    while (j < i && n.k - line[j].k >= spacing && n.t - line[j].t >= minGap - 1e-6) j++;
    const vocal = n.from === 'voice' || n.from === 'stem';
    const accent = n.k % TPB === 0 ? 3 : n.k % 2 === 0 ? 1 : 0;
    const weight = (vocal ? 18 : 4) + (n.from === 'voice' ? 5 : 0) + accent + Math.min(n.len, TPB) / TPB;
    const value = score[j] + weight;
    take[i] = value > score[i] ? j : -1;
    score[i + 1] = Math.max(score[i], value);
  }
  const out = [];
  for (let i = line.length - 1; i >= 0;) {
    if (take[i] < 0) i--;
    else { out.push({ ...line[i] }); i = take[i] - 1; }
  }
  return out.reverse();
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
    if (n.word) n.word = String(n.word).replace(/\+$/, '');
  }
}

// Place inner voices below the melody only on structural attacks. They
// release with the melody or the chord change, whichever comes first.
function harmonize(right, left, chords, expert, grid) {
  const out = [];
  let i = 0, bassIndex = 0, previous = 62;
  for (const n of right) {
    while (i < chords.length && end(chords[i]) <= n.k) i++;
    // A vocal pickup can cross several chord changes. Keep that key
    // down while playing only the new supporting tones underneath it.
    for (let j = i; j < chords.length && chords[j].k < end(n); j++) {
      const c = chords[j];
      const k = Math.max(c.k, n.k);
      const stop = Math.min(end(c), end(n));
      if (stop - k < 2) continue;
      if (k !== c.k && grid.bars[grid.barAt(k)].k0 !== k && !(expert && n.strum)) continue;
      const t = k === n.k ? n.t : c.t;
      const change = chords[j + 1];
      const release = change?.k === end(c) ? change.t : grid.timeOf(end(c));
      const d = Math.min(n.t + n.d, release) - t;
      if (d < 0.09 || t < n.t) continue;
      while (bassIndex < left.length && left[bassIndex].k <= k) bassIndex++;
      const bass = left[bassIndex - 1];
      const bassPC = bass && end(bass) > k ? pc(bass.midi) : null;
      const candidates = [];
      // Prefer the third and seventh. Use the actual bass in inversions,
      // so a third already under the left hand doesn't need doubling.
      for (let m = n.midi - 3; m >= Math.max(55, n.midi - 11); m--) {
        if (!c.pcs.includes(pc(m))) continue;
        const interval = pc(m - c.root);
        const color = [3, 4].includes(interval) ? 5 : [10, 11].includes(interval) ? 3 : 0;
        const duplicate = pc(m) === bassPC ? 8 : 0;
        candidates.push({ m, cost: Math.abs(previous - m) * 0.55 - color + duplicate });
      }
      candidates.sort((a, b) => a.cost - b.cost);
      if (!candidates.length) continue;
      previous = candidates[0].m;
      for (const { m } of candidates) {
        if (m !== previous && (Math.abs(m - previous) < 3 || pc(m) === bassPC)) continue;
        out.push({ k, t, len: stop - k, d, midi: m, role: 'chord', hand: 'R' });
        if (!expert || m !== previous) break;
      }
    }
  }
  return out;
}

// Clear the pedal at a bar line or a moving non-chord tone. A long
// repeated harmony should not sustain an entire scale or verse.
export function pedalMarks(chords, notes, grid) {
  const pedal = [];
  let i = 0;
  for (const c of chords) {
    for (let k = c.k; k < end(c);) {
      const stop = Math.min(end(c), grid.bars[grid.barAt(k)].k1);
      if (stop <= k) break;
      while (i < notes.length && notes[i].k < k) i++;
      let cut = stop, release = grid.timeOf(stop);
      for (let j = i; j < notes.length && notes[j].k < stop; j++) {
        if (c.pcs.includes(pc(notes[j].midi))) continue;
        cut = notes[j].k;
        release = notes[j].t;
        break;
      }
      const t = grid.timeOf(k) + 0.04;
      if (cut - k >= TPB * 2 && release > t + 0.1)
        pedal.push({ k, len: cut - k, t, d: release - t - 0.04 });
      k = stop;
    }
  }
  return pedal;
}

// A repeating picked pattern can spell one chord across a measure.
// Require several strings and an exact pitch-class match. Keep the
// original single-note attacks for the melody and for guitar solos.
export function brokenChords(events, grid) {
  const bars = new Map();
  for (const e of events) {
    const bar = grid.bars[grid.barAt(grid.q(e.t))];
    if (!bars.has(bar)) bars.set(bar, []);
    bars.get(bar).push(e);
  }
  const out = [];
  for (const [bar, group] of bars) {
    const first = group[0], last = group.at(-1);
    if (group.length < 5 || grid.q(first.t) !== bar.k0 || grid.q(last.t) < bar.k1 - TPB ||
        group.some(e => e.midis.length !== 1) || new Set(group.map(e => e.string)).size < 3) continue;
    const midis = [...new Set(group.map(e => e.top))].sort((a,b) => a - b);
    if (first.low !== midis[0] || midis.length >= group.length) continue;
    const weights = Array(12).fill(0);
    for (const m of midis) weights[pc(m)]++;
    const c = bestChord(weights, pc(first.low));
    if (!c || c.pcs.length < 3 || c.inside < 0.999 || c.heard !== c.pcs.length) continue;
    out.push({ t: first.t, end: grid.timeOf(bar.k1), midis, low: first.low, top: midis.at(-1) });
  }
  return out;
}

export function soloArrangement({ lead, rhythm, bass, bassEvents = [], lyrics = [], singerLine, singerWords, beats, length }) {
  const tabs = [lead, rhythm, bass].filter(Boolean);
  const guitar = partEvents(lead, { followPitch: true });
  const backing = partEvents(rhythm, { followPitch: true });
  const chartBass = partEvents(bass, { followPitch: true });
  const low = bassLine(chartBass, bassEvents);
  const events = [...guitar, ...backing, ...low];
  const grid = soloGrid(beats?.length >= 2 ? beats : tabs.find(x => x.beats?.length >= 2)?.beats,
    length || tabs[0]?.length, events, lyrics, singerLine);
  const feel = detectFeel(events.map(e => e.t), grid);
  grid.q = snapper(grid, feel);
  // Trust the sounding pitches of a rhythm strum over a simultaneous
  // lead double stop. Retain actual strum timing for inferred bass roots.
  const rhythmStrums = new Set(backing.filter(e => e.midis.length > 1).map(e => grid.q(e.t)));
  const band = [...backing, ...guitar.filter(e => !backing.length ||
    (e.midis.length > 1 && !rhythmStrums.has(grid.q(e.t))))].sort((a,b) => a.t - b.t);
  const broken = brokenChords(band, grid);
  if (broken.length) band.push(...broken);
  const strums = new Map(band.filter(e => e.midis.length > 1).map(e => [grid.q(e.t), e.t]));
  const chords = readChords({ rhythm: band, bass: low }, grid);
  const voice = vocals(lyrics, singerLine, grid, singerWords);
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
        left.push({ k, t: strums.get(k) ?? grid.timeOf(k), midi: c.root, len: Math.min(TPB * 2, end(c) - k), from: 'root' });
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
  register(left, 28, 52, 42);
  const weights = Array(12).fill(0);
  for (const n of [...tune, ...left]) weights[pc(n.midi)] += n.len;
  for (const c of chords) for (const p of c.pcs) weights[p] += c.len;
  const key = findKey(weights);
  for (const c of chords) { c.t = strums.get(c.k) ?? grid.timeOf(c.k); c.name = chordName(c, key.fifths); }
  const levels = {};
  for (const [id, r, l] of [['easy', 4, 0], ['medium', 2, 4], ['hard', 1, 2], ['expert', 1, 1]]) {
    const right = reduce(tune, r), bassNotes = l ? reduce(left, l) : [];
    finish(right, 'R', grid);
    finish(bassNotes, 'L', grid);
    const inner = r === 1 ? harmonize(right, bassNotes, chords, id === 'expert', grid) : [];
    levels[id] = [...right, ...bassNotes, ...inner].filter(n => n.d > 0).sort((a,b) => a.t - b.t || a.midi - b.midi);
  }
  const sources = { stemVoice: voice.some(n => n.from === 'stem'), stemBass: low.some(e => e.stem),
    voice: !!voice.length, bass: !!low.length, rhythm: !!backing.length,
    riff: tune.some(n => n.from === 'guitar'), tuneless: !!lyrics.length && !voice.length };
  const words = lyrics.map(w => ({ k: grid.q(w.t), text: String(w.w || '').replace(/\+$/, '') }));
  const pedals = { easy: [] };
  for (const id of ['medium', 'hard', 'expert']) pedals[id] = pedalMarks(chords, levels[id], grid);
  return { grid, key, chords, feel, levels, sources, words, pedals };
}
