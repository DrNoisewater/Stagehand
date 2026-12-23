/**
 * 4.61: hear a piece of sheet music before you pick it. It plays right on its card in the piano's own sound, its real
 * notes running by; a strip along the bottom shows the whole piece, and a click there jumps. One plays at a time, and
 * the keys on the Piano page light up along with it (onKey). Used by pianolibrary.js.
 */
import { api } from './api.js';
import { engine } from './stage.js';
import { pianoSound } from './pianosound.js';
import { h, toast } from './ui.js';

const AHEAD = 0.45; // seconds of notes handed to the sound path at a time
const SPAN = 7; // seconds of notes on the card
let cur = null; // { id, notes, secs, t0 (the audio clock where the piece starts), i, live, down }
let wanted = 0;
let onKey = null;
const watchers = new Set();

export const listeningTo = () => (cur ? cur.id : null);
/** fn(id or null) whenever what's playing changes. */
export const onListen = (fn) => watchers.add(fn);
/** fn(midi, hand or null): a key goes down (hand 0 left, 1 right) or comes up (null). */
export const setKeyLight = (fn) => (onKey = fn);
const say = () => watchers.forEach((fn) => fn(cur ? cur.id : null));

/** Every note in seconds; the pedal keeps notes ringing as it would on the piano. */
function timed(piece) {
  const tempo = piece.tempo.length ? piece.tempo : [[0, 100]];
  const at = [];
  let s = 0;
  tempo.forEach(([k], i) => {
    if (i) s += ((k - tempo[i - 1][0]) / piece.div) * (60 / tempo[i - 1][1]);
    at.push(s);
  });
  const sec = (k) => {
    let i = tempo.length - 1;
    while (i > 0 && tempo[i][0] > k) i--;
    return at[i] + ((k - tempo[i][0]) / piece.div) * (60 / tempo[i][1]);
  };
  const feet = (piece.pedals || []).map(([k, len]) => [k, k + len]);
  const out = [];
  const N = piece.notes;
  for (let i = 0; i + 4 < N.length; i += 5) {
    const end = N[i] + N[i + 1];
    const foot = feet.find((f) => f[0] < end && f[1] > end);
    const t = sec(N[i]);
    out.push({ t, d: sec(end) - t, ring: Math.min(6, sec(foot ? foot[1] : end) - t), m: N[i + 2], hand: N[i + 3], v: N[i + 4] });
  }
  out.sort((a, b) => a.t - b.t);
  const first = out.length ? out[0].t : 0; // (straight in: no waiting through an empty start)
  for (const n of out) n.t -= first;
  return out;
}

function hush() {
  if (!cur) return;
  for (const x of cur.live) x.stop();
  cur.live = [];
  for (const m of cur.down.keys()) onKey && onKey(m, null);
  cur.down.clear();
}
export function stopListening() {
  wanted++;
  if (!cur) return;
  hush();
  clearInterval(cur.timer);
  cancelAnimationFrame(cur.raf);
  cur = null;
  say();
}

export async function listen(p) {
  stopListening();
  const me = wanted;
  try {
    const [piece, ctx] = await Promise.all([api.pieces.get(p.id), pianoSound.songReady()]);
    if (me !== wanted) return;
    if (!ctx) throw new Error('The speakers aren’t ready. Try again in a moment.');
    if (engine.playing) engine.pause();
    const notes = timed(piece);
    if (!notes.length) throw new Error('This piece has no notes.');
    const pitch = notes.map((n) => n.m);
    cur = { id: p.id, ctx, notes, secs: Math.max(...notes.map((n) => n.t + n.d)), lo: Math.min(...pitch) - 2, hi: Math.max(...pitch) + 2, t0: ctx.currentTime + 0.12, i: 0, live: [], down: new Map() };
    cur.timer = setInterval(feed, 120);
    feed();
    say();
    cur && frame();
  } catch (err) {
    if (me === wanted) toast({ title: 'Couldn’t play it', message: err.message, kind: 'err' });
  }
}
/** Jumps to a part of the piece (0–1). */
export function seekListening(f) {
  if (!cur) return;
  hush();
  const t = Math.max(0, Math.min(0.995, f)) * cur.secs;
  cur.t0 = cur.ctx.currentTime + 0.06 - t;
  cur.i = cur.notes.findIndex((n) => n.t >= t - 0.02);
  if (cur.i < 0) cur.i = cur.notes.length;
  feed();
}
function feed() {
  const c = cur;
  if (!c) return;
  if (engine.playing || engine.ctx !== c.ctx) return stopListening(); // a song started
  const now = c.ctx.currentTime;
  while (c.i < c.notes.length && c.t0 + c.notes[c.i].t < now + AHEAD) {
    const n = c.notes[c.i++];
    const from = Math.max(now, c.t0 + n.t);
    const x = pianoSound.playAt(n.m, n.v, from, from + Math.max(0.05, n.ring));
    if (x) c.live.push(Object.assign(x, { end: from + n.ring + 2 }));
  }
  c.live = c.live.filter((x) => x.end > now);
  if (now - c.t0 > c.secs + 1.2) stopListening();
}

// ---- the picture on the card
const canvas = h('canvas.pl-roll', { 'aria-hidden': 'true' });
const seek = h('button.pl-seek', { type: 'button', 'aria-label': 'Jump to another part', title: 'Click to jump' });
const map = h('canvas', { 'aria-hidden': 'true' });
seek.append(map);
seek.onclick = (e) => {
  e.stopPropagation();
  const r = seek.getBoundingClientRect();
  if (e.clientX || e.clientY) seekListening((e.clientX - r.left) / r.width);
};
seek.onkeydown = (e) => {
  const by = e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : 0;
  if (!by || !cur) return;
  e.preventDefault();
  e.stopPropagation();
  seekListening((cur.ctx.currentTime - cur.t0 + by) / cur.secs);
};
/** The moving picture, to put on the card of the piece that's playing. */
export const listenView = () => [canvas, seek];

function size(cv) {
  const k = window.devicePixelRatio || 1;
  const w = Math.round(cv.clientWidth * k);
  const ht = Math.round(cv.clientHeight * k);
  if (w && (cv.width !== w || cv.height !== ht)) {
    cv.width = w;
    cv.height = ht;
    return true;
  }
  return false;
}
function frame() {
  const c = cur;
  if (!c) return;
  c.raf = requestAnimationFrame(frame);
  const t = c.ctx.currentTime - c.t0;
  // the keys that are down
  const now = new Map();
  for (let i = 0; i < c.notes.length && c.notes[i].t <= t; i++) {
    const n = c.notes[i];
    if (n.t + Math.max(0.08, n.d - 0.03) > t) now.set(n.m, n.hand);
  }
  if (onKey) {
    for (const m of c.down.keys()) if (!now.has(m)) onKey(m, null);
    for (const [m, hand] of now) if (!c.down.has(m)) onKey(m, hand);
  }
  c.down = now;
  if (!canvas.isConnected) return;
  size(canvas);
  const g = canvas.getContext('2d');
  const { width: W, height: H } = canvas;
  g.clearRect(0, 0, W, H);
  const x0 = W * 0.28; // now
  const px = W / SPAN;
  const foot = 14 * (window.devicePixelRatio || 1); // (the strip along the bottom)
  const row = (H - foot) / (c.hi - c.lo);
  const thick = Math.max(2.5, Math.min(row * 1.7, H * 0.07));
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillRect(x0 - 1, 0, 2, H - foot);
  for (const n of c.notes) {
    const x = x0 + (n.t - t) * px;
    if (x > W) break;
    const w = Math.max(thick, n.d * px - 1.5);
    if (x + w < 0) continue;
    const y = (c.hi - n.m) * row;
    const lit = n.t <= t && n.t + n.d > t;
    g.shadowBlur = lit ? thick * 2.4 : 0;
    g.shadowColor = '#fff';
    g.fillStyle = lit ? '#fff' : n.hand ? `rgba(255,255,255,${n.t > t ? 0.82 : 0.4})` : `rgba(255,226,140,${n.t > t ? 0.7 : 0.35})`;
    g.beginPath();
    g.roundRect(x, y - thick / 2, w, thick, thick / 2);
    g.fill();
  }
  g.shadowBlur = 0;
  if (size(map) || c.drawn !== c.id) {
    c.drawn = c.id;
    const m = map.getContext('2d');
    m.clearRect(0, 0, map.width, map.height);
    m.fillStyle = '#fffb';
    for (const n of c.notes) m.fillRect((n.t / c.secs) * map.width, ((c.hi - n.m) / (c.hi - c.lo)) * (map.height - 2), Math.max(1, (n.d / c.secs) * map.width), 1.5);
  }
  seek.style.setProperty('--at', `${Math.min(100, Math.max(0, (t / c.secs) * 100)).toFixed(2)}%`);
}
