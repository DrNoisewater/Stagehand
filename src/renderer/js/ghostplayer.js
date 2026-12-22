/**
 * Watch the ghost: its hands play the finished part on the Ghost Piano (vendor/ghostpiano, the user's design), in time
 * with the song. Opened from the Watch menu or the "ready" card (keys.js); it shows the same notes you hear, on the
 * same clock, and moves only when the song does. The falling notes and the sheet aren't drawn while it's up.
 *
 *   const p = createGhostPlayer(box, { onToggle, onFail })
 *   p.part({ notes, grid, chords, key, title, footer })   what to play
 *   p.frame(vis, { playing, speed, seconds, levels })     every frame: vis is the song's place as heard
 *   p.show(on)
 */
import { scripts, BASE, chordCells, lastAt } from './pianoghost.js';

const LEAD = 0.07; // seconds: a hand sets off this early, so the finger lands as the key goes down
const LET_GO = 0.06; // a key struck again comes up this long before
const SLOW = 11; // ms a picture may take before it's 30 a second instead of 60

/** The part as the scene takes it: a key struck again is let go first, so you see both strikes. */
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

export function createGhostPlayer(box, { onToggle, onFail = () => {} }) {
  let part = null;
  let scene = null;
  let opening = 0;
  let on = false;
  let fresh = true; // the next picture starts from nothing
  let last = { t: -1, playing: null, ms: 0, told: 0 };
  const P = { frames: 0, ms: 0, slow: 0, every: 1 };

  async function open() {
    const mine = ++opening;
    const cv = document.createElement('canvas');
    cv.className = 'pk-ghost';
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', 'A ghost’s hands playing the piano part');
    try {
      await scripts();
      const s = await globalThis.GhostPiano.create(cv, { base: `${BASE}art/`, onPlay: () => onToggle() });
      if (mine !== opening) return s.destroy(); // closed while the pictures loaded
      scene = s;
      cv.onmousemove = (e) => {
        const b = cv.getBoundingClientRect();
        const x = ((e.clientX - b.left) * 1416) / b.width + 60;
        const y = ((e.clientY - b.top) * 936) / b.height + 94;
        cv.style.cursor = x >= 1299 && x <= 1435 && y >= 969 && y <= 1010 ? 'pointer' : '';
      };
      box.replaceChildren(cv);
      give();
    } catch (e) {
      if (mine !== opening) return;
      console.warn('Ghost Piano:', e);
      onFail();
    }
  }
  function give() {
    if (!scene || !part) return;
    scene.reset({ stage: 'ready', title: part.title, footer: part.footer, key: part.key, canPlay: true, followScore: true });
    scene.setScore(part.list);
    fresh = true;
  }
  function close() {
    opening++;
    if (scene) scene.destroy();
    scene = null;
    box.replaceChildren();
  }

  /** Where the song is: the chord, the bar, the beat, how fast, how many notes so far. */
  function place(t, speed) {
    const { grid, chords, list } = part;
    const s = { speed: speed / 2, count: lastAt(part.starts, t) + 1 };
    const i = lastAt(part.beats, t);
    const a = grid.beatTimes[i];
    const b = grid.beatTimes[i + 1];
    if (a !== undefined && b > a) Object.assign(s, { bpm: (60 / Math.max(0.2, b - a)) * speed, bar: grid.barAt(grid.stepOf(t)) + 1 });
    const c = chords[lastAt(chords, t)];
    s.chord = c && list.length ? c.cells : null;
    return s;
  }
  const beatAt = (t) => {
    const B = part.grid.beatTimes;
    const i = lastAt(part.beats, t);
    return i < 0 || B[i + 1] === undefined ? 0 : i + (t - B[i]) / (B[i + 1] - B[i]);
  };

  return Object.defineProperties(P, Object.getOwnPropertyDescriptors({
    get scene() {
      return scene;
    },
    get on() {
      return on;
    },
    part({ notes, grid, chords, key, title, footer }) {
      const list = ghostNotes(notes);
      part = { title, footer, key, grid, list, starts: list.map((n) => ({ t: n.start })), beats: grid.beatTimes.map((t) => ({ t })), chords: (chords || []).map((c) => ({ t: grid.timeOf(c.k), cells: chordCells(c.name) })) };
      give();
    },
    frame(t, { playing, speed = 1, seconds = 0, levels }) {
      if (!scene || !on || !part) return;
      const ms = performance.now();
      const jumped = fresh || t < last.t - 0.03 || t - last.t > 0.4;
      if (!playing && !jumped && last.playing === false && t === last.t) return; // paused: the picture stays
      if (playing && !jumped && last.playing && ms - last.ms < 1000 / 30 - 2 && P.every === 2) return;
      const s = { time: t, paused: !playing, beat: beatAt(t), progress: seconds > 0 ? Math.max(0, Math.min(1, t / seconds)) : null };
      if (jumped || last.playing !== playing || ms - last.told > 90) {
        last.told = ms;
        Object.assign(s, place(t, speed), { levels: levels(), status: playing ? 'The ghost is playing' : 'Paused', playLabel: playing ? 'Pause' : 'Play' });
      }
      const near = jumped ? part.list.filter((n) => n.start < t + 1 && n.start + n.duration > t) : scene.window;
      s.hands = { left: handAt(near, 'left', t), right: handAt(near, 'right', t) };
      scene.update(s);
      scene.draw(ms / 1000, jumped);
      fresh = false;
      last = { ...last, t, playing, ms };
      const took = performance.now() - ms;
      P.frames++;
      P.ms += took;
      P.slow += (took - P.slow) / 30;
      if (P.frames > 60 && P.slow > SLOW) P.every = 2; // (a slow computer: the song comes first)
    },
    show(want) {
      if (want === on) return;
      on = want;
      last = { t: -1, playing: null, ms: 0, told: 0 };
      if (on) open();
      else close();
    },
  }));
}
