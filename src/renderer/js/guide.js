/**
 * Getting started (4.75): one screen, three lights. What you play, plug in, get a song. Each light
 * comes on when it is true: the choice is made, Stagehand really hears you, there is a song.
 * "How to read the highway" is the one page kept from the old walk-through.
 * Offered once on a fresh install with no songs. Always in Settings › About and help.
 */
import { api } from './api.js';
import { state, bus, setPage, loadLibrary } from './store.js';
import { h, icon, esc, modal, toast } from './ui.js';
import { rig } from './rig.js';
import { picked, setPick, pickFor, isRiff } from './pick.js';
import { keyboard } from './midi.js';
import { kitInput } from './kitinput.js';
import { PIECES } from './kitpieces.js';
import { mic } from './mic.js';
import { level as encoreLevel, act as encoreAct } from './encore.js';

const LIT_BEFORE = 'stagehand.soundcheck';
const NAMES = { guitar: 'Guitar', bass: 'Bass', piano: 'Piano', drums: 'Drums', voice: 'Just singing' };
const SVG = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const ICONS = {
  guitar: '<path d="M19 3l2 2-6.5 6.5"/><path d="M13 9c-2-1-4 0-4.5 2-.3 1-1.5 1.3-3 2-2.5 1.2-3 4-1 6s4.8 1.5 6-1c.7-1.5 1-2.7 2-3 2-.5 3-2.5 2-4.5z"/><circle cx="8.5" cy="15.5" r="1.4"/>',
  bass: '<path d="M20 2.5l1.5 1.5-9 9"/><path d="M13.5 10c-1.5-1.2-2.5-.5-2.8 1-.4 1.5-1.7 1-4 1.8-3.2 1.2-4 4-2 6s4.8 2 6.5-.5c1.2-1.8 2-1.5 3-2.5s.8-2.5-.2-3.2"/><path d="M7 15.5l2 2M8.5 14l2 2M18 3.5l2.5 2.5"/>',
  piano: '<rect x="2.5" y="5" width="19" height="14" rx="1.5"/><path d="M7.2 12v7M12 12v7M16.8 12v7"/><path d="M7.2 5v7M12 5v7M16.8 5v7" stroke-width="3.2"/>',
  drums: '<ellipse cx="12" cy="11" rx="8" ry="3"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6M7 13.7V19M17 13.7V19M5 3l8 7M19 3l-8 7"/>',
  voice: '<rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
};
const PLUG = {
  guitar: 'The Rocksmith cable: one end in your guitar, the other in your PC.',
  bass: 'The Rocksmith cable: one end in your bass, the other in your PC.',
  piano: 'Any keyboard with USB. Play a key.',
  drums: 'An electronic kit by USB, or your computer’s keys (A S D J K L).',
  voice: 'Any microphone. It stays off until you say so.',
};
const HEARD = 'I hear you. Even the wrong notes.';
const BAR_SHAPE = [22, 38, 30, 52, 44, 66, 58, 74, 62, 84, 70, 92, 78, 66, 86, 60, 72, 48, 56, 34, 40, 24];

let open = null;

/** Songs already sitting in Downloads (downloaded before watching was on): add them. */
async function lookNow() {
  try {
    const r = await api.imports.scanPC();
    const paths = (r.found || []).map((f) => f.path);
    if (!paths.length) return toast({ title: 'No new songs in Downloads', message: 'Song files end in .psarc. A .zip can be dragged onto Stagehand.', kind: 'info' });
    const { importFiles } = await import('./discover.js');
    await importFiles(paths);
  } catch (e) {
    toast({ title: 'Couldn’t look for songs', message: e.message, kind: 'err' });
  }
}

const instrumentNow = () => {
  const i = picked().i;
  return i === 'lead' || i === 'rhythm' ? 'guitar' : i;
};
const remembered = () => {
  try {
    return !!(localStorage.getItem('stagehand.pick') || localStorage.getItem(LIT_BEFORE));
  } catch (_) {
    return false;
  }
};
const songList = () => [...state.songs.values()].filter((s) => !s.piece && !isRiff(s));
/** The song the gold button opens: your selected one if it can be played on your instrument, else the first that can. */
function firstSong() {
  const ok = (s) => s && !s.piece && !isRiff(s) && pickFor(s).ok;
  const sel = [...(state.selection || [])].map((id) => state.songs.get(id)).find(ok);
  return sel || songList().find(ok) || null;
}

const button = (cls, text, onClick, attrs = {}) => h(`button.sck-b.${cls}`, { type: 'button', text, onclick: onClick, ...attrs });

/** Opens Getting started (or leaves it as it is when it's already open). */
export function openGuide() {
  if (open) return open;
  let inst = instrumentNow();
  let chosen = remembered();
  let heard = false;
  let loud = 0; // readings in a row with sound in them
  let level = 0; // what the meter shows, 0 to 1
  let micOn = false;
  let micSince = 0;
  let asked = false; // Listen was pressed
  let songsSet = null; // what "Set it up for me" said
  const offs = [];
  let alive = true;

  // ---- the lamps and cards
  const card = (n, title) => {
    const lamp = h('div.sck-lamp', { role: 'img' });
    const el = h('section.sck-card', { 'aria-labelledby': `sck-t${n}` }, h('div.sck-card-top', null, lamp, h('h2', { id: `sck-t${n}`, text: title })));
    const light = (on) => {
      el.classList.toggle('lit', on);
      lamp.setAttribute('aria-label', on ? `${title}: done` : `Step ${n}: not done yet`);
      lamp.innerHTML = on ? icon('check') : String(n);
    };
    return { el, light };
  };
  const c1 = card(1, 'What do you play?');
  const c2 = card(2, 'Plug in');
  const c3 = card(3, 'Get a song');

  // 1: what you play
  const insts = Object.keys(NAMES).map((k) => {
    const b = h('button.sck-inst', { type: 'button', html: `${SVG(ICONS[k])}<span>${esc(NAMES[k])}</span>`, onclick: () => choose(k) });
    b.dataset.i = k;
    if (k === inst) b.setAttribute('autofocus', '');
    return b;
  });
  c1.el.append(h('div.sck-insts', { role: 'group', 'aria-label': 'Instrument' }, ...insts));

  // 2: plug in
  const plugLine = h('p.sck-text');
  const bars = BAR_SHAPE.map(() => h('i'));
  const meter = h('div.sck-meter', { 'aria-hidden': 'true' }, ...bars);
  const plugStatus = h('div.sck-status', { role: 'status' });
  const plugActs = h('div.sck-acts');
  c2.el.append(plugLine, meter, plugStatus, plugActs);

  // 3: get a song
  const slots = h('div.sck-slots', { 'aria-hidden': 'true' });
  const songStatus = h('div.sck-status', { role: 'status' });
  const songActs = h('div.sck-acts');
  c3.el.append(h('p.sck-text', { text: 'Press once. Songs you download land here by themselves.' }), slots, songStatus, songActs);

  // the foot: Encore, the way out, the one gold button
  // he comes in the flesh only when he lives here; otherwise his picture stands in
  const still = encoreLevel() !== 'often';
  const home = still ? h('img.sck-still', { alt: '', src: 'art/encore/pose-hello.webp' }) : h('div.enc-home.gs-enc-home.sck-home', { 'aria-hidden': 'true' });
  const says = h('div.sck-bubble', { 'aria-live': 'polite' });
  const play = button('sck-gold', 'Play your first song', () => start());
  const skip = button('sck-ghost', 'Skip: I’ll find my own way', () => m.close());
  const root = h(
    'div.sck',
    null,
    h('div.sck-head', null, h('div', null, h('div.sck-kicker', { text: 'Sound check' }), h('h1', { text: 'Three lights and you’re on.' })), button('sck-link', 'How to read the highway', () => howToRead())),
    h('div.sck-cards', null, c1.el, c2.el, c3.el),
    h('div.sck-foot', null, h('div.sck-enc', null, home, says), h('div.sck-end', null, skip, play))
  );

  const m = modal({
    title: 'Getting started',
    body: root,
    onClose: () => {
      alive = false;
      offs.forEach((f) => f());
      letGo();
      open = null;
      api.settings.set({ ui: { guideSeen: true } }).catch(() => {});
    },
  });
  m.el.classList.add('sck-modal');

  // ---- listening
  function letGo() {
    keyboard.stop('soundcheck');
    kitInput.stop('soundcheck');
    if (micOn) mic.stop('soundcheck');
    micOn = false;
  }
  function listen() {
    if (inst === 'piano') keyboard.start('soundcheck').then(() => alive && drawPlug());
    if (inst === 'drums') kitInput.start('soundcheck');
  }
  function gotIt() {
    if (heard) return;
    heard = true;
    drawPlug();
    drawFoot();
    // the microphone goes off again once it has heard you
    if (inst === 'voice') setTimeout(() => alive && micOn && (mic.stop('soundcheck'), (micOn = false), drawPlug()), 1500);
  }
  async function listenMic() {
    asked = true;
    micOn = true;
    micSince = performance.now();
    drawPlug();
    await mic.start('soundcheck');
    if (!alive || inst !== 'voice' || !micOn) return mic.stop('soundcheck');
    if (!mic.on) {
      mic.stop('soundcheck');
      micOn = false;
    }
    micSince = performance.now();
    drawPlug();
  }
  const hit = (v) => {
    level = Math.max(level, v);
    gotIt();
  };
  const onNote = (e) => e.on && inst === 'piano' && hit(0.35 + (e.vel / 127) * 0.65);
  const onHit = (e) => inst === 'drums' && hit(0.35 + Math.min(1, e.detail.vel) * 0.65);
  // the computer's keys count as drums (Space still presses a focused button)
  const onKey = (e) => {
    if (inst !== 'drums' || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (!PIECES.some((p) => p.code === e.code)) return;
    if (e.code === 'Space' && /^(BUTTON|A)$/.test(document.activeElement?.tagName || '')) return;
    hit(0.8);
  };
  keyboard.addEventListener('note', onNote);
  kitInput.addEventListener('hit', onHit);
  document.addEventListener('keydown', onKey, true);
  const onGear = () => alive && drawPlug();
  for (const t of [rig, keyboard, kitInput, mic]) {
    t.addEventListener('change', onGear);
    offs.push(() => t.removeEventListener('change', onGear));
  }
  offs.push(() => keyboard.removeEventListener('note', onNote), () => kitInput.removeEventListener('hit', onHit), () => document.removeEventListener('keydown', onKey, true));

  const tick = setInterval(() => {
    let now = null;
    if ((inst === 'guitar' || inst === 'bass') && rig.on) now = rig.levels().input || 0;
    else if (inst === 'voice' && micOn && mic.on) now = mic.read().level || 0;
    if (now !== null) {
      level = Math.max(level * 0.75, Math.min(1, Math.sqrt(now) * 2.2));
      loud = now > (inst === 'voice' ? 0.02 : 0.012) ? loud + 1 : 0;
      if (loud >= 3) gotIt();
      else if (inst === 'voice' && !heard && performance.now() - micSince > 20000) {
        mic.stop('soundcheck');
        micOn = false;
        drawPlug('Nothing came through. Check it’s the right microphone.');
      }
    } else level *= 0.8;
    const quiet = level < 0.04;
    meter.classList.toggle('quiet', quiet && !heard);
    meter.classList.toggle('on', heard || !quiet);
    bars.forEach((b, i) => {
      b.style.height = quiet ? `${6 + (i % 5) * 3}px` : `${Math.max(6, BAR_SHAPE[i] * level)}%`;
    });
  }, 90);
  offs.push(() => clearInterval(tick));

  // ---- drawing
  function draw() {
    c1.light(chosen);
    for (const b of insts) b.setAttribute('aria-pressed', String(b.dataset.i === inst));
    drawPlug();
    drawSongs();
    drawFoot();
  }
  let plugKey = '';
  function drawPlug(note = '') {
    c2.light(heard);
    plugLine.textContent = PLUG[inst];
    let text = 'Listening… make some noise.';
    let bad = false;
    const acts = []; // [id, words, what]
    const go = (fn) => () => (m.close(), fn());
    const settings = (id) => go(() => import('./dialogs.js').then((d) => d.settings('instruments', id)));
    if (inst === 'guitar' || inst === 'bass') {
      if (!rig.on) {
        bad = true;
        text = rig.error || 'No cable found yet. Plug it in: Stagehand spots it by itself.';
        acts.push(['again', 'Look again', () => rig.start().then(() => alive && drawPlug())], ['set', 'Choose the input', settings('sec-guitar')]);
      }
    } else if (inst === 'piano') {
      if (!keyboard.name) {
        bad = true;
        text = keyboard.error || 'No keyboard found. Plug the piano in by USB and turn it on.';
        acts.push(['again', 'Look again', () => (keyboard.stop('soundcheck'), listen())], ['set', 'Piano settings', settings('sec-piano')]);
      } else text = `Found ${keyboard.name}. Play a key.`;
    } else if (inst === 'drums') {
      text = kitInput.error ? `${kitInput.error} Your keys still work: try D.` : (kitInput.input ? `Found ${kitInput.input.name || 'your kit'}. Hit a pad.` : 'No USB kit found. Your keys work too: try D.');
      acts.push(['set', 'Set up your kit', go(() => setPage('drums'))]);
    } else {
      if (asked && mic.error && !micOn) {
        bad = true;
        text = mic.error;
        acts.push(['listen', 'Listen again', listenMic], ['set', 'Microphone settings', settings('sec-singing')]);
      } else if (micOn) {
        text = mic.on ? 'Listening… sing something.' : 'Switching the microphone on…';
        acts.push(['stop', 'Stop listening', () => (mic.stop('soundcheck'), (micOn = false), drawPlug())]);
      } else {
        text = note || 'The microphone is off.';
        if (!heard) acts.push(['listen', 'Listen', listenMic]);
      }
    }
    if (heard) (text = HEARD), (bad = false);
    plugStatus.textContent = text;
    plugStatus.className = `sck-status${heard ? ' good' : bad ? ' bad' : ''}`;
    // the buttons are only rebuilt when they change, so the keyboard keeps its place
    const key = heard ? '' : acts.map((a) => a[1]).join('|');
    if (key !== plugKey) {
      const had = plugActs.contains(document.activeElement);
      plugKey = key;
      plugActs.replaceChildren(...(heard ? [] : acts.map(([id, words, fn], i) => button(i ? 'sck-link' : 'sck-ghost', words, fn))));
      if (had) (plugActs.firstChild || insts.find((b) => b.dataset.i === inst)).focus();
    }
  }
  function drawSongs() {
    const list = songList();
    const n = list.length;
    c3.light(n > 0);
    slots.replaceChildren(
      ...[0, 1, 2].map((i) => {
        const s = list[i];
        return h(`div.sck-slot${s ? '.full' : ''}`, { style: { animationDelay: `${i * 0.15}s` } }, h('i'), s ? h('span', { text: [s.title, s.artist].filter(Boolean).join(' · ') || 'A song' }) : h('b'));
      })
    );
    const had = songActs.contains(document.activeElement);
    songActs.replaceChildren();
    if (n) {
      songStatus.textContent = `Ready. ${n === 1 ? 'One song' : `${n} songs`} in, room for more.`;
    } else {
      const ready = songsSet && songsSet.watch && songsSet.target;
      songStatus.textContent = ready ? 'All set. Now download a song.' : '';
      if (ready) {
        songActs.append(
          button('sck-cream', 'Open CustomsForge', () => api.discover.customsforge({ open: true }).catch(() => {})),
          button('sck-link', 'Look in Downloads now', () => lookNow())
        );
      } else songActs.append(button('sck-cream', 'Set it up for me', setUp));
    }
    songActs.append(button('sck-link', 'I already have Rocksmith songs', addFolder));
    if (had) songActs.firstChild.focus();
  }
  async function setUp(e) {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const r = await api.imports.readySongs();
      if (r && r.made) toast({ title: 'Made a songs folder', message: r.made, kind: 'ok' });
      songsSet = r;
      if (!alive) return;
      drawSongs();
      songActs.firstChild?.focus();
    } catch (err) {
      b.disabled = false;
      toast({ title: 'Couldn’t set it up', message: err.message, kind: 'err' });
    }
  }
  async function addFolder() {
    try {
      if (!(await api.library.addFolder())) return;
      await loadLibrary();
      if (alive) drawSongs(), drawFoot();
    } catch (err) {
      toast({ title: 'Couldn’t add that folder', message: err.message, kind: 'err' });
    }
  }
  let wasAll = false;
  function drawFoot() {
    const songs = songList().length > 0;
    const all = chosen && heard && songs;
    play.disabled = !songs;
    says.replaceChildren(
      ...(all
        ? [h('span', { text: 'That’s it. Want the tour? About a minute.' }), button('sck-tour', 'Show me round', () => (m.close(), import('./tour.js').then((t) => t.startTour())))]
        : [h('span', { text: 'I’m Encore. I know where everything is. Mostly.' })])
    );
    if (still) home.src = `art/encore/pose-${all ? 'horns' : 'hello'}.webp`;
    else if (all && !wasAll) encoreAct('headbang');
    wasAll = all;
  }

  // ---- doing
  function choose(k) {
    chosen = true;
    try {
      localStorage.setItem(LIT_BEFORE, '1');
    } catch (_) {}
    if (k !== inst) {
      letGo();
      inst = k;
      heard = false;
      asked = false;
      loud = 0;
      level = 0;
      // Guitar keeps lead or rhythm as it was; the rest are their own choice
      setPick({ i: k === 'guitar' ? (['lead', 'rhythm'].includes(picked().i) ? picked().i : 'lead') : k });
      listen();
    }
    if (k === 'guitar' || k === 'bass') rig.setInstrumentPref(k);
    draw();
  }
  async function start() {
    const s = firstSong();
    if (!s) return toast({ title: 'No song for that yet', message: `None of your songs has a part for ${NAMES[inst].toLowerCase()}. Get another, or pick something else.`, kind: 'info' });
    m.close();
    const actions = await import('./actions.js');
    if (picked().i === 'voice') await actions.playKaraoke(s.id);
    else await actions.playAlong(s.id);
  }

  const onLibrary = () => alive && (drawSongs(), drawFoot());
  bus.addEventListener('library', onLibrary);
  offs.push(() => bus.removeEventListener('library', onLibrary));

  draw();
  listen();
  open = m;
  return m;
}

/** 4.37: the App tour's "Read more". Getting started is one screen now, so it just opens. */
export function openGuideAt() {
  return openGuide();
}

/** First time only: a fresh install with no songs gets the sound check. */
export function offerGuide() {
  const ui = (state.settings && state.settings.ui) || {};
  if (!ui.guideSeen && !state.songs.size) openGuide();
}

// ------------------------------------------------------- the highway --
const STRINGS = [
  ['#ff4b55', 'Red', 'low E, the thickest'],
  ['#ffcf3a', 'Yellow', 'A'],
  ['#3da5ff', 'Blue', 'D'],
  ['#ff9a3c', 'Orange', 'G'],
  ['#45d07c', 'Green', 'B (guitar only)'],
  ['#b67dff', 'Purple', 'high E (guitar only)'],
];
const HOW = [
  ['Play it', 'Notes come at you. Play each one as it reaches the line.'],
  ['The number', 'It’s the fret (0 is the open string). Wide shapes are chords; a long tail means let it ring.'],
  ['Too fast?', 'The speed chip at the top slows it down. The pitch stays put. Press L to repeat a section.'],
  ['Handy keys', 'Space to pause, U to tune, D for the Drop, T for Tab.'],
];
function howToRead() {
  const m = modal({
    title: 'How to read the highway',
    body: h(
      'div.sck-how',
      null,
      h('p', { text: 'It’s like looking down your guitar neck. Each string has a colour.' }),
      h('ul', null, ...STRINGS.map(([c, name, what]) => h('li', null, h('i', { style: { background: c } }), h('b', { text: name }), h('span', { text: what })))),
      h('dl', null, ...HOW.flatMap(([t, d]) => [h('dt', { text: t }), h('dd', { text: d })]))
    ),
  });
  m.el.classList.add('sck-how-modal');
}
