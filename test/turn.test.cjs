// Turning a knob on the tone that's playing (sh_engine_turn, through the shipped wasm): the echoes ring on, an amp
// turned up is louder, nothing clicks, and a change of gear is refused (the app builds that one instead).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const G = require('../src/renderer/data/gear2014.json');
const SR = 48000;
const N = 128;
const wasm = fs.readFileSync(path.join(__dirname, '../src/renderer/worklets/rig-dsp.wasm'));
const all = Object.entries(G);
const amp = all.find(([, g]) => g.t === 'amp' && (g.k || []).some((k) => k[0] === 'Gain'));
const echo = all.find(([key, g]) => /Delay|Echo/i.test(key) && g.t !== 'amp' && ['Mix', 'Feedback', 'Time'].every((n) => (g.k || []).some((k) => k[0] === n)));

const spec = (gear) =>
  'kind\tguitar\n' +
  gear.map(([key, knobs = {}]) => {
    const t = G[key].t;
    let s = `gear\t${t === 'amp' ? 'amp' : t === 'rack' ? 'rack' : 'pre'}\t${key}\n`;
    for (const [n, , lo, hi, d] of G[key].k || []) s += `k\t${n}\t${n in knobs ? knobs[n] : d}\t${lo}\t${hi}\n`;
    return s;
  }).join('');

async function engine(first) {
  const x = (await WebAssembly.instantiate(wasm, {})).instance.exports;
  const more = x.mem_needed() - x.memory.buffer.byteLength;
  if (more > 0) x.memory.grow(Math.ceil(more / 65536));
  assert.ok(x.init(SR));
  const say = (s) => {
    const b = new TextEncoder().encode(s + '\0');
    new Uint8Array(x.memory.buffer, x.buf_spec(), 16384).set(b);
  };
  [[0, 0.5], [1, 0.7], [2, -1], [3, 0.5], [4, 0.5], [5, 0.5], [6, 0.5], [10, 0]].forEach(([i, v]) => x.param(i, v));
  say(first);
  assert.ok(x.build(0));
  x.select(0);
  return {
    x,
    turn: (slot, s) => (say(s), x.turn(slot)),
    play(secs, f) {
      const out = new Float32Array(Math.ceil((secs * SR) / N) * N);
      for (let i = 0; i < out.length; i += N) {
        const inp = new Float32Array(x.memory.buffer, x.buf_in(), N);
        for (let j = 0; j < N; j++) inp[j] = f ? f(i + j) : 0;
        x.process(N);
        out.set(new Float32Array(x.memory.buffer, x.buf_l(), N), i);
      }
      return out;
    },
  };
}
const rms = (y, a = 0, b = y.length) => Math.sqrt(y.subarray(a, b).reduce((s, v) => s + v * v, 0) / (b - a));
const note = (hz, g = 0.1) => (i) => g * Math.sin((2 * Math.PI * hz * i) / SR);
const span = (key, n) => G[key].k.find((k) => k[0] === n);
const at = (key, n, p) => span(key, n)[2] + (span(key, n)[3] - span(key, n)[2]) * p;

test('an amp turned up is louder, without a click', async () => {
  const [key] = amp;
  const e = await engine(spec([[key, { Gain: at(key, 'Gain', 0.1) }]]));
  const quiet = e.play(1, note(196, 0.02));
  assert.equal(e.turn(1, spec([[key, { Gain: at(key, 'Gain', 0.9) }]])), 1);
  const over = e.play(1, note(196, 0.02));
  assert.equal(e.x.turned(), 1);
  assert.equal(e.x.selected(), 1);
  const db = 20 * Math.log10(rms(over, SR / 2) / rms(quiet, SR / 2));
  assert.ok(db > 2, `louder by ${db.toFixed(1)} dB`);
  const step = (y, a, b) => { let m = 0; for (let i = a + 1; i < b; i++) m = Math.max(m, Math.abs(y[i] - y[i - 1])); return m; };
  assert.ok(step(over, 0, 2400) < step(over, SR / 2, SR) * 1.5, 'no click as it takes over');
});

test('the echoes ring on when a knob turns', async () => {
  const [key] = echo;
  const a = { Mix: at(key, 'Mix', 0.6), Feedback: at(key, 'Feedback', 0.6) };
  const b = { ...a, Mix: at(key, 'Mix', 0.65) };
  const run = async (how) => {
    const e = await engine(spec([[key, a]]));
    e.play(0.8, note(330));
    if (how === 'turn') assert.equal(e.turn(1, spec([[key, b]])), 1);
    return e.play(0.8);
  };
  const [as, turned] = [await run('leave'), await run('turn')];
  const rest = Math.round(SR * 0.1);
  assert.ok(rms(as, rest) > 1e-4, 'there are echoes to hear');
  assert.ok(rms(turned, rest) > rms(as, rest) * 0.7, `${key}: ${rms(turned, rest)} against ${rms(as, rest)}`);
});

test('other gear isn’t a turned knob', async () => {
  const e = await engine(spec([[amp[0]]]));
  e.play(0.1, note(196));
  assert.equal(e.turn(1, spec([[echo[0]], [amp[0]]])), 0);
  assert.equal(e.x.selected(), 0);
});
