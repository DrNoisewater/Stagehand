/**
 * "Go to": one button (an old brass key) and one box, the same everywhere. It opens from the button
 * or Ctrl+K, over any page and over a song that's playing. With nothing typed it shows every page;
 * type and it finds pages, things to do, settings and songs. "?" lists every keyboard shortcut.
 */
import { api } from './api.js';
import { h, icon, closeMenu, topModal, toast } from './ui.js';
import { state, setPage, setView } from './store.js';
import { SHORTCUTS, keysFor } from './shortcuts.js';
import { scoreEntry, scoreSong, best } from './jumpmatch.js';
import { canPlay, want, INSTRUMENTS, setPick, picked } from './pick.js';
import * as actions from './actions.js';
import * as stage from './stage.js';
import { openSpeedPopover, closeSpeedPopover } from './speedpop.js';

/** An old brass key: a round bow with three lobes, a long shank and two teeth. */
const KEY_ICON =
  '<svg class="go-key-art" viewBox="0 0 34 18" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  '<circle cx="8" cy="9" r="3.6"/><circle cx="8" cy="3.4" r="1.9"/><circle cx="3" cy="9" r="1.9"/><circle cx="8" cy="14.6" r="1.9"/>' +
  '<path d="M11.8 9H31M15 6.5v5M25 9v5.5h2.6V12M29 9v5.5h2.2"/></g></svg>';

/** The "Go to" button. */
export function goToButton(cls = '') {
  return h(`button.go-key${cls ? `.${cls}` : ''}`, {
    type: 'button',
    title: 'Go to any page, setting or song (Ctrl+K)',
    'aria-haspopup': 'dialog',
    html: `${KEY_ICON}<span>Go to</span><kbd>Ctrl K</kbd>`,
    onclick: () => openJump(),
  });
}

// ------------------------------------------------------------- the pages --
const PAGES = [
  ['Play', [
    ['songs', 'Songs', 'library', ['song list', 'library', 'my songs', 'home']],
    ['karaoke', 'Karaoke songs', 'mic', ['sing', 'lyrics', 'words', 'vocals']],
    ['play', 'Jam', 'guitar', ['free play', 'riffs', 'amp', 'backing', 'practice']],
    ['coach', 'Coach', 'target', ['lessons', 'learn', 'drills', 'teach']],
    ['progress', 'Progress', 'chart', ['stats', 'history', 'scores', 'practice time']],
  ]],
  ['Instruments', [
    ['piano', 'Piano', 'piano', ['keys', 'keyboard', 'sheet music', 'midi']],
    ['drums', 'Drums', 'drums', ['kit', 'percussion', 'beat']],
    ['wind', 'Wind instruments', 'ocarina', ['ocarina', 'flute', 'whistle']],
  ]],
  ['Sound', [
    ['tones', 'Tones', 'tones', ['sounds', 'presets', 'effects']],
    ['gear', 'Gear', 'amp', ['amps', 'pedals', 'cabinets', 'effects', 'multi effects']],
  ]],
  ['More', [
    ['discover', 'Discover', 'compass', ['find songs', 'download', 'new music']],
    ['greenroom', 'Backstage', 'people', ['clips', 'videos', 'recordings', 'friends']],
    ['settings', 'Settings', 'sliders', ['options', 'preferences', 'setup']],
    ['guide', 'Getting started', 'info', ['help', 'guide', 'how to']],
    ['tour', 'App tour', 'sparkle', ['encore', 'help', 'show me around', 'tutorial']],
  ]],
];

const highway = () => (window.__shHighway && window.__shHighway.open() ? window.__shHighway : null);

/** Out of whatever is on top (highway, full-screen Jam, a dialog) and on to the page. */
function clearTheWay() {
  if (window.__jam && window.__jam.state.open) window.__jam.close();
  const hw = highway();
  if (hw) hw.close();
  for (let i = 0; i < 4; i++) {
    const m = topModal();
    if (!m || !m.dismissable) break;
    m.close();
  }
}

export function goPage(page) {
  clearTheWay();
  if (page === 'guide') return (setPage('songs'), import('./guide.js').then((g) => g.openGuide()));
  if (page === 'settings') return (setPage('songs'), import('./dialogs.js').then((m) => m.settings()));
  if (page === 'tour') return (setPage('songs'), import('./tour.js').then((t) => t.startTour()));
  if (page === 'songs' && state.view.kind === 'karaoke') return setView({ kind: 'all' });
  setPage(page);
}

function goSetting(id) {
  const onHighway = !!highway();
  clearTheWay();
  if (onHighway) setPage('songs');
  return openSetting(id);
}

// --------------------------------------------------------------- actions --
const PLAY_WORDS = {
  lead: ['guitar', 'play on guitar'],
  rhythm: ['guitar', 'play on rhythm'],
  bass: ['bass guitar', 'play on bass'],
  piano: ['keys', 'keyboard', 'play on piano'],
  drums: ['kit', 'play on drums'],
  voice: ['karaoke', 'sing', 'vocals', 'words only'],
};

/** Things to do, only the ones that work right now. */
function thingsToDo() {
  const hw = highway();
  const out = [];
  const add = (label, ic, words, run, { where = 'Do', key = '' } = {}) => out.push({ label, icon: ic, words, run, where, key });
  const song = hw ? state.songs.get(hw.songId()) : stage.current();
  if (song) {
    add(stage.engine.playing ? 'Pause the song' : 'Play the song', stage.engine.playing ? 'pause' : 'play', ['stop', 'resume', 'start'], () => stage.toggle(), { where: 'This song', key: 'play' });
    for (const [i, name] of INSTRUMENTS) {
      if (!canPlay(song, i) || (hw && want().i === i)) continue;
      const label = i === 'voice' ? 'Sing this song (vocals only)' : `Play this song on ${name.toLowerCase()}`;
      add(label, 'play', PLAY_WORDS[i], () => {
        if (hw) return hw.pickAs(i);
        clearTheWay();
        setPick({ i });
        if (i === 'voice') return actions.playKaraoke(song.id);
        const guitar = i !== 'piano' && i !== 'drums';
        return actions.playAs(song.id, guitar ? 'guitar' : i, guitar ? i : null);
      }, { where: 'This song' });
    }
    add('Practice speed', 'clock', ['slow down', 'slower', 'faster', 'tempo', 'speed up'], () => (hw ? hw.openSpeed() : openSpeedPopover(document.querySelector('.titlebar .go-key'), { engine: stage.engine, repeat: stage.repeat })), { where: 'This song', key: 'speed' });
    add('Repeat this section', 'loop', ['loop', 'practice a part', 'again', 'repeat a section'], () => stage.toggleSectionLoop(), { where: 'This song', key: 'loop' });
    if (!hw) add('Open the highway', 'highway', ['notes', 'play along', 'watch'], () => actions.playAlong(song.id), { where: 'This song', key: 'highway' });
  }
  if (hw) for (const a of hw.actions()) add(a.label, a.icon, a.words, a.run, { where: a.where, key: a.key });
  add('Change how the lyrics look', 'edit', ['lyrics', 'karaoke', 'words', 'font', 'colour', 'color', 'gradient'], () => import('./lyriclook.js').then((m) => m.openLyricLook()), { where: 'Look' });
  add('Tuner', 'tuning', ['tune', 'tune up', 'in tune', 'tuning'], () => (hw ? hw.tuner() : import('./tuner.js').then((t) => t.openTuner())), { key: 'tuner' });
  add('Timing check', 'clock', ['latency', 'delay', 'lag', 'out of sync', 'calibrate'], () => stage.openTimingCheck(), { where: 'Sound' });
  if (!hw || !song) add('Metronome and drum beats', 'clock', ['click', 'tempo', 'count', 'beat'], () => goPage('play'), { where: 'Jam' });
  add('Drum kit setup', 'sliders', ['electronic drums', 'midi kit', 'pads', 'set up my kit'], () => goPage('drums'), { where: 'Drums' });
  add('Full screen Jam', 'guitar', ['visualizer', 'jam full screen'], () => (clearTheWay(), setPage('play'), import('./jam.js').then((j) => j.openJam())), { where: 'Jam', key: 'jam' });
  // (the highway and full-screen Jam fill the screen by themselves)
  if (!hw && api.app && api.app.fullscreen) {
    const full = document.documentElement.dataset.win === 'full';
    add(full ? 'Leave full screen' : 'Full screen', 'fit', ['fullscreen', 'window', 'big', 'tv'], () => api.app.fullscreen(!full).catch(() => {}), { where: 'Window' });
  }
  add('Keyboard shortcuts', 'list', ['keys', 'hotkeys', 'help', 'what can i press'], () => ((input.value = '?'), render()), { where: 'Help' });
  return out;
}

// ------------------------------------------------------------- settings --
let SETTINGS = [];
let openSetting = null;
const loadSettings = () =>
  import('./settingsmap.js')
    .then((m) => ((SETTINGS = m.SETTINGS || []), (openSetting = m.openSetting)))
    .catch(() => {});

// --------------------------------------------------------------- the box --
let box = null;
let input = null;
let out = null;
let rows = []; // what can be picked, in screen order
let at = 0;
let before = null; // where the keyboard was

export const jumpOpen = () => !!box;

const kbd = (id) => {
  const k = keysFor(id);
  return k ? h('kbd', { text: k }) : null;
};

function choose(run) {
  const keepsBox = run.stay;
  if (!keepsBox) closeJump();
  try {
    const r = run.run();
    if (r && r.catch) r.catch(() => toast({ title: 'That didn’t open', kind: 'info' }));
  } catch (_) {
    toast({ title: 'That didn’t open', kind: 'info' });
  }
}

function pickable(el, run) {
  const i = rows.length;
  rows.push({ el, run });
  el.addEventListener('pointermove', () => at !== i && highlight(i, false));
  el.addEventListener('click', () => choose(run));
  return el;
}

function highlight(i, scroll = true) {
  if (!rows.length) return;
  at = (i + rows.length) % rows.length;
  rows.forEach((r, k) => r.el.classList.toggle('on', k === at));
  input.setAttribute('aria-activedescendant', (rows[at].el.id = 'jump-on'));
  for (let k = 0; k < rows.length; k++) if (k !== at) rows[k].el.removeAttribute('id');
  if (scroll) rows[at].el.scrollIntoView({ block: 'nearest' });
}

function tiles() {
  for (const [group, pages] of PAGES) {
    out.append(h('h3', { text: group }));
    const grid = h('div.jump-tiles');
    for (const [id, label, ic] of pages) {
      const current = !highway() && (id === 'karaoke' ? state.page === 'songs' && state.view.kind === 'karaoke' : id === 'songs' ? state.page === 'songs' && state.view.kind !== 'karaoke' : state.page === id);
      const el = h(`button.jump-tile${current ? '.here' : ''}`, { type: 'button', role: 'option', html: `${icon(ic)}<span>${label}</span>` });
      if (id === 'settings' && keysFor('settings')) el.append(kbd('settings'));
      grid.append(pickable(el, { run: () => goPage(id) }));
    }
    out.append(grid);
  }
}

function shortcutList() {
  const places = [...new Set(SHORTCUTS.map((s) => s.where))];
  for (const where of places) {
    out.append(h('h3', { text: where }));
    const list = h('div.jump-keys');
    for (const s of SHORTCUTS.filter((x) => x.where === where)) list.append(h('div.jump-key', null, h('span', { text: s.label }), h('kbd', { text: s.keys })));
    out.append(list);
  }
}

/** Everything that can be found, scored against what you typed. */
function search(q) {
  const things = [];
  for (const [, pages] of PAGES) for (const [id, label, ic, words] of pages) things.push({ label, icon: ic, words, boost: 6, where: 'Page', key: id === 'settings' ? 'settings' : '', run: () => goPage(id) });
  for (const a of thingsToDo()) things.push({ ...a, boost: 4, stay: a.label === 'Keyboard shortcuts' });
  if (openSetting) {
    // (the pages and "Drum kit setup" above already cover these)
    for (const s of SETTINGS.filter((x) => !['drum-kit', 'getting-started', 'app-tour'].includes(x.id))) {
      const words = [].concat(s.words || [], s.say || [], s.pageName || []);
      things.push({ label: s.label, icon: 'sliders', words, boost: 2, where: s.pageName || 'Settings', run: () => goSetting(s.id) });
    }
  }
  for (const t of things) t.score = scoreEntry(t, q);
  const songs = [...state.songs.values()].map((s) => ({
    label: s.title || s.fileName || 'Untitled',
    icon: 'music',
    where: s.artist || 'Song',
    score: scoreSong(s, q),
    run: () => (clearTheWay(), actions.playAlong(s.id)),
  }));
  return best(things, songs);
}

function render() {
  const raw = input.value.trim();
  rows = [];
  out.textContent = '';
  const keys = raw === '?' || /^(short ?cuts?|hot ?keys)$/i.test(raw);
  box.classList.toggle('wide', !raw || keys);
  if (!raw) tiles();
  else if (keys) shortcutList();
  else {
    const found = search(raw);
    for (const f of found) {
      const el = h('button.jump-row', { type: 'button', role: 'option' }, h('span.jump-ic', { html: icon(f.icon) }), h('span.jump-name', { text: f.label }), h('span.jump-where', { text: f.where }), f.key ? kbd(f.key) : null);
      out.append(pickable(el, f));
    }
    if (!found.length) out.append(h('p.jump-none', { text: 'Nothing by that name. Try another word, or type ? for the shortcuts.' }));
  }
  out.scrollTop = 0;
  at = 0;
  const here = rows.findIndex((r) => r.el.classList.contains('here'));
  highlight(Math.max(0, here), false);
}

/** Up and down between rows of tiles: the nearest one that way. */
function step(dir) {
  const from = rows[at] && rows[at].el.getBoundingClientRect();
  if (!from || !rows[at].el.classList.contains('jump-tile')) return highlight(at + dir);
  let to = -1;
  let near = Infinity;
  rows.forEach((r, i) => {
    const b = r.el.getBoundingClientRect();
    const dy = (b.top - from.top) * dir;
    if (dy < 4) return;
    const d = dy * 1000 + Math.abs(b.left - from.left);
    if (d < near) (near = d), (to = i);
  });
  if (to < 0) to = dir > 0 ? 0 : rows.length - 1;
  highlight(to);
}

// while the box is up the keys are its own: nothing reaches the highway or your guitar's keys
function onKey(e) {
  e.stopPropagation();
  if (e.type !== 'keydown') return;
  const k = e.key;
  if (k === 'Escape' || ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'k')) {
    e.preventDefault();
    return closeJump();
  }
  if (document.activeElement !== input) input.focus();
  if (k === 'Enter') {
    e.preventDefault();
    if (rows[at] && !e.repeat) choose(rows[at].run);
  } else if (k === 'ArrowDown' || k === 'ArrowUp') {
    e.preventDefault();
    if (rows.length) step(k === 'ArrowDown' ? 1 : -1);
    else out.scrollBy({ top: k === 'ArrowDown' ? 80 : -80 });
  } else if ((k === 'ArrowRight' || k === 'ArrowLeft') && !input.value) {
    e.preventDefault();
    highlight(at + (k === 'ArrowRight' ? 1 : -1));
  } else if (k === 'PageDown' || k === 'PageUp') {
    e.preventDefault();
    out.scrollBy({ top: (k === 'PageDown' ? 1 : -1) * out.clientHeight * 0.8 });
  } else if (k === 'Tab') {
    e.preventDefault();
    highlight(at + (e.shiftKey ? -1 : 1));
  }
}

export function closeJump() {
  if (!box) return;
  window.removeEventListener('keydown', onKey, true);
  window.removeEventListener('keyup', onKey, true);
  box.remove();
  box = null;
  if (before && before.isConnected && before.focus) before.focus({ preventScroll: true });
}

export function openJump() {
  if (box) return closeJump();
  if (document.querySelector('.ced')) return; // the chart editor has unsaved work: finish there first
  closeMenu();
  closeSpeedPopover();
  before = document.activeElement;
  input = h('input', { type: 'text', placeholder: 'Where to? A page, a setting, a song…', spellcheck: 'false', autocomplete: 'off', role: 'combobox', 'aria-expanded': 'true', 'aria-label': 'Go to' });
  out = h('div.jump-out', { role: 'listbox' });
  const panel = h('div.jump-panel', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Go to' },
    h('label.jump-field', null, h('span.jump-ic', { html: icon('search') }), input, h('kbd', { text: 'Ctrl K' })),
    out,
    h('div.jump-foot', null, h('span', { text: '↑ ↓ to pick · Enter to go · Esc to close' }), h('span', { text: 'Type ? for every shortcut' })));
  box = h('div.jumpbox', null, panel);
  box.addEventListener('pointerdown', (e) => e.target === box && (e.preventDefault(), closeJump()));
  document.getElementById('overlays').append(box);
  input.addEventListener('input', render);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  render();
  input.focus();
  // the settings list loads the first time; show what's found in it once it's here
  if (!openSetting) loadSettings().then(() => box && input.value && render());
}
