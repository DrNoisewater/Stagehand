// Chords from a dry recording: the detector's picks + the chord listener (Basic Pitch).
// Two takes of synthetic strummed chords, single notes and a note left ringing. Set A was
// used to set the rules; set B (other chords, strum speeds, upstrokes) wasn't: it's the check.
// node test/chord-transcribe.test.mjs   (a few seconds)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as ort from '../src/renderer/vendor/onnxruntime/ort.wasm.min.mjs';
import { notesFrom } from '../src/renderer/js/basicpitch.js';
import { transcribe } from '../src/renderer/js/transcribe.js';
import { mergeChords } from '../src/renderer/js/chordmerge.js';
import { buildTab, openStrings } from '../src/renderer/js/tabfit.js';
import { addString, seeded } from './helpers/strings.mjs';
import { unsqueeze } from '../src/renderer/js/ortwasm.js';

const vendor = new URL('../src/renderer/vendor/', import.meta.url);
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = pathToFileURL(fileURLToPath(new URL('onnxruntime/', vendor))).href + '/';
ort.env.wasm.wasmBinary = await unsqueeze(fs.readFileSync(new URL('onnxruntime/ort-wasm-simd-threaded.wasm.gz', vendor)));
const session = await ort.InferenceSession.create(fs.readFileSync(new URL('basic-pitch/nmp.onnx', vendor)));
const SR = 48000;

async function run(seed, chords, strums, singles) {
  const rnd = seeded(seed);
  const plan = [];
  let t = 0.4;
  for (const [name, up, gap, dur] of strums) {
    const ns = up ? [...chords[name]].reverse() : chords[name];
    ns.forEach((m, i) => addString(X, { t: t + i * gap, midi: m, dur: dur || 0.85, amp: 0.12 * (0.75 + 0.25 * Math.abs(rnd())), rnd }));
    plan.push({ name, t, want: chords[name] });
    t += 1;
  }
  for (const m of singles) {
    addString(X, { t, midi: m, dur: 0.2, amp: 0.1, rnd });
    plan.push({ name: `note ${m}`, t, want: [m] });
    t += 0.25;
  }
  addString(X, { t, midi: 52, dur: 1.2, amp: 0.1, rnd }); // left ringing…
  plan.push({ name: 'note 52', t, want: [52] });
  t += 0.4;
  addString(X, { t, midi: 59, dur: 0.6, amp: 0.1, rnd }); // …under this one
  plan.push({ name: 'note 59 over 52', t, want: [59] });
  const x = X.subarray(0, Math.ceil((t + 1.5) * SR));
  for (let i = 0; i < x.length; i++) x[i] += rnd() * 0.0004;
  const mono = transcribe(x, SR, { instrument: 'guitar' });
  const bp = await notesFrom(session, ort, x, SR);
  const open = openStrings('guitar');
  const merged = mergeChords(x, SR, mono, bp, { lowest: open[0], highest: open[5] + 24 });
  const evs = merged.events.filter((e) => e.keep);
  let missed = 0, extra = 0, worst = 0, maybeMissed = 0;
  for (const p of plan) {
    const e = evs.find((q) => Math.abs(q.t - p.t) < 0.03);
    assert.ok(e, `${p.name}: found`);
    worst = Math.max(worst, Math.abs(e.t - p.t) * 1000);
    if (process.env.DEBUG && Math.abs(e.t - p.t) > 0.003) console.log(`  ${p.name}: ${Math.round((e.t - p.t) * 1000)} ms`);
    const got = e.chord ? e.chord.map((c) => c.midi) : [e.midi];
    const m = p.want.filter((w) => !got.includes(w));
    missed += m.length;
    maybeMissed += m.filter((w) => (e.maybe || []).some((q) => q.midi === w)).length;
    extra += got.filter((g) => !p.want.includes(g)).length;
  }
  const stray = evs.filter((e) => !plan.some((p) => Math.abs(e.t - p.t) < 0.03)).length;
  const total = plan.reduce((n, p) => n + p.want.length, 0);
  const tab = buildTab({ kind: 'guitar', physical: [0, 0, 0, 0, 0, 0], drop: 0, events: merged.events, length: t + 1 });
  X.fill(0);
  return { total, missed, maybeMissed, extra, stray, worst, chords: tab.chordEvents.length, names: tab.chords.map((c) => c.name) };
}
const X = new Float32Array(SR * 20);

const A = await run(11,
  { E: [40, 47, 52, 56, 59, 64], A5: [45, 52, 57], C: [48, 52, 55, 60, 64], G: [43, 47, 50, 55, 59, 67], Am: [45, 52, 57, 60, 64], D: [50, 57, 62, 66], Em7: [40, 47, 50, 55, 59, 62], B7: [47, 51, 57, 59, 66], F: [41, 48, 53, 57, 60, 65] },
  [['E', false, 0.011], ['A5', false, 0.006, 0.4], ['C', false, 0.011], ['G', true, 0.011], ['Am', false, 0.011], ['D', false, 0.011], ['Em7', false, 0.011], ['B7', false, 0.011], ['F', false, 0.011]],
  [64, 67, 69, 71]);
const B = await run(77,
  { Dm: [50, 57, 62, 65], A: [45, 52, 57, 61, 64], E7: [40, 47, 50, 56, 59, 64], Cadd9: [48, 52, 55, 62, 64], D5: [50, 57, 62], Bm: [47, 54, 59, 62, 66], A7: [45, 52, 55, 61, 64], Gsus: [43, 50, 55, 60, 67], E: [40, 47, 52, 56, 59, 64] },
  [['Dm', false, 0.008], ['A', true, 0.015], ['E7', false, 0.02], ['Cadd9', false, 0.006], ['D5', true, 0.004, 0.5], ['Bm', false, 0.01], ['A7', true, 0.009], ['Gsus', false, 0.013], ['E', true, 0.007]],
  [57, 60, 62, 64, 62, 60]);
for (const [k, r] of [['A (rules set on it)', A], ['B (check)', B]]) {
  console.log(`set ${k}: ${r.total - r.missed}/${r.total} notes, ${r.missed} left out (${r.maybeMissed} offered as "maybe"), ${r.extra} extra, ${r.stray} stray, worst timing ${r.worst.toFixed(1)} ms; chords ${r.names.join(' ')}`);
}
assert.equal(B.extra, 0, 'set B: nothing invented');
assert.equal(B.stray, 0, 'set B: no picks that weren’t played');
assert.ok(B.worst <= 15, 'set B: timing within 15 ms (a quiet pick under a louder ringing note is the hardest; the test strings have no pick click)');
assert.ok(B.missed <= 9, 'set B: at most 9 notes left out');
assert.ok(A.extra <= 1 && A.stray <= 1, 'set A: at most one extra note and one stray');
console.log('chord transcription: all passed');
