/**
 * 4.60: the Coach's ear. Scoring (detect.js) says whether you played the right note; this listens
 * to HOW: did the bend get there, how fast and how wide is the vibrato, did the note ring for its
 * whole tail, how steady is the tremolo, is the hammered note as loud as the picked one, is the
 * palm mute really muted. It never changes a song's score: songs only show what it heard, and a
 * lesson's stars count it (before, a bend lesson passed without bending at all).
 *
 * Pure: no DOM, no audio device. The highway feeds it the same frames as the judge.
 *
 *   const ear = new TechniqueEar(targets, { shift })     targets after linkChains()
 *   ear.push(t, { buf, sr, rms, onset, speed })          newest sound, t = song time it was played
 *   ear.live(t)      the held note right now: { spot, p, want } (p: your pitch, in half steps)
 *   ear.events       freshly measured notes: { spot, res }
 *   summarize(ear, judge) → { bend: { n, good, score, tip, … }, vibrato: … , timing: … }
 *   lessonMark(acc, summary, goals) · remember(instr, summary) · recall(instr)
 */
import { detectPitch } from './pitch.js';
import { heldBend, maxBendOf, vibratoAt, vibOf } from './performance-math.js';

export const SKILLS = {
  timing: { name: 'Timing', icon: 'clock', hue: 200 },
  single: { name: 'Single notes', icon: 'guitar', hue: 28 },
  chord: { name: 'Chords', icon: 'music', hue: 48 },
  bend: { name: 'Bends', icon: 'sparkle', hue: 8 },
  vibrato: { name: 'Vibrato', icon: 'wave', hue: 140 },
  slide: { name: 'Slides', icon: 'fit', hue: 190 },
  legato: { name: 'Hammer-ons & pull-offs', icon: 'repeat', hue: 268 },
  sustain: { name: 'Letting it ring', icon: 'volume', hue: 100 },
  tremolo: { name: 'Tremolo picking', icon: 'drum', hue: 340 },
  mute: { name: 'Palm muting', icon: 'hand', hue: 16 },
};

const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
};
const pctl = (a, k) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * k)))];
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Where the pitch should be at song time t, in half steps above the fret you picked. vib: with its wobble. */
export function wantAt(spot, t, vib = false) {
  let seg = spot.segs[0];
  for (const s of spot.segs) if (s.t <= t) seg = s;
  const n = seg.nt;
  let v = heldBend(n, t) + (n.f - spot.nt.f);
  const to = n.slideTo !== undefined ? n.slideTo : n.slideUnpitchTo;
  if (to !== undefined && seg.end > seg.t) {
    const e = clamp((t - seg.t) / (seg.end - seg.t), 0, 1);
    v += (to - n.f) * e * e * (3 - 2 * e);
  }
  if (vib) v += vibratoAt(n, t, heldBend(n, t));
  return v;
}

/** The notes worth listening closely to: { id, t, end, nt, midi, kinds, segs, top, vibs }. */
export function findSpots(targets) {
  const out = [];
  const lastOn = new Map(); // string -> the target before, for hammer-ons and pull-offs
  (targets || []).forEach((tg, i) => {
    const single = tg.notes.length === 1;
    const nt = tg.notes[0];
    const next = targets[i + 1];
    if (tg.linked || !nt) return;
    const kinds = [];
    const base = { id: tg.id ?? i, t: tg.t, nt, midi: nt.midi, chord: !single, next: next ? next.t : Infinity };
    const own = tg.t + Math.max(0, nt.sus ?? tg.sus ?? 0, tg.sus || 0);
    let segs = [{ nt, t: tg.t, end: own }];
    if (single && !nt.mute) {
      for (const c of nt.chain || []) segs.push({ nt: c, t: c.t, end: c.t + Math.max(0, c.sus || 0) });
      segs = segs.sort((a, b) => a.t - b.t);
    }
    const end = Math.max(...segs.map((s) => s.end));
    const top = single ? Math.max(0, ...segs.map((s) => maxBendOf(s.nt))) : 0;
    const vibs = single && nt.f !== 0 ? segs.filter((s) => s.nt.vibrato && s.end - s.t >= 0.35) : [];
    if (single && !nt.mute && !nt.harmonic && !nt.pinchHarmonic) {
      if (top >= 0.5 && end - tg.t >= 0.2) kinds.push('bend');
      if (vibs.length) kinds.push('vibrato');
      if (nt.tremolo && end - tg.t >= 0.6) kinds.push('tremolo');
    }
    if (!nt.mute && !nt.palmMute && !nt.tremolo && end - tg.t >= 0.7) kinds.push('sustain');
    if (nt.palmMute && !nt.mute && !(tg.sus > 0.25)) kinds.push('mute');
    const before = lastOn.get(nt.s);
    if (single && (nt.hammerOn || nt.pullOff) && before && tg.t - before.t < 0.9) {
      kinds.push('legato');
      base.from = before.t;
    }
    for (const n of tg.notes) lastOn.set(n.s, { t: tg.t });
    if (kinds.length) out.push({ ...base, kinds, segs, end, top, vibs });
  });
  return out;
}

/**
 * The wobble in a stretch of pitch: how fast (a second), how wide (half steps, top to bottom) and
 * how even (0..1: how much of the movement is that one steady wobble). pts: [[t, p], …].
 */
export function readVibrato(pts, speed = 1, smear = 0.03) {
  if (pts.length < 12) return null;
  const t0 = pts[0][0];
  const T = pts[pts.length - 1][0] - t0;
  if (T < 0.35) return null;
  const N = Math.max(24, Math.round(T * 80));
  const y = new Float64Array(N);
  let j = 0;
  for (let i = 0; i < N; i++) {
    const t = t0 + (T * i) / (N - 1);
    while (j < pts.length - 2 && pts[j + 1][0] < t) j++;
    const [ta, a] = pts[j];
    const [tb, b] = pts[j + 1];
    y[i] = tb > ta ? a + ((b - a) * clamp(t - ta, 0, tb - ta)) / (tb - ta) : a;
  }
  // take out the slow drift (anything slower than about 2.5 a second isn't vibrato)
  const half = Math.max(2, Math.round((0.2 / T) * (N - 1)));
  const d = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const h = Math.min(half, i, N - 1 - i);
    let s = 0;
    for (let k = i - h; k <= i + h; k++) s += y[k];
    d[i] = h < 2 ? 0 : y[i] - s / (2 * h + 1);
  }
  let total = 0;
  for (const v of d) total += v * v;
  if (!total) return { hz: 0, width: 0, even: 0 };
  let best = { p: 0, f: 0, amp: 0 };
  for (let f = 2.5; f <= 10; f += 0.1) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < N; i++) {
      const w = (2 * Math.PI * f * T * i) / (N - 1);
      re += d[i] * Math.cos(w);
      im += d[i] * Math.sin(w);
    }
    const p = re * re + im * im;
    if (p > best.p) best = { p, f, amp: (2 * Math.sqrt(p)) / N };
  }
  // the listening window (about 30 ms) rounds the wobble off a little: put that back
  const x = Math.PI * best.f * smear;
  const keep = x > 0 ? Math.sin(x) / x : 1;
  return { hz: best.f * speed, width: (2 * best.amp) / Math.max(0.4, keep), even: clamp(((best.amp * best.amp) / 2) * N / total, 0, 1) };
}

/** Pick strokes a second and how even they are, from how the loudness pulses. bins: energy every `step` seconds. */
export function readTremolo(bins, step, speed = 1) {
  const n = bins.length;
  if (n * step < 0.45) return null;
  // smooth over the string's own swing (12 ms on a low E), or that gets counted as picking
  const w = Math.max(1, Math.round(0.0125 / step));
  for (let pass = 0; pass < 2; pass++) bins = bins.map((_, i) => { let v = 0; let c = 0; for (let k = Math.max(0, i - (w >> 1)); k <= Math.min(n - 1, i + (w >> 1)); k++) { v += bins[k]; c++; } return v / c; });
  let m = 0;
  for (const v of bins) m += v / n;
  const y = bins.map((v) => v - m);
  let e = 0;
  for (const v of y) e += v * v;
  if (!e) return { rate: 0, even: 0 };
  const lo = Math.max(2, Math.floor(0.045 / speed / step));
  const hi = Math.min(n >> 1, Math.ceil(0.3 / speed / step));
  const ac = [];
  for (let lag = lo; lag <= hi; lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += y[i] * y[i + lag];
    ac.push((s / (n - lag)) / (e / n));
  }
  let top = 0;
  for (let i = 1; i < ac.length - 1; i++) if (ac[i] > ac[i - 1] && ac[i] >= ac[i + 1] && ac[i] > top) top = ac[i];
  if (top <= 0.05) return { rate: 0, even: 0 };
  for (let i = 1; i < ac.length - 1; i++)
    if (ac[i] > ac[i - 1] && ac[i] >= ac[i + 1] && ac[i] >= top * 0.8) return { rate: (1 / ((lo + i) * step)) * speed, even: clamp(ac[i], 0, 1) };
  return { rate: 0, even: 0 };
}

const BIN = 0.0025;

export class TechniqueEar {
  constructor(targets, { shift = 0, keep = 400 } = {}) {
    this.shift = shift;
    this.spots = findSpots(targets);
    this.keep = keep;
    this.reset(-Infinity);
  }

  reset(t = -Infinity) {
    this.traces = new Map(); // id -> { pts: [[t, p|null, rms]], env: Map }
    this.results = new Map();
    this.events = [];
    this.levels = []; // [t, rms] of the last seconds
    this.next = this.spots.findIndex((s) => s.end >= t);
    if (this.next < 0) this.next = this.spots.length;
    this.speed = 1;
    this.now = null;
  }

  /** Forget everything from t on (a seek back, a loop). */
  rewind(t) {
    for (const s of this.spots) if (s.end >= t) { this.traces.delete(s.id); this.results.delete(s.id); }
    this.levels = this.levels.filter((x) => x[0] < t);
    this.events = [];
    this.next = this.spots.findIndex((s) => s.end >= t);
    if (this.next < 0) this.next = this.spots.length;
    this.now = null;
  }

  push(t, { buf, sr, rms, speed = 1 }) {
    this.speed = speed;
    this.at = t;
    this.levels.push([t, rms]);
    while (this.levels.length && this.levels[0][0] < t - 3) this.levels.shift();
    this.now = null;
    while (this.next < this.spots.length && this.spots[this.next].end + 0.22 < t) this._done(this.spots[this.next++]);
    for (let i = this.next; i < this.spots.length; i++) {
      const s = this.spots[i];
      if (s.t - 0.05 > t) break;
      if (t > s.end + 0.2 || this.results.has(s.id)) continue;
      let tr = this.traces.get(s.id);
      if (!tr) {
        this.traces.set(s.id, (tr = { pts: [], env: new Map() }));
        if (this.traces.size > this.keep) this.traces.delete(this.traces.keys().next().value);
      }
      const p = s.chord || t > s.end + 0.03 ? null : this._pitch(s, buf, sr);
      tr.pts.push([t, p, rms]);
      if (!s.chord && t <= s.end && (s.kinds.includes('bend') || s.kinds.includes('vibrato'))) this.now = { spot: s, p, want: wantAt(s, t) };
      if (s.kinds.includes('tremolo')) this._env(tr, t, buf, sr, speed);
    }
  }

  live(t) {
    return this.now && t <= this.now.spot.end + 0.05 ? this.now : null;
  }

  /** Is the note held right now being shaken? { on, hz, width } from its last 0.7 s, looked at 8 times a second. */
  shaking() {
    const s = this.now && this.now.spot;
    const tr = s && this.traces.get(s.id);
    if (!tr) return null;
    if (this._sh && this._sh.id === s.id && Math.abs(this.at - this._sh.at) < 0.12) return this._sh;
    const pts = [];
    for (let i = tr.pts.length - 1; i >= 0 && tr.pts[i][0] > this.at - 0.7; i--) if (tr.pts[i][1] !== null) pts.unshift([tr.pts[i][0], tr.pts[i][1] - wantAt(s, tr.pts[i][0])]);
    const v = readVibrato(pts, this.speed);
    this._sh = { id: s.id, at: this.at, on: !!v && v.width >= 0.12 && v.even >= 0.3 && v.hz >= 3.2 && v.hz <= 8.8, hz: v ? v.hz : 0, width: v ? v.width : 0 };
    return this._sh;
  }

  /** Your pitch in half steps above the picked fret, or null when it can't be this note. */
  _pitch(s, buf, sr) {
    const base = s.midi + this.shift;
    const n = buf.length;
    const W = Math.min(n, Math.round((base < 45 ? 0.085 : 0.043) * sr));
    const f0 = 440 * Math.pow(2, (base - 69) / 12);
    const r = detectPitch(buf.subarray(n - W), sr, { minHz: Math.max(28, f0 * 0.8), maxHz: Math.min(1500, f0 * 4.2), threshold: 0.2 });
    if (!r || r.clarity < 0.5) return null;
    let p = 69 + 12 * Math.log2(r.hz / 440) - base;
    const hi = Math.max(s.top, ...s.segs.map((g) => Math.max(g.nt.f, g.nt.slideTo ?? 0, g.nt.slideUnpitchTo ?? 0) - s.nt.f)) + 2.2;
    const lo = Math.min(0, ...s.segs.map((g) => Math.min(g.nt.f, g.nt.slideTo ?? g.nt.f, g.nt.slideUnpitchTo ?? g.nt.f) - s.nt.f)) - 1.6;
    if (p > hi) p -= 12; // heard an octave up
    return p >= lo && p <= hi ? p : null;
  }

  /** Loudness every 2.5 ms (from the bright part of the sound, where the pick is), for tremolo. */
  _env(tr, t, buf, sr, speed) {
    const hop = Math.max(1, Math.round(BIN * sr));
    const n = buf.length;
    const newest = t + 0.03 * speed; // (t is already 30 ms behind the newest sound)
    for (let k = 1; k <= 14; k++) {
      const a = n - k * hop;
      if (a < 1) break;
      let e = 0;
      for (let i = a; i < a + hop; i++) e += Math.abs(buf[i] - buf[i - 1]);
      tr.env.set(Math.round((newest / speed - (k - 0.5) * BIN) / BIN), e / hop);
    }
  }

  _peak(a, b) {
    let m = 0;
    for (const [t, r] of this.levels) if (t >= a && t <= b && r > m) m = r;
    return m;
  }

  _done(s) {
    if (this.results.has(s.id)) return;
    const res = this.measure(s);
    this.results.set(s.id, res);
    if (res.heard) this.events.push({ spot: s, res });
  }

  /** What was heard on one note: { heard, bend?, vibrato?, sustain?, tremolo?, legato?, mute? }, each with score 0..1 and say. */
  measure(s) {
    const tr = this.traces.get(s.id);
    const out = { heard: false };
    if (!tr) return out;
    const pts = tr.pts.filter((x) => x[0] >= s.t && x[0] <= s.end);
    const good = pts.filter((x) => x[1] !== null);
    const peak = Math.max(0, ...tr.pts.map((x) => x[2]));
    if (peak < 0.008) return out;
    const needPitch = s.kinds.includes('bend') || s.kinds.includes('vibrato');
    if (needPitch && good.length < Math.max(4, pts.length * 0.25)) return out;
    out.heard = true;

    if (s.kinds.includes('bend')) {
      // where the chart holds the top of the bend; a bend that only touches it uses its highest point
      const flat = good.filter((x) => x[0] > s.t + 0.05 && wantAt(s, x[0]) >= s.top - 0.12 && wantAt(s, x[0] - 0.05) >= s.top - 0.3);
      const vib = s.vibs.length > 0;
      const got = flat.length >= 4 ? pctl(flat.map((x) => x[1]), vib ? 0.8 : 0.5) : pctl(good.map((x) => x[1]), 0.95);
      const off = got - s.top;
      const a = Math.abs(off);
      let score = a <= 0.3 ? 1 : clamp(1 - (a - 0.3) / 0.7, 0, 1);
      let say = off < -0.3 ? (got < 0.35 ? 'none' : 'flat') : off > 0.35 ? 'sharp' : 'good';
      // let back down when the chart says so
      const downs = good.filter((x) => x[0] > s.t + 0.2 && s.top >= 0.75 && wantAt(s, x[0]) <= 0.15 && wantAt(s, x[0] - 0.12) <= 0.4);
      if (downs.length >= 4 && say === 'good' && median(downs.map((x) => x[1])) > 0.6) {
        say = 'stuck';
        score = Math.min(score, 0.6);
      }
      // a bend held for a while should stay put
      let drop = 0;
      if (flat.length >= 24 && !vib && say === 'good') {
        const k = flat.length >> 2;
        drop = median(flat.slice(0, k).map((x) => x[1])) - median(flat.slice(-k).map((x) => x[1]));
        if (drop > 0.35) {
          say = 'sag';
          score = Math.min(score, 0.7);
        }
      }
      out.bend = { got, want: s.top, off, drop, score, say };
    }
    if (s.kinds.includes('vibrato')) {
      let best = null;
      for (const g of s.vibs) {
        const seg = good.filter((x) => x[0] >= g.t + 0.12 && x[0] <= g.end).map((x) => [x[0], x[1] - (wantAt(s, x[0]) - wantAt(s, g.end))]);
        const v = readVibrato(seg, this.speed);
        if (v && (!best || v.width * v.even > best.width * best.even)) best = v;
      }
      if (best) {
        const { hz, width, even } = best;
        const wide = vibOf(s.vibs[0].nt).wide;
        let say = 'good';
        let score = 1;
        if (width < 0.12 || even < 0.18) [say, score] = ['none', 0];
        else if (hz < 3.6) [say, score] = ['slow', 0.6];
        else if (hz > 8.2) [say, score] = ['fast', 0.6];
        else if (width < Math.min(0.24, wide * 0.6)) [say, score] = ['narrow', 0.6];
        else if (width > 2) [say, score] = ['wide', 0.7];
        else if (even < 0.45) [say, score] = ['uneven', 0.7];
        out.vibrato = { hz, width, even, score, say };
      }
    }
    if (s.kinds.includes('sustain')) {
      const lim = Math.max(0.003, 0.03 * peak); // a let-go string drops far below this at once
      let last = s.t;
      for (const x of tr.pts) if (x[0] <= s.end && x[2] > lim) last = x[0];
      const rung = clamp((last - s.t) / Math.max(0.1, s.end - 0.08 - s.t), 0, 1);
      out.sustain = { rung, score: clamp((rung - 0.3) / 0.6, 0, 1), say: rung >= 0.85 ? 'good' : 'short' };
    }
    if (s.kinds.includes('tremolo')) {
      const keys = [...tr.env.keys()].filter((k) => k * BIN * this.speed > s.t + 0.05 && k * BIN * this.speed < s.end).sort((a, b) => a - b);
      if (keys.length > 60) {
        const bins = [];
        let v = 0;
        for (let k = keys[0]; k <= keys[keys.length - 1]; k++) bins.push((v = tr.env.has(k) ? tr.env.get(k) : v));
        const r = readTremolo(bins, BIN);
        if (r) {
          const say = r.rate < 3 || r.even < 0.12 ? 'none' : r.rate < 6.5 ? 'slow' : r.even < 0.35 ? 'uneven' : 'good';
          out.tremolo = { ...r, score: { none: 0, slow: 0.55, uneven: 0.7, good: 1 }[say], say };
        }
      }
    }
    if (s.kinds.includes('legato')) {
      const a = this._peak(s.from - 0.01, Math.min(s.from + 0.12, s.t - 0.02));
      const b = this._peak(s.t + 0.02, s.t + 0.16);
      if (a > 0.01) {
        const ratio = b / a;
        out.legato = { ratio, score: clamp((ratio - 0.12) / 0.28, 0, 1), say: ratio < 0.3 ? 'soft' : 'good' };
      }
    }
    if (s.kinds.includes('mute')) {
      const a = this._peak(s.t - 0.03, s.t + 0.09);
      const at = Math.min(s.t + 0.2, s.next - 0.03);
      const late = this.levels.filter((x) => x[0] > at - 0.03 && x[0] <= at + 0.01);
      if (a > 0.01 && at - s.t > 0.1 && late.length) {
        const ring = median(late.map((x) => x[1])) / a;
        out.mute = { ring, score: clamp((0.85 - ring) / 0.3, 0, 1), say: ring > 0.65 ? 'ringing' : 'good' };
      }
    }
    return out;
  }
}

/** Half steps in a player's words: "a quarter step", "nearly a half step"… */
export function stepWords(x) {
  const a = Math.abs(x);
  return a < 0.4 ? 'a hair' : a < 0.75 ? 'a quarter step' : a < 1.3 ? 'a half step' : 'a whole step';
}

/** What to do about it, in one line, by what was heard most. */
const TIP = {
  bend: {
    none: () => 'No bend heard: push the string until your white mark meets the gold bar.',
    flat: (x) => `Your bends stop about ${stepWords(x.off)} short. Push until the white mark meets gold.`,
    sharp: (x) => `Your bends go about ${stepWords(x.off)} too far. Listen for the note and stop there.`,
    stuck: () => 'You get up there, then stay. Let the string back down, slowly, without lifting.',
    sag: () => 'You reach it, then it sinks. Keep two fingers behind the bending one and hold on.',
    good: () => 'Your bends land in tune.',
  },
  vibrato: {
    none: () => 'No wobble heard: push and release the string, one push for every bulge.',
    slow: (x) => `${x.hz.toFixed(1)} pushes a second: a little slow. Aim for five or six.`,
    fast: (x) => `${x.hz.toFixed(1)} pushes a second sounds nervous. Slow it down to five or six.`,
    narrow: () => 'It’s there, but tiny. Push further each time.',
    wide: () => 'Very wide. Rein it in a little.',
    uneven: () => 'Your pushes aren’t even yet. Same size, same speed, from the wrist.',
    good: (x) => `Even vibrato, about ${Math.round(x.hz)} pushes a second.`,
  },
  sustain: {
    short: (x) => `Your notes stop at ${Math.round(x.rung * 100)}% of their tail. Keep pressing until the tail ends.`,
    good: () => 'Your notes ring for their whole tail.',
  },
  tremolo: {
    none: () => 'Hard to hear separate picks. Small, quick strokes from a loose wrist.',
    slow: (x) => `About ${Math.round(x.rate)} picks a second. Smaller strokes get you faster.`,
    uneven: () => 'Fast enough, not yet even. Ease off a little and make every stroke the same.',
    good: (x) => `Steady tremolo, about ${Math.round(x.rate)} picks a second.`,
  },
  legato: {
    soft: () => 'The second note is much quieter. Hammer harder, and pull off sideways with a snap.',
    good: () => 'Your hammer-ons and pull-offs are as loud as your picking.',
  },
  mute: {
    ringing: () => 'Still ringing. Rest the side of your hand closer to the bridge.',
    good: () => 'Tight palm mutes.',
  },
  timing: {
    early: (x) => `You rush: about ${Math.abs(x.ms)} ms early. Sit back into the drums.`,
    late: (x) => `You drag: about ${x.ms} ms late. Think ahead to the next note.`,
    loose: (x) => `Right on average, but it wanders (±${x.spread} ms). Lock on to the hi-hat.`,
    good: () => 'Your timing is tight.',
  },
};
/** The word that flashes by your strings right after a note. */
export const FLASH = {
  bend: { none: 'Bend it', flat: '↑ more', sharp: '↓ less', stuck: '↓ let down', sag: 'hold it up', good: '✓' },
  vibrato: { none: 'shake it', slow: 'faster', fast: 'slower', narrow: 'wider', wide: 'smaller', uneven: 'even it out', good: '✓' },
  sustain: { short: 'hold longer', good: '✓' },
  tremolo: { none: 'pick faster', slow: 'pick faster', uneven: 'steady', good: '✓' },
  legato: { soft: 'hammer harder', good: '✓' },
  mute: { ringing: 'mute more', good: '✓' },
};

/** Everything the ear heard, a line per skill, plus your timing from the judge. */
export function summarize(ear, judge = null) {
  const out = {};
  for (const kind of ['bend', 'vibrato', 'sustain', 'tremolo', 'legato', 'mute']) {
    const xs = [];
    let asked = 0;
    for (const s of ear.spots) {
      const r = ear.results.get(s.id);
      if (!r || !s.kinds.includes(kind)) continue;
      asked++;
      if (r[kind]) xs.push(r[kind]);
    }
    if (!asked || !xs.length) continue;
    const count = {};
    for (const x of xs) count[x.say] = (count[x.say] || 0) + 1;
    const bad = Object.entries(count).filter(([k]) => k !== 'good').sort((a, b) => b[1] - a[1])[0];
    const score = xs.reduce((a, x) => a + x.score, 0) / xs.length;
    const say = bad && (score < 0.85 || bad[1] > xs.length / 3) ? bad[0] : 'good';
    const like = xs.filter((x) => x.say === say);
    const pool = like.length ? like : xs;
    const mid = {};
    for (const k of ['off', 'hz', 'width', 'rung', 'rate', 'ratio', 'ring']) {
      const vals = pool.map((x) => x[k]).filter((v) => typeof v === 'number');
      if (vals.length) mid[k] = median(vals);
    }
    out[kind] = { n: xs.length, asked, good: count.good || 0, score, say, ...mid, tip: TIP[kind][say](mid) };
  }
  if (judge) {
    const offs = [];
    for (const st of judge.state.values()) if (st.result === 'hit' && !st.linked && typeof st.offset === 'number') offs.push(st.offset);
    if (offs.length >= 8) {
      const ms = Math.round(median(offs));
      const spread = Math.round(median(offs.map((o) => Math.abs(o - ms))) * 1.48);
      const say = ms < -45 ? 'early' : ms > 55 ? 'late' : spread > 45 ? 'loose' : 'good';
      const score = clamp(1 - Math.max(0, spread - 20) / 70 - Math.max(0, Math.abs(ms) - 35) / 150, 0, 1);
      out.timing = { n: offs.length, asked: offs.length, good: offs.filter((o) => Math.abs(o - ms) < 40).length, score, say, ms, spread, tip: TIP.timing[say]({ ms, spread }) };
    }
  }
  return out;
}

/**
 * A lesson's mark: the notes you hit, and (when the lesson is about how you play them) half of it
 * from how they were played. Never more than the notes themselves.
 */
export function lessonMark(acc, summary, goals = []) {
  const xs = (goals || []).map((g) => summary[g]).filter(Boolean);
  if (!xs.length || acc === null || acc === undefined) return acc;
  const tech = xs.reduce((a, x) => a + x.score, 0) / xs.length;
  return acc * 0.5 + Math.min(acc, tech) * 0.5;
}

// ------------------------------------------------------------- what it remembers --
const KEY = 'stagehand.ear';
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
};
/** Keep what was heard (the last 30 goes a skill), so the Coach can see you getting better. */
export function remember(instr, summary, at = Date.now()) {
  const all = read();
  const mine = (all[instr] = all[instr] || {});
  for (const [k, x] of Object.entries(summary)) {
    const row = [at, Math.round(x.score * 100) / 100, x.n, x.say, x.tip];
    mine[k] = [...(mine[k] || []), row].slice(-30);
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch (_) {}
  return all;
}
/** Per skill: { score, trend, n, tip, say, history } from the latest goes (newer ones count more). */
export function recall(instr, all = read()) {
  const out = {};
  for (const [k, rows] of Object.entries(all[instr] || {})) {
    if (!Array.isArray(rows) || !rows.length) continue;
    const avg = (xs) => {
      let a = 0;
      let w = 0;
      xs.forEach((r, i) => {
        const g = (i + 1) * Math.min(12, r[2] || 1);
        a += r[1] * g;
        w += g;
      });
      return w ? a / w : 0;
    };
    const late = rows.slice(-6);
    const early = rows.slice(-12, -6);
    const last = rows[rows.length - 1];
    out[k] = { score: avg(late), trend: early.length >= 2 ? avg(late) - avg(early) : 0, n: rows.reduce((a, r) => a + (r[2] || 0), 0), say: last[3], tip: last[4], at: last[0], history: rows.map((r) => r[1]) };
  }
  return out;
}
