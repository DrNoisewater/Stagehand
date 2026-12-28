/**
 * Renderer-side audio engine: one AudioWorklet streams every track from
 * memory on a shared frame counter; each track gets its own gain and meter.
 *
 * Track 0 is the original mix; tracks 1.. are stems.
 */
export const STEM_ORDER = ['guitar', 'bass', 'drums', 'vocals', 'piano', 'other'];
const MAX_TRACKS = 8;

export function parseWav(buffer) {
  const dv = new DataView(buffer);
  const tag = (o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a WAV file');
  let p = 12;
  let fmt = null;
  while (p + 8 <= buffer.byteLength) {
    const id = tag(p);
    const size = dv.getUint32(p + 4, true);
    if (id === 'fmt ') {
      fmt = { format: dv.getUint16(p + 8, true), channels: dv.getUint16(p + 10, true), sampleRate: dv.getUint32(p + 12, true), bits: dv.getUint16(p + 22, true) };
    } else if (id === 'data') {
      if (!fmt) throw new Error('Bad WAV');
      if (fmt.bits !== 16) throw new Error('Only 16-bit WAV is supported');
      const dataSize = Math.min(size, buffer.byteLength - (p + 8));
      return { ...fmt, dataOffset: p + 8, frames: Math.floor(dataSize / (2 * fmt.channels)) };
    }
    p += 8 + size + (size & 1);
  }
  throw new Error('WAV has no data');
}

let peaksWorker = null;
let peaksSeq = 0;
const peaksWaiting = new Map();
function computePeaks(buffer, wav) {
  if (!peaksWorker) {
    // (also turns decoded floats into the player's 16-bit WAV layout, off the page)
    peaksWorker = new Worker(new URL('../workers/peaks-worker.js', import.meta.url));
    peaksWorker.onmessage = (e) => {
      const w = peaksWaiting.get(e.data.id);
      if (w) {
        peaksWaiting.delete(e.data.id);
        if (e.data.error) w.reject(new Error(e.data.error));
        else w.resolve(e.data);
      }
    };
    // the worker itself failed (out of memory…): every song waiting on it gets an answer
    peaksWorker.onerror = (e) => {
      e.preventDefault?.();
      const err = new Error(`Couldn’t read the audio${e.message ? ` (${e.message})` : ''}.`);
      for (const w of peaksWaiting.values()) w.reject(err);
      peaksWaiting.clear();
      peaksWorker.terminate();
      peaksWorker = null;
    };
  }
  const id = ++peaksSeq;
  return new Promise((resolve, reject) => {
    peaksWaiting.set(id, { resolve, reject });
    if (wav.L) peaksWorker.postMessage({ id, L: wav.L, R: wav.R, rate: wav.rate }, [wav.L.buffer, wav.R.buffer]);
    else peaksWorker.postMessage({ id, buffer, dataOffset: wav.dataOffset, frames: wav.frames, channels: wav.channels }, [buffer]);
  });
}

export async function loadTrackData(url, signal, { rate, frames } = {}) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Could not load audio (${res.status})`);
  let buffer = await res.arrayBuffer();
  let out;
  let wav;
  if (!/\.wav(\?|$)/i.test(url)) {
    // compressed stems (FLAC / Opus): the browser decodes on its own thread; the
    // worker packs the floats into a WAV and measures it (3.7: was on the page,
    // which made the highway stutter while stems loaded)
    const { decodeTo } = await import('./codec.js');
    const d = await decodeTo(buffer, rate || 48000, frames || 0);
    buffer = null;
    out = await computePeaks(null, { L: d.L, R: d.R, rate: rate || 48000 });
    wav = parseWav(out.buffer);
  } else {
    wav = parseWav(buffer);
    out = await computePeaks(buffer, wav);
    if (out.frames && out.frames < wav.frames) wav.frames = out.frames; // cut-short file: play what's there
  }
  return {
    buffer: out.buffer,
    wav,
    peaks: { levels: out.levels, sampleRate: wav.sampleRate, frames: wav.frames, peak: out.peak, rms: out.rms },
  };
}

export class AudioEngine extends EventTarget {
  constructor() {
    super();
    this.ctx = null;
    this.node = null;
    this.sampleRate = 0;
    this.frames = 0;
    this.playing = false;
    this.reports = [];
    this.pausedFrame = 0;
    this.loop = null;
    this.mode = 'mix';
    this.master = 0.85;
    this.tracks = []; // index -> {name, loaded, volume, muted, solo, gain, analyser}
    this._levelBuf = new Float32Array(1024);
    this._specBuf = null;
    this.sinkId = '';
    this._ignoreBefore = 0;
    this._go = 0; // which start, stop or jump the player's reports belong to
    this._aliveAt = 0; // when the player last said where it is (_check)
    this._quiet = 0; // how many looks in a row it had nothing to say
    this.speed = 1;
    // Native output: the final mix goes to the native sound engine instead of
    // a Windows device, and everything we hear is that much later.
    this.native = null; // { portFactory: () => Promise<MessagePort>, onRate: (rate) => void }
    this._nativeLag = 0;
    this.alone = true; // the native engine has its speakers to itself: nothing else can use them (nativeUp)
    this.nativeName = '';
    // 4.58: the song in the Quest headset's speakers instead: { onSong(samples, time), delay (s) }, or null
    this.headset = null;
    this.lag = 0; // 4.63.1: seconds the speakers themselves are late, that nothing tells us (songsync.js)
    this.tap = null;
    this.relayPort = null;
    this.relayMode = (() => {
      try {
        // Before 4.68.2 this was also remembered when the song had only gone to the headset. The way through the
        // page is less steady, so an old '1' that was never seen to help is forgotten.
        if (localStorage.getItem('stagehand.songRelay') === '1' && localStorage.getItem('stagehand.songRelayWorks') !== '1') localStorage.removeItem('stagehand.songRelay');
        return localStorage.getItem('stagehand.songRelay') === '1';
      } catch (_) {
        return false;
      }
    })();
  }

  /** Send the mix to the native sound engine (or back to the normal output with null). */
  async routeToNative(route, latencySec = 0) {
    this.native = route || null;
    this.alone = true; // (until it says otherwise)
    this.nativeName = '';
    this.extraLatency = route ? Math.max(0, latencySec || 0) : 0;
    await this._applyRoute();
    this.dispatchEvent(new Event('route'));
  }

  /** The native engine is running: on which speakers, and does it have them to itself? */
  nativeUp(name, alone) {
    this.nativeName = name || '';
    this.alone = !!alone;
    this.dispatchEvent(new Event('sink'));
  }

  /** How much later than usual everything is heard: on its way through the native engine, or to the headset; and late speakers. */
  get extraLatency() {
    return (this.headset ? this.headset.delay : this._nativeLag) + this.lag;
  }
  set extraLatency(sec) {
    this._nativeLag = sec;
  }

  /** 4.58: the song to the headset's speakers (and off this computer's), or back with null. */
  async routeToHeadset(to) {
    const was = !!this.headset;
    this.headset = to || null;
    if (was !== !!to) await this._applyRoute();
    this.dispatchEvent(new Event('route'));
  }
  /** When a piece of the song made at `time` (the player's clock) is due at the speakers: ms on performance.now()'s clock (theirs may be later still: lag). */
  heardAt(time) {
    const ts = this.ctx.getOutputTimestamp ? this.ctx.getOutputTimestamp() : null;
    const now = performance.now();
    const at = ts && ts.contextTime > 0 && ts.performanceTime > 0 ? ts.performanceTime + (time - ts.contextTime) * 1000 : now + (time - this.ctx.currentTime) * 1000;
    return at + (this.extraLatency - this.lag) * 1000;
  }

  /** One change at a time: a headset put on and taken off quickly must not leave the song playing to nobody. */
  _applyRoute() {
    const run = (this._routing || Promise.resolve()).then(() => this._route());
    this._routing = run.catch(() => {});
    return run;
  }
  async _route() {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.native || this.headset) {
      if (!this.tap) {
        this.tap = new AudioWorkletNode(ctx, 'stagehand-song-tap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
        this.masterAnalyser.connect(this.tap);
        this.tap.connect(ctx.destination);
        this.tap.port.onmessage = (e) => {
          const m = e.data;
          if (m && m.type === 'song' && this.headset) this.headset.onSong(m.d, m.t);
          else if (m && m.type === 'song' && this.relayPort) this.relayPort.postMessage({ t: 'song', d: m.d });
        };
      }
      if (ctx.setSinkId) await ctx.setSinkId({ type: 'none' }).catch(() => {});
      if (this.headset) {
        // the native engine keeps your guitar; the song goes only to the headset
        if (this.relayPort) this.relayPort.close();
        this.relayPort = null;
        this.tap.port.postMessage({ type: 'port', port: null });
        this.tap.port.postMessage({ type: 'relay', on: true });
        return;
      }
      const route = this.native;
      if (!route) return; // (changed back meanwhile: the next change in line sees to it)
      const port = await route.portFactory().catch(() => null);
      if (this.native !== route || this.headset || this.ctx !== ctx) {
        if (port) port.close();
        return;
      }
      if (this.relayPort) this.relayPort.close();
      this.relayPort = null;
      if (port) {
        if (this.relayMode) {
          // through the page: we keep the port, the worklet hands us the audio
          this.relayPort = port;
          this.tap.port.postMessage({ type: 'relay', on: true });
        } else {
          this.tap.port.postMessage({ type: 'relay', on: false });
          this.tap.port.postMessage({ type: 'port', port }, [port]);
        }
      }
      if (route.onRate) route.onRate(ctx.sampleRate);
    } else {
      if (this.tap) {
        this.tap.port.postMessage({ type: 'port', port: null });
        this.tap.port.postMessage({ type: 'relay', on: false });
        try {
          this.masterAnalyser.disconnect(this.tap);
          this.tap.disconnect();
        } catch (_) {}
        this.tap = null;
      }
      if (this.relayPort) this.relayPort.close();
      this.relayPort = null;
      // (the speakers you picked aren't there: the ones Windows uses, never silence)
      if (ctx.setSinkId) await ctx.setSinkId(this.sinkId || '').catch(() => ctx.setSinkId('').catch(() => {}));
    }
  }

  /** The song isn't reaching the native engine directly: send it through the page instead. */
  async useSongRelay() {
    if (this.relayMode || !this.native) return;
    this.relayMode = true; // (remembered once it's seen to help: keepSongRelay)
    if (this.tap) this.tap.port.postMessage({ type: 'port', port: null });
    await this._applyRoute();
  }

  /** The song arrives by way of the page and didn't without it: start this way next time. */
  keepSongRelay() {
    try {
      localStorage.setItem('stagehand.songRelay', '1');
      localStorage.setItem('stagehand.songRelayWorks', '1');
    } catch (_) {}
  }

  /** Practice speed (0.25–1.5: slower or faster). Pitch stays the same. */
  setSpeed(speed) {
    const sp = Math.round(Math.max(0.25, Math.min(1.5, Number(speed) || 1)) * 100) / 100;
    if (sp === this.speed) return;
    this.speed = sp;
    // The player changes speed in place, mid-grain, without a gap. What's already
    // on its way to the speakers was made at the old speed, and its position
    // reports say so, so the clock stays right through the change.
    if (this.node) this.node.port.postMessage({ type: 'speed', speed: sp });
    this.dispatchEvent(new Event('speed'));
  }

  /** One at a time: two songs picked quickly must not build two players at once. */
  ensureContext(sampleRate) {
    const run = (this._ctxQueue || Promise.resolve()).then(() => this._ensureContext(sampleRate));
    this._ctxQueue = run.catch(() => {});
    return run;
  }

  async _ensureContext(sampleRate) {
    if (this.ctx && this.ctx.sampleRate === sampleRate) return;
    if (this.ctx) {
      try {
        await this.ctx.close();
      } catch (_) {}
    }
    this.ctx = new AudioContext({ sampleRate, latencyHint: 'playback' });
    // the speakers failed, or Windows put the player to sleep: look at once, not at the next round
    if (this.ctx.addEventListener) for (const ev of ['statechange', 'error']) this.ctx.addEventListener(ev, () => this.playing && this._check());
    this.sampleRate = sampleRate;
    await this.ctx.audioWorklet.addModule(new URL('../worklets/player-worklet.js', import.meta.url));
    await this.ctx.audioWorklet.addModule(new URL('../worklets/song-tap-worklet.js', import.meta.url));
    this.tap = null;
    this.node = new AudioWorkletNode(this.ctx, 'stagehand-player', {
      numberOfInputs: 0,
      numberOfOutputs: MAX_TRACKS,
      outputChannelCount: new Array(MAX_TRACKS).fill(2),
    });
    this.node.port.onmessage = (e) => this._onMessage(e.data);
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this._masterCurve(this.master);
    this.masterAnalyser = this.ctx.createAnalyser();
    this.masterAnalyser.fftSize = 4096;
    this.masterAnalyser.smoothingTimeConstant = 0.72;
    this.masterGain.connect(this.masterAnalyser);
    this.masterAnalyser.connect(this.ctx.destination);
    this._specBuf = new Uint8Array(this.masterAnalyser.frequencyBinCount);
    const prev = this.tracks;
    this.tracks = [];
    for (let i = 0; i < MAX_TRACKS; i++) {
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 1024;
      this.node.connect(gain, i, 0);
      gain.connect(this.masterGain);
      gain.connect(analyser);
      const old = prev[i] || {};
      this.tracks.push({ name: old.name || null, loaded: false, volume: old.volume ?? 0.8, muted: !!old.muted, solo: !!old.solo, gain, analyser, level: 0 });
    }
    if (this.native || this.headset) await this._applyRoute();
    else if (this.sinkId && this.ctx.setSinkId) this.ctx.setSinkId(this.sinkId).catch(() => {});
    this._applyGains(true);
    this.extra = null;
    this.dispatchEvent(new Event('context'));
  }

  /**
   * A bus for sounds that aren't the song (drums, loops, tone demos). It goes
   * wherever the song goes (the native engine or the output), after the Song
   * level so it keeps its own volume.
   */
  async extraOut() {
    // 4.29.1: a player being rebuilt for a new song finishes first, so nothing joins the one about to close
    if (this._ctxQueue) await this._ctxQueue;
    if (!this.ctx) await this.ensureContext(48000);
    if (!this.extra) {
      this.extra = this.ctx.createGain();
      this.extra.connect(this.masterAnalyser);
    }
    // 4.30.1: a sound output that never wakes (a device just unplugged) must not hold a preview forever
    if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 2000))]);
    return { ctx: this.ctx, node: this.extra };
  }

  /** 4.18.1: speakers you picked, pulled out and plugged back in: send the song to them again. */
  _hookPlug() {
    if (this._plugHooked || typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.addEventListener) return;
    this._plugHooked = true;
    navigator.mediaDevices.addEventListener('devicechange', () => {
      clearTimeout(this._plugT);
      this._plugT = setTimeout(() => {
        const c = this.ctx;
        if (this.sinkId && !this.native && !this.headset && c && c.setSinkId) c.setSinkId('').then(() => this.sinkId && c.setSinkId(this.sinkId)).catch(() => {});
      }, 1200);
    });
  }

  async setSink(id) {
    this._hookPlug();
    this.sinkId = id || '';
    this.dispatchEvent(new Event('sink'));
    if (this.native || this.headset) return; // the native engine (or the headset) owns the output for now
    if (this.ctx && this.ctx.setSinkId) await this.ctx.setSinkId(this.sinkId);
  }

  _onMessage(m) {
    if (m.type === 'pos') {
      if (m.go !== undefined && m.go !== this._go) return; // from before the last start, stop or jump
      if (m.playing) {
        this._aliveAt = performance.now();
        if (m.time < this._ignoreBefore) return; // rendered before the last seek
        if (this.reports.length && this.reports[0].synthetic) this.reports.shift(); // the player has said where it is
        this.reports.push(m);
        if (this.reports.length > 96) this.reports.shift();
      } else {
        this.pausedFrame = m.frame;
      }
    } else if (m.type === 'ended') {
      if (m.go !== undefined && m.go !== this._go) return; // you jumped back just as it reached the end: it plays on
      this.playing = false;
      this.pausedFrame = m.frame;
      this.reports = [];
      this.dispatchEvent(new Event('ended'));
      this.dispatchEvent(new Event('state'));
    } else if (m.type === 'loaded') {
      this.dispatchEvent(new CustomEvent('loaded', { detail: m.index }));
    }
  }

  /** Clears all tracks and prepares for a new song of `frames` length. */
  async reset(sampleRate, frames) {
    await this.ensureContext(sampleRate);
    this.pause();
    this.node.port.postMessage({ type: 'unload' });
    this.node.port.postMessage({ type: 'length', frames });
    this.node.port.postMessage({ type: 'seek', frame: 0 });
    this.node.port.postMessage({ type: 'loop', loop: null });
    this.node.port.postMessage({ type: 'speed', speed: this.speed });
    this.frames = frames;
    this.pausedFrame = 0;
    this.reports = [];
    this.loop = null;
    for (const t of this.tracks) {
      t.loaded = false;
      t.name = null;
    }
    this._applyGains(true);
  }

  /** Hands a decoded track to the worklet (ownership of buffer moves). */
  loadTrack(index, name, buffer, wav) {
    const t = this.tracks[index];
    t.name = name;
    t.loaded = true;
    this.node.port.postMessage(
      { type: 'load', index, buffer, byteOffset: wav.dataOffset - (wav.dataOffset % 2), frames: wav.frames, channels: wav.channels, setLength: false },
      [buffer]
    );
    this._applyGains();
  }

  /** Empties the player (a new song is on its way, or it failed): nothing old can play. */
  unloadAll() {
    this.pause();
    if (this.node) {
      this.node.port.postMessage({ type: 'unload' });
      this.node.port.postMessage({ type: 'seek', frame: 0 });
    }
    this.frames = 0;
    this.pausedFrame = 0;
    this.reports = [];
    for (const t of this.tracks) {
      t.loaded = false;
      t.name = null;
    }
  }

  unloadStems() {
    for (let i = 1; i < this.tracks.length; i++) {
      if (this.tracks[i].loaded) this.node.port.postMessage({ type: 'unload', index: i });
      this.tracks[i].loaded = false;
      this.tracks[i].name = null;
    }
    this._applyGains();
  }

  async play() {
    if (!this.ctx || !this.frames) return;
    if (this.ctx.state !== 'running') await this.ctx.resume();
    if (this.pausedFrame >= this.frames && !this.loop) this.pausedFrame = 0;
    this._ignoreBefore = this.ctx.currentTime - 0.003;
    this.reports = [{ frame: this.pausedFrame, time: this.ctx.currentTime + this._latency(), playing: true, synthetic: true, speed: this.speed }];
    this.playing = true;
    this.node.port.postMessage({ type: 'play', go: ++this._go });
    this._watch();
    this.dispatchEvent(new Event('state'));
  }

  /**
   * 4.66: a song that plays is watched. The player says where it is many times a second; when nothing comes, the
   * speakers stopped taking sound (unplugged, asleep, a screen with speakers that switched off) and the song would
   * stand still without anyone having stopped it. Then it's woken, and sent to the speakers afresh, until it goes on.
   */
  _watch() {
    clearInterval(this._watchT);
    this._aliveAt = performance.now();
    this._quiet = 0;
    this._watchT = setInterval(() => (this.playing ? this._check() : clearInterval(this._watchT)), 700);
    this._watchT.unref?.(); // (in a test it mustn't keep the program alive)
  }
  async _check() {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;
    if (ctx.state === 'running' && performance.now() - this._aliveAt < 1200) {
      if (this._quiet > 2) this.dispatchEvent(new CustomEvent('sound', { detail: { on: true } }));
      this._quiet = 0;
      return;
    }
    const n = ++this._quiet;
    if (n === 1 && ctx.state === 'running') return; // (the page itself was busy: its news is still in the queue)
    if (n === 3) this.dispatchEvent(new CustomEvent('sound', { detail: { on: false, state: ctx.state, at: this.position } }));
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    // still nothing after a wake: open the speakers again (the ones you picked, else the ones Windows uses)
    if (n % 4 === 3 && !this.native && !this.headset && ctx.setSinkId) {
      await ctx.setSinkId({ type: 'none' }).catch(() => {});
      if (this.ctx !== ctx || this.native || this.headset) return;
      await ctx.setSinkId(this.sinkId || '').catch(() => ctx.setSinkId('').catch(() => {}));
    }
  }

  pause() {
    if (!this.node) return;
    if (this.playing) {
      this.pausedFrame = Math.round(this.position * this.sampleRate);
      // who asked: kept in the log, so a song that stops for no reason you can see can be traced
      const by = String(new Error().stack || '').split('\n').slice(2, 7).map((l) => l.trim().replace(/^at /, '').replace(/\(?\w+:\/\/.*\/([\w-]+\.js:\d+).*$/, '$1'));
      this.dispatchEvent(new CustomEvent('stopped', { detail: { at: this.pausedFrame / this.sampleRate, by } }));
    }
    this.playing = false;
    this.reports = [];
    clearInterval(this._watchT);
    this.node.port.postMessage({ type: 'pause' });
    this.node.port.postMessage({ type: 'seek', frame: this.pausedFrame, go: ++this._go });
    this.dispatchEvent(new Event('state'));
  }

  toggle() {
    return this.playing ? this.pause() : this.play();
  }

  seek(seconds) {
    if (!this.node) return;
    const frame = Math.max(0, Math.min(this.frames, Math.round(seconds * this.sampleRate)));
    this.pausedFrame = frame;
    this.node.port.postMessage({ type: 'seek', frame, go: ++this._go });
    if (this.playing) {
      this.node.port.postMessage({ type: 'play' }); // (it may just have reached the end)
      this._ignoreBefore = this.ctx.currentTime - 0.003;
      this.reports = [{ frame, time: this.ctx.currentTime + this._latency(), playing: true, synthetic: true, speed: this.speed }];
    }
    this.dispatchEvent(new Event('seek'));
  }

  setLoop(loop) {
    this.loop = loop && loop.end - loop.start > 0.05 ? { start: loop.start, end: loop.end } : null;
    if (this.node) {
      this.node.port.postMessage({
        type: 'loop',
        loop: this.loop ? { start: this.loop.start * this.sampleRate, end: this.loop.end * this.sampleRate } : null,
      });
    }
  }

  _latency() {
    if (!this.ctx) return 0;
    return (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0) + this.extraLatency;
  }

  /** Seconds of audio currently reaching the speakers. */
  get position() {
    if (!this.ctx || !this.sampleRate) return 0;
    if (!this.playing || !this.reports.length) return this.pausedFrame / this.sampleRate;
    let heard;
    const ts = this.ctx.getOutputTimestamp ? this.ctx.getOutputTimestamp() : null;
    if (ts && ts.contextTime > 0 && ts.performanceTime > 0) {
      heard = ts.contextTime + Math.max(0, (performance.now() - ts.performanceTime) / 1000) - this.extraLatency;
    } else {
      heard = this.ctx.currentTime - this._latency();
    }
    // no news for a while: the sound stands still, so the notes do too (they used to run on without it)
    const news = this.reports[this.reports.length - 1];
    if (!news.synthetic) heard = Math.min(heard, news.time + 1.5);
    let r = null;
    for (const x of this.reports) {
      if (x.time <= heard && (!r || x.time >= r.time)) r = x;
    }
    if (!r) r = this.reports.reduce((a, b) => (b.time < a.time ? b : a));
    let frame = r.frame + Math.max(0, heard - r.time) * this.sampleRate * (r.speed || 1);
    if (this.loop) {
      const ls = this.loop.start * this.sampleRate;
      const le = this.loop.end * this.sampleRate;
      if (frame >= le && le > ls) frame = ls + ((frame - ls) % (le - ls));
    }
    return Math.min(this.frames, frame) / this.sampleRate;
  }

  /**
   * 4.61: the piece of the song going out right now, before the wait to the speakers: { time (the player's own audio
   * clock), sec (the song's moment going out then), speed }. A sound started at time + (x - sec) / speed is heard
   * exactly with the song's moment x. Null while nothing plays, or just after a jump, until the player has said
   * where it is.
   */
  goingOut() {
    if (!this.playing) return null;
    for (let i = this.reports.length - 1; i >= 0; i--) {
      const r = this.reports[i];
      if (!r.synthetic) return { time: r.time, sec: r.frame / this.sampleRate, speed: r.speed || 1 };
    }
    return null;
  }

  get duration() {
    return this.sampleRate ? this.frames / this.sampleRate : 0;
  }

  // ---------------------------------------------------------------- mixing --
  _masterCurve(p) {
    return Math.pow(Math.max(0, p), 3);
  }

  static faderGain(p) {
    return p <= 0 ? 0 : Math.pow(p / 0.8, 3);
  }

  static faderDb(p) {
    return p <= 0 ? -Infinity : 60 * Math.log10(p / 0.8);
  }

  hasStems() {
    return this.tracks.slice(1).some((t) => t.loaded);
  }

  /** Play along: silences one stem (your instrument) without touching the saved mix. */
  setPlayAlong(name) {
    // Stagehand 3: the whole song always plays; you turn your part's stem down
    // in the Mix panel if you want. Play along just means "use the stems".
    this.playAlong = null;
    if (name && this.hasStems()) this.mode = 'stems';
    this._applyGains();
  }

  effectiveGain(i) {
    const t = this.tracks[i];
    if (!t || !t.loaded) return 0;
    if (i > 0 && this.playAlong && t.name === this.playAlong && this.mode === 'stems') return 0;
    if (i === 0) return this.mode === 'mix' || !this.hasStems() ? 1 : 0;
    if (this.mode !== 'stems') return 0;
    const anySolo = this.tracks.some((x, j) => j > 0 && x.loaded && x.solo);
    const audible = anySolo ? t.solo : !t.muted;
    return audible ? AudioEngine.faderGain(t.volume) * (t.aside ?? 1) : 0;
  }

  /** One track steps aside for you (0 silent, 1 as it was) without touching its fader or its on/off. */
  setAside(i, k) {
    const t = this.tracks[i];
    if (!t || (t.aside ?? 1) === k) return;
    t.aside = k;
    if (this.ctx) t.gain.gain.setTargetAtTime(this.effectiveGain(i), this.ctx.currentTime, k ? 0.25 : 0.06);
  }

  _applyGains(instant = false) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.tracks.forEach((t, i) => {
      const g = this.effectiveGain(i);
      if (instant) t.gain.gain.setValueAtTime(g, now);
      else t.gain.gain.setTargetAtTime(g, now, 0.012);
    });
    this.dispatchEvent(new Event('mix'));
  }

  setMode(mode) {
    this.mode = mode;
    this._applyGains();
  }

  setMaster(p) {
    this.master = p;
    if (this.masterGain) this.masterGain.gain.setTargetAtTime(this._masterCurve(p), this.ctx.currentTime, 0.015);
  }

  setTrack(i, patch) {
    Object.assign(this.tracks[i], patch);
    this._applyGains();
  }

  /** Instant RMS level (0..1, post-fader) for a track. */
  level(i) {
    const t = this.tracks[i];
    if (!t || !t.loaded || !this.playing) return 0;
    t.analyser.getFloatTimeDomainData(this._levelBuf);
    let s = 0;
    const b = this._levelBuf;
    for (let k = 0; k < b.length; k++) s += b[k] * b[k];
    return Math.sqrt(s / b.length);
  }

  masterLevel() {
    if (!this.masterAnalyser) return 0;
    if (!this._mb) this._mb = new Float32Array(2048);
    const b = this._mb;
    this.masterAnalyser.getFloatTimeDomainData(b);
    let s = 0;
    for (let k = 0; k < b.length; k++) s += b[k] * b[k];
    return Math.sqrt(s / b.length);
  }

  /** The newest samples of the mix (after the faders) into `out` (-1–1), for the backgrounds. */
  waveform(out) {
    if (!this.masterAnalyser) return null;
    if (!this._wb) this._wb = new Float32Array(this.masterAnalyser.fftSize);
    this.masterAnalyser.getFloatTimeDomainData(this._wb);
    const step = this._wb.length / out.length;
    for (let i = 0; i < out.length; i++) out[i] = this._wb[Math.floor(i * step)];
    return out;
  }

  spectrum() {
    if (!this.masterAnalyser) return null;
    this.masterAnalyser.getByteFrequencyData(this._specBuf);
    return this._specBuf;
  }
}
