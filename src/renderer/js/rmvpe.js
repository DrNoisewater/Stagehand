/**
 * 4.50: the singer reader add-on. A model trained to pick out a singing voice's notes in real songs
 * (RMVPE, MIT, downloaded in Settings › Storage and add-ons), run on the vocals stem. It gives the same line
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

/** The recording at 16 kHz, mono (a windowed-sinc resampler, cut off below the new Nyquist). */
export function resample(read, sr, frames) {
  const n = Math.floor((frames * SR) / sr);
  const out = new Float32Array(n);
  const buf = new Float32Array(frames);
  read(0, buf);
  if (sr === SR) return buf;
  const ratio = sr / SR;
  const fc = Math.min(1, 1 / ratio) * 0.92; // cut-off, as a share of the input's Nyquist
  const half = 16;
  for (let i = 0; i < n; i++) {
    const x = i * ratio;
    const c = Math.floor(x);
    let sum = 0;
    let wsum = 0;
    for (let k = c - half + 1; k <= c + half; k++) {
      if (k < 0 || k >= frames) continue;
      const d = x - k;
      const s = d === 0 ? fc : Math.sin(Math.PI * fc * d) / (Math.PI * d);
      const w = 0.5 + 0.5 * Math.cos((Math.PI * d) / (half + 1));
      sum += buf[k] * s * w;
      wsum += s * w;
    }
    out[i] = wsum ? sum / wsum : 0;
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

/** A 1024-point FFT, in place (re, im). */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const a = i + k;
        const b = a + len / 2;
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
  const out = new Float32Array(N_MELS * T);
  const re = new Float64Array(N_FFT);
  const im = new Float64Array(N_FFT);
  const mag = new Float32Array(nb);
  for (let t = 0; t < T; t++) {
    const s = t * HOP - pad;
    for (let i = 0; i < N_FFT; i++) {
      re[i] = at(s + i) * win[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 0; b < nb; b++) mag[b] = Math.sqrt(re[b] * re[b] + im[b] * im[b]);
    for (let m = 0; m < N_MELS; m++) {
      let v = 0;
      const row = m * nb;
      for (let b = 0; b < nb; b++) v += basis[row + b] * mag[b];
      out[m * T + t] = Math.log(Math.max(v, 1e-5));
    }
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

/**
 * The singer's line over the whole recording, with the model.
 * run(mel Float32Array [128 × n], n) → Promise<Float32Array [n × 360]> (n a multiple of 32).
 * @returns {{ t0:number, hop:number, midi:Float32Array, clear:Float32Array }}
 */
export async function trackWithModel(x, run, onProgress) {
  const { mel, T } = logMel(x);
  const midi = new Float32Array(T).fill(NaN);
  const clear = new Float32Array(T);
  for (let a = 0; a < T; a += PIECE) {
    // each piece with a little of its neighbours around it, so the model hears into the edges
    const from = Math.max(0, a - EDGE);
    const to = Math.min(T, a + PIECE + EDGE);
    const len = to - from;
    const n = Math.ceil(len / 32) * 32;
    const m = new Float32Array(N_MELS * n).fill(Math.log(1e-5));
    for (let b = 0; b < N_MELS; b++) m.set(mel.subarray(b * T + from, b * T + to), b * n);
    const sal = await run(m, n);
    for (let t = a; t < Math.min(T, a + PIECE); t++) {
      const f = decodeFrame(sal, (t - from) * BINS);
      midi[t] = f.midi;
      clear[t] = Number.isFinite(f.midi) ? Math.min(1, (f.conf / SURE_AT) * 0.6) : 0;
    }
    if (onProgress) onProgress(Math.min(1, (a + PIECE) / T), { from: a / T, midi: midi.slice(a, Math.min(T, a + PIECE)).filter((_, i) => i % 5 === 0), to: Math.min(1, (a + PIECE) / T) });
  }
  return { t0: 0, hop: HOP / SR, midi, clear };
}
