// 4.65: what a song still waits for, as the piano's card and the headset show it (src/renderer/js/prep.js).
import assert from 'node:assert/strict';
import { prepOf, stepSays } from '../src/renderer/js/prep.js';

const song = { id: 's1', title: 'Song', artist: 'Band' };
const ids = (p) => p.steps.map((s) => `${s.id}:${s.state}`).join(' ');
const piano = (o = {}) => ({ on: true, pct: null, doing: '', ...o });

assert.equal(prepOf(null), null);
assert.equal(prepOf({ phase: 'ready', song }), null, 'nothing in the way');
assert.equal(prepOf({ phase: 'loading', song }).steps[0].id, 'open');
// open, but it isn't known yet whether it's split first: still on its way (the headset must not start counting)
assert.equal(ids(prepOf({ phase: 'ready', deciding: true, song })), 'open:now');

// the guitar: split first, and it may be played without
let p = prepOf({ phase: 'ready', song, split: true, waiting: { state: 'running', progress: 0.5 } }, null, { left: 'about 2 min' });
assert.equal(ids(p), 'open:done stems:now');
assert.equal(p.play, true);
assert.equal(p.left, 'about 2 min');

// the piano: one run through all three, the bar never going back
const run = [
  prepOf({ phase: 'loading', song }, piano()),
  prepOf({ phase: 'ready', song, split: true, waiting: { state: 'queued' } }, piano()),
  prepOf({ phase: 'ready', song, split: true, waiting: { state: 'running', progress: 0.4 } }, piano()),
  prepOf({ phase: 'ready', song, split: true, waiting: { state: 'ready' } }, piano()),
  prepOf({ phase: 'ready', song, split: true }, piano({ pct: 0.05, doing: 'Getting ready to listen' })),
  prepOf({ phase: 'ready', song, split: true }, piano({ pct: 0.9, doing: 'Picking out the tune' })),
];
let last = 0;
for (const x of run) {
  assert.ok(x, 'always something to show');
  assert.ok((x.pct || 0) >= last, `${last} → ${x.pct}`);
  assert.equal(x.play, false);
  last = x.pct || 0;
}
assert.equal(ids(run[2]), 'open:done stems:now part:next');
assert.equal(ids(run[5]), 'open:done stems:done part:now');
assert.equal(stepSays(run[2]), 'Step 1 of 2 · ');
assert.equal(stepSays(run[5]), 'Step 2 of 2 · ');
assert.equal(stepSays(prepOf({ phase: 'ready', song }, piano({ pct: 0.5 }))), '', 'only one thing to do: nothing to count');

// split before: its stems only have to be read, that's part of opening it
assert.equal(ids(prepOf({ phase: 'ready', song, waiting: { state: 'ready' } })), 'open:now');
// a saved part is only opened
assert.match(prepOf({ phase: 'ready', song }, piano({ saved: true })).steps.at(-1).name, /^Opening/);
// failed: why, and the way on is Try again
assert.equal(prepOf({ phase: 'ready', song }, { on: false, failed: 'No' }).failed, 'No');
assert.equal(prepOf({ phase: 'error', error: 'Gone', song }).failed, 'Gone');
// cancelled: the card is gone, also for a song that didn't open
assert.equal(prepOf({ phase: 'error', error: 'Gone', cancelled: true, song }), null);
assert.equal(prepOf({ phase: 'loading', cancelled: true, song }), null);
console.log('prep: ok');
