// 4.58: the song in the headset's speakers: pieces sent ahead over Wi-Fi come out whole, in tune and on time,
// with the two clocks a little apart; a piece that never came is a short dip, not a crash or a jump.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { HeadRing } from '../src/companion/headring.js';
const { Companion } = createRequire(import.meta.url)('../src/main/services/companion.js');

const RATE = 48000;
const PIECE = 1024;
/** Plays `sec` seconds of a sine through: the PC's clock, a headset whose clock runs `ppm` fast, pieces `lose` never come. */
function listen({ sec = 6, out = 48000, ppm = 0, ahead = 160, jitter = 0, lose = () => false } = {}) {
  const ring = new HeadRing(out);
  const T0 = 1e6; // the PC's clock (ms) when sample 0 is heard
  const wave = (i) => Math.sin((2 * Math.PI * 440 * i) / RATE) * 0.5;
  const L = new Float32Array(128);
  const R = new Float32Array(128);
  const heard = [];
  let piece = 0;
  let sync = 0;
  const blocks = Math.floor((sec * out) / 128);
  for (let b = 0; b < blocks; b++) {
    const time = (b * 128) / out; // the headset's own clock
    const pc = T0 - ahead + time * 1000 * (1 + ppm / 1e6); // the PC's, at the same moment
    // everything recorded so far has been sent (a few pieces later than others)
    while (T0 + ((piece + 1) * PIECE * 1000) / RATE - ahead + (jitter ? (piece % 5) * jitter : 0) <= pc) {
      const i0 = piece * PIECE;
      const d = new Int16Array(PIECE * 2);
      for (let i = 0; i < PIECE; i++) d[i * 2] = d[i * 2 + 1] = wave(i0 + i) * 32767;
      if (!lose(piece)) ring.push(i0, T0 + (i0 / RATE) * 1000, RATE, d);
      piece++;
    }
    if (time >= sync) ring.sync(pc - time * 1000), (sync += 0.2);
    ring.pull(L, R, time);
    for (let i = 0; i < 128; i++) heard.push([pc + (i / out) * 1000 - T0, L[i]]);
  }
  return { heard, ring, wave };
}
/** The song heard, against what it should have been at that very moment: how far apart in time (ms), and how clean. */
function against({ heard, wave }, from, to) {
  const span = heard.filter(([t]) => t >= from * 1000 && t < to * 1000);
  let s = 0;
  let c = 0;
  let p = 0;
  for (const [t, v] of span) {
    const a = 2 * Math.PI * 440 * (t / 1000);
    s += v * Math.sin(a);
    c += v * Math.cos(a);
    p += v * v;
  }
  const amp = (2 * Math.hypot(s, c)) / span.length;
  return { late: (Math.atan2(-c, s) / (2 * Math.PI * 440)) * 1000, amp, clean: (amp * amp) / 2 / (p / span.length) };
}

test('on time, in tune, whole', () => {
  for (const o of [{}, { out: 44100 }, { ppm: 80 }, { ppm: -120, jitter: 12 }]) {
    const r = listen(o);
    const a = against(r, 3, 5.5);
    assert.ok(Math.abs(a.late) < 0.6, `${JSON.stringify(o)} ${a.late.toFixed(2)} ms off`);
    assert.ok(Math.abs(a.amp - 0.5) < 0.01, `${JSON.stringify(o)} ${a.amp}`);
    assert.ok(a.clean > 0.99, `${JSON.stringify(o)} clean ${a.clean}`);
  }
});

test('a lost piece is a dip, then it carries on where it should', () => {
  const r = listen({ lose: (i) => i === 150 });
  const after = against(r, 4, 5.5);
  assert.ok(Math.abs(after.late) < 0.6 && after.clean > 0.998);
  const d = r.heard.map(([, v]) => v);
  let step = 0;
  for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]));
  assert.ok(step < 0.62, `no worse than silence: ${step}`);
});

test('pieces that come too late are counted, so the PC sends further ahead', () => {
  const r = listen({ sec: 3, ahead: 15 });
  assert.ok(r.ring.late > 1000);
  assert.equal(listen({ sec: 3 }).ring.late < 1000, true);
});

test('only headsets that can be heard get the song, marked with when it’s due', () => {
  const c = Object.create(Companion.prototype);
  const got = [];
  const conn = (device, sound, vr = true, ago = 0) => ({ device, sound, vr, heard: Date.now() - ago, sendBytes: (b) => got.push(['bytes', b]), send: (t) => got.push(['text', JSON.parse(t)]) });
  c.conns = new Set([conn({ id: 'a' }, true), conn({ id: 'b' }, false), conn(null, true)]);
  const d = new Int16Array([1, -2, 300, -400]);
  c.pushAudio({ rate: 44100, i: 9000, at: 1234.5, d });
  assert.equal(got.length, 1);
  const b = got[0][1];
  assert.equal(b.readUInt32LE(0), 0x53);
  assert.equal(b.readUInt32LE(4), 44100);
  assert.equal(b.readDoubleLE(8), 9000);
  assert.equal(b.readDoubleLE(16), 1234.5);
  assert.deepEqual([b.readInt16LE(24), b.readInt16LE(26), b.readInt16LE(28), b.readInt16LE(30)], [1, -2, 300, -400]);
  got.length = 0;
  c.pushLive({ type: 'key', on: true, m: 60 });
  assert.equal(got.length, 2, 'a key press goes to every paired headset');
  c.pushLive({ type: 'voice', k: 'on', m: 60 });
  assert.equal(got.length, 3, 'a piano note only to the ones that can be heard');
  c.pushLive({ type: 'nonsense' });
  c.pushAudio({ rate: 1 });
  assert.equal(got.length, 3);
});

test('the song only goes to a headset that’s on a head and answering; the rest of the time this computer has it', () => {
  const c = Object.create(Companion.prototype);
  const conn = (more) => ({ device: { id: 'a' }, sound: true, vr: true, heard: Date.now(), ...more });
  const ears = (x) => ((c.conns = new Set([x])), c._who().ears.length);
  assert.equal(ears(conn()), 1, 'on your head');
  assert.equal(ears(conn({ vr: false })), 0, 'lying on the desk, its app open');
  assert.equal(ears(conn({ sound: false })), 0, 'it can’t make sound yet');
  const x = conn({ heard: Date.now() - 3500 });
  assert.equal(ears(x), 0, 'not a word for three seconds: asleep, switched off, or out of Wi-Fi');
  assert.equal(c._who().online.size, 1, 'still counted as there for a moment');
  x.heard = Date.now();
  assert.equal(ears(x), 0, 'back: not at the first word, or the song would jump to and fro');
  x.hushed -= 2500;
  assert.equal(ears(x), 1, 'but soon');
  x.heard -= 6000;
  c._who();
  assert.deepEqual([c._who().online.size, c._who().worn.size], [0, 0], 'and after a while it isn’t called connected any more');
});
