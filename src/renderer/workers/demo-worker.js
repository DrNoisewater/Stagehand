/* The demo riff, played through the amp engine as you listen (js/livedemo.js). It makes the sound a
 * moment ahead of the speakers (worklets/demo-worklet.js says how far it has played), so a knob you
 * turn is heard in the riff straight away, with its echoes ringing on, like on the real thing. */
const MAXN = 4096;
const STEP = 512; // samples made at a time
const SLOTS = 4;
let modP = null;
let x = null;
let port = null; // to the worklet
let di = null;
let loop = true;
let pos = 0; // in the riff
let sent = 0; // made and handed over
let played = 0; // as last heard from the worklet
let ahead = 3840; // how far ahead to stay
let active = -1;
let want = null; // the newest tone waiting to go on
let given = {}; // the live controls last sent
let sincePick = 1e9;
let over = false;
const nams = new Array(SLOTS).fill('');
const irs = new Array(SLOTS).fill('');

const spec = (text) => {
  const b = new TextEncoder().encode(text);
  const m = new Uint8Array(x.memory.buffer, x.buf_spec(), 16384);
  m.set(b.subarray(0, 16383));
  m[Math.min(b.length, 16383)] = 0;
};

let caps = { key: '', nam: null, irKey: '', ir: null }; // the real amp and the cabinet that go with the tone

function putOn(t) {
  if (t.caps) caps = t.caps;
  const slot = (active + 1) % SLOTS;
  const same = active >= 0 && nams[active] === caps.key && irs[active] === caps.irKey;
  // only knobs moved: the gear that's playing is turned, nothing starts over
  if (same && x.turn) {
    spec(t.spec);
    if (x.turn(slot)) {
      nams[slot] = caps.key;
      irs[slot] = caps.irKey;
      x.select(slot);
      active = slot;
      return true;
    }
  }
  if (nams[slot] !== caps.key || !x.turn) {
    nams[slot] = '';
    const n = caps.nam ? caps.nam.bytes : null;
    if (n && n.length <= x.buf_nam_size()) {
      new Uint8Array(x.memory.buffer, x.buf_nam(), n.length).set(n);
      if (!x.set_nam(slot, n.length, caps.nam.fullRig ? 1 : 0, caps.nam.gainRef ?? 0.5, 0)) x.set_nam(slot, 0, 0, 0.5, 0);
    } else x.set_nam(slot, 0, 0, 0.5, 0);
    nams[slot] = caps.key;
  }
  if (irs[slot] !== caps.irKey) {
    const n = caps.ir ? Math.min(8192, caps.ir.length) : 0;
    if (n) new Float32Array(x.memory.buffer, x.buf_ir(), 8192).set(caps.ir.subarray(0, n));
    x.set_ir(slot, n);
    irs[slot] = caps.irKey;
  }
  spec(t.spec);
  if (!x.build(slot)) return false;
  x.select(slot);
  active = slot;
  return true;
}

function live(list) {
  for (const [id, v] of list || []) if (given[id] !== v) x.param(id, (given[id] = v));
}

function make() {
  if (want && sincePick >= STEP * 3) {
    const t = want;
    want = null;
    live(t.live);
    if (putOn(t)) sincePick = 0;
    else self.postMessage({ type: 'error', message: 'That tone couldn’t be built.' });
  }
  const n = loop ? STEP : Math.min(STEP, di.length - pos);
  const inb = new Float32Array(x.memory.buffer, x.buf_in(), MAXN);
  for (let i = 0; i < n; ) {
    const m = Math.min(n - i, di.length - pos);
    inb.set(di.subarray(pos, pos + m), i);
    i += m;
    pos += m;
    if (pos >= di.length && loop) pos = 0;
  }
  x.process(n);
  const L = new Float32Array(x.memory.buffer, x.buf_l(), n).slice();
  const R = new Float32Array(x.memory.buffer, x.buf_r(), n).slice();
  sent += n;
  sincePick += n;
  over = !loop && pos >= di.length;
  port.postMessage({ L, R, last: over }, [L.buffer, R.buffer]);
}

function fill() {
  while (x && port && !over && active + (want ? 1 : 0) >= 0 && (active >= 0 || want) && sent - played < ahead) make();
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'start') {
      if (!modP) modP = fetch(m.wasmUrl).then((r) => r.arrayBuffer()).then((b) => WebAssembly.compile(b));
      const inst = await WebAssembly.instantiate(await modP, {});
      const ex = inst.exports;
      const need = ex.mem_needed();
      const have = ex.memory.buffer.byteLength;
      if (need > have) ex.memory.grow(Math.ceil((need - have) / 65536));
      if (!ex.init(m.rate)) throw new Error('The amp engine didn’t start.');
      for (const [id, v] of m.params) ex.param(id, v);
      x = ex;
      di = m.di;
      loop = m.loop;
      port = m.port;
      port.onmessage = (ev) => {
        played = ev.data.played;
        if (ev.data.dry) ahead = Math.min(14400, ahead + 1920); // it ran out once: stay further ahead
        fill();
      };
      want = m.tone;
      sincePick = 1e9;
      fill();
    } else if (m.type === 'tone') {
      want = { ...m.tone, caps: m.tone.caps || (want && want.caps) || null };
      fill();
    } else if (m.type === 'live' && x) live(m.list);
  } catch (err) {
    self.postMessage({ type: 'error', message: String((err && err.message) || err) });
  }
};
