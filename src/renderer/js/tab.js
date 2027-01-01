/**
 * Tab view: the song's guitar or bass part as tablature that plays along with
 * the music, with play-along (your instrument's stem muted), practice speed,
 * lyrics, and your own guitar through the rig.
 */
import { did } from './rewards.js';
import { api } from './api.js';
import { state as store, on as onStore } from './store.js';
import { h, icon, esc, showMenu, toast } from './ui.js';
import { rig, openStrings, noteName } from './rig.js';
import { createRepeatBar } from './speedpop.js';
import { createClickTrack } from './clicktrack.js';
import { pianoSound } from './pianosound.js';
import { chordPicture, COPPER } from './capo.js';
import { tabText, barTimes, chordText } from './tabtext.js';
import { markers, markerMenu, dropMarker } from './markers.js';
import { toolRow, group, tool, segment, setOn, room } from './songtools.js';

const STRING_COLORS = ['#ff4b55', '#ffcf3a', '#3da5ff', '#ff9a3c', '#45d07c', '#b67dff'];
const GUITAR_NAMES = ['E', 'A', 'D', 'G', 'B', 'E'];
const BASS_NAMES = ['E', 'A', 'D', 'G'];
const C = {
  // 4.8: the app's warm road-case colours (were navy)
  bg: '#191714',
  staff: 'rgba(214, 200, 175, 0.30)',
  beat: 'rgba(214, 200, 175, 0.08)',
  bar: 'rgba(214, 200, 175, 0.30)',
  barNum: '#8f8676',
  ink: '#f5edda',
  ink2: '#cec4b1',
  ink3: '#8f8676',
  tungsten: '#ffb547',
  tungstenHi: '#ffc978',
  noteBg: '#191714',
};
const FONT = "'Archivo', 'Segoe UI', sans-serif";

function load(key, fallback) {
  try {
    return { ...fallback, ...(JSON.parse(localStorage.getItem(key) || 'null') || {}) };
  } catch (_) {
    return { ...fallback };
  }
}

// 4.74: follow, chord names and shapes, fingers, the click and how capo songs count
const prefs = load('stagehand.tab', { lowTop: true, layout: 'scroll', lyrics: true, zoom: 1, speed: 1, part: 'lead', playAlong: true, follow: true, chordNames: true, shapes: false, fingers: false, click: false, capoCount: 'capo' });
// Per song: 'song' (follow its own tones) or a preset id.
export const songToneChoice = load('stagehand.songTone', {});
export const saveToneChoice = () => {
  try {
    const keys = Object.keys(songToneChoice);
    for (const k of keys.slice(0, Math.max(0, keys.length - 500))) delete songToneChoice[k];
    localStorage.setItem('stagehand.songTone', JSON.stringify(songToneChoice));
  } catch (_) {}
};
const savePrefs = () => {
  try {
    localStorage.setItem('stagehand.tab', JSON.stringify(prefs));
  } catch (_) {}
};

function prettySection(name) {
  const n = String(name || '').toLowerCase();
  const map = { noguitar: 'No guitar', prechorus: 'Pre-chorus', postchorus: 'Post-chorus', tapping: 'Tapping', breakdown: 'Breakdown', modverse: 'Verse', modchorus: 'Chorus', fadein: 'Fade in', fadeout: 'Fade out', ambient: 'Ambient', hook: 'Hook', riff: 'Riff', solo: 'Solo', intro: 'Intro', outro: 'Outro', verse: 'Verse', chorus: 'Chorus', bridge: 'Bridge', interlude: 'Interlude', melody: 'Melody', vamp: 'Vamp', buildup: 'Build-up', transition: 'Transition', variation: 'Variation', silence: 'Silence' };
  return map[n] || (n ? n[0].toUpperCase() + n.slice(1) : '');
}

function lowerBound(arr, t) {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function roundRect(ctx, x, y, w, hgt, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + hgt, r);
  ctx.arcTo(x + w, y + hgt, x, y + hgt, r);
  ctx.arcTo(x, y + hgt, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createTabView(host, stage) {
  const V = {
    song: null,
    parts: [],
    tab: null,
    loading: false,
    error: null,
    visible: false,
    raf: 0,
    dirty: true,
    curSection: -1,
    freeT: 0, // where you're looking when Follow is off
    sel: null, // { start, end } picked by dragging or a double-click
    rows: [], // what was painted, for clicks
    flags: [],
    runs: [], // chords in order, one per change
    fingers: new Map(),
    shapeKey: '',
  };

  // ---------------------------------------------------------------- DOM --
  const partsBox = h('div.tab-parts', { role: 'group', 'aria-label': 'Part' });
  const layoutSeg = segment(
    'Layout',
    [
      { id: 'scroll', ico: 'next', text: 'Scroll', title: 'Scroll: the song slides past', level: 3 },
      { id: 'page', ico: 'list', text: 'Page', title: 'Page: lines down the page, like a songbook', level: 3 },
      { id: 'focus', ico: 'fit', text: 'Focus', title: 'Focus: a few bars, very large, to read from across the room', level: 3 },
    ],
    (id) => setPref('layout', id)
  );
  const toggle = (key, ico, text, title) => {
    const b = tool({ ico, text, title, onClick: () => setPref(key, !prefs[key]), pressed: !!prefs[key] });
    b.dataset.pref = key;
    return b;
  };
  const followBtn = toggle('follow', 'target', 'Follow', 'Follow the song as it plays. Off: look around without moving the song');
  // 4.74: what's on show sits behind one button, so the row stays on one line
  const showBtn = tool({ ico: 'eye', text: 'Show', title: 'Lyrics, chord names, chord shapes, fingers and which string is on top', level: 2, onClick: (e) => showSwitches(e) });
  showBtn.insertAdjacentHTML('beforeend', icon('chevron'));
  showBtn.setAttribute('aria-haspopup', 'menu');
  function showSwitches(e) {
    const r = showBtn.getBoundingClientRect();
    const row = (key, label, ico) => ({ label, icon: ico, keep: true, hint: () => (prefs[key] ? '✓' : ''), onClick: () => setPref(key, !prefs[key]) });
    showMenu(r.left, r.bottom + 4, [row('lyrics', 'Lyrics', 'mic'), row('chordNames', 'Chord names', 'chords'), row('shapes', 'Chord shapes', 'grid'), row('fingers', 'Fingers', 'hand'), '-', row('lowTop', 'Low E on top', 'sortUp')]);
    e.stopPropagation();
  }
  const clickBtn = toggle('click', 'metronome', 'Click', 'A metronome tick on every beat');
  const playAlongBtn = tool({ ico: 'guitar', text: 'Play along', title: '', onClick: () => togglePlayAlong(), pressed: false });
  const copyBtn = tool({ ico: 'copy', title: 'Copy as text: the picked bars, or the whole part, as text tab', onClick: () => copyText() });
  const markBtn = tool({ ico: 'flag', title: 'Marker: drop one where the song is (K)', onClick: (e) => dropMarker(e.clientX, e.clientY + 20) });
  const capoBtn = h('button.sv-capo', { type: 'button', hidden: true });
  const zOut = tool({ ico: 'zoomOut', title: 'Zoom out (−)', onClick: () => zoom(-1) });
  const zIn = tool({ ico: 'zoomIn', title: 'Zoom in (+)', onClick: () => zoom(1) });
  const roomBtn = room.button('tab');
  const optBtn = tool({ ico: 'sliders', title: 'Tab options' });
  const bar = toolRow('Tab tools');
  bar.classList.add('tab-bar');
  bar.append(
    group(layoutSeg),
    group(followBtn, showBtn),
    group(clickBtn, playAlongBtn, markBtn, copyBtn),
    h('span.grow'),
    group(capoBtn, zOut, zIn, roomBtn, optBtn)
  );

  const sectionsBar = h('div.tab-sections', { title: 'Click a section to jump there. Double-click to repeat it, Shift+click to repeat several.' });
  // the repeat (one or several sections, its own speed), shared with the highway
  const repeat = stage.repeat || null;
  const repRow = repeat ? h('div.tab-rep-row', null, createRepeatBar(repeat, stage.engine, { cls: 'tab-rep-bar' })) : null;
  const shapes = h('div.sv-shapes', { hidden: true, 'aria-label': 'Chords coming up' });
  const main = h('div.tab-main');
  const canvas = h('canvas.tab-canvas', { 'aria-label': 'Tablature. Drag to loop, click to go there.' });
  const msg = h('div.tab-msg', { hidden: true });
  // the little bar that floats by what you picked
  const floatLoop = tool({ ico: 'loop', text: 'Loop', title: 'Repeat the picked bars, or stop repeating', level: 3, onClick: () => toggleSelLoop(), pressed: true });
  const float = h(
    'div.sv-float',
    { hidden: true, role: 'toolbar', 'aria-label': 'What you picked' },
    floatLoop,
    tool({ ico: 'play', text: 'Play from here', title: 'Play from the start of what you picked', level: 3, onClick: () => playFrom() }),
    tool({ ico: 'copy', text: 'Copy', title: 'Copy what you picked as text tab', level: 3, onClick: () => copyText() }),
    tool({ ico: 'x', text: 'Clear', title: 'Forget what you picked and stop repeating', level: 3, onClick: () => clearSel() })
  );
  main.append(canvas, msg, float);
  const foot = h('div.tab-foot');
  host.append(bar, sectionsBar, ...(repRow ? [repRow] : []), shapes, main, foot);
  if (repeat) repeat.addEventListener('change', () => markLoop());

  // 4.2: the tuner is the Tuner tab in the right panel (nowpanel.js), never over the tab
  const toggleTuner = () => window.dispatchEvent(new CustomEvent('stagehand:tab-tuner'));
  const tunerShowing = () => !!document.querySelector('.np-tuner') && document.querySelector('.np-tuner').isConnected;
  document.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'u' || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    const shown = (el) => !!el && el.isConnected && (el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0);
    if (!shown(host)) return; // the tab view isn't showing
    if (shown(document.querySelector('.highway'))) return; // the highway has its own tuner on U
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    e.preventDefault();
    toggleTuner();
  });
  const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

  // ------------------------------------------------------------- pointer --
  // 4.74: drag across the tab to loop whole bars (Alt: exactly what you dragged). The strip above the staff still drags
  // the song along, as dragging the tab used to.
  const songEnd = () => Math.max(V.tab ? V.tab.length || 0 : 0, stage.engine.duration || 0);
  const clampT = (t) => Math.max(0, Math.min(songEnd() || t, t));
  const rowAt = (y) => V.rows.find((r) => y >= r.y0 && y < r.y1) || null;
  function timeAt(x, y) {
    const row = rowAt(y);
    if (!row || !V.tab || x < V.gutter) return null;
    const t = row.t0 + (x - row.x0) / row.pps;
    return clampT(row.paged ? Math.max(row.t0, Math.min(row.t1, t)) : t);
  }
  // a click lands on the note under it (if there's one close), a moment before
  function noteNear(t) {
    const notes = V.tab ? [...(V.tab.notes || []), ...(V.tab.chordEvents || [])] : [];
    let best = null;
    for (const n of notes) {
      const d = Math.abs(n.t - t);
      if (d < 0.25 && (!best || d < Math.abs(best.t - t))) best = n;
    }
    return best ? best.t : t;
  }
  const bars = () => barTimes(V.tab, songEnd());
  function barsAround(a, b) {
    const B = bars();
    let lo = 0;
    while (lo < B.length - 2 && B[lo + 1] <= a + 0.01) lo++;
    let hi = lo + 1;
    while (hi < B.length - 1 && B[hi] < b - 0.01) hi++;
    return { start: lo === 0 ? Math.min(B[0], a) : B[lo], end: B[hi], label: hi - lo > 1 ? `Bars ${lo + 1}–${hi}` : `Bar ${lo + 1}` };
  }
  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const flagAt = (p) => V.flags.find((f) => p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y && p.y <= f.y + f.h);
  const drag = { mode: null, x: 0, t: 0, at: 0, moved: false, pps: 190 };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !V.tab) return;
    const p = local(e);
    const row = rowAt(p.y);
    const t = timeAt(p.x, p.y);
    if (t === null) return;
    drag.moved = false;
    drag.x = e.clientX;
    drag.t = t;
    drag.pps = row.pps;
    drag.at = prefs.follow ? stage.engine.position : V.freeT;
    drag.mode = !row.paged && p.y < row.top - 14 ? 'pan' : 'select';
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = local(e);
    if (!drag.mode) {
      const row = rowAt(p.y);
      canvas.style.cursor = !V.tab || timeAt(p.x, p.y) === null ? '' : flagAt(p) ? 'pointer' : !row.paged && p.y < row.top - 14 ? 'grab' : 'text';
      return;
    }
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 5) return;
    drag.moved = true;
    if (drag.mode === 'pan') {
      canvas.style.cursor = 'grabbing';
      look(drag.at - dx / drag.pps);
      return;
    }
    const t = timeAt(p.x, p.y);
    if (t === null) return;
    const a = Math.min(drag.t, t);
    const b = Math.max(drag.t, t);
    V.sel = e.altKey ? { start: a, end: Math.max(b, a + 0.2), label: '' } : barsAround(a, b);
    draw(true);
  });
  const endDrag = (e) => {
    if (!drag.mode) return;
    const mode = drag.mode;
    drag.mode = null;
    canvas.style.cursor = '';
    if (e.type === 'pointercancel') return;
    if (drag.moved) {
      if (mode === 'select' && V.sel) loopSel();
      return;
    }
    const p = local(e);
    const flag = flagAt(p);
    if (flag) return stage.seek(flag.m.t);
    const t = timeAt(p.x, p.y);
    if (t !== null) stage.seek(Math.max(0, noteNear(t) - 0.4));
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('dblclick', (e) => {
    if (!V.tab) return;
    const p = local(e);
    const t = timeAt(p.x, p.y);
    if (t === null || flagAt(p)) return;
    V.sel = barsAround(t, t + 0.02);
    loopSel();
    stage.seek(V.sel.start);
  });
  canvas.addEventListener('contextmenu', (e) => {
    const f = flagAt(local(e));
    if (!f || !V.song) return;
    e.preventDefault();
    markerMenu(V.song.id, f.m, e.clientX, e.clientY, (t) => stage.seek(t));
  });
  /** Moves what you're looking at: the song when Follow is on, only the page when it's off. */
  function look(t) {
    if (prefs.follow) stage.seek(clampT(t));
    else {
      V.freeT = clampT(t);
      draw(true);
    }
  }
  canvas.addEventListener('wheel', (e) => {
    if (!V.tab) return;
    e.preventDefault();
    if (e.ctrlKey) return zoom(e.deltaY < 0 ? 1 : -1);
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const px = e.deltaMode === 1 ? d * 30 : d;
    const from = prefs.follow ? stage.engine.position : V.freeT;
    if (prefs.layout !== 'scroll') {
      // a wheel notch moves a line
      const lines = pages(geometry());
      const cur = lineOf(lines, from);
      const next = lines[Math.max(0, Math.min(lines.length - 1, cur + (px > 0 ? 1 : -1)))];
      if (next) look(next.t0 + 0.001);
      return;
    }
    look(from + px / (V.rows[0] ? V.rows[0].pps : 190));
  }, { passive: false });

  // ----------------------------------------------------------- the picked --
  const loopIsSel = () => {
    const l = stage.getLoop && stage.getLoop();
    return !!(l && V.sel && Math.abs(l.start - V.sel.start) < 0.05 && Math.abs(l.end - V.sel.end) < 0.05);
  };
  function loopSel() {
    if (!V.sel) return;
    did('repeat');
    stage.setLoop({ start: V.sel.start, end: V.sel.end, label: V.sel.label || undefined });
    draw(true);
  }
  function toggleSelLoop() {
    V.keepSel = true;
    if (loopIsSel()) stage.setLoop(null);
    else loopSel();
    V.keepSel = false;
    draw(true);
  }
  function playFrom() {
    if (!V.sel) return;
    stage.seek(V.sel.start);
    if (!stage.engine.playing) stage.toggle();
  }
  function clearSel() {
    if (loopIsSel()) stage.setLoop(null);
    V.sel = null;
    draw(true);
  }
  async function copyText() {
    const tab = V.tab;
    if (!tab) return;
    const range = V.sel || (stage.getLoop && stage.getLoop());
    const part = V.parts.find((p) => p.id === tab.id) || {};
    const text = tabText(tab, { from: range ? range.start : 0, to: range ? range.end : Infinity, fromCapo: prefs.capoCount === 'capo', title: V.song.title, artist: V.song.artist, tuning: part.tuningName });
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: range ? `Copied ${(range.label || 'what you picked').toLowerCase()} as text` : 'Copied the whole part as text', message: 'Paste it into any notes or message.', kind: 'ok', timeout: 2800 });
    } catch (_) {
      toast({ title: 'Couldn’t copy', message: 'Windows didn’t let Stagehand use the clipboard. Try again.', kind: 'err' });
    }
  }

  // --------------------------------------------------------------- tools --
  optBtn.onclick = (e) => {
    const r = optBtn.getBoundingClientRect();
    showMenu(
      r.right,
      r.bottom + 4,
      [
        { label: tunerShowing() ? 'Hide the tuner' : 'Tuner', icon: 'tuning', hint: 'U', onClick: toggleTuner },
        '-',
        { heading: true, label: 'Keys' },
        { label: 'Play or pause', hint: 'Space', onClick: () => stage.toggle() },
        { label: 'Back or ahead 5 seconds', hint: '← →' },
        { label: 'Repeat this section', hint: 'L', onClick: () => stage.toggleSectionLoop && stage.toggleSectionLoop() },
        { label: 'Slower or faster', hint: '[ ]' },
        { label: 'Zoom out or in', hint: '− +' },
        { label: 'Drop a marker', hint: 'K' },
        { label: 'The highway', hint: 'H', onClick: () => stage.openHighway && stage.openHighway() },
      ],
      { align: 'right' }
    );
    e.stopPropagation();
  };
  capoBtn.onclick = (e) => {
    const r = capoBtn.getBoundingClientRect();
    const check = (on) => (on ? '✓' : '');
    showMenu(
      r.right,
      r.bottom + 4,
      [
        { heading: true, label: 'Fret numbers' },
        { label: 'From the capo, as printed tabs do', hint: check(prefs.capoCount === 'capo'), onClick: () => setPref('capoCount', 'capo') },
        { label: 'The guitar’s own frets', hint: check(prefs.capoCount !== 'capo'), onClick: () => setPref('capoCount', 'guitar') },
      ],
      { align: 'right' }
    );
    e.stopPropagation();
  };
  function togglePlayAlong() {
    if (!stage.stems().length) return;
    prefs.playAlong = !prefs.playAlong;
    savePrefs();
    applyPlayAlong();
    renderBar();
    renderFoot();
  }

  function setPref(k, v) {
    if (k === 'follow' && !v) V.freeT = stage.engine.position;
    prefs[k] = v;
    savePrefs();
    if (k === 'click') click.turn(v);
    V.shapeKey = '';
    renderBar();
    renderShapes(stage.engine.position);
    draw(true);
  }

  function zoom(dir) {
    prefs.zoom = dir === 0 ? 1 : Math.max(0.5, Math.min(2.5, prefs.zoom * (dir > 0 ? 1.2 : 1 / 1.2)));
    savePrefs();
    draw(true);
  }

  // the metronome ticks on the song's own beats (clicktrack.js, as on the highway)
  const click = createClickTrack({ engine: stage.engine, beats: () => V.tab && V.tab.beats, tickAt: (at, strong) => pianoSound.tickAt(at, strong) });
  click.turn(prefs.click);

  // ------------------------------------------------------------- data --
  function instrument() {
    return V.tab && V.tab.type === 'bass' ? 'bass' : 'guitar';
  }

  function applyPlayAlong() {
    const on = V.visible && prefs.playAlong && stage.stems().length > 0 && V.tab;
    stage.engine.setPlayAlong(on ? instrument() : null);
    if (on) stage.setMode('stems');
  }

  async function setSong(song) {
    click.stop();
    V.sel = null;
    V.runs = [];
    V.shapeKey = '';
    V.song = song;
    V.tab = null;
    V.parts = [];
    V.error = null;
    if (!song) return render();
    if (!V.visible) return render();
    await loadParts();
  }

  async function loadParts() {
    const song = V.song;
    if (!song) return;
    V.loading = true;
    render();
    try {
      V.parts = await api.tab.list(song.id);
      if (V.song !== song) return;
      const pick = V.parts.find((p) => p.type === prefs.part && !p.bonus) || V.parts.find((p) => p.type === prefs.part) || V.parts.find((p) => (prefs.part === 'lead' ? p.type === 'combo' : false)) || V.parts[0];
      if (!pick) {
        V.error = 'This song has no guitar or bass part to show.';
        V.loading = false;
        return render();
      }
      await loadPart(pick.id, { remember: false });
    } catch (err) {
      V.error = err.message;
      V.loading = false;
      render();
    }
  }

  async function loadPart(id, { remember = true } = {}) {
    const song = V.song;
    V.loading = true;
    V.error = null;
    render();
    try {
      const tab = await api.tab.load(song.id, id);
      if (V.song !== song) return;
      V.tab = tab;
      tab.allNotes = buildEvents(tab);
      tab.lyrics = tab.lyrics || [];
      indexChords(tab);
      V.sel = null;
      V.freeT = 0;
      if (remember) {
        prefs.part = tab.type === 'combo' ? 'lead' : tab.type;
        savePrefs();
      }
      V.toneKey = null;
      if (rig.on) applySongToneChoice();
      applyPlayAlong();
    } catch (err) {
      V.error = err.message;
    }
    V.loading = false;
    render();
  }

  function followsSong() {
    const st = V.tab && V.tab.songTones;
    if (!st || !V.song) return false;
    return (songToneChoice[V.song.id] || 'song') === 'song';
  }

  /** The song's tone at time t (its base tone before the first switch). */
  function songToneAt(t) {
    const st = V.tab && V.tab.songTones;
    if (!st) return null;
    let key = st.base;
    for (const c of st.changes) {
      if (c.t <= t + 0.02) key = c.key;
      else break;
    }
    return st.tones.find((x) => x.key === key) || st.tones[0];
  }

  /** Puts the rig on this song's chosen tone (its own, or the preset picked for it). */
  function applySongToneChoice() {
    if (!V.tab) return;
    if (V.tab.songTones && rig.on) rig.prepareTones(V.tab.songTones.tones);
    const kind = V.tab.type === 'bass' ? 'bass' : 'guitar';
    const choice = V.song ? songToneChoice[V.song.id] : null;
    if (followsSong()) {
      const tone = songToneAt(stage.engine.position);
      V.toneKey = tone ? tone.key : null;
      rig.setSongTone(tone);
    } else if (choice && choice !== 'song' && rig.findTone(choice)) {
      if (rig.mode === 'song' || rig.toneId !== choice) rig.setTone(choice);
    } else if (rig.mode === 'song') rig.setTone(kind === 'bass' ? 'bass-clean' : 'crunch');
  }

  /** The chords in order (one per change), and which finger frets what where the song says. */
  function indexChords(tab) {
    V.runs = [];
    V.fingers = new Map();
    V.shapeKey = '';
    let prev = null;
    for (const ce of tab.chordEvents || []) {
      if (!prev || prev.chord !== ce.chord || ce.t - prev.t >= 2.5) V.runs.push({ t: ce.t, chord: ce.chord });
      prev = ce;
    }
    const key = (t, s) => `${t}|${s}`;
    const chordFingers = (c, s, f) => {
      const ch = (tab.chords || [])[c];
      return ch && ch.fingers && ch.frets && ch.frets[s] === f ? ch.fingers[s] : -1;
    };
    for (const ce of tab.chordEvents || []) for (const x of ce.strings) V.fingers.set(key(ce.t, x.s), chordFingers(ce.chord, x.s, x.f));
    const shapesAt = tab.handShapes || [];
    let i = 0;
    for (const n of tab.notes || []) {
      while (i < shapesAt.length && shapesAt[i].end <= n.t) i++;
      const hs = shapesAt[i];
      if (hs && n.t >= hs.start - 0.01) V.fingers.set(key(n.t, n.s), chordFingers(hs.chord, n.s, n.f));
    }
  }

  /** Flattens single notes and chord notes into one time-sorted list for drawing. */
  function buildEvents(tab) {
    const out = [];
    for (const n of tab.notes) out.push({ ...n, chord: -1 });
    let prevChord = -2;
    let prevT = -10;
    for (const ce of tab.chordEvents) {
      const same = ce.chord === prevChord && ce.t - prevT < 2.5;
      for (const sn of ce.strings) out.push({ ...sn, t: ce.t, sus: sn.sus !== undefined ? sn.sus : ce.sus, chord: ce.chord, chordHead: false });
      out.push({ t: ce.t, chordLabel: same ? null : (tab.chords[ce.chord] || {}).name || '', chordSpan: ce.strings.map((x) => x.s), chord: ce.chord, s: -1 });
      prevChord = ce.chord;
      prevT = ce.t;
    }
    out.sort((a, b) => a.t - b.t || a.s - b.s);
    return out;
  }

  // ---------------------------------------------------------- drawing --
  let W = 0;
  let H = 0;
  let dpr = 1;
  const ctx = canvas.getContext('2d');
  let lineCache = null;
  let lineKey = '';

  function resize() {
    const r = main.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    W = Math.max(100, Math.floor(r.width));
    H = Math.max(80, Math.floor(r.height));
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    draw(true);
  }
  new ResizeObserver(() => V.visible && resize()).observe(main);

  const GUTTER = 46;
  function geometry() {
    const tab = V.tab;
    const n = tab.strings;
    const lyrics = prefs.lyrics && tab.lyrics.length > 0;
    V.gutter = GUTTER;
    if (prefs.layout === 'page') {
      const tight = n === 4 ? 25 : 21;
      const base = 82 + (lyrics ? 52 : 30);
      const rows = Math.max(1, Math.floor((H - 8) / (base + tight * (n - 1))));
      // the lines share any height left over
      const gap = Math.max(tight, Math.min(tight + 13, ((H - 8) / rows - base) / (n - 1)));
      return { k: 1, gap, sysH: base + gap * (n - 1), rows, lyrics, pps: 190 * prefs.zoom };
    }
    if (prefs.layout === 'focus') {
      // a few bars filling the width, as large as the height allows
      const room = H - 110 - (lyrics ? 50 : 20);
      const gap = Math.max(24, Math.min(n === 4 ? 100 : 72, (room * 0.72) / (n - 1)));
      const k = Math.max(1.25, Math.min(2.2, gap / 30));
      return { k, gap, lyrics, per: Math.max(1, Math.min(4, Math.round((W < 760 ? 1.4 : 2.2) / prefs.zoom))) };
    }
    const top = 104; // (room for the names above, and the little bar when you pick bars)
    const bottom = lyrics ? 58 : 34;
    const gap = Math.max(16, Math.min(n === 4 ? 62 : 50, (H - top - bottom) / (n - 1)));
    const used = gap * (n - 1);
    const staffTop = Math.max(top, Math.round((H - bottom - used + top) / 2) - 8);
    return { k: 1, gap, staffTop, lyrics, pps: 190 * prefs.zoom };
  }

  /** Bars packed into lines: by width for pages, a fixed few for Focus. */
  function pages(g) {
    const key = `${W}|${prefs.layout}|${prefs.zoom}|${V.tab.id}|${g.per || 0}|${Math.round(songEnd())}`;
    if (key === lineKey && lineCache) return lineCache;
    const bar = bars();
    const first = V.tab.beats.length ? V.tab.beats[0].t : 0;
    if (first < bar[0]) bar[0] = first;
    const lines = [];
    let i = 0;
    while (i < bar.length - 1) {
      let j = i + 1;
      if (prefs.layout === 'focus') j = Math.min(bar.length - 1, i + g.per);
      else while (j + 1 < bar.length && (bar[j + 1] - bar[i]) * g.pps <= W - GUTTER - 16) j++;
      lines.push({ t0: bar[i], t1: bar[j] });
      i = j;
    }
    lineKey = key;
    lineCache = lines;
    return lines;
  }
  const lineOf = (lines, t) => {
    const i = lines.findIndex((l) => t >= l.t0 && t < l.t1);
    if (i >= 0) return i;
    return t < (lines[0] || { t0: 0 }).t0 ? 0 : Math.max(0, lines.length - 1);
  };

  function draw(force) {
    if (force) V.dirty = true;
    if (!V.visible) return;
    if (!V.raf) V.raf = requestAnimationFrame(frame);
  }

  function frame() {
    V.raf = 0;
    if (!V.visible) return;
    // hidden under the full-screen highway: don't paint, just check back now and then
    if (document.getElementById('app').classList.contains('under-highway')) {
      click.stop(); // the highway has its own
      setTimeout(() => draw(true), 300);
      return;
    }
    const t = stage.engine.position;
    const live = stage.engine.playing;
    // on another page nobody sees it: the tones still follow the song, the picture waits
    const seen = store.page === 'now';
    if (seen) {
      paint(t);
      updateSections(t);
      renderShapes(t);
      click.frame();
    } else click.stop();
    if (rig.on && followsSong() && rig.mode === 'song') {
      const tone = songToneAt(t);
      if (tone && tone.key !== V.toneKey) {
        V.toneKey = tone.key;
        rig.setSongTone(tone);
      }
    }
    if (seen) updateFootLevels();
    if (live || rig.on || V.dirty) {
      V.dirty = false;
      if (live || rig.on) V.raf = requestAnimationFrame(frame);
    }
  }

  function paint(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);
    V.rows = [];
    V.flags = [];
    const tab = V.tab;
    if (!tab || V.loading || V.error) return placeFloat();
    const g = geometry();
    const viewT = prefs.follow ? t : V.freeT;
    if (prefs.layout === 'scroll') {
      const playX = GUTTER + Math.min(260, (W - GUTTER) * 0.24);
      const t0 = viewT - (playX - GUTTER) / g.pps;
      const t1 = t0 + (W - GUTTER) / g.pps;
      const X = (time) => playX + (time - viewT) * g.pps;
      V.rows.push({ y0: 0, y1: H, top: g.staffTop, bottom: g.staffTop + g.gap * (tab.strings - 1), x0: GUTTER, t0, t1, pps: g.pps });
      drawSystem({ t0, t1, x0: GUTTER, x1: W, X, staffTop: g.staffTop, gap: g.gap, k: g.k, t, lyrics: g.lyrics, playhead: true });
      drawStringNames(g, [g.staffTop]);
    } else {
      const lines = pages(g);
      const cur = lineOf(lines, viewT);
      const tops = [];
      const one = (line, staffTop, gap, k, y0, y1, dim) => {
        const x0 = GUTTER + 22 * k;
        const pps = prefs.layout === 'focus' ? (W - x0 - 18) / Math.max(0.2, line.t1 - line.t0) : g.pps;
        const x1 = x0 + (line.t1 - line.t0) * pps;
        const X = (time) => x0 + (time - line.t0) * pps;
        V.rows.push({ y0, y1, top: staffTop, bottom: staffTop + gap * (tab.strings - 1), x0, t0: line.t0, t1: line.t1, pps, paged: true });
        drawSystem({ t0: line.t0, t1: line.t1, x0, x1, X, staffTop, gap, k, t, lyrics: g.lyrics, playhead: t >= line.t0 && t < line.t1, dim });
        tops.push(staffTop);
      };
      if (prefs.layout === 'page') {
        // the line you're on stays on top; the ones below let you read ahead
        for (let r = 0; r < g.rows && cur + r < lines.length; r++) {
          const top = 4 + r * g.sysH;
          one(lines[cur + r], top + 74, g.gap, 1, top, top + g.sysH, r > 0);
          if (r > 0) {
            ctx.fillStyle = 'rgba(98, 86, 71, 0.6)';
            ctx.fillRect(12, top - 3, W - 24, 1);
          }
        }
        drawStringNames(g, tops);
      } else {
        const used = g.gap * (tab.strings - 1);
        const head = 66 * g.k;
        const tail = (g.lyrics ? 52 : 30) * g.k;
        const nextGap = Math.min(22, g.gap * 0.45);
        const nextH = 56 + nextGap * (tab.strings - 1);
        const withNext = lines[cur + 1] && H > head + used + tail + nextH + 10;
        const staffTop = Math.max(head, (H - (used + tail + (withNext ? nextH : 0)) + head) / 2 - head / 3);
        one(lines[cur], staffTop, g.gap, g.k, 0, withNext ? H - nextH : H, false);
        drawStringNames(g, [staffTop]);
        if (withNext) {
          const top = H - nextH + 30;
          ctx.fillStyle = 'rgba(98, 86, 71, 0.6)';
          ctx.fillRect(12, H - nextH, W - 24, 1);
          ctx.font = `800 11px ${FONT}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillStyle = C.ink3;
          ctx.fillText('NEXT', GUTTER + 10, H - nextH + 15);
          one(lines[cur + 1], top, nextGap, 1, H - nextH, H, true);
          drawStringNames({ gap: nextGap, k: 1 }, [top]);
        }
      }
    }
    placeFloat();
  }

  function yOf(s, staffTop, gap) {
    const n = V.tab.strings;
    return staffTop + (prefs.lowTop ? s : n - 1 - s) * gap;
  }

  function drawStringNames(g, tops) {
    const tab = V.tab;
    const names = tab.type === 'bass' ? BASS_NAMES : GUITAR_NAMES;
    // counted from the capo, the strings keep the names they have without one
    const off = prefs.capoCount === 'capo' ? tab.capo || 0 : 0;
    const opens = openStrings(tab).map((m) => m - off);
    const k = g.k || 1;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(98, 86, 71, 0.85)';
    ctx.font = `800 ${Math.round(12 * Math.min(1.5, k))}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const top of tops) {
      for (let s = 0; s < tab.strings; s++) {
        const y = yOf(s, top, g.gap);
        ctx.fillStyle = STRING_COLORS[s];
        const changed = opens[s] !== (tab.type === 'bass' ? [28, 33, 38, 43] : [40, 45, 50, 55, 59, 64])[s];
        ctx.fillText(changed ? noteName(opens[s]) : s === 5 ? 'e' : names[s], GUTTER / 2, y);
      }
    }
    ctx.restore();
  }

  /** The fret as shown: counted from the capo, as printed tabs do, or the guitar's own. */
  const shownFret = (f) => (V.tab.capo && prefs.capoCount === 'capo' && f > 0 ? Math.max(0, f - V.tab.capo) : f);

  function drawSystem({ t0, t1, x0, x1, X, staffTop, gap, k, t, lyrics, playhead, dim }) {
    const tab = V.tab;
    const n = tab.strings;
    const right = Math.min(W, Math.max(x1, x0));
    const staffBottom = staffTop + gap * (n - 1);
    const base = dim ? 0.8 : 1;
    const font = (weight, size, style = '') => `${style} ${weight} ${Math.round(size * k)}px ${FONT}`.trim();
    ctx.save();
    // the strings' names sit left of x0: nothing is painted over them
    ctx.beginPath();
    ctx.rect(x0 - (x0 > GUTTER ? 8 : 0), staffTop - 68 * k, right - x0 + 16, staffBottom - staffTop + 140 * k);
    ctx.clip();
    ctx.globalAlpha = base;

    // what you picked, and the stretch that repeats
    const loop = stage.getLoop ? stage.getLoop() : null;
    for (const [a, strong] of [[loop, false], [V.sel, true]]) {
      if (!a || a.end < t0 || a.start > t1) continue;
      const xa = X(Math.max(a.start, t0));
      const xb = X(Math.min(a.end, t1));
      ctx.fillStyle = strong ? 'rgba(255, 181, 71, 0.17)' : 'rgba(255, 181, 71, 0.08)';
      ctx.fillRect(xa, staffTop - 16 * k, xb - xa, staffBottom - staffTop + 32 * k);
      ctx.fillStyle = C.tungsten;
      for (const [edge, dir] of [[a.start, 1], [a.end, -1]]) {
        if (edge < t0 || edge > t1) continue;
        const x = Math.round(X(edge));
        ctx.fillRect(x - 1.5, staffTop - 16 * k, 3, staffBottom - staffTop + 32 * k);
        ctx.fillRect(x - 1.5, staffTop - 16 * k, dir * 9, 3);
        ctx.fillRect(x - 1.5, staffBottom + 16 * k - 3, dir * 9, 3);
      }
    }

    // beats and bars
    const bi = lowerBound(tab.beats, t0 - 0.01);
    let barNo = 0;
    for (let i = 0; i < bi; i++) if (tab.beats[i].m >= 0) barNo++;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    for (let i = bi; i < tab.beats.length && tab.beats[i].t <= t1 + 0.01; i++) {
      const b = tab.beats[i];
      const x = Math.round(X(b.t)) + 0.5;
      if (b.m >= 0) {
        barNo++;
        ctx.fillStyle = C.bar;
        ctx.fillRect(x - 0.5, staffTop - 6, 1.5, staffBottom - staffTop + 12);
        ctx.fillStyle = C.barNum;
        ctx.font = font(700, 10);
        ctx.fillText(String(barNo), x + 4, staffTop - 8 * k);
      } else {
        ctx.fillStyle = C.beat;
        ctx.fillRect(x - 0.5, staffTop, 1, staffBottom - staffTop);
      }
    }
    // section names
    ctx.font = font(800, 11);
    for (const sec of tab.sections) {
      if (sec.start > t1 || sec.end < t0) continue;
      const label = prettySection(sec.name).toUpperCase();
      const x = Math.max(x0 + 4, X(sec.start) + 2);
      const w = ctx.measureText(label).width + 14;
      if (sec.start < t0 && x + w > X(sec.end) - 4) continue;
      ctx.fillStyle = 'rgba(241, 206, 104, 0.16)';
      roundRect(ctx, x, staffTop - 63 * k, w, 17 * k, 2);
      ctx.fill();
      ctx.fillStyle = C.tungstenHi;
      ctx.fillText(label, x + 7, staffTop - 51 * k);
    }
    // tone switches
    const st = tab.songTones;
    if (st && st.changes.length) {
      ctx.font = font(600, 11, 'italic');
      for (const c of st.changes) {
        if (c.t < t0 - 1 || c.t > t1) continue;
        const tone = st.tones.find((x) => x.key === c.key);
        const x = X(c.t);
        ctx.fillStyle = 'rgba(51, 200, 224, 0.85)';
        ctx.fillRect(Math.round(x), staffTop - 40 * k, 1.5, 10 * k);
        ctx.fillText(`Tone: ${tone ? tone.name : c.key}`, x + 5, staffTop - 32 * k);
      }
    }
    // your markers
    if (V.song) {
      ctx.font = font(800, 11);
      for (const m of markers.list(V.song.id)) {
        if (m.t < t0 || m.t > t1) continue;
        const x = Math.round(X(m.t));
        const w = ctx.measureText(m.name).width + 12 * k;
        const y = staffTop - 47 * k;
        ctx.fillStyle = '#f1ce68';
        ctx.fillRect(x - 1, y, 2, staffTop - y - 4);
        roundRect(ctx, x, y, w, 16 * k, 2);
        ctx.fill();
        ctx.fillStyle = '#191714';
        ctx.fillText(m.name, x + 6 * k, y + 12 * k);
        V.flags.push({ x: x - 3, y, w: w + 6, h: 16 * k, m });
      }
    }
    // strings
    for (let s = 0; s < n; s++) {
      const y = Math.round(yOf(s, staffTop, gap)) + 0.5;
      ctx.fillStyle = STRING_COLORS[s] + '52';
      ctx.fillRect(x0, y - 0.5, right - x0, (n === 4 ? 2 : 1.25) * Math.min(1.8, k));
    }

    const ev = tab.allNotes;
    let i = lowerBound(ev, t0 - 4);
    const techRow = staffBottom + 22 * k;
    const items = [];
    for (; i < ev.length && ev[i].t <= t1 + 0.05; i++) {
      const e = ev[i];
      const x = X(e.t);
      if (e.s < 0) {
        if (x < x0 - 40) continue;
        // chord bracket + name
        const ys = e.chordSpan.map((s) => yOf(s, staffTop, gap));
        const ya = Math.min(...ys);
        const yb = Math.max(...ys);
        const past = e.t < t - 0.15;
        ctx.fillStyle = past ? 'rgba(236, 238, 246, 0.03)' : 'rgba(236, 238, 246, 0.08)';
        roundRect(ctx, x - 15 * k, ya - 14 * k, 30 * k, yb - ya + 28 * k, 8);
        ctx.fill();
        if (e.chordLabel !== null && prefs.chordNames) {
          // near the capo: the shape your hand makes, and what it sounds like beside it
          const { name, sounds } = chordText(tab, e.chord);
          if (name) {
            ctx.font = font(850, 15);
            ctx.textAlign = 'left';
            const lx = x - ctx.measureText(name).width / 2;
            ctx.fillStyle = past ? C.ink3 : sounds ? COPPER : C.tungstenHi;
            ctx.fillText(name, lx, staffTop - 20 * k);
            const w = ctx.measureText(name).width;
            if (sounds) {
              ctx.font = font(600, 10);
              ctx.fillStyle = C.ink3;
              ctx.fillText(`sounds ${sounds}`, lx + w + 5, staffTop - 20 * k);
            }
          }
        }
        continue;
      }
      if (X(e.t + (e.sus || 0)) < x0 - 20) continue;
      items.push(e);
    }
    // sustains, slides, vibrato and bends under the notes
    ctx.lineCap = 'round';
    for (const e of items) {
      const x = X(e.t);
      const y = yOf(e.s, staffTop, gap);
      const col = STRING_COLORS[e.s];
      const past = e.t + (e.sus || 0) < t - 0.05;
      if (!(e.sus > 0.05)) continue;
      const xe = X(e.t + e.sus);
      ctx.globalAlpha = base * (past ? 0.28 : 0.65);
      ctx.strokeStyle = col;
      ctx.lineWidth = (e.bend || e.vibrato || e.slideTo !== undefined ? 3 : 5) * k;
      ctx.beginPath();
      if (e.slideTo !== undefined || e.slideUnpitchTo !== undefined) {
        const to = e.slideTo !== undefined ? e.slideTo : e.slideUnpitchTo;
        const dy = Math.max(-gap * 0.45, Math.min(gap * 0.45, (e.f - to) * 3));
        ctx.moveTo(x + 12 * k, y);
        ctx.lineTo(xe, y + dy);
      } else if (e.vibrato) {
        ctx.moveTo(x + 12 * k, y);
        for (let xx = x + 12 * k; xx < xe; xx += 2) ctx.lineTo(xx, y + Math.sin((xx - x) / (4 * k)) * 3.5 * k);
      } else if (e.bend) {
        const rise = Math.min(gap * 0.85, (9 + e.bend * 9) * k);
        const xr = x + Math.min(xe - x, 40 * k);
        ctx.moveTo(x + 12 * k, y);
        ctx.quadraticCurveTo(xr, y, xr, y - rise);
        ctx.lineTo(xr - 4 * k, y - rise + 5 * k);
        ctx.moveTo(xr, y - rise);
        ctx.lineTo(xr + 4 * k, y - rise + 5 * k);
        ctx.moveTo(xr, y);
        ctx.lineTo(xe, y);
      } else {
        ctx.moveTo(x + 12 * k, y);
        ctx.lineTo(xe, y);
      }
      ctx.stroke();
      ctx.globalAlpha = base;
    }
    // notes
    ctx.textBaseline = 'middle';
    const techLabels = [];
    const lastOn = {};
    let pm = null; // a run of palm-muted notes: one "P.M." and a dashed line over them
    const pms = [];
    for (const e of items) {
      const x = X(e.t);
      if (e.palmMute) {
        if (pm && e.t - pm.last < 1.2) {
          pm.last = e.t;
          pm.x1 = x;
        } else pms.push((pm = { x0: x, x1: x, last: e.t, past: e.t < t }));
      } else if (pm && e.t > pm.last + 0.02) pm = null;
      if (x < x0 - 30 || x > right + 30) continue;
      const y = yOf(e.s, staffTop, gap);
      const col = STRING_COLORS[e.s];
      const now = e.t <= t + 0.03 && t < e.t + Math.max(0.12, e.sus || 0);
      const past = !now && e.t < t;
      let txt = e.mute ? '×' : String(shownFret(e.f));
      if (e.harmonic) txt = `<${shownFret(e.f)}>`;
      ctx.font = font(800, 13);
      ctx.textAlign = 'center';
      const w = Math.max(22 * k, ctx.measureText(txt).width + 9 * k);
      // hammer-ons and pull-offs are tied to the note they come from
      if ((e.hammerOn || e.pullOff) && lastOn[e.s] !== undefined && x - lastOn[e.s] < 160 * k) {
        ctx.globalAlpha = base * (past ? 0.32 : 0.8);
        ctx.strokeStyle = C.ink2;
        ctx.lineWidth = 1.4 * k;
        ctx.beginPath();
        ctx.moveTo(lastOn[e.s] + 6 * k, y - 11 * k);
        ctx.quadraticCurveTo((lastOn[e.s] + x) / 2, y - 19 * k, x - 6 * k, y - 11 * k);
        ctx.stroke();
      }
      lastOn[e.s] = x;
      ctx.globalAlpha = base * (past ? 0.34 : 1);
      if (now) {
        ctx.shadowColor = col;
        ctx.shadowBlur = 18;
      }
      roundRect(ctx, x - w / 2, y - 10 * k, w, 20 * k, 6 * k);
      ctx.fillStyle = now ? col : C.noteBg;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 2 * Math.min(1.6, k);
      ctx.strokeStyle = col;
      ctx.stroke();
      ctx.fillStyle = now ? C.noteBg : C.ink;
      ctx.fillText(txt, x, y + 0.5);
      if (prefs.fingers) {
        const f = V.fingers.get(`${e.t}|${e.s}`);
        if (f >= 0 && e.f > 0) {
          const fx = x + w / 2;
          const fy = y + 8 * k;
          ctx.beginPath();
          ctx.arc(fx, fy, 6.5 * k, 0, 7);
          ctx.fillStyle = '#f5edda';
          ctx.fill();
          ctx.fillStyle = '#191714';
          ctx.font = font(900, 9);
          ctx.fillText(f === 0 ? 'T' : String(f), fx, fy + 0.5);
        }
      }
      ctx.globalAlpha = base;
      // technique marks
      const above = [];
      if (e.hammerOn) above.push('h');
      if (e.pullOff) above.push('p');
      if (e.tap) above.push('T');
      if (e.slap) above.push('S');
      if (e.pop) above.push('P');
      if (e.slideTo !== undefined) above.push(e.slideTo > e.f ? `/${shownFret(e.slideTo)}` : `\\${shownFret(e.slideTo)}`);
      if (e.bend) above.push(`↑${({ 0.5: '¼', 1: '½', 1.5: '¾', 2: 'full', 3: '1½', 4: '2' })[e.bend] || e.bend / 2}`);
      if (e.accent) above.push('>');
      if (e.tremolo) above.push('≋');
      if (above.length) techLabels.push({ x, y: y - 16 * k, text: above.join(' '), past });
      if (e.pinchHarmonic) techLabels.push({ x, y: techRow, text: 'P.H.', past });
    }
    ctx.font = font(700, 11, 'italic');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (const l of techLabels) {
      ctx.fillStyle = l.past ? C.ink3 : C.ink;
      ctx.fillText(l.text, l.x, l.y);
    }
    for (const p of pms) {
      ctx.fillStyle = p.past && p.x1 < X(t) ? C.ink3 : C.ink2;
      ctx.textAlign = 'left';
      ctx.fillText('P.M.', p.x0 - 9 * k, techRow);
      if (p.x1 - p.x0 > 34 * k) {
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(p.x0 + 18 * k, techRow - 4 * k);
        ctx.lineTo(p.x1, techRow - 4 * k);
        ctx.lineTo(p.x1, techRow - 9 * k);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // lyrics
    if (lyrics) {
      const ly = tab.lyrics;
      let j = lowerBound(ly, t0 - 2);
      const y = staffBottom + 46 * k;
      ctx.font = font(550, 13);
      ctx.textAlign = 'left';
      let lastEnd = -Infinity;
      for (; j < ly.length && ly[j].t <= t1; j++) {
        const w0 = ly[j];
        const raw = w0.w.replace(/\+$/, '');
        const joined = raw.endsWith('-');
        const word = joined ? raw.slice(0, -1) : raw;
        const x = Math.max(X(w0.t), lastEnd);
        const width = ctx.measureText(word).width;
        const on = t >= w0.t && t < w0.t + Math.max(0.2, w0.d);
        ctx.fillStyle = on ? C.tungstenHi : w0.t < t ? C.ink3 : C.ink2;
        ctx.fillText(word, x, y);
        lastEnd = x + width + (joined ? 1 : 6);
      }
    }

    // playhead
    if (playhead) {
      const px = X(t);
      if (px >= x0 - 1 && px <= right + 1) {
        const grad = ctx.createLinearGradient(px - 40 * k, 0, px, 0);
        grad.addColorStop(0, 'rgba(255, 181, 71, 0)');
        grad.addColorStop(1, 'rgba(255, 181, 71, 0.12)');
        ctx.fillStyle = grad;
        ctx.fillRect(px - 40 * k, staffTop - 14, 40 * k, staffBottom - staffTop + 28);
        ctx.fillStyle = C.tungstenHi;
        ctx.shadowColor = C.tungsten;
        ctx.shadowBlur = 12;
        ctx.fillRect(px - 1.5, staffTop - 18 * k, 3, staffBottom - staffTop + 36 * k);
        ctx.beginPath();
        ctx.moveTo(px - 6 * k, staffTop - 24 * k);
        ctx.lineTo(px + 6 * k, staffTop - 24 * k);
        ctx.lineTo(px, staffTop - 16 * k);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }
    ctx.restore();
  }

  /** The floating bar sits by what you picked; it only moves, it's never made again. */
  function placeFloat() {
    const s = V.sel;
    const row = s && V.rows.find((r) => s.end > r.t0 && s.start < r.t1);
    if (!row) {
      if (!float.hidden) float.hidden = true;
      return;
    }
    float.hidden = false;
    setOn(floatLoop, loopIsSel());
    const w = float.offsetWidth;
    const x = row.x0 + (Math.max(s.start, row.t0) - row.t0) * row.pps;
    const left = `${Math.round(Math.max(GUTTER + 4, Math.min(W - w - 8, x)))}px`;
    // above the names when there's room, under the words when there isn't
    const over = row.top - 104;
    const top = `${Math.round(over >= 2 ? over : Math.min(H - float.offsetHeight - 6, row.bottom + 58))}px`;
    if (float.style.left !== left) float.style.left = left;
    if (float.style.top !== top) float.style.top = top;
  }

  // -------------------------------------------------------- chord shapes --
  /** The chord now and the next few, as chord boxes. Made again only when the chord changes. */
  function renderShapes(t) {
    const tab = V.tab;
    const show = prefs.shapes && !!tab && !V.loading && !V.error;
    if (shapes.hidden === show) shapes.hidden = !show;
    if (!show) return;
    let i = 0;
    while (i + 1 < V.runs.length && V.runs[i + 1].t <= t + 0.05) i++;
    const key = `${tab.id}|${V.runs.length ? i : -1}`;
    if (key === V.shapeKey) return;
    V.shapeKey = key;
    shapes.innerHTML = '';
    if (!V.runs.length) {
      shapes.append(h('span.sv-shapes-none', { text: 'No chords in this part: it’s all single notes.' }));
      return;
    }
    V.runs.slice(i, i + 7).forEach((run, n) => {
      const c = tab.chords[run.chord];
      if (!c) return;
      const { name, sounds } = chordText(tab, run.chord);
      const card = h(`button.sv-shape${n === 0 ? '.now' : ''}`, { type: 'button', title: 'Go to this chord' });
      card.innerHTML = `${chordPicture(c.frets, c.fingers, { capo: tab.capo || 0, strings: tab.strings })}<span><small>${n === 0 ? 'Now' : n === 1 ? 'Next' : clock(run.t)}</small><b${sounds ? ' class="capo"' : ''}>${esc(name || '–')}</b>${sounds ? `<small>sounds ${esc(sounds)}</small>` : ''}</span>`;
      card.onclick = () => stage.seek(Math.max(0, run.t - 0.4));
      shapes.append(card);
    });
  }

  // -------------------------------------------------------- sections bar --
  function renderSections() {
    sectionsBar.innerHTML = '';
    const tab = V.tab;
    if (!tab || !tab.sections.length) {
      sectionsBar.hidden = true;
      return;
    }
    sectionsBar.hidden = false;
    const total = Math.max(tab.length, stage.engine.duration || 0) || 1;
    const first = tab.sections[0].start;
    if (first > 0.5) sectionsBar.append(segBtn({ name: '', start: 0, end: first }, total, -1));
    tab.sections.forEach((s, i) => sectionsBar.append(segBtn(s, total, i)));
    sectionsBar.append(h('i.tab-sections-head'));
    V.curSection = -2;
    markLoop();
  }

  function segBtn(s, total, i) {
    const b = h('button', { type: 'button', text: s.name ? prettySection(s.name) : 'Start', title: s.name ? `${prettySection(s.name)}: jump here, double-click to repeat, Shift+click to repeat up to here` : 'The start' });
    b.style.flexGrow = String(Math.max(0.001, s.end - s.start));
    b.style.flexBasis = '0';
    b.dataset.i = String(i);
    // 4.2: like the highway: a second of lead-in; inside a long section, go to the spot you clicked
    const long = s.end - s.start > 30;
    if (long) {
      b.onmousemove = (e) => {
        const r = b.getBoundingClientRect();
        const at = s.start + Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))) * (s.end - s.start);
        b.title = `${s.name ? prettySection(s.name) : 'Start'} · click to go to ${clock(at)}. Double-click to repeat, Shift+click to repeat up to here`;
      };
    }
    b.onclick = (e) => {
      if (e.shiftKey && i >= 0) return stretchTo(i);
      if (long) {
        const r = b.getBoundingClientRect();
        const at = s.start + Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))) * (s.end - s.start);
        return stage.seek(at - s.start < 3 ? Math.max(0, s.start - 1) : at);
      }
      stage.seek(Math.max(0, s.start - 1));
    };
    b.ondblclick = () => repeatRange(i, i);
    void total;
    return b;
  }

  // numbered names: "Verse 2", "Chorus 3"
  function secLabel(i) {
    const secs = V.tab ? V.tab.sections : [];
    const name = prettySection(secs[i] && secs[i].name) || 'Section';
    const same = secs.filter((x) => prettySection(x.name) === name).length;
    if (same < 2) return name;
    let n = 0;
    for (let k = 0; k <= i; k++) if (prettySection(secs[k].name) === name) n++;
    return `${name} ${n}`;
  }

  function repeatRange(a, b) {
    const secs = V.tab ? V.tab.sections : [];
    if (a < 0 || b < 0 || !secs[a] || !secs[b]) return;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const loop = { start: secs[lo].start, end: secs[hi].end, label: lo === hi ? secLabel(lo) : `${secLabel(lo)} → ${secLabel(hi)}`, from: lo, to: hi, anchor: a };
    did('repeat');
    if (repeat) repeat.start(loop);
    else stage.setLoop(loop);
    const t = stage.engine.position || 0;
    if (t < loop.start || t >= loop.end) stage.seek(loop.start);
  }

  // which sections the current repeat covers (by its own range, or by matching the edges)
  function loopRange() {
    const loop = stage.getLoop ? stage.getLoop() : null;
    const secs = V.tab ? V.tab.sections : [];
    if (!loop || !secs.length) return null;
    if (Number.isInteger(loop.from) && Number.isInteger(loop.to) && secs[loop.from] && secs[loop.to]) return { lo: loop.from, hi: loop.to, anchor: Number.isInteger(loop.anchor) ? loop.anchor : loop.from };
    const lo = secs.findIndex((x) => Math.abs(x.start - loop.start) < 0.05);
    const hi = secs.findIndex((x) => Math.abs(x.end - loop.end) < 0.05);
    return lo >= 0 && hi >= lo ? { lo, hi, anchor: lo } : null;
  }

  // Shift+click: stretch the repeat from where it started (or from the section playing now)
  function stretchTo(i) {
    const r = loopRange();
    const from = r ? r.anchor : V.curSection >= 0 ? V.curSection : i;
    repeatRange(from, i);
  }

  function markLoop() {
    const r = loopRange();
    for (const b of sectionsBar.querySelectorAll('button')) {
      const i = Number(b.dataset.i);
      b.classList.toggle('looping', !!r && i >= r.lo && i <= r.hi);
    }
  }

  function updateSections(t) {
    const tab = V.tab;
    if (!tab || sectionsBar.hidden) return;
    let cur = -1;
    tab.sections.forEach((s, i) => {
      if (t >= s.start && t < s.end) cur = i;
    });
    if (cur !== V.curSection) {
      V.curSection = cur;
      for (const b of sectionsBar.querySelectorAll('button')) b.classList.toggle('on', Number(b.dataset.i) === cur);
    }
    const headEl = sectionsBar.querySelector('.tab-sections-head');
    const total = Math.max(tab.length, stage.engine.duration || 0) || 1;
    if (headEl) headEl.style.left = `${Math.min(100, (t / total) * 100)}%`;
  }

  // -------------------------------------------------------------- bar --
  function renderBar() {
    partsBox.innerHTML = '';
    for (const p of V.parts) {
      const on = V.tab && V.tab.id === p.id;
      const b = h('button.chip', { type: 'button', 'aria-pressed': String(!!on), title: `${p.name}${p.bonus ? ' (bonus)' : ''} · ${p.tuningName || ''}${p.capo ? ` · capo ${p.capo}` : ''}` });
      b.innerHTML = `<span class="dot" style="background:${p.type === 'bass' ? 'var(--gel-bass)' : 'var(--gel-guitar)'}"></span>${esc(p.name)}${p.bonus ? '<span class="sub">bonus</span>' : ''}<span class="sub">${esc(p.tuningName || '')}${p.capo ? ` · capo ${p.capo}` : ''}</span>`;
      b.onclick = () => !on && loadPart(p.id);
      partsBox.append(b);
    }
    layoutSeg.set(prefs.layout);
    for (const b of [followBtn, clickBtn]) setOn(b, prefs[b.dataset.pref]);
    const hasStems = stage.stems().length > 0;
    const inst = instrument();
    playAlongBtn.disabled = !hasStems || !V.tab;
    setOn(playAlongBtn, hasStems && prefs.playAlong);
    playAlongBtn.title = hasStems ? `Play along: the ${inst} in the recording is ${prefs.playAlong ? 'muted, so you play it' : 'heard'}` : 'Play along needs the song split into instruments first';
    const capo = (V.tab && V.tab.capo) || 0;
    capoBtn.hidden = !capo;
    if (capo) {
      capoBtn.innerHTML = `<b>Capo ${capo}</b><span class="sv-w1">${prefs.capoCount === 'capo' ? 'from the capo' : 'guitar frets'}</span>${icon('chevron')}`;
      capoBtn.title = prefs.capoCount === 'capo' ? 'Fret numbers are counted from the capo. Click to change' : 'Fret numbers are the guitar’s own. Click to change';
    }
    for (const b of [zOut, zIn, copyBtn, markBtn]) b.disabled = !V.tab;
  }

  // ------------------------------------------------------------- foot --
  const footMeters = new Map();
  function renderFoot() {
    foot.innerHTML = '';
    footMeters.clear();
    const stems = stage.stems();
    if (!V.song) return;
    if (!stems.length) {
      const st = stage.stemStatus();
      const busy = st && (st.state === 'queued' || st.state === 'running');
      const text = busy ? `Splitting stems… ${st.progress ? Math.round(st.progress * 100) + '%' : ''}` : `Split stems to take the ${instrument()} out of the song and play it yourself.`;
      const b = busy ? null : h('button.btn.small', { type: 'button', html: `${icon('split')}<span>Split stems</span>` });
      if (b) b.onclick = () => stage.requestStems();
      foot.append(h('div.tab-hint', null, h('span', { text }), b));
      return;
    }
    const inst = instrument();
    for (const name of stems) {
      const t = stage.engine.tracks[stage.trackIndex(name)];
      const yours = prefs.playAlong && name === inst;
      const muted = yours || (t && t.muted);
      const chip = h(`div.stem-chip${muted ? '.muted' : ''}${yours ? '.yours' : ''}`);
      chip.style.setProperty('--gel', stage.gel(name));
      const m = h('button', { type: 'button', text: 'M', title: yours ? 'Muted for play-along' : t && t.muted ? `Unmute ${stage.label(name)}` : `Mute ${stage.label(name)}`, 'aria-pressed': String(!!muted) });
      m.onclick = () => {
        if (yours) {
          prefs.playAlong = false;
          savePrefs();
          applyPlayAlong();
          renderBar();
        } else stage.setStem(name, { muted: !(t && t.muted) });
        renderFoot();
      };
      const s = h('button', { type: 'button', text: 'S', title: `Solo ${stage.label(name)}`, 'aria-pressed': String(!!(t && t.solo)) });
      s.onclick = () => {
        stage.setStem(name, { solo: !(t && t.solo) });
        renderFoot();
      };
      const meter = h('i');
      footMeters.set(name, meter);
      const vol = h('input.stem-vol', { type: 'range', min: '0', max: '1', step: '0.01', value: String(t ? t.volume : 0.8), 'aria-label': `${stage.label(name)} volume`, title: `${stage.label(name)} volume (double-click to reset)` });
      vol.oninput = () => stage.setStem(name, { volume: Number(vol.value) });
      vol.ondblclick = () => {
        vol.value = '0.8';
        stage.setStem(name, { volume: 0.8 });
      };
      chip.append(...[h('span.dot'), h('span.name', { text: stage.label(name) }), yours ? h('span.you', { text: 'You' }) : null, h('span.stem-mix', null, vol, h('span.meter', null, meter)), m, s].filter(Boolean));
      foot.append(chip);
    }
  }

  function updateFootLevels() {
    for (const [name, el] of footMeters) {
      const lvl = stage.engine.level(stage.trackIndex(name));
      el.style.width = `${Math.min(100, lvl * 260)}%`;
    }
  }

  // ------------------------------------------------------------ render --
  function message(ico, title, line, ...buttons) {
    msg.hidden = false;
    msg.innerHTML = '';
    msg.append(h('div.sv-state', null, h('span.sv-state-ico', { html: ico }), h('b', { text: title }), line ? h('span', { text: line }) : null, buttons.length ? h('div.sv-state-do', null, ...buttons) : null));
  }
  function render() {
    renderBar();
    renderFoot();
    renderSections();
    V.shapeKey = '';
    renderShapes(stage.engine.position);
    if (V.loading) message('<span class="spin"></span>', 'Reading the tab…');
    else if (V.error) {
      const again = h('button.btn.small.primary', { type: 'button', text: 'Try again', onclick: () => loadParts() });
      const wave = h('button.btn.small.soft', { type: 'button', text: 'Open the waveform', onclick: () => stage.showView('wave') });
      message(icon('tuning'), 'No tab to show', V.error, again, wave);
    } else if (!V.song) message(icon('tuning'), 'Pick a song', 'Its guitar or bass part shows here as tab.');
    else if (V.tab && !V.tab.allNotes.length) message(icon('tuning'), 'Nothing to play in this part', 'Pick another part at the top.');
    else msg.hidden = true;
    draw(true);
  }

  stage.engine.addEventListener('state', () => draw(true));
  stage.engine.addEventListener('seek', () => draw(true));
  onStore('page', () => draw(true));
  // a loop taken off somewhere else (Esc, L) takes what you picked with it
  onStore('stage-loop', (l) => {
    if (!l && V.sel && !V.keepSel) V.sel = null;
    draw(true);
  });
  markers.onChange(() => draw(true));
  stage.engine.addEventListener('mix', () => {
    if (!V.visible) return;
    renderBar();
    // Don't rebuild the stem row under a volume slider that's being dragged.
    if (!(document.activeElement && document.activeElement.classList.contains('stem-vol') && foot.contains(document.activeElement))) renderFoot();
  });
  rig.addEventListener('change', () => draw(true));

  return {
    get visible() {
      return V.visible;
    },
    async show() {
      did('tab');
      V.visible = true;
      host.hidden = false;
      room.use('tab');
      resize();
      if (V.song && !V.tab && !V.loading) await loadParts();
      else render();
      applyPlayAlong();
    },
    hide() {
      V.visible = false;
      host.hidden = true;
      click.stop();
      room.use('wave');
      // 4.74: your part no longer stays muted behind the waveform's back
      if (!document.getElementById('app').classList.contains('under-highway')) applyPlayAlong();
    },
    setSong,
    async selectPart(id) {
      if (V.song) await loadPart(id);
    },
    stemsChanged() {
      applyPlayAlong();
      renderBar();
      renderFoot();
    },
    statusChanged() {
      if (!stage.stems().length) renderFoot();
    },
    zoom,
    draw: () => draw(true),
    get tab() {
      return V.tab;
    },
  };
}
