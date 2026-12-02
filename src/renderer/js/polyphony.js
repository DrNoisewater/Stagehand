/**
 * Several notes at once (chords and double stops), from the clean signal off
 * the cable: its spectrum, which notes were really struck at an attack (not
 * just still ringing), and a chord's name. Finding the notes themselves is
 * Basic Pitch's job now (basicpitch.js).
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
