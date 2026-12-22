/**
 * 4.19: the menu inside the headset: everything you'd otherwise take the headset off for. Four pages
 * (Songs, Playing, Placement, View) on one panel, laid out here as big buttons (at arm's length a
 * button is 4 cm or more), pressed with a finger, a pinch or a controller. Pure: what's on the panel
 * and where; vr.js paints it and does what's pressed. test/companion-vr.test.mjs checks it.
 */
import { SIZES } from './pianomark.js';

export const W = 1024; // the panel's picture, in pixels
export const H = 872; // the page, and under it a bar that's always there: Back, Home, Resume
const PAGE = 768; // where the page ends
export const ROWS = 5; // songs on one page
export const TABS = [
  { id: 'songs', label: 'Songs' },
  { id: 'play', label: 'Playing' },
  { id: 'place', label: 'Placement' },
  { id: 'view', label: 'View' },
];
/** 4.58: with the piano on, a page of its own. */
const PIANO_TABS = [TABS[0], TABS[1], { id: 'piano', label: 'Piano' }, { id: 'place', label: 'Place' }, TABS[3]];
export const LEVELS = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ['expert', 'Expert']];
const PARTS = [['pianist', 'Pianist'], ['melody', 'Melody'], ['stagehand', 'Stagehand'], ['solo', 'Solo']];
/** How your piano's place is, in words: [title, what to do]. */
export const FINDING = {
  look: ['Set up your piano', 'press Set up in the menu, or just play: low notes and high ones'],
  wait: ['Looking for your piano', 'the headset remembers where it stood'],
  plug: ['Plug your piano into the computer', 'by USB: then the headset knows which key you press'],
  hands: ['Let the headset see your hands', 'put the controllers down and hold your hands over the keys'],
  settle: ['Found your piano', 'play on, low and high, to pin it down'],
  mark: ['Marking your piano', 'your lowest key, then your highest'],
  fit: ['Putting it right', 'pull the handles onto your end keys, then lock it'],
  found: ['Locked on your piano', 'it stays there until you press Move piano'],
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
export const CARDS = { mark: 560, fit: 468, steps: 872, back: 400, check: 520 };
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
  return { tab: 'songs', sort: 'artist', top: 0, letters: false, placeWhat: 'highway', sheets: false, card: null, been: [] };
}
const PLACE = ['tab', 'sort', 'top', 'letters', 'placeWhat', 'sheets'];
const spot = (m) => Object.fromEntries(PLACE.map((k) => [k, m[k]]));
/** Goes to another page; Back comes back to this one, the list where it was. */
export function goTo(m, to) {
  const was = spot(m);
  Object.assign(m, to);
  if (PLACE.every((k) => k === 'top' || was[k] === m[k])) return;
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
export const goHome = (m) => goTo(m, { tab: 'songs', letters: false });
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
export function clampTop(top, count) {
  return Math.max(0, Math.min(Math.max(0, count - ROWS), Math.floor(top) || 0));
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
 * What's on the panel now. ctx: { list (sorted songs), songId, title, artist, playing, pos, len,
 * parts, partId, speed, prefs, canPassthrough, handsSeen, aside, phase, sound, piano, opts (the piano's choices), room
 * (pianoroom.js status()), trim, locked, report (mm since it was locked), delay (ms from key to light) }.
 * m.card: 'mark', 'fit', 'steps', 'back' or 'check': that alone is on the panel.
 * → buttons [{ id, x, y, w, h, kind, label, sub, on, off }]; kind: tab, btn, primary, row, label, bar, value.
 * `off` buttons are drawn dimmed and do nothing.
 */
export function layout(m, c) {
  const out = [];
  const b = (id, x, y, w, h, kind, label, more = {}) => out.push({ id, x, y, w, h, kind, label, ...more });
  if (m.card) return card(m, c, b, out);
  // always there, under every page
  const song = !!c.songId;
  b('nav:back', 16, PAGE + 4, 280, 88, 'btn', '← Back', { off: !(m.been && m.been.length) && !song });
  b('nav:home', 308, PAGE + 4, 280, 88, 'btn', 'Home', { on: m.tab === 'songs', sub: 'your songs' });
  b('nav:resume', 600, PAGE + 4, 408, 88, 'primary', c.playing ? 'Back to the song' : c.pos > 0.5 ? 'Resume' : 'Play', { off: !song });
  const tabs = c.piano ? PIANO_TABS : TABS;
  const tw = Math.floor((916 - tabs.length * 12) / tabs.length);
  tabs.forEach((t, i) => b(`tab:${t.id}`, 16 + i * (tw + 12), 16, tw, 84, 'tab', t.label, { on: m.tab === t.id }));
  b('close', 932, 16, 76, 84, 'btn', '✕', { sub: '' });
  const p = c.prefs || {};
  /** A line of choices: its name on the left, the buttons beside it. */
  const pick = (id, y, h, label, sub, list, more = {}) => {
    b(`${id}Label`, 16, y, 236, h, 'label', label, { sub });
    const w = (740 - (list.length - 1) * 12) / list.length;
    list.forEach(([v, text, on]) => b(`${id}:${v}`, 268 + list.findIndex((x) => x[0] === v) * (w + 12), y, w, h, 'btn', text, { on, ...more }));
  };
  const sounds = [['pc', 'Computer', c.sound !== 'headset'], ['headset', 'This headset', c.sound === 'headset']];
  if (m.tab === 'piano' && c.piano) {
    const o = c.opts || {};
    const lit = (list, v) => list.map(([id, text]) => [id, text, id === v]);
    // (the other piano parts are hidden for now, so there's more room for each line: pianoparts.js on the PC)
    const [H, y] = o.more ? [92, [112, 216, 424, 528, 632]] : [92, [112, 216, 320, 424, 632]];
    pick('lvl', y[0], H, 'How much', 'to play', lit(LEVELS, o.level));
    pick('hnd', y[1], H, 'Hands', '', lit([['both', 'Both'], ['L', 'Left'], ['R', 'Right']], o.hands));
    if (o.more) pick('arr', 320, H, 'Piano part', 'more on the PC', lit(PARTS, o.arranger));
    // two lines share a row: does the song wait for you, and the note names
    b('waitLabel', 16, y[2], 236, H, 'label', 'Learning', {});
    b(`wait:${o.wait ? 'off' : 'on'}`, 268, y[2], 364, H, 'btn', 'Wait for me', { on: !!o.wait, sub: 'stops until you play it' });
    b(`names:${o.names ? 'off' : 'on'}`, 644, y[2], 364, H, 'btn', 'Note names', { on: !!o.names, sub: 'on the notes' });
    pick('board', y[3], H, 'The notes', 'how they come down', [['up', 'Upright', p.board === 'up'], ['steep', 'Steep', p.board === 'steep'], ['lean', 'Low', p.board === 'lean' || !p.board], ['flat', 'Lowest', p.board === 'flat']]);
    // 4.61: the piano's three dials, a step at a time
    if (!o.more) {
      b('dialLabel', 16, 528, 236, H, 'label', 'The piano', { sub: 'its sound' });
      const say = { volume: `${Math.round((o.volume ?? 0.8) * 100)}%`, lows: signed(o.lows), highs: signed(o.highs) };
      [['volume', 'Loud'], ['lows', 'Lows'], ['highs', 'Highs']].forEach(([k, name], i) => {
        const x = 268 + i * 250;
        b(`dial:${k}-`, x, 528, 66, H, 'btn', '−');
        b(`dialv:${k}`, x + 70, 528, 98, H, 'value', say[k], { sub: name });
        b(`dial:${k}+`, x + 172, 528, 66, H, 'btn', '+');
      });
    }
    pick('sound', y[4], 116, 'Music from', '', sounds);
    return out;
  }
  if (m.tab === 'songs') {
    const list = c.list || [];
    SORTS.forEach((s, i) => b(`sort:${s.id}`, 16 + i * 150, 116, 142, 64, 'btn', m.sheets && s.id === 'recent' ? 'Hits' : s.label, { on: m.sort === s.id }));
    // 4.61: your songs, or the sheet music for the piano
    const more = !!c.sheets;
    if (more) b(`sheets:${m.sheets ? 'off' : 'on'}`, 466, 116, 236, 64, 'btn', 'Sheet music', { on: !!m.sheets });
    const [ix, iw] = more ? [714, 294] : [466, 542];
    if (m.letters) {
      const have = new Set(list.map((s) => letterOf(s, m.sort)));
      b('info', ix, 116, iw, 64, 'label', 'Jump to a letter');
      LETTERS.forEach((L, i) => {
        const col = i % 7;
        const row = Math.floor(i / 7);
        b(`letter:${L}`, 16 + col * 122, 196 + row * 140, 114, 132, 'btn', L, { off: !have.has(L) });
      });
    } else {
      const top = clampTop(m.top, list.length);
      b('info', ix, 116, iw, 64, 'label', list.length ? `${top + 1}–${Math.min(list.length, top + ROWS)} of ${list.length}` : 'No songs yet');
      for (let i = 0; i < ROWS && top + i < list.length; i++) {
        const s = list[top + i];
        b(`song:${s.id}`, 16, 196 + i * 112, 840, 104, 'row', s.title || 'Untitled', { sub: [s.artist, s.year || s.know].filter(Boolean).join(' · '), on: s.id === c.songId, parts: s.parts || [] });
      }
    }
    b('up', 872, 196, 136, 176, 'btn', '▲', { off: m.letters || clampTop(m.top, list.length) <= 0 });
    b('letters', 872, 384, 136, 180, 'btn', m.letters ? 'Back' : 'A–Z', { on: m.letters });
    b('down', 872, 576, 136, 172, 'btn', '▼', { off: m.letters || clampTop(m.top, list.length) >= Math.max(0, list.length - ROWS) });
  } else if (m.tab === 'play') {
    const has = !!c.songId;
    b('info', 16, 116, 700, 90, 'label', has ? c.title || '' : 'No song yet', { sub: has ? c.artist || '' : 'Pick one on the Songs page', big: true });
    b('time', 724, 116, 284, 90, 'label', has ? `${fmt(c.pos)} / ${fmt(c.len)}` : '', { right: true, sub: c.phase === 'loading' ? 'Opening on the PC…' : c.phase === 'error' ? 'Didn’t open on the PC' : '' });
    b('bar', 16, 214, 992, 60, 'bar', '', { value: c.len ? Math.min(1, Math.max(0, c.pos / c.len)) : 0, off: !has });
    b('restart', 16, 290, 220, 120, 'btn', 'Start over', { off: !has });
    b('back10', 248, 290, 200, 120, 'btn', '−10 s', { off: !has });
    b('play', 460, 290, 300, 120, 'primary', c.playing ? 'Pause' : 'Play', { off: !has });
    b('fwd10', 772, 290, 236, 120, 'btn', '+10 s', { off: !has });
    b('partLabel', 16, 430, 116, 100, 'label', 'Part');
    const parts = orderParts(c.parts).slice(0, 5);
    if (parts.length) {
      const w = (868 - (parts.length - 1) * 12) / parts.length;
      parts.forEach((pt, i) => b(`part:${pt.id}`, 140 + i * (w + 12), 430, w, 100, 'btn', partLabel(pt), { on: pt.id === c.partId && !c.aside, sub: pt.tuning || '', type: pt.type }));
    } else b('noParts', 140, 430, 868, 100, 'label', has ? 'The parts show once the song is open on the PC' : '');
    b('speedLabel', 16, 550, 116, 92, 'label', 'Speed');
    b('speed-', 140, 550, 110, 92, 'btn', '−', { off: !has });
    b('speedVal', 256, 550, 140, 92, 'value', pctOf(c.speed));
    b('speed+', 402, 550, 110, 92, 'btn', '+', { off: !has });
    b('speed1', 524, 550, 160, 92, 'btn', '100%', { off: !has, on: (c.speed || 1) === 1 });
    // 4.48: play this song on piano, straight from the headset (falling notes onto your keys)
    b('piano', 696, 550, 312, 92, 'primary', 'Play on piano', { off: !has, on: !!c.piano, sub: c.piano ? 'on now' : 'falling notes' });
    b('timingLabel', 16, 656, 240, 92, 'label', 'Note timing', { sub: 'for the headset' });
    b('offsetVal', 256, 656, 180, 92, 'value', p.offset ? `${p.offset > 0 ? '+' : ''}${p.offset} ms` : '0 ms');
    b('sooner', 448, 656, 270, 92, 'btn', 'Notes sooner');
    b('later', 730, 656, 278, 92, 'btn', 'Notes later');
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
      b('front', 668, 620, 340, 128, 'btn', 'Recenter view', { sub: 'menus too; not your piano' });
      if (c.locked) {
        const r = c.report || {};
        const mm = (v) => (v == null ? 'play a few notes' : `${v < 1 ? 'under 1' : Math.round(v)} mm`);
        b('movePiano', 16, 288, 992, 128, 'primary', 'Move piano', { sub: 'pull it onto your keys by its handles' });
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
    else b('front', 16, 616, 640, 132, 'primary', 'Recenter view', { sub: 'it and the menus, in front of you now' });
    b(m.placeWhat === 'guitar' ? 'resetGuitar' : 'resetHighway', 668, 616, 340, 132, 'btn', 'Start over', { sub: 'the first spot' });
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
    opts('sound', 476, 'Music from', 'your guitar stays on the computer', sounds);
    b('exit', 16, 600, 992, 140, 'primary', c.leaving ? 'Press again to leave' : 'Leave VR', { sub: c.leaving ? 'or wait and nothing happens' : 'back to the page', warn: true });
  }
  return out;
}

const deg = (r) => `${Math.abs((r * 180) / Math.PI).toFixed(1)}°`;
/** One thing at a time, over everything else: setting the piano up, or coming back to the song. */
function card(m, c, b, out) {
  const say = (y, title, sub, big = true) => b(`say${y}`, 24, y, 976, 100, 'label', title, { sub, big });
  const at = c.title ? `${c.title} · ${fmt(c.pos)}` : '';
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
    b('checkYes', 24, 136, 976, 128, 'primary', resumes ? 'Yes, resume' : 'Yes, it is', { sub: resumes ? 'after a count of three' : '' });
    b('checkFix', 24, 280, 976, 104, 'btn', 'No, put it back on my keys', { sub: c.missed ? 'the last notes weren’t clear enough: play a few more, or mark the two ends' : 'from the last notes you played' });
    b('byHand', 24, 400, 480, 100, 'btn', 'Line it up by hand', { sub: 'pull it onto your keys' });
    b('markAgain', 520, 400, 480, 100, 'btn', 'Mark the two ends', { sub: 'a few seconds' });
    return out;
  }
  // 'back': one way to go on
  say(20, c.linkLost ? 'The computer is back' : 'Welcome back', at ? `Paused: ${at}` : '');
  b('nav:resume', 24, 136, 976, 140, 'primary', c.waiting ? 'Go on' : 'Resume', { sub: c.waiting ? 'the song waits for the lit keys' : 'from the same place, after a count of three' });
  b('card:menu', 24, 292, 976, 88, 'btn', 'Menu');
  return out;
}

/** The button under a point on the panel (pixels), or null. Dimmed ones and words don't count. */
export function hit(buttons, x, y) {
  for (let i = buttons.length - 1; i >= 0; i--) {
    const k = buttons[i];
    if (k.off || k.kind === 'label' || k.kind === 'value') continue;
    if (x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h) return k;
  }
  return null;
}
