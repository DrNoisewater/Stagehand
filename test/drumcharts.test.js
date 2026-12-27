'use strict';
/** Community drum charts: reading them and finding them (made-up files, pretend web). */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sngIndex, sngUnmask, parseNotes } = require('../src/main/core/drumchart');
const { DrumCharts, SITE } = require('../src/main/services/drumcharts');

// ----------------------------------------------------------- made-up files --
const u32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
const u64 = (n) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
};
const str = (s) => Buffer.concat([u32(Buffer.byteLength(s)), Buffer.from(s)]);
const mask = Buffer.from('0123456789abcdef');

function sng(files, meta = {}) {
  const pairs = Object.entries(meta).map(([k, v]) => Buffer.concat([str(k), str(String(v))]));
  const m = Buffer.concat([u64(pairs.length), ...pairs]);
  const listLen = 8 + files.reduce((n, [name]) => n + 1 + name.length + 16, 0);
  let offset = 26 + 8 + m.length + 8 + listLen + 8;
  const entries = [];
  const data = [];
  for (const [name, body] of files) {
    entries.push(Buffer.from([name.length]), Buffer.from(name), u64(body.length), u64(offset));
    data.push(sngUnmask(body, mask)); // masking is its own reverse
    offset += body.length;
  }
  const all = Buffer.concat(data);
  return Buffer.concat([Buffer.from('SNGPKG'), u32(1), mask, u64(m.length), m, u64(listLen), u64(files.length), ...entries, u64(all.length), all]);
}

const varlen = (n) => {
  const out = [n & 0x7f];
  while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80);
  return Buffer.from(out);
};
/** events: [[tick, Buffer]] */
function track(events) {
  let last = 0;
  const parts = [];
  for (const [tick, bytes] of [...events].sort((a, b) => a[0] - b[0])) {
    parts.push(varlen(tick - last), bytes);
    last = tick;
  }
  parts.push(Buffer.from([0, 0xff, 0x2f, 0]));
  const body = Buffer.concat(parts);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(body.length);
  return Buffer.concat([Buffer.from('MTrk'), len, body]);
}
const meta = (type, data) => Buffer.concat([Buffer.from([0xff, type]), varlen(data.length), Buffer.from(data)]);
const tempo = (bpm) => {
  const n = Math.round(60000000 / bpm);
  return meta(0x51, [n >> 16, (n >> 8) & 255, n & 255]);
};
const hit = (tick, key, vel = 100, len = 10) => [
  [tick, Buffer.from([0x99, key, vel])],
  [tick + len, Buffer.from([0x89, key, 0])],
];
const mid = (drums, name = 'PART DRUMS') =>
  Buffer.concat([
    Buffer.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 2, 1, 0xe0]), // 480 ticks a beat
    track([[0, tempo(120)], [960, tempo(60)]]),
    track([[0, meta(0x03, name)], ...drums]),
  ]);

const pieces = (r) => r.notes.map((n) => n.p);

// -------------------------------------------------------------------- .mid --
const song = mid([
  [0, meta(0x01, '[ENABLE_CHART_DYNAMICS]')],
  ...hit(0, 96),
  ...hit(0, 95), // double kick with the kick: one
  ...hit(240, 95),
  ...hit(480, 97, 1),
  ...hit(480, 98, 127),
  ...hit(960, 99),
  ...hit(1440, 100),
  ...hit(1900, 110, 100, 200), // tom marks
  ...hit(1900, 111, 100, 200),
  ...hit(1900, 112, 100, 200),
  ...hit(1920, 98),
  ...hit(1920, 99),
  ...hit(1920, 100),
  [2400, meta(0x01, '[mix 3 drums0d]')],
  ...hit(2400, 97),
  ...hit(2400, 98),
  [2880, meta(0x01, '[mix 3 drums0]')],
  ...hit(2880, 97),
  ...hit(1000, 84), // easier level: ignored
]);
const r = parseNotes('notes.mid', song, { delay: '100' });
assert.deepStrictEqual(pieces(r), ['kick', 'kick', 'snare', 'hat', 'ride', 'crash', 'tom1', 'tom2', 'floor', 'hat', 'snare', 'snare']);
assert.strictEqual(r.pro, true);
// 120 bpm for two beats, then 60
assert.deepStrictEqual(r.notes.map((n) => n.t), [0.1, 0.35, 0.6, 0.6, 1.1, 2.1, 3.1, 3.1, 3.1, 4.1, 4.1, 5.1]);
assert.deepStrictEqual(r.notes[2], { t: 0.6, p: 'snare', v: 0.3, g: true });
assert.deepStrictEqual(r.notes[3], { t: 0.6, p: 'hat', v: 1, a: true });
assert.deepStrictEqual(r.beats.slice(0, 6), [
  { t: 0.1, m: 0 },
  { t: 0.6, m: -1 },
  { t: 1.1, m: -1 },
  { t: 2.1, m: -1 },
  { t: 3.1, m: 1 },
  { t: 4.1, m: -1 },
]);
assert.strictEqual(parseNotes('notes.mid', mid(hit(0, 98), 'PART REAL_DRUMS_PS')).pro, false);
// no toms in the whole part, so nothing marked: song.ini says whether it's a pro chart
const tomless = parseNotes('notes.mid', mid(hit(0, 98), 'PART REAL_DRUMS_PS'), { pro_drums: 'True' });
assert.strictEqual(tomless.pro, true);
assert.deepStrictEqual(pieces(tomless), ['hat']);
assert.strictEqual(parseNotes('notes.mid', mid(hit(0, 98), 'PART REAL_DRUMS_PS'), { pro_drums: 'False' }).pro, false);

// ------------------------------------------------------------------ .chart --
const chart = Buffer.from(`\uFEFF[Song]\r
{\r
  Resolution = 192\r
  Offset = 0.5\r
}\r
[SyncTrack]\r
{\r
  0 = TS 3\r
  0 = B 120000\r
  384 = B 60000\r
}\r
[ExpertDrums]\r
{\r
  0 = N 0 0\r
  0 = N 32 0\r
  0 = N 2 0\r
  0 = N 66 0\r
  192 = N 3 0\r
  192 = N 4 0\r
  192 = N 68 0\r
  384 = N 1 0\r
  384 = N 40 0\r
  384 = N 2 0\r
  384 = N 35 0\r
  576 = E mix_3_drums0d\r
  576 = N 1 0\r
  576 = N 2 0\r
}\r
`);
const c = parseNotes('notes.chart', chart);
assert.deepStrictEqual(pieces(c), ['kick', 'hat', 'tom2', 'crash', 'snare', 'tom1', 'hat', 'snare']);
assert.deepStrictEqual(c.notes.map((n) => n.t), [0.5, 0.5, 1, 1, 1.5, 1.5, 2.5, 2.5]);
assert.strictEqual(c.notes[4].g, true);
assert.strictEqual(c.notes[5].a, true);
assert.deepStrictEqual(c.beats.map((b) => b.m).slice(0, 4), [0, -1, -1, 1]);

// ------------------------------------------------------------ damaged files --
const box = sng([['song.ogg', Buffer.alloc(200000, 7)], ['notes.mid', song]], { delay: 0, charter: 'Pat' });
const idx = sngIndex(box);
assert.strictEqual(idx.meta.charter, 'Pat');
assert.ok(sngIndex(box.subarray(0, 40)).need > 40);
assert.throws(() => sngIndex(Buffer.alloc(100)), /damaged/);
const huge = Buffer.from(box);
huge.writeBigUInt64LE(1n << 60n, 26);
assert.throws(() => sngIndex(huge), /damaged/);
assert.throws(() => parseNotes('notes.mid', song.subarray(0, 60)), /damaged/);
assert.throws(() => parseNotes('notes.mid', Buffer.from('nonsense nonsense')), /damaged/);
assert.throws(() => parseNotes('notes.chart', Buffer.from('nonsense')), /damaged/);
for (let i = 14; i < song.length; i += 3) {
  const broken = Buffer.from(song);
  broken[i] = 0xff;
  try {
    parseNotes('notes.mid', broken);
  } catch (err) {
    assert.ok(/chart/.test(err.message), err.message);
  }
}

// ------------------------------------------------------------------ finding --
const md5 = (ch) => ch.repeat(32);
const row = (ch, extra = {}) => ({ md5: md5(ch), name: 'My Song', artist: 'The Band', charter: '<color=#f00>Pat</color>', song_length: 200000, ...extra });
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers });

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drumcharts-'));
  const asked = [];
  const waits = [];
  let answers = [];
  const web = new DrumCharts({
    dir,
    wait: async (t) => waits.push(t),
    fetch: async (url, opts) => {
      asked.push({ url, opts, body: JSON.parse(opts.body) });
      return answers.shift()();
    },
  });

  answers = [
    () => json({}, 503, { 'X-Search-Backoff-Ms': '2500' }),
    () =>
      json({
        data: [
          row('a', { song_length: 209000 }),
          row('b', { song_length: 201000 }),
          row('c', { name: 'My Song (Live)' }),
          row('d', { artist: 'Other' }),
          row('e', { name: 'My Song (Remastered)', song_length: 260000 }),
          row('f', { name: 'My Song (2011 Remaster)', song_length: 205000 }),
          row('9', { song_length: 300000 }), // same names exactly: length may differ
        ],
      }),
  ];
  const q = { title: 'My Song - Remastered 2011', artist: 'Band', seconds: 200 };
  const found = await web.find(q);
  assert.deepStrictEqual(found.map((f) => f.md5[0]), ['b', 'f', 'a']);
  assert.deepStrictEqual(Object.keys(found[0]).sort(), ['artist', 'charter', 'md5', 'name', 'reviewed', 'score', 'seconds', 'video']);
  assert.strictEqual(found[0].charter, 'Pat');
  assert.strictEqual(found[0].reviewed, true);
  assert.deepStrictEqual(waits, [2500]);
  assert.strictEqual(asked[1].url, SITE.search);
  assert.strictEqual(asked[1].opts.headers['User-Agent'], 'Stagehand');
  assert.strictEqual(asked[1].body.name.value, 'My Song');
  assert.strictEqual((await web.find(q)).length, 3); // kept on disk
  assert.strictEqual(asked.length, 2);

  // exact names beat a different length; a live song takes only a live chart
  answers = [() => json({ data: [row('9', { song_length: 300000 }), row('c', { name: 'My Song (Live)' })] })];
  assert.deepStrictEqual((await web.find({ title: 'My Song', artist: 'The Band', seconds: 100 })).map((f) => f.md5[0]), ['9']);
  answers = [() => json({ data: [row('a'), row('c', { name: 'My Song (Live)' })] })];
  assert.deepStrictEqual((await web.find({ title: 'My Song (Live)', artist: 'The Band', seconds: 200 })).map((f) => f.md5[0]), ['c']);

  // nothing found: checked charts, then any; remembered for 14 days
  answers = [() => json({ data: [] }), () => json({ data: [] })];
  const none = { title: 'Nope', artist: 'Nobody', seconds: 10 };
  assert.deepStrictEqual(await web.find(none), []);
  assert.strictEqual(asked[asked.length - 1].body.drumsReviewed, false);
  const before = asked.length;
  assert.deepStrictEqual(await web.find(none), []);
  assert.strictEqual(asked.length, before);
  web.now = () => Date.now() + 15 * 86400000;
  answers = [() => json({}, 503, { 'Retry-After': '2' }), () => json({}, 503, { 'Retry-After': '2' })];
  assert.deepStrictEqual(await web.find(none), []); // busy twice: give up
  assert.strictEqual(asked.length, before + 2);
  assert.strictEqual(waits[waits.length - 1], 2000);

  // a year on, and the site is gone, or has forgotten the song: what was found once is still there
  web.now = () => Date.now() + 400 * 86400000;
  answers = [() => Promise.reject(new TypeError('fetch failed'))];
  assert.strictEqual((await web.find(q)).length, 3);
  answers = [() => json({ data: [] }), () => json({ data: [] })];
  assert.strictEqual((await web.find(q)).length, 3);
  assert.strictEqual((await web.find(q)).failed, undefined);

  // Believin’ and Believing are the same word, King and Kin aren't
  web.now = () => Date.now();
  answers = [() => json({ data: [row('a', { name: 'Don’t Stop Believing' })] })];
  assert.strictEqual((await web.find({ title: "Don't Stop Believin'", artist: 'The Band', seconds: 200 })).length, 1);
  answers = [() => json({ data: [row('a', { name: 'King' })] }), () => json({ data: [] })];
  assert.strictEqual((await web.find({ title: 'Kin', artist: 'The Band', seconds: 200 })).length, 0);

  // ----------------------------------------------------------- many at once --
  {
    let busy = 3; // the site is busy for a while in the middle
    let searches = 0;
    const lots = new DrumCharts({
      dir: path.join(dir, 'lots'),
      wait: async () => {},
      fetch: async (url, opts) => {
        if (url !== SITE.search) {
          const [, from, to] = /bytes=(\d+)-(\d+)/.exec(opts.headers.Range);
          return new Response(box.subarray(+from, +to + 1), { status: 206 });
        }
        const name = JSON.parse(opts.body).name.value;
        searches++;
        if (name === 'Song 5' && busy-- > 0) return json({}, 500);
        const n = Number(name.slice(5));
        return json({ data: n % 2 ? [row(String(n % 10), { name })] : [] });
      },
    });
    const songs = Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, title: `Song ${i}`, artist: 'The Band', seconds: 200 }));
    songs.push({ ...songs[1], id: 'twin' }, { id: 'nameless', title: '', artist: '', seconds: 9 });
    const seen = [];
    const end = () => new Promise((go) => lots.on('update', (j) => (seen.push(j.state), ['done', 'stopped', 'error'].includes(j.state) && go(j))));
    let over = await lots.overview(songs);
    assert.strictEqual(Object.values(over.songs).filter((x) => x === 'new').length, 10);
    assert.ok(!('nameless' in over.songs) && over.per.seconds > 0 && over.per.bytes > 0);
    let ended = end();
    assert.strictEqual((await lots.grab(songs)).total, 9); // (the twin is the same song)
    let j = await ended;
    assert.deepStrictEqual([j.state, j.done, j.total, j.found], ['done', 9, 9, 4]);
    assert.ok(seen.includes('waiting') && j.bytes > 0);
    over = await lots.overview(songs);
    assert.deepStrictEqual([over.songs.s1, over.songs.twin, over.songs.s2, over.songs.s5], ['have', 'have', 'none', 'have']);
    const had = searches;
    assert.deepStrictEqual([(await lots.grab(songs)).total, searches], [0, had]); // nothing is asked twice
    // stopped, and carried on: what was found stays
    const more = Array.from({ length: 9 }, (_, i) => ({ id: `m${i}`, title: `Song ${i + 11}`, artist: 'The Band', seconds: 200 }));
    await lots.grab(more);
    assert.strictEqual(lots.stop().state, 'stopped');
    ended = end();
    await lots.grab(more);
    j = await ended;
    assert.strictEqual(j.state, 'done');
    assert.strictEqual(Object.values((await lots.overview(more)).songs).filter((x) => x === 'new').length, 0);
    // the site is gone: it gives up, and says so
    lots.fetch = async () => Promise.reject(new TypeError('fetch failed'));
    ended = end();
    await lots.grab([{ id: 'x', title: 'Other', artist: 'The Band', seconds: 200 }]);
    j = await ended;
    assert.ok(j.state === 'error' && /later/.test(j.message));
  }

  // ------------------------------------------------------------ downloading --
  for (const ranges of [true, false]) {
    const sent = [];
    let pulled = 0;
    const big = Buffer.concat([box, Buffer.alloc(1000000)]);
    const files = new DrumCharts({
      dir: path.join(dir, String(ranges)),
      fetch: async (url, opts) => {
        sent.push(url);
        const [, from, to] = /bytes=(\d+)-(\d+)/.exec(opts.headers.Range);
        if (ranges) return new Response(big.subarray(+from, +to + 1), { status: 206 });
        let at = 0;
        return new Response(
          new ReadableStream({
            pull(ctl) {
              if (at >= big.length) return ctl.close();
              ctl.enqueue(new Uint8Array(big.subarray(at, (at += 16384))));
              pulled = at;
            },
          }),
          { status: 200 }
        );
      },
    });
    const got = await files.get({ md5: md5('a'), video: true });
    assert.strictEqual(got.from, 'Chorus Encore');
    assert.strictEqual(got.charter, 'Pat');
    assert.strictEqual(got.notes.length, 12);
    assert.ok(sent[0].endsWith(`${md5('a')}_novideo.sng`));
    if (ranges) assert.strictEqual(sent.length, 2);
    else assert.ok(sent.length === 1 && pulled < big.length - 500000, `read ${pulled}`);
    files.fetch = async () => Promise.reject(new TypeError('the site is gone'));
    await files.get({ md5: md5('a') }); // kept on disk
    assert.strictEqual(sent.length, ranges ? 2 : 1);
  }
  const flat = sng([['notes.mid', mid(hit(0, 98))]]);
  const noMarks = new DrumCharts({ dir, fetch: async () => new Response(flat, { status: 200 }) });
  await assert.rejects(noMarks.get({ md5: md5('b') }), /cymbals/);
  await assert.rejects(noMarks.get({ md5: '../x' }), /can’t be downloaded/);

  fs.rmSync(dir, { recursive: true, force: true });
  console.log('drum charts: ok');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
