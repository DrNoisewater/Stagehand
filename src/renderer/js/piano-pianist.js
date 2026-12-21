// The Pianist part: the song arranged the way a pianist plays a cover, not the band's lines copied onto keys.
// Measured against 1,700 people's piano covers of pop songs: a full chord rings on about seven beats in ten,
// two to four keys go down together on the first beat of a bar, and the left hand keeps one pattern going
// through a whole section. So:
// - Left hand: the bass part's own notes at the bottom, on the bass player's own accents, with the chord
//   rolled above them (root, fifth, octave, tenth) between those.
// - Right hand: the singer's tune on top with the chord's notes tucked under it; when the singer rests, the
//   guitar's riff or solo, or chords on the song's own strum.
// - Pedal: down with each chord, up for the next.
// The chords come from piano-harmony.js, the singer's notes from piano-voice.js.
import { TPB, detectFeel, snapper, partEvents, playable } from './piano-arrange.js';
import { soloGrid, bassLine } from './piano-solo.js';
import { singingSpans, shiftFor, fold, riffNotes, onSteps, thin } from './piano-melody.js';
import { songHarmony } from './piano-harmony.js';
import { voiceTune } from './piano-voice.js';

const pc = (m) => ((m % 12) + 12) % 12;
const end = (n) => n.k + n.len;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/**
 * What each level asks of the hands. Gaps are the shortest time (seconds) between two strikes of one hand, so
 * a fast song doesn't turn into a harder level. `keys` is the most keys one hand ever has down.
 */
export const LEVELS = {
  easy: { keys: 2, tune: 0.3, left: 1.1, comp: 1.4, under: [0, 0, 0], chord: 2, comps: 1 },
  medium: { keys: 3, tune: 0.2, left: 0.4, comp: 0.8, under: [1, 1, 0], chord: 3, comps: 2 },
  hard: { keys: 3, tune: 0.115, left: 0.24, comp: 0.3, under: [2, 1, 0], chord: 3, comps: 4 },
  expert: { keys: 4, tune: 0.075, left: 0.19, comp: 0.24, under: [2, 2, 1], chord: 3, comps: 8, octaves: true },
};

/** The song's sections with how hard the band plays in each (0 to 1), so a chorus sounds bigger than a verse. */
function sectionsOf(tabs, grid, { low, guitar, backing }) {
  const named = tabs.map((t) => t.sections).find((s) => s?.length > 2) || [];
  const cuts = new Map([[0, '']]);
  for (const s of named) {
    if (!Number.isFinite(s.start)) continue;
    const k = grid.q(s.start);
    let b = grid.barAt(k);
    if (grid.bars[b + 1] && grid.bars[b + 1].k0 - k < k - grid.bars[b].k0) b++;
    cuts.set(b, String(s.name || ''));
  }
  if (cuts.size < 3) for (let b = 8; b < grid.bars.length; b += 8) cuts.set(b, '');
  const starts = [...cuts.keys()].sort((a, b) => a - b);
  const out = starts.map((b0, i) => ({ b0, b1: starts[i + 1] ?? grid.bars.length, name: cuts.get(b0).toLowerCase() })).filter((s) => s.b1 > s.b0);
  for (const s of out) {
    const k0 = grid.bars[s.b0].k0;
    const k1 = grid.bars[s.b1 - 1].k1;
    const inside = (list) => list.filter((e) => grid.q(e.t) >= k0 && grid.q(e.t) < k1);
    const beats = Math.max(1, (k1 - k0) / TPB);
    const strum = inside(backing);
    s.k0 = k0;
    s.k1 = k1;
    s.raw = (strum.length + inside(guitar).length * 0.6 + inside(low).length * 0.6) / beats + strum.reduce((a, e) => a + e.midis.length, 0) / beats / 6;
  }
  const ranked = [...out].sort((a, b) => a.raw - b.raw);
  for (const s of out) {
    const place = ranked.length > 1 ? ranked.indexOf(s) / (ranked.length - 1) : 0.5;
    s.energy = clamp(place + (/chorus|hook/.test(s.name) ? 0.25 : /verse|intro|breakdown/.test(s.name) ? -0.1 : 0), 0, 1);
  }
  return out;
}

/** Which steps of the bar a player hits in most bars of a section, strongest first: the song's groove. */
function groove(events, s, grid, share = 0.45) {
  const hits = new Map();
  let bars = 0;
  for (let b = s.b0; b < s.b1; b++) {
    const bar = grid.bars[b];
    const seen = new Set();
    for (const e of events) if (e.k >= bar.k0 && e.k < bar.k1) seen.add(e.k - bar.k0);
    if (!seen.size) continue;
    bars++;
    for (const x of seen) hits.set(x, (hits.get(x) || 0) + 1);
  }
  return [...hits].filter(([, n]) => n >= Math.max(1, bars * share)).map(([x, n]) => ({ x, w: n / bars + (x === 0 ? 1 : x % (TPB * 2) === 0 ? 0.5 : x % TPB === 0 ? 0.35 : x % 2 === 0 ? 0.1 : 0) })).sort((a, b) => b.w - a.w);
}

/** The strongest of those steps that one hand can play at a level, in order. */
function pickSteps(steps, gap, most) {
  const out = [];
  for (const { x } of steps) {
    if (out.length >= most) break;
    if (out.every((y) => Math.abs(y - x) >= gap)) out.push(x);
  }
  return out.sort((a, b) => a - b);
}

/** The notes above a bass note for a rolled left hand: about a fifth, an octave, a tenth, a twelfth up. */
function tower(low, chord, top) {
  const inChord = (m) => chord.pcs.includes(pc(m));
  const near = (from, to, want) => {
    let best = null;
    for (let m = from; m <= to; m++) if (inChord(m) && (best === null || Math.abs(m - want) < Math.abs(best - want))) best = m;
    return best;
  };
  const out = [];
  for (const [a, b, want] of [[low + 5, low + 9, low + 7], [low + 10, low + 14, low + 12], [low + 15, low + 18, low + 16], [low + 19, low + 21, low + 19]]) {
    let m = near(a, b, want);
    if (m === null && want === low + 12) m = low + 12;
    if (m !== null && m <= top && !out.includes(m)) out.push(m);
  }
  return out;
}
/** Up the chord and back down in one arc over `n` notes, never the same key twice running. */
function arc(n, keys) {
  const u = Math.min(keys, Math.ceil((n + 1) / 2));
  const turn = Math.max(1, 2 * (u - 1));
  return Array.from({ length: n }, (_, i) => (u < 2 ? 0 : i % turn < u ? i % turn : turn - (i % turn)));
}

/** Chord notes to tuck under a tune note: within the hand, never rubbing against the tune, moving little from the last ones. */
function under(top, chord, count, prev, floor) {
  if (count <= 0) return [];
  const p = pc(top);
  const list = [];
  for (let m = top - 3; m >= Math.max(floor, top - 12); m--) {
    const q = pc(m);
    if (!chord.pcs.includes(q) || q === p) continue;
    const rub = Math.min(pc(q - p), pc(p - q));
    if (rub === 1 || (rub === 2 && !chord.pcs.includes(p))) continue;
    list.push(m);
  }
  if (!list.length) return [];
  const third = chord.pcs.length > 2 ? chord.pcs[1] : null;
  const cost = (v) => {
    let s = 0;
    if (third !== null && third !== p && !v.some((m) => pc(m) === third)) s += 3; // the note that makes it major or minor
    if (new Set(v.map(pc)).size < v.length) s += 3;
    for (const m of v) s += prev?.length ? Math.min(...prev.map((x) => Math.abs(x - m))) * 0.35 : Math.abs(m - (top - 7)) * 0.2;
    for (let i = 1; i < v.length; i++) if (v[i - 1] - v[i] < 3) s += 2;
    if (Math.min(...v) < 53) s += 1.5;
    return s;
  };
  let best = null;
  const n = Math.min(count, list.length);
  const pick = (from, v) => {
    if (v.length === n) {
      const s = cost(v);
      if (!best || s < best.s) best = { s, v: [...v] };
      return;
    }
    for (let i = from; i < list.length; i++) pick(i + 1, [...v, list[i]]);
  };
  pick(0, []);
  return best ? best.v : [];
}

/** A chord on its own in the right hand, close together and as near as it can be to the last one. */
function block(chord, prev, count, center) {
  let pcs = chord.q === '5' ? [chord.root, pc(chord.root + 7)] : [...chord.pcs];
  if (pcs.length > count) pcs = pcs.filter((x) => x !== pc(chord.root + 7)); // the fifth is the one nobody misses
  if (pcs.length > count) pcs = pcs.slice(1); // the left hand has the root
  let best = null;
  for (let base = 54; base <= 74; base++) {
    if (!pcs.includes(pc(base))) continue;
    const v = [base];
    for (let m = base + 1; m <= base + 12 && v.length < Math.max(pcs.length, chord.q === '5' ? count : 0); m++) if (pcs.includes(pc(m)) && (chord.q === '5' || !v.some((x) => pc(x) === pc(m)))) v.push(m);
    if (v[v.length - 1] > 79) continue;
    const mid = (v[0] + v[v.length - 1]) / 2;
    let s = Math.abs(mid - center) * 0.5;
    if (prev?.length) for (const m of v) s += Math.min(...prev.map((x) => Math.abs(x - m)));
    if (!best || s < best.s) best = { s, v };
  }
  return best ? best.v : [];
}

/**
 * The Pianist part.
 * @param src.lead,rhythm,bass  the charts as tabs (any may be missing)
 * @param src.track   the singer's line from the singer reader (or src.tune: notes already read)
 * @param src.lyrics  the chart's words (timing only)
 * @param src.bassEvents  notes heard on the bass stem, used where the chart has no bass
 */
export function pianistArrangement({ lead, rhythm, bass, bassEvents = [], lyrics = [], track = null, tune = null, sift = null, beats, length }) {
  const tabs = [lead, rhythm, bass].filter(Boolean);
  const guitar = partEvents(lead, { followPitch: true });
  const backing = partEvents(rhythm, { followPitch: true });
  const low = bassLine(partEvents(bass, { followPitch: true }), bassEvents);
  const events = [...guitar, ...backing, ...low];
  const words = (lyrics || []).filter((w) => Number.isFinite(w.t));
  const grid = soloGrid(beats?.length >= 2 ? beats : tabs.find((x) => x.beats?.length >= 2)?.beats, length || tabs[0]?.length, events, words, tune || []);
  const feel = detectFeel(events.map((e) => e.t), grid);
  grid.q = snapper(grid, feel);
  let harmony = songHarmony({ lead, rhythm, low, tune: tune || [] }, grid);
  let voice = tune || [];
  if (track) {
    voice = voiceTune(track, { words, harmony, grid });
    if (sift) voice = sift(voice);
    // the tune tells major from minor where the guitars don't, so the chords are read again with it
    harmony = songHarmony({ lead, rhythm, low, tune: voice }, grid);
  }
  voice = voice.filter((n) => Number.isFinite(n.t) && n.d > 0 && n.midi >= 30 && n.midi <= 100);
  const { chords, key } = harmony;
  const stepSec = (grid.timeOf(grid.steps) - grid.timeOf(0)) / Math.max(1, grid.steps);
  const gapSteps = (sec) => {
    // the shortest even step (sixteenth, eighth, beat, two beats) that's no faster than this
    for (const n of feel === 'swing' ? [2, 4, 8, 16] : [1, 2, 4, 8, 16]) if (n * stepSec >= sec * 0.97) return n;
    return 16;
  };

  // when each step sounds: with the bass or the strum that's there, else on the beat (or the swung eighth)
  const played = new Map();
  for (const e of [...backing.filter((x) => x.midis.length > 1), ...low]) played.set(grid.q(e.t), e.t);
  const when = (k) => {
    const g = feel === 'swing' && ((k % TPB) + TPB) % TPB === 2 ? grid.timeOf(k + 2 / 3) : grid.timeOf(k);
    const t = played.get(k);
    return t !== undefined && Math.abs(t - g) < 0.07 ? t : g;
  };
  let ci = 0;
  const chordAt = (k) => {
    while (ci > 0 && chords[ci].k > k) ci--;
    while (ci < chords.length - 1 && end(chords[ci]) <= k) ci++;
    const c = chords[ci];
    return c && c.k <= k && end(c) > k ? c : null;
  };
  const sections = sectionsOf(tabs, grid, { low, guitar, backing });
  const sectionAt = (k) => {
    let s = sections[0];
    for (const x of sections) if (x.k0 <= k) s = x;
    return s;
  };

  // ---- the bass player's notes, the whole line moved by octaves to the left hand's place
  const bShift = shiftFor(low.map((e) => e.low), 43);
  const bassSteps = onSteps(low.map((e) => ({ t: e.t, end: e.end, midi: fold(e.low + bShift, 31, 53), from: e.stem ? 'stem' : 'bass', role: 'bass' })), grid, false);
  const bassOn = new Map(bassSteps.map((n) => [n.k, n]));
  const bassHeld = (k) => {
    // the bass note sounding at a step: struck there (or a sixteenth late), or still ringing
    for (const d of [0, 1]) if (bassOn.has(k + d)) return bassOn.get(k + d);
    for (let j = 1; j <= TPB * 2; j++) {
      const n = bassOn.get(k - j);
      if (n) return end(n) > k || j <= 2 ? n : null;
    }
    return null;
  };
  // a riff the whole band plays together (guitar and bass on the same notes, moving all the time) isn't a row of
  // chords: the left hand plays the riff itself, and nothing is added that the band doesn't play
  const rootAt = new Map();
  for (const e of [...backing, ...guitar]) {
    const power = e.midis.length === 1 || new Set(e.midis.map(pc)).size <= 2;
    const k = grid.q(e.t);
    if (power) (rootAt.get(k) || rootAt.set(k, new Set()).get(k)).add(pc(e.low));
  }
  const riffing = grid.bars.map((bar) => {
    const list = bassSteps.filter((n) => n.k >= bar.k0 && n.k < bar.k1);
    if (list.length < 3) return false;
    let moves = 0;
    let shared = 0;
    list.forEach((n, i) => {
      if (i && pc(n.midi) !== pc(list[i - 1].midi)) moves++;
      if ([0, -1, 1].some((d) => rootAt.get(n.k + d)?.has(pc(n.midi)))) shared++;
    });
    return moves >= Math.max(2, bar.beats * 0.7) && shared >= list.length * 0.7;
  });
  for (let b = 1; b < riffing.length - 1; b++) if (riffing[b - 1] && riffing[b + 1]) riffing[b] = true;

  // ---- the right hand's line: the singer, and between sung lines the guitar
  const spans = singingSpans(voice, words);
  const sings = (t) => spans.some(([a, b]) => t >= a && t < b);
  const vShift = shiftFor(voice.map((n) => n.midi), 74);
  const sung = voice.map((n) => ({ t: n.t, end: n.t + n.d, midi: fold(n.midi + vShift, 60, 90), word: n.word, from: 'voice', role: 'melody' }));
  // a guitar line is worth playing when it's a line: picked notes, not strumming (that's what the chords are for)
  const melodic = (e) => e.midis.length === 1 || (e.midis.length === 2 && e.midis[1] - e.midis[0] <= 9 && ![5, 7].includes(e.midis[1] - e.midis[0]));
  const riffs = [];
  const riffBars = new Set();
  const usable = (list) => {
    const byBar = new Map();
    for (const e of list) {
      const b = grid.barAt(grid.q(e.t));
      (byBar.get(b) || byBar.set(b, []).get(b)).push(e);
    }
    for (const [b, ev] of byBar) {
      const bar = grid.bars[b];
      const free = ev.filter((e) => !sings(e.t));
      const line = free.filter(melodic);
      if (riffBars.has(b) || !line.length || line.length < free.length * 0.6) continue;
      // one lone pitch pecked over and over is a rhythm, not a tune
      if (new Set(line.flatMap((e) => e.midis)).size < 2 && line.length > 2) continue;
      if (line.length < 2 && bar.beats > 2 && !riffBars.has(b - 1)) continue;
      riffBars.add(b);
      riffs.push(...line);
    }
  };
  usable(guitar);
  usable(backing);
  // a band riff with nobody singing: the right hand plays it too, whatever it's made of
  for (const e of guitar.length ? guitar : backing) {
    const b = grid.barAt(grid.q(e.t));
    if (riffing[b] && !riffBars.has(b) && !sings(e.t)) riffs.push(e);
  }
  riffs.sort((a, b) => a.t - b.t);
  // each phrase of guitar moved by whole octaves into the right hand
  const riffLine = [];
  for (let i = 0; i < riffs.length; ) {
    let j = i + 1;
    while (j < riffs.length && riffs[j].t - riffs[j - 1].t < stepSec * TPB * 2.5) j++;
    const phrase = riffs.slice(i, j);
    const shift = shiftFor(phrase.flatMap((e) => e.midis), 72);
    for (const n of riffNotes(phrase, shift)) riffLine.push({ ...n, midi: fold(n.midi, 57, 91), extra: n.extra.map((m) => fold(m, 55, 88)), role: 'melody' });
    i = j;
  }
  const tuneLine = onSteps([...sung, ...riffLine], grid, true);

  const strumSteps = [...backing, ...guitar].filter((e) => e.midis.length > 1).map((e) => ({ k: grid.q(e.t) }));

  const levels = {};
  const pedals = { easy: [] };
  for (const [id, L] of Object.entries(LEVELS)) {
    const notes = [];
    const put = (n) => (notes.push(n), n);

    // ---- right hand
    const right = thin(tuneLine, Math.max(1, Math.ceil(L.tune / stepSec - 0.25)));
    right.forEach((n, i) => {
      const next = right[i + 1];
      n.len = Math.max(1, Math.min(n.len, next ? next.k - n.k : Infinity));
      const beat = when(n.k);
      n.at = Math.abs(n.t - beat) < 0.09 ? beat : n.t; // hands together where the singer is with the band
    });
    right.forEach((n, i) => {
      const next = right[i + 1];
      const stop = n.from === 'voice' ? Math.max(n.end, n.at + stepSec) : Math.max(when(end(n)), n.at + stepSec);
      n.until = Math.min(stop, next ? next.at : Infinity);
    });
    const tuneAt = new Map(right.map((n) => [n.k, n]));
    const compAt = new Map(); // section → steps of the bar the right hand's chords land on
    const compGap = gapSteps(L.comp);
    for (const s of sections) {
      let steps = groove(strumSteps, s, grid);
      if (!steps.length) steps = [{ x: 0, w: 1 }, { x: TPB * 2, w: 0.5 }];
      compAt.set(s, new Set(pickSteps(steps, compGap, L.comps)));
    }
    let prev = null; // the last chord notes the right hand held
    let voiced = null; // the chord they belonged to
    let r = 0;
    let lastStrike = -99;
    const strike = (k, t, stop, list, vel) => {
      for (const m of list) put({ k, len: Math.max(1, Math.round((stop - t) / stepSec)), t, d: Math.max(0.08, stop - t), midi: m, hand: 'R', role: 'chord', from: 'harmony', vel });
      prev = list.length ? [...list] : prev;
      lastStrike = k;
    };
    for (let k = 0; k <= grid.steps; k++) {
      const c = chordAt(k);
      while (r < right.length && end(right[r]) <= k && !(right[r].k === k)) r++;
      const n = tuneAt.get(k);
      const s = sectionAt(k);
      const bar = grid.bars[grid.barAt(k)];
      const inBar = k - bar.k0;
      const riffed = riffing[grid.barAt(k)];
      const loud = Math.round((s.energy - 0.5) * 14);
      const change = c && voiced !== c;
      if (n) {
        put({ k, len: n.len, t: n.at, d: Math.max(0.07, n.until - n.at), midi: n.midi, hand: 'R', role: 'melody', from: n.from, ...(n.word ? { word: String(n.word).replace(/\+$/, '') } : {}), vel: 92 + loud + (inBar % TPB === 0 ? 4 : 0) });
        if (!c) continue;
        const secs = n.len * stepSec;
        const onBeat = inBar % TPB === 0;
        let want = riffed ? 0 : change ? L.under[0] : onBeat ? L.under[1] : n.len >= 2 ? L.under[2] : 0;
        if (secs < 0.17) want = change ? Math.min(1, want) : 0; // too quick to grab a chord with
        if (n.from === 'guitar') want = change || (onBeat && secs > 0.4) ? Math.min(want, id === 'expert' ? 2 : 1) : 0;
        if (want && k - lastStrike < compGap && !change) want = id === 'expert' ? Math.min(want, 1) : 0;
        const held = n.extra?.length && (id === 'hard' || id === 'expert') ? n.extra.filter((m) => m < n.midi && n.midi - m <= 12).slice(0, 2) : [];
        // a big chorus: the tune in octaves
        const octave = L.octaves && n.from === 'voice' && s.energy >= 0.7 && secs >= 0.24 && n.midi >= 67;
        const list = held.length ? held : under(n.midi, c, want, prev, 55);
        if (octave) {
          const at = n.midi - 12;
          for (let i = list.length - 1; i >= 0; i--) if (list[i] - at < 3 || list.length > 1 && i > 0) list.splice(i, 1);
          list.push(at);
        }
        if (list.length) {
          // held while the tune moves above it, until the chord changes or the hand has to leave
          let stop = when(Math.min(end(c), k + TPB * 2));
          for (let j = right.indexOf(n) + 1; j < right.length && right[j].at < stop; j++) if (right[j].midi - Math.min(...list) > 12 || right[j].midi <= Math.max(...list)) stop = right[j].at;
          strike(k, n.at, Math.max(stop, n.until), list, 62 + loud);
          voiced = c;
        } else if (change && L.under[0]) prev = null;
        continue;
      }
      if (!c || riffed) continue;
      // no new tune note here: does the hand play a chord?
      const holding = right[r] && right[r].k < k && end(right[r]) > k ? right[r] : null;
      let nextTune = Infinity;
      for (let j = 1; j <= TPB; j++) if (tuneAt.has(k + j)) { nextTune = j; break; }
      const accent = compAt.get(s).has(inBar);
      const here = (change && (inBar % 2 === 0 || accent)) || accent;
      if (!here || k - lastStrike < (change ? Math.min(compGap, 2) : compGap)) continue;
      if (tuneAt.has(k - 1) && right[r]?.len < 2) continue;
      const near = right[r - 1];
      if (holding) {
        if (id === 'easy' || (!change && id !== 'expert') || nextTune < 2) continue;
        const list = under(holding.midi, c, id === 'medium' ? 1 : 2, prev, 55);
        if (list.length) strike(k, when(k), Math.min(when(Math.min(end(c), k + TPB * 2)), holding.until), list, 56 + loud);
        voiced = c;
        continue;
      }
      if (nextTune < (change ? 2 : 3)) continue;
      const tuneNear = sung.length && sings(grid.timeOf(k));
      if (!change && tuneNear && id !== 'expert' && inBar % TPB !== 0) continue;
      const list = block(c, prev, tuneNear && id !== 'expert' ? Math.min(2, L.chord) : L.chord, tuneNear && near ? Math.min(66, near.midi - 5) : 66);
      let len = Math.min(end(c) - k, TPB * 4);
      for (let j = 1; j < len; j++) if (tuneAt.has(k + j) || compAt.get(s).has(k + j - bar.k0)) len = j;
      strike(k, when(k), when(k + len), list, (tuneNear ? 58 : 72) + loud);
      voiced = c;
    }

    // ---- left hand
    const rightLow = new Map();
    for (const n of notes) for (let k = n.k; k < Math.min(end(n), n.k + TPB * 2); k++) rightLow.set(k, Math.min(rightLow.get(k) ?? 99, n.midi));
    const pulse = gapSteps(L.left);
    let lastLow = null;
    let li = 0;
    for (const s of sections) {
      const hits = new Set(pickSteps(groove(bassSteps, s, grid, 0.5), Math.max(pulse, 2), 16));
      const busy = bassSteps.filter((n) => n.k >= s.k0 && n.k < s.k1).length / Math.max(1, (s.k1 - s.k0) / TPB);
      const drive = busy >= 1.5 && s.energy >= 0.45; // eighths on the bass: the hand rocks in octaves
      while (li < chords.length && end(chords[li]) <= s.k0) li++;
      for (let i = li; i < chords.length && chords[i].k < s.k1; i++) {
        const c = chords[i];
        const from = Math.max(c.k, s.k0);
        const to = Math.min(end(c), s.k1);
        // where the hand goes back to the bottom: the chord, the bass's own accents, and wherever the bass moves
        const lows = [];
        const add = (k, midi, own) => {
          const last = lows[lows.length - 1];
          if (last && k - last.k < Math.max(pulse, id === 'easy' ? TPB * 2 : 1)) return;
          lows.push({ k, midi, own });
        };
        const place = (note) => {
          if (note) return note.midi;
          let m = fold(36 + c.root, 33, 47);
          if (lastLow !== null && Math.abs(m + 12 - lastLow) < Math.abs(m - lastLow) && m + 12 <= 50) m += 12;
          return m;
        };
        let now = place(bassHeld(from));
        add(from, now, true);
        for (let k = from + 1; k < to; k++) {
          const n = bassOn.get(k);
          const inBar = k - grid.bars[grid.barAt(k)].k0;
          if (id === 'easy') {
            if (n && inBar === 0) add(k, n.midi, true);
            else if (inBar === 0) add(k, now, false);
            continue;
          }
          const beatStep = inBar % (id === 'medium' ? TPB : 2) === 0;
          if (n && n.midi !== now && (beatStep || id === 'expert' || riffing[grid.barAt(k)])) add(k, (now = n.midi), true);
          else if (n && hits.has(inBar) && (inBar % TPB === 0 || !drive)) add(k, (now = n.midi), true);
          else if (inBar === 0) add(k, now, false);
        }
        lows.forEach((x, j) => {
          const stop = lows[j + 1]?.k ?? to;
          const loud = Math.round((s.energy - 0.5) * 14);
          const strong = x.k === from || (x.k - grid.bars[grid.barAt(x.k)].k0) % (TPB * 2) === 0;
          const fills = [];
          for (let k = x.k + pulse; k < stop; k += pulse) if (stop - k >= Math.min(pulse, 2)) fills.push(k);
          let ceiling = 64;
          for (let k = x.k; k < stop; k++) ceiling = Math.min(ceiling, (rightLow.get(k) ?? 99) - 1);
          const up = tower(x.midi, c, ceiling);
          const walking = !c.pcs.includes(pc(x.midi)); // a passing bass note is played alone
          const t = when(x.k);
          const ring = when(Math.min(stop, x.k + TPB * 4));
          put({ k: x.k, len: Math.min(stop - x.k, TPB * 4), t, d: Math.max(0.1, ring - t), midi: x.midi, hand: 'L', role: 'bass', from: 'bass', vel: 78 + loud + (strong ? 4 : 0) });
          if (riffing[grid.barAt(x.k)] && id !== 'easy') {
            // a riff in octaves, as heavy as the band plays it
            if (id !== 'medium' && stop - x.k >= 2) put({ k: x.k, len: Math.min(stop - x.k, TPB * 4), t, d: Math.max(0.1, ring - t), midi: x.midi + 12, hand: 'L', role: 'chord', from: 'octave', vel: 70 + loud });
            return;
          }
          if (id === 'easy' || walking || !up.length) return;
          const octave = up.find((m) => m === x.midi + 12);
          // a loud section doubles its bass in octaves; with no room to roll, the fifth or octave goes down with it
          if (strong && octave && (id === 'expert' ? s.energy >= 0.6 : id === 'hard' && s.energy >= 0.8)) put({ k: x.k, len: Math.min(stop - x.k, TPB * 4), t, d: Math.max(0.1, ring - t), midi: octave, hand: 'L', role: 'chord', from: 'octave', vel: 68 + loud });
          else if (!fills.length && strong && stop - x.k >= TPB / 2 && id !== 'medium') put({ k: x.k, len: Math.min(stop - x.k, TPB * 4), t, d: Math.max(0.1, ring - t), midi: up[0], hand: 'L', role: 'chord', from: 'fifth', vel: 62 + loud });
          // no room above the bass but for one key: it rocks against the bass on every other pulse
          const steps = up.length > 1 || fills.length < 2 ? fills : fills.filter((_, f) => f % 2 === 1);
          const shape = arc(steps.length, up.length);
          steps.forEach((k, f) => {
            const m = up.length === 1 ? (f % 2 ? x.midi : up[0]) : drive && steps.length === 1 && octave ? octave : up[shape[f]];
            const next = steps[f + 1] ?? stop;
            const ft = when(k);
            put({ k, len: next - k, t: ft, d: Math.max(0.08, when(next) - ft), midi: m, hand: 'L', role: 'chord', from: 'roll', vel: 60 + loud });
          });
        });
        lastLow = now;
      }
    }

    // ---- tidy: nothing twice, nothing two hands can't do
    const seen = new Set();
    const unique = notes.filter((n) => n.d > 0 && n.midi >= 21 && n.midi <= 108 && !seen.has(`${n.k}|${n.midi}`) && seen.add(`${n.k}|${n.midi}`));
    const list = inReach(playable(unique), L.keys, stepSec).sort((a, b) => a.t - b.t || a.midi - b.midi);
    // a key struck again is let go first
    const down = new Map();
    for (const n of list) {
      const was = down.get(n.midi);
      if (was && was.t + was.d > n.t - 0.03) was.d = Math.max(0.05, n.t - 0.03 - was.t);
      down.set(n.midi, n);
    }
    levels[id] = list;
    if (id !== 'easy') pedals[id] = pedalFor(chords, list, grid, when);
  }

  const wordsOut = words.map((w) => ({ k: grid.q(w.t), text: String(w.w || '').replace(/\+$/, '') }));
  const sources = {
    voice: sung.length > 0,
    words: words.length > 0,
    tuneless: words.length > 0 && !sung.length,
    riff: riffLine.length > 0,
    bass: low.length > 0,
    stemBass: low.some((e) => e.stem),
    stemVoice: sung.length > 0,
    rhythm: backing.length > 0,
  };
  return { grid, key, chords, feel, levels, sources, words: wordsOut, pedals, spans, sections };
}

/**
 * What one hand really has down at each moment, counting keys still held from before: never more than `most`,
 * never wider than an octave. The tune (or the bass) stays; the notes between go first, and a held key is let
 * go early if the hand has to move (the pedal keeps it ringing).
 */
function inReach(list, most, stepSec) {
  const out = [];
  for (const hand of ['L', 'R']) {
    const at = new Map();
    for (const n of list) if (n.hand === hand) (at.get(n.k) || at.set(n.k, []).get(n.k)).push(n);
    const outside = (a, b) => (hand === 'R' ? b.midi - a.midi : a.midi - b.midi);
    const main = (n) => n.role === 'melody' || n.role === 'bass';
    let held = [];
    for (const [, group] of [...at].sort((a, b) => a[0] - b[0])) {
      group.sort(outside);
      const t = Math.min(...group.map((n) => n.t));
      held = held.filter((n) => n.t + n.d > t + 0.03);
      // the tune still ringing over a chord struck under it: the chord fits itself to the tune
      const top = held.find(main);
      let now = group;
      if (top && !group.some(main)) now = group.filter((n) => Math.abs(n.midi - top.midi) <= 12).slice(0, most - 1);
      now = now.slice(0, most);
      for (const n of [...held].sort((a, b) => Number(main(a)) - Number(main(b)))) {
        const down = [...now, ...held].map((x) => x.midi);
        const wide = now.some((x) => Math.abs(x.midi - n.midi) > 12);
        if (!wide && down.length <= most) continue;
        n.d = Math.max(0.05, t - n.t - 0.02);
        n.len = Math.max(1, Math.min(n.len, Math.round(n.d / stepSec)));
        held.splice(held.indexOf(n), 1);
      }
      out.push(...now);
      held.push(...now);
    }
  }
  return out;
}

/** The pedal goes down just after each chord and comes up for the next, or when the bass walks off the chord. */
function pedalFor(chords, notes, grid, when) {
  const left = notes.filter((n) => n.hand === 'L');
  const out = [];
  let i = 0;
  for (const c of chords) {
    for (let k = c.k; k < end(c); ) {
      const stop = Math.min(end(c), grid.bars[grid.barAt(k)].k1);
      if (stop <= k) break;
      let cut = stop;
      while (i < left.length && left[i].k < k) i++;
      for (let j = i; j < left.length && left[j].k < stop; j++) {
        if (left[j].k > k && !c.pcs.includes(pc(left[j].midi))) {
          cut = left[j].k;
          break;
        }
      }
      const t = when(k) + 0.05;
      const d = when(cut) - t - 0.02;
      if (cut - k >= TPB && d > 0.15) out.push({ k, len: cut - k, t, d });
      k = stop;
    }
  }
  return out;
}
