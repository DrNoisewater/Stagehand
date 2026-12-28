// How the headset feels: the notes run evenly whatever the Wi-Fi does, the rate comes down before the pictures stumble,
// a button is pressed by touching it and by nothing else, holding on brings everything round, and the words look as they
// do on the computer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SongFlow } from '../src/companion/songflow.js';
import { Pace, stepsFor } from '../src/companion/pace.js';
import { FaceHold, HOLD } from '../src/companion/facehold.js';
import { Touch, piercing } from '../src/companion/touch.js';
import { cleanLook, readyLook, wordsAt, mixLab, toLab, heatOf, lettersOf, TODAY } from '../src/companion/wordlook.js';
import { HeadSpace } from '../src/companion/headspace.js';
import { SETS, setOf, colourVars } from '../src/renderer/js/lyric-style.js';

// a made-up wobble, the same every time
const wobble = (i, ms) => (Math.sin(i * 12.9898) * 43758.5453 - Math.floor(Math.sin(i * 12.9898) * 43758.5453) - 0.5) * 2 * ms;

test('the notes run evenly at any rate, though the computer’s word comes early and late', () => {
  for (const hz of [72, 90, 120]) {
    const f = new SongFlow();
    let was = null;
    let worst = 0;
    let off = 0;
    for (let i = 0; i < hz * 10; i++) {
      const t = 1000 + (i * 1000) / hz;
      const real = i / hz;
      const at = f.step(real + wobble(i, 0.012), t, 1, true); // (12 ms either way)
      if (was !== null && i > hz) worst = Math.max(worst, Math.abs((at - was) * hz - 1));
      if (i > hz) off = Math.max(off, Math.abs(at - real));
      was = at;
    }
    assert.ok(worst <= 0.031, `${hz} Hz: a step ${(worst * 100).toFixed(1)}% uneven`);
    assert.ok(off < 0.014, `${hz} Hz: ${(off * 1000).toFixed(1)} ms off`);
  }
});

test('it was wrong by a tenth of a second: put right in half a second, never standing still or going back', () => {
  const f = new SongFlow();
  f.step(10, 0, 1, true);
  let was = 10;
  for (let i = 1; i <= 72; i++) {
    const at = f.step(10 + i / 72 - 0.1, (i * 1000) / 72, 1, true);
    assert.ok(at > was, 'it went back');
    was = at;
  }
  assert.ok(Math.abs(was - 10.9) < 0.045, String(was));
});

test('a seek, a loop and a pause are where they are at once', () => {
  const f = new SongFlow();
  f.step(10, 0, 1, true);
  assert.equal(f.step(42, 14, 1, true), 42);
  assert.equal(f.step(8, 28, 1, true), 8);
  assert.equal(f.step(8.05, 42, 1, false), 8.05);
  f.cut();
  assert.equal(f.step(3, 9999, 1, true), 3);
});

/** Pictures for so many seconds at a rate, `lost` of them missed. → how often the step changed. */
function run(p, from, seconds, hz, lost, playing = true) {
  let t = from;
  let n = 0;
  let owed = 0;
  while (t < from + seconds * 1000) {
    owed += lost;
    const skip = owed >= 1 ? ((owed -= 1), 2) : 1;
    t += (1000 / hz) * skip;
    if (p.frame(t, playing)) n++;
  }
  return n;
}
test('it asks for 90, keeps it while it can, and comes down before it stumbles for long', () => {
  assert.equal(stepsFor([72, 80, 90, 120])[0][0], 90);
  assert.equal(stepsFor([60, 72])[0][0], 72);
  assert.equal(stepsFor([])[0][0], 0);
  const p = new Pace([72, 80, 90, 120]);
  assert.equal(run(p, 0, 60, 90, 0.01), 0, 'one missed now and then is nothing');
  // it can't keep up: down, step by step, to an even 72, and it stays there
  run(p, 60000, 40, 90, 0.3);
  assert.equal(p.now[0], 72);
  assert.equal(run(p, 100000, 120, 72, 0, true), 0, 'never up in the middle of a song');
  // (one that can't even keep that: all the way down, and no further)
  run(p, 220000, 40, 72, 0.3);
  assert.equal(p.lowest, p.steps.length - 1);
});
test('with no song on it tries one better, once', () => {
  const p = new Pace([72, 90], 2);
  assert.equal(run(p, 0, 200, 90, 0, false), 1);
  assert.equal(p.at, 1);
});
test('a long hitch (a song opening) isn’t the headset being slow', () => {
  const p = new Pace([72, 90]);
  let t = 0;
  for (let i = 0; i < 90 * 60; i++) (t += i % 300 === 299 ? 380 : 1000 / 90), assert.ok(!p.frame(t, true), `at ${t}`);
});

const holder = () => {
  const h = new FaceHold();
  const s = { t: 0, on: [0, 0, 0, 0], at: [0, 1, -0.3] };
  s.go = (ms) => {
    let n = 0;
    for (let k = 0; k < ms; k += 14) (s.t += 14), h.step(s.t, (i) => s.on[i], (i, out) => s.at.forEach((v, j) => (out[j] = v))) && n++;
    return n;
  };
  return [h, s];
};
test('held for a second it happens, once, and not again until you let go', () => {
  for (const who of [0, 1, 2, 3]) {
    const [h, s] = holder();
    s.on[who] = 1;
    assert.equal(s.go(HOLD - 100), 0);
    assert.ok(h.k > 0.8, 'the ring is nearly full');
    assert.equal(s.go(3000), 1);
    assert.equal(h.last, who);
    assert.equal(h.k, 0);
    s.on[who] = 0;
    s.go(50);
    s.on[who] = 1;
    assert.equal(s.go(1500), 1);
  }
});
test('a tap, a pinch that moves, one that holds something: none of them', () => {
  const [h, s] = holder();
  s.on[0] = 1;
  s.go(200);
  assert.equal(h.k, 0, 'a tap shows no ring');
  s.on[0] = 0;
  s.go(30);
  s.on[0] = 1;
  s.go(500);
  s.at = [0.1, 1, -0.3];
  assert.equal(s.go(3000), 0, 'it moved');
  s.on[0] = 0;
  s.go(30);
  s.on[0] = 2; // (it took hold of a panel, or it's a pick in a song)
  s.go(300);
  s.on[0] = 1;
  assert.equal(s.go(3000), 0);
  // the headset did it itself meanwhile
  s.on[0] = 0;
  s.go(30);
  s.on[0] = 1;
  s.go(700);
  h.stop();
  assert.equal(s.go(3000), 0);
});

test('a button: in from the front, once; from the side, from behind or round your hand, never', () => {
  const go = (t, path) => path.map(([over, z]) => +t.step(over, z)).join('');
  assert.equal(go(new Touch(), [[1, 0.1], [1, 0.02], [1, 0.005], [1, -0.02], [1, 0.02], [1, -0.02]]), '001000');
  assert.equal(go(new Touch(), [[1, 0.1], [1, -0.1]]), '01', 'a quick one, right through between two pictures');
  assert.equal(go(new Touch(), [[0, 0.1], [0, 0], [1, 0], [1, 0.02], [1, 0]]), '00000', 'from the side');
  assert.equal(go(new Touch(), [[1, -0.1], [1, 0], [1, 0.05], [1, 0]]), '0001', 'from behind; then properly');
  assert.equal(go(new Touch(), [[1, 0.005], [1, 0]]), '00', 'it opened round your hand');
});
test('the blade ends where it goes in', () => {
  const at = [0, 0];
  assert.equal(piercing(0, 0, 0.2, 0.1, 0, -0.1, at).toFixed(3), '0.667');
  assert.deepEqual(at.map((v) => +v.toFixed(3)), [0.067, 0]);
  assert.equal(piercing(0, 0, 0.3, 0, 0, 0.05, at), 1);
  assert.equal(piercing(0, 0, -0.3, 0, 0, 0.05, at), 1, 'from behind');
});

test('told to recentre with nothing to move: what’s ours still comes back', () => {
  let same = 0;
  let shift = 0;
  const s = new HeadSpace({ onShift: () => shift++, onSame: () => same++ });
  const head = (t) => ({ t, p: [0, 0, 0], q: [0, 0, 0, 1] });
  s.frame(head(0));
  s.frame(head(0.014));
  assert.equal(same, 0);
  s.reset(null);
  s.frame(head(0.028));
  s.frame(head(0.042));
  assert.deepEqual([same, shift], [1, 0]);
});

test('the words: nothing said is the look they always had; every set on the computer comes over', () => {
  for (const raw of [undefined, null, 7, 'gold']) assert.equal(cleanLook(raw), TODAY);
  const odd = cleanLook({ look: 3, sets: [['#fff'], 'x'], font: '../x', scale: 90, size: NaN, plain: 'red' });
  assert.deepEqual([odd.font, odd.scale, odd.size, odd.plain, odd.sets.length], ['stage', 1.4, 1, null, 1]);
  assert.ok(SETS.length > 3);
  for (const { id } of SETS) {
    const set = setOf({ set: id });
    const sets = (set.words || [set.colors]).map((c) => Object.values(colourVars(c)).map((v) => v.slice(0, 7)));
    assert.deepEqual(cleanLook({ look: 'glow', sets }).sets, sets.slice(0, 8), id);
    assert.ok(readyLook(cleanLook({ sets })).labs.every((s) => s.length === 12 && s.flat().every(Number.isFinite)), id);
  }
  // (a lettering that isn't here yet is written in Stagehand's own)
  assert.match(lettersOf(cleanLook({ font: 'spray' }), 90).font, /^640 90px Archivo/);
  assert.ok(lettersOf(cleanLook({ font: 'arena' }), 90).upper);
});
test('a word lights as it’s sung, glows on a moment, and goes grey; a jump is right on the next picture', () => {
  const line = [[1, 0.5, 'Oh ', 0], [2, 0.5, 'hol', 1], [2.5, 2, 'low ', 0]];
  const out = new Float32Array(12);
  const at = (t) => (wordsAt(line, t, out), [...out].map((v) => +v.toFixed(2)));
  assert.deepEqual(at(0.5).slice(0, 4), [0, 0, 0, 0]);
  assert.deepEqual(at(1.25).slice(0, 4), [0.5, 1, 0, 0]);
  assert.deepEqual(at(2.6).slice(4, 8), [1, 1, 0, 1], 'half a word glows until the whole of it is sung');
  assert.deepEqual(at(9).slice(8), [1, 0, 1, 1]);
  assert.deepEqual(at(0.5), at(0.5));
  assert.equal(heatOf(0.3, 1), 0);
  assert.equal(heatOf(2, 1), 1);
});
test('colours mix the way the page mixes them', () => {
  const out = [0, 0, 0];
  for (const c of ['#ffc648', '#ff4f9a', '#000000', '#ffffff']) {
    mixLab(toLab(c), toLab(c), 0.3, out, 0);
    out.forEach((v, i) => assert.ok(Math.abs(v * 255 - parseInt(c.slice(1 + i * 2, 3 + i * 2), 16)) < 1.5, `${c} became ${out}`));
  }
  mixLab(toLab('#ffc648'), toLab('#ff4f9a'), 0.5, out, 0);
  assert.ok(out[0] > 0.95 && out[1] > 0.45 && out[1] < 0.65, out.join());
});
