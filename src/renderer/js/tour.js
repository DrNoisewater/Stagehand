/**
 * 4.75: the App tour, as a newspaper. Six stops: the torn page on the left names what the app does,
 * the big picture on the right shows the one that's ringed. "Take me there" steps aside and opens the
 * real place, with a torn note to come back by; staying there earns a stamp. It ends on the last page:
 * the whole bill, and the stamps so far. The words are in tourstops.js, the look in css/tour.css.
 * Designed at 1280 × 800 and scaled to the window; a wide window gets more picture.
 * Started from Settings (About and help), the end of Getting started, Go to, or Encore.
 */
import { h } from './ui.js';
import { state, setPage, setView, on } from './store.js';
import { setTouring, hide } from './encore.js';
import { STOPS, BILL } from './tourstops.js';

const KEEP = 'stagehand.tour';
const BAR = 88; // the bar of stops at the bottom
const STAY = 2500; // how long a visit takes to earn its stamp
const EACH = 1600; // how long each feature stays lit
const ROT = [-11, 8, -6, 12, -9, 7];
// where a full picture sits: left, top, width, height (the page covers the first 528)
const PLACE = { 'pic-vr': [205, 0, 1280, 712], 'road-parts': [4, 0, 1280, 712], 'road-speed': [4, 0, 1280, 712], 'road-drums': [340, 0, 1074, 604], 'road-sing': [430, 0, 1100, 619] };
const ASPECT = { 'page-looks': 16 / 9, 'page-goto': 16 / 9 };
const RING = '<svg class="trx-ring" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d="M58 3C28 1 2 8 2 21s24 17 50 17 46-8 46-19C97 7 70 1 36 6" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>';

const src = (name) => `art/tour/${name}.webp`;
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let T = null;
let got = STOPS.map(() => false);

function readStamps() {
  try {
    const kept = JSON.parse(localStorage.getItem(KEEP));
    if (kept && Array.isArray(kept.got)) got = STOPS.map((_, i) => !!kept.got[i]);
  } catch (_) {}
}
function keepStamps() {
  try {
    localStorage.setItem(KEEP, JSON.stringify({ got }));
  } catch (_) {}
}

// ---------------------------------------------------------------- pieces --
const stamp = (i, size, fs, rot = -10) =>
  h('div.trx-stamp', { style: { width: `${size}px`, height: `${size}px`, transform: `rotate(${rot}deg)` } },
    h('span', { 'aria-hidden': 'true', text: '★' }),
    h('b', { style: { fontSize: `${fs}px` }, text: STOPS[i].word }),
    h('span', { 'aria-hidden': 'true', text: '★' }));
const notYet = (size) => h('div.trx-notyet', { style: { width: `${size}px`, height: `${size}px` } }, h('span', { text: 'NOT YET' }));
const button = (cls, text, onclick, extra = {}) => h(`button.${cls}`, { type: 'button', text, onclick, ...extra });

function headline(stop) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const rows = stop.head.map(([words, size, wide], k) => {
    const y = stop.head.length === 1 ? Math.round(83 + size * 0.36) : k === 0 ? 78 : 164;
    return `<text x="0" y="${y}" textLength="460" lengthAdjust="spacingAndGlyphs" style="font-size:${size}px;font-stretch:${wide}%">${esc(words)}</text>`;
  });
  return h('h1.trx-head', { html: `<svg viewBox="0 0 460 166" width="460" height="166" role="img" aria-label="${esc(stop.short)}">${rows.join('')}</svg>` });
}

/** A name on the bill, with the marker ring round it when it's the one. */
function billName(name, size, wide, pick, go) {
  const b = button('trx-name', name, go || pick, { style: { fontSize: `${size}px`, fontStretch: `${wide}%` } });
  b.addEventListener('mouseenter', pick);
  b.addEventListener('focus', pick);
  return b;
}
function ringName(all, at) {
  all.forEach((b, k) => {
    const on = k === at;
    if (on === (b.getAttribute('aria-current') === 'true')) return;
    b.setAttribute('aria-current', String(on));
    b.querySelector('.trx-ring')?.remove();
    if (on) b.insertAdjacentHTML('beforeend', RING);
  });
}
const billRow = (names, star) => {
  const row = h('div.trx-row');
  names.forEach((b, i) => {
    if (i) row.append(h('span.trx-star', { 'aria-hidden': 'true', text: star }));
    row.append(b);
  });
  return row;
};
/** A row too long for the page gets smaller letters. */
function fitRow(row, room) {
  const names = [...row.querySelectorAll('.trx-name')];
  for (let pass = 0; pass < 3; pass++) {
    const wide = [...row.children].reduce((a, c) => a + c.offsetWidth, 0) + 4 * (row.children.length - 1);
    if (wide <= room) return;
    for (const b of names) b.style.fontSize = `${Math.floor(parseFloat(b.style.fontSize) * (room / wide))}px`;
  }
}

// ---------------------------------------------------------------- layout --
function layout() {
  if (!T) return;
  const full = document.documentElement.dataset.win === 'full';
  const bar = document.querySelector('.titlebar');
  const top = full || !bar ? 0 : Math.round(bar.getBoundingClientRect().height);
  const w = innerWidth;
  const ht = innerHeight - top;
  const s = Math.min(ht / 800, w / 1280);
  T.s = s;
  T.W = Math.round(w / s);
  T.H = Math.round(ht / s);
  T.root.style.top = `${top}px`;
  Object.assign(T.frame.style, { width: `${T.W}px`, height: `${T.H}px`, transform: `scale(${s})` });
  if (T.mode === 'stop') placePictures();
}

function placePictures() {
  const { W, H } = T;
  const high = H - BAR;
  for (const [name, el] of T.layers) {
    let box;
    if (name.startsWith('page-')) {
      const asp = ASPECT[name] || 1296 / 778;
      const pw = Math.min(W - 528 - 62, 980, (high - 100) * asp);
      const ph = pw / asp;
      box = [(528 + W) / 2 - (pw + 20) / 2 + 5, (high - ph - 20) / 2 - 24, pw + 20, ph + 20];
    } else {
      const [l, t, w, ht] = PLACE[name] || [280, 0, 1280, 712];
      const extra = W - 1280;
      const left = Math.min(Math.max(480, l), l + extra);
      const wide = extra > 0 ? Math.max(w, W - left) : w;
      box = [left, t, wide, ht < 712 ? Math.min(high, (wide * ht) / w) : high];
      el.classList.toggle('trx-short', ht < 712);
    }
    Object.assign(el.style, { left: `${box[0]}px`, top: `${box[1]}px`, width: `${box[2]}px`, height: `${box[3]}px` });
  }
}

// ----------------------------------------------------------------- stops --
function preload(i) {
  for (const s of [STOPS[i], STOPS[i + 1]]) {
    for (const f of (s && s.features) || []) {
      const img = new Image();
      img.src = src(f[2]);
    }
  }
}

function drawStops() {
  T.mode = 'stop';
  T.root.dataset.mode = 'stop';
  T.layers = new Map();
  T.stage = h('div.trx-stage');
  T.encore = h('img.trx-encore', { alt: '' });
  T.sheet = h('div.trx-sheet.trx-paper');
  T.page = h('div.trx-turner', null, T.sheet, h('img.trx-tape', { src: 'art/scraps/cream-masking-tape.avif', alt: '' }));
  const end = button('trx-quiet.trx-end', 'End tour', () => drawLast());
  T.marks = STOPS.map((s, i) => button('trx-mark', '', () => turn(i)));
  T.back = button('trx-quiet.trx-back', 'Back', () => turn(T.i - 1));
  T.next = button('trx-gold.trx-next', 'Next', () => (T.i === STOPS.length - 1 ? drawLast() : turn(T.i + 1)));
  const barEl = h('div.trx-bar', null, h('nav', { 'aria-label': 'Stops' }, ...T.marks), T.back, T.next);
  T.frame.replaceChildren(T.stage, h('div.trx-corner', { 'aria-hidden': 'true' }), T.encore, T.page, end, barEl);
}

function turn(i) {
  if (!T || i < 0 || i >= STOPS.length) return;
  clearTimeout(T.turning);
  const moving = T.mode === 'stop' && i !== T.i && !still();
  if (!moving) return showStop(i);
  T.page.classList.add('trx-away');
  T.turning = setTimeout(() => T && showStop(i), 140);
}

function showStop(i, feat = 0) {
  if (T.mode !== 'stop') drawStops();
  const s = STOPS[i];
  T.i = i;
  T.held = false;

  const pics = [...new Set(s.features.map((f) => f[2]))];
  T.layers = new Map(pics.map((p) => [p, h(p.startsWith('page-') ? 'div.trx-layer.trx-photo' : 'div.trx-layer', null, h('img', { src: src(p), alt: '' }), p.startsWith('page-') ? h('img.trx-tape', { src: 'art/scraps/cream-masking-tape.avif', alt: '' }) : null)]));
  T.stage.replaceChildren(...T.layers.values());
  T.encore.src = `art/encore/pose-${s.encore}.webp`;

  T.names = s.features.map((f, k) => {
    const pick = () => {
      T.held = true;
      showFeature(k);
    };
    return billName(f[0], 52, 68, pick);
  });
  const rows = [];
  let at = 0;
  for (const n of s.rows) {
    const cap = i === 1 || at === 0 ? 52 : 34;
    const group = T.names.slice(at, at + n);
    for (const b of group) b.style.fontSize = `${cap}px`;
    rows.push(billRow(group, '★'));
    at += n;
  }
  T.caption = h('p.trx-caption', { 'aria-live': 'polite' });
  T.sheet.replaceChildren(
    h('div.trx-folio', null, h('span', { text: 'STAGEHAND' }), h('span', { text: `${i + 1} OF ${STOPS.length}` })),
    h('div.trx-headbox', { 'aria-live': 'polite' }, headline(s)),
    h('p.trx-line', { text: s.line }),
    h('div.trx-rule'),
    h('div.trx-bill', null, ...rows),
    h('div.trx-hair.trx-hair1'),
    T.caption,
    h('div.trx-hair.trx-hair2'),
    button('trx-ink.trx-take', 'Take me there', () => takeMe(s.features[T.feat][3], i)),
    h('div.trx-mine', null, got[i] ? stamp(i, 108, 20) : notYet(108)));
  rows.forEach((r) => fitRow(r, 426));

  T.marks.forEach((b, k) => {
    b.setAttribute('aria-current', String(k === i));
    b.setAttribute('aria-label', STOPS[k].short + (got[k] ? ', visited' : ''));
    b.className = `trx-mark${got[k] ? ' trx-been' : ''}`;
    b.replaceChildren(h('i', { 'aria-hidden': 'true', text: got[k] ? '★' : '' }), h('span', { text: STOPS[k].short }));
  });
  T.back.disabled = i === 0;
  T.next.textContent = i === STOPS.length - 1 ? 'Last page' : 'Next';
  T.page.classList.remove('trx-away');
  showFeature(feat);
  placePictures();
  preload(i);
  run();
}

function showFeature(k) {
  const s = STOPS[T.i];
  T.feat = k;
  ringName(T.names, k);
  T.caption.textContent = s.features[k][1];
  const pic = s.features[k][2];
  for (const [name, el] of T.layers) el.classList.toggle('trx-on', name === pic);
  T.frame.classList.toggle('trx-full', !pic.startsWith('page-'));
}

/** The features light up one by one and stop on the last. Picking one stops them. */
function run() {
  clearInterval(T.cycle);
  if (still()) return;
  T.cycle = setInterval(() => {
    if (!T || T.mode !== 'stop' || T.held || T.feat >= STOPS[T.i].features.length - 1) return;
    showFeature(T.feat + 1);
  }, EACH);
}

// ------------------------------------------------------------- last page --
function drawLast() {
  clearInterval(T.cycle);
  clearTimeout(T.turning);
  T.mode = 'last';
  T.root.dataset.mode = 'last';
  T.layers = new Map();
  T.frame.classList.remove('trx-full');
  const n = got.filter(Boolean).length;
  const head = n === 0 ? 'PLAYER SEEN NOWHERE' : n === STOPS.length ? 'LOCAL PLAYER SEEN EVERYWHERE' : `PLAYER SEEN IN ${n} PLACE${n === 1 ? '' : 'S'}`;
  const deck = n === 0 ? 'Stagehand is asking for witnesses.' : n === STOPS.length ? 'Neighbours describe it as “loud”.' : 'More sightings expected.';
  const say = h('p.trx-say', { 'aria-live': 'polite' });
  const names = [];
  const rows = BILL.map(([size, wide, star, ...list]) =>
    billRow(list.map(([name, line, place, stop]) => {
      const at = names.length;
      const pick = () => {
        ringName(names, at);
        say.textContent = line;
      };
      const b = billName(name, size, wide, pick, () => takeMe(place, stop));
      names.push(b);
      return b;
    }), star));
  const stamps = STOPS.map((s, i) => h('div', null, got[i] ? stamp(i, 70, s.word.length > 6 ? 12 : 13, ROT[i]) : button('trx-empty', String(i + 1), () => showStop(i), { 'aria-label': `Go to ${s.short}` })));
  const play = button('trx-gold.trx-play', 'Play something', () => {
    endTour();
    goTo('songs');
  });
  const paper = h('div.trx-last.trx-paper', null,
    h('h1', { html: '<svg viewBox="0 0 1156 108" width="1156" height="108" role="img" aria-label="Stagehand"><text x="0" y="105" textLength="1156" lengthAdjust="spacingAndGlyphs" style="font-size:146px;font-stretch:125%">STAGEHAND</text></svg>' }),
    h('div.trx-folio.trx-date', null, h('span', { text: 'TONIGHT AND EVERY NIGHT' }), h('span', { text: 'LATE EDITION' })),
    h('div.trx-news', null, h('h2', { text: head }), h('div', { text: deck })),
    h('div.trx-across'),
    h('div.trx-down'),
    h('div.trx-portrait', null, h('div', null, h('img', { src: 'art/encore/pose-horns.webp', alt: 'Encore' }))),
    h('img.trx-tape.trx-tape-p', { src: 'art/scraps/cream-masking-tape.avif', alt: '' }),
    h('div.trx-stamps', null, ...stamps),
    h('div.trx-also', null, h('div.trx-alsohead', { text: 'ALSO ON THE BILL' }), h('div.trx-rows', null, ...rows)),
    say,
    h('div.trx-foot', null, h('span', { text: 'KEEP THIS PAGE. IT’S IN HELP.' }), h('span.trx-btns', null, button('trx-line2', 'Tour again', () => showStop(0)), play)));
  const close = button('trx-close', '×', () => endTour(), { 'aria-label': 'Close the tour' });
  const holder = h('div.trx-holder', null, paper, close);
  T.frame.replaceChildren(holder);
  layout();
  rows.forEach((r) => fitRow(r, 650));
  ringName(names, 0);
  say.textContent = BILL[0][3][1];
  play.focus();
}

// ------------------------------------------------------------- going there --
const first = (sels) => [].concat(sels || []).map((s) => document.querySelector(s)).find((el) => el && el.getClientRects().length) || null;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const LIST = ['#library .rows .row', '#library .grid > *', '#library .table'];

/** Opens a place in the app. Returns what to ring there (selectors, first one found wins). */
async function goTo(place) {
  const jump = await import('./jumpbox.js');
  const page = (p) => jump.goPage(p);
  const setting = async (id) => {
    page('songs');
    await (await import('./settingsmap.js')).openSetting(id);
    return [`.modal [data-set="${id}"]`];
  };
  const press = async (sel, words) => {
    for (let i = 0; i < 20; i++) {
      const b = [...document.querySelectorAll(sel)].find((el) => el.textContent.trim().startsWith(words));
      if (b) return b.click();
      await wait(100);
    }
  };
  const songs = () => {
    page('songs');
    setView({ kind: 'all' });
  };
  switch (place) {
    case 'songs': songs(); return LIST;
    case 'playon': songs(); return ['#library .lib-tools .pick'];
    case 'karaoke': page('karaoke'); return LIST;
    case 'drums': page('drums'); return [];
    case 'piano': page('piano'); return [];
    case 'coach': page('coach'); return ['#page-coach .co-hero', '#page-coach .co-tabs'];
    case 'lessons': page('coach'); await press('#page-coach .co-tab', 'Path'); return ['#page-coach .co-tab[aria-selected="true"]'];
    case 'drop': page('play'); return ['#page-play .drop3'];
    case 'progress': page('progress'); return [];
    case 'tones': page('tones'); return ['#page-tones .rb', '#page-tones .tw-create'];
    case 'amps': return setting('amps-on');
    case 'lab': page('gear'); await press('#page-gear .sr-shelf', 'Lab pedals'); return ['#page-gear .sr-shelf[aria-pressed="true"]'];
    case 'mx50': page('tones'); await press('#page-tones .tn-mx[aria-pressed="false"]', 'MX-50'); return ['#page-tones .tn-mx'];
    case 'slots': page('play'); return ['#page-play .slots'];
    case 'jam': page('play'); return ['#page-play .jam-open'];
    case 'riff': page('play'); return ['#page-play .page-riff'];
    case 'looper': page('play'); return ['#page-play .jam-workbench'];
    case 'backing': page('play'); return ['#page-play .jam-backing-controls'];
    case 'backstage': page('greenroom'); return [];
    case 'quest': return setting('quest-companion');
    case 'discover': setView({ kind: 'discover', id: 'search' }); return [];
    case 'looks': return setting('theme');
    case 'goto': songs(); jump.openJump(); return [];
    case 'tuner': songs(); (await import('./tuner.js')).openTuner(); return [];
    case 'ocarina': page('songs'); setPage('ocarina'); return [];
    default: songs(); return [];
  }
}

async function takeMe(place, stop) {
  if (!T) return;
  const from = T.mode === 'last' ? { last: true } : { i: T.i, feat: T.feat };
  clearInterval(T.cycle);
  clearTimeout(T.turning);
  T.mode = 'visit';
  const visit = (T.visit = { from, stop, ring: null, at: [], el: null, ticks: 0, folded: null });
  T.root.hidden = true;
  document.documentElement.classList.remove('trx-up');
  drawNote();
  let at = [];
  try {
    at = await goTo(place);
  } catch (err) {
    console.warn('Tour', err);
  }
  if (!T || T.visit !== visit) return;
  visit.at = at || [];
  if (!got[stop]) {
    visit.timer = setTimeout(() => {
      got[stop] = true;
      keepStamps();
      if (T && T.visit === visit) drawNote(true);
    }, STAY);
  }
  follow();
}

/** The torn note that brings you back. Folded to a small tab when something big is on top. */
function drawNote(thump = false) {
  const v = T.visit;
  const folded = !!v.folded;
  const had = v.note && v.note.contains(document.activeElement);
  v.note?.remove();
  const mark = got[v.stop]
    ? h(thump ? 'div.trx-got.trx-thump' : 'div.trx-got', null, folded ? stamp(v.stop, 56, 10, -12) : stamp(v.stop, 124, 23, -12))
    : folded ? null : h('div.trx-got', null, notYet(92));
  const back = button(folded ? 'trx-tabbtn' : 'trx-gold', 'Back to the tour', comeBack);
  v.note = folded
    ? h('div.trx-tab', { role: 'status' }, mark, back)
    : h('div.trx-note', { role: 'status' }, h('div.trx-torn.trx-paper', { 'aria-hidden': 'true' }), mark, h('div.trx-notebody', null, h('span', { text: 'You’re in. Have a look around.' }), back));
  if (!folded) v.note.style.setProperty('--s', String(T.s));
  document.body.append(v.note);
  if (had) back.focus();
}

const highwayOpen = () => !!(window.__shHighway && window.__shHighway.open());
const jamOpen = () => !!(window.__jam && window.__jam.state.open);

/** Keeps the ring on its thing and the note out of the way. */
function follow() {
  const v = T && T.visit;
  if (!v) return;
  if (v.ticks++ % 10 === 0) {
    const big = highwayOpen() || jamOpen();
    const win = !!document.querySelector('.modal-backdrop');
    const playing = !!(T.stage0 && T.stage0.engine.playing);
    const folded = big || win || playing;
    const z = win ? 41 : big ? 201 : 39;
    if (folded !== v.folded) {
      v.folded = folded;
      drawNote();
    }
    v.note.style.zIndex = String(z);
  }
  if (!v.el || !v.el.isConnected || !v.el.getClientRects().length) {
    const el = first(v.at);
    if (el && el !== v.el) el.scrollIntoView({ block: 'nearest' });
    v.el = el;
  }
  const covered = highwayOpen() || jamOpen() || (document.querySelector('.modal-backdrop') && v.el && !v.el.closest('.modal'));
  if (v.el && !covered) {
    if (!v.ring) document.body.append((v.ring = h('div.tour-ring', { 'aria-hidden': 'true' })));
    const r = v.el.getBoundingClientRect();
    // (a ring bigger than the window would be no ring at all)
    const box = { left: Math.max(3, r.left - 6), top: Math.max(3, r.top - 6), right: Math.min(innerWidth - 3, r.right + 6), bottom: Math.min(innerHeight - 3, r.bottom + 6) };
    Object.assign(v.ring.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.right - box.left}px`, height: `${box.bottom - box.top}px` });
    v.ring.hidden = false;
    // the note moves to the top rather than sit on the thing it's showing
    if (!v.folded) {
      const low = box.bottom > innerHeight - 150 * T.s && box.top > 200 && box.left < innerWidth / 2 + 370 * T.s && box.right > innerWidth / 2 - 370 * T.s;
      v.note.classList.toggle('trx-high', low);
    }
  } else if (v.ring) v.ring.hidden = true;
  v.raf = requestAnimationFrame(follow);
}

function endVisit() {
  const v = T && T.visit;
  if (!v) return;
  clearTimeout(v.timer);
  cancelAnimationFrame(v.raf);
  v.note?.remove();
  v.ring?.remove();
  T.visit = null;
}

/** Closes whatever was opened over the app, and quiets the song. */
async function tidy() {
  const [ui, jump, stage] = await Promise.all([import('./ui.js'), import('./jumpbox.js'), import('./stage.js')]);
  jump.closeJump();
  ui.closeMenu();
  if (jamOpen()) window.__jam.close();
  if (highwayOpen()) window.__shHighway.close();
  for (let i = 0; i < 4; i++) {
    const m = ui.topModal();
    if (!m || !m.dismissable) break;
    m.close();
  }
  if (stage.engine.playing) stage.toggle();
  if (T) T.stage0 = stage;
}

async function comeBack() {
  const v = T && T.visit;
  if (!v) return;
  const { from } = v;
  endVisit();
  await tidy();
  if (!T) return;
  uncover();
  if (from.last) drawLast();
  else {
    showStop(from.i, from.feat);
    T.held = true;
    T.next.focus();
  }
}

// ------------------------------------------------------------- on and off --
function uncover() {
  T.mode = '';
  T.page0 = state.page;
  T.root.hidden = false;
  document.documentElement.classList.add('trx-up');
  layout();
}

function onKey(e) {
  if (!T || T.mode === 'visit') return;
  const k = e.key;
  e.stopPropagation(); // the app underneath stays still
  if (e.ctrlKey || e.metaKey || e.altKey) {
    if (['k', 'f', ','].includes(k.toLowerCase())) e.preventDefault();
    return;
  }
  if (k === 'Escape') {
    e.preventDefault();
    return T.mode === 'last' ? endTour() : drawLast();
  }
  if (T.mode === 'stop' && (k === 'ArrowLeft' || k === 'ArrowRight')) {
    e.preventDefault();
    const to = T.i + (k === 'ArrowLeft' ? -1 : 1);
    return to >= STOPS.length ? drawLast() : turn(to);
  }
  if (k === 'Tab') {
    const all = [...T.root.querySelectorAll('button:not(:disabled)')];
    const at = all.indexOf(document.activeElement);
    const to = at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + all.length) % all.length;
    e.preventDefault();
    all[to]?.focus();
  }
}
// someone went to another page from under the tour (Go to, a link): the tour's over
const onMoved = () => {
  if (T && T.mode && T.mode !== 'visit' && state.page !== T.page0) endTour();
};
on('page', onMoved);

export function endTour() {
  if (!T) return;
  clearInterval(T.cycle);
  clearTimeout(T.turning);
  endVisit();
  T.root.remove();
  T = null;
  document.documentElement.classList.remove('trx-up');
  window.removeEventListener('keydown', onKey, true);
  window.removeEventListener('resize', layout);
  setTouring(false);
}

export async function startTour({ page } = {}) {
  endTour();
  readStamps();
  const frame = h('div.trx-frame');
  const root = h('div.trx', { role: 'dialog', 'aria-label': 'App tour', hidden: true }, frame);
  const mine = (T = { root, frame, mode: '', i: 0, feat: 0, layers: new Map(), s: 1 });
  setTouring(true);
  try {
    hide();
  } catch (_) {}
  await tidy(); // a song playing is paused first
  try {
    await document.fonts.load('900 52px Archivo');
  } catch (_) {}
  if (T !== mine) return;
  document.body.append(root);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', layout);
  uncover();
  if (page === 'last') drawLast();
  else {
    showStop(0);
    T.next.focus();
  }
}
