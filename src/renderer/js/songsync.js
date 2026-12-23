/**
 * 4.63.1: the song and your playing, together (the user: the music came out of the piano's own speakers, out of step
 * with their playing). Some speakers play everything late (over Bluetooth by a fifth of a second or more) and nothing
 * tells the computer. So it's kept here for each speaker how late it is: the notes wait for the music there, on the
 * screen and in the headset. Match reads it from you: beats come out where the song does, you press any key with each.
 */
import * as stage from './stage.js';
import { songOut } from './outputs.js';
import { keyboard } from './midi.js';
import { pianoSound } from './pianosound.js';
import { headSound } from './headsound.js';
import { GAP, NEED, beatOf, lagOf, settle, keep, balanceStep } from './songlag.js';

const KEY = 'stagehand.songLag'; // { a speaker's name: ms }
const BEATS = 16;
const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
};

class SongSync extends EventTarget {
  constructor() {
    super();
    this.all = load();
    this.key = '';
    /** Match: null, or { step: 'tap' | 'done' | 'fail', n, of, ms }. */
    this.match = null;
    let soon = 0;
    const md = typeof navigator !== 'undefined' && navigator.mediaDevices;
    if (md && md.addEventListener) md.addEventListener('devicechange', () => (clearTimeout(soon), (soon = setTimeout(() => this._aim(), 1600))));
    // (the player isn't made yet)
    setTimeout(() => {
      for (const t of ['sink', 'route']) stage.engine.addEventListener(t, () => this._aim());
      // play pressed (or another song) while the beats go: that's a “never mind”
      stage.engine.addEventListener('state', () => {
        if (!this.tapping || !stage.engine.playing) return;
        this._goOn = false;
        this.stop();
      });
      for (const x of [pianoSound, headSound]) x.addEventListener('change', () => this._say());
      this._aim();
    }, 0);
  }
  _say() {
    this.dispatchEvent(new Event('change'));
  }
  /** The song plays on other speakers now: they have a time of their own. */
  async _aim() {
    const token = (this._asked = (this._asked || 0) + 1);
    const out = await songOut().catch(() => null);
    if (!out || token !== this._asked) return;
    if (out.key !== this.key && this.match) this.stop();
    this.key = out.key;
    this._apply();
  }
  _apply() {
    stage.engine.lag = this.ms / 1000;
    this._say();
  }
  /** Your presses are for the beats now, not for the song. */
  get tapping() {
    return !!this.match && this.match.step === 'tap';
  }
  /** How much later than it should the song is heard on the speakers it plays on now, ms. */
  get ms() {
    return keep(this.all[this.key]);
  }
  set(ms) {
    if (!this.key) return;
    this.all[this.key] = keep(ms);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.all));
    } catch (_) {}
    this._apply();
  }
  /** Notes later (+) or sooner (-), 10 ms a step. */
  nudge(dir) {
    this.set(this.ms + (dir > 0 ? 10 : -10));
  }

  /** Match: the song stops, beats play on its speakers, and your presses say how late they are. Then the song goes on. */
  async start() {
    if (this.tapping) return this.stop();
    clearTimeout(this._end);
    const { engine } = stage;
    const goOn = engine.playing || (this.match && this._goOn);
    if (engine.playing) stage.toggle();
    this._goOn = goOn;
    this._song = (stage.current() || {}).id;
    const run = (this._run = { lates: [], last: -1 });
    this.match = { step: 'tap', n: 0, of: NEED, ms: this.ms };
    this._say();
    await keyboard.start('sync');
    const { ctx, node } = await engine.extraOut();
    if (run !== this._run) return;
    const from = ctx.currentTime + 0.6;
    const loud = Math.max(0.35, stage.songLevel());
    run.out = ctx.createGain();
    run.out.connect(node);
    for (let i = 0; i < BEATS; i++) {
      const t = from + i * GAP;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = i % 4 ? 1100 : 1650;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.6 * loud, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.09);
      o.connect(g).connect(run.out);
      o.start(t);
      o.stop(t + 0.1);
    }
    run.on = (e) => {
      if (!e.on || !this.tapping) return;
      const due = [];
      for (let i = 0; i < BEATS; i++) due.push(engine.heardAt(from + i * GAP));
      const b = beatOf(e.at, due);
      if (!b || b.i <= run.last) return; // (a chord is one press)
      run.last = b.i;
      run.lates.push(b.late);
      const ms = lagOf(run.lates);
      if (ms != null) return this._finish('done', settle(ms));
      this.match = { ...this.match, n: Math.min(NEED - 1, run.lates.length) };
      this._say();
    };
    keyboard.addEventListener('note', run.on);
    this._end = setTimeout(() => this._finish('fail'), (0.6 + BEATS * GAP + 0.6) * 1000);
  }
  _quiet() {
    const run = this._run;
    this._run = null;
    clearTimeout(this._end);
    keyboard.stop('sync');
    if (!run) return;
    if (run.on) keyboard.removeEventListener('note', run.on);
    if (run.out) run.out.gain.value = 0, run.out.disconnect();
  }
  _finish(step, ms = null) {
    this._quiet();
    if (ms != null) this.set(ms);
    this.match = { step, n: step === 'done' ? NEED : 0, of: NEED, ms: this.ms };
    this._say();
    this._end = setTimeout(() => this.stop(), step === 'done' && this.ms ? 1800 : 3500);
  }
  /** Away with it; the song goes on if it was playing. */
  stop() {
    this._quiet();
    this.match = null;
    const go = this._goOn;
    this._goOn = false;
    if (go && !stage.engine.playing && (stage.current() || {}).id === this._song) stage.toggle();
    this._say();
  }

  /** Both levels: { song, piano, own (the piano makes its own sound: only its own knob turns that) }, 0 to 1. */
  levels() {
    return { song: stage.songLevel(), piano: pianoSound.muted ? 0 : pianoSound.volume, own: !pianoSound.on };
  }
  /** One step: the piano louder next to the song (1), or the song louder (-1). */
  balance(dir) {
    if (dir > 0 && pianoSound.on && pianoSound.muted) return pianoSound.setMuted(false); // (back as loud as it was)
    const was = this.levels();
    const to = balanceStep(was, dir);
    if (to.song !== was.song) stage.setSongLevel(to.song);
    if (to.piano !== was.piano && !pianoSound.muted) {
      pianoSound.setVolume(to.piano);
    }
    this._say();
  }
}

export const songSync = new SongSync();
