// The Pianist part: the song arranged the way a pianist plays a cover, not the band's lines copied onto keys.
// Measured against 1,700 people's piano covers of pop songs: a full chord rings on about seven beats in ten,
// two to four keys go down together on the first beat of a bar, and the left hand keeps one pattern going
// through a whole section. So:
// - Left hand: the bass part's own notes at the bottom, on the bass player's own accents, with the chord
//   rolled above them (root, fifth, octave, tenth) between those.
// - Right hand: the singer's tune on top with the chord's notes tucked under it; when the singer rests, the
//   guitar's riff or solo, or chords on the song's own strum.
// - Pedal: down with each chord, up for the next.
// - 4.61: the song's own rhythm goes on under the tune: both hands take it from each section's most typical bar, and
//   the tune is laid into it. Every key is chosen knowing what both hands have down at that moment (fitHands).
// The chords come from piano-harmony.js, the singer's notes from piano-voice.js.
import { TPB, partEvents } from './piano-arrange.js';
import { soloGrid, bassLine } from './piano-solo.js';
import { singingSpans, shiftFor, fold, riffNotes, onSteps } from './piano-melody.js';
import { songHarmony } from './piano-harmony.js';
import { voiceTune } from './piano-voice.js';
import { trueBeats, setClock, lockTune, heardBass, chartOffset, moveChart } from './piano-timing.js';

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

/**
 * 4.61: a section's groove: the one bar of it most like all the others, so the piano keeps a rhythm the band really
 * plays and not a mix of several. Gives each step of that bar with how often the strum and the bass hit it, and
 * how much it counts (`w`), strongest first.
 */
function groove(strums, basses, s, grid) {
  const bars = [];
  const lengths = new Map();
  for (let b = s.b0; b < s.b1; b++) {
    const bar = grid.bars[b];
    const len = bar.k1 - bar.k0;
    lengths.set(len, (lengths.get(len) || 0) + 1);
    bars.push({ bar, len, hits: new Set() });
  }
  const usual = [...lengths].sort((a, b) => b[1] - a[1])[0]?.[0] || TPB * 4;
  const into = (list, tag) => {
    for (const e of list) {
      const b = bars[grid.barAt(e.k) - s.b0];
      if (b && e.k >= b.bar.k0 && e.k < b.bar.k1) b.hits.add(e.k - b.bar.k0 + tag);
    }
  };
  into(strums, 0);
  into(basses, 1000);
  const full = bars.filter((b) => b.len === usual && b.hits.size);
  const metre = (x) => (x === 0 ? 0.6 : x % (TPB * 2) === 0 ? 0.3 : x % TPB === 0 ? 0.2 : x % 2 === 0 ? 0.05 : 0);
  if (!full.length) return { usual, steps: [0, TPB * 2].filter((x) => x < usual).map((x) => ({ x, strum: 0, bass: 0, w: metre(x) })) };
  const share = new Map();
  for (const b of full) for (const x of b.hits) share.set(x, (share.get(x) || 0) + 1 / full.length);
  let best = null;
  for (const b of full) {
    let same = 0;
    for (const o of full) {
      let both = 0;
      for (const x of b.hits) if (o.hits.has(x)) both++;
      same += (2 * both) / (b.hits.size + o.hits.size);
    }
    if (!best || same > best.same + 1e-9) best = { same, hits: b.hits };
  }
  const steps = [];
  for (let x = 0; x < usual; x++) {
    const strum = best.hits.has(x) ? share.get(x) : 0;
    const bass = best.hits.has(x + 1000) ? share.get(x + 1000) : 0;
    if (strum + bass >= 0.3) steps.push({ x, strum, bass, w: strum + bass + metre(x) });
  }
  if (!steps.some((e) => e.x === 0)) steps.push({ x: 0, strum: 0, bass: 0, w: metre(0) });
  return { usual, steps: steps.sort((a, b) => b.w - a.w || a.x - b.x) };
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

/**
 * 4.61: the singer's notes laid into the song's rhythm. A pianist doesn't peck out every syllable: the same note sung
 * again is struck again only where the band leans (or on a beat, or when a new line starts) and is held otherwise, a
 * note a hair off the band's accent goes on it, and talk on one or two notes takes the band's rhythm.
 * `leans(k)`: a step to strike a note again on. `hit(k)`: the band plays there. `when(k)`: when that step sounds.
 */
function layTune(line, { leans, hit, when, stepSec }) {
  const out = [];
  const onBeat = (k) => ((k % TPB) + TPB) % TPB === 0;
  const fast = stepSec < 0.11; // nobody sings single sixteenths at this speed: those notes belong on the eighths
  const chatty = chatter(line, stepSec);
  // where a note is struck again: with the band, or on a beat the band doesn't push or drag a sixteenth away from
  const strong = (k) => leans(k) || (onBeat(k) && !leans(k - 1) && !leans(k + 1));
  for (let i = 0; i < line.length; i++) {
    const n = { ...line[i] };
    const prev = out[out.length - 1];
    if (n.from !== 'voice') {
      out.push(n);
      continue;
    }
    const talk = chatty.has(line[i]);
    const again = prev?.from === 'voice' && prev.midi === n.midi && n.t - prev.end < Math.max(0.3, stepSec * 2);
    const loose = talk || (again && n.len < 3); // its place is the band's to give
    const sure = loose ? strong(n.k) : hit(n.k) || onBeat(n.k);
    // a long note the singer holds from a step of their own is meant that way (a sixteenth after a beat is only late)
    const meant = !loose && !fast && n.len >= 3 && n.k % TPB !== 1 && Math.abs(n.t - when(n.k)) < stepSec * 0.35;
    if (!sure && !meant) {
      const next = line[i + 1];
      const free = (j) => j >= 0 && (!prev || j > prev.k) && (!next || j < next.k || (loose && j === next.k && next.midi === n.midi));
      const near = (j) => Math.abs(n.t - when(j));
      const good = (j) => (loose ? strong(j) : hit(j) || onBeat(j) || (n.k % 2 !== 0 && j % 2 === 0));
      const j = [n.k - 1, n.k + 1].filter((x) => free(x) && good(x) && (fast || loose || near(x) < Math.max(0.13, stepSec * 0.7))).sort((a, b) => near(a) - near(b))[0];
      if (j !== undefined) {
        n.len = Math.max(1, end(n) - j);
        n.k = j;
        n.t = when(j);
        n.end = Math.max(n.end, n.t + 0.07);
      }
    }
    if (prev && prev.from === 'voice') {
      const passing = !again && (talk || fast) && n.k % 2 !== 0 && n.len < 2 && !strong(n.k); // a step on the way in quick talk
      if (n.k <= prev.k || (again && !strong(n.k)) || passing) {
        // the word goes by on the key that's already down
        prev.end = Math.max(prev.end, n.end);
        prev.len = Math.max(prev.len, end(n) - prev.k);
        continue;
      }
      // one sung line is one line on the keys: held up to its next note, not pecked
      if (n.t > prev.end && n.t - prev.end < 0.2) prev.end = n.t;
    }
    out.push(n);
  }
  return out;
}

/** The sung notes that are talk, not tune: many quick syllables that hardly leave one or two keys. */
function chatter(line, stepSec) {
  const out = new Set();
  const sung = line.filter((n) => n.from === 'voice');
  const span = TPB * 4;
  for (let i = 0, j = 0; i < sung.length; i++) {
    while (j < sung.length && sung[j].k < sung[i].k + span) j++;
    const w = sung.slice(i, j);
    if (w.length < 6) continue;
    const last = w[w.length - 1];
    const steps = Math.max(TPB * 2, last.k - w[0].k + 1);
    let still = 0;
    for (let x = 1; x < w.length; x++) if (Math.abs(w[x].midi - w[x - 1].midi) <= 1) still++;
    if (w.length / steps >= 0.55 && w.length / (steps * stepSec) >= 3.6 && still >= (w.length - 1) * 0.6) for (const n of w) out.add(n);
  }
  return out;
}

/** Fewer tune notes for an easier level: the set at least `spacing` steps apart that keeps the most of the tune and lands with the band. */
function fewer(line, spacing, leans) {
  if (spacing <= 1) return line.map((n) => ({ ...n }));
  const score = new Float64Array(line.length + 1);
  const take = new Int32Array(line.length);
  let j = 0;
  for (let i = 0; i < line.length; i++) {
    const n = line[i];
    const prev = line[i - 1];
    while (j < i && n.k - line[j].k >= spacing) j++;
    const starts = !prev || n.k - end(prev) >= TPB;
    const w = 10 + (n.k % TPB === 0 ? 3 : n.k % 2 === 0 ? 1 : 0) + (leans(n.k) ? 3 : 0) + (starts ? 3 : prev.midi !== n.midi ? 3 : 0) + Math.min(n.len, 2 * TPB) / TPB;
    const value = score[j] + w;
    take[i] = value > score[i] ? j : -1;
    score[i + 1] = Math.max(score[i], value);
  }
  const out = [];
  for (let i = line.length - 1; i >= 0; ) {
    if (take[i] < 0) i--;
    else {
      out.push({ ...line[i] });
      i = take[i] - 1;
    }
  }
  return out.reverse();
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
  // 4.61: a chart that runs early or late all through is moved onto the recording first
  bassEvents = heardBass(bassEvents);
  const by = chartOffset(partEvents(bass, { followPitch: true }), bassEvents);
  if (by) ({ lead, rhythm, bass, beats, lyrics } = moveChart({ lead, rhythm, bass, beats, lyrics }, by));
  const tabs = [lead, rhythm, bass].filter(Boolean);
  const guitar = partEvents(lead, { followPitch: true });
  const backing = partEvents(rhythm, { followPitch: true });
  const low = bassLine(partEvents(bass, { followPitch: true }), bassEvents);
  const events = [...guitar, ...backing, ...low];
  const words = (lyrics || []).filter((w) => Number.isFinite(w.t));
  // 4.61: the beats where the band really plays them, and one clock for both hands (piano-timing.js)
  const charted = beats?.length >= 2 ? beats : tabs.find((x) => x.beats?.length >= 2)?.beats;
  const grid = soloGrid(trueBeats(charted, events, words), length || tabs[0]?.length, events, words, tune || []);
  setClock(grid, events, [...backing.filter((x) => x.midis.length > 1), ...low]);
  const { feel, when, swungAt } = grid;
  let harmony = songHarmony({ lead, rhythm, low, tune: tune || [] }, grid);
  let voice = lockTune(tune || [], grid);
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

  // the band's rhythm: the strums (or the picked notes where nobody strums) and the bass
  const strumSteps = [...backing, ...guitar].filter((e) => e.midis.length > 1).map((e) => ({ k: grid.q(e.t) }));
  const pickedSteps = backing.filter((e) => e.midis.length === 1).map((e) => ({ k: grid.q(e.t) }));
  for (const s of sections) {
    const inside = (list) => list.filter((e) => e.k >= s.k0 && e.k < s.k1);
    const strums = inside(strumSteps);
    const strummed = strums.length >= (s.b1 - s.b0) * 0.75;
    s.groove = groove(strummed ? strums : [...strums, ...inside(pickedSteps)], inside(bassSteps), s, grid);
  }
  const bandAt = new Set([...strumSteps, ...bassSteps].map((e) => e.k));
  const inBarOf = (k) => k - grid.bars[grid.barAt(k)].k0;

  const levels = {};
  const pedals = { easy: [] };
  for (const [id, L] of Object.entries(LEVELS)) {
    const notes = [];
    const put = (n) => (notes.push(n), n);

    // ---- right hand
    // where the band leans, as close together as this level strikes one key again
    const leanGap = Math.max(1, Math.round(Math.max(0.25, L.tune) / stepSec));
    for (const s of sections) s.leans = new Set(pickSteps(s.groove.steps, leanGap, 99));
    const leans = (k) => sectionAt(k).leans.has(inBarOf(k));
    const laid = layTune(tuneLine, { leans, hit: (k) => bandAt.has(k), when, stepSec });
    const right = fewer(laid, Math.max(1, Math.ceil(L.tune / stepSec - 0.25)), leans);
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
    // everything on one step goes down together: with the tune where it's there, unless the singer is well off the band
    const clock = (k) => {
      const t = when(k);
      const n = tuneAt.get(k);
      return n && Math.abs(n.at - t) < TOGETHER ? n.at : t;
    };
    const compAt = new Map(); // section → steps of the bar the right hand's chords land on
    const compGap = gapSteps(L.comp);
    for (const s of sections) {
      const steps = s.groove.steps.map((e) => ({ x: e.x, w: e.w - e.bass * 0.7 })).sort((a, b) => b.w - a.w);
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
      const inBar = inBarOf(k);
      const riffed = riffing[grid.barAt(k)];
      const loud = Math.round((s.energy - 0.5) * 14);
      const change = c && voiced !== c;
      const accent = compAt.get(s).has(inBar);
      if (n) {
        put({ k, len: n.len, t: n.at, d: Math.max(0.07, n.until - n.at), midi: n.midi, hand: 'R', role: 'melody', from: n.from, ...(n.word ? { word: String(n.word).replace(/\+$/, '') } : {}), vel: 92 + loud + (inBar % TPB === 0 || leans(k) ? 4 : 0) });
        if (!c) continue;
        const secs = n.len * stepSec;
        const onBeat = inBar % TPB === 0;
        // 4.61: chords under the tune go on the band's accents, not under every word
        let want = riffed ? 0 : change ? L.under[0] : accent ? Math.max(L.under[1], L.under[2]) : onBeat && k - lastStrike >= TPB * 2 ? L.under[1] : 0;
        if (secs < 0.17) want = change ? Math.min(1, want) : 0; // too quick to grab a chord with
        if (n.from === 'guitar') want = change || (onBeat && secs > 0.4) ? Math.min(want, id === 'expert' ? 2 : 1) : 0;
        if (want && k - lastStrike < compGap && !change) want = 0;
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
          strike(k, clock(k), Math.max(stop, n.until), list, 62 + loud + (accent ? 4 : 0));
          voiced = c;
        } else if (change && L.under[0]) prev = null;
        continue;
      }
      if (!c || riffed) continue;
      // no new tune note here: does the hand play a chord?
      const holding = right[r] && right[r].k < k && end(right[r]) > k ? right[r] : null;
      const here = (change && (inBar % 2 === 0 || accent)) || accent;
      if (!here || k - lastStrike < (change ? Math.min(compGap, 2) : compGap)) continue;
      // the hand needs a moment to get to a chord and back to the tune (the left hand has the accent meanwhile)
      const t = when(k);
      const near = right[holding ? r : r - 1];
      const after = right[holding ? r + 1 : r];
      if (near && t - near.at < 0.13) continue;
      const free = after ? after.at - t : 99;
      if (holding) {
        if (id === 'easy' || (!change && id === 'medium') || free < 0.15) continue;
        const list = under(holding.midi, c, id === 'expert' || (change && id === 'hard') ? 2 : 1, prev, 55);
        if (list.length) strike(k, t, Math.min(when(Math.min(end(c), k + TPB * 2)), holding.until), list, 56 + loud + (accent ? 5 : 0));
        voiced = c;
        continue;
      }
      if (free < (change ? 0.15 : 0.25)) continue;
      const tuneNear = sung.length && sings(grid.timeOf(k));
      const list = block(c, prev, tuneNear && id !== 'expert' ? Math.min(2, L.chord) : L.chord, tuneNear && near ? Math.min(66, near.midi - 5) : 66);
      let len = Math.min(end(c) - k, TPB * 4);
      for (let j = 1; j < len; j++) if (tuneAt.has(k + j) || compAt.get(s).has(inBar + j)) len = j;
      strike(k, t, clock(k + len), list, (tuneNear ? 58 : 72) + loud);
      voiced = c;
    }

    // ---- left hand
    // 4.61: which steps it strikes, chosen across the whole song so two chords or two bars never crowd it: first where
    // the bass changes note, then the section's groove, and only then notes to fill long gaps
    const pulse = gapSteps(L.left);
    const least = Math.max(pulse, id === 'easy' ? TPB * 2 : 1);
    const taken = new Uint8Array(grid.steps + 2); // 1: struck, 2: struck with the band
    const roomy = (k, gap) => {
      for (let j = Math.max(0, k - gap + 1); j < Math.min(taken.length, k + gap); j++) if (taken[j]) return false;
      return true;
    };
    const wish = (k, gap, how) => {
      if (k >= 0 && k < grid.steps && chordAt(k) && !taken[k] && roomy(k, gap)) taken[k] = how;
    };
    const moves = new Set(); // steps where the bass player moves to another note
    bassSteps.forEach((n, i) => i && bassSteps[i - 1].midi !== n.midi && moves.add(n.k));
    for (const c of chords) if (inBarOf(c.k) === 0) wish(c.k, least, 2);
    for (const bar of grid.bars) if (id === 'easy' || bandAt.has(bar.k0)) wish(bar.k0, least, 2);
    for (const c of chords) if (id !== 'easy' || inBarOf(c.k) % (TPB * 2) === 0) wish(c.k, least, 2);
    if (id !== 'easy') {
      for (const n of bassSteps) if (riffing[grid.barAt(n.k)] && moves.has(n.k)) wish(n.k, least, 2);
      for (const n of bassSteps) if (moves.has(n.k) && (inBarOf(n.k) % (id === 'medium' ? TPB : 2) === 0 || sectionAt(n.k).leans.has(inBarOf(n.k)))) wish(n.k, least, 2);
      for (const n of bassSteps) if (riffing[grid.barAt(n.k)]) wish(n.k, least, 2);
      for (const s of sections) {
        const picks = pickSteps(s.groove.steps, pulse, 99);
        const dense = picks.length / (s.groove.usual * stepSec) >= 2.2;
        const roll = Math.min(TPB, s.energy < 0.5 ? Math.max(pulse, 2) : pulse);
        for (let b = s.b0; b < s.b1; b++) {
          if (riffing[b]) continue;
          const bar = grid.bars[b];
          for (const { x } of s.groove.steps) if (picks.includes(x) && bar.k0 + x < bar.k1) wish(bar.k0 + x, pulse, 2);
          // a groove with plenty in it is left as it is but for its long gaps; a sparse one gets a steady roll between
          for (let k = bar.k0; k < bar.k1; k += roll) {
            if (k % 2 && swungAt(k)) continue; // (no sixteenths in a swung bar)
            wish(k, dense ? Math.max(pulse, 3) : Math.max(pulse, roll), 1);
          }
        }
      }
    }
    // which of them go down to the bass, and which are rolled above it
    const lows = [];
    let run = null;
    let lastChord = null;
    for (let k = 0; k < grid.steps; k++) {
      if (!taken[k]) continue;
      const c = chordAt(k);
      const inBar = inBarOf(k);
      const b = bassHeld(k);
      const own = bassOn.has(k);
      const riffed = riffing[grid.barAt(k)];
      let midi = b ? b.midi : null;
      if (midi === null) {
        midi = fold(36 + c.root, 33, 47);
        if (run && Math.abs(midi + 12 - run.midi) < Math.abs(midi - run.midi) && midi + 12 <= 50) midi += 12;
        if (run && run.c === c) midi = run.midi;
      }
      const down = !run || id === 'easy' || c !== lastChord || inBar === 0 || riffed || (own && midi !== run.midi) || (taken[k] === 2 && own && k - run.k >= TPB) || k - run.k >= TPB * 4;
      lastChord = c;
      if (down) lows.push((run = { k, midi, c, riffed, fills: [], stop: end(c) }));
      else run.fills.push(k);
    }
    lows.forEach((x, j) => {
      const next = lows[j + 1];
      const stop = Math.min(next ? next.k : Infinity, Math.max(x.stop, (x.fills[x.fills.length - 1] ?? x.k) + 1), grid.steps);
      const s = sectionAt(x.k);
      const c = x.c;
      const inBar = inBarOf(x.k);
      const loud = Math.round((s.energy - 0.5) * 14);
      const strong = inBar % (TPB * 2) === 0 || j === 0 || lows[j - 1].c !== c;
      const t = clock(x.k);
      const ring = clock(Math.min(stop, x.k + TPB * 4));
      const len = Math.min(stop - x.k, TPB * 4);
      put({ k: x.k, len, t, d: Math.max(0.1, ring - t), midi: x.midi, hand: 'L', role: 'bass', from: 'bass', vel: 78 + loud + (strong ? 4 : 0) });
      if (x.riffed && id !== 'easy') {
        // a riff in octaves, as heavy as the band plays it
        if (id !== 'medium' && len >= 2) put({ k: x.k, len, t, d: Math.max(0.1, ring - t), midi: x.midi + 12, hand: 'L', role: 'chord', from: 'octave', vel: 70 + loud });
        return;
      }
      const walking = !c.pcs.includes(pc(x.midi)); // a passing bass note is played alone
      if (id === 'easy' || walking) return;
      const steps = x.fills;
      let ceiling = 64;
      for (const n of notes) if (n.hand === 'R' && n.t < ring && n.t + n.d > t) ceiling = Math.min(ceiling, n.midi - 3);
      const up = tower(x.midi, c, ceiling);
      if (!up.length) up.push(x.midi);
      const octave = up.find((m) => m === x.midi + 12);
      // a loud section doubles its bass in octaves; with no room to roll, the fifth or octave goes down with it
      if (strong && octave && (id === 'expert' ? s.energy >= 0.6 : id === 'hard' && s.energy >= 0.8)) put({ k: x.k, len, t, d: Math.max(0.1, ring - t), midi: octave, hand: 'L', role: 'chord', from: 'octave', vel: 68 + loud });
      else if (!steps.length && strong && len >= TPB / 2 && id !== 'medium' && up[0] !== x.midi) put({ k: x.k, len, t, d: Math.max(0.1, ring - t), midi: up[0], hand: 'L', role: 'chord', from: 'fifth', vel: 62 + loud });
      const shape = arc(steps.length, up.length);
      const busy = s.groove.steps.filter((e) => e.bass > 0.4).length >= (s.groove.usual / TPB) * 1.5;
      steps.forEach((k, f) => {
        // eighths on the bass: the hand rocks in octaves; no room above the bass but for one key: it rocks against the bass
        const m = up.length === 1 ? (f % 2 ? x.midi : up[0]) : busy && steps.length === 1 && octave ? octave : up[shape[f]];
        const to = steps[f + 1] ?? stop;
        const ft = clock(k);
        put({ k, len: to - k, t: ft, d: Math.max(0.08, clock(to) - ft), midi: m, hand: 'L', role: 'chord', from: 'roll', vel: (taken[k] === 2 ? 66 : 56) + loud });
      });
    });

    // ---- both hands put together, so nothing lands on top of anything else
    const list = fitHands(together(notes), { most: L.keys, quick: { L: L.left * 0.8, R: Math.max(L.tune, 0.12) * 0.8 }, stepSec, chordAt });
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

const TOGETHER = 0.1; // seconds: two strikes closer than this were meant as one (only a quick run in the tune is closer)
const AGAIN = 0.1; // the soonest one key is struck twice
/** How long before it's struck again a key comes up, so it reads and sounds as two notes. */
const lift = (gap) => clamp(gap * 0.3, 0.035, 0.07);

/**
 * 4.61: strikes that land a few hundredths apart sound like a stumble and look like one note on top of another. They
 * go down together, at the moment of whichever keeps the band's time: the bass, then the chords, then the tune.
 */
export function together(notes) {
  const tune = (n) => n.role === 'melody';
  const weight = (g) => Math.max(...g.map((n) => (n.role === 'bass' ? 4 : n.hand === 'L' ? 3 : tune(n) ? 1 : 2)));
  const groups = [];
  for (const n of [...notes].sort((a, b) => a.t - b.t)) {
    const g = groups[groups.length - 1];
    if (g && n.t - g[0].t < 0.004) g.push(n);
    else groups.push([n]);
  }
  const out = [];
  for (const b of groups) {
    const a = out[out.length - 1];
    const gap = a ? b[0].t - a[0].t : 9;
    if (gap >= TOGETHER || (gap >= 0.07 && a.some(tune) && b.some(tune))) {
      out.push(b);
      continue;
    }
    const [stay, move] = weight(b) > weight(a) ? [b, a] : [a, b];
    const { t, k } = stay.find((n) => !tune(n)) || stay[0];
    for (const n of move) {
      const stop = Math.max(n.t + n.d, t + 0.08);
      n.len = Math.max(1, n.k + n.len - k);
      Object.assign(n, { t, k, d: stop - t });
    }
    a.push(...b);
    for (const n of a) n.t = t;
  }
  return out.flat();
}

/**
 * 4.61: two hands on one keyboard. Each note is put down knowing what both hands really have down at that moment, held
 * keys counted: the tune first, then the bass, then the right hand's chords, then the left hand's. A chord note with
 * no room takes the nearest key of the same chord that has room, or isn't played. So whatever comes in, what goes out has:
 * - one key never struck while it's down, nor twice in a tenth of a second, and let up before it's struck again
 * - the hands never crossed or on each other's keys, the tune always on top
 * - no two keys side by side unless the chord has both, and never a semitone
 * - no more keys in a hand than `most`, nor wider than an octave (a held key is let go early, the pedal keeps it)
 */
export function fitHands(list, { most, quick, stepSec, chordAt }) {
  const main = (n) => n.role === 'melody' || n.role === 'bass';
  const rank = (n) => (n.role === 'melody' ? 0 : n.role === 'bass' ? 1 : n.hand === 'R' ? 2 : 3);
  const stopOf = (n) => n.t + n.d;
  const buckets = new Map(); // second → the notes down in it
  const file = (n) => {
    for (let s = Math.floor(n.t - 1); s <= Math.floor(stopOf(n) + 1); s++) (buckets.get(s) || buckets.set(s, []).get(s)).push(n);
  };
  const near = (a, b) => {
    const out = new Set();
    for (let s = Math.floor(a); s <= Math.floor(b); s++) for (const n of buckets.get(s) || []) out.add(n);
    return out;
  };
  const side = (a, b, pcs) => {
    const d = Math.abs(a - b);
    return d === 1 || (d === 2 && !(pcs && pcs.includes(pc(a)) && pcs.includes(pc(b))));
  };

  /** Key m for note n: when it has to come up, and which held keys must come up for it. Null: it can't be struck. */
  const room = (n, m) => {
    const t = n.t;
    let stop = stopOf(n);
    const cuts = [];
    const mates = []; // the same hand's keys down at the strike
    const later = [];
    const pcs = chordAt(n.k)?.pcs;
    for (const x of near(t - 0.3, stop)) {
      const gap = x.t - t; // above 0: x is struck after this one
      const same = x.hand === n.hand;
      if (same && Math.abs(gap) > 0.004 && Math.abs(gap) < (rank(n) ? quick[n.hand] : 0.069)) return null;
      const down = gap <= 0.004 && stopOf(x) > t + 0.004;
      if (x.midi === m) {
        if (Math.abs(gap) < AGAIN) return null;
        if (gap > 0) stop = Math.min(stop, x.t - lift(gap));
        else if (stopOf(x) > t - lift(-gap)) {
          if (!same || (x.role === 'melody' && rank(n))) return null;
          cuts.push([x, t - lift(-gap)]);
        }
        continue;
      }
      if (!down && gap <= 0.004) continue; // already up
      const above = n.hand === x.hand ? n.hand === 'R' && x.role === 'melody' && rank(n) && m >= x.midi : n.hand === 'L' ? m >= x.midi - 1 : m <= x.midi + 1;
      if (above || side(m, x.midi, gap > 0.004 ? chordAt(x.k)?.pcs : pcs)) {
        if (gap > 0.004) stop = Math.min(stop, x.t - 0.01);
        else if (same && gap < -0.004 && rank(x) >= rank(n)) cuts.push([x, t - 0.01]);
        else if (same && gap < -0.004 && x.role === 'bass') cuts.push([x, t - 0.01]);
        else return null;
        continue;
      }
      if (!same) continue;
      if (gap > 0.004) later.push(x);
      else mates.push(x);
    }
    // the hand's reach and fingers: keys held from before are let go, those struck now are not
    const keep = [];
    for (const x of mates.sort((a, b) => Number(main(b)) - Number(main(a)) || b.t - a.t)) {
      const now = x.t > t - 0.004;
      const wide = Math.abs(x.midi - m) > 12;
      const full = keep.length + 1 >= most;
      if (!wide && !full) keep.push(x);
      else if (now || (x.role === 'melody' && rank(n))) return null;
      else cuts.push([x, t - 0.02]);
    }
    if (keep.length + 1 > most || keep.some((a) => keep.some((b) => Math.abs(a.midi - b.midi) > 12))) return null;
    // and this key is let go in time for what the hand plays next
    for (const x of later.sort((a, b) => a.t - b.t)) {
      if (x.t >= stop) break;
      const with_ = later.filter((y) => y.t <= x.t + 0.004 && stopOf(y) > x.t + 0.004).length + keep.filter((y) => stopOf(y) > x.t + 0.004).length;
      if (Math.abs(x.midi - m) > 12 || with_ + 1 > most) stop = Math.min(stop, x.t - 0.02);
    }
    if (stop - t < (rank(n) ? 0.08 : 0.05)) return null;
    // a key cut to nothing would be a click: better not to strike this one
    if (cuts.some(([x, at]) => at - x.t < 0.05)) return null;
    return { stop, cuts };
  };

  const out = [];
  const shorten = (n, stop) => {
    n.d = stop - n.t;
    n.len = Math.max(1, Math.min(n.len, Math.round((n.d + 0.06) / stepSec))); // (written up to the next note, not to the lift before it)
  };
  for (const n of [...list].sort((a, b) => rank(a) - rank(b) || a.t - b.t || (a.hand === 'R' ? b.midi - a.midi : a.midi - b.midi))) {
    if (!(n.d > 0) || !Number.isFinite(n.t) || n.midi < 21 || n.midi > 108) continue;
    let m = n.midi;
    let fit = room(n, m);
    if (!fit && n.role === 'bass' && m - 12 >= 28) fit = room(n, (m -= 12));
    if (!fit && rank(n) > 1 && n.from !== 'octave') {
      const pcs = chordAt(n.k)?.pcs || [];
      const others = [];
      for (let x = n.midi - 9; x <= n.midi + 5; x++) if (x !== n.midi && pcs.includes(pc(x)) && (n.hand === 'R' ? x >= 53 : x >= 40)) others.push(x);
      others.sort((a, b) => Math.abs(a - n.midi) - Math.abs(b - n.midi));
      for (const x of others) if ((fit = room(n, x))) { m = x; break; }
    }
    if (!fit) {
      // the same tune note again too soon: it's held
      if (n.role === 'melody') {
        const was = out[out.length - 1];
        if (was?.role === 'melody' && was.midi === n.midi && n.t - was.t < 0.3) {
          was.d = Math.max(was.d, stopOf(n) - was.t);
          file(was);
        }
      }
      continue;
    }
    n.midi = m;
    if (fit.stop < stopOf(n) - 1e-6) shorten(n, fit.stop);
    for (const [x, at] of fit.cuts) if (at < stopOf(x)) shorten(x, at);
    out.push(n);
    file(n);
  }
  // one hand never has the same key written twice at once
  const last = new Map();
  for (const n of out.sort((a, b) => a.t - b.t || a.midi - b.midi)) {
    const was = last.get(n.midi);
    if (was && was.k + was.len > n.k) was.len = Math.max(1, n.k - was.k);
    last.set(n.midi, n);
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
