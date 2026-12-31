/**
 * 4.37: the App tour. Encore walks you round the real app: he opens each part of Stagehand,
 * glides over to the thing he's talking about, points at it (a glowing ring round it) and says
 * what it's for in a line or two. Next, Back, Read more (the detailed page in Getting started)
 * and End tour. Started from Settings (About and help), the end of Getting started, or Encore's
 * What now? › Show me around. Getting started itself is only the basics.
 */
import { h } from './ui.js';
import { setPage, setView } from './store.js';
import { show, hide, setTouring, aimAt } from './encore.js';

const STOPS = [
  { at: null, acts: ['wave'], text: 'Let me show you around. A quick lap of the app, about two minutes. <em>Next</em> when you’re ready.' },
  { go: () => setView({ kind: 'all' }), at: '.nav-section[data-page="songs"]', acts: ['beckon'], more: 'Songs', text: '<em>Songs</em>: everything you own. Click one to hear it, double-click to play along. Every song has Lead, Rhythm, Bass, Sing and Karaoke buttons.' },
  { go: () => setView({ kind: 'all' }), at: '.titlebar .search', acts: ['nod'], text: '<em>Search</em> from anywhere: songs, artists, albums, even tunings. Ctrl+F, and it forgives typos.' },
  { go: () => setPage('coach'), at: '.nav-section[data-page="coach"]', acts: ['conduct'], more: 'Coach', text: '<em>Coach</em>: ten minutes a day, the sections that cost you notes, songs like the ones you’ve mastered, and <em>lessons</em> for every technique.' },
  { go: () => setPage('play'), at: ['#page-play .slots', '.nav-section[data-page="play"]'], acts: ['headbang'], more: 'Jam', text: '<em>Jam</em>: no song, just you. Tones on keys 1 to 0, the tuner, the Drop, drums and a looper. J for full screen.' },
  { go: () => setPage('tones'), at: ['.tw-create', '.nav-section[data-page="tones"]'], acts: ['laugh'], more: 'Tones and Gear', text: '<em>Tones</em>: build your own on a real-looking pedalboard, or pick a ready-made sound on the MX-50.' },
  { go: () => setPage('gear'), at: '.nav-section[data-page="gear"]', acts: ['fistpump'], more: 'Lab pedals', text: '<em>Gear</em>: every amp, cabinet and pedal, with knobs that turn. And <em>Lab pedals</em>: nearly sixty strange ones.' },
  { go: () => setPage('progress'), at: '.nav-section[data-page="progress"]', acts: ['bow'], more: 'Progress', text: '<em>Progress</em>: levels, streaks, trophies, and how every song and section is going.' },
  { go: () => setView({ kind: 'discover', id: 'search' }), at: '.nav-section[data-page="discover"]', acts: ['spin'], more: 'Discover', text: '<em>Discover</em>: find songs, see what you’re missing, keep a Wanted list. The Roadie fetches them for you.' },
  { go: () => setPage('greenroom'), at: '.nav-section[data-page="greenroom"]', acts: ['wave'], more: 'Backstage', text: '<em>Backstage</em>: record clips of yourself, show them off, and try other players’ tones.' },
  { go: () => setPage('karaoke'), at: ['.nav-item[data-kind="karaoke"]', '.nav-section[data-page="songs"]'], acts: ['sing'], more: 'Sing and Karaoke', text: '<em>Karaoke</em> and <em>Sing</em>: any microphone, auto-tune, and some very silly voices.' },
  { at: '#btn-settings', acts: ['nod'], more: 'Looks', text: '<em>Settings</em>: your guitar, real amps, a piano keyboard, the Quest headset, the look of the app, and how often I turn up.' },
  { at: '#btn-settings', acts: ['beckon'], text: 'Stuck? <em>Getting started</em> is in <em>Settings › About and help</em>: the basics, and <em>Read more</em> on everything.' },
  { at: '.enc-home', acts: ['bow'], text: 'And that’s where I live. See <em>my grin</em> in the dark? Point at it. I only turn up when I know something. Enjoy the show.' },
];

let T = null; // { i, ring, raf }

const find = (at) => [].concat(at || []).map((sel) => document.querySelector(sel)).find((el) => el && el.getClientRects().length) || null;

function ring(el) {
  if (!T.ring) {
    T.ring = h('div.tour-ring', { 'aria-hidden': 'true' });
    document.body.append(T.ring);
  }
  T.el = el;
  T.ring.hidden = !el;
  const follow = () => {
    if (!T) return;
    // the menu redraws when the page changes: find the thing again
    if (T.el && !T.el.isConnected) {
      T.el = find(STOPS[T.i].at);
      if (T.el) aimAt(T.el);
    }
    if (T.el && T.el.isConnected) {
      const r = T.el.getBoundingClientRect();
      Object.assign(T.ring.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` });
    }
    T.raf = requestAnimationFrame(follow);
  };
  cancelAnimationFrame(T.raf);
  follow();
}

function stop(i) {
  if (!T) return;
  T.i = Math.max(0, Math.min(STOPS.length - 1, i));
  const s = STOPS[T.i];
  try {
    if (s.go) s.go();
  } catch (_) {}
  // the page needs a moment to draw before there's something to point at
  setTimeout(() => {
    if (!T || T.i !== i) return;
    const el = find(s.at);
    ring(el);
    const last = T.i === STOPS.length - 1;
    const options = [last ? { label: 'Finish', cheer: true, go: endTour } : { label: 'Next', stay: true, go: () => stop(T.i + 1) }];
    if (T.i > 0) options.push({ label: 'Back', alt: true, stay: true, go: () => stop(T.i - 1) });
    if (s.more) options.push({ label: 'Read more', alt: true, go: () => readMore(s.more) });
    if (!last) options.push({ label: 'End tour', alt: true, go: endTour });
    const count = T.i > 0 ? ` <small>${T.i}/${STOPS.length - 1}</small>` : '';
    const args = { force: true, text: s.text + count, acts: s.acts, options, size: 0.8 };
    if (el) Object.assign(args, { near: el, aim: el });
    else Object.assign(args, { near: { x: Math.max(20, innerWidth / 2 - 120), y: Math.max(60, innerHeight / 2 - 190) } });
    show(args);
  }, s.go ? 450 : 50);
}

function readMore(title) {
  endTour({ quiet: true });
  import('./guide.js').then((g) => g.openGuideAt(title));
}

export function endTour({ quiet = false } = {}) {
  if (!T) return;
  cancelAnimationFrame(T.raf);
  if (T.ring) T.ring.remove();
  T = null;
  setTouring(false);
  window.removeEventListener('encore-hide', onSentAway);
  if (!quiet) hide();
}
// sent away with the × on his bubble: the tour's over
function onSentAway() {
  if (T) endTour({ quiet: true });
}

export async function startTour() {
  // a song playing keeps him away: pause it first
  try {
    const stage = await import('./stage.js');
    if (stage.engine.playing) stage.toggle();
  } catch (_) {}
  if (T) endTour({ quiet: true });
  T = { i: 0, ring: null, raf: 0, el: null };
  setTouring(true);
  window.addEventListener('encore-hide', onSentAway);
  stop(0);
}
