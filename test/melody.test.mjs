/* From a vocals stem to the part to sing: the singer's line (Stagehand's own reader), its notes, and the chart checked against them.
   Made-up voices only (no recordings in the repo). `node test/melody.test.mjs` */
import assert from 'node:assert';
import { wholeLine } from '../src/renderer/js/vocal-melody.js';
import { readPart, stepLine, forLevel } from '../src/renderer/js/singpart.js';
import { buildSing, checkNotes, tuneNotes, foldCents, SingJudge } from '../src/renderer/js/sing.js';

let passed = 0;
const test = async (name, fn) => {
  const t0 = Date.now();
  await fn();
  passed++;
  console.log(`  ok  ${name} (${Date.now() - t0} ms)`);
};

const SR = 44100;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
let seed = 11;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;

/**
 * A made-up singer. Each note: { t, d, m, to (slide to this note), bend (up and back), run (notes
 * the word runs over), vib, gain }. The voice has overtones shaped like a vowel, a breathy edge,
 * a soft start and end, and a little drift, as a real one does.
 */
function sing(x, notes, { gain = 0.3, vib = 0.3, vowel = [700, 1200, 2600], delay = 0 } = {}) {
  for (const s of notes) {
    if (s.m === null || s.m === undefined) continue;
    let ph = 0;
    const len = Math.round(s.d * SR);
    const drift = rnd() * 0.08;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      let m = s.m;
      if (s.to !== undefined) m += (s.to - s.m) * Math.min(1, Math.max(0, (u - 0.15) / 0.6));
      if (s.bend) m += s.bend * Math.sin(Math.PI * u) ** 2;
      if (s.run) m = s.run[Math.min(s.run.length - 1, Math.floor(u * s.run.length))];
      if (s.scoop) m -= s.scoop * Math.max(0, 1 - (i / SR) / 0.08);
      m += (s.vib ?? vib) * Math.sin(2 * Math.PI * 5.6 * (i / SR)) * Math.min(1, (i / SR) / 0.15) + drift;
      const f = hz(m);
      ph += (2 * Math.PI * f) / SR;
      const env = Math.min(1, (i / SR) / 0.025, ((len - i) / SR) / 0.04);
      let v = 0;
      for (let h = 1; h <= 14 && h * f < 6000; h++) {
        // a vowel: overtones near the mouth's resonances are louder
        let a = 1 / h;
        for (const F of vowel) a += 1.6 * Math.exp(-(((h * f - F) / 180) ** 2)) / Math.sqrt(h);
        v += a * Math.sin(h * ph);
      }
      const k = Math.round((s.t + delay) * SR) + i;
      if (k >= 0 && k < x.length) x[k] += (s.gain ?? gain) * env * (v * 0.35 + rnd() * 0.03);
    }
  }
}
const reader = (x) => (start, out) => {
  for (let i = 0; i < out.length; i++) out[i] = start + i >= 0 && start + i < x.length ? x[start + i] : 0;
};
const noise = (x, a) => {
  for (let i = 0; i < x.length; i++) x[i] += rnd() * a;
};
/** A tune of n syllables from t0, each `d` long with a small gap; a line every `per` syllables. */
function tune(ps, { t0 = 1, d = 0.4, gap = 0.06, per = 6, rest = 0.9 } = {}) {
  let t = t0;
  return ps.map((m, i) => {
    const o = { t, d, m };
    t += d + gap + ((i + 1) % per === 0 ? rest : 0);
    return o;
  });
}
const lyricsOf = (notes, chartP, per = 6) => notes.map((s, i) => ({ t: s.t, d: s.d, w: `la${(i + 1) % per === 0 ? '+' : ''}`, p: chartP(i) }));
/** The part as the app makes it from the sound x: one { p, n, … } a word (six to a line). */
async function part(x, syl, lines = null) {
  const words = syl.map((w, i) => ({ t: w.t, d: w.d, line: Math.floor(i / 6) }));
  const track = await wholeLine(reader(x), SR, x.length / SR, words);
  return readPart(track, words, lines || Array.from({ length: Math.ceil(syl.length / 6) }, (_, l) => ({ from: l * 6, to: Math.min(syl.length, l * 6 + 6) })));
}
const off = (a, b) => Math.abs(foldCents(a, b));

const MELODY = [57, 59, 60, 62, 64, 62, 60, 59, 57, 64, 65, 67, 69, 67, 65, 64, 62, 60, 59, 57, 60, 64, 67, 64];

await test('a clean singer: every note read, steady notes stay plain bars', async () => {
  const notes = tune(MELODY);
  const x = new Float32Array(SR * 16);
  sing(x, notes);
  noise(x, 0.003);
  const got = await part(x, notes);
  notes.forEach((s, i) => {
    assert.ok(got[i].p !== null, `note ${i} was left blank`);
    assert.ok(off(got[i].p, s.m) < 25, `note ${i}: ${got[i].p} vs ${s.m}`);
    assert.strictEqual(got[i].n.length, 1, `note ${i} is steady (vibrato only) but got ${got[i].n.length} notes`);
    assert.ok(Math.abs(got[i].p - s.m) < 1, `note ${i} in the wrong octave: ${got[i].p}`);
  });
});

await test('a word over several notes is written as those notes; a held one as one', async () => {
  const notes = [
    { t: 1.0, d: 0.9, m: 60, to: 64 }, // a slide up four semitones: begins low, ends high
    { t: 3.1, d: 1.2, m: 64, run: [64, 62, 60, 62] }, // one word, four notes
    { t: 4.5, d: 0.6, m: 62 }, // a plain held note
    { t: 5.3, d: 0.7, m: 65, to: 62 }, // a fall
  ];
  const x = new Float32Array(SR * 7);
  sing(x, notes, { vib: 0.15 });
  noise(x, 0.003);
  const got = await part(x, notes);
  const of = (i) => got[i].n.map((k) => Math.round(k.p));
  assert.ok(of(0)[0] <= 61 && of(0).at(-1) === 64, `slide: ${of(0)}`);
  assert.deepStrictEqual(of(1), [64, 62, 60, 62]);
  assert.deepStrictEqual(of(2), [62]);
  assert.ok(of(3)[0] >= 64 && of(3).at(-1) === 62, `fall: ${of(3)}`);
  // auto-tune gets the run as its own notes, in order
  assert.deepStrictEqual(tuneNotes([{ ...notes[1], p: got[1].p, c: stepLine(got[1].n) }]).map((n) => Math.round(n.p)), [64, 62, 60, 62]);
});

await test('backing vocals and echo: the lead line is kept', async () => {
  const notes = tune(MELODY);
  const x = new Float32Array(SR * 16);
  sing(x, notes);
  // a harmony a third or so above, about half as loud, on every other line
  sing(x, notes.filter((_, i) => Math.floor(i / 6) % 2 === 0).map((s) => ({ ...s, m: s.m + 4 })), { gain: 0.13, vowel: [500, 1500, 2500] });
  // "oohs" behind the gaps between lines, and a low octave double
  sing(x, [{ t: 3.2, d: 1.2, m: 72 }, { t: 7.1, d: 1.2, m: 76 }], { gain: 0.1 });
  sing(x, notes.map((s) => ({ ...s, m: s.m - 12 })), { gain: 0.07 });
  // the echo: the whole voice again 330 ms later at about a third of the level, and again after that
  const dry = new Float32Array(SR * 16);
  sing(dry, notes);
  for (let i = 0; i < x.length; i++) {
    const a = i - Math.round(0.33 * SR);
    const b = i - Math.round(0.66 * SR);
    x[i] += (a >= 0 ? dry[a] * 0.35 : 0) + (b >= 0 ? dry[b] * 0.14 : 0);
  }
  noise(x, 0.004);
  const got = await part(x, notes);
  let wrong = 0;
  let blank = 0;
  notes.forEach((s, i) => {
    if (got[i].p === null) blank++;
    else if (off(got[i].p, s.m) > 60) wrong++;
  });
  assert.strictEqual(wrong, 0, `${wrong} notes read as someone else's`);
  assert.ok(blank <= 2, `${blank} of ${notes.length} left blank`);
});

await test('two singers as loud as each other, a whisper, and a gap: one of the real notes or blank, never a guess', async () => {
  const notes = tune([60, 62, 64, 65, 67, 65, 64, 62, 60, 62, 64, 65], { per: 4 });
  const x = new Float32Array(SR * 10);
  sing(x, notes.slice(0, 4)); // line 1: the lead alone
  sing(x, notes.slice(4, 8)); // line 2: a duet, the second voice a fourth up and as loud
  sing(x, notes.slice(4, 8).map((s) => ({ ...s, m: s.m + 5 })), { vowel: [450, 1700, 2700] });
  // line 3: one whispered syllable (breath only), one not sung at all, two sung
  const k = Math.round(notes[8].t * SR);
  for (let i = 0; i < 0.4 * SR; i++) x[k + i] += rnd() * 0.08;
  sing(x, notes.slice(10, 12));
  noise(x, 0.003);
  const got = await part(x, notes);
  for (let i = 0; i < 4; i++) assert.ok(got[i].p !== null && off(got[i].p, notes[i].m) < 25, `lead alone ${i}: ${got[i].p}`);
  for (let i = 4; i < 8; i++) {
    // blank, or (when one of the two happened to come out on top) one of the two real notes; never something else
    assert.ok(got[i].p === null || off(got[i].p, notes[i].m) < 40 || off(got[i].p, notes[i].m + 5) < 40, `duet ${i}: ${got[i].p}`);
  }
  assert.strictEqual(got[8].p, null, 'the whisper');
  assert.strictEqual(got[9].p, null, 'the gap');
  assert.ok(off(got[10].p, notes[10].m) < 25 && off(got[11].p, notes[11].m) < 25);
});

await test('a chart that is real in some lines and made up in others: checked note by note', async () => {
  // four lines of six: lines 0 and 2 charted right (an octave down, as charts often are), lines 1 and 3
  // made up (one note). The singer skips one word in line 0 and one in line 1.
  const notes = tune(MELODY);
  const sung = notes.map((s, i) => (i === 3 || i === 8 ? { ...s, m: null } : s));
  const x = new Float32Array(SR * 16);
  sing(x, sung);
  noise(x, 0.003);
  const real = (i) => Math.floor(i / 6) % 2 === 0;
  const { syl, lines } = buildSing(lyricsOf(notes, (i) => (real(i) ? MELODY[i] - 12 : 61)));
  const read = await part(x, syl, lines);
  const { syl: out, check } = checkNotes(syl, read, lines);
  out.forEach((s, i) => {
    if (i === 3) {
      // not heard, but its line agrees with the singer: the chart's note is kept, moved to the singer's octave
      assert.strictEqual(s.src, 'chart');
      assert.strictEqual(s.p, MELODY[3]);
    } else if (i === 8) {
      // not heard, in a made-up line: blank, not the made-up note
      assert.strictEqual(s.p, null);
      assert.strictEqual(s.src, null);
    } else {
      assert.strictEqual(s.src, 'singer', `syllable ${i}`);
      assert.ok(off(s.p, MELODY[i]) < 25 && Math.abs(s.p - MELODY[i]) < 1, `syllable ${i}: ${s.p} vs ${MELODY[i]}`);
    }
  });
  assert.strictEqual(check.notes, 24);
  assert.strictEqual(check.heard, 22);
  assert.strictEqual(check.kept, 1);
  assert.strictEqual(check.blank, 1);
  assert.ok(check.fixed >= 9 && check.fixed <= 11, `made-up notes put right: ${check.fixed}`);
  assert.ok(check.agreed >= 11, `chart notes that were right: ${check.agreed}`);
  assert.ok(Math.abs(check.share - 22 / 24) < 0.001);
});

await test('a word over two notes: Medium and Hard want both, Easy the main one', async () => {
  const notes = [{ t: 1, d: 1.2, m: 60, run: [60, 65] }];
  const x = new Float32Array(SR * 3);
  sing(x, notes, { vib: 0.1 });
  const { syl, lines } = buildSing([{ t: 1, d: 1.2, w: 'whoa+', p: 254 }]);
  const { syl: out } = checkNotes(syl, await part(x, syl, lines), lines);
  const run = (level, voice, late = 0) => {
    const j = new SingJudge(forLevel(out, level), lines, level);
    for (let t = 0; t < 3; t += 0.016) {
      const u = (t - late - 1) / 1.2;
      j.push(t, u >= 0 && u <= 1 ? { voiced: true, midi: voice(u) } : { voiced: false, midi: null });
      j.tick(t);
    }
    return j.result[0];
  };
  const both = (u) => (u < 0.5 ? 60 : 65);
  for (const level of ['medium', 'hard']) {
    assert.strictEqual(run(level, both), 'hit', level);
    assert.strictEqual(run(level, (u) => both(u) - 12), 'hit', `${level}, an octave down`);
    assert.strictEqual(run(level, both, 0.07), 'hit', `${level}, a little late`);
    assert.strictEqual(run(level, () => 60), 'miss', `${level}: stayed on the first note`);
    assert.strictEqual(run(level, () => 63), 'miss', `${level}: neither`);
  }
  assert.strictEqual(run('easy', () => forLevel(out, 'easy')[0].p), 'hit');
});

await test('real-style: a whole song (verse, chorus up high, runs, backing voices, echo, hiss) in a few seconds', async () => {
  // 3 minutes, 280 syllables: verses low and chorus a sixth up, some words held with slides or runs
  const ps = [];
  for (let i = 0; i < 280; i++) ps.push((Math.floor(i / 28) % 2 ? 66 : 57) + [0, 2, 4, 5, 7, 5, 4, 2, 0, 4, 7, 9, 7, 4][i % 14]);
  const notes = tune(ps, { t0: 2, d: 0.38, gap: 0.07, per: 7, rest: 1.4 });
  notes.forEach((s, i) => {
    if (i % 7 === 6) (s.d = 0.9), i % 3 ? (s.to = s.m - 2) : (s.run = [s.m, s.m + 2, s.m]);
    if (i % 5 === 0) s.scoop = 1.5;
  });
  const dur = Math.ceil(notes[notes.length - 1].t + 3);
  const x = new Float32Array(SR * dur);
  sing(x, notes);
  sing(x, notes.filter((_, i) => Math.floor(i / 28) % 2).map((s) => ({ ...s, m: s.m - 3 })), { gain: 0.11, vowel: [500, 1500, 2500] });
  const dry = x.slice();
  for (let i = Math.round(0.28 * SR); i < x.length; i++) x[i] += dry[i - Math.round(0.28 * SR)] * 0.3;
  noise(x, 0.006);
  const t0 = Date.now();
  const got = await part(x, notes);
  const took = Date.now() - t0;
  let wrong = 0;
  let blank = 0;
  notes.forEach((s, i) => {
    if (got[i].p === null) return blank++;
    const want = s.run ? [s.m, s.m + 2] : s.to !== undefined ? [s.m, s.to, (s.m + s.to) / 2] : [s.m];
    if (!want.some((m) => off(got[i].p, m) < 70)) wrong++;
  });
  console.log(`      ${notes.length} syllables over ${dur} s read in ${took} ms: ${wrong} wrong, ${blank} blank`);
  assert.ok(wrong <= 2, `${wrong} wrong`);
  assert.ok(blank <= notes.length * 0.05, `${blank} blank`);
  assert.ok(took < 30000, `too slow: ${took} ms`);
});

console.log(`melody: ${passed} passed`);
