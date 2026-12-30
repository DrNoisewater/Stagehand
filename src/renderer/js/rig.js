import { cabinetFor,prepareCab,cabSamples } from './cabinets.js';
import { detectPitch, PitchSmoother } from './pitch.js';
import { tuningPlan, dropStatus, myTuning } from './tuning.js';
import { InstrumentSense, reading } from './instrument.js';
import { instrumentShift } from './detect.js';
import { loadGear, toSpec, ampGain, describe, labLatch, labVals, gearInfo, LAB_BITS, LAB_KINDS, LAB_WORD0, LAB_VAL0 } from './gearspec.js';
import { resolveCapture, caps } from './captures.js';
import { loopView, hasLoopSwitch, toneWho, loadSides, saveSides, bindLoopRig } from './loopswitch.js';
import { lateWarning } from './lateout.js';

/**
 * Your guitar through Stagehand.
 *
 * Two engines run the same amp code (native/dsp):
 *  - native: stagehand-audio.exe opens the Rocksmith cable and your output
 *    directly (exclusive WASAPI, like Rocksmith), runs the rig and also plays
 *    the song, so nothing goes through Windows' shared mixer;
 *  - web: the WebAssembly build inside an AudioWorklet, used when the native
 *    engine can't run (or isn't wanted).
 *
 * Tones are chains of real Rocksmith gear (amp, pedals, cabinet, racks).
 * A song's own tones are built from its manifest; the presets below are
 * chains too.
 */

const G = (slot, key, knobs = {}) => ({ slot, key, knobs });
/*
 * Presets, built around amps that have a real capture (Real amps, 3.2): each
 * gain sits on one of that capture's gain settings, so with the real amp got
 * it plays exactly as captured (and the modelled amp otherwise).
 * Slot order matches 3.1 (Chime is new, in slot 9).
 */
export const TONES = [
  { id: 'clean', name: 'Clean', kind: 'guitar', desc: 'Fender Deluxe Reverb: clean, a touch of chorus and spring', gear: [G('amp', 'Amp_TW22', { Gain: 31, Bass: 45, Mid: 55, Treble: 62 }), G('cab', 'Cab_TW112C_57_Cone'), G('post', 'Pedal_Chorus20', { Rate: 0.6, Depth: 30, Mix: 25 }), G('post', 'Pedal_SpringReverb', { Time: 55, Mix: 25 })] },
  { id: 'crunch', name: 'Crunch', kind: 'guitar', desc: 'Marshall Plexi, driven: classic rock', gear: [G('amp', 'Amp_MarshallPlexi', { 'Loudness 1': 65, 'Loudness 2': 40, Bass: 50, Mid: 60, Treble: 55, Presence: 50 }), G('cab', 'Cab_Marshall1960AX_57_Cone'), G('rack', 'Rack_StudioChamber', { Decay: 35, Mix: 15 })] },
  { id: 'overdrive', name: 'Overdrive', kind: 'guitar', desc: 'Marshall JCM800 with a drive pedal in front: hard rock', gear: [G('pre', 'Pedal_SuperDrive', { Gain: 20, Tone: 55 }), G('amp', 'Amp_MarshallJCM800', { PreAmp: 75, Bass: 50, Mid: 60, Treble: 55, Presence: 50 }), G('cab', 'Cab_Marshall1960a_57_Cone'), G('post', 'Pedal_AnalogueDelay', { Time: 380, Feedback: 20, Mix: 14 })] },
  { id: 'metal', name: 'Metal', kind: 'guitar', desc: 'Mesa Dual Rectifier, tight and heavy', gear: [G('pre', 'Pedal_NoiseGate', { Threshold: -62, Rate: 85 }), G('pre', 'Pedal_SuperDrive', { Gain: 8, Tone: 60 }), G('amp', 'Amp_CA100', { Gain: 80, Bass: 55, Mid: 50, Treble: 55, Presence: 50 }), G('cab', 'Cab_CA412C_57_Cone')] },
  { id: 'fuzz', name: 'Fuzz', kind: 'guitar', desc: 'Fuzz into an Orange: thick and woolly', gear: [G('pre', 'Pedal_BuzzOne', { Gain: 70, Tone: 40 }), G('amp', 'Amp_OrangeRockerverb', { Gain: 46, Bass: 55, Mid: 55, Treble: 50 }), G('cab', 'Cab_OrangePPC412_57_Cone')] },
  { id: 'lead', name: 'Lead', kind: 'guitar', desc: 'Peavey 5150 with delay and plate: for solos', gear: [G('amp', 'Amp_HG180', { Gain: 85, Bass: 50, Mid: 60, Treble: 55 }), G('cab', 'Cab_HG212C_57_Cone'), G('post', 'Pedal_AnalogueDelay', { Time: 400, Feedback: 30, Mix: 24 }), G('rack', 'Rack_StudioPlate', { Decay: 50, Mix: 22 })] },
  { id: 'bass-clean', name: 'Bass clean', kind: 'bass', desc: 'Ampeg SVT, clean and round', gear: [G('amp', 'Bass_Amp_BT600B', { Gain: 21, Compression: 40 }), G('cab', 'Bass_Cab_AT810BC_57_Cone')] },
  { id: 'bass-grit', name: 'Bass grit', kind: 'bass', desc: 'Orange AD200 bass, growling', gear: [G('pre', 'Bass_Pedal_BassOverdrive', { Gain: 35, Tone: 45, Blend: 45 }), G('amp', 'Bass_Amp_OrangeAD200B', { Gain: 50, Bass: 55, Mid: 55, Treble: 50 }), G('cab', 'Bass_Cab_OrangeOBC810_57_Cone')] },
  { id: 'chime', name: 'Chime', kind: 'guitar', desc: 'Vox AC30 on the edge of breakup: jangly', gear: [G('amp', 'Amp_AT120', { Gain: 31, Bass: 45, Mid: 55, Treble: 60 }), G('cab', 'Cab_AT1121C_57_Cone'), G('rack', 'Rack_StudioPlate', { Decay: 40, Mix: 15 })] },
];
for (const t of TONES) t.gain = 0.5;
loadGear().then(() => {
  for (const t of TONES) {
    t.gain = ampGain(t);
    t.chain = describe(t);
  }
});

/** Offsets in semitones from E standard, low string first (bass uses the first four). */
export const TUNINGS = [
  { id: 'e-std', name: 'E Standard', o: [0, 0, 0, 0, 0, 0] },
  { id: 'eb-std', name: 'E♭ Standard', o: [-1, -1, -1, -1, -1, -1] },
  { id: 'd-std', name: 'D Standard', o: [-2, -2, -2, -2, -2, -2] },
  { id: 'cs-std', name: 'C♯ Standard', o: [-3, -3, -3, -3, -3, -3] },
  { id: 'c-std', name: 'C Standard', o: [-4, -4, -4, -4, -4, -4] },
  { id: 'b-std', name: 'B Standard', o: [-5, -5, -5, -5, -5, -5] },
  { id: 'f-std', name: 'F Standard', o: [1, 1, 1, 1, 1, 1] },
  { id: 'drop-d', name: 'Drop D', o: [-2, 0, 0, 0, 0, 0] },
  { id: 'drop-cs', name: 'Drop C♯', o: [-3, -1, -1, -1, -1, -1] },
  { id: 'drop-c', name: 'Drop C', o: [-4, -2, -2, -2, -2, -2] },
  { id: 'drop-b', name: 'Drop B', o: [-5, -3, -3, -3, -3, -3] },
  { id: 'drop-bb', name: 'Drop B♭', o: [-6, -4, -4, -4, -4, -4] },
  { id: 'drop-a', name: 'Drop A', o: [-7, -5, -5, -5, -5, -5] },
  { id: 'open-g', name: 'Open G', o: [-2, -2, 0, 0, 0, -2] },
  { id: 'open-d', name: 'Open D', o: [-2, 0, 0, -1, -2, -2] },
  { id: 'open-e', name: 'Open E', o: [0, 2, 2, 1, 0, 0] },
  { id: 'open-a', name: 'Open A', o: [0, 0, 2, 2, 2, 0] },
  { id: 'open-c', name: 'Open C', o: [-4, -2, -2, 0, 1, 0] },
  { id: 'dadgad', name: 'DADGAD', o: [-2, 0, 0, 0, -2, -2] },
];

const DEFAULT_KNOBS = { input: 0.5, bass: 0.5, mid: 0.5, treble: 0.5, fx: 0.5, volume: 0.7 };
const NOTE = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
// the engine's gate setting: 0 = auto, + = stronger (dB), -30 or lower = off
export const GATE_MODES = { auto: 0, strong: 8, off: -40 };
export const P = { input: 0, volume: 1, gain: 2, bass: 3, mid: 4, treble: 5, fx: 6, gate: 7, bypass: 8, drop: 9, room: 10,
  // 4.20 (The Lab): footswitches held (a bit per pedal), Boing's lever, switches played live, the song's tempo
  labHold: 11, labLever: 12, labLatch: 13, tempo: 14 };
const SLOTS = 8;

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;
  } catch (_) {
    return fallback;
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** A MessagePort from the main process (see preload.js). */
function portFrom(kind, timeout = 4000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      window.removeEventListener('message', on);
      reject(new Error('No answer from the sound engine'));
    }, timeout);
    const on = (e) => {
      if (e.source !== window || !e.data || e.data.type !== 'stagehand-rig-port' || e.data.kind !== kind || !e.ports || !e.ports[0]) return;
      clearTimeout(t);
      window.removeEventListener('message', on);
      resolve(e.ports[0]);
    };
    window.addEventListener('message', on);
    window.stagehand.rig.connect(kind);
  });
}

// ===================================================================== native
class NativeBackend {
  constructor(rig) {
    this.rig = rig;
    this.port = null;
    this.waiters = [];
    this.rate = 48000;
    this.latency = null;
    this.songLatency = 0;
    this.meters = { in: 0, inPeak: 0, out: 0, outPeak: 0 };
    this.ring = new Float32Array(16384);
    this.w = 0;
    this.info = null;
    this.devicesCache = null;
  }

  async connect() {
    if (this.port) return;
    this.port = await portFrom('control');
    this.port.onmessage = (e) => this._msg(e.data);
    this.port.start();
  }

  _msg(m) {
    if (!m) return;
    // Sound only from the engine the rig is using now. An older backend (from before a
    // restart or a device change) must not feed the looper, recorder or taps too: every
    // chunk would arrive twice, interleaved, and recordings came out garbled.
    if ((m.t === 'processed' || m.t === 'mixed' || m.t === 'in') && this.rig.backend !== this) return;
    if(m.t==='processed'||m.t==='mixed') {
      for(const listener of this.rig._monitors || []) if(listener.kind===m.t)listener.feed(m.d,this.rate);
      return;
    }
    if (m.t === 'in') {
      const d = m.d;
      const r = this.ring;
      for (let i = 0; i < d.length; i++) r[(this.w + i) & 16383] = d[i];
      this.w = (this.w + d.length) & 16383;
      if (this.rig._taps.size) this.rig._feedTaps(d);
      return;
    }
    if (m.t !== 'ev') return;
    const ev = m.ev;
    if (ev.ev === 'meters') {
      this.meters = ev;
      this.rig._songWatch(ev);
    }
    if ((ev.ev === 'lost' || ev.ev === 'exit') && this.running) {
      this.running = false;
      this.rig._lost(ev.message || 'The sound engine stopped.');
    }
    for (const w of [...this.waiters]) {
      if (w.match(ev)) {
        this.waiters.splice(this.waiters.indexOf(w), 1);
        clearTimeout(w.t);
        w.resolve(ev);
      }
    }
  }

  _cmd(cmd) {
    if (this.port) this.port.postMessage({ t: 'cmd', cmd });
  }

  _wait(match, ms = 8000) {
    return new Promise((resolve, reject) => {
      const w = { match, resolve, reject };
      w.t = setTimeout(() => {
        this.waiters.splice(this.waiters.indexOf(w), 1);
        reject(Object.assign(new Error('The sound engine didn’t answer.'), { code: 'timeout' }));
      }, ms);
      this.waiters.push(w);
    });
  }

  async devices() {
    await this.connect();
    const p = this._wait((e) => e.ev === 'devices' || (e.ev === 'error' && e.during === 'devices'), 6000);
    this._cmd({ cmd: 'devices' });
    const ev = await p;
    if (ev.ev === 'error') throw new Error(ev.message);
    this.devicesCache = ev;
    return ev;
  }

  async start({ input, output, exclusive, buffer }) {
    await this.connect();
    const p = this._wait((e) => e.ev === 'started' || (e.ev === 'error' && (e.during === 'start' || e.during === 'devices')), 10000);
    const cmd = { cmd: 'start', input: input || '', output: output || '', exclusive: exclusive ? 1 : 0, buffer: buffer ?? 1 };
    if (window.__shFakeAudio) Object.assign(cmd, window.__shFakeAudio);
    this._cmd(cmd);
    const ev = await p;
    if (ev.ev === 'error') throw Object.assign(new Error(ev.message), { code: ev.code });
    this.info = ev;
    this.rate = ev.rate;
    this.latency = Math.round(ev.latencyMs);
    this.songLatency = ev.songLatencyMs / 1000;
    this.running = true;
    if (this.songRate) this.song(this.songRate);
    return ev;
  }

  stop() {
    this.running = false;
    if (this.port) this._cmd({ cmd: 'stop' });
    this.close();
  }

  /** Lets go of the line to the sound engine (a new start opens a fresh one). */
  close() {
    const port = this.port;
    if (!port) return;
    this.port = null;
    port.onmessage = null;
    // answer anyone still waiting, so nothing hangs on a closed line
    for (const w of this.waiters.splice(0)) {
      clearTimeout(w.t);
      w.reject(Object.assign(new Error('The sound engine was restarted.'), { code: 'closed' }));
    }
    try {
      port.close();
    } catch (_) {}
  }

  async build(slot, spec) {
    // a tone with a lot of gear on a busy or older PC can take a few seconds to build:
    // wait long enough that a slow build isn't reported as a failure (4.0: was 8 s)
    const p = this._wait((e) => e.ev === 'built' && e.slot === slot, 20000);
    this._cmd({ cmd: 'build', slot, spec });
    const ev = await p;
    return !!ev.ok;
  }

  select(slot) {
    this._cmd({ cmd: 'select', slot });
  }

  /** 4.69: the tone that's playing with a knob turned, into another slot. It takes over by itself, with everything
   * still ringing. False: it couldn't (build it and pick it instead). */
  async turn(slot, spec) {
    if (this.noTurn) return false; // (an older sound engine doesn't know how)
    const p = this._wait((e) => e.ev === 'turned' && e.slot === slot, 2000);
    this._cmd({ cmd: 'turn', slot, spec });
    try {
      return !!(await p).ok;
    } catch (e) {
      if (e.code === 'timeout') this.noTurn = true;
      return false;
    }
  }

  /** 4.21: a stored tone (not the one playing) put back to its just-built state. */
  async refresh(slot) {
    const p = this._wait((e) => e.ev === 'refreshed' && e.slot === slot, 20000);
    this._cmd({ cmd: 'refresh', slot });
    const ev = await p;
    return !!ev.ok;
  }

  param(id, v) {
    this._cmd({ cmd: 'param', id, v });
  }

  /** Your own cabinet for a slot (before building it, so the tone isn't built twice); '' clears it. */
  ir(slot, path) {
    this._cmd({ cmd: 'ir', slot, path: path || '', build: 0 });
  }

  /** A real amp capture for a slot (before building it); cap null clears it. */
  async nam(slot, cap) {
    const p = this._wait((e) => e.ev === 'nam' && e.slot === slot, 20000);
    this._cmd({ cmd: 'nam', slot, path: cap ? cap.path : '', fullRig: cap && cap.fullRig ? 1 : 0, gainRef: cap ? cap.gainRef : 0.5, trim: 0 });
    const ev = await p;
    return { ok: !!ev.ok, error: ev.error || '' };
  }

  song(rate) {
    this.songRate = rate;
    if (this.port && this.running) this._cmd({ cmd: 'song', rate, on: 1 });
  }

  /** The singer's tuned voice starts (at this sound rate) or stops. */
  voice(rate, on) {
    if (this.port && this.running) this._cmd({ cmd: 'voice', rate: rate || 0, on: on ? 1 : 0 });
  }

  /** 4.36: the singer's microphone, as it is, for Mouthpiece starts (at this rate) or stops. */
  mouth(rate, on) {
    if (this.port && this.running) this._cmd({ cmd: 'mouth', rate: rate || 0, on: on ? 1 : 0 });
  }

  /** 4.36: what a Lab pedal shows now (Chop Shop's lights, Howlback's meter), by pedal number. */
  show(n) {
    const s = this.meters && this.meters.show;
    if (!s) return 0;
    for (const [k, v] of s) if (k === n) return v;
    return 0;
  }

  samples(buf) {
    const n = buf.length;
    const r = this.ring;
    let p = (this.w - n + 16384 * 4) & 16383;
    for (let i = 0; i < n; i++, p = (p + 1) & 16383) buf[i] = r[p];
    return buf;
  }

  levels() {
    const m = this.meters;
    return { input: m.in || 0, output: m.out || 0, clip: (m.inPeak || 0) > 0.98, inPeak: m.inPeak || 0 };
  }
}

// ======================================================================== web
let wasmBytes = null;
export async function wasm() {
  if (!wasmBytes) wasmBytes = await (await fetch(new URL('../worklets/rig-dsp.wasm', import.meta.url))).arrayBuffer();
  return wasmBytes;
}

class WebBackend {
  constructor(rig) {
    this.rig = rig;
    this.ctx = null;
    this.stream = null;
    this.node = null;
    this.tuner = null;
    this.meters = [0, 0, 0, 0, 0];
    this.pending = new Map();
    this.seq = 0;
  }

  async devices() {
    if (!navigator.mediaDevices) return { inputs: [], outputs: [] };
    const all = await navigator.mediaDevices.enumerateDevices();
    const inputs = all
      .filter((d) => d.kind === 'audioinput' && d.deviceId !== 'communications')
      .map((d) => ({ id: d.deviceId, name: d.label || 'Audio input', rocksmith: /rocksmith|real ?tone|guitar adapter/i.test(d.label) }));
    return { inputs, outputs: [] };
  }

  async start({ input, sinkId }) {
    const open = (deviceId) =>
      navigator.mediaDevices.getUserMedia({
        audio: { deviceId: deviceId && deviceId !== 'default' ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, latency: 0 },
        video: false,
      });
    let id = input;
    if (!id) {
      const rs = (await this.devices()).inputs.find((d) => d.rocksmith);
      if (rs) id = rs.id;
    }
    this.stream = await open(id);
    if (!input) {
      // Labels appear only after access is granted; pick the cable now if we couldn't before.
      const rs = (await this.devices()).inputs.find((d) => d.rocksmith);
      if (rs && rs.id !== id) {
        this.stream.getTracks().forEach((t) => t.stop());
        this.stream = await open(rs.id);
      }
    }
    const track = this.stream.getAudioTracks()[0];
    const rate = track && track.getSettings ? track.getSettings().sampleRate : 0;
    let ctx;
    try {
      ctx = new AudioContext(rate ? { latencyHint: 0, sampleRate: rate } : { latencyHint: 0 });
    } catch (_) {
      ctx = new AudioContext({ latencyHint: 'interactive' });
    }
    this.ctx = ctx;
    if (sinkId && ctx.setSinkId) await ctx.setSinkId(sinkId).catch(() => {});
    await ctx.audioWorklet.addModule(new URL('../worklets/rig-dsp-worklet.js', import.meta.url));
    const bytes = await wasm();
    this.node = new AudioWorkletNode(ctx, 'stagehand-rig-dsp', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 1, channelCountMode: 'explicit' });
    const ready = new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('The amp engine didn’t start.')), 8000);
      this.node.port.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'ready') {
          clearTimeout(t);
          resolve();
        } else if (m.type === 'meters') (this.meters = m.m), (this.shows = m.show || null);
        else if (m.type === 'built' || m.type === 'refreshed') {
          const p = this.pending.get(m.id);
          if (p) this.pending.delete(m.id), p(m.ok);
        } else if (m.type === 'nam') {
          const p = this.pending.get(m.id);
          if (p) this.pending.delete(m.id), p({ ok: !!m.ok, error: m.error || '' });
        } else if (m.type === 'error') console.warn('rig engine:', m.message);
      };
    });
    this.node.port.onmessageerror = () => console.warn('rig engine: message could not be delivered');
    this.node.port.postMessage({ type: 'init', bytes: bytes.slice(0) });
    await ready;
    const src = ctx.createMediaStreamSource(this.stream);
    this.src = src;
    this.tuner = ctx.createAnalyser();
    this.tuner.fftSize = 8192;
    src.connect(this.tuner);
    src.connect(this.node);
    this.node.connect(ctx.destination);
    this.rate = ctx.sampleRate;
    const s = track && track.getSettings ? track.getSettings() : {};
    this.latency = Math.round(((ctx.baseLatency || 0) + (ctx.outputLatency || 0) + (s.latency || 0.01)) * 1000);
    this.info = { mode: 'in-app', inName: track ? track.label : '', outName: '' };
  }

  stop() {
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.ctx) this.ctx.close().catch(() => {});
    this.ctx = null;
    this.node = null;
    this.sp = this.spQuiet = null; // (they belonged to the closed sound; a new start makes new ones)
  }

  async setSink(id) {
    if (this.ctx && this.ctx.setSinkId) await this.ctx.setSinkId(id || '').catch(() => {});
  }

  build(slot, spec) {
    const id = ++this.seq;
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.node.port.postMessage({ type: 'build', slot, id, bytes: new TextEncoder().encode(spec) });
    });
  }

  select(slot) {
    this.node.port.postMessage({ type: 'select', slot });
  }

  /** 4.69: the tone that's playing with a knob turned (see NativeBackend). */
  turn(slot, spec) {
    const id = ++this.seq;
    return new Promise((resolve) => {
      const t = setTimeout(() => this.pending.delete(id) && resolve(false), 1000);
      this.pending.set(id, (ok) => (clearTimeout(t), resolve(ok)));
      this.node.port.postMessage({ type: 'turn', slot, id, bytes: new TextEncoder().encode(spec) });
    });
  }

  /** 4.21: a stored tone (not the one playing) put back to its just-built state. */
  refresh(slot) {
    const id = ++this.seq;
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.node.port.postMessage({ type: 'refresh', slot, id });
    });
  }

  param(id, v) {
    if (this.node) this.node.port.postMessage({ type: 'param', id, v });
  }

  irData(slot, data) {
    if (this.node) this.node.port.postMessage({ type: 'ir', slot, data });
  }

  async nam(slot, cap) {
    let bytes = null;
    if (cap) {
      try {
        const r = await fetch(cap.url);
        if (!r.ok) throw new Error(String(r.status));
        bytes = new Uint8Array(await r.arrayBuffer());
      } catch (_) {
        return { ok: false, error: 'Couldn’t read the capture file.' };
      }
    }
    const id = ++this.seq;
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.node.port.postMessage({ type: 'nam', slot, id, bytes, fullRig: cap && cap.fullRig ? 1 : 0, gainRef: cap ? cap.gainRef : 0.5, trim: 0 });
    });
  }

  /** Raw input for recording, only while something is listening. */
  tap(on) {
    if (!this.ctx || !this.src) return;
    if (on && !this.sp) {
      this.sp = this.ctx.createScriptProcessor(2048, 1, 1);
      const quiet = (this.spQuiet = this.ctx.createGain());
      quiet.gain.value = 0;
      this.sp.onaudioprocess = (e) => this.rig._feedTaps(new Float32Array(e.inputBuffer.getChannelData(0)));
      this.src.connect(this.sp);
      this.sp.connect(quiet);
      quiet.connect(this.ctx.destination);
    } else if (!on && this.sp) {
      try {
        this.src.disconnect(this.sp);
        this.sp.disconnect();
        if (this.spQuiet) this.spQuiet.disconnect();
      } catch (_) {}
      this.sp = this.spQuiet = null;
    }
  }

  samples(buf) {
    this.tuner.getFloatTimeDomainData(buf);
    return buf;
  }

  levels() {
    const m = this.meters;
    return { input: m[0], output: m[2], clip: m[1] > 0.98, inPeak: m[1] };
  }

  /** 4.36: what a Lab pedal shows now, by pedal number. */
  show(n) {
    return (this.shows && this.shows[n]) || 0;
  }

  /** 4.36: the singer's microphone for Mouthpiece: a port its sound comes in on (null: off). */
  mouth(port, rate) {
    if (this.node) this.node.port.postMessage({ type: 'mouth', port, rate: rate || 0 }, port ? [port] : []);
  }
}

// ======================================================================== rig
export class Rig extends EventTarget {
  constructor() {
    super();
    const saved = load('stagehand.rig', {});
    this.deviceId = saved.deviceId || '';
    this.outputId = saved.outputId || '';
    this.engineChoice = saved.engine || 'auto'; // auto | native | web
    this.exclusive = saved.exclusive !== false;
    this.buffer = saved.buffer ?? 1; // 0 smallest, 1 small, 2 safe
    this.toneId = saved.toneId || 'crunch';
    this.knobs = { ...DEFAULT_KNOBS, ...(saved.knobs || {}) };
    this.perTone = saved.perTone || {};
    // Guitar or bass, for scoring and the tuner. 4.0.3: you set it (Settings › Instruments);
    // Stagehand no longer works it out by itself or changes your tone. Someone who had it
    // on "tell by what I play" keeps what it last heard.
    this.instrumentPref = ['guitar', 'bass'].includes(saved.instrument) ? saved.instrument : saved.sensed === 'bass' ? 'bass' : 'guitar';
    this.sense = new InstrumentSense({ instrument: saved.sensed === 'bass' || saved.sensed === 'guitar' ? saved.sensed : null });
    this.standIn = null; // 4.0.3: always null (kept so older callers read "no stand-in")
    // Drop: a pitch drop on your guitar, like a DigiTech Drop pedal (not part of any tone)
    const d = load('stagehand.drop', {});
    this.drop = { on: !!d.on, st: Math.max(1, Math.min(12, Number(d.st) || 1)), match: !!d.match };
    this.room = Number.isFinite(Number(d.room)) && d.room !== undefined ? Number(d.room) : 0.5;
    // Noise gate in front of every tone (yours, the song's, imported): auto | strong | off
    const gate = load('stagehand.gate', 'auto');
    this.gate = Object.hasOwn(GATE_MODES, gate) ? gate : 'auto';
    this.dropSong = 0; // semitones the open song is tuned down (for "match the song")
    this.on = false;
    this.mode = 'preset';
    this.songTone = null;
    this.smoother = new PitchSmoother(7);
    this.error = null;
    this.notice = null;
    this.sinkId = '';
    this.backend = null;
    this.kind = null; // 'native' | 'web'
    this.player = null; // AudioEngine (set by stage.js)
    this.slots = new Array(SLOTS).fill(null); // spec per slot
    this.lab = { labHold: 0, labLever: 0, labLatch: 0, tempo: 0 }; // 4.20: The Lab's live controls
    this.labWords = {}; // 4.20: the thirty that followed: each pedal's footswitches and buttons (pedal number -> bits)
    this.labLevers = {}; // and its live value (a lever, or a control that changes while you play)
    this.active = -1;
    this.lastUse = new Array(SLOTS).fill(0);
    this.useSeq = 0;
    this._busy = Promise.resolve();
    this._played = new Set(); // 4.21: slots that have been played since they were built or refreshed
    this._tb = null;
    this.calibrating = false;
    this.muted = !!saved.muted;
    this.custom = []; // your own tones (tones.js), looked up before the presets
    this.liveTone = null; // a tone being auditioned or edited, not saved yet
    this.auto = false;
    this.autoSong=true;
    this._pollT = null;
    this._taps = new Set();
    this._irSlots = new Set();
    this._namSlots = new Set();
    this._plans = new Array(SLOTS).fill(null); // 4.69: what each slot plays: { spec, shape, rest } (see _turn)
    this._turns = 0;
    this._playWho = null; // the tone playing: its id or name
    this._badCaps = new Map(); // capture path → why it couldn't load
    this._badCabs = new Map(); // cabinet that couldn't be had → when to try again
    this.capture = null; // the real amp playing now (see captures.js), or null
    // a new or changed capture (or Real amps on/off) rebuilds what you're playing
    caps.events.addEventListener('change', () => {
      if (this.on && this.backend) this._useTone(this._currentTone());
    });
  }

  /** 4.17: does the sound engine hold the speakers and take the singer's voice? (auto-tune) */
  get voiceNative() {
    const b = this.backend;
    return !!(this.on && this.kind === 'native' && b && b.running && b.info && b.info.voice);
  }
  /** A line for the tuned voice into the sound engine (it plays it with the song and your guitar). */
  async voiceLine(rate) {
    const b = this.backend;
    if (!this.voiceNative) return null;
    const port = await portFrom('voice').catch(() => null);
    if (!port || this.backend !== b || !this.voiceNative) {
      if (port) port.close();
      return null;
    }
    b.voice(rate, true);
    return { port, backend: b, close: () => (this.backend === b ? b.voice(0, false) : null) };
  }

  /** 4.36: a line for the singer's microphone, as it is, into the sound engine, for Mouthpiece (the
   * engine never plays it: it only shapes the guitar). { port, close } or null. The WebAssembly
   * engine gets a port straight into its sound thread; the Windows engine gets the sound by pipe. */
  async mouthLine(rate) {
    const b = this.backend;
    if (!this.on || !b) return null;
    if (this.kind === 'native') {
      if (!b.running || !b.info || !b.info.mouth) return null;
      const port = await portFrom('mouth').catch(() => null);
      if (!port || this.backend !== b) {
        if (port) port.close();
        return null;
      }
      b.mouth(rate, true);
      return { port, close: () => (this.backend === b ? b.mouth(0, false) : null) };
    }
    if (!b.node) return null;
    const ch = new MessageChannel();
    b.mouth(ch.port2, rate);
    return { port: ch.port1, close: () => (this.backend === b ? b.mouth(null, 0) : null) };
  }

  /** 4.36: what a Lab pedal shows now (Chop Shop's lit step, Howlback's meter); 0 when nothing. */
  labShow(n) {
    return this.on && this.backend && this.backend.show ? this.backend.show(n) : 0;
  }

  /** Final stereo instrument, before song/drum/loop mixing. */
  async captureProcessed(feed){
    if(!this.on||!this.backend)throw Error('Connect your instrument first.');
    const b=this.backend;
    if(this.kind==='native'){
      const listener={kind:'processed',feed};this._monitors??=new Set();this._monitors.add(listener);this.monitorOn();
      return {rate:b.rate,close:()=>{this._monitors.delete(listener);this._monitorOffIfIdle();}};
    }
    // In-app engine: copy the sound off the audio thread with a worklet. (A ScriptProcessor
    // runs on the page's thread and drops pieces whenever the highway is busy drawing:
    // choppy recordings.)
    const ctx=b.ctx;
    if(!b._tapModule)b._tapModule=ctx.audioWorklet.addModule(new URL('../worklets/song-tap-worklet.js', import.meta.url));
    await b._tapModule;
    if(this.backend!==b)throw Error('The sound engine restarted. Try again.');
    const node=new AudioWorkletNode(ctx,'stagehand-song-tap',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit'}),silent=ctx.createGain();silent.gain.value=0;
    node.port.onmessage=e=>{const m=e.data;if(m&&m.type==='song')feed(m.d,ctx.sampleRate);};
    node.port.postMessage({type:'relay',on:true});
    b.node.connect(node);node.connect(silent);silent.connect(ctx.destination);
    return {rate:ctx.sampleRate,close:()=>{node.port.postMessage({type:'relay',on:false});node.port.onmessage=null;try{b.node.disconnect(node);node.disconnect();silent.disconnect();}catch(_){}}};
  }

  /** The native engine's final mix (song + you + drums, as the speakers get it), straight
   *  to feed(Float32Array interleaved L/R, rate): no audio player in between, as the looper
   *  does. Record clip uses it (4.0.6: through a hidden player the clip came out silent). */
  captureMix(feed){
    if(!this.on||!this.backend||this.kind!=='native')throw Error('Connect your instrument first.');
    const b=this.backend;
    const listener={kind:'mixed',feed};this._monitors??=new Set();this._monitors.add(listener);this.monitorOn();
    return {rate:b.rate,close:()=>{this._monitors.delete(listener);this._monitorOffIfIdle();}};
  }
  /** 4.1.2: tells the sound engine in use now to send its sound to the looper or recorder.
   *  Called again whenever the engine (re)starts while one is listening: a restarted
   *  engine (cable bumped, sleep, a device change) used to stop sending, and the rest of
   *  a recording came out silent. Safe to call any time. */
  monitorOn(){
    const b=this.backend;
    if(this.kind==='native'&&b&&b.port&&this._monitors&&this._monitors.size)b._cmd({cmd:'monitor',on:1});
  }
  _monitorOffIfIdle(){
    const b=this.backend;
    if(this.kind==='native'&&b&&b.port&&!(this._monitors&&this._monitors.size))b._cmd({cmd:'monitor',on:0});
  }
  async monitorMix(){ return this._monitor('mixed'); }
  async _monitor(kind){
    if(!this.on||!this.backend)throw Error('Connect your instrument first.');
    const backend=this.backend;
    if(this.kind!=='native')return {ctx:backend.ctx,node:backend.node,close(){}};
    const ctx=new AudioContext({sampleRate:backend.rate});
    // Silent sink prevents a second audible copy and works with exclusive WASAPI.
    if(ctx.setSinkId)await ctx.setSinkId({type:'none'});
    await ctx.resume();
    // One continuous stream through a small buffer (fifo-worklet.js). Scheduling each
    // piece as its own sound left gaps and clicks whenever a piece came in late.
    await ctx.audioWorklet.addModule(new URL('../worklets/fifo-worklet.js', import.meta.url));
    const node=new AudioWorkletNode(ctx,'stagehand-fifo',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{cushion:0.1}});let alive=true;
    let received;const ready=new Promise(resolve=>received=resolve);
    const listener={kind,feed(data){
      if(!alive)return;received();
      node.port.postMessage({d:data});
    }};
    this._monitors=this._monitors||new Set();this._monitors.add(listener);backend._cmd({cmd:'monitor',on:1});
    let timeout;try{await Promise.race([ready,new Promise((_,reject)=>timeout=setTimeout(()=>reject(Error('Recording audio is unavailable. Reinstall the updated Stagehand audio helper.')),3000))]);}catch(e){alive=false;this._monitors.delete(listener);if(!this._monitors.size)backend._cmd({cmd:'monitor',on:0});await ctx.close();throw e;}finally{clearTimeout(timeout);}
    return {ctx,node,close:()=>{alive=false;this._monitors.delete(listener);if(!this._monitors.size)backend._cmd({cmd:'monitor',on:0});ctx.close().catch(()=>{});}};
  }

  /** Listen to the raw guitar (before the amp), e.g. for recording. fn(Float32Array) */
  addInputTap(fn) {
    this._taps.add(fn);
    if (this.backend && this.backend.tap) this.backend.tap(true);
  }

  removeInputTap(fn) {
    this._taps.delete(fn);
    if (!this._taps.size && this.backend && this.backend.tap) this.backend.tap(false);
  }

  _feedTaps(d) {
    for (const fn of this._taps) {
      try {
        fn(d);
      } catch (_) {}
    }
  }

  /** Your saved tones, so setTone() can find them by id. */
  registerTones(list) {
    this.custom = (list || []).filter((t) => t && t.gear && t.gear.length);
    for (const t of this.custom) {
      t.gain = ampGain(t);
      t.chain = describe(t);
    }
  }

  findTone(id) {
    return this.custom.find((t) => t.id === id) || TONES.find((t) => t.id === id) || null;
  }

  /** Plays a tone that isn't saved (or isn't saved yet): auditions, edits, song tones from other songs. */
  setLiveTone(tone) {
    this.autoSong=false;
    if (!tone || !tone.gear || !tone.gear.length) return;
    // 4.69: a knob being turned asks this about 30 times a second. When only settings changed, the sound follows
    // at once, and the rest of the app (15 screens listen) hears about it once the hand has stopped.
    const look = JSON.stringify([tone.id, tone.name, tone.fromLabel, tone.gel, tone.kind, tone.ir, tone.capture, tone.cabId, tone.autoCab, tone.gear.map((g) => g && [g.key, g.slot, g.order, !!g.bypass, g.path])]);
    const turning = this.mode === 'live' && look === this._liveLook && Object.keys(DEFAULT_KNOBS).every((k) => k === 'input' || k === 'volume' || this.knobs[k] === DEFAULT_KNOBS[k]);
    this._liveLook = look;
    if (this.mode !== 'song' && this.mode !== 'live') this.perTone[this.toneId] = { ...this.knobs };
    this.mode = 'live';
    this.liveTone = { ...tone, gain: ampGain(tone) };
    clearTimeout(this._changeT);
    if (turning) {
      this._changeT = setTimeout(() => this.dispatchEvent(new Event('change')), 250);
      return this._useTone(this.liveTone);
    }
    this.knobs = { ...DEFAULT_KNOBS, input: this.knobs.input, volume: this.knobs.volume };
    this._sendAllParams();
    const done = this._useTone(this.liveTone);
    this.dispatchEvent(new Event('change'));
    return done;
  }

  /** Silences the guitar without stopping it (the tuner keeps working). */
  setMuted(on) {
    this.muted = !!on;
    this._param('volume');
    this.save();
    this.dispatchEvent(new Event('change'));
  }

  /**
   * Always on: starts with the Rocksmith cable if it's there, and keeps
   * looking for it every few seconds while it isn't (or after it's unplugged).
   */
  async autoStart() {
    this.auto = true;
    if (!this._autoHooked) {
      this._autoHooked = true;
      this.addEventListener('change', () => {
        if (this.auto && !this.on && !this._starting) this._poll(4000);
      });
      // 4.18.1: something plugged in or pulled out (speakers, headphones, the cable)
      if (typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
        navigator.mediaDevices.addEventListener('devicechange', () => {
          clearTimeout(this._plugT);
          this._plugT = setTimeout(() => this._plugged(), 1200); // Windows settles first
        });
      }
    }
    await this._tryStart();
  }

  /**
   * Something was plugged in or pulled out. Off: try now, not in a few seconds. On, playing to
   * "whatever Windows uses": follow Windows when it switches (speakers plugged back in), because
   * the sound engine keeps the device it opened.
   */
  async _plugged() {
    if (!this.auto) return;
    if (!this.on) return this._starting ? undefined : this._tryStart();
    if (this.kind !== 'native' || this.outputId || this._starting) return;
    const list = await this.devices();
    const def = (list.outputs || []).find((o) => o.isDefault);
    const now = this.info && this.info.outName;
    if (def && now && def.label !== now && this.on) {
      this.notice = `Now playing through ${def.label.split(' (')[0]}.`;
      await this.restart();
    }
  }

  _poll(ms) {
    clearTimeout(this._pollT);
    this._pollT = setTimeout(() => this._tryStart(), ms);
  }

  async _tryStart() {
    clearTimeout(this._pollT);
    if (this.on || this._starting || !this.auto) return;
    this._starting = true;
    try {
      const list = await this.devices();
      const cable = list.find((d) => d.rocksmith) || (this.deviceId && list.find((d) => d.id === this.deviceId));
      if (!cable) {
        this.status = 'nocable';
        this.dispatchEvent(new Event('change'));
        return;
      }
      this.status = 'starting';
      this.dispatchEvent(new Event('change'));
      await this.start();
      this.status = this.on ? 'on' : 'error';
    } catch (err) {
      this.status = 'error';
      this.error = this.error || (err && err.message) || String(err);
    } finally {
      this._starting = false;
      if (!this.on && this.auto) this._poll(this.status === 'error' ? 8000 : 4000);
      this.dispatchEvent(new Event('change'));
    }
  }

  save() {
    try {
      localStorage.setItem(
        'stagehand.rig',
        JSON.stringify({ deviceId: this.deviceId, outputId: this.outputId, engine: this.engineChoice, exclusive: this.exclusive, buffer: this.buffer, toneId: this.toneId, knobs: this.knobs, perTone: this.perTone, muted: this.muted, instrument: this.instrumentPref, sensed: this.sense.instrument })
      );
    } catch (_) {}
  }

  get tone() {
    if (this.mode === 'song' && this.songTone) return { ...this.songTone, gain: this.songTone.gainPos ?? 0.5, kind: this.songTone.kind };
    if (this.mode === 'live' && this.liveTone) return this.liveTone;
    return this.findTone(this.toneId) || TONES[1];
  }

  /** Is the native engine an option on this computer? */
  async nativeAvailable() {
    try {
      const r = await window.stagehand.rig.available();
      return !!(r && (r.__sh ? r.ok && r.value : r));
    } catch (_) {
      return false;
    }
  }

  /** Inputs (and outputs, for the native engine), Rocksmith cable first. */
  async devices() {
    const b = this.backend || ((await this._wantNative()) ? new NativeBackend(this) : new WebBackend(this));
    try {
      const d = await b.devices();
      if (b !== this.backend && b.close) b.close(); // only asked for the list: don't leave its line open
      const inputs = (d.inputs || []).map((x) => ({ id: x.id, label: x.name, rocksmith: !!x.rocksmith })).sort((a, b2) => b2.rocksmith - a.rocksmith);
      const outputs = (d.outputs || []).map((x) => ({ id: x.id, label: x.name, isDefault: !!x.default }));
      inputs.outputs = outputs;
      return inputs;
    } catch (_) {
      return [];
    }
  }

  async _wantNative() {
    if (this.engineChoice === 'web') return false;
    return this.nativeAvailable();
  }

  async start() {
    this.error = null;
    this.notice = null;
    await loadGear();
    let ok = false;
    this.dispatchEvent(new Event('starting')); // anything of ours holding the speakers lets go (auto-tune)
    if (await this._wantNative()) {
      const nb = new NativeBackend(this);
      // Windows only grants exclusive use of an output nobody else has open,
      // and that includes our own player: move it onto the native engine first.
      const route = { portFactory: () => portFrom('song'), onRate: (rate) => nb.song(rate) };
      if (this.player) {
        await this.player.routeToNative(route, 0.065);
        if (this.player.ctx) await wait(150); // let Windows close our shared stream
      }
      const tries = this.exclusive ? [true, false] : [false];
      let lastErr = null;
      for (const exclusive of tries) {
        try {
          await nb.start({ input: this.deviceId, output: this.outputId, exclusive, buffer: this.buffer });
          this.backend = nb;
          this.kind = 'native';
          ok = true;
          if (exclusive !== this.exclusive || (lastErr && !exclusive))
            this.notice = `Sharing your output with other apps (a little more delay): ${lastErr ? lastErr.message : ''}`.trim();
          break;
        } catch (err) {
          lastErr = err;
          nb.stop();
          // a busy or missing guitar input won't get better in shared mode
          if (/guitar input/i.test(err.message || '') && err.code !== 'notallowed') break;
        }
      }
      if (ok) {
        if (this.player) {
          this.player.extraLatency = nb.songLatency;
          const i = nb.info || {};
          if (this.player.nativeUp) this.player.nativeUp(i.outName, i.mode !== 'shared' && i.mode !== 'shared-low'); // the piano can use the speakers too, or not
        }
      } else {
        if (this.player) await this.player.routeToNative(null);
        if (this.engineChoice === 'native') this.error = (lastErr && lastErr.message) || 'The sound engine didn’t start.';
        else this.notice = `Using the in-app engine: ${(lastErr && lastErr.message) || 'the sound engine didn’t start'}`;
      }
    }
    if (!ok && !this.error) {
      const wb = new WebBackend(this);
      try {
        await wb.start({ input: this.deviceId, sinkId: this.sinkId });
        this.backend = wb;
        this.kind = 'web';
        ok = true;
      } catch (err) {
        wb.stop();
        this.error =
          err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')
            ? 'Windows is blocking microphone access. Open Settings › Privacy & security › Microphone and allow desktop apps, then try again.'
            : err && err.name === 'NotFoundError'
              ? 'No audio input found. Plug in your Rocksmith cable and try again.'
              : err && err.name === 'NotReadableError'
                ? 'Another program is using your guitar input. Close Rocksmith or your DAW and try again.'
                : `Couldn’t open the input: ${(err && err.message) || err}`;
      }
    }
    if (ok) {
      this.on = true;
      this.slots.fill(null);
      this._played.clear();
      this._irSlots.clear();
      this._namSlots.clear();
      this._plans.fill(null);
      this.active = this._prev = -1;
      this._sendAllParams();
      this.monitorOn(); // 4.1.2: a recording or loop running across a restart keeps its sound
      await this._useTone(this._currentTone());
      this.save(); // 4.0.3: no listening for guitar-or-bass any more
    }
    this.dispatchEvent(new Event('change'));
    return this.on;
  }

  stop() {
    const was = this.backend;
    this.lab.labHold = this.lab.labLever = 0; // nothing stays held when the guitar goes away
    this.labWords = {};
    this.labLevers = {};
    this.dispatchEvent(new Event('lab'));
    this._listen(false);
    this.on = false;
    this.backend = null;
    this.kind = null;
    if (was) was.stop();
    if (this.player && this.player.native) this.player.routeToNative(null);
    this.dispatchEvent(new Event('change'));
  }

  /** If the song is playing but none of it reaches the native engine, try the other route. */
  _songWatch(ev) {
    const p = this.player;
    // 4.30.1: a song preview counts too: with the guitar on, a preview that never reaches the
    // sound engine was silent until a song had been played once
    const previewing = !!(p && p.previewUntil && performance.now() < p.previewUntil);
    // (a song playing in the headset doesn't come here: nothing is wrong. 4.69: it used to be taken for a broken
    // line, and every song after that went the long, less steady way round)
    if (!p || !p.native || p.headset || !(p.playing || previewing) || this.kind !== 'native') {
      this._dryFor = 0;
      return;
    }
    if ((ev.songFill || 0) > 1) {
      this._dryFor = 0;
      if (this._relayTry) (this._relayTry = false), p.relayMode && p.keepSongRelay();
      return;
    }
    const now = performance.now();
    if (!this._dryFor) this._dryFor = now;
    if (now - this._dryFor < 1500) return;
    this._dryFor = 0;
    if (!p.relayMode) {
      console.warn('rig: song not reaching the native engine directly; relaying through the page');
      this._relayTry = true;
      p.useSongRelay();
    } else if (!this._songWarned) {
      this._songWarned = true;
      this.notice = 'The song isn’t reaching the sound engine. Try Engine: In-app in this panel, and tell me this happened.';
      this.dispatchEvent(new Event('change'));
    }
  }

  _lost(message) {
    this.error = message;
    this.stop();
  }

  async restart() {
    if (!this.on) return;
    this.stop();
    await this.start();
  }

  async setDevice(id) {
    this.deviceId = id;
    this.save();
    await this.restart();
  }

  async setOutput(id) {
    this.outputId = id;
    this.save();
    await this.restart();
  }

  async setEngine({ engine, exclusive, buffer } = {}) {
    if (engine) this.engineChoice = engine;
    if (exclusive !== undefined) this.exclusive = !!exclusive;
    if (buffer !== undefined) this.buffer = buffer;
    this.save();
    await this.restart();
  }

  async setSink(id) {
    this.sinkId = id || '';
    if (this.kind === 'web' && this.backend) await this.backend.setSink(this.sinkId);
  }

  // ------------------------------------------------------- guitar or bass --
  /** What's plugged in: 'guitar', 'bass', or null (not known yet). */
  get instrument() {
    return this.instrumentPref;
  }

  /** 'auto' (works it out), 'guitar' or 'bass'. */
  setInstrumentPref(v) {
    this.instrumentPref = v === 'bass' ? 'bass' : 'guitar';
    this.save();
    this._instrumentChanged(false);
  }

  /** The tone that's playing: always the one you chose. */
  get playing() {
    return this.tone;
  }

  _syncShift() {
    // a guitar playing a bass part sounds an octave up; a bass on a guitar part, an octave down
    const inst = this.instrument;
    const part = this.songKind === 'bass' ? 'bass' : 'guitar';
    instrumentShift.st = !inst || inst === part ? 0 : inst === 'guitar' ? 12 : -12;
  }

  _instrumentChanged(sensed) {
    // 4.0.3: only scoring and the tuner follow the instrument; the tone stays as you chose it
    this._syncShift();
    this.dispatchEvent(new Event('change'));
    this.dispatchEvent(new CustomEvent('instrument', { detail: { instrument: this.instrument, sensed, result: null } }));
    return Promise.resolve(null);
  }

  /** Listens to the input about 20 times a second to tell a guitar from a bass. */
  _listen(on) {
    clearInterval(this._senseT);
    this._senseT = null;
    if (!on) return;
    if (!this._sb) this._sb = new Float32Array(8192); // the in-app engine's tap gives its whole window
    let n = 0;
    this._senseT = setInterval(() => {
      if (!this.on || !this.backend) return;
      const all = this.backend.samples(this._sb);
      if (!all) return;
      const buf = all.subarray(all.length - 4096);
      let e = 0;
      for (let i = buf.length - 1024; i < buf.length; i++) e += buf[i] * buf[i];
      const level = Math.sqrt(e / 1024);
      // your guitar's lowest string as you tune it, or as the open guitar song is tuned (a dropped guitar goes lower)
      if (n++ % 40 === 0) {
        const song = this.songKind !== 'bass' && Array.isArray(this.songTuning) ? this.songTuning.filter(Number.isFinite) : [];
        this.sense.lowest = 40 + Math.min(0, ...myTuning('guitar'), ...song);
      }
      const midi = reading(buf, this.sampleRate, level, this.sense.lowest);
      const was = this.instrument;
      if (this.sense.push(performance.now() / 1000, midi, level) && this.instrumentPref === 'auto' && this.instrument !== was) {
        this.save();
        this._instrumentChanged(true);
      }
    }, 50);
  }

  // ------------------------------------------------------------- tones --
  _currentTone() {
    if (this.mode === 'song' && this.songTone && this.songTone.gear && this.songTone.gear.length) return this.songTone;
    if (this.mode === 'live' && this.liveTone) return this.liveTone;
    return this.findTone(this.toneId) || TONES[1];
  }

  /** The real amp for a tone, unless it already failed to load. */
  captureFor(tone) {
    const cap = resolveCapture(tone);
    return cap && !this._badCaps.has(cap.path) ? cap : null;
  }

  /** What the sound engine needs for a tone: its gear in words, its real amp and its cabinet. */
  async _planFor(tone) {
    const spec = toSpec(tone);
    const cap = this.backend.nam ? this.captureFor(tone) : null;
    let autoCab = !tone.ir && cabinetFor(tone,cap);
    let irPath = cap?.fullRig ? null : tone.ir;
    // (one that couldn't be had, like a bass cabinet with no internet, isn't asked for again for a while)
    if(autoCab && (this._badCabs.get(autoCab)||0)>performance.now())autoCab=null;
    if(autoCab && this.backend.ir) {
      try{irPath=await prepareCab(autoCab);}catch(e){this._cabMissing(autoCab,e);autoCab=null;}
    }
    // your own cab file (IR) and the real amp are part of what makes a slot this tone
    let rest = irPath ? `\nir\t${irPath}` : '';
    if(autoCab)rest+=`\ncab:${autoCab}`;
    if (cap) rest += `\nnam\t${cap.path}\t${cap.gainRef.toFixed(3)}\t${cap.fullRig ? 1 : 0}`;
    return { spec, rest, key: spec + rest, shape: spec.replace(/^(k\t[^\t]*\t)[^\t]*/gm, '$1'), cap, autoCab, irPath };
  }

  /** The real cabinet can't be had right now: the amp's own modelled one plays, and the player is told, once. */
  _cabMissing(id, e) {
    console.warn('Cabinet fallback:', e && e.message);
    this._badCabs.set(id, performance.now() + 60000);
    if (this._cabTold) return;
    this._cabTold = true;
    this.notice = /^bass/.test(id)
      ? 'The recorded bass speaker for this tone isn’t on your PC yet, and it couldn’t be downloaded. A simpler one plays until you’re online.'
      : 'The recorded speaker for this tone couldn’t be opened. A simpler one plays instead.';
    this.dispatchEvent(new Event('change'));
  }

  /** The slot to put a new tone in: an empty one, or the one not played for longest; never one that's playing. */
  _freeSlot() {
    let best = -1;
    for (let i = 0; i < SLOTS; i++) {
      if (i === this.active || i === this._prev) continue;
      if (best < 0 || !this.slots[i] || (this.slots[best] && this.lastUse[i] < this.lastUse[best])) best = i;
      if (!this.slots[i]) break;
    }
    return best;
  }

  /**
   * 4.69: turns the knobs of the tone that's playing instead of building it again: no gap, the echoes and the reverb
   * ring on, a tremolo keeps its place, and a level knob makes it louder or quieter, as on the real thing.
   * The slot playing now, or -1 when more than knobs changed (another pedal, amp, speaker or real amp).
   */
  async _turn(tone, backend) {
    const from = this.active;
    const now = this._plans[from];
    if (from < 0 || !now || !backend.turn || this.mode !== 'live' || (tone.id || tone.name || '') !== this._playWho) return -1;
    const plan = await this._planFor(tone);
    if (this.backend !== backend || plan.rest !== now.rest || plan.shape !== now.shape) return -1;
    if (plan.spec === now.spec) return from;
    const slot = this._freeSlot();
    if (slot < 0) return -1;
    this.slots[slot] = null;
    this._plans[slot] = null;
    const ok = await backend.turn(slot, plan.spec);
    if (this.backend !== backend || !ok) return -1;
    // a turned tone is as loud as its knobs make it, so it's never picked again as that tone (which is levelled
    // like every other tone): its slot is the first to be used again
    if (String(this.slots[from]).startsWith('turned:')) this.slots[from] = null;
    this.slots[slot] = `turned:${++this._turns}`;
    this._plans[slot] = plan;
    for (const set of [this._irSlots, this._namSlots]) set.has(from) ? set.add(slot) : set.delete(slot);
    this._prev = from;
    this.active = slot;
    this._played.add(slot);
    this.lastUse[slot] = ++this.useSeq;
    this._prevGone();
    return slot;
  }

  /** The tone before this one has faded out: its slot is free. */
  _prevGone() {
    clearTimeout(this._prevT);
    this._prevT = setTimeout(() => (this._prev = -1), 120);
  }

  /** Builds a tone into a free slot (or finds it already built). */
  async _slotFor(tone) {
    const plan = await this._planFor(tone);
    const { spec, cap, autoCab, irPath } = plan;
    let key = plan.key;
    let slot = this.slots.indexOf(key);
    if (slot >= 0) {
      this.lastUse[slot] = ++this.useSeq;
      return slot;
    }
    const best = this._freeSlot();
    if (best < 0) return -1;
    this.slots[best] = null;
    this._plans[best] = null;
    if (this.backend.nam && (cap || this._namSlots.has(best))) {
      const r = await this.backend.nam(best, cap);
      if (cap && !r.ok) {
        // plays the modelled amp instead; say why once
        this._badCaps.set(cap.path, r.error);
        this._namSlots.delete(best);
        this.dispatchEvent(new CustomEvent('capture-error', { detail: { cap, error: r.error } }));
      } else if (cap) this._namSlots.add(best);
      else this._namSlots.delete(best);
    }
    if(this.backend.irData){
      const data=autoCab ? await cabSamples(autoCab,this.backend.rate).catch(e=>{this._cabMissing(autoCab,e);return null;}) : null;
      if(autoCab&&!data)plan.rest=plan.rest.replace(`\ncab:${autoCab}`,''),key=spec+plan.rest;
      this.backend.irData(best,data);
    }
    if (this.backend.ir && (irPath || this._irSlots.has(best))) {
      this.backend.ir(best, irPath || '');
      if (irPath) this._irSlots.add(best);
      else this._irSlots.delete(best);
    }
    const ok = await this.backend.build(best, spec);
    if (!ok) return -1;
    this.slots[best] = key;
    this._plans[best] = plan;
    this._played.delete(best); // just built: fresh
    this.lastUse[best] = ++this.useSeq;
    return best;
  }

  /**
   * Plays a tone. Resolves once the engine has actually switched (or failed), with
   * { ok, tone (what's sounding now), error }. Only then may the screen say it changed.
   */
  _useTone(tone) {
    // Serialise builds; switching tones is a short crossfade inside the engine.
    // While one is building, only the newest request waits (turning a knob
    // asks many times a second; the in-between ones don't matter).
    this._want = tone;
    if (this._queued) return this._run;
    this._queued = true;
    const run = this._busy.then(async () => {
      this._queued = false;
      const want = this._want;
      tone = want;
      if (!tone) return { ok: false, tone: null, error: 'No tone to play.' };
      // 4.35: a Loop switcher: only the playing loop (and the shared gear) reaches the engine
      const play = loopView(tone, this._sideOf(tone));
      if (!this.on || !this.backend) return { ok: false, tone, error: 'Your guitar isn’t connected.' };
      const backend = this.backend;
      // 4.20: a new or changed tone starts with every footswitch let go; its live switches (Haunt) follow it
      // (4.26: a footswitch clicked on stays on while the same tone is edited; a different tone starts clear)
      // (4.72: and so does a lever, where it was put)
      const same = (tone.id || tone.name || '') === this._labWho;
      if (this.lab.labLever && !(same && (play.gear || []).some((g) => g && !g.bypass && g.key === 'Pedal_Boing'))) this.live('labLever', 0);
      if (this.lab.labHold) {
        let present = 0;
        if (same) for (const g of play.gear || []) if (g && !g.bypass && LAB_BITS[g.key]) present |= 1 << LAB_BITS[g.key];
        this.live('labHold', this.lab.labHold & present);
      }
      this.live('labLatch', labLatch(play));
      this._labFollow(play);
      // 4.36: a Mouthpiece in the tone listens to the singer's microphone (talkbox.js, loaded when first needed)
      if (this._talk || (play.gear || []).some((g) => g && g.key === 'Pedal_Mouthpiece')) (this._talk ||= import('./talkbox.js').then((m) => m.talkbox.bind(this))).then((t) => t.follow());
      const turned = await this._turn(play, backend).catch(() => -1);
      const slot = turned >= 0 ? turned : this.backend === backend ? await this._slotFor(play) : -1;
      if (this.backend !== backend) return { ok: false, tone, error: 'The sound engine restarted. Try again.' };
      if (slot < 0) return { ok: false, tone, error: `${tone.name || 'That tone'} couldn’t be built.` };
      const cap = backend.nam ? this.captureFor(play) : null;
      if ((cap && cap.path) !== (this.capture && this.capture.path)) {
        this.capture = cap;
        this.dispatchEvent(new Event('capture'));
        this.dispatchEvent(new Event('change'));
      }
      if (slot !== this.active) {
        // 4.21: a tone played before starts fresh when you come back to it: no old echoes, reverb
        // tail, loop or frozen note from last time (tones built ahead and never played need nothing)
        if (this._played.has(slot) && slot !== this._prev && backend.refresh) {
          const ok = await backend.refresh(slot).catch(() => false);
          if (this.backend !== backend) return { ok: false, tone, error: 'The sound engine restarted. Try again.' };
          if (ok) this._played.delete(slot);
        }
        this._prev = this.active;
        backend.select(slot);
        this.active = slot;
        this._played.add(slot);
        this._prevGone();
      }
      this._playWho = play.id || play.name || '';
      this.sounding = tone;
      return { ok: true, tone, standIn: false, want: want && want.kind === 'bass' ? 'bass' : 'guitar', instrument: this.instrument };
    }).catch((e) => {
      console.warn('rig tone:', e);
      return { ok: false, tone: null, error: (e && e.message) || 'The tone didn’t load.' };
    });
    this._busy = this._run = run;
    run.then((r) => {
      if (r && !r.ok && this.on) this.dispatchEvent(new CustomEvent('tone-error', { detail: r }));
      // (once the hand is off the knob: the other loop is a whole tone to build)
      clearTimeout(this._loopT);
      if (r && r.ok && r.tone && hasLoopSwitch(r.tone)) this._loopT = setTimeout(() => this._prebuildLoop(r.tone), String(this.slots[this.active]).startsWith('turned:') ? 400 : 0);
    });
    return run;
  }

  // ---- 4.35: the Loop switcher (loopswitch.js). Which loop plays is live: never saved in the tone.

  _sideOf(tone) {
    if (!this._sides) this._sides = loadSides();
    return this._sides[toneWho(tone)] === 'B' && hasLoopSwitch(tone) ? 'B' : 'A';
  }

  /** The tone being played (or edited) has a Loop switcher that is on. */
  hasLoopSwitch() {
    return hasLoopSwitch(this._currentTone());
  }

  /** 'A' or 'B': the loop playing now (always 'A' when there is no switcher). */
  loopSide() {
    return this._sideOf(this._currentTone());
  }

  /** Jump to loop 'A' or 'B'. Resolves like a tone change; null when there is no switcher. */
  setLoop(side) {
    const tone = this._currentTone();
    if (!hasLoopSwitch(tone)) return Promise.resolve(null);
    side = side === 'B' ? 'B' : 'A';
    if (this._sideOf(tone) === side) return Promise.resolve({ ok: true, tone, side });
    this._sides[toneWho(tone)] = side;
    saveSides(this._sides);
    this.dispatchEvent(new CustomEvent('loop', { detail: { side } }));
    if (!this.on || !this.backend) return Promise.resolve({ ok: false, tone, side });
    return this._useTone(tone).then((r) => ({ ...r, side }));
  }

  toggleLoop() {
    return this.setLoop(this.loopSide() === 'A' ? 'B' : 'A');
  }

  /** Builds the loop that isn't playing, so the first stomp is instant (one extra slot at most). */
  _prebuildLoop(tone) {
    const other = this._sideOf(tone) === 'A' ? 'B' : 'A';
    const want = this._want;
    this._busy = this._busy.then(async () => {
      // a newer tone (a knob turning, another song tone) is waiting: don't spend a slot on this one
      if (!this.on || !this.backend || this._queued || this._want !== want) return;
      await this._slotFor(loopView(tone, other));
    }).catch(() => {});
  }

  /** Builds a song's tones ahead of time so tone changes are instant. */
  prepareTones(tones) {
    if (!tones || !this.on) return;
    const list = tones.filter((t) => t && t.gear && t.gear.length).slice(0, SLOTS - 2);
    this._busy = this._busy.then(async () => {
      for (const t of list) if (this.on && this.backend) await this._slotFor(t);
    }).catch(() => {});
  }

  /** Follow the song: its own Rocksmith rig. */
  setSongTone(mapped) {
    if (!mapped) return;
    if (this.mode !== 'song' && this.mode !== 'live') this.perTone[this.toneId] = { ...this.knobs };
    this.mode = 'song';
    this.songTone = { ...mapped, gainPos: mapped.gear ? ampGain(mapped) : mapped.knobs && mapped.knobs.gain };
    this.toneId = mapped.preset;
    // The song's own settings, untouched: knobs at their middle (= as the song has them).
    this.knobs = { ...DEFAULT_KNOBS, input: this.knobs.input, volume: this.knobs.volume };
    this._sendAllParams();
    const done = mapped.gear && mapped.gear.length ? this._useTone(this.songTone) : this._useTone(this.findTone(mapped.preset) || TONES[1]);
    this.dispatchEvent(new Event('change'));
    return done;
  }

  setTone(id) {
    this.autoSong=false;
    // Each tone remembers its own knob settings.
    if (this.mode !== 'song' && this.mode !== 'live') this.perTone[this.toneId] = { ...this.knobs };
    this.mode = 'preset';
    this.songTone = null;
    this.liveTone = null;
    this.toneId = id;
    this.knobs = { ...DEFAULT_KNOBS, ...(this.perTone[id] || {}), input: this.knobs.input, volume: this.knobs.volume };
    this.save();
    this._sendAllParams();
    const done = this._useTone(this.tone);
    this.dispatchEvent(new Event('change'));
    return done;
  }

  setKnob(name, v) {
    this.knobs[name] = Math.max(0, Math.min(1, Number(v)));
    this._param(name);
    if (this.mode === 'preset' || name === 'input' || name === 'volume') this._saveSoon();
  }

  _param(name) {
    if (!this.backend || !(name in P)) return;
    let v = this.knobs[name];
    if (name === 'volume' && this.muted) v = 0;
    if (name === 'gain') v = this.knobs.gain === undefined || this.knobs.gain === null ? -1 : this.knobs.gain;
    this.backend.param(P[name], v);
  }

  /** 4.20: The Lab's live controls (footswitches, Boing's lever, Haunt's Slow/Fast, the song's
   * tempo). They never rebuild the tone, so pressing one is instant. */
  live(name, v) {
    if (!(name in this.lab)) return;
    this.lab[name] = Number(v) || 0;
    if (this.backend) this.backend.param(P[name], this.lab[name]);
    if (name === 'labHold' || name === 'labLever') this.dispatchEvent(new Event('lab'));
  }

  /** 4.20: one of the thirty that followed: its footswitches and buttons (bits), sent at once. */
  labWord(n, bits) {
    bits = Number(bits) | 0;
    if ((this.labWords[n] | 0) === bits) return;
    if (bits) this.labWords[n] = bits;
    else delete this.labWords[n];
    if (this.backend) this.backend.param(LAB_WORD0 + n, bits);
    this.dispatchEvent(new Event('lab'));
  }

  /** 4.20: its live value (a lever, 0 to 1, or a control that changes while you play). */
  labVal(n, v) {
    v = Number(v) || 0;
    if ((this.labLevers[n] || 0) === v) return;
    if (v) this.labLevers[n] = v;
    else delete this.labLevers[n];
    if (this.backend) this.backend.param(LAB_VAL0 + n, v);
    this.dispatchEvent(new Event('lab'));
  }

  /** 4.20: a new or changed tone: pedals no longer in it let go of everything; buttons that stay lit
   * (Speak, Repeat, Dance) stay lit while the pedal stays in the same tone, and a lever stays where it
   * was put. Live controls saved in the tone (Blue Prince's Room) follow it. */
  _labFollow(tone) {
    // a different tone (picked from a list, a famous tone, the song's next tone) starts with every
    // button out; the same tone being edited keeps its lit buttons
    const who = tone && (tone.id || tone.name || '');
    const same = who === this._labWho;
    if (!same) {
      this._labWho = who;
      for (const n of Object.keys(this.labWords).map(Number)) this.labWord(n, 0);
    }
    const have = new Map();
    for (const g of (tone && tone.gear) || []) if (g && !g.bypass && g.key in LAB_KINDS) have.set(LAB_KINDS[g.key], g.key);
    const latched = (key) => {
      let m = 0;
      (gearInfo(key)?.m || []).forEach(([, type, bit]) => (type === 'latch' || type === 'hold') && (m |= 1 << bit));
      return m;
    };
    for (const n of Object.keys(this.labWords).map(Number)) this.labWord(n, have.has(n) ? this.labWords[n] & latched(have.get(n)) : 0);
    const vals = labVals(tone);
    for (const n of new Set([...Object.keys(this.labLevers), ...Object.keys(vals)].map(Number))) this.labVal(n, vals[n] ?? (same && this._isLever(have.get(n)) ? this.labLevers[n] || 0 : 0));
  }

  _isLever(key) {
    return !!key && (gearInfo(key)?.m || []).some(([, type]) => type === 'lever');
  }

  /** 4.20: lets go of every button of the thirty that only acts while pressed (focus lost). What's
   * clicked on and where a lever was put stay. */
  labLetGo() {
    for (const [n, bits] of Object.entries(this.labWords)) {
      const key = Object.keys(LAB_KINDS).find((k) => LAB_KINDS[k] === Number(n));
      let keep = 0;
      (gearInfo(key)?.m || []).forEach(([, type, bit]) => (type === 'latch' || type === 'hold') && (keep |= 1 << bit));
      this.labWord(Number(n), bits & keep);
    }
  }

  /** 4.20: the song's tempo from its beats (the median gap), for Invader's Sync; 0 = not known. */
  setTempoFromBeats(beats) {
    const t = (beats || []).map((b) => b.t).filter(Number.isFinite);
    const gaps = t.slice(1).map((v, i) => v - t[i]).filter((d) => d > 0.15 && d < 2).sort((a, b) => a - b);
    this.live('tempo', gaps.length >= 4 ? Math.round(600 / gaps[gaps.length >> 1]) / 10 : 0);
  }

  _sendAllParams() {
    for (const k of ['input', 'volume', 'gain', 'bass', 'mid', 'treble', 'fx']) this._param(k);
    if (this.backend) for (const k of ['labLatch', 'tempo']) this.backend.param(P[k], this.lab[k]);
    if (this.backend) {
      for (const [n, b] of Object.entries(this.labWords)) this.backend.param(LAB_WORD0 + Number(n), b);
      for (const [n, v] of Object.entries(this.labLevers)) this.backend.param(LAB_VAL0 + Number(n), v);
    }
    this._sendDrop();
  }

  /** Semitones the Drop is lowering your guitar by right now (0 = off). */
  dropAmount() {
    if (!this.drop.on) return 0;
    return this.drop.match ? this.dropSong : this.drop.st;
  }

  /** 4.3: what the Drop is doing right now, in words: { state, line, short, warn } (tuning.js). */
  dropStatus() {
    const kind = this.songKind === 'bass' ? 'bass' : 'guitar';
    const song = this.songTuning && this.songTuning.length ? { tuning: this.songTuning, cents: this.songCents || 0 } : null;
    return dropStatus(this.drop, this.dropAmount(), song, kind);
  }

  /** Change the Drop: { on, st (1–12, 12 = octave), match (follow the song's tuning) }. */
  setDrop(patch) {
    Object.assign(this.drop, patch || {});
    this.drop.st = Math.max(1, Math.min(12, Math.round(this.drop.st)));
    try {
      localStorage.setItem('stagehand.drop', JSON.stringify({ ...this.drop, room: this.room }));
    } catch (_) {}
    this._sendDrop();
  }

  /** The open song's tuning, so "match the song" knows how far to drop. */
  setSongTuning(offsets, kind = 'guitar', cents = this.songCents || 0) {
    // 3.7: relative to what YOUR instrument is tuned to (tuning.js), not always E Standard:
    // a song that's the same tuning, just lower (E♭/D/C♯ Standard from E, Drop C from Drop D…)
    // can be played with the Drop
    this.songTuning = offsets || [];
    this.songKind = kind;
    this.songCents = Number(cents) || 0; // the song's reference pitch off A440 (A425 ≈ −60)
    this._syncShift();
    const p = tuningPlan(this.songTuning, kind, undefined, this.songCents);
    this.dropSong = Math.min(12, p.drop || 0);
    if (this.drop.on && this.drop.match) this._sendDrop();
    else this.dispatchEvent(new Event('drop'));
  }

  /** How much room sound goes around the cabinet (0 dry – 1 roomy). */
  setRoom(v) {
    this.room = Math.max(0, Math.min(1, Number(v) || 0));
    this.setDrop({});
  }

  /** The noise gate: 'auto' (follows your guitar's own hum and hiss), 'strong' or 'off'. */
  setGate(mode) {
    if (!Object.hasOwn(GATE_MODES, mode)) return;
    this.gate = mode;
    try {
      localStorage.setItem('stagehand.gate', JSON.stringify(mode));
    } catch (_) {}
    this._sendDrop();
    this.dispatchEvent(new Event('gate'));
  }

  _sendDrop() {
    if (this.backend) {
      this.backend.param(P.drop, this.dropAmount());
      this.backend.param(P.room, this.room);
      this.backend.param(P.gate, GATE_MODES[this.gate] ?? 0);
    }
    this.dispatchEvent(new Event('drop'));
  }

  apply() {
    this._sendAllParams();
  }

  _saveSoon() {
    clearTimeout(this._st);
    this._st = setTimeout(() => this.save(), 400);
  }

  /** Strum hard for a few seconds: sets Input so your loudest playing sits where the amps expect it. */
  async calibrate(seconds = 4, onTick) {
    if (!this.on || this.calibrating) return null;
    this.calibrating = true;
    this.dispatchEvent(new Event('change'));
    let peak = 0;
    const t0 = performance.now();
    const buf = new Float32Array(8192);
    try {
      while (performance.now() - t0 < seconds * 1000) {
        await wait(50);
        const l = this.levels();
        // raw input peak, before the Input knob: the meter, and the input itself
        // (the meter is read 20 times a second and can miss the very top of a hard strum)
        peak = Math.max(peak, l.inPeak || 0);
        const raw = this.backend && this.backend.samples(buf);
        if (raw) for (let i = 0; i < raw.length; i++) if (Math.abs(raw[i]) > peak) peak = Math.abs(raw[i]);
        if (onTick) onTick((performance.now() - t0) / (seconds * 1000), peak);
      }
    } finally {
      this.calibrating = false;
    }
    if (peak < 0.003) {
      this.dispatchEvent(new Event('change'));
      return null;
    }
    // aim the hardest strum at about -6 dBFS after the Input knob
    const wantDb = -6;
    const db = 20 * Math.log10(peak);
    const knob = Math.max(0, Math.min(1, 0.5 + (wantDb - db) / 24));
    this.setKnob('input', knob);
    this.save();
    this.dispatchEvent(new Event('change'));
    return { peakDb: db, input: knob };
  }

  // ------------------------------------------------------------ readings --
  levels() {
    if (!this.on || !this.backend) return { input: 0, output: 0, clip: false, inPeak: 0 };
    return this.backend.levels();
  }

  /** Newest input samples, for note detection. */
  samples(buf) {
    if (!this.on || !this.backend) return null;
    return this.backend.samples(buf);
  }

  get sampleRate() {
    return (this.backend && this.backend.rate) || 48000;
  }

  /** 4.18: a TV or Bluetooth output plays the guitar late whatever we do; say so. */
  get outputWarning() {
    return this.on && this.info ? lateWarning(this.info.outName) : '';
  }

  get latencyMs() {
    return this.backend ? this.backend.latency : null;
  }

  get info() {
    return this.backend ? this.backend.info : null;
  }

  /** Detected pitch: { hz, note, octave, midi, cents } or null. Accurate to a fraction of a cent. */
  pitch() {
    if (!this.on || !this.backend) return null;
    if (!this._tb) this._tb = new Float32Array(8192);
    this.backend.samples(this._tb);
    const p = detectPitch(this._tb, this.sampleRate);
    const hz = this.smoother.push(p && p.clarity > 0.6 ? p.hz : null);
    if (!hz) return null;
    const midiF = 69 + 12 * Math.log2(hz / 440);
    const midi = Math.round(midiF);
    return { hz, midi, note: NOTE[((midi % 12) + 12) % 12], octave: Math.floor(midi / 12) - 1, cents: (midiF - midi) * 100, clarity: p.clarity };
  }
}

/** MIDI note of each open string for an arrangement's tuning. */
export function openStrings(tab) {
  const bass = tab && tab.type === 'bass';
  const base = bass ? [28, 33, 38, 43] : [40, 45, 50, 55, 59, 64];
  const tun = (tab && tab.tuning) || [];
  const capo = (tab && tab.capo) || 0;
  return base.map((m, i) => m + (Number(tun[i]) || 0) + capo);
}

export function noteName(midi) {
  return NOTE[((midi % 12) + 12) % 12];
}

export const rig = new Rig();
bindLoopRig(rig);
if (typeof window !== 'undefined') window.__rig = rig;
