/**
 * The edit screen: check and fix a chart Stagehand made from your playing
 * (a riff, or your own part for a song).
 *
 * Top: the name, the tempo, undo and redo, Done. Left: the real highway, then
 * the timeline (overview, ruler, chord names, your take, the strings). Right:
 * the picked note (where else it can be played, how it's played, how long),
 * or, with nothing picked, what's worth checking. Bottom: play, loop, click,
 * speed, and how loud each part is.
 *
 * Every change is kept by itself a moment later; undo goes all the way back.
 * The rules are elsewhere and pure: editmodel.js (each correction), editgrid.js
 * (snap, tempo). editview.js draws, editsound.js plays.
 */
import { api } from './api.js';
import { emit } from './store.js';
import { h, icon, toast, showMenu, modal, closeMenu } from './ui.js';
import { buildTab, setNeckHabit, openStrings, tuningName } from './tabfit.js';
import { loadWays } from './ways.js';
import { edit, flatten, handOf, copyOf, placesFor, midisOf } from './editmodel.js';
import { SNAPS, perBeat, snapTime, stepAt, tighten, steadyBeats, findBeat } from './editgrid.js';
import { STRING, GUT, RULER, CHORDS, WAVE, TOP, wavePeaks, drawTimeline, drawOverview, drawNeck, neckFrom, neckSpot } from './editview.js';
import { editSound } from './editsound.js';
import { TRANSCRIBE_VERSION } from './transcribe.js';
import * as stage from './stage.js';
import { loadLooks, themeById } from './hwlooks.js';

const RIFFS = '__riffs__';
const NOTE = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const KEEP_AFTER = 1200; // ms after your last change before it's kept
const SETUP = 'stagehand.editor';

const fmtT = (s) => `${Math.floor(Math.max(0, s) / 60)}:${(Math.max(0, s) % 60).toFixed(1).padStart(4, '0')}`;
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
const recall = () => {
  try {
    return JSON.parse(localStorage.getItem(SETUP)) || {};
  } catch (_) {
    return {};
  }
};

/** Opens the edit screen for one of your parts or riffs. Resolves when it closes ({ saved }). */
export async function openEditor({ songId, partId, onSaved } = {}) {
  // from Jam's full screen: that steps aside first, with its keys
  const { jamOpen, closeJam } = await import('./jam.js');
  if (jamOpen()) closeJam();
  const part = await api.parts.get(songId, partId);
  await loadWays(() => api.ways.get());
  if (!part || !part.events) return toast({ title: 'Nothing to edit yet', message: 'This part hasn’t been charted.', kind: 'info' });
  const riff = songId === RIFFS;
  const kind = part.kind === 'bass' ? 'bass' : 'guitar';
  const lanes = kind === 'bass' ? 4 : 6;
  const o = { kind, tuning: part.take.physical || [], maxFret: 24, hand: part.hand ?? null }; // hand: the fret you played at (null: Stagehand picks)
  const openMidi = openStrings(o.kind, o.tuning, 0);
  // a string by its open note, the way players say it ("A string", "Low E")
  const names = openMidi.map((m, s) => {
    const nm = NOTE[m % 12];
    return openMidi.filter((q) => q % 12 === m % 12).length > 1 ? `${s === 0 ? 'Low' : 'High'} ${nm}` : `${nm} string`;
  });
  const noteName = (m) => `${NOTE[m % 12]}${Math.floor(m / 12) - 1}`;
  const ownBeats = riff && !(part.riff && part.riff.groove); // a riff played free: its beat is yours to set

  // ---- the stretch of song on screen
  const live = part.events.filter((e) => e.keep !== false);
  const t0 = riff ? 0 : Math.max(0, Math.min(...live.map((e) => e.t), Infinity) - 1.5);
  const A = Number.isFinite(t0) ? t0 : 0;
  const t1 = riff ? part.take.backing.length || part.riff.seconds : Math.max(...live.map((e) => e.t + (e.dur || 0)), A + 4) + 1.5;
  const span = Math.max(1, t1 - A);

  // ---- what's being edited, and what can be undone
  let doc = { events: JSON.parse(JSON.stringify(part.events)), beats: (part.tab && part.tab.beats) || part.beats || [], bpm: part.bpm || (part.riff && part.riff.groove ? part.riff.groove.bpm : null), hand: o.hand };
  const opened = doc;
  let undo = [];
  let redo = [];
  let dirty = false;
  const mem = recall();
  let sel = null; // { ev, s }: the note you picked last
  let many = []; // several picked notes
  let loop = null; // [a, b] song seconds
  let looping = true;
  let pxs = 140; // pixels per second (zoom)
  let left = A;
  let snap = SNAPS.some((s) => s.id === mem.snap) ? mem.snap : '16';
  let snapOn = mem.snapOn !== false;
  let clip = [];
  let clipLong = 0;
  let level = 0.2;
  let hands = true; // the view follows the music, until you look elsewhere
  let tab = null;
  let flat = [];
  let chordMarks = [];
  let wave = null;
  let drag = null;
  let hover = null;
  const hear = { take: true, chart: false, back: true, click: false, vt: 0.9, vc: 0.8, vb: 0.6, vk: 0.8, speed: 1, tap: mem.tap !== false, ...(mem.hear || {}) };
  const per = () => (snapOn && doc.beats.length > 1 ? perBeat(snap) : 0);
  const near = (t) => snapTime(t, doc.beats, per());
  const remember = () => {
    try {
      localStorage.setItem(SETUP, JSON.stringify({ snap, snapOn, tap: hear.tap, noHighway: root.classList.contains('ced-nohw'), hear: { take: hear.take, chart: hear.chart, back: hear.back, vt: hear.vt, vc: hear.vc, vb: hear.vb } }));
    } catch (_) {}
  };

  // ================================================================ the screen
  const btn = (cls, ic, label, tip, fn, key) => {
    const b = h(`button.ced-b${cls}`, { type: 'button', title: key ? `${tip || label} (${key})` : tip || label, 'aria-label': tip || label, html: `${ic ? icon(ic) : ''}${label && !cls.includes('.ico') ? `<span>${label}</span>` : ''}` });
    b.onclick = fn;
    return b;
  };
  const sep = () => h('i.ced-sep');
  const root = h('div.ced', { role: 'dialog', 'aria-label': 'Edit chart', tabindex: '-1' });

  // ---- top bar
  const status = h('div.ced-status', { role: 'status', text: 'Getting your take ready…' });
  const nameEl = h('button.ced-name', { type: 'button', title: 'Rename', text: part.name });
  nameEl.onclick = () => {
    const input = h('input.input.ced-rename', { value: part.name, maxlength: '80', 'aria-label': 'Name' });
    let done = false;
    const end = async (keep) => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      input.replaceWith(nameEl);
      root.focus();
      if (!keep || !v || v === part.name) return;
      part.name = v;
      nameEl.textContent = v;
      await api.parts.rename(songId, partId, v).catch((e) => toast({ title: 'Couldn’t rename', message: e.message, kind: 'err' }));
      emit('parts');
    };
    input.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') end(true);
      if (e.key === 'Escape') end(false);
    };
    input.onblur = () => end(true);
    nameEl.replaceWith(input);
    input.focus();
    input.select();
  };
  const kept = h('span.ced-kept', null, h('i'), h('span'));
  const tempoBtn = btn('.ced-tempo', 'metronome', 'Tempo', 'The beat', () => tempoCard());
  const undoBtn = btn('.ico', 'undo', '', 'Undo', () => back(), 'Ctrl+Z');
  const redoBtn = btn('.ico', 'redo', '', 'Redo', () => forth(), 'Ctrl+Y');
  const closeBtn = h('button.ced-b.ico', { type: 'button', html: icon('chevronLeft'), title: 'Back (Esc)', 'aria-label': 'Close' });
  const doneBtn = h('button.btn.primary.ced-done', { type: 'button', html: `${icon('check')}<span>Done</span>`, title: 'Everything is kept' });
  const moreBtn = btn('.ico', 'more', '', 'More', () => {
    const r = moreBtn.getBoundingClientRect();
    showMenu(r.right, r.bottom + 6, [
      { label: 'Listen again', icon: 'ear', hint: 'Work the notes out afresh', onClick: () => listenAgain() },
      { label: 'Back to how it was when you opened it', icon: 'restore', disabled: doc === opened, onClick: () => commit(opened) },
      '-',
      { label: 'Export for Rocksmith', icon: 'external', onClick: exportIt },
      { label: hear.tap ? 'Don’t sound a note when I pick it' : 'Sound a note when I pick it', icon: 'volume', onClick: () => ((hear.tap = !hear.tap), remember()) },
      { label: 'Keys and mouse', icon: 'keyboard', hint: '?', onClick: keysCard },
    ], { align: 'right' });
  });
  const exportIt = async () => {
    await save();
    (await import('./rsexport.js')).exportForRocksmith(songId, partId);
  };
  const top = h('div.ced-top', null, closeBtn, nameEl, h('span.ced-what', { text: `${riff ? 'Riff' : 'Your part'} · ${kind === 'bass' ? 'Bass' : 'Guitar'} · ${tuningName(o.tuning, kind)}` }), tempoBtn, h('span.grow'), status, kept, undoBtn, redoBtn, sep(), moreBtn, doneBtn);

  // ---- tools over the timeline
  const menuAt = (b, items) => {
    const r = b.getBoundingClientRect();
    showMenu(r.left, r.bottom + 6, items);
  };
  const snapBtn = h('button.ced-b.ced-magnet', { type: 'button', html: icon('magnet'), title: 'Snap to the grid (S)', 'aria-label': 'Snap to the grid' });
  snapBtn.onclick = () => ((snapOn = !snapOn), remember(), paint());
  const gridBtn = h('button.ced-b.ced-drop', { type: 'button', title: 'What notes snap to' });
  gridBtn.onclick = () => menuAt(gridBtn, SNAPS.filter((s) => s.per).map((s) => ({ label: s.label, hint: s.say, icon: s.id === snap ? 'check' : '', onClick: () => ((snap = s.id), (snapOn = true), remember(), paint()) })));
  const tightBtn = btn('', 'target', 'Tighten', 'Pull the timing onto the grid: the picked notes, or all of them', () =>
    menuAt(tightBtn, [
      { label: picked().length > 1 ? `The ${new Set(picked().map((p) => p.ev)).size} picked` : 'Every note', heading: true },
      { label: 'A little', hint: 'half way, still human', onClick: () => tightenUp(0.5) },
      { label: 'Right on the beat', hint: 'like a drum machine', onClick: () => tightenUp(1) },
    ]));
  const neckBtn = h('button.ced-b.ced-drop', { type: 'button', title: 'Where on the neck you played it: moves the picked notes, or all of them' });
  neckBtn.onclick = () =>
    menuAt(neckBtn, [
      { label: picked().length > 1 ? `Move the ${new Set(picked().map((p) => p.ev)).size} picked to` : 'Move every note to', heading: true },
      ...[[null, 'Where it sounds like', 'Stagehand picks'], [0, 'Open position', 'open strings, low frets'], [3, 'Around fret 3'], [5, 'Around fret 5'], [7, 'Around fret 7'], [9, 'Around fret 9'], [12, 'Around fret 12']].map(([v, label, hint]) => ({ label, hint, icon: String(doc.hand) === String(v) ? 'check' : '', onClick: () => moveHand(v) })),
    ]);
  const levelIn = h('input.ced-range', { type: 'range', min: '0', max: '100', value: '50', 'aria-label': 'How much Stagehand charts of what it heard', title: 'Left: only the clear notes. Right: every whisper. Notes you changed stay as they are.' });
  const levelBox = h('label.ced-level', { title: levelIn.title }, h('span', { text: 'Fewer' }), levelIn, h('span', { text: 'More notes' }));
  const countEl = h('span.ced-count');
  const zoomIn = btn('.ico', 'zoomIn', '', 'Zoom in', () => zoom(1.4), '+');
  const zoomOut = btn('.ico', 'zoomOut', '', 'Zoom out', () => zoom(1 / 1.4), '−');
  const fitBtn = btn('.ico', 'fit', '', 'See all of it', () => fitAll(), '0');
  const hwBtn = btn('.ico', 'highway', '', 'Show or hide the highway', () => {
    root.classList.toggle('ced-nohw');
    watchBig(false);
    remember();
    layout();
  });
  const tools = h('div.ced-tools', { role: 'toolbar', 'aria-label': 'Timeline' }, h('span.ced-pair', null, snapBtn, gridBtn), tightBtn, neckBtn, sep(), levelBox, countEl, h('span.grow'), hwBtn, sep(), zoomOut, zoomIn, fitBtn);

  // ---- the timeline
  const over = h('canvas.ced-over', { title: 'The whole take: drag to look around', 'aria-hidden': 'true' });
  const canvas = h('canvas.ced-canvas');
  const head = h('div.ced-playhead', { 'aria-hidden': 'true' });
  const overHead = h('i.ced-overhead', { 'aria-hidden': 'true' });
  const spacer = h('div.ced-spacer', null, h('div.ced-view', null, canvas, head)); // as wide as the take; the picture stays put in it
  const scroller = h('div.ced-scroll', null, spacer);
  // the highway in a small wide box of its own, in the style you've picked; press it to watch it big
  const hwWrap = h('button.ced-hw', { type: 'button', title: 'Watch it big (W)', 'aria-label': 'Watch it big', onclick: () => watchBig() });
  const hwName = h('span', { text: `Your highway · ${themeById(loadLooks().theme).name}` });
  const bigBtn = btn('.ico', 'fit', '', 'Watch it big', () => watchBig(), 'W');
  const hwBox = h('div.ced-hwbox', null, hwWrap, h('div.ced-hwbar', null, hwName, h('span.grow'), bigBtn));
  function watchBig(on = !root.classList.contains('ced-watch')) {
    root.classList.toggle('ced-watch', on);
    bigBtn.title = hwWrap.title = on ? 'Back to the small box (W)' : 'Watch it big (W)';
    bigBtn.setAttribute('aria-pressed', String(on));
    root.focus();
    placePreview();
  }

  // ---- the panel at the right
  const panel = h('div.ced-panel');
  const checksBox = h('div.ced-checkbox');
  const side = h('aside.ced-side', { 'aria-label': 'The picked note' }, hwBox, panel, checksBox);

  // ---- the bottom: play, loop, click, speed, levels
  const playBtn = h('button.round-play.ced-play', { type: 'button', html: icon('play'), title: 'Play or pause (Space)', 'aria-label': 'Play' });
  const startBtn = btn('.ico', 'prev', '', 'Back to the start', () => goTime(loop && looping ? loop[0] : A), 'Home');
  const timeEl = h('span.ced-time');
  const loopBtn = btn('.ced-loop', 'repeat', 'Loop', 'Drag across the top of the timeline to loop a stretch, or pick notes and press L', () => loopIt(), 'L');
  const clickBtn = btn('.ced-click', 'metronome', 'Click', 'A click on every beat', () => {
    if (doc.beats.length < 2) return tempoCard();
    hear.click = !hear.click;
    sound.mix();
    paint();
  }, 'M');
  const speeds = h('div.ced-seg', { role: 'group', 'aria-label': 'Speed' });
  for (const v of [0.5, 0.75, 1]) {
    const b = h('button', { type: 'button', text: `${v * 100}%`, 'data-v': String(v) });
    b.onclick = () => {
      hear.speed = v;
      sound.speed = v;
      paint();
    };
    speeds.append(b);
  }
  const stem = String(part.source || '').startsWith('stem');
  const strip = (key, vol, ic, label, tip) => {
    const b = h('button.ced-ch', { type: 'button', title: tip, html: `${icon(ic)}<span>${label}</span>` });
    b.onclick = () => {
      hear[key] = !hear[key];
      remember();
      sound.mix();
      paint();
    };
    const r = h('input.ced-range', { type: 'range', min: '0', max: '1', step: '0.02', value: String(hear[vol]), 'aria-label': `${label} volume` });
    r.oninput = () => {
      hear[vol] = Number(r.value);
      r.style.setProperty('--v', r.value);
      if (hear[vol] > 0 && !hear[key]) (hear[key] = true), paint();
      sound.mix(140);
      remember();
    };
    r.style.setProperty('--v', r.value);
    const el = h('div.ced-strip', null, b, r);
    el.paint = () => b.setAttribute('aria-pressed', String(!!hear[key]));
    return el;
  };
  const strips = [
    strip('take', 'vt', 'wave', stem ? 'Stem' : 'My take', stem ? 'The separated stem it was charted from' : 'Your recording, through your tone'),
    strip('chart', 'vc', 'guitar', 'Chart', 'What’s written, played on real strings through your tone'),
    strip('back', 'vb', 'drum', riff ? 'Groove' : 'Song', riff ? 'What you jammed over' : 'The song, underneath'),
  ];
  const dock = h('div.ced-dock', null, startBtn, playBtn, timeEl, sep(), loopBtn, clickBtn, speeds, h('span.grow'), ...strips);

  root.append(top, h('div.ced-main', null, h('div.ced-left', null, h('div.ced-tl', null, tools, h('div.ced-overbox', null, over, overHead), scroller)), side), dock);
  root.classList.toggle('ced-nohw', !!mem.noHighway);
  // inside the app, so your appearance (Settings › Look and screen) styles it like everything else
  (document.getElementById('app') || document.body).append(root);
  document.documentElement.classList.add('ced-open');
  // the appearance's main button colour marks loops, notes to check and the playhead
  const btnColor = getComputedStyle(doneBtn).backgroundColor;
  if (btnColor && !/, 0\)|transparent/.test(btnColor)) root.style.setProperty('--ced-acc', btnColor);
  root.focus();

  // the canvases want plain colours: read once from your appearance
  const probe = document.createElement('canvas').getContext('2d');
  const hex = (v, fallback) => {
    probe.fillStyle = fallback;
    probe.fillStyle = v || fallback;
    return /^#/.test(probe.fillStyle) ? probe.fillStyle : fallback;
  };
  const look = getComputedStyle(root);
  const cssv = (n, f) => hex(look.getPropertyValue(n).trim(), f);
  const accRgb = /^rgb\((\d+), (\d+), (\d+)\)/.exec(btnColor || '');
  const colors = {
    ink: cssv('--ink', '#eceef6'),
    dim: cssv('--ink-3', '#97a3aa'),
    rule: cssv('--rule', '#3b4248'),
    deck: cssv('--deck', '#1a1d20'),
    danger: cssv('--danger', '#ff4b55'),
    acc: accRgb ? `#${accRgb.slice(1).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}` : cssv('--tungsten', '#ffb547'),
    font: look.getPropertyValue('--font').trim() || 'Archivo, sans-serif',
  };

  // ================================================================ sound
  const sound = editSound({
    part, songId, partId, riff, from: A, span, hear,
    beats: () => doc.beats,
    onState: (on) => {
      playBtn.innerHTML = icon(on ? 'pause' : 'play');
      playBtn.setAttribute('aria-label', on ? 'Pause' : 'Play');
      if (on) hands = true;
    },
    onTake: (L, rate) => {
      wave = wavePeaks(L, rate);
      draw();
    },
    onProblem: (m) => (trouble = m),
  });
  let trouble = '';
  sound.prime(doc.events);
  playBtn.onclick = () => (sound.playing ? sound.pause() : sound.play());
  const goTime = (t) => {
    sound.time = t;
    hands = true;
    look2(t);
    draw();
  };

  // ================================================================ drawing
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const c = canvas.getContext('2d');
  const oc = over.getContext('2d');
  let W = 800;
  let H = 300;
  let OW = 800;
  const OH = 34;
  let lane = 36;
  const wide = () => (W - GUT) / pxs;
  const xOf = (t) => GUT + (t - left) * pxs;
  const tOf = (x) => left + (x - GUT) / pxs;
  const laneY = (s) => TOP + (lanes - 1 - s) * lane + lane / 2;
  const sOfY = (y) => lanes - 1 - Math.floor((y - TOP) / lane);
  function size(cv, ctx, w, hh) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(hh * dpr);
    cv.style.width = `${w}px`;
    cv.style.height = `${hh}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function layout() {
    OW = Math.max(200, scroller.clientWidth);
    size(over, oc, OW, OH);
    W = Math.max(300, scroller.clientWidth);
    H = Math.max(TOP + lanes * 26 + 8, scroller.clientHeight);
    // the strings share the height there is: bigger notes, easier to grab
    lane = Math.min(104, Math.floor((H - TOP - 8) / lanes));
    size(canvas, c, W, H);
    pxs = Math.max(pxs, (W - GUT) / (span + 0.5));
    stretch();
    draw();
    placePreview();
  }
  /** The scrollbar matches the zoom. */
  function stretch() {
    spacer.style.width = `${GUT + (span + 0.5) * pxs}px`;
    left = clampN(left, A, Math.max(A, A + span + 0.5 - wide()));
    scroller.scrollLeft = (left - A) * pxs;
  }
  scroller.addEventListener('scroll', () => {
    const t = A + scroller.scrollLeft / pxs;
    if (Math.abs(t - left) * pxs < 1.5) return;
    left = t;
    draw();
  });
  /** Brings a moment into view. */
  function look2(t, where = 0.35) {
    if (t > left + wide() * 0.06 && t < left + wide() * 0.9) return;
    left = t - wide() * where;
    stretch();
  }
  function zoom(by, at = null) {
    const x = at ?? GUT + (W - GUT) / 2;
    const t = tOf(x);
    pxs = clampN(pxs * by, (W - GUT) / (span + 0.5), 900);
    left = t - (x - GUT) / pxs;
    hands = false;
    stretch();
    draw();
  }
  function fitAll() {
    const [a, b] = many.length ? [Math.min(...many.map((p) => doc.events[p.ev].t)) - 0.3, Math.max(...many.map((p) => doc.events[p.ev].t + (doc.events[p.ev].dur || 0))) + 0.3] : loop || [A, A + span + 0.5];
    pxs = clampN((W - GUT) / (b - a), (W - GUT) / (span + 0.5), 900);
    left = a;
    stretch();
    draw();
  }
  const V = () => ({ A, span, pxs, left, wide: wide(), lanes, lane, colors, names, beats: doc.beats, per: Math.max(1, perBeat(snap)), flat, picked: isPicked, loop: loop && (looping ? loop : null), wave, chords: chordMarks, land: drag && drag.mode === 'move' && drag.moved ? landing(drag) : null, drag, hover });
  let due = 0;
  function draw() {
    if (due) return;
    due = requestAnimationFrame(() => {
      due = 0;
      if (!root.isConnected) return;
      const v = V();
      drawTimeline(c, W, H, v);
      drawOverview(oc, OW, OH, v);
      headAt();
    });
  }
  const headAt = () => {
    const x = xOf(sound.time);
    head.style.transform = `translateX(${x}px)`;
    head.hidden = x < GUT - 1 || x > W;
    overHead.style.transform = `translateX(${((sound.time - A) / span) * OW}px)`;
  };

  // ---- everything that follows from the notes
  let previewOn = false;
  function refresh() {
    o.hand = doc.hand;
    flat = flatten(doc.events, o);
    tab = buildTab({ ...part, hand: doc.hand, beats: doc.beats, events: doc.events, physical: part.take.physical, drop: part.take.drop, length: part.take.backing.length });
    tab.mine = true;
    chordMarks = tab.chordEvents.map((q) => ({ t: q.t, name: (tab.chords[q.chord] || {}).name || '' })).filter((q) => q.name);
    if (previewOn) stage.previewTab(tab);
    const there = (p) => flat.some((n) => !n.maybe && n.ev === p.ev && n.s === p.s);
    many = many.filter(there);
    if (sel && !there(sel)) sel = many[many.length - 1] || null;
    paint();
    draw();
  }
  function paint() {
    undoBtn.disabled = !undo.length;
    redoBtn.disabled = !redo.length;
    kept.classList.toggle('busy', dirty);
    kept.lastChild.textContent = dirty ? 'Keeping…' : 'Kept';
    snapBtn.setAttribute('aria-pressed', String(snapOn && doc.beats.length > 1));
    snapBtn.disabled = gridBtn.disabled = doc.beats.length < 2;
    tightBtn.disabled = doc.beats.length < 2;
    gridBtn.innerHTML = `<span>${(SNAPS.find((s) => s.id === snap) || {}).label}</span>${icon('chevron')}`;
    neckBtn.innerHTML = `${icon('hand')}<span>${doc.hand == null ? 'Neck' : doc.hand === 0 ? 'Open position' : `Fret ${doc.hand}`}</span>${icon('chevron')}`;
    const free = doc.beats.length < 2;
    tempoBtn.querySelector('span').textContent = free ? 'Find the beat' : doc.bpm ? `${doc.bpm} BPM` : 'Song’s beat';
    tempoBtn.classList.toggle('ced-hot', free && ownBeats);
    loopBtn.setAttribute('aria-pressed', String(!!loop && looping));
    clickBtn.setAttribute('aria-pressed', String(hear.click && !free));
    speeds.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === hear.speed)));
    for (const s of strips) s.paint();
    const n = flat.filter((q) => !q.maybe).length;
    countEl.textContent = `${n} note${n === 1 ? '' : 's'}`;
    const heard = doc.events.some((e) => e.c !== undefined);
    levelBox.hidden = !heard;
    levelIn.value = String(Math.round(levelToSlide(level)));
    levelIn.style.setProperty('--v', String(Number(levelIn.value) / 100));
    panelFor();
    paintChecks();
  }

  // ================================================================ changes
  function picked() {
    return many.length ? many : sel ? [sel] : [];
  }
  function isPicked(n) {
    return !n.maybe && picked().some((p) => p.ev === n.ev && p.s === n.s);
  }
  const evsOf = (list) => [...new Set(list.map((p) => p.ev))];
  function choose(list) {
    many = list.length > 1 ? list : [];
    sel = list.length ? list[list.length - 1] : null;
    paint();
    draw();
  }
  let keepT = 0;
  /** A new state of things (undoable). join: folds into the last one (a slider being dragged). */
  let joined = null;
  function commit(next, { join = null } = {}) {
    if (next === doc) return;
    if (!join || join !== joined) {
      undo.push(doc);
      if (undo.length > 300) undo.shift();
    }
    joined = join;
    redo = [];
    settle(next);
  }
  function settle(next) {
    doc = next;
    dirty = true;
    clearTimeout(keepT);
    keepT = setTimeout(() => save().catch(() => {}), KEEP_AFTER);
    refresh();
    sound.chart(doc.events);
  }
  function back() {
    if (!undo.length) return;
    redo.push(doc);
    joined = null;
    settle(undo.pop());
  }
  function forth() {
    if (!redo.length) return;
    undo.push(doc);
    joined = null;
    settle(redo.pop());
  }
  /** Several corrections as one (one undo); refused whole if any can't be done. */
  function apply(ops, { say = true, tap = true, join = null } = {}) {
    let events = doc.events;
    let now = null;
    for (const op of [].concat(ops)) {
      const r = edit(events, op, o);
      if (r.error) {
        if (say) toast({ title: r.error, kind: 'info', timeout: 1800 });
        return false;
      }
      events = r.events;
      if (r.picked) now = (now || []).concat(r.picked);
    }
    if (now) {
      many = now.length > 1 ? now : [];
      sel = now[now.length - 1] || null;
    }
    commit({ ...doc, events }, { join });
    if (tap) ring();
    return true;
  }
  /** Sounds the picked pick. */
  function ring() {
    if (!hear.tap || sound.playing || !sel) return;
    const e = doc.events[sel.ev];
    if (!e) return;
    const k = e.tech || {};
    const of = many.length ? [flat.find((n) => n.ev === sel.ev && n.s === sel.s)].filter(Boolean).map((n) => n.midi) : midisOf(e);
    sound.tap(of.map((midi) => ({ midi, dur: e.dur, ...(k.mute ? { mute: true } : {}), ...(k.bend ? { bend: k.bend } : {}), ...(k.slide ? { slideTo: midi + k.slide } : {}) })));
  }
  const onPicked = (make, opt) => picked().length && apply(evsOf(picked()).map(make), opt);
  const setTech = (set) => onPicked((ev) => ({ kind: 'tech', ev, set }));
  const isRight = () => {
    if (!onPicked((ev) => ({ kind: 'checked', ev }), { tap: false })) return;
    const left2 = doubts();
    if (left2.length && !many.length) setTimeout(() => jump(1), 120);
  };
  function remove() {
    const list = [...picked()].sort((a, b) => b.ev - a.ev || b.s - a.s); // from the end, so the others keep their place
    if (!list.length) return;
    sel = null;
    many = [];
    apply(list.map((p) => ({ kind: 'delete', ev: p.ev, s: p.s })), { tap: false });
  }
  /** The picked notes onto the next string up or down (same notes), all together. */
  function shiftStrings(d) {
    const list = [...picked()].sort((a, b) => (d > 0 ? b.s - a.s : a.s - b.s));
    if (!list.length) return;
    const was = [many, sel];
    many = many.map((p) => ({ ev: p.ev, s: p.s + d }));
    sel = sel && { ev: sel.ev, s: sel.s + d };
    if (!apply(list.map((p) => ({ kind: 'string', ev: p.ev, s: p.s, to: p.s + d })))) [many, sel] = was;
  }
  function nudge(dir, big) {
    const evs = evsOf(picked());
    if (!evs.length) return;
    const t = doc.events[evs[0]].t;
    const by = dir * (per() && !big ? stepAt(t, doc.beats, per()) : big ? 0.05 : 0.01);
    // on the grid, the first one lands on a line and the rest go with it
    const go = per() && !big ? near(t + by) - t : by;
    apply({ kind: 'times', list: evs.map((ev) => ({ ev, t: doc.events[ev].t + go })) }, { tap: false });
  }
  function lengthen(by) {
    onPicked((ev) => ({ kind: 'length', ev, dur: Math.max(0.05, doc.events[ev].dur + by) }), { tap: false });
  }
  function moveHand(v) {
    const list = picked();
    const evs = list.length > 1 ? evsOf(list) : null;
    const r = edit(doc.events, { kind: 'place', evs, hand: v }, o);
    if (!evs) choose([]);
    commit({ ...doc, events: r.events, hand: evs ? doc.hand : v }); // the whole part: also where new notes and your next takes start
    if (evs) choose(flat.filter((n) => !n.maybe && evs.includes(n.ev)).map((n) => ({ ev: n.ev, s: n.s })));
  }
  function tightenUp(how) {
    const evs = picked().length > 1 ? evsOf(picked()) : doc.events.map((e, i) => i).filter((i) => doc.events[i].keep !== false);
    evs.sort((a, b) => doc.events[a].t - doc.events[b].t);
    const t = tighten(evs.map((i) => doc.events[i].t), doc.beats, perBeat(snap), how);
    apply({ kind: 'times', list: evs.map((ev, i) => ({ ev, t: t[i] })) }, { tap: false });
    toast({ title: how < 1 ? 'Tightened, still you' : 'Right on the beat', message: `${evs.length} picks to the nearest ${(SNAPS.find((s) => s.id === snap) || {}).label}. Ctrl+Z puts them back.`, kind: 'info', timeout: 2400 });
  }
  // how sure Stagehand was: 90% (left) … 5% (right), the middle being what it charts by itself
  const levelToSlide = (v) => (v >= 0.2 ? 50 - ((v - 0.2) / 0.7) * 50 : 50 + ((0.2 - v) / 0.15) * 50);
  const slideToLevel = (x) => (x <= 50 ? 0.2 + ((50 - x) / 50) * 0.7 : 0.2 - ((x - 50) / 50) * 0.15);
  levelIn.oninput = () => {
    level = slideToLevel(Number(levelIn.value));
    choose([]);
    apply({ kind: 'level', at: level }, { join: 'level', tap: false });
  };
  levelIn.onchange = () => ((joined = null), root.focus());

  // ---- copy, cut, paste, again
  function copyIt() {
    const items = copyOf(doc.events, picked(), o);
    if (!items.length) return false;
    clip = items;
    const last = items[items.length - 1];
    // pasted again and again, it keeps the beat: whole beats long
    const long = last.dt + Math.max(0.1, last.dur || 0.1);
    const beat = doc.beats.length > 1 ? doc.beats[1].t - doc.beats[0].t : 0;
    clipLong = beat ? Math.max(1, Math.ceil(long / beat - 0.15)) * beat : long + 0.05;
    return true;
  }
  const paste = (at) => clip.length && apply({ kind: 'paste', items: clip, at: near(at) }, { tap: false }) && look2(near(at));
  function again() {
    const evs = evsOf(picked());
    if (!copyIt()) return;
    paste(Math.min(...evs.map((i) => doc.events[i].t)) + clipLong);
  }

  // ---- the beat
  function setBeat(bpm, first) {
    commit({ ...doc, bpm, beats: steadyBeats(first, bpm, A + span + 60 / bpm) });
  }
  const firstBar = () => (doc.beats.find((b) => b.m > 0) || doc.beats[0] || { t: 0 }).t;
  function hearBeat() {
    const b = findBeat(doc.events.filter((e) => e.keep !== false).map((e) => ({ t: e.t, w: (e.c ?? 1) * (e.chord ? 1.5 : 1) })));
    if (!b) return toast({ title: 'Too little to go on', message: 'Set the tempo yourself: the arrows change it, and any note can be the 1.', kind: 'info' });
    const bpm = Math.abs(b.bpm - Math.round(b.bpm)) <= 0.35 ? Math.round(b.bpm) : b.bpm; // people play to whole numbers
    setBeat(bpm, b.first);
    toast({ title: `${bpm} BPM`, message: b.fit > 0.6 ? 'Notes snap to it now. Try the click.' : 'My best guess: it’s played quite freely. Try the click.', kind: 'ok', timeout: 3200 });
  }
  let card = null;
  function tempoCard() {
    if (card) return closeCard();
    watchBig(false); // the card would sit behind it
    if (!ownBeats) return toast({ title: riff ? `${doc.bpm} BPM` : 'The song keeps the beat', message: riff ? 'It’s the groove you played over, so the bars are already right.' : 'Bars and beats come from the song.', kind: 'info', timeout: 2600 });
    const fill = () => {
      const free = doc.beats.length < 2;
      const num = h('input.input.ced-bpm', { type: 'number', min: '30', max: '300', step: '0.5', value: String(doc.bpm || 120), 'aria-label': 'Beats a minute' });
      const set = (v) => v >= 30 && v <= 300 && (setBeat(Math.round(v * 10) / 10, free ? firstNote() : firstBar()), fill());
      num.onchange = () => set(Number(num.value));
      num.onkeydown = (e) => e.stopPropagation();
      card.replaceChildren(
        h('b', { text: 'The beat' }),
        btn('.ced-wide', 'ear', free ? 'Find it for me' : 'Find it again', 'Works out the tempo from your picking', () => (hearBeat(), fill())),
        h('div.ced-row', null, btn('.ico', 'minus', '', 'Slower', () => set((doc.bpm || 120) - 1)), num, btn('.ico', 'plus', '', 'Faster', () => set((doc.bpm || 120) + 1)), btn('', '', '½', 'Half as fast', () => set((doc.bpm || 120) / 2)), btn('', '', '×2', 'Twice as fast', () => set((doc.bpm || 120) * 2))),
        btn('.ced-wide', 'flag', sel ? 'The picked note is the 1' : 'Bar 1 starts at the playhead', 'Where a bar begins', () => (setBeat(doc.bpm || 120, sel ? doc.events[sel.ev].t : sound.time), fill()))
      );
    };
    card = h('div.ced-card');
    root.append(card);
    const r = tempoBtn.getBoundingClientRect();
    card.style.left = `${r.left}px`;
    card.style.top = `${r.bottom + 8}px`;
    fill();
    setTimeout(() => document.addEventListener('pointerdown', away, true));
  }
  const firstNote = () => (doc.events.find((e) => e.keep !== false) || { t: A }).t;
  const away = (e) => card && !card.contains(e.target) && !tempoBtn.contains(e.target) && closeCard();
  function closeCard() {
    if (card) card.remove();
    card = null;
    document.removeEventListener('pointerdown', away, true);
  }

  // ---- listening again, with the ears Stagehand has now
  let listening = false;
  async function listenAgain() {
    if (listening) return;
    listening = true;
    status.textContent = 'Listening again…';
    try {
      const { dryTake, hearPart } = await import('./takepart.js');
      const { passEvents } = await import('./transcribe.js');
      const { pcm, rate } = await dryTake(songId, partId);
      await hearPart(part, pcm, rate, (d) => root.isConnected && (status.textContent = `Listening again… ${Math.round(d * 100)}%`));
      if (!root.isConnected) return;
      const was = flat.filter((n) => !n.maybe).length;
      level = 0.2;
      choose([]);
      commit({ ...doc, events: JSON.parse(JSON.stringify(passEvents(part))) });
      const now = flat.filter((n) => !n.maybe).length;
      toast({ title: `${now} notes`, message: `It was ${was}. If you liked it better before, Ctrl+Z.`, kind: 'ok', timeout: 4200 });
    } catch (err) {
      toast({ title: 'Couldn’t listen again', message: err.message, kind: 'err' });
    }
    listening = false;
    status.textContent = trouble;
    paint();
  }

  // ================================================================ the panel
  let panelSig = '';
  const chip = (label, on, tip, fn, key) => {
    const b = h('button.ced-chip', { type: 'button', text: label, title: key ? `${tip} (${key})` : tip, 'aria-pressed': String(!!on) });
    b.onclick = () => (fn(), root.focus());
    return b;
  };
  function panelFor() {
    const list = picked();
    const e = sel ? doc.events[sel.ev] : null;
    const sig = JSON.stringify([list, e && [e.t, e.dur, e.pos, e.tech, e.attack, e.unsure, e.c, midisOf(e)], doc.hand, many.length && list.map((p) => doc.events[p.ev].tech), clip.length, part.analysis && part.analysis.version, listening, !!flat.length]);
    if (sig === panelSig) return;
    panelSig = sig;
    panel.replaceChildren();
    if (!list.length) return void panel.append(...idlePanel());
    const n = flat.find((q) => !q.maybe && q.ev === sel.ev && q.s === sel.s);
    if (!n) return;
    const k = e.tech || {};
    const group = many.length > 1;
    const evs = evsOf(list);
    // what it is
    panel.append(
      h('div.ced-is', null,
        h('i.ced-gem', { text: group ? String(evs.length) : String(n.f), style: `--c:${STRING[n.s]}` }),
        h('div', null, h('b', { text: group ? `${evs.length === 1 ? `${list.length} notes` : `${evs.length} picks`}` : `${noteName(n.midi)}, fret ${n.f}` }), h('small', { text: group ? 'Changes go to all of them' : `${names[n.s]} · ${fmtT(n.t - A)}${e.chord ? ' · in a chord' : ''}` })),
        h('span.grow'),
        btn('.ico.ced-bin', 'trash', '', group ? 'Delete them' : 'Delete the note', remove, 'Del')
      )
    );
    if (e.unsure && !group)
      panel.append(h('div.ced-doubt', null, h('span', { text: `${Object.values(e.unsure)[0]}${e.c !== undefined && e.unsure.pitch ? ` (${Math.round(e.c * 100)}% sure)` : ''}` }), btn('.ced-yes', 'check', 'It’s right', 'Marks it checked', isRight, 'C')));
    // where it's played
    if (!group || evs.length === 1) {
      const mine = flat.filter((q) => !q.maybe && q.ev === sel.ev);
      const rings = placesFor(n.midi, o).filter((p) => !mine.some((q) => q.s === p.s));
      const neck = h('canvas.ced-neck');
      const lo = neckFrom([...mine.map((q) => q.f), ...(rings.every((p) => p.f <= 19) ? rings.map((p) => p.f) : [])].filter((f) => Math.abs(f - n.f) < 12));
      const say = h('small.ced-necksay', { text: rings.length ? 'Rings: the same note elsewhere. Click one to move it there.' : 'It lives in one place only.' });
      panel.append(h('div.ced-neckbox', null, neck, say));
      let hv = null;
      const nc = neck.getContext('2d');
      const nw = Math.max(260, panel.clientWidth - 32);
      const nh = lanes === 4 ? 98 : 124;
      size(neck, nc, nw, nh);
      const show = () => drawNeck(nc, nw, nh, { lanes, lo, solid: mine.map((q) => ({ s: q.s, f: q.f })), rings, hover: hv, colors });
      show();
      const G = neckSpot(nw, nh, lanes, lo);
      const at = (ev) => {
        const r = neck.getBoundingClientRect();
        return G.at(((ev.clientX - r.left) / r.width) * nw, ((ev.clientY - r.top) / r.height) * nh);
      };
      neck.onpointermove = (ev) => {
        hv = at(ev);
        neck.style.cursor = hv ? 'pointer' : '';
        say.textContent = hv ? `${names[hv.s]}, fret ${hv.f}: ${noteName(openMidi[hv.s] + hv.f)}${rings.some((p) => p.s === hv.s && p.f === hv.f) ? ', the same note' : ''}` : 'Click a fret to move the note there.';
        show();
      };
      neck.onpointerleave = () => ((hv = null), show());
      neck.onclick = (ev) => {
        const p = at(ev);
        if (!p) return;
        const other = mine.find((q) => q.s === p.s && q.s !== sel.s);
        if (other) return choose([{ ev: sel.ev, s: other.s }]), ring();
        const was = sel;
        sel = { ev: sel.ev, s: p.s };
        many = [];
        if (!apply({ kind: 'spot', ev: was.ev, s: was.s, to: p.s, f: p.f })) sel = was;
        paint();
        root.focus();
      };
    }
    // how it's played
    const all = (f) => evs.every((i) => f(doc.events[i].tech || {}, doc.events[i]));
    const flip = (key, v = true) => setTech({ [key]: all((q) => q[key] === v || (v === true && q[key])) ? 0 : v });
    const slideNow = k.slide || 0;
    panel.append(
      h('h4', { text: 'How it’s played' }),
      h('div.ced-chips', null,
        chip('Hammer / pull', all((q, x) => x.attack === 'legato'), 'Not picked: hammered on or pulled off', () => setTech({ legato: !all((q, x) => x.attack === 'legato') }), 'H'),
        chip('Vibrato', all((q) => q.vibrato), 'Shake it', () => flip('vibrato'), 'V'),
        chip('Palm mute', all((q) => q.palm), 'Side of the hand on the bridge', () => flip('palm'), 'P'),
        chip('Dead note', all((q) => q.mute), 'Muted: just the click of the string', () => flip('mute'), 'X'),
        chip('Harmonic', all((q) => q.harmonic), 'A bell-like harmonic', () => flip('harmonic')),
        chip('Accent', all((q) => q.accent), 'Hit it harder', () => flip('accent')),
        chip('Tremolo', all((q) => q.tremolo), 'Pick it as fast as you can', () => flip('tremolo')),
        chip('Tap', all((q) => q.tap), 'Tapped with the picking hand', () => flip('tap'))
      ),
      h('div.ced-row', null, h('span.ced-lab', { text: 'Bend' }), h('div.ced-seg', { role: 'group', 'aria-label': 'Bend' }, ...[[0, 'No'], [1, '½'], [2, 'Full'], [3, '1½'], [4, '2']].map(([v, label]) => {
        const b = h('button', { type: 'button', text: label, 'aria-pressed': String(all((q) => Math.round(q.bend || 0) === v)), title: v ? `Bend it up ${{ 1: 'half a tone', 2: 'a whole tone', 3: 'a tone and a half', 4: 'two tones' }[v]}` : 'No bend' });
        b.onclick = () => (setTech({ bend: v }), root.focus());
        return b;
      }))),
      h('div.ced-row', null, h('span.ced-lab', { text: 'Slide' }), btn('.ico', 'minus', '', 'Slide lower', () => setTech({ slide: slideNow - 1 || (slideNow === 1 ? 0 : -1) })), h('b.ced-val', { text: slideNow ? `to fret ${n.f + slideNow}` : 'no' }), btn('.ico', 'plus', '', 'Slide higher', () => setTech({ slide: slideNow + 1 || (slideNow === -1 ? 0 : 1) })), slideNow ? btn('.ico', 'x', '', 'No slide', () => setTech({ slide: 0 })) : null)
    );
    // how long
    const beat = doc.beats.length > 1 ? doc.beats[1].t - doc.beats[0].t : 0;
    const now = e.dur || 0;
    panel.append(
      h('div.ced-row', null, h('span.ced-lab', { text: 'Rings' }),
        ...(beat
          ? [h('div.ced-seg', { role: 'group', 'aria-label': 'How long it rings' }, ...[[0.25, '1/16'], [0.5, '1/8'], [1, '1/4'], [2, '1/2'], [4, 'Bar']].map(([q, label]) => {
              const b = h('button', { type: 'button', text: label, 'aria-pressed': String(Math.abs(now - q * beat) < beat * 0.07) });
              b.onclick = () => (onPicked((ev) => ({ kind: 'length', ev, dur: q * beat * 0.98 }), { tap: false }), root.focus());
              return b;
            }))]
          : [btn('.ico', 'minus', '', 'Shorter', () => lengthen(-0.05)), h('b.ced-val', { text: `${now.toFixed(2)} s` }), btn('.ico', 'plus', '', 'Longer', () => lengthen(0.05))]))
    );
    panel.append(h('div.ced-row.ced-acts', null, btn('', 'copy', 'Copy', 'Copy', copyIt, 'Ctrl+C'), btn('', 'plus', 'Repeat', 'Put it again right after', again, 'Ctrl+D'), btn('', 'repeat', 'Loop', 'Loop around it', () => loopIt(true), 'L')));
  }
  /** Nothing picked: what you can do here. */
  function idlePanel() {
    const out = [];
    const old = part.analysis && (part.analysis.version || 1) < TRANSCRIBE_VERSION;
    if (old || (!flat.length && !listening))
      out.push(h('div.ced-news', null, h('b', { text: old ? 'My ears got better' : 'Nothing charted yet' }), h('p', { text: old ? 'I hear a lot more of what you play than when this was recorded. Shall I listen again?' : 'Shall I have another listen?' }), btn('.ced-yes.ced-wide', 'ear', 'Listen again', 'You can undo it', listenAgain)));
    out.push(h('div.ced-tip', null, h('b', { text: 'Pick a note' }), h('p', { html: 'Click one to change it. Drag it to move it, up or down for another string. Double-click an empty spot to add one. Drag a box round several.' }), btn('.ced-wide', 'keyboard', 'Keys and mouse', 'Everything you can do', keysCard, '?')));
    return out;
  }

  // ---- worth checking
  const doubts = () => doc.events.map((e, i) => ({ e, i })).filter(({ e }) => e.unsure && e.keep !== false && midisOf(e).length);
  const atStart = doubts().length;
  let checkSig = '';
  function paintChecks() {
    const list = doubts();
    const sig = `${list.map(({ e, i }) => `${i}:${e.t}`).join()}|${sel ? sel.ev : ''}`;
    if (sig === checkSig) return;
    checkSig = sig;
    const all = Math.max(atStart, list.length);
    const rows = h('div.ced-checks');
    for (const { e, i } of list) {
      const n = flat.find((x) => x.ev === i && !x.maybe);
      const b = h('button.ced-checkrow', { type: 'button', title: n ? `${names[n.s]}, fret ${n.f}` : '' }, h('i', { style: `background:${n ? STRING[n.s] : 'var(--ink-3)'}` }), h('span', { text: n ? (e.chord ? (tab.chordEvents.find((q) => Math.abs(q.t - e.t) < 0.002) && chordMarks.find((q) => Math.abs(q.t - e.t) < 0.002)?.name) || 'Chord' : `${noteName(n.midi).replace(/\d$/, '')}, fret ${n.f}`) : 'A note' }), h('small', { text: fmtT(e.t - A) }));
      b.classList.toggle('on', !!sel && sel.ev === i);
      b.onclick = () => (goTo(i), root.focus());
      rows.append(b);
    }
    checksBox.replaceChildren(
      h('div.ced-checkhead', null,
        h('div.ced-ring', { style: `--p:${all ? (all - list.length) / all : 1}` }, h('b', { text: list.length ? String(list.length) : '✓' })),
        h('div', null, h('b', { text: list.length ? 'Worth a check' : all ? 'All checked' : 'All clear' }), h('small', { text: list.length ? 'I wasn’t sure of these' : 'Nice clean playing' })),
        h('span.grow'),
        ...(list.length ? [btn('.ico', 'chevronLeft', '', 'The one before', () => jump(-1), 'Shift+N'), btn('.ico', 'chevronRight', '', 'The next one', () => jump(1), 'N')] : [])
      ),
      rows
    );
    checksBox.classList.toggle('ced-allgood', !list.length);
    const on = rows.querySelector('.on');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }
  const jump = (dir) => {
    const list = doubts();
    if (!list.length) return;
    const cur = sel ? doc.events[sel.ev].t : sound.time;
    const next = dir > 0 ? list.find(({ e }) => e.t > cur + 0.001) || list[0] : [...list].reverse().find(({ e }) => e.t < cur - 0.001) || list[list.length - 1];
    goTo(next.i);
  };
  function goTo(i) {
    const e = doc.events[i];
    const n = flat.find((x) => x.ev === i && !x.maybe);
    // loop the bit around it, so you can hear it again and again
    loop = [Math.max(A, e.t - 1), Math.min(A + span, e.t + (e.dur || 0.3) + 1)];
    looping = true;
    sound.time = loop[0];
    look2(e.t, 0.45);
    choose(n ? [{ ev: n.ev, s: n.s }] : []);
  }
  function loopIt(around = false) {
    const evs = evsOf(picked());
    if ((around || !loop) && evs.length) {
      const a = Math.min(...evs.map((i) => doc.events[i].t));
      const b = Math.max(...evs.map((i) => doc.events[i].t + (doc.events[i].dur || 0.2)));
      loop = evs.length > 1 ? [a - 0.03, b + 0.05] : [Math.max(A, a - 1), Math.min(A + span, b + 1)];
      looping = true;
    } else if (loop) looping = !looping;
    else toast({ title: 'Loop what?', message: 'Drag across the bar numbers, or pick some notes first.', kind: 'info', timeout: 2200 });
    paint();
    draw();
  }

  function keysCard() {
    const rows = [
      ['Playing', [['Space', 'play, pause'], ['Home', 'back to the start'], ['L', 'loop the picked notes, or loop on and off'], ['M', 'the click'], ['W', 'watch the highway big'], ['drag the bar numbers', 'loop a stretch']]],
      ['Picking', [['Click', 'a note'], ['Shift + click', 'more notes'], ['drag a box', 'all of them inside'], ['Ctrl + A', 'every note'], ['Tab', 'the next note'], ['N', 'the next one worth a check']]],
      ['Changing', [['↑ ↓', 'a fret up or down'], ['0–9', 'type the fret'], ['Shift + ↑ ↓', 'another string, same note'], ['← →', 'earlier, later'], ['[ ]', 'ring shorter, longer'], ['Double-click', 'add a note'], ['Del', 'take it out'], ['C', 'it’s right']]],
      ['How it’s played', [['H', 'hammer-on or pull-off'], ['B', 'bend: ½, full, none'], ['V', 'vibrato'], ['P', 'palm mute'], ['X', 'dead note']]],
      ['The rest', [['Ctrl + Z, Ctrl + Y', 'undo, redo'], ['Ctrl + C, X, V', 'copy, cut, paste at the playhead'], ['Ctrl + D', 'repeat right after'], ['S', 'snap on and off'], ['Ctrl + wheel, + −', 'zoom'], ['0 with nothing picked', 'see all of it']]],
    ];
    modal({ title: 'Keys and mouse', wide: true, body: h('div.ced-keys', null, ...rows.map(([t, list]) => h('section', null, h('h4', { text: t }), ...list.map(([k, what]) => h('div', null, h('kbd', { text: k }), h('span', { text: what })))))) });
  }

  // ================================================================ mouse
  const hit = (x, y) => {
    let best = null;
    const r = Math.max(13, lane * 0.4);
    for (const n of flat) {
      const dx = Math.abs(xOf(n.t) - x);
      const dy = Math.abs(laneY(n.s) - y);
      if (dx < r + 3 && dy < r && (!best || dx + dy < best.d)) best = { n, d: dx + dy };
    }
    if (best) return best.n;
    // anywhere on its ringing bar counts too
    return flat.find((n) => !n.maybe && x > xOf(n.t) && x < xOf(n.t + (n.dur || 0)) && Math.abs(laneY(n.s) - y) < lane * 0.24) || null;
  };
  const endHit = (x, y) => flat.find((n) => !n.maybe && (n.dur || 0) >= 0.12 && Math.abs(xOf(n.t + n.dur) - x) < 7 && Math.abs(laneY(n.s) - y) < lane * 0.3 && xOf(n.t + n.dur) - xOf(n.t) > 16);
  const loopEdge = (x, y) => (loop && looping && y < RULER + CHORDS ? (Math.abs(xOf(loop[0]) - x) < 7 ? 0 : Math.abs(xOf(loop[1]) - x) < 7 ? 1 : null) : null);
  /** Where a dragged note would land: each picked note keeps its sound, on the string under the pointer. */
  function landing(d) {
    const ds = d.s === undefined ? 0 : d.s - d.n.s;
    return d.group.map((p) => {
      const n = flat.find((q) => !q.maybe && q.ev === p.ev && q.s === p.s);
      if (!n) return null;
      const s = n.s + ds;
      const f = n.midi - openMidi[s];
      const clash = ds && flat.some((q) => !q.maybe && q.ev === n.ev && q.s === s && !d.group.some((g) => g.ev === q.ev && g.s === q.s));
      const why = !ds ? '' : s < 0 || s >= lanes ? 'No string there' : f < 0 ? 'Too low for this string' : f > o.maxFret ? 'Past the last fret' : clash ? 'That string is already played in this chord' : '';
      return { n, s, f: ds ? f : n.f, t: n.t + d.dt, why };
    }).filter(Boolean);
  }
  const spot = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    closeMenu();
    root.focus();
    const [x, y] = spot(e);
    canvas.setPointerCapture(e.pointerId);
    hover = null;
    if (y < TOP - 6) {
      const edge = loopEdge(x, y);
      drag = edge !== null ? { mode: 'edge', edge } : { mode: 'loop', a: near(tOf(x)), at: tOf(x), x0: x, was: loop };
      return;
    }
    const end = endHit(x, y);
    if (end) {
      if (!isPicked(end)) choose([{ ev: end.ev, s: end.s }]);
      drag = { mode: 'length', n: end, x0: x, evs: evsOf(picked()), lens: new Map(evsOf(picked()).map((i) => [i, doc.events[i].dur])) };
      return;
    }
    const n = hit(x, y);
    if (!n) {
      // empty space: drag a box round notes to pick them
      drag = { mode: 'box', x0: x, y0: y, x, y, had: e.shiftKey || e.ctrlKey || e.metaKey ? picked() : [] };
      return;
    }
    if (n.maybe) return void apply({ kind: 'maybe', ev: n.ev, midi: n.midi });
    const key = { ev: n.ev, s: n.s };
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      // add to the picked notes, or take it out again
      const list = picked();
      return choose(isPicked(n) ? list.filter((p) => !(p.ev === n.ev && p.s === n.s)) : [...list, key]);
    }
    if (!isPicked(n)) many = [];
    sel = key;
    paint();
    ring();
    if (!sound.playing) sound.time = Math.max(A, n.t - 0.6); // the highway shows it coming
    drag = { mode: 'move', n, x0: x, y0: y, dt: 0, s: undefined, axis: null, group: picked().length > 1 ? picked() : [key], moved: false, free: e.altKey };
    draw();
  });
  canvas.addEventListener('pointermove', (e) => {
    const [x, y] = spot(e);
    if (!drag) {
      const n = y > TOP - 6 && hit(x, y);
      canvas.style.cursor = y < TOP - 6 ? (loopEdge(x, y) !== null ? 'ew-resize' : 'text') : endHit(x, y) ? 'ew-resize' : n ? 'grab' : 'crosshair';
      const s = sOfY(y);
      const next = !n && y > TOP && s >= 0 && s < lanes && x > GUT ? { t: near(tOf(x)), s } : null;
      if (JSON.stringify(next) !== JSON.stringify(hover)) (hover = next), draw();
      return;
    }
    // at the edge of the screen, the timeline goes along
    if (drag.mode !== 'edge' && x > W - 24) (scroller.scrollLeft += 14), (hands = false);
    else if (x < GUT + 16 && x > 0 && drag.mode !== 'loop') (scroller.scrollLeft -= 14), (hands = false);
    if (drag.mode === 'loop') {
      const b = near(tOf(x));
      if (Math.abs(x - drag.x0) > 6) (loop = [Math.min(drag.a, b), Math.max(drag.a, b)]), (looping = true);
      if (loop && loop[1] - loop[0] < 0.05) loop = drag.was;
    } else if (drag.mode === 'edge') {
      const v = near(tOf(x));
      loop = drag.edge ? [loop[0], Math.max(loop[0] + 0.1, v)] : [Math.min(loop[1] - 0.1, v), loop[1]];
    } else if (drag.mode === 'length') {
      const want = Math.max(0.05, near(tOf(x)) - drag.n.t);
      const by = want - drag.n.dur;
      for (const i of drag.evs) drag.lens.set(i, Math.max(0.05, doc.events[i].dur + by));
    } else if (drag.mode === 'box') {
      drag.x = x;
      drag.y = y;
    } else if (drag.mode === 'move') {
      const dx = x - drag.x0;
      const dy = y - drag.y0;
      // the first clear move decides: up or down changes the string, sideways moves it in time
      if (!drag.axis && (Math.abs(dx) > 6 || Math.abs(dy) > 8)) drag.axis = Math.abs(dy) * 1.2 > Math.abs(dx) ? 'string' : 'time';
      if (!drag.axis) return;
      drag.moved = true;
      canvas.style.cursor = 'grabbing';
      if (drag.axis === 'time') drag.dt = (e.altKey ? tOf(x) - tOf(drag.x0) + drag.n.t : near(drag.n.t + dx / pxs)) - drag.n.t;
      else {
        const s = clampN(sOfY(y), 0, lanes - 1);
        drag.s = s === drag.n.s ? undefined : s;
      }
    }
    draw();
  });
  const letGo = () => {
    const d = drag;
    drag = null;
    if (!d) return;
    if (d.mode === 'loop') {
      if (!loop || loop === d.was) {
        // a click up there: play from there
        sound.time = d.at;
        if (loop && looping && (d.at < loop[0] || d.at > loop[1])) looping = false;
      } else sound.time = loop[0];
      paint();
    } else if (d.mode === 'length') apply(d.evs.map((ev) => ({ kind: 'length', ev, dur: d.lens.get(ev) })), { tap: false });
    else if (d.mode === 'box') {
      const [x0, x1] = [Math.min(d.x0, d.x), Math.max(d.x0, d.x)];
      const [y0, y1] = [Math.min(d.y0, d.y), Math.max(d.y0, d.y)];
      if (x1 - x0 < 4 && y1 - y0 < 4) choose(d.had);
      else {
        const inBox = flat.filter((n) => !n.maybe && xOf(n.t) >= x0 - 8 && xOf(n.t) <= x1 + 8 && laneY(n.s) >= y0 - 10 && laneY(n.s) <= y1 + 10).map((n) => ({ ev: n.ev, s: n.s }));
        choose([...d.had, ...inBox.filter((p) => !d.had.some((q) => q.ev === p.ev && q.s === p.s))]);
      }
    } else if (d.mode === 'move' && d.moved) {
      if (d.axis === 'string' && d.s !== undefined) {
        const bad = landing(d).find((l) => l.why);
        if (bad) toast({ title: bad.why, message: 'The note stays where it was.', kind: 'info', timeout: 1800 });
        else {
          const ds = d.s - d.n.s;
          const order = [...d.group].sort((a, b) => (ds > 0 ? b.s - a.s : a.s - b.s));
          many = many.map((p) => ({ ev: p.ev, s: p.s + ds }));
          sel = { ev: d.n.ev, s: d.s };
          apply(order.map((p) => ({ kind: 'string', ev: p.ev, s: p.s, to: p.s + ds })));
        }
      } else if (d.axis === 'time' && Math.abs(d.dt) > 0.002) apply({ kind: 'times', list: evsOf(d.group).map((ev) => ({ ev, t: doc.events[ev].t + d.dt })) }, { tap: false });
    }
    draw();
  };
  canvas.addEventListener('pointerup', letGo);
  canvas.addEventListener('pointercancel', () => ((drag = null), draw()));
  canvas.addEventListener('pointerleave', () => hover && ((hover = null), draw()));
  const addAt = (t, s) => {
    const at = near(t);
    // the fret your hand is nearest to, on that string
    const by = flat.filter((n) => !n.maybe && n.s === s).sort((a, b) => Math.abs(a.t - at) - Math.abs(b.t - at))[0];
    const long = per() ? stepAt(at, doc.beats, per()) * 0.95 : 0.3;
    if (!apply({ kind: 'add', t: at, s, f: by && Math.abs(by.t - at) < 4 ? by.f : doc.hand || 0, dur: Math.max(0.1, long) }, { tap: false })) return;
    const n = flat.find((q) => !q.maybe && q.s === s && Math.abs(q.t - at) < 0.031);
    if (n) choose([{ ev: n.ev, s }]);
    ring();
  };
  canvas.addEventListener('dblclick', (e) => {
    const [x, y] = spot(e);
    const s = sOfY(y);
    if (y < TOP || x < GUT || hit(x, y) || s < 0 || s >= lanes) return;
    addAt(tOf(x), s);
  });
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const [x, y] = spot(e);
    const t = tOf(x);
    const n = y > TOP - 6 ? hit(x, y) : null;
    if (n && !n.maybe) {
      if (!isPicked(n)) choose([{ ev: n.ev, s: n.s }]);
      const rest = placesFor(n.midi, o).filter((p) => p.s !== n.s);
      showMenu(e.clientX, e.clientY, [
        { label: 'Play from here', icon: 'play', onClick: () => ((sound.time = n.t - 0.05), sound.play()) },
        { label: 'Play it elsewhere', icon: 'hand', disabled: !rest.length || many.length > 1, submenu: rest.map((p) => ({ label: `${names[p.s]}, fret ${p.f}`, onClick: () => { const was = sel; sel = { ev: n.ev, s: p.s }; if (!apply({ kind: 'spot', ev: n.ev, s: n.s, to: p.s, f: p.f })) sel = was; paint(); } })) },
        { label: 'It’s right', icon: 'check', hint: 'C', disabled: !doc.events[n.ev].unsure, onClick: isRight },
        '-',
        { label: 'Copy', icon: 'copy', hint: 'Ctrl+C', onClick: copyIt },
        { label: 'Repeat right after', icon: 'plus', hint: 'Ctrl+D', onClick: again },
        ...(ownBeats ? [{ label: 'This is the 1', icon: 'flag', hint: 'a bar starts here', onClick: () => setBeat(doc.bpm || 120, n.t) }] : []),
        '-',
        { label: 'Delete', icon: 'trash', hint: 'Del', danger: true, onClick: remove },
      ]);
    } else {
      const s = sOfY(y);
      showMenu(e.clientX, e.clientY, [
        { label: 'Play from here', icon: 'play', onClick: () => ((sound.time = t), sound.play()) },
        ...(y > TOP && s >= 0 && s < lanes ? [{ label: 'Add a note', icon: 'plus', hint: 'double-click', onClick: () => addAt(t, s) }] : []),
        { label: 'Paste here', icon: 'copy', hint: 'Ctrl+V', disabled: !clip.length, onClick: () => paste(t) },
        '-',
        { label: 'Pick every note', icon: 'check', hint: 'Ctrl+A', onClick: pickAll },
        { label: 'See all of it', icon: 'fit', hint: '0', onClick: () => (choose([]), fitAll()) },
      ]);
    }
  });
  scroller.addEventListener('wheel', (e) => {
    e.preventDefault();
    hands = false;
    if (e.ctrlKey || e.metaKey) return zoom(Math.exp(-e.deltaY * 0.0022), spot(e)[0]);
    scroller.scrollLeft += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  }, { passive: false });
  // the overview: click or drag to look around
  const lookAt = (e) => {
    const r = over.getBoundingClientRect();
    left = A + ((e.clientX - r.left) / r.width) * span - wide() / 2;
    hands = false;
    stretch();
    draw();
  };
  over.addEventListener('pointerdown', (e) => {
    over.setPointerCapture(e.pointerId);
    lookAt(e);
    over.onpointermove = lookAt;
  });
  over.addEventListener('pointerup', () => (over.onpointermove = null));
  over.addEventListener('pointercancel', () => (over.onpointermove = null));

  // ================================================================ keys
  const pickAll = () => choose(flat.filter((n) => !n.maybe).map((n) => ({ ev: n.ev, s: n.s })));
  let digits = '';
  let digitT = 0;
  root.addEventListener('keydown', (e) => {
    if (document.querySelector('.modal-backdrop')) return; // a card is open over it: the keys are the card's
    if (e.target.tagName === 'INPUT' && (e.target.type !== 'range' || /^Arrow/.test(e.key))) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const some = picked().length > 0;
    const bare = !ctrl && !e.altKey;
    let used = true;
    if (k === ' ') playBtn.click();
    else if (ctrl && k === 'z') e.shiftKey ? forth() : back();
    else if (ctrl && k === 'y') forth();
    else if (ctrl && k === 's') save().catch(() => {});
    else if (ctrl && k === 'a') pickAll();
    else if (ctrl && k === 'c') copyIt();
    else if (ctrl && k === 'x') copyIt() && remove();
    else if (ctrl && k === 'v') paste(sound.time);
    else if (ctrl && k === 'd') again();
    else if (ctrl) used = false;
    else if (k === 'Escape') root.classList.contains('ced-watch') ? watchBig(false) : card ? closeCard() : some ? choose([]) : closeBtn.click();
    else if (k === 'Home') goTime(A);
    else if (k === 'End') goTime(A + span - 0.1);
    else if (k === 'Tab') {
      const list = flat.filter((n) => !n.maybe).sort((a, b) => a.t - b.t || a.s - b.s);
      const i = sel ? list.findIndex((n) => n.ev === sel.ev && n.s === sel.s) : list.findIndex((n) => n.t >= sound.time) - 1;
      const n = list[(i + (e.shiftKey ? -1 : 1) + list.length) % Math.max(1, list.length)];
      if (n) choose([{ ev: n.ev, s: n.s }]), look2(n.t), ring();
    } else if (k === '?' || (k === '/' && e.shiftKey)) keysCard();
    else if (k === 'l') loopIt(some && !loop);
    else if (k === 'm') clickBtn.click();
    else if (k === 's' && bare) snapBtn.click();
    else if (k === 'n') jump(e.shiftKey ? -1 : 1);
    else if (k === 'w') watchBig();
    else if (k === '+' || k === '=') zoom(1.4);
    else if (k === '-' || k === '_') zoom(1 / 1.4);
    else if (!some && k === '0') fitAll();
    else if (!some && (k === 'ArrowLeft' || k === 'ArrowRight')) goTime(sound.time + (k === 'ArrowLeft' ? -1 : 1) * (doc.beats.length > 1 ? stepAt(sound.time, doc.beats, 1) : 1));
    else if (!some) used = false;
    else if (k === 'Delete' || k === 'Backspace') remove();
    else if (k === 'c') isRight();
    else if (k === 'h') setTech({ legato: doc.events[sel.ev].attack !== 'legato' });
    else if (k === 'v') setTech({ vibrato: !(doc.events[sel.ev].tech || {}).vibrato });
    else if (k === 'p') setTech({ palm: !(doc.events[sel.ev].tech || {}).palm });
    else if (k === 'x') setTech({ mute: !(doc.events[sel.ev].tech || {}).mute });
    else if (k === 'b') setTech({ bend: { 0: 1, 1: 2 }[(doc.events[sel.ev].tech || {}).bend || 0] || 0 });
    else if (k === '[' || k === ']') lengthen(k === '[' ? -0.05 : 0.05);
    else if (k === 'ArrowUp' && e.shiftKey) shiftStrings(1);
    else if (k === 'ArrowDown' && e.shiftKey) shiftStrings(-1);
    else if (k === 'ArrowUp' || k === 'ArrowDown') apply(picked().map((p) => ({ kind: 'pitch', ev: p.ev, s: p.s, by: k === 'ArrowUp' ? 1 : -1 })));
    else if (k === 'ArrowLeft' || k === 'ArrowRight') nudge(k === 'ArrowLeft' ? -1 : 1, e.shiftKey);
    else if (/^[0-9]$/.test(k)) {
      // type a fret: "1" then "2" quickly is fret 12
      const now = performance.now();
      const quick = now - digitT < 700;
      digits = quick ? (digits + k).slice(-2) : k;
      digitT = now;
      apply({ kind: 'fret', ev: sel.ev, s: sel.s, f: Number(digits) }, { join: quick ? 'fret' : null });
      joined = 'fret';
    } else used = false;
    if (used) {
      e.preventDefault();
      e.stopPropagation();
    }
  });

  // ================================================================ the clock
  const tick = () => {
    if (!root.isConnected) return;
    const t = sound.time;
    if (loop && looping && sound.playing && t >= loop[1]) sound.time = loop[0];
    const tt = `${fmtT(t - A)}|${span}`;
    if (timeEl.dataset.t !== tt) {
      timeEl.dataset.t = tt;
      timeEl.innerHTML = `<b>${fmtT(t - A)}</b> <small>/ ${fmtT(span)}</small>`;
    }
    if (sound.playing && hands && !drag) {
      // the music stays in view: the timeline glides under the line
      const want = t - wide() * 0.4;
      if (t > left + wide() * 0.4 || t < left) {
        const was = left;
        left = clampN(want, A, Math.max(A, A + span + 0.5 - wide()));
        if (left !== was) {
          scroller.scrollLeft = (left - A) * pxs;
          draw();
        }
      }
    }
    headAt();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  // the highway preview: the real one (your look, your venue) sits exactly over its box
  const ROAD_W = 860;
  function placePreview() {
    const r = hwWrap.getBoundingClientRect();
    const de = document.documentElement.style;
    if (r.width < 10) return;
    // drawn as a bigger picture and shrunk into the box: the whole highway, fine and sharp, not a cut-out of it
    const k = Math.min(1, r.width / ROAD_W);
    de.setProperty('--hwp-top', `${r.top}px`);
    de.setProperty('--hwp-left', `${r.left}px`);
    de.setProperty('--hwp-w', `${r.width / k}px`);
    de.setProperty('--hwp-h', `${r.height / k}px`);
    de.setProperty('--hwp-k', String(k));
    if (previewOn) stage.previewResize();
  }
  root.__test = { notes: () => flat.map((n) => ({ ...n, x: xOf(n.t), y: laneY(n.s) })), events: () => doc.events, doc: () => doc }; // tests

  // ================================================================ keeping it
  let saving = Promise.resolve();
  function save() {
    clearTimeout(keepT);
    saving = saving.then(async () => {
      if (!dirty) return;
      const now = doc;
      part.events = now.events;
      part.hand = now.hand;
      part.beats = now.beats;
      if (now.bpm) part.bpm = now.bpm;
      setNeckHabit(kind, now.hand ?? handOf(now.events)); // the next takes start where you play (said, or as you placed the notes)
      part.edited = true;
      part.tab = buildTab({ ...part, physical: part.take.physical, drop: part.take.drop, length: part.take.backing.length });
      part.tab.cents = part.take.cents || 0;
      await api.parts.save(part);
      if (doc === now) dirty = false;
      if (root.isConnected) paint();
      emit('parts');
      if (onSaved) onSaved(part);
    });
    const mine = saving.catch((err) => {
      toast({ title: 'Couldn’t keep your changes', message: err.message, kind: 'err' });
      throw err;
    });
    saving = saving.catch(() => {});
    return mine;
  }

  return new Promise((resolve) => {
    const onResize = () => root.isConnected && layout();
    const watch = new ResizeObserver(() => root.isConnected && (scroller.clientWidth !== W || Math.max(TOP + lanes * 26 + 8, scroller.clientHeight) !== H) && layout());
    const shut = async () => {
      let ok = true;
      await save().catch(() => (ok = false));
      if (!ok) return; // still here, with your changes: nothing is lost
      closeCard();
      sound.close();
      previewOn = false;
      stage.endPreview();
      window.removeEventListener('resize', onResize);
      watch.disconnect();
      document.documentElement.classList.remove('ced-open');
      root.remove();
      resolve({ saved: true });
    };
    closeBtn.onclick = doneBtn.onclick = shut;
    refresh();
    layout();
    // a riff opens whole when it's short enough to read
    pxs = clampN((W - GUT) / (span + 0.5), 110, 260);
    stretch();
    stage.previewHighway({ id: `preview:${partId}`, title: part.name, artist: '', length: A + span, arrangements: [] }, tab, {
      get position() {
        return sound.time;
      },
      get playing() {
        return sound.playing;
      },
      get speed() {
        return hear.speed;
      },
    });
    previewOn = true;
    placePreview();
    window.addEventListener('resize', onResize);
    watch.observe(scroller);
    sound.load().then(() => {
      if (!root.isConnected) return;
      if (!sound.hasTake && !hear.chart) hear.chart = true;
      strips[2].querySelector('button').disabled = !sound.hasBack;
      if (!listening) status.textContent = trouble;
      paint();
    });
  });
}
