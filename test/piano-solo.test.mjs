import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Psarc } from '../src/main/core/psarc.js';
import { TabService } from '../src/main/services/tabs.js';
import rocksmith from '../src/main/core/rocksmith.js';
import { soloArrangement, loadPianoParts } from '../src/renderer/js/piano-solo.js';
import { bassFromAudio } from '../src/renderer/js/piano-bass.js';
import { notate } from '../src/renderer/js/piano-sheet.js';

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

test('a muted representative chart and an unreadable bonus part do not hide playable alternatives', async () => {
  const lead = part('combo', [0, 1, 2]);
  const bass = { type: 'bass', chordEvents: [{ t: 1, strings: [{ s: 1, f: 3 }] }] };
  const src = await loadPianoParts([
    { type: 'lead', id: 'mute', represent: true }, { type: 'combo', id: 'combo' },
    { type: 'bass', id: 'missing' }, { type: 'bass', id: 'backup', bonus: true },
  ], async id => {
    if (id === 'missing') throw new Error('no tab');
    if (id === 'mute') return { type: 'lead', notes: [{ s: 1, f: 7, t: 0, mute: true }] };
    return id === 'combo' ? lead : bass;
  });
  assert.equal(src.lead, lead);
  assert.equal(src.bass, bass);
  check(soloArrangement(src));
});

test('alternating octave bass and vocal octave jumps keep their direction', () => {
  const times = Array.from({ length: 6 }, (_, i) => i * 0.25);
  const bass = part('bass', times);
  bass.notes.forEach((n, i) => { n.f = i % 2 * 12; });
  const a = soloArrangement({ bass, lyrics: times.map((t,i) => ({ t, p: i % 2 ? 72 : 60, d: 0.2 })) });
  check(a);
  for (const hand of ['L', 'R']) {
    const line = a.levels.expert.filter(n => n.hand === hand);
    assert.deepEqual(line.map(n => n.midi - line[0].midi), [0, 12, 0, 12, 0, 12]);
  }
});

test('a linked slide changes piano key, a tied pitch continues without a new strike', () => {
  const lead = { type: 'lead', notes: [
    { t: 0, s: 3, f: 0, sus: 0.5, slideTo: 2 },
    { t: 0.5, s: 3, f: 2, sus: 0.5, linked: true },
    { t: 1, s: 3, f: 2, sus: 0.25, linked: true },
  ] };
  const a = soloArrangement({ lead, beats });
  const right = a.levels.hard.filter(n => n.role === 'melody');
  assert.deepEqual(right.map(n => [n.t, n.d, n.midi % 12]), [[0,0.5,7],[0.5,0.75,9]]);
});

test('an isolated read fills the missing word between charted notes and a vocal run', () => {
  const lyrics = [60, 254, 254, 65].map((p,i) => ({ t: i * 0.5, d: 0.45, p, w: 'la' }));
  const a = soloArrangement({ beats, lyrics, singerWords: [69, 62, 64, 75].map(p => ({ p })),
    singerLine: [{ t: 0, d: 0.4, midi: 72 }, { t: 1, d: 0.2, midi: 63 }, { t: 1.25, d: 0.2, midi: 64 }] });
  assert.deepEqual(a.levels.hard.map(n => [n.t,n.from,n.midi % 12]),
    [[0,'voice',0],[0.5,'stem',2],[1,'stem',3],[1.25,'stem',4],[1.5,'voice',5]]);
});

test('the sheet includes pickups and notes beyond the last beat marker', () => {
  const lead = part('lead', [0.25, 1, 2.5, 4.5, 6]);
  const a = soloArrangement({ beats: beats.slice(2, 9), lead });
  const tune = a.levels.expert.filter(n => n.role === 'melody');
  assert.deepEqual(tune.map(n => n.t), lead.notes.map(n => n.t));
  const items = notate(tune, a.grid).flatMap(b => b.items);
  assert.ok(tune.every(n => n.k >= 0 && n.k < a.grid.steps && items.some(it => it.src?.includes(n))));
  assert.equal(a.grid.timeOf(tune[1].k), 1);
});

const cMajor = t => ({ type:'rhythm', chordEvents: [{ t, sus: 2, strings: [{s:1,f:3},{s:2,f:2},{s:3,f:0}] }] });
test('rhythm chord wins over lead double stop, inferred bass follows the strum time', () => {
  const t = 0.046;
  const a = soloArrangement({ beats, rhythm: cMajor(t), lead: { type:'lead',
    chordEvents: [{ t, strings: [{s:2,f:0},{s:3,f:2}] }] } });
  assert.equal(a.chords[0].name, 'C');
  assert.equal(a.levels.medium.find(n => n.hand === 'L').t, t);
  assert.equal(a.levels.medium.find(n => n.hand === 'L').midi % 12, 0);
});

test('harmony fills the triad below the singer and releases pedal ahead of chromatic movement', () => {
  const a = soloArrangement({ beats, rhythm: cMajor(0),
    lyrics: [{ t:0, p:72, d:1 }, { t:1, p:73, d:.5 }, { t:1.5, p:74, d:.5 }] });
  const right = a.levels.expert.filter(n => n.t === 0 && n.hand === 'R');
  assert.deepEqual(right.map(n => n.midi % 12), [4, 7, 0]);
  assert.equal(right.at(-1).role, 'melody');
  assert.equal(a.pedals.expert.length, 1);
  const pedal = a.pedals.expert[0];
  assert.ok(pedal.t + pedal.d < 1);
});

test('nearly simultaneous attacks across a grid boundary do not become a millisecond double strike', () => {
  const lead = part('lead', [0.06, 0.066, 0.5]);
  const a = soloArrangement({ lead });
  assert.equal(a.levels.expert.filter(n => n.hand === 'R').length, 2);
  assert.ok(a.levels.expert.every(n => n.d >= 0.05));
});

test('a syncopated phrase keeps both ends when one accented attack conflicts with both', () => {
  const a = soloArrangement({ beats, lyrics: [0.125, 0.5, 0.875].map((t,i) => ({ t, d:0.25, p:60+i })) });
  assert.deepEqual(a.levels.easy.map(n => n.t), [0.125, 0.875]);
});

test('chords change under a held melody without a second strike or a broken tie', () => {
  const rhythm = cMajor(0);
  rhythm.chordEvents[0].sus = 1;
  rhythm.chordEvents.push({ t:1, sus:1, strings:[{s:0,f:1},{s:1,f:3},{s:3,f:2}] });
  const a = soloArrangement({ beats,rhythm,lyrics:[{t:0,d:2,p:72,w:'hold'}] });
  check(a);
  const right = a.levels.expert.filter(n => n.hand === 'R');
  assert.equal(right.filter(n=>n.role==='melody').length,1);
  assert.ok(right.some(n=>n.t===1 && n.role==='chord' && n.midi%12===9));
  const items = notate(right,a.grid)[0].items;
  assert.equal(items.filter(it=>it.word==='hold').length,1);
  assert.ok(items[0].keys.some(x=>x.midi===72 && x.tie));
  assert.ok(items.some(it=>it.k===8 && it.keys.some(x=>x.midi===72 && !x.tie)));
});

test('a repeated fingerpicked Cmaj7 pattern reads as one chord, a scale does not', () => {
  const frets = [8,7,5,4];
  const rhythm = {type:'rhythm',notes:[0,1,2,3,2,1,2,3].map((s,i)=>({t:i*.25,s,f:frets[s]}))};
  const a=soloArrangement({beats,rhythm});
  assert.deepEqual(a.chords.map(c=>c.name),['Cmaj7']);
  assert.equal(a.levels.expert.filter(n=>n.role==='melody').length,8);
  const scale = part('lead',rhythm.notes.map(n=>n.t));
  assert.equal(soloArrangement({beats,lead:scale}).chords.length,0);
});

test('stable step changes on a single sung word survive a fully pitched chart', () => {
  const a = soloArrangement({ beats, lyrics:[{t:1,d:1,p:60,w:'way'}],
    singerWords:[{p:62,q:0.95}], singerLine:[60,62,64].map((midi,i)=>({t:1+i*.25,midi,d:i===2?.5:.25})) });
  assert.deepEqual(a.levels.hard.map(n=>n.midi%12),[0,2,4]);
  assert.equal(a.levels.hard.filter(n=>n.word==='way').length,1);
  assert.equal(a.sources.stemVoice,true);
});

test('a clear contradictory vocal phrase can correct wrong pitches without replacing an uncertain word', () => {
  const lyrics=[60,62,60,62,60].map((p,i)=>({p,t:i*.5,d:.4}));
  const singerWords=[64,65,67,69,71].map((p,i)=>({p,q:i===4?.2:.92}));
  const a = soloArrangement({beats, lyrics, singerWords});
  assert.deepEqual(a.levels.expert.map(n=>n.midi%12),[4,5,7,9,0]);
});

test('bass stem fills a gap while the original chart wins over contradictory detections', () => {
  const bass=part('bass',[0,3,4]);
  const bassEvents=[0,1,1.5,2,3,3.5].map((t,i)=>({t,end:t+.25,low:33+i,top:33+i,midis:[33+i]}));
  const a=soloArrangement({beats,bass,bassEvents});
  assert.deepEqual(a.levels.expert.filter(n=>n.hand==='L').map(n=>[n.t,n.midi%12]),
    [[0,4],[1,10],[1.5,11],[2,0],[3,5],[4,6]]);
  assert.ok(a.sources.stemBass);
});

test('a high sustained overtone alone does not create a false low bass note', () => {
  const sr=44100;
  const notes=bassFromAudio((start,out)=>{
    for(let i=0;i<out.length;i++) out[i]=.1*Math.sin((i+start)*2*Math.PI*330/sr);
  },sr,sr);
  assert.deepEqual(notes,[]);
});

test('a stem run in an overlapping syllable cannot swallow the next charted word', () => {
  const a=soloArrangement({beats,lyrics:[{t:1,d:1,p:60,w:'hold'},{t:1.5,d:.2,p:67,w:'next'}],
    singerWords:[{p:60,q:.95},{p:67,q:.9}],
    singerLine:[{t:1,d:.47,midi:60},{t:1.49,d:.5,midi:62}]});
  const melody=a.levels.expert.filter(n=>n.role==='melody');
  assert.deepEqual(melody.map(n=>[n.word,n.midi%12]),[['hold',0],['next',7]]);
});

test('window edges do not restrike a sustained vocal when the chart has no lyrics', () => {
  const singerLine=[{t:14,d:1.12,midi:60},{t:14.94,d:.56,midi:60},{t:15.6,d:.23,midi:60},
    {t:29,d:1,midi:64},{t:30,d:.8,midi:64}];
  const a=soloArrangement({beats,singerLine});
  assert.deepEqual(a.levels.expert.map(n=>n.t),[14,15.6,29]);
  assert.ok(Math.abs(a.levels.expert[0].d-1.5)<.001);
  assert.equal(singerLine[0].d,1.12);
});

test('a slowly resolving stem pitch gives one attack at the lyric, with a separate run on the next word', () => {
  const a=soloArrangement({beats,lyrics:[{t:0,d:1,p:254},{t:1,d:1,p:254}],
    singerWords:[{p:60.1,q:.55},{p:64.1,q:.8}],
    singerLine:[{t:.2,d:.22,midi:60},{t:.51,d:.44,midi:60},
      {t:1.03,d:.31,midi:62},{t:1.34,d:.62,midi:64}]});
  assert.deepEqual(a.levels.expert.map(n=>[n.t,n.midi%12]),[[0,0],[1,2],[1.34,4]]);
});

test('a noisy pluck before the first stable bass cycles keeps attack timing', () => {
  const sr=44100;
  let seed=77;
  const x=Float32Array.from({length:sr},(_,i)=>{
    const time=i/sr-.2;
    if (time<0) return 0;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return time<.18 ? .3*(seed/4294967296-.5) : .15*Math.sin(2*Math.PI*55*time);
  });
  const low=bassFromAudio((start,out)=>{for(let i=0;i<out.length;i++)out[i]=x[start+i]||0;},sr,sr);
  assert.equal(low.length,1);
  assert.equal(low[0].low,33);
  assert.ok(Math.abs(low[0].t-.2)<.05);
});
