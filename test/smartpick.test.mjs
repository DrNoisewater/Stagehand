/** The song follows your hands (smartpick.js): what counts as playing an instrument. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// only the counting: the rest of the file needs the page
const src = fs.readFileSync(new URL('../src/renderer/js/smartpick.js', import.meta.url), 'utf8');
const consts = src.slice(src.indexOf('const NEED'), src.indexOf('/** Counts what'));
const cls = src.slice(src.indexOf('export class Hands'), src.indexOf('export const smartPick'));
const { Hands } = await import(`data:text/javascript,${encodeURIComponent(consts + cls)}`);
const play = (kind, notes, gap = 300) => {
  const a = new Hands();
  return notes.map((n, i) => a.hear(kind, n, i * gap)).pop();
};

test('a few different notes are you playing; a bumped key or something lying on the keys isn’t', () => {
  assert.equal(play('piano', [60, 62, 64]), false, 'three notes: not yet');
  assert.equal(play('piano', [60, 62, 64, 65]), true);
  assert.equal(play('piano', [60, 60, 60, 60, 60]), false, 'one key over and over');
  assert.equal(play('piano', [60, 62, 64, 65], 2000), false, 'a note now and then');
  assert.equal(play('drums', [38, 38, 38, 38]), true, 'a drum may be the same one');
  assert.equal(play('guitar', [40, 45, 50, 55]), true);
});
