// The Melody piano part (4.56): what a pianist plays to cover a song.
// - While someone sings, the right hand plays the singer's tune and nothing else
//   (no guitar notes slipped in between the words).
// - Between sung lines (intro, riffs, solos, outro) the right hand plays the lead
//   guitar; with no lead there, the chords.
// - The left hand plays the bass part as charted (or as heard on the bass stem).
// The tune comes from piano-tune.js (the singer reader on the vocals). The chart's
// own lyric "notes" are not used: in the songs checked they aren't the sung tune.
import { TPB, detectFeel, snapper, partEvents, readChords, findKey, chordName, voiceChord, playable } from './piano-arrange.js';
import { soloGrid, bassLine, pedalMarks } from './piano-solo.js';

const pc = (m) => ((m % 12) + 12) % 12;
const end = (n) => n.k + n.len;
const byTime = (a, b) => a.t - b.t || a.midi - b.midi;
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : NaN;
};

/**
 * With no words charted, a split vocals track can still carry the lead guitar (a singing guitar leaks into
 * it). Notes that the lead chart plays at the same moment (same note name) are the guitar, not a singer;
 * if most of them are, there's no singer at all.
 */
export function vocalOnly(tune, lead) {
  const events = partEvents(lead);
  if (!events.length || !tune.length) return tune;
  let i = 0;
  const echo = tune.map((n) => {
    while (i < events.length && events[i].t < n.t - 0.15) i++;
    for (let j = i; j < events.length && events[j].t <= n.t + 0.15; j++) if (events[j].midis.some((m) => pc(m) === pc(n.midi))) return true;
    return false;
  });
  const echoed = echo.filter(Boolean).length;
  if (echoed > tune.length * 0.5) return [];
  return tune.filter((n, k) => !echo[k]);
}

/** What the band's charts play at a moment: (t) => Set of note names (0-11), for reading in-between sung notes. */
export function soundingAt(...tabs) {
  const events = tabs.flatMap((t) => partEvents(t)).sort((a, b) => a.t - b.t);
  return (t) => {
    const out = new Set();
    let lo = 0;
    let hi = events.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (events[m].t <= t) lo = m + 1;
      else hi = m;
    }
    // the notes struck in the last half second (or still held), and any struck right now
    for (let i = lo - 1; i >= 0 && events[i].t > t - 2; i--) {
      const e = events[i];
      if (e.t >= t - 0.5 || e.end > t) for (const m of e.midis) out.add(pc(m));
    }
    for (let i = lo; i < events.length && events[i].t < t + 0.08; i++) for (const m of events[i].midis) out.add(pc(m));
    return out;
  };
}

/** Where the singer sings: lines of words (or tune notes) with less than `gap` seconds between them. */
export function singingSpans(tune, lyrics, gap = 1.6) {
  const marks = [];
  for (const n of tune) marks.push([n.t, n.t + n.d]);
  for (const w of lyrics) if (Number.isFinite(w.t)) marks.push([w.t, w.t + Math.max(0.2, w.d || 0.2)]);
  marks.sort((a, b) => a[0] - b[0]);
  const spans = [];
  for (const [a, b] of marks) {
    const last = spans[spans.length - 1];
    if (last && a - last[1] < gap) last[1] = Math.max(last[1], b);
    else spans.push([a, b]);
  }
  // a little room around each line: the breath before it, the last note's ring after it
  return spans.map(([a, b]) => [a - 0.35, b + 0.3]);
}

const inSpans = (spans, t) => spans.some(([a, b]) => t >= a && t < b);

/** One octave shift for a whole source, so its middle sits near `center` (intervals stay exactly as played). */
function shiftFor(midis, center) {
  const m = median(midis);
  return Number.isFinite(m) ? Math.round((center - m) / 12) * 12 : 0;
}

/** A note outside the hand's range moves by octaves into it. */
function fold(m, lo, hi) {
  while (m < lo) m += 12;
  while (m > hi) m -= 12;
  return m;
}

/** The lead guitar as right-hand notes: the tune of each event, plus what else the guitar holds with it. */
function riffNotes(events, shift) {
  const out = [];
  for (const e of events) {
    const ms = e.midis.map((m) => m + shift);
    const pcs = new Set(e.midis.map(pc));
    // a power chord's tune is its root; any other chord's is its top note
    const power = e.midis.length > 1 && pcs.size <= 2 && e.midis.some((m) => pcs.has(pc(e.low + 7)) && m !== e.low);
    const top = power ? e.low + shift : Math.max(...ms);
    const extra = power ? [top + 7] : ms.filter((m) => m < top && top - m <= 12);
    out.push({ t: e.t, end: e.end, midi: top, extra: [...new Set(extra)].filter((m) => m !== top), from: 'guitar' });
  }
  return out;
}

/** A line on the grid, one note per step (the higher wins on the right, the lower on the left). */
function onSteps(list, grid, high) {
  const out = [];
  for (const n of [...list].sort(byTime)) {
    const k = grid.q(n.t);
    const stop = n.end > n.t ? grid.q(n.end) : k + TPB;
    const note = { ...n, k, len: Math.max(1, stop - k), dur: n.end > n.t ? n.end - n.t : null };
    const last = out[out.length - 1];
    if (last && last.k === k) {
      // two at once: the voice beats a guitar, then the hand's outside note
      const better = (note.from === 'voice') !== (last.from === 'voice') ? note.from === 'voice' : high ? note.midi > last.midi : note.midi < last.midi;
      if (better) out[out.length - 1] = note;
      continue;
    }
    out.push(note);
  }
  return out;
}

/**
 * Fewer notes for an easier level: keep notes at least `spacing` steps apart, choosing the set that keeps
 * the most of the tune (sung words first, then notes on the beat, then long ones).
 */
function thin(line, spacing) {
  if (spacing <= 1) return line.map((n) => ({ ...n }));
  const score = new Float64Array(line.length + 1);
  const take = new Int32Array(line.length);
  let j = 0;
  for (let i = 0; i < line.length; i++) {
    const n = line[i];
    while (j < i && n.k - line[j].k >= spacing) j++;
    const accent = n.k % TPB === 0 ? 3 : n.k % 2 === 0 ? 1 : 0;
    const weight = 10 + (n.word ? 6 : 0) + accent + Math.min(n.len, 2 * TPB) / TPB;
    const value = score[j] + weight;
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

/** Each note lasts until the next one in its hand starts (or its own end, if sooner). */
function finish(line, hand, role, grid) {
  for (let i = 0; i < line.length; i++) {
    const n = line[i];
    const next = line[i + 1];
    n.hand = hand;
    n.role = n.role || role;
    if (next) n.len = Math.max(1, Math.min(n.len, next.k - n.k));
    const sounding = n.dur || grid.timeOf(end(n)) - grid.timeOf(n.k);
    n.d = Math.max(0.06, Math.min(sounding, next ? next.t - n.t : Infinity));
    delete n.dur;
    delete n.end;
    if (n.word) n.word = String(n.word).replace(/\+$/, '');
  }
  return line;
}

/** A bass line for a level: on easier levels a repeated note is held, and notes come no faster than `spacing`. */
function bassFor(line, spacing) {
  if (spacing <= 1) return line.map((n) => ({ ...n }));
  const out = [];
  for (const n of line) {
    const last = out[out.length - 1];
    if (last && n.k - last.k < spacing) {
      // too soon: a change of note on the beat replaces a weaker one; otherwise it's left out
      if (n.k % TPB === 0 && last.k % TPB !== 0 && n.midi !== last.midi) out[out.length - 1] = { ...n };
      continue;
    }
    if (last && last.midi === n.midi && n.k % (TPB * 2) !== 0) {
      last.len = n.k + n.len - last.k;
      last.dur = null;
      continue;
    }
    out.push({ ...n });
  }
  return out;
}

/** Right-hand chords where nothing is sung and no lead plays: one per chord change (more on harder levels). */
function comping(chords, spans, leadAt, grid, strums, every) {
  const out = [];
  let prev = null;
  for (const c of chords) {
    for (let k = c.k; k < end(c); k += every) {
      const t = strums.get(k) ?? grid.timeOf(k);
      const stop = Math.min(end(c), k + every);
      const tEnd = grid.timeOf(stop);
      if (inSpans(spans, t) || inSpans(spans, (t + tEnd) / 2) || leadAt(t, tEnd)) continue;
      const v = voiceChord(c, prev);
      prev = v;
      for (const m of v) out.push({ k, len: stop - k, t, d: tEnd - t, midi: m, hand: 'R', role: 'chord', from: 'chord' });
    }
  }
  return out;
}

/** On Expert, a chord note under the tune on its strong, long notes (only notes that belong to the chord). */
function harmony(right, chords, grid) {
  const out = [];
  let i = 0;
  for (const n of right) {
    if (n.role !== 'melody' || n.len < TPB || n.k % TPB !== 0) continue;
    while (i < chords.length && end(chords[i]) <= n.k) i++;
    const c = chords[i];
    if (!c || c.k > n.k || !c.pcs.includes(pc(n.midi))) continue;
    for (let m = n.midi - 3; m >= n.midi - 9; m--) {
      if (!c.pcs.includes(pc(m)) || m < 55) continue;
      out.push({ k: n.k, len: n.len, t: n.t, d: n.d, midi: m, hand: 'R', role: 'chord', from: 'harmony' });
      break;
    }
  }
  return out;
}

/**
 * The Melody part.
 * @param src.tune      the singer's notes [{ t, d, midi, word? }] (piano-tune.js), or [] when not read
 * @param src.lyrics    the chart's words (timing only)
 * @param src.bassEvents notes heard on the bass stem (piano-bass.js), used where the chart has no bass
 */
export function melodyArrangement({ lead, rhythm, bass, bassEvents = [], lyrics = [], tune = [], beats, length }) {
  const tabs = [lead, rhythm, bass].filter(Boolean);
  const guitar = partEvents(lead, { followPitch: true });
  const backing = partEvents(rhythm, { followPitch: true });
  const low = bassLine(partEvents(bass, { followPitch: true }), bassEvents);
  const events = [...guitar, ...backing, ...low];
  const voice = (tune || []).filter((n) => Number.isFinite(n.t) && n.d > 0 && n.midi >= 30 && n.midi <= 100);
  const grid = soloGrid(beats?.length >= 2 ? beats : tabs.find((x) => x.beats?.length >= 2)?.beats, length || tabs[0]?.length, events, lyrics, voice);
  const feel = detectFeel(events.map((e) => e.t), grid);
  grid.q = snapper(grid, feel);
  const chords = readChords({ rhythm: backing.length ? backing : guitar.filter((e) => e.midis.length > 1), bass: low }, grid);
  const strums = new Map(backing.filter((e) => e.midis.length > 1).map((e) => [grid.q(e.t), e.t]));

  // where the singer is: the right hand belongs to them there
  const spans = singingSpans(voice, voice.length ? lyrics : []);
  // words with no tune read (no vocals stem yet): the guitar still stays out from under them
  const wordSpans = voice.length ? spans : singingSpans([], lyrics);

  // the right hand's tune, each source moved by whole octaves only, into the middle of the keyboard
  const vShift = shiftFor(voice.map((n) => n.midi), 71);
  const sung = voice.map((n) => ({ t: n.t, end: n.t + n.d, midi: fold(n.midi + vShift, 55, 91), word: n.word, from: 'voice', role: 'melody' }));
  const riffEvents = guitar.filter((e) => !inSpans(wordSpans, e.t));
  const gShift = shiftFor(riffEvents.flatMap((e) => e.midis), 71);
  const riffs = riffNotes(riffEvents, gShift).map((n) => ({ ...n, midi: fold(n.midi, 55, 91), extra: n.extra.map((m) => fold(m, 52, 91)), role: 'melody' }));
  const tuneLine = onSteps([...sung, ...riffs], grid, true);

  // the left hand: the bass, its whole line moved by octaves to sit around E2 to C3
  const bShift = shiftFor(low.map((e) => e.low), 45);
  let left = onSteps(low.map((e) => ({ t: e.t, end: e.end, midi: fold(e.low + bShift, 28, 57), from: e.stem ? 'stem' : 'bass', role: 'bass' })), grid, false);
  if (!left.length) {
    // no bass anywhere: the chords' roots, twice a bar
    for (const c of chords) {
      for (let k = c.k; k < end(c); k += TPB * 2) {
        const t = strums.get(k) ?? grid.timeOf(k);
        left.push({ k, t, len: Math.min(TPB * 2, end(c) - k), midi: fold(36 + pc(c.root - 36), 36, 47), from: 'root', role: 'bass', dur: null });
      }
    }
  }

  const leadAt = (a, b) => riffs.some((n) => n.t < b && (n.end > n.t ? n.end : n.t + 0.5) > a);
  const weights = Array(12).fill(0);
  for (const n of [...tuneLine, ...left]) weights[pc(n.midi)] += n.len;
  for (const c of chords) for (const p of c.pcs) weights[p] += c.len;
  const key = findKey(weights);
  for (const c of chords) {
    c.t = strums.get(c.k) ?? grid.timeOf(c.k);
    c.name = chordName(c, key.fifths);
  }

  const levels = {};
  for (const [id, tuneSpacing, bassSpacing, compEvery] of [['easy', 2, 0, 0], ['medium', 1, TPB, TPB * 4], ['hard', 1, 2, TPB * 2], ['expert', 1, 1, TPB]]) {
    const right = finish(thin(tuneLine, tuneSpacing), 'R', 'melody', grid);
    const bassNotes = bassSpacing ? finish(bassFor(left, bassSpacing), 'L', 'bass', grid) : [];
    const more = [];
    // what the guitar holds with its tune (hard and expert)
    if (id === 'hard' || id === 'expert') {
      for (const n of right) for (const m of n.extra || []) if (m < n.midi && n.midi - m <= 12) more.push({ ...n, midi: m, role: 'chord', word: undefined });
    }
    const comp = compEvery && chords.length ? comping(chords, wordSpans, leadAt, grid, strums, compEvery) : [];
    if (id === 'expert') {
      more.push(...harmony(right, chords, grid));
      // the bass's octave on long downbeat notes
      for (const n of bassNotes) if (n.k % TPB === 0 && n.len >= TPB * 2 && n.midi + 12 <= 60) more.push({ ...n, midi: n.midi + 12, role: 'bass' });
    }
    const all = [...right, ...bassNotes, ...more, ...comp].map((n) => {
      const out = { ...n };
      delete out.extra;
      if (out.word === undefined) delete out.word;
      return out;
    });
    // never the same key twice at once
    const seen = new Set();
    const unique = all.filter((n) => {
      const id2 = `${n.k}|${n.midi}`;
      if (seen.has(id2)) return false;
      seen.add(id2);
      return n.d > 0;
    });
    levels[id] = playable(unique).sort(byTime);
  }

  const sources = {
    voice: sung.length > 0,
    words: lyrics.length > 0,
    tuneless: lyrics.length > 0 && !sung.length,
    riff: riffs.length > 0,
    bass: low.length > 0,
    stemBass: low.some((e) => e.stem),
    stemVoice: sung.length > 0,
    rhythm: backing.length > 0,
  };
  const words = lyrics.map((w) => ({ k: grid.q(w.t), text: String(w.w || '').replace(/\+$/, '') }));
  const pedals = { easy: [] };
  for (const id of ['medium', 'hard', 'expert']) pedals[id] = pedalMarks(chords, levels[id], grid);
  return { grid, key, chords, feel, levels, sources, words, pedals, spans };
}
