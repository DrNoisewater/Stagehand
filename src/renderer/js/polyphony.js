/**
 * Several notes at once (chords and double stops) from the dry recording.
 *
 * Finds the strongest note whose overtones line up, takes its share of the
 * spectrum away, and looks again, until what's left is too weak to be a
 * note. Each note's share is estimated from its neighbouring overtones (a
 * string's overtones fall off smoothly), so an octave on top of a note (E2
 * with E3, every open E chord) is still found: E3's energy shows as a bump
 * on E2's even overtones that E2's own smooth fall-off can't explain.
 *
 * Works on the clean signal from the cable, before the amp, so distortion
 * never adds false notes.
 */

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
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

/** Magnitude spectrum of x[a..a+len), Hann window, zero-padded to `size`. */
export function spectrum(x, a, len, size = 32768) {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  len = Math.min(len, x.length - a, size);
  for (let i = 0; i < len; i++) re[i] = x[a + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / len));
  fft(re, im);
  const mag = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i++) mag[i] = Math.hypot(re[i], im[i]);
  return mag;
}

const hzOf = (m) => 440 * 2 ** ((m - 69) / 12);

/** The strongest bin within ±cents of hz: { bin, amp }. */
function peakNear(mag, binHz, hz, cents) {
  const lo = Math.max(1, Math.floor((hz * 2 ** (-cents / 1200)) / binHz));
  const hi = Math.min(mag.length - 2, Math.ceil((hz * 2 ** (cents / 1200)) / binHz));
  let bin = -1;
  let amp = 0;
  for (let k = lo; k <= hi; k++) {
    if (mag[k] > amp) {
      amp = mag[k];
      bin = k;
    }
  }
  return { bin, amp };
}

/**
 * The notes sounding in x[a..a+len): [{ midi, cents, strength }], strongest first.
 * o: { lo, hi (MIDI range), max (most notes), floor (relative stop level) }
 */
export function pitchesIn(x, sr, a, len, o = {}) {
  const lo = o.lo ?? 28;
  const hi = o.hi ?? 88;
  const maxN = o.max ?? 6;
  const size = 32768;
  const mag = spectrum(x, a, len, size);
  const binHz = sr / size;
  // How wide one bin of the real (unpadded) window is, in Hz: overtones closer than this blur together.
  const res = sr / Math.min(len, size);
  const H = 12;
  const maxHz = 5000;
  // Each candidate's overtone amplitudes (on the current, partly-removed spectrum).
  const partials = (m, spec) => {
    const f0 = hzOf(m);
    const out = [];
    for (let h = 1; h <= H && h * f0 < maxHz; h++) {
      // Real strings run a touch sharp up high; allow more room there.
      const cents = Math.max(25, Math.min(60, (res / (h * f0)) * 1200 * 0.6)) + h * 1.5;
      out.push(peakNear(spec, binHz, h * f0 * (1 + 0.0002 * h * h), cents));
    }
    return out;
  };
  const salience = (ps) => {
    // Weighted sum of the smoothed overtones: a real note has a full, smooth series.
    let s = 0;
    for (let i = 0; i < ps.length; i++) {
      const prev = i > 0 ? ps[i - 1].amp : ps[i].amp;
      const next = i + 1 < ps.length ? ps[i + 1].amp : ps[i].amp;
      const smooth = Math.min(ps[i].amp, (prev + ps[i].amp + next) / 3);
      s += smooth / (i + 1) ** 0.5;
    }
    return s;
  };
  const spec = Float64Array.from(mag);
  const found = [];
  // A note sitting exactly on an overtone of one already found (an octave, an octave and
  // a fifth, two octaves…) shares all its overtones with it. It's only real if those
  // shared overtones stand out from the found note's own smooth series: louder than
  // the found note's neighbouring overtones on both sides would allow.
  const amp = (hz) => peakNear(mag, binHz, hz, 30).amp;
  const ownEvidence = (m) => {
    const f = hzOf(m);
    for (const F of found) {
      const k = f / hzOf(F.midi);
      const kr = Math.round(k);
      if (kr < 2 || Math.abs(1200 * Math.log2(k / kr)) > 30) continue;
      const f0 = hzOf(F.midi);
      let stand = 0;
      let tried = 0;
      for (let j = 1; j <= 3; j++) {
        const h = kr * j;
        if ((h + 1) * f0 > 5000) break;
        tried++;
        const nb = Math.max(amp((h - 1) * f0), amp((h + 1) * f0));
        if (amp(h * f0) > nb * 1.5) stand++;
      }
      if (!tried || stand < Math.min(2, tried)) return false;
    }
    return true;
  };
  let first = 0;
  for (let round = 0; round < maxN; round++) {
    let best = null;
    for (let m = lo; m <= hi; m++) {
      if (found.some((f) => f.midi === m)) continue;
      const ps = partials(m, spec);
      if (ps.length < 2) continue;
      // A real note has its fundamental or its first overtones: not just every second one
      // (that's a note an octave up, seen from below).
      const top = Math.max(...ps.map((p) => p.amp));
      const odd = ps.filter((_, i) => i % 2 === 0).slice(0, 3).reduce((s, p) => s + p.amp, 0);
      const even = ps.filter((_, i) => i % 2 === 1).slice(0, 3).reduce((s, p) => s + p.amp, 0);
      if (odd < even * 0.35 || ps[0].amp + (ps[1] ? ps[1].amp : 0) < top * 0.2) continue;
      if (!ownEvidence(m)) continue;
      const s = salience(ps);
      if (!best || s > best.s) best = { m, s, ps };
    }
    if (!best) break;
    if (!first) first = best.s;
    if (best.s < first * (o.floor ?? 0.16)) break;
    // Tuning: from the strongest few overtones.
    let dev = 0;
    let wsum = 0;
    best.ps.slice(0, 6).forEach((p, i) => {
      if (p.bin < 0 || !p.amp) return;
      const hz = (p.bin * binHz) / (i + 1);
      dev += 1200 * Math.log2(hz / hzOf(best.m)) * p.amp;
      wsum += p.amp;
    });
    found.push({ midi: best.m, cents: Math.round(wsum ? dev / wsum : 0), strength: best.s });
    // Take its share away: each overtone's smooth estimate, over the peak's width.
    const ps = best.ps;
    ps.forEach((p, i) => {
      if (p.bin < 0) return;
      const prev = i > 0 ? ps[i - 1].amp : p.amp;
      const next = i + 1 < ps.length ? ps[i + 1].amp : p.amp;
      const share = Math.min(p.amp, Math.max(prev, next) * 1.05, (prev + p.amp + next) / 3 + 0.25 * p.amp);
      const width = Math.ceil((res * 1.6) / binHz);
      for (let k = Math.max(0, p.bin - width); k <= Math.min(spec.length - 1, p.bin + width); k++) {
        const fall = 1 - Math.abs(k - p.bin) / (width + 1);
        spec[k] = Math.max(0, spec[k] - share * fall);
      }
    });
  }
  return found;
}

/**
 * Which of `notes` were struck at this attack, not just still ringing from
 * before: their overtones got clearly louder across the attack.
 */
export function struckNow(x, sr, onset, notes, { before = 0.06, after = 0.06 } = {}) {
  const n = Math.round(before * sr);
  const m = Math.round(after * sr);
  const a0 = Math.max(0, onset - n);
  if (onset - a0 < n * 0.5) return notes.map(() => true);
  const pre = spectrum(x, a0, onset - a0, 16384);
  const post = spectrum(x, onset + Math.round(0.01 * sr), m, 16384);
  const binHz = sr / 16384;
  return notes.map((nt) => {
    let p = 0;
    let q = 0;
    for (let h = 1; h <= 6; h++) {
      const f = hzOf(nt.midi) * h;
      if (f > 5000) break;
      p += peakNear(pre, binHz, f, 40).amp;
      q += peakNear(post, binHz, f, 40).amp;
    }
    return q > p * 1.6; // ~4 dB louder: picked again
  });
}

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const SHAPES = [
  ['', [0, 4, 7]],
  ['m', [0, 3, 7]],
  ['5', [0, 7]],
  ['7', [0, 4, 7, 10]],
  ['maj7', [0, 4, 7, 11]],
  ['m7', [0, 3, 7, 10]],
  ['sus2', [0, 2, 7]],
  ['sus4', [0, 5, 7]],
  ['dim', [0, 3, 6]],
  ['aug', [0, 4, 8]],
  ['add9', [0, 2, 4, 7]],
  ['6', [0, 4, 7, 9]],
  ['m6', [0, 3, 7, 9]],
];

/** A chord's name from its notes (lowest is the bass), or '' when it isn't a common shape. */
export function chordName(midis) {
  if (midis.length < 2) return '';
  const s = [...midis].sort((a, b) => a - b);
  const pcs = [...new Set(s.map((m) => m % 12))];
  const bass = s[0] % 12;
  for (const root of [bass, ...pcs.filter((p) => p !== bass)]) {
    const rel = new Set(pcs.map((p) => (p - root + 12) % 12));
    for (const [q, iv] of SHAPES) {
      if (iv.length === rel.size && iv.every((v) => rel.has(v))) return NAMES[root] + q + (root === bass ? '' : `/${NAMES[bass]}`);
    }
  }
  return '';
}
