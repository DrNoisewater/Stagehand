// Encore's clues: when he may tell one, and where you keep stopping (cluerules.js). And naming a tone (tonename.js).
import assert from 'node:assert';
import { mayTell, stuckAt } from '../src/renderer/js/cluerules.js';
import { NAME_MAX, nameProblem, suggestName } from '../src/renderer/js/tonename.js';

const now = 1e12;
const min = 60000;
assert.equal(mayTell({}, 'a', now), true);
assert.equal(mayTell({ last: now - 3 * min }, 'a', now), false, 'not two within ten minutes');
assert.equal(mayTell({ last: now - 11 * min, told: { a: 1 } }, 'a', now), true, 'missed once: he tries again');
assert.equal(mayTell({ last: now - 11 * min, told: { a: 2 } }, 'a', now), false, 'told, or turned away twice: never again');
assert.equal(mayTell({ last: now + 60 * min }, 'a', now), true, 'a clock set back doesn’t silence him');

const at = (...list) => list.map(([s, ago]) => ({ at: s, t: now - ago }));
assert.equal(stuckAt([], now), null);
assert.equal(stuckAt(at([40, 9000], [41, 5000]), now), null, 'twice is nothing');
assert.equal(stuckAt(at([42, 30000], [80, 20000], [40, 9000], [41, 0]), now), 40, 'three stops at one spot, from its start');
assert.equal(stuckAt(at([42, 30000], [60, 9000], [80, 0]), now), null, 'three stops all over the song');
assert.equal(stuckAt(at([42, 9 * min], [40, 8 * min], [41, 0]), now), null, 'long ago doesn’t count');

const mine = [{ id: '1', name: 'Muddy Fuzz' }, { id: '2', name: 'Clean' }];
for (const bad of ['', '   ', 'My tone', 'my tone 2', 'Default', 'muddy  FUZZ', 'x'.repeat(NAME_MAX + 1)]) assert.ok(nameProblem(bad, mine), `“${bad}” is sent back`);
for (const good of ['Lead', 'Muddy Fuzz 2', 'x'.repeat(NAME_MAX)]) assert.equal(nameProblem(good, mine), '', `“${good}” is fine`);
assert.equal(nameProblem('Muddy Fuzz', mine, '1'), '', 'a tone may keep its own name');
assert.equal(suggestName('Smells Like Teen Spirit (Live) · Lead', mine), 'Smells Like Teen Spirit', 'cut at a word');
assert.equal(suggestName('Muddy Fuzz', mine), 'Muddy Fuzz 2');
assert.equal(suggestName('My tone', mine), '', 'nothing good to offer: you name it');
for (const s of ['A very long tone name indeed, honestly', 'Superlongunbrokentonenamethatgoeson', 'Clean']) assert.equal(nameProblem(suggestName(s, mine), mine), '', `what’s offered for “${s}” can be saved`);
console.log('clues: ok');
