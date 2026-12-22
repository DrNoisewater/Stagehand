/**
 * The picture on the piano's wait card: an audio-analysis instrument taking the song apart while the part is
 * written, fed by the real song (its audio, the band's chart, the draft, the singer's line, the finished part).
 * The drawing is in pianosketch-draw.js; it runs in a worker so it stays smooth while the page is busy,
 * and on the page itself where a worker canvas isn't there.
 *
 *   const s = createSketch(canvas)
 *   s.reset() · s.audio(url) · s.band([backing, bass, lead], seconds) · s.draft({ notes, chords, key, bars })
 *   s.sung({ from, to, midi }) · s.stage('read'|'sing'|'bass'|'write') · await s.finish(part) · s.run(on)
 */
import { createRenderer } from './pianosketch-draw.js';

export function createSketch(canvas) {
  let worker = null;
  let local = null;
  let ready = false;
  let queue = []; // messages waiting for the worker to start
  let running = false;
  let since = 0; // when this song's picture came up
  let done = null; // finish() waiting
  let size = '';
  const api = {};

  const heard = (m) => {
    if (m.type === 'finished' && done) done();
    else if (m.type === 'stat') api.stat = m;
    else if (m.type === 'audio') api.heard = m; // whether the song's audio could be read
    else if (m.type === 'error') console.warn('Piano picture:', m.message);
  };
  function send(msg, move) {
    try {
      if (local) local.message(msg);
      else if (ready) worker.postMessage(msg, move || []);
      else queue.push([msg, move]);
    } catch (e) {
      console.warn('Piano picture:', e);
    }
  }
  function flush() {
    const q = queue;
    queue = [];
    q.forEach(([m, move]) => send(m, move));
  }
  function onPage() {
    if (worker) worker.terminate();
    worker = null;
    try {
      local = createRenderer(canvas, heard);
      flush();
    } catch (e) {
      console.warn('Piano picture:', e);
    }
  }
  try {
    if (typeof Worker === 'undefined' || !canvas.transferControlToOffscreen) throw new Error('no worker canvas');
    worker = new Worker(new URL('../workers/piano-sketch-worker.js', import.meta.url), { type: 'module' });
    // the canvas is only handed over once the worker is up, so a failed start can still draw here
    worker.onmessage = (e) => {
      if (e.data.type !== 'ready') return heard(e.data);
      try {
        const off = canvas.transferControlToOffscreen();
        worker.postMessage({ type: 'canvas', canvas: off }, [off]);
        ready = true;
        flush();
      } catch {
        onPage();
      }
    };
    worker.onerror = () => !ready && onPage();
  } catch {
    onPage();
  }

  function measure() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    if (!w || !h || size === `${w}x${h}@${dpr}`) return;
    size = `${w}x${h}@${dpr}`;
    send({ type: 'size', w, h, dpr });
  }
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(measure).observe(canvas);
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  if (still) {
    send({ type: 'calm', calm: still.matches });
    still.addEventListener?.('change', () => send({ type: 'calm', calm: still.matches }));
  }

  // ---------------------------------------------- packing (copies, small and quick to send)
  const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
  function events(list) {
    const rows = [];
    for (const e of list || []) {
      const t = num(e.t, -1);
      if (t < 0) continue;
      for (const m of e.midis || []) if (Number.isFinite(m)) rows.push([t, Math.max(t + 0.08, num(e.end, t + 0.15)), m]);
    }
    rows.sort((a, b) => a[0] - b[0]);
    const out = new Float32Array(rows.length * 3);
    rows.forEach((r, i) => out.set(r, i * 3));
    return out;
  }
  const FROM = (s) => (/voice|sing|vocal/i.test(s) ? 1 : /bass/i.test(s) ? 2 : /lead|riff/i.test(s) ? 3 : 0);
  function part(p) {
    const list = Array.isArray(p) ? p : (p && p.notes) || [];
    const sorted = list.filter((n) => Number.isFinite(n.t) && Number.isFinite(n.midi)).sort((a, b) => a.t - b.t);
    const notes = new Float32Array(sorted.length * 5);
    sorted.forEach((n, i) => notes.set([n.t, num(n.d, 0.2), Math.round(n.midi), n.hand === 'L' ? 1 : 0, FROM(n.from || '')], i * 5));
    const cs = ((p && p.chords) || []).filter((c) => Number.isFinite(c.t)).sort((a, b) => a.t - b.t);
    const chords = new Float32Array(cs.length * 4);
    cs.forEach((c, i) => chords.set([c.t, num(c.d, 1), ((num(c.root) % 12) + 12) % 12, (c.pcs || []).reduce((m, x) => m | (1 << (((x % 12) + 12) % 12)), 0)], i * 4));
    const bars = Float32Array.from(((p && p.bars) || []).map((b) => (typeof b === 'number' ? b : b && b.t)).filter(Number.isFinite));
    return { msg: { notes, chords, names: cs.map((c) => String(c.name || '')), bars, key: String((p && p.key && (p.key.name || p.key)) || '') }, move: [notes.buffer, chords.buffer, bars.buffer] };
  }
  const safe = (fn) => (...args) => {
    try {
      return fn(...args);
    } catch (e) {
      console.warn('Piano picture:', e);
    }
  };

  api.reset = safe(() => {
    since = running ? performance.now() : 0;
    if (done) done();
    send({ type: 'reset' });
  });
  api.song = () => {}; // the card's own title says it; the names aren't drawn
  /** The song's own audio (a 16-bit WAV address). It's read in the worker, never on the page's thread. */
  api.audio = safe((url) => url && send({ type: 'audio', url: new URL(url, globalThis.location?.href).href }));
  api.stage = safe((id) => send({ type: 'stage', stage: String(id) }));
  api.band = safe((lists, seconds) => {
    const packed = [0, 1, 2].map((i) => events(lists && lists[i]));
    send({ type: 'band', lists: packed, seconds: num(seconds) }, packed.map((a) => a.buffer));
  });
  api.draft = safe((p) => {
    const { msg, move } = part(p);
    send({ type: 'draft', ...msg }, move);
  });
  api.sung = safe((x) => {
    if (!x || !x.midi || !x.midi.length) return;
    const midi = Float32Array.from(x.midi, (v) => (v === null ? NaN : v));
    send({ type: 'sung', from: num(x.from), to: num(x.to, 1), midi }, [midi.buffer]);
  });
  /** The finished part sweeps in; nothing when the card was hardly up. Never keeps the song waiting. */
  api.finish = (p) => {
    try {
      if (!running || !since || performance.now() - since < 1200) return Promise.resolve();
      if (done) done();
      return new Promise((resolve) => {
        const timer = setTimeout(() => done && done(), 1550);
        done = () => {
          clearTimeout(timer);
          done = null;
          resolve();
        };
        const { msg, move } = part(p);
        send({ type: 'finish', ...msg }, move);
      });
    } catch (e) {
      console.warn('Piano picture:', e);
      if (done) done();
      return Promise.resolve();
    }
  };
  api.run = safe((on) => {
    if (!!on === running) return;
    running = !!on;
    if (running) {
      if (!since) since = performance.now();
      measure();
    }
    send({ type: 'run', on: running });
  });
  return api;
}
