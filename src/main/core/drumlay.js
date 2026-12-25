/**
 * Lays a drum chart someone made onto the recording you have, by the sound alone: nothing has to be split or read first.
 *
 *   await listen(pcm, rate) → what starts when in the low, middle and high of the sound (a second or two; it lets go of
 *                             the thread every few milliseconds, so nothing else waits)
 *   lay(notes, heard) → { notes: [{ t, p, v, c, o? }], good, speed, shift } or null: not this recording, or not accurate
 *                             (good: how much of it is really heard there, 0..1)
 *
 * 1. one speed and one shift for the whole song: kicks are looked for in the low, snares and toms in the middle, cymbals in
 *    the high. A groove fits a bar further on nearly as well, so the whole song counts, breaks and fills included;
 * 2. every few seconds the shift is measured again, because charts drift;
 * 3. it's only the same recording if nearly every stretch of it fits, and far better than the same notes a little to the
 *    side would;
 * 4. and it's only accurate if its kicks and snares are really heard where it says. Anything else is turned down.
 */
const RATE = 200; // looks per second
const N = 1024;
const BANDS = [[35, 130], [180, 1100], [5000, 12000]];
const BAND = { kick: 0, snare: 1, tom1: 1, tom2: 1, floor: 1, hat: 2, ride: 2, crash: 2 };
const WEIGHT = { kick: 1, snare: 1.3, tom1: 0.8, tom2: 0.8, floor: 0.8, hat: 0.5, ride: 0.5, crash: 1 };
const MOST = 30; // seconds a chart may start earlier or later than the recording
const WIN = 8;

const tables = new Map();
function table(n) {
  if (tables.has(n)) return tables.get(n);
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) (cos[i] = Math.cos((2 * Math.PI * i) / n)), (sin[i] = -Math.sin((2 * Math.PI * i) / n));
  const rev = new Uint32Array(n);
  const bits = Math.log2(n);
  for (let i = 0; i < n; i++) for (let b = 0; b < bits; b++) if (i & (1 << b)) rev[i] |= 1 << (bits - 1 - b);
  const t = { cos, sin, rev };
  tables.set(n, t);
  return t;
}
function fft(re, im) {
  const n = re.length;
  const { cos, sin, rev } = table(n);
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) {
      let x = re[i];
      (re[i] = re[j]), (re[j] = x);
      x = im[i];
      (im[i] = im[j]), (im[j] = x);
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2;
    const step = n / size;
    for (let i = 0; i < n; i += size) {
      for (let j = i, k = 0; j < i + half; j++, k += step) {
        const q = j + half;
        const a = re[q] * cos[k] - im[q] * sin[k];
        const b = re[q] * sin[k] + im[q] * cos[k];
        re[q] = re[j] - a;
        im[q] = im[j] - b;
        re[j] += a;
        im[j] += b;
      }
    }
  }
}

/** pcm: Int16, left and right taking turns. */
async function listen(pcm, rate) {
  const total = pcm.length >> 1;
  const frames = Math.floor((total / rate) * RATE);
  const out = BANDS.map(() => new Float32Array(frames));
  const win = new Float64Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const bins = BANDS.map(([a, b]) => [Math.max(1, Math.round((a * N) / rate)), Math.min(N / 2 - 1, Math.round((b * N) / rate))]);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const past = [0, 1, 2, 3].map(() => new Float64Array(N / 2));
  let since = Date.now();
  // (two looks in one go: one as the real half, one as the imaginary)
  for (let f = 0; f < frames; f += 2) {
    for (let k = 0; k < 2; k++) {
      const at = Math.round(((f + k) * rate) / RATE) - (N >> 1);
      const to = k ? im : re;
      for (let i = 0; i < N; i++) {
        const s = at + i;
        to[i] = s < 0 || s >= total ? 0 : ((pcm[2 * s] + pcm[2 * s + 1]) / 65536) * win[i];
      }
    }
    fft(re, im);
    for (let k = 0; k < 2 && f + k < frames; k++) {
      const now = past[(f + k) & 3];
      const old = past[(f + k + 2) & 3]; // 10 ms ago
      for (let b = 0; b < 3; b++) {
        let sum = 0;
        for (let i = bins[b][0]; i <= bins[b][1]; i++) {
          const ar = k ? im[i] + im[N - i] : re[i] + re[N - i];
          const ai = k ? re[N - i] - re[i] : im[i] - im[N - i];
          const m = Math.log1p(40 * Math.sqrt(ar * ar + ai * ai));
          now[i] = m;
          if (m > old[i]) sum += m - old[i];
        }
        out[b][f + k] = sum / (bins[b][1] - bins[b][0] + 1);
      }
    }
    if (!(f & 62) && Date.now() - since > 8) {
      await new Promise((go) => setImmediate(go));
      since = Date.now();
    }
  }
  return { bands: out.map(level), seconds: total / rate };
}

/** Against its own surroundings (a second either way): 0 is as usual there, 1 one step above, loud or quiet passage alike. */
function level(x) {
  const n = x.length;
  const R = RATE;
  const s1 = new Float64Array(n + 1);
  const s2 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) (s1[i + 1] = s1[i] + x[i]), (s2[i + 1] = s2[i] + x[i] * x[i]);
  const all = Math.sqrt(s2[n] / Math.max(1, n)) || 1;
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - R);
    const b = Math.min(n, i + R + 1);
    const m = (s1[b] - s1[a]) / (b - a);
    const sd = Math.sqrt(Math.max(0, (s2[b] - s2[a]) / (b - a) - m * m));
    y[i] = Math.max(-1, Math.min(4, (x[i] - m) / (sd + 0.1 * all)));
  }
  return y;
}

/** The notes in each band as one train of weights, in the chart's own time. */
function events(notes) {
  const ev = notes.filter((n) => n.p in BAND && Number.isFinite(n.t)).map((n) => ({ t: n.t, b: BAND[n.p], w: WEIGHT[n.p] * (n.g ? 0.2 : 1) }));
  return ev.sort((x, y) => x.t - y.t);
}

/** The speed and shift the whole song fits best: recording = a × chart + b. */
function line(ev, heard) {
  const SEG = 20;
  const first = ev[0].t;
  const segs = Math.ceil((ev[ev.length - 1].t - first + 0.01) / SEG);
  const lags = 2 * MOST * RATE + 1;
  let size = 1024;
  while (size < SEG * RATE + lags + 64) size *= 2;
  const score = [];
  for (let s = 0; s < segs; s++) {
    const t0 = first + s * SEG;
    const acc = new Float64Array(lags);
    const mine = ev.filter((e) => e.t >= t0 && e.t < t0 + SEG);
    if (!mine.length) {
      score.push(null);
      continue;
    }
    for (let b = 0; b < 3; b++) {
      const re = new Float64Array(size);
      const im = new Float64Array(size);
      // the notes, a little wide (a drifting chart is still found) …
      for (const e of mine) {
        if (e.b !== b) continue;
        const i = Math.round((e.t - t0) * RATE);
        for (let d = -2; d <= 2; d++) re[(i + d + size) % size] += e.w * (1 - Math.abs(d) / 3);
      }
      // … against the sound round about there
      const from = Math.round((t0 - MOST) * RATE);
      for (let i = 0; i < SEG * RATE + lags; i++) im[i] = heard.bands[b][from + i] || 0;
      fft(re, im);
      const xr = new Float64Array(size);
      const xi = new Float64Array(size);
      for (let k = 0; k < size; k++) {
        const j = (size - k) % size;
        const ar = (re[k] + re[j]) / 2;
        const ai = (im[k] - im[j]) / 2;
        const br = (im[k] + im[j]) / 2;
        const bi = (re[j] - re[k]) / 2;
        // conj(A) × B, then back (forward again, read the other way round)
        xr[k] = ar * br + ai * bi;
        xi[k] = ar * bi - ai * br;
      }
      fft(xr, xi);
      for (let i = 0; i < lags; i++) acc[i] += xr[(size - i) % size] / size;
    }
    score.push(acc);
  }
  let best = { v: -1e9, a: 1, b: 0 };
  for (let k = -48; k <= 48; k++) {
    const a = 1 + k * 0.00025;
    const sum = new Float64Array(lags);
    score.forEach((acc, s) => {
      if (!acc) return;
      const off = Math.round((a - 1) * (first + (s + 0.5) * SEG) * RATE);
      for (let i = Math.max(0, -off); i < lags && i + off < lags; i++) sum[i] += acc[i + off];
    });
    for (let i = 1; i < lags - 1; i++) {
      const v = sum[i] + 0.5 * (sum[i - 1] + sum[i + 1]);
      if (v > best.v) best = { v, a, b: i / RATE - MOST };
    }
  }
  return best;
}

/** How well notes i up to j fit when moved by d seconds: 0 is chance, 1 is one step above. */
function fitAt(ev, T, i, j, d, heard) {
  let s = 0;
  let w = 0;
  for (let k = i; k < j; k++) {
    const x = heard.bands[ev[k].b];
    const q = Math.round((T[k] + d) * RATE);
    if (q < 1 || q >= x.length - 1) continue;
    s += ev[k].w * Math.max(x[q], 0.8 * x[q - 1], 0.8 * x[q + 1]);
    w += ev[k].w;
  }
  return w ? s / w : 0;
}
function lower(a, v) {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m] < v) lo = m + 1;
    else hi = m;
  }
  return lo;
}

function lay(chart, heard) {
  const src = chart.filter((n) => n.p in BAND && Number.isFinite(n.t)).sort((x, y) => x.t - y.t);
  const ev = events(src);
  if (ev.length < 40) return null;
  const { a, b } = line(ev, heard);
  const T = Float64Array.from(ev, (e) => a * e.t + b);
  const REACH = 0.12;
  const knots = [];
  const parts = [];
  for (let t = T[0]; t <= T[T.length - 1]; t += WIN) {
    const i = lower(T, t - WIN / 2);
    const j = lower(T, t + WIN * 1.5);
    if (j - i < 12) continue;
    const row = [];
    for (let d = -REACH; d <= REACH + 1e-9; d += 1 / RATE) row.push(fitAt(ev, T, i, j, d, heard));
    let at = 0;
    for (let k = 1; k < row.length; k++) if (row[k] > row[at]) at = k;
    const l = row[at - 1] ?? row[at];
    const r = row[at + 1] ?? row[at];
    const c = l + r - 2 * row[at];
    knots.push([t + WIN / 2, -REACH + (at + (c < 0 ? (0.5 * (l - r)) / c : 0)) / RATE]);
    // beside it: the same notes 60 to 120 ms off to either side
    const side = row.filter((_, k) => Math.abs(k - at) >= 12);
    const mean = side.reduce((s, x) => s + x, 0) / Math.max(1, side.length);
    parts.push({ n: j - i, gain: row[at] - mean });
  }
  if (!parts.length) return null;
  // the right chart: 1.3 to 1.8, with hardly a stretch under 1. A wrong song: 0.4 at the very most (4 charts, 7 songs)
  const all = parts.reduce((n, p) => n + p.n, 0);
  let half = 0;
  const good = [...parts].sort((x, y) => x.gain - y.gain).find((p) => (half += p.n) >= all / 2).gain;
  const weak = parts.reduce((n, p) => n + (p.gain < 0.4 ? p.n : 0), 0) / all;
  if (good < 0.8 || weak > 0.08) return null;
  const mid = knots.map((k, i) => [k[0], [knots[Math.max(0, i - 1)][1], k[1], knots[Math.min(knots.length - 1, i + 1)][1]].sort((x, y) => x - y)[1]]);
  const when = mid.map((k) => k[0]);
  const shift = (t) => {
    const i = lower(when, t);
    if (i <= 0) return mid[0][1];
    if (i >= mid.length) return mid[mid.length - 1][1];
    const [t0, d0] = mid[i - 1];
    const [t1, d1] = mid[i];
    return d0 + ((t - t0) / (t1 - t0)) * (d1 - d0);
  };
  // is it accurate? Its kicks and snares, one by one: how many are really heard there, beyond what luck would give (kick
  // and snare each by itself: a groove at the same speed shares its hi-hats). Good charts: 0.87 to 0.97. With 15 of 100
  // notes in the wrong place about 0.8, with 30 about 0.67
  let sure = 0;
  let many = 0;
  for (const b of [0, 1]) {
    const x = heard.bands[b];
    const near = (q) => {
      for (let d = -5; d <= 5; d++) if (x[q + d] > 1) return true;
      return false;
    };
    let n = 0;
    let k = 0;
    ev.forEach((e, i) => e.b === b && e.w > 0.3 && (n++, (k += near(Math.round((T[i] + shift(T[i])) * RATE)))));
    if (n < 16) continue;
    let luck = 0;
    for (let q = 0; q < x.length; q += 3) luck += near(q);
    luck = Math.min(0.9, (luck * 3) / x.length);
    sure += (n * (k / n - luck)) / (1 - luck);
    many += n;
  }
  sure = many ? sure / many : 0;
  if (sure < 0.72) return null;

  // the recording's own timing: a little towards what's heard there; notes the chart has together stay together
  const notes = [];
  for (let i = 0; i < ev.length; ) {
    let j = i + 1;
    while (j < ev.length && src[j].t - src[i].t < 0.012) j++;
    const by = shift(T[i]);
    let best = { v: -9, d: 0 };
    for (let k = -5; k <= 5; k++) {
      const d = k / RATE;
      const v = fitAt(ev, T, i, j, by + d, heard) - Math.abs(k) * 0.08;
      if (v > best.v) best = { v, d };
    }
    const t = T[i] + by + (best.v > 0.8 ? best.d * 0.5 : 0);
    if (t >= 0 && t < heard.seconds) {
      for (const n of src.slice(i, j)) notes.push({ t: Math.round((t + a * (n.t - src[i].t)) * 10000) / 10000, p: n.p, v: n.g ? 0.28 : n.a ? 0.95 : 0.72, c: 1, ...(n.o ? { o: 1 } : {}) });
    }
    i = j;
  }
  return { notes, good: Math.round(sure * 100) / 100, speed: a, shift: b };
}

module.exports = { listen, lay };
