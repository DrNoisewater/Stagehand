// 4.58: the Pianist part, on a made-up song: C G Am F, power chords, a bass player, and a singer who slides.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pianistArrangement, LEVELS } from '../src/renderer/js/piano-pianist.js';
import { songHarmony } from '../src/renderer/js/piano-harmony.js';
import { grandVoice } from '../src/renderer/js/pianogrand.js';
import { pickFunny, RECORDED } from '../src/renderer/js/pianofunny.js';

const BEAT = 0.5;
const BARS = 16;
const beats = Array.from({ length: BARS * 4 + 4 }, (_, i) => ({ t: i * BEAT, m: i % 4 ? -1 : i / 4 }));
const ROOTS = [48, 43, 45, 41]; // C G A F, as the guitar's power chords
const THIRDS = [4, 4, 3, 4];
const OPEN = [40, 45, 50, 55, 59, 64];
const at = (midi, tun) => {
  for (let s = tun.length - 1; s >= 0; s--) if (midi >= tun[s] && midi - tun[s] <= 20) return { s, f: midi - tun[s] };
  return { s: 0, f: 0 };
};
const TUNE = [[0, 64], [1, 67], [2, 67], [3, 64], [4, 62], [6, 59], [8, 60], [9, 64], [10, 69], [12, 69], [13, 67], [14, 65]]; // beat in four bars, key

function song() {
  const rhythm = { type: 'rhythm', tuning: [0, 0, 0, 0, 0, 0], beats, notes: [], chordEvents: [] };
  const bass = { type: 'bass', tuning: [0, 0, 0, 0], beats, notes: [], chordEvents: [] };
  const tune = [];
  for (let b = 0; b < BARS; b++) {
    const r = ROOTS[b % 4];
    for (let q = 0; q < 4; q++) {
      const t = (b * 4 + q) * BEAT;
      rhythm.chordEvents.push({ t, sus: 0.4, strings: [r, r + 7].map((m) => at(m, OPEN)) });
      bass.notes.push({ t, sus: 0.4, ...at(r - 12, OPEN.slice(0, 4).map((x) => x - 12)) });
    }
  }
  for (let p = 0; p < BARS / 4; p++) for (const [q, midi] of TUNE) tune.push({ t: (p * 16 + q) * BEAT, d: 0.45, midi });
  return { rhythm, bass, lead: null, tune, beats, length: BARS * 4 * BEAT + 1, lyrics: tune.map((n) => ({ t: n.t, d: n.d, w: 'la' })) };
}

/** The same tune sung: a slide up into every note, a drop off the end of it, and a little flat. */
function sung(tune, length) {
  const T = Math.round(length / 0.01);
  const midi = new Float32Array(T).fill(NaN);
  const conf = new Float32Array(T);
  for (const n of tune) {
    for (let f = Math.round(n.t / 0.01); f < Math.round((n.t + n.d) / 0.01); f++) {
      const u = f * 0.01 - n.t;
      midi[f] = n.midi - 0.15 + (u < 0.07 ? -1.6 * (1 - u / 0.07) : 0) + (u > n.d - 0.1 ? -1.8 * ((u - n.d + 0.1) / 0.1) : 0);
      conf[f] = 0.85;
    }
  }
  return { t0: 0, hop: 0.01, midi, conf, clear: conf };
}

test('power chords become the real chords: C G Am F', () => {
  const a = pianistArrangement(song());
  const seen = new Set(a.chords.filter((c) => c.pcs && c.pcs.length >= 3).map((c) => c.pcs.map((p) => p % 12).sort((x, y) => x - y).join()));
  ROOTS.forEach((r, i) => assert.ok(seen.has([r % 12, (r + THIRDS[i]) % 12, (r + 7) % 12].sort((x, y) => x - y).join()), `chord ${i}`));
  assert.equal(typeof songHarmony, 'function');
});

test('never more keys than a hand has fingers for, nor further than it reaches', () => {
  const a = pianistArrangement(song());
  for (const [lv, notes] of Object.entries(a.levels)) {
    assert.ok(notes.length > 20, lv);
    for (const hand of ['L', 'R']) {
      const mine = notes.filter((n) => n.hand === hand);
      for (const n of mine) {
        const on = mine.filter((m) => m.t <= n.t + 0.01 && m.t + m.d > n.t + 0.06).map((m) => m.midi);
        assert.ok(on.length <= LEVELS[lv].keys, `${lv} ${hand}: ${on.length} keys at ${n.t}`);
        assert.ok(Math.max(...on) - Math.min(...on) <= 12, `${lv} ${hand}: too wide at ${n.t}`);
      }
    }
  }
});

test('the bass player’s note is at the bottom, and the tune is all there', () => {
  const a = pianistArrangement(song());
  for (const lv of ['medium', 'hard', 'expert']) {
    for (let b = 0; b < BARS; b++) {
      const low = a.levels[lv].filter((n) => Math.abs(n.t - b * 4 * BEAT) < 0.03).sort((x, y) => x.midi - y.midi)[0];
      assert.equal(low.midi % 12, ROOTS[b % 4] % 12, `${lv} bar ${b}`);
    }
    for (const [q, m] of TUNE) assert.ok(a.levels[lv].some((n) => n.hand === 'R' && Math.abs(n.t - q * BEAT) < 0.06 && n.midi % 12 === m % 12), `${lv} beat ${q}`);
  }
});

test('a singer sliding in and dropping off doesn’t add sharps, flats or extra notes', () => {
  const s = song();
  const a = pianistArrangement({ ...s, tune: null, track: sung(s.tune, s.length) });
  const mine = a.levels.hard.filter((n) => n.role === 'melody');
  assert.ok(mine.length >= s.tune.length * 0.95 && mine.length <= s.tune.length * 1.02, `${mine.length} for ${s.tune.length}`);
  assert.ok(mine.every((n) => [0, 2, 4, 5, 7, 9, 11].includes(n.midi % 12)));
});

test('any part of the song may be missing', () => {
  const s = song();
  for (const x of [{ ...s, bass: null }, { ...s, rhythm: null }, { ...s, tune: null, lyrics: [] }, { ...s, beats: [], rhythm: { ...s.rhythm, beats: [] }, bass: { ...s.bass, beats: [] } }]) {
    const a = pianistArrangement(x);
    assert.ok(Object.values(a.levels).flat().every((n) => Number.isFinite(n.t) && n.d > 0 && Number.isInteger(n.midi)));
    assert.ok(a.levels.hard.length > 10);
  }
  // it's the only part there is to pick, so one guitar or a bass alone must still make both hands
  const none = { ...s, rhythm: null, bass: null, tune: null, lyrics: [] };
  const lead = { type: 'lead', tuning: [0, 0, 0, 0, 0, 0], beats, notes: s.tune.map((n) => ({ t: n.t, sus: n.d, ...at(n.midi, OPEN) })), chordEvents: [] };
  for (const x of [{ ...none, lead }, { ...none, rhythm: s.rhythm }, { ...none, bass: s.bass }]) {
    const { levels } = pianistArrangement(x);
    for (const [name, notes] of Object.entries(levels)) for (const hand of ['L', 'R']) assert.ok(notes.filter((n) => n.hand === hand).length > 10, `${name} ${hand}`);
  }
});

test('the recorded sounds: silent until loaded; a big dog low, a small one high', () => {
  assert.equal(grandVoice({ ctx: {} }, 'grand', 60, 0.8), null);
  for (const k of RECORDED) for (let m = 21; m <= 108; m++) assert.ok(Math.abs(12 * Math.log2(pickFunny(k, m).rate)) <= (k === 'bubble' ? 14 : 8), `${k} ${m}`);
  assert.notEqual(pickFunny('dog', 57).i, pickFunny('dog', 81).i);
  assert.notEqual(pickFunny('cat', 72, 0).i, pickFunny('cat', 72, 1).i);
});

test('a singer who carries on after the last chord doesn’t stop the part being written (4.60)', () => {
  const s = song();
  const tune = [...s.tune];
  // the band stops two bars early, the singer doesn't, and sings over themselves (the reader asks back and forth)
  const stop = (BARS - 2) * 4 * BEAT;
  for (const tab of [s.rhythm, s.bass]) {
    tab.notes = tab.notes.filter((n) => n.t < stop);
    tab.chordEvents = tab.chordEvents.filter((c) => c.t < stop);
  }
  for (let q = 0; q < 10; q++) tune.push({ t: s.length + q * BEAT, d: 0.4, midi: 64 + (q % 3) });
  const track = sung(tune, s.length + 8);
  const a = pianistArrangement({ ...s, tune: null, track, length: s.length + 8 });
  assert.ok(a.levels.expert.length > 20);
});

/** 4.61: a band leaning on 1, 1a, 2&, 3, 3a, 4& while the singer talks away in sixteenths, never quite in time. */
const LEAN = [0, 3, 6, 8, 11, 14];
function busy() {
  const s = song();
  const step = BEAT / 4;
  const off = (i, much) => Math.sin(i * 12.9898) * much;
  s.rhythm.chordEvents = [];
  s.bass.notes = [];
  s.tune = [];
  for (let b = 0; b < BARS; b++) {
    const r = ROOTS[b % 4];
    for (const x of LEAN) {
      const t = (b * 16 + x) * step + off(b * 16 + x, 0.012);
      s.rhythm.chordEvents.push({ t, sus: 0.2, strings: [r, r + 7].map((m) => at(m, OPEN)) });
      s.bass.notes.push({ t, sus: 0.2, ...at(r - 12, OPEN.slice(0, 4).map((x) => x - 12)) });
    }
    if (b % 4 < 3) for (let x = 0; x < 14; x++) if (x % 5 !== 4) s.tune.push({ t: Math.max(0, (b * 16 + x) * step + 0.02 + off(b * 31 + x * 7, 0.05)), d: 0.1, midi: [64, 64, 64, 67, 62][Math.floor(x / 3)] });
  }
  s.tune.sort((a, b) => a.t - b.t);
  s.lyrics = s.tune.map((n) => ({ t: n.t, d: n.d, w: 'la' }));
  return s;
}

test('no note lands on top of another: one key, two hands, or a hair apart (4.61)', () => {
  for (const s of [song(), busy()]) {
    for (const [lv, notes] of Object.entries(pianistArrangement(s).levels)) {
      notes.forEach((n, i) => {
        for (let j = i + 1; j < notes.length && notes[j].t < n.t + n.d + 0.1; j++) {
          const m = notes[j];
          const both = m.t < n.t + n.d - 0.001;
          const gap = m.t - n.t;
          const say = `${lv} at ${n.t.toFixed(2)}: ${n.hand}${n.midi} and ${m.hand}${m.midi}`;
          if (m.midi === n.midi) assert.ok(gap >= 0.099 && n.t + n.d < m.t - 0.02, `one key twice, ${say}`);
          assert.ok(gap < 0.005 || gap >= 0.069, `a stumble, ${say}`);
          if (!both) continue;
          assert.notEqual(Math.abs(m.midi - n.midi), 1, `a semitone, ${say}`);
          if (m.hand !== n.hand) assert.ok(m.hand === 'R' ? m.midi > n.midi : m.midi < n.midi, `hands crossed, ${say}`);
        }
      });
    }
  }
});

test('the song’s rhythm goes on under a busy singer (4.61)', () => {
  const { levels } = pianistArrangement(busy());
  const stepOf = (n) => Math.round((n.t / BEAT) * 4) % 16;
  for (const lv of ['hard', 'expert']) {
    const tune = levels[lv].filter((n) => n.role === 'melody');
    const again = tune.filter((n, i) => i && tune[i - 1].midi === n.midi && n.t - tune[i - 1].t < 0.6);
    assert.ok(again.length > 10 && again.every((n) => LEAN.includes(stepOf(n)) || stepOf(n) % 4 === 0), `${lv}: pecking`);
    const rest = levels[lv].filter((n) => n.role !== 'melody').map(stepOf);
    assert.ok(rest.filter((x) => LEAN.includes(x)).length > rest.length * 0.85, `${lv}: chords off the groove`);
    for (const x of LEAN) assert.ok(new Set(levels[lv].filter((n) => stepOf(n) === x).map((n) => Math.floor(n.t / BEAT / 4 + 0.01))).size >= BARS * 0.8, `${lv}: step ${x} is missing`);
  }
});
