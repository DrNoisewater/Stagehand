// Export for Rocksmith: a riff, and a song with your part added (its own parts kept), as DLC Builder needs them.
// node test/rsexport.test.js
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Parts, RIFFS } = require('../src/main/services/parts');
const { RsExport } = require('../src/main/services/rsexport');
const { parseXml } = require('../src/main/core/xmlarr');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rsx-'));
  const parts = new Parts(path.join(tmp, 'Parts'));
  const tab = (type, notes) => ({ name: 'x', type, tuning: [0, 0, 0, 0, 0, 0], length: 8, beats: [], sections: [], chords: [], notes, chordEvents: [], anchors: [], handShapes: [] });
  // a riff with its groove
  const { id: rid } = await parts.save({ songId: RIFFS, name: 'Sunday groove', kind: 'guitar', status: 'ready', created: 1, take: { sr: 48000 }, tab: tab('lead', [{ t: 2, s: 1, f: 3, sus: 0 }]) }, new Uint8Array(new Float32Array(480).buffer));
  await parts.saveAudio(RIFFS, rid, 'play', new Uint8Array(Buffer.alloc(44 + 400)));
  const ex = new RsExport({ parts, RIFFS, library: { get: () => null }, tabs: null, audio: null, art: null });
  const r1 = await ex.write(RIFFS, rid, tmp);
  assert.deepEqual(r1.files.sort(), ['How to build it.txt', 'Sunday groove.xml', 'audio.wav'].sort());
  const x1 = parseXml(fs.readFileSync(path.join(r1.dir, 'Sunday groove.xml'), 'utf8'));
  assert.deepEqual(x1.notes.map((n) => [n.t, n.s, n.f]), [[2, 1, 3]]);
  assert.match(fs.readFileSync(path.join(r1.dir, 'How to build it.txt'), 'utf8'), /DLC Builder/);
  // a song getting a bass part: its Lead and Rhythm come along unchanged
  const song = { id: 's1', title: 'Highway Song', artist: 'The Band', album: 'Live', year: 1999 };
  const own = { lead: tab('lead', [{ t: 1, s: 5, f: 12, sus: 0 }]), rhythm: tab('rhythm', [{ t: 1, s: 0, f: 0, sus: 1 }]) };
  const tabs = { list: () => [{ id: 'L', name: 'Lead', type: 'lead' }, { id: 'R', name: 'Rhythm', type: 'rhythm' }], load: async (_s, id) => (id === 'L' ? own.lead : own.rhythm) };
  const wav = path.join(tmp, 'song.wav');
  fs.writeFileSync(wav, Buffer.alloc(44 + 1000));
  const cover = path.join(tmp, 'art.png');
  fs.writeFileSync(cover, Buffer.from('png'));
  const { id: pid } = await parts.save({ songId: 's1', name: 'Bass from the stems', kind: 'bass', status: 'ready', created: 1, take: { sr: 48000 }, tab: tab('bass', [{ t: 1.5, s: 0, f: 5, sus: 0 }]) }, new Uint8Array(new Float32Array(480).buffer));
  const ex2 = new RsExport({ parts, RIFFS, library: { get: () => song }, tabs, audio: { prepare: async () => ({ key: 'k' }), wavPath: () => wav }, art: { file: async () => cover } });
  const r2 = await ex2.write('s1', pid, tmp);
  assert.ok(r2.dir.endsWith('The Band - Highway Song (with Bass from the stems)'));
  assert.deepEqual(r2.files.sort(), ['Bass from the stems.xml', 'How to build it.txt', 'Lead.xml', 'Rhythm.xml', 'audio.wav', 'cover.png'].sort());
  const lead = parseXml(fs.readFileSync(path.join(r2.dir, 'Lead.xml'), 'utf8'));
  assert.deepEqual(lead.notes.map((n) => [n.t, n.s, n.f]), [[1, 5, 12]], 'the song’s Lead, unchanged');
  const bass = fs.readFileSync(path.join(r2.dir, 'Bass from the stems.xml'), 'utf8');
  assert.match(bass, /<arrangement>Bass<\/arrangement>/);
  assert.match(bass, /<artistName>The Band<\/artistName>/);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('rsexport: a riff and a song with its parts, as DLC Builder needs them');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
