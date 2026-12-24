/**
 * The Ocarina page: a songbook on the left, your hands on the ocarina in the middle, the music bar along the bottom.
 *   Note by note   it waits for each note
 *   Slowly         in time, at an easy speed
 *   Play it        full speed, for the stars
 * and Just play: play from memory and the old songs wake it up.
 * The rules are in ocarina.js, the songs in ocarina-songs.js, the hands in ocarina-stage.js, the bar in ocarina-bar.js.
 */
import { api } from './api.js';
import { state, on } from './store.js';
import { h, icon, toast, showMenu, isTyping, topModal } from './ui.js';
import { mic } from './mic.js';
import { ocarinaEar } from './ocarina-mic.js';
import { engine } from './stage.js';
import { pianoSound } from './pianosound.js';
import { pieces, addSheets, matching } from './pieces.js';
import { change, tellChange, soundOf, noteName, noteTell, KEYS, keyOf, KeyFinder, EAR_LAG, breath, Waiter, Performance, starsFor, STEPS, tuneFrom } from './ocarina.js';
import { SONGS, SHELVES, BUTTON_AT, songById, wholeSong, recognise } from './ocarina-songs.js';
import { createOcarinaStage, GLAZES, SKINS } from './ocarina-stage.js';
import { createMusicBar } from './ocarina-bar.js';

const root = document.getElementById('page-ocarina');
const KEY = 'stagehand.ocarina';
const MINE_GELS = ['#ff9a4d', '#5fd068', '#33c8e0', '#b78cff', '#ffd23f', '#ff6b9a'];
const LABELS = [['buttons', 'Buttons'], ['names', 'Names'], ['both', 'Both']];
const now = () => performance.now() / 1000;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.decoration === 'reduced';
const shown = () => state.page === 'ocarina';

// ------------------------------------------------------------- what's kept --
const num = (v, d, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
function load() {
  let s = {};
  try {
    s = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {}
  return {
    key: KEYS.some((k) => k[0] === s.key) ? s.key : null,
    cents: num(s.cents, 0, -160, 160),
    view: s.view === 'front' ? 'front' : 'mine',
    glaze: GLAZES.some((g) => g[0] === s.glaze) ? s.glaze : GLAZES[0][0],
    skin: SKINS.some((x) => x[0] === s.skin) ? s.skin : 'warm',
    labels: LABELS.some((l) => l[0] === s.labels) ? s.labels : 'both',
    tick: s.tick !== false,
    speed: num(s.speed, 0.6, 0.4, 0.9),
    last: typeof s.last === 'string' ? s.last : 'lullaby',
    mine: (Array.isArray(s.mine) ? s.mine : []).filter((m) => m && typeof m.id === 'string' && typeof m.title === 'string'),
    res: s.res && typeof s.res === 'object' ? s.res : {},
  };
}
const P = load();
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(P));
  } catch (_) {}
};
const resOf = (id) => P.res[id] || {};
const scoreOf = (id, step) => {
  const r = resOf(id)[step];
  return step === 'play' ? (r && r.acc) || 0 : r || 0;
};
const didWell = (id, st) => scoreOf(id, st.id) >= st.good;
const nextStep = (id) => (STEPS.find((s) => !didWell(id, s)) || STEPS[2]).id;

// ------------------------------------------------------------- where we are --
let song = null; // null: Just play
let step = 'learn';
let run = null; // { kind: 'learn' | 'time' | 'demo', … }
let peeking = null; // a note touched or clicked: its fingers show for a moment
let lastHit = null;
let held = false; // the hands stay as he put them (fingers no chart has): the line that says so
let raf = 0;
let built = false;
let hands = null;
let bar = null;
let air = null;
let cal = null; // finding out which ocarina it is
let card = null; // what's on the card over the stage
let freeNotes = [];
let freePlayed = null; // the song just recognised, for a moment
let answering = 0;
let shownKey = '';
let hintStick = '';
const shiftOf = () => keyOf(P.key || 'alto-c')[2];

const wantedNotes = () => (song ? new Set(song.notes.map((x) => x.n)) : null);
const newEar = () => {
  ocarinaEar.setKey({ shift: shiftOf(), cents: P.cents });
  ocarinaEar.setWanted(wantedNotes());
};

// ------------------------------------------------------------- the page --
const el = {};
function build() {
  built = true;
  el.list = h('div.oc-list', { tabindex: '0', role: 'listbox', 'aria-label': 'Songbook' });
  el.freeBtn = h('button.oc-free', { type: 'button', html: `${icon('ocarina')}<span><b>Just play</b><small>Play, and see it</small></span>`, onclick: () => pick(null) });
  el.add = h('button.btn.soft.oc-add', { type: 'button', html: `${icon('download')}<span>Add a tune</span>`, onclick: openPicker });
  el.picker = h('div.oc-picker', { hidden: true });
  const book = h('aside.oc-book', null, el.freeBtn, el.list, el.add, el.picker);

  el.air = h('canvas.oc-air', { 'aria-hidden': 'true' });
  el.host = h('div.oc-host');
  el.title = h('h2.oc-title');
  el.tell = h('p.oc-tell');
  el.disc = h('div.oc-disc');
  el.hint = h('p.oc-hint', { 'aria-live': 'polite' });
  el.needle = h('i.oc-needle');
  el.blow = h('span.oc-blow');
  el.gauge = h('div.oc-gauge', { title: 'Your breath: keep the needle in the green' }, h('i.oc-mid'), el.needle);
  el.cue = h('div.oc-cue', null, el.disc, h('div.oc-breath', null, el.gauge, el.blow));
  el.chips = h('div.oc-chips');
  el.score = h('div.oc-score', { hidden: true });
  el.count = h('div.oc-count', { hidden: true, 'aria-live': 'assertive' });
  el.spark = h('div.oc-spark', { 'aria-hidden': 'true' });
  el.card = h('div.oc-card', { hidden: true });
  el.scene = h('div.oc-scene', null, el.air, el.host, h('div.oc-head', null, el.title, el.tell), el.cue, el.hint, el.chips, el.score, el.count, el.spark, el.card);
  el.steps = h('div.oc-steps');
  el.bar = h('div.oc-bar');
  el.main = h('div.oc-main', null, el.scene, el.steps, el.bar);
  root.append(h('div.oc-wrap', null, book, el.main));

  hands = createOcarinaStage(el.host);
  hands.onTouch = touched;
  bar = createMusicBar(el.bar, { onNote: peek });
  air = createAir(el.air);
  hands.setView(P.view);
  hands.setGlaze(P.glaze);
  hands.setSkin(P.skin);
  bar.labels(P.labels);
  paintChips();
}

// ------------------------------------------------------------- songbook --
const allMine = () => P.mine.map((m, i) => ({ id: `my:${m.id}`, piece: m.id, title: m.title, tell: 'Your own tune.', gel: MINE_GELS[i % MINE_GELS.length], mood: 'stars', shelf: 'mine' }));
function row(s) {
  const pips = h('span.oc-pips', null, ...STEPS.map((st) => h(`i${didWell(s.id, st) ? '.on' : ''}`, { title: st.name })));
  const stars = resOf(s.id).play ? resOf(s.id).play.stars : 0;
  const sel = !!song && song.id === s.id;
  const b = h(
    `button.oc-row${sel ? '.sel' : ''}`,
    { type: 'button', role: 'option', 'aria-selected': String(sel), tabindex: '-1', style: { '--gel': s.gel }, dataset: { id: s.id }, onclick: () => pick(s.id) },
    h('i.oc-mark'),
    h('span.oc-name', { text: s.title }),
    h('span.oc-marks', null, pips, stars ? h('span.oc-stars', { text: '★'.repeat(stars) }) : null)
  );
  if (s.shelf !== 'mine') return b;
  return h('div.oc-mine', null, b, h('button.oc-x', { type: 'button', title: 'Take it off the list', 'aria-label': `Remove ${s.title}`, text: '×', onclick: () => removeTune(s) }));
}
function paintList() {
  const top = el.list.scrollTop;
  el.list.replaceChildren();
  for (const [id, name] of SHELVES) el.list.append(h('h3', { text: name }), ...SONGS.filter((s) => s.shelf === id).map(row));
  const mine = allMine();
  if (mine.length) el.list.append(h('h3', { text: 'My tunes' }), ...mine.map(row));
  el.list.scrollTop = top;
  el.freeBtn.classList.toggle('sel', !song);
}
function removeTune(s) {
  P.mine = P.mine.filter((m) => m.id !== s.piece);
  delete P.res[s.id];
  save();
  if (song && song.id === s.id) pick(null);
  else paintList();
}
async function tuneSong(piece) {
  const i = P.mine.findIndex((m) => m.id === piece);
  if (i < 0) return null;
  const t = tuneFrom(await api.pieces.get(piece));
  if (!t) throw new Error('There’s no tune in that one to play.');
  return { ...allMine()[i], ...t, bar: t.bar || 4 };
}
async function pick(id, { keepList = false } = {}) {
  stopRun();
  closeCard();
  let s = id ? songById(id) : null;
  if (id && id.startsWith('my:')) {
    try {
      s = await tuneSong(id.slice(3));
      if (s && s.moved) toast({ title: 'Made it fit', message: 'Some very high or low notes moved to where the ocarina can reach.', kind: 'info' });
    } catch (err) {
      toast({ title: 'Couldn’t open that tune', message: err.message, kind: 'err' });
      return;
    }
  }
  song = s;
  P.last = s ? s.id : 'free';
  save();
  freeNotes = [];
  freePlayed = null;
  step = s ? nextStep(s.id) : 'learn';
  ocarinaEar.setWanted(wantedNotes());
  peeking = null;
  held = false;
  shownKey = '';
  lastHit = null;
  root.style.setProperty('--oc-gel', s ? s.gel : '#5cc8ff');
  air.mood(s ? s.mood : 'stars', s ? s.gel : '#5cc8ff');
  idleBar();
  paintList();
  paintSteps();
  paintTitle();
  if (!keepList) el.list.querySelector('.oc-row.sel')?.scrollIntoView({ block: 'nearest' });
}
function idleBar() {
  if (!song) return bar.free();
  bar.load(song.notes, { colour: song.gel });
  bar.current(0);
}
function paintTitle(part = null) {
  el.title.textContent = part || (song ? song.title : 'Just play');
  el.tell.textContent = part ? song.title : song ? song.tell : 'Play anything. The old songs wake it up.';
}

// ---- your own tunes
async function openPicker() {
  if (!el.picker.hidden) return closePicker();
  const input = h('input.oc-find', { type: 'search', placeholder: 'Find your sheet music', 'aria-label': 'Find your sheet music' });
  const found = h('div.oc-found');
  const file = h('button.btn.soft', {
    type: 'button',
    html: `${icon('folder')}<span>Open a file…</span>`,
    onclick: async () => {
      closePicker();
      const r = await addSheets();
      const one = r && (r.added[0] || r.had[0]);
      if (one) addTune(one);
    },
  });
  el.picker.replaceChildren(h('div.oc-pickhead', null, h('b', { text: 'Add a tune' }), h('button.oc-x', { type: 'button', 'aria-label': 'Close', text: '×', onclick: closePicker })), input, found, file, h('p', { text: 'A MIDI file of a Zelda song gets you the whole thing.' }));
  el.picker.hidden = false;
  input.focus();
  let all = [];
  try {
    all = (await pieces()) || [];
  } catch (_) {}
  const paint = () => {
    const q = input.value.trim();
    const list = (q ? matching(all, q) : [...all].sort((a, b) => (b.added ? 1 : 0) - (a.added ? 1 : 0))).slice(0, 40);
    found.replaceChildren(...list.map((p) => h('button', { type: 'button', onclick: () => (closePicker(), addTune(p)) }, h('span', { text: p.title }), h('small', { text: p.added ? 'Yours' : p.by || '' }))));
    if (!list.length) found.append(h('p', { text: q ? 'Nothing by that name.' : 'No sheet music yet.' }));
  };
  input.oninput = paint;
  paint();
}
function closePicker() {
  el.picker.hidden = true;
}
function addTune(piece) {
  if (!P.mine.some((m) => m.id === piece.id)) {
    P.mine.push({ id: piece.id, title: piece.title });
    save();
  }
  pick(`my:${piece.id}`);
}

// ------------------------------------------------------------- the steps --
function paintSteps() {
  el.steps.replaceChildren();
  el.steps.classList.toggle('free', !song);
  if (!song) {
    el.steps.append(h('p.oc-freeline', { text: 'No rules here. Try a Zelda song from memory.' }));
    return;
  }
  const running = run && run.kind !== 'demo' ? step : null;
  const listening = run && run.kind === 'demo' && !run.answer;
  el.steps.append(h('button.oc-listen', { type: 'button', 'aria-pressed': String(!!listening), html: `${icon(listening ? 'pause' : 'play')}<span>${listening ? 'Stop' : 'Listen'}</span>`, onclick: blurred(() => (listening ? stopRun() : demo())) }));
  const ready = nextStep(song.id);
  const path = h('div.oc-path');
  STEPS.forEach((st, i) => {
    const sel = step === st.id;
    const isReady = st.id === ready && i > 0 && !running && didWell(song.id, STEPS[i - 1]) && !didWell(song.id, st) && !didWell(song.id, STEPS[2]);
    const pill = h(
      `button.oc-pill${sel ? '.sel' : ''}${isReady ? '.ready' : ''}${didWell(song.id, st) ? '.done' : ''}`,
      { type: 'button', dataset: { step: st.id }, 'aria-pressed': String(sel), onclick: blurred(() => (running === st.id ? stopRun() : begin(st.id))) },
      h('i', { text: didWell(song.id, st) ? '✓' : String(i + 1) }),
      h('span', null, h('b', { text: running === st.id ? 'Stop' : st.name }), h('small', { text: isReady ? 'Ready' : st.tell }))
    );
    if (st.id !== 'slow') return path.append(pill);
    const out = h('output', { text: `${Math.round(P.speed * 100)}%` });
    const range = h('input', { type: 'range', min: '40', max: '90', step: '5', value: String(Math.round(P.speed * 100)), 'aria-label': 'How slowly', title: 'How slowly' });
    range.oninput = () => {
      P.speed = Number(range.value) / 100;
      out.textContent = `${range.value}%`;
      save();
      if (run && run.kind === 'time' && run.step === 'slow') stopRun();
    };
    range.onchange = () => range.blur();
    path.append(h('div.oc-slowbox', null, pill, h('label.oc-speed', null, range, out)));
  });
  const tick = h('button.oc-mini', { type: 'button', 'aria-pressed': String(P.tick), title: 'A soft tick on the beat', text: P.tick ? '♩ Tick on' : '♩ Tick off', onclick: blurred(() => ((P.tick = !P.tick), save(), paintSteps())) });
  el.steps.append(path, h('div.oc-side', null, h('button.oc-mini', { type: 'button', text: '↺ Start over', onclick: blurred(() => begin(step)) }), tick));
}
const blurred = (fn) => (e) => {
  e.currentTarget.blur();
  fn();
};

// ------------------------------------------------------------- the chips --
function paintChips() {
  const view = h('button.oc-chip', { type: 'button', title: 'Turn the ocarina', html: `${icon('eye')}<span>${P.view === 'mine' ? 'My view' : 'Facing me'}</span>`, onclick: () => ((P.view = P.view === 'mine' ? 'front' : 'mine'), save(), hands.setView(P.view), paintChips()) });
  const clay = h('div.oc-chip.oc-clay', { role: 'group', 'aria-label': 'Clay colour' }, ...GLAZES.map(([id, name, css]) => h(`button${P.glaze === id ? '.on' : ''}`, { type: 'button', title: name, 'aria-label': name, 'aria-pressed': String(P.glaze === id), style: { '--clay': css }, onclick: () => ((P.glaze = id), save(), hands.setGlaze(id), paintChips()) })));
  const labels = h('button.oc-chip', {
    type: 'button',
    title: 'What’s written on the notes',
    html: `${icon('music')}<span>${LABELS.find((l) => l[0] === P.labels)[1]}</span>`,
    onclick: (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      showMenu(r.right, r.bottom + 4, LABELS.map(([id, name]) => ({ label: name, hint: P.labels === id ? '✓' : '', onClick: () => ((P.labels = id), save(), bar.labels(id), paintChips()) })), { align: 'right' });
    },
  });
  const micChip = h('button.oc-chip.oc-micchip', { type: 'button', title: 'Microphone and ocarina', html: `${icon('mic')}<span>${P.key ? keyOf(P.key)[1] : 'Microphone'}</span><i></i>`, onclick: micMenu });
  el.micDot = micChip.querySelector('i');
  const skin = h('div.oc-chip.oc-clay.oc-skin', { role: 'group', 'aria-label': 'Hands' }, h('em', { text: 'Hands' }), ...SKINS.map(([id, name, css]) => h(`button${P.skin === id ? '.on' : ''}`, { type: 'button', title: name, 'aria-label': `${name} hands`, 'aria-pressed': String(P.skin === id), style: { '--clay': css }, onclick: () => ((P.skin = id), save(), hands.setSkin(id), paintChips()) })));
  el.chips.replaceChildren(view, clay, skin, labels, micChip);
}
async function micMenu(e) {
  const r = e.currentTarget.getBoundingClientRect();
  const devs = await mic.devices().catch(() => []);
  showMenu(
    r.right,
    r.bottom + 4,
    [
      { heading: true, label: 'Microphone' },
      ...devs.map((d) => ({ label: d.label, hint: d.id === mic.deviceId ? '✓' : '', onClick: () => mic.setDevice(d.id, d.label) })),
      '-',
      { heading: true, label: 'Which ocarina' },
      ...KEYS.map(([id, name]) => ({ label: name, hint: P.key === id ? '✓' : '', onClick: () => useKey(id, 0) })),
      '-',
      { label: 'Find my ocarina again', icon: 'mic', onClick: startCal },
    ],
    { align: 'right' }
  );
}
function useKey(id, cents) {
  P.key = id;
  P.cents = cents;
  save();
  stopRun();
  if (cal) closeCard();
  newEar();
  paintChips();
}

// ------------------------------------------------------------- the cards --
function openCard(kind, ...kids) {
  card = kind;
  el.card.className = `oc-card ${kind}`;
  el.card.replaceChildren(...kids);
  el.card.hidden = false;
}
function closeCard() {
  if (!card) return;
  card = null;
  cal = null;
  ocarinaEar.finding = null;
  el.card.hidden = true;
  el.card.replaceChildren();
}
function micCard() {
  openCard(
    'nomic',
    h('h3', { text: 'I can’t hear you' }),
    h('p', { text: ocarinaEar.error || 'Plug in a microphone (USB, headset or webcam).' }),
    h('div.oc-actions', null, h('button.btn.glow-primary', { type: 'button', text: 'Try again', onclick: () => listenMic() }), h('button.btn.soft', { type: 'button', text: 'Just look', onclick: closeCard }))
  );
}
function startCal() {
  stopRun();
  cal = { step: 1, heard: 0, quiet: 0, finder: null, last: now() };
  const meter = h('i');
  const ring = h('div.oc-ring');
  const say = h('p');
  openCard(
    'cal',
    h('div.oc-calstep.now', null, h('b', { text: '1' }), h('div', null, h('h3', { text: 'Blow a note' }), h('div.oc-meter', null, meter))),
    h('div.oc-calstep', null, h('b', { text: '2' }), h('div', null, h('h3', { text: 'Now find your ocarina' }), say, ring)),
    h('div.oc-actions', null, h('button.btn.soft', { type: 'button', text: 'Skip', onclick: () => useKey('alto-c', 0) }))
  );
  say.textContent = 'Cover all ten big holes, leave the two tiny ones open, and blow gently.';
  Object.assign(cal, { meter, ring, say, steps: [...el.card.querySelectorAll('.oc-calstep')] });
}
function calFrame(t, level, find = 0) {
  const dt = Math.min(0.1, t - cal.last);
  cal.last = t;
  css(cal.meter, 'width', `${Math.round(Math.min(100, Math.sqrt(level) * 220))}%`);
  if (cal.step === 1) {
    if (level > 0.012) cal.heard += dt;
    else if (cal.heard > 0.3) cal.quiet += dt;
    if (cal.heard > 0.3 && cal.quiet > 0.2) {
      cal.step = 2;
      cal.finder = ocarinaEar.finding = new KeyFinder();
      cal.steps[0].classList.replace('now', 'ok');
      cal.steps[0].querySelector('b').textContent = '✓';
      cal.steps[1].classList.add('now');
    }
  } else if (cal.step === 2) {
    const k = cal.finder.result ? 1 : Math.round((find || 0) * 100) / 100;
    if (cal.k !== k) cal.ring.style.setProperty('--k', String((cal.k = k)));
    if (cal.finder.odd) write(cal.say, 'That doesn’t sound like it yet. All ten big holes covered, and blow gently.');
    if (cal.finder.result) {
      const { id, cents } = cal.finder.result;
      const how = Math.abs(cents) <= 8 ? 'spot on' : `${Math.abs(cents) <= 25 ? 'a hair' : 'a bit'} ${cents < 0 ? 'low' : 'high'}`;
      P.key = id;
      P.cents = cents;
      save();
      ocarinaEar.finding = null;
      newEar();
      paintChips();
      cal = null;
      openCard('found', h('div.oc-tick', { text: '✓' }), h('h3', { text: `${keyOf(id)[1]}, ${how}.` }), h('p', { text: 'That’s fine. I’ll listen for yours.' }), h('div.oc-actions', null, h('button.btn.glow-primary', { type: 'button', text: 'Let’s play', onclick: closeCard })));
    }
  }
}

// ------------------------------------------------------------- touching --
/** A note clicked on the bar, or made by touching the ocarina: hear it once and see its fingers. */
async function peek(n) {
  if (run && run.kind === 'demo') stopRun();
  held = false;
  peeking = { n, until: now() + 1.8 };
  if (!run) paint(null);
  return sayNote(n);
}
async function sayNote(n) {
  if (engine.playing) engine.pause();
  ocarinaEar.deaf(1);
  const ctx = await sound();
  if (ctx) pianoSound.playAt(n + shiftOf(), 92, ctx.currentTime + 0.01, ctx.currentTime + 0.7, 'ocarina');
}
function touched({ note, set }) {
  shownKey = ''; // the stage moved its own fingers: whatever we show next has to be sent again
  if (note !== null && note !== undefined) return peek(note);
  if (run && run.kind === 'demo') stopRun();
  peeking = null;
  const n = Math.round(soundOf(set));
  held = `Sounds about ${noteTell(n)}. Not the usual way`;
  write(el.hint, held);
  sayNote(n);
}

// ------------------------------------------------------------- playing --
let waitingFor = null;
/** The note being waited for (null: none): the ear counts that one the moment it's heard. */
function setNext(n) {
  if (n === waitingFor) return;
  waitingFor = n;
  ocarinaEar.setNext(n);
}
function stopRun() {
  const r = run;
  if (!r) return;
  run = null;
  setNext(null);
  answering++;
  if (r.handles) for (const x of r.handles) x.stop();
  el.count.hidden = true;
  el.score.hidden = true;
  hintStick = '';
  if (built) {
    if (!r.answer) idleBar();
    paintSteps();
    paintTitle();
  }
}
async function sound() {
  try {
    return await pianoSound.songReady();
  } catch (_) {
    return null;
  }
}
/** It plays the song for you, the hands showing each note. answer: playing back what you just played. */
async function demo({ of = song, answer = false } = {}) {
  stopRun();
  held = false;
  shownKey = '';
  closeCard();
  if (!of) return;
  const speed = !answer && step === 'slow' ? P.speed : 1;
  const spb = 60 / (of.bpm * speed);
  const r = (run = { kind: 'demo', answer, notes: of.notes, spb, i: -1, t0: Infinity, handles: [], end: 0, parts: of.parts || null });
  if (!answer) {
    bar.load(of.notes, { timed: true, colour: of.gel });
    paintSteps();
  }
  if (engine.playing) engine.pause();
  ocarinaEar.deaf(0.4);
  bar.live(null);
  const ctx = await sound();
  if (run !== r) return;
  const lead = 0.2;
  r.t0 = now() + lead;
  if (ctx) {
    const at = ctx.currentTime + lead;
    for (const x of of.notes) {
      const h1 = pianoSound.playAt(x.n + shiftOf(), 92, at + x.t * spb, at + (x.t + x.d * 0.92) * spb, 'ocarina');
      if (h1) r.handles.push(h1);
    }
  } else toast({ title: 'The speakers aren’t ready', message: 'Watch the hands: try Listen again in a moment.', kind: 'info' });
  const last = of.notes[of.notes.length - 1];
  r.end = (last.t + last.d) * spb;
}

function begin(id) {
  if (!song) return;
  stopRun();
  closeCard();
  held = false;
  shownKey = '';
  step = id;
  if (engine.playing) engine.pause();
  peeking = null;
  if (id === 'learn') {
    run = { kind: 'learn', waiter: new Waiter(song.notes), from: 0 };
    bar.load(song.notes, { colour: song.gel });
    bar.current(0);
    setNext(run.waiter.want);
  } else startTime(id);
  paintSteps();
}
function startTime(id) {
  const notes = wholeSong(song);
  const speed = id === 'slow' ? P.speed : 1;
  const perf = new Performance(notes, song.bpm * speed);
  const beats = song.bar === 3 ? 3 : 4;
  const r = (run = { kind: 'time', step: id, perf, beats, t0: now() + 0.4 + beats * perf.spb, beat: -beats - 1, ctx: null });
  bar.load(notes, { timed: true, colour: song.gel });
  bar.head(-0.5);
  setNext(notes[0].n);
  el.score.hidden = false;
  paintScore();
  sound().then((ctx) => (r.ctx = ctx));
}
function tickSound(ctx, when, strong) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.value = strong ? 2200 : 1750;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(strong ? 0.09 : 0.055, when + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.028);
  o.connect(g).connect(ctx.destination);
  o.start(when);
  o.stop(when + 0.035);
}
function paintScore() {
  if (!run || run.kind !== 'time') return;
  const p = run.perf;
  el.score.replaceChildren(h('b', { text: p.points.toLocaleString() }), p.streak >= 5 ? h('span', { text: `${p.streak} in a row` }) : null);
}
function spark(text) {
  const s = h('span', { text });
  el.spark.replaceChildren(s);
  setTimeout(() => s.remove(), 900);
}
function shake() {
  el.disc.classList.remove('shake');
  void el.disc.offsetWidth;
  el.disc.classList.add('shake');
}
function pop() {
  el.disc.classList.remove('pop');
  void el.disc.offsetWidth;
  el.disc.classList.add('pop');
}

function finishLearn(r) {
  const w = r.waiter;
  const hard = w.miss.findIndex((m) => m > 0);
  const whole = r.from === 0;
  const clean = whole ? w.clean : w.miss.slice(r.from).filter((m) => !m).length / Math.max(1, w.notes.length - r.from);
  if (whole) {
    const res = (P.res[song.id] = resOf(song.id));
    res.learn = Math.max(res.learn || 0, clean);
    save();
  }
  run = null;
  setNext(null);
  paintList();
  paintSteps();
  air.cheer();
  const again = (from) => {
    begin('learn');
    if (from > 0) {
      run.waiter.restart(from);
      run.from = from;
      for (let i = 0; i < from; i++) bar.set(i, 'hit');
      bar.current(from);
      setNext(run.waiter.want);
    }
  };
  openCard(
    'done',
    h('h3', { text: hard < 0 ? 'Every note, first time!' : 'You got through it' }),
    h('div.oc-big', { text: `${Math.round(clean * 100)}%` }),
    h('p', { text: hard < 0 ? 'Now try it in time.' : 'came first try. The amber dots show the tricky ones.' }),
    h(
      'div.oc-actions',
      null,
      hard >= 0 ? h('button.btn.soft', { type: 'button', text: 'From the first tricky one', onclick: () => again(hard) }) : h('button.btn.soft', { type: 'button', text: 'Again', onclick: () => again(0) }),
      h('button.btn.glow-primary', { type: 'button', text: 'Slowly ›', onclick: () => begin('slow') })
    )
  );
}

const nextSong = () => {
  const all = [...SONGS, ...allMine()];
  const i = all.findIndex((s) => s.id === song.id);
  return all[(i + 1) % all.length].id;
};
function finishTime(r) {
  const x = r.perf.result();
  const stars = starsFor(x.acc);
  const res = (P.res[song.id] = resOf(song.id));
  let best = false;
  if (r.step === 'play') {
    const old = res.play;
    best = !old || x.acc > old.acc || (x.acc === old.acc && x.points > old.points);
    if (best) res.play = { acc: x.acc, points: x.points, streak: x.streak, stars, at: Date.now() };
  } else {
    best = x.acc > (res.slow || 0);
    if (best) res.slow = x.acc;
  }
  save();
  const id = r.step;
  run = null;
  setNext(null);
  el.score.hidden = true;
  paintList();
  paintSteps();
  if (x.acc >= (id === 'play' ? 0.9 : 0.85)) {
    air.cheer();
    hands.burst(song.gel);
  }
  const kind = x.acc >= 0.97 ? 'The Great Fairy wipes away a tear.' : x.acc >= 0.9 ? 'That was music.' : x.acc >= 0.8 ? 'Nearly there. One more.' : x.acc >= 0.5 ? 'The tune’s coming through.' : 'Everyone starts here. Note by note helps.';
  const stat = (v, name) => h('div', null, h('b', { text: v }), h('small', { text: name }));
  openCard(
    'done',
    h('h3', { text: best ? 'New best!' : id === 'play' ? 'Song complete' : 'Nice and slow' }),
    h('div.oc-big', { text: `${Math.round(x.acc * 100)}%` }),
    h('div.oc-starrow', { 'aria-label': `${stars} stars` }, ...[0, 1, 2].map((i) => h(`i${i < stars ? '.on' : ''}`, { text: '★', style: { '--i': String(i) } }))),
    h('div.oc-stats', null, stat(x.points.toLocaleString(), 'points'), stat(String(x.streak), 'best streak'), stat(String(x.spot), 'spot on')),
    h('p', { text: Math.abs(x.drift) > 0.07 ? `${kind} You’re a bit ${x.drift > 0 ? 'late' : 'early'}.` : kind }),
    h('div.oc-actions', null, h('button.btn.soft', { type: 'button', text: 'Again', onclick: () => begin(id) }), h('button.btn.glow-primary', { type: 'button', text: 'Next song', onclick: () => pick(nextSong()) }))
  );
}

/** A Zelda song, from memory: the big moment, and the ocarina answers. */
function wake(s) {
  freeNotes = [];
  freePlayed = { song: s, until: now() + 8 };
  bar.celebrate(s.gel, s.title);
  air.mood(s.mood, s.gel, 8);
  air.cheer();
  hands.burst(s.gel);
  root.style.setProperty('--oc-gel', s.gel);
  el.title.textContent = s.title;
  el.tell.textContent = 'You played it!';
  const me = ++answering;
  setTimeout(() => me === answering && shown() && !song && demo({ of: s, answer: true }), 1300);
  setTimeout(() => {
    if (song || (freePlayed && freePlayed.song !== s)) return;
    freePlayed = null;
    root.style.setProperty('--oc-gel', '#5cc8ff');
    paintTitle();
  }, 8200);
}

// ------------------------------------------------------------- every frame --
let show = { fingers: null, want: null, mode: 'demo', breath: 0, ok: false };
// (a write only when it differs)
const css = (node, key, v) => node.style[key] !== v && (node.style[key] = v);
const write = (node, text) => node.textContent !== text && (node.textContent = text);
const flip = (node, cls, v) => node.classList.contains(cls) !== v && node.classList.toggle(cls, v);
function showHands(s) {
  const k = `${s.fingers}|${s.want}|${s.mode}|${s.breath}|${s.ok}`;
  if (k === shownKey) return;
  shownKey = k;
  show = s;
  hands.show(s);
}
/** line: said instead of the finger hint. */
function paintCue(want, c, prev, line = null) {
  const n = want ?? (c ? c.n : null);
  const b = n === null ? null : BUTTON_AT[n];
  const key = `${n}|${b ? b.id : ''}`;
  if (el.disc.dataset.k !== key) {
    el.disc.dataset.k = key;
    el.disc.className = `oc-disc${b ? ` ${b.id === 'a' ? 'a' : 'button'}` : ''}${n === null ? ' vacant' : ''}`;
    el.disc.replaceChildren(...(n === null ? [h('b', { html: icon('ocarina') })] : b ? [h('b', { text: b.mark }), h('small', { text: noteTell(n) })] : [h('b', { text: noteName(n) }), h('small', { text: noteTell(n) })]));
  }
  flip(el.disc, 'ok', !!c && c.n === want);
  let hint = '';
  if (want !== null) {
    if (c && c.n !== want) hint = tellChange(change(c.n, want));
    else if (hintStick) hint = hintStick;
    else if (!c && prev === want) hint = 'Same note: tongue it, like saying ‘too’';
    else if (!c && prev !== null) hint = tellChange(change(prev, want));
    else if (!c) hint = 'Copy the hands';
  }
  write(el.hint, line ?? (run || song ? hint : ''));
  // breath
  const v = c ? Math.max(-70, Math.min(70, c.cents)) : 0;
  css(el.needle, 'transform', `translateY(${Math.round((-v / 70) * 40)}px)`);
  flip(el.gauge, 'on', !!c);
  const br = c ? breath(c.cents) : 0;
  flip(el.gauge, 'off', br !== 0);
  const word = br < 0 ? 'Blow harder' : br > 0 ? 'Blow softer' : '';
  if (el.blow.textContent !== word) el.blow.textContent = word;
}

/** What moves with time, sound or no sound. */
function frame() {
  raf = requestAnimationFrame(frame);
  const t = now();
  if (engine.playing && run) stopRun(); // a song started
  if (peeking && t > peeking.until) peeking = null;
  if (run && run.kind === 'demo') demoFrame(run, t);
  else if (run && run.kind === 'time') timeFrame(run, t);
  // with no microphone there are no readings: the hands and the disc are painted from here
  if (!ocarinaEar.on && !run) paint(null);
}
/** Every reading of the microphone: the eyes follow `quick`, the judging follows `note`. */
function heard(r) {
  const { t, quick, note, level } = r;
  if (el.micDot) css(el.micDot, 'transform', `scale(${ocarinaEar.on ? (1 + Math.min(0.6, level * 4)).toFixed(1) : 0})`);
  if (cal) {
    calFrame(t, level, r.find);
    return paint(null);
  }
  if (run && run.kind === 'demo') return ocarinaEar.deaf(0.3); // it's playing to you: not you, and a moment after
  // what you see: the note at once; its cents from the settled one, or straight off the tone
  let c = null;
  if (quick !== null) c = { n: quick, cents: note && note.n === quick ? note.cents : (r.tone.midi - shiftOf() - P.cents / 100 - quick) * 100 };
  if (run && run.kind === 'learn') judgeLearn(run, note);
  else if (run && run.kind === 'time') judgeTime(run, t - run.t0, note);
  else if (!run && !song && note && note.onset && !card) {
    bar.add(note.n);
    freeNotes = [...freeNotes, note.n].slice(-24);
    const s = recognise(freeNotes);
    if (s) wake(s);
  }
  // (a note that has just counted isn't shown as a wrong one for the next)
  if (quick !== lastHit) lastHit = null;
  if (quick !== null) {
    peeking = null;
    if (held) shownKey = '';
    held = false;
  }
  const settled = !song && note && note.n === quick;
  bar.live(c && !settled && quick !== lastHit ? quick : null);
  paint(c);
}
/** The hands, the disc and the line under them. c: what's sounding right now ({ n, cents }) or null. */
function paint(c) {
  if (cal) {
    showHands({ fingers: 72, want: 72, mode: 'demo', breath: 0, ok: false });
    paintCue(72, null, null);
    write(el.hint, '');
    return;
  }
  if (run && run.kind === 'demo') return;
  if (held && !c) return write(el.hint, held);
  let want = song ? song.notes[0].n : null;
  let prev = null;
  if (run && run.kind === 'learn') {
    const w = run.waiter;
    want = w.want;
    prev = w.i > 0 ? w.notes[w.i - 1].n : null;
  } else if (run && run.kind === 'time') {
    want = run.due ? run.due.n : run.perf.notes[0].n;
    prev = run.prev ?? null;
  }
  const br = c ? breath(c.cents) : 0;
  if (c) showHands({ fingers: c.n, want, mode: 'live', breath: br, ok: c.n === want });
  else if (peeking) showHands({ fingers: peeking.n, want: peeking.n, mode: 'demo', breath: 0, ok: false });
  else if (run) showHands({ fingers: want, want, mode: 'demo', breath: 0, ok: false });
  else showHands({ fingers: null, want, mode: 'live', breath: 0, ok: false });
  paintCue(!c && peeking ? peeking.n : want, c, prev, !c && peeking ? noteTell(peeking.n) : null);
}
function judgeLearn(r, note) {
  const w = r.waiter;
  if (note && note.onset) hintStick = '';
  const i = w.i;
  const ev = w.push(note);
  if (ev === 'hit') {
    lastHit = note.n;
    bar.set(i, 'hit');
    bar.current(w.i);
    pop();
    hands.burst(song.gel);
    air.nudge();
    if (song.parts) paintTitle(partAt(song.notes[Math.min(w.i, song.notes.length - 1)].t));
  } else if (ev === 'wrong') {
    bar.wrong(note.n);
    bar.mark(w.i);
    shake();
  } else if (ev === 'again') hintStick = 'Same note: tongue it again, like saying ‘too’';
  setNext(w.want);
  if (w.done) finishLearn(r);
}
function judgeTime(r, at, note) {
  const p = r.perf;
  const evs = p.push(at - EAR_LAG, note);
  for (const e of evs) {
    bar.set(e.i, e.kind);
    if (e.kind === 'hit') {
      lastHit = p.notes[e.i].n;
      pop();
      air.nudge();
      if (e.spot) spark('spot on');
    }
  }
  if (evs.length) paintScore();
}
const partAt = (beat) => {
  let name = null;
  for (const p of song.parts) if (p.t <= beat + 0.01) name = p.title;
  return name;
};
function demoFrame(r, t) {
  const at = t - r.t0;
  if (at > r.end + 0.15) {
    const answer = r.answer;
    stopRun();
    if (!answer) shownKey = '';
    return;
  }
  let i = -1;
  while (i + 1 < r.notes.length && r.notes[i + 1].t * r.spb <= at) i++;
  const note = i >= 0 ? r.notes[i] : null;
  const sounding = note && at < (note.t + note.d * 0.92) * r.spb;
  if (!r.answer) {
    bar.head(Math.max(0, at) / r.spb);
    if (i !== r.i) {
      if (i > 0) bar.set(i - 1, 'hit');
      bar.current(i);
    }
    if (r.parts && note) paintTitle(partAt(note.t));
  }
  r.i = i;
  const n = note ? note.n : r.notes[0].n;
  showHands({ fingers: sounding || !note ? n : null, want: n, mode: 'demo', breath: 0, ok: !!sounding });
  paintCue(n, null, null, 'Watch and listen');
}
function timeFrame(r, t) {
  const p = r.perf;
  const at = t - r.t0;
  const beat = Math.floor(at / p.spb);
  // the ticks are set a little ahead, so they land on the beat
  const ahead = Math.floor((at + 0.12) / p.spb);
  if (ahead > r.beat && ahead >= -r.beats) {
    r.beat = ahead;
    if (r.ctx && (P.tick || ahead < 0) && ahead * p.spb <= p.secs) tickSound(r.ctx, r.ctx.currentTime + Math.max(0, ahead * p.spb - at), ((ahead % r.beats) + r.beats) % r.beats === 0);
  }
  if (at < 0 && beat >= -r.beats) {
    const word = String(beat + r.beats + 1);
    if (el.count.textContent !== word || el.count.hidden) {
      el.count.hidden = false;
      el.count.replaceChildren(h('span', { text: word }));
    }
  } else el.count.hidden = true;
  bar.head(Math.max(-0.6, at / p.spb));
  // with no microphone the notes still go by
  if (!ocarinaEar.on) judgeTime(r, at, null);
  let i = p.notes.findIndex((x) => at < x.s + x.len - 0.08);
  if (i < 0) i = p.notes.length - 1;
  const due = p.notes[i];
  bar.current(due.got === null ? i : -1);
  if (song.parts) paintTitle(partAt(due.t));
  r.due = due;
  const next = due.got === null ? due : p.notes[i + 1];
  setNext(next ? next.n : null);
  r.prev = i > 0 ? p.notes[i - 1].n : null;
  if (!ocarinaEar.on) paint(null);
  if (p.done && at > p.secs + 0.4) finishTime(r);
}

// ------------------------------------------------------------- the air --
/** What's in the air around the ocarina: one quiet canvas, 30 times a second. */
function createAir(canvas) {
  const g = canvas.getContext('2d');
  let kind = 'stars';
  let colour = '#5cc8ff';
  let base = ['stars', '#5cc8ff'];
  let until = 0;
  let parts = [];
  let timer = 0;
  let lively = 0;
  let flash = 0;
  let W = 0;
  let H = 0;
  const R = (a, b) => a + Math.random() * (b - a);
  // how many of them, for a middle-sized stage
  const COUNT = { stars: 110, meadow: 60, forest: 40, sun: 40, time: 30, rain: 150, fire: 90, water: 50, shadow: 22, sand: 180, light: 70, moon: 80, wind: 45 };
  const make = () => ({ x: R(0, 1), y: R(0, 1), s: R(0.3, 1), p: R(0, 6.3), v: R(0.5, 1.5) });
  const seed = () => {
    const n = Math.round(COUNT[kind] * Math.min(1.8, Math.max(0.6, (W * H) / 500000)));
    parts = Array.from({ length: n || COUNT[kind] }, make);
  };
  const dot = (x, y, r, fill, a) => {
    g.globalAlpha = a;
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, 6.3);
    g.fill();
  };
  const glow = (x, y, r, fill, a) => {
    dot(x, y, r * 3, fill, a * 0.18);
    dot(x, y, r, fill, a);
  };
  function draw(t, dt) {
    if (canvas.clientWidth !== W || canvas.clientHeight !== H) {
      W = canvas.width = canvas.clientWidth;
      H = canvas.height = canvas.clientHeight;
      seed();
    }
    if (!W || !H) return;
    if (until && t > until) {
      until = 0;
      set(...base);
    }
    g.globalAlpha = 1;
    g.clearRect(0, 0, W, H);
    const boost = 1 + lively * 1.6;
    const move = calm() ? 0 : dt * boost;
    lively = Math.max(0, lively - dt / 3);
    if (kind === 'sun') {
      for (let i = 0; i < 9; i++) {
        const a = 0.25 + i * 0.3 + Math.sin(t * 0.1 + i) * 0.05;
        g.globalAlpha = 0.05 + lively * 0.06;
        g.fillStyle = colour;
        g.beginPath();
        g.moveTo(W * 0.5, -40);
        g.lineTo(W * 0.5 + Math.cos(a) * W * 1.4, -40 + Math.sin(a) * W * 1.4);
        g.lineTo(W * 0.5 + Math.cos(a + 0.11) * W * 1.4, -40 + Math.sin(a + 0.11) * W * 1.4);
        g.fill();
      }
    }
    if (kind === 'moon') {
      glow(W * 0.82, H * 0.3, 30, '#f4f1dc', 0.85 + lively * 0.15);
      dot(W * 0.82 - 12, H * 0.3 - 8, 26, '#0b1020', 0.92);
    }
    if (kind === 'time') {
      g.strokeStyle = colour;
      g.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        const k = (i / 5 + t * 0.04 * (calm() ? 0 : boost)) % 1;
        g.globalAlpha = (1 - k) * (0.3 + lively * 0.3);
        g.beginPath();
        g.ellipse(W / 2, H / 2, k * W * 0.6, k * H * 0.6, 0, 0, 6.3);
        g.stroke();
      }
    }
    for (const q of parts) {
      const x = q.x * W;
      const y = q.y * H;
      const tw = 0.5 + 0.5 * Math.sin(t * q.v * 2 + q.p);
      if (kind === 'stars' || kind === 'moon' || kind === 'time') {
        q.x = (q.x + move * 0.004 * q.s) % 1;
        dot(x, y, q.s * 1.5, '#fff', (0.15 + 0.55 * tw) * q.s + lively * 0.2);
      } else if (kind === 'meadow' || kind === 'light') {
        q.y = (q.y - move * 0.018 * q.v + 1) % 1;
        q.x = (q.x + Math.sin(t * 0.6 + q.p) * move * 0.02 + 1) % 1;
        glow(x, y, q.s * 2.4, kind === 'meadow' ? '#f6e58d' : colour, 0.25 + 0.45 * tw);
      } else if (kind === 'forest' || kind === 'sun') {
        q.x = (q.x + Math.sin(t * q.v * 0.7 + q.p) * move * 0.03 + 1) % 1;
        q.y = (q.y + Math.cos(t * q.v * 0.5 + q.p) * move * 0.025 + 1) % 1;
        glow(x, y, q.s * 2.2, kind === 'forest' ? '#c9ff7a' : colour, tw * tw * 0.85);
      } else if (kind === 'rain') {
        q.y = (q.y + move * 0.9 * q.v) % 1;
        g.globalAlpha = 0.2 + q.s * 0.3;
        g.strokeStyle = '#a9c8ee';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - 3, y + 14 * q.s + 6);
        g.stroke();
      } else if (kind === 'fire') {
        q.y -= move * 0.11 * q.v;
        q.x += Math.sin(t * 2 + q.p) * move * 0.015;
        if (q.y < 0) Object.assign(q, make(), { y: 1 });
        glow(x, y, q.s * 2, tw > 0.5 ? '#ffb347' : '#ff5a36', q.y * 0.9);
      } else if (kind === 'water') {
        q.y -= move * 0.05 * q.v;
        if (q.y < 0) Object.assign(q, make(), { y: 1 });
        g.globalAlpha = 0.18 + 0.3 * tw;
        g.strokeStyle = '#9fe8ff';
        g.lineWidth = 1.2;
        g.beginPath();
        g.arc(x + Math.sin(t + q.p) * 6, y, 2 + q.s * 7, 0, 6.3);
        g.stroke();
      } else if (kind === 'shadow') {
        q.x = (q.x + move * 0.012 * q.v) % 1.2;
        const rr = 50 + q.s * 90;
        const mist = g.createRadialGradient(x - rr, y, 0, x - rr, y, rr);
        mist.addColorStop(0, colour);
        mist.addColorStop(1, 'transparent');
        g.globalAlpha = 0.07 + 0.06 * tw + lively * 0.06;
        g.fillStyle = mist;
        g.fillRect(x - rr * 2, y - rr, rr * 2, rr * 2);
      } else if (kind === 'sand') {
        q.x = (q.x + move * 0.22 * q.v) % 1;
        q.y = (q.y + Math.sin(t * 2 + q.p) * move * 0.02 + 1) % 1;
        dot(x, y, q.s * 1.5, '#e9c184', 0.2 + 0.4 * q.s);
      } else if (kind === 'wind') {
        q.x = (q.x + move * 0.35 * q.v) % 1;
        g.globalAlpha = 0.08 + 0.2 * tw;
        g.strokeStyle = '#d6f4ff';
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + 30, y - 6 * q.s, x + 50 + q.s * 60, y);
        g.stroke();
      }
    }
    if (kind === 'water') {
      g.strokeStyle = '#bff2ff';
      g.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        g.globalAlpha = 0.07;
        g.beginPath();
        for (let x = 0; x <= W; x += 24) g.lineTo(x, H * (0.08 + i * 0.07) + Math.sin(x / 60 + t * (calm() ? 0 : 1) + i * 2) * 9);
        g.stroke();
      }
    }
    // lightning, rarely and softly
    if (kind === 'rain' && !calm()) {
      if (Math.random() < dt / (lively ? 2 : 11)) flash = 1;
      if (flash > 0) {
        g.globalAlpha = flash * 0.13;
        g.fillStyle = '#dbe8ff';
        g.fillRect(0, 0, W, H);
        flash = Math.max(0, flash - dt * 3);
      }
    }
    g.globalAlpha = 1;
  }
  function set(k, c) {
    kind = COUNT[k] ? k : 'stars';
    colour = c;
    canvas.dataset.mood = kind;
    if (W) seed();
  }
  return {
    /** secs: only for a while, then back to what it was. */
    mood(k, c, secs = 0) {
      if (secs) until = now() + secs;
      else {
        base = [k, c];
        until = 0;
      }
      set(k, c);
    },
    cheer: () => (lively = calm() ? 0.3 : 1.4),
    nudge: () => (lively = Math.min(0.5, lively + 0.2)),
    start() {
      if (!timer) timer = setInterval(() => !document.hidden && draw(now(), 1 / 30), 33);
    },
    stop() {
      clearInterval(timer);
      timer = 0;
    },
  };
}

// ------------------------------------------------------------- in and out --
let asking = false;
async function listenMic() {
  if (asking) return;
  asking = true;
  const ok = await ocarinaEar.start();
  asking = false;
  if (!shown()) return ocarinaEar.stop();
  if (!ok) return micCard();
  if (card === 'nomic') closeCard();
  if (!P.key && !card) startCal();
}
let open = false;
function enter() {
  if (open) return;
  open = true;
  if (!built) {
    build();
    newEar();
    const last = P.last === 'free' ? null : P.last.startsWith('my:') || songById(P.last) ? P.last : 'lullaby';
    pick(last);
  }
  shownKey = '';
  hands.start();
  bar.start();
  air.start();
  if (!raf) raf = requestAnimationFrame(frame);
  listenMic();
}
function leave() {
  if (!open) return;
  open = false;
  stopRun();
  if (cal) closeCard();
  closePicker();
  answering++;
  cancelAnimationFrame(raf);
  raf = 0;
  hands.stop();
  bar.stop();
  air.stop();
  ocarinaEar.stop();
}

if (root) {
  ocarinaEar.onReading = heard;
  on('page', () => (shown() ? enter() : leave()));
  mic.addEventListener('lost', () => open && micCard());
  mic.addEventListener('back', () => open && card === 'nomic' && closeCard());
  mic.addEventListener('change', () => open && mic.on && card === 'nomic' && closeCard());
  let away = 0;
  document.addEventListener('visibilitychange', () => {
    clearTimeout(away);
    if (!open) return;
    if (document.hidden)
      away = setTimeout(() => {
        stopRun();
        ocarinaEar.stop();
      }, 3000);
    else listenMic();
  });
  // caught first, so Space doesn't also start the app's player
  document.addEventListener(
    'keydown',
    (e) => {
      if (!open || !shown() || e.ctrlKey || e.metaKey || e.altKey || topModal() || isTyping() || document.querySelector('.menu[role="menu"]')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat || !song) return;
        if (run) stopRun();
        else begin(step);
      } else if (e.key === 'Escape') {
        if (!el.picker.hidden) closePicker();
        else if (run) stopRun();
        else if (card === 'done' || card === 'found') closeCard();
        else return;
        e.preventDefault();
      } else if (/^Arrow/.test(e.key) && el.list.contains(document.activeElement)) {
        e.preventDefault();
        const ids = [...el.list.querySelectorAll('.oc-row')].map((b) => b.dataset.id);
        const i = ids.indexOf(song ? song.id : '');
        const by = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1;
        el.list.focus({ preventScroll: true });
        pick(ids[Math.max(0, Math.min(ids.length - 1, i + by))]);
      }
    },
    true
  );
  if (shown()) enter();
}

/** For the checks: what's going on. */
export const ocarinaPeek = () => ({ song: song && song.id, step, run: run && run.kind, at: run && run.kind === 'time' ? now() - run.t0 : null, want: run && run.kind === 'learn' ? run.waiter.want : null, peeking: peeking && peeking.n, hands: show, bar: bar && bar.peek(), card, key: P.key, air: el.air && el.air.dataset.mood });
