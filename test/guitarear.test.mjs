// The guitar ear: putting the listeners together, the grid, the tempo. node test/guitarear.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mergeEar, peaksOf, strums, moveKind, powerFrames, earNotes, SHOW } from '../src/renderer/js/guitarear.js';
import { stretches } from '../src/renderer/js/listening.js';
import { findBeat, snapTime, tighten, gridLines, steadyBeats } from '../src/renderer/js/editgrid.js';
import { listenAt, edit, flatten, copyOf, placesFor, soundsOf } from '../src/renderer/js/editmodel.js';
import { buildTab, fitShapes } from '../src/renderer/js/tabfit.js';
import { unsqueeze } from '../src/renderer/js/ortwasm.js';

const V = new URL('../src/renderer/vendor/', import.meta.url);
const o = { kind: 'guitar', tuning: [0, 0, 0, 0, 0, 0] };
const n = (t, midi, c = 0.95) => ({ t, midi, c });

// a strum is one pick; the same note twice, or a gap, starts another
assert.deepEqual(strums([n(1, 40), n(1.01, 47), n(1.02, 52), n(1.03, 40), n(1.2, 47)]).map((g) => g.length), [3, 1, 1]);
// one frame's peak, a third of a frame late
{
  const on = new Float32Array(20 * 88);
  [0.2, 0.8, 0.5].forEach((v, i) => (on[(9 + i) * 88 + 19] = v));
  const p = peaksOf(on, 20);
  assert.equal(p.length, 1);
  assert.equal(p[0].midi, 40);
  assert.ok(Math.abs(p[0].t - 0.114) < 0.005, String(p[0].t));
}
// merging: the detector's exact pick and its bend are kept, faint notes wait on the side
{
  const mono = { gateDb: -60, events: [{ t: 1.004, dur: 0.5, midi: 45, cents: 3, peakDb: -10, attack: 'pick', keep: true }] };
  const r = mergeEar(mono, null, [n(1, 45), n(1.01, 52, 0.1), n(2, 40), n(2.01, 47, 0.5), n(3, 60, 0.12)], { lowest: 40, highest: 88 });
  const on = r.events.filter((e) => e.keep);
  assert.equal(on.length, 2);
  assert.equal(on[0].t, 1.004);
  assert.deepEqual(on[0].quiet.map((q) => q.midi), [52]);
  assert.deepEqual(on[1].chord.map((c) => c.midi), [40, 47]);
  assert.ok(on[1].unsure && !on[0].unsure, 'the faint one is marked to check');
  assert.equal(r.events.filter((e) => e.soft).length, 1);

  // more notes, fewer notes
  const more = listenAt(r.events, 0.05);
  assert.equal(flatten(more, o).length, 5, 'every whisper');
  assert.ok(more[0].chord && more[0].unsure);
  const few = listenAt(more, 0.7);
  assert.equal(flatten(few, o).length, 2, 'only the clear ones');
  assert.deepEqual(listenAt(few, SHOW).filter((e) => e.keep).length, 2);
  // one you took out stays out; one you changed stays changed
  const heard = r.events.map((e) => ({ ...e, rt: e.t }));
  const gone = edit(heard, { kind: 'delete', ev: 0, s: flatten(heard, o)[0].s }, o).events;
  assert.equal(listenAt(gone, 0.05).filter((e) => e.keep !== false && Math.abs(e.t - 1) < 0.02).length, 0);
}
assert.deepEqual(moveKind([0, 0.1, 0.4, 0.9, 1, 1, 1, 1].map((d, i) => [i * 0.02, d])), { bend: 1 });
assert.deepEqual(moveKind(Array.from({ length: 40 }, (_, i) => [i * 0.02, 0.4 * Math.sin(i * 0.02 * 2 * Math.PI * 5.5)])), { vibrato: true });
assert.deepEqual(stretches(30, 4).length, 4);
assert.deepEqual(stretches(5, 4), [{ from: 0, to: Infinity }]);

// the grid
const beats = steadyBeats(0.5, 120, 10);
assert.equal(beats.find((b) => b.m === 1).t, 0.5);
assert.ok(Math.abs(snapTime(1.13, beats, 4) - 1.125) < 1e-9);
assert.equal(snapTime(1.13, beats, 0), 1.13);
assert.equal(gridLines(beats, 2, 0.5, 1.5).length, 5);
{
  const t = [1.02, 1.24, 1.26, 1.51];
  const q = tighten(t, beats, 2, 1);
  assert.ok(Math.abs(q[0] - 1) < 1e-9 && q[1] < q[2] && q[2] < q[3], `never past each other: ${q}`);
  assert.ok(Math.abs(tighten([1.02], beats, 2, 0.5)[0] - 1.01) < 1e-9);
}
// the beat of something played freely, a bit loose
for (const bpm of [84, 112, 147]) {
  let seed = 3;
  const wob = () => (((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) - 0.5) * 0.024;
  const spb = 60 / bpm;
  const steps = [0, 1, 1.5, 2, 3, 3.5, 4, 5, 6, 6.5, 7, 8, 9, 9.5, 10, 11, 12, 12.5, 13, 14, 15, 15.5, 16];
  const b = findBeat(steps.map((s) => ({ t: 1.3 + s * spb + wob(), w: 1 })));
  assert.ok(b && Math.abs(b.bpm - bpm) < 1.2, `${bpm}: ${JSON.stringify(b)}`);
  assert.ok(Math.abs(b.first - 1.3) < 0.03, `the first beat: ${b.first}`);
}
assert.equal(findBeat([n(0, 1), n(1, 1)]), null);

// techniques reach the chart, and go with the note to another string
{
  const evs = [{ t: 1, dur: 0.5, midi: 57, keep: true }, { t: 2, dur: 0.3, midi: 59, keep: true }];
  let e = edit(evs, { kind: 'tech', ev: 0, set: { bend: 1 } }, o).events;
  e = edit(e, { kind: 'tech', ev: 1, set: { slide: 2, accent: true } }, o).events;
  const tab = buildTab({ kind: 'guitar', physical: o.tuning, events: e, length: 4 });
  assert.equal(tab.notes[0].bend, 1);
  assert.equal(tab.notes[1].slideTo, tab.notes[1].f + 2);
  assert.ok(tab.notes[1].accent);
  assert.equal(soundsOf(e)[1].slideTo, 61);
  assert.ok(!edit(e, { kind: 'tech', ev: 0, set: { bend: 0 } }, o).events[0].tech);
  // copy, and paste later on
  const f = flatten(e, o);
  const items = copyOf(e, f.map((x) => ({ ev: x.ev, s: x.s })), o);
  const r = edit(e, { kind: 'paste', items, at: 5 }, o);
  assert.equal(r.events.length, 4);
  assert.deepEqual(r.events.slice(2).map((x) => [x.t, x.midi]), [[5, 57], [6, 59]]);
  assert.equal(r.events[2].tech.bend, 1);
  assert.equal(r.picked.length, 2);
  // the same note elsewhere on the neck
  assert.deepEqual(placesFor(57, o).map((p) => `${p.s}:${p.f}`), ['0:17', '1:12', '2:7', '3:2']);
  assert.equal(edit(e, { kind: 'spot', ev: 0, s: f[0].s, to: 1, f: 12 }, o).events[0].pos[0].f, 12);
}
// a string stops ringing when it's played again
{
  const tab = buildTab({ kind: 'guitar', physical: o.tuning, events: [{ t: 1, dur: 2, midi: 40 }, { t: 1.5, dur: 0.5, midi: 40 }], length: 4 });
  assert.ok(tab.notes[0].sus < 0.5);
}
// the string it was heard on tips the balance (stiffness.js; the whole of it is in fretboard.test.mjs)
{
  const evs = [{ t: 1, dur: 0.3, midi: 59, stiff: { midi: 59, on: [5, 5, 5, 5, 0, 0] } }];
  assert.equal(fitShapes(evs, o)[0].pos[0].s, 4);
  evs[0].stiff.on = [5, 5, 5, 0, 5, 0];
  assert.equal(fitShapes(evs, o)[0].pos[0].s, 3);
}

// the real model on a plucked string: two notes, then a fifth
{
  const sr = 32000;
  const x = new Float32Array(sr * 3);
  const pluck = (t, midi) => {
    const L = Math.round(sr / (440 * 2 ** ((midi - 69) / 12)));
    let seed = midi;
    const buf = Float32Array.from({ length: L }, () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1);
    for (let i = Math.round(t * sr), p = 0; i < x.length; i++) {
      x[i] += buf[p] * 0.3;
      buf[p] = 0.498 * (buf[p] + buf[(p + 1) % L]);
      p = (p + 1) % L;
    }
  };
  pluck(0.5, 45);
  pluck(1.2, 52);
  pluck(2, 47);
  pluck(2, 54);
  assert.equal(powerFrames(x, 0, 4).length, 4 * 1025);
  const ort = await import(new URL('onnxruntime/ort.wasm.min.mjs', V));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = new URL('onnxruntime/', V).href;
  ort.env.wasm.wasmBinary = await unsqueeze(fs.readFileSync(new URL('onnxruntime/ort-wasm-simd-threaded.wasm.gz', V)));
  const s = await ort.InferenceSession.create(fs.readFileSync(new URL('guitar-ear/guitar-ear.bin', V)));
  const got = (await earNotes(s, ort, x, sr)).filter((q) => q.c >= SHOW).map((q) => `${q.midi}@${q.t.toFixed(1)}`);
  for (const want of ['45@0.5', '52@1.2', '47@2.0', '54@2.0']) assert.ok(got.includes(want), `${want} in ${got}`);
}
console.log('guitar ear: all passed');
