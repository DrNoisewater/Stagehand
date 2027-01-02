/**
 * Clues: how Encore helps without always being there. Stagehand is an old house and he knows it well. When he has
 * noticed something worth saying, he grins out of the dark beside the very thing it's about, and nothing else
 * happens: point at them and he steps out and tells you, look away and they close again.
 *
 * What he notices (each one is told once; closed on you twice, never again):
 *   a key you don't know: you've clicked something several times that has a key of its own
 *   the same bit again: you keep stopping or going back at one spot in a song
 *   too hard: piano or drums songs given up on early, three in a row
 *   an unused room: a keyboard is plugged in and you've never opened Piano
 *
 * Never while a song plays, never over a window, and never two within ten minutes.
 */
import { h } from './ui.js';
import { engine } from './stage.js';
import { state, on, setPage } from './store.js';
import { keysFor } from './shortcuts.js';
import { show as encore, level, busy } from './encore.js';
import { PEEK } from './peek.js';
import { mayTell, stuckAt } from './cluerules.js';

const KEY = 'stagehand.clues';
const STAY_MS = 22 * 1000; // how long the eyes stay open
const CLICKS = 4; // this many clicks on something with a key
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
};
const write = (m) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch (_) {}
};

/** [what you click, its key in shortcuts.js, what he calls it] */
const TAUGHT = [
  ['.go-key', 'goto', 'opens that box, from anywhere. Even in a song'],
  ['.hw-speed-chip', 'speed', 'slow a song down and speed it up. No menu needed'],
  ['.hw-play', 'play', 'starts and stops the song'],
  ['.hw-views [data-v="tab"]', 'tab', 'swaps to the tab and back'],
];

let eyes = null; // the pair that's open now
let waiting = null; // a clue that hasn't found its moment yet

/** Is this a moment for one: he's allowed, nothing plays, nothing is open, he isn't out already. */
const quiet = () => level() === 'key' && !engine.playing && !busy() && !document.hidden && !document.querySelector('.modal-backdrop, .jumpbox, .menu[role="menu"], .hw-ghost.on, .hw-syncbox:not([hidden]), .speed-pop');
const seen = (sel) => [...document.querySelectorAll(sel)].find((el) => el.getClientRects().length && el.getBoundingClientRect().right <= innerWidth + 2) || null;

/** clue: { id, at: a selector, text, options, acts } waits for its moment (a newer one takes its place). */
export function offer(clue) {
  if (mayTell(read(), clue.id, Date.now())) waiting = { ...clue, t: Date.now() };
}

function close(told) {
  if (!eyes) return;
  const { el, clue, timer } = eyes;
  clearTimeout(timer);
  eyes = null;
  el.classList.remove('open');
  setTimeout(() => el.remove(), 500);
  const m = read();
  m.told = { ...m.told, [clue.id]: told ? 2 : ((m.told || {})[clue.id] || 0) + 1 };
  m.last = Date.now();
  write(m);
}

function open(clue, near) {
  const el = h('button.clue', { type: 'button', 'aria-label': 'Encore has a tip', title: '', html: PEEK });
  document.body.append(el);
  const place = () => {
    const r = near.getBoundingClientRect();
    if (!r.width) return close(false);
    // tucked under its lower right corner, never off the screen
    el.style.left = `${Math.max(6, Math.min(innerWidth - 154, r.right - 60))}px`;
    el.style.top = `${Math.max(6, Math.min(innerHeight - 122, r.bottom - 12))}px`;
  };
  place();
  requestAnimationFrame(() => el.classList.add('open'));
  const tell = () => {
    if (!eyes || eyes.el !== el) return;
    close(true);
    encore({ near, aim: near, text: clue.text, options: clue.options || [{ label: 'Got it', cheer: true }], acts: clue.acts || ['whisper'], size: 0.7 });
  };
  let over = 0;
  el.onpointerenter = () => (over = setTimeout(tell, 280));
  el.onpointerleave = () => clearTimeout(over);
  el.onclick = tell;
  eyes = { el, clue, near, place, timer: setTimeout(() => close(false), STAY_MS) };
}

function look() {
  if (eyes) {
    if (!quiet() || !eyes.near.isConnected) close(false);
    else eyes.place();
    return;
  }
  if (!waiting || !quiet()) return;
  if (Date.now() - waiting.t > 20 * 60 * 1000) return void (waiting = null);
  const near = seen(waiting.at);
  if (!near || !mayTell(read(), waiting.id, Date.now())) return;
  const clue = waiting;
  waiting = null;
  open(clue, near);
}

// -------------------------------------------------------- what he notices --
let stops = [];
let song = null;
function stopped(at) {
  const w = window.__shHighway;
  if (!w || !w.open() || engine.loop || at < 3) return;
  if (w.songId() !== song) (song = w.songId()), (stops = []);
  stops.push({ at, t: Date.now() });
  if (stops.length > 24) stops.shift();
  const spot = stuckAt(stops, Date.now());
  if (spot === null || !w.again) return;
  stops = [];
  offer({ id: 'again', at: '.highway .hw-sections', text: 'That bit <em>again?</em> I can play it round and round, a little slower.', acts: ['beckon'], options: [{ label: 'Do it', cheer: true, go: () => w.again(spot) }, { label: 'Not now', alt: true }] });
}

/** A piano or drums song was left. done: how far it got (0 to 1); easier(): goes down to Easy. */
let early = 0;
export function leftSong({ done, level: lv, easier }) {
  if (!easier || lv === 'easy') return void (early = 0);
  early = done < 0.4 && done > 0.03 ? early + 1 : 0;
  if (early < 3) return;
  early = 0;
  offer({ id: 'easier', at: '.highway.hw-keys-on .hw-level-chip, .highway.hw-drums-on .hw-drums-chip', text: 'This door’s heavy. There’s a <em>lighter one</em>: the same song on Easy.', options: [{ label: 'Easy it is', cheer: true, go: easier }, { label: 'I like it heavy', alt: true }] });
}

/** Starts him watching (main.js, once). */
export function watch() {
  document.addEventListener('click', (e) => {
    if (!e.detail || !e.target.closest) return; // (pressed with a key: you know it)
    const hit = TAUGHT.find(([sel]) => e.target.closest(sel));
    if (!hit) return;
    const m = read();
    const [sel, id, what] = hit;
    m.clicks = { ...m.clicks, [id]: ((m.clicks || {})[id] || 0) + 1 };
    write(m);
    if (m.clicks[id] >= CLICKS) offer({ id: `key-${id}`, at: sel, text: `Psst. <em>${keysFor(id)}</em> ${what}.` });
  }, true);
  let was = false;
  engine.addEventListener('state', () => {
    if (was && !engine.playing) stopped(engine.position);
    was = engine.playing;
  });
  let pos = 0;
  engine.addEventListener('seek', () => {
    if (engine.position < pos - 1.5) stopped(pos);
    pos = engine.position;
  });
  // rooms you've been in
  const been = () => {
    const m = read();
    if (!(m.been || []).includes(state.page)) write({ ...m, been: [...(m.been || []), state.page] });
  };
  on('page', been);
  been();
  import('./midi.js').then(({ keyboard }) => {
    const plugged = () => keyboard.name && !(read().been || []).includes('piano') && offer({ id: 'piano-room', at: '.nav-section[data-page="piano"]', text: 'Somebody left a <em>keyboard</em> plugged in. The piano room’s open.', options: [{ label: 'Show me', cheer: true, go: () => setPage('piano') }, { label: 'Not now', alt: true }] });
    keyboard.addEventListener('change', plugged);
    setTimeout(plugged, 9000);
  }).catch(() => {});
  setInterval(() => {
    if (engine.playing) pos = engine.position;
    look();
  }, 700);
}
