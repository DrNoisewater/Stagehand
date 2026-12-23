// 4.63.1: how late the song is, from keys pressed with its beats; and the louder/quieter steps. node --test test/songlag.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { beatOf, lagOf, settle, balanceStep, GAP, NEED } from '../src/renderer/js/songlag.js';

const due = Array.from({ length: 16 }, (_, i) => 1000 + i * GAP * 1000);
/** Presses with each beat as it's heard, off by up to `loose` ms. */
function play(late, loose, { skip = [], stray = [] } = {}) {
  let r = 7;
  const R = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
  const lates = [];
  let last = -1;
  for (let i = 0; i < 16; i++) {
    if (skip.includes(i)) continue;
    const b = beatOf(due[i] + late + R() * loose + (stray.includes(i) ? 230 : 0), due);
    if (!b || b.i <= last) continue;
    last = b.i;
    lates.push(b.late);
    const ms = lagOf(lates);
    if (ms != null) return { ms, presses: lates.length };
  }
  return null;
}

test('reads how late the speakers are, from 0 to half a second, pressed as unevenly as people do', () => {
  for (const late of [0, 40, 120, 210, 300, 420, 500]) {
    const r = play(late, 30);
    assert.ok(r && Math.abs(r.ms - late) <= 20, `${late}: ${JSON.stringify(r)}`);
    assert.ok(r.presses <= NEED + 2);
  }
});
test('through a cable: pressing a little ahead of the beat changes nothing; really late speakers still count', () => {
  for (const ahead of [-60, -30, 0, 25]) assert.equal(settle(play(ahead, 20).ms), 0, `${ahead}`);
  assert.equal(settle(180), 180);
});
test('a few missed beats and one bad press don’t matter; pressing anyhow says nothing', () => {
  assert.ok(Math.abs(play(180, 25, { skip: [0, 1, 5], stray: [3] }).ms - 180) <= 25);
  assert.equal(play(200, 330), null);
});
test('one step always makes a difference: up while it can, then the other one down', () => {
  assert.deepEqual(balanceStep({ piano: 0.8, song: 0.85, own: false }, 1), { piano: 0.9, song: 0.85 });
  assert.deepEqual(balanceStep({ piano: 1, song: 0.85, own: false }, 1), { piano: 1, song: 0.75 });
  assert.deepEqual(balanceStep({ piano: 0.8, song: 0.85, own: true }, 1), { piano: 0.8, song: 0.75 });
  assert.deepEqual(balanceStep({ piano: 1, song: 0.75, own: false }, -1), { piano: 1, song: 0.85 });
  assert.deepEqual(balanceStep({ piano: 1, song: 1, own: false }, -1), { piano: 0.9, song: 1 });
  assert.equal(balanceStep({ piano: 1, song: 0.1, own: true }, 1).song, 0.1, 'never to silence');
  assert.equal(balanceStep({ piano: 1, song: 0, own: true }, 1).song, 0, 'a silent song stays silent');
});
