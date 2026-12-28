/* The Stagehand amp engine (WebAssembly build of native/dsp) inside an
 * AudioWorklet: used when the native sound engine isn't available. */
const MAXN = 4096;

class StagehandRigDsp extends AudioWorkletProcessor {
  constructor() {
    super();
    this.x = null;
    this.q = 0;
    // 4.36: the singer's microphone for Mouthpiece (never played: it only shapes the guitar)
    this.mp = null;
    this.mring = new Float32Array(8192);
    this.mw = 0;
    this.mr = 0;
    this.mstep = 1;
    this.turning = null; // a turned knob that hasn't taken over yet
    this.port.onmessage = (e) => this.onMessage(e.data);
  }

  views() {
    const b = this.x.memory.buffer;
    if (this.mem !== b) {
      this.mem = b;
      this.inb = new Float32Array(b, this.x.buf_in(), MAXN);
      this.L = new Float32Array(b, this.x.buf_l(), MAXN);
      this.R = new Float32Array(b, this.x.buf_r(), MAXN);
      this.M = new Float32Array(b, this.x.buf_meter(), 5);
      this.MB = this.x.buf_mouth ? new Float32Array(b, this.x.buf_mouth(), MAXN) : null;
      this.SH = this.x.buf_show ? new Float32Array(b, this.x.buf_show(), 64) : null;
    }
  }

  onMessage(m) {
    try {
      if (m.type === 'init') {
        // Modules can't always be posted into a worklet, so it arrives as bytes.
        const mod = m.module || new WebAssembly.Module(m.bytes);
        const inst = new WebAssembly.Instance(mod, {});
        const x = inst.exports;
        const need = x.mem_needed();
        const have = x.memory.buffer.byteLength;
        if (need > have) x.memory.grow(Math.ceil((need - have) / 65536));
        if (!x.init(sampleRate)) throw new Error('init failed');
        this.x = x;
        this.port.postMessage({ type: 'ready', rate: sampleRate });
        return;
      }
      if (!this.x) return;
      const x = this.x;
      if (m.type === 'build') {
        const bytes = m.bytes; /* UTF-8, encoded on the page */
        const mem = new Uint8Array(x.memory.buffer, x.buf_spec(), 16384);
        mem.set(bytes.subarray(0, 16383));
        mem[Math.min(bytes.length, 16383)] = 0;
        const ok = x.build(m.slot);
        this.port.postMessage({ type: 'built', slot: m.slot, ok: !!ok, id: m.id });
      } else if (m.type === 'turn') {
        // 4.69: a knob turned on the tone that's playing: it takes over by itself, everything still ringing.
        // Answered once it has (see process), one at a time.
        this.turn(m);
      } else if (m.type === 'refresh') {
        // 4.21: a stored tone put back to its just-built state (nothing left ringing or held)
        const ok = x.refresh ? x.refresh(m.slot) : 0;
        this.port.postMessage({ type: 'refreshed', slot: m.slot, ok: !!ok, id: m.id });
      } else if (m.type === 'mouth') {
        // 4.36: a port the microphone's sound comes in on (stereo, interleaved), or null to stop
        if (this.mp) this.mp.close();
        this.mp = m.port || null;
        this.mw = this.mr = 0;
        this.mstep = m.rate ? m.rate / sampleRate : 1;
        if (this.mp) this.mp.onmessage = (e) => this.mouthIn(e.data);
        if (x.mouth) x.mouth(this.mp ? 1 : 0);
      } else if (m.type === 'select') x.select(m.slot);
      else if (m.type === 'param') x.param(m.id, m.v);
      else if (m.type === 'nam') {
        // a real amp capture (.nam text) for a slot, before it's built
        const n = m.bytes ? m.bytes.length : 0;
        let ok = 0;
        let error = '';
        if (n > x.buf_nam_size()) error = 'That capture is too large.';
        else {
          if (n) new Uint8Array(x.memory.buffer, x.buf_nam(), n).set(m.bytes);
          ok = x.set_nam(m.slot, n, m.fullRig ? 1 : 0, m.gainRef ?? 0.5, m.trim || 0);
          if (!ok) {
            const p = x.nam_error();
            const b = new Uint8Array(x.memory.buffer, p, 200);
            let e = 0;
            while (e < 200 && b[e]) e++;
            error = new TextDecoder().decode(b.subarray(0, e));
            x.set_nam(m.slot, 0, 0, 0.5, 0);
          }
        }
        this.port.postMessage({ type: 'nam', slot: m.slot, id: m.id, ok: !!ok, error });
      } else if (m.type === 'ir') {
        const n = m.data ? Math.min(8192, m.data.length) : 0;
        if (n) new Float32Array(x.memory.buffer, x.buf_ir(), 8192).set(m.data.subarray(0, n));
        x.set_ir(m.slot, n);
      }
    } catch (err) {
      this.port.postMessage({ type: 'error', message: String((err && err.message) || err) });
    }
  }

  /** Not ok: the page builds the tone and picks it, as before. */
  turn(m) {
    const x = this.x;
    let ok = 0;
    try {
      if (x.turn && m.bytes.length < 16384) {
        const mem = new Uint8Array(x.memory.buffer, x.buf_spec(), 16384);
        mem.set(m.bytes);
        mem[m.bytes.length] = 0;
        ok = x.turn(m.slot);
      }
    } catch (err) {
      this.port.postMessage({ type: 'error', message: String((err && err.message) || err) });
    }
    if (ok) this.turning = m;
    else this.port.postMessage({ type: 'built', slot: m.slot, ok: false, id: m.id });
  }

  /** 4.36: the microphone's sound (its left side) into a short ring. */
  mouthIn(m) {
    const d = m && m.d;
    if (!d || !d.length) return;
    const r = this.mring;
    for (let i = 0; i < d.length; i += 2) r[this.mw++ & 8191] = d[i];
  }

  /** 4.36: n samples of the microphone at the engine's rate, kept as close to now as it can
   * (about two of its chunks behind; it catches up or waits a little when the two clocks drift). */
  mouthOut(n) {
    const r = this.mring, out = this.MB;
    const have = this.mw - this.mr;
    const want = 384 * this.mstep;
    if (have > 4096 || have < 0) this.mr = this.mw - want; // far behind (or reset): jump to now
    const st = this.mstep * (have > want * 2 ? 1.01 : have < want / 2 ? 0.99 : 1);
    for (let i = 0; i < n; i++) {
      if (this.mr + 1 >= this.mw) {
        out[i] = 0;
        continue;
      }
      const k = Math.floor(this.mr), f = this.mr - k;
      out[i] = r[k & 8191] * (1 - f) + r[(k + 1) & 8191] * f;
      this.mr += st;
    }
  }

  process(inputs, outputs) {
    const out = outputs[0];
    if (!this.x) return true;
    this.views();
    const inp = inputs[0] && inputs[0][0];
    const n = out[0].length;
    if (inp) this.inb.set(inp);
    else this.inb.fill(0, 0, n);
    if (this.mp && this.MB) this.mouthOut(n);
    this.x.process(n);
    if (this.turning && !this.x.turning()) {
      this.port.postMessage({ type: 'built', slot: this.turning.slot, ok: !!this.x.turned(), id: this.turning.id });
      this.turning = null;
    }
    out[0].set(this.L.subarray(0, n));
    if (out[1]) out[1].set(this.R.subarray(0, n));
    if (++this.q >= 18) {
      this.q = 0;
      this.x.meters();
      this.port.postMessage({ type: 'meters', m: Array.from(this.M), show: this.SH ? Array.from(this.SH) : null });
    }
    return true;
  }
}

registerProcessor('stagehand-rig-dsp', StagehandRigDsp);
