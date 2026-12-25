// "Go to": what typing finds, in what order, and one entry per shortcut.
import assert from 'node:assert';
import { scoreEntry, scoreSong, best } from '../src/renderer/js/jumpmatch.js';
import { SHORTCUTS, keysFor } from '../src/renderer/js/shortcuts.js';

const things = [
  { label: 'Drums', words: ['kit', 'percussion'], boost: 6 },
  { label: 'Play this song on drums', words: ['kit'], boost: 4 },
  { label: 'Drum kit setup', words: ['pads'], boost: 4 },
  { label: 'Mixer: volumes and speakers', words: ['volume', 'headphones'], boost: 4 },
  { label: 'Practice speed', words: ['slow down', 'tempo'], boost: 4 },
  { label: 'Repeat this section', words: ['loop'], boost: 4 },
  { label: 'Tuner', words: ['in tune'], boost: 4 },
  { label: 'Quest headset', words: ['vr'], boost: 2 },
  { label: 'Sing this song', words: ['mic', 'karaoke'], boost: 4 },
  { label: 'Tones', words: ['presets'], boost: 6 },
];
const found = (q) => best(things.map((t) => ({ ...t, score: scoreEntry(t, q) })), []).map((t) => t.label);

assert.equal(found('drum')[0], 'Drums');
assert.equal(found('drum').length, 3);
assert.equal(found('drmus')[0], 'Drums', 'a swapped letter still finds it');
for (const [q, label] of [['volume', 'Mixer: volumes and speakers'], ['speakers', 'Mixer: volumes and speakers'], ['speeker', 'Mixer: volumes and speakers'], ['mic', 'Sing this song'], ['slow down', 'Practice speed'], ['loop', 'Repeat this section'], ['tuner', 'Tuner'], ['vr', 'Quest headset'], ['play on drums', 'Play this song on drums']])
  assert.equal(found(q)[0], label, q);
assert.deepEqual(found('zzzz'), []);

const songs = Array.from({ length: 12 }, (_, i) => ({ title: `Drum song ${i}`, artist: 'Someone' }));
assert.ok(scoreSong({ title: 'Enter Sandman', artist: 'Metallica' }, 'metalica') > 0, 'a typo finds a song');
const mixed = best(things.map((t) => ({ ...t, score: scoreEntry(t, 'drum') })), songs.map((s) => ({ label: s.title, score: scoreSong(s, 'drum') })));
assert.equal(mixed.length, 8);
assert.ok(mixed.some((x) => x.label === 'Drum kit setup'), 'songs don’t crowd the rest out');

assert.equal(new Set(SHORTCUTS.map((s) => s.id)).size, SHORTCUTS.length, 'every shortcut id is used once');
assert.ok(SHORTCUTS.every((s) => s.keys && s.label && s.where));
assert.equal(keysFor('goto'), 'Ctrl K');
console.log('jumpbox ok');
