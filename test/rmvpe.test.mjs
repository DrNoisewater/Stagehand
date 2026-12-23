// The singer reader add-on's own maths (the model itself is a download, not tested here).
import assert from 'node:assert/strict';
import { SR, resample, melBasis, logMel, decodeFrame, heard, trackWithModel } from '../src/renderer/js/rmvpe.js';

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

// every note the singer sings, from a line: a run on one word, vibrato, a slide, a note repeated on a new word
{
  const { singerLine } = await import('../src/renderer/js/vocal-melody.js');
  const hop = 0.01;
  const N = 400;
  const midi = new Float32Array(N).fill(NaN);
  const clear = new Float32Array(N);
  const put = (a, b, f) => { for (let i = a; i < b; i++) (midi[i] = f(i)), (clear[i] = 0.9); };
  put(0, 30, () => 60); // "oh" runs C D E (30 ms slide blips between)
  put(30, 33, () => 61);
  put(33, 60, () => 62);
  put(60, 63, () => 63);
  put(63, 100, () => 64);
  put(110, 200, (i) => 67 + 0.45 * Math.sin(i * 0.35)); // a held G with wide vibrato
  put(200, 300, () => 65); // F held across two syllables: struck twice
  const syl = [{ t: 0, d: 1 }, { t: 1.1, d: 0.9 }, { t: 2.0, d: 0.5 }, { t: 2.5, d: 0.5 }];
  const got = singerLine({ t0: 0, hop, midi, clear }, syl).map((n) => [n.midi, Math.round(n.t * 100)]);
  assert.deepEqual(got.map((x) => x[0]), [60, 62, 64, 67, 65, 65], JSON.stringify(got));
  assert.equal(got[5][1], 250, 'the second F on the second syllable');
}
console.log('singer line: ok');

// 4.65: in a vocals stem, the stretches where nobody sings are skipped, never the ones where somebody does
{
  const x = new Float32Array(SR * 40);
  for (let i = SR * 25; i < SR * 30; i++) x[i] = 0.4 * Math.sin((2 * Math.PI * 220 * i) / SR); // five seconds sung
  const on = heard(x);
  assert.equal(on[10 * 100], 0, 'the intro is skipped');
  assert.ok(on.slice(25 * 100, 30 * 100).every((v) => v === 1), 'all that is sung is read');
  assert.ok(heard(new Float32Array(SR * 5)).every((v) => v === 0), 'nothing sung: nothing to read');
  const frames = async (stem) => {
    let n = 0;
    await trackWithModel(x, async (mel, w) => ((n += w), new Float32Array(w * 360)), null, { stem });
    return n;
  };
  assert.ok((await frames(true)) < (await frames(false)) / 2, 'a mostly quiet stem takes less than half the reading');
}
console.log('quiet stretches: ok');
