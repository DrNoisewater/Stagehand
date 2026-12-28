/**
 * 4.19: the menu inside the headset: everything you'd otherwise take the headset off for. Four pages
 * (Songs, Playing, Place, View, Scene) on one panel, laid out here as big buttons (at arm's length a
 * button is 4 cm or more), pressed with a finger, a pinch or a controller. Pure: what's on the panel
 * and where; vr.js paints it and does what's pressed. test/companion-vr.test.mjs checks it.
 */
import { SIZES } from './pianomark.js';

export const W = 1024; // the panel's picture, in pixels
export const H = 872; // the page, and under it a bar that's always there: Back, Home, Search, Keep playing
const PAGE = 768; // where the page ends
export const ROWS = 5; // songs on one page
export const FOUND = 3; // and over the keys you type on
export const TABS = [
  { id: 'songs', label: 'Songs' },
  { id: 'play', label: 'Playing' },
  { id: 'place', label: 'Place' },
  { id: 'view', label: 'View' },
  { id: 'scene', label: 'Scene' },
];
/** 4.58: with the piano on, a page of its own. */
const PIANO_TABS = [TABS[0], TABS[1], { id: 'piano', label: 'Piano' }, { id: 'place', label: 'Place' }, TABS[3], TABS[4]];
/** 4.65: with the drums on. */
const DRUM_TABS = [TABS[0], TABS[1], { id: 'drums', label: 'Drums' }, { id: 'place', label: 'Place' }, TABS[3], TABS[4]];
/** The backgrounds the headset can show: the PC's photo venues, and the night sky (what its plain and moving ones are here). */
export const SCENERY = [['soundcheck', 'Soundcheck'], ['warehouse', 'Warehouse'], ['jazz', 'Jazz club'], ['cellar', 'Cellar'], ['opera', 'Opera house'], ['studio-room', 'Studio'], ['rooftop', 'Rooftop'], ['festival', 'Festival'], ['canyon', 'Canyon'], ['astral', 'Astral'], ['studio', 'Night sky']];
/** A background's picture (venues/<name>.jpg), or null for the night sky. */
export function photoOf(id) {
  if (id === 'studio' || !SCENERY.some(([v]) => v === id)) return null;
  return id === 'studio-room' ? 'studio' : id;
}
export const LEVELS = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ['expert', 'Expert']];
/** How your piano's place is, in words: [title, what to do]. */
export const FINDING = {
  look: ['Set up your piano', 'press Recalibrate, or just play: low notes and high ones'],
  wait: ['Looking for your piano', 'the headset remembers where it stood'],
  plug: ['Plug your piano into the computer', 'by USB: then the headset knows which key you press'],
  hands: ['Let the headset see your hands', 'put the controllers down and hold your hands over the keys'],
  settle: ['Found your piano', 'play on, low and high, to pin it down'],
  mark: ['Marking your piano', 'your lowest key, then your highest'],
  fit: ['Putting it right', 'pull the handles onto your end keys, then lock it'],
  found: ['Locked on your piano', 'the bar at your waist moves it'],
  back: ['Your piano is where you left it', 'locked'],
  ok: ['Locked on your piano', 'nothing you play and nowhere you look moves it'],
  check: ['Is it still on your keys?', 'compare the outline with your real keys'],
};
/** Why a key you marked didn't count. */
export const MISS = {
  white: 'That was a black key. Press a white one.',
  finger: 'The headset didn’t see your finger. Look at the key and press it again, a little longer.',
  hands: 'The headset has to see both hands. Try again.',
  close: 'Those two keys are too close together. Press your highest key.',
  size: 'That doesn’t fit this many keys. Try again, or pick another size.',
  height: 'One of the two was much higher than the other. Try again.',
  order: 'That key is lower than the first one. Press your highest key.',
};
/** The things that take over the panel, one at a time, and how tall each is. */
export const CARDS = { kitAsk: 400, kit: 400, mark: 560, fit: 468, steps: 872, back: 400, check: 520, pc: 616, code: 872 };
/** 4.62.1: how wide the panel is in the room, metres: small enough to stand close to you, its buttons still a thumb wide. */
export const PANEL_W = 0.5;
export const PANEL_H = (PANEL_W * H) / W;
/** From your eyes to the panel, along the floor: a bent arm, not a stretched one. */
export const REACH = 0.4;
/**
 * Where the panel stands at your piano. me: your eyes, from the middle of its keys (x along them, y up, z towards you);
 * tall: how much of it is used (pixels). Over the keys' front, as close as REACH; its foot high enough that you see
 * your keys under it and play without touching it. → { x, y, z } (y: its middle).
 */
export function panelAt(me, tall) {
  const high = (tall / H) * PANEL_H;
  const z = Math.max(-0.12, Math.min(0.32, me.z - REACH));
  // under its foot you look down on the keys: the line from your eyes to their far end
  const seen = me.z > z + 0.05 ? (me.y * (z + 0.08)) / (me.z + 0.08) : 0;
  const foot = Math.min(0.24, Math.max(0.18, seen + 0.04)) /* (the bar you hold it by hangs under it) */;
  return { x: Math.max(-0.6, Math.min(0.6, me.x)), y: foot + high / 2, z };
}
export const SORTS = [
  { id: 'artist', label: 'Artist' },
  { id: 'title', label: 'Title' },
  { id: 'recent', label: 'Recent' },
];
export const LETTERS = '#ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const PART_ORDER = { lead: 0, combo: 1, rhythm: 2, bass: 3 };

/** The menu's own state (which page, which order, how far down the list). */
export function menuModel() {
  return { tab: 'songs', sort: 'artist', top: 0, letters: false, search: false, q: '', ftop: 0, digits: false, placeWhat: 'highway', sheets: false, card: null, been: [] };
}
const PLACE = ['tab', 'sort', 'top', 'letters', 'placeWhat', 'sheets', 'search', 'q', 'ftop'];
const SAME = ['top', 'q', 'ftop']; // (these alone make no new page)
const spot = (m) => Object.fromEntries(PLACE.map((k) => [k, m[k]]));
/** Goes to another page; Back comes back to this one, the list where it was. */
export function goTo(m, to) {
  const was = spot(m);
  Object.assign(m, to);
  if (PLACE.every((k) => SAME.includes(k) || was[k] === m[k])) return;
  m.been.push(was);
  if (m.been.length > 30) m.been.shift();
}
/** Back to the page before; false when there's none (then Back returns to the song). */
export function goBack(m) {
  const was = m.been.pop();
  if (!was) return false;
  Object.assign(m, was);
  return true;
}
/** The songs, where you left the list. */
export const goHome = (m) => goTo(m, { tab: 'songs', letters: false, search: false });
/** The search, with nothing typed yet. */
export const goFind = (m) => goTo(m, { tab: 'songs', letters: false, search: true, q: '', ftop: 0 });
const LONGEST = 40;
/** A key of the search's keyboard: a letter or digit, 'space', 'del', 'clear' or '123' (digits for letters and back). */
export function typeKey(m, k) {
  if (k === '123') return void (m.digits = !m.digits);
  if (k === 'del') m.q = m.q.slice(0, -1);
  else if (k === 'clear') m.q = '';
  else if (m.q.length < LONGEST) m.q = k === 'space' ? (m.q && !m.q.endsWith(' ') ? `${m.q} ` : m.q) : m.q + k.toLowerCase();
  m.ftop = 0;
}
/** How much of the panel is used now. */
export const panelHeight = (m) => (m.card && CARDS[m.card]) || H;

const words = (s) => String(s || '').replace(/^(the|a|an)\s+/i, '');
const cmp = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' });

/** The songs in the menu's order. recent: { id: when picked in the headset } (the PC's own last-played counts too). */
export function sortSongs(songs, sort, recent = {}) {
  const list = (songs || []).slice();
  if (sort === 'title') list.sort((a, b) => cmp(words(a.title), words(b.title)) || cmp(a.artist || '', b.artist || ''));
  else if (sort === 'recent') {
    const when = (s) => Math.max(Number(recent[s.id]) || 0, Number(s.played) || 0);
    // played ones first (latest first), then the newest added
    // (sheet music: then the ones everybody knows)
    list.sort((a, b) => when(b) - when(a) || (b.know ? 1 : 0) - (a.know ? 1 : 0) || (Number(b.added) || 0) - (Number(a.added) || 0) || cmp(a.title || '', b.title || ''));
  } else list.sort((a, b) => cmp(words(a.artist), words(b.artist)) || cmp(words(a.title), words(b.title)));
  return list;
}
/** The letter a song is filed under in this order (# for numbers and the rest). */
export function letterOf(song, sort) {
  const c = words(sort === 'title' ? song.title : song.artist).trim().charAt(0).toUpperCase();
  return c >= 'A' && c <= 'Z' ? c : '#';
}
/** The first song filed under a letter (or -1). */
export function jumpTo(list, sort, letter) {
  return list.findIndex((s) => letterOf(s, sort) === letter);
}
/** Keeps the list's top row on the list. */
export function clampTop(top, count, rows = ROWS) {
  return Math.max(0, Math.min(Math.max(0, count - rows), Math.floor(top) || 0));
}
/** The parts in a sensible order: lead, rhythm, bass, then bonus ones. */
export function orderParts(list) {
  return (list || []).slice().sort((a, b) => (a.bonus ? 1 : 0) - (b.bonus ? 1 : 0) || (PART_ORDER[a.type] ?? 9) - (PART_ORDER[b.type] ?? 9));
}
/** A part's name on its button: "Lead", "Bass", a bonus one by its own name. */
export function partLabel(p) {
  if (p.id === 'piece') return 'Piano';
  const base = { lead: 'Lead', combo: 'Lead', rhythm: 'Rhythm', bass: 'Bass' }[p.type] || p.name || 'Part';
  if (!p.bonus) return base;
  return p.name && p.name.toLowerCase() !== base.toLowerCase() ? `${p.name} (bonus)` : `${base} (bonus)`;
}

const signed = (v) => {
  const n = Math.round((Number(v) || 0) * 10);
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
};
const fmt = (t) => {
  t = Math.max(0, t || 0);
  const m = Math.floor(t / 60);
  return `${m}:${String(Math.floor(t - m * 60)).padStart(2, '0')}`;
};
const pctOf = (s) => `${Math.round((s || 1) * 100)}%`;

/**
 * What's on the panel now. ctx: { list (sorted songs), found (what the search found), finding (it's still looking), songId, title, artist, playing, pos, len,
 * quick (one is opening and starts by itself), held (what you played last time, when the PC has nothing open: { title, pos }), parts, partId, speed, venue, prefs, canPassthrough, handsSeen, aside, phase, sound, piano, opts (the piano's choices), room
 * (pianoroom.js status()), trim, locked, report (mm since it was locked), delay (ms from key to light) }. sing (a song with words): { on, level, levels, karaoke }.
 * m.card: 'mark', 'fit', 'steps', 'back' or 'check': that alone is on the panel.
 * → buttons [{ id, x, y, w, h, kind, label, sub, on, off }]; kind: tab, btn, primary, row, label, bar, value.
 * `off` buttons are drawn dimmed and do nothing.
 */
export function layout(m, c) {
  const out = [];
  const b = (id, x, y, w, h, kind, label, more = {}) => out.push({ id, x, y, w, h, kind, label, ...more });
  if (m.card) return card(m, c, b, out);
  // (the piano's or the drums' page was open, and the computer went on to something else)
  if ((m.tab === 'piano' && !c.piano) || (m.tab === 'drums' && !c.drums)) m = { ...m, tab: 'play' };
  // always there, under every page
  const song = !!c.songId;
  // (never “Resume”: that's the headset's own button, for coming back into VR)
  const finds = m.tab === 'songs' && m.search;
  b('nav:back', 16, PAGE + 4, 200, 88, 'btn', '← Back', { off: !(m.been && m.been.length) && !song });
  b('nav:home', 228, PAGE + 4, 200, 88, 'btn', 'Home', { on: m.tab === 'songs' && !finds, sub: 'your songs' });
  b('nav:find', 440, PAGE + 4, 200, 88, 'btn', 'Search', { on: finds, sub: 'type a name' });
  b('nav:resume', 652, PAGE + 4, 356, 88, 'primary', c.quick ? 'Opening…' : c.playing ? 'Back to the song' : c.held || c.pos > 0.5 ? 'Keep playing' : 'Play', { off: c.quick || (!song && !c.held), sub: c.held ? c.held.title : '' });
  const tabs = c.piano ? PIANO_TABS : c.drums ? DRUM_TABS : TABS;
  const tw = Math.floor((916 - tabs.length * 12) / tabs.length);
  tabs.forEach((t, i) => b(`tab:${t.id}`, 16 + i * (tw + 12), 16, tw, 84, 'tab', t.label, { on: m.tab === t.id }));
  b('close', 932, 16, 76, 84, 'btn', '✕', { sub: '' });
  const p = c.prefs || {};
  const more = !!c.sheets; // there's sheet music to pick from too
  /** A line of choices: its name on the left, the buttons beside it. */
  const pick = (id, y, h, label, sub, list, more = {}) => {
    b(`${id}Label`, 16, y, 236, h, 'label', label, { sub });
    const w = (740 - (list.length - 1) * 12) / list.length;
    list.forEach(([v, text, on]) => b(`${id}:${v}`, 268 + list.findIndex((x) => x[0] === v) * (w + 12), y, w, h, 'btn', text, { on, ...more }));
  };
  // (it follows you: off your head, the PC takes the song back by itself, and gives it back when you return)
  const here = c.sound === 'headset';
  const sounds = [['pc', 'Computer', !here], ['headset', 'This headset', here]];
  const follows = here ? 'off your head, the computer plays it' : 'your guitar plays there too';
  if (m.tab === 'drums' && c.drums) {
    const o = c.drums.opts || {};
    const lit = (list, v) => list.map(([id, text]) => [id, text, id === v]);
    pick('dlv', 112, 88, 'How much', 'to play', lit(LEVELS, o.level));
    pick('dlm', 210, 88, 'Play with', '', lit([['all', 'Hands and kick'], ['hands', 'Hands only'], ['feet', 'Kick only']], o.limbs));
    pick('drd', 308, 88, 'Reading', '', lit([['on', 'Easy reading'], ['off', 'As played']], o.read === false ? 'off' : 'on'));
    const k = c.drums;
    if (k.kit && k.saved) {
      pick('air', 406, 88, 'Pads', 'your kit is plugged in', [['on', 'Air drums', k.air], ['off', 'Off', !k.air && !k.mine]]);
      // (your own kit goes first in the row)
      const two = out.splice(-2);
      b('kitMine', 268, 406, 236, 88, 'btn', 'My drums', { on: !!k.mine });
      two.forEach((x, i) => out.push({ ...x, x: 520 + i * 250, w: 238 }));
    } else pick('air', 406, 88, 'Pads', k.kit ? 'your kit is plugged in' : '', lit([['on', 'Air drums'], ['off', 'Off']], k.air ? 'on' : 'off'));
    if (k.kit) b('kitFind', 268, 504, 364, 80, 'btn', k.saved ? 'Find my kit again' : 'Put the notes on my kit');
    if (k.mine) {
      b('ksize-', 644, 504, 176, 80, 'btn', 'Smaller');
      b('ksize+', 832, 504, 176, 80, 'btn', 'Bigger');
    } else if (k.air || !k.kit) b('padsHome', k.kit ? 644 : 268, 504, 364, 80, 'btn', 'Put the pads back', { off: !k.air });
    const says = k.mine ? ['Play your own kit: the notes land on your drums.', 'Kick twice starts the song'] : k.air ? ['Hit the pads with your controllers. Either trigger is the kick.', 'To move or size the pads, pause and hold the grips'] : ['Play your own kit: the notes come to the line in front of you.', 'Press Air drums for pads round you to hit instead'];
    b('padsSay', 16, 590, 992, 62, 'label', says[0], { sub: says[1] });
    pick('sound', 660, 92, 'Music from', here ? 'follows you' : '', sounds);
    return out;
  }
  if (m.tab === 'piano' && c.piano) {
    const o = c.opts || {};
    const lit = (list, v) => list.map(([id, text]) => [id, text, id === v]);
    const H = 82;
    const line = (i) => 112 + i * 91;
    const y = [0, 1, 2, 3, 4].map(line);
    pick('lvl', y[0], H, 'How much', 'to play', lit(LEVELS, o.level));
    pick('hnd', y[1], H, 'Hands', '', lit([['both', 'Both'], ['L', 'Left'], ['R', 'Right']], o.hands));
    // two lines share a row: does the song wait for you, and the note names
    b('waitLabel', 16, y[2], 236, H, 'label', 'Learning', {});
    b(`wait:${o.wait ? 'off' : 'on'}`, 268, y[2], 364, H, 'btn', 'Wait for me', { on: !!o.wait, sub: 'stops until you play it' });
    b(`names:${o.names ? 'off' : 'on'}`, 644, y[2], 364, H, 'btn', 'Note names', { on: !!o.names, sub: 'on the notes' });
    pick('board', y[3], H, 'The notes', 'how they lie', lit([['up', 'Upright'], ['steep', 'Sloped'], ['lean', 'Low'], ['flat', 'Flat']], p.board || 'lean'));
    pick('fall', y[4], H, 'Coming at you', 'not the song’s speed', lit([['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']], p.fall || 'normal'));
    // 4.61: the piano's three dials, a step at a time
    b('dialLabel', 16, line(5), 236, H, 'label', 'The piano', { sub: 'its sound' });
    const say = { volume: `${Math.round((o.volume ?? 0.8) * 100)}%`, lows: signed(o.lows), highs: signed(o.highs) };
    [['volume', 'Loud'], ['lows', 'Lows'], ['highs', 'Highs']].forEach(([k, name], i) => {
      const x = 268 + i * 250;
      b(`dial:${k}-`, x, line(5), 66, H, 'btn', '−');
      b(`dialv:${k}`, x + 70, line(5), 98, H, 'value', say[k], { sub: name });
      b(`dial:${k}+`, x + 172, line(5), 66, H, 'btn', '+');
    });
    pick('sound', line(6), 92, 'Music from', here ? 'follows you' : '', sounds);
    return out;
  }
  /** One song: press it to open it (its part, its speed), or its ▶ to play it straight away. */
  const songRow = (s, y, h, tag) => {
    b(`song:${s.id}`, 16, y, 700, h, 'row', s.title || 'Untitled', { sub: [s.artist, s.year || s.know].filter(Boolean).join(' · '), on: s.id === c.songId, parts: tag && /^piece:/.test(s.id) ? ['piece'] : s.parts || [] });
    b(`go:${s.id}`, 724, y, 136, h, 'primary', '▶');
  };
  if (finds) {
    const list = c.found || [];
    const q = m.q.trim();
    const top = clampTop(m.ftop, list.length, FOUND);
    b('query', 16, 112, 844, 72, 'label', m.q, { field: true, caret: true, hint: 'A song, an artist or a piece', sub: q && !c.finding ? `${list.length} found` : '' });
    b('find:off', 872, 112, 136, 72, 'btn', 'List');
    if (!list.length && !c.finding) b('none', 16, 194, 844, 170, 'label', q ? `Nothing called “${q}”` : 'No songs yet', { sub: q ? 'try fewer letters, or just the artist' : '', big: true });
    for (let i = 0; i < FOUND && top + i < list.length; i++) songRow(list[top + i], 194 + i * 88, 82, true);
    b('up', 872, 194, 136, 124, 'btn', '▲', { off: top <= 0 });
    b('down', 872, 328, 136, 124, 'btn', '▼', { off: top >= Math.max(0, list.length - FOUND) });
    // the keys: 4.5 cm wide each
    const at = (i) => Math.round(16 + i * 99.4);
    const keys = (line, y, from) => [...line].forEach((ch, i) => b(`key:${ch}`, at(from + i), y, 93, 69, 'btn', ch));
    keys(m.digits ? '1234567890' : 'QWERTYUIOP', 464, 0);
    keys('ASDFGHJKL', 539, 0.5);
    keys('ZXCVBNM', 614, 1);
    b('key:del', at(8), 614, 197, 69, 'btn', 'Delete', { off: !m.q });
    b('key:123', 16, 689, 192, 69, 'btn', m.digits ? 'ABC' : '123');
    b('key:space', at(2), 689, 590, 69, 'btn', 'Space');
    b('key:clear', at(8), 689, 197, 69, 'btn', 'Clear', { off: !m.q });
    return out;
  }
  if (m.tab === 'songs') {
    const list = c.list || [];
    b('find', 16, 112, 684, 72, 'btn', '', { field: true, hint: more ? 'Search songs and sheet music' : 'Search your songs' });
    b('lucky', 712, 112, 296, 72, 'btn', 'Surprise me', { off: !list.length });
    SORTS.forEach((s, i) => b(`sort:${s.id}`, 16 + i * 150, 192, 142, 60, 'btn', m.sheets && s.id === 'recent' ? 'Hits' : s.label, { on: m.sort === s.id }));
    // 4.61: your songs, or the sheet music for the piano
    if (more) b(`sheets:${m.sheets ? 'off' : 'on'}`, 466, 192, 236, 60, 'btn', 'Sheet music', { on: !!m.sheets });
    const [ix, iw] = more ? [714, 294] : [466, 542];
    if (m.letters) {
      const have = new Set(list.map((s) => letterOf(s, m.sort)));
      b('info', ix, 192, iw, 60, 'label', 'Jump to a letter');
      LETTERS.forEach((L, i) => {
        const col = i % 7;
        const row = Math.floor(i / 7);
        b(`letter:${L}`, 16 + col * 122, 262 + row * 125, 114, 117, 'btn', L, { off: !have.has(L) });
      });
    } else {
      const top = clampTop(m.top, list.length);
      b('info', ix, 192, iw, 60, 'label', list.length ? `${top + 1}–${Math.min(list.length, top + ROWS)} of ${list.length}` : 'No songs yet');
      for (let i = 0; i < ROWS && top + i < list.length; i++) songRow(list[top + i], 262 + i * 100, 93);
    }
    b('up', 872, 262, 136, 158, 'btn', '▲', { off: m.letters || clampTop(m.top, list.length) <= 0 });
    b('letters', 872, 430, 136, 156, 'btn', m.letters ? 'Back' : 'A–Z', { on: m.letters });
    b('down', 872, 596, 136, 159, 'btn', '▼', { off: m.letters || clampTop(m.top, list.length) >= Math.max(0, list.length - ROWS) });
  } else if (m.tab === 'play') {
    const has = !!c.songId;
    // a song with words has a row more (Sing along): the others draw together to make room
    const sing = c.sing;
    const [go, part, spd, late] = sing ? [[286, 96], [392, 88], [490, 78], [578, 78]] : [[290, 120], [430, 100], [550, 92], [656, 92]];
    b('info', 16, 116, 700, 90, 'label', has ? c.title || '' : 'No song yet', { sub: has ? c.artist || '' : c.held ? `Last time: ${c.held.title}` : 'Pick one on the Songs page', big: true });
    b('time', 724, 116, 284, 90, 'label', has ? `${fmt(c.pos)} / ${fmt(c.len)}` : '', { right: true, sub: c.quick || c.phase === 'loading' ? 'Opening on the PC…' : c.phase === 'error' ? 'Didn’t open on the PC' : '' });
    b('bar', 16, 214, 992, 60, 'bar', '', { value: c.len ? Math.min(1, Math.max(0, c.pos / c.len)) : 0, off: !has });
    b('restart', 16, go[0], 220, go[1], 'btn', 'Start over', { off: !has });
    b('back10', 248, go[0], 200, go[1], 'btn', '−10 s', { off: !has });
    b('play', 460, go[0], 300, go[1], 'primary', c.quick ? 'Opening…' : c.playing ? 'Pause' : 'Play', { off: !has, sub: c.quick ? 'starts by itself' : '' });
    b('fwd10', 772, go[0], 236, go[1], 'btn', '+10 s', { off: !has });
    b('partLabel', 16, part[0], 116, part[1], 'label', 'Part');
    const parts = orderParts(c.parts).slice(0, 5);
    if (parts.length) {
      const w = (868 - (parts.length - 1) * 12) / parts.length;
      parts.forEach((pt, i) => b(`part:${pt.id}`, 140 + i * (w + 12), part[0], w, part[1], 'btn', partLabel(pt), { on: pt.id === c.partId && !c.aside, sub: pt.tuning || '', type: pt.type }));
    } else b('noParts', 140, part[0], 868, part[1], 'label', has ? 'The parts show once the song is open on the PC' : '');
    b('speedLabel', 16, spd[0], 116, spd[1], 'label', 'Speed');
    b('speed-', 140, spd[0], 110, spd[1], 'btn', '−', { off: !has });
    b('speedVal', 256, spd[0], 140, spd[1], 'value', pctOf(c.speed));
    b('speed+', 402, spd[0], 110, spd[1], 'btn', '+', { off: !has });
    b('speed1', 524, spd[0], 160, spd[1], 'btn', '100%', { off: !has, on: (c.speed || 1) === 1 });
    // 4.48: play this song on piano, straight from the headset (falling notes onto your keys)
    b('piano', 696, spd[0], 150, spd[1], 'primary', 'On piano', { off: !has, on: !!c.piano, sub: c.piano ? 'on now' : 'play it' });
    b('drums', 858, spd[0], 150, spd[1], 'primary', 'On drums', { off: !has, on: !!c.drums, sub: c.drums ? 'on now' : 'play it' });
    b('timingLabel', 16, late[0], 240, late[1], 'label', 'Note timing', { sub: 'for the headset' });
    b('offsetVal', 256, late[0], 180, late[1], 'value', p.offset ? `${p.offset > 0 ? '+' : ''}${p.offset} ms` : '0 ms');
    b('sooner', 448, late[0], 270, late[1], 'btn', 'Notes sooner');
    b('later', 730, late[0], 278, late[1], 'btn', 'Notes later');
    if (sing) {
      const levels = sing.on ? sing.levels || [] : [];
      b('singLabel', 16, 668, 240, 88, 'label', sing.karaoke ? 'Your singing' : 'Sing along', { sub: sing.on && !levels.length ? 'getting ready' : 'into the PC’s mic' });
      // (with only the words showing, singing is what you're playing: no switch)
      const from = sing.karaoke ? 268 : 476;
      if (!sing.karaoke) b(`sing:${sing.on ? 'off' : 'on'}`, 268, 668, 196, 88, 'btn', sing.on ? 'On' : 'Off', { on: !!sing.on });
      const w = (1008 - from - (levels.length - 1) * 12) / Math.max(1, levels.length);
      levels.forEach(([id, name], i) => b(`slv:${id}`, from + i * (w + 12), 668, w, 88, 'btn', name, { on: id === sing.level }));
    }
  } else if (m.tab === 'place') {
    b('what:highway', 16, 116, 240, 64, 'btn', 'Highway', { on: m.placeWhat !== 'guitar' && m.placeWhat !== 'piano' });
    b('what:guitar', 268, 116, 300, 64, 'btn', 'Guitar outline', { on: m.placeWhat === 'guitar' });
    b('what:piano', 580, 116, 240, 64, 'btn', 'Piano', { on: m.placeWhat === 'piano' });
    const cm = (v) => `${Math.round(Math.abs(v) * 100)} cm`;
    if (m.placeWhat === 'piano') {
      const pp = p.piano || { x: 0, y: -0.5, z: -0.45 };
      const st = c.room ? c.room.state : 'look';
      const say = FINDING[st] || FINDING.look;
      b('found', 16, 192, 992, 84, 'label', c.piano ? say[0] : 'Play a song on piano first', { sub: c.piano ? say[1] : 'its page has Play on piano' });
      b('front', 668, 620, 340, 128, 'btn', 'Recenter view', { sub: c.handsSeen ? 'or pinch and hold' : 'or hold a thumbstick in' });
      if (c.locked) {
        const r = c.report || {};
        const mm = (v) => (v == null ? 'play a few notes' : `${v < 1 ? 'under 1' : Math.round(v)} mm`);
        // (your fingers say it's off: it never asks, but one press here puts it back)
        const off = (c.room || {}).why === 'fingers';
        b('movePiano', 16, 288, off ? 490 : 992, 128, 'primary', 'Move piano', { sub: 'pull it onto your keys by its handles' });
        if (off) b('checkFix', 518, 288, 490, 128, 'btn', 'Put it on my keys', { sub: 'from the last notes you played' });
        b('mDrift', 16, 430, 490, 84, 'label', mm(r.drift), { sub: 'your fingers’ landing has shifted since it was locked' });
        b('mFixed', 518, 430, 490, 84, 'label', mm(r.fixed ?? 0), { sub: 'the headset corrected itself by, all together' });
        b('mDelay', 16, 524, 992, 84, 'label', c.delay ? `${Math.round(c.delay.all)} ms from your key to its light` : 'Play a few notes to measure the delay', { sub: c.delay ? `${Math.round(c.delay.way)} ms of it on the way to the headset` : 'from your key to its light' });
        b('resetPiano', 16, 620, 640, 128, 'btn', 'Forget my piano', { sub: 'to set it up from the start' });
        return out;
      }
      b('setupPiano', 16, 620, 640, 128, 'primary', st === 'settle' ? 'Look at the fit' : 'Set up my piano', { sub: !c.piano ? 'play a song on piano first' : st === 'settle' ? 'put it right and lock it' : 'press your lowest and your highest key', off: !c.piano });
      [
        ['p:x', 'Left or right', pp.x < 0 ? `${cm(pp.x)} to the left` : `${cm(pp.x)} to the right`, 'Left', 'Right'],
        ['p:z', 'Nearer or farther', `${cm(pp.z)} in front`, 'Nearer', 'Farther'],
        ['p:y', 'Height', `${cm(pp.y)} below your eyes`, 'Lower', 'Higher'],
      ].forEach(([key, label, val, minus, plus], i) => {
        const y = 288 + i * 104;
        b(`${key}Label`, 16, y, 340, 92, 'label', label, { sub: val });
        b(`${key}-`, 368, y, 314, 92, 'btn', minus);
        b(`${key}+`, 694, y, 314, 92, 'btn', plus);
      });
      return out;
    }
    const rows =
      m.placeWhat === 'guitar'
        ? [
            ['g:y', 'Height', `${cm(p.guitar.y)} below your eyes`, 'Lower', 'Higher'],
            ['g:z', 'Distance', `${cm(p.guitar.z)} in front`, 'Nearer', 'Farther'],
            ['g:x', 'Left or right', p.guitar.x < 0 ? `${cm(p.guitar.x)} to the left` : `${cm(p.guitar.x)} to the right`, 'Left', 'Right'],
            ['g:angle', 'Angle', `${Math.round(p.guitar.angle)}°`, 'Flatter', 'Steeper'],
          ]
        : [
            ['h:height', 'Height', `${cm(p.height)} below your eyes`, 'Lower', 'Higher'],
            ['h:dist', 'Distance', `${cm(p.dist)} in front`, 'Nearer', 'Farther'],
            ['h:tilt', 'Tilt', `${Math.round(p.tilt)}° towards you`, 'Flatter', 'Steeper'],
            ['h:size', 'Size', `${Math.round((p.size || 1) * 100)}%`, 'Smaller', 'Bigger'],
          ];
    rows.forEach(([key, label, val, minus, plus], i) => {
      const y = 196 + i * 104;
      b(`${key}Label`, 16, y, 300, 92, 'label', label, { sub: val });
      b(`${key}-`, 330, y, 330, 92, 'btn', minus);
      b(`${key}+`, 672, y, 336, 92, 'btn', plus);
    });
    if (m.placeWhat === 'guitar') b('match', 16, 616, 640, 132, 'primary', 'Line it up with my hand', { sub: c.handsSeen ? 'fretting hand on the 5th fret' : 'needs your hands in view', off: !c.handsSeen });
    else b('front', 16, 616, 640, 132, 'primary', 'Recenter view', { sub: c.handsSeen ? 'or pinch and hold (in a song: palm to your face)' : 'or hold a thumbstick in' });
    b(m.placeWhat === 'guitar' ? 'resetGuitar' : 'resetHighway', 668, 616, 340, 132, 'btn', 'Start over', { sub: 'the first spot' });
  } else if (m.tab === 'scene') {
    // every background as a little picture, and your own room: point and press
    const room = !!c.passthrough;
    const now = photoOf(c.venue) ? c.venue : 'studio';
    [...SCENERY, ['room', 'My room']].forEach(([id, name], i) => {
      const x = 16 + (i % 4) * 251;
      const y = 112 + Math.floor(i / 4) * 218;
      const art = id === 'room' ? 'room' : photoOf(id) || 'night';
      b(`venue:${id}`, x, y, 239, 208, 'tile', name, { art, on: id === 'room' ? room : !room && id === now, off: id === 'room' && !c.canPassthrough });
    });
  } else if (m.tab === 'view') {
    const opts = (id, y, label, sub, list, off) => {
      b(`${id}Label`, 16, y, 420, 104, 'label', label, { sub });
      const w = (560 - (list.length - 1) * 12) / list.length;
      list.forEach(([v, text, on], i) => b(`${id}:${v}`, 448 + i * (w + 12), y, w, 104, 'btn', text, { on, off }));
    };
    opts('pass', 116, 'Your room', c.canPassthrough ? 'passthrough' : 'this browser can’t show it', [['off', 'Hidden', !c.passthrough], ['on', 'Shown', !!c.passthrough]], !c.canPassthrough);
    opts('guitar', 236, 'Guitar outline', 'shown when your room is hidden', [['off', 'Off', !p.guitar.on], ['on', 'On', !!p.guitar.on]]);
    if (c.piano && c.canPassthrough) b('handsReal', 16, 356, 992, 104, 'label', 'Your hands and piano', { sub: 'your own real ones, whether the rest of your room is shown or hidden' });
    else opts('hands', 356, 'Your hands', 'while a song plays', [['bright', 'Bright', p.hands === 'bright'], ['dim', 'Dim', p.hands === 'dim'], ['faint', 'Faint', p.hands === 'faint']]);
    opts('sound', 476, 'Music from', follows, sounds);
    b('exit', 16, 600, 992, 140, 'primary', c.leaving ? 'Press again to leave' : c.app ? 'Quit Stagehand' : 'Leave VR', { sub: c.leaving ? 'or wait and nothing happens' : c.app ? 'on the headset. It stays open on the computer' : 'back to the page', warn: true });
  }
  return out;
}

const deg = (r) => `${Math.abs((r * 180) / Math.PI).toFixed(1)}°`;
/** One thing at a time, over everything else: setting the piano up, or coming back to the song. */
function card(m, c, b, out) {
  const say = (y, title, sub, big = true) => b(`say${y}`, 24, y, 976, 100, 'label', title, { sub, big });
  if (m.card === 'pc' || m.card === 'code') return pcCard(m, c, b, out, say);
  if (m.card === 'kitAsk') {
    say(20, 'Your drum kit is plugged in', 'see your own drums, with the notes landing on them');
    b('kitFind', 24, 140, 976, 116, 'primary', 'Put the notes on my kit', { sub: 'you tap each drum once' });
    b('kitNo', 24, 280, 976, 92, 'btn', 'Not now');
    return out;
  }
  if (m.card === 'kit') {
    const k = c.drums || {};
    say(16, 'Tap the middle of each drum', 'with one finger, so the kit hears it. Leave out any you haven’t got');
    say(132, `${k.found || 0} of 7 found`, k.kick ? 'the kick is heard too' : 'the kick goes on the floor by itself: try the pedal');
    b('kitDone', 24, 260, 480, 116, 'primary', 'Done', { off: !k.found });
    b('kitRestart', 520, 260, 232, 116, 'btn', 'Start over');
    b('kitNo', 768, 260, 232, 116, 'btn', 'Cancel');
    return out;
  }
  const on = c.songId ? c : c.held || c;
  const at = on.title ? `${on.title} · ${fmt(on.pos)}` : '';
  if (m.card === 'mark') {
    const r = c.room || {};
    const low = r.step !== 'high';
    say(20, r.busy ? 'Hold it…' : low ? 'Press your lowest key' : 'Now press your highest key', r.miss ? MISS[r.miss] || '' : 'with one finger, near its front edge, and keep it down a moment');
    b('byHand', 24, 132, 976, 88, 'btn', 'Line it up by hand', { sub: 'pull the keyboard you see onto yours' });
    b('markSizeLabel', 24, 232, 300, 92, 'label', 'My piano has', { sub: 'keys' });
    SIZES.forEach((n, i) => b(`markSize:${n}`, 336 + i * 168, 232, 156, 92, 'btn', String(n), { on: r.size === n }));
    b('markBoth', 24, 344, 976, 92, 'btn', c.counting ? `Hold still… ${c.counting}` : 'No USB cable? Both index fingers on the two end keys', { sub: 'press this, then hold them there for 3 seconds', off: !c.handsSeen && !c.counting });
    if (low) b('card:cancel', 24, 452, 976, 92, 'btn', 'Not now');
    else {
      b('card:back', 24, 452, 480, 92, 'btn', '← Lowest key again');
      b('card:cancel', 520, 452, 480, 92, 'btn', 'Cancel');
    }
    return out;
  }
  if (m.card === 'fit') {
    say(16, 'Pull the handles onto your keys', 'pinch a ball and move it: each end on its end key. The middle one moves it all');
    b('lockPiano', 24, 128, 976, 116, 'primary', 'That’s it, lock it', { sub: 'or play six notes: when they land on their keys it locks by itself' });
    b('steps:on', 24, 260, 480, 88, 'btn', 'Small steps', { sub: 'a couple of millimetres a press' });
    b('markAgain', 520, 260, 480, 88, 'btn', 'Mark the two ends');
    b('card:cancel', 24, 364, 976, 88, 'btn', 'Cancel');
    return out;
  }
  if (m.card === 'steps') {
    const t = c.trim || { x: 0, y: 0, z: 0, yaw: 0, scale: 0 };
    const mm = (v, minus, plus) => (Math.abs(v) < 0.0005 ? 'as marked' : `${Math.round(Math.abs(v) * 1000)} mm ${v < 0 ? minus : plus}`);
    say(16, 'Does the outline sit on your keys?', 'look at the lowest, a middle and the highest key, or play them');
    [
      ['t:x', 'Left or right', mm(t.x, 'left', 'right'), 'Left', 'Right'],
      ['t:z', 'Nearer or farther', mm(t.z, 'farther', 'nearer'), 'Nearer', 'Farther'],
      ['t:y', 'Height', mm(t.y, 'lower', 'higher'), 'Lower', 'Higher'],
      ['t:yaw', 'Turn', Math.abs(t.yaw) < 0.002 ? 'as marked' : `${deg(t.yaw)} ${t.yaw > 0 ? 'left' : 'right'}`, 'Right', 'Left'],
      ['t:scale', 'Width', Math.abs(t.scale) < 0.001 ? 'as marked' : `${(Math.abs(t.scale) * 100).toFixed(1)}% ${t.scale < 0 ? 'narrower' : 'wider'}`, 'Narrower', 'Wider'],
    ].forEach(([key, label, val, minus, plus], i) => {
      const y = 128 + i * 104;
      b(`${key}Label`, 24, y, 332, 92, 'label', label, { sub: val });
      b(`${key}-`, 368, y, 310, 92, 'btn', minus);
      b(`${key}+`, 690, y, 310, 92, 'btn', plus);
    });
    b('steps:off', 24, 656, 480, 88, 'btn', '← Handles');
    b('card:cancel', 520, 656, 480, 88, 'btn', 'Cancel');
    b('lockPiano', 24, 756, 976, 100, 'primary', 'Lock piano', { sub: 'then nothing moves it but Move piano' });
    return out;
  }
  const resumes = m.after === 'resume' && c.songId;
  if (m.card === 'check') {
    const why = { room: 'The headset lost the room for a moment.', fingers: 'Your fingers land beside the keys drawn here.' }[(c.room || {}).why] || '';
    say(20, 'Is the outline on your keys?', [why, resumes ? at : ''].filter(Boolean).join('  '));
    b('checkYes', 24, 136, 976, 128, 'primary', resumes ? 'Yes, keep playing' : 'Yes, it is', { sub: resumes ? 'after a count of three' : '' });
    b('checkFix', 24, 280, 976, 104, 'btn', 'No, put it back on my keys', { sub: c.missed ? 'the last notes weren’t clear enough: play a few more, or mark the two ends' : 'from the last notes you played' });
    b('byHand', 24, 400, 480, 100, 'btn', 'Line it up by hand', { sub: 'pull it onto your keys' });
    b('markAgain', 520, 400, 480, 100, 'btn', 'Mark the two ends', { sub: 'a few seconds' });
    return out;
  }
  // 'back': one way to go on
  say(20, c.linkLost ? 'The computer is back' : 'Welcome back', at ? `Paused: ${at}` : '');
  b('nav:resume', 24, 136, 976, 140, 'primary', c.waiting ? 'Go on' : 'Keep playing', { sub: c.waiting ? 'the song waits for the lit keys' : 'from the same place, after a count of three' });
  b('card:menu', 24, 292, 480, 88, 'btn', 'Menu', { sub: 'pick something else' });
  b('here', 520, 292, 480, 88, 'btn', 'Bring it here', { sub: 'all of it, in front of you now' });
  return out;
}

/** 4.64, the Quest app: what stands between you and your songs. c.pc: { kind: 'open' | 'first', long }, { kind: 'new' } or { kind: 'code', typed, wrong, pc }. */
function pcCard(m, c, b, out, say) {
  const w = c.pc || {};
  if (m.card === 'code') {
    say(20, 'Type the code your computer shows', w.wrong || 'in Stagehand’s Settings, under Quest headset. Only this once');
    b('digits', 232, 136, 560, 124, 'pic', '', { pic: 'digits', typed: w.typed || '' });
    '123456789'.split('').forEach((d, i) => b(`pc:${d}`, 24 + (i % 3) * 330, 280 + Math.floor(i / 3) * 116, 316, 104, 'btn', d));
    b('pc:quit', 24, 628, 316, 104, 'btn', 'Quit');
    b('pc:0', 354, 628, 316, 104, 'btn', '0');
    b('pc:del', 684, 628, 316, 104, 'btn', 'Delete', { off: !w.typed });
    b('pcNote', 24, 748, 976, 100, 'label', w.pc || '', { sub: w.pc ? 'the computer that’s asking' : '' });
    return out;
  }
  if (w.kind === 'new') {
    b('pcPic', 24, 24, 976, 340, 'pic', '', { pic: 'looking' });
    say(378, 'Getting the newest Stagehand', 'A moment, and you’re in your songs');
    b('pc:quit', 24, 500, 976, 92, 'btn', 'Quit');
    return out;
  }
  const more = !!w.long || w.kind === 'first';
  b('pcPic', 24, 24, 976, more ? 250 : 340, 'pic', '', { pic: 'looking' });
  say(more ? 280 : 378, 'Open Stagehand on your computer', 'This connects by itself as soon as it’s open');
  if (more) say(388, w.long ? 'Is it open already?' : 'The first time', 'switch on Quest headset in its Settings, with both on the same Wi-Fi', false);
  b('pc:quit', 24, 500, 976, 92, 'btn', 'Quit');
  return out;
}

/** The button under a point on the panel (pixels), or null. Dimmed ones and words don't count. */
export function hit(buttons, x, y) {
  for (let i = buttons.length - 1; i >= 0; i--) {
    const k = buttons[i];
    if (k.off || k.kind === 'label' || k.kind === 'value' || k.kind === 'pic') continue;
    if (x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h) return k;
  }
  return null;
}
