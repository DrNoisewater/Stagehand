/**
 * The Ghost Piano on the piano's wait card (vendor/ghostpiano, the user's design), fed by the part being written:
 * what the arranger is doing, the singer's notes as they are read, and the chart at the place it has got to.
 * It only shows work that's happening anyway: no sound of its own, no listening or arranging done for the picture.
 *
 *   const g = createGhost(box, { onPlay, onReady })
 *   g.begin(jobId, state)          a new job: everything from the last one goes
 *   g.tell(jobId, state)           something changed (sparse)
 *   g.chart(jobId, src, key)       the band's chart: chords, bass, beats
 *   g.sung(jobId, piece)           a stretch of the singer's line, just read
 *   g.done(jobId, part)            the finished part, ready to play
 *   g.leave()                      the job isn't wanted any more
 *   g.show(on)
 *
 * The scene is made when it's first shown and closed when the card goes. One drawing loop, 30 pictures a second at
 * most, only while it's on screen. If the scene can't load, g.ok stays false and the card's plain progress line stays.
 */
import { partEvents } from './piano-arrange.js';

export const BASE = new URL('../vendor/ghostpiano/', import.meta.url).href;
const FPS = 30;
let loading = null; // the scene's two scripts, once
export const scripts = () =>
  (loading ||= import(`${BASE}ghost.js`)
    .then(() => import(`${BASE}session.js`))
    .catch((e) => ((loading = null), Promise.reject(e))));

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** The last item starting at or before t (list sorted by t), or -1. */
export function lastAt(list, t) {
  let a = 0;
  let b = list.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (list[m].t <= t) a = m + 1;
    else b = m;
  }
  return a - 1;
}

/** A chord's name on three valves: the letter, its sharp or flat, minor, and the number if there's room. */
export function chordCells(name) {
  const m = /^([A-G])([#♯b♭]?)(.*)$/.exec(String(name || '').trim());
  if (!m) return null;
  const cells = [m[1]];
  if (m[2]) cells.push(/[#♯]/.test(m[2]) ? '#' : 'b');
  const rest = m[3];
  if (/^(m(?!aj)|min|-)/i.test(rest) && !/^M/.test(rest)) cells.push('m');
  const num = /(\d)/.exec(rest.replace(/^(maj|min|sus|add|dim|aug|m)*/i, ''));
  if (num && cells.length < 3) cells.push(num[1]);
  while (cells.length < 3) cells.push(null);
  return cells.slice(0, 3);
}

/** A stretch of the singer's line as notes: the same key held for a tenth of a second or more. */
export function sungNotes(piece, seconds) {
  const { from, to, midi } = piece;
  const step = ((to - from) * seconds) / Math.max(1, midi.length);
  const out = [];
  let run = null;
  const end = (i) => {
    if (run && i - run.i >= Math.max(1, 0.095 / step)) out.push({ start: from * seconds + run.i * step, duration: (i - run.i) * step, midi: run.m, hand: 'right' });
    run = null;
  };
  for (let i = 0; i < midi.length; i++) {
    const v = midi[i];
    const m = Number.isFinite(v) && v >= 21 && v <= 108 ? Math.round(v) : null;
    if (run && run.m === m) continue;
    end(i);
    if (m !== null) run = { i, m };
  }
  end(midi.length);
  return out;
}

export function createGhost(box, { onPlay, onReady = () => {} } = {}) {
  const fresh = (job, state = {}) => ({ job, state: { stage: 'chart', progress: null, canPlay: false, followScore: true, time: 0, ...state }, score: [], cursor: 0, goal: 0, rate: 1, fed: 0, band: null, seq: 0 });
  let J = fresh(null);
  let scene = null;
  let canvas = null;
  let opening = 0; // counts the scenes asked for: one that arrives after the card went is thrown away
  let on = false;
  let raf = 0;
  let last = -Infinity;
  let stale = true; // something changed since the last picture
  const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const G = { ok: false, frames: 0, ms: 0 };

  // whatever goes wrong with the picture, the part goes on being written
  function broken(e) {
    console.warn('Ghost Piano:', e);
    G.failed = true;
    drop();
  }
  const safe = (fn) => (...a) => {
    try {
      return fn(...a);
    } catch (e) {
      broken(e);
    }
  };

  function open() {
    if (scene || G.failed || G.opening) return;
    G.opening = true;
    const mine = ++opening;
    const cv = document.createElement('canvas');
    cv.className = 'pk-ghost';
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', 'A piano part being written');
    scripts()
      .then(() => globalThis.connectGhostPiano(cv, { base: `${BASE}art/`, fps: FPS, onPlay: (id) => id === J.job && J.state.canPlay && onPlay(id) }))
      .then((s) => {
        if (mine !== opening) return s.close(); // the card went while the pictures loaded
        G.opening = false;
        scene = s;
        canvas = cv;
        cv.onmousemove = (e) => {
          const b = cv.getBoundingClientRect();
          const x = ((e.clientX - b.left) * 1416) / b.width + 60;
          const y = ((e.clientY - b.top) * 936) / b.height + 94;
          cv.style.cursor = J.state.canPlay && x >= 1299 && x <= 1435 && y >= 969 && y <= 1010 ? 'pointer' : '';
        };
        box.replaceChildren(cv);
        sync();
        G.ok = true;
        onReady(true);
        run();
      })
      .catch((e) => mine === opening && broken(e));
  }

  /** The scene takes on the job as it stands now (it may have started long before the pictures were in). */
  const sync = safe(() => {
    if (!scene || !J.job) return;
    J.seq = 0;
    scene.begin(J.job, { ...J.state });
    scene.piano.stop(); // drawn by the loop below, with the reading place kept moving
    if (J.score.length) scene.accept({ jobId: J.job, sequence: ++J.seq, score: J.score });
    stale = true;
  });
  const send = safe((state, append) => {
    Object.assign(J.state, state);
    if (append && append.length) J.score.push(...append);
    if (!scene) return;
    scene.accept({ jobId: J.job, sequence: ++J.seq, state, ...(append && append.length ? { append } : {}) });
    stale = true;
  });

  /** What the chart says at the place reached: the chord, the beat, the bar, how busy each part is. */
  function atCursor(t) {
    const b = J.band;
    if (!b) return {};
    const i = lastAt(b.beats, t);
    const beat = b.beats[i];
    const next = b.beats[i + 1];
    const c = b.chords[lastAt(b.chords, t)];
    const busy = (list) => clamp((lastAt(list, t) - lastAt(list, t - 2)) / 8, 0, 1); // strikes in the last two seconds
    const s = { levels: { guitar: busy(b.guitar), bass: busy(b.bass) } };
    if (beat && next) Object.assign(s, { bpm: 60 / Math.max(0.2, next.t - beat.t), beat: i + clamp((t - beat.t) / (next.t - beat.t), 0, 1), bar: beat.bar || null });
    if (c) s.chord = chordCells(c.name);
    return s;
  }

  let told = 0;
  const draw = safe((ms) => {
    // the reading place glides to where the reader has got to; it never runs ahead of it
    if (J.cursor < J.goal) {
      const dt = clamp((ms - last) / 1000, 0, 0.1);
      const from = J.cursor;
      J.cursor = Math.min(J.goal, J.cursor + dt * Math.max(1, J.rate, (J.goal - J.cursor) / 3));
      const state = { time: J.cursor };
      if (ms - told > 120) {
        told = ms;
        Object.assign(state, atCursor(J.cursor));
        const sung = J.score.filter((n) => n.hand === 'right' && n.start <= J.cursor && n.start + n.duration > J.cursor - 1);
        state.levels = { ...state.levels, voice: clamp(sung.reduce((a, n) => a + Math.min(n.duration, 1), 0), 0, 1) };
        state.speed = clamp((J.cursor - from) / Math.max(dt, 0.01) / 20, 0, 1);
      }
      send(state);
    }
    const down = J.state.followScore ? scene.piano.state.notes : [];
    scene.piano.state.peaks = down.slice(0, 4).map((n) => ({ midi: n.midi, level: 0.8 }));
    const t0 = performance.now();
    if (!(calm && calm.matches) || stale) scene.piano.draw(ms / 1000);
    stale = false;
    G.frames++;
    G.ms += performance.now() - t0;
  });
  function run() {
    if (raf || !scene || !on) return;
    const tick = (ms) => {
      raf = 0;
      if (!scene || !on) return;
      if (ms - last >= 1000 / FPS - 0.6) {
        draw(ms);
        last = ms;
      }
      if (scene && on) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  function halt() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }
  function drop() {
    halt();
    opening++;
    G.opening = false;
    if (scene) scene.close();
    if (canvas) canvas.remove();
    scene = canvas = null;
    if (G.ok) (G.ok = false), onReady(false);
  }

  return Object.defineProperties(G, Object.getOwnPropertyDescriptors({
    get job() {
      return J.job;
    },
    get state() {
      return J.state;
    },
    get live() {
      return !!raf;
    },
    get scene() {
      return scene;
    },
    begin(job, state) {
      J = fresh(job, state);
      last = told = -Infinity;
      sync();
    },
    tell(job, state) {
      if (job && job === J.job) send(state);
    },
    chart: safe((job, src, key) => {
      if (job !== J.job) return;
      const bass = partEvents(src.bass);
      const comp = src.rhythm || src.lead;
      let bar = 0;
      J.band = {
        beats: (src.beats || (comp && comp.beats) || []).filter((b) => Number.isFinite(b.t)).map((b) => ({ t: b.t, bar: b.m >= 0 ? ++bar : bar })),
        chords: ((comp && comp.chordEvents) || []).map((c) => ({ t: c.t, name: ((comp.chords || [])[c.chord] || {}).name })).filter((c) => c.name),
        guitar: partEvents(comp),
        bass,
        left: bass.length ? bass : partEvents(comp).filter((e) => e.low < 60), // (no bass charted: the guitar's low notes)
        // how many of the tune's notes belong to the song's key (the match meter)
        scale: key ? new Set((key.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]).map((x) => (key.tonic + x) % 12)) : null,
      };
      send({ key: (key && key.name) || null, ...atCursor(0), chord: null });
    }),
    sung: safe((job, piece) => {
      if (job !== J.job || !piece || !piece.midi || !piece.midi.length || !(piece.to > piece.from)) return;
      const seconds = (piece.midi.length * 0.05) / (piece.to - piece.from); // (20 readings a second: rmvpe.js)
      const t0 = piece.from * seconds;
      const t1 = piece.to * seconds;
      const notes = sungNotes(piece, seconds);
      // under the singer: the chart's own low notes there
      for (const e of (J.band && J.band.left) || []) if (e.t >= t0 && e.t < t1 && e.low >= 21) notes.push({ start: e.t, duration: Math.max(0.12, Math.min(2, e.end - e.t)), midi: e.low, hand: 'left' });
      notes.sort((a, b) => a.start - b.start);
      const now = performance.now();
      // about as long as the last stretch took to read, so it's just there when the next one lands
      if (J.fed) J.rate = clamp((t1 - t0) / Math.max(0.3, (now - J.fed) / 1000), 1, 60);
      else J.rate = 8;
      J.fed = now;
      J.goal = t1;
      const tune = [...J.score, ...notes].filter((n) => n.hand === 'right');
      const scale = J.band && J.band.scale;
      send({ count: J.score.length + notes.length, match: scale && tune.length ? tune.filter((n) => scale.has(n.midi % 12)).length / tune.length : null }, notes);
    }),
    /** The finished part: its own notes, chords and key, from the top, ready to play. */
    done: safe((job, { notes, key, chords }) => {
      if (job !== J.job) return;
      J.score = notes.filter((n) => Number.isInteger(n.midi) && n.midi >= 21 && n.midi <= 108 && n.d > 0).map((n) => ({ start: n.t, duration: n.d, midi: n.midi, hand: n.hand === 'L' ? 'left' : 'right' }));
      J.cursor = J.goal = 0;
      Object.assign(J.state, { stage: 'ready', title: null, progress: 1, status: null, canPlay: true, followScore: false, time: 0, notes: [], peaks: [], spectrum: [], levels: { voice: 0, guitar: 0, bass: 0 }, speed: 0, count: J.score.length, key, chord: chordCells(chords && chords[0] && chords[0].name), bar: 1 });
      sync();
    }),
    /** It went wrong: the real reason, and nothing left lit. */
    fail(job, why) {
      if (job !== J.job) return;
      J.score = [];
      J.cursor = J.goal = 0;
      Object.assign(J.state, { stage: 'error', title: null, status: null, footer: why, progress: null, canPlay: false, followScore: false, notes: [], peaks: [], spectrum: [], levels: { voice: 0, guitar: 0, bass: 0 }, speed: 0, count: null, chord: null });
      sync();
    },
    show(want) {
      want = !!want;
      if (want === on) return;
      on = want;
      if (on) {
        G.failed = false;
        open();
        run();
      } else drop(); // (the pictures stay in the browser's own cache: opening it again is quick)
    },
    /** The job isn't wanted any more: anything still arriving for it is ignored. */
    leave() {
      J = fresh(null);
    },
  }));
}
