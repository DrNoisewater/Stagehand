/**
 * Stagehand's own drum kit, made on the page (no recordings). Every voice is
 * rendered once into a buffer, a few takes of each, so a hit is only a buffer
 * start. It plays on the same bus as the song (engine.extraOut()).
 *
 * drumSound.hit(piece, vel, { open, at, always }): `at` is a time on the audio
 * clock (none: now); `always` sounds even with the kit's sounds switched off
 * (recordings, the click, computer keys). Event: 'change'.
 *
 * A kit that makes its own sound is remembered here, by its name, for the whole app: sounds(from, kit) says whether
 * a hit you play on it is for Stagehand to sound.
 */
import { stagehandSounds } from './drumlevels.js';

const KEY = 'stagehand.drumsound';

function saved() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
}

/* ---------------------------------------------------------------- voices -- */

const rnd = () => Math.random() * 2 - 1;
const vary = (x, by = 0.015) => x * (1 + rnd() * by);

function filters(r) {
  return {
    hp: (hz) => {
      let y = 0;
      let x1 = 0;
      const a = Math.exp((-2 * Math.PI * hz) / r);
      return (x) => {
        y = a * (y + x - x1);
        x1 = x;
        return y;
      };
    },
    lp: (hz) => {
      let y = 0;
      const a = 1 - Math.exp((-2 * Math.PI * hz) / r);
      return (x) => (y += a * (x - y));
    },
  };
}

/** Adds one dying sine to d (a two-step recurrence: far cheaper than Math.sin for every sample). */
function ring(d, r, hz, amp, decay, attack = 0) {
  const w = (2 * Math.PI * hz) / r;
  const k = 2 * Math.cos(w);
  const fall = Math.exp(-decay / r);
  const rise = attack ? Math.exp(-1 / (attack * r)) : 0;
  const ph = Math.random() * Math.PI * 2;
  let y2 = Math.sin(ph - 2 * w);
  let y1 = Math.sin(ph - w);
  let env = amp;
  let soft = 1;
  for (let i = 0; i < d.length; i++) {
    const y = k * y1 - y2;
    y2 = y1;
    y1 = y;
    d[i] += y * env * (1 - soft);
    env *= fall;
    soft *= rise;
  }
}

/** The recipes: seconds long, how loud, where it sits left to right, how many takes, and how to make one. */
function recipes(r) {
  const { hp, lp } = filters(r);
  const drum = (f0, f1, drop, dec, noise) => (d) => {
    const f = lp(vary(3800, 0.1));
    const a = vary(f0);
    const b = vary(f1);
    const over = vary(1.59, 0.02);
    let ph = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / r;
      ph += (2 * Math.PI * (b + (a - b) * Math.exp(-t * drop))) / r;
      d[i] = Math.tanh((Math.sin(ph) + 0.28 * Math.sin(ph * over) * Math.exp(-t * 14)) * Math.exp(-t * dec) * 1.6) + f(rnd()) * noise * Math.exp(-t * 45);
    }
  };
  const kick = (d) => {
    const f = lp(2600);
    const a = vary(165, 0.03);
    let ph = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / r;
      ph += (2 * Math.PI * (46 + (a - 46) * Math.exp(-t * 32))) / r;
      d[i] = Math.tanh(Math.sin(ph) * Math.exp(-t * 8.5) * 2.1) + f(rnd()) * 0.7 * Math.exp(-t * 150);
    }
  };
  const snare = (tone, noise, dec) => (d) => {
    const h = hp(1400);
    const l = lp(vary(9000, 0.08));
    const a = vary(188);
    const b = vary(331);
    let p = 0;
    let q = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / r;
      p += (2 * Math.PI * (a + 60 * Math.exp(-t * 60))) / r;
      q += (2 * Math.PI * b) / r;
      d[i] = Math.tanh((Math.sin(p) + 0.5 * Math.sin(q)) * tone * Math.exp(-t * 26) + l(h(rnd())) * noise * (Math.exp(-t * dec) + 0.8 * Math.exp(-t * 90)));
    }
  };
  const hats = (dec) => (d) => {
    const a = hp(6200);
    const b = hp(6200);
    const parts = [2050, 3079, 3693, 4100, 5410, 8000].map((f) => vary(f, 0.02));
    const ph = parts.map(() => Math.random() * 6);
    for (let i = 0; i < d.length; i++) {
      const t = i / r;
      let s = 0;
      for (let k = 0; k < parts.length; k++) {
        ph[k] += (2 * Math.PI * parts[k]) / r;
        s += Math.sin(ph[k]) > 0 ? 1 : -1;
      }
      d[i] = b(a((s / parts.length) * 0.7 + rnd() * 0.75)) * (Math.exp(-t * dec) + 0.7 * Math.exp(-t * dec * 8));
    }
  };
  // a crash is a cloud of partials that don't agree, over a hiss that starts bright and darkens
  const crash = function* (d) {
    for (let k = 0; k < 70; k++) {
      const hz = 320 * 30 ** ((k + Math.random()) / 70);
      ring(d, r, hz, 0.02 + Math.random() * 0.035, 1.3 + hz / 3200 + Math.random(), 0.004 + Math.random() * 0.02);
      yield;
    }
    const h = hp(3200);
    let y = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / r;
      const open = 0.25 + 0.7 * Math.exp(-t * 2.2); // the hiss darkens as it dies
      y += open * (h(rnd()) - y);
      d[i] += y * (0.75 * Math.exp(-t * 2.4) + 0.9 * Math.exp(-t * 18)) * Math.min(1, t * 500);
    }
  };
  // a ride: a clear stick "ping" over a low, long shimmer
  const ride = function* (d) {
    for (const [hz, amp, dec] of [[523, 0.1, 2.2], [1210, 0.13, 2.6], [2047, 0.1, 2.4], [2690, 0.16, 3.4], [3533, 0.22, 4.2], [4790, 0.14, 5]]) ring(d, r, vary(hz, 0.004), amp, dec), yield;
    for (let k = 0; k < 34; k++) ring(d, r, 600 * 14 ** Math.random(), 0.012 + Math.random() * 0.018, 1.8 + Math.random() * 2, 0.01), yield;
    const h = hp(5500);
    for (let i = 0; i < d.length; i++) {
      const t = i / r;
      d[i] += h(rnd()) * (0.5 * Math.exp(-t * 110) + 0.07 * Math.exp(-t * 3));
    }
  };
  const bell = (d) => {
    for (const [hz, amp, dec] of [[880, 0.4, 3], [1320, 0.3, 3.4], [2112, 0.35, 3.8], [2960, 0.2, 4.6], [4180, 0.12, 6]]) ring(d, r, vary(hz, 0.004), amp, dec);
    const h = hp(4000);
    for (let i = 0; i < d.length; i++) d[i] += h(rnd()) * 0.5 * Math.exp((-i / r) * 140);
  };
  const click = (hz) => (d) => {
    for (let i = 0; i < d.length; i++) d[i] = Math.sin((2 * Math.PI * hz * i) / r) * Math.exp((-i / r) * 130);
  };
  return {
    kick: { secs: 0.5, level: 1, pan: 0, takes: 3, make: kick },
    snare: { secs: 0.36, level: 0.8, pan: -0.08, takes: 3, make: snare(0.8, 1.5, 15) },
    ghost: { secs: 0.22, level: 0.7, pan: -0.08, takes: 3, make: snare(0.6, 0.7, 24) },
    tom1: { secs: 0.6, level: 0.8, pan: -0.15, takes: 3, make: drum(260, 148, 22, 7.5, 0.35) },
    tom2: { secs: 0.7, level: 0.85, pan: 0.12, takes: 3, make: drum(205, 112, 20, 6.5, 0.35) },
    floor: { secs: 0.9, level: 0.95, pan: 0.35, takes: 3, make: drum(150, 78, 18, 5.4, 0.35) },
    hat: { secs: 0.16, level: 0.34, pan: -0.3, takes: 3, make: hats(42) },
    open: { secs: 0.9, level: 0.32, pan: -0.3, takes: 2, make: hats(6) },
    crash: { secs: 2.6, level: 0.55, pan: -0.45, takes: 2, make: crash },
    ride: { secs: 2, level: 0.36, pan: 0.4, takes: 3, make: ride },
    bell: { secs: 1.3, level: 0.3, pan: 0.4, takes: 2, make: bell },
    click: { secs: 0.04, level: 0.35, pan: 0, takes: 1, make: click(1100) },
    accent: { secs: 0.04, level: 0.45, pan: 0, takes: 1, make: click(1700) },
  };
}

/**
 * Every voice of the kit. slice: ms of work at a time, with the screen's turn in between: a headset has to draw a
 * picture every 11 ms, and the kit in one go took it a second and more.
 */
async function render(ctx, slice = 12) {
  const out = {};
  let from = performance.now();
  const rest = async () => {
    if (performance.now() - from < slice) return;
    await new Promise((done) => setTimeout(done));
    from = performance.now();
  };
  for (const [name, v] of Object.entries(recipes(ctx.sampleRate))) {
    const takes = [];
    for (let n = 0; n < v.takes; n++) {
      const b = ctx.createBuffer(1, Math.round(v.secs * ctx.sampleRate), ctx.sampleRate);
      const d = b.getChannelData(0);
      // (the long ones say where they can be left for a moment)
      const parts = v.make(d);
      if (parts) for (const _ of parts) await rest();
      let peak = 0;
      for (const x of d) peak = Math.max(peak, Math.abs(x));
      for (let i = 0; i < d.length; i++) d[i] *= (0.9 / (peak || 1)) * Math.min(1, (d.length - i) / 600);
      takes.push(b);
      await rest();
    }
    out[name] = { ...v, takes, next: 0 };
  }
  return out;
}

function roomFor(ctx) {
  const r = ctx.sampleRate;
  const b = ctx.createBuffer(2, Math.round(0.55 * r), r);
  const { lp } = filters(r);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    const f = lp(5000);
    for (let i = 0; i < d.length; i++) d[i] = i < r * 0.006 ? 0 : f(rnd()) * Math.exp((-i / r) * 10) * 0.5;
  }
  return b;
}

/* ---------------------------------------------------------------- the kit -- */

export const drumSound = new (class extends EventTarget {
  constructor() {
    super();
    const s = saved();
    this.volume = Math.max(0, Math.min(1, s.volume ?? 0.8));
    this.muted = !!s.muted;
    this.own = { ...(s.own || {}) }; // kit name → true: you hear its own sound
    this.ctx = null;
    this._voices = null;
    this._gain = null;
    this._engine = null;
    this._making = null;
    this._open = []; // open hi-hats still ringing: { gain, at }
  }

  /** Another way out than the song's bus (the headset's own speakers): { extraOut(), addEventListener() } as the engine has. */
  useBus(engine) {
    this._engine = engine;
  }

  /** Ready to play on the song's bus; safe to call often. */
  async ensure() {
    if (this._making) return this._making;
    this._making = this._connect().finally(() => (this._making = null));
    return this._making;
  }

  async _connect() {
    if (!this._engine) {
      this._engine = (await import('./stage.js')).engine;
      // the song's audio context was replaced (new sample rate): pick the new one up
      this._engine.addEventListener('context', () => {
        const was = !!this.ctx;
        this.ctx = null;
        if (was) this.ensure().catch(() => {});
      });
    }
    const { ctx, node } = await this._engine.extraOut();
    if (this.ctx === ctx) return;
    const voices = await render(ctx, this._engine.slice);
    const gain = ctx.createGain();
    gain.connect(node);
    const dry = ctx.createGain();
    dry.connect(gain);
    if (ctx.createConvolver) {
      const room = ctx.createConvolver();
      room.buffer = roomFor(ctx);
      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      dry.connect(room).connect(wet).connect(gain);
    }
    this._meter = ctx.createAnalyser ? ctx.createAnalyser() : null;
    if (this._meter) (this._meter.fftSize = 1024), gain.connect(this._meter);
    this._voices = voices;
    this._out = dry;
    this._gain = gain;
    this._open = [];
    this.ctx = ctx;
    this._level();
    this.dispatchEvent(new Event('change'));
  }

  /** How loud the kit is right now (0-1), for the mixer. */
  level() {
    if (!this.ctx || !this._meter || this.muted) return 0;
    this._mb = this._mb || new Float32Array(1024);
    this._meter.getFloatTimeDomainData(this._mb);
    let s = 0;
    for (const x of this._mb) s += x * x;
    return Math.sqrt(s / this._mb.length);
  }

  _level() {
    if (this._gain) this._gain.gain.value = this.volume * this.volume;
  }

  _save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ volume: this.volume, muted: this.muted, own: this.own }));
    } catch (_) {}
    this.dispatchEvent(new Event('change'));
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    this._level();
    this._save();
  }

  setMuted(on) {
    this.muted = !!on;
    this._save();
  }

  /** Yes (true), no (false) or never answered (undefined). */
  ownOf(kit) {
    return this.own[kit];
  }
  /** Saying you don't hear your kit also turns Stagehand's drums back on. */
  setOwn(kit, yes) {
    if (!kit) return;
    this.own = { ...this.own, [kit]: !!yes };
    if (!yes) this.muted = false;
    this._save();
  }
  /** Is a hit of yours (from 'midi', 'pad', 'keys', 'touch') Stagehand's to sound? */
  sounds(from, kit) {
    return stagehandSounds(from, kit, this.own);
  }

  /** How long after the audio clock says so the sound reaches your ears, in seconds. */
  get latency() {
    return this.ctx ? (this.ctx.outputLatency || 0) + (this._engine?.extraLatency || 0) : 0;
  }

  /** A count-in click, at a time on the audio context's clock. Returns { stop() }, or null before the kit is made. */
  click(at, accent = false) {
    const ctx = this.ctx;
    if (!ctx || !ctx.createOscillator) return null;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const osc = ctx.createOscillator();
    osc.frequency.value = accent ? 1760 : 1175;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.5, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.06);
    osc.connect(gain).connect(this._gain);
    osc.start(at);
    osc.stop(at + 0.07);
    return { stop: () => at > ctx.currentTime && gain.disconnect() };
  }

  /** Plays one piece. Returns { stop() } for one set for later, else null. */
  hit(piece, vel = 0.8, { open = false, at = 0, always = false } = {}) {
    if (this.muted && !always) return null;
    const ctx = this.ctx;
    if (!ctx) {
      // the first hit of all: make the kit, then sound it
      this.ensure()
        .then(() => this.ctx && this.hit(piece, vel, { open, always }))
        .catch(() => {});
      return null;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    let name = piece;
    if (piece === 'snare' && vel < 0.4) name = 'ghost';
    if (piece === 'hat' && open) name = 'open';
    if (piece === 'ride' && vel >= 0.97) name = 'bell';
    const v = this._voices[name];
    if (!v) return null;
    const when = Math.max(ctx.currentTime, at);
    v.next = (v.next + 1) % v.takes.length;
    const src = ctx.createBufferSource();
    src.buffer = v.takes[v.next];
    src.playbackRate.value = 1 + rnd() * 0.006 - (1 - vel) * 0.012;
    // a soft hit is duller as well as quieter
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = Math.min(ctx.sampleRate * 0.45, 1300 + vel ** 2 * 19000);
    tone.Q.value = 0.5;
    const gain = ctx.createGain();
    gain.gain.value = v.level * (0.15 + 0.85 * vel ** 1.6) * (name === 'ghost' ? 1.6 : 1);
    const pan = ctx.createStereoPanner && ctx.createStereoPanner();
    if (pan) pan.pan.value = v.pan;
    const end = src.connect(tone).connect(gain);
    (pan ? end.connect(pan) : end).connect(this._out);
    src.start(when);
    if (piece === 'hat') {
      // closing the hi-hat (or the pedal) stops the open one ringing
      this._open = this._open.filter((o) => {
        if (o.at >= when) return true;
        o.gain.gain.setTargetAtTime(0, when, 0.012);
        return false;
      });
      if (open) this._open.push({ gain, at: when });
    }
    return when > ctx.currentTime ? { at: when, stop: () => when > ctx.currentTime && src.stop() } : null;
  }
})();
