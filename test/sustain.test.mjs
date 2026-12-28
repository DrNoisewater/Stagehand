// Held notes stay one note: holes taken out, a ringing note never charted twice. node test/sustain.test.mjs
import assert from 'node:assert/strict';
import { mendGaps, joinHeld, glides } from '../src/renderer/js/sustain.js';
import { mergeEar } from '../src/renderer/js/guitarear.js';
import { frameAt, timeAt, frameTime } from '../src/renderer/js/basicpitch.js';

const sr = 48000;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
/** Notes as [start, pitch(seconds since) → midi, loudness]: each picked note fades slowly. */
function play(seconds, notes) {
  const x = new Float32Array(sr * seconds);
  notes.forEach(([t0, pitch, a], i) => {
    const end = i + 1 < notes.length ? notes[i + 1][0] : seconds;
    let ph = 0;
    for (let k = Math.round(t0 * sr); k < end * sr; k++) {
      const u = k / sr - t0;
      ph += (2 * Math.PI * hz(pitch(u))) / sr;
      x[k] = a * Math.min(1, u * 200) * Math.exp(-u * 0.5) * (Math.sin(ph) + 0.4 * Math.sin(2 * ph) + 0.2 * Math.sin(3 * ph));
    }
  });
  return x;
}
const n = (t, midi, c, dur = 0.5) => ({ t, midi, c, dur, keep: true });
const on = (r) => r.events.filter((e) => e.keep);

// a held note heard twice more, faintly: one note, as long as all of it
{
  const x = play(4, [[0.5, () => 69, 0.3]]);
  const r = joinHeld(x, sr, [n(0.5, 69, 0.9, 0.8), n(1.4, 69, 0.3, 0.9), n(2.4, 69, 0.45, 1)]);
  assert.equal(on(r).length, 1);
  assert.equal(r.joined, 2);
  assert.ok(Math.abs(on(r)[0].dur - 2.9) < 0.01, String(on(r)[0].dur));
  assert.ok(r.events[1].soft && r.events[1].c <= 0.15, 'kept with the faint ones');
  // the ear was sure: it stays
  assert.equal(on(joinHeld(x, sr, [n(0.5, 69, 0.9), n(1.4, 69, 0.92)])).length, 2);
  // …unless that's where a hole was mended
  assert.equal(on(joinHeld(x, sr, [n(0.5, 69, 0.9), n(1.4, 69, 0.92)], [1.41])).length, 1);
}
// picked again: louder, so it stays however faintly it was heard
assert.equal(on(joinHeld(play(3, [[0.5, () => 69, 0.3], [1.8, () => 69, 0.4]]), sr, [n(0.5, 69, 0.9), n(1.8, 69, 0.3)])).length, 2);
// a bend is one note, a hammer-on is two
{
  const bend = play(3, [[0.5, (u) => 69 + 2 * Math.min(1, Math.max(0, (u - 0.5) / 0.2)), 0.3]]);
  assert.ok(glides(bend, sr, 1.15, 69, 71));
  const r = joinHeld(bend, sr, [n(0.5, 69, 0.9), n(1.15, 71, 0.4)]);
  assert.equal(on(r).length, 1);
  assert.deepEqual(on(r)[0].tech, { bend: 2 });
  const hammer = play(3, [[0.5, (u) => (u < 0.6 ? 69 : 71), 0.3]]);
  assert.equal(on(joinHeld(hammer, sr, [n(0.5, 69, 0.9), n(1.1, 71, 0.4)])).length, 2);
}
// holes: the engine's silences come out, the note is whole again, and times go back where they were
{
  const x = play(3, [[0.5, () => 57, 0.3]]);
  const cut = [Math.round(1.2 * sr), Math.round(2 * sr)];
  const hole = 720; // 15 ms
  const y = new Float32Array(x.length + 2 * hole);
  y.set(x.subarray(0, cut[0]), 0);
  y.set(x.subarray(cut[0], cut[1]), cut[0] + hole);
  y.set(x.subarray(cut[1]), cut[1] + 2 * hole);
  const m = mendGaps(y, sr);
  assert.equal(m.seams.length, 2);
  assert.ok(Math.abs(m.x.length - x.length) < 12);
  assert.ok(Math.abs(m.back(1) - 1) < 1e-9 && Math.abs(m.back(1.5) - 1.515) < 0.001 && Math.abs(m.back(2.5) - 2.53) < 0.001);
  let jump = 0;
  for (let i = sr; i < 2.5 * sr; i++) jump = Math.max(jump, Math.abs(m.x[i] - m.x[i - 1]));
  assert.ok(jump < 0.03, `no click where they were (${jump})`);
  assert.equal(mendGaps(x, sr).x, x, 'nothing to mend: the same recording');
}
// how long a note rings is right late in a take too (the frames drift against the clock)
{
  for (const t of [0.5, 20.3, 61.7]) assert.ok(Math.abs(timeAt(frameAt(t)) - t) < 0.012);
  assert.ok(Math.abs(timeAt(6000) - frameTime(6000)) < 0.02);
  const heard = Array.from({ length: Math.ceil(frameAt(65)) }, () => new Float32Array(88));
  for (let i = Math.round(frameAt(60)); i < frameAt(62); i++) heard[i][69 - 21] = 0.8;
  const r = mergeEar({ gateDb: -60, events: [] }, heard, [{ t: 60, midi: 69, c: 0.9 }], {});
  assert.ok(Math.abs(r.events[0].dur - 2) < 0.06, `held 2 s a minute in: ${r.events[0].dur}`);
}
console.log('sustain: all passed');
