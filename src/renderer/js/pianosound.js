/**
 * 4.43: your piano, played through Stagehand. The keys come in by USB (midi.js); here they become
 * sound: a grand piano, an electric piano, an organ, strings, a trumpet, a synth, 8-bit, and the
 * silly ones (fart, cat, laser). The pianos are recordings of a real grand (4.58, pianogrand.js), the
 * animals and friends are real recordings too (pianofunny.js); every other sound is made on the fly.
 * Turn your piano's own speakers down (or its volume to 0) so you hear only this.
 *
 * Two ways out (4.49): while a song plays, through the app's sound bus for extra sounds (engine.extraOut()),
 * so it stays in time with the song; with no song playing (you play along with PianoVision, or just play),
 * through its own quick sound path, the shortest delay Windows gives, to the same speakers (not while
 * Stagehand's sound engine sends the mix itself: it may hold the speakers, so the piano goes through it).
 * The sustain pedal holds notes and lets them go cleanly when it comes up (4.49: down past 60%, up below
 * 35%, so a pedal that sends every position doesn't flutter); the soft pedal plays quieter; the middle pedal
 * holds the notes already down. Settings › Guitar & bass › Piano keyboard, and the Piano chip's menu.
 */
import { keyboard } from './midi.js';
import { engine } from './stage.js';
import { SOUNDS, makeVoice, noiseBuffer, roomImpulse } from './pianovoices.js';
import { GRAND, loadGrand, grandVoice } from './pianogrand.js';
import { RECORDED, loadFunny, funnyVoice } from './pianofunny.js';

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
    this.ctx = null; // (the sound path used last)
    this.paths = { song: null, live: null }; // { ctx, out, dry, wet, noise } each
    this.voices = new Map(); // midi → voice
    this.held = new Set(); // keys let go while a pedal holds them
    this.pedal = false;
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
      // the quick sound path lets go of the speakers once the last note has faded
      const live = this.paths.live;
      this.paths.live = null;
      if (live) setTimeout(() => live.ctx.close().catch(() => {}), 400);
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
    if (this.ctx) this._load(this.ctx);
    this._save();
  }
  setVolume(v) {
    this.p.vol = Math.max(0, Math.min(1, Number(v) || 0));
    for (const P of Object.values(this.paths)) if (P) P.out.gain.setTargetAtTime(this.p.vol, P.ctx.currentTime, 0.02);
    this._save();
  }

  /**
   * The sound path for a note now: the song's bus while a song plays (in time with it), else the quick
   * one of its own (much less delay: 4.49, the user played along with PianoVision). Null while one is
   * still being made (a moment, the first time).
   */
  _path() {
    // (while Stagehand's sound engine sends the mix itself, it may hold the speakers to itself: then a
    // separate path would be shut out and silent, so the piano goes through the engine like the song)
    const kind = engine.playing || engine.native ? 'song' : 'live';
    const P = this.paths[kind];
    if (P && (kind === 'live' || engine.ctx === P.ctx)) return P;
    if (!this._building) this._building = this._build(kind).finally(() => (this._building = null));
    // (the other path, if it's there, plays meanwhile)
    const other = this.paths[kind === 'song' ? 'live' : 'song'];
    return other && (other === this.paths.live || engine.ctx === other.ctx) ? other : null;
  }
  /** The chosen sound's recordings, if it has any. */
  _load(ctx) {
    if (GRAND.has(this.p.voice)) loadGrand(ctx);
    else if (RECORDED.has(this.p.voice)) loadFunny(ctx, this.p.voice);
  }
  _ctx() {
    const P = this._path();
    return P ? P.ctx : null;
  }
  async _build(kind) {
    let ctx;
    let node;
    if (kind === 'song') ({ ctx, node } = await engine.extraOut());
    else {
      ctx = new AudioContext({ latencyHint: 'interactive' });
      // the same speakers as the song when one was picked
      if (engine.sinkId && ctx.setSinkId) await ctx.setSinkId(engine.sinkId).catch(() => {});
      if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
      node = ctx.destination;
    }
    if (this.paths[kind] && this.paths[kind].ctx === ctx) return;
    // a little room around the sound, then a limiter so big chords don't clip
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    const out = ctx.createGain();
    out.gain.value = this.p.vol;
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    wet.gain.value = 0.18;
    const verb = ctx.createConvolver();
    verb.buffer = roomImpulse(ctx, 1.6);
    dry.connect(comp);
    wet.connect(verb).connect(comp);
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
    comp.connect(lift).connect(limit).connect(out).connect(node);
    // 4.58: the recorded piano skips the squeezing the made-up sounds need, so soft stays soft and loud stays loud
    const clean = ctx.createGain();
    clean.gain.value = 1.3;
    clean.connect(limit);
    this.paths[kind] = { ctx, out, dry, wet, clean, noise: noiseBuffer(ctx) };
    this._load(ctx);
  }

  /** force: sound it even while the piano makes its own sound (keys clicked on screen, playing back a recording). */
  noteOn(midi, vel = 100, force = false) {
    if (!this.p.on && !this._demo && !force) return;
    const P = this._path();
    if (!P) return; // the sound path is still being made (a moment, the first time)
    const ctx = P.ctx;
    this.ctx = ctx;
    const old = this.voices.get(midi);
    if (old) old.stop(old.ctx.currentTime, 0.03);
    this.held.delete(midi);
    this.keysDown.add(midi);
    if (this.soft) vel = Math.max(1, Math.round(vel * 0.68)); // the soft pedal: quieter, and gentler on the louder sounds
    // never more than 40 at once: the oldest goes
    if (this.voices.size >= 40) {
      const [m, v] = this.voices.entries().next().value;
      v.stop(v.ctx.currentTime, 0.05);
      this.voices.delete(m);
    }
    const hit = Math.max(1, vel) / 127;
    let v = null;
    this._load(ctx);
    if (GRAND.has(this.p.voice)) v = grandVoice(P, this.p.voice, midi, hit);
    else if (RECORDED.has(this.p.voice)) v = funnyVoice(P, this.p.voice, midi, hit);
    if (!v) v = makeVoice(P, this.p.voice, midi, hit);
    v.ctx = ctx;
    this.voices.set(midi, v);
  }
  noteOff(midi) {
    this.keysDown.delete(midi);
    if (this.sost.has(midi) || this.pedal) return void this.held.add(midi);
    this._let(midi);
  }
  /** A key let go with no pedal holding it: damped, as a piano's damper does. */
  _let(midi) {
    this.held.delete(midi);
    const v = this.voices.get(midi);
    if (!v) return;
    v.release(v.ctx.currentTime);
    this.voices.delete(midi);
  }
  /**
   * The sustain pedal: true/false, or how far down (0–1). 4.49: the user's far-right pedal "really messed
   * up the sound": it sends every position, and part-way positions faded notes out long after the pedal
   * was up. Now it's down or up, with a gap between (down past 60%, up below 35%) so it can't flutter.
   */
  setPedal(down) {
    const d = typeof down === 'number' ? Math.max(0, Math.min(1, down)) : down ? 1 : 0;
    const was = this.pedal;
    this.pedal = was ? d > 0.35 : d >= 0.6;
    if (this.pedal || !was) return;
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
    for (const m of was) if (!this.keysDown.has(m) && this.held.has(m) && !this.pedal) this._let(m);
  }
  allOff() {
    for (const v of this.voices.values()) v.stop(v.ctx.currentTime, 0.05);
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
