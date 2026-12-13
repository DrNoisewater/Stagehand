import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Psarc } from '../src/main/core/psarc.js';
import { TabService } from '../src/main/services/tabs.js';
import rocksmith from '../src/main/core/rocksmith.js';
import { soloArrangement } from '../src/renderer/js/piano-solo.js';
import { bassFromAudio } from '../src/renderer/js/piano-bass.js';

const beats = Array.from({ length: 41 }, (_, i) => ({ t: i * 0.5, m: i % 4 ? -1 : i / 4 }));
const part = (type, times) => ({ type, beats, notes: times.map((t,i) => ({ t, s: 0, f: i % 8 })) });
const check = a => {
  for (const [id, notes] of Object.entries(a.levels)) {
    assert.ok(notes.length);
    let active = [], last = -Infinity;
    for (const n of notes) {
      assert.ok(n.t >= last && n.d > 0 && Number.isFinite(n.d));
      last = n.t;
      assert.ok(n.midi >= 21 && n.midi <= 108 && Number.isInteger(n.midi));
      assert.ok(n.len >= 1 && Number.isInteger(n.len));
      if (id === 'easy') assert.equal(n.hand, 'R');
      active = active.filter(x => x.t + x.d > n.t + 1e-6);
      assert.ok(!active.some(x => x.midi === n.midi));
      active.push(n);
      const hand = active.filter(x => x.hand === n.hand).map(x => x.midi);
      assert.ok(hand.length <= 3 && Math.max(...hand) - Math.min(...hand) <= 12);
    }
  }
};
for (const name of ['integration', 'legacy']) test(name + ' PSARC decoded by Stagehand', async () => {
  const path = fileURLToPath(new URL('./fixtures/' + name + '_p.psarc', import.meta.url));
  const p = await Psarc.open(path);
  let song;
  try { [song] = await rocksmith.readSongs(p); } finally { await p.close(); }
  Object.assign(song, { path, mtimeMs: 1 });
  const tabs = new TabService(), src = {};
  for (const item of tabs.list(song)) src[item.type] = await tabs.load(song, item.id);
  src.lyrics = src.lead.lyrics;
  const a = soloArrangement(src);
  check(a);
  const notes = a.levels.expert;
  assert.ok(notes.some(n => n.hand === 'L'));
  for (const w of src.lyrics.filter(w => w.p >= 36 && w.p <= 96)) {
    assert.ok(notes.some(n => n.from === 'voice' && n.t === w.t && n.midi % 12 === w.p % 12));
  }
  if (src.bass) for (const n of src.bass.notes.filter(n => !n.mute && !n.linked))
    assert.ok(notes.some(x => x.hand === 'L' && x.t === n.t));
});
test('full chart with repeated power chords', () => {
  const a = soloArrangement(JSON.parse(fs.readFileSync(new URL('./hwlook/sugar.json', import.meta.url))));
  check(a);
  assert.ok(a.levels.expert.length > a.levels.medium.length);
});
test('syncopated bass survives and a partial stem cannot replace a chromatic chart note', () => {
  const times = [0.13, 0.64, 1.12, 1.63];
  const a = soloArrangement({ bass: part('bass', times), lead: part('lead', [0,1,2,3,4]),
    lyrics: [{ t: 1, p: 61, d: 0.4 }, { t: 2, p: 254, d: 0.4 }, { t: 3, p: 63, d: 0.4 }],
    singerLine: [{ t: 1, d: 0.4, midi: 67 }, { t: 2, d: 0.4, midi: 65 }] });
  check(a);
  assert.deepEqual(a.levels.expert.filter(n => n.hand === 'L').map(n => n.t), times);
  assert.deepEqual(a.levels.expert.filter(n => ['voice','stem'].includes(n.from)).map(n => n.midi % 12), [1,5,3]);
  assert.ok(a.levels.expert.some(n => n.from === 'guitar' && n.t === 4));
});
test('one-instrument charts, including unpitched words, produce two hands on Medium', () => {
  for (const type of ['bass','lead','rhythm']) {
    const a = soloArrangement({ [type]: part(type,[0,0.5,1,2,3,4]), lyrics: [{ t: 0, p: 254 }] });
    check(a);
    assert.equal(new Set(a.levels.medium.map(n => n.hand)).size, 2);
  }
});
test('isolated low E, A and C followed by silence', () => {
  const sr = 48000;
  const bassEvents = bassFromAudio((start, buf) => {
    for (let j = 0; j < buf.length; j++) {
      const t = (start + j) / sr;
      buf[j] = t < 0 || t > 1.45 ? 0 : 0.4 * Math.sin(2 * Math.PI * [41.203,55,65.406][Math.floor(t * 2)] * t);
    }
  }, sr, 2 * sr);
  assert.deepEqual(bassEvents.map(n => n.low), [28,33,36]);
  const a = soloArrangement({ lead: part('lead',[0,1,2]), bassEvents });
  assert.deepEqual(a.levels.expert.filter(n => n.hand === 'L').map(n => n.midi % 12), [4,9,0]);
});
test('the left hand can follow guitar under an uninterrupted vocal', () => {
  const lead = part('lead',[1,2,3,4]);
  const a = soloArrangement({ lead, lyrics:[{t:1,d:4,p:63,w:'Hold'}] });
  check(a);
  assert.deepEqual(a.levels.medium.filter(n => n.hand === 'L').map(n => n.midi%12), [4,5,6,7]);
  assert.deepEqual(a.levels.medium.filter(n => n.hand === 'R').map(n => n.from), ['voice']);
});
test('duplicate and out-of-order beats do not break timing, short releases stay short', () => {
  const lead = part('lead',[0,0.5,1.0,2]);
  lead.notes[0].sus = 0.082;
  lead.beats = [beats[0],beats[0],beats[1],beats[0], ...beats.slice(2),beats.at(-1)];
  const a = soloArrangement({lead});
  check(a);
  const right = a.levels.expert.filter(n=>n.role==='melody');
  assert.deepEqual(right.map(n=>n.k),[0,4,8,16]);
  assert.equal(right[0].d,0.082);
});
test('tempo changes retain exact attacks and do not smear held notes across a new attack', () => {
  const lead = part('lead',[0.04,0.63,1.005,1.49,1.9]);
  lead.beats = [0,0.6,1,1.5,1.9,2.4].map((t,i)=>({t,m:i%4?-1:i/4}));
  for(const n of lead.notes) n.sus=0.85;
  const a=soloArrangement({lead});
  check(a);
  assert.deepEqual(a.levels.expert.filter(n=>n.role==='melody').map(n=>n.t),lead.notes.map(n=>n.t));
});
