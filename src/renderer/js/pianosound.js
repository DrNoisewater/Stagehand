/**
 * 4.43: your piano, played through Stagehand. The keys come in by USB (midi.js); here they become
 * sound: a grand piano, an electric piano, an organ, strings, a trumpet, a synth, 8-bit, and the
 * silly ones (fart, cat, laser). The pianos are recordings of a real grand (4.58, pianogrand.js), the
 * animals and friends are real recordings too (pianofunny.js); every other sound is made on the fly.
 * Turn your piano's own speakers down (or its volume to 0) so you hear only this.
 *
 * Two ways out. Your own keys (4.61: also while a song plays) take a quick sound path of their own, the shortest
 * delay Windows gives, to the same speakers: you play to what you hear, so any wait puts you behind the song. (Not
 * while Stagehand's sound engine sends the mix itself, since it may hold the speakers, nor while a video is being
 * recorded: then they join the song.) Notes Stagehand plays for you (playAt: Watch, the other hand, the metronome)
 * go out with the song, set ahead of time on its own clock, so they land exactly with it.
 * The sustain pedal holds notes and lets them go cleanly when it comes up (4.49: down past 60%, up below
 * 35%, so a pedal that sends every position doesn't flutter); the soft pedal plays quieter; the middle pedal
 * holds the notes already down. Settings › Instruments › Piano keyboard, and the quick menu's Piano page.
 */
import { keyboard } from './midi.js';
import { engine } from './stage.js';
import { SOUNDS, makeVoice, soundChain } from './pianovoices.js';
import { GRAND, loadGrand, grandVoice } from './pianogrand.js';
import { RECORDED, loadFunny, funnyVoice } from './pianofunny.js';

const KEY = 'stagehand.pianoSound';
export { SOUNDS, FUNNY, SOUND_GROUPS } from './pianovoices.js';

/** How much of the low or high notes: −1 (least) to 1 (most), 0 as the sound is. */
const tone = (v) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);

function load() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    return { on: !!o.on, voice: SOUNDS.some(([id]) => id === o.voice) ? o.voice : 'grand', vol: Number.isFinite(o.vol) ? Math.max(0, Math.min(1, o.vol)) : 0.8, sink: typeof o.sink === 'string' ? o.sink : '', lows: tone(o.lows), highs: tone(o.highs), touch: TOUCH[o.touch] ? o.touch : 'normal' };
  } catch (_) {
    return { on: false, voice: 'grand', vol: 0.8, sink: '', lows: 0, highs: 0, touch: 'normal' };
  }
}

/** 4.44 how hard you have to play for a loud note: a curve on how hard each key was struck. */
export const TOUCH = { light: ['Light', 'Soft playing still sounds full', 0.6], normal: ['Normal', 'As the piano sends it', 1], heavy: ['Heavy', 'Dig in for loud notes', 1.6] };

const FAR = { currentTime: 0 }; // (a note in the headset keeps the headset's time)

export const pianoSound = new (class extends EventTarget {
  constructor() {
    super();
    this.p = load();
    this.ctx = null; // (the sound path used last)
    this.paths = { song: null, live: null }; // { ctx, out, dry, wet, noise } each
    this.voices = new Map(); // midi → voice
    this.held = new Set(); // keys let go while a pedal holds them
    this.pedal = false;
    this.remote = null; // set while the music plays in the Quest's speakers (headsound.js)
    this._farId = 0;
    this.soft = false; // the soft pedal: quieter and gentler
    this.keysDown = new Set(); // the keys held down right now
    this.sost = new Set(); // the middle pedal: the keys that were down when it was pressed, held until it comes up
    this._note = (e) => (e.on ? this.noteOn(e.midi, this.touched(e.vel)) : this.noteOff(e.midi));
    this._pedal = (e) => this.setPedal(Number.isFinite(e.value) ? e.value : e.down);
    this._soft = (e) => this.setSoft(e.down);
    this._mid = (e) => this.setSostenuto(e.down);
    this.muted = false; // for now only: a muted piano next time would be a puzzle
    setTimeout(() => engine.addEventListener('sink', () => this._aim()), 0); // (the player isn't made yet)
    // speakers pulled out or plugged in: go to the right ones (as the song does)
    const md = typeof navigator !== 'undefined' && navigator.mediaDevices;
    if (md && md.addEventListener) md.addEventListener('devicechange', () => (clearTimeout(this._plugT), (this._plugT = setTimeout(() => this._aim(), 1300))));
    if (this.p.on) setTimeout(() => this.setOn(true), 0);
  }
  /** The speakers you picked for the piano: '' the same as the song, 'default' the ones Windows uses, or an output's id. */
  get sink() {
    return this.p.sink;
  }
  setSink(id) {
    this.allOff();
    this.p.sink = id || '';
    this._aim();
    if (this.p.on) this._ctx();
    this._save();
  }
  /**
   * Points the quick sound path at its speakers. One that's gone: the ones Windows uses, until it's back. While the
   * guitar's sound engine has the song, "the same as the song" is found by its name; `_same` stays null when it can't be.
   */
  async _aim(P = this.paths.live) {
    this._same = null;
    if (engine.native && !engine.alone && engine.nativeName) {
      const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      const d = all.find((x) => x.kind === 'audiooutput' && !['default', 'communications'].includes(x.deviceId) && (x.label === engine.nativeName || x.label.startsWith(`${engine.nativeName} (`)));
      this._same = d ? d.deviceId : null;
    }
    if (!P || !P.ctx.setSinkId) return;
    const id = this.p.sink === 'default' ? '' : this.p.sink || (engine.native ? this._same : engine.sinkId) || '';
    if ((P.ctx.sinkId || '') === id && !id) return;
    await P.ctx.setSinkId('').catch(() => {});
    if (id) await P.ctx.setSinkId(id).catch(() => {});
  }
  setMuted(m) {
    this.muted = !!m;
    this._gain();
    this.dispatchEvent(new Event('change'));
  }
  _gain() {
    for (const P of Object.values(this.paths)) if (P) P.out.gain.setTargetAtTime(this.muted ? 0 : this.p.vol, P.ctx.currentTime, 0.02);
  }
  /** How loud it is now (0 to 1), and about how many ms after a key it's heard (null: not known yet). */
  level() {
    const P = this.ctx && Object.values(this.paths).find((x) => x && x.ctx === this.ctx);
    if (!P || !P.meter) return 0;
    this._mb = this._mb || new Float32Array(1024);
    P.meter.getFloatTimeDomainData(this._mb);
    let s = 0;
    for (const x of this._mb) s += x * x;
    return Math.sqrt(s / this._mb.length);
  }
  get delayMs() {
    if (this.remote && !this.p.sink) return null;
    const P = this._path();
    if (!P) return null;
    const far = P === this.paths.song ? engine.extraLatency || 0 : 0;
    return Math.round(((P.ctx.baseLatency || 0) + (P.ctx.outputLatency || 0) + far) * 1000);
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
  get lows() {
    return this.p.lows;
  }
  get highs() {
    return this.p.highs;
  }
  /** 4.61: more or less of the low and high notes, at once (notes already ringing too): { lows, highs }, −1 to 1. */
  setTone({ lows = this.p.lows, highs = this.p.highs }) {
    this.p.lows = tone(lows);
    this.p.highs = tone(highs);
    for (const P of Object.values(this.paths)) if (P) P.setTone(this.p.lows, this.p.highs);
    this._save();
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
    if (this.p.vol > 0) this.muted = false;
    this._gain();
    this._save();
  }

  /**
   * The sound path for a note now: the song's bus while a song plays (in time with it), else the quick
   * one of its own (much less delay: 4.49, the user played along with PianoVision). Null while one is
   * still being made (a moment, the first time).
   */
  _path() {
    // (while Stagehand's sound engine sends the mix itself, it may hold the speakers to itself: then a
    // separate path would be shut out and silent, so the piano goes through the engine like the song, and is heard later.
    // When it shares them, the piano keeps its own quick path to the same ones)
    // (speakers of its own, picked in the mixer, are another matter)
    const kind = (engine.native && !this.p.sink && !this._same) || (engine.captured && engine.playing) ? 'song' : 'live';
    const P = this.paths[kind];
    if (P && (kind === 'live' || engine.ctx === P.ctx)) return P;
    if (!this._building) this._building = this._build(kind).finally(() => (this._building = null));
    // (the other path, if it's there, plays meanwhile)
    const other = this.paths[kind === 'song' ? 'live' : 'song'];
    return other && (other === this.paths.live || engine.ctx === other.ctx) ? other : null;
  }
  /** The chosen sound's recordings, if it has any. */
  _load(ctx) {
    if (GRAND.has(this.p.voice)) return loadGrand(ctx);
    if (RECORDED.has(this.p.voice)) return loadFunny(ctx, this.p.voice);
    return null;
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
      await this._aim({ ctx });
      if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
      node = ctx.destination;
    }
    if (this.paths[kind] && this.paths[kind].ctx === ctx) return;
    const P = (this.paths[kind] = soundChain(ctx, node, this.muted ? 0 : this.p.vol, this.p));
    P.meter = ctx.createAnalyser();
    P.meter.fftSize = 1024;
    P.out.connect(P.meter);
    this._load(ctx);
  }

  /** force: sound it even while the piano makes its own sound (keys clicked on screen, playing back a recording). */
  noteOn(midi, vel = 100, force = false) {
    if (!this.p.on && !this._demo && !force) return;
    const far = this.p.sink ? null : this.remote; // (speakers of its own: not the headset, even while the song is there)
    const P = far ? null : this._path();
    if (!P && !far) return; // the sound path is still being made (a moment, the first time)
    const ctx = far ? FAR : P.ctx;
    if (!far) this.ctx = ctx;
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
    if (far) v = this._farVoice(far, midi, hit);
    else this._load(ctx);
    if (far) void 0;
    else if (GRAND.has(this.p.voice)) v = grandVoice(P, this.p.voice, midi, hit);
    else if (RECORDED.has(this.p.voice)) v = funnyVoice(P, this.p.voice, midi, hit);
    if (!v) v = makeVoice(P, this.p.voice, midi, hit);
    v.ctx = ctx;
    this.voices.set(midi, v);
  }
  /** 4.58: the music is in the headset's speakers: the note is made there, from the same recordings (headaudio.js). */
  _farVoice(send, midi, hit) {
    const id = ++this._farId;
    send({ k: 'on', id, m: midi, v: hit, voice: this.p.voice, vol: this.p.vol, lows: this.p.lows, highs: this.p.highs });
    return { release: () => send({ k: 'off', id }), stop: (_t, fade) => send({ k: 'stop', id, fade }) };
  }
  /** Where the notes go: a way to send them to the headset, or null for this computer's speakers. */
  setRemote(send) {
    if (!!send === !!this.remote) return;
    this.allOff();
    this.remote = send || null;
  }
  /** Gets the sound that goes out with the song ready (the recordings too), so the first notes aren't missed. */
  warm() {
    if (this.remote) return;
    const P = this._songPath();
    if (P) this._load(P.ctx);
  }
  /** The same, waited for: the clock playAt's times are on, once there's a sound path (null if there isn't one). */
  async songReady() {
    if (!this._songPath() && this._making) await this._making;
    const P = this._songPath();
    if (!P) return null;
    await Promise.race([this._load(P.ctx), new Promise((r) => setTimeout(r, 1500))]);
    return P.ctx;
  }
  /** The sound path that goes out with the song, or null while it's being made. */
  _songPath() {
    const P = this.paths.song;
    if (P && engine.ctx === P.ctx) return P;
    if (!this._making) this._making = this._build('song').catch(() => {}).finally(() => (this._making = null));
    return null;
  }
  /**
   * 4.61: one whole note played for you with the song: it starts at `from` and is let go at `to` (the player's
   * audio clock, engine.goingOut). Returns { stop() } or null if there's no sound path yet.
   * voice: another sound than the piano's (the Ocarina page's own).
   */
  playAt(midi, vel, from, to, voice = this.p.voice) {
    const hit = Math.max(1, vel) / 127;
    if (this.remote) {
      // in the headset: due on the PC's clock, as the song's own pieces are
      const id = ++this._farId;
      const ms = (at) => performance.timeOrigin + engine.heardAt(at);
      this.remote({ k: 'on', id, m: midi, v: hit, voice, vol: this.p.vol, lows: this.p.lows, highs: this.p.highs, at: ms(from) });
      const send = this.remote;
      const wait = Math.max(0, ms(to) - performance.timeOrigin - performance.now() - 60);
      const off = setTimeout(() => send({ k: 'off', id, at: ms(to) }), wait);
      return { stop: () => (clearTimeout(off), send({ k: 'stop', id, fade: 0.05 })) };
    }
    const P = this._songPath();
    if (!P) return null;
    if (voice === this.p.voice) this._load(P.ctx);
    let v = null;
    if (GRAND.has(voice)) v = grandVoice(P, voice, midi, hit, from);
    else if (RECORDED.has(voice)) v = funnyVoice(P, voice, midi, hit, from);
    if (!v) v = makeVoice(P, voice, midi, hit, from);
    v.release(Math.max(to, from + 0.04));
    let gone = false;
    return {
      stop: () => {
        if (gone) return;
        gone = true;
        v.stop(P.ctx.currentTime, 0.05);
      },
    };
  }
  /** 4.61: a tick of the metronome at `at` (the player's audio clock); strong: the first beat of a bar. */
  tickAt(at, strong) {
    if (this.remote) return null;
    const P = this._songPath();
    if (!P) return null;
    const o = P.ctx.createOscillator();
    const g = P.ctx.createGain();
    const t = Math.max(P.ctx.currentTime, at);
    o.type = 'triangle';
    o.frequency.value = strong ? 1760 : 1320;
    g.gain.setValueAtTime(strong ? 0.3 : 0.18, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.06);
    o.connect(g).connect(P.clean);
    o.start(t);
    o.stop(t + 0.07);
    return { stop: () => (o.stop(P.ctx.currentTime), g.disconnect()) };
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
