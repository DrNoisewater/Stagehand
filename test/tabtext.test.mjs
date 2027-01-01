// 4.74: Copy as text (js/tabtext.js): plain text tab with the capo, chord names and bar lines.
import { tabText } from '../src/renderer/js/tabtext.js';

let bad = 0;
const ok = (c, m) => {
  console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`);
  if (!c) bad++;
};

const beats = Array.from({ length: 9 }, (_, i) => ({ t: i * 0.5, m: i % 4 === 0 ? i / 4 : -1 }));
const tab = {
  name: 'Lead',
  strings: 6,
  capo: 2,
  tuning: [0, 0, 0, 0, 0, 0],
  length: 4,
  beats,
  chords: [{ name: 'A', frets: [-1, 2, 4, 4, 4, 2], fingers: [] }],
  notes: [{ t: 2, s: 5, f: 5 }, { t: 2.5, s: 5, f: 7, hammerOn: true }],
  chordEvents: [{ t: 0, chord: 0, strings: [1, 2, 3, 4, 5].map((s) => ({ s, f: [-1, 2, 4, 4, 4, 2][s] })) }],
};
const text = tabText(tab, { title: 'Song', artist: 'Band', tuning: 'E Standard' });
const lines = text.split('\n');
ok(/^Song - Band\nLead {2}\| {2}Tuning: E Standard {2}\| {2}Capo 2\n/.test(text), 'title, tuning and capo head it');
ok(lines.filter((l) => /^[eBGDAE]\|/.test(l)).length === 6 && lines.find((l) => l.startsWith('e|')), 'six strings, high e on top');
const e = lines.find((l) => l.startsWith('e|'));
ok(/^e\|-0-+\|-3-+h5-+\|$/.test(e), `frets counted from the capo, bar lines, hammer-on (${e})`);
ok(/^ {2,}A$/.test(lines.find((l) => /^\s+\S/.test(l)) || ''), 'near the capo the shape’s name sits above the chord');
const raw = tabText(tab, { fromCapo: false, from: 2, to: 4 });
ok(/\ne\|-5-+h7-+\|\n/.test(raw), 'the guitar’s own frets, and only the bars asked for');
ok(tabText({ ...tab, strings: 4, capo: 0, notes: [], chordEvents: [] }).split('\n').filter((l) => /^[GDAE]\|/.test(l)).length === 4, 'four lines for a bass');
if (bad) process.exit(1);
console.log('all ok');
