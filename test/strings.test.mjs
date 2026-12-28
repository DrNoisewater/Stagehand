// The strings that wake up (strings3d.js): calm in a fast run, there in time, and gone where nobody plays.
import assert from 'node:assert/strict';
import { createStringLife, neckShown, gauge, isWound } from '../src/renderer/js/strings3d.js';

class V {
  constructor(x = 0, y = 0, z = 0, w = 0) { Object.assign(this, { x, y, z, w }); }
  set(x, y, z, w = 0) { return Object.assign(this, { x, y, z, w }); }
}
let ms = 1000;
performance.now = () => ms;
const life = createStringLife({ Vector3: V, Vector4: V });
// frets 5 and 7 in turn on one string, 12 notes a second, then a rest and an open string
const T = [];
for (let i = 0; i < 24; i++) T.push({ t: 2 + i / 12, sus: 0, notes: [{ s: 1, f: i % 2 ? 7 : 5 }] });
T.push({ t: 8, sus: 1, notes: [{ s: 0, f: 0 }] });
const step = (t) => life.step(t, 4, 8, T, 0, (n) => n.f || 6, 2.4);
let last = null;
let most = 0;
for (let t = 0; t < 10; t += 1 / 60, ms += 1000 / 60) {
  step(t);
  const w = life.wake[1];
  const light = w.y * Math.exp(-(((5 - w.x) / w.z) ** 2)); // the light at fret 5
  if (last !== null) most = Math.max(most, Math.abs(light - last));
  last = light;
  if (Math.abs(t - 0.4) < 0.005) assert(w.y < 0.05, 'asleep well before its first note');
  if (Math.abs(t - 2) < 0.005) assert(w.y > 0.8, `awake as the note lands (${w.y.toFixed(2)})`);
  if (Math.abs(t - 6) < 0.005) assert(w.y < 0.05, 'asleep again in the rest');
  if (Math.abs(t - 8.5) < 0.005) assert(life.wake[0].y > 0.7 && life.wake[0].z > 2, 'an open string lights up wide, and stays lit while it rings');
}
assert(most < 0.12, `never flickers: the light moves ${most.toFixed(3)} at most from one picture to the next`);
assert.equal(neckShown(life.play, 6), 1);
assert.equal(neckShown(life.play, 14), 0);
life.rest();
assert.equal(neckShown(life.play, 24), 1);
assert(gauge(6, 0) > gauge(6, 5) * 2 && gauge(4, 3) > gauge(6, 3) && isWound(6, 2) && !isWound(6, 3) && isWound(4, 3));
console.log(`strings: ok (most change between pictures ${most.toFixed(3)})`);
