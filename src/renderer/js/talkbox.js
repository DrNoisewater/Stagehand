/**
 * 4.36: Mouthpiece, the talk box. While the tone that's playing has a Mouthpiece switched on, the
 * singer's microphone (the one picked for Sing along: mic.js) is opened and its sound goes straight
 * into the sound engine, where it shapes the guitar. The microphone itself is never heard.
 * With no microphone (none plugged in, or Windows says no), the pedal falls back to its picked
 * mouth: your picking moves it.
 *
 * User: "Make it a real talk box: the guitar is the carrier, the singer's microphone shapes it."
 */
import { mic } from './mic.js';

const KEY = 'Pedal_Mouthpiece';

export const talkbox = new (class extends EventTarget {
  constructor() {
    super();
    this.rig = null;
    this.state = 'off'; // off | mic | pick
    this.line = null;
    this.node = null;
    this._busy = Promise.resolve();
  }

  bind(rig) {
    if (this.rig) return this;
    this.rig = rig;
    rig.addEventListener('change', () => this.follow());
    mic.addEventListener('change', () => this.follow());
    return this;
  }

  /** Does the tone playing now have a Mouthpiece that is on? */
  wanted() {
    const r = this.rig;
    const t = r && r.on && r.playing;
    return !!(t && (t.gear || []).some((g) => g && g.key === KEY && !g.bypass));
  }

  /** Opens or closes the microphone line to match the tone playing. */
  follow() {
    this._busy = this._busy.then(() => this._follow()).catch(() => {});
    return this._busy;
  }

  async _follow() {
    const want = this.wanted();
    const backend = this.rig && this.rig.backend;
    if (!want) return this._stop();
    // the engine changed under us (restart, a device change): open the line again
    if (this.line && (this.line.backend !== backend || !mic.on || this.line.ctx !== mic.ctx)) this._close();
    if (this.line) return;
    // asked once already and it couldn't open: stay on the picked mouth (the microphone comes back
    // by itself when one is plugged in, and says so)
    if (mic.users.has('mouth') && !mic.on) return this._set('pick');
    const ok = await mic.start('mouth');
    if (!this.wanted()) return this._stop();
    if (!ok || !mic.on || !mic.ctx || !mic.src) return this._set('pick');
    const ctx = mic.ctx;
    try {
      await ctx.audioWorklet.addModule(new URL('../worklets/mouth-tap-worklet.js', import.meta.url));
    } catch (_) {
      return this._set('pick');
    }
    const line = await this.rig.mouthLine(ctx.sampleRate);
    if (!line || !this.wanted() || mic.ctx !== ctx) {
      if (line) line.port.close(), line.close();
      return this._set('pick');
    }
    const node = new AudioWorkletNode(ctx, 'stagehand-mouth-tap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    const hush = ctx.createGain();
    hush.gain.value = 0; // the tap must run, but it is never heard
    mic.src.connect(node);
    node.connect(hush).connect(ctx.destination);
    node.port.postMessage({ type: 'port', port: line.port }, [line.port]);
    this.line = { ...line, backend, ctx, node, hush };
    this._set('mic');
  }

  _close() {
    const l = this.line;
    this.line = null;
    if (!l) return;
    try {
      l.node.port.postMessage({ type: 'port', port: null });
      l.node.disconnect();
      l.hush.disconnect();
      if (mic.src) mic.src.disconnect(l.node);
    } catch (_) {}
    l.close();
  }

  _stop() {
    this._close();
    mic.stop('mouth');
    this._set(this.rig && this.rig.on && this.wanted() ? 'pick' : 'off');
  }

  _set(state) {
    if (this.state === state) return;
    this.state = state;
    this.dispatchEvent(new Event('change'));
  }

  /** The line under the pedal: where its mouth comes from now. */
  words() {
    if (this.state === 'mic') return 'Your microphone is the mouth: mouth words and the guitar says them (the microphone itself is not heard)';
    if (this.state === 'off') return 'Your microphone (the one picked for Sing along) shapes it while this tone plays. No microphone: your picking moves the mouth';
    return 'No microphone: your picking moves the mouth';
  }
})();
