/**
 * 4.43: your piano, played through Stagehand. The keys come in by USB (midi.js); here they become
 * sound: a grand piano, an electric piano, an organ, strings, a trumpet, a synth, 8-bit, and the
 * silly ones (fart, cat, laser). Every sound is made on the fly: nothing to download.
 * Turn your piano's own speakers down (or its volume to 0) so you hear only this.
 *
 * Plays through the app's sound bus for extra sounds (engine.extraOut()), so it reaches the sound engine like the song.
 * The sustain pedal holds notes (part way down: they fade), the soft pedal plays quieter, the middle pedal holds the notes already down. Settings › Guitar & bass › Piano keyboard, and the Piano chip's menu.
 */
import { keyboard } from './midi.js';
import { engine } from './stage.js';
import { SOUNDS, makeVoice, noiseBuffer, roomImpulse } from './pianovoices.js';

const KEY = 'stagehand.pianoSound';
export { SOUNDS, FUNNY, SOUND_GROUPS } from './pianovoices.js';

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

export const pianoSound = new (class extends EventTarget {
  constructor() {
    super();
    this.p = load();
    this.ctx = null;
    this.out = null;
    this.voices = new Map(); // midi → voice
    this.held = new Set(); // keys let go while a pedal holds them
    this.pedal = false;
    this.depth = 0; // how far the sustain pedal is down, 0–1 (half-pedalling between)
    this.soft = false; // the soft pedal: quieter and gentler
    this.keysDown = new Set(); // the keys held down right now
    this.sost = new Set(); // the middle pedal: the keys that were down when it was pressed, held until it comes up
    this._note = (e) => (e.on ? this.noteOn(e.midi, this.touched(e.vel)) : this.noteOff(e.midi));
    this._pedal = (e) => this.setPedal(Number.isFinite(e.value) ? e.value : e.down);
    this._soft = (e) => this.setSoft(e.down);
    this._mid = (e) => this.setSostenuto(e.down);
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
    keyboard.removeEventListener('softpedal', this._soft);
    keyboard.removeEventListener('midpedal', this._mid);
    if (!on) {
      this.allOff();
      keyboard.stop('sound');
      return true;
    }
    this._ctx();
    keyboard.addEventListener('note', this._note);
    keyboard.addEventListener('pedal', this._pedal);
    keyboard.addEventListener('softpedal', this._soft);
    keyboard.addEventListener('midpedal', this._mid);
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
    // 4.44: louder (it was far quieter than the song): lifted about 10 dB, with a limiter
    // after it so big chords and loud sounds can't crack
    const lift = ctx.createGain();
    lift.gain.value = 3.2;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -3;
    limit.knee.value = 0;
    limit.ratio.value = 20;
    limit.attack.value = 0.001;
    limit.release.value = 0.12;
    comp.connect(lift).connect(limit).connect(this.out).connect(node);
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
    this.keysDown.add(midi);
    if (this.soft) vel = Math.max(1, Math.round(vel * 0.68)); // the soft pedal: quieter, and gentler on the louder sounds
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
    this.keysDown.delete(midi);
    if (this.sost.has(midi) || this.depth >= 0.75) return void this.held.add(midi);
    this._let(midi);
  }
  /** A key let go with no pedal holding it: damped at once, or fading away with the pedal part way down. */
  _let(midi) {
    this.held.delete(midi);
    const v = this.voices.get(midi);
    if (!v || !this.ctx) return;
    if (this.depth > 0.15) v.stop(this.ctx.currentTime, 0.2 + this.depth * 3);
    else v.release(this.ctx.currentTime);
    this.voices.delete(midi);
  }
  /** The sustain pedal: true/false, or how far down (0–1). */
  setPedal(down) {
    this.depth = typeof down === 'number' ? Math.max(0, Math.min(1, down)) : down ? 1 : 0;
    this.pedal = this.depth >= 0.5;
    if (this.depth >= 0.75) return;
    for (const m of [...this.held]) if (!this.sost.has(m)) this._let(m);
  }
  setSoft(down) {
    this.soft = !!down;
  }
  /** The middle pedal holds only the notes already down when it's pressed. */
  setSostenuto(down) {
    if (down) {
      this.sost = new Set(this.keysDown);
      return;
    }
    const was = this.sost;
    this.sost = new Set();
    for (const m of was) if (!this.keysDown.has(m) && this.held.has(m) && this.depth < 0.75) this._let(m);
  }
  allOff() {
    if (!this.ctx) return;
    for (const v of this.voices.values()) v.stop(this.ctx.currentTime, 0.05);
    this.voices.clear();
    this.held.clear();
    this.keysDown.clear();
    this.sost.clear();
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
