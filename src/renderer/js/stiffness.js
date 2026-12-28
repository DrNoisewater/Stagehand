/**
 * Which string a note was played on, from the string's stiffness.
 *
 * A real string isn't perfectly bendy, so its overtones sit a little sharp of
 * exact multiples, and the thicker (or shorter) the string, the sharper they
 * run: overtone k sits at k·f·√(1 + B·k²). The same D is about three times
 * stiffer on the A string's 5th fret than on the open D string, so B tells
 * them apart where the pitch can't. Only for one note at a time. Pure.
 */
import { makeFft } from './guitarear.js';

const SIZE = 16384;
const RATE = 24000; // overtones up to 11 kHz are plenty
const STEPS = 84;
export const LOW = 6e-6;
export const STEP = 1.085; // from 0.000006 to 0.005
export const bAt = (i) => LOW * STEP ** i;
export const stepOf = (b) => Math.log(b / LOW) / Math.log(STEP);

let fft = null;
let re = null;
let im = null;

/** One look at a note: how well its overtones fit each stiffness, added to `curve`. */
function look(x, sr, i0, len, midi, curve) {
  if (!fft) {
    fft = makeFft(SIZE);
    re = new Float64Array(SIZE);
    im = new Float64Array(SIZE);
  }
  const by = Math.max(1, Math.round(sr / RATE));
  const rate = sr / by;
  const n = Math.min(SIZE, Math.floor(len / by));
  re.fill(0);
  im.fill(0);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let j = 0; j < by; j++) v += x[i0 + i * by + j];
    re[i] = (v / by) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n));
  }
  fft(re, im);
  const half = SIZE / 2;
  const hz = rate / SIZE;
  const guess = 440 * 2 ** ((midi - 69) / 12);
  const last = Math.min(half - 2, Math.floor((rate * 0.44) / hz));
  const mag = new Float64Array(last + 2);
  let top = 0;
  for (let i = 0; i <= last; i++) top = Math.max(top, (mag[i] = Math.hypot(re[i], im[i])));
  if (!top) return false;
  // how far each frequency stands out from what's around it; the noise's own little peaks count for nothing
  const w = Math.max(4, Math.round((guess * 0.5) / hz));
  const out = new Float32Array(last + 2);
  const near = [];
  for (let c = w; c <= last; c += w >> 1) {
    near.length = 0;
    for (let i = c - w; i < Math.min(last, c + w); i += 2) near.push(mag[i]);
    near.sort((p, q) => p - q);
    const floor = Math.log(near[near.length >> 1] + top * 1e-4);
    for (let i = c - (w >> 2); i <= Math.min(last, c + (w >> 2) + 1); i++) out[i] = Math.max(0, Math.min(6, Math.log(mag[i] + 1e-12) - floor - 1.8));
  }
  // The stiffness whose overtones all land on peaks. (The pickup also makes exact multiples of its own: those
  // fit no real string's stiffness, so nothing below LOW is asked about.)
  const wide = Math.max(1, Math.round((0.25 * rate) / n / hz));
  const best = new Float64Array(STEPS);
  for (let u = -33; u <= 33; u += 3) {
    const f0 = guess * 2 ** (u / 1200);
    for (let q = 0; q < STEPS; q++) {
      const b = bAt(q);
      let sum = 0;
      for (let k = 1; k <= 24; k++) {
        const at = Math.round((k * f0 * Math.sqrt(1 + b * k * k)) / hz);
        if (at > last - wide) break;
        let v = 0;
        for (let i = at - wide; i <= at + wide; i++) if (out[i] > v) v = out[i];
        sum += v;
      }
      if (sum > best[q]) best[q] = sum;
    }
  }
  for (let q = 0; q < STEPS; q++) curve[q] += best[q];
  return true;
}

/**
 * x: the clean signal; t: when the note was picked (s); to: when it stops or another is picked.
 * Returns the curve of how well each stiffness (bAt(i)) fits, or null when there's too little to go on.
 */
export function stiffCurve(x, sr, t, to, midi) {
  const at = (s) => Math.round(s * sr);
  const end = Math.min(to, x.length / sr);
  if (end - t < 0.075) return null;
  const curve = new Float64Array(STEPS);
  // early, while the high overtones still ring (they go first on a wound string)
  return look(x, sr, at(t + 0.005), at(Math.min(0.1, end - t - 0.01)), midi, curve) ? curve : null;
}
