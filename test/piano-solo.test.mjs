/* What the piano part starts from: the charts, the beat grid and the bass line. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPianoParts, soloGrid, bassLine } from '../src/renderer/js/piano-solo.js';
import { partEvents } from '../src/renderer/js/piano-arrange.js';
import { bassFromAudio } from '../src/renderer/js/piano-bass.js';

const beats = Array.from({ length: 41 }, (_, i) => ({ t: i * 0.5, m: i % 4 ? -1 : i / 4 }));
const part = (type, times) => ({ type, beats, notes: times.map((t,i) => ({ t, s: 0, f: i % 8 })) });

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
});

test('the grid covers pickups and notes beyond the last beat marker', () => {
  const lead = part('lead', [0.25, 1, 2.5, 4.5, 6]);
  const grid = soloGrid(beats.slice(2, 9), 0, partEvents(lead), [], null);
  assert.ok(lead.notes.every(n => grid.q(n.t) >= 0 && grid.q(n.t) < grid.steps));
  assert.equal(grid.timeOf(grid.q(1)), 1);
});

test('duplicate and out-of-order beats do not break the grid', () => {
  const messy = [beats[0], beats[0], beats[1], beats[0], ...beats.slice(2), beats.at(-1)];
  const grid = soloGrid(messy, 0, partEvents(part('lead', [0, 0.5, 1, 2])), [], null);
  assert.deepEqual([0, 0.5, 1, 2].map(t => grid.q(t)), [0, 4, 8, 16]);
});

test('bass stem fills a gap while the original chart wins over contradictory detections', () => {
  const chart = partEvents(part('bass', [0, 3, 4]), { followPitch: true });
  const heard = [0,1,1.5,2,3,3.5].map((t,i)=>({t,end:t+.25,low:33+i,top:33+i,midis:[33+i]}));
  const low = bassLine(chart, heard);
  assert.deepEqual(low.map(e => [e.t, e.low % 12]), [[0,4],[1,10],[1.5,11],[2,0],[3,5],[4,6]]);
  assert.ok(low.some(e => e.stem));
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
});
test('a high sustained overtone alone does not create a false low bass note', () => {
  const sr=44100;
  const notes=bassFromAudio((start,out)=>{
    for(let i=0;i<out.length;i++) out[i]=.1*Math.sin((i+start)*2*Math.PI*330/sr);
  },sr,sr);
  assert.deepEqual(notes,[]);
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
