/**
 * Listening to the ocarina, fast: what you blow is on the screen about as soon as you hear it yourself. The hearing runs
 * on the sound thread (worklets/ocarina-worklet.js) and arrives here with the time the sound happened; a screen that's
 * busy drawing never makes it late or loses a note.
 *
 *   ocarinaEar.onReading = ({ t, quick, note, tone, level }) => {}   about 190 times a second
 *     quick: the note at the very first sign of it (for everything you see); note: the settled one (NoteEar's, for judging)
 */
import { mic } from './mic.js';
import { hearTone, levelNow, NoteEar } from './ocarina.js';

const WHO = 'ocarina';
const now = () => performance.now() / 1000;

let ear = new NoteEar();
let key = { shift: 0, cents: 0 };
let until = 0;
let ctx = null; // the microphone's sound engine we're plugged into
let node = null;
let timer = 0;
let ahead = null; // this page's clock minus the sound's
let wide = false;
const range = () => (wide ? { lo: 190, hi: 3200 } : { lo: 440 * 2 ** ((key.shift - 3) / 12), hi: 440 * 2 ** ((20 + key.shift + 2) / 12) });
const out = (x) => x - key.shift - key.cents / 100;

function take(t, q, m, level) {
  const tone = m === null ? null : { midi: m, level };
  if (self.finding) return self.onReading({ t, quick: null, note: null, tone, level, find: self.finding.push(t, tone) });
  if (t < until) {
    ear.reset(); // the app's own sound isn't you
    return self.onReading({ t, quick: null, note: null, tone: null, level });
  }
  // the exact pitch when it agrees with the quick one
  const best = q === null ? null : { midi: m !== null && Math.abs(m - q) < 0.5 ? m : q, level };
  const note = ear.push(t, best, level);
  self.onReading({ t, quick: q === null ? null : ear.name(out(q)), note, tone: best, level });
}

/** Plugged into the microphone (again, when it was changed or pulled out). */
async function plug() {
  if (!self.wants || !mic.on || !mic.ctx || ctx === mic.ctx) return;
  unplug();
  const c = (ctx = mic.ctx);
  try {
    await c.audioWorklet.addModule(new URL('../worklets/ocarina-worklet.js', import.meta.url));
    if (ctx !== c || c.state === 'closed') return;
    node = new AudioWorkletNode(c, 'stagehand-ocarina', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
    node.port.postMessage({ range: range() });
    ahead = null;
    node.port.onmessage = ({ data: d }) => {
      // the quickest message so far tells the two clocks apart; a little give for clocks that drift
      const gap = now() - d.at;
      ahead = ahead === null ? gap : Math.min(gap, ahead + 0.00001);
      take(d.at + ahead, d.q, d.m, d.level);
    };
    mic.src.connect(node);
  } catch (_) {
    // the slower way: a look from this page
    if (ctx !== c) return;
    const buf = new Float32Array(2048);
    timer = setInterval(() => {
      if (!mic.node) return;
      mic.node.getFloatTimeDomainData(buf);
      const x = hearTone(buf, mic.ctx.sampleRate, range());
      take(now(), x ? x.midi : null, x ? x.midi : null, levelNow(buf));
    }, 12);
  }
}
function unplug() {
  clearInterval(timer);
  timer = 0;
  if (node) {
    node.port.onmessage = null;
    node.port.postMessage({ stop: true });
    try {
      node.disconnect();
      mic.src?.disconnect(node);
    } catch (_) {}
  }
  node = ctx = null;
}
mic.addEventListener('change', () => (mic.on ? plug() : unplug()));

const self = {
  wants: false,
  onReading: () => {},
  _finding: null,
  /** A KeyFinder to feed instead (which ocarina is it?), or null. */
  get finding() {
    return this._finding;
  },
  set finding(f) {
    this._finding = f;
    wide = !!f;
    node?.port.postMessage({ range: range() });
  },
  get on() {
    return mic.on;
  },
  get error() {
    return mic.error;
  },
  async start() {
    this.wants = true;
    const ok = await mic.start(WHO);
    if (ok) await plug();
    return ok;
  },
  stop() {
    this.wants = false;
    unplug();
    mic.stop(WHO);
  },
  setKey(k) {
    key = k;
    const { wanted, next } = ear;
    ear = new NoteEar(k);
    Object.assign(ear, { wanted, next });
    node?.port.postMessage({ range: range() });
  },
  /** The notes of the song that's on: they win over their neighbours. */
  setWanted(set) {
    ear.wanted = set;
  },
  /** The note being waited for: counted the moment it's heard. */
  setNext(n) {
    ear.next = n;
  },
  /** The app is about to make a sound itself: don't listen for this long. */
  deaf(seconds) {
    until = Math.max(until, now() + seconds);
  },
};
export const ocarinaEar = self;
