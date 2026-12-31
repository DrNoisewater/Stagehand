/**
 * 4.6: Create a Tone, rebuilt as one big steady room (the user: "it should be easy to see
 * everything without menus jumping around. all gear in use should have a cord going between
 * them like in photo provided").
 *
 * The Lab (what you see it called): the whole rig, big, with every piece of gear on the wall.
 *
 *   ┌ The Lab · name ─ ▶ Demo ─ ↶ ↷ Reset ─ key ─ Save as new · Save over “…” ─ ✕ ┐
 *   │ 1 Amp ✓ 2 Cab ✓ 3 Pedals 4 Knobs 5 Hear it 6 Save
 *   │ THE BOARD   your guitar ═ pedals ═ amp head        ═ loop pedals ═ rack ═ out            │
 *   │                                    on its cabinet                                        │
 *   │             (braided cables; a light runs along them while you play)                     │
 *   ├──────────────────────────────────────────────┬───────────────────────────────────────────┤
 *   │ THE PIECE YOU PICKED                         │ THE GEAR WALL (always open)               │
 *   │ big photo, knobs turn on it + control strip  │ shelves: amps · cabs · drive · mod · …    │
 *   │ on/off · move earlier/later · swap · remove  │ every piece as a photo; click to add      │
 *   └──────────────────────────────────────────────┴───────────────────────────────────────────┘
 *
 * Nothing opens on top of anything: the board, the piece and the wall keep their places and
 * sizes. Every change is heard at once (live input), undo/redo/reset work on everything, and
 * the saved tone is the same tone as before (saved tones, song tones, keys 1–20, the engine).
 */
import { scrap, stamp } from './cameo.js';
import { h, icon, toast, modal, confirmDialog, topModal } from './ui.js';
import { rig } from './rig.js';
import { did } from './rewards.js';
import { loadGear, gearName, gearInfo } from './gearspec.js';
import { NAME_MAX, nameProblem } from './tonename.js';
import { tonelib, saveTone, useTone, saveNewTone, saveName, byId, bySlot, SLOT_COUNT, SLOT_GELS, slotKeyWords, orderedGear, gelOf, TYPE_NAMES } from './tonelib.js';
import { buildTone, freshChoices } from './tonerecipes.js';
import { demoButton, stopDemo, demoPlaying, riffPicker } from './rigui.js';
import { realAmpStrip } from './realamps.js';
import { loadCaptures } from './captures.js';
import { aboutCard, linkSheet, sheetFold, fullSizeButton } from './gearabout.js';
import { gearItems, GEAR_CATS, gearPanel, micPanel, gearThumb, knobHelp, defaultSlot, CAB_RE, labSections } from './gearbench.js';
import { rigBoard, placeLine } from './rigboard.js';
import { MAX_ON_BOARD, placeBack, putInOrder } from './rigorder.js';
import { addPiece, fullWords, makeHistory, UNDO_SVG, REDO_SVG } from './rigedit.js';
import { isChanged } from './toneslots.js';
import { FAMOUS, GENRES, famousTone, searchFamous } from './famous-tones.js';
import { playBuild, playSave } from './rigbuild.js';
import { loopChip, loopFace } from './loopui.js';
import { LOOP_KEY, hasLoopSwitchGear } from './loopswitch.js';
import { JUNCTION_KEY, hasJunctionGear } from './junction.js';
import { pathChip } from './junctionui.js';

const MAX = MAX_ON_BOARD;
let open = null;

/**
 * Opens the rig.
 *   tone      a tone to edit (your saved tone, a song's, a preset); null starts a new one
 *   kind      'guitar' | 'bass' for a new tone (default: what's plugged in)
 *   add       a gear key to put on the board straight away (from the Showroom)
 *   onSaved   (savedTone) after Save
 *   bench     from the Tones page: { saved, onBack(tone) }. The tone is the page's draft, saved is the
 *             stored one; closing hands the changes back, unsaved, and asks nothing
 */
export async function openRig({ tone = null, kind = null, add = null, onSaved = null, title = null, bench = null } = {}) {
  if (open) return open;
  const DB = await loadGear();
  await loadCaptures().catch(() => {});
  const items = gearItems(DB);
  const k = (tone && tone.kind) || kind || (rig.instrument === 'bass' || (rig.tone && rig.tone.kind === 'bass') ? 'bass' : 'guitar');
  const isNew = !tone;
  const fresh = () => {
    const t = buildTone(freshChoices(k));
    t.name = '';
    return t;
  };
  const start = tone ? JSON.parse(JSON.stringify(tone)) : fresh();
  const tidyUp = (t) => ((t.gear = orderedGear(t).map((g, i) => ({ ...g, knobs: { ...(g.knobs || {}) }, order: i }))), t);
  tidyUp(start);
  // the stored tone this one is (if any), to say what would be saved over
  let stored = bench ? (tone.id ? tidyUp(JSON.parse(JSON.stringify(bench.saved))) : null) : tone && tone.id ? start : null;
  const hist = makeHistory();
  const R = {
    t: JSON.parse(JSON.stringify(start)),
    sel: Math.max(0, start.gear.findIndex((g) => g.slot === 'amp')),
    cat: k === 'bass' ? 'bassamps' : 'amps',
    q: '',
    replace: null, // index being swapped
    saved: stored ? { ...JSON.parse(JSON.stringify(stored)), id: tone.id, slot: tone.slot || null } : null,
    touched: false,
    heard: false,
    genre: '', // 4.18: the famous tones shelf's style chip
    famous: null, // the famous tone last built on the board (its id)
  };
  if (!R.t.name) R.t.name = '';
  // what you were playing through, to go back to if you leave without saving
  const before = { mode: rig.mode, toneId: rig.toneId, live: rig.liveTone ? { ...rig.liveTone } : null };

  // ---------------------------------------------------------- layout --
  const top = h('header.rr-top');
  const steps = h('nav.rr-steps', { 'aria-label': 'The steps' });
  const live = h('div.rr-live');
  const boardWrap = h('section.rr-board', { 'aria-label': 'Your rig' });
  const inspect = h('section.rr-inspect', { 'aria-label': 'The piece you picked' });
  const wall = h('section.rr-wall', { 'aria-label': 'Gear' });
  const room = h('div.rr', null, top, h('div.rr-sub', null, steps, live), boardWrap, h('div.rr-bottom', null, inspect, wall));
  const m = modal({ title: title || (isNew ? 'The Lab · new tone' : 'The Lab'), body: room, dismissable: false, onClose: () => cleanup() });
  m.el.classList.add('rig-room');
  m.el.parentElement && m.el.parentElement.classList.add('rig-room-backdrop');
  m.el.querySelector(':scope > header')?.remove();
  open = m;

  // ------------------------------------------------------------ live --
  let liveT = 0;
  let liveTimer = 0;
  const gel = () => (R.t.slot ? SLOT_GELS[R.t.slot - 1] : gelOf(R.t));
  function hear() {
    const go = () => {
      liveT = performance.now();
      rig.setLiveTone({ ...R.t, name: R.t.name || 'New tone', fromLabel: isNew ? 'Creating a tone (not saved yet)' : 'Editing a tone (not saved yet)', gel: gel() });
    };
    clearTimeout(liveTimer);
    const since = performance.now() - liveT;
    if (since > 35) go(); // (heard while the knob turns, not after)
    else liveTimer = setTimeout(go, 35 - since);
  }
  function restore() {
    try {
      if (before.mode === 'preset' && before.toneId) rig.setTone(before.toneId);
      else if (before.mode === 'live' && before.live) rig.setLiveTone(before.live);
      else if (before.mode === 'song') import('./song-auto.js').then((s) => s.refreshSongTone && s.refreshSongTone(true)).catch(() => {});
    } catch (_) {}
  }

  // ------------------------------------------------------ undo / redo --
  function snap(t) {
    return JSON.stringify({ name: t.name, gear: t.gear, autoCab: t.autoCab !== false, ir: t.ir || null, capture: t.capture || null, cabId: t.cabId || null });
  }
  function apply(s) {
    const o = JSON.parse(s);
    Object.assign(R.t, o);
  }
  /** Run a change. coalesce: knob drags on the same knob within a moment are one undo step. */
  function change(fn, { structure = true, coalesce = '', sound = true } = {}) {
    hist.push(snap(R.t), coalesce);
    fn();
    // same objects, re-sorted (open knobs keep pointing at the gear they turn)
    R.t.gear = orderedGear(R.t);
    R.t.gear.forEach((g, i) => (g.order = i));
    if (sound) hear();
    if (structure) drawAll();
    else drawTop();
  }
  function step(to) {
    if (!to) return;
    const name = R.t.name;
    apply(to);
    if (R.saved) R.t.name = name; // (a saved tone's name is saved on its own)
    fixSel();
    hear();
    drawAll();
  }
  function undo() {
    step(hist.undo(snap(R.t)));
  }
  function redo() {
    step(hist.redo(snap(R.t)));
  }
  function reset() {
    if (snap(R.t) === snap(start)) return;
    hist.push(snap(R.t));
    step(snap(start));
    toast({ title: 'Back to how it started', message: 'Undo brings your changes back.', kind: 'info', timeout: 2500 });
  }
  const fixSel = () => {
    if (R.sel >= R.t.gear.length) R.sel = R.t.gear.length - 1;
    if (R.sel < 0) R.sel = 0;
  };
  const dirty = () => (R.saved ? isChanged(stored, { ...R.t, name: stored.name, kind: stored.kind }) : true);

  // ------------------------------------------------------------ gear ops --
  const count = (slot) => R.t.gear.filter((g) => g.slot === slot).length;
  const orders = (slot) => R.t.gear.filter((g) => g.slot === slot).map((g) => g.order || 0);
  const lastOrder = (slot) => Math.max(0, ...orders(slot));
  const firstOrder = (slot) => Math.min(1000, ...orders(slot));
  function addGear(it) {
    const swapped = R.replace !== null && !!R.t.gear[R.replace];
    const r = addPiece(R.t, it, { replace: R.replace });
    if (r.full) return toast(fullWords());
    change(() => Object.assign(R.t, r.patch));
    R.replace = null;
    R.sel = r.sel;
    if (swapped || it.t === 'amp' || it.t === 'cab') return drawAll();
    if (r.why) toast({ title: `${it.name} is in its place`, message: r.why, kind: 'info', timeout: 4200 });
    drawAll();
    boardWrap.querySelector(`.rb-piece[data-i="${R.sel}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    // 4.10: a star slapped on the piece you just put on the board
    const b = board;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const w = b === board && b.where(R.sel);
      const st = w && scrap('scribbled-star', { cls: 'added-star' });
      if (!st) return;
      st.style.left = `${w.x + w.w * 0.32}px`;
      st.style.top = `${w.y - w.h * 0.38}px`;
      stamp(b, st, 1200);
    }));
  }
  function removeAt(i) {
    const g = R.t.gear[i];
    if (!g) return;
    change(() => R.t.gear.splice(i, 1));
    fixSel();
    drawAll();
    toast({ title: `Took off ${gearName(g.key)}`, kind: 'info', timeout: 2600, actions: [{ label: 'Undo', onClick: undo }] });
  }
  function move(i, dir) {
    // pedals walk along the board; crossing the amp moves them between in front and the loop
    const seq = R.t.gear.map((g, j) => ({ g, j })).filter(({ g }) => g.slot === 'pre' || g.slot === 'post' || g.slot === 'amp');
    const p = seq.findIndex((x) => x.j === i);
    const g = R.t.gear[i];
    if (!g || g.slot === 'rack') {
      const racks = R.t.gear.map((x, j) => ({ x, j })).filter(({ x }) => x.slot === 'rack');
      const r = racks.findIndex((x) => x.j === i);
      const o = racks[r + dir];
      if (!o) return;
      change(() => {
        const t = g.order;
        g.order = o.x.order;
        o.x.order = t;
      });
      R.sel = R.t.gear.indexOf(g);
      return drawAll();
    }
    const n = seq[p + dir];
    if (!n) return;
    change(() => {
      if (n.g.slot === 'amp') {
        const to = dir > 0 ? 'post' : 'pre';
        if (count(to) >= MAX[to]) return;
        g.order = to === 'post' ? firstOrder('post') - 1 : lastOrder('pre') + 1; // first in the loop, or last in front
        g.slot = to;
      } else {
        const t = g.order;
        g.order = n.g.order;
        n.g.order = t;
      }
    });
    R.sel = R.t.gear.indexOf(g);
    drawAll();
  }
  /** drag on the board: `steps` places later (+) or earlier (−) in the chain */
  function moveBy(i, steps) {
    const g = R.t.gear[i];
    if (!g) return;
    for (let n = Math.abs(steps); n > 0; n--) {
      const before = `${g.slot}:${g.order}`;
      move(R.t.gear.indexOf(g), Math.sign(steps));
      if (`${g.slot}:${g.order}` === before) break;
    }
    delete g.at; // it stands square in its new place
    R.sel = R.t.gear.indexOf(g);
    drawAll();
  }
  /** Every piece to where it usually works best (offered on the board when something stands oddly). */
  function tidy() {
    const picked = R.t.gear[R.sel];
    change(() => (R.t.gear = putInOrder(R.t)));
    R.sel = Math.max(0, R.t.gear.findIndex((g) => picked && g.key === picked.key && !!g.bypass === !!picked.bypass));
    drawAll();
    toast({ title: 'All in order', kind: 'ok', timeout: 5000, actions: [{ label: 'Undo', onClick: undo }] });
  }
  function toggle(i) {
    const g = R.t.gear[i];
    if (!g) return;
    change(() => (g.bypass = !g.bypass));
  }

  // ------------------------------------------------------------ drawing --
  function drawAll({ animate = false } = {}) {
    drawTop();
    drawBoard({ animate });
    drawInspect();
    drawWall();
  }

  const nameIn = h('input.input.rr-name', { placeholder: 'Name your tone', 'aria-label': 'Tone name', maxlength: String(NAME_MAX) });
  nameIn.oninput = () => {
    R.t.name = nameIn.value;
    if (board && board.setName) board.setName(R.t.name);
    drawTop();
  };
  // a saved tone's new name is saved straight away, and only the name
  nameIn.onchange = async () => {
    if (!R.saved || !byId(R.saved.id)) return;
    const name = nameIn.value.trim();
    const bad = name === R.saved.name ? '' : nameProblem(name, tonelib.list, R.saved.id);
    if (bad) toast({ title: 'About the name', message: bad, kind: 'info', timeout: 3500 });
    else await saveName(R.saved.id, name).catch((err) => toast({ title: 'Couldn’t rename it', message: err.message, kind: 'err' }));
    R.saved.name = stored.name = R.t.name = byId(R.saved.id).name;
    nameIn.value = R.t.name;
    if (board && board.setName) board.setName(R.t.name);
    drawTop();
  };
  nameIn.onkeydown = (e) => e.key === 'Enter' && nameIn.blur();
  const undoB = h('button.icon-btn.rr-undo', { type: 'button', title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', html: UNDO_SVG });
  const redoB = h('button.icon-btn.rr-redo', { type: 'button', title: 'Redo (Ctrl+Shift+Z)', 'aria-label': 'Redo', html: REDO_SVG });
  const resetB = h('button.btn.small.ghost.rr-reset', { type: 'button', html: `${icon('restore')}<span>Reset</span>`, title: isNew ? 'Back to the starting rig' : 'Back to the tone as it was when you opened it' });
  undoB.onclick = undo;
  redoB.onclick = redo;
  resetB.onclick = reset;
  const keySel = h('select.input.rr-key', { 'aria-label': 'Put it on a key', title: 'Press this key while you play to switch to the tone' });
  const fillKeys = () => {
    keySel.innerHTML = '';
    keySel.append(h('option', { value: '', text: 'No key' }));
    for (let n = 2; n <= SLOT_COUNT; n++) {
      const t = bySlot(n);
      const mine = t && R.saved && t.id === R.saved.id;
      keySel.append(h('option', { value: String(n), text: `Key ${slotKeyWords(n)}${t && !mine ? ` (replaces ${t.name})` : ''}`, selected: R.t.slot === n ? true : null }));
    }
  };
  keySel.onchange = () => {
    R.t.slot = keySel.value ? Number(keySel.value) : null;
    drawTop();
  };
  const saveB = h('button.btn.primary.rr-save', { type: 'button' });
  saveB.onclick = () => save();
  const newB = h('button.btn.soft.rr-savenew', { type: 'button', text: 'Save as new', title: 'A new tone from this. The one you had stays as it was', hidden: true });
  newB.onclick = () => saveAsNew();
  const closeB = h('button.icon-btn.rr-close', { type: 'button', title: 'Close', 'aria-label': 'Close', html: icon('x') });
  closeB.onclick = () => tryClose();
  const demo = h('span.rr-demo');
  const guide = isNew ? h('button.btn.small.ghost.rr-guide', { type: 'button', text: 'Step by step instead', title: 'Answer a few questions, one at a time, and Stagehand builds the rig' }) : '';
  if (guide)
    guide.onclick = () => {
      m.close();
      import('./tonewizard.js').then((w) => w.openStepByStep({ kind: k }));
    };
  top.append(h('span.rr-title', { text: isNew ? 'The Lab · new tone' : 'The Lab' }), nameIn, h('span.rr-kind', { text: k === 'bass' ? 'Bass' : 'Guitar' }), demo, guide, h('span.grow'), undoB, redoB, resetB, keySel, newB, saveB, closeB);
  nameIn.value = R.t.name || '';
  // one button for the whole visit: it plays the rig as it is right now, knobs and all (R.t is edited in place)
  const demoB = demoButton(R.t, 'rigroom', { label: 'Demo riff', cls: 'rr-demo-btn', loop: true });
  demoB.addEventListener('click', () => ((R.heard = true), drawSteps()));
  demo.append(demoB, riffPicker(() => R.t, 'rigroom', { cls: 'compact' }));
  R.t.slot = R.t.slot || null;
  fillKeys();

  function drawTop() {
    undoB.disabled = !hist.canUndo;
    redoB.disabled = !hist.canRedo;
    resetB.disabled = snap(R.t) === snap(start);
    const d = dirty();
    saveB.textContent = R.saved ? (d ? `Save over “${R.saved.name}”` : (R.t.slot || null) !== (R.saved.slot || null) ? 'Save changes' : 'Saved') : 'Save tone';
    saveB.title = R.saved && d ? `${R.saved.name} will sound like this. The old sound is kept in Tones, under Go back to…` : '';
    newB.hidden = !(R.saved && d);
    saveB.disabled = !!R.saved && !d && (R.t.slot || null) === (R.saved.slot || null);
    if (nameIn.value !== (R.t.name || '') && document.activeElement !== nameIn) nameIn.value = R.t.name || '';
    drawSteps();
  }

  function drawSteps() {
    const has = (s) => R.t.gear.some((g) => g.slot === s);
    const list = [
      ['Amp', has('amp'), () => ((R.cat = k === 'bass' ? 'bassamps' : 'amps'), selectSlot('amp'))],
      ['Cabinet', has('cab'), () => ((R.cat = 'cabs'), selectSlot('cab'))],
      ['Pedals', has('pre') || has('post') || has('rack'), () => ((R.cat = 'drive'), drawWall())],
      ['Knobs', R.touched, () => selectSlot('amp')],
      ['Hear it', R.heard, () => demoB.click()],
      ['Save', !!R.saved && !dirty(), () => (R.t.name ? save() : nameIn.focus())],
    ];
    steps.innerHTML = '';
    list.forEach(([label, done, go], i) => {
      const b = h(`button.rr-step${done ? '.done' : ''}`, { type: 'button', title: done ? `${label}: done` : `Next: ${label}` }, h('b', { text: done ? '✓' : String(i + 1) }), h('span', { text: label }));
      b.onclick = go;
      steps.append(b);
    });
    const next = steps.querySelector('.rr-step:not(.done)');
    if (next) next.classList.add('next');
  }
  const selectSlot = (slot) => {
    const i = R.t.gear.findIndex((g) => g.slot === slot);
    if (i >= 0) R.sel = i;
    drawBoard();
    drawInspect();
    drawWall();
  };

  let board = null;
  let build = null; // 4.18: the board laying itself down (rigbuild.js)
  function drawBoard({ animate = false } = {}) {
    if (build) build.skip();
    build = null;
    const sx = boardWrap.scrollLeft;
    if (board) board.dispose();
    board = rigBoard(R.t, {
      selected: R.sel,
      kind: k,
      onPick: (i) => {
        R.sel = i;
        R.replace = null;
        drawBoard();
        drawInspect();
      },
      onBypass: (i) => toggle(i),
      onMove: (i, steps) => moveBy(i, steps),
      max: MAX,
      onTidy: tidy,
    });
    const f = document.activeElement && document.activeElement.closest && document.activeElement.closest('.rb-piece');
    const refocus = f && boardWrap.contains(f) ? [f.dataset.i, document.activeElement.classList.contains('rb-switch') ? '.rb-switch' : '.rb-art'] : null;
    boardWrap.innerHTML = '';
    boardWrap.append(board);
    // before the next paint, so the pieces never show first and then vanish
    if (animate) build = playBuild(board, R.t, { onSkipKey: (e) => !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) });
    boardWrap.scrollLeft = sx;
    if (refocus) board.querySelector(`.rb-piece[data-i="${refocus[0]}"] ${refocus[1]}`)?.focus({ preventScroll: true });
  }

  let panel = null;
  function drawInspect() {
    if (panel && panel.dispose) panel.dispose();
    panel = null;
    inspect.innerHTML = '';
    const g = R.t.gear[R.sel];
    if (!g) {
      inspect.append(h('div.rr-empty', null, h('h3', { text: 'Pick an amp to start' }), h('p', { text: 'Everything you can use is on the wall to the right. Click a piece to put it on your board.' })));
      return;
    }
    const kindName = g.slot === 'pre' ? 'Pedal, before the amp' : g.slot === 'post' ? 'Pedal, in the amp’s loop' : TYPE_NAMES[g.slot] || 'Pedal';
    const head = h('div.rr-ihead');
    const title = h('div.rr-ititle', null, h('small', { text: kindName }), h('h3', { text: g.slot === 'cab' ? cabName(g.key) : gearName(g.key) }));
    head.append(title, h('span.grow'));
    // 4.35: with a Loop switcher on the board, every piece says which loop it is in
    if (hasLoopSwitchGear(R.t) && g.key !== LOOP_KEY) head.append(loopChip({ value: g.loop, name: gearName(g.key), onPick: (v) => change(() => (v ? (g.loop = v) : delete g.loop)) }));
    // 4.36: with a Junction on the board, every piece says which of its paths it is on
    if (hasJunctionGear(R.t) && g.key !== JUNCTION_KEY) head.append(pathChip({ value: g.path, name: gearName(g.key), onPick: (v) => change(() => (v ? (g.path = v) : delete g.path)) }));
    if (g.slot !== 'amp' && g.slot !== 'cab') {
      const onoff = h(`button.btn.small.rr-onoff${g.bypass ? '' : '.on'}`, { type: 'button', 'aria-pressed': String(!g.bypass), html: `<span class="rr-led"></span><span>${g.bypass ? 'Off' : 'On'}</span>`, title: 'Stomp it on or off' });
      onoff.onclick = () => toggle(R.sel);
      const l = h('button.btn.small.ghost', { type: 'button', text: '◀ Earlier', title: 'Move it earlier in the chain' });
      const r = h('button.btn.small.ghost', { type: 'button', text: 'Later ▶', title: 'Move it later in the chain' });
      l.onclick = () => move(R.sel, -1);
      r.onclick = () => move(R.sel, 1);
      head.append(onoff, l, r);
    }
    const swap = h(`button.btn.small.soft${R.replace === R.sel ? '.on' : ''}`, { type: 'button', text: R.replace === R.sel ? 'Pick its replacement →' : 'Swap', title: 'Pick another piece on the wall to take its place' });
    swap.onclick = () => {
      R.replace = R.replace === R.sel ? null : R.sel;
      R.cat = catOf(g);
      drawInspect();
      drawWall();
    };
    head.append(swap);
    if (g.slot !== 'amp') {
      const rm = h('button.icon-btn', { type: 'button', title: 'Take it off the board', 'aria-label': 'Remove', html: icon('trash') });
      rm.onclick = () => removeAt(R.sel);
      head.append(rm);
    }
    inspect.append(head);
    const word = placeLine(R.t, g, () => {
      const to = placeBack(R.t, R.sel);
      change(() => (R.t.gear = to.gear));
      R.sel = to.i;
      drawAll();
    });
    if (word) inspect.append(word);
    const body = h('div.rr-ibody');
    if (g.slot === 'cab') {
      const fam = items.find((it) => it.t === 'cab' && it.keys && Object.values(it.keys).includes(g.key));
      const auto = R.t.autoCab !== false && !R.t.ir;
      const mode = h('div.gseg.rr-cabmode', { role: 'group', 'aria-label': 'Cabinet sound' });
      const a = h('button', { type: 'button', text: 'Recorded cabinet', 'aria-pressed': String(auto), title: 'A recording of a real cabinet matched to your amp (fixed mic)' });
      const b = h('button', { type: 'button', text: 'Mic it yourself', 'aria-pressed': String(!auto), title: 'This cabinet, with a mic you place yourself' });
      a.onclick = () => !auto && change(() => (R.t.autoCab = true));
      b.onclick = () => auto && change(() => (R.t.autoCab = false));
      mode.append(a, b);
      if (R.t.ir) body.append(h('p.gb-reason', { text: `Your own cab file is in use (${String(R.t.ir).split(/[\\/]/).pop()}). Remove it in Tones to use this cabinet.` }));
      const pic = fullSizeButton(h('div.rr-cabpic', null, gearThumb(g.key, 'cab', { full: true })));
      body.append(h('div.rr-cab', null, pic, h('div.rr-cabctl', null, mode, micPanel(g, fam, {
        disabled: auto || !!R.t.ir,
        reason: auto ? 'You’re hearing a recorded cabinet. Choose Mic it yourself to place the mic.' : '',
        on: (p, final) => change(() => {
          if (p.key) g.key = p.key;
          if (p.knobs) g.knobs = p.knobs;
          R.touched = true;
        }, { structure: !!p.key, coalesce: p.key ? '' : 'mic' }),
      }))));
    } else if (g.key === LOOP_KEY) {
      body.append(h('div.rr-loopface', null, loopFace(), h('p.gb-reason', { text: 'Two loops, one footswitch. Pick a piece on the board and put it in loop A or loop B. Anything left on Both always plays. Stomp to jump between the loops; the echoes and reverb of the loop you leave stop.' })));
    } else {
      if (g.slot === 'amp' && !g.bypass) body.append(realAmpStrip(R.t, () => change(() => {}, { structure: true })));
      panel = gearPanel(g, {
        gel: g.slot === 'amp' ? '#ff6b3d' : g.slot === 'rack' ? '#33c8e0' : '#ff4d8d',
        bypass: { on: () => !g.bypass, toggle: () => change(() => (g.bypass = !g.bypass)) },
        onKnob: (key, v) => {
          change(() => {
            g.knobs = { ...(g.knobs || {}), [key]: v };
            R.touched = true;
          }, { structure: false, coalesce: `${R.sel}:${key}` });
        },
      });
      body.append(panel);
      // 4.22: what it does and what every control does, right under the controls
      const sheet = aboutCard({ key: g.key, t: g.slot, name: gearName(g.key) }, g.key);
      const unlink = linkSheet(panel, sheet);
      const d0 = panel.dispose;
      panel.dispose = () => (unlink(), d0 && d0());
      fullSizeButton(panel.querySelector(':scope > .gb-photo'));
      // 4.26: the fold's header sits at the top of the column beside the pedal, so it is always in view
      const wrap = panel.querySelector(':scope > .gb-strip-wrap');
      if (wrap) {
        const side = h('div.sr-side');
        wrap.before(side);
        side.append(sheetFold(sheet), wrap);
      } else body.append(sheetFold(sheet));
    }
    inspect.append(body);
  }

  const catOf = (g) => {
    if (g.slot === 'amp') return /^Bass_|^DI_/.test(g.key) ? 'bassamps' : 'amps';
    if (g.slot === 'cab') return 'cabs';
    const it = items.find((x) => x.key === g.key);
    return it ? it.cat : 'drive';
  };
  const cabName = (key) => (items.find((it) => it.t === 'cab' && Object.values(it.keys || {}).includes(key)) || { name: gearName(key) }).name;

  const wallTabs = h('div.rr-shelves', { role: 'tablist', 'aria-label': 'Shelves' });
  const wallFind = h('input.input.rr-find', { type: 'search', placeholder: 'Find gear (e.g. fuzz, plexi, echo)', 'aria-label': 'Find gear' });
  const onlyMine = h('label.rr-only', null, h('input', { type: 'checkbox', checked: true }), h('span', { text: k === 'bass' ? 'Bass gear first' : 'Guitar gear first' }));
  const wallGrid = h('div.rr-grid');
  const wallHint = h('small.rr-wallhint');
  wall.append(h('div.rr-wallhead', null, wallFind, onlyMine), wallTabs, wallHint, wallGrid);
  wallFind.oninput = () => ((R.q = wallFind.value.trim().toLowerCase()), drawWall());
  onlyMine.querySelector('input').onchange = drawWall;
  const genreRow = h('div.rr-genres', { role: 'group', 'aria-label': 'Styles' });
  wallHint.after(genreRow);

  function drawWall() {
    const fam = R.cat === 'famous';
    wallFind.placeholder = fam ? 'Find a sound: player, band, song or style' : 'Find gear (e.g. fuzz, plexi, echo)';
    wallFind.setAttribute('aria-label', fam ? 'Find a famous tone' : 'Find gear');
    onlyMine.style.display = fam ? 'none' : '';
    genreRow.style.display = fam ? '' : 'none';
    wallGrid.classList.toggle('rr-ftgrid', fam);
    wallTabs.innerHTML = '';
    const ft = h('button.rr-shelf.rr-famous-tab', { type: 'button', role: 'tab', 'aria-selected': String(fam), title: 'Well-known sounds of players and records, built from our gear', text: 'Famous tones' });
    ft.onclick = () => {
      if (!fam) ((R.q = ''), (wallFind.value = ''));
      R.cat = 'famous';
      drawWall();
    };
    wallTabs.append(ft);
    for (const c of GEAR_CATS) {
      const b = h('button.rr-shelf', { type: 'button', role: 'tab', 'aria-selected': String(R.cat === c.id && !R.q), title: c.hint, text: c.label });
      b.onclick = () => {
        R.cat = c.id;
        R.q = '';
        wallFind.value = '';
        drawWall();
      };
      wallTabs.append(b);
    }
    if (fam) return drawFamous();
    const mineFirst = onlyMine.querySelector('input').checked;
    const words = R.q.split(/\s+/).filter(Boolean);
    let list = items.filter((it) => (words.length ? words.every((w) => `${it.name} ${it.sub} ${it.key} ${GEAR_CATS.find((c) => c.id === it.cat).label}`.toLowerCase().includes(w)) : it.cat === R.cat));
    const mine = (it) => it.any || (k === 'bass') === !!it.bass;
    if (mineFirst) list = [...list.filter(mine), ...list.filter((it) => !mine(it))];
    const inUse = new Set(R.t.gear.map((g) => (g.slot === 'cab' ? (CAB_RE.exec(g.key) || [])[1] || g.key : g.key)));
    const rep = R.replace !== null ? R.t.gear[R.replace] : null;
    wallHint.textContent = rep ? `Pick what replaces ${gearName(rep.key)}` : words.length ? `${list.length} found` : `${GEAR_CATS.find((c) => c.id === R.cat).hint}: click one to ${R.cat === 'amps' || R.cat === 'bassamps' ? 'use it as your amp' : R.cat === 'cabs' ? 'use it as your cabinet' : 'put it on your board'}`;
    const sy = wallGrid.scrollTop;
    wallGrid.innerHTML = '';
    // 4.20: The Lab is shelved in little sections of similar pedals
    const groups = !words.length && R.cat === 'wacky' ? labSections(list) : [['', list]];
    for (const [title, items] of groups) {
    if (title) wallGrid.append(h('h4.lab-sec', { text: title }));
    for (const it of items) {
      const used = inUse.has(it.key);
      const card = h(`button.rr-card${used ? '.used' : ''}${mine(it) ? '' : '.other'}`, { type: 'button', title: `${it.name}${it.bass ? ' (bass)' : ''}${used ? ' · on your board' : ''}` }, h('span.rr-card-art', null, gearThumb(it.key === it.defaultKey ? it.key : it.key, it.slot)), h('span.rr-card-name', { text: it.name }), used ? h('span.rr-card-badge', { text: 'In use' }) : it.bass && k !== 'bass' ? h('span.rr-card-badge.dim', { text: 'Bass' }) : '');
      card.onclick = () => addGear(it);
      wallGrid.append(card);
    }
    }
    if (!list.length) wallGrid.append(h('p.rr-none', { text: 'Nothing matches.' }));
    wallGrid.scrollTop = words.length ? 0 : sy;
  }

  // ------------------------------------------------------- famous tones --
  // 4.18: well-known sounds (famous-tones.js), found by player, band, song or style
  function drawFamous() {
    const mine = FAMOUS.filter((e) => e.kind === k);
    genreRow.innerHTML = '';
    for (const g of ['', ...GENRES.filter((g) => g !== 'Bass' && mine.some((e) => e.tags.includes(g)))]) {
      const b = h('button.rr-genre', { type: 'button', 'aria-pressed': String(R.genre === g), text: g || 'All' });
      b.onclick = () => ((R.genre = g), drawWall());
      genreRow.append(b);
    }
    const list = searchFamous(R.q, { kind: k, genre: R.genre });
    const other = R.q ? searchFamous(R.q, { kind: k === 'bass' ? 'guitar' : 'bass', genre: R.genre }).length : 0;
    wallHint.textContent = list.length
      ? `${list.length} ${list.length === 1 ? 'sound' : 'sounds'}${R.q || R.genre ? ' found' : ` for ${k}`}. Click one to build it on your board, then name it, tweak it and save it.`
      : other ? `No ${k} sounds match, but ${other} ${k === 'bass' ? 'guitar' : 'bass'} ${other === 1 ? 'sound does' : 'sounds do'}: they’re in Create a tone for ${k === 'bass' ? 'guitar' : 'bass'}.` : 'Nothing matches. Try a player, a band, a song or a style.';
    const sy = wallGrid.scrollTop;
    wallGrid.innerHTML = '';
    for (const e of list) {
      const chain = famousTone(e).gear.filter((g) => g.slot !== 'cab').map((g) => gearName(g.key).replace(/\s*\(.*\)$/, '') + (g.bypass ? ' (off)' : '')).join(' → ');
      const card = h(`button.rr-ft${R.famous === e.id ? '.now' : ''}`, { type: 'button', title: e.pickup ? `Play it with: ${e.pickup}` : e.name },
        h('span.rr-ft-name', { text: e.name }),
        h('span.rr-ft-after', { text: e.after }),
        h('p.rr-ft-why', { text: e.why }),
        h('span.rr-ft-chain', { text: chain }),
        h('span.rr-ft-tags', null, ...e.tags.filter((t) => GENRES.includes(t) && t !== 'Bass').map((t) => h('span', { text: t }))));
      card.onclick = () => applyFamous(e);
      wallGrid.append(card);
    }
    if (!list.length) wallGrid.append(h('p.rr-none', { text: 'Nothing matches.' }));
    wallGrid.scrollTop = R.q ? 0 : sy;
  }
  function applyFamous(e) {
    const t = famousTone(e);
    const before = FAMOUS.find((x) => x.id === R.famous);
    change(() => {
      R.t.gear = t.gear;
      R.t.cabId = t.cabId;
      R.t.autoCab = true;
      R.t.ir = null;
      R.t.capture = null;
      // it takes the sound's name unless you've named the tone yourself
      if (!R.t.name || (before && R.t.name === before.name)) R.t.name = e.name;
    }, { structure: false });
    R.famous = e.id;
    R.replace = null;
    R.sel = Math.max(0, R.t.gear.findIndex((g) => g.slot === 'amp'));
    if (document.activeElement !== nameIn) nameIn.value = R.t.name || '';
    drawAll({ animate: true });
    toast({ title: `Built “${e.name}”`, message: e.pickup ? `Play it with: ${e.pickup}.` : 'Rename it, tweak it and save it as yours.', kind: 'info', timeout: 4200, actions: [{ label: 'Undo', onClick: undo }] });
  }

  // the live strip + the pulse along the cables
  const liveDot = h('span.rr-live-dot');
  const liveText = h('span');
  const meter = h('i');
  live.append(liveDot, liveText, h('span.rr-meter', null, meter));
  const showLive = () => {
    live.classList.toggle('off', !rig.on);
    liveText.textContent = rig.on ? `Play your ${k}: you hear every change as you make it` : `Plug in your ${k} to hear changes as you make them, or press Demo riff`;
  };
  showLive();
  rig.addEventListener('change', showLive);
  let smooth = 0;
  const meterT = setInterval(() => {
    let l = rig.on ? rig.levels().input : 0;
    if (demoPlaying() === 'rigroom') l = Math.max(l, 0.12 + 0.06 * Math.sin(performance.now() / 160));
    const target = Math.min(1, Math.sqrt(l) * 2.2);
    smooth = target > smooth ? target : smooth * 0.86;
    if (smooth > 0.15 && rig.on) R.heard = true;
    meter.style.width = `${Math.round(smooth * 100)}%`;
    if (board) board.setLevel(smooth);
  }, 50);

  // ------------------------------------------------------------- saving --
  async function save() {
    const name = (R.t.name || '').trim();
    const bad = R.saved && R.saved.name === name ? '' : nameProblem(name, tonelib.list || [], R.saved ? R.saved.id : null);
    if (bad) {
      nameIn.focus();
      nameIn.classList.add('need');
      setTimeout(() => nameIn.classList.remove('need'), 1600);
      return toast({ title: name ? 'About the name' : 'Name it first', message: name ? bad : 'Type a name at the top, then Save.', kind: 'info', timeout: 2500 });
    }
    try {
      const slot = R.t.slot || null;
      const was = R.saved && dirty() && byId(R.saved.id) ? JSON.parse(JSON.stringify(byId(R.saved.id))) : null;
      const t = await saveTone({ id: R.saved ? R.saved.id : undefined, name, kind: k, gear: R.t.gear, slot, from: (tone && tone.from) || null, ir: R.t.ir || null, autoCab: R.t.autoCab !== false, capture: R.t.capture || null, cabId: R.t.cabId || null });
      const kept = () => tidyUp(JSON.parse(JSON.stringify(t)));
      R.saved = kept();
      Object.assign(stored || {}, kept());
      if (!stored) stored = kept();
      did('tone-make');
      useTone(t.id);
      fillKeys();
      drawTop();
      // 4.18: each piece checked over in order, then the sticker
      if (build) build.skip();
      const b = board;
      await playSave(b, R.t);
      // 4.9: the inspection sticker slapped on the board
      stamp(boardWrap, scrap(Math.random() < 0.75 ? 'engineers-inspection' : 'eq-sign', { cls: 'saved-stamp' }));
      const back = async () => {
        const old = await saveTone({ ...was, slot: t.slot, undo: true });
        if (onSaved) onSaved(old, { undone: true });
        if (open === m && R.saved) (Object.assign(stored, tidyUp(JSON.parse(JSON.stringify(old)))), drawTop());
      };
      toast({ title: was ? `Saved over ${t.name}` : `Saved “${t.name}”`, message: t.slot ? `On key ${slotKeyWords(t.slot)}: press ${slotKeyWords(t.slot)} while you play.` : 'It’s in Tones › Your tones.', kind: 'ok', timeout: was ? 10000 : 3000, actions: was ? [{ label: 'Undo', onClick: back }] : [] });
      if (onSaved) onSaved(t);
    } catch (err) {
      toast({ title: 'Couldn’t save the tone', message: err.message, kind: 'err' });
    }
  }
  /** A second tone from what's on the board; the one you had stays as it was saved. */
  async function saveAsNew() {
    try {
      const t = await saveNewTone({ name: R.t.name, kind: k, gear: R.t.gear, slot: null, from: (tone && tone.from) || null, ir: R.t.ir || null, autoCab: R.t.autoCab !== false, capture: R.t.capture || null, cabId: R.t.cabId || null });
      if (!t) return;
      R.saved = tidyUp(JSON.parse(JSON.stringify(t)));
      stored = tidyUp(JSON.parse(JSON.stringify(t)));
      R.t.name = nameIn.value = t.name;
      R.t.slot = null;
      useTone(t.id);
      fillKeys();
      drawTop();
      toast({ title: `${t.name} is in your tones`, message: 'The one you had is as it was.', kind: 'ok', timeout: 3000 });
      if (onSaved) onSaved(t);
    } catch (err) {
      toast({ title: 'Couldn’t save the tone', message: err.message, kind: 'err' });
    }
  }
  async function tryClose() {
    if (!bench && dirty() && (R.saved || hist.canUndo)) {
      const ok = await confirmDialog({ title: R.saved ? 'Close without saving your changes?' : 'Close without saving?', message: R.saved ? 'Your last changes aren’t saved. The tone stays as you last saved it.' : 'This tone isn’t saved yet. It’s gone when you close.', confirm: 'Close', danger: true });
      if (!ok) return;
    }
    m.close();
  }
  function cleanup() {
    open = null;
    clearInterval(meterT);
    clearTimeout(liveTimer);
    rig.removeEventListener('change', showLive);
    document.removeEventListener('keydown', keys, true);
    if (build) build.skip();
    if (board) board.dispose();
    if (panel && panel.dispose) panel.dispose();
    if (demoPlaying() === 'rigroom') stopDemo();
    if (bench) bench.onBack(R.t);
    else if (R.saved) useTone(R.saved.id); // the tone as saved (unsaved tweaks after a save are dropped)
    else restore();
  }
  function keys(e) {
    if (topModal() !== m) return; // a question on top of the rig
    if (build && build.running() && e.key === 'Escape') return (e.preventDefault(), e.stopPropagation(), build.skip());
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key.toLowerCase() === 'z' && !typing) (e.preventDefault(), e.stopPropagation(), e.shiftKey ? redo() : undo());
    else if (ctrl && e.key.toLowerCase() === 'y' && !typing) (e.preventDefault(), e.stopPropagation(), redo());
    else if (ctrl && e.key.toLowerCase() === 's') (e.preventDefault(), e.stopPropagation(), save());
    else if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), R.replace !== null ? ((R.replace = null), drawInspect(), drawWall()) : tryClose());
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && R.t.gear[R.sel] && R.t.gear[R.sel].slot !== 'amp' && !e.target.closest('.rknob')) (e.preventDefault(), removeAt(R.sel));
  }
  // on the document: a click on the board rebuilds it, and focus falls back to the page
  document.addEventListener('keydown', keys, true);
  room.tabIndex = -1;

  if (add) {
    const it = items.find((x) => x.key === add || (x.keys && (x.key === add || Object.values(x.keys).includes(add))));
    if (it) {
      R.cat = it.cat;
      addGear(it);
      hist.clear();
    }
  }
  hear();
  drawAll({ animate: isNew && !add });
  setTimeout(() => (isNew && !add ? nameIn.focus() : room.focus()), 40);
  return m;
}

export { knobHelp, defaultSlot, gearInfo };
