/**
 * Transcription: turns a dry recording of your guitar or bass into note
 * events: when each note starts, how long it rings, which pitch it is, how
 * the pitch moves, and how sure we are. Uses only the audio, never a chart.
 *
 * Pure logic over a Float32Array, so it runs the same in the app (in a worker)
 * and in the tests. Single notes for now (one string at a time).
 */
import { detectPitch } from './pitch.js';

export const TRANSCRIBE_VERSION = 4; // 2: chords (Basic Pitch with the detector's timing); 3: the guitar ear (guitarear.js); 4: held notes stay whole (sustain.js)

const dbOf = (v) => 20 * Math.log10(Math.max(v, 1e-9));

function percentile(arr, p) {
  if (!arr.length) return -120;
  const s = Float64Array.from(arr).sort();
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null;
}

/** Level in dB every `hop` samples, over a short window ending at each point. */
function envelope(x, hop, win) {
  const n = Math.floor(x.length / hop);
  const env = new Float32Array(n);
  // Running sum of squares for speed.
  const cs = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) cs[i + 1] = cs[i] + x[i] * x[i];
  for (let k = 0; k < n; k++) {
    const b = Math.min(x.length, k * hop + hop);
    const a = Math.max(0, b - win);
    env[k] = dbOf(Math.sqrt((cs[b] - cs[a]) / Math.max(1, b - a)));
  }
  return env;
}

/** Peak sample level in dB per hop (follows pick attacks better than RMS). */
function peaks(x, hop) {
  const n = Math.floor(x.length / hop);
  const out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let m = 0;
    for (let i = k * hop, e = i + hop; i < e; i++) {
      const v = Math.abs(x[i]);
      if (v > m) m = v;
    }
    out[k] = dbOf(m);
  }
  return out;
}

/**
 * @param {Float32Array} x dry mono samples
 * @param {number} sr sample rate
 * @param {object} o { instrument: 'bass'|'guitar' }
 * @returns {{ version, sr, gateDb, noiseDb, events: Array }}
 *   event: { t, dur, midi, cents, peakDb, attack:'pick'|'legato',
 *            bend: [[dt, semitones]] (only when the pitch moves),
 *            unsure: { pitch?: string, timing?: string, technique?: string }, keep }
 *   Times are seconds from the start of the recording.
 */
export function transcribe(x, sr, o = {}) {
  const bass = o.instrument === 'bass';
  const minHz = bass ? 28 : 70;
  const maxHz = bass ? 450 : 1400;
  const hop = Math.max(32, Math.round(sr * 0.0025)); // 2.5 ms
  const hopS = hop / sr;
  const env = envelope(x, hop, Math.round(sr * 0.008));
  const pk = peaks(x, hop);
  const nF = env.length;
  // The level over one full cycle of the lowest note, so a low note's own
  // waveform doesn't look like a string of new attacks.
  const cyc = Math.max(1, Math.ceil((1.15 * sr) / minHz / hop));
  const pkW = new Float32Array(nF);
  for (let k = 0; k < nF; k++) {
    let m = -200;
    for (let j = Math.max(0, k - cyc + 1); j <= k; j++) if (pk[j] > m) m = pk[j];
    pkW[k] = m;
  }

  // The gate: well above the input's own hiss and hum, and never below −60 dB.
  const noiseDb = percentile(env, 0.1);
  const loudDb = percentile(env, 0.995);
  const gateDb = Math.max(-60, noiseDb + 14, loudDb - 50);

  // ---- attacks: the level over a full cycle jumps. A new pick on a ringing
  // string still makes it jump (often after a tiny dip as the pick meets the string).
  const look = cyc + Math.round(0.03 / hopS);
  const refr = Math.max(cyc, Math.round(0.045 / hopS));
  const onsets = [];
  let last = -1e9;
  let lastPeak = -1e9;
  for (let k = 1; k < nF; k++) {
    if (pkW[k] < gateDb + 3) continue;
    if (pkW[k] < pkW[k - 1] + 0.3) continue; // only while the level is climbing
    let lo = Infinity;
    for (let j = Math.max(0, k - look); j < k; j++) lo = Math.min(lo, pkW[j]);
    if (!Number.isFinite(lo)) lo = -200;
    const rise = pkW[k] - lo;
    const need = lo < gateDb ? 6 : 3.5;
    if (rise < need) continue;
    // The strongest point of this rise.
    let best = k;
    for (let j = k + 1; j < Math.min(nF, k + cyc + 2); j++) if (pkW[j] > pkW[best] + 0.05) best = j;
    if (best !== k && pkW[best] - pkW[k] > 1) continue;
    // Back up to where this rise began: the pick (for a strum, its first string).
    // The quietest point in the 120 ms before, then the first moment clearly above it.
    const back = Math.round(0.12 / hopS);
    let qi = k;
    for (let j = Math.max(0, k - back); j <= k; j++) if (pkW[j] <= pkW[qi]) qi = j;
    let a = k;
    for (let j = qi; j <= k; j++) {
      if (pk[j] > pkW[qi] + 3) {
        a = j;
        break;
      }
    }
    if (a <= last) a = k;
    // One rise, one pick: the next can't start until this one's rise is over.
    if (k - lastPeak < refr || a - last < refr) continue;
    onsets.push(a);
    last = a;
    lastPeak = k;
    k = Math.max(k, a + refr - 1);
  }

  // ---- the exact moment: a pick is a short bright click. Within 25 ms either side,
  // the first millisecond where the bright part jumps well above what came before.
  const ms = Math.round(sr / 1000);
  const bright = (i0) => {
    let e = 0;
    for (let i = Math.max(1, i0); i < Math.min(x.length, i0 + ms); i++) {
      const d = x[i] - x[i - 1];
      e += d * d;
    }
    return e;
  };
  for (let i = 0; i < onsets.length; i++) {
    const c = onsets[i] * hop;
    const from = Math.max(ms * 12, c - 25 * ms);
    const blocks = [];
    for (let b = from - 12 * ms; b < c + 25 * ms; b += ms) blocks.push(bright(b));
    let at = -1;
    for (let k = 12; k < blocks.length; k++) {
      const before = blocks.slice(k - 12, k - 2).sort((p, q) => p - q)[5] || 0;
      if (blocks[k] > before * 6 + 1e-9 && blocks[k] >= blocks[k - 1]) {
        at = from + (k - 12) * ms;
        break;
      }
    }
    if (at >= 0) {
      const k = Math.round(at / hop);
      const prevOn = i > 0 ? onsets[i - 1] : -Infinity;
      if (k > prevOn + 4) onsets[i] = k;
    }
  }

  // ---- pitch track: every 5 ms where there's sound, window centred on the point.
  const pHop = Math.max(1, Math.round(0.005 / hopS));
  const winLen = (n) => {
    // long enough for two cycles of the lowest note, a power of two
    const need = Math.ceil((2.2 * sr) / minHz);
    let w = 1024;
    while (w < need) w <<= 1;
    return Math.min(w, n);
  };
  const W = winLen(8192);
  const track = new Map(); // frame index -> { midi, clarity }
  for (let k = 0; k < nF; k += pHop) {
    if (env[k] < gateDb) continue;
    const c = k * hop + hop;
    const a = Math.max(0, Math.min(x.length - W, c - (W >> 1)));
    if (a + W > x.length) continue;
    const p = detectPitch(x.subarray(a, a + W), sr, { minHz, maxHz, threshold: 0.15 });
    if (p && p.clarity > 0.5) track.set(k, { midi: 69 + 12 * Math.log2(p.hz / 440), clarity: p.clarity });
  }
  // A pitch from a window that reaches back before the attack is mixing two notes.
  const pitchAt = (k) => track.get(k - (k % pHop));

  // ---- notes: from each attack to the next one, or until the sound fades.
  const events = [];
  for (let i = 0; i < onsets.length; i++) {
    const a = onsets[i];
    const next = i + 1 < onsets.length ? onsets[i + 1] : nF;
    let peak = -Infinity;
    for (let k = a; k < Math.min(next, a + Math.round(0.06 / hopS)); k++) peak = Math.max(peak, env[k]);
    // Ends when it falls under the gate or 40 dB under its peak (string damped).
    let e = a + 1;
    const floor = Math.max(gateDb, peak - 40);
    let below = 0;
    for (; e < next; e++) {
      if (env[e] < floor) {
        if (++below * hopS >= 0.012) {
          e -= below - 1;
          break;
        }
      } else below = 0;
    }
    e = Math.min(e, next);
    const half = Math.round((W / 2) / hop);
    // Pitch frames whose window sits inside this note (skip the first 15 ms of pick noise).
    const from = a + Math.round(0.015 / hopS) + half;
    const to = e - half;
    const frames = [];
    for (let k = from - (from % pHop); k <= to; k += pHop) {
      if (k < from) continue;
      const p = track.get(k);
      if (p) frames.push({ k, ...p });
    }
    // Too short for a full window: try the frames nearest the note's middle.
    if (!frames.length) {
      const mid = Math.round((a + e) / 2);
      for (let k = Math.max(a, mid - 2 * pHop); k <= Math.min(e, mid + 2 * pHop); k++) {
        const p = pitchAt(k);
        if (p && k - (k % pHop) === k) frames.push({ k, ...p });
      }
    }
    const unsure = {};
    const dur = (e - a) * hopS;
    if (!frames.length) {
      events.push({ t: a * hopS, dur, midi: null, cents: 0, peakDb: peak, attack: 'pick', unsure: { pitch: 'No clear pitch' }, keep: false });
      continue;
    }
    // Octave slips: keep the frames that agree with the strongest group.
    const m0 = median(frames.slice(0, Math.max(3, Math.ceil(frames.length / 2))).map((f) => f.midi));
    const good = frames.filter((f) => Math.abs(f.midi - m0) < 4 && Math.abs(Math.abs(f.midi - m0) - 12) > 0.6);
    const settled = frames.filter((f) => Math.abs(f.midi - m0) < 0.8);
    const base = median(settled.map((f) => f.midi));
    const midi = Math.round(base);
    const cents = Math.round((base - midi) * 100);
    const ev = { t: a * hopS, dur, midi, cents, peakDb: Math.round(peak * 10) / 10, attack: 'pick', keep: true };
    // How it rang, to tell an open string from a fretted one: an open string has no finger on it, so its
    // pitch holds dead steady (wob, cents) and it fades slowly (fade, dB a second).
    if (settled.length >= 6 && dur >= 0.25) {
      const dev = median(settled.map((f) => Math.abs(f.midi - base) * 100));
      const endDb = env[Math.max(a + 1, e - 2)];
      ev.ring = { wob: Math.round(dev * 10) / 10, fade: Math.round(Math.max(0, (peak - endDb) / dur)) };
    }
    if (settled.length < 2) unsure.pitch = 'Very short note';
    else if (Math.abs(cents) > 35) unsure.pitch = 'Between two notes';
    // How the pitch moves after the attack (a bend, slide or vibrato: we don't guess which).
    const moves = good.map((f) => [Math.round((f.k - a) * hopS * 1000) / 1000, Math.round((f.midi - midi) * 100) / 100]);
    const far = moves.filter(([, d]) => Math.abs(d) > 0.4);
    if (far.length >= 2 && far.length >= settled.length * 0.15) {
      ev.bend = moves;
      unsure.technique = 'The pitch moves: a bend, slide or vibrato';
    }
    if (Object.keys(unsure).length) ev.unsure = unsure;
    events.push(ev);
  }

  // A hammer-on or pull-off: one attack, then a clean step to a new pitch that stays.
  const out = [];
  for (const ev of events) {
    if (!ev.bend || !ev.keep) {
      out.push(ev);
      continue;
    }
    const steps = splitSteps(ev);
    out.push(...steps);
  }

  // Ghosts: a tiny blip just over the gate is kept for review but not charted.
  for (const ev of out) {
    if (ev.keep && ev.dur < 0.03 && ev.peakDb < gateDb + 8) {
      ev.keep = false;
      ev.unsure = { ...(ev.unsure || {}), timing: 'Very quiet, very short' };
    }
  }
  for (const ev of out) {
    ev.t = Math.round(ev.t * 10000) / 10000;
    ev.dur = Math.round(ev.dur * 10000) / 10000;
  }
  return { version: TRANSCRIBE_VERSION, sr, gateDb: Math.round(gateDb * 10) / 10, noiseDb: Math.round(noiseDb * 10) / 10, events: out };
}

/** Splits a note whose pitch jumps once and then holds (a legato step), else leaves it whole. */
function splitSteps(ev) {
  const mv = ev.bend;
  // Find a jump of at least ¾ of a semitone between neighbouring frames that holds afterwards.
  for (let i = 1; i < mv.length; i++) {
    const before = mv.slice(Math.max(0, i - 4), i).map((m) => m[1]);
    const after = mv.slice(i, i + 4).map((m) => m[1]);
    if (before.length < 2 || after.length < 3) continue;
    const b = median(before);
    const aMed = median(after);
    const spreadA = Math.max(...after) - Math.min(...after);
    const spreadB = Math.max(...before) - Math.min(...before);
    if (Math.abs(aMed - b) >= 0.75 && spreadA < 0.3 && spreadB < 0.3 && Math.abs(mv[i][0] - mv[i - 1][0]) < 0.03) {
      const tSplit = mv[i][0] - 0.005;
      const first = { ...ev, dur: tSplit, midi: Math.round(ev.midi + b), bend: undefined, unsure: undefined };
      const secondMidi = ev.midi + aMed;
      const second = { ...ev, t: ev.t + tSplit, dur: ev.dur - tSplit, midi: Math.round(secondMidi), cents: Math.round((secondMidi - Math.round(secondMidi)) * 100), attack: 'legato', bend: undefined, unsure: undefined };
      const rest = mv.slice(i).map(([t, d]) => [Math.round((t - tSplit) * 1000) / 1000, Math.round((d + ev.midi - second.midi) * 100) / 100]);
      second.bend = rest;
      const out = [clean(first)];
      const far = rest.filter(([, d]) => Math.abs(d) > 0.4);
      if (far.length >= 2 && far.length >= rest.length * 0.15) {
        out.push(...splitSteps({ ...second, unsure: { technique: 'The pitch moves: a bend, slide or vibrato' } }));
      } else out.push(clean(second));
      return out;
    }
  }
  return [ev];
}

function clean(ev) {
  const o = { ...ev };
  delete o.bend;
  if (!o.unsure || !Object.keys(o.unsure).length) delete o.unsure;
  return o;
}

/**
 * Maps recording time to song time. `marks` are [sampleIndex, songSeconds,
 * speed, playing] taken as the audio arrived; between marks song time runs
 * at `speed` while playing and stands still while paused.
 * `delay` (seconds of input delay) is applied here, once.
 */
/**
 * Timing marks are stamped when each piece of sound arrives, and arrival wobbles by a few
 * milliseconds. Taken one by one they pull the recording apart (tiny silent gaps, a choppy
 * sound) and nudge notes about. Within each steady stretch (same speed, no jump), put every
 * mark on one straight line fitted through them all; keep about one mark a second.
 */
export function steadyMarks(marks, sr) {
  const m = marks.slice().sort((a, b) => a[0] - b[0]);
  const out = [];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const [s0, , sp, on] = run[0];
    const rate = on ? sp : 0;
    // time = a + b * (samples since the stretch began); b is the speed, give or take clock drift
    let mx = 0, my = 0;
    for (const [s, t] of run) mx += s - s0, my += t;
    mx /= run.length;
    my /= run.length;
    let sxy = 0, sxx = 0;
    for (const [s, t] of run) sxy += (s - s0 - mx) * (t - my), sxx += (s - s0 - mx) ** 2;
    let b = sxx > 0 ? sxy / sxx : rate / sr;
    if (!(Math.abs(b * sr - rate) < 0.002 * Math.max(rate, 1))) b = rate / sr; // too few marks to trust a slope
    const a = my - b * mx;
    let last = -Infinity;
    for (let k = 0; k < run.length; k++) {
      const s = run[k][0];
      if (k && k < run.length - 1 && s - last < sr) continue;
      out.push([s, a + b * (s - s0), sp, on]);
      last = s;
    }
    run = [];
  };
  for (const mk of m) {
    const p = run[run.length - 1];
    if (p) {
      const expect = p[1] + (p[3] ? ((mk[0] - p[0]) / sr) * p[2] : 0);
      if (p[2] !== mk[2] || p[3] !== mk[3] || Math.abs(mk[1] - expect) > 0.25) flush();
    }
    run.push(mk);
  }
  flush();
  return out;
}

export function songTimeMap(marks, sr, delay = 0) {
  const m = steadyMarks(marks, sr);
  return (sec) => {
    const i0 = sec * sr;
    if (!m.length) return sec;
    let j = 0;
    while (j + 1 < m.length && m[j + 1][0] <= i0) j++;
    const [si, st, speed, playing] = m[j];
    const run = playing ? speed : 0;
    return st + ((i0 - si) / sr) * run - delay * (playing ? speed : 0);
  };
}

/**
 * Where a looped section started again: the song jumped back. Returns the passes as
 * stretches of the recording [{ from, to }] (seconds); one pass when nothing looped.
 */
export function loopPasses(marks = [], sr, seconds) {
  const cuts = [0];
  for (let i = 1; i < marks.length; i++) {
    const [s0, t0, sp0, on0] = marks[i - 1];
    const [s1, t1] = marks[i];
    const expect = t0 + (on0 ? ((s1 - s0) / sr) * sp0 : 0);
    if (t1 < expect - 0.5) cuts.push(s1 / sr); // back to the loop's start
  }
  const out = cuts.map((from, i) => ({ from, to: i + 1 < cuts.length ? cuts[i + 1] : seconds }));
  return out.filter((p) => p.to - p.from > 0.5);
}

/** The notes of the chosen pass (all of them when there's one). */
export function passEvents(part) {
  const all = part.heard || [];
  if (!part.passes || part.passes.length < 2) return all;
  const p = part.passes[part.pass ?? part.passes.length - 1];
  return all.filter((e) => e.rt >= p.from - 0.01 && e.rt < p.to);
}
