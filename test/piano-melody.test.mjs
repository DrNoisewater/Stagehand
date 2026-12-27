import test from 'node:test';
import assert from 'node:assert/strict';
import { vocalOnly } from '../src/renderer/js/piano-melody.js';
import { partEvents } from '../src/renderer/js/piano-arrange.js';

const beats = Array.from({ length: 81 }, (_, i) => ({ t: i * 0.5, m: i % 4 ? -1 : i / 4 }));
const tab = (type, notes) => ({ type, beats, tuning: [0, 0, 0, 0, 0, 0], notes, length: 40 });

test('a guitar leaking into the vocals track is not a singer', () => {
  const lead = tab('lead', [{ t: 1, s: 2, f: 5 }, { t: 2, s: 2, f: 7 }, { t: 3, s: 2, f: 9 }]);
  const played = partEvents(lead).map((e) => e.top);
  const echoes = played.map((m, i) => ({ t: 1 + i + 0.02, d: 0.5, midi: m + 12 }));
  const singer = played.map((m, i) => ({ t: 1 + i, d: 0.5, midi: m + 1 }));
  assert.equal(vocalOnly(echoes, lead).length, 0);
  assert.equal(vocalOnly(singer, lead).length, 3);
});
