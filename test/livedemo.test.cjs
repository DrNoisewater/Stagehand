// The demo riff is live: a knob turned while it plays is heard straight away, it never clicks or runs dry, loops,
// and ends when it should. The real worker (workers/demo-worker.js) and worklet with the shipped engine.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const G = require('../src/renderer/data/gear2014.json');
const SR = 48000;
const at = (f) => path.join(__dirname, '../src/renderer', f);
const wasm = fs.readFileSync(at('worklets/rig-dsp.wasm'));

const spec = (gear) =>
  'kind\tguitar\n' +
  gear.map(([key, knobs = {}]) => {
    const t = G[key].t;
    let s = `gear\t${t === 'amp' ? 'amp' : t === 'rack' ? 'rack' : 'pre'}\t${key}\n`;
    for (const [n, , lo, hi, d] of G[key].k || []) s += `k\t${n}\t${n in knobs ? knobs[n] : d}\t${lo}\t${hi}\n`;
    return s;
  }).join('');
const caps = { key: '', nam: null, irKey: '', ir: null };

/** The worker and the worklet joined up; pull(blocks) plays. */
async function rigUp({ tone, di, loop }) {
  const errors = [];
  let toWorklet = null;
  let Node = null;
  const w = { postMessage: (m) => errors.push(m.message) };
  vm.runInNewContext(fs.readFileSync(at('workers/demo-worker.js'), 'utf8'), { self: w, WebAssembly, TextEncoder, Float32Array, Uint8Array, Array, String, Math, fetch: async () => ({ arrayBuffer: async () => wasm }) });
  class Proc {
    constructor() {
      this.port = { posted: [], postMessage: (m) => this.port.posted.push(m) };
    }
  }
  vm.runInNewContext(fs.readFileSync(at('worklets/demo-worklet.js'), 'utf8'), { AudioWorkletProcessor: Proc, registerProcessor: (_n, c) => (Node = c), Math });
  const node = new Node({ processorOptions: { start: 2560 } });
  const a = { postMessage: (m) => b.onmessage && b.onmessage({ data: m }) }; // the worklet's end
  const b = { postMessage: (m) => a.onmessage({ data: m }) }; // the worker's end
  toWorklet = a;
  node.port.onmessage({ data: { port: toWorklet } });
  await w.onmessage({ data: { type: 'start', wasmUrl: '', rate: SR, di, loop, params: [[0, 0.5], [1, 0.7], [2, -1], [3, 0.5], [4, 0.5], [5, 0.5], [6, 0.5], [10, 0]], tone: { spec: tone, caps, live: [] }, port: b } });
  const out = [];
  return {
    errors,
    node,
    out,
    turn: (s) => w.onmessage({ data: { type: 'tone', tone: { spec: s, caps: null, live: [] } } }),
    pull(blocks) {
      for (let k = 0; k < blocks; k++) {
        const L = new Float32Array(128);
        const go = node.process([], [[L, new Float32Array(128)]]);
        out.push(...L);
        if (!go) return false;
      }
      return true;
    },
  };
}
const pluck = (secs, hz = 196) => {
  const y = new Float32Array(Math.round(secs * SR));
  for (let i = 0; i < y.length; i++) for (let k = 1; k < 9; k++) y[i] += (0.14 / k) * Math.sin((2 * Math.PI * hz * k * i) / SR) * Math.min(1, i / 200) * Math.exp(-i / SR);
  return y;
};
const rms = (a, from, n) => Math.sqrt(a.slice(from, from + n).reduce((s, v) => s + v * v, 0) / n);
const jump = (a, from, to) => {
  let m = 0;
  for (let i = from + 1; i < to; i++) m = Math.max(m, Math.abs(a[i] - a[i - 1]));
  return m;
};
const PEDAL = 'Pedal_Tremolo' in G ? 'Pedal_Tremolo' : Object.keys(G).find((k) => /^Pedal_.*(OD|Drive|Distort)/i.test(k) && G[k].k && G[k].k.length);

test('a knob turned while the riff plays is heard within a tenth of a second or so, without a click', async () => {
  const [name, , lo, hi] = G[PEDAL].k[0];
  const r = await rigUp({ tone: spec([[PEDAL, { [name]: lo }]]), di: pluck(4), loop: true });
  const s = await rigUp({ tone: spec([[PEDAL, { [name]: lo }]]), di: pluck(4), loop: true });
  r.pull(300), s.pull(300);
  await r.turn(spec([[PEDAL, { [name]: hi }]]));
  r.pull(300), s.pull(300);
  assert.deepEqual(r.errors, []);
  const first = r.out.findIndex((v, i) => i >= 300 * 128 && Math.abs(v - s.out[i]) > 1e-3);
  assert.ok(first > 0, `${PEDAL} ${name} changed the sound`);
  const ms = ((first - 300 * 128) / SR) * 1000;
  assert.ok(ms < 120, `heard after ${ms.toFixed(0)} ms`);
  const before = jump(r.out, 5000, 300 * 128);
  assert.ok(jump(r.out, first, first + 9000) < Math.max(0.1, before * 3), 'no click');
});

test('a sweep keeps playing: never dry, and round again at the end', async () => {
  const [name, , lo, hi] = G[PEDAL].k[0];
  const r = await rigUp({ tone: spec([[PEDAL]]), di: pluck(1), loop: true });
  for (let i = 0; i < 40; i++) {
    await r.turn(spec([[PEDAL, { [name]: lo + ((hi - lo) * i) / 39 }]]));
    r.pull(13); // about 35 ms
  }
  r.pull(400);
  assert.deepEqual(r.errors, []);
  assert.ok(!r.node.dead);
  assert.ok(rms(r.out, SR + 6000, 4000) > 0.01, 'the second time round sounds');
});

test('once through: it ends by itself, and says so', async () => {
  const r = await rigUp({ tone: spec([[PEDAL]]), di: pluck(0.5), loop: false });
  while (r.pull(1) && r.out.length < SR * 2);
  assert.ok(Math.abs(r.out.length - SR * 0.5) < 6000, `${r.out.length} samples`);
  assert.equal(r.node.port.posted[0].type, 'ended');
});
