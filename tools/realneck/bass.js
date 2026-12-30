// a bass line: open strings, a run up the neck, a slide and a bend
const b = 60 / 96, A = (beat) => 1 + beat * b;
export function guitarTab() {
  const notes = [], n = (beat, s, f, sus, o = {}) => notes.push({ t: A(beat), s, f, sus: sus * b, ...o });
  n(0, 0, 0, 0.9); n(1, 0, 3, 0.45); n(1.5, 1, 2, 0.45); n(2, 1, 5, 0.9); n(3, 2, 2, 0.45); n(3.5, 2, 5, 0.45); n(4, 3, 4, 0.9); n(5, 3, 7, 0.9, { slideTo: 9 });
  n(6, 3, 9, 0.45); n(6.5, 2, 9, 0.45); n(7, 3, 12, 0.45); n(7.5, 3, 14, 0.45); n(8, 3, 16, 1.9, { bends: [{ t: 0, step: 0 }, { t: 0.3, step: 1 }], vibrato: true });
  const beats = []; for (let i = 0; i < 24; i++) beats.push({ t: A(i), m: i % 4 ? -1 : i / 4 });
  return { type: 'bass', strings: 4, tuning: [0, 0, 0, 0], notes, chordEvents: [], chords: [], beats, anchors: [{ t: 0, fret: 1, width: 4 }, { t: A(3.9), fret: 4, width: 4 }, { t: A(5.9), fret: 9, width: 4 }, { t: A(6.9), fret: 12, width: 4 }], length: 9 };
}
