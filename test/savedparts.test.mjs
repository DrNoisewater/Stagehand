/** Finished piano parts: saved and opened again the same, after a moved file, a new version, a damaged save.
 *  Also what the Ghost Piano is told: chord names on three valves, sung lines as notes. node test/savedparts.test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const store = {};
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] };
globalThis.window = Object.assign(new EventTarget(), { stagehand: { pianoparts: {} } });
const { SavedParts } = createRequire(import.meta.url)('../src/main/services/savedparts.js');
const { api } = await import('../src/renderer/js/api.js');
const saved = await import('../src/renderer/js/piano-saved.js');
const { pianistArrangement } = await import('../src/renderer/js/piano-pianist.js');
const { chordCells, sungNotes } = await import('../src/renderer/js/pianoghost.js');

let n = 0;
const test = async (name, fn) => {
  await fn();
  n++;
  console.log(`ok   ${name}`);
};

// a small song: 4 bars of 4, then a bar of 3 (bars aren't always four beats)
const beats = [];
for (let b = 0, bar = 0; b < 160; b++) beats.push({ t: b * 0.5 + (b % 7) * 0.004, m: b % 19 === 0 || (b % 19) % 4 === 0 ? bar++ : -1 });
const guitar = (type) => ({ type, strings: type === 'bass' ? 4 : 6, tuning: [0, 0, 0, 0, 0, 0], beats, length: 80, chordEvents: [], notes: Array.from({ length: 300 }, (_, i) => ({ t: i * 0.25, s: i % 4, f: (i * 5) % 8, sus: 0.2 })) });
const src = () => ({ lead: guitar('lead'), rhythm: guitar('lead'), bass: guitar('bass'), lyrics: Array.from({ length: 60 }, (_, i) => ({ t: i + 4, d: 0.5, text: 'la', p: null })), beats, length: 80, bassEvents: [] });
const T = 8000;
const track = { t0: 0, hop: 0.01, from: 'vocals', midi: Float32Array.from({ length: T }, (_, i) => (i % 100 < 70 ? 60.13 + (((i / 100) | 0) * 5) % 12 : NaN)), clear: new Float32Array(T).fill(0.9) };
const arr = pianistArrangement({ ...src(), track, sift: null });

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sh-parts-'));
const songs = { a: { id: 'a', songKey: 'SongA', fileSize: 100, mtimeMs: 5 }, b: { id: 'b', songKey: 'SongB', fileSize: 200, mtimeMs: 6 } };
const library = { data: { songs }, get: (id) => songs[id] || null };
let parts;
const start = () => {
  parts = new SavedParts({ dir, library });
  for (const k of ['list', 'get', 'put']) (api.pianoparts ||= {})[k] = async (...a) => structuredClone(await parts[k](...a));
};
start();
const made = { chart: saved.chartMark(src()), stems: true, reader: true };
const files = () => fs.readdirSync(dir).filter((f) => f.startsWith('a-'));

await test('a part comes back the same: notes, bars, ruler', () => {
  const back = saved.openPart(JSON.parse(JSON.stringify(saved.packPart(arr))));
  const { grid: g1, ...one } = arr;
  const { grid: g2, ...two } = back;
  assert.deepEqual(JSON.parse(JSON.stringify(two)), JSON.parse(JSON.stringify(one)));
  assert.deepEqual(g2.bars, JSON.parse(JSON.stringify(g1.bars)));
  assert.equal(g2.steps, g1.steps);
  for (let k = -8; k < g1.steps + 8; k += 3) {
    assert.equal(g2.timeOf(k), g1.timeOf(k));
    assert.equal(g2.barAt(k), g1.barAt(k));
    assert.equal(g2.stepOf(g1.timeOf(k)), g1.stepOf(g1.timeOf(k)));
  }
});
await test('nothing saved, nothing to say', async () => {
  assert.deepEqual(await saved.savedPart(songs.a, 'pianist', async () => src()), { why: '' });
  assert.equal(saved.partState('a').state, 'none');
});
await test('saved, then opened without reading the chart, also after a restart', async () => {
  await saved.keepPart(songs.a, 'pianist', arr, made);
  assert.equal(saved.partState('a').state, 'ready');
  start();
  const got = await saved.savedPart(songs.a, 'pianist', () => assert.fail('the chart was read'));
  assert.equal(got.arr.levels.medium.length, arr.levels.medium.length);
  assert.ok(got.made.stems);
  assert.deepEqual((await parts.list()).map((x) => `${x.id} ${x.kind} ${x.rev}`), [`a pianist ${saved.PART}`]);
});
await test('its file was touched but the chart is the same: kept, and not asked again', async () => {
  songs.a.mtimeMs = 99;
  let reads = 0;
  const read = async () => (reads++, src());
  assert.ok((await saved.savedPart(songs.a, 'pianist', read)).arr);
  await new Promise((r) => setTimeout(r, 60));
  assert.ok((await saved.savedPart(songs.a, 'pianist', read)).arr);
  assert.equal(reads, 1);
});
await test('the chart changed: written again, and why', async () => {
  songs.a.mtimeMs = 100;
  const other = src();
  other.rhythm.notes[5].f++;
  const r = await saved.savedPart(songs.a, 'pianist', async () => other);
  assert.ok(!r.arr && /chart has changed/.test(r.why));
  songs.a.mtimeMs = 99;
});
await test('the song’s file moved to another folder (a new id): its part is found', async () => {
  songs.c = { ...songs.a, id: 'c' };
  delete songs.a;
  assert.ok((await saved.savedPart(songs.c, 'pianist', async () => src())).arr);
  songs.a = { ...songs.c, id: 'a' };
  delete songs.c;
});
await test('written by an older version: written again, and why', async () => {
  await parts.put('a', 'pianist', saved.PART + 1, { part: {}, made });
  assert.equal(files().filter((f) => /pianist/.test(f)).length, 1, 'only the newest is kept');
  const r = await saved.savedPart(songs.a, 'pianist', async () => src());
  assert.ok(!r.arr && /writes better/.test(r.why));
});
await test('damaged (cut short, or the wrong thing inside): written again, and why', async () => {
  await saved.keepPart(songs.a, 'pianist', arr, made);
  const f = path.join(dir, files().find((x) => /pianist/.test(x)));
  fs.writeFileSync(f, fs.readFileSync(f).subarray(0, 300));
  start();
  assert.match((await saved.savedPart(songs.a, 'pianist', async () => src())).why, /damaged/);
  const bad = saved.packPart(arr);
  await parts.put('a', 'pianist', saved.PART, { part: { ...bad, levels: { ...bad.levels, medium: [{ t: 'x' }] } }, made });
  assert.match((await saved.savedPart(songs.a, 'pianist', async () => src())).why, /damaged/);
});
await test('a save that never finished is cleared away, and a song not in the library is refused', async () => {
  const t = path.join(dir, 'a-0000000000.pianist.r1.json.gz.abc123.tmp');
  fs.writeFileSync(t, 'half');
  start();
  await parts.list();
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(!fs.existsSync(t));
  await assert.rejects(parts.put('nobody', 'pianist', 1, {}));
  await assert.rejects(parts.put('a', '../x', 1, {}));
});
await test('the singer’s line comes back within a four-hundredth of a semitone, for the same recording only', async () => {
  await saved.keepTrack(songs.a, 'stagehand://stems/k/m/vocals.wav', track);
  const t = await saved.savedTrack(songs.a, 'stagehand://stems/k/m/vocals.wav');
  assert.equal(t.midi.length, T);
  for (let i = 0; i < T; i += 7) Number.isFinite(track.midi[i]) ? assert.ok(Math.abs(t.midi[i] - track.midi[i]) < 0.0026) : assert.ok(Number.isNaN(t.midi[i]));
  assert.equal(await saved.savedTrack(songs.a, 'stagehand://stems/other/vocals.wav'), null);
  assert.equal((await parts.list()).length, 2);
});
await test('Needs attention keeps its reason until it works', () => {
  saved.setPartState('b', 'attention', 'No beats in this chart');
  assert.deepEqual(saved.partState('b'), { state: 'attention', why: 'No beats in this chart' });
  assert.match(store['stagehand.pianoTrouble'], /No beats/);
  saved.setPartState('b', 'creating');
  assert.equal(saved.partState('b').state, 'creating');
  saved.setPartState('b', null);
  assert.equal(saved.partState('b').state, 'none');
});
await test('chord names on the three valves', () => {
  const as = (x) => (chordCells(x) || ['none']).map((c) => c ?? '.').join('');
  assert.deepEqual(['Bm', 'F#7', 'E♭', 'Gmaj7', 'C#m7', 'Asus4', 'D', 'Am7', 'N.C.', ''].map(as), ['Bm.', 'F#7', 'Eb.', 'G7.', 'C#m', 'A4.', 'D..', 'Am7', 'none', 'none']);
});
await test('a stretch of the singer’s line as notes', () => {
  const midi = [NaN, 62, 62.2, 61.9, 64, 64, NaN, 70]; // 20 a second; the last one is too short to be a note
  const notes = sungNotes({ from: 0.5, to: 0.6, midi: Float32Array.from(midi) }, 4);
  assert.deepEqual(notes.map((x) => [x.midi, Math.round(x.start * 100) / 100, Math.round(x.duration * 100) / 100]), [[62, 2.05, 0.15], [64, 2.2, 0.1]]);
});
await test('a drum part is a kind of its own', async () => {
  const before = (await parts.list()).length;
  await parts.put('a', 'drums', 1, { hits: [] });
  assert.equal((await parts.list()).length, before + 1);
});
fs.rmSync(dir, { recursive: true, force: true });
console.log(`savedparts: ${n} passed`);
