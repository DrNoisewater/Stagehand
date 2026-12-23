/**
 * 4.50: the singer reader add-on. A model trained to pick out a singing voice's notes in real songs
 * (RMVPE, MIT, downloaded in Settings › Storage), run on the vocals stem. It gives the same line
 * vocal-melody.js's own reader gives ({ t0, hop, midi, clear }), so Sing along and the piano read
 * syllables off it the same way; Stagehand's own reader stays as the fallback.
 *
 * What the model wants: the voice at 16 kHz, as 128 mel bands every 10 ms (log of the magnitude),
 * the same recipe it was trained on. What it gives: for each 10 ms, how likely each of 360 pitches
 * (20 cents apart) is; the pitch is read as the weighted middle of the peak.
 */

export const SR = 16000;
const N_FFT = 1024;
const HOP = 160;
const N_MELS = 128;
const BINS = 360;
/** Below this the model hears no voice at all (its makers' own threshold). */
const VOICED = 0.03;
/** How sure the model must be for a moment to count as clearly the singer (vocal-melody's `clear` reaches 0.6 here). */
const SURE_AT = 0.3;
/** Frames run through the model at once, and the frames of context kept on each side of a piece. */
const PIECE = 2048;
const EDGE = 64;

/**
 * The recording at 16 kHz, mono (a windowed-sinc resampler, cut off below the new Nyquist). The filter only ever sits
 * at a few places between two samples (one at 48 kHz, 160 at 44.1), so each is worked out once: it used to be worked
 * out again for every sample, seconds of nothing showing before the reader could start.
 */
export function resample(read, sr, frames) {
  const n = Math.floor((frames * SR) / sr);
  const buf = new Float32Array(frames);
  read(0, buf);
  if (sr === SR) return buf;
  const out = new Float32Array(n);
  const fc = Math.min(1, SR / sr) * 0.92; // cut-off, as a share of the input's Nyquist
  const half = 16;
  const taps = half * 2;
  const gcd = (x, y) => (y ? gcd(y, x % y) : x);
  const g = gcd(sr, SR);
  const up = SR / g; // places between two samples
  const down = sr / g;
  const table = new Float64Array(up * taps);
  for (let p = 0; p < up; p++) {
    for (let j = 0; j < taps; j++) {
      const d = p / up + half - 1 - j;
      const s = d === 0 ? fc : Math.sin(Math.PI * fc * d) / (Math.PI * d);
      table[p * taps + j] = s * (0.5 + 0.5 * Math.cos((Math.PI * d) / (half + 1)));
    }
  }
  const total = new Float64Array(up);
  for (let p = 0; p < up; p++) for (let j = 0; j < taps; j++) total[p] += table[p * taps + j];
  let c = 0; // the sample just before, and how far past it (in 1/up)
  let p = 0;
  for (let i = 0; i < n; i++) {
    const row = p * taps;
    const from = c - half + 1;
    let sum = 0;
    let w = total[p];
    if (from >= 0 && from + taps <= frames) for (let j = 0; j < taps; j++) sum += buf[from + j] * table[row + j];
    else {
      w = 0;
      for (let j = Math.max(0, -from); j < taps && from + j < frames; j++) (sum += buf[from + j] * table[row + j]), (w += table[row + j]);
    }
    out[i] = w ? sum / w : 0;
    p += down;
    c += Math.floor(p / up);
    p %= up;
  }
  return out;
}

const hzToMel = (f) => 2595 * Math.log10(1 + f / 700);
const melToHz = (m) => 700 * (10 ** (m / 2595) - 1);

/** The 128 mel filters over the FFT's bins (HTK mel scale, each filter's area evened out), as the model was trained with. */
export function melBasis(fmin = 30, fmax = 8000) {
  const nb = N_FFT / 2 + 1;
  const fft = Float64Array.from({ length: nb }, (_, i) => (i * SR) / N_FFT);
  const lo = hzToMel(fmin);
  const hi = hzToMel(fmax);
  const mf = Float64Array.from({ length: N_MELS + 2 }, (_, i) => melToHz(lo + ((hi - lo) * i) / (N_MELS + 1)));
  const W = new Float32Array(N_MELS * nb);
  for (let m = 0; m < N_MELS; m++) {
    const d0 = mf[m + 1] - mf[m];
    const d1 = mf[m + 2] - mf[m + 1];
    const norm = 2 / (mf[m + 2] - mf[m]);
    for (let b = 0; b < nb; b++) {
      const lower = (fft[b] - mf[m]) / d0;
      const upper = (mf[m + 2] - fft[b]) / d1;
      W[m * nb + b] = Math.max(0, Math.min(lower, upper)) * norm;
    }
  }
  return W;
}

// the FFT's turns and its shuffled order, worked out once
const COS = Float64Array.from({ length: N_FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N_FFT));
const SIN = Float64Array.from({ length: N_FFT / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / N_FFT));
const ORDER = Uint16Array.from({ length: N_FFT }, (_, i) => {
  let r = 0;
  for (let b = 1; b < N_FFT; b <<= 1) (r = (r << 1) | (i & 1)), (i >>= 1);
  return r;
});

/** A 1024-point FFT, in place (re, im). */
function fft(re, im) {
  for (let i = 0; i < N_FFT; i++) {
    const j = ORDER[i];
    if (i >= j) continue;
    let t = re[i];
    re[i] = re[j];
    re[j] = t;
    t = im[i];
    im[i] = im[j];
    im[j] = t;
  }
  for (let len = 2, step = N_FFT / 2; len <= N_FFT; len <<= 1, step >>= 1) {
    const h = len / 2;
    for (let k = 0; k < h; k++) {
      const wr = COS[k * step];
      const wi = SIN[k * step];
      for (let a = k; a < N_FFT; a += len) {
        const b = a + h;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

/** The log-mel picture, [128 × T] row by row (T = one frame per 10 ms, centred, ends mirrored). */
export function logMel(x, basis = melBasis()) {
  const T = 1 + Math.floor(x.length / HOP);
  const nb = N_FFT / 2 + 1;
  const pad = N_FFT / 2;
  const at = (i) => {
    // mirrored past the ends, as the model's training did
    if (i < 0) i = -i;
    if (i >= x.length) i = 2 * (x.length - 1) - i;
    return i >= 0 && i < x.length ? x[i] : 0;
  };
  const win = Float32Array.from({ length: N_FFT }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N_FFT));
  // (each filter covers a few of the FFT's bins: only those are added up)
  const first = new Int32Array(N_MELS);
  const last = new Int32Array(N_MELS).fill(-1);
  for (let m = 0; m < N_MELS; m++)
    for (let b = 0; b < nb; b++)
      if (basis[m * nb + b] > 0) {
        if (last[m] < 0) first[m] = b;
        last[m] = b;
      }
  const out = new Float32Array(N_MELS * T);
  const re = new Float64Array(N_FFT);
  const im = new Float64Array(N_FFT);
  const mag = new Float32Array(nb);
  const fill = (into, t) => {
    const s = t * HOP - pad;
    if (s >= 0 && s + N_FFT <= x.length) for (let i = 0; i < N_FFT; i++) into[i] = x[s + i] * win[i];
    else for (let i = 0; i < N_FFT; i++) into[i] = at(s + i) * win[i];
  };
  const bands = (t) => {
    for (let m = 0; m < N_MELS; m++) {
      let v = 0;
      const row = m * nb;
      for (let b = first[m]; b <= last[m]; b++) v += basis[row + b] * mag[b];
      out[m * T + t] = Math.log(Math.max(v, 1e-5));
    }
  };
  // two frames in one go: one as the real numbers, the next as the imaginary ones, and told apart afterwards
  for (let t = 0; t < T; t += 2) {
    fill(re, t);
    if (t + 1 < T) fill(im, t + 1);
    else im.fill(0);
    fft(re, im);
    for (let b = 0; b < nb; b++) {
      const o = (N_FFT - b) % N_FFT;
      const r = re[b] + re[o];
      const i = im[b] - im[o];
      mag[b] = Math.sqrt(r * r + i * i) / 2;
    }
    bands(t);
    if (t + 1 >= T) break;
    for (let b = 0; b < nb; b++) {
      const o = (N_FFT - b) % N_FFT;
      const r = im[b] + im[o];
      const i = re[o] - re[b];
      mag[b] = Math.sqrt(r * r + i * i) / 2;
    }
    bands(t + 1);
  }
  return { mel: out, T };
}

const CENTS = Float32Array.from({ length: BINS }, (_, i) => 20 * i + 1997.3794084376191);

/** One frame's 360 likelihoods → { midi (NaN = no voice), conf }. */
export function decodeFrame(sal, off = 0) {
  let c = 0;
  let best = -1;
  for (let i = 0; i < BINS; i++) if (sal[off + i] > best) (best = sal[off + i]), (c = i);
  if (best <= VOICED) return { midi: NaN, conf: best };
  let sum = 0;
  let w = 0;
  for (let i = Math.max(0, c - 4); i <= Math.min(BINS - 1, c + 4); i++) (sum += sal[off + i] * CENTS[i]), (w += sal[off + i]);
  const hz = 10 * 2 ** (sum / w / 1200);
  return { midi: 69 + 12 * Math.log2(hz / 440), conf: best };
}

const QUIET = 10 ** (-48 / 20); // this far under the singer's loud moments, a vocals stem is only what leaked in
/**
 * Where somebody may be singing in a vocals stem: 1 or 0 for each 10 ms, half a second kept around every sound. The
 * model skips the rest (often a third of a song: the intro, the solos). A stem with nothing in it is all 0.
 */
export function heard(x, T = 1 + Math.floor(x.length / HOP)) {
  const peak = new Float32Array(T);
  for (let t = 0; t < T; t++) {
    let p = 0;
    for (let i = Math.max(0, t * HOP - HOP / 2), end = Math.min(x.length, t * HOP + HOP / 2); i < end; i++) p = Math.max(p, Math.abs(x[i]));
    peak[t] = p;
  }
  const loud = Float32Array.from(peak).sort()[Math.floor(T * 0.95)];
  const out = new Uint8Array(T);
  if (loud < 1e-4) return out;
  const keep = 50;
  for (let t = 0; t < T; t++) if (peak[t] > loud * QUIET) out.fill(1, Math.max(0, t - keep), Math.min(T, t + keep + 1));
  return out;
}

/**
 * The singer's line over the whole recording, with the model.
 * run(mel Float32Array [128 × n], n) → Promise<Float32Array [n × 360]> (n a multiple of 32).
 * stem: it's the vocals on their own, so the quiet stretches are skipped.
 * @returns {{ t0:number, hop:number, midi:Float32Array, clear:Float32Array }}
 */
export async function trackWithModel(x, run, onProgress, { stem = false } = {}) {
  const { mel, T } = logMel(x);
  const midi = new Float32Array(T).fill(NaN);
  const clear = new Float32Array(T);
  const sings = stem ? heard(x, T) : null;
  const next = (t) => {
    while (sings && t < T && !sings[t]) t++;
    return t;
  };
  for (let a = next(0); a < T; ) {
    // each piece with a little of its neighbours around it, so the model hears into the edges
    const upto = Math.min(T, a + PIECE);
    const from = Math.max(0, a - EDGE);
    const to = Math.min(T, a + PIECE + EDGE);
    const len = to - from;
    const n = Math.ceil(len / 32) * 32;
    const m = new Float32Array(N_MELS * n).fill(Math.log(1e-5));
    for (let b = 0; b < N_MELS; b++) m.set(mel.subarray(b * T + from, b * T + to), b * n);
    const sal = await run(m, n);
    for (let t = a; t < upto; t++) {
      if (sings && !sings[t]) continue;
      const f = decodeFrame(sal, (t - from) * BINS);
      midi[t] = f.midi;
      clear[t] = Number.isFinite(f.midi) ? Math.min(1, (f.conf / SURE_AT) * 0.6) : 0;
    }
    const after = next(upto);
    if (onProgress) onProgress(after >= T ? 1 : after / T, { from: a / T, midi: midi.slice(a, upto).filter((_, i) => i % 5 === 0), to: upto / T });
    a = after;
  }
  return { t0: 0, hop: HOP / SR, midi, clear };
}
