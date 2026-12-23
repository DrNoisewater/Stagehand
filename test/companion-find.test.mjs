// The headset's search (every song and all the sheet music, best first, typos forgiven, a little each picture), the keys
// you type on, one-press play, and where you were kept for when you come back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SongFinder, findSongs, readSheets } from '../src/companion/findsong.js';
import { menuModel, layout, goTo, goBack, goHome, goFind, typeKey, hit, FOUND } from '../src/companion/menu.js';
import { loadPlace } from '../src/companion/place.js';
import { read } from '../src/companion/leftoff.js';

const songs = [
  { id: 'a', title: 'Enter Sandman', artist: 'Metallica', album: 'Metallica', played: 50, parts: ['lead', 'bass'] },
  { id: 'b', title: 'One', artist: 'Metallica', album: '...And Justice for All', parts: ['lead'] },
  { id: 'c', title: 'Back in Black', artist: 'AC/DC', album: 'Back in Black', played: 90, parts: ['lead', 'rhythm', 'bass', 'vocals'] },
  { id: 'd', title: 'Another One Bites the Dust', artist: 'Queen', album: 'The Game', parts: ['bass'] },
  { id: 'e', title: 'Moonlight Mile', artist: 'The Rolling Stones', album: 'Sticky Fingers', parts: ['lead'] },
];
const sheets = readSheets([
  { id: 'piece:moon', title: 'Moonlight Sonata', artist: 'Beethoven', know: 'films and adverts', level: 'hard' },
  { id: 'piece:elise', title: 'Für Elise', artist: 'Beethoven', know: 'music boxes', level: 'medium' },
]);
const ids = (q, recent = {}) => findSongs(q, songs, sheets, recent).map((s) => s.id);

test('search: songs and sheet music together, best first, typos and run-together names forgiven', () => {
  assert.deepEqual(ids('one').slice(0, 2), ['b', 'd'], 'the one called that first');
  assert.deepEqual(ids('metalica'), ['a', 'b']);
  assert.deepEqual(ids('acdc'), ['c']);
  assert.deepEqual(ids('black acdc'), ['c'], 'in any order');
  assert.deepEqual(ids('moonlight').sort(), ['e', 'piece:moon']);
  assert.deepEqual(ids('fur elise'), ['piece:elise'], 'no accents on these keys');
  assert.deepEqual(ids('sheet music').sort(), ['piece:elise', 'piece:moon']);
  assert.deepEqual(ids('music box'), ['piece:elise'], 'what people know it from');
  assert.deepEqual(ids('zzzzqq'), []);
});

test('nothing typed: what you played last, in the headset or on the PC', () => {
  assert.deepEqual(ids(''), ['c', 'a']);
  assert.deepEqual(ids('', { 'piece:moon': 100 }), ['piece:moon', 'c', 'a']);
});

test('a big library is searched a little at a time', () => {
  const many = Array.from({ length: 400 }, (_, i) => ({ id: `s${i}`, title: `Song ${i}`, artist: 'Band', album: '' }));
  const none = [];
  const f = new SongFinder();
  f.ask('song 399', many, none, {});
  let t = 0;
  let steps = 0;
  while (!f.step(1, () => (t += 0.5))) assert.ok(++steps < 200);
  assert.ok(steps > 3, `${steps} pictures`);
  assert.equal(f.list[0].id, 's399');
  const v = f.version;
  f.ask('Song 399 ', many, none, {});
  assert.equal(f.step(), false, 'the same again is no new search');
  f.forget();
  f.ask('song 1', many, none, {});
  while (!f.step());
  assert.ok(f.version > v && f.list[0].id === 's1');
});

const ctx = (more = {}) => ({ list: songs, found: songs, sheets: true, songId: 'a', title: 'Enter Sandman', artist: 'Metallica', playing: false, pos: 83, len: 300, parts: [], speed: 1, prefs: loadPlace(''), canPassthrough: true, ...more });

test('the keys: typing, taking back, digits, and Back leaves the search as it was', () => {
  const m = menuModel();
  goFind(m);
  for (const k of ['B', 'L', 'space', 'space', 'A']) typeKey(m, k);
  assert.equal(m.q, 'bl a');
  typeKey(m, 'del');
  typeKey(m, '123');
  assert.ok(layout(m, ctx()).some((b) => b.id === 'key:7') && !layout(m, ctx()).some((b) => b.id === 'key:Q'));
  typeKey(m, '7');
  assert.equal(m.q, 'bl 7');
  m.ftop = 2;
  goTo(m, { tab: 'play' });
  goBack(m);
  assert.deepEqual([m.tab, m.search, m.q, m.ftop], ['songs', true, 'bl 7', 2]);
  typeKey(m, 'clear');
  assert.deepEqual([m.q, m.ftop], ['', 0]);
  for (let i = 0; i < 90; i++) typeKey(m, 'X');
  assert.equal(m.q.length, 40);
  goHome(m);
  assert.equal(m.search, false);
});

test('every song has its ▶, in the list and in the search; what’s opening starts by itself', () => {
  const m = menuModel();
  assert.ok(layout(m, ctx()).some((b) => b.id === 'go:c') && layout(m, ctx()).some((b) => b.id === 'nav:find'));
  goFind(m);
  const b = layout(m, ctx());
  assert.equal(b.filter((x) => x.id.startsWith('go:')).length, FOUND);
  assert.match(layout({ ...m, q: 'xyz' }, ctx({ found: [] })).find((x) => x.id === 'none').label, /xyz/);
  assert.match(layout({ ...menuModel(), tab: 'play' }, ctx({ quick: true })).find((x) => x.id === 'play').sub, /by itself/);
});

test('the way back into a song is never called Resume (the headset has a button of that name)', () => {
  const pages = [menuModel(), { ...menuModel(), tab: 'play' }, { ...menuModel(), search: true }, { ...menuModel(), card: 'back' }, { ...menuModel(), card: 'check', after: 'resume' }];
  for (const m of pages) for (const b of layout(m, ctx({ room: { state: 'check' } }))) assert.doesNotMatch(`${b.label} ${b.sub || ''}`, /resume/i);
  // the PC was started again and has nothing open: what you played last is still one press away
  const held = { songId: null, title: '', pos: 0, held: { id: 'c', title: 'Back in Black', pos: 62 } };
  const card = layout({ ...menuModel(), card: 'back' }, ctx(held));
  assert.match(card.map((b) => b.sub).join(), /Back in Black · 1:02/);
  const go = layout(menuModel(), ctx(held)).find((b) => b.id === 'nav:resume');
  assert.ok(!go.off && hit([go], go.x + 5, go.y + 5));
});

test('where you were is kept, and rubbish or a week ago is not', () => {
  const now = 1e12;
  const left = { at: now - 60e3, inVr: true, song: { id: 'c', title: 'Back in Black', artist: 'AC/DC', len: 255, pos: 62.5 }, menu: { tab: 'songs', search: true, q: 'black', ftop: 1, top: 'x', evil: 1 } };
  const got = read(JSON.stringify(left), now);
  assert.equal(got.song.pos, 62.5);
  assert.equal(got.inVr, true);
  assert.deepEqual(got.menu, { tab: 'songs', search: true, q: 'black', ftop: 1 });
  const next = read(JSON.stringify({ ...left, at: now - 20 * 3600e3 }), now);
  assert.deepEqual([next.inVr, next.menu, next.song.id], [false, {}, 'c'], 'the next day: the song, but your songs first');
  assert.equal(read(JSON.stringify({ ...left, at: now - 9 * 24 * 3600e3 }), now).song, null);
  for (const t of ['', 'nope', '3', '{"at":1}']) assert.equal(read(t, now).song, null);
});
