/**
 * Stagehand listening to a take: a few workers at once (workers/transcribe-worker.js),
 * so a half-minute riff takes seconds. listen() gives back every note heard; how far
 * it has got is said as it goes. If the guitar ear can't run, the two older listeners
 * still do the job.
 */
import { mendGaps } from './sustain.js';

const SIDE = 1; // seconds of company each stretch gets either side
const LEAST = 6; // seconds: no stretch shorter than this
let crew = [];
let idle = 0;
let seq = 0;
let takes = 0;

function worker(i) {
  if (crew[i]) return crew[i];
  const w = new Worker(new URL('../workers/transcribe-worker.js', import.meta.url), { type: 'module' });
  const waiting = new Map();
  const me = {
    ask(msg, onDone) {
      const id = ++seq;
      return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject, onDone });
        w.postMessage({ ...msg, id }, msg.pcm ? [msg.pcm] : []);
      });
    },
    end: () => w.terminate(),
  };
  w.onmessage = (e) => {
    const k = waiting.get(e.data.id);
    if (!k) return;
    if (e.data.done !== undefined) return k.onDone && k.onDone(e.data.done);
    waiting.delete(e.data.id);
    if (e.data.error) k.reject(new Error(e.data.error));
    else k.resolve(e.data.result);
  };
  w.onerror = (e) => {
    for (const k of waiting.values()) k.reject(new Error(e.message || 'Listening stopped'));
    waiting.clear();
    if (crew[i] === me) crew[i] = null;
  };
  crew[i] = me;
  return me;
}

/** The stretches of a take each worker hears: [{ from, to }] seconds. */
export function stretches(seconds, hands) {
  const n = Math.max(1, Math.min(hands, Math.floor(seconds / LEAST)));
  return Array.from({ length: n }, (_, i) => ({ from: (seconds * i) / n, to: i === n - 1 ? Infinity : (seconds * (i + 1)) / n }));
}

/**
 * pcm: the dry take. opts: { instrument, lowest, highest }. onProgress(0–1).
 * Returns transcribe()'s result with every listener's notes in it.
 */
export async function listen(pcm, sr, opts, onProgress = () => {}) {
  onProgress = onProgress || (() => {});
  clearTimeout(idle);
  const take = ++takes;
  // short holes the guitar cable left are taken out first; the times are put back at the end
  const { x, seams, back } = mendGaps(pcm, sr);
  pcm = x;
  // one core for the page, one for the sound; the rest can listen
  const hands = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
  const parts = stretches(pcm.length / sr, hands);
  const done = parts.map(() => 0);
  let base = 0;
  const say = () => onProgress(Math.min(0.97, 0.85 * (done.reduce((a, b) => a + b, 0) / parts.length) + 0.1 * base));
  try {
    const first = worker(0);
    const whole = pcm.slice();
    const basis = first.ask({ job: 'base', take, pcm: whole.buffer, sr, opts }).then((r) => ((base = 1), say(), r));
    const ears = parts.map(async (p, i) => {
      const a = Math.max(0, Math.floor((p.from - SIDE) * sr));
      const b = Math.min(pcm.length, Number.isFinite(p.to) ? Math.ceil((p.to + SIDE) * sr) : pcm.length);
      const cut = pcm.slice(a, b);
      const notes = await worker(i + 1).ask({ job: 'ear', pcm: cut.buffer, sr, bass: opts.instrument === 'bass' }, (d) => ((done[i] = d), say()));
      return notes.map((n) => ({ ...n, t: n.t + a / sr })).filter((n) => n.t >= p.from && n.t < p.to);
    });
    const ear = await Promise.all(ears).then(
      (x) => x.flat().sort((a, b) => a.t - b.t || a.midi - b.midi),
      (err) => (console.warn('the guitar ear couldn’t run, the older listeners did', err), null)
    );
    await basis;
    const res = await first.ask({ job: 'finish', take, ear, opts, seams });
    onProgress(1);
    const r4 = (v) => Math.round(v * 10000) / 10000;
    if (seams.length) res.events = res.events.map((e) => ({ ...e, t: r4(back(e.t)), dur: r4(back(e.t + e.dur) - back(e.t)) }));
    return { ...res, holes: seams.length };
  } finally {
    idle = setTimeout(() => {
      for (const w of crew) if (w) w.end();
      crew = [];
    }, 60000);
  }
}
