// Rocksmith arrangement XML out, read back by Stagehand's own reader: the same chart.
// node test/xmlwrite.test.js
const assert = require('assert/strict');
const { toXml } = require('../src/main/core/xmlwrite');
const { parseXml } = require('../src/main/core/xmlarr');

const tab = {
  name: 'Riff 1', type: 'lead', tuning: [-1, -1, -1, -1, -1, -1], capo: 0, cents: 0, length: 12,
  beats: Array.from({ length: 20 }, (_, i) => ({ t: 1 + i * 0.5, m: i % 4 === 0 ? i / 4 + 1 : -1 })),
  sections: [{ name: 'riff', n: 1, start: 2, end: 12 }],
  chords: [{ name: 'E', frets: [0, 2, 2, 1, 0, 0], fingers: [-1, -1, -1, -1, -1, -1], arpeggio: false }],
  notes: [
    { t: 2, s: 1, f: 0, sus: 0 },
    { t: 2.5, s: 1, f: 2, sus: 0, hammerOn: true },
    { t: 3, s: 0, f: 5, sus: 1.2, bend: 1, bends: [{ t: 3.2, step: 1 }] },
    { t: 4.5, s: 2, f: 7, sus: 0, slideTo: 9, palmMute: true },
  ],
  chordEvents: [{ t: 6, chord: 0, sus: 1.5, strings: [0, 1, 2, 3, 4, 5].map((s) => ({ s, f: [0, 2, 2, 1, 0, 0][s] })) }],
  anchors: [{ t: 2, fret: 1, width: 4 }, { t: 4.5, fret: 7, width: 4 }],
  handShapes: [{ chord: 0, start: 6, end: 7.5 }],
};
const xml = toXml(tab, { title: 'Sunday groove', artist: 'Me', arrangement: 'Lead' });
assert.match(xml, /^<\?xml version="1.0" encoding="utf-8"\?>\n<song version="7">/);
const back = parseXml(xml, { type: 'lead' });
assert.deepEqual(back.tuning, tab.tuning, 'tuning');
assert.equal(back.notes.length, 4, 'every note');
assert.deepEqual(back.notes.map((n) => [n.t, n.s, n.f, n.sus]), tab.notes.map((n) => [n.t, n.s, n.f, n.sus]), 'times, strings, frets, sustains');
assert.ok(back.notes[1].hammerOn, 'hammer-on');
assert.equal(back.notes[2].bend, 1, 'bend');
assert.deepEqual(back.notes[2].bends, [{ t: 3.2, step: 1 }], 'bend curve');
assert.equal(back.notes[3].slideTo, 9, 'slide');
assert.ok(back.notes[3].palmMute, 'palm mute');
assert.equal(back.chordEvents.length, 1);
assert.deepEqual(back.chordEvents[0].strings.map((x) => x.f), [0, 2, 2, 1, 0, 0], 'the chord');
assert.equal(back.chordEvents[0].sus, 1.5);
assert.equal(back.chords[0].name, 'E');
assert.equal(back.length, 12);
assert.equal(back.beats.length, 20);
assert.equal(back.beats.filter((b) => b.m > 0).length, 5, 'bars');
assert.deepEqual(back.sections.map((s) => s.name), ['riff']);
// free time: a grid is supplied (Rocksmith needs bars), notes untouched
const free = parseXml(toXml({ ...tab, beats: [], sections: [] }), { type: 'lead' });
assert.ok(free.beats.length > 10 && free.notes.length === 4);
// bass
const bass = parseXml(toXml({ ...tab, type: 'bass', chords: [], chordEvents: [], handShapes: [] }, { arrangement: 'Bass' }), { type: 'bass' });
assert.equal(bass.notes.length, 4);
assert.match(toXml({ ...tab, type: 'bass' }), /pathBass="1"/);
console.log('xmlwrite: written and read back the same');
