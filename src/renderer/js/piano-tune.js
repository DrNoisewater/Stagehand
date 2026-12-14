// The singer's tune as piano keys (4.56). Reads the notes the singer holds off
// the singer reader's line (RMVPE on the vocals), one key per held note:
// - a sung word starts a key exactly where the chart puts the word;
// - a word sung over several notes gets a key for each note held long enough;
// - scoops, slides and vibrato are not keys;
// - a note sung between two keys is read toward the song's key (a flat singer
//   on the 3rd is still the 3rd), while a clearly sung blue note is kept.
// Pure functions, no page: the piano screen and the tests share them.

const SURE = 0.3;        // the reader's confidence for a frame to count
const MIN_NOTE = 0.08;   // a held pitch shorter than this is a slide or a scoop
const EXTRA_NOTE = 0.13; // a second note inside one word must be held this long
const STEP = 0.75;       // the voice moving this far (semitones) is a new note

const pc = (m) => ((m % 12) + 12) % 12;

/** The scale of a key ({ tonic, minor }) as 12 yes/no, for reading in-between notes. */
export function scaleOf(key) {
  if (!key || !Number.isFinite(key.tonic)) return null;
  const steps = key.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  const out = Array(12).fill(false);
  for (const s of steps) out[pc(key.tonic + s)] = true;
  return out;
}

/** A sung pitch (fractional semitones) to a key: the nearest, or the scale note when it sits in between. */
export function keyFor(x, scale, sounding = null) {
  const r = Math.round(x);
  const dev = x - r;
  if (Math.abs(dev) < 0.2) return r;
  const alt = r + Math.sign(dev);
  // the band plays one of the two right then: that one
  if (sounding && sounding.has(pc(alt)) !== sounding.has(pc(r))) return sounding.has(pc(alt)) && Math.abs(dev) >= 0.3 ? alt : sounding.has(pc(r)) ? r : alt;
  if (!scale || scale[pc(r)]) return r;
  return scale[pc(alt)] ? alt : r;
}

const median = (a) => {
  const s = Float64Array.from(a).sort();
  return s.length ? s[s.length >> 1] : NaN;
};

/**
 * Held notes in the line: { a, b (frames), x (pitch) }.
 * `on` (optional) marks the frames worth reading (where words are sung).
 */
function heldNotes(track, on) {
  const { midi, hop } = track;
  const conf = track.conf || track.clear;
  const sure = track.conf ? SURE : 0.6;
  const N = midi.length;
  const ok = (f) => (!on || on[f]) && conf[f] >= sure && Number.isFinite(midi[f]);
  // lightly smoothed (a median of five), sure frames only
  const v = new Float32Array(N).fill(NaN);
  const win = [];
  for (let f = 0; f < N; f++) {
    if (!ok(f)) continue;
    win.length = 0;
    for (let k = f - 2; k <= f + 2; k++) if (k >= 0 && k < N && ok(k)) win.push(midi[k]);
    v[f] = median(win);
  }
  const segs = [];
  let cur = null;
  let gap = 0;
  const close = () => {
    if (cur) segs.push(cur);
    cur = null;
  };
  for (let f = 0; f < N; f++) {
    const x = v[f];
    if (!Number.isFinite(x)) {
      if (cur && ++gap >= 4) close();
      continue;
    }
    gap = 0;
    // held while the voice stays near the note's middle so far (vibrato swings both ways)
    if (cur && Math.abs(x - cur.mid) < STEP) {
      cur.b = f;
      cur.vals.push(x);
      if (cur.vals.length % 4 === 0) cur.mid = median(cur.vals.slice(-24));
      continue;
    }
    close();
    cur = { a: f, b: f, mid: x, vals: [x] };
  }
  close();
  const min = Math.round(MIN_NOTE / hop);
  // a short blip joins the note it touches that's nearer in pitch, or goes
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.b - s.a + 1 >= min) continue;
    const L = i > 0 && segs[i - 1].b >= s.a - 2 ? segs[i - 1] : null;
    const R = i + 1 < segs.length && segs[i + 1].a <= s.b + 2 ? segs[i + 1] : null;
    const into = L && R ? (Math.abs(L.mid - s.mid) <= Math.abs(R.mid - s.mid) ? L : R) : L || R;
    if (into) {
      into.a = Math.min(into.a, s.a);
      into.b = Math.max(into.b, s.b);
    }
    segs.splice(i--, 1);
  }
  // the pitch: where the voice stays longest (a scoop or a fall passes through, the note is where it rests)
  return segs.map((s) => ({ a: s.a, b: s.b, x: dwell(s.vals) }));
}

/** The pitch a voice rests on longest: the peak of a smoothed histogram of what was sung (0.05-semitone steps). */
export function dwell(vals) {
  if (vals.length < 5) return median(vals);
  const lo = Math.min(...vals) - 0.5;
  const n = Math.ceil((Math.max(...vals) + 0.5 - lo) / 0.05) + 1;
  const h = new Float64Array(n);
  const sigma = 0.15 / 0.05;
  const reach = Math.ceil(sigma * 3);
  for (const v of vals) {
    const c = (v - lo) / 0.05;
    for (let i = Math.max(0, Math.floor(c) - reach); i <= Math.min(n - 1, Math.ceil(c) + reach); i++) h[i] += Math.exp(-0.5 * ((i - c) / sigma) ** 2);
  }
  let best = 0;
  for (let i = 1; i < n; i++) if (h[i] > h[best]) best = i;
  return lo + best * 0.05;
}

/** A lone note an octave away from both neighbours is the reader's octave slip. */
function fixOctaves(notes) {
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    const near = [notes[i - 1], notes[i + 1]].filter((m) => m && Math.abs(m.t - n.t) < 1.2);
    if (!near.length) continue;
    for (const dir of [12, -12]) {
      const moved = n.midi - dir;
      const before = near.reduce((s, m) => s + Math.abs(m.midi - n.midi), 0);
      const after = near.reduce((s, m) => s + Math.abs(m.midi - moved), 0);
      if (near.every((m) => Math.abs(m.midi - n.midi) >= 9) && after <= before - 10 * near.length) {
        n.midi = moved;
        break;
      }
    }
  }
}

/**
 * The singer's notes for the piano.
 * @param track { t0, hop, midi: Float32Array (fractional MIDI or NaN), conf or clear: Float32Array }
 * @param opts.words  the chart's sung words [{ t, d, w }] (optional: without them the line itself sets the notes)
 * @param opts.key    { tonic, minor } from the charts (optional)
 * @param opts.sounding (t) => Set of the note names (0-11) the band's charts play at time t (optional)
 * @returns [{ t, d, midi, word?, x }] sorted by time
 */
export function singerTune(track, { words = [], key = null, sounding = null } = {}) {
  const { t0, hop, midi } = track;
  const N = midi.length;
  const scale = scaleOf(key);
  const frameOf = (t) => Math.round((t - t0) / hop);
  const timeOf = (f) => t0 + f * hop;
  const syl = (words || []).filter((w) => Number.isFinite(w.t)).sort((a, b) => a.t - b.t);
  let on = null;
  if (syl.length) {
    // only where words are sung: from just before each word to the next word (a held note
    // outlives its word's charted length), at most a second and a half past it
    on = new Uint8Array(N);
    syl.forEach((w, i) => {
      const next = syl[i + 1]?.t ?? Infinity;
      const stop = Math.min(next, w.t + Math.max(w.d || 0.25, 0.2) + 1.5);
      for (let f = Math.max(0, frameOf(w.t - 0.08)); f < Math.min(N, frameOf(stop)); f++) on[f] = 1;
    });
  }
  const held = heldNotes(track, on);
  const out = [];
  if (!syl.length) {
    // no words: each held note is a key; the same note again after a breath is struck again
    for (const s of held) {
      if ((s.b - s.a + 1) * hop < MIN_NOTE + 0.02) continue;
      out.push({ t: timeOf(s.a), d: (s.b - s.a + 1) * hop, midi: keyFor(s.x, scale, sounding && sounding(timeOf(s.a))), x: s.x });
    }
    fixOctaves(out);
    return out;
  }
  let h = 0;
  syl.forEach((w, i) => {
    const start = frameOf(w.t);
    const next = i + 1 < syl.length ? frameOf(syl[i + 1].t) : N;
    while (h < held.length && held[h].b < start - 2) h++;
    // the notes sung on this word: those that start before the next word
    const mine = [];
    for (let j = h; j < held.length && held[j].a < next - 3; j++) if (held[j].b >= start - 2) mine.push(held[j]);
    if (!mine.length) return;
    // the word's key: the first note that's really held (a quick scoop into it doesn't count)
    let first = mine.findIndex((s) => (Math.min(s.b, next) - Math.max(s.a, start) + 1) * hop >= Math.min(0.12, ((next - start) * hop) / 2));
    if (first < 0) first = 0;
    const main = mine[first];
    const keys = [{ f: start, x: main.x, b: main.b, word: w.w }];
    for (const s of mine.slice(first + 1)) {
      if ((Math.min(s.b, next) - s.a + 1) * hop < EXTRA_NOTE) continue;
      keys.push({ f: s.a, x: s.x, b: s.b });
    }
    for (let k = 0; k < keys.length; k++) {
      const n = keys[k];
      const m = keyFor(n.x, scale, sounding && sounding(timeOf(Math.round((n.f + n.b) / 2))));
      const prev = out[out.length - 1];
      // a word's second note on the same key is the same held note
      if (k > 0 && prev && prev.midi === m) {
        prev.d = Math.max(prev.d, timeOf(Math.min(n.b + 1, next)) - prev.t);
        continue;
      }
      const stop = Math.min(n.b + 1, keys[k + 1]?.f ?? next, next);
      const t = k === 0 ? w.t : timeOf(n.f);
      out.push({ t, d: Math.max(0.08, timeOf(stop) - t), midi: m, x: n.x, ...(n.word !== undefined ? { word: n.word } : {}) });
    }
  });
  fixOctaves(out);
  return out;
}
