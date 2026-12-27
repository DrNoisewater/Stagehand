/** The part to sing (singpart.js) and singing that meets you where you are (singhelp.js). Made-up singers, no sound. */
import assert from 'node:assert';
import { singNotes, readPart, forLevel, nearer } from '../src/renderer/js/singpart.js';
import { SingHelp } from '../src/renderer/js/singhelp.js';
import { SingJudge, SING_LEVELS, SING_LEVEL, VoiceTracker, buildSing } from '../src/renderer/js/sing.js';

let passed = 0;
const test = (name, fn) => {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
};
const HOP = 0.01;
/** A singer's line: at(t) → note or null. */
function track(seconds, at) {
  const n = Math.round(seconds / HOP);
  const midi = new Float32Array(n).fill(NaN);
  const clear = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const m = at(i * HOP);
    if (m !== null) (midi[i] = m), (clear[i] = 0.9);
  }
  return { t0: 0, hop: HOP, midi, clear };
}
const words = (list) => list.map(([t, d], i) => ({ t, d, line: 0, text: `w${i}`, p: null, c: null }));
/** A tune over a few lines, one word every half second. */
const TUNE = [60, 62, 64, 65, 67, 65, 64, 62, 60, 64, 67, 72, 71, 67, 64, 60];
function tune(lines = 8) {
  const raw = [];
  for (let l = 0; l < lines; l++) for (let k = 0; k < 8; k++) raw.push({ time: 2 + l * 5 + k * 0.5, length: 0.45, note: 60, text: `la${k === 7 ? '+' : ''}`, line: l });
  const song = buildSing(raw.map((x) => ({ ...x, t: x.time, d: x.length })));
  const syl = [];
  const L = [];
  for (let l = 0; l < lines; l++) {
    L.push({ from: l * 8, to: l * 8 + 8, t0: 2 + l * 5, t1: 2 + l * 5 + 3.95 });
    for (let k = 0; k < 8; k++) syl.push({ t: 2 + l * 5 + k * 0.5, d: 0.45, text: 'la', line: l, p: TUNE[(l * 8 + k) % 16], c: null });
  }
  return { syl, lines: L, song };
}
/** Somebody sings it: key and lag are theirs. Returns the judge and the help. */
function sung(level, { key = 0, lag = 0.1, off = 0.2, silent = false, flat = null, turned = false } = {}) {
  const T = tune();
  const j = new SingJudge(T.syl, T.lines, level);
  const help = new SingHelp();
  const vt = new VoiceTracker();
  let look = 0;
  for (let t = 0; t < 45; t += 1 / 60) {
    const s = silent ? null : T.syl.find((x) => t - lag >= x.t && t - lag < x.t + x.d);
    const p = s && (flat ?? (turned ? T.syl[(T.syl.indexOf(s) * 5 + 3) % 16].p : s.p));
    const v = vt.push(t, s ? p - 12 + key + off * Math.sin(s.t * 5) : null, s ? 0.2 : 0);
    help.push(t, v.voiced && !v.carried ? v.midi : null);
    if (t > look + 1) (look = t), help.look(T.syl);
    j.key = SING_LEVELS[level].ownKey ? help.key : 0;
    j.push(t - help.delay, v);
    j.tick(t - help.delay);
  }
  j.tick(Infinity);
  return { j, help };
}

test('steady notes with vibrato and scoops come out as the notes meant', () => {
  const seq = [60, 64, 67, 65];
  const syl = words(seq.map((_, i) => [1 + i * 0.6, 0.55]));
  const { words: out } = singNotes(track(5, (t) => {
    const i = Math.floor((t - 1) / 0.6);
    if (i < 0 || i > 3 || t - 1 - i * 0.6 > 0.55) return null;
    const into = t - 1 - i * 0.6;
    return seq[i] + 0.35 * Math.sin(t * 36) - 1.5 * Math.exp(-into / 0.04);
  }), syl);
  assert.deepEqual(out.map((w) => Math.round(w.n[0].p)), seq);
  assert.ok(out.every((w) => w.n.length === 1), 'one note a word, no squiggles');
});
test('a word over three notes: Easy asks for one, Hard for all of them', () => {
  const syl = words([[1, 1.2]]);
  const tr = track(4, (t) => (t < 1 || t > 2.2 ? null : t < 1.4 ? 60 : t < 1.8 ? 64 : 62));
  const read = readPart(tr, syl, [{ from: 0, to: 1, t0: 1, t1: 2.2 }]);
  assert.equal(read[0].n.length, 3);
  const full = [{ ...syl[0], ...read[0], t: 1, d: 1.2, line: 0 }];
  assert.equal(forLevel(full, 'easy')[0].c, null);
  assert.ok(forLevel(full, 'hard')[0].c.length >= 4);
});
test('one word an octave away from its neighbours comes back to them; a high chorus stays high', () => {
  const s = (p, line = 0) => ({ p, line, t: 0, d: 1, n: [{ t: 0, d: 1, p }], c: null });
  assert.deepEqual(nearer([s(60), s(74), s(63)]).map((x) => x.p), [60, 62, 63]);
  assert.deepEqual(nearer([s(60), s(62), ...[72, 74, 76, 74].map((p) => s(p))]).map((x) => x.p), [60, 62, 72, 74, 76, 74]);
  assert.deepEqual(nearer([s(60, 0), s(72, 1), s(74, 1)]).map((x) => x.p), [60, 72, 74]);
});
test('everybody starts on Easy; every level asks for the real notes, and silence is silence', () => {
  assert.equal(SING_LEVEL, 'easy');
  assert.equal(new SingJudge([], []).level, 'easy');
  assert.deepEqual(Object.keys(SING_LEVELS), ['easy', 'medium', 'hard']);
  for (const level of ['easy', 'medium', 'hard']) {
    assert.ok(sung(level, {}).j.accuracy > 0.95, level);
    assert.equal(sung(level, { silent: true }).j.accuracy, 0);
    // one note all the way through, and a tune that isn't this one, don't pass anywhere
    assert.ok(sung(level, { flat: 60 }).j.accuracy < 0.5, `${level}, one note: ${sung(level, { flat: 60 }).j.accuracy}`);
    assert.ok(sung(level, { turned: true }).j.accuracy < 0.55, `${level}, another tune: ${sung(level, { turned: true }).j.accuracy}`);
  }
});
test('four half steps lower and late is still singing it: your key and your timing are found', () => {
  const { j, help } = sung('easy', { key: -4, lag: 0.24 });
  assert.ok(sung('medium', { key: -4, lag: 0.24 }).j.accuracy > 0.8);
  assert.equal(help.key, -4);
  assert.ok(Math.abs(help.delay - 0.24) < 0.07, `the delay found: ${help.delay}`);
  assert.ok(j.accuracy > 0.8, `${j.accuracy}`);
  // Hard asks for the singer's key
  assert.ok(sung('hard', { key: -4, lag: 0.24 }).j.accuracy < 0.4);
});
test('in tune with the singer, the key stays where it is', () => {
  const { j, help } = sung('easy', { lag: 0.05, off: 0.6 });
  assert.equal(help.key, 0);
  assert.ok(j.accuracy > 0.95);
});
test('the higher the level, the closer: the same slightly sour singer scores less each time', () => {
  const at = ['easy', 'medium', 'hard'].map((level) => sung(level, { off: 1.4 }).j.accuracy);
  assert.ok(at[0] > at[1] && at[1] > at[2], at.join(' '));
});
console.log(`singpart: ${passed} passed`);
