/**
 * 4.58: the headset's own speakers. The song comes from the PC a moment ahead of time and is played exactly when
 * it's due; your piano's notes (when Stagehand makes the piano's sound) come as they are played and are made right
 * here from the same recordings, so there's hardly any wait between key and sound.
 * A browser only lets a page make sound after a tap: unlock() is called from one (Enter VR, or the sound button).
 * 4.64: the Quest app has no worklets, so there the song is laid out a moment ahead from here (Ahead).
 */
import { HeadRing } from './headring.js';

const AHEAD = 0.1; // seconds laid out before they're heard (a few slow pictures' worth)
const BLOCK = 1024;

// (said outright: in the app these scripts have no address of their own to go by)
const sounds = (of) => new URL(`/sounds/${of}/`, location.href);

/** The song without a worklet: the same reading-out (headring.js), in blocks laid end to end. Speaks as its port does. */
class Ahead {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    this.ring = new HeadRing(ctx.sampleRate);
    this.next = 0;
    this.told = 0;
    this.onmessage = null;
    this.L = new Float32Array(BLOCK);
    this.R = new Float32Array(BLOCK);
    this.timer = setInterval(() => this.fill(), 20);
  }
  postMessage(m) {
    if (m.d) this.ring.push(m.i, m.at, m.rate, m.d);
    else if (m.k != null) this.ring.sync(m.k);
  }
  fill() {
    const { ctx, ring } = this;
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (this.next < now + 0.005) this.next = now + 0.02; // (just begun, or it fell behind)
    while (this.next < now + AHEAD) {
      this.L.fill(0);
      this.R.fill(0);
      ring.pull(this.L, this.R, this.next);
      // (nothing to hear: nothing laid out)
      if (ring.gain > 0 || this.L[0] || this.R[0]) {
        const b = ctx.createBuffer(2, BLOCK, ctx.sampleRate);
        b.copyToChannel(this.L, 0);
        b.copyToChannel(this.R, 1);
        const s = ctx.createBufferSource();
        s.buffer = b;
        s.connect(this.out);
        s.start(this.next);
      }
      this.next += BLOCK / ctx.sampleRate;
    }
    if (now - this.told > 1) {
      this.told = now;
      if (ring.late && this.onmessage) this.onmessage({ data: { late: ring.late / ctx.sampleRate } });
      ring.late = 0;
    }
  }
}

export class HeadAudio {
  constructor({ clock, send, onChange = () => {} }) {
    this.clock = clock;
    this.send = send;
    this.onChange = onChange;
    this.ctx = null;
    this.ready = false;
    this.vol = 1;
    this.lates = [];
    this.voices = new Map();
  }
  async unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.out = this.ctx.createGain();
      this.out.gain.value = this.vol;
      this.out.connect(this.ctx.destination);
      this.ctx.onstatechange = () => this._tell();
      const late = (e) => e.data.late && this._late(e.data.late);
      if (this.ctx.audioWorklet)
        this._load = this.ctx.audioWorklet.addModule(new URL('./headaudio-worklet.js', import.meta.url)).then(() => {
          this.node = new AudioWorkletNode(this.ctx, 'stagehand-head', { numberOfInputs: 0, outputChannelCount: [2] });
          this.node.connect(this.out);
          this.node.port.onmessage = late;
        });
      else {
        this.node = { port: new Ahead(this.ctx, this.out) };
        this.node.port.onmessage = late;
        this.early = AHEAD * 1000;
      }
      setInterval(() => this._sync(), 200);
    }
    this.ctx.resume().catch(() => {});
    await this._load;
    this._sync();
    this._tell();
  }
  /** Tells the PC whether this headset can be heard, so the song never plays to nobody. */
  _tell(force) {
    const ok = !!(this.node && this.ctx.state === 'running');
    if (ok === this.ready && !force) return;
    this.ready = ok;
    this.send({ type: 'sound-ready', on: ok, early: this.early || 0 });
    this.onChange();
  }
  /** The link is back: the PC has forgotten what it was told. */
  relink() {
    this._tell(true);
  }
  setVolume(v) {
    this.vol = Math.max(0, Math.min(1.5, v));
    if (this.out) this.out.gain.setTargetAtTime(this.vol, this.ctx.currentTime, 0.02);
  }
  /** Lines this speaker's clock up with the PC's: what's heard right now, on both. */
  _sync() {
    if (!this.node || this.ctx.state !== 'running' || !this.clock.ready) return;
    const now = performance.now();
    const ts = this.ctx.getOutputTimestamp ? this.ctx.getOutputTimestamp() : null;
    const heard = ts && ts.contextTime > 0 && ts.performanceTime > 0 ? ts.contextTime + (now - ts.performanceTime) / 1000 : this.ctx.currentTime - (this.ctx.outputLatency || this.ctx.baseLatency || 0.02);
    this.k = this.clock.pcNow() - heard * 1000;
    this.node.port.postMessage({ k: this.k });
  }
  /** A piece of the song: [ 'S', rate, first sample, when ] then the samples (companion.js pushAudio). */
  onSong(buf) {
    if (!this.node || buf.byteLength < 28) return;
    const v = new DataView(buf);
    if (v.getUint32(0, true) !== 0x53) return;
    const d = new Int16Array(buf.slice(24));
    this.node.port.postMessage({ rate: v.getUint32(4, true), i: v.getFloat64(8, true), at: v.getFloat64(16, true), d }, [d.buffer]);
  }
  /** Pieces came too late to play (a busy Wi-Fi): three times in ten seconds and the PC sends further ahead. */
  _late(sec) {
    const t = performance.now();
    if (sec > 0.5) return; // nothing was coming at all: paused, or the sound is on the computer
    this.lates = this.lates.filter((x) => t - x < 10000);
    this.lates.push(t);
    if (this.lates.length < 3) return;
    this.lates = [];
    this.send({ type: 'sound-late' });
  }
  /** One of the piano's notes: { k: 'on' | 'off' | 'stop', id, m, v, voice, vol, fade }; 4.61: at, when it's due (the PC's clock), for one played with the song. */
  async onVoice(m) {
    if (!this.node || this.ctx.state !== 'running') return;
    if (!this.snd) this.snd = this._sounds();
    const { P, voices, grand, funny } = await this.snd;
    const t = Math.max(this.ctx.currentTime, m.at && Number.isFinite(this.k) ? (m.at - this.k) / 1000 : 0);
    if (m.k === 'on') {
      P.out.gain.value = m.vol;
      if (P.setTone && Number.isFinite(m.lows) && Number.isFinite(m.highs)) P.setTone(m.lows, m.highs);
      let v = null;
      if (grand.GRAND.has(m.voice)) grand.loadGrand(this.ctx, sounds('grand')), (v = grand.grandVoice(P, m.voice, m.m, m.v, t));
      else if (funny.RECORDED.has(m.voice)) funny.loadFunny(this.ctx, m.voice, sounds('funny')), (v = funny.funnyVoice(P, m.voice, m.m, m.v, t));
      this.voices.set(m.id, v || voices.makeVoice(P, m.voice, m.m, m.v, t));
    } else {
      const v = this.voices.get(m.id);
      if (!v) return;
      this.voices.delete(m.id);
      if (m.k === 'off') v.release(t);
      else v.stop(t, m.fade || 0.05);
    }
  }
  async _sounds() {
    const [voices, grand, funny] = await Promise.all([import('/sound/pianovoices.js'), import('/sound/pianogrand.js'), import('/sound/pianofunny.js')]);
    const P = voices.soundChain(this.ctx, this.out, 0.8);
    grand.loadGrand(this.ctx, sounds('grand'));
    return { P, voices, grand, funny };
  }
}
