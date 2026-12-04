// The singer reader add-on's own maths (the model itself is a download, not tested here).
import assert from 'node:assert/strict';
import { SR, resample, melBasis, logMel, decodeFrame } from '../src/renderer/js/rmvpe.js';

const nb = 513;
const W = melBasis();
assert.equal(W.length, 128 * nb);
// every filter is a single bump, and higher filters sit higher up
let lastPeak = -1;
for (let m = 0; m < 128; m++) {
  let peak = 0;
  for (let b = 1; b < nb; b++) if (W[m * nb + b] > W[m * nb + peak]) peak = b;
  assert.ok(peak >= lastPeak, `filter ${m} in order`);
  lastPeak = peak;
}

// a 440 Hz tone at 44.1 kHz, brought to 16 kHz, keeps its pitch
const sr = 44100;
const n = sr * 2;
const tone = Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / sr) * 0.5);
const x = resample((s, out) => out.set(tone.subarray(s, s + out.length)), sr, n);
assert.equal(x.length, SR * 2);
let zc = 0;
for (let i = 1 + SR / 2; i < SR * 1.5; i++) if (x[i - 1] < 0 && x[i] >= 0) zc++;
assert.ok(Math.abs(zc - 440) <= 2, `440 Hz kept (${zc})`);

// its brightest mel band is the one around 440 Hz
const { mel, T } = logMel(x);
assert.equal(T, 1 + Math.floor(x.length / 160));
const t = T >> 1;
let best = 0;
for (let m = 0; m < 128; m++) if (mel[m * T + t] > mel[best * T + t]) best = m;
let peak = 0;
for (let b = 1; b < nb; b++) if (W[best * nb + b] > W[best * nb + peak]) peak = b;
assert.ok(Math.abs((peak * SR) / 1024 - 440) < 40, `band at ${(peak * SR) / 1024} Hz`);

// the model's answer: a peak on a pitch bin reads as that note; nothing sure reads as no voice
const sal = new Float32Array(360);
const bin = Math.round((5700 - 1997.38) / 20); // 5700 cents above 10 Hz ≈ A3 (220 Hz)
sal[bin] = 0.9;
sal[bin - 1] = sal[bin + 1] = 0.3;
const f = decodeFrame(sal);
assert.ok(Math.abs(f.midi - (69 + 12 * Math.log2((10 * 2 ** ((bin * 20 + 1997.38) / 1200)) / 440))) < 0.01);
assert.ok(Number.isNaN(decodeFrame(new Float32Array(360).fill(0.01)).midi));
console.log('rmvpe: ok');
