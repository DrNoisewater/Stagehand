/**
 * The edit screen: check and fix a chart Stagehand made from your playing
 * (a riff, or your own part for a song).
 *
 * Hear it three ways on one clock: your take (through your tone), the chart
 * played back on a plucked string, or both, with what you played over
 * underneath. They're mixed into one track, so they can't drift apart, and
 * slower speeds keep the pitch. Loop a stretch by dragging across the
 * waveform. Fix notes on the tab: drag to move, drag up or down to put the
 * same note on another string, ↑↓ for a fret, type a fret number, drag the end
 * of a note to change how long it rings, double-click to add, Delete to remove.
 * Amber dashed notes are the ones Stagehand wasn't sure of: C marks one
 * checked; dashed outlines are notes it heard but didn't chart (click to add).
 * Nothing changes the part until you Save; your edits survive a fresh analysis.
 */
import { api } from './api.js';
import { rig } from './rig.js';
import { emit } from './store.js';
import { h, icon, toast, confirmDialog, showMenu } from './ui.js';
import { renderTone } from './render.js';
import { steadyMarks } from './transcribe.js';
import { buildTab, setNeckHabit } from './tabfit.js';
import { parseWav } from './audio-engine.js';
import { wav16 } from './groove.js';
import { edit, flatten, soundsOf, synth } from './editmodel.js';
import * as stage from './stage.js';

const STRING = ['#ff4b55', '#ffcf3a', '#3da5ff', '#ff9a3c', '#45d07c', '#b67dff'];
const RIFFS = '__riffs__';
const WAVE_H = 70;
let LANE = 34; // grows to fill the screen (layout)
const RULER = 20;

const fmtT = (s) => `${Math.floor(Math.max(0, s) / 60)}:${(Math.max(0, s) % 60).toFixed(1).padStart(4, '0')}`;

function css(name, fallback) {
  // read from the edit screen: it sits inside the app, where your appearance sets the colours
  return getComputedStyle(document.querySelector('.ced') || document.body).getPropertyValue(name).trim() || fallback;
}

/** Opens the edit screen for one of your parts or riffs. Resolves when it closes ({ saved }). */
export async function openEditor({ songId, partId, onSaved } = {}) {
  const part = await api.parts.get(songId, partId);
  if (!part || !part.events) return toast({ title: 'Nothing to edit yet', message: 'This part hasn’t been charted.', kind: 'info' });
  const riff = songId === RIFFS;
  const kind = part.kind === 'bass' ? 'bass' : 'guitar';
  const lanes = kind === 'bass' ? 4 : 6;
  const o = { kind, tuning: part.take.physical || [], maxFret: 24, hand: part.hand ?? null }; // hand: the fret you played at (null: Stagehand picks)
  const beats = part.tab ? part.tab.beats || [] : part.beats || [];

  // ---- the stretch of song on screen
  const live = part.events.filter((e) => e.keep !== false);
  const t0 = riff ? 0 : Math.max(0, Math.min(...live.map((e) => e.t), Infinity) - 1.5);
  const t1 = riff ? part.take.backing.length || part.riff.seconds : Math.max(...live.map((e) => e.t + (e.dur || 0)), t0 + 4) + 1.5;
  const span = Math.max(1, t1 - (Number.isFinite(t0) ? t0 : 0));
  const A = Number.isFinite(t0) ? t0 : 0;

  // ---- state
  let events = JSON.parse(JSON.stringify(part.events));
  const undo = [];
  let dirty = false;
  let sel = null; // { ev, s }
  let pxs = 140; // pixels per second (zoom)
  const hear = { take: true, chart: true, back: true, vt: 0.9, vc: 0.8, vb: 0.6, speed: 1 };
  let loop = null; // [a, b] song seconds

  // ---- the screen
  const root = h('div.ced', { role: 'dialog', 'aria-label': 'Edit chart', tabindex: '-1' });
  const title = h('div.ced-title', null, h('b', { text: part.name }), h('span.ced-sub', { text: `${riff ? 'Riff' : 'Your part'} · ${kind === 'bass' ? 'Bass' : 'Guitar'}` }));
  const tag = h('span.ced-tag', { text: riff ? 'Riff' : 'Part' });
  const playBtn = h('button.round-play.ced-play', { type: 'button', html: icon('play'), title: 'Play or pause (Space)', 'aria-label': 'Play' });
  const timeEl = h('span.ced-time');
  const seg = (label, items, get, set) => {
    const g = h('div.gseg.ced-seg', { role: 'group', 'aria-label': label });
    for (const [v, text, tip] of items) {
      const b = h('button', { type: 'button', text, title: tip || '' });
      b.onclick = () => {
        set(v);
        paintSegs();
      };
      b.dataset.v = String(v);
      g.append(b);
    }
    g.paint = () => g.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(String(get()) === b.dataset.v)));
    return g;
  };
  const stemPart = String(part.source || '').startsWith('stem');
  const hearSeg = seg('What you hear', [['take', stemPart ? 'Stem' : 'My take', stemPart ? 'The separated stem it was charted from' : 'Your recording, through your tone'], ['chart', 'Chart', 'The chart, played on a plucked string'], ['both', 'Both']], () => (hear.take && hear.chart ? 'both' : hear.take ? 'take' : 'chart'), (v) => {
    hear.take = v !== 'chart';
    hear.chart = v !== 'take';
    remix();
  });
  const speedSeg = seg('Speed', [[0.5, '50%'], [0.75, '75%'], [1, '100%']], () => hear.speed, (v) => {
    hear.speed = v;
    audio.playbackRate = v;
  });
  const backBtn = h('button.chip.ced-back', { type: 'button', html: `${icon('drum')}<span>${riff ? 'Groove' : 'Song'}</span>`, title: riff ? 'What you jammed over, underneath' : 'The song, underneath' });
  backBtn.onclick = () => {
    hear.back = !hear.back;
    paintSegs();
    remix();
  };
  const vol = (label, key) => {
    const r = h('input.ced-vol', { type: 'range', min: '0', max: '1', step: '0.05', value: String(hear[key]), 'aria-label': label, title: label });
    r.oninput = () => {
      hear[key] = Number(r.value);
      remixSoon();
    };
    return r;
  };
  const vols = h('div.ced-vols', null, h('label', { html: icon('wave'), title: 'Take volume' }, vol('Take volume', 'vt')), h('label', { html: icon('guitar'), title: 'Chart volume' }, vol('Chart volume', 'vc')), h('label', { html: icon('drum'), title: riff ? 'Groove volume' : 'Song volume' }, vol(riff ? 'Groove volume' : 'Song volume', 'vb')));
  const loopBtn = h('button.chip.ced-loop', { type: 'button', html: `${icon('repeat')}<span>Loop</span>`, title: 'Drag across the waveform to loop a stretch; click to stop looping' });
  loopBtn.onclick = () => {
    loop = null;
    draw();
  };
  const prevBtn = h('button.btn.small.ghost.icon-only', { type: 'button', html: icon('chevronLeft'), title: 'Previous to check', 'aria-label': 'Previous to check' });
  const nextBtn = h('button.btn.small.ghost.icon-only', { type: 'button', html: icon('chevronRight'), title: 'Next to check', 'aria-label': 'Next to check' });
  const checkBtn = h('button.btn.soft.ced-right', { type: 'button', html: `${icon('check')}<span>It’s right</span><kbd>C</kbd>`, title: 'Mark the selected note checked (C)' });
  const delBtn = h('button.btn.small.ghost.icon-only.ced-del', { type: 'button', html: icon('trash'), title: 'Delete the note (Delete)', 'aria-label': 'Delete the note' });
  // the bubble on the picked note: a fret down or up, it's right, delete
  const fretDown = h('button.btn.small.ghost.icon-only', { type: 'button', html: icon('chevron'), title: 'A fret down (↓)', 'aria-label': 'A fret down' });
  const fretUp = h('button.btn.small.ghost.icon-only', { type: 'button', html: icon('chevronUp'), title: 'A fret up (↑)', 'aria-label': 'A fret up' });
  const fretNum = h('b.ced-fret');
  const popOk = h('button.btn.small.ghost.icon-only.ced-ok', { type: 'button', html: icon('check'), title: 'It’s right (C)', 'aria-label': 'It’s right' });
  const pop = h('div.ced-pop', { hidden: true }, fretDown, fretNum, fretUp, h('span.ced-vsep'), popOk, delBtn);
  fretDown.onclick = () => sel && apply({ kind: 'pitch', ev: sel.ev, s: sel.s, by: -1 });
  fretUp.onclick = () => sel && apply({ kind: 'pitch', ev: sel.ev, s: sel.s, by: 1 });
  popOk.onclick = () => checkBtn.click();
  // To check: the notes Stagehand wasn't sure of, with a ring for how many you've done
  const firstUnsure = new Set(part.events.map((e, i) => (e.unsure && e.keep !== false ? i : -1)).filter((i) => i >= 0)).size;
  const ringArc = h('i.ced-ringfill');
  const ringNum = h('b.ced-ringnum');
  const ring = h('div.ced-ring', null, ringArc, ringNum);
  const checkList = h('div.ced-checks');
  const rail = h('div.card.ced-rail', null, h('div.ced-railhead', null, ring, h('div', null, h('b', { text: 'To check' }), h('small', { text: 'Click one to jump there' })), h('span.grow'), prevBtn, nextBtn), checkList, h('span.grow'), checkBtn);
  let checkSig = '';
  // where your hand was: the same notes can be played in several places on the neck
  const handBtn = h('button.btn.small.soft', { type: 'button', title: 'Where you played it on the neck' });
  const handLabel = () => (handBtn.innerHTML = `${icon('hand')}<span>${o.hand == null ? 'Neck: auto' : o.hand === 0 ? 'Neck: open' : `Neck: fret ${o.hand}`}</span>`);
  handLabel();
  handBtn.onclick = () => {
    const r = handBtn.getBoundingClientRect();
    const pick = (v) => () => {
      if (o.hand === v) return;
      o.hand = v;
      handLabel();
      dirty = true;
      draw();
      remixSoon();
    };
    showMenu(r.left, r.bottom + 4, [
      { label: 'Auto (Stagehand picks)', onClick: pick(null) },
      { label: 'Open strings and low frets', onClick: pick(0) },
      ...[3, 5, 7, 9, 12].map((f) => ({ label: `Around fret ${f}`, onClick: pick(f) })),
    ]);
  };
  const undoBtn = h('button.btn.ghost.icon-only', { type: 'button', html: icon('restore'), title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo' });
  const zoomIn = h('button.btn.small.ghost.icon-only', { type: 'button', 'aria-label': 'Zoom in', title: 'Zoom in', html: icon('zoomIn') });
  const zoomOut = h('button.btn.small.ghost.icon-only', { type: 'button', 'aria-label': 'Zoom out', title: 'Zoom out', html: icon('zoomOut') });
  const saveBtn = h('button.btn.primary', { type: 'button', html: `${icon('check')}<span>Save</span>`, title: 'Save (Ctrl+S)' });
  const closeBtn = h('button.btn.ghost.icon-only', { type: 'button', html: icon('x'), title: 'Close (Esc)', 'aria-label': 'Close' });
  const exportBtn = h('button.btn.ghost.icon-only', { type: 'button', html: icon('external'), title: 'Export for Rocksmith (with DLC Builder)', 'aria-label': 'Export for Rocksmith' });
  exportBtn.onclick = async () => {
    if (dirty) await saveBtn.onclick();
    (await import('./rsexport.js')).exportForRocksmith(songId, partId);
  };
  const count = h('span.ced-count', { html: '<i></i><span></span>' });
  const canvas = h('canvas.ced-canvas');
  const head = h('div.ced-playhead', { 'aria-hidden': 'true' });
  const stageEl = h('div.ced-stage', null, canvas, head, pop);
  const scroller = h('div.ced-scroll', null, stageEl);
  // the highway preview: the chart as it will come at you, live while you edit
  const hwWrap = h('div.ced-hw', null, h('span.ced-hwlabel', { text: 'On the highway' }));
  let ptab = null;
  let previewOn = false;
  // the real highway (your look, your venue) sits exactly over this box
  const placePreview = () => {
    const r = hwWrap.getBoundingClientRect();
    const de = document.documentElement.style;
    de.setProperty('--hwp-top', `${r.top}px`);
    de.setProperty('--hwp-left', `${r.left}px`);
    de.setProperty('--hwp-w', `${r.width}px`);
    de.setProperty('--hwp-h', `${r.height}px`);
    if (previewOn) stage.previewResize();
  };
  const keys = h('div.ced-keys', { html: '<span><kbd>Space</kbd>play</span><span><kbd>↑</kbd><kbd>↓</kbd>fret</span><span><kbd>Shift</kbd>+<kbd>↑</kbd>string</span><span><kbd>C</kbd>it’s right</span><span><kbd>Del</kbd>remove</span><span>drag to move · double-click to add</span>', title: 'Drag a note to move it, up or down for another string; drag its end to ring longer; type a fret number; double-click to add' });
  const status = h('div.ced-status', { role: 'status', text: 'Getting your take ready…' });
  root.append(
    h('div.ced-top', null, closeBtn, tag, title, h('span.grow'), status, count, undoBtn, h('span.ced-vsep'), exportBtn, saveBtn),
    h('div.ced-mid', null, hwWrap, rail),
    h('div.ced-tab', null, scroller, keys),
    h('div.card.ced-dock', null, playBtn, timeEl, h('span.ced-vsep'), hearSeg, backBtn, speedSeg, loopBtn, h('span.grow'), vols, h('span.ced-vsep'), handBtn, zoomOut, zoomIn)
  );
  // inside the app, so your appearance (Settings › Appearance) styles it like everything else
  (document.getElementById('app') || document.body).append(root);
  // the appearance's main button colour marks loops, notes to check and the playhead
  root.style.setProperty('--ced-acc', getComputedStyle(saveBtn).backgroundColor);
  root.focus();
  function paintSegs() {
    hearSeg.paint();
    speedSeg.paint();
    backBtn.setAttribute('aria-pressed', String(hear.back));
  }
  paintSegs();

  // ---- the audio: your take, the chart, what you played over; one track
  const audio = new Audio();
  audio.preservesPitch = true;
  audio.crossOrigin = 'anonymous';
  // through the same output as the song (Stagehand's sound path), never Windows' default:
  // in the fastest sound mode the sound engine has the speakers to itself
  let route = null;
  stage.engine
    .extraOut()
    .then(({ ctx, node }) => {
      route = ctx.createMediaElementSource(audio);
      route.connect(node);
    })
    .catch((e) => console.warn('edit screen: playing through the default output', e));
  let rate = 48000;
  let take = null; // { L, R } on the screen's timeline
  let back = null;
  let chartPcm = null;
  let url = null;
  const len = () => Math.ceil(span * rate);
  async function loadAudio() {
    try {
      const a = await api.parts.audio(songId, partId);
      const dry = new Float32Array(a.pcm.buffer, a.pcm.byteOffset, a.pcm.byteLength / 4);
      rate = a.rate;
      let L = dry;
      let R = dry;
      // a take you played sounds through your tone; a stem is already the record's sound
      if (!String(part.source || '').startsWith('stem')) try {
        const t = await renderTone(rig.tone, dry, rate, { ...rig.knobs, volume: Math.max(0.35, rig.knobs.volume ?? 0.7) });
        L = t.L;
        R = t.R;
      } catch (_) {}
      // where each moment of the recording sits in the song: the same timing marks the notes use
      take = placeByMarks(L, R, part.take.marks || [], part.take.delay || 0);
    } catch (err) {
      takeErr = `Your take couldn’t be loaded (${err.message}). The chart still plays.`;
    }
    try {
      const info = await api.audio.prepare(riff ? `riff:${partId}` : songId);
      const buf = await (await fetch(info.url)).arrayBuffer();
      const w = parseWav(buf);
      const pcm = new Int16Array(buf, w.dataOffset, w.frames * w.channels);
      const n = len();
      const L = new Float32Array(n);
      const R = new Float32Array(n);
      const ratio = w.sampleRate / rate;
      for (let i = 0; i < n; i++) {
        const j = Math.floor((A + i / rate) * w.sampleRate);
        if (j < 0 || j >= w.frames) continue;
        L[i] = pcm[j * w.channels] / 32768;
        R[i] = pcm[j * w.channels + (w.channels > 1 ? 1 : 0)] / 32768;
      }
      void ratio;
      back = { L, R };
    } catch (_) {
      back = null;
      backBtn.disabled = true;
    }
    status.textContent = takeErr;
    if (!take) hear.take = false;
    paintSegs();
    remix();
    draw();
  }
  let takeErr = '';
  function placeByMarks(L, R, marks0, delay) {
    const n = len();
    const oL = new Float32Array(n);
    const oR = new Float32Array(n);
    const marks = marks0.length ? steadyMarks(marks0, rate) : [[0, A, 1, true]];
    // looped: only the pass that's the chart (the others would sit on top of it)
    const pass = part.passes && part.passes.length > 1 ? part.passes[part.pass ?? part.passes.length - 1] : null;
    const p0 = pass ? Math.round(pass.from * rate) : 0;
    const p1 = pass ? Math.round(pass.to * rate) : Infinity;
    for (let k = 0; k < marks.length; k++) {
      const [si, st, speed, playing] = marks[k];
      const run = playing ? speed : 0;
      if (!run) continue; // paused: the song stood still, nothing to line up
      const from = Math.max(k === 0 ? 0 : si, p0);
      const to = Math.min(k + 1 < marks.length ? marks[k + 1][0] : L.length, L.length, p1);
      if (to <= from) continue;
      // song time along this stretch: towards the next mark when it carries straight on
      const nx = marks[k + 1];
      const along = nx && nx[2] === speed && nx[3] && Math.abs(nx[1] - (st + ((nx[0] - si) / rate) * run)) < 0.25;
      const per = along && nx[0] > si ? (nx[1] - st) / (nx[0] - si) : run / rate;
      const tOf = (i) => st + (i - si) * per - delay * run;
      // every screen sample in the stretch takes the recording's nearest sample: no gaps
      const j0 = Math.max(0, Math.ceil((tOf(from) - A) * rate));
      const j1 = Math.min(n, Math.ceil((tOf(to) - A) * rate));
      for (let j = j0; j < j1; j++) {
        const i = Math.min(to - 1, Math.max(from, Math.round(si + (j / rate + A + delay * run - st) / per)));
        oL[j] = L[i];
        oR[j] = R[i];
      }
    }
    return { L: oL, R: oR };
  }
  function place(L, R, offSec) {
    const n = len();
    const oL = new Float32Array(n);
    const oR = new Float32Array(n);
    const off = Math.round(offSec * rate);
    for (let i = 0; i < L.length; i++) {
      const j = i + off;
      if (j < 0 || j >= n) continue;
      oL[j] = L[i];
      oR[j] = R[i];
    }
    return { L: oL, R: oR };
  }
  let remixT = 0;
  const remixSoon = () => {
    clearTimeout(remixT);
    remixT = setTimeout(remix, 120);
  };
  function remix() {
    chartPcm = synth(soundsOf(events), A, span, rate);
    const n = len();
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    const add = (src, g) => {
      if (!src || !g) return;
      for (let i = 0; i < n; i++) {
        L[i] += src.L[i] * g;
        R[i] += src.R[i] * g;
      }
    };
    if (hear.take) add(take, hear.vt);
    if (hear.chart) add({ L: chartPcm, R: chartPcm }, hear.vc);
    if (hear.back) add(back, hear.vb);
    for (let i = 0; i < n; i++) {
      L[i] = Math.tanh(L[i]);
      R[i] = Math.tanh(R[i]);
    }
    const was = audio.currentTime;
    const playing = !audio.paused;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(new Blob([wav16(L, R, rate)], { type: 'audio/wav' }));
    audio.src = url;
    audio.playbackRate = hear.speed;
    audio.currentTime = was || 0;
    if (playing) audio.play().catch(() => {});
  }
  playBtn.onclick = () => (audio.paused ? audio.play().catch(() => {}) : audio.pause());
  audio.onplay = audio.onpause = () => {
    playBtn.innerHTML = icon(audio.paused ? 'play' : 'pause');
    playBtn.setAttribute('aria-label', audio.paused ? 'Play' : 'Pause');
  };

  // ---- drawing
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = () => Math.max(scroller.clientWidth - 2, Math.ceil(span * pxs));
  let H = RULER + WAVE_H + lanes * LANE + 12;
  const xOf = (t) => (t - A) * pxs;
  const tOf = (x) => A + x / pxs;
  const laneY = (s) => RULER + WAVE_H + 6 + (lanes - 1 - s) * LANE + LANE / 2;
  const sOfY = (y) => lanes - 1 - Math.floor((y - RULER - WAVE_H - 6) / LANE);
  let flat = [];
  function layout() {
    // the strings share the height there is: bigger notes, easier to grab
    LANE = Math.max(34, Math.min(72, Math.floor((scroller.clientHeight - RULER - WAVE_H - 22) / lanes)));
    H = RULER + WAVE_H + lanes * LANE + 12;
    const w = W();
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${H}px`;
    stageEl.style.width = `${w}px`;
    stageEl.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }
  function draw(drag = null) {
    flat = flatten(events, o);
    ptab = buildTab({ ...part, hand: o.hand, events, physical: part.take.physical, drop: part.take.drop, length: part.take.backing.length });
    ptab.mine = true;
    if (previewOn) stage.previewTab(ptab);
    const w = W();
    ctx.clearRect(0, 0, w, H);
    const ink = css('--ink', '#eceef6');
    const rule = css('--rule', '#3b4248');
    const deck = css('--deck', '#1a1d20');
    const accent = css('--ced-acc', css('--tungsten', '#ffb547'));
    ctx.fillStyle = deck;
    ctx.fillRect(0, 0, w, RULER);
    // the ruler: bars (numbered) and beats from the chart
    ctx.font = `700 10px ${css('--font', 'Archivo, sans-serif')}`;
    ctx.textBaseline = 'middle';
    for (const b of beats) {
      if (b.t < A || b.t > A + span) continue;
      const x = xOf(b.t);
      ctx.fillStyle = rule;
      ctx.globalAlpha = b.m > 0 ? 1 : 0.4;
      ctx.fillRect(x, b.m > 0 ? 0 : RULER, 1, H - (b.m > 0 ? 0 : RULER));
      ctx.globalAlpha = 1;
      if (b.m > 0) {
        ctx.fillStyle = css('--ink-3', '#97a3aa');
        ctx.fillText(String(b.m), x + 3, RULER / 2);
      }
    }
    if (!beats.length) {
      ctx.fillStyle = css('--ink-3', '#97a3aa');
      for (let s = Math.ceil(A); s < A + span; s++) ctx.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, xOf(s) + 3, RULER / 2);
    }
    // the loop
    if (loop) {
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.1;
      ctx.fillRect(xOf(loop[0]), RULER, xOf(loop[1]) - xOf(loop[0]), H - RULER);
      ctx.globalAlpha = 1;
      ctx.fillRect(xOf(loop[0]), RULER - 3, xOf(loop[1]) - xOf(loop[0]), 3);
      ctx.fillRect(xOf(loop[0]), RULER, 2, H - RULER);
      ctx.fillRect(xOf(loop[1]) - 2, RULER, 2, H - RULER);
    }
    // your take's waveform
    if (take) {
      const mid = RULER + WAVE_H / 2;
      ctx.fillStyle = css('--ink-3', '#97a3aa');
      ctx.globalAlpha = 0.55;
      const per = rate / pxs;
      for (let x = 0; x < w; x++) {
        let m = 0;
        for (let i = Math.floor(x * per), e = Math.min(take.L.length, Math.floor((x + 1) * per)); i < e; i += 4) m = Math.max(m, Math.abs(take.L[i]));
        const hh = Math.min(WAVE_H / 2 - 2, m * WAVE_H * 0.9);
        ctx.fillRect(x, mid - hh, 1, Math.max(1, hh * 2));
      }
      ctx.globalAlpha = 1;
    }
    // strings
    for (let s = 0; s < lanes; s++) {
      ctx.fillStyle = STRING[s];
      ctx.globalAlpha = 0.35;
      ctx.fillRect(0, laneY(s), w, 1.5);
    }
    ctx.globalAlpha = 1;
    // notes
    let pick = null;
    ctx.textAlign = 'center';
    ctx.font = `800 13px ${css('--font', 'Archivo, sans-serif')}`;
    for (const n of flat) {
      let t = n.t;
      let s = n.s;
      let dur = n.dur || 0;
      if (drag && drag.n === n) {
        if (drag.mode === 'move') t = drag.t;
        if (drag.mode === 'move' && drag.s !== undefined) s = drag.s;
        if (drag.mode === 'length') dur = drag.dur;
      }
      const x = xOf(t);
      const y = laneY(s);
      const picked = sel && sel.ev === n.ev && sel.s === n.s && !n.maybe;
      if (dur >= 0.25 && !n.maybe) {
        ctx.fillStyle = STRING[s];
        ctx.globalAlpha = 0.5;
        ctx.fillRect(x, y - 3, dur * pxs, 6);
        ctx.globalAlpha = 1;
      }
      // a coloured disc per string (like the highway), dashed ring when Stagehand wasn't sure, white ring when picked
      const label = n.maybe ? `+${n.f}` : String(n.f);
      const r = Math.max(11, Math.min(15, LANE * 0.34, ctx.measureText(label).width / 2 + 5));
      if (n.maybe) {
        ctx.strokeStyle = ink;
        ctx.globalAlpha = 0.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = ink;
        ctx.fillText(label, x, y + 0.5);
        ctx.globalAlpha = 1;
        continue;
      }
      ctx.shadowColor = picked ? ink : n.unsure ? accent : STRING[s];
      ctx.shadowBlur = picked ? 16 : n.unsure ? 10 : 5;
      ctx.fillStyle = STRING[s];
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      if (n.unsure) {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.arc(x, y, r + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (picked) {
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x, y, r + 3, 0, Math.PI * 2);
        ctx.stroke();
        pick = { x, y, r, f: n.f };
      }
      ctx.lineWidth = 1;
      ctx.fillStyle = '#0d0f13';
      ctx.fillText(label, x, y + 0.5);
    }
    ctx.textAlign = 'left';
    const unsure = new Set(events.map((e, i) => (e.unsure && e.keep !== false ? i : -1)).filter((i) => i >= 0)).size;
    const notes = flat.filter((n) => !n.maybe).length;
    count.lastChild.textContent = dirty ? 'Not saved yet' : `${notes} note${notes === 1 ? '' : 's'} · saved`;
    count.classList.toggle('ced-dirty', dirty);
    // the bubble sits just above the picked note
    pop.hidden = !pick;
    if (pick) {
      fretNum.textContent = String(pick.f);
      pop.style.left = `${Math.max(4, pick.x - 80)}px`;
      pop.style.top = `${Math.max(RULER + 2, pick.y - pick.r - 50)}px`;
    }
    loopBtn.setAttribute('aria-pressed', String(!!loop));
    paintChecks(unsure);
    undoBtn.disabled = !undo.length;
    const hasSel = !!sel;
    checkBtn.disabled = !hasSel;
    delBtn.disabled = !hasSel;
    prevBtn.disabled = nextBtn.disabled = !unsure;
  }
  function paintChecks(left) {
    const done = Math.max(0, firstUnsure - left);
    const all = Math.max(firstUnsure, left);
    ring.style.setProperty('--p', all ? done / all : 1);
    ringNum.textContent = all ? `${done}/${all}` : '';
    ring.classList.toggle('ced-allgood', !left);
    const list = events.map((e, i) => ({ e, i })).filter(({ e }) => e.unsure && e.keep !== false);
    const sig = `${list.map(({ e, i }) => `${i}:${e.t}`).join(',')}|${sel ? sel.ev : ''}`;
    if (sig === checkSig) return;
    checkSig = sig;
    checkList.replaceChildren();
    if (!list.length) checkList.append(h('p.ced-none', { html: `${icon('check')}<span>All checked</span>` }));
    for (const { e, i } of list) {
      const n = flat.find((x) => x.ev === i && !x.maybe);
      const b = h('button.ced-checkrow', { type: 'button' }, h('i', { style: `background:${n ? STRING[n.s] : 'var(--ink-3)'}` }), h('span', { text: n ? `Fret ${n.f}` : 'A note' }), h('small', { text: fmtT(e.t - A) }));
      b.classList.toggle('on', !!sel && sel.ev === i);
      b.onclick = () => goTo(i);
      checkList.append(b);
    }
  }
  function round(c, x, y, w, hh, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + hh, r);
    c.arcTo(x + w, y + hh, x, y + hh, r);
    c.arcTo(x, y + hh, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  // ---- edits
  function apply(op) {
    const r = edit(events, op, o);
    if (r.error) {
      toast({ title: r.error, kind: 'info', timeout: 1800 });
      return false;
    }
    undo.push(events);
    if (undo.length > 100) undo.shift();
    events = r.events;
    dirty = true;
    draw();
    remixSoon();
    return true;
  }
  undoBtn.onclick = () => {
    if (!undo.length) return;
    events = undo.pop();
    dirty = true;
    sel = null;
    draw();
    remixSoon();
  };
  checkBtn.onclick = () => sel && apply({ kind: 'checked', ev: sel.ev });
  delBtn.onclick = () => {
    if (!sel) return;
    if (apply({ kind: 'delete', ev: sel.ev, s: sel.s })) sel = null;
    draw();
  };
  const jump = (dir) => {
    const cur = sel ? events[sel.ev].t : audio.currentTime + A;
    const list = events.map((e, i) => ({ e, i })).filter(({ e }) => e.unsure && e.keep !== false);
    const next = dir > 0 ? list.find(({ e }) => e.t > cur + 0.001) || list[0] : [...list].reverse().find(({ e }) => e.t < cur - 0.001) || list[list.length - 1];
    if (next) goTo(next.i);
  };
  const goTo = (i) => {
    const next = { i, e: events[i] };
    const n = flatten(events, o).find((x) => x.ev === next.i && !x.maybe);
    sel = n ? { ev: n.ev, s: n.s } : null;
    // loop the bar around it, so you can hear it again and again
    loop = [Math.max(A, next.e.t - 1), Math.min(A + span, next.e.t + (next.e.dur || 0.3) + 1)];
    audio.currentTime = loop[0] - A;
    scroller.scrollLeft = xOf(next.e.t) - scroller.clientWidth / 2;
    draw();
  };
  prevBtn.onclick = () => jump(-1);
  nextBtn.onclick = () => jump(1);
  zoomIn.onclick = () => {
    pxs = Math.min(600, pxs * 1.4);
    layout();
  };
  zoomOut.onclick = () => {
    pxs = Math.max(40, pxs / 1.4);
    layout();
  };

  // ---- pointer: select, drag to move / change string / ring longer; waveform: loop
  const hit = (x, y) => {
    let best = null;
    for (const n of flat) {
      const dx = Math.abs(xOf(n.t) - x);
      const dy = Math.abs(laneY(n.s) - y);
      if (dx < 16 && dy < 13 && (!best || dx + dy < best.d)) best = { n, d: dx + dy };
    }
    return best && best.n;
  };
  const endHit = (x, y) => flat.find((n) => !n.maybe && (n.dur || 0) >= 0.25 && Math.abs(xOf(n.t + n.dur) - x) < 7 && Math.abs(laneY(n.s) - y) < 8);
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    canvas.setPointerCapture(e.pointerId);
    if (y < RULER + WAVE_H) {
      drag = { mode: 'loop', a: tOf(x), x0: x };
      return;
    }
    const end = endHit(x, y);
    if (end) {
      sel = { ev: end.ev, s: end.s };
      drag = { mode: 'length', n: end, dur: end.dur };
      return;
    }
    const n = hit(x, y);
    if (!n) {
      sel = null;
      draw();
      return;
    }
    if (n.maybe) {
      apply({ kind: 'maybe', ev: n.ev, midi: n.midi });
      return;
    }
    sel = { ev: n.ev, s: n.s };
    if (audio.paused) audio.currentTime = Math.max(0, n.t - A - 0.8); // the highway shows it coming
    drag = { mode: 'move', n, x0: x, y0: y, t: n.t, moved: false };
    draw();
  });
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    canvas.style.cursor = y < RULER + WAVE_H ? 'col-resize' : endHit(x, y) ? 'ew-resize' : hit(x, y) ? 'grab' : 'default';
    if (!drag) return;
    if (drag.mode === 'loop') {
      const b = tOf(x);
      loop = Math.abs(x - drag.x0) > 6 ? [Math.min(drag.a, b), Math.max(drag.a, b)] : null;
      draw();
    } else if (drag.mode === 'length') {
      drag.dur = Math.max(0.05, tOf(x) - drag.n.t);
      draw(drag);
    } else if (drag.mode === 'move') {
      if (Math.abs(x - drag.x0) > 3 || Math.abs(y - drag.y0) > 8) drag.moved = true;
      drag.t = drag.n.t + (x - drag.x0) / pxs;
      const s = Math.max(0, Math.min(lanes - 1, sOfY(y)));
      drag.s = Math.abs(y - drag.y0) > LANE / 2 ? s : undefined;
      draw(drag);
    }
  });
  canvas.addEventListener('pointerup', () => {
    const d = drag;
    drag = null;
    if (!d) return;
    if (d.mode === 'loop') {
      if (!loop) audio.currentTime = Math.max(0, d.a - A); // a click on the waveform: play from there
      draw();
    } else if (d.mode === 'length') apply({ kind: 'length', ev: d.n.ev, dur: d.dur });
    else if (d.mode === 'move' && d.moved) {
      if (d.s !== undefined && d.s !== d.n.s) {
        if (apply({ kind: 'string', ev: d.n.ev, s: d.n.s, to: d.s })) sel = { ev: d.n.ev, s: d.s };
      } else if (Math.abs(d.t - d.n.t) > 0.002) apply({ kind: 'move', ev: d.n.ev, t: d.t });
      draw();
    }
  });
  canvas.addEventListener('dblclick', (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (y < RULER + WAVE_H || hit(x, y)) return;
    const s = sOfY(y);
    if (s < 0 || s >= lanes) return;
    if (apply({ kind: 'add', t: tOf(x), s, f: 0 })) {
      const n = flatten(events, o).find((q) => !q.maybe && q.s === s && Math.abs(q.t - tOf(x)) < 0.031);
      sel = n ? { ev: n.ev, s } : null;
      draw();
    }
  });

  // ---- keys
  let digits = '';
  let digitT = 0;
  root.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
    const k = e.key;
    let used = true;
    if (k === ' ') playBtn.click();
    else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') undoBtn.click();
    else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 's') saveBtn.click();
    else if (k === 'Escape') closeBtn.click();
    else if (!sel) used = false;
    else if (k === 'Delete' || k === 'Backspace') delBtn.click();
    else if (k === 'c' || k === 'C') checkBtn.click();
    else if (k === 'ArrowUp' && e.shiftKey) apply({ kind: 'string', ev: sel.ev, s: sel.s, to: sel.s + 1 }) && (sel = { ev: sel.ev, s: sel.s + 1 }) && draw();
    else if (k === 'ArrowDown' && e.shiftKey) apply({ kind: 'string', ev: sel.ev, s: sel.s, to: sel.s - 1 }) && (sel = { ev: sel.ev, s: sel.s - 1 }) && draw();
    else if (k === 'ArrowUp') apply({ kind: 'pitch', ev: sel.ev, s: sel.s, by: 1 });
    else if (k === 'ArrowDown') apply({ kind: 'pitch', ev: sel.ev, s: sel.s, by: -1 });
    else if (k === 'ArrowLeft' || k === 'ArrowRight') apply({ kind: 'move', ev: sel.ev, t: events[sel.ev].t + (k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.05 : 0.01) });
    else if (/^[0-9]$/.test(k)) {
      // type a fret: "1" then "2" quickly is fret 12
      const now = performance.now();
      digits = now - digitT < 700 ? (digits + k).slice(-2) : k;
      digitT = now;
      apply({ kind: 'fret', ev: sel.ev, s: sel.s, f: Number(digits) });
    } else used = false;
    if (used) {
      e.preventDefault();
      e.stopPropagation();
    }
  });

  // ---- the playhead and the loop
  let raf = 0;
  const tick = () => {
    if (!root.isConnected) return;
    const t = audio.currentTime + A;
    if (loop && !audio.paused && t >= loop[1]) audio.currentTime = loop[0] - A;
    head.style.transform = `translateX(${xOf(t)}px)`;
    const tt = fmtT(t - A);
    if (timeEl.textContent !== tt) timeEl.innerHTML = `${tt} <small>/ ${fmtT(span)}</small>`;

    if (!audio.paused && !loop) {
      const x = xOf(t);
      if (x > scroller.scrollLeft + scroller.clientWidth - 60) scroller.scrollLeft = x - 80;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  root.__test = { notes: () => flat.map((n) => ({ ...n, x: xOf(n.t), y: laneY(n.s) })), events: () => events }; // tests

  // ---- save and close
  return new Promise((resolve) => {
    async function save() {
      part.events = events;
      part.hand = o.hand;
      setNeckHabit(kind, o.hand); // the next takes start where you said you play
      part.edited = true;
      part.tab = buildTab({ ...part, physical: part.take.physical, drop: part.take.drop, length: part.take.backing.length });
      part.tab.cents = part.take.cents || 0;
      await api.parts.save(part);
      dirty = false;
      draw();
      emit('parts');
      if (onSaved) onSaved(part);
      toast({ title: 'Saved', message: `${part.name}: your changes are in the chart.`, kind: 'ok', timeout: 2000 });
    }
    saveBtn.onclick = () => save().catch((err) => toast({ title: 'Couldn’t save', message: err.message, kind: 'err' }));
    closeBtn.onclick = async () => {
      if (dirty) {
        const keep = await confirmDialog({ title: 'Save your changes?', message: 'You changed the chart. Save before closing?', confirm: 'Save' });
        if (keep) await save().catch(() => {});
      }
      cancelAnimationFrame(raf);
      audio.pause();
      if (route) route.disconnect();
      previewOn = false;
      stage.endPreview();
      if (url) URL.revokeObjectURL(url);
      root.remove();
      resolve({ saved: !dirty });
    };
    layout();
    placePreview();
    stage.previewHighway({ id: `preview:${partId}`, title: part.name, artist: '', length: A + span, arrangements: [] }, ptab, {
      get position() {
        return audio.currentTime + A;
      },
      get playing() {
        return !audio.paused;
      },
      get speed() {
        return hear.speed;
      },
    });
    previewOn = true;
    const onResize = () => (root.isConnected ? (layout(), placePreview()) : window.removeEventListener('resize', onResize));
    window.addEventListener('resize', onResize);
    loadAudio();
  });
}
