/**
 * The Lyrics window: how the words look, with a live preview sung by the very code the highway uses.
 * Opened by clicking the words on the highway, from Settings › Highway, the quick menu's Look page and "Go to".
 * Every choice is used and saved at once (lyric-style.js); there's only Done.
 */
import { h, icon, modal, topModal } from './ui.js';
import { api } from './api.js';
import { state } from './store.js';
import { createLyricStage } from './lyricstage.js';
import { lyricLines } from './lyric-lines.js';
import { VENUES, VENUE_ALIAS } from './venues.js';
import { SETS, FONTS, SIZES, PLACES, SONGBOOK, songbookLines, bestLines, swatch, setOf, lyricStyle, lyricsLook, setLyricStyle, setLyricsLook, resetLyricStyle, onLyricStyle } from './lyric-style.js';

/** The chosen set's name and swatch, as a button. */
export function lyricsOpenRow(before = null) {
  const set = setOf(lyricStyle());
  return h('button.lys-open.hl-looks', { type: 'button', title: 'Colours, lettering, size and place', onclick: () => (before && before(), openLyricLook()) },
    h('i.lys-chip', { 'aria-hidden': 'true', style: { backgroundImage: swatch(set) } }), h('span', { text: `Lyrics: ${set.name}` }), h('span.lys-open-ic', { 'aria-hidden': 'true', html: icon('edit') }));
}
/** For Settings: a swatch that follows your choice, and Open. */
export function lyricsSettingCtl() {
  const chip = h('i.lys-chip', { 'aria-hidden': 'true' });
  const paint = () => (chip.style.backgroundImage = swatch(setOf(lyricStyle())));
  paint();
  const open = h('button.btn.small', { type: 'button', text: 'Open', onclick: () => openLyricLook({ onClose: paint }) });
  return [chip, open];
}

/** The last song you played that has words to show: { lines, say }, or null. */
async function lastSung() {
  const played = [...state.songs.values()]
    .filter((s) => s.user && s.user.lastPlayed && (s.arrangements || []).some((a) => a.type === 'vocals'))
    .sort((a, b) => b.user.lastPlayed - a.user.lastPlayed)
    .slice(0, 4);
  for (const s of played) {
    const part = s.arrangements.find((a) => a.type !== 'vocals' && a.type !== 'jvocals');
    if (!part) continue;
    const tab = await api.tab.load(s.id, part.id).catch(() => null);
    const lines = lyricLines((tab && tab.lyrics) || []);
    const pick = !lines.rough && bestLines(lines);
    if (pick) return { lines: pick, say: [s.title, s.artist].filter(Boolean).join(' · ') };
  }
  return null;
}

/** The stage behind the preview: the venue the highway plays in, if it has a picture. */
function backdrop() {
  let id = window.__shHighway && window.__shHighway.venue && window.__shHighway.open() ? window.__shHighway.venue() : null;
  if (!id) {
    try {
      id = JSON.parse(localStorage.getItem('stagehand.highway') || '{}').venue;
    } catch (_) {}
  }
  const v = VENUES.find((x) => x.id === (VENUE_ALIAS[id] || id || 'warehouse'));
  return v && v.photo ? `venues/${v.photo}.jpg` : null;
}

let isOpen = null;

export function openLyricLook({ onClose } = {}) {
  if (isOpen) return isOpen;
  const lys = createLyricStage();
  const photo = backdrop();
  const scene = h('div.lyl-stage', { 'aria-label': 'Preview', style: photo ? { backgroundImage: `linear-gradient(180deg, #05060a55, #05060acc), url("${photo}")` } : {} }, lys.el);
  const from = h('p.lyl-from', { text: 'From the Stagehand songbook' });

  // ---- sung round and round
  let lines = songbookLines(SONGBOOK[Math.floor(Math.random() * SONGBOOK.length)]);
  let start = performance.now();
  let raf = 0;
  lys.set(lines);
  const sing = (now) => {
    if (!m.el.isConnected) return;
    const t0 = lines[0].t0 - 0.6;
    const long = lines[lines.length - 1].t1 + 1.1 - t0;
    lys.update(t0 + ((now - start) / 1000) % long, true, 1);
    raf = requestAnimationFrame(sing);
  };

  // ---- the choices
  const groups = [];
  /** A row of buttons, one picked. */
  function pick(label, cls, options, current, choose) {
    const row = h(`div.lyl-row.${cls}`, { role: 'radiogroup', 'aria-label': label });
    for (const [v, body, tip] of options) row.append(h('button', { type: 'button', role: 'radio', title: tip || null, dataset: { v }, onclick: () => choose(v) }, ...[].concat(body)));
    groups.push(() => {
      for (const b of row.children) b.setAttribute('aria-checked', String(b.dataset.v === String(current())));
    });
    return h('section.lyl-group', null, h('h3', { text: label }), row);
  }
  const chip = (set) => [h('i.lys-chip', { 'aria-hidden': 'true', style: { backgroundImage: swatch(set) } }), h('span', { text: set.name })];
  const ownChip = h('i.lys-chip', { 'aria-hidden': 'true' });
  const sets = pick('Colours', 'lyl-sets', [...SETS.map((x) => [x.id, chip(x)]), ['own', [ownChip, h('span', { text: 'Your own' })]]], () => lyricStyle().set, (v) => setLyricStyle({ set: v }));
  const pickers = ['Sung', 'Held', 'Held longest'].map((name, i) => {
    const input = h('input', { type: 'color', 'aria-label': `Your own colour: ${name.toLowerCase()}`, value: lyricStyle().own[i] });
    input.oninput = () => setLyricStyle({ set: 'own', own: lyricStyle().own.map((c, k) => (k === i ? input.value : c)) });
    groups.push(() => (input.value = lyricStyle().own[i]));
    return h('label', null, input, h('span', { text: name }));
  });
  sets.append(h('div.lyl-own', null, h('small', { text: 'Your own:' }), ...pickers));
  groups.push(() => (ownChip.style.backgroundImage = swatch({ colors: setOf({ set: 'own', own: lyricStyle().own }).colors })));

  const fonts = pick('Lettering', 'lyl-fonts', FONTS.map((f) => [f.id, h('span', { text: f.name, style: f.family ? { fontFamily: `${f.family}, var(--font)`, fontWeight: String(f.weight), fontStretch: f.stretch || '100%', textTransform: f.upper ? 'uppercase' : 'none' } : {} })]), () => lyricStyle().font, (v) => setLyricStyle({ font: v }));
  const light = pick('Lights up', 'lyl-seg', [['glow', 'Glow', 'Light runs through the words'], ['line', 'Line', 'A bar runs under the words']], lyricsLook, setLyricsLook);
  const size = pick('Size', 'lyl-seg', SIZES.map(([v, name]) => [v, name]), () => lyricStyle().size, (v) => setLyricStyle({ size: v }));
  const place = pick('Place on the highway', 'lyl-seg', PLACES, () => lyricStyle().place, (v) => setLyricStyle({ place: v }));
  const next = pick('Next line underneath', 'lyl-seg', [['on', 'Shown'], ['off', 'Hidden']], () => (lyricStyle().next ? 'on' : 'off'), (v) => setLyricStyle({ next: v === 'on' }));

  const paint = () => groups.forEach((f) => f());
  const off = onLyricStyle(paint);

  const reset = h('button.btn.ghost.left', { type: 'button', text: 'Back to how it was', onclick: () => resetLyricStyle() });
  const done = h('button.btn.primary', { type: 'button', text: 'Done', onclick: () => m.close() });
  // the keys stay here: Esc closes this and nothing behind it, Space never starts the song underneath
  const keys = (e) => {
    if (topModal() !== m || e.ctrlKey || e.metaKey || e.altKey) return;
    e.stopPropagation();
    if (e.key === 'Escape') (e.preventDefault(), m.close());
  };
  const m = modal({
    title: 'Lyrics',
    wide: true,
    body: h('div.lyl', null, scene, from, h('div.lyl-cols', null, h('div', null, sets, light), h('div', null, fonts, size, h('div.lyl-two', null, place, next)))),
    footer: [reset, done],
    onClose: () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', keys, true);
      off();
      isOpen = null;
      onClose && onClose();
    },
  });
  m.el.classList.add('lyl-modal');
  window.addEventListener('keydown', keys, true);
  isOpen = m;
  paint();
  raf = requestAnimationFrame(sing);

  lastSung().then((found) => {
    if (!found || !m.el.isConnected) return;
    lines = found.lines;
    lys.set(lines);
    start = performance.now();
    from.textContent = `From the last song you played: ${found.say}`;
  }, () => {});
  return m;
}
