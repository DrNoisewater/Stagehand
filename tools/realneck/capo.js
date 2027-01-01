// a capo on 2: open shapes by it (CHART=capo)
const b = 60 / 96, A = (beat) => 1 + beat * b;
export function guitarTab() {
  const SH = { A: [[5, 4, 0, 0, 0, 5], [2, 1, 0, 0, 0, 3]], E: [[-1, -1, 0, 4, 5, 4], [0, 0, 0, 1, 3, 2]], 'F#m': [[0, 4, 4, 0, 0, 0], [0, 2, 3, 0, 0, 0]], D: [[-1, 5, 4, 0, 3, 0], [0, 3, 2, 0, 1, 0]] };
  const names = Object.keys(SH), chordEvents = [], beats = [];
  for (let i = 0; i < 40; i++) beats.push({ t: A(i), m: i % 4 ? -1 : i / 4 });
  names.forEach((n, c) => [0, 1, 2].forEach((k) => chordEvents.push({ t: A(c * 3 + k), chord: c, sus: b * 0.9, strings: SH[n][0].map((f, s) => ({ s, f })).filter((x) => x.f >= 0) })));
  return { type: 'lead', strings: 6, capo: 2, tuning: [0, 0, 0, 0, 0, 0], notes: [{ t: A(13), s: 4, f: 9, sus: b }, { t: A(14), s: 4, f: 10, sus: b }], chordEvents, beats, chords: names.map((name) => ({ name, frets: SH[name][0], fingers: SH[name][1] })), anchors: [{ t: 0, fret: 3, width: 4 }, { t: A(12.9), fret: 9, width: 4 }], length: 14 };
}
