/**
 * 4.6: the Gear page, a showroom of every amp, cabinet, pedal and rack unit (the user: "we want
 * to have a section that shows all of these off with ability to mess with them, turn knobs").
 * 4.72: laid out like Tones (css/sound.css): the piece on the lit stage, its knobs beside it.
 *
 *   ┌ [find in 281 pieces] [All|Guitar|Bass] ┬ THE PIECE   ▶ Hear it · riff · on my guitar ┐
 *   │ shelves │ the shelf as photos          │ ┌ on the stage, knobs   ┐ ┌ every knob     │
 *   │ ▢ Amps  │ ▢ ▢ ▢                        │ │ turn on it            │ │ what they do   │
 *   │ ▢ Drive │ ▢ ▢ ▢                        │ └───────────────────────┘ └                │
 *   └─────────┴──────────────────────────────┴ New tone · Try it in … ·· Compare · Reset ──┘
 *
 * Hear it plays a riff through a test rig (a clean amp and cabinet around the piece, or the amp
 * on its matched cabinet). Live puts the test rig on your guitar until you leave the page.
 * Try it in … takes the piece (and its knobs) to Tones, added to your tone but not saved.
 */
import { h, icon, toast } from './ui.js';
import { state, on, emit, setPage } from './store.js';
import { rig } from './rig.js';
import { loadGear } from './gearspec.js';
import { byId, tonelib } from './tonelib.js';
import { buildTone, freshChoices } from './tonerecipes.js';
import { playDemo, stopDemo, demoPlaying, riffPicker } from './rigui.js';
import { riffFor } from './render.js';
import { gearItems, GEAR_CATS, gearPanel, micPanel, gearThumb, labSections } from './gearbench.js';
import { loadAbout, aboutCard, sheetFold, fullSizeButton } from './gearabout.js';

const root = document.getElementById('page-gear');
const read = (k, d) => {
  try {
    return localStorage.getItem(k) || d;
  } catch (_) {
    return d;
  }
};
const keep = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch (_) {}
};
const S = {
  items: [],
  cat: read('stagehand.gearShelf', 'amps'),
  who: read('stagehand.gearWho', 'all'),
  q: '',
  pick: read('stagehand.gearPick', ''),
  knobs: new Map(), // key → knobs you set this visit
  live: false,
  before: null,
  prevOnShelf: new Map(), // shelf → the piece you looked at before this one (for A/B)
  ab: 'a',
  built: false,
};

const shelvesEl = h('nav.sr-shelves', { 'aria-label': 'Shelves' });
const gridEl = h('div.sr-grid', { role: 'list' });
const showEl = h('section.sr-show', { 'aria-label': 'The piece' });
const findEl = h('input.input.sr-find', { type: 'search', placeholder: 'Find gear: fuzz, plexi, echo…', 'aria-label': 'Find gear' });
const whoEl = h('div.gseg.sr-who', { role: 'group', 'aria-label': 'Guitar or bass gear' });

function build() {
  if (S.built) return;
  S.built = true;
  root.append(
    h('div.sr-body', null, h('div.sr-left', null, h('header.sr-head', null, h('h1.page-title', { text: 'Gear' }), findEl, whoEl), shelvesEl, gridEl), showEl)
  );
  findEl.oninput = () => {
    S.q = findEl.value.trim().toLowerCase();
    drawGrid();
  };
}

const plain = {}; // the clean amp and cabinet around a piece, for guitar and for bass
function testRig(it, knobs) {
  const kind = it.bass ? 'bass' : 'guitar';
  const base = (plain[kind] ||= buildTone(freshChoices(kind)));
  const gear = base.gear.filter((g) => g.slot === 'amp' || g.slot === 'cab');
  const ampI = gear.findIndex((g) => g.slot === 'amp');
  const cabI = gear.findIndex((g) => g.slot === 'cab');
  let autoCab = true;
  if (it.t === 'amp') gear[ampI] = { slot: 'amp', key: it.key, knobs: { ...knobs }, order: 1 };
  else if (it.t === 'cab') {
    gear[cabI] = { slot: 'cab', key: knobs.__key || it.defaultKey, knobs: Object.fromEntries(Object.entries(knobs).filter(([k]) => k !== '__key')), order: 3 };
    autoCab = false;
  } else gear.push({ slot: it.slot, key: it.key, knobs: { ...knobs }, order: it.slot === 'pre' ? 0 : it.slot === 'post' ? 2 : 4 });
  return { name: `${it.name} (test rig)`, kind, gear, autoCab, ir: null, capture: it.t === 'amp' ? 'off' : null };
}

// the piece pictured on a shelf's button (else one from the middle of it)
const SHELF_FACE = {};

const visible = (it) => S.who === 'all' || it.any || (S.who === 'bass') === !!it.bass;

function drawShelves() {
  shelvesEl.innerHTML = '';
  for (const c of GEAR_CATS) {
    const on = S.items.filter((it) => it.cat === c.id && visible(it));
    const n = on.length;
    if (!n) continue;
    const face = on.find((it) => it.key === SHELF_FACE[c.id]) || on[Math.floor(n / 2)];
    const b = h('button.sr-shelf', { type: 'button', 'aria-pressed': String(S.cat === c.id && !S.q), title: c.hint }, h('span.sr-shelfpic', { 'aria-hidden': 'true' }, gearThumb(face.key, face.slot)), h('span', { text: c.label }), h('small', { text: String(n) }));
    b.onclick = () => {
      S.cat = c.id;
      S.q = '';
      findEl.value = '';
      keep('stagehand.gearShelf', c.id);
      drawShelves();
      drawGrid();
    };
    shelvesEl.append(b);
  }
}

function drawWho() {
  whoEl.innerHTML = '';
  for (const [id, label] of [['all', 'All'], ['guitar', 'Guitar'], ['bass', 'Bass']]) {
    const b = h('button', { type: 'button', text: label, 'aria-pressed': String(S.who === id) });
    b.onclick = () => {
      S.who = id;
      keep('stagehand.gearWho', id);
      drawWho();
      drawShelves();
      drawGrid();
    };
    whoEl.append(b);
  }
}

let gridKey = '';
function drawGrid() {
  const words = S.q.split(/\s+/).filter(Boolean);
  // 4.24: the same shelf again (a different piece picked): only the lit card changes, the pictures stay
  const key = `${S.items.length}|${S.cat}|${S.who}|${S.q}`;
  if (key === gridKey && gridEl.childElementCount) {
    for (const c of gridEl.querySelectorAll('.sr-card')) {
      const on = c.dataset.key === S.pick;
      c.classList.toggle('on', on);
      c.setAttribute('aria-pressed', String(on));
    }
    return;
  }
  gridKey = key;
  const list = S.items.filter((it) => visible(it) && (words.length ? words.every((w) => `${it.name} ${it.sub} ${it.key} ${GEAR_CATS.find((c) => c.id === it.cat).label}`.toLowerCase().includes(w)) : it.cat === S.cat));
  const sy = gridEl.scrollTop;
  gridEl.innerHTML = '';
  // 4.20: The Lab is shelved in little sections of similar pedals
  const groups = !words.length && S.cat === 'wacky' ? labSections(list) : [['', list]];
  for (const [title, items] of groups) {
    if (title) gridEl.append(h('h4.lab-sec', { role: 'presentation', text: title }));
    for (const it of items) {
      const card = h(`button.sr-card${it.key === S.pick ? '.on' : ''}`, { type: 'button', role: 'listitem', title: it.name, 'aria-pressed': String(it.key === S.pick) }, h('span.sr-card-art', null, gearThumb(it.key, it.slot)), h('span.sr-card-name', { text: it.name }), it.bass && S.who === 'all' ? h('span.sr-tag', { text: 'Bass' }) : '');
      card.dataset.key = it.key;
      card.onclick = () => pick(it.key);
      gridEl.append(card);
    }
  }
  if (!list.length) gridEl.append(h('p.sr-none', { text: 'Nothing matches.' }));
  gridEl.scrollTop = words.length ? 0 : sy;
}

function pick(key) {
  const prev = S.items.find((x) => x.key === S.pick);
  const it = S.items.find((x) => x.key === key);
  if (!it) return;
  if (prev && prev.key !== key && prev.cat === it.cat) S.prevOnShelf.set(it.cat, prev.key);
  S.pick = key;
  S.ab = 'a';
  keep('stagehand.gearPick', key);
  if (demoPlaying() && String(demoPlaying()).startsWith('gear:')) stopDemo();
  drawGrid();
  drawShow();
  if (S.live) hearLive();
}

let panel = null;
function drawShow() {
  if (panel && panel.dispose) panel.dispose();
  panel = null;
  showEl.innerHTML = '';
  const it = S.items.find((x) => x.key === S.pick) || S.items.find((x) => x.cat === S.cat && visible(x));
  if (!it) return;
  S.pick = it.key;
  const cat = GEAR_CATS.find((c) => c.id === it.cat);
  const knobs = S.knobs.get(it.key) || {};
  S.knobs.set(it.key, knobs);
  const titleRow = h('div.sr-titlerow', null, h('div.sr-title', null, h('small', { text: `${cat.label}${it.bass ? ' · bass' : ''}` }), h('h2', { text: it.name })));
  showEl.append(titleRow);
  if (it.t === 'cab') {
    const g = { slot: 'cab', key: knobs.__key || it.defaultKey, knobs: Object.fromEntries(Object.entries(knobs).filter(([k]) => k !== '__key')) };
    // 4.12: the spec sheet sits under the controls, in the space that was empty
    showEl.append(h('div.sr-cab', null, h('div.sr-cabpic', null, gearThumb(g.key, 'cab', { full: true })), h('div.sr-side', null, micPanel(g, it, {
      on: (p) => {
        if (p.key) knobs.__key = p.key;
        if (p.knobs) Object.assign(knobs, p.knobs);
        if (p.key) drawShow();
        changed();
      },
    }), sheetFold(aboutCard(it, g.key)))));
    fullSizeButton(showEl.querySelector('.sr-cabpic'));
  } else {
    const g = { slot: it.slot, key: it.key, knobs };
    panel = gearPanel(g, {
      gel: it.t === 'amp' ? '#ff6b3d' : it.t === 'rack' ? '#33c8e0' : '#ff4d8d',
      onKnob: (key, v) => {
        knobs[key] = v;
        changed();
      },
    });
    const wrap = panel.querySelector(':scope > .gb-strip-wrap');
    if (wrap) {
      const side = h('div.sr-side');
      wrap.before(side);
      side.append(sheetFold(aboutCard(it, it.key)), wrap); // 4.26: the fold's header on top, always in view
    }
    else panel.append(sheetFold(aboutCard(it, it.key)));
    fullSizeButton(panel.querySelector(':scope > .gb-photo'));
    showEl.append(panel);
  }
  // hear it, compare it, play through it
  const hearB = h('button.btn.primary.sr-hear', { type: 'button', title: 'A real guitar or bass, through this gear. Turn the knobs while it plays' });
  const hearing = () => String(demoPlaying() || '').startsWith(`gear:${it.key}:`);
  const paintHear = () => {
    const on = hearing();
    hearB.innerHTML = on ? '<span class="eq"><i></i><i></i><i></i></span><span>Stop</span>' : `${icon('play')}<span>Hear it</span>`;
  };
  // the same riff whichever side of A/B is playing: the one that suits this piece
  const riff = () => riffFor(testRig(it, knobs), it.key).id;
  const hear = () => (playDemo(() => testRig(it, knobs), `gear:${it.key}:a`, paintHear, { riff: riff(), loop: true }), paintHear());
  hearB.onclick = () => (hearing() ? (stopDemo(), paintHear()) : side ? side(S.ab) : hear());
  let side = null; // set by the A/B switch below
  const riffB = riffPicker(() => testRig(it, knobs), `gear:${it.key}:a`, { subject: it.key, play: () => (side && S.ab === 'b' ? side('b') : hear()) });
  const otherKey = S.prevOnShelf.get(it.cat);
  const other = otherKey && S.items.find((x) => x.key === otherKey);
  const bLabel = it.t === 'amp' || it.t === 'cab' ? (other ? other.name : null) : 'Without it';
  const ab = h('div.gseg.sr-ab', { role: 'group', 'aria-label': 'Compare' });
  if (bLabel) {
    const a = h('button', { type: 'button', text: `A · ${it.t === 'amp' || it.t === 'cab' ? it.name : 'With it'}`, 'aria-pressed': String(S.ab === 'a') });
    const b = h('button', { type: 'button', text: `B · ${bLabel}`, 'aria-pressed': String(S.ab === 'b') });
    const go = (which) => {
      S.ab = which;
      a.setAttribute('aria-pressed', String(which === 'a'));
      b.setAttribute('aria-pressed', String(which === 'b'));
      const rigNow = () => {
        if (which === 'a') return testRig(it, knobs);
        if (other) return testRig(other, S.knobs.get(other.key) || {});
        const t = testRig(it, knobs);
        t.gear = t.gear.map((g) => (g.key === it.key ? { ...g, bypass: true } : g));
        return t;
      };
      playDemo(rigNow, `gear:${it.key}:${which}`, paintHear, { riff: riff(), loop: true });
      if (S.live) rig.setLiveTone({ ...rigNow(), fromLabel: 'Trying gear in the showroom' });
    };
    side = go;
    a.onclick = () => go('a');
    b.onclick = () => go('b');
    ab.append(h('span.sr-ab-l', { text: 'Compare' }), a, b);
  }
  const liveB = h(`button.btn.soft.sr-live${S.live ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(S.live), html: `<span class="rr-led"></span><span>${S.live ? 'On your guitar' : 'Play it with my guitar'}</span>`, title: 'Put this test rig on your guitar while you’re on this page' });
  liveB.onclick = () => {
    S.live = !S.live;
    if (S.live) {
      S.before = { mode: rig.mode, toneId: rig.toneId, live: rig.liveTone ? { ...rig.liveTone } : null };
      hearLive();
      if (!rig.on) toast({ title: 'Plug in to hear it', message: 'Your guitar plays through this piece as soon as it’s on. Hear it plays a riff meanwhile.', kind: 'info', timeout: 3500 });
    } else leaveLive();
    drawShow();
  };
  const reset = h('button.btn.small.ghost', { type: 'button', html: `${icon('restore')}<span>Reset knobs</span>` });
  reset.onclick = () => {
    S.knobs.set(it.key, {});
    drawShow();
    changed();
  };
  const newT = h('button.btn.soft.sr-new', { type: 'button', html: `${icon('plus')}<span>New tone with it</span>`, title: 'Opens Create a tone with this already on the board' });
  newT.onclick = () => toRig(it);
  const cur = tryIn();
  S.curId = cur ? cur.id : null;
  const addCur = cur ? h('button.btn.soft.sr-add', { type: 'button', html: `${icon('plus')}<span></span>`, title: `Goes to ${cur.name} in Tones with this added. Nothing is saved until you say so` }) : '';
  if (addCur) {
    addCur.lastElementChild.textContent = `Try it in ${cur.name}`;
    addCur.onclick = () => tryIt(it, cur);
  }
  // what you do with it sits up top, next to its name, so it's never scrolled away
  titleRow.append(h('div.sr-actions', null, hearB, riffB, liveB));
  showEl.append(h('div.sr-actions.to', null, newT, addCur, h('span.grow'), bLabel ? ab : '', reset));
  paintHear();
  const onDemo = () => (hearB.isConnected ? paintHear() : document.removeEventListener('sh-demo', onDemo));
  document.addEventListener('sh-demo', onDemo);
}

/** The tone a piece would be tried in: the one open in Tones, else the one you're playing. */
const tryIn = () => byId(tonelib.picked) || (rig.mode === 'preset' && rig.toneId && byId(rig.toneId)) || null;

/** The piece and the knobs you set on it here. */
function chosen(it) {
  const { __key, ...knobs } = S.knobs.get(it.key) || {};
  return { key: it.t === 'cab' ? __key || it.defaultKey : it.key, knobs };
}

function tryIt(it, tone) {
  leaveLive();
  emit('tones-open', { id: tone.id, add: chosen(it) });
  setPage('tones');
}

async function toRig(it) {
  leaveLive();
  const { openRig } = await import('./rigroom.js');
  openRig({ kind: it.bass ? 'bass' : 'guitar', add: chosen(it).key });
}

let liveTimer = 0;
let liveAt = 0;
/** A knob moved: your guitar hears it while it turns (it used to wait until your hand stopped). */
function changed() {
  if (!S.live || liveTimer) return;
  liveTimer = setTimeout(hearLive, Math.max(0, 35 - (performance.now() - liveAt)));
}
function hearLive() {
  clearTimeout(liveTimer);
  liveTimer = 0;
  liveAt = performance.now();
  const it = S.items.find((x) => x.key === S.pick);
  if (!it || !S.live) return;
  rig.setLiveTone({ ...testRig(it, S.knobs.get(it.key) || {}), fromLabel: 'Trying gear in the showroom' });
}
function leaveLive() {
  if (!S.live) return;
  S.live = false;
  const b = S.before;
  S.before = null;
  try {
    if (b && b.mode === 'preset' && b.toneId) rig.setTone(b.toneId);
    else if (b && b.mode === 'live' && b.live) rig.setLiveTone(b.live);
    else if (b && b.mode === 'song') import('./song-auto.js').then((s) => s.refreshSongTone && s.refreshSongTone(true)).catch(() => {});
  } catch (_) {}
}

let drawnOnce = false;
async function render() {
  // 4.24: coming back to the page shows it as you left it (it used to be rebuilt: 45 pictures loaded again)
  if (drawnOnce && S.items.length) {
    const cur = tryIn();
    if ((cur ? cur.id : null) !== S.curId) drawShow();
    return;
  }
  build();
  const [db] = await Promise.all([loadGear(), loadAbout()]);
  S.items = gearItems(db);
  findEl.placeholder = `Find in ${S.items.length} pieces: fuzz, plexi…`;
  if (!S.items.some((x) => x.key === S.pick)) S.pick = '';
  if (S.pick) S.cat = (S.items.find((x) => x.key === S.pick) || {}).cat || S.cat;
  drawWho();
  drawShelves();
  drawGrid();
  drawShow();
  drawnOnce = true;
}

// sent here from a tone: that piece, with the knobs it has there
on('gear-open', async ({ key, knobs }) => {
  const db = await loadGear();
  const it = gearItems(db).find((x) => x.key === key || (x.keys && Object.values(x.keys).includes(key)));
  if (!it) return;
  S.knobs.set(it.key, { ...(knobs || {}), ...(it.t === 'cab' ? { __key: key } : {}) });
  S.pick = it.key;
  S.cat = it.cat;
  S.q = '';
  if (S.who !== 'all' && !it.any && (S.who === 'bass') !== !!it.bass) S.who = 'all';
  keep('stagehand.gearPick', it.key);
  if (!drawnOnce) return void (await render());
  findEl.value = '';
  drawWho();
  drawShelves();
  drawGrid();
  drawShow();
  gridEl.querySelector(`.sr-card[data-key="${CSS.escape(it.key)}"]`)?.scrollIntoView({ block: 'nearest' });
});

on('page', () => {
  if (state.page === 'gear') render();
  else {
    leaveLive();
    if (demoPlaying() && String(demoPlaying()).startsWith('gear:')) stopDemo();
  }
});

// 4.26: the arrow keys walk the pedals on the Gear page: left/right the one before or after,
// up/down the one above or below in the grid (not while typing or turning a knob)
document.addEventListener('keydown', (e) => {
  if (state.page !== 'gear' || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
  if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key) || !gridEl.getClientRects().length) return;
  const a = document.activeElement;
  if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable || a.closest('[role=slider], [role=menu], .modal-backdrop'))) return;
  if (document.querySelector('.modal-backdrop, .menu[role="menu"]')) return;
  const cards = [...gridEl.querySelectorAll('.sr-card')];
  if (!cards.length) return;
  let i = cards.findIndex((c) => c.dataset.key === S.pick);
  let to = i;
  if (i < 0) to = 0;
  else if (e.key === 'ArrowLeft') to = i - 1;
  else if (e.key === 'ArrowRight') to = i + 1;
  else {
    // the card straight above or below: the nearest one in the next row, by position
    const r = cards[i].getBoundingClientRect();
    const down = e.key === 'ArrowDown';
    let best = -1;
    let bestD = Infinity;
    cards.forEach((c, j) => {
      const q = c.getBoundingClientRect();
      if (down ? q.top <= r.top + 4 : q.top >= r.top - 4) return;
      const d = Math.abs(q.top - r.top) * 4 + Math.abs(q.left - r.left);
      if (d < bestD) (bestD = d), (best = j);
    });
    to = best < 0 ? i : best;
  }
  e.preventDefault();
  if (to < 0 || to >= cards.length || to === i) return;
  pick(cards[to].dataset.key);
  const card = gridEl.querySelector(`.sr-card[data-key="${CSS.escape(cards[to].dataset.key)}"]`);
  if (card) {
    card.scrollIntoView({ block: 'nearest' });
    card.focus({ preventScroll: true });
  }
});
