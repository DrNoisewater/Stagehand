// 4.37: every lesson builds a playable part at every level, in standard and lowered tunings, and makes sound.
import assert from 'node:assert/strict';
import { LESSONS, lessonsFor, lessonChart, lessonAudio, lessonFor, stars, nextLevel } from '../src/renderer/js/lessons.js';

assert.ok(lessonsFor('guitar').length >= 10 && lessonsFor('bass').length >= 8);
for (const kind of ['guitar', 'bass']) for (const tech of ['single', 'slide', 'legato', 'sustain']) assert.ok(lessonFor(tech, kind), `${kind} has a ${tech} lesson`);
assert.ok(lessonFor('bend', 'guitar') && lessonFor('chord', 'guitar'));
for (const l of LESSONS) {
  for (const level of [1, 2, 3]) for (const tuning of [[], [-1, -1, -1, -1, -1, -1], [-2, 0, 0, 0, 0, 0]]) {
    const tab = lessonChart(l, level, l.for, tuning, 0);
    const n = tab.notes.length + tab.chordEvents.length;
    assert.ok(n >= 8, `${l.id} has notes`);
    for (const x of tab.notes) {
      assert.ok(x.s >= 0 && x.s < tab.strings && x.f >= 0 && x.f <= 24, `${l.id} note in range`);
      if (x.bends) assert.ok(x.bends.every((p) => p.t >= x.t && p.t <= x.t + x.sus + 0.001), `${l.id} bend inside the note`);
    }
    for (let i = 1; i < tab.notes.length; i++) assert.ok(tab.notes[i].t >= tab.notes[i - 1].t);
    assert.ok(tab.length > tab.notes.concat(tab.chordEvents).reduce((m, x) => Math.max(m, x.t), 0));
  }
  assert.ok(lessonChart(l, 1, l.for).length > lessonChart(l, 3, l.for).length, `${l.id} level 1 is slower`);
}
const tab = lessonChart(lessonFor('bend', 'guitar'), 1, 'guitar');
const w = lessonAudio(tab, { guide: 1, sr: 8000 });
const pcm = new Int16Array(w.buffer, 44);
assert.ok(pcm.some((v) => Math.abs(v) > 3000), 'the lesson makes sound');
assert.equal(w.wav.frames, Math.ceil(tab.length * 8000));
assert.equal(stars(0.79), 0); assert.equal(stars(0.85), 1); assert.equal(stars(0.97), 3);
assert.equal(nextLevel('bends', { bends: { 1: 0.9 } }), 2);
console.log(`PASS lessons: ${LESSONS.length} lessons build at 3 levels in 3 tunings, the guide plays, stars and levels`);
