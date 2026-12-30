// chords, then a run up the neck: one demo for every guitar
const b = 60 / 96, T0 = 1.0, A = (beat) => T0 + beat * b;
export function guitarTab() {
  const chords = [
    { name: 'G', fingers: [2, 1, 0, 0, 0, 3], frets: [3, 2, 0, 0, 0, 3] },
    { name: 'C', fingers: [0, 3, 2, 0, 1, 0], frets: [-1, 3, 2, 0, 1, 0] },
    { name: 'D', fingers: [0, 0, 0, 1, 3, 2], frets: [-1, -1, 0, 2, 3, 2] },
    { name: 'G5', fingers: [1, 3, 4, 0, 0, 0], frets: [3, 5, 5, -1, -1, -1] },
    { name: 'A5', fingers: [1, 3, 4, 0, 0, 0], frets: [5, 7, 7, -1, -1, -1] },
    { name: 'Bm', fingers: [0, 1, 3, 4, 2, 1], frets: [-1, 2, 4, 4, 3, 2] },
  ];
  const ce = [], notes = [];
  const strum = (beat, c, sus) => ce.push({ t: A(beat), chord: c, sus: sus * b, strings: chords[c].frets.map((f, s) => ({ s, f })).filter((x) => x.f >= 0) });
  strum(0, 0, 1.4); strum(1.5, 0, 0.45); strum(2, 1, 1.9); strum(4, 2, 1.9);
  strum(6, 3, 0.9); strum(7, 3, 0.45); strum(7.5, 3, 0.45); strum(8, 4, 1.9); strum(10, 5, 1.9);
  const n = (beat, s, f, sus, o = {}) => notes.push({ t: A(beat), s, f, sus: sus * b, ...o });
  n(12, 3, 4, 0.45); n(12.5, 3, 7, 0.45, { hammerOn: true }); n(13, 4, 7, 0.45); n(13.5, 4, 10, 0.45); n(14, 5, 9, 0.45); n(14.5, 5, 12, 0.45); n(15, 5, 14, 0.45); n(15.5, 5, 17, 0.45);
  n(16, 4, 17, 2.6, { bends: [{ t: 0, step: 0 }, { t: 0.3, step: 2 }, { t: 1.2, step: 2 }], vibrato: true });
  const beats = []; for (let i = 0; i < 40; i++) beats.push({ t: A(i), m: i % 4 ? -1 : i / 4 });
  return { type: 'lead', strings: 6, tuning: [0, 0, 0, 0, 0, 0], notes, chordEvents: ce, chords, beats, anchors: [{ t: 0, fret: 1, width: 4 }, { t: A(5.9), fret: 3, width: 4 }, { t: A(7.9), fret: 5, width: 4 }, { t: A(9.9), fret: 2, width: 4 }, { t: A(11.9), fret: 4, width: 4 }, { t: A(13.4), fret: 9, width: 4 }, { t: A(14.9), fret: 14, width: 4 }], length: 13 };
}
