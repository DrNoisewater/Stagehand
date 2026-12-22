// The headset's piano: real key sizes, and where the picture goes from two touched keys.
import assert from 'node:assert';
import { keyLayout, fromEnds, keyX, middleOf, nearNotes, WHITE_W } from '../src/companion/pianolay.js';

const k88 = keyLayout(21, 108);
assert.equal(k88.keys.filter((k) => !k.black).length, 52, '88 keys: 52 white');
assert.ok(Math.abs(k88.width - 52 * WHITE_W) < 1e-9, 'about 1.22 m wide');
// black keys sit where a real piano's do: C♯ a little low, E♭ a little high, G♯ in the middle
const x = (m) => k88.keys.find((k) => k.midi === m).x;
const crack = (m) => (x(m - 1) + x(m + 1)) / 2;
assert.ok(x(61) < crack(61) - 0.002 && x(63) > crack(63) + 0.002 && Math.abs(x(68) - crack(68)) < 1e-9);
// two fingertips on the ends of a 61-key piano, straight across in front of you
const half = (keyX(96) - keyX(36)) / 2;
const mark = (midi, x, y = -0.5) => ({ midi, p: [x, y, -0.4], finger: true });
const { pose } = fromEnds(mark(36, -half), mark(96, half, -0.49));
assert.ok(Math.abs(pose.scale - 1) < 0.002 && Math.abs(pose.yaw) < 1e-9, JSON.stringify(pose));
assert.ok(Math.abs(pose.x + middleOf(36, 96)) < 1e-9, 'kept as a full piano’s place');
assert.equal(fromEnds(mark(36, 0), mark(96, 0.3)).miss, 'size', 'fingers far too close: not your piano');
assert.equal(fromEnds(mark(96, 0), mark(36, 0.8)).miss, 'order');
assert.deepEqual(nearNotes([[0, 0.5, 60], [1, 0.5, 62], [5, 1, 64]], 0.8, 2).map((n) => n[2]), [62], 'gone by and far off are left out');
console.log('companion piano: key sizes, marking the two ends, notes near now ✓');
