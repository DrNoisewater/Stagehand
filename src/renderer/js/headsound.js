/**
 * 4.58: where the music plays while a Quest is connected: this computer's speakers, or the headset's own.
 * Picked in Settings › Quest headset, on the highway's Enter VR arrow, or in the headset's menu; remembered here.
 * With the headset picked, the song goes to it a moment ahead (so Wi-Fi hiccups aren't heard) and everything on
 * screen, and your scoring, follows what you hear there. Your guitar stays on the computer: through the headset it
 * would lag behind your fingers. If the headset goes, or can't be heard yet, the computer plays it, never nobody.
 */
import { api } from './api.js';
import { engine } from './stage.js';
import { pianoSound } from './pianosound.js';

const KEY = 'stagehand.headSound';
const AHEAD = 0.16; // seconds the song is sent ahead
const MOST = 0.4;
const PIECE = 1024;

export const headSound = new (class extends EventTarget {
  constructor() {
    super();
    this.ready = 0; // headsets that can be heard now
    this.on = false; // the song is going there
    this.early = 0; // more of that, for the Quest app (it has to get the sound ready further ahead)
    this.delay = AHEAD;
    try {
      this.want = localStorage.getItem(KEY) === '1';
    } catch (_) {
      this.want = false;
    }
    this.i = 0;
    this._fresh();
  }
  _fresh() {
    this.buf = new Int16Array(PIECE * 2);
    this.n = 0;
  }
  /** 'headset' or 'pc'. */
  set(to) {
    this.want = to === 'headset';
    try {
      localStorage.setItem(KEY, this.want ? '1' : '0');
    } catch (_) {}
    this._apply();
  }
  setReady(n, early = 0) {
    this.ready = Number(n) || 0;
    this.early = (Number(early) || 0) / 1000;
    this._apply();
  }
  /** The headset missed pieces: send further ahead. */
  late() {
    if (!this.on || this.delay >= MOST) return;
    this.delay = Math.min(MOST, this.delay + 0.06);
    if (engine.headset) engine.headset.delay = this.delay;
  }
  _apply() {
    const on = this.want && this.ready > 0;
    if (on !== this.on) {
      this.on = on;
      this.delay = AHEAD + this.early;
      this._fresh();
      engine.routeToHeadset(on ? { delay: this.delay, onSong: (d, t) => this._song(d, t) } : null).catch((e) => console.warn('Headset sound:', e));
      pianoSound.setRemote(on ? (m) => api.companion.live({ type: 'voice', ...m }) : null);
    }
    this.dispatchEvent(new Event('change'));
  }
  _song(d, t) {
    const n = d.length / 2;
    if (!this.n) this.at = engine.heardAt(t);
    for (let i = 0; i < n * 2; i++) this.buf[this.n * 2 + i] = Math.max(-1, Math.min(1, d[i])) * 32767;
    this.n += n;
    if (this.n < PIECE) return;
    api.companion.audio({ rate: engine.sampleRate, i: this.i, at: performance.timeOrigin + this.at, d: this.buf });
    this.i += this.n;
    this._fresh();
  }
})();

/** The two-way choice, as buttons: "Computer" and "Headset" (Settings, and the Enter VR arrow). */
export function soundChoice(h) {
  const note = h('div.quest-d', { style: { marginTop: '6px' } });
  const mk = (id, label) => h('button.btn.small', { type: 'button', text: label, onclick: () => headSound.set(id) });
  const pc = mk('pc', '🖥 This computer');
  const hs = mk('headset', '🥽 The headset');
  const box = h('div.head-sound', null, h('div', { style: { display: 'flex', gap: '8px' } }, pc, hs), note);
  let shown = false;
  const paint = () => {
    if (shown && !box.isConnected) return headSound.removeEventListener('change', paint); // (its window closed)
    shown = box.isConnected;
    pc.classList.toggle('primary', !headSound.want);
    hs.classList.toggle('primary', headSound.want);
    note.textContent = !headSound.want ? 'The song plays here.' : headSound.on ? 'The song is playing in the headset. Your guitar stays here, so it never lags.' : 'Plays in the headset as soon as you’ve tapped Enter VR there. Until then it plays here.';
  };
  headSound.addEventListener('change', paint);
  paint();
  return box;
}
