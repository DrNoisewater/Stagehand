/**
 * Which string was it? The same note can be played in several places on a
 * guitar and each rings a little differently. A small trained listener
 * (vendor/tabcnn) hears that difference: for each pick it says how unlikely
 * each string is, and tabfit.js weighs that against where your hand was.
 *
 * It's a hint, not a verdict: on guitars it never heard before it lifts the
 * right string from about half the notes to well over half.
 */
import { makeFft } from './guitarear.js';

export const SR = 22050; // what it listens at
const HOP = 512;
const N = 32768;
const BINS = 192;
const SIDE = 4; // frames of company either side
const FRETS = 21; // class 0: not played; then the open string to fret 19
const STANDARD = [40, 45, 50, 55, 59, 64];

/** cqt.bin → the filters: for each note bin where its filter starts, and its weights (all the real halves, then all the imaginary ones). */
export function readFilters(buf) {
  const u = new Uint32Array(buf, 0, buf.byteLength >> 2);
  const f = new Float32Array(buf, 0, buf.byteLength >> 2);
  if (u[0] !== BINS || u[1] !== N) throw new Error('Not the filters this was made for');
  let at = 6 + 3 * BINS;
  return Array.from({ length: BINS }, (_, i) => {
    const from = u[6 + BINS + i];
    const wide = u[6 + 2 * BINS + i] - from;
    const wr = f.subarray(at, at + wide);
    const wi = f.subarray(at + wide, at + wide * 2);
    at += wide * 2;
    return { from, wr, wi, scale: 1 / Math.sqrt(f[6 + i]) };
  });
}

/** The picture of the sound at two frames at once, 24 bins an octave: two magnitudes per bin. */
function picture(y, filters, fft, a, b, re, im) {
  const at = (i) => (i < 0 || i >= y.length ? 0 : y[i]);
  const sa = a * HOP - N / 2;
  const sb = b * HOP - N / 2;
  for (let i = 0; i < N; i++) {
    re[i] = at(sa + i);
    im[i] = at(sb + i);
  }
  fft(re, im);
  const A = new Float32Array(BINS);
  const B = new Float32Array(BINS);
  filters.forEach(({ from, wr, wi, scale }, i) => {
    let ar = 0;
    let ai = 0;
    let br = 0;
    let bi = 0;
    for (let j = 0, k = from; j < wr.length; j++, k++) {
      const m = (N - k) & (N - 1);
      const xr = (re[k] + re[m]) / 2;
      const xi = (im[k] - im[m]) / 2;
      const yr = (im[k] + im[m]) / 2;
      const yi = (re[m] - re[k]) / 2;
      ar += xr * wr[j] - xi * wi[j];
      ai += xr * wi[j] + xi * wr[j];
      br += yr * wr[j] - yi * wi[j];
      bi += yr * wi[j] + yi * wr[j];
    }
    A[i] = Math.hypot(ar, ai) * scale;
    B[i] = Math.hypot(br, bi) * scale;
  });
  return [A, B];
}

/**
 * Adds `where` to each event that will be on the chart (or could be): { midi: [per string, 0 the
 * likeliest and up] }. y: the recording at SR. Events keep everything else.
 */
export async function hearStrings(session, ort, filters, y, events) {
  const list = events.filter((e) => e.midi !== null && e.midi !== undefined);
  if (!list.length) return events;
  const last = Math.floor(y.length / HOP);
  const looks = (e) => {
    const f = Math.round((e.t * SR) / HOP);
    return [1, 3, 5].map((d) => Math.min(last, f + d));
  };
  const need = new Set();
  for (const e of list) for (const f of looks(e)) for (let k = -SIDE; k <= SIDE; k++) if (f + k >= 0 && f + k <= last) need.add(f + k);
  const frames = [...need].sort((a, b) => a - b);
  const pics = new Map();
  const fft = makeFft(N);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  let top = 1e-9;
  for (let i = 0; i < frames.length; i += 2) {
    const a = frames[i];
    const b = frames[i + 1] ?? a;
    const [A, B] = picture(y, filters, fft, a, b, re, im);
    pics.set(a, A);
    pics.set(b, B);
    for (const p of [A, B]) for (const v of p) if (v > top) top = v;
  }
  // loudness, from 80 dB under the loudest (0) up to it (1)
  for (const p of pics.values()) for (let i = 0; i < BINS; i++) p[i] = Math.max(0, 1 + Math.log10(Math.max(1e-9, p[i] / top)) / 4);
  const asks = [...new Set(list.flatMap(looks))];
  const said = new Map();
  for (let i = 0; i < asks.length; i += 128) {
    const part = asks.slice(i, i + 128);
    const x = new Float32Array(part.length * BINS * 9);
    part.forEach((f, n) => {
      for (let k = 0; k < 9; k++) {
        const p = pics.get(f + k - SIDE);
        if (p) for (let b = 0; b < BINS; b++) x[(n * BINS + b) * 9 + k] = p[b];
      }
    });
    const r = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [part.length, BINS, 9, 1]) });
    const out = r[session.outputNames[0]].data;
    part.forEach((f, n) => said.set(f, out.slice(n * 6 * FRETS, (n + 1) * 6 * FRETS)));
  }
  for (const e of list) {
    const L = looks(e).map((f) => said.get(f));
    e.where = {};
    for (const m of [...(e.chord ? e.chord.map((c) => c.midi) : [e.midi]), ...(e.quiet || []).map((q) => q.midi)]) {
      const v = STANDARD.map((o, s) => {
        const f = m - o;
        return f < 0 || f > FRETS - 2 ? null : L.reduce((sum, l) => sum + Math.max(-8, l[s * FRETS + f + 1]), 0) / L.length;
      });
      const best = Math.max(...v.filter((q) => q !== null), -8);
      e.where[m] = v.map((q) => (q === null ? 2 : Math.round((best - q) * 10) / 10));
    }
  }
  return events;
}
