// The map of Settings: old addresses still lead somewhere, ids are one of a kind. `node test/settingsmap.test.mjs`
import assert from 'node:assert/strict';
import { PAGES, ADDRESS, SETTINGS, resolve, find } from '../src/renderer/js/settingsmap.js';

const pages = new Set(PAGES.map(([k]) => k));
assert.equal(pages.size, 8);
for (const old of ['library', 'appearance', 'display', 'guitar', 'amps', 'playback', 'stems', 'saving', 'storage', 'quest', 'about']) {
  assert.ok(ADDRESS[old], `${old} has a new home`);
  assert.ok(pages.has(resolve(old).page), `${old} leads to a page`);
}
assert.equal(resolve('display', 'highway').page, 'highway');
assert.equal(resolve('encore').page, 'look');
assert.equal(resolve('nothing').page, 'sound');
const ids = SETTINGS.map((s) => s.id);
assert.equal(new Set(ids).size, ids.length, 'ids are one of a kind');
for (const s of SETTINGS) assert.ok(pages.has(s.page) && s.pageName && s.label && s.say && s.words, s.id);
assert.ok(find('speakers').some((s) => s.id === 'late-speakers'));
assert.deepEqual(find(''), []);
console.log('settings map: ok');
