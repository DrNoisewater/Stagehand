// The written notes on recorded strings: in tune, a palm mute dies sooner, nothing broken.
import { playStrings } from '../src/renderer/js/realstring.js';

let bad = 0;
const ok = (c, msg) => { console.log(c ? 'ok  ' : 'FAIL', msg); if (!c) bad++; };
const R = 48000;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
// stand-ins for the recordings: plain tones, a little out of tune, and saying so
const tone = (midi, cents) => ({ midi, cents, data: Float32Array.from({ length: R * 3 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * hz(midi + cents / 100) * i) / R)) });
const set = { rate: R, notes: [tone(40, 9), tone(52, -14), tone(64, 4)] };
const pitch = (x, from, to) => {
  const at = [];
  for (let i = Math.round(from * R); i < to * R; i++) if (x[i - 1] < 0 && x[i] >= 0) at.push(i - 1 + x[i - 1] / (x[i - 1] - x[i]));
  return ((at.length - 1) * R) / (at.at(-1) - at[0]);
};
for (const m of [40, 42, 53, 63]) {
  const x = playStrings(set, [{ t: 0, dur: 1.2, midi: m }], 0, 1.5, R);
  const off = 1200 * Math.log2(pitch(x, 0.1, 1.1) / hz(m));
  ok(Math.abs(off) < 5, `note ${m} is in tune (${off.toFixed(2)} cents)`);
}
const b = playStrings(set, [{ t: 0, dur: 1.2, midi: 52, bend: 2 }], 0, 1.5, R);
ok(Math.abs(1200 * Math.log2(pitch(b, 0.6, 1.1) / hz(54))) < 5, 'a bend arrives');
const last = (x) => { let i = x.length - 1; while (i > 0 && Math.abs(x[i]) < 0.005) i--; return i / R; };
const open = playStrings(set, [{ t: 0, dur: 0.8, midi: 45 }], 0, 1.5, R);
const muted = playStrings(set, [{ t: 0, dur: 0.8, midi: 45, mute: true }], 0, 1.5, R);
ok(last(muted) < 0.15 && last(open) > 0.8, `a muted note is shorter (${last(muted).toFixed(2)} s against ${last(open).toFixed(2)} s)`);
const many = Array.from({ length: 200 }, (_, i) => ({ t: Math.floor(i / 4) * 1.2 - 0.3, dur: 1, midi: 40 + (i % 25), mute: i % 9 === 0, slideTo: i % 7 ? undefined : 50, legato: i % 5 === 0 }));
const t0 = performance.now();
const all = playStrings(set, many, 0, 60, R);
const ms = performance.now() - t0;
let peak = 0;
for (const v of all) peak = Math.max(peak, Math.abs(v));
ok(all.every(Number.isFinite) && peak > 0.1 && peak <= 0.951, `200 notes: no broken numbers, peak ${peak.toFixed(2)}, ${ms.toFixed(0)} ms`);
process.exit(bad ? 1 : 0);
