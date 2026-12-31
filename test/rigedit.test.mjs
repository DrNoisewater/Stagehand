// The Tones bench and The Lab change a rig with the same rules (rigedit.js): add, swap, take off, undo, what changed.
import assert from 'node:assert/strict';
import { addPiece, removePiece, samePiece, makeHistory, soundOf, freshPieces, changesInWords, orderedGear } from '../src/renderer/js/rigedit.js';

const G = (slot, key, order, knobs = {}) => ({ slot, key, order, knobs });
const tone = { gear: [G('pre', 'Pedal_A', 0), G('amp', 'Amp_X', 1, { Gain: 40 }), G('cab', 'Cab_Y_57_Cone', 2, { 'Mic Dist': 3 })], autoCab: true };
const pedal = (key, slot = 'pre') => ({ key, t: 'pedal', slot, name: key });
const after = (t, r) => ({ ...t, ...r.patch });
const keys = (t) => orderedGear(t).map((g) => g.key);

const added = after(tone, addPiece(tone, pedal('Pedal_B')));
assert.deepEqual(keys(added), ['Pedal_A', 'Pedal_B', 'Amp_X', 'Cab_Y_57_Cone']);
assert.deepEqual(keys(tone), ['Pedal_A', 'Amp_X', 'Cab_Y_57_Cone'], 'the tone handed in is left alone');

const amp = addPiece(tone, { key: 'Amp_Z', t: 'amp', slot: 'amp' });
assert.deepEqual(keys(after(tone, amp)), ['Pedal_A', 'Amp_Z', 'Cab_Y_57_Cone'], 'an amp swaps, there is only one');
const cab = { key: 'Cab_Q', t: 'cab', slot: 'cab', keys: { '57|Cone': 'Cab_Q_57_Cone' }, defaultKey: 'Cab_Q_57_Cone' };
const newCab = after(tone, addPiece(tone, cab));
assert.equal(newCab.autoCab, false);
assert.deepEqual(newCab.gear[2].knobs, { 'Mic Dist': 3 }, 'the mic stays where you put it');
assert.ok(samePiece(cab, newCab.gear[2]));

const swapped = after(added, addPiece(added, pedal('Pedal_C'), { replace: 1 }));
assert.deepEqual(keys(swapped), ['Pedal_A', 'Pedal_C', 'Amp_X', 'Cab_Y_57_Cone'], 'a swap takes the same spot');

assert.equal(removePiece(tone, 1), null, 'the amp only swaps');
assert.deepEqual(removePiece(tone, 0).gear.map((g) => g.key), ['Amp_X', 'Cab_Y_57_Cone']);

let full = { gear: [G('amp', 'Amp_X', 50)] };
for (let i = 0; i < 12; i++) full = after(full, addPiece(full, pedal(`Pedal_${i}`)));
assert.ok(addPiece(full, pedal('Pedal_more')).full);

assert.deepEqual([...freshPieces(tone, added)], [1]);
assert.equal(freshPieces(tone, tone).size, 0);

const turned = { ...swapped, gear: swapped.gear.map((g) => (g.key === 'Amp_X' ? { ...g, knobs: { Gain: 62 } } : g)) };
assert.deepEqual(changesInWords(tone, turned), ['+ Pedal_C', 'Gain 40 → 62']);
assert.deepEqual(changesInWords(tone, after(tone, amp)), ['Amp_X → Amp_Z']);
assert.deepEqual(changesInWords(added, swapped), ['Pedal_B → Pedal_C']);
assert.deepEqual(changesInWords(added, tone), ['− Pedal_B']);
assert.deepEqual(changesInWords(tone, { ...tone, gear: [{ ...tone.gear[0], bypass: true }, ...tone.gear.slice(1)] }), ['Pedal_A off']);
assert.deepEqual(changesInWords(tone, tone), []);

const h = makeHistory();
h.push('a', '', 0);
h.push('b', 'knob', 10);
h.push('c', 'knob', 500); // the same knob, still turning: one step
assert.equal(h.undo('d'), 'b');
assert.equal(h.redo('b'), 'd');
assert.equal(h.undo('d'), 'b');
assert.equal(h.undo('b'), 'a');
assert.equal(h.undo('a'), null);
h.clear();
assert.ok(!h.canUndo && !h.canRedo);
assert.equal(soundOf({ ...tone, name: 'x' }), soundOf(tone), 'a name is not sound');
console.log('rigedit: add, swap, take off, undo and what changed passed');
