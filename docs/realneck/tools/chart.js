// a demo of my own: chords, then a lead line with a slide, hammer-on, pull-off, bend and vibrato
const b = 60 / 92;
const T0 = 1.2;
const A = (beat) => T0 + beat * b;
export function guitarTab() {
  const chords = [
    { name: 'Em7', fingers: [0, 1, 2, 0, 3, 4], frets: [0, 2, 2, 0, 3, 3] },
    { name: 'G5', fingers: [3, 1, 0, 0, 4, 4], frets: [3, 2, 0, 0, 3, 3] },
    { name: 'A', fingers: [1, 3, 4, 2, 1, 1], frets: [5, 7, 7, 6, 5, 5] },
  ];
  const ce = [], notes = [];
  const strum = (beat, c, sus) => ce.push({ t: A(beat), chord: c, sus: sus * b, strings: chords[c].frets.map((f, s) => ({ s, f })).filter((x) => x.f >= 0) });
  strum(0, 0, 1.4); strum(1.5, 0, 0.45); strum(2, 1, 1.4); strum(3.5, 1, 0.45); strum(4, 2, 1.7);
  const n = (beat, s, f, sus, o = {}) => notes.push({ t: A(beat), s, f, sus: sus * b, ...o });
  n(6, 2, 7, 0.4); n(6.5, 3, 5, 0.45); n(7, 3, 7, 0.45, { hammerOn: true }); n(7.5, 4, 5, 0.45);
  n(8, 4, 8, 1.9, { bends: [{ t: 0, step: 0 }, { t: 0.35, step: 2 }, { t: 1.1, step: 2 }], vibrato: true });
  n(10, 4, 8, 0.4); n(10.5, 4, 5, 0.45, { pullOff: true }); n(11, 3, 7, 0.9, { slideTo: 9 }); n(12, 5, 8, 0.45); n(12.5, 5, 10, 0.95);
  n(14, 5, 15, 0.45); n(14.5, 5, 12, 0.45, { pullOff: true }); n(15, 4, 15, 2.2, { bends: [{ t: 0, step: 0 }, { t: 0.3, step: 2 }, { t: 1.4, step: 2 }], vibrato: true });
  const beats = []; for (let i = 0; i < 40; i++) beats.push({ t: A(i), m: i % 4 ? -1 : i / 4 });
  return { type: 'lead', strings: 6, tuning: [0, 0, 0, 0, 0, 0], notes, chordEvents: ce, chords, beats, anchors: [{ t: 0, fret: 1, width: 4 }, { t: A(3.9), fret: 5, width: 4 }, { t: A(13.8), fret: 12, width: 4 }], length: 14 };
}
