// A make-believe PC for timing tests: the app's real player and song clock (audio-engine.js, player-worklet.js) run
// against a pretend sound card and screen, in pretend time. The song carries a ruler on a second track, so what comes
// out of the "speakers" says to the sample which moment of the song is being heard.
import fs from 'node:fs';
import vm from 'node:vm';
import { AudioEngine } from '../../src/renderer/js/audio-engine.js';
import { visualTime } from '../../src/renderer/js/highway-timing.js';

const SR = 48000;
const Q = 128;

/** The highway's picture clock, as it is in highway.js step() (test/lyrics.test.mjs checks these lines are still there). */
export const PICTURE = [
  'if (!eng.playing || !Number.isFinite(H.vclock) || Math.abs(raw - H.vclock) > 0.2) H.vclock = H.holdAt = raw;',
  'else if (raw === H.holdAt) H.vclock = raw;',
  'H.vclock += realDt * (eng.speed || 1);',
  'H.vclock += (raw - H.vclock) * Math.min(1, realDt * 4);',
];
function pictureClock(H, eng, raw, realDt) {
  if (!eng.playing || !Number.isFinite(H.vclock) || Math.abs(raw - H.vclock) > 0.2) H.vclock = H.holdAt = raw;
  else if (raw === H.holdAt) H.vclock = raw;
  else {
    H.holdAt = NaN;
    H.vclock += realDt * (eng.speed || 1);
    H.vclock += (raw - H.vclock) * Math.min(1, realDt * 4);
  }
  return H.vclock;
}

/**
 * length: the song (s). latency: how long the sound takes to come out, which the computer knows about.
 * extra: more wait the app knows about (its own sound engine). hidden: wait nobody reports (a TV, Bluetooth).
 * fps: the screen. buffer: how much sound the card takes at a time (s). post: how long messages take (s).
 */
export function songWorld({ length = 30, latency = 0.04, extra = 0, hidden = 0, fps = 60, buffer = 0.01, post = 0.002, offsetMs = 0, jitter = 0 } = {}) {
  let T = 0; // real time
  const box = { currentTime: 0, sampleRate: SR, Math, Float32Array, Int16Array, Int32Array, Array, Number };
  let Cls = null;
  const toPage = [];
  const toPlayer = [];
  box.AudioWorkletProcessor = class {
    constructor() {
      this.port = { postMessage: (m) => toPage.push({ at: T + post, m }) };
    }
  };
  box.registerProcessor = (_n, c) => (Cls = c);
  vm.createContext(box);
  vm.runInContext(fs.readFileSync(new URL('../../src/renderer/worklets/player-worklet.js', import.meta.url), 'utf8'), box);
  const player = new Cls();
  const frames = Math.round(SR * length);
  // track 0: something like music, for the player's stretching to line up on; track 1: the ruler (value = seconds)
  const music = new Int16Array(frames);
  let seed = 7;
  let low = 0;
  for (let i = 0; i < frames; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    low += ((seed / 0x7fffffff - 0.5) * 2 - low) * 0.02;
    music[i] = 9000 * Math.sin((i / SR) * 2 * Math.PI * (110 + 40 * Math.sin(i / SR / 3))) + 14000 * low;
  }
  const ruler = new Float32Array(frames);
  for (let i = 0; i < frames; i++) ruler[i] = (i / SR / 1024) * 32768;
  player.tracks[0] = { data: music, ch: 1, frames };
  player.tracks[1] = { data: ruler, ch: 1, frames };
  player.length = frames;

  const eng = new AudioEngine();
  eng.sampleRate = SR;
  eng.frames = frames;
  eng._nativeLag = extra;
  let lastBlock = 0;
  eng.ctx = {
    state: 'running',
    resume: async () => {},
    get currentTime() {
      return box.currentTime;
    },
    outputLatency: latency,
    baseLatency: 0,
    getOutputTimestamp: () => ({ contextTime: Math.max(0, lastBlock - latency), performanceTime: lastBlock * 1000 }),
  };
  eng.node = { port: { postMessage: (m) => toPlayer.push({ at: T + post, m }) } };
  const realNow = performance.now.bind(performance);
  performance.now = () => T * 1000;

  const out = []; // every block that went out: [the player's clock, the song's moment, playing]
  const mute = () => [new Float32Array(Q)];
  function block() {
    // the card asks for the next piece: rendered in one go
    lastBlock = T;
    const n = Math.round((buffer * SR) / Q);
    for (let k = 0; k < n; k++) {
      for (let j = 0; j < toPlayer.length; ) if (toPlayer[j].at <= T) player.onMessage(toPlayer.splice(j, 1)[0].m); else j++;
      const rule = mute();
      player.process([], [mute(), rule]);
      out.push([box.currentTime, rule[0][0] * 1024, player.playing ? 1 : 0]);
      box.currentTime += Q / SR;
    }
  }
  const step = (Math.round((buffer * SR) / Q) * Q) / SR;
  let nextBlock = 0;
  let nextFrame = 0.0031;
  let lastFrame = nextFrame;
  const H = { vclock: NaN, holdAt: NaN };
  let r = 1;
  const rnd = () => ((r = (r * 48271) % 2147483647), r / 2147483647);
  let scan = 0;

  const world = {
    eng,
    get T() {
      return T;
    },
    /** The song's moment coming out of the speakers now, or null while nothing is. */
    heard() {
      const c = T - latency - extra - hidden;
      while (scan > 0 && out[scan][0] > c) scan--;
      while (scan + 1 < out.length && out[scan + 1][0] <= c) scan++;
      const a = out[scan];
      if (!a || !a[2] || a[0] > c) return null;
      const b = out[scan + 1];
      const slope = b && b[2] && Math.abs(b[1] - a[1]) < 0.02 ? (b[1] - a[1]) / (b[0] - a[0]) : 1;
      return a[1] + (c - a[0]) * slope;
    },
    /** Runs for so many seconds; each(t, heard, T) is called for every picture, with the time it's drawn for. */
    run(secs, each) {
      const end = T + secs;
      for (;;) {
        const mail = toPage.length ? toPage[0].at : Infinity;
        const next = Math.min(nextBlock, nextFrame, mail);
        if (next > end) break;
        T = next;
        if (mail === next) eng._onMessage(toPage.shift().m);
        else if (nextBlock === next) {
          block();
          nextBlock += step;
        } else {
          const raw = eng.position;
          const dt = Math.min(0.25, T - lastFrame);
          lastFrame = T;
          const t = visualTime(pictureClock(H, eng, raw, dt), offsetMs, eng.speed);
          if (each) each(t, world.heard(), T, raw);
          nextFrame += 1 / fps + (jitter ? (rnd() - 0.5) * jitter : 0);
        }
      }
      T = end;
    },
    done() {
      performance.now = realNow;
    },
  };
  return world;
}
