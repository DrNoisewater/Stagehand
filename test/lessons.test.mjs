// 4.37: every lesson builds a playable part at every level, in standard and lowered tunings, and makes sound.
import assert from 'node:assert/strict';
import { LESSONS, UNITS, lessonsFor, lessonChart, lessonAudio, lessonFor, lessonById, stars, nextLevel } from '../src/renderer/js/lessons.js';
import { linkChains } from '../src/renderer/js/performance-math.js';
import { TechniqueEar, SKILLS, summarize, lessonMark } from '../src/renderer/js/technique.js';
import { freshLesson, canMake, findLicks, lickLesson } from '../src/renderer/js/lessonmaker.js';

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

// 4.60: every lesson is on the path, once
for (const l of LESSONS) assert.equal(UNITS.filter((u) => u.for === l.for && u.order.includes(l.id)).length, 1, `${l.id} is on the path`);
for (const u of UNITS) for (const id of u.order) assert.ok(lessonById(id), `${u.id}: ${id} exists`);

// 4.60: the Coach's ear. The guide plays a lesson (alone) into it: played right it passes; the same notes
// without the bends or the vibrato don't, though every note is "right" (before, they passed).
const OPEN = { guitar: [40, 45, 50, 55, 59, 64], bass: [28, 33, 38, 43] };
function hear(tab, played = tab, sr = 48000) {
  const wav = lessonAudio(played, { guide: 1, sr, solo: true });
  const s16 = new Int16Array(wav.buffer, 44);
  const x = Float32Array.from({ length: s16.length / 2 }, (_, i) => (s16[i * 2] / 32768) * 0.3);
  const t = tab.notes.map((q, id) => ({ id, t: q.t, sus: q.sus, linked: q.linked, notes: [{ ...q, midi: OPEN[tab.type === 'bass' ? 'bass' : 'guitar'][q.s] + q.f }] }));
  linkChains(t);
  const ear = new TechniqueEar(t);
  for (let at = 0.3; at < tab.length; at += 1 / 60) {
    const e = Math.round(at * sr);
    const buf = new Float32Array(8192);
    const a = Math.max(0, e - 8192);
    buf.set(x.subarray(a, e), 8192 - (e - a));
    let r = 0;
    for (let i = 7168; i < 8192; i++) r += buf[i] * buf[i];
    ear.push(at - 0.03, { buf, sr, rms: Math.sqrt(r / 1024) });
  }
  return summarize(ear);
}
for (const [id, goal, drop] of [['release', 'bend', ['bend', 'bends']], ['late', 'vibrato', ['vibrato']], ['tremolo', 'tremolo', ['tremolo']]]) {
  const l = lessonById(id);
  const chart = lessonChart(l, 3, 'guitar');
  const right = hear(chart);
  assert.ok(right[goal] && right[goal].score > 0.9, `${id}: played right, it hears the ${goal} (${JSON.stringify(right[goal])})`);
  assert.ok(lessonMark(1, right, l.goals) >= 0.95, `${id}: and it passes`);
  const plain = hear(chart, { ...chart, notes: chart.notes.map((q) => { const m = { ...q }; for (const k of drop) delete m[k]; return m; }) });
  assert.ok(lessonMark(1, plain, l.goals) < 0.8, `${id}: every note right but no ${goal} doesn't pass (${JSON.stringify(plain[goal])})`);
}

// 4.60: drills made on the spot are playable, at every step
for (const instr of ['guitar', 'bass']) for (const k of Object.keys(SKILLS)) if (canMake(k, instr)) for (let stage = 1; stage <= 8; stage++) for (let i = 0; i < 6; i++) {
  const c = lessonChart(freshLesson(k, instr, { stage }), 1, instr);
  assert.ok(c.notes.length + c.chordEvents.length >= 8, `${k} ${stage}`);
  for (const q of c.notes) assert.ok(q.s < c.strings && q.f >= 0 && q.f <= 24 && (q.slideTo === undefined || (q.slideTo >= 0 && q.slideTo <= 24)) && (q.bends || []).every((p) => p.t >= q.t - 0.001 && p.t <= q.t + q.sus + 0.001), `${k} ${stage}: ${JSON.stringify(q)}`);
}
// 4.60: and the bars of a song that use a technique come out as a lesson
const song = lessonChart(lessonById('bends'), 3, 'guitar');
const [lick] = findLicks(song, 'bend');
assert.ok(lick && lick.n >= 2, 'finds the bends in a song');
const cut = lessonChart(lickLesson({ id: 's', title: 'S' }, song, 'bend', lick), 1);
assert.ok(cut.notes.length >= 8 && cut.notes.every((q) => q.t >= 0 && q.t < cut.length), 'and makes a lesson of them');
console.log(`PASS lessons: ${LESSONS.length} lessons build at 3 levels in 3 tunings, the guide plays, stars and levels; the Coach hears bends, vibrato and tremolo; fresh drills and licks`);
