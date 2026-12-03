// Transcription from a dry recording: synthetic plucked strings with known notes.
// node test/transcribe.test.mjs
import assert from 'node:assert/strict';
import { transcribe, songTimeMap } from '../src/renderer/js/transcribe.js';
import { buildTab, fitFrets, chartTuning } from '../src/renderer/js/tabfit.js';
import { noteMidi, tuneShift } from '../src/renderer/js/detect.js';

const SR = 48000;
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;

/** A plucked string (Karplus–Strong). notes: [{ t, dur, midi, amp }] on one string, played in order. */
function pluck(notes, total, { noise = 0.0003, hum = 0.0004 } = {}) {
  const x = new Float32Array(Math.round(total * SR));
  let buf = null;
  let p = 0;
  let damp = 0.996;
  let ni = 0;
  let g = 1;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    while (ni < notes.length && t >= notes[ni].t) {
      const n = notes[ni++];
      const hz = 440 * 2 ** ((n.midi - 69) / 12);
      const L = Math.round(SR / hz);
      const old = buf;
      buf = new Float32Array(L);
      for (let k = 0; k < L; k++) buf[k] = rnd() * (n.amp || 0.5) + (old ? old[k % old.length] * 0.3 : 0);
      p = 0;
      damp = 0.9985;
      g = 1;
      n._end = n.t + n.dur;
    }
    const cur = notes[ni - 1];
    if (cur && t > cur._end) g *= Math.exp(-1 / (0.01 * SR));
    let v = 0;
    if (buf) {
      const L = buf.length;
      const a = buf[p];
      const b = buf[(p + 1) % L];
      buf[p] = damp * 0.5 * (a + b);
      v = a;
      p = (p + 1) % L;
    }
    x[i] = v * g + rnd() * noise + hum * Math.sin(2 * Math.PI * 60 * t);
  }
  return x;
}

function match(found, truth, tol = 0.03) {
  const used = new Set();
  let hit = 0;
  const errs = [];
  for (const n of truth) {
    const j = found.findIndex((e, k) => !used.has(k) && Math.abs(e.t - n.t) < tol && e.midi === n.midi);
    if (j >= 0) {
      used.add(j);
      hit++;
      errs.push(Math.abs(found[j].t - n.t) * 1000);
    }
  }
  return { hit, missed: truth.length - hit, extra: found.length - used.size, maxMs: errs.length ? Math.max(...errs) : 0 };
}

// 1) A bass riff: rests, repeated picks on the same note while it rings, a long sustain, low notes.
{
  const truth = [
    { t: 0.5, dur: 0.25, midi: 33 },
    { t: 0.8, dur: 0.25, midi: 33 }, // picked again while still ringing
    { t: 1.1, dur: 0.25, midi: 33 },
    { t: 1.4, dur: 0.3, midi: 36 },
    { t: 2.2, dur: 1.6, midi: 28 }, // low E, long
    { t: 4.2, dur: 0.2, midi: 31 },
    { t: 4.45, dur: 0.2, midi: 30 },
    { t: 4.7, dur: 0.5, midi: 26 }, // low D (drop D)
  ];
  const x = pluck(truth, 5.8);
  const r = transcribe(x, SR, { instrument: 'bass' });
  const kept = r.events.filter((e) => e.keep);
  const m = match(kept, truth);
  console.log(`bass riff: ${m.hit}/${truth.length} found, ${m.extra} extra, worst onset ${m.maxMs.toFixed(1)} ms`);
  assert.equal(m.missed, 0, 'every note found');
  assert.equal(m.extra, 0, 'nothing invented');
  assert.ok(m.maxMs <= 12, 'onsets within 12 ms');
  const long = kept.find((e) => e.midi === 28);
  console.log(`  long note: ${long.dur.toFixed(2)} s (played 1.60 s)`);
  assert.ok(Math.abs(long.dur - 1.6) < 0.12, 'long sustain kept');
}

// 2) Show an E, play an F: the take says F, whatever the chart says.
{
  const x = pluck([{ t: 0.3, dur: 0.6, midi: 41 }], 1.5);
  const r = transcribe(x, SR, { instrument: 'bass' });
  const kept = r.events.filter((e) => e.keep);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].midi, 41, 'played F, heard F');
  console.log('wrong-note take: heard F (41) ✓');
}

// 3) Nothing played, just hiss and hum: an empty take.
{
  const x = pluck([], 3, { noise: 0.0008, hum: 0.002 });
  const r = transcribe(x, SR, { instrument: 'guitar' });
  assert.equal(r.events.filter((e) => e.keep).length, 0, 'silent input → no notes');
  console.log('silent input: no notes ✓');
}

// 4) Guitar single notes, quick.
{
  const truth = [64, 67, 69, 67, 64, 62, 64].map((midi, i) => ({ t: 0.3 + i * 0.16, dur: 0.14, midi }));
  const x = pluck(truth, 2);
  const r = transcribe(x, SR, { instrument: 'guitar' });
  const m = match(r.events.filter((e) => e.keep), truth);
  console.log(`guitar line: ${m.hit}/${truth.length} found, ${m.extra} extra, worst onset ${m.maxMs.toFixed(1)} ms`);
  assert.equal(m.missed, 0);
  assert.equal(m.extra, 0);
}

// 5) Drop tuning: strings in E standard, the Drop lowers you a semitone. The chart is
// written as heard (E♭ standard) with the frets you used, and judging it with the same
// Drop expects exactly what you play: no two-semitone slip.
{
  const drop = 1;
  const events = [{ t: 1, dur: 0.5, midi: 40 }, { t: 2, dur: 0.5, midi: 45 }]; // open E and open A, as played
  const tab = buildTab({ kind: 'guitar', physical: [0, 0, 0, 0, 0, 0], drop, events, length: 4 });
  assert.deepEqual(tab.tuning, chartTuning([0, 0, 0, 0, 0, 0], 1));
  tuneShift.st = drop;
  tab.notes.forEach((n, i) => assert.equal(noteMidi(tab, n.s, n.f), events[i].midi, 'with the Drop on, the judge expects what you play'));
  tuneShift.st = 0;
  tab.notes.forEach((n, i) => assert.equal(noteMidi(tab, n.s, n.f), events[i].midi - 1, 'without it, the chart sounds a semitone down'));
  console.log('drop tuning: chart in E♭, frets as played, judge expects what you play ✓');
}

// 6) Fingering: a riff on the A string stays in one place; open strings when they fit.
{
  const ev = [45, 47, 48, 47, 45].map((midi, i) => ({ t: i * 0.2, dur: 0.18, midi }));
  const f = fitFrets(ev, { kind: 'guitar' });
  assert.ok(f.every((p) => p && p.f <= 5), 'stays low: ' + JSON.stringify(f));
  const ev2 = [{ t: 0, dur: 0.2, midi: 20 }];
  assert.equal(fitFrets(ev2, { kind: 'bass' })[0], null, 'too low for the bass: left out, not guessed');
  const riff = [45, 47, 50, 52].map((midi, i) => ({ t: i * 0.2, dur: 0.18, midi }));
  assert.deepEqual(fitFrets(riff, { kind: 'guitar', hand: 5 }).map((p) => `${p.s}:${p.f}`), ['0:5', '0:7', '1:5', '1:7'], 'Neck at 5: frets 5 and 7, hand stays put');
  const leg = [{ t: 0, dur: 0.2, midi: 50 }, { t: 0.2, dur: 0.2, midi: 52, attack: 'legato' }];
  const fl = fitFrets(leg, { kind: 'guitar' });
  assert.equal(fl[0].s, fl[1].s, 'a hammer-on stays on its string');
  assert.notEqual(fitFrets([{ t: 0, dur: 0.4, midi: 50, bend: [[0.1, 1]] }], { kind: 'guitar' })[0].f, 0, 'a bent note is never an open string');
}

// 7) Song time: a start mid-song, a pause, and the input delay taken off once.
{
  const sr = 1000;
  const map = songTimeMap([[0, 30, 1, true], [2000, 32, 1, false], [3000, 32, 1, true]], sr, 0.05);
  assert.ok(Math.abs(map(1) - 30.95) < 1e-9);
  assert.ok(Math.abs(map(2.5) - 32) < 1e-9, 'paused: song time stands still');
  assert.ok(Math.abs(map(3.5) - 32.45) < 1e-9);
  const slow = songTimeMap([[0, 10, 0.5, true]], sr, 0.04);
  assert.ok(Math.abs(slow(2) - (10 + 1 - 0.02)) < 1e-9, 'half speed: half the song time');
}

console.log('transcribe: all passed');

// Loop passes: recording bars 9–12 (here 20–24 s) three times keeps three passes, the last one charted
{
  const { loopPasses, passEvents } = await import('../src/renderer/js/transcribe.js');
  const sr = 1000;
  const marks = [[0, 20, 1, true], [2000, 22, 1, true], [4000, 20, 1, true], [6000, 22, 1, true], [8000, 20, 1, true], [10000, 22, 1, true]];
  const passes = loopPasses(marks, sr, 12);
  assert.deepEqual(passes, [{ from: 0, to: 4 }, { from: 4, to: 8 }, { from: 8, to: 12 }], 'three passes');
  const heard = [1, 5, 9, 9.5].map((rt) => ({ rt, t: 20 + (rt % 4), midi: 40 }));
  assert.equal(passEvents({ heard, passes, pass: 2 }).length, 2, 'the last pass has its own notes');
  assert.equal(passEvents({ heard, passes, pass: 0 })[0].rt, 1);
  assert.equal(loopPasses([[0, 5, 1, true], [3000, 8, 1, true]], sr, 6).length, 1, 'no loop: one pass');
  console.log('loop passes: three passes kept, one charted ✓');
}
