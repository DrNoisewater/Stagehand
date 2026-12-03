// The edit screen's corrections, one at a time. node test/editmodel.test.mjs
import assert from 'node:assert/strict';
import { edit, flatten, soundsOf, synth } from '../src/renderer/js/editmodel.js';
import { buildTab } from '../src/renderer/js/tabfit.js';

const o = { kind: 'guitar', tuning: [0, 0, 0, 0, 0, 0] };
const evs = [
  { t: 1, dur: 0.3, midi: 45, keep: true }, // A2
  { t: 2, dur: 0.8, keep: true, chord: [40, 47, 52, 56].map((midi) => ({ midi, amp: 0.7 })), maybe: [{ midi: 59 }], unsure: { pitch: 'x' } },
];
let r;
// move a pick
r = edit(evs, { kind: 'move', ev: 0, t: 1.25 }, o);
assert.equal(r.events[0].t, 1.25);
assert.equal(evs[0].t, 1, 'the original is never changed in place');
// same pitch on another string
const a = flatten(evs, o).find((n) => n.ev === 0);
r = edit(evs, { kind: 'string', ev: 0, s: a.s, to: 0 }, o);
assert.deepEqual(r.events[0].pos, [{ s: 0, f: 5, midi: 45 }], 'A2 on the low E string, fret 5');
r = edit(evs, { kind: 'string', ev: 0, s: a.s, to: 5 }, o);
assert.match(r.error, /isn’t on that string/, 'refused: A2 is below the high E string');
// pitch up a fret
r = edit(evs, { kind: 'pitch', ev: 0, s: a.s, by: 1 }, o);
assert.equal(r.events[0].midi, 46);
// delete a chord note, then the last note of a pick removes the pick
const chordNotes = flatten(evs, o).filter((n) => n.ev === 1 && !n.maybe);
assert.equal(chordNotes.length, 4);
r = edit(evs, { kind: 'delete', ev: 1, s: chordNotes[3].s }, o);
assert.equal(r.events[1].chord.length, 3);
r = edit(evs, { kind: 'delete', ev: 0, s: a.s }, o);
assert.equal(r.events.length, 1);
// add: near a pick joins the chord, else its own pick
r = edit(evs, { kind: 'add', t: 2.01, s: 4, f: 0 }, o);
assert.equal(r.events[1].chord.length, 5, 'joined the chord');
r = edit(evs, { kind: 'add', t: 3, s: 2, f: 2 }, o);
assert.equal(r.events.length, 3);
assert.equal(r.events[2].midi, 52);
// the "maybe" B is offered on a free string, and taken in
const maybe = flatten(evs, o).find((n) => n.maybe);
assert.ok(maybe && maybe.midi === 59, 'the maybe note is shown');
r = edit(evs, { kind: 'maybe', ev: 1, midi: 59 }, o);
assert.equal(r.events[1].chord.length, 5);
// checked: no longer marked (and so scored again)
r = edit(evs, { kind: 'checked', ev: 1 }, o);
assert.equal(r.events[1].unsure, undefined);
// hand-placed strings survive into the chart
r = edit(evs, { kind: 'string', ev: 0, s: a.s, to: 0 }, o);
const tab = buildTab({ kind: 'guitar', physical: [0, 0, 0, 0, 0, 0], events: r.events, length: 5 });
assert.deepEqual([tab.notes[0].s, tab.notes[0].f], [0, 5]);
// "move to fret 5": every note goes up the neck, even after an edit pinned them low
{
  const riff = [45, 45, 50, 52, 55, 57].map((midi, i) => ({ t: i * 0.5, dur: 0.3, midi, keep: true }));
  let ev2 = edit(riff, { kind: 'checked', ev: 0 }, o).events; // any edit pins every note where it is
  assert.ok(flatten(ev2, o).some((n) => n.f === 0), 'starts in open position');
  ev2 = edit(ev2, { kind: 'place', evs: null, hand: 5 }, o).events;
  const fr = flatten(ev2, o).map((n) => n.f);
  assert.ok(fr.every((f) => f >= 4 && f <= 9), `around fret 5: ${fr}`);
  // just some picks: the others stay
  const ev3 = edit(ev2, { kind: 'place', evs: [0], hand: 0 }, o).events;
  assert.equal(flatten(ev3, o).find((n) => n.ev === 0).f, 0);
  assert.equal(flatten(ev3, o).find((n) => n.ev === 3).f, flatten(ev2, o).find((n) => n.ev === 3).f);
}
// the chart audition sounds each note where it is
const snd = soundsOf(evs);
assert.equal(snd.length, 5);
const pcm = synth(snd, 0, 4, 8000);
const at = (t) => Math.max(...pcm.subarray(Math.round(t * 8000), Math.round((t + 0.05) * 8000)).map(Math.abs));
assert.ok(at(1.01) > 0.05 && at(0.5) === 0 && at(2.01) > 0.05, 'sound at the notes, silence before');
console.log('edit model: all passed');
