'use strict';
/**
 * Hear it first: a wrong song must never play. The rules on trimmed real answers from Deezer's
 * search (and a few made up), and the fetching with a pretend network: no network here.
 */
const assert = require('assert');
const { judge } = require('../src/main/core/hearmatch');
const { HearIt, allowed, deezerPage } = require('../src/main/services/hearit');

const ok = (m) => console.log(`  ok  ${m}`);
const row = (artist, title, album, duration, preview = 'https://cdnt-preview.dzcdn.net/a.mp3') => ({ title, artist: { name: artist }, album: { title: album }, duration, preview, link: 'https://www.deezer.com/track/1' });
const want = (artist, title, album, seconds) => ({ artist, title, album, length: seconds ? seconds * 1000 : null });

const one = [
  row('Metallica', "One (Live - Seattle '89)", '...And Justice for All (Remastered Deluxe Box Set)', 567),
  row('Metallica', 'One (Radio Edit)', '...And Justice for All (Remastered Deluxe Box Set)', 302),
  row('Metallica', 'One (November 1987 Demo)', '...And Justice for All (Remastered Deluxe Box Set)', 427),
  row('Metallica', 'One (Remastered)', '...And Justice for All (Remastered)', 446),
];
let r = judge(want('Metallica', 'One', '...And Justice for All', 447), one);
assert.deepStrictEqual([r.verdict, r.seconds, r.same.album, r.same.length], ['sure', 446, true, 'same']);
ok('the studio song among live, edit and demo takes; a remaster counts as the same');
r = judge(want('Metallica', 'One', '...And Justice for All', 447), one.slice(0, 1));
assert.strictEqual(r.verdict, 'unsure');
assert.strictEqual(r.clip, '');
assert.strictEqual(r.why, 'I found a live version, 9:27. Yours is 7:27.');
ok('only a live one: silent, and says so');

assert.strictEqual(judge(want('U2', 'One', 'Achtung Baby', 276), one).verdict, 'none');
const tribute = [row('Celtic Pink Floyd', 'Another Brick in the Wall (Part 2)', 'Celtic Pink Floyd', 238), row('Fee Waybill', 'Another Brick In The Wall Part 2 (Cover Version)', 'The Wall', 239)];
assert.strictEqual(judge(want('Pink Floyd', 'Another Brick in the Wall, Part 2', 'The Wall', 239), tribute).verdict, 'none');
assert.strictEqual(judge(want('Pink Floyd', 'Another Brick in the Wall, Part 2', 'The Wall', 239), [row('Pink Floyd', 'Another Brick in the Wall, Pt. 2', 'The Wall', 238)]).verdict, 'sure');
assert.strictEqual(judge(want('Pink Floyd', 'Another Brick in the Wall, Part 2', 'The Wall', 239), [row('Pink Floyd', 'Another Brick in the Wall, Pt. 1', 'The Wall', 238)]).verdict, 'none');
ok('same title by others and covers never count; "Part 2" is "Pt. 2", not Part 1');

const girl = [row('Nirvana', 'About A Girl (Live)', 'MTV Unplugged In New York', 217), row('Nirvana', 'About A Girl', 'Bleach (Deluxe Edition)', 168), row('Nirvana', 'About A Girl (Live at Pine Street Theatre)', 'Bleach (Deluxe Edition)', 147)];
r = judge(want('Nirvana', 'About a Girl', 'MTV Unplugged in New York', 217), girl);
assert.deepStrictEqual([r.verdict, r.seconds], ['sure', 217]);
r = judge(want('Nirvana', 'About a Girl', 'Bleach', 168), girl);
assert.deepStrictEqual([r.verdict, r.seconds], ['sure', 168]);
assert.strictEqual(judge(want('Nirvana', 'About a Girl', 'MTV Unplugged in New York', 217), [row('Nirvana', 'About A Girl (Live)', 'Live at Reading', 217)]).verdict, 'unsure');
assert.strictEqual(judge(want('Eric Clapton', 'Layla', 'Unplugged', 289), [row('Eric Clapton', 'Layla (Acoustic Live)', 'Unplugged (Live)', 289)]).verdict, 'sure');
assert.strictEqual(judge(want('Toto', 'Africa', 'Toto IV', 295), [row('Toto', 'Africa', 'Toto IV (Live)', 295)]).verdict, 'unsure');
ok('a live album wants its own live take; a studio song never gets a live one');

const africa = [row('TOTO', 'Africa', '80s 100 Hits', 263), row('Toto', 'Africa', 'Toto IV', 296)];
assert.strictEqual(judge(want('Toto', 'Africa', 'Toto IV', 295), africa.slice(0, 1)).verdict, 'unsure');
assert.strictEqual(judge(want('Toto', 'Africa', '', 295), africa).verdict, 'sure');
assert.strictEqual(judge(want('Toto', 'Africa', 'Toto IV', 0), africa.slice(1)).verdict, 'sure');
assert.strictEqual(judge(want('Toto', 'Africa', 'Toto IV', 0), africa).verdict, 'unsure');
assert.strictEqual(judge(want('Toto', 'Africa', '', 0), africa.slice(1)).verdict, 'unsure');
assert.strictEqual(judge(want('Toto', 'Africa', 'Hydra', 0), africa.slice(1)).verdict, 'unsure');
ok('length: 6 s on the same album, 3 s elsewhere; unknown needs the album and no disagreement');

r = judge(want('Toto', 'Africa', 'Toto IV', 295), [row('Toto', 'Africa', 'Toto IV', 296, '')]);
assert.deepStrictEqual([r.verdict, r.why], ['unsure', 'The right one has no clip.']);
assert.strictEqual(judge(want('Toto', 'Africa', 'Toto IV', 295), [row('Toto', 'Africa (Reprise)', 'Toto IV', 295)]).verdict, 'unsure');
assert.strictEqual(judge(want('Cream', 'Crossroads', 'Wheels of Fire', 253), [row('Cream', 'Crossroads (Mono Single Version / Remastered 2026)', 'Wheels Of Fire (Expanded Deluxe Edition)', 256)]).verdict, 'sure');
assert.strictEqual(judge(want('Tenacious D', 'Tribute', 'Tenacious D', 248), [row('Tenacious D', 'Tribute (1995 Demo Version)', 'Tenacious D', 248)]).verdict, 'unsure');
ok('no clip, unknown extras and demos are not sure; harmless notes are');

assert(allowed('https://api.deezer.com/search?q=x') && allowed('https://cdnt-preview.dzcdn.net/a.mp3'));
for (const bad of ['file:///etc/passwd', 'https://evil.com/a.mp3', 'https://dzcdn.net.evil.com/a', 'https://evildzcdn.net/a', 'https://api.deezer.com@evil.com/a', 'https://api.deezer.com:8080/a', 'data:audio/mp3,a', '']) assert(!allowed(bad), bad);
assert.strictEqual(deezerPage('https://www.deezer.com/track/1'), 'https://www.deezer.com/track/1');
assert.strictEqual(deezerPage('https://evil.com/track/1'), '');
ok('only Deezer’s own addresses');

const reply = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, headers: new Map(), arrayBuffer: async () => new Uint8Array(body).buffer });
const service = (answers) => {
  const asked = [];
  const waits = [];
  let time = 1e6;
  const h = new HearIt({
    userAgent: 'test',
    now: () => time,
    wait: async (ms) => (waits.push(ms), (time += ms)),
    fetchImpl: async (url) => {
      asked.push(url);
      const a = answers.shift();
      if (a instanceof Error) throw a;
      return a;
    },
  });
  return { h, asked, waits, later: (ms) => (time += ms) };
};

(async () => {
  const song = { artist: 'Toto', title: 'Africa', album: 'Toto IV', length: 295000 };
  const quota = reply({ error: { code: 4 } });
  const good = reply({ data: [africa[1]] });
  let s = service([quota, good]);
  assert.strictEqual((await s.h.find(song)).verdict, 'sure');
  assert(s.waits.includes(2000) && s.asked.length === 2);
  assert.strictEqual((await s.h.find(song)).verdict, 'sure');
  assert.strictEqual(s.asked.length, 2);
  ok('"busy" gets one more go after 2 s, and an answer is remembered');

  s = service([quota, quota]);
  assert.strictEqual((await s.h.find(song)).verdict, 'busy');
  s = service([new Error('no network')]);
  assert.strictEqual((await s.h.find(song)).verdict, 'offline');
  ok('busy twice and offline say so');

  s = service([reply({ data: [] }), reply({ data: [africa[1]] }), good, reply({ data: [] })]);
  assert.strictEqual((await s.h.find(song)).verdict, 'sure');
  assert(decodeURIComponent(s.asked[1]).endsWith('artist:"Toto" track:"Africa"'));
  s.later(11 * 60 * 1000);
  await s.h.find(song);
  assert.strictEqual(s.asked.length, 3);
  ok('a second, stricter search when the first isn’t sure; asked again after 10 minutes');

  s = service([reply([1, 2, 3])]);
  assert.strictEqual((await s.h.clip('https://cdnt-preview.dzcdn.net/a.mp3')).byteLength, 3);
  await assert.rejects(s.h.clip('https://example.com/a.mp3'), /Not a Deezer/);
  s = service([reply(new Array(3 * 1024 * 1024 + 1).fill(0))]);
  await assert.rejects(s.h.clip('https://cdnt-preview.dzcdn.net/a.mp3'), /too big/);
  assert.strictEqual(s.asked.length, 1);
  ok('the clip comes as bytes; other hosts and big files are refused');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
