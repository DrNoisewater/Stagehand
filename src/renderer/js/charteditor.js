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
import { buildTab, setNeckHabit, openStrings } from './tabfit.js';
import { parseWav } from './audio-engine.js';
import { wav16 } from './groove.js';
import { edit, flatten, soundsOf, synth, handOf } from './editmodel.js';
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
  const openMidi = openStrings(o.kind, o.tuning || [], 0);
  const NOTE = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  // a string by its open note, the way players say it ("A string", "Low E")
  const stringName = (s) => {
    const nm = NOTE[openMidi[s] % 12];
    return openMidi.filter((m) => m % 12 === openMidi[s] % 12).length > 1 ? `${s === 0 ? 'Low' : 'High'} ${nm}` : `${nm} string`;
  };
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
  let sel = null; // { ev, s }: the note you picked last
  let many = []; // [{ ev, s }]: several picked notes (Shift-click or a box)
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
  // where your hand was: move every note (or the picked ones) to a spot on the neck in one go
  const posWhat = h('span.ced-poswhat');
  const posBtns = [];
  const posBar = h('div.ced-posbar', { role: 'group', 'aria-label': 'Move notes up or down the neck' }, h('span.ced-poslabel', { html: `${icon('hand')}<span>Move to fret</span>` }));
  for (const [v, text, tip] of [[0, 'Open', 'Open strings and low frets'], [3, '3'], [5, '5'], [7, '7'], [9, '9'], [12, '12'], [null, 'Auto', 'Stagehand picks']]) {
    const b = h('button', { type: 'button', text, title: tip || `Around fret ${v}: your hand stays there, shifting only where it has to` });
    b.onclick = () => {
      const list = picked();
      const evs = list.length > 1 ? [...new Set(list.map((p) => p.ev))] : null;
      if (!apply({ kind: 'place', evs, hand: v })) return;
      if (!evs) o.hand = v; // the whole part: also where new notes and your next takes start
      many = [];
      sel = null;
      draw();
      toast({ title: `${evs ? `${evs.length} picks` : 'Every note'} moved ${v == null ? 'to where Stagehand thinks' : v === 0 ? 'to open position' : `to around fret ${v}`}`, message: 'Ctrl+Z puts them back.', kind: 'info', timeout: 2200 });
    };
    b.dataset.v = String(v);
    posBtns.push(b);
  }
  posBar.append(h('span.gseg.ced-seg', null, ...posBtns), posWhat);
  const paintPos = () => {
    const n = picked().length;
    posWhat.textContent = n > 1 ? `the ${n} picked notes` : 'all notes · pick some first to move just those';
    for (const b of posBtns) b.setAttribute('aria-pressed', String(n <= 1 && String(o.hand) === b.dataset.v));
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
  const keys = h('div.ced-keys', { html: '<span><kbd>Space</kbd>play</span><span><kbd>↑</kbd><kbd>↓</kbd>fret</span><span><kbd>Shift</kbd>+<kbd>↑</kbd>string</span><span><kbd>Del</kbd>remove</span><span>drag up or down: another string</span><span>drag a box or <kbd>Shift</kbd>-click: pick several</span>', title: 'Drag a note up or down to play it on another string (same note); sideways to move it in time; drag its end to ring longer; type a fret number; double-click to add. Drag a box round notes, or Shift-click them, to move several at once.' });
  const status = h('div.ced-status', { role: 'status', text: 'Getting your take ready…' });
  root.append(
    h('div.ced-top', null, closeBtn, tag, title, h('span.grow'), status, count, undoBtn, h('span.ced-vsep'), exportBtn, saveBtn),
    h('div.ced-mid', null, hwWrap, rail),
    h('div.ced-tab', null, h('div.ced-tabbar', null, posBar, h('span.grow'), keys), scroller),
    h('div.card.ced-dock', null, playBtn, timeEl, h('span.ced-vsep'), hearSeg, backBtn, speedSeg, loopBtn, h('span.grow'), vols, h('span.ced-vsep'), zoomOut, zoomIn)
  );
  // inside the app, so your appearance (Settings › Look and screen) styles it like everything else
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
    // where a dragged note would land (each picked one, when you drag several)
    const land = drag && drag.mode === 'move' && drag.moved ? landing(drag) : null;
    const target = new Set(land && drag.s !== undefined ? land.map((l) => l.s) : []);
    // strings: the one you're dragging onto lights up
    for (let s = 0; s < lanes; s++) {
      ctx.fillStyle = STRING[s];
      if (target.has(s)) {
        ctx.globalAlpha = 0.14;
        ctx.fillRect(0, laneY(s) - LANE / 2 + 2, w, LANE - 4);
        ctx.globalAlpha = 0.9;
        ctx.fillRect(0, laneY(s) - 1.5, w, 3);
      } else {
        ctx.globalAlpha = land ? 0.2 : 0.35;
        ctx.fillRect(0, laneY(s), w, 1.5);
      }
    }
    ctx.globalAlpha = 1;
    // a box round notes, to pick them all
    if (drag && drag.mode === 'box') {
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.12;
      ctx.fillRect(Math.min(drag.x0, drag.x), Math.min(drag.y0, drag.y), Math.abs(drag.x - drag.x0), Math.abs(drag.y - drag.y0));
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = accent;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(Math.min(drag.x0, drag.x) + 0.5, Math.min(drag.y0, drag.y) + 0.5, Math.abs(drag.x - drag.x0), Math.abs(drag.y - drag.y0));
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    let tagAt = null;
    // notes
    let pick = null;
    ctx.textAlign = 'center';
    ctx.font = `800 13px ${css('--font', 'Archivo, sans-serif')}`;
    for (const n of flat) {
      let t = n.t;
      let s = n.s;
      let f = n.f;
      let dur = n.dur || 0;
      const l = land && land.find((q) => q.n === n);
      if (l) {
        // where it was: a faint ring
        ctx.strokeStyle = STRING[n.s];
        ctx.globalAlpha = 0.45;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(xOf(n.t), laneY(n.s), 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        t = l.t;
        s = Math.max(0, Math.min(lanes - 1, l.s));
        f = l.f;
        if (n === drag.n) tagAt = { x: xOf(t), y: laneY(s), text: l.why || `${stringName(s)} · fret ${f}`, bad: !!l.why, col: STRING[s] };
      }
      if (drag && drag.mode === 'length' && drag.n === n) dur = drag.dur;
      const x = xOf(t);
      const y = laneY(s);
      const on = !n.maybe && isPicked(n);
      const bad = l && l.why;
      if (dur >= 0.25 && !n.maybe) {
        ctx.fillStyle = STRING[s];
        ctx.globalAlpha = 0.5;
        ctx.fillRect(x, y - 3, dur * pxs, 6);
        ctx.globalAlpha = 1;
      }
      // a coloured disc per string (like the highway), dashed ring when Stagehand wasn't sure, white ring when picked
      const label = n.maybe ? `+${n.f}` : bad ? '✕' : String(f);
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
      const danger = css('--danger', '#ff4b55');
      ctx.shadowColor = bad ? danger : on ? ink : n.unsure ? accent : STRING[s];
      ctx.shadowBlur = on || l ? 16 : n.unsure ? 10 : 5;
      ctx.fillStyle = bad ? danger : STRING[s];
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
      if (on) {
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x, y, r + 3, 0, Math.PI * 2);
        ctx.stroke();
        if (!many.length && !land) pick = { x, y, r, f: n.f };
      }
      ctx.lineWidth = 1;
      ctx.fillStyle = '#0d0f13';
      ctx.fillText(label, x, y + 0.5);
    }
    // while dragging: which string and fret it lands on, in plain words
    if (tagAt) {
      ctx.font = `800 12px ${css('--font', 'Archivo, sans-serif')}`;
      const tw = ctx.measureText(tagAt.text).width + 16;
      const tx = Math.max(2, Math.min(w - tw - 2, tagAt.x - tw / 2));
      const ty = tagAt.y - 46 < RULER + WAVE_H ? tagAt.y + 22 : tagAt.y - 46;
      ctx.fillStyle = tagAt.bad ? css('--danger', '#ff4b55') : '#0d0f13';
      ctx.globalAlpha = 0.92;
      round(ctx, tx, ty, tw, 24, 4);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = tagAt.bad ? '#fff' : tagAt.col;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.fillStyle = '#fff';
      ctx.fillText(tagAt.text, tx + tw / 2, ty + 12.5);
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
    const hasSel = picked().length > 0;
    paintPos();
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
  // the notes picked now: several (a box or Shift-click), or the one you clicked
  function picked() {
    return many.length ? many : sel ? [sel] : [];
  }
  function isPicked(n) {
    return picked().some((p) => p.ev === n.ev && p.s === n.s);
  }
  // several corrections as one (one undo); refused whole if any can't be done
  function apply(...ops) {
    let next = events;
    for (const op of ops) {
      const r = edit(next, op, o);
      if (r.error) {
        toast({ title: r.error, kind: 'info', timeout: 1800 });
        return false;
      }
      next = r.events;
    }
    undo.push(events);
    if (undo.length > 100) undo.shift();
    events = next;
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
    many = [];
    draw();
    remixSoon();
  };
  checkBtn.onclick = () => picked().length && apply(...[...new Set(picked().map((p) => p.ev))].map((ev) => ({ kind: 'checked', ev })));
  delBtn.onclick = () => {
    const list = [...picked()].sort((a, b) => b.ev - a.ev || b.s - a.s); // from the end, so the others keep their place
    if (!list.length) return;
    if (apply(...list.map((p) => ({ kind: 'delete', ev: p.ev, s: p.s })))) {
      sel = null;
      many = [];
    }
    draw();
  };
  // the picked notes onto the next string up or down (same notes), all together
  function shiftStrings(d) {
    const list = [...picked()].sort((a, b) => (d > 0 ? b.s - a.s : a.s - b.s));
    if (!list.length || !apply(...list.map((p) => ({ kind: 'string', ev: p.ev, s: p.s, to: p.s + d })))) return;
    many = many.map((p) => ({ ev: p.ev, s: p.s + d }));
    if (sel) sel = { ev: sel.ev, s: sel.s + d };
    draw();
  }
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
  // where a dragged note would land: each picked note keeps its sound, on the string under the pointer
  function landing(d) {
    const ds = d.s === undefined ? 0 : d.s - d.n.s;
    return d.group.map((p) => {
      const n = flat.find((q) => !q.maybe && q.ev === p.ev && q.s === p.s);
      if (!n) return null;
      const s = n.s + ds;
      const f = n.midi - openMidi[s];
      const clash = ds && flat.some((q) => !q.maybe && q.ev === n.ev && q.s === s && !d.group.some((g) => g.ev === q.ev && g.s === q.s));
      const why = s < 0 || s >= lanes ? 'No string there' : f < 0 ? 'Too low for this string' : f > o.maxFret ? 'Past the last fret' : clash ? 'That string is already played in this chord' : '';
      return { n, s, f, t: n.t + d.dt, why };
    }).filter(Boolean);
  }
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
      many = [];
      drag = { mode: 'length', n: end, dur: end.dur };
      return;
    }
    const n = hit(x, y);
    if (!n) {
      // empty space: drag a box round notes to pick them
      drag = { mode: 'box', x0: x, y0: y, x, y, add: e.shiftKey || e.ctrlKey || e.metaKey, had: picked() };
      return;
    }
    if (n.maybe) {
      apply({ kind: 'maybe', ev: n.ev, midi: n.midi });
      return;
    }
    const key = { ev: n.ev, s: n.s };
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      // add to the picked notes, or take it out again
      const list = picked();
      many = isPicked(n) ? list.filter((p) => !(p.ev === n.ev && p.s === n.s)) : [...list, key];
      sel = many.length ? many[many.length - 1] : null;
      if (many.length < 2) many = [];
      draw();
      return;
    }
    if (!isPicked(n)) many = [];
    sel = key;
    if (audio.paused) audio.currentTime = Math.max(0, n.t - A - 0.8); // the highway shows it coming
    drag = { mode: 'move', n, x0: x, y0: y, dt: 0, s: undefined, axis: null, group: picked().length > 1 ? picked() : [key], moved: false };
    draw();
  });
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    canvas.style.cursor = drag && drag.mode === 'move' && drag.moved ? 'grabbing' : y < RULER + WAVE_H ? 'col-resize' : endHit(x, y) ? 'ew-resize' : hit(x, y) ? 'grab' : 'crosshair';
    if (!drag) return;
    if (drag.mode === 'loop') {
      const b = tOf(x);
      loop = Math.abs(x - drag.x0) > 6 ? [Math.min(drag.a, b), Math.max(drag.a, b)] : null;
      draw();
    } else if (drag.mode === 'length') {
      drag.dur = Math.max(0.05, tOf(x) - drag.n.t);
      draw(drag);
    } else if (drag.mode === 'box') {
      drag.x = x;
      drag.y = y;
      draw(drag);
    } else if (drag.mode === 'move') {
      const dx = x - drag.x0;
      const dy = y - drag.y0;
      // the first clear move decides: up or down changes the string, sideways moves it in time
      if (!drag.axis && (Math.abs(dx) > 6 || Math.abs(dy) > 8)) drag.axis = Math.abs(dy) * 1.2 > Math.abs(dx) ? 'string' : 'time';
      if (!drag.axis) return;
      drag.moved = true;
      if (drag.axis === 'time') drag.dt = dx / pxs;
      else {
        const s = Math.max(0, Math.min(lanes - 1, sOfY(y)));
        drag.s = s === drag.n.s ? undefined : s;
      }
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
    else if (d.mode === 'box') {
      const [x0, x1] = [Math.min(d.x0, d.x), Math.max(d.x0, d.x)];
      const [y0, y1] = [Math.min(d.y0, d.y), Math.max(d.y0, d.y)];
      if (x1 - x0 < 4 && y1 - y0 < 4) {
        sel = null; // a click on empty space: nothing picked
        many = [];
      } else {
        const inBox = flat.filter((n) => !n.maybe && xOf(n.t) >= x0 && xOf(n.t) <= x1 && laneY(n.s) >= y0 - 10 && laneY(n.s) <= y1 + 10).map((n) => ({ ev: n.ev, s: n.s }));
        const all = d.add ? [...d.had, ...inBox.filter((p) => !d.had.some((q) => q.ev === p.ev && q.s === p.s))] : inBox;
        many = all.length > 1 ? all : [];
        sel = all.length ? all[all.length - 1] : null;
      }
      draw();
    } else if (d.mode === 'move' && d.moved) {
      if (d.axis === 'string' && d.s !== undefined) {
        const land = landing(d);
        const bad = land.find((l) => l.why);
        if (bad) toast({ title: bad.why, message: 'The note stays where it was.', kind: 'info', timeout: 1800 });
        else {
          const ds = d.s - d.n.s;
          const order = [...d.group].sort((a, b) => (ds > 0 ? b.s - a.s : a.s - b.s));
          if (apply(...order.map((p) => ({ kind: 'string', ev: p.ev, s: p.s, to: p.s + ds })))) {
            many = many.map((p) => ({ ev: p.ev, s: p.s + ds }));
            sel = { ev: d.n.ev, s: d.s };
          }
        }
      } else if (d.axis === 'time' && Math.abs(d.dt) > 0.002) {
        apply(...[...new Set(d.group.map((p) => p.ev))].map((ev) => ({ kind: 'move', ev, t: events[ev].t + d.dt })));
      }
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
    else if (!picked().length) used = false;
    else if (k === 'Delete' || k === 'Backspace') delBtn.click();
    else if (k === 'c' || k === 'C') checkBtn.click();
    else if (k === 'ArrowUp' && e.shiftKey) shiftStrings(1);
    else if (k === 'ArrowDown' && e.shiftKey) shiftStrings(-1);
    else if (k === 'ArrowUp' || k === 'ArrowDown') apply(...picked().map((p) => ({ kind: 'pitch', ev: p.ev, s: p.s, by: k === 'ArrowUp' ? 1 : -1 })));
    else if (k === 'ArrowLeft' || k === 'ArrowRight') {
      const by = (k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.05 : 0.01);
      apply(...[...new Set(picked().map((p) => p.ev))].map((ev) => ({ kind: 'move', ev, t: events[ev].t + by })));
    } else if (!sel) used = false;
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
      setNeckHabit(kind, o.hand ?? handOf(events)); // the next takes start where you play (said, or as you placed the notes)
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
