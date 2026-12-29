/**
 * 4.58: where the music plays while a Quest is connected: this computer's speakers, or the headset's own.
 * Picked on the highway's VR button, on the Quest chip, in Settings › Quest headset or in the headset's menu;
 * remembered here. With the headset picked the music follows you: it's in there while the headset is on your head,
 * and here the moment it's off, asleep, switched off or out of reach (companion.js _hears), never playing to nobody.
 * It goes there a moment ahead (so Wi-Fi hiccups aren't heard) and everything on screen, and your scoring, follows
 * what you hear there. Your guitar stays on the computer: through the headset it would lag behind your fingers.
 */
import { api } from './api.js';
import { engine } from './stage.js';
import { pianoSound } from './pianosound.js';
import { icon, toast } from './ui.js';

const KEY = 'stagehand.headSound';
const AHEAD = 0.16; // seconds the song is sent ahead
const MOST = 0.4;
const PIECE = 1024;

export const headSound = new (class extends EventTarget {
  constructor() {
    super();
    this.ready = 0; // headsets that would be heard now
    this.linked = 0; // headsets connected, on a head or not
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
    this.pressed = performance.now(); // (you asked for it: nothing to tell you)
    try {
      localStorage.setItem(KEY, this.want ? '1' : '0');
    } catch (_) {}
    this._apply();
  }
  setReady(n, early = 0, linked = n) {
    this.ready = Number(n) || 0;
    this.linked = Number(linked) || 0;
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
      this._say();
      pianoSound.setRemote(on ? (m) => api.companion.live({ type: 'voice', ...m }) : null);
    }
    this.dispatchEvent(new Event('change'));
  }
  /** The music moved by itself in the middle of a song: said once, here (in the headset you hear it). */
  _say() {
    if (this.on || !engine.playing || performance.now() - (this.pressed || -1e9) < 1000) return;
    toast({ title: 'The music is back here', message: 'It goes along when you put the headset on again.', kind: 'info', timeout: 3500 });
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

const PC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16.5V20"/></svg>';
const QUEST = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5c0-1.4 1.1-2.5 2.5-2.5h13c1.4 0 2.5 1.1 2.5 2.5v6c0 1.4-1.1 2.5-2.5 2.5h-3.2l-1.9-2.4a1.8 1.8 0 0 0-2.8 0L8.7 17H5.5A2.5 2.5 0 0 1 3 14.5z"/></svg>';

/** The choice, as two pictures to press, with where the music is right now lit up (the Quest card and Settings). */
export function soundChoice(h) {
  const note = h('div.hsnd-note');
  const lit = [];
  const mk = (id, label, pics) => {
    const pic = h('span.hsnd-pic');
    for (const [where, svg] of pics) {
      const one = h('span', { html: svg });
      if (where) lit.push([one, id, where]);
      pic.append(one);
    }
    return h('button.hsnd-pick', { type: 'button', onclick: () => headSound.set(id) }, pic, h('span', { text: label }));
  };
  const go = icon('chevronRight').replace('<svg', '<svg data-go');
  const hs = mk('headset', 'Follows you', [['headset', QUEST], ['', go], ['pc', PC]]);
  const pc = mk('pc', 'Stays here', [['pc', PC]]);
  const box = h('div.hsnd', null, h('div.hsnd-two', null, hs, pc), note);
  let shown = false;
  const paint = () => {
    if (shown && !box.isConnected) return headSound.removeEventListener('change', paint); // (its window closed)
    shown = box.isConnected;
    const { want, on, linked } = headSound;
    hs.setAttribute('aria-pressed', String(want));
    pc.setAttribute('aria-pressed', String(!want));
    for (const [el, id, where] of lit) el.classList.toggle('here', (id === 'headset') === want && (where === 'headset') === on);
    note.textContent = !want ? 'Always on this computer, headset on or off.' : on ? 'In the headset now. Take it off and the music comes back here. Your guitar stays here, so it never lags.' : linked ? 'Playing here. Put the headset on and the music goes with you.' : 'Playing here: the headset is off or away. Once it’s on your head, the music goes with you.';
  };
  headSound.addEventListener('change', paint);
  paint();
  return box;
}
