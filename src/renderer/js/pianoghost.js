/**
 * The Ghost Piano on the piano's wait card (vendor/ghostpiano, the user's design), fed by the part being written.
 * 4.62.1: its hands play a first draft of the part (written from the chart alone, in a moment) at the song's own
 * speed, from the first second to the last. The singer's notes take their place in it as they are read, always
 * further on than you can see. (Its hands used to follow the reader: still for a while, then a rush.) No sound.
 *
 *   const g = createGhost(box, { onPlay, onReady })
 *   g.begin(jobId, state)          a new job: everything from the last one goes
 *   g.tell(jobId, state)           something changed (sparse)
 *   g.chart(jobId, src, key, draft)  the band's chart (chords, bass, beats) and the draft its hands play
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
const SEEN = 3; // seconds either side of the hands that are on the paper roll: nothing there changes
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

const LEAD = 0.07; // seconds: a hand sets off this early, so the finger lands as the key goes down
const LET_GO = 0.06; // a key struck again comes up this long before

/** A part as the scene takes it: a key struck again is let go first, so you see both strikes. */
export function ghostNotes(notes) {
  const next = new Map();
  const out = [];
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i];
    if (!Number.isInteger(n.midi) || n.midi < 21 || n.midi > 108 || !(n.d > 0)) continue;
    const again = next.get(n.midi);
    const d = again === undefined ? n.d : Math.min(n.d, Math.max(0.03, again - LET_GO - n.t));
    next.set(n.midi, n.t);
    out.push({ start: n.t, duration: Math.max(0.03, d), midi: n.midi, hand: n.hand === 'L' ? 'left' : 'right', velocity: Math.min(1, (n.vel || (n.hand === 'L' ? 78 : 92)) / 127) });
  }
  return out.reverse();
}

/** The keys one hand is on, or is just about to land on, at t. */
export function handAt(list, hand, t, lead = LEAD) {
  let to = t;
  for (const n of list) if (n.hand === hand && n.start > t && n.start <= t + lead) to = to === t ? n.start : Math.min(to, n.start);
  return list.filter((n) => n.hand === hand && n.start <= to && n.start + n.duration > to);
}

/**
 * The draft with what was just read of the singer in it: where they sing, the right hand has their notes instead of
 * the draft's. at: where the hands are; what's on the paper around them stays as it is.
 */
export function withSinger(score, sung, at) {
  const far = (n) => n.start > at + SEEN || n.start + n.duration < at - SEEN;
  const put = sung.filter(far);
  if (!put.length) return score;
  const lines = []; // from the first note of a line to the end of its last
  for (const n of put) {
    const l = lines[lines.length - 1];
    if (l && n.start - l[1] < 1.5) l[1] = n.start + n.duration;
    else lines.push([n.start, n.start + n.duration]);
  }
  const kept = score.filter((n) => n.hand === 'left' || !far(n) || !lines.some(([a, b]) => n.start < b && n.start + n.duration > a));
  return [...kept, ...put].sort((a, b) => a.start - b.start);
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
  const fresh = (job, state = {}) => ({ job, state: { stage: 'chart', progress: null, canPlay: false, followScore: true, time: 0, ...state }, score: [], cursor: 0, first: 0, end: 0, heard: [], lift: null, band: null, seq: 0 });
  let spot = null; // where the hands were when the last job went: the same song's next one carries on from there
  const songOf = (job) => String(job).replace(/:\d+$/, '');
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
  // the card's plain moving bar stays until there's something to see here: hands with notes to play, or what went wrong
  let seen = false;
  const look = () => {
    const is = !!scene && (J.score.length > 0 || J.state.stage === 'error');
    if (is !== seen) onReady((seen = is));
  };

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
        look();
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
    look();
  });
  const send = safe((state, score) => {
    Object.assign(J.state, state);
    if (score) J.score = score;
    if (!scene) return;
    scene.accept({ jobId: J.job, sequence: ++J.seq, state, ...(score ? { score } : {}) });
    stale = true;
    look();
  });

  /** What the chart says where the hands are: the chord, the beat, the bar, how busy each part is. */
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
    // the hands play on at the song's own speed, whatever the reader is doing; at the end, from the top again
    if (J.state.followScore && J.score.length && !(calm && calm.matches)) {
      J.cursor += clamp((ms - last) / 1000, 0, 0.2) || 0; // (a hitch is a hitch: it never hurries to catch up)
      if (J.cursor > J.end) J.cursor = J.first;
      const t = J.cursor;
      const near = scene.piano.window;
      const state = { time: t, hands: { left: handAt(near, 'left', t), right: handAt(near, 'right', t) } };
      const here = atCursor(t);
      if (here.beat !== undefined) state.beat = here.beat; // (every picture, so the metronome swings evenly)
      if (ms - told > 120) {
        told = ms;
        const tune = J.heard.filter((n) => n.start <= t && n.start + n.duration > t - 1);
        Object.assign(state, here, { speed: 0.5, levels: { ...here.levels, voice: clamp(tune.reduce((x, n) => x + Math.min(n.duration, 1), 0), 0, 1) } });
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
    G.ok = false;
    look();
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
      look();
    },
    tell(job, state) {
      if (job && job === J.job) send(state);
    },
    chart: safe((job, src, key, draft = []) => {
      if (job !== J.job) return;
      const comp = src.rhythm || src.lead;
      let bar = 0;
      J.band = {
        beats: (src.beats || (comp && comp.beats) || []).filter((b) => Number.isFinite(b.t)).map((b) => ({ t: b.t, bar: b.m >= 0 ? ++bar : bar })),
        chords: ((comp && comp.chordEvents) || []).map((c) => ({ t: c.t, name: ((comp.chords || [])[c.chord] || {}).name })).filter((c) => c.name),
        guitar: partEvents(comp),
        bass: partEvents(src.bass),
        // how many of the tune's notes belong to the song's key (the match meter)
        scale: key ? new Set((key.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]).map((x) => (key.tonic + x) % 12)) : null,
      };
      const score = ghostNotes(draft);
      if (score.length) {
        J.first = Math.max(0, score[0].start - 1);
        J.end = score.reduce((a, n) => Math.max(a, n.start + n.duration), 0) + 1;
        J.cursor = spot && spot.song === songOf(job) && spot.at < J.end ? Math.max(J.first, spot.at) : J.first;
      }
      send({ key: (key && key.name) || null, ...atCursor(J.cursor), time: J.cursor, followScore: true }, score);
    }),
    sung: safe((job, piece) => {
      if (job !== J.job || !piece || !piece.midi || !piece.midi.length || !(piece.to > piece.from)) return;
      const notes = sungNotes(piece, (piece.midi.length * 0.05) / (piece.to - piece.from)); // (20 readings a second: rmvpe.js)
      if (!notes.length) return;
      // a low voice is played an octave up, clear of the left hand (as the arranger does)
      if (J.lift === null) J.lift = notes.map((n) => n.midi).sort((a, b) => a - b)[notes.length >> 1] < 60 ? 12 : 0;
      for (const n of notes) n.midi += J.lift;
      J.heard.push(...notes);
      const scale = J.band && J.band.scale;
      send({ count: J.heard.length, match: scale ? J.heard.filter((n) => scale.has(n.midi % 12)).length / J.heard.length : null }, withSinger(J.score, notes, J.cursor));
    }),
    /** The finished part: its own notes, chords and key, from the top, ready to play. */
    done: safe((job, { notes, key, chords }) => {
      if (job !== J.job) return;
      J.score = ghostNotes(notes);
      J.cursor = 0;
      spot = null;
      Object.assign(J.state, { stage: 'ready', title: null, progress: 1, status: null, canPlay: true, followScore: false, time: 0, hands: null, notes: [], peaks: [], spectrum: [], levels: { voice: 0, guitar: 0, bass: 0 }, speed: 0, count: J.score.length, key, chord: chordCells(chords && chords[0] && chords[0].name), bar: 1 });
      sync();
    }),
    /** It went wrong: the real reason, and nothing left lit. */
    fail(job, why) {
      if (job !== J.job) return;
      J.score = [];
      J.cursor = 0;
      spot = null;
      Object.assign(J.state, { stage: 'error', title: null, status: null, footer: why, progress: null, canPlay: false, followScore: false, hands: null, notes: [], peaks: [], spectrum: [], levels: { voice: 0, guitar: 0, bass: 0 }, speed: 0, count: null, chord: null });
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
      if (J.job && J.score.length && J.state.followScore) spot = { song: songOf(J.job), at: J.cursor };
      J = fresh(null);
      look();
    },
  }));
}
