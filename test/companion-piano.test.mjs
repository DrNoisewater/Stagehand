// The headset's piano: real key sizes, and lining the picture up from two fingertips.
import assert from 'node:assert';
import { keyLayout, fromTips, nearNotes, WHITE_W } from '../src/companion/pianolay.js';

const k88 = keyLayout(21, 108);
assert.equal(k88.keys.filter((k) => !k.black).length, 52, '88 keys: 52 white');
assert.ok(Math.abs(k88.width - 52 * WHITE_W) < 1e-9, 'about 1.22 m wide');
const k61 = keyLayout(36, 96);
// fingertips 1.4 m apart less one key, straight across in front of you
const across = k61.width - WHITE_W;
const p = fromTips({ x: -across / 2, y: -0.5, z: -0.4 }, { x: across / 2, y: -0.49, z: -0.4 }, 36, 96);
assert.ok(p && Math.abs(p.scale - 1) < 0.002 && Math.abs(p.yaw) < 1e-9 && Math.abs(p.x) < 1e-9, JSON.stringify(p));
assert.equal(fromTips({ x: 0, y: 0, z: 0 }, { x: 0.3, y: 0, z: 0 }, 36, 96), null, 'fingers far too close: not your piano');
assert.deepEqual(nearNotes([[0, 0.5, 60], [1, 0.5, 62], [5, 1, 64]], 0.8, 2).map((n) => n[2]), [62], 'gone by and far off are left out');
console.log('companion piano: key sizes, line-up from two fingertips, notes near now ✓');
