// The highway's metronome: every beat is set once and only once, through jumps, speed changes and loops (clicktrack.js).
import assert from 'node:assert';
import { nextTicks } from '../src/renderer/js/clicktrack.js';

/** Plays through `ticks` frames of 1/60 s and returns every beat that would sound, in song time as set. */
function play({ from = 0, speed = 1, secs = 6, loop = null, beat = 0.5 }) {
  const set = [];
  let s = null;
  let sec = from;
  let jumps = 0;
  for (let i = 0; i < secs * 60; i++) {
    const now = i / 60;
    const r = nextTicks(s, { sec, now, speed }, loop);
    if (r.jumped && s) jumps++;
    s = r.state;
    for (const [a, b, shift] of r.spans) for (let k = Math.ceil(a / beat - 1e-9); k * beat < b - 1e-9; k++) set.push({ beat: k * beat, at: now + (k * beat + shift - sec) / speed });
    sec += speed / 60;
    if (loop && sec >= loop.end) sec = loop.start + (sec - loop.end);
  }
  return { set, jumps };
}
const gaps = (set) => set.slice(1).map((x, i) => x.at - set[i].at);

for (const speed of [1, 0.5, 1.25]) {
  const { set, jumps } = play({ speed });
  assert.equal(jumps, 0, 'nothing is set twice while the song just plays');
  assert.ok(set.length > 5 && gaps(set).every((g) => Math.abs(g - 0.5 / speed) < 0.002), `even clicks at ${speed}`);
}
const round = play({ from: 2, loop: { start: 2, end: 4 }, secs: 9 });
assert.equal(round.jumps, 0, 'going round a loop isn’t a jump');
assert.ok(gaps(round.set).every((g) => Math.abs(g - 0.5) < 0.03), 'even clicks right over the seam of a loop');
assert.ok(round.set.every((x) => x.beat >= 2 && x.beat < 4), 'only the loop’s own beats');
const a = nextTicks(null, { sec: 1, now: 0, speed: 1 });
assert.equal(nextTicks(a.state, { sec: 30, now: 0.1, speed: 1 }).jumped, true, 'a jump starts over');
assert.equal(nextTicks(a.state, { sec: 1.1, now: 0.1, speed: 0.75 }).jumped, true, 'so does a new speed');
console.log('clicktrack: ok');
