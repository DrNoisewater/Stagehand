/**
 * 4.19: the menu inside the headset: everything you'd otherwise take the headset off for. Four pages
 * (Songs, Playing, Placement, View) on one panel, laid out here as big buttons (at arm's length a
 * button is 4 cm or more), pressed with a finger, a pinch or a controller. Pure: what's on the panel
 * and where; vr.js paints it and does what's pressed. test/companion-menu.test.mjs checks it.
 */
export const W = 1024; // the panel's picture, in pixels
export const H = 768;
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
/** How finding your piano is going, in words: [title, what to do]. */
export const FINDING = {
  look: ['Play a few notes', 'low and high, and the picture settles onto your piano'],
  plug: ['Plug your piano into the computer', 'by USB: the keys you press show the headset where it is'],
  hands: ['Let the headset see your hands', 'put the controllers down and hold your hands over the keys'],
  lost: ['Looking for your piano again', 'keep playing, low and high'],
  found: ['Found your piano', 'it’s kept in place as you play'],
  back: ['Your piano is where you left it', 'every note you play keeps it in place'],
  ok: ['Following your piano', 'every note you play keeps it in place'],
};
export const SORTS = [
  { id: 'artist', label: 'Artist' },
  { id: 'title', label: 'Title' },
  { id: 'recent', label: 'Recent' },
];
export const LETTERS = '#ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const PART_ORDER = { lead: 0, combo: 1, rhythm: 2, bass: 3 };

/** The menu's own state (which page, which order, how far down the list). */
export function menuModel() {
  return { tab: 'songs', sort: 'artist', top: 0, letters: false, placeWhat: 'highway', sheets: false };
}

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
 * (pianoroom.js status()), trim }.
 * → buttons [{ id, x, y, w, h, kind, label, sub, on, off }]; kind: tab, btn, primary, row, label, bar, value.
 * `off` buttons are drawn dimmed and do nothing.
 */
export function layout(m, c) {
  const out = [];
  const b = (id, x, y, w, h, kind, label, more = {}) => out.push({ id, x, y, w, h, kind, label, ...more });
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
      const on = ['ok', 'found', 'back', 'lost'].includes(st); // it's on your piano: these are fine adjustments
      const t = c.trim || { x: 0, y: 0, z: 0, yaw: 0 };
      const mm = (v, minus, plus) => (Math.abs(v) < 0.0005 ? 'as found' : `${Math.round(Math.abs(v) * 1000)} mm ${v < 0 ? minus : plus}`);
      const deg = (t.yaw * 180) / Math.PI;
      const say = FINDING[st] || FINDING.look;
      b('found', 16, 192, 992, 84, 'label', c.piano ? say[0] : 'Play a song on piano first', { sub: c.piano ? say[1] : 'its page has Play on piano' });
      [
        ['p:x', 'Left or right', on ? mm(t.x, 'left', 'right') : pp.x < 0 ? `${cm(pp.x)} to the left` : `${cm(pp.x)} to the right`, 'Left', 'Right'],
        ['p:z', 'Nearer or farther', on ? mm(t.z, 'farther', 'nearer') : `${cm(pp.z)} in front`, 'Nearer', 'Farther'],
        ['p:y', 'Height', on ? mm(t.y, 'lower', 'higher') : `${cm(pp.y)} below your eyes`, 'Lower', 'Higher'],
        ['p:yaw', 'Turn', on ? (Math.abs(deg) < 0.1 ? 'as found' : `${Math.abs(deg).toFixed(1)}° ${deg > 0 ? 'left' : 'right'}`) : 'once it’s found', 'Right', 'Left'],
      ].forEach(([key, label, val, minus, plus], i) => {
        const y = 288 + i * 82;
        b(`${key}Label`, 16, y, 340, 74, 'label', label, { sub: val });
        b(`${key}-`, 368, y, 314, 74, 'btn', minus, { off: key === 'p:yaw' && !on });
        b(`${key}+`, 694, y, 314, 74, 'btn', plus, { off: key === 'p:yaw' && !on });
      });
      const sub = !c.piano ? 'play piano on the PC first' : !c.handsSeen ? 'needs your hands in view' : c.pmatchMiss ? 'missed: both index fingers on the end keys, try again' : 'index fingers on your lowest and highest keys';
      b('pmatch', 16, 620, 640, 128, 'primary', 'Line it up by hand', { sub, off: !c.piano || !c.handsSeen });
      b('resetPiano', 668, 620, 340, 128, 'btn', 'Find it again', { sub: 'forget where it is' });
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
    else b('front', 16, 616, 640, 132, 'primary', 'Put it in front of me', { sub: 'where you’re facing now' });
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

/** The button under a point on the panel (pixels), or null. Dimmed ones and words don't count. */
export function hit(buttons, x, y) {
  for (let i = buttons.length - 1; i >= 0; i--) {
    const k = buttons[i];
    if (k.off || k.kind === 'label' || k.kind === 'value') continue;
    if (x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h) return k;
  }
  return null;
}
