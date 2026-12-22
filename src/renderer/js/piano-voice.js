// The singer's tune as a pianist would write it down: one key for each sung word, and a second key inside a
// word only when the singer really moves to another note and stays there.
// A voice slides up into notes, sags and falls off the ends of them, and wobbles. None of that is a note.
// Each word's pitch is where the voice is steady; then the whole tune is read at once against the song's key
// and chords, so a sharp or flat gets in only when the song uses it.
import { TPB } from './piano-arrange.js';
import { lockTune } from './piano-timing.js';

const pc = (m) => ((m % 12) + 12) % 12;
const SURE = 0.3; // the reader's confidence for a frame to count
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : NaN;
};

/** How steady the voice is at each frame: 1 when it holds a pitch, near 0 while it slides. */
function steadiness(midi, ok, hop) {
  const N = midi.length;
  const r = Math.max(2, Math.round(0.04 / hop));
  const out = new Float32Array(N);
  for (let f = 0; f < N; f++) {
    if (!ok[f]) continue;
    const a = f - r >= 0 && ok[f - r] ? f - r : f;
    const b = f + r < N && ok[f + r] ? f + r : f;
    if (a === b) {
      out[f] = 0.15;
      continue;
    }
    const slope = Math.abs(midi[b] - midi[a]) / ((b - a) * hop); // semitones a second
    out[f] = 1 / (1 + (slope / 6) ** 2);
  }
  return out;
}

/** The pitch a stretch of singing rests on, and how much steady singing sits there (seconds). */
function rest(midi, w, a, b, hop) {
  let lo = Infinity;
  let hi = -Infinity;
  for (let f = a; f < b; f++) if (w[f] > 0) (lo = Math.min(lo, midi[f])), (hi = Math.max(hi, midi[f]));
  if (lo === Infinity) return null;
  lo -= 0.6;
  const n = Math.ceil((hi + 0.6 - lo) / 0.1) + 1;
  const h = new Float64Array(n);
  for (let f = a; f < b; f++) {
    if (!(w[f] > 0)) continue;
    const c = (midi[f] - lo) / 0.1;
    for (let i = Math.max(0, Math.floor(c) - 7); i <= Math.min(n - 1, Math.ceil(c) + 7); i++) h[i] += w[f] * Math.exp(-0.5 * ((i - c) / 2.6) ** 2);
  }
  let best = 0;
  for (let i = 1; i < n; i++) if (h[i] > h[best]) best = i;
  const x = lo + best * 0.1;
  // the middle of what was sung around that peak (vibrato swings evenly around the note)
  let s = 0;
  let sw = 0;
  for (let f = a; f < b; f++) {
    if (!(w[f] > 0) || Math.abs(midi[f] - x) > 0.6) continue;
    s += w[f] * midi[f];
    sw += w[f];
  }
  return { x: sw ? s / sw : x, held: sw * hop };
}

/**
 * 4.61: when each word is really heard. Words are timed by hand, a little early or late; the voice itself says when it
 * comes in: after a silence, or where it leaves the last note for this one. Each word leans on the voice where the two
 * agree, and where the voice doesn't show it (the same note sung on), it keeps the chart's time as this chart usually
 * runs against the voice.
 */
function heardAt(syl, sm, ok, { frame, time, hop }) {
  const N = sm.length;
  const near = Math.max(1, Math.round(0.05 / hop));
  const heard = syl.map((s, i) => {
    const a = Math.max(near, frame(Math.max(s.t - 0.13, (syl[i - 1]?.t ?? -9) + 0.05)));
    const b = Math.min(N - near, frame(Math.min(s.t + 0.25, (syl[i + 1]?.t ?? Infinity) - 0.03)));
    let best = NaN;
    for (let f = a; f < b; f++) {
      if (!ok[f]) continue;
      let quiet = true;
      for (let j = 1; j <= 3; j++) if (ok[f - j]) quiet = false;
      if (quiet && (Number.isNaN(best) || Math.abs(time(f) - s.t) < Math.abs(best - s.t))) best = time(f);
    }
    if (!Number.isNaN(best)) return best;
    // no gap: halfway from the pitch it was on to the pitch it goes to
    const was = median(Array.from(sm.subarray(Math.max(0, a - near * 2), a)).filter(Number.isFinite));
    const is = median(Array.from(sm.subarray(frame(s.t + 0.1), frame(s.t + 0.1) + near * 3)).filter(Number.isFinite));
    if (!(Math.abs(is - was) > 0.8)) return NaN;
    for (let f = a; f < b + near; f++) if (ok[f] && Math.abs(sm[f] - is) < Math.abs(sm[f] - was)) return time(f);
    return NaN;
  });
  const apart = heard.map((h, i) => h - syl[i].t).filter(Number.isFinite);
  if (apart.length < 12) return syl;
  const usual = median(apart);
  return syl.map((s, i) => {
    const late = heard[i] - s.t - usual; // the voice against this chart's habit
    const t = s.t + usual + (Math.abs(late) < 0.13 ? late * 0.7 : 0);
    return { ...s, t, joined: !Number.isFinite(heard[i]) };
  });
}

/**
 * @param track { t0, hop, midi: Float32Array (fractional notes, NaN when silent), conf or clear: Float32Array }
 * @param opts.words   the chart's sung words [{ t, d, w }]; without them each held note is a key
 * @param opts.harmony { chords, key } from songHarmony
 * @param opts.grid    the song's beats
 * @returns [{ t, d, midi, x, word?, hit, sang }] each on its step in the band's time (piano-timing.js); `sang` is when it was
 *   really sung, `hit` how clearly the singer starts it: 1 a new word after a breath or on a new note, 0.6 a new word
 *   straight on the same note, 0.3 the same word moving to another note
 */
export function voiceTune(track, { words = [], harmony, grid }) {
  const { t0, hop, midi } = track;
  const conf = track.conf || track.clear;
  const N = midi.length;
  const ok = new Uint8Array(N);
  for (let f = 0; f < N; f++) ok[f] = Number.isFinite(midi[f]) && (!conf || conf[f] >= SURE) ? 1 : 0;
  // pitches smoothed over 50 ms, so one stray frame isn't a slide
  const sm = new Float32Array(N).fill(NaN);
  const r = Math.max(1, Math.round(0.025 / hop));
  for (let f = 0; f < N; f++) {
    if (!ok[f]) continue;
    const near = [];
    for (let j = Math.max(0, f - r); j <= Math.min(N - 1, f + r); j++) if (ok[j]) near.push(midi[j]);
    sm[f] = median(near);
  }
  const steady = steadiness(sm, ok, hop);
  const w = new Float32Array(N);
  for (let f = 0; f < N; f++) w[f] = ok[f] ? steady[f] * (conf ? 0.4 + 0.6 * Math.min(1, conf[f]) : 1) : 0;
  const frame = (t) => Math.max(0, Math.min(N, Math.round((t - t0) / hop)));
  const time = (f) => t0 + f * hop;

  // stretches to read: a word each, or (with no words) each unbroken stretch of singing
  let syl = (words || []).filter((x) => Number.isFinite(x.t)).sort((a, b) => a.t - b.t);
  const wordless = !syl.length;
  if (wordless) {
    for (let f = 0; f < N; ) {
      if (!ok[f]) {
        f++;
        continue;
      }
      let e = f;
      let gap = 0;
      for (let j = f; j < N && gap * hop < 0.09; j++) ok[j] ? ((e = j), (gap = 0)) : gap++;
      if ((e - f) * hop > 0.1) syl.push({ t: time(f), d: (e - f) * hop });
      f = e + 1;
    }
  }

  if (!wordless) syl = heardAt(syl, sm, ok, { frame, time, hop });

  const found = [];
  syl.forEach((s, i) => {
    const a = frame(s.t - 0.02);
    const until = Math.min(syl[i + 1]?.t ?? Infinity, s.t + Math.max(s.d || 0.25, 0.2) + 1.5);
    let b = frame(until);
    if (b - a < 3) return;
    // the word ends where the voice stops for a breath
    let last = -1;
    let gap = 0;
    for (let f = a; f < b; f++) {
      if (ok[f]) (last = f), (gap = 0);
      else if (last >= 0 && ++gap * hop > 0.18) break;
    }
    if (last < 0) return;
    b = last + 1;
    let first = a;
    while (first < b && !ok[first]) first++;
    const dur = (b - first) * hop;
    // plateaus: runs of steady singing within half a semitone or so of one pitch
    const runs = [];
    let run = null;
    for (let f = first; f < b; f++) {
      if (!ok[f]) continue;
      if (steady[f] < 0.18) {
        run = null;
        continue;
      }
      if (run && Math.abs(sm[f] - run.sum / run.n) < 0.75) {
        run.sum += sm[f];
        run.n++;
        run.b = f + 1;
      } else runs.push((run = { a: f, b: f + 1, sum: sm[f], n: 1 }));
    }
    // vibrato crosses the same pitch over and over: neighbours on one pitch are one note
    const plateaus = [];
    for (const p of runs) {
      const q = plateaus[plateaus.length - 1];
      const x = p.sum / p.n;
      if (q && Math.abs(x - q.sum / q.n) < 0.8) Object.assign(q, { b: p.b, sum: q.sum + p.sum, n: q.n + p.n });
      else plateaus.push({ ...p });
    }
    const main = rest(sm, w, first, b, hop);
    if (!main) return;
    const notes = [];
    if (plateaus.length > 1) {
      for (let j = 0; j < plateaus.length; j++) {
        const p = plateaus[j];
        const held = p.n * hop;
        const span = (p.b - p.a) * hop;
        const lastOne = j === plateaus.length - 1;
        const x = rest(sm, w, p.a, p.b, hop)?.x ?? p.sum / p.n;
        const isMain = Math.abs(x - main.x) < 0.6;
        // a real second note is held; one the voice falls to at the end of a word must be held longer still
        const ends = lastOne && x < main.x && (syl[i + 1]?.t ?? Infinity) - time(b) > 0.05;
        const need = isMain ? 0.07 : ends ? 0.24 : 0.12;
        if (held < need || (!isMain && span < dur * 0.16)) continue;
        // it has to be another note, not the same one sung a little flat
        const q = notes[notes.length - 1];
        if (q && Math.abs(q.x - x) < 0.85) {
          if (held > q.held) q.x = x;
          q.held += held;
          q.b = p.b;
          continue;
        }
        notes.push({ a: p.a, b: p.b, x, held });
      }
    }
    if (!notes.length) notes.push({ a: first, b, x: main.x, held: main.held });
    // a second note starts where the voice is halfway there, not where it has settled
    const moved = (p, n) => {
      let f = n.a;
      while (f > p.b && ok[f - 1] && Math.abs(sm[f - 1] - n.x) < Math.abs(sm[f - 1] - p.x)) f--;
      return time(f);
    };
    notes.forEach((n, j) => {
      const start = j === 0 ? (wordless ? time(first) : s.t) : moved(notes[j - 1], n);
      const stop = j + 1 < notes.length ? moved(n, notes[j + 1]) : time(b);
      found.push({ t: start, d: Math.max(0.08, stop - start), x: n.x, held: n.held, hit: j ? 0.3 : s.joined ? 0.6 : 1, ...(j === 0 && s.w !== undefined ? { word: s.w } : {}), extra: j > 0 });
    });
  });
  return lockTune(tuneToKeys(found, harmony, grid), grid);
}

/** The whole tune onto keys at once: near what was sung, in the song's key and chords, no jitter between neighbours. */
export function tuneToKeys(found, harmony, grid) {
  if (!found.length) return [];
  const { chords, scaleAt } = harmony;
  // some singers sit a little sharp or flat of the band all through
  const long = found.filter((n) => n.held > 0.15);
  let bias = 0;
  if (long.length >= 12) {
    let sx = 0;
    let sy = 0;
    for (const n of long) {
      const a = (n.x - Math.floor(n.x)) * 2 * Math.PI;
      sx += Math.cos(a);
      sy += Math.sin(a);
    }
    if (Math.hypot(sx, sy) / long.length > 0.35) bias = Math.max(-0.35, Math.min(0.35, Math.atan2(sy, sx) / (2 * Math.PI)));
  }
  // notes outside the key that this singer squarely and often sings (a blue note) belong to the tune
  const sung = new Float64Array(12);
  let total = 0;
  for (const n of found) {
    const x = n.x - bias;
    const m = Math.round(x);
    total += n.held;
    if (Math.abs(x - m) < 0.25) sung[pc(m)] += n.held;
  }
  const chordAt = (() => {
    let i = 0;
    return (k) => {
      while (i > 0 && chords[i].k > k) i--;
      // (never past the last chord: a singer who carries on after it asked for one that isn't there,
      // and the whole part failed, 4.60)
      while (i < chords.length - 1 && chords[i].k + chords[i].len <= k) i++;
      const c = chords[i];
      return c && c.k <= k && c.k + c.len > k ? c : null;
    };
  })();
  let layer = [];
  const layers = [];
  found.forEach((n, i) => {
    const x = n.x - bias;
    const at = grid.stepOf(n.t + Math.min(n.d, 0.3) / 2);
    const c = chordAt(at);
    const scale = (n.scale = scaleAt(at));
    const solid = Math.min(1, n.held / 0.25); // a long, steady note is believed; a quick one leans on the key
    const next = [];
    for (let m = Math.round(x) - 1; m <= Math.round(x) + 1; m++) {
      const off = Math.abs(m - x);
      if (off > 1.2) continue;
      let cost = (off / (0.55 - 0.2 * solid)) ** 2;
      const p = pc(m);
      const inChord = c && c.pcs.includes(p);
      if (!scale.has(p)) cost += (inChord ? 0.3 : sung[p] > total * 0.05 ? 0.9 : 3.2) + 2 * (1 - solid);
      else if (c && !inChord) cost += 0.35;
      let best = null;
      if (!layer.length) best = { cost, from: -1 };
      const prev = found[i - 1];
      layer.forEach((L, j) => {
        let move = 0;
        const gap = Math.abs(m - L.m);
        if (n.t - prev.t < 1.2) {
          // sung at the same height, it's the same note again
          if (gap && Math.abs(n.x - prev.x) < 0.45) move += 0.9;
          if (gap === 6) move += 0.4;
          if (gap > 9) move += 0.5;
        }
        const t = L.cost + cost + move;
        if (!best || t < best.cost) best = { cost: t, from: j };
      });
      next.push({ m, ...best });
    }
    layers.push(next);
    layer = next;
  });
  let at = layer.indexOf(layer.reduce((a, b) => (b.cost < a.cost ? b : a)));
  for (let i = found.length - 1; i >= 0; i--) {
    found[i].midi = layers[i][at].m;
    at = layers[i][at].from;
  }
  const out = [];
  for (const n of found) {
    const prev = out[out.length - 1];
    if (n.extra && prev) {
      // inside one word: the same key again is one held note, and a passing note off the key is a slide
      if (prev.midi === n.midi || (!n.scale.has(pc(n.midi)) && !(n.held > 0.3) && Math.abs(prev.midi - n.midi) <= 2)) {
        prev.d = n.t + n.d - prev.t;
        continue;
      }
    }
    out.push({ t: n.t, d: n.d, midi: n.midi, x: n.x, hit: n.hit, ...(n.word !== undefined ? { word: n.word } : {}) });
  }
  // a lone note an octave from both neighbours is the reader slipping an octave
  for (let i = 1; i < out.length - 1; i++) {
    const [a, b, c] = [out[i - 1], out[i], out[i + 1]];
    if (b.t - a.t > 1.2 || c.t - b.t > 1.2) continue;
    for (const s of [12, -12]) if (Math.abs(b.midi - s - a.midi) <= 4 && Math.abs(b.midi - s - c.midi) <= 4 && Math.abs(b.midi - a.midi) >= 8) b.midi -= s;
  }
  // rests a singer leaves for a breath are short; a note lasts to the next one when it's close behind
  const step = (grid.timeOf(grid.steps) - grid.timeOf(0)) / grid.steps;
  for (let i = 0; i + 1 < out.length; i++) {
    const gap = out[i + 1].t - (out[i].t + out[i].d);
    if (gap < 0 || gap < step * (TPB / 2)) out[i].d = Math.max(0.08, out[i + 1].t - out[i].t);
  }
  return out;
}
