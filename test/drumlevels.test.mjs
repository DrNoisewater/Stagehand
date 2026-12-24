// The drum part's levels, easy reading, loop finder and scoring (drumlevels.js).
import assert from 'node:assert/strict';
import { makeClock, makeSong, setPart, toughest, DrumJudge, feel, sticking, stagehandSounds, kickStart, timingOff, lineUp, cardAnswer, LEVELS } from '../src/renderer/js/drumlevels.js';

const ok = (name, f) => (f(), console.log('  ok', name));
const beats = (n, s = 0.5, per = 4, from = 1) => Array.from({ length: n }, (_, i) => ({ t: from + i * s, m: i % per ? -1 : i / per }));
// a rock beat: hi-hat eighths, kick on 1 and 3 with an extra one, snare on 2 and 4 with a ghost note, crash every 8 bars, toms in bar 8
function rock(bars = 16) {
  const N = [];
  const at = (b) => 1 + b * 0.5;
  for (let k = 0; k < bars; k++) {
    const b = k * 4;
    if (k % 8 === 7) {
      for (let i = 0; i < 16; i++) N.push({ t: at(b + i / 4), p: ['snare', 'tom1', 'tom2', 'floor'][i >> 2], v: 0.8 });
      continue;
    }
    for (let i = 0; i < 8; i++) N.push({ t: at(b + i / 2), p: i === 0 && k % 8 === 0 ? 'crash' : 'hat', v: 0.6, ...(i === 7 ? { o: 1 } : {}) });
    for (const x of [0, 2, 2.5]) N.push({ t: at(b + x), p: 'kick', v: 0.8 });
    for (const x of [1, 3]) N.push({ t: at(b + x), p: 'snare', v: 0.85 });
    N.push({ t: at(b + 1.75), p: 'snare', v: 0.25 });
  }
  return N;
}

ok('beats and seconds go there and back, also outside the song', () => {
  const c = makeClock(beats(40), 25);
  for (const t of [-1, 0, 1, 3.3, 20, 30]) assert.ok(Math.abs(c.at(c.of(t)) - t) < 1e-9);
  assert.equal(c.bars.find((b) => b.b === 4).n, 4);
});
ok('bars of three stay bars of three', () => {
  const c = makeClock(beats(30, 0.5, 3), 16);
  assert.ok(c.bars.every((b) => b.n === 3));
});
ok('a song without beats still opens', () => {
  const s = setPart(makeSong(rock(4), [], 12), 3);
  assert.equal(s.notes.length, rock(4).length);
});
ok('a note the reader isn’t sure of is only on Expert', () => {
  const N = rock(8).map((n, i) => (n.p === 'snare' && n.v > 0.5 && i % 3 === 0 ? { ...n, c: 0.4 } : { ...n, c: 0.9 }));
  const s = makeSong(N, beats(40));
  const shaky = s.all.filter((n) => n.c < 0.5);
  assert.ok(shaky.length && shaky.every((n) => n.lv === 3));
});
ok('every level only adds to the one before', () => {
  const s = makeSong(rock(), beats(70), 34);
  let was = new Set();
  let n = 0;
  for (let l = 0; l < LEVELS.length; l++) {
    setPart(s, l);
    const now = new Set(s.notes.map((x) => x.i));
    for (const x of was) assert.ok(now.has(x));
    assert.ok(now.size > n, `level ${l} adds something`);
    n = now.size;
    was = now;
  }
  assert.equal(n, s.all.length);
});
ok('easy: one thing at a time, on the beat', () => {
  const s = setPart(makeSong(rock(), beats(70), 34), 0);
  const seen = new Set();
  for (const x of s.notes) {
    assert.ok(Math.abs(x.b - Math.round(x.b)) < 0.1);
    assert.ok(!seen.has(Math.round(x.b)));
    seen.add(Math.round(x.b));
  }
  assert.ok(s.notes.length >= 16 * 3);
});
ok('hard leaves the ghost notes out', () => assert.ok(setPart(makeSong(rock(), beats(70), 34), 2).notes.every((x) => x.p !== 'snare' || x.v > 0.4)));
ok('hands only, kick only', () => {
  const s = makeSong(rock(), beats(70), 34);
  assert.ok(setPart(s, 3, 'feet').notes.every((x) => x.p === 'kick'));
  assert.ok(setPart(s, 3, 'hands').notes.every((x) => x.p !== 'kick'));
});
ok('the same groove says so, a fill is a fill', () => {
  const s = setPart(makeSong(rock(), beats(70), 34), 3);
  assert.deepEqual(s.showFills.map((f) => s.clock.bars[f.bar].b), [28, 60]);
  assert.equal(s.bars.filter((b) => b.fill).length, 2);
  assert.ok(s.bars[2].same && s.bars[2].left === 5);
  assert.ok(!s.bars.find((b) => b.b === 32).same);
});
ok('a groove on the toms is not one long fill', () => {
  const N = [];
  for (let k = 0; k < 12; k++) for (let i = 0; i < 8; i++) N.push({ t: 1 + k * 2 + i * 0.25, p: i % 2 ? 'floor' : 'tom1', v: 0.7 });
  assert.equal(makeSong(N, beats(50), 25).fills.length, 0);
});
ok('beats a hair off the drums are slid onto them', () => {
  const s = makeSong(rock().map((n) => ({ ...n, t: n.t + 0.03 })), beats(70), 34);
  assert.ok(Math.abs(s.all[0].b) < 0.01);
});
ok('a fast run is one block with its number', () => {
  const N = Array.from({ length: 6 }, (_, i) => ({ t: 1 + i * 0.09, p: 'kick', v: 0.8 }));
  const s = setPart(makeSong(N, beats(20), 9), 3);
  assert.deepEqual(s.rolls.map((r) => r.n), [6]);
});
ok('the hard part: where you slipped, or else the busiest', () => {
  const s = setPart(makeSong(rock(), beats(70), 34), 3);
  assert.equal(s.clock.bars[toughest(s).bar + 1].b === 28 || s.clock.bars[toughest(s).bar].b === 28, true);
  const k = s.clock.barAt(12);
  const t = toughest(s, new Map([[k, 5]]));
  assert.ok(t.slipped && (t.bar === k || t.bar === k - 1));
});
ok('scoring: right, late, missed, extra, and a rewind', () => {
  const s = setPart(makeSong(rock(2), beats(12), 6), 0);
  const j = new DrumJudge(s.notes);
  const [a, b] = s.notes;
  assert.equal(j.hit(a.p, a.t + 0.02).ms, 20);
  assert.equal(j.hit(a.p, a.t + 0.03), null); // once is enough
  assert.equal(j.tick(b.t + 0.05).length, 0);
  assert.equal(j.tick(b.t + 0.11).length, 1);
  assert.equal(j.judged, 2);
  assert.equal(j.accuracy, 0.5);
  j.rewind(a.t);
  assert.ok(j.hit(a.p, a.t));
});
ok('a ride played on the hi-hat counts, a snare on a tom does not', () => {
  const j = new DrumJudge([{ t: 1, p: 'ride' }, { t: 2, p: 'snare' }]);
  assert.ok(j.hit('hat', 1));
  assert.equal(j.hit('tom1', 2), null);
});
ok('slowed down, the window is as strict to your hands', () => {
  const j = new DrumJudge([{ t: 1, p: 'snare' }]);
  assert.equal(j.hit('snare', 1.08, 0.5), null);
  assert.equal(j.hit('snare', 1.04, 0.5).ms, 80);
});
ok('hitting everything all the time is not 100%', () => {
  const j = new DrumJudge(Array.from({ length: 20 }, (_, i) => ({ t: i, p: 'kick' })));
  for (let i = 0; i < 20; i++) {
    j.hit('kick', i);
    for (let k = 0; k < 6; k++) j.hit('snare', i);
  }
  assert.ok(j.accuracy < 0.3);
});
ok('hands: hi-hat with the right, snare with the left, a run hand to hand, fast kicks foot to foot', () => {
  const s = setPart(makeSong(rock(8), beats(40), 18), 3);
  sticking(s.notes);
  const bar = (k) => s.notes.filter((n) => n.bar === s.clock.barAt(k * 4));
  assert.ok(bar(1).filter((n) => n.p === 'hat').every((n) => n.h === 'R'));
  assert.ok(bar(1).filter((n) => n.p === 'snare').every((n) => n.h === 'L'));
  assert.ok(bar(1).filter((n) => n.p === 'kick').every((n) => n.h === ''));
  const fill = bar(7).map((n) => n.h);
  assert.ok(fill.every((x, i) => !i || x !== fill[i - 1]));
  const feet = sticking(Array.from({ length: 4 }, (_, i) => ({ t: 1 + i * 0.1, p: 'kick' }))).map((n) => n.h);
  assert.deepEqual(feet, ['R', 'L', 'R', 'L']);
});
ok('a word on your timing', () => {
  assert.equal(feel([1, 2]), '');
  assert.equal(feel([-40, -38, -42, -35, -44, -41]), 'a little early');
  assert.equal(feel([2, -4, 3, 0, 5, -2]), 'locked in');
});
ok('the pedal on its own is never a wrong hit, and can play a hi-hat note', () => {
  const j = new DrumJudge([{ t: 1, p: 'hat' }, { t: 2, p: 'ride' }, { t: 3, p: 'hat' }]);
  assert.equal(j.hit('hat', 0.5, 1, { foot: true }), null);
  assert.equal(j.hit('hat', 2, 1, { foot: true }), null);
  assert.equal(j.extra, 0);
  assert.ok(j.hit('hat', 1, 1, { foot: true }));
  assert.equal(j.streak, 1);
  j.hit('hat', 1.5, 1, { foot: true });
  assert.equal(j.streak, 1);
  assert.equal(j.extra, 0);
  assert.ok(j.hit('hat', 1.02)); // the stick takes the same note over
  assert.deepEqual([j.hits, j.extra, j.off.hands.length], [1, 0, 0]);
});
ok('whose hits Stagehand sounds', () => {
  assert.equal(stagehandSounds('midi', 'A', { A: true }), false);
  assert.equal(stagehandSounds('midi', 'B', { A: true }), true);
  assert.equal(stagehandSounds('midi', 'A', { A: false }), true);
  for (const from of ['keys', 'pad', 'touch']) assert.equal(stagehandSounds(from, 'A', { A: true }), true);
});
ok('two kicks start it: not one, not too slow, not a bounce, not while playing', () => {
  const one = kickStart(null, 1000, false);
  assert.equal(one.start, false);
  assert.equal(kickStart(one.last, 1500, false).start, true);
  assert.equal(kickStart(one.last, 1800, false).start, false);
  assert.equal(kickStart(one.last, 1030, false).start, false);
  assert.deepEqual(kickStart(one.last, 1400, true), { start: false, last: null });
});
ok('hits that always land late are noticed, scattered or few ones are not', () => {
  const late = Array.from({ length: 40 }, (_, i) => 25 + ((i % 5) - 2) * 4);
  assert.equal(timingOff(late), 25);
  assert.equal(timingOff(late.map((x) => -x)), -25);
  assert.equal(timingOff(late.slice(1)), 0);
  assert.equal(timingOff(late.map((x) => x - 20)), 0);
  assert.equal(timingOff(Array.from({ length: 60 }, (_, i) => (i % 3) * 60 - 40)), 0);
  assert.equal(lineUp(0, 25), 25);
  assert.equal(lineUp(80, 25), 90);
  assert.equal(lineUp(-80, -25), -90);
});
ok('a question answered from the stool: snare yes, floor tom no, not at once, never over a song', () => {
  for (const kind of ['sound', 'time']) {
    const a = (piece, o) => cardAnswer(kind, { piece, at: 5000, since: 1000, ...o });
    assert.deepEqual([a('snare'), a('floor'), a('kick'), a('tom1')], ['yes', 'no', null, null]);
    assert.equal(a('snare', { playing: true }), null);
    assert.equal(a('snare', { since: 4500 }), null);
  }
});
ok('a new pad from the stool: itself again steps on, a known pad says yes', () => {
  const a = (o) => cardAnswer('pad', { at: 1000, ...o });
  assert.equal(a({ stepped: 0 }), 'step');
  assert.equal(a({ stepped: 900 }), null);
  assert.equal(a({ piece: 'snare' }), null);
  assert.equal(a({ piece: 'kick', pick: 2 }), 'yes');
  assert.equal(a({ piece: 'hat', pick: 2, foot: true }), null);
  assert.equal(a({ piece: 'kick', pick: 2, playing: true }), null);
});
console.log('drumlevels: all good');
