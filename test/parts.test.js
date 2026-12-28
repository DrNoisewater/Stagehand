// Your own parts: saved, listed, reopened with their recording and chart.
// node test/parts.test.js
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Parts } = require('../src/main/services/parts');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'parts-'));
  const parts = new Parts(dir);
  const pcm = new Float32Array(48000).map((_, i) => Math.sin(i / 10) * 0.3);
  const { id } = await parts.save({ songId: 'song/1', kind: 'bass', name: 'My bass part', created: 1, status: 'recorded', take: { sr: 48000 } }, new Uint8Array(pcm.buffer));
  assert.deepEqual(await parts.arrangements('song/1'), [], 'not on the highway until charted');
  const p = await parts.get('song/1', id);
  p.status = 'ready';
  p.tab = { name: 'x', type: 'bass', notes: [{ t: 1, s: 0, f: 3, sus: 0 }], chordEvents: [] };
  await parts.save(p);
  const arr = await parts.arrangements('song/1');
  assert.equal(arr.length, 1);
  assert.equal(arr[0].id, `mine:${id}`);
  assert.equal(arr[0].type, 'bass');
  const tab = await parts.tab('song/1', arr[0].id);
  assert.equal(tab.notes[0].f, 3);
  assert.equal(tab.id, `mine:${id}`);
  const a = await parts.audio('song/1', id);
  const back = new Float32Array(a.pcm.buffer, a.pcm.byteOffset, a.pcm.byteLength / 4);
  assert.equal(a.rate, 48000);
  assert.equal(back.length, pcm.length);
  assert.equal(back[1234], pcm[1234], 'the recording comes back exactly');
  await assert.rejects(parts.get('song/1', '../../etc'), /Unknown part/);
  await parts.remove('song/1', id);
  assert.deepEqual(await parts.list('song/1'), []);
  // a riff being recorded: added to as it goes, never listed, recovered whole
  const rid = '0123abcd-riff';
  const bytes = new Uint8Array(pcm.buffer);
  await parts.draftAppend(rid, bytes, { rate: 48000, marks: [] });
  await parts.draftAppend(rid, bytes, { rate: 48000, marks: [[96000, 4, 1, true]] });
  assert.deepEqual(await parts.list('__riffs__'), [], 'a draft is not a riff');
  assert.deepEqual(await parts.drafts(), [{ id: rid }]);
  const d = await parts.draftRead(rid);
  assert.equal(d.meta.marks.length, 1);
  assert.equal(d.pcm.byteLength, bytes.byteLength * 2);
  assert.equal(new Float32Array(d.pcm.buffer)[48000 + 1234], pcm[1234]);
  await parts.save({ id: rid, songId: '__riffs__', kind: 'guitar', name: 'Riff 1', created: 1, status: 'recorded', take: { sr: 48000 } }, d.pcm);
  assert.equal((await parts.list('__riffs__'))[0].playable, false);
  assert.deepEqual(await parts.drafts(), [], 'already saved: the draft goes');
  await parts.draftAppend('short-one', bytes.subarray(0, 4000), { rate: 48000 });
  assert.deepEqual(await parts.drafts(), [], 'under a second is dropped');
  await assert.rejects(parts.draftRead('short-one'));
  await assert.rejects(parts.draftAppend('../../etc', bytes, { rate: 48000 }), /Unknown part/);
  const { nextRiffName } = await import('../src/renderer/js/riffname.js');
  assert.equal(nextRiffName([]), 'Riff 1');
  assert.equal(nextRiffName(['Riff 1', 'Riff 7', 'Chorus idea']), 'Riff 8');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('parts: all passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
