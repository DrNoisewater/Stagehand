import { decorativeImage } from './menu-art.js';
import { did } from './rewards.js';
/**
 * Tones. 4.72: one screen, nothing to scroll past:
 *
 *   ┌ YOUR KEYS  1 2 3 4 5 6 7 8 9 0 ─────────── Shift row · noise gate · Create tone ┐
 *   ├ Yours | In my songs | Presets ┬ CRUNCH ✎            ▶ Demo · riff · on my guitar ┤
 *   │ search, sound                 │ + Add gear ↶ ↷ ··· Open The Lab  ┌ the piece you   │
 *   │ the list                      │ ┌ the rig, with its cables ┐     │ picked: its     │
 *   │ (the gear shelf, while you    │ │ click a piece            │     │ knobs · Swap ·  │
 *   │  add or swap a piece)         │ └──────────────────────────┘     └ Take off        │
 *   │ [the MX-50]                   │ Not saved: + Fuzz Face · Gain 40 → 62   Before|Now │
 *   └───────────────────────────────┴ Put on a key ·· Go back to · Drop changes · Save ─┘
 *
 * - Clicking a key or a tone picks it and lets you hear it. It never changes a key: Put on a key
 *   lights the keys up and the next one you press or click takes the tone (Undo puts it back).
 * - Every change (gear, knobs) is heard live but is not saved until you say so. Save over is
 *   a button of its own beside Save as new, and Go back to… brings earlier versions back.
 * - A new name is saved on its own, straight away, and never takes sound changes with it.
 * - Song tones: one row per distinct tone, described by what it is (clean, crunch,
 *   high gain, lead) and its gear, grouped by song or artist, with filters.
 * - The MX-50 has a place of its own (the card under the list), so it never covers your tone.
 *
 * User: "a lot of times I click a slot trying to select it, and write over it…"
 * "Lots of knobs: does it go back to default if a change isn't saved?"
 * "search for distortion, you get thousands…"
 */
import { api } from './api.js';
import { state, on, emit, setPage } from './store.js';
import { h, icon, esc, toast, showMenu, confirmDialog } from './ui.js';
import { rig, TONES } from './rig.js';
import { loadGear, gearName } from './gearspec.js';
import { NAME_MAX, nameProblem } from './tonename.js';
import { readingBar, tonelib, byId, useTone, saveTone, saveNewTone, removeTone, saveName, renameTone, knobsOf, assignSlot, SLOT_GELS, SLOT_COUNT, TYPE_GELS, orderedGear, shortGearName, gelOf, songToneLibrary, bySlot, activeSlot, slotKey, slotKeyWords } from './tonelib.js';
import { shiftToggle } from './slotgrid.js';
import { multifxPanel } from './multifx.js';
import { aboutCard, linkSheet, sheetFold } from './gearabout.js';
import { demoButton, demoPlaying, riffPicker, stopDemo } from './rigui.js';
import { gearItems, gearStrip, micPanel } from './gearbench.js';
import { rigBoard, placeLine } from './rigboard.js';
import { addPiece, removePiece, samePiece, fullWords, makeHistory, soundOf, freshPieces, changesInWords, CAB_RE, UNDO_SVG, REDO_SVG } from './rigedit.js';
import { gearShelf } from './gearshelf.js';
import { putInOrder, placeBack, MAX_ON_BOARD } from './rigorder.js';
import { realBadge, getAllRealAmps, batch } from './realamps.js';
import { caps, ampOf, packForCurated, resolveCapture } from './captures.js';
import { slotChange, slotChangeText, slotForDigit, isChanged } from './toneslots.js';
import { groupSongTones, describeTone, CHARACTERS } from './tonesongs.js';
import { gateControl } from './pedalboard.js';
import { loopFace } from './loopui.js';
import { LOOP_KEY } from './loopswitch.js';

const root = document.getElementById('page-tones');
const load = (k, d) => {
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
const T = {
  find: ['songs', 'presets'].includes(load('stagehand.tonesFrom', 'mine')) ? load('stagehand.tonesFrom', 'mine') : 'mine', // the list on the left
  by: load('stagehand.tonesBy', 'song') === 'artist' ? 'artist' : 'song',
  kind: 'all',
  char: 'all',
  sel: null,
  draft: null, // what you're hearing and editing
  saved: null, // the same tone as it was picked (Revert goes back to it)
  block: null,
  filter: '',
  mx: false, // the MX-50 is on the right, in the rig's place
  arm: false, // Put on a key was pressed: the next key takes the tone
  libLoading: false,
  liveT: 0,
  liveTimer: null,
  live: false, // the rig is playing the draft
  here: false,
  hist: makeHistory(), // undo and redo, for the tone that's picked
  ab: 'now', // Before | Now: which one you're hearing
  shelf: null, // the gear shelf is open: { spot: null (adding) | the piece being swapped, … }
  parked: null, // changes set aside when you left the page
  away: false, // the changes are waiting while you're in Gear
  keepDraft: false, // going to look at a piece in Gear: the changes wait here
  lastClick: {},
};
const deck = h('section.tn-deck', { 'aria-label': 'Your keys' });
const listCol = h('section.tones-list', { 'aria-label': 'Tone list' });
const editCol = h('section.tones-edit', { 'aria-label': 'Tone editor' });
const floor = multifxPanel(); // 4.36: the MX-50 multi-effects unit
const shelf = gearShelf({ onPick: (it) => fromShelf(it), onClose: () => closeShelf() });
root.append(deck, listCol, shelf.el, editCol);

let GEAR = []; // every piece (for a cabinet's mics)
loadGear().then((d) => (GEAR = gearItems(d || {})));

// (a name is saved on its own, so it's never part of "not saved")
const dirty = () => !!(T.draft && T.saved && isChanged(T.saved, { ...T.draft, name: T.saved.name }));
const familyOf = (key) => GEAR.find((it) => it.t === 'cab' && it.keys && Object.values(it.keys).includes(key));
const pieceName = (key) => (familyOf(key) || {}).name || shortGearName(key);
const words = (was, now) => changesInWords(was, now, { name: pieceName, knobs: knobsOf });
/** True when two versions sound different. */
const differs = (a, b) => {
  const bare = (t) => ({ ...t, name: '', kind: '', gear: clone(t).gear });
  return isChanged(bare(a), bare(b));
};

// ------------------------------------------------------------- your keys --
/**
 * The strip along the top: keys 1–0, then (when opened or used) Shift + 1–0. A click picks the tone on
 * that key and you hear it; only while Put on a key is on does a click (or the key itself) give it the tone.
 */
function renderDeck() {
  deck.innerHTML = '';
  const arm = T.arm && T.draft;
  deck.classList.toggle('arming', !!arm);
  const box = h('div.tk-keys', { role: 'group', 'aria-label': 'Your keys' });
  const playing = activeSlot();
  const k1 = h(`button.tk-card.k1${playing === 1 ? '.playing' : ''}`, { type: 'button', style: { '--gel': SLOT_GELS[0] }, title: 'Key 1 follows the song: it switches to the song’s own tones as it plays' });
  k1.append(h('b.tk-n', { text: '1' }), h('span.tk-name', { text: 'Song’s tones' }), h('span.tk-sub', { text: 'Follows the song' }));
  if (arm) k1.disabled = true;
  k1.onclick = () => toast({ title: 'Key 1 follows the song', message: 'While a song plays, key 1 switches to the song’s own tones by itself. Keys 2–0 and Shift + key hold your tones.', kind: 'info', timeout: 4000 });
  box.append(k1);
  const makeCard = (n, box) => {
    const t = bySlot(n);
    const sel = t && T.draft && T.draft.mine && T.draft.id === t.id;
    const card = h(`button.tk-card${t ? '' : '.vacant'}${sel ? '.on' : ''}${playing === n ? '.playing' : ''}`, { type: 'button', 'data-key': String(n), style: { '--gel': t ? gelOf(t) : SLOT_GELS[n - 1] }, title: arm ? `Put ${T.draft.name} on key ${slotKeyWords(n)}${t ? ` (${t.name} is there now)` : ''}` : t ? `Key ${slotKeyWords(n)}: ${t.name}. Click to hear it.` : T.draft ? `Key ${slotKeyWords(n)} is empty. Click to put ${T.draft.name} here.` : `Key ${slotKeyWords(n)} is empty` });
    card.append(h('b.tk-n', { text: slotKey(n) }), h('span.tk-name', { text: t ? t.name : 'Empty' }), h('span.tk-sub', { text: t ? describeTone(t).label : T.draft ? 'Put it here' : '' }));
    if (t)
      card.oncontextmenu = (e) => {
        e.preventDefault();
        showMenu(e.clientX, e.clientY, [{ label: 'Rename…', icon: 'edit', onClick: () => renameTone(t.id) }, { label: `Take it off key ${slotKeyWords(n)}`, icon: 'x', onClick: () => offKey(t) }]);
      };
    card.onclick = () => {
      if (arm) return armedPut(n);
      if (t) return select(mineItem(t));
      if (T.draft) return putOnKey(n);
      toast({ title: `Key ${slotKeyWords(n)} is empty`, message: 'Pick a tone, then press Put on a key.', kind: 'info', timeout: 2500 });
    };
    card.ondragover = (e) => {
      e.preventDefault();
      card.classList.add('drop');
    };
    card.ondragleave = () => card.classList.remove('drop');
    card.ondrop = async (e) => {
      e.preventDefault();
      card.classList.remove('drop');
      const key = e.dataTransfer.getData('text/x-stagehand-tone');
      const it = (T.items || []).find((x) => x.key === key);
      if (it && (await select(it, { audition: false }))) putOnKey(n);
    };
    box.append(card);
  };
  for (let n = 2; n <= 10; n++) makeCard(n, box);
  const shift = shiftToggle(renderDeck);
  const create = h('button.btn.primary.tw-create', { type: 'button', html: `${icon('plus')}<span>Create tone</span>`, title: 'Make a new tone step by step, hearing each choice as you play' });
  create.onclick = () => import('./tonewizard.js').then((w) => w.openToneWizard());
  let note;
  if (arm) {
    const stop = h('button.btn.small.soft.tn-armx', { type: 'button', text: 'Cancel' });
    stop.onclick = () => armKeys(false);
    note = h('span.tk-note.arm', { role: 'status' }, h('span', { html: `Press a key for <b>${esc(T.draft.name)}</b>, or click one` }), stop);
  } else note = h('span.tk-note', { text: 'Press one while you play to switch' });
  deck.append(h('div.tk-head', null, h('h2.tk-h', { text: 'Your keys' }), note, h('span.grow'), shift.show && !shift.bar.onclick ? '' : shift.bar, gateControl({ compact: true }), create), box);
  if (shift.show || arm) {
    const box2 = h('div.tk-keys.shift', { role: 'group', 'aria-label': 'Your keys with Shift' });
    for (let n = 11; n <= SLOT_COUNT; n++) makeCard(n, box2);
    deck.append(box2);
  }
}

/** Put on a key: the keys light up and wait for the one to use (Escape or Cancel stops it). */
function armKeys(on) {
  T.arm = !!on && !!T.draft;
  renderDeck();
  const b = editCol.querySelector('.te-key');
  if (b) b.setAttribute('aria-pressed', String(T.arm));
}
async function armedPut(n) {
  T.arm = false;
  await putOnKey(n);
  armKeys(false);
}
window.addEventListener(
  'keydown',
  (e) => {
    if (!T.arm || state.page !== 'tones' || document.querySelector('.modal-back, .modal')) return;
    if (e.key === 'Escape') armKeys(false);
    else {
      const d = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
      if (!d || e.ctrlKey || e.altKey || e.metaKey) return;
      const n = slotForDigit(d[1], e.shiftKey);
      if (n === 1) toast({ title: 'Key 1 follows the song', message: 'Pick any other key.', kind: 'info', timeout: 2500 });
      else armedPut(n);
    }
    e.preventDefault();
    e.stopImmediatePropagation(); // (the key would switch to the tone on it)
  },
  true
);

/**
 * Puts the tone you picked on key n. A song tone or preset is saved to your tones first.
 * Asks first when that key already holds a tone; either way Undo puts everything back.
 */
async function putOnKey(n) {
  const d = T.draft;
  if (!d || !n || n < 2) return;
  const mine = d.mine && d.id && byId(d.id);
  const list = mine ? tonelib.list : [...tonelib.list, { id: '@new', name: d.name, slot: null }];
  const change = slotChange(list, mine ? d.id : '@new', n);
  if (change.noop) return;
  if (change.replaces && !(await confirmDialog({ title: `Put it on key ${slotKeyWords(n)}?`, message: slotChangeText(change) + (mine ? '' : ' It is saved to your tones first.'), confirm: `Put on key ${slotKeyWords(n)}` }))) return;
  try {
    let id = d.id;
    let made = null;
    if (!mine) {
      made = await saveNewTone({ name: d.name, kind: d.kind, gear: d.gear, slot: null, from: d.from, ir: d.ir || null, autoCab: d.autoCab !== false, capture: d.capture || null, cabId: d.cabId || null });
      if (!made) return;
      id = made.id;
    }
    const { undo } = await assignSlot(id, n);
    const keepEdits = mine && dirty() ? T.draft : null;
    const t = byId(id);
    T.sel = `mine:${id}`;
    T.saved = { ...clone(t), id, mine: true };
    T.draft = keepEdits ? { ...keepEdits, slot: n } : { ...clone(t), id, mine: true };
    if (made && !T.live) useTone(id);
    render();
    flash(n);
    toast({
      title: `${t.name} is on key ${slotKeyWords(n)}`,
      message: change.replaces ? `${change.replaces.name} is still in your tones.` : 'Press its number while you play to switch to it.',
      kind: 'ok',
      timeout: 8000,
      actions: [
        {
          label: 'Undo',
          onClick: async () => {
            try {
              await undo();
              if (made) await removeTone(made.id);
              if (T.draft && T.draft.id === id) {
                if (made) {
                  T.draft = { ...T.draft, id: null, mine: false, slot: null };
                  T.saved = { ...T.saved, id: null, mine: false, slot: null };
                  T.sel = null;
                } else T.draft.slot = T.saved.slot = change.from;
              }
              render();
            } catch (err) {
              toast({ title: 'Couldn’t undo it', message: err.message, kind: 'err' });
            }
          },
        },
      ],
    });
  } catch (err) {
    toast({ title: 'Couldn’t put it on the key', message: err.message, kind: 'err' });
  }
}

function flash(n) {
  const el = deck.querySelector(`.tk-card[data-key="${n}"]`);
  if (!el) return;
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 900);
}

/** Takes a tone off its key (it stays in your tones), with Undo. */
async function offKey(tone) {
  try {
    const { change, undo } = await assignSlot(tone.id, null);
    if (T.draft && T.draft.id === tone.id) T.draft.slot = T.saved.slot = null;
    render();
    toast({ title: `${tone.name} is off key ${slotKeyWords(change.from)}`, message: 'It’s still in your tones.', kind: 'ok', timeout: 6000, actions: [{ label: 'Undo', onClick: async () => (await undo(), T.draft && T.draft.id === tone.id && (T.draft.slot = T.saved.slot = change.from), render()) }] });
  } catch (err) {
    toast({ title: 'Couldn’t change the key', message: err.message, kind: 'err' });
  }
}

// keys: ↑/↓ move through the list (hearing each on your guitar)
document.addEventListener(
  'keydown',
  (e) => {
    if (state.page !== 'tones') return;
    const a = document.activeElement;
    const typing = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable) && a.type !== 'range';
    if (typing || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey) return;
    // a knob, a menu or the editor has its own use for the arrows
    if (a && a.closest && a.closest('.tones-edit, .tn-deck, .gsh, .modal, .menu, [role="slider"]')) return;
    const items = T.items || [];
    if (!items.length || document.querySelector('.modal-back, .modal')) return;
    e.preventDefault();
    e.stopPropagation();
    if (dirty()) return toast({ title: 'Save your changes or drop them first', message: 'Then the arrow keys move through the list again.', kind: 'info', timeout: 2500 });
    let i = items.findIndex((x) => x.key === T.sel);
    i = i < 0 ? 0 : Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
    select(items[i], { audition: false });
    clearTimeout(T.navT);
    T.navT = setTimeout(() => select(items[i]), 220); // hear it once you stop on it
    const row = listCol.querySelector('.tone-item.on');
    if (row) row.scrollIntoView({ block: 'nearest' });
  },
  true
);

// ------------------------------------------------------------- the lists --
const mineItem = (t) => ({ key: `mine:${t.id}`, tone: t, name: t.name, sub: describeTone(t).text, slot: t.slot, gel: gelOf(t), mine: true });

function mineItems() {
  return uniqueKeys([...tonelib.list].sort((a, b) => (a.slot || 99) - (b.slot || 99) || a.name.localeCompare(b.name)).map(mineItem));
}

/** Yours, narrowed by the search and the sound chips. */
function mineShown() {
  const q = T.filter.trim().toLowerCase();
  return mineItems().filter((it) => {
    const d = describeTone(it.tone);
    return (T.kind === 'all' || d.kind === T.kind) && (T.char === 'all' || d.character === T.char) && (!q || `${it.name} ${d.text}`.toLowerCase().includes(q));
  });
}

function presetItems() {
  const q = T.filter.trim().toLowerCase();
  return TONES.map((t) => ({ t, desc: describeTone(t) }))
    .filter(({ t, desc }) => (T.kind === 'all' || desc.kind === T.kind) && (T.char === 'all' || desc.character === T.char) && (!q || `${t.name} ${t.desc} ${desc.text}`.toLowerCase().includes(q)))
    .map(({ t, desc }) => ({ key: `preset:${t.id}`, tone: { ...t, from: { preset: t.id } }, name: t.name, sub: t.desc || desc.text, gel: t.kind === 'bass' ? '#8c7bff' : '#ffb547' }));
}

/** Song tones: { groups: [{ title, sub, items }], …counts } with list items ready to show. */
function songGroups() {
  const r = groupSongTones(tonelib.library || [], { query: T.filter, kind: T.kind, character: T.char, by: T.by, amps: (caps.st.map && caps.st.map.amps) || null });
  for (const g of r.groups)
    g.rows = g.items.map((it) => {
      const t = it.tone;
      const song = `${it.title}${it.artist ? ` (${it.artist})` : ''}`;
      const also = it.also.length ? ` · also in ${it.also.length === 1 ? it.also[0] : `${it.also.length} more songs`}` : '';
      return {
        key: `song:${it.songId}:${t.kind || 'guitar'}:${t.key}`,
        tone: { ...t, name: `${it.title} · ${t.name}`, from: { songId: it.songId, toneKey: t.key, song } },
        name: T.by === 'artist' ? `${it.title} · ${t.name}` : t.name,
        sub: `${it.desc.text}${also}`,
        title: it.also.length ? `Also in ${it.also.join(', ')}` : '',
        gel: t.kind === 'bass' ? '#8c7bff' : it.desc.character === 'clean' ? '#33c8e0' : it.desc.character === 'crunch' ? '#ffb547' : it.desc.character === 'lead' ? '#ff4d8d' : '#ff6b3d',
      };
    });
  return r;
}

/** Every row its own key, whatever the files hold (two rows with one key light up together). */
export function uniqueKeys(items) {
  const seen = new Map();
  for (const it of items) {
    const n = seen.get(it.key) || 0;
    seen.set(it.key, n + 1);
    if (n) it.key = `${it.key}#${n + 1}`;
  }
  return items;
}

function seg(label, options, value, onPick, cls = '') {
  const s = h(`div.seg${cls}`, { role: 'group', 'aria-label': label });
  for (const [id, text] of options) {
    const b = h('button', { type: 'button', 'aria-pressed': String(value === id), text });
    b.onclick = () => onPick(id);
    s.append(b);
  }
  return s;
}

const KINDS = [['all', 'Guitar & bass'], ['guitar', 'Guitar'], ['bass', 'Bass']];

/** Goes to one of the three lists: yours, your songs', the presets. */
function showFrom(id) {
  T.find = id;
  keep('stagehand.tonesFrom', id);
  if (id === 'songs') loadLibrary();
  renderList();
  listCol.querySelector('.tn-scroll').scrollTop = 0;
}

function renderList() {
  const old = listCol.querySelector('.tn-scroll');
  const scroll = old ? old.scrollTop : 0;
  listCol.innerHTML = '';
  const count = tonelib.list.length;
  const tabs = h('div.gseg.tones-tabs', { role: 'tablist', 'aria-label': 'Where to look', style: { '--gel': 'var(--gel-bass)' } });
  for (const [id, label] of [['mine', count ? `Yours · ${count}` : 'Yours'], ['songs', 'In my songs'], ['presets', 'Presets']]) {
    const b = h('button', { type: 'button', role: 'tab', 'aria-selected': String(T.find === id), 'aria-pressed': String(T.find === id), text: label });
    b.onclick = () => showFrom(id);
    tabs.append(b);
  }
  const words = { mine: 'Find one of your tones', songs: 'Artist, song, amp or sound', presets: 'Find a preset' }[T.find];
  const q = h('input.input.tones-find', { type: 'search', placeholder: words, 'aria-label': words, value: T.filter });
  const box = h(`div.tones-items.${T.find === 'mine' ? 'mine-items' : 'find-items'}`);
  q.oninput = () => {
    T.filter = q.value;
    renderItems(box);
  };
  const kind = h(`button.btn.soft.tn-kind${T.kind === 'all' ? '' : '.on'}`, { type: 'button', title: 'Show guitar tones, bass tones or both', html: `<span>${esc(KINDS.find((k) => k[0] === T.kind)[1])}</span>${icon('chevron')}` });
  kind.onclick = () => {
    const r = kind.getBoundingClientRect();
    showMenu(r.right, r.bottom + 4, KINDS.map(([id, label]) => ({ label, icon: T.kind === id ? 'check' : null, onClick: () => ((T.kind = id), renderList()) })), { align: 'right' });
  };
  // the MX-50 under the list: a sound of its own, on the right in the rig's place when it's picked
  const mx = h(`button.tn-mx${T.mx ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(T.mx), title: 'The MX-50 multi-effects unit: presets for any style, pick one and play' }, h('span.tn-mxpic', { 'aria-hidden': 'true' }), h('span.tn-mxt', null, h('b', { text: 'MX-50' }), h('span', { text: 'Multi-effects: a preset for any style' })), h('span.tn-mxgo', { html: icon('chevronRight'), 'aria-hidden': 'true' }));
  mx.onclick = () => showMx(!T.mx);
  listCol.append(
    h('h1.page-title.tn-h1', { text: 'Tones' }), // (the banner says it; this one is for screen readers)
    h('div.tn-find', null, tabs, h('div.tn-row', null, q, kind), h('div.tones-filters', null, seg('Sound', [['all', 'Any'], ...CHARACTERS], T.char, (v) => ((T.char = v), renderList())))),
    h('div.tn-scroll', null, box),
    mx
  );
  renderItems(box);
  listCol.querySelector('.tn-scroll').scrollTop = scroll;
}

function row(it) {
  const on = T.sel === it.key;
  const r = h(`div.tone-item${on ? '.on.lit' : ''}`, { style: { '--gel': it.gel }, draggable: 'true', title: it.title || '' });
  r.ondragstart = (e) => {
    e.dataTransfer.setData('text/x-stagehand-tone', it.key);
    e.dataTransfer.effectAllowed = 'copy';
  };
  // the key it's on (its colour as a small accent), or a small dot in that column
  r.append(it.slot ? h('span.tslot', { text: slotKey(it.slot), title: `On key ${slotKeyWords(it.slot)}` }) : h('span.tslot.none', { 'aria-hidden': 'true' }));
  const main = h('button.ti-main', { type: 'button' }, h('b', { text: it.name }), h('span', { text: it.sub || '' }));
  main.onclick = () => {
    // a second click on the name renames it (the list is redrawn in between, so it's counted here)
    const twice = it.mine && T.lastClick.key === it.key && performance.now() - T.lastClick.t < 400;
    T.lastClick = { key: it.key, t: performance.now() };
    if (twice) return renameTone(it.tone.id);
    select(it);
  };
  r.append(main);
  const rb = realBadge(it.tone, { small: true });
  if (rb) r.append(rb);
  r.append(demoButton(it.tone, `tones:${it.key}`));
  const menuFor = (x, y) => {
    const items = [{ label: 'Try it on my guitar', icon: 'play', onClick: () => select(it) }];
    const keyItems = [];
    const keyItem = (n) => ({ label: `Key ${slotKeyWords(n)}`, hint: bySlot(n) ? bySlot(n).name : 'empty', onClick: async () => (await select(it, { audition: false })) && putOnKey(n) });
    for (let n = 2; n <= 10; n++) if (it.slot !== n) keyItems.push(keyItem(n));
    keyItems.push({ label: 'Shift + key', icon: 'plus', submenu: Array.from({ length: 10 }, (_, i) => 11 + i).filter((n) => it.slot !== n).map(keyItem) });
    if (it.mine) items.push({ label: 'Rename…', icon: 'edit', hint: 'F2', onClick: () => renameTone(it.tone.id) }, { label: 'Save as a copy', icon: 'copy', onClick: () => copyOf(it.tone) });
    items.push({ label: 'Put on a key', icon: 'plus', submenu: keyItems });
    if (it.mine) {
      if (it.slot) items.push({ label: 'Take it off its key', icon: 'x', onClick: () => offKey(it.tone) });
      items.push('-', { label: 'Delete', icon: 'trash', onClick: () => del(it.tone) });
    } else items.push({ label: 'Save to my tones', icon: 'plus', onClick: async () => (await select(it)) && save() });
    showMenu(x, y, items);
  };
  r.oncontextmenu = (e) => {
    e.preventDefault();
    menuFor(e.clientX, e.clientY);
  };
  if (it.mine) {
    const dots = h('button.icon-btn.ti-more', { type: 'button', title: 'Rename, copy, keys, delete', 'aria-label': `More for ${it.name}`, html: icon('more') });
    dots.onclick = () => {
      const b = dots.getBoundingClientRect();
      menuFor(b.left, b.bottom + 4);
    };
    r.append(dots);
  }
  return r;
}

/** A copy of one of yours, under a name of its own. */
async function copyOf(t) {
  try {
    const made = await saveNewTone({ name: t.name, kind: t.kind, gear: t.gear, slot: null, from: t.from, ir: t.ir || null, autoCab: t.autoCab !== false, capture: t.capture || null, cabId: t.cabId || null });
    if (made) toast({ title: `${made.name} is in your tones`, kind: 'ok', timeout: 2500 });
  } catch (err) {
    toast({ title: 'Couldn’t copy it', message: err.message, kind: 'err' });
  }
}

/** Nothing found (or nothing there yet), with the next place to look. */
function nothing(text, label, go) {
  const b = h('button.btn.small.soft', { type: 'button', text: label });
  b.onclick = go;
  return h('div.tn-none', null, h('p', { text }), b);
}

function renderItems(box) {
  box.innerHTML = '';
  if (T.find !== 'songs') {
    const mine = T.find === 'mine';
    const list = (T.items = mine ? mineShown() : presetItems());
    for (const it of list) box.append(row(it));
    if (list.length) return;
    if (mine && !tonelib.list.length) box.append(nothing('None of your own yet. Every legend starts with somebody else’s sound.', 'Look at the presets', () => showFrom('presets')));
    else box.append(nothing('Nothing here by that name.', 'Look in my songs', () => showFrom('songs')));
    return;
  }
  if (!tonelib.library) {
    T.items = [];
    const bar = readingBar();
    box.append(bar.el);
    T.readBar = bar;
    loadLibrary(); // the page may open here from last time: start reading (once) whenever this shows
    return;
  }
  // the real amps your songs use that you haven't got yet: all in one go
  const counts = {};
  for (const g of tonelib.library || [])
    for (const t of g.tones) {
      const a = ampOf(t);
      const k = a && caps.st.map.amps && caps.st.map.amps[a.key];
      if (k && !packForCurated(k)) counts[k] = (counts[k] || 0) + 1;
    }
  const keys = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  if (keys.length || batch.on) {
    const strip = h('div.ra-libstrip');
    const tones = keys.reduce((n, k) => n + counts[k], 0);
    strip.append(h('span.real-badge.off', { text: 'MODEL' }), h('span.grow', { text: batch.on ? `Getting real amps · ${batch.i} of ${batch.n}` : `${tones} of your song tones play modelled amps. ${keys.length} real ${keys.length === 1 ? 'amp' : 'amps'} to get.` }));
    if (!batch.on) {
      const b = h('button.btn.small.glow-primary', { type: 'button', html: `${icon('download')}<span>Get all ${keys.length}</span>` });
      b.onclick = () => getAllRealAmps(keys);
      strip.append(b);
    }
    box.append(strip);
  }
  const r = songGroups();
  const filtered = T.filter.trim() || T.kind !== 'all' || T.char !== 'all';
  const say = h('div.tones-count', { text: r.distinct ? (filtered ? `${r.count.toLocaleString()} of ${r.distinct.toLocaleString()} different tones` : `${r.distinct.toLocaleString()} different tones in your songs${r.total > r.distinct ? ` (${(r.total - r.distinct).toLocaleString()} repeats left out)` : ''}`) : 'No tones found in your songs.' });
  box.append(h('div.tn-tally', null, say, seg('Group', [['song', 'By song'], ['artist', 'By artist']], T.by, (v) => ((T.by = v), keep('stagehand.tonesBy', v), renderList()))));
  const rows = [];
  for (const g of r.groups) {
    box.append(h('div.tones-group', null, h('span', { text: g.title }), g.sub ? h('small', { text: g.sub }) : ''));
    for (const it of g.rows) {
      rows.push(it);
      box.append(row(it));
    }
  }
  if (r.distinct && !r.count) box.append(h('div.tones-hint', { text: 'Nothing matches. Try fewer words, or Any for the sound.' }));
  if (r.hidden) box.append(h('div.tones-hint', { text: `${r.hidden.toLocaleString()} more: type an artist, a song or an amp to narrow it down.` }));
  T.items = rows;
}

async function loadLibrary() {
  if (tonelib.library || T.libLoading) return;
  T.libLoading = true;
  try {
    await songToneLibrary();
  } catch (err) {
    toast({ title: 'Couldn’t read your songs’ tones', message: err.message, kind: 'err' });
  }
  T.libLoading = false;
  if (state.page === 'tones') renderList();
}

// ------------------------------------------------------------ selecting --
function clone(t) {
  return { ...t, gear: orderedGear(t).map((g, i) => ({ ...g, knobs: { ...(g.knobs || {}) }, order: i })) };
}

/** Asks before unsaved changes are dropped. True when it's fine to go on. */
async function okToDrop() {
  if (!dirty()) return true;
  return confirmDialog({ title: 'Drop your changes?', message: `Your changes to ${T.saved.name} aren’t saved. It goes back to how it was.`, confirm: 'Drop changes', danger: true });
}

/** A tone as it's edited here: a copy that says whether it's one of yours. */
const asDraft = (t) => ({ ...clone(t), id: t.id, mine: true });

/** Picks a tone: you hear it (audition) and can edit it. Never changes a key. */
async function select(it, { audition = true } = {}) {
  const wasMx = T.mx;
  T.mx = false;
  if (T.sel === it.key && T.draft && !dirty()) {
    if (audition) hear(T.draft);
    if (wasMx) render();
    return true;
  }
  if (!(await okToDrop())) return (T.mx = wasMx), false;
  take(it);
  if (audition) hear(T.draft);
  render();
  return true;
}

/** Puts a tone in the editor, with a clean slate for undo. */
function take(it) {
  T.arm = false;
  T.sel = it.key;
  T.draft = { ...clone(it.tone), id: it.mine ? it.tone.id : null, name: it.tone.name, slot: it.mine ? it.tone.slot : null, from: it.tone.from || null, mine: !!it.mine, gel: it.gel };
  T.saved = clone(T.draft);
  fresh();
}

function fresh() {
  T.block = null;
  T.parked = null;
  T.hist.clear();
  T.ab = 'now';
  closeShelf(false);
}

/** Plays this tone as it is saved (your tone on its key, or the song's / preset as a try). */
function hear(d) {
  T.live = false;
  if (d.mine && d.id && byId(d.id)) useTone(d.id);
  else rig.setLiveTone({ ...d, fromLabel: d.from && d.from.song ? `Trying a tone from ${d.from.song}` : 'Trying a preset (not saved)', gel: d.gel || gelOf(d) });
}

/** What Before | Now has you listening to. */
const heard = () => (T.ab === 'before' && T.saved ? T.saved : T.draft);

function pushLive() {
  const d = T.draft;
  if (!d) return;
  const go = () => {
    T.liveT = performance.now();
    T.live = true;
    rig.setLiveTone({ ...heard(), name: d.name, fromLabel: T.ab === 'before' ? 'The saved version' : 'Editing in Tones (not saved yet)', gel: gelOf(d) });
  };
  clearTimeout(T.liveTimer);
  const since = performance.now() - T.liveT;
  if (since > 35) go(); // (heard while the knob turns, not after)
  else T.liveTimer = setTimeout(go, 35 - since);
}

/** After any change: hear it, and show whether it differs from the saved tone. */
function changed() {
  T.ab = 'now';
  pushLive();
  markDirty();
}

const renumber = (d) => {
  d.gear = orderedGear(d);
  d.gear.forEach((g, i) => (g.order = i));
};

/** Every change to the sound goes through here, so Undo can take it back. key: one knob's turn is one step. */
function edit(fn, { key = '', draw = true } = {}) {
  const d = T.draft;
  if (!d) return;
  const picked = d.gear[T.block];
  T.hist.push(soundOf(d), key);
  fn();
  renumber(d); // (same objects, so an open knob keeps turning its own piece)
  if (picked && d.gear.includes(picked)) T.block = d.gear.indexOf(picked);
  changed();
  if (draw) redraw();
}

function redraw() {
  drawBoard();
  drawPiece();
}

/** Lays a remembered sound over the draft. The piece you had picked stays picked. */
function lay(sound) {
  const d = T.draft;
  const had = d.gear[T.block];
  Object.assign(d, sound);
  const i = had ? d.gear.findIndex((g) => g.key === had.key && g.slot === had.slot) : -1;
  T.block = i >= 0 ? i : Math.max(0, d.gear.findIndex((g) => g.slot === 'amp'));
}

function step(way) {
  const d = T.draft;
  const to = d && T.hist[way](soundOf(d));
  if (!to) return;
  closeShelf(false);
  lay(JSON.parse(to));
  T.ab = 'now';
  if (dirty()) pushLive();
  else hear(d);
  redraw();
  markDirty();
}

/** The status, the buttons and the tags: everything that says whether it's saved. */
function markDirty() {
  const d = T.draft;
  if (!d || !editCol.querySelector('.te-bar')) return;
  const on = dirty();
  const show = (sel, yes) => {
    const el = editCol.querySelector(sel);
    if (el) el.hidden = !yes;
    return el;
  };
  const said = show('.te-dirty', on);
  if (on && said) {
    const list = words(T.saved, d);
    said.lastElementChild.textContent = `Not saved${list.length ? `: ${list.join(' · ')}` : ''}`;
    said.title = list.join('\n');
  }
  show('.te-from', !on);
  show('.te-ab', on);
  for (const b of editCol.querySelectorAll('.te-ab button')) b.setAttribute('aria-pressed', String(b.dataset.ab === T.ab));
  show('.te-revert', on);
  show('.te-savenew', on && d.mine);
  const s = show('.te-save', !d.mine || on); // nothing to save: no button
  if (s) {
    s.textContent = d.mine ? `Save over “${T.saved.name}”` : 'Save to my tones';
    s.title = d.mine ? `${T.saved.name} will sound like this from now on. The old sound stays under Go back to…` : 'Makes your own copy';
  }
  const t = d.mine && byId(d.id);
  show('.te-back', !!t && (on || !!(t.past && t.past.length) || (t.first && differs(t.first, t)) || !!(t.from && (t.from.songId || (t.from.preset && presetOf(t) && differs(presetOf(t), t))))));
  const tool = (sel, can) => {
    const b = editCol.querySelector(sel);
    if (b) b.disabled = !can;
  };
  tool('.tn-undo', T.hist.canUndo);
  tool('.tn-redo', T.hist.canRedo);
  paintUse();
}

/** Back to the saved tone, and hear it (Undo brings the changes back). */
function revert() {
  if (!T.saved) return;
  clearTimeout(T.liveTimer);
  closeShelf(false);
  if (dirty()) T.hist.push(soundOf(T.draft));
  lay(JSON.parse(soundOf(clone(T.saved))));
  T.ab = 'now';
  hear(T.draft);
  render();
}

// -------------------------------------------------------------- go back --
const presetOf = (t) => {
  const p = t.from && t.from.preset && TONES.find((x) => x.id === t.from.preset);
  return p ? { ...p, autoCab: true, ir: null, capture: null, cabId: null } : null;
};

function when(at) {
  const d = new Date(at);
  const old = Date.now() - at > 6 * 864e5;
  return d.toLocaleString([], old ? { month: 'short', day: 'numeric' } : { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

/** An older sound, loaded as a change you can hear: nothing is written until you save. */
function loadVersion(version, what) {
  const d = T.draft;
  closeShelf(false);
  T.hist.push(soundOf(d));
  lay(JSON.parse(soundOf(clone({ autoCab: true, ...version }))));
  T.block = Math.max(0, d.gear.findIndex((g) => g.slot === 'amp'));
  T.ab = 'now';
  if (dirty()) pushLive();
  else hear(d);
  render();
  if (dirty()) toast({ title: what, message: 'Have a listen. It isn’t saved until you say so.', kind: 'info', timeout: 4000 });
}

function goBackMenu(btn) {
  const d = T.draft;
  const t = d && d.mine && byId(d.id);
  if (!t) return;
  const items = [];
  if (dirty()) items.push({ label: 'As last saved', icon: 'restore', onClick: revert });
  let newer = t;
  for (const v of t.past || []) {
    const next = words(v, newer);
    items.push({ label: `${when(v.at)} · before ${next.slice(0, 2).join(', ') || 'a change'}`, icon: 'history', onClick: () => loadVersion(v, 'An earlier version') });
    newer = v;
  }
  if (t.first && differs(t.first, t)) items.push({ label: 'The way it started', icon: 'flag', onClick: () => loadVersion(t.first, 'The way it started') });
  const p = presetOf(t);
  if (p && differs(p, t)) items.push({ label: 'Stagehand’s own version', icon: 'star', onClick: () => loadVersion(p, 'Stagehand’s own version') });
  if (t.from && t.from.songId)
    items.push({
      label: 'The song’s own tone',
      icon: 'music',
      onClick: async () => {
        try {
          const song = (await songToneLibrary()).find((x) => x.songId === t.from.songId);
          const own = song && song.tones.find((x) => x.key === t.from.toneKey);
          if (!own) return toast({ title: 'That song isn’t here any more', kind: 'info', timeout: 3000 });
          if (T.draft === d) loadVersion(own, 'The song’s own tone');
        } catch (err) {
          toast({ title: 'Couldn’t read the song’s tones', message: err.message, kind: 'err' });
        }
      },
    });
  const r = btn.getBoundingClientRect();
  showMenu(r.left, r.top - 4, items);
}

// --------------------------------------------------------------- saving --
const whole = (d) => ({ kind: d.kind, gear: d.gear, from: d.from, ir: d.ir || null, autoCab: d.autoCab !== false, capture: d.capture || null, cabId: d.cabId || null });

async function save() {
  const d = T.draft;
  if (!d) return;
  try {
    clearTimeout(T.liveTimer);
    closeShelf(false);
    const was = d.mine && byId(d.id) ? JSON.parse(JSON.stringify(byId(d.id))) : null;
    const list = was ? words(T.saved, d) : [];
    const saved = was ? await saveTone({ ...whole(d), id: d.id, name: was.name, slot: was.slot }) : await saveNewTone({ ...whole(d), name: d.name, slot: null });
    if (!saved) return;
    did('tone-make');
    T.sel = `mine:${saved.id}`;
    T.draft = asDraft(saved);
    T.saved = clone(T.draft);
    T.ab = 'now';
    if (!was) T.hist.clear();
    useTone(saved.id);
    T.live = false;
    if (was)
      toast({
        title: `Saved over ${saved.name}`,
        message: list.join(' · ') || 'The old sound is under Go back to…',
        kind: 'ok',
        timeout: 10000,
        actions: [{ label: 'Undo', onClick: () => unsave(was) }],
      });
    else toast({ title: `${saved.name} is in your tones`, message: 'Put it on a key and it’s one press away while you play.', kind: 'ok', timeout: 2500 });
    render();
  } catch (err) {
    toast({ title: 'Couldn’t save the tone', message: err.message, kind: 'err' });
  }
}

/** Takes a Save over back: the tone is as it was, and your changes are unsaved again. */
async function unsave(was) {
  try {
    const now = byId(was.id);
    if (!now) return;
    const old = await saveTone({ ...was, name: now.name, slot: now.slot, undo: true });
    if (!T.draft || T.draft.id !== was.id) return;
    T.saved = asDraft(old);
    if (dirty()) pushLive();
    else hear(T.draft);
    render();
  } catch (err) {
    toast({ title: 'Couldn’t undo it', message: err.message, kind: 'err' });
  }
}

/** A copy under a name of its own, with your changes; the tone you had stays as it was saved. */
async function copyIt(d) {
  const was = { mine: d.mine, id: d.id, slot: d.slot };
  Object.assign(d, { mine: false, id: null, slot: null });
  await save();
  if (T.draft === d) (Object.assign(d, was), markDirty()); // (never mind)
}

/** The big name, typed over: a new name is saved by itself, straight away. */
function newName(d, box) {
  if (T.draft !== d || !box.isConnected) return;
  const name = box.value.replace(/\s+/g, ' ').trim();
  const stored = d.mine && byId(d.id);
  if (!stored) {
    // a song's tone or a preset: it's what you'll save it as
    if (name) d.name = name;
    box.value = d.name;
    return;
  }
  if (!name || name === stored.name) return void (box.value = stored.name);
  const bad = nameProblem(name, tonelib.list, d.id);
  if (bad) {
    box.value = stored.name;
    return void toast({ title: 'About the name', message: bad, kind: 'info', timeout: 3500 });
  }
  saveName(d.id, name).catch((err) => toast({ title: 'Couldn’t rename it', message: err.message, kind: 'err' }));
}

// ----------------------------------------------------------- the shelf --
const onBoard = () => {
  const used = new Set();
  for (const g of (T.draft && T.draft.gear) || []) used.add(g.slot === 'cab' ? (CAB_RE.exec(g.key) || [])[1] || g.key : g.key);
  return used;
};

/** The gear shelf takes the lists' place. spot: the piece to swap (null: adding). */
function openShelf(spot = null) {
  const d = T.draft;
  if (!d || !GEAR.length) return;
  const g = spot === null ? null : d.gear[spot];
  if (spot !== null && !g) return;
  T.arm = false;
  renderDeck();
  T.shelf = g ? { spot, cur: spot, was: { ...g, knobs: { ...g.knobs } }, autoCab: d.autoCab, capture: d.capture || null } : { spot: null };
  listCol.hidden = true;
  const cat = g ? (g.slot === 'amp' ? (/^Bass_|^DI_/.test(g.key) ? 'bassamps' : 'amps') : (GEAR.find((it) => samePiece(it, g)) || {}).cat) : 'drive';
  shelf.show({ items: GEAR, kind: d.kind, slot: g && g.slot, was: T.shelf.was, cat, heading: g ? `Swap the ${pieceName(g.key)} for…` : `Add to ${d.name}` });
  paintShelf();
  shelf.focus();
}

function closeShelf(refocus = true) {
  if (!T.shelf) return;
  T.shelf = null;
  shelf.hide();
  listCol.hidden = false;
  if (refocus) editCol.querySelector('.tn-add')?.focus({ preventScroll: true });
}

function paintShelf() {
  const sh = T.shelf;
  if (sh && T.draft) shelf.update({ now: sh.spot === null ? null : T.draft.gear[sh.cur], used: onBoard() });
}

/** A piece clicked on the shelf: on the board in its place, picked, and heard. */
function fromShelf(it) {
  const d = T.draft;
  const sh = T.shelf;
  if (!d || !sh) return;
  if (sh.spot === null) {
    const r = addPiece(d, it);
    if (r.full) return toast(fullWords());
    edit(() => Object.assign(d, r.patch), { draw: false });
    T.block = r.sel;
    redraw();
    if (r.why) toast({ title: `${it.name} is in its place`, message: r.why, kind: 'info', timeout: 3200 });
  } else {
    // swapping: every click takes the same spot, so what you had goes back there first
    const gear = d.gear.filter((_, i) => i !== sh.cur).map((g) => ({ ...g }));
    gear.splice(sh.spot, 0, { ...sh.was, knobs: { ...sh.was.knobs } });
    gear.forEach((g, i) => (g.order = i));
    const before = { ...d, gear };
    if (sh.was.slot === 'amp') before.capture = sh.capture;
    if (sh.was.slot === 'cab') before.autoCab = sh.autoCab;
    const r = samePiece(it, sh.was) ? { patch: { gear, capture: before.capture, autoCab: before.autoCab }, sel: sh.spot } : addPiece(before, it, { replace: sh.spot });
    edit(() => Object.assign(d, r.patch), { draw: false });
    T.block = sh.cur = r.sel;
    redraw();
  }
  boardWrap.querySelector(`.rb-piece[data-i="${T.block}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** Takes the picked pedal or rack unit off (the amp and cabinet only swap). */
function takeOff() {
  const d = T.draft;
  const g = d && d.gear[T.block];
  if (!g || g.slot === 'amp' || g.slot === 'cab') return;
  const r = removePiece(d, T.block);
  if (!r) return;
  closeShelf(false);
  edit(() => Object.assign(d, r), { draw: false });
  T.block = Math.min(T.block, d.gear.length - 1);
  redraw();
  toast({ title: `Took off ${pieceName(g.key)}`, kind: 'info', timeout: 2600, actions: [{ label: 'Undo', onClick: () => T.draft === d && step('undo') }] });
}

/** A piece sent over from Gear, with the knobs you set there: added, not saved. */
function fromGear({ key, knobs }) {
  const d = T.draft;
  const it = GEAR.find((x) => x.key === key || (x.keys && Object.values(x.keys).includes(key)));
  if (!d || !it) return;
  const r = addPiece(d, it);
  if (r.full) return toast(fullWords());
  const piece = r.patch.gear[r.sel];
  if (it.t === 'cab') piece.key = key;
  Object.assign(piece.knobs, knobs || {});
  edit(() => Object.assign(d, r.patch), { draw: false });
  T.block = r.sel;
  render();
  toast({ title: `${it.name} is in ${d.name}`, message: 'Have a play. It isn’t saved until you say so.', kind: 'info', timeout: 6000, actions: [{ label: 'Undo', onClick: () => T.draft === d && step('undo') }] });
}

async function del(tone) {
  if (!(await confirmDialog({ title: `Delete ${tone.name}?`, message: 'It’s removed from your tones (songs keep their own).', confirm: 'Delete', danger: true }))) return;
  await removeTone(tone.id);
  if (T.draft && T.draft.id === tone.id) {
    T.draft = T.saved = null;
    T.sel = null;
    fresh();
  }
  render();
}

// --------------------------------------------------------------- editor --
const SLOT_WORDS = { pre: 'Pedal, before the amp', post: 'Pedal, in the amp’s loop', amp: 'Amp', cab: 'Cabinet', rack: 'Rack unit' };
let board = null; // the rig on the right, with its cables (gearbench.js)
let boardWrap = null;
let side = null; // the column beside it: the piece you picked
let pieceOff = null;

// the MX-50's own place: built once and only shown or hidden (a knob on it may be mid-turn)
const mxBack = h('button.btn.soft.tn-mxback', { type: 'button' });
mxBack.onclick = () => showMx(false);
const mxPane = h('div.tn-mxpane', { hidden: true }, h('div.te-head', null, h('div.te-title', null, h('small.te-kicker', { text: 'Multi-effects · 50 presets, 50 of your own' }), h('h2.tn-mxname', { text: 'MX-50' })), mxBack), h('div.tn-mxhost', null, floor));
editCol.append(mxPane);

/** Shows the MX-50 in the rig's place, or goes back to the tone you had picked. */
function showMx(on) {
  T.mx = !!on;
  T.arm = false;
  closeShelf(false);
  if (on) stopDemo();
  render();
}

function clearEditor() {
  if (board) board.dispose();
  if (pieceOff) pieceOff();
  board = boardWrap = side = pieceOff = null;
  for (const c of [...editCol.childNodes]) if (c !== mxPane) c.remove();
}

/** Is what you see here what your guitar plays right now? */
function onGuitar() {
  const d = T.draft;
  if (!d) return false;
  if (!T.live && d.mine && d.id) return rig.mode === 'preset' && rig.toneId === d.id;
  return rig.mode === 'live' && !!rig.liveTone && rig.liveTone.name === d.name && !rig.liveTone.mfx;
}

function paintUse() {
  const b = editCol.querySelector('.te-use');
  if (!b) return;
  const is = onGuitar();
  const lit = is && rig.on;
  b.classList.toggle('on', lit);
  b.setAttribute('aria-pressed', String(is));
  b.lastElementChild.textContent = lit ? 'On your guitar' : is ? 'Plug in to play it' : 'Play it on my guitar';
}

function renderEditor() {
  clearEditor();
  mxPane.hidden = !T.mx;
  const d = T.draft;
  if (T.mx) {
    mxBack.innerHTML = `${icon('chevronLeft')}<span>${d ? `Back to ${esc(d.name)}` : 'Back'}</span>`;
    floor.set(true);
    return;
  }
  if (!d) {
    closeShelf(false);
    editCol.append(h('div.tones-empty', null, decorativeImage('empty-tones'), h('h2', { text: 'Pick a tone' }), h('p', { text: 'Click a key, one of your tones or one from your songs to hear it on your guitar. Picking a tone never changes your keys.' })));
    return;
  }
  editCol.style.setProperty('--gel', gelOf(d));

  // the name is the big title, like a piece's name on the Gear page; click it to rename
  const name = h('input.input.te-name', { value: d.name, 'aria-label': 'Tone name', maxlength: String(NAME_MAX), spellcheck: 'false', title: 'Click to rename' });
  name.onkeydown = (e) => {
    e.stopPropagation(); // (the letters are for the name)
    if (e.key === 'Escape') name.value = d.name;
    if (e.key === 'Enter' || e.key === 'Escape') name.blur();
  };
  name.onblur = () => newName(d, name);
  // the small line over the name: guitar or bass, a real amp, where it is
  const real = realBadge(d);
  const where = d.mine ? (d.slot ? `Key ${slotKeyWords(d.slot)}` : 'Not on a key') : d.from && d.from.song ? 'From a song' : d.from && d.from.preset ? 'Preset' : '';
  const kicker = h('small.te-kicker', null, d.kind === 'bass' ? 'Bass' : 'Guitar', real ? [' · ', h('span.te-real', { text: 'Real amp', title: real.title })] : '', where ? ` · ${where}` : '');
  const demo = demoButton(() => heard() || d, 'tones:editor', { label: 'Demo riff', cls: 'big', loop: true });
  demo.classList.add('te-demo');
  const use = h('button.btn.soft.sr-live.te-use', { type: 'button', title: 'Your guitar plays through this tone' }, h('span.rr-led'), h('span'));
  use.onclick = () => (dirty() ? pushLive() : hear(d), paintUse());

  // the rig, and the piece you picked beside it
  boardWrap = h('div.rr-board.tn-board');
  side = h('div.tn-side.sr-side');

  // what you do with it: along the bottom
  const keyBtn = h('button.btn.soft.te-key', { type: 'button', 'aria-pressed': String(T.arm), html: `${icon('key')}<span>${d.mine && d.slot ? 'Move to another key' : 'Put on a key'}</span>`, 'aria-label': d.mine && d.slot ? 'Move to another key' : 'Put on a key', title: 'Then press or click the key it should go on: 2 to 0, or Shift and a key' });
  keyBtn.onclick = () => armKeys(!T.arm);
  // the tools across the top of the board
  const add = h('button.btn.primary.tn-add', { type: 'button', html: `${icon('plus')}<span>Add gear</span>`, title: 'Pick a pedal, amp or cabinet and hear it' });
  add.onclick = () => (T.shelf && T.shelf.spot === null ? closeShelf() : openShelf());
  const undoB = h('button.icon-btn.tn-undo', { type: 'button', title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', html: UNDO_SVG });
  undoB.onclick = () => step('undo');
  const redoB = h('button.icon-btn.tn-redo', { type: 'button', title: 'Redo (Ctrl+Shift+Z)', 'aria-label': 'Redo', html: REDO_SVG });
  redoB.onclick = () => step('redo');
  const lab = h('button.btn.tn-lab', { type: 'button', html: `${icon('amp')}<span>Open The Lab</span>`, title: 'The whole rig, big, with every piece of gear on the wall' });
  lab.onclick = () => openLab();
  const tools = h('div.tn-tools', null, add, undoB, redoB, h('span.grow'), lab);

  // whether it's saved: what changed, and hear it both ways
  const say = h('span.te-from', { text: d.mine ? (d.from && d.from.song ? `Saved. First from ${d.from.song}` : 'Saved. Change anything: nothing is kept until you say so.') : d.from && d.from.song ? 'Saving makes your own copy. The song keeps its tone.' : 'Saving makes your own copy.' });
  const said = h('span.te-dirty', { role: 'status' }, h('i'), h('span'));
  const ab = h('div.seg.te-ab', { role: 'group', 'aria-label': 'Hear the saved tone or yours' });
  for (const [id, label, tip] of [['before', 'Before', 'Hear it as it’s saved'], ['now', 'Now', 'Hear your changes']]) {
    const b = h('button', { type: 'button', 'data-ab': id, text: label, title: tip });
    b.onclick = () => {
      T.ab = id;
      pushLive();
      markDirty();
    };
    ab.append(b);
  }
  const backB = h('button.btn.soft.te-back', { type: 'button', html: `${icon('restore')}<span>Go back to…</span>`, title: 'Earlier versions, and the way it started' });
  backB.onclick = () => goBackMenu(backB);
  const revertBtn = h('button.btn.soft.te-revert', { type: 'button', text: 'Drop changes', title: 'Back to the saved tone (Undo brings them back)' });
  revertBtn.onclick = () => revert();
  const newBtn = h('button.btn.soft.te-savenew', { type: 'button', text: 'Save as new', title: 'A new tone with these changes. The one you had stays as it was' });
  newBtn.onclick = () => copyIt(d);
  const saveBtn = h('button.btn.te-save.glow-primary', { type: 'button' });
  saveBtn.onclick = () => save();
  const more = h('button.icon-btn', { type: 'button', title: 'More', 'aria-label': 'More', html: icon('more') });
  more.onclick = () => {
    const items = [];
    if (d.mine && d.slot) items.push({ label: `Take it off key ${slotKeyWords(d.slot)}`, icon: 'x', onClick: () => offKey(byId(d.id)) });
    if (d.mine) items.push({ label: 'Rename…', icon: 'edit', onClick: () => renameTone(d.id) }, { label: 'Save as a copy', icon: 'copy', onClick: () => copyIt(d) });
    items.push({ label: 'Jam with it', icon: 'guitar', onClick: () => setPage('play') });
    if (d.mine) items.push('-', { label: 'Delete', icon: 'trash', onClick: () => del(byId(d.id)) });
    const r = more.getBoundingClientRect();
    showMenu(r.right, r.top - 4, items, { align: 'right' });
  };

  mxPane.before(
    h('div.te-head', null, h('div.te-title', null, kicker, h('label.te-namebox', null, name, h('span.te-pen', { html: icon('edit'), 'aria-hidden': 'true' }))), h('div.te-acts', null, demo, riffPicker(() => heard() || d, 'tones:editor'), use)),
    h('div.tn-stage', null, tools, boardWrap, side),
    h('div.te-bar', null, h('div.te-say', null, say, said, h('span.grow'), ab), h('div.te-row', null, keyBtn, h('span.grow'), backB, revertBtn, newBtn, saveBtn, more))
  );
  if (T.block === null || T.block >= d.gear.length) T.block = Math.max(0, d.gear.findIndex((g) => g.slot === 'amp'));
  drawBoard();
  drawPiece();
  markDirty();
  paintUse();
}

/** The rig itself: click a piece for its knobs, drag it past its neighbour to swap them. */
function drawBoard() {
  const d = T.draft;
  if (!boardWrap || !d) return;
  if (board) board.dispose();
  board = rigBoard(d, {
    selected: T.block,
    fresh: T.saved ? freshPieces(T.saved, d) : null,
    kind: d.kind === 'bass' ? 'bass' : 'guitar',
    onPick: (i) => {
      T.block = i;
      for (const p of boardWrap.querySelectorAll('.rb-piece')) {
        const on = p.dataset.i === String(i);
        p.classList.toggle('sel', on);
        p.querySelector('.rb-art').setAttribute('aria-pressed', String(on));
      }
      drawPiece();
      // swapping, and you point at another piece: that one is being swapped now
      if (T.shelf && T.shelf.spot !== null && i !== T.shelf.cur) openShelf(i);
    },
    onBypass: (i) => {
      T.block = i;
      stomp();
    },
    onMove: (i, steps) => movePiece(i, steps),
    max: MAX_ON_BOARD,
    onTidy: () => {
      edit(() => (d.gear = putInOrder(d)));
      toast({ title: 'All in order', kind: 'ok', timeout: 5000, actions: [{ label: 'Undo', onClick: () => T.draft === d && step('undo') }] });
    },
  });
  boardWrap.replaceChildren(board);
  paintShelf();
}

/** The picked pedal or rack unit, on or off. */
function stomp() {
  const g = T.draft && T.draft.gear[T.block];
  if (!g) return;
  edit(() => (g.bypass = !g.bypass));
}

/** Moves a pedal along the chain (past the amp it goes into the amp's loop, or out of it); rack units among themselves. */
function movePiece(i, steps) {
  const d = T.draft;
  const g = d.gear[i];
  if (!g) return;
  const rack = g.slot === 'rack';
  const lane = d.gear.filter((x) => (rack ? x.slot === 'rack' : x.slot === 'pre' || x.slot === 'amp' || x.slot === 'post'));
  const from = lane.indexOf(g);
  const to = Math.max(0, Math.min(lane.length - 1, from + steps));
  if (from < 0 || to === from) return drawBoard();
  lane.splice(from, 1);
  lane.splice(to, 0, g);
  closeShelf(false);
  edit(() => {
    const amp = lane.findIndex((x) => x.slot === 'amp');
    lane.forEach((x, n) => {
      if (!rack && amp >= 0 && x.slot !== 'amp') x.slot = n < amp ? 'pre' : 'post';
      x.order = n;
    });
    delete g.at; // it stands square in its new place
    d.gear = orderedGear(d);
    T.block = d.gear.indexOf(g);
  }, { draw: false });
  T.block = d.gear.indexOf(g);
  redraw();
}

/** The column beside the rig: the picked piece's knobs, and what every one of them does. */
function drawPiece() {
  if (pieceOff) pieceOff();
  pieceOff = null;
  const d = T.draft;
  if (!side || !d) return;
  side.innerHTML = '';
  const g = d.gear[T.block];
  if (!g) return void side.append(h('p.gb-none', { text: 'Nothing on the board yet. Press Add gear and pick an amp.' }));
  const cab = g.slot === 'cab' && GEAR.find((it) => it.t === 'cab' && it.keys && Object.values(it.keys).includes(g.key));
  const name = cab ? cab.name : shortGearName(g.key);
  const head = h('div.tn-phead', null, h('div', null, h('small.te-kicker', { text: SLOT_WORDS[g.slot] || 'Pedal' }), h('h3', { text: name })));
  if (g.slot !== 'amp' && g.slot !== 'cab') {
    const b = h(`button.btn.small.rr-onoff${g.bypass ? '' : '.on'}`, { type: 'button', 'aria-pressed': String(!g.bypass), title: 'Stomp it on or off', html: `<span class="rr-led"></span><span>${g.bypass ? 'Off' : 'On'}</span>` });
    b.onclick = stomp;
    head.append(b);
  }
  const acts = h('div.tn-pacts');
  const swap = h('button.btn.small.soft.tn-swap', { type: 'button', text: 'Swap', title: 'Try other pieces in this spot' });
  swap.onclick = () => openShelf(T.block);
  acts.append(swap);
  if (g.slot !== 'amp' && g.slot !== 'cab') {
    const off = h('button.btn.small.ghost.tn-off', { type: 'button', html: `${icon('trash')}<span>Take off</span>`, title: 'Take it off the board (Delete)' });
    off.onclick = takeOff;
    acts.append(off);
  }
  side.append(head, acts);
  const about = () => {
    if (g.key === LOOP_KEY) return;
    const link = h('button.tn-gearlink', { type: 'button', html: `<span>More about it in Gear</span>${icon('chevronRight')}` });
    link.onclick = () => {
      T.keepDraft = true;
      emit('gear-open', { key: g.key, knobs: { ...g.knobs } });
      setPage('gear');
    };
    side.append(link);
  };
  const word = g.slot !== 'amp' && g.slot !== 'cab' && placeLine(d, g, () => {
    const to = placeBack(d, T.block);
    edit(() => (d.gear = to.gear), { draw: false });
    T.block = to.i;
    redraw();
  });
  if (word) side.append(word);
  if (g.slot === 'cab') return void (cabPiece(d, g, cab), about());
  if (g.key === LOOP_KEY) return void side.append(loopFace(), h('p.gb-reason', { text: 'Two loops, one footswitch. Which piece is in which loop is set in The Lab.' }));
  const strip = gearStrip(g, {
    gel: TYPE_GELS[g.slot] || '#ff4d8d',
    onKnob: (key, v) => {
      edit(() => (g.knobs = { ...(g.knobs || {}), [key]: v }), { key: `${T.block}:${key}`, draw: false });
    },
  });
  const sheet = aboutCard({ key: g.key, t: g.slot, name }, g.key);
  const unlink = linkSheet(side, sheet);
  pieceOff = () => (unlink(), strip.dispose());
  side.append(h('div.gb-strip-wrap', null, strip.el), sheetFold(sheet));
  about();
}

/** The cabinet: a recording matched to the amp, a mic you place yourself, or a cabinet file of your own. */
function cabPiece(d, g, family) {
  const whole = !!resolveCapture(d)?.fullRig;
  const how = d.ir ? 'file' : d.autoCab !== false ? 'auto' : 'mic';
  const go = (fn) => {
    edit(fn, { draw: false });
    redraw();
  };
  const pickFile = async () => {
    const p = await api.dialog.pickFile({ title: 'Pick a cabinet file (an impulse response, WAV)', filters: [{ name: 'Cabinet file', extensions: ['wav'] }] });
    if (!p || T.draft !== d) return;
    go(() => (d.ir = p));
    if (rig.kind !== 'native') toast({ title: 'Saved with the tone', message: 'Your own cabinet files work with the fastest sound engine (Settings › Sound).', kind: 'info' });
  };
  const ways = seg('Cabinet sound', [['auto', 'Recorded'], ['mic', 'Mic it'], ['file', 'My file']], whole ? 'auto' : how, (v) => {
    if (v === 'file') return pickFile();
    if (v !== how) go(() => ((d.ir = null), (d.autoCab = v === 'auto')));
  }, '.tn-cabways');
  for (const b of ways.children) b.disabled = whole;
  side.append(ways);
  if (whole) side.append(h('p.tn-say', { text: 'This amp was recorded together with its cabinet, so there’s nothing to mic.' }));
  else if (how === 'auto') side.append(h('p.tn-say', { text: 'A recording of a real cabinet, matched to your amp.' }));
  else if (how === 'file') side.append(h('p.tn-say', null, 'Playing through ', h('b', { text: String(d.ir).split(/[\\/]/).pop() })));
  else
    side.append(
      micPanel(g, family || null, {
        on: (p) => {
          edit(() => {
            if (p.key) g.key = p.key;
            if (p.knobs) g.knobs = p.knobs;
          }, { key: p.key ? '' : 'mic', draw: false });
          if (p.key) redraw();
        },
      })
    );
}

// the cables light up as you play (or as the demo riff does)
let pulse = 0;
let loud = 0;
function pulseOn(on) {
  clearInterval(pulse);
  if (!on) return;
  pulse = setInterval(() => {
    if (!board || document.hidden) return;
    let l = rig.on ? rig.levels().input : 0;
    if (demoPlaying() === 'tones:editor') l = Math.max(l, 0.12 + 0.06 * Math.sin(performance.now() / 160));
    const to = Math.min(1, Math.sqrt(l) * 2.2);
    loud = to > loud ? to : loud * 0.86;
    board.setLevel(loud);
  }, 50);
}

// --------------------------------------------------------------- render --
/** The Lab: the same rig, big, with the whole gear wall. Your changes go there and come back. */
async function openLab() {
  const d = T.draft;
  if (!d) return;
  closeShelf(false);
  const { openRig } = await import('./rigroom.js');
  const was = soundOf(d);
  clearTimeout(T.liveTimer);
  await openRig({
    tone: { ...clone(d), id: d.mine ? d.id : null, slot: d.mine ? d.slot : null },
    bench: {
      saved: clone(T.saved),
      onBack: (t) => {
        const now = T.draft;
        if (!now) return;
        const sound = JSON.parse(soundOf(clone(t)));
        const moved = differs(sound, JSON.parse(was));
        if (moved) T.hist.push(was);
        lay(sound);
        if (!now.mine && t.name) now.name = t.name;
        T.block = null;
        T.ab = 'now';
        if (dirty()) pushLive();
        else hear(now);
        render();
      },
    },
    onSaved: (saved, { undone = false } = {}) => {
      T.sel = `mine:${saved.id}`;
      // an Undo of a save brings the old tone back; your changes stay, unsaved
      if (!undone || !T.draft) T.draft = asDraft(saved);
      T.saved = asDraft(saved);
      T.live = false;
      render();
    },
  });
}

function render() {
  if (state.page !== 'tones') return;
  tonelib.picked = T.draft && T.draft.mine ? T.draft.id : null;
  renderDeck();
  renderList();
  renderEditor();
}

on('tones-open', async (o) => {
  if (!o) return;
  if (o.id && byId(o.id)) {
    const t = byId(o.id);
    T.mx = false;
    if (o.add) {
      const parked = T.parked && T.parked.id === o.id ? T.parked : null;
      if (parked) (T.draft = parked), (T.parked = null); // (your changes are still there)
      else if (!T.draft || T.draft.id !== o.id) {
        if (dirty() && !(await okToDrop())) return;
        take(mineItem(t));
      }
      tonelib.picked = t.id;
      return fromGear(o.add);
    }
    T.draft = null;
    select(mineItem(t), { audition: false });
  } else if (o.tone && o.tone.gear) {
    T.sel = null;
    T.draft = { ...clone(o.tone), id: null, name: o.tone.name || 'My tone', slot: null, from: o.tone.from || (o.tone.key ? { toneKey: o.tone.key } : null), mine: false };
    T.saved = clone(T.draft);
    fresh();
  }
});

/** Leaving Tones with unsaved changes: back to the saved tone (with a way back to the changes). */
function leave() {
  stopDemo();
  closeShelf(false);
  const stay = T.keepDraft;
  T.keepDraft = false;
  T.away = stay; // (they wait while you're in Gear, no further)
  if (stay || !dirty()) return;
  const parked = (T.parked = T.draft);
  T.draft = clone(T.saved);
  clearTimeout(T.liveTimer);
  if (T.live && rig.mode === 'live') hear(T.draft);
  T.live = false;
  T.ab = 'now';
  toast({
    title: `Your changes to ${T.saved.name} weren’t saved`,
    message: 'It’s back to the saved tone.',
    kind: 'info',
    timeout: 7000,
    actions: [
      {
        label: 'Back to my changes',
        onClick: () => {
          setPage('tones');
          T.parked = null;
          T.draft = parked;
          pushLive();
          render();
        },
      },
    ],
  });
}

on('page', () => {
  if (state.page === 'tones') {
    T.here = true;
    T.away = false;
    pulseOn(true);
    // saved or deleted somewhere else meanwhile: show it as it is now
    if (T.draft && T.draft.mine && !dirty()) {
      const now = byId(T.draft.id);
      if (now) (T.draft = { ...asDraft(now), gel: T.draft.gel }), (T.saved = clone(T.draft));
      else T.draft = T.saved = null;
    }
    // what you're playing, or else the first of yours (picked to look at, not switched to)
    const t = !T.draft && ((rig.mode === 'preset' && byId(rig.toneId)) || (mineItems()[0] || {}).tone);
    if (t) select(mineItem(t), { audition: false });
    else render();
  } else if (T.here) {
    T.here = false;
    T.arm = false;
    pulseOn(false);
    leave();
  } else if (T.away && state.page !== 'gear') {
    // from Gear to somewhere else: the saved tone, once Gear has put the rig back
    T.away = false;
    setTimeout(() => state.page !== 'tones' && leave());
  }
});
on('tones', () => {
  // renamed somewhere (here, the highway, The Lab): the editor says the new name
  const d = T.draft;
  const t = d && d.mine && d.id && byId(d.id);
  if (t && T.saved && t.name !== T.saved.name) {
    T.saved.name = d.name = t.name;
    const box = editCol.querySelector('.te-name');
    if (box) box.value = t.name;
    if (T.live) pushLive();
  }
  if (state.page !== 'tones') return;
  renderDeck();
  renderList();
  markDirty();
  paintUse();
});

// Undo, Redo, Delete, F2 and Escape on the bench
document.addEventListener(
  'keydown',
  (e) => {
    if (state.page !== 'tones' || T.mx || !T.draft || document.querySelector('.modal-backdrop, .menu')) return;
    const a = e.target;
    const typing = a && (/^(TEXTAREA|SELECT)$/.test(a.tagName) || (a.tagName === 'INPUT' && a.type !== 'range') || a.isContentEditable);
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    let used = true;
    if (e.key === 'Escape' && T.shelf) closeShelf();
    else if (typing) return;
    else if (ctrl && k === 'z') step(e.shiftKey ? 'redo' : 'undo');
    else if (ctrl && k === 'y') step('redo');
    else if (e.key === 'F2') {
      const box = editCol.querySelector('.te-name');
      if (box) (box.focus(), box.select());
    } else if (e.key === 'Delete' && !(a && a.closest && a.closest('.rknob, .tn-deck, .tones-list'))) takeOff();
    else used = false;
    if (used) (e.preventDefault(), e.stopPropagation());
  },
  true
);
rig.addEventListener('change', () => state.page === 'tones' && paintUse());
on('tones-library', () => state.page === 'tones' && T.find === 'songs' && renderList());

on('tones-progress', (p) => {
  if (T.readBar && T.readBar.el.isConnected) T.readBar.set(p);
});

caps.events.addEventListener('change', () => {
  if (state.page === 'tones' && T.find === 'songs' && tonelib.library) renderList();
});
