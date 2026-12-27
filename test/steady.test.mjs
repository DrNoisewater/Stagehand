/* The one progress bar for the piano's part and the tune to sing. `node test/steady.test.mjs` */
import assert from 'node:assert/strict';
const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
const { Steady, leftWords } = await import('../src/renderer/js/steady.js');

const STEPS = [['chart', 1], ['open', 2], ['reader', 6], ['listen', 60, true], ['bass', 4, true], ['write', 1]];
/** Runs a job whose steps really take `real` seconds; `pieces` reports come from listening. Looks ten times a second. */
function run({ real, pieces = 12, length = 240, first = 1, rest = null, skip = [] }) {
  let t = 0;
  const s = new Steady('test', STEPS, { length, now: () => t });
  const seen = [];
  const look = () => seen.push({ t, ...s.at() });
  const pass = (secs) => {
    for (const end = t + secs; t < end - 1e-9; ) (t = Math.min(end, t + 0.1)), look();
  };
  for (const [id] of STEPS) {
    if (skip.includes(id)) (s.skip(id));
    else {
      s.go(id, null);
      look();
      if (id !== 'listen') pass(real[id]);
      else
        for (let k = 1; k <= pieces; k++) {
          pass((real.listen / pieces) * (k === 1 ? first : 1));
          s.go(id, k / pieces);
          if (rest && k === 3) s.pause(true), pass(rest), s.pause(false);
        }
    }
  }
  s.end();
  return { seen, total: t };
}
const steps = (seen) => seen.slice(1).map((x, i) => x.share - seen[i].share);
const real = { chart: 0.8, open: 2.5, reader: 9, listen: 40, bass: 6, write: 0.6 };

// the first time ever: always moving, never back, no leap
{
  const { seen } = run({ real, first: 2.5 });
  const d = steps(seen);
  assert.ok(d.every((x) => x >= 0), 'never goes back');
  assert.ok(Math.max(...d) < 0.09, `the biggest leap in a tenth of a second: ${Math.max(...d)}`);
  for (let i = 0; i + 50 < seen.length; i++) assert.ok(seen[i + 50].share - seen[i].share > 0.001, `stood still for 5 s at ${seen[i].t.toFixed(1)} s, ${seen[i].step}`);
  assert.ok(seen.at(-1).share < 1, 'not full before it’s done');
}
// the next time: this PC's own times are known, so the bar and the seconds left are close to the truth
{
  const { seen, total } = run({ real });
  let worst = 0;
  for (const x of seen) worst = Math.max(worst, Math.abs(x.share - x.t / total));
  assert.ok(worst < 0.12, `furthest from the truth: ${worst}`);
  const half = seen.find((x) => x.t > total / 2);
  assert.ok(Math.abs(half.left - (total - half.t)) < total * 0.15, `${half.left} s left, really ${total - half.t}`);
  assert.ok(half.says.startsWith('about'), half.says);
}
// a rest (a song playing) doesn't count as work, and a step left out doesn't hold the bar back
{
  const before = JSON.parse(kept.get('stagehand.steady')).test.listen;
  const { seen } = run({ real, rest: 300 });
  const after = JSON.parse(kept.get('stagehand.steady')).test.listen;
  assert.ok(Math.abs(after - before) < before * 0.2, `${before} → ${after}`);
  assert.ok(steps(seen).every((x) => x >= 0));
  const short = run({ real, skip: ['open', 'reader', 'listen'] }).seen;
  assert.ok(steps(short).every((x) => x >= 0) && short.at(-1).share > 0.7);
}
// joined half way (the song was being split already): it isn't mistaken for a very fast split
{
  let t = 0;
  kept.clear();
  const s = new Steady('late', [['split', 100], ['write', 1]], { now: () => t });
  s.go('split', 0.5);
  assert.ok(s.at().share > 0.4 && s.at().share < 0.6, String(s.at().share));
  for (let k = 6; k <= 10; k++) (t += 8), s.go('split', k / 10);
  s.go('write');
  t += 1;
  s.end();
  assert.ok(Math.abs(JSON.parse(kept.get('stagehand.steady')).late.split - 80) < 1);
}
assert.equal(leftWords(33), 'about 30 s left');
assert.equal(leftWords(2), 'almost done');
assert.equal(leftWords(130), 'about 2 min left');
assert.equal(leftWords(null), '');
console.log('steady: ok');
