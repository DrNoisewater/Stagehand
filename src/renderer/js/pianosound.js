/**
 * 4.43: your piano, played through Stagehand. The keys come in by USB (midi.js); here they become
 * sound: a grand piano, an electric piano, an organ, strings, a trumpet, a synth, 8-bit, and the
 * silly ones (fart, cat, laser). Every sound is made on the fly: nothing to download.
 * Turn your piano's own speakers down (or its volume to 0) so you hear only this.
 *
 * Plays through the app's sound bus for extra sounds (engine.extraOut()), so it reaches the sound engine like the song.
 * The sustain pedal holds notes. Settings › Guitar & bass › Piano keyboard, and the Piano chip's menu.
 */
import { keyboard } from './midi.js';
import { engine } from './stage.js';

const KEY = 'stagehand.pianoSound';
export const SOUNDS = [
  ['grand', 'Grand piano'],
  ['epiano', 'Electric piano'],
  ['organ', 'Organ'],
  ['strings', 'Strings'],
  ['trumpet', 'Trumpet'],
  ['synth', 'Synth lead'],
  ['chip', '8-bit'],
  ['fart', 'Fart'],
  ['cat', 'Cat'],
  ['laser', 'Laser'],
];
export const FUNNY = new Set(['fart', 'cat', 'laser']);

function load() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    return { on: !!o.on, voice: SOUNDS.some(([id]) => id === o.voice) ? o.voice : 'grand', vol: Number.isFinite(o.vol) ? Math.max(0, Math.min(1, o.vol)) : 0.8, touch: TOUCH[o.touch] ? o.touch : 'normal' };
  } catch (_) {
    return { on: false, voice: 'grand', vol: 0.8, touch: 'normal' };
  }
}

/** 4.44 how hard you have to play for a loud note: a curve on how hard each key was struck. */
export const TOUCH = { light: ['Light', 'Soft playing still sounds full', 0.6], normal: ['Normal', 'As the piano sends it', 1], heavy: ['Heavy', 'Dig in for loud notes', 1.6] };
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export const pianoSound = new (class extends EventTarget {
  constructor() {
    super();
    this.p = load();
    this.ctx = null;
    this.out = null;
    this.voices = new Map(); // midi → voice
    this.held = new Set(); // keys let go while the pedal is down
    this.pedal = false;
    this._note = (e) => (e.on ? this.noteOn(e.midi, this.touched(e.vel)) : this.noteOff(e.midi));
    this._pedal = (e) => this.setPedal(e.down);
    if (this.p.on) setTimeout(() => this.setOn(true), 0);
  }
  get on() {
    return this.p.on;
  }
  get voice() {
    return this.p.voice;
  }
  get volume() {
    return this.p.vol;
  }
  get touch() {
    return this.p.touch;
  }
  setTouch(id) {
    if (!TOUCH[id]) return;
    this.p.touch = id;
    this._save();
  }
  /** How hard a key was struck (1–127), through your touch curve. */
  touched(vel) {
    return Math.max(1, Math.min(127, Math.round(127 * Math.pow(Math.max(1, vel) / 127, TOUCH[this.p.touch][2]))));
  }
  /** The sound path, made now (so the first note isn't lost). */
  async ready() {
    this._ctx();
    if (this._building) await this._building;
  }
  _save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.p));
    } catch (_) {}
    this.dispatchEvent(new Event('change'));
  }

  /** Stagehand makes the sound (on) or the piano does (off). Keeps the keyboard open while on. */
  async setOn(on) {
    this.p.on = !!on;
    this._save();
    keyboard.removeEventListener('note', this._note);
    keyboard.removeEventListener('pedal', this._pedal);
    if (!on) {
      this.allOff();
      keyboard.stop('sound');
      return true;
    }
    this._ctx();
    keyboard.addEventListener('note', this._note);
    keyboard.addEventListener('pedal', this._pedal);
    return keyboard.start('sound');
  }
  setVoice(id) {
    if (!SOUNDS.some(([x]) => x === id)) return;
    this.allOff();
    this.p.voice = id;
    this._save();
  }
  setVolume(v) {
    this.p.vol = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.out && this.ctx) this.out.gain.setTargetAtTime(this.p.vol, this.ctx.currentTime, 0.02);
    this._save();
  }

  /** The sound path: built on the app's extra-sounds bus, rebuilt when the song player is. */
  _ctx() {
    if (this.ctx && engine.ctx === this.ctx) return this.ctx;
    if (!this._building) this._building = this._build().finally(() => (this._building = null));
    return null;
  }
  async _build() {
    const { ctx, node } = await engine.extraOut();
    if (this.ctx === ctx) return;
    this.voices.clear();
    this.held.clear();
    this.ctx = ctx;
    // a little room around the sound, then a limiter so big chords don't clip
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    this.out = ctx.createGain();
    this.out.gain.value = this.p.vol;
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.18;
    const verb = ctx.createConvolver();
    verb.buffer = roomImpulse(ctx, 1.6);
    this.dry.connect(comp);
    this.wet.connect(verb).connect(comp);
    comp.connect(this.out).connect(node);
    this.noise = noiseBuffer(ctx);
  }

  /** force: sound it even while the piano makes its own sound (keys clicked on screen, playing back a recording). */
  noteOn(midi, vel = 100, force = false) {
    if (!this.p.on && !this._demo && !force) return;
    const ctx = this._ctx();
    if (!ctx) return; // the sound path is still being made (a moment, the first time)
    const old = this.voices.get(midi);
    if (old) old.stop(ctx.currentTime, 0.03);
    this.held.delete(midi);
    // never more than 40 at once: the oldest goes
    if (this.voices.size >= 40) {
      const [m, v] = this.voices.entries().next().value;
      v.stop(ctx.currentTime, 0.05);
      this.voices.delete(m);
    }
    const v = makeVoice(this, this.p.voice, midi, Math.max(1, vel) / 127);
    this.voices.set(midi, v);
  }
  noteOff(midi) {
    if (this.pedal) return void this.held.add(midi);
    const v = this.voices.get(midi);
    if (!v || !this.ctx) return;
    v.release(this.ctx.currentTime);
    this.voices.delete(midi);
  }
  setPedal(down) {
    this.pedal = !!down;
    if (down) return;
    for (const m of this.held) this.noteOff(m);
    this.held.clear();
  }
  allOff() {
    if (!this.ctx) return;
    for (const v of this.voices.values()) v.stop(this.ctx.currentTime, 0.05);
    this.voices.clear();
    this.held.clear();
  }
  /** A short tune in the chosen sound (Settings' Hear it). */
  async demo() {
    this._ctx();
    if (this._building) await this._building;
    const notes = [60, 64, 67, 72, 67, 64, 60];
    this._demo = true;
    notes.forEach((m, i) => {
      setTimeout(() => this.noteOn(m, 96), i * 220);
      setTimeout(() => this.noteOff(m), i * 220 + 200);
    });
    clearTimeout(this._demoEnd);
    this._demoEnd = setTimeout(() => (this._demo = false), notes.length * 220 + 300);
  }
})();

function noiseBuffer(ctx) {
  const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function roomImpulse(ctx, secs) {
  const n = Math.round(ctx.sampleRate * secs);
  const b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  }
  return b;
}
const waves = new WeakMap();
function wave(ctx, name, amps) {
  let m = waves.get(ctx);
  if (!m) waves.set(ctx, (m = new Map()));
  if (!m.has(name)) {
    const re = new Float32Array(amps.length + 1);
    const im = new Float32Array([0, ...amps]);
    m.set(name, ctx.createPeriodicWave(re, im));
  }
  return m.get(name);
}

/**
 * One note in one sound: oscillators → (filter) → its own gain → the room and the dry mix.
 * Returns { release(t), stop(t, fade) }.
 */
function makeVoice(S, kind, midi, vel) {
  const ctx = S.ctx;
  const t = ctx.currentTime;
  const f = hz(midi);
  const g = ctx.createGain();
  g.gain.value = 0;
  g.connect(S.dry);
  g.connect(S.wet);
  const srcs = [];
  const osc = (type, freq, det = 0) => {
    const o = ctx.createOscillator();
    if (typeof type === 'string') o.type = type;
    else o.setPeriodicWave(type);
    o.frequency.value = freq;
    o.detune.value = det;
    o.start(t);
    srcs.push(o);
    return o;
  };
  const filt = (type, freq, q = 0.7) => {
    const fl = ctx.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = freq;
    fl.Q.value = q;
    return fl;
  };
  let rel = 0.25; // seconds to fade when let go
  const peak = 0.22 * (0.35 + 0.65 * vel);

  if (kind === 'grand') {
    // bright when struck hard, mellowing as it rings; low notes ring for longer; two strings a hair apart
    const lp = filt('lowpass', Math.min(16000, f * (3 + 9 * vel)), 0.5);
    lp.frequency.setTargetAtTime(Math.max(f * 1.5, 300), t + 0.02, 0.6 + (108 - midi) / 60);
    const pw = wave(ctx, 'grand', [1, 0.55, 0.32, 0.22, 0.12, 0.09, 0.05, 0.035, 0.02]);
    osc(pw, f, -3).connect(lp);
    osc(pw, f, 3).connect(lp);
    lp.connect(g);
    const ring = 0.6 + Math.max(0, 108 - midi) / 18; // seconds, roughly
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.003);
    g.gain.setTargetAtTime(peak * 0.35, t + 0.003, 0.12);
    g.gain.setTargetAtTime(0, t + 0.15, ring / 3);
    // the hammer: a tiny knock
    const n = ctx.createBufferSource();
    n.buffer = S.noise;
    const nb = filt('bandpass', Math.min(6000, f * 4), 1.2);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(peak * 0.25 * vel, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    n.connect(nb).connect(ng).connect(g);
    n.start(t);
    n.stop(t + 0.05);
    rel = 0.18;
  } else if (kind === 'epiano') {
    // a tine: a sine shaped by another (FM), with a bell at the start
    const car = osc('sine', f);
    const mod = osc('sine', f);
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(f * (0.6 + 2.2 * vel), t);
    mg.gain.setTargetAtTime(f * 0.25, t, 0.25);
    mod.connect(mg).connect(car.frequency);
    const bell = osc('sine', f * 14);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.12 * vel, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    bell.connect(bg).connect(g);
    car.connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.004);
    g.gain.setTargetAtTime(0, t + 0.05, 1.4 + Math.max(0, 96 - midi) / 30);
    rel = 0.2;
  } else if (kind === 'organ') {
    const pw = wave(ctx, 'organ', [1, 0.8, 0.5, 0.6, 0, 0.35, 0, 0.3]);
    osc(pw, f / 2).connect(g);
    osc(pw, f, 4).connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak * 0.55, t + 0.01);
    rel = 0.06;
  } else if (kind === 'strings') {
    const lp = filt('lowpass', Math.min(9000, 2200 + f * 2), 0.6);
    for (const d of [-9, 0, 8]) osc('sawtooth', f, d).connect(lp);
    lp.connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak * 0.45, t + 0.28);
    rel = 0.7;
  } else if (kind === 'trumpet') {
    // a buzzy horn: the brightness rises as the note speaks, then a slow vibrato
    const lp = filt('lowpass', f * 1.5, 2);
    lp.frequency.setValueAtTime(f * 1.5, t);
    lp.frequency.linearRampToValueAtTime(Math.min(12000, f * (4 + 6 * vel)), t + 0.06);
    lp.frequency.setTargetAtTime(Math.min(9000, f * (3 + 3 * vel)), t + 0.08, 0.3);
    const o = osc('sawtooth', f);
    const lfo = osc('sine', 5.5);
    const lg = ctx.createGain();
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(14, t + 0.5);
    lfo.connect(lg).connect(o.detune);
    o.connect(lp).connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak * 0.7, t + 0.035);
    g.gain.setTargetAtTime(peak * 0.55, t + 0.04, 0.15);
    rel = 0.09;
  } else if (kind === 'synth') {
    const lp = filt('lowpass', Math.min(14000, f * 8), 4);
    lp.frequency.setTargetAtTime(Math.min(8000, f * 3), t, 0.25);
    osc('sawtooth', f, -6).connect(lp);
    osc('square', f, 6).connect(lp);
    lp.connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak * 0.45, t + 0.008);
    rel = 0.15;
  } else if (kind === 'chip') {
    osc('square', f).connect(g);
    g.gain.setValueAtTime(peak * 0.35, t);
    rel = 0.03;
  } else if (kind === 'fart') {
    // low, wobbly and rude: a buzz an octave down, fluttering, through a squeezed opening
    const o = osc('sawtooth', f / 2);
    o.frequency.setValueAtTime(f / 2 * 1.08, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f / 2 * 0.85), t + 0.9);
    const flutter = osc('sine', 18 + Math.random() * 14);
    const fg = ctx.createGain();
    fg.gain.value = f / 2 * 0.12;
    flutter.connect(fg).connect(o.frequency);
    const bp = filt('bandpass', 180 + Math.min(600, f), 3);
    const n = ctx.createBufferSource();
    n.buffer = S.noise;
    n.loop = true;
    const ng = ctx.createGain();
    ng.gain.value = 0.35;
    n.connect(filt('lowpass', 500)).connect(ng).connect(bp);
    n.start(t);
    srcs.push(n);
    const flap = ctx.createGain(); // the flapping: the level jumps up and down fast
    flap.gain.value = 0.6;
    const amo = osc('square', 22 + Math.random() * 10);
    const amg = ctx.createGain();
    amg.gain.value = 0.4;
    amo.connect(amg).connect(flap.gain);
    o.connect(bp).connect(flap).connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak * 0.9, t + 0.02);
    g.gain.setTargetAtTime(0, t + 0.5, 0.25);
    rel = 0.12;
  } else if (kind === 'cat') {
    // "mee-ow": the pitch scoops up then falls, the vowel opens from ee to ow
    const o = osc('sawtooth', f);
    o.frequency.setValueAtTime(f * 0.92, t);
    o.frequency.linearRampToValueAtTime(f * 1.12, t + 0.18);
    o.frequency.linearRampToValueAtTime(f * 0.84, t + 0.6);
    const f1 = filt('bandpass', 300, 6);
    const f2 = filt('bandpass', 2300, 8);
    f1.frequency.linearRampToValueAtTime(750, t + 0.35);
    f2.frequency.linearRampToValueAtTime(1100, t + 0.45);
    o.connect(f1).connect(g);
    o.connect(f2).connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak * 2.2, t + 0.06);
    g.gain.setTargetAtTime(0, t + 0.45, 0.12);
    rel = 0.1;
  } else if (kind === 'laser') {
    const o = osc('square', f * 6);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.18);
    const lp = filt('lowpass', 5000, 1);
    o.connect(lp).connect(g);
    g.gain.setValueAtTime(peak * 0.45, t);
    g.gain.setTargetAtTime(0, t + 0.15, 0.08);
    rel = 0.05;
  }

  let done = false;
  const end = (at, fade) => {
    if (done) return;
    done = true;
    g.gain.cancelScheduledValues(at);
    g.gain.setValueAtTime(g.gain.value, at);
    g.gain.setTargetAtTime(0, at, fade / 3);
    for (const s of srcs) s.stop(at + fade + 0.05);
    setTimeout(() => g.disconnect(), (fade + 0.3) * 1000);
  };
  return { release: (at) => end(at, rel), stop: (at, fade = 0.03) => end(at, fade) };
}
