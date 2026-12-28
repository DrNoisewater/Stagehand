/**
 * The link to Stagehand on the computer: one connection, noticed at once when it dies, made again by itself, and
 * everything the computer has said, in one place. The page in the headset's browser (app.js) and the Quest app
 * (quest.js) both use it; they differ only in how they get there (open) and who they say they are (hello).
 */
import { PcClock } from './clock.js';
import { prepChart, Marks } from './chart.js';
import { readSheets } from './findsong.js';

// a link can die without a word (the headset slept, the Wi-Fi dropped): nothing heard for a while means it has, and a
// new one is made at once instead of whenever the browser notices
const DEAF = 6000;

export class PcLink {
  /**
   * open(): a connection to use, or null when the computer can't be found just now (or a promise of either).
   * hello(link): says who we are. on(what, message): something was heard, or 'lost' / 'open'.
   * atPiano(): at the piano or the drums, where every hit counts. slowest: the longest wait between two tries, ms.
   */
  constructor({ open, hello, on = () => {}, atPiano = () => false, slowest = 5000 }) {
    Object.assign(this, { open, hello, on, atPiano, slowest });
    this.clock = new PcClock({ keep: 40 }); // (at the piano it asks ten times a second: four seconds' worth)
    this.marks = new Marks();
    this.sock = null;
    this.paired = false;
    this.pcName = '';
    this.songs = [];
    this.sheets = []; // the sheet music for the piano
    this.state = null;
    this.chart = null; // the notes the computer's highway shows
    this.parts = null; // the song's parts { song, list }
    this.words = null; // how the words are to look, if the computer has said so
    this.retry = 600;
    this.heardAt = 0;
    this.over = false;
    this._pings = new Map();
    this._pingId = 0;
    this._long = '';
  }

  send(m) {
    if (this.sock && this.sock.readyState === 1) this.sock.send(JSON.stringify(m));
  }

  start() {
    this._watch = setInterval(() => this.sock && performance.now() - this.heardAt > DEAF && this.drop(), 1000);
    this._connect();
  }
  /** Ends it for good. */
  stop() {
    this.over = true;
    clearInterval(this._watch);
    this.drop();
  }
  /** This connection is no good: a new one, at once. */
  drop() {
    const s = this.sock;
    if (!s) return;
    this.retry = 200;
    if (s.onclose) s.onclose();
    s.onmessage = null;
    s.close();
  }

  async _connect() {
    let s = null;
    try {
      s = await this.open();
    } catch (_) {}
    if (this.over) return void (s && s.close());
    if (!s || s.readyState > 1) return this._again();
    this.heardAt = performance.now();
    this._long = '';
    s.binaryType = 'arraybuffer';
    this.sock = s;
    const opened = () => {
      this.retry = 600;
      this._pings.clear(); // (those will never be answered)
      this.hello(this);
      this._ping(true);
    };
    s.onmessage = (e) => {
      this.heardAt = performance.now();
      if (typeof e.data !== 'string') return this.on('sound', e.data);
      // (a long one comes to the app in pieces: '~0' and more to come, '~1' and that was the last)
      let text = e.data;
      if (text[0] === '~') {
        this._long += text.slice(2);
        if (text[1] === '0') return;
        text = this._long;
        this._long = '';
      }
      let m;
      try {
        m = JSON.parse(text);
      } catch (_) {
        return;
      }
      this._message(m);
    };
    s.onclose = () => {
      if (this.sock !== s) return;
      this.sock = null;
      this.paired = false;
      clearTimeout(this._pingTimer);
      this.on('lost');
      this._again();
    };
    if (s.readyState === 1) opened();
    else s.onopen = opened;
  }
  _again() {
    if (this.over) return;
    setTimeout(() => this.over || this._connect(), this.retry);
    this.retry = Math.min(this.slowest, this.retry * 1.6);
  }

  _ping(fast) {
    clearTimeout(this._pingTimer);
    const id = ++this._pingId;
    const t0 = this.clock.now();
    this._pings.set(id, t0);
    this.send({ type: 'ping', id, t0 });
    // quick ones first to settle the clock, then once a second. 4.62: at the piano in the headset, ten a second: they
    // keep its Wi-Fi awake (it naps between messages, and a key pressed meanwhile waits for it to wake)
    this._pingTimer = setTimeout(() => this._ping(this.clock.samples.length < 8), fast ? 120 : this.atPiano() ? 100 : 1000);
  }

  _message(m) {
    if (m.type === 'pong') {
      const t0 = this._pings.get(m.id);
      this._pings.delete(m.id);
      if (t0 != null) this.clock.add(t0, this.clock.now(), m.pc);
    } else if (m.type === 'need-code') {
      this.pcName = (m.pc && m.pc.name) || this.pcName;
      this.paired = false;
    } else if (m.type === 'welcome') {
      this.pcName = (m.pc && m.pc.name) || 'your PC';
      this.paired = true;
    } else if (m.type === 'sheets') this.sheets = readSheets(m.list);
    else if (m.type === 'library') this.songs = m.songs || [];
    else if (m.type === 'chart') {
      this.chart = prepChart(m) || (m.aside ? { song: m.song, aside: true, lyrics: m.lyrics, piano: m.piano && Array.isArray(m.piano.notes) ? m.piano : null, drums: m.drums && Array.isArray(m.drums.notes) ? m.drums : null, sing: m.sing, canSing: m.canSing, singOn: m.singOn } : null);
      this.marks.clear();
    } else if (m.type === 'state') {
      if (m.heard) this.marks.heard(m.heard, performance.now());
      if (m.judge) this.marks.apply(m.judge, performance.now());
      if (m.sing) this.marks.sing(m.sing);
      if (m.parts) this.parts = m.parts;
      if (m.ly) this.words = m.ly; // (how the words look, said when it changes: every state has it here)
      m.ly = this.words;
      this.was = this.state && this.state.song && this.state.song.id; // (the song before this)
      this.state = m;
    }
    this.on(m.type, m);
  }
}
