/** Bottom pane: transport, timeline, full-mix lane and per-stem lanes. */
import { did } from './rewards.js';
import { api } from './api.js';
import { state, on, emit, upsertSongs, setPage, splitFirst, leaveSong, songFromName } from './store.js';
import { h, icon, esc, toast, stemsLeft } from './ui.js';
import { stemCard, loadUnmixer, unmixerReady } from './stemcard.js';
import { AudioEngine, loadTrackData, STEM_ORDER } from './audio-engine.js';
import { WaveLane, drawBeam, drawRuler, drawSpectrum, drawOverview, fmtTime, overview, drawBars } from './wave.js';
import * as actions from './actions.js';
import { createTabView } from './tab.js';
import { createHighway } from './highway.js';
import { createRepeat } from './repeat.js';
import { rig } from './rig.js';
import { markers, markerMenu, dropMarker } from './markers.js';
import { barTimes } from './tabtext.js';
import { toolRow, group, tool, segment, setOn, room } from './songtools.js';

const STEM_LABEL = { guitar: 'Guitar', bass: 'Bass', drums: 'Drums', vocals: 'Vocals', piano: 'Keys', other: 'Other' };
const GEL = {
  guitar: ['#ffb08f', '#ff6b3d', '#c8431e'],
  bass: ['#c4baff', '#8c7bff', '#5b49d6'],
  drums: ['#ff9cc0', '#ff4d8d', '#c92a62'],
  vocals: ['#9be9f5', '#33c8e0', '#1793a8'],
  piano: ['#cff09f', '#9bdb5a', '#68a92c'],
  other: ['#dde2f0', '#b0b8d4', '#7e87a6'],
};
const MIX_PALETTE = {
  played: ['#ffd497', '#ffb547', '#ff7a45'],
  unplayed: 'rgba(176, 162, 140, 0.40)',
  axis: 'rgba(255,255,255,0.05)',
  dim: { played: ['#6b6153', '#5a5145', '#4a4339'], unplayed: 'rgba(110, 100, 86, 0.35)' },
};
function stemPalette(name) {
  const g = GEL[name] || GEL.other;
  return {
    played: g,
    unplayed: hexA(g[1], 0.32),
    axis: 'rgba(255,255,255,0.045)',
    dim: { played: ['#625949', '#544c40', '#463f36'], unplayed: 'rgba(100, 91, 78, 0.32)' },
  };
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

const engine = new AudioEngine();
// repeating sections at their own speed (every view shares it)
export const repeat = createRepeat({ engine, setLoop: (l) => setLoop(l), getLoop: () => S.loop });
rig.player = engine;
const root = document.getElementById('stage');
const mixer = (() => {
  try {
    return JSON.parse(localStorage.getItem('stagehand.mixer') || '{}');
  } catch (_) {
    return {};
  }
})();
mixer.stems = mixer.stems || {};
engine.master = mixer.master ?? 0.85;
const saveMixer = () => {
  try {
    localStorage.setItem('stagehand.mixer', JSON.stringify(mixer));
  } catch (_) {}
};

// ------------------------------------------------- per-song mix memory --
// { you, song, stems: { name: { v, on } } } in the song's user data. Solo isn't kept.
const forget = new Set((() => {
  try {
    return JSON.parse(localStorage.getItem('stagehand.mixForget') || '[]');
  } catch (_) {
    return [];
  }
})());
export function remembersMix(id) {
  return !forget.has(id);
}
export function setRemembersMix(id, on) {
  if (on) forget.delete(id);
  else forget.add(id);
  try {
    localStorage.setItem('stagehand.mixForget', JSON.stringify([...forget].slice(-500)));
  } catch (_) {}
  if (on) saveMixSoon(true);
}
let mixTimer = null;
function saveMixSoon(now) {
  clearTimeout(mixTimer);
  const song = S.song;
  if (!song || !S.mix || !remembersMix(song.id)) return;
  const mix=JSON.parse(JSON.stringify(S.mix));
  const go = () => api.songs.setUser(song.id, { mix }).then((x) => x && upsertSongs([x])).catch(() => {});
  if (now) go();
  else mixTimer = setTimeout(go, 700);
}
function rememberMix(patch) {
  if (!S.song) return;
  S.mix = S.mix || { stems: {} };
  Object.assign(S.mix, patch);
  saveMixSoon();
}
/** The whole song's level (0–1), shared by every mix panel. */
export function songLevel() {
  return Number(vol.value);
}
export function setSongLevel(v) {
  vol.value = String(Math.max(0, Math.min(1, Number(v) || 0)));
  vol.dispatchEvent(new Event('input'));
}
export function setYou(v) {
  rig.setKnob('volume', v);
  rememberMix({ you: Number(v) });
}
// 4.3: turning the guitar or bass part off (to play it yourself) holds for every song
// until you turn it back on. The other parts are still remembered per song.
const PARTS = ['guitar', 'bass'];
const partsOff = (() => {
  try {
    return JSON.parse(localStorage.getItem('stagehand.partsOff') || '{}') || {};
  } catch (_) {
    return {};
  }
})();
function rememberPartOff(name, off) {
  if (!PARTS.includes(name)) return;
  partsOff[name] = !!off;
  try {
    localStorage.setItem('stagehand.partsOff', JSON.stringify(partsOff));
  } catch (_) {}
}
/** Whether the guitar or bass part is held off for every song (null: never set). */
export const partHeldOff = (name) => (PARTS.includes(name) && name in partsOff ? !!partsOff[name] : null);
function stemPref(name) {
  const p = (S.mix && S.mix.stems && S.mix.stems[name]) || {};
  const held = partHeldOff(name);
  return { volume: p.v ?? 0.8, muted: held ?? p.on === false, solo: !!(S.solo && S.solo[name]) };
}

const S = {
  song: null,
  mix: null,
  solo: {},
  token: 0,
  info: null,
  duration: 0,
  view: { start: 0, end: 1 },
  follow: true,
  loop: null,
  stems: [], // loaded stem names in lane order
  stemNames: [], // lanes shown
  status: { state: 'none' },
  loading: false,
  error: null,
  hoverX: null,
  hoverSection: null,
  sectionHits: [],
  levels: new Map(),
  spectrum: {},
  dragging: null,
  rafPending: false,
  lastTimecode: '',
};

// ---------------------------------------------------------------- head --
// Now playing (Stagehand 3): header, the song view with a practice panel on
// the right, and the transport along the bottom.
const head = h('div.np-head');
const backBtn = h('button.btn.soft.np-back', { type: 'button', title: 'Back (Esc)', html: `${icon('back')}<span>Songs</span>` });
const np = h('div.np', null, h('div.thumb', { html: icon('music') }), h('div.np-text', null, h('div.np-title', { text: '' }), h('div.np-artist', { text: '' })));
const partChips = h('div.np-parts', { role: 'group', 'aria-label': 'Part' });
const viewSeg = h('div.gseg.np-views', { role: 'group', 'aria-label': 'What you see' });
const tabViewBtn = h('button', { type: 'button', html: `${icon('tuning')}<span>Tab</span>`, title: 'Tab to play along with (T)' });
const hwBtn = h('button', { type: 'button', html: `${icon('play')}<span>Highway</span>`, title: 'Note highway, full screen (H)' });
const waveViewBtn = h('button', { type: 'button', html: `${icon('split')}<span>Waveform</span>`, title: 'Waveforms and stem lanes (T)' });
viewSeg.append(tabViewBtn, hwBtn, waveViewBtn);
const guitarPill = h('div.np-guitar');
head.append(backBtn, np, partChips, h('span.grow'), viewSeg, guitarPill);

const prevBtn = h('button.icon-btn', { type: 'button', title: 'Previous song', html: icon('prev') });
const playBtn = h('button.round-play', { type: 'button', title: 'Play (Space)', html: icon('play'), disabled: true });
const nextBtn = h('button.icon-btn', { type: 'button', title: 'Next song', html: icon('next') });
const loopBtn = h('button.icon-btn', { type: 'button', title: 'Loop the current section (L)', html: icon('loop') });
const timecode = h('div.timecode', null, h('span.now', { text: '0:00.0' }), h('span.total', { text: ' / 0:00' }));
const transport = h('div.transport', null, prevBtn, playBtn, nextBtn, loopBtn, timecode);
const scrub = h('canvas.np-scrub', { 'aria-label': 'Song position' });
const speedSeg = h('div.gseg.np-speed', { role: 'group', 'aria-label': 'Practice speed' });
const recBtn = h('button.btn.soft.np-rec', { type: 'button', title: 'Record what you play (your guitar, through your tone)' });
const foot = h('div.np-foot', null, transport, scrub, h('span.np-label', { text: 'Speed' }), speedSeg, recBtn);

// kept for the Mix panel
const modeSeg = h('div.gseg', { role: 'group', 'aria-label': 'What you hear' });
const mixModeBtn = h('button', { type: 'button', text: 'Original mix', title: 'Hear the original song (M)' });
const stemModeBtn = h('button', { type: 'button', text: 'Stems', title: 'Hear the stems, with your mix (M)', disabled: true });
modeSeg.append(mixModeBtn, stemModeBtn);
const volIcon = h('button.icon-btn', { type: 'button', title: 'Mute the song', html: icon('volume') });
const vol = h('input.glow-range', { type: 'range', min: '0', max: '1', step: '0.001', value: String(engine.master), 'aria-label': 'Song level' });
const spectrum = h('canvas.spectrum', { 'aria-hidden': 'true', hidden: true });

const body = h('div.stage-body');
const tabHost = h('div.tab-view', { hidden: true });
const scoreLine = h('div.np-score');
const mainCol = h('div.np-main', null, body, tabHost, scoreLine);
const panel = h('aside.np-panel', { 'aria-label': 'Practice panel' });
root.append(head, h('div.np-center', null, mainCol, panel), foot);

backBtn.onclick = () => leaveSong();
on('page', () => state.page === 'now' && (backBtn.lastElementChild.textContent = songFromName())); // it says where it goes
prevBtn.onclick = () => actions.playAdjacent(-1);
nextBtn.onclick = () => actions.playAdjacent(1);
playBtn.onclick = () => toggle();
loopBtn.onclick = () => toggleSectionLoop();
mixModeBtn.onclick = () => setMode('mix');
stemModeBtn.onclick = () => setMode('stems');
let preMute = null;
vol.addEventListener('input', () => {
  engine.setMaster(Number(vol.value));
  mixer.master = Number(vol.value);
  preMute = null;
  vol.style.setProperty('--p', `${Math.round(Number(vol.value) * 100)}%`);
  volIcon.innerHTML = icon(Number(vol.value) > 0 ? 'volume' : 'volumeOff');
  saveMixer();
  rememberMix({ song: Number(vol.value) });
});
volIcon.onclick = () => {
  if (preMute === null) {
    preMute = Number(vol.value) || 0.85;
    vol.value = '0';
  } else {
    vol.value = String(preMute);
    preMute = null;
  }
  vol.dispatchEvent(new Event('input'));
};

function paintFader(input, value, max, color) {
  input.style.setProperty('--pct', `${(value / max) * 100}%`);
  input.style.setProperty('--fill', color);
}
vol.style.setProperty('--p', `${Math.round(engine.master * 100)}%`);

// --------------------------------------------------------------- lanes --
const lanes = new Map(); // name -> {head, lane, canvas, wave, index, fader, db, m, s}
let ruler;
let rulerCanvas;
let beamCanvas;
let stemsCall;
let hoverLabel;
let loopTag;
let overCanvas;
let flagHits = [];
markers.bind({ time: () => engine.position, songId: () => S.song && S.song.id });
markers.onChange(() => requestDraw());

// ----------------------------------------------- the waveform's own tools --
// 4.74: lane height, quick mixes, snap, follow and zoom in one row above the lanes
const WAVE_KEY = 'stagehand.wave';
const wavePrefs = (() => {
  const d = { size: 'm', snap: true, follow: true };
  try {
    return { ...d, ...(JSON.parse(localStorage.getItem(WAVE_KEY) || '{}') || {}) };
  } catch (_) {
    return d;
  }
})();
function waveSet(k, v) {
  wavePrefs[k] = v;
  try {
    localStorage.setItem(WAVE_KEY, JSON.stringify(wavePrefs));
  } catch (_) {}
  paintTools();
  body.dataset.lanes = wavePrefs.size;
  layout();
}
const sizeSeg = segment(
  'Lane height',
  [
    { id: 's', text: 'S', title: 'Small lanes: every part in view' },
    { id: 'm', text: 'M', title: 'Medium lanes: they share the height' },
    { id: 'l', text: 'L', title: 'Large lanes: see the detail' },
  ],
  (id) => waveSet('size', id)
);
const mixChips = h('div.sv-mixes', { role: 'group', 'aria-label': 'Quick mixes' });
const snapBtn = tool({ ico: 'magnet', text: 'Snap', title: 'A dragged loop lands on bars and beats (hold Alt to drag exactly)', onClick: () => waveSet('snap', !wavePrefs.snap) });
const followBtn = tool({
  ico: 'target',
  text: 'Follow',
  title: 'Follow the song when you’re zoomed in',
  onClick: () => {
    const on = !(wavePrefs.follow && S.follow);
    S.follow = on;
    waveSet('follow', on);
  },
});
const markBtn = tool({ ico: 'flag', title: 'Marker: drop one where the song is (K)', onClick: (e) => dropMarker(e.clientX, e.clientY + 20) });
const waveTools = toolRow('Waveform tools');
waveTools.classList.add('sv-wtools');
waveTools.append(
  group(sizeSeg),
  mixChips,
  group(snapBtn, followBtn, markBtn),
  h('span.grow'),
  group(tool({ ico: 'zoomOut', title: 'Zoom out (−)', onClick: () => zoomBy(1.6) }), tool({ ico: 'zoomIn', title: 'Zoom in (+)', onClick: () => zoomBy(1 / 1.6) }), tool({ ico: 'fit', title: 'Show the whole song (Ctrl+0)', onClick: () => fit() }), room.button('wave'))
);
let followShown = null;
function paintTools() {
  sizeSeg.set(wavePrefs.size);
  setOn(snapBtn, wavePrefs.snap);
  followShown = wavePrefs.follow && S.follow;
  setOn(followBtn, followShown);
}

const loadedTrack = (n) => engine.tracks[trackIndex(n)] || {};
const soloed = () => S.stems.filter((n) => loadedTrack(n).solo);
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
/** Hear just these, without changing what you keep muted for other songs. */
function onlyThese(names) {
  for (const n of S.stems) {
    const want = names.includes(n);
    if (want && loadedTrack(n).muted) engine.setTrack(trackIndex(n), { muted: false });
    setStem(n, { solo: want });
  }
}
function quickMixes() {
  const have = (n) => S.stems.includes(n);
  const clear = () => {
    for (const n of S.stems) if (loadedTrack(n).solo) setStem(n, { solo: false });
  };
  const plain = (off) => !soloed().length && S.stems.every((n) => !!loadedTrack(n).muted === (n === off));
  const without = (off) => {
    clear();
    for (const n of S.stems) if (!!loadedTrack(n).muted !== (n === off)) setStem(n, { muted: n === off });
  };
  const just = (names) => ({ on: () => sameSet(soloed(), names), go: () => onlyThese(names) });
  const mine = S.kind || 'guitar';
  return [
    { text: 'Everything', title: 'Every part, nothing muted or soloed', on: () => plain(null), go: () => without(null) },
    have('guitar') && { text: 'No guitar', title: 'The guitar stays off until you turn it back on', on: () => plain('guitar'), go: () => without('guitar') },
    have('bass') && { text: 'No bass', title: 'The bass stays off until you turn it back on', on: () => plain('bass'), go: () => without('bass') },
    have('drums') && have('bass') && { text: 'Drums and bass', title: 'Just the drums and bass', ...just(['drums', 'bass']) },
    have('vocals') && { text: 'Just the singer', title: 'Only the voice', ...just(['vocals']) },
    have(mine) && { text: 'Just my part', title: `Only the ${mine} from the recording, to hear how it goes`, ...just([mine]) },
  ].filter(Boolean);
}
let mixList = [];
let mixKey = '';
function paintMixes() {
  const key = `${S.stems.join()}|${S.kind || ''}`;
  if (key !== mixKey) {
    mixKey = key;
    mixList = S.stems.length ? quickMixes() : [];
    mixChips.hidden = !mixList.length;
    mixChips.replaceChildren(
      ...mixList.map((m) => {
        m.el = h('button.sv-chip', { type: 'button', text: m.text, title: m.title });
        m.el.onclick = () => {
          setMode('stems');
          m.go();
          requestDraw();
        };
        return m.el;
      })
    );
  }
  for (const m of mixList) setOn(m.el, m.on());
}

function trackIndex(name) {
  return name === 'mix' ? 0 : 1 + STEM_ORDER.indexOf(name);
}

function modelStems() {
  const models = (state.info && state.info.models) || {};
  const m = (state.settings && state.settings.stems.model) || 'htdemucs_6s';
  const list = (models[m] && models[m].stems) || STEM_ORDER;
  return STEM_ORDER.filter((n) => list.includes(n));
}

const appEl = document.getElementById('app');

function buildBody() {
  body.innerHTML = '';
  lanes.clear();
  appEl.classList.toggle('idle', !S.song);
  if (!S.song) {
    body.classList.add('no-stems');
    body.append(
      h(
        'div.stage-empty',
        null,
        h('div', null, h('b', { text: 'Pick a song to hear it here' }), 'Double-click any song to play along on the highway, or press ▶ on it to just listen.')
      )
    );
    return;
  }
  const names = S.stems.length ? S.stems : modelStems();
  S.stemNames = names;
  body.classList.remove('no-stems');
  body.style.setProperty('--stem-rows', String(names.length));
  body.dataset.lanes = wavePrefs.size;

  mixKey = '';
  paintTools();
  paintMixes();
  const overHead = h('div.sv-over-head', null, h('span', { text: 'Whole song' }));
  const over = h('div.sv-over', { title: 'The whole song. Drag to move along it, wheel to scroll.' });
  overCanvas = h('canvas');
  over.append(overCanvas);
  wireOverview(over);
  const rh = h('div.ruler-head');
  rh.append(h('span', { text: S.song.sections && S.song.sections.length ? 'Sections' : 'Timeline' }));
  loopTag = h('span.loop-tag', { hidden: true });
  rh.append(loopTag);
  ruler = h('div.ruler', { title: 'Click a section to jump there. Double-click to loop it. Drag to loop any stretch, then drag its edges.' });
  rulerCanvas = h('canvas');
  ruler.append(rulerCanvas);
  body.append(waveTools, overHead, over, rh, ruler);

  addLane('mix', 4);
  names.forEach((n, i) => addLane(n, 5 + i));

  const beam = h('div.beam');
  beamCanvas = h('canvas');
  beam.append(beamCanvas);
  body.append(beam);
  stemsCall = h('div.stems-call', { hidden: true });
  body.append(stemsCall);
  hoverLabel = h('div.hover-time', { hidden: true });
  body.append(hoverLabel);
  wireTimeline();
  wireRuler();
  updateLoopTag();
  layout();
}

function addLane(name, row) {
  const isMix = name === 'mix';
  const index = trackIndex(name);
  const headEl = h(`div.lane-head.sv-head${isMix ? '.mix' : ''}`, { style: { gridRow: String(row), '--gel': isMix ? 'var(--tungsten)' : GEL[name][1] } });
  const gel = h('span.gel');
  gel.style.setProperty('--gel', isMix ? 'var(--tungsten)' : GEL[name][1]);
  const label = h('span.lane-name', { text: isMix ? 'Full mix' : STEM_LABEL[name] });
  const lane = h(`div.lane${isMix ? '.mix' : ''}`, { style: { gridRow: String(row) } });
  lane.style.setProperty('--gel', isMix ? '#ffb547' : GEL[name][1]);
  lane.style.setProperty('--delay', `${(row - 5) * -0.32}s`);
  const canvas = h('canvas');
  lane.append(canvas);
  const wave = new WaveLane(canvas, isMix ? MIX_PALETTE : stemPalette(name));
  const rec = { name, index, head: headEl, lane, canvas, wave, gel };
  if (isMix) {
    rec.note = h('div.mix-note', { text: 'The original song audio' });
    headEl.append(gel, h('div.sv-lh', null, h('div.sv-lh-top', null, label), rec.note));
  } else {
    const pref = stemPref(name);
    const t = engine.tracks[index] || {};
    const volume = pref.volume ?? t.volume ?? 0.8;
    const ms = h('div.ms');
    const m = h('button.m', { type: 'button', text: 'M', title: `Mute ${STEM_LABEL[name]}`, 'aria-pressed': String(!!pref.muted) });
    const s = h('button.s', { type: 'button', text: 'S', title: `Solo ${STEM_LABEL[name]}`, 'aria-pressed': String(!!pref.solo) });
    const only = h('button.o', { type: 'button', text: 'Only', title: `Only this: hear just the ${STEM_LABEL[name].toLowerCase()} (click again for everything)`, 'aria-pressed': 'false' });
    only.onclick = () => {
      if (!S.stems.includes(name)) return;
      setMode('stems');
      if (sameSet(soloed(), [name])) for (const n of S.stems) setStem(n, { solo: false });
      else onlyThese([name]);
    };
    rec.only = only;
    ms.append(m, s, only);
    const fader = h('input.fader', { type: 'range', min: '0', max: '1', step: '0.001', value: String(volume), 'aria-label': `${STEM_LABEL[name]} volume` });
    const db = h('span.lane-db');
    headEl.append(gel, h('div.sv-lh', null, h('div.sv-lh-top', null, label, db), h('div.sv-lh-bot', null, fader, ms)));
    rec.fader = fader;
    rec.db = db;
    rec.m = m;
    rec.s = s;
    if (engine.tracks[index]) Object.assign(engine.tracks[index], { volume, muted: !!pref.muted, solo: !!pref.solo });
    m.onclick = () => setStem(name, { muted: !(engine.tracks[index] || pref).muted });
    s.onclick = () => setStem(name, { solo: !(engine.tracks[index] || pref).solo });
    fader.addEventListener('input', () => setStem(name, { volume: Number(fader.value) }));
    fader.addEventListener('dblclick', () => {
      fader.value = '0.8';
      setStem(name, { volume: 0.8 });
    });
    headEl.addEventListener('wheel', (e) => {
      if (e.target !== fader) return;
      e.preventDefault();
      const v = Math.max(0, Math.min(1, Number(fader.value) - Math.sign(e.deltaY) * 0.02));
      fader.value = String(v);
      setStem(name, { volume: v });
    });
  }
  body.append(headEl, lane);
  lanes.set(name, rec);
  refreshLane(rec);
}

function setStem(name, patch) {
  const index = trackIndex(name);
  if ('solo' in patch) S.solo = { ...S.solo, [name]: !!patch.solo };
  if ('volume' in patch || 'muted' in patch) {
    S.mix = S.mix || { stems: {} };
    S.mix.stems = S.mix.stems || {};
    const cur = S.mix.stems[name] || { v: 0.8, on: true };
    S.mix.stems[name] = { v: 'volume' in patch ? Number(patch.volume) : cur.v, on: 'muted' in patch ? !patch.muted : cur.on };
    if ('muted' in patch) rememberPartOff(name, patch.muted);
    if (patch.muted && PARTS.includes(name)) did('stems');
    saveMixSoon();
  }
  if (engine.tracks[index]) engine.setTrack(index, patch);
  if (engine.mode !== 'stems' && S.stems.length && ('muted' in patch || 'solo' in patch || 'volume' in patch)) setMode('stems');
  lanes.forEach(refreshLane);
  requestDraw();
}

function refreshLane(rec) {
  if (rec.name === 'mix') {
    const live = engine.effectiveGain(0) > 0 || !S.stems.length;
    rec.wave.dimmed = S.stems.length > 0 && engine.mode === 'stems';
    rec.head.classList.toggle('off', !live);
    rec.lane.classList.toggle('off', !live);
    rec.note.textContent = S.stems.length ? (engine.mode === 'stems' ? 'Muted while the stem mixer plays' : 'The original song audio') : 'The original song audio';
    return;
  }
  const t = engine.tracks[rec.index] || {};
  const pref = stemPref(rec.name);
  const volume = t.volume ?? pref.volume ?? 0.8;
  const muted = !!(t.muted ?? pref.muted);
  const solo = !!(t.solo ?? pref.solo);
  rec.m.setAttribute('aria-pressed', String(muted));
  rec.s.setAttribute('aria-pressed', String(solo));
  rec.only.setAttribute('aria-pressed', String(solo && soloed().length === 1));
  if (Number(rec.fader.value) !== volume) rec.fader.value = String(volume);
  const loaded = S.stems.includes(rec.name);
  const audible = loaded && engine.effectiveGain(rec.index) > 0;
  const db = AudioEngine.faderDb(volume);
  rec.db.textContent = db === -Infinity ? '-∞ dB' : `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
  paintFader(rec.fader, volume, 1, audible ? GEL[rec.name][1] : '#4a5068');
  rec.head.classList.toggle('off', !audible);
  rec.lane.classList.toggle('off', loaded && !audible);
  rec.wave.dimmed = !audible;
  rec.wave.gain = loaded ? AudioEngine.faderGain(volume) : 1;
}

function layout() {
  for (const rec of lanes.values()) rec.wave.resize();
  if (rulerCanvas) sizeCanvas(rulerCanvas);
  if (beamCanvas) sizeCanvas(beamCanvas);
  if (overCanvas) sizeCanvas(overCanvas);
  sizeCanvas(spectrum);
  // the tools, overview and ruler stay put while large lanes scroll
  if (waveTools.offsetHeight) body.style.setProperty('--sv-top', `${waveTools.offsetHeight}px`);
  requestDraw();
}

function sizeCanvas(c) {
  const r = c.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(r.width * dpr));
  const hh = Math.max(1, Math.round(r.height * dpr));
  if (c.width !== w || c.height !== hh) {
    c.width = w;
    c.height = hh;
  }
}

new ResizeObserver(() => layout()).observe(root);
new ResizeObserver(() => layout()).observe(body); // More room gives the lanes the panel's width
new ResizeObserver(() => layout()).observe(waveTools);

// ------------------------------------------------------------ timeline --
function span() {
  return S.view.end - S.view.start;
}
function timeAtX(clientX) {
  const r = (lanes.get('mix') || {}).lane?.getBoundingClientRect();
  if (!r) return 0;
  return S.view.start + ((clientX - r.left) / r.width) * span();
}
function setView(start, end) {
  const d = S.duration || 1;
  let w = Math.max(1.5, Math.min(d, end - start));
  let s = Math.max(0, Math.min(d - w, start));
  S.view = { start: s, end: s + w };
  requestDraw();
}
function zoomBy(f, centerT) {
  if (!S.duration) return;
  const c = centerT ?? (engine.playing ? engine.position : (S.view.start + S.view.end) / 2);
  const w = span() * f;
  const rel = (c - S.view.start) / span();
  setView(c - w * rel, c - w * rel + w);
  S.follow = true;
}
function fit() {
  setView(0, S.duration);
  S.follow = true;
}

function seek(t) {
  if (!S.duration) return;
  engine.seek(Math.max(0, Math.min(S.duration, t)));
  requestDraw();
}

// ------------------------------------------------------------ bars --
let practiceNow = null;
import('./practice.js').then((m) => (practiceNow = m.practice));
/** The part's beats, for bar lines and snapping. */
function beats() {
  const p = practiceNow;
  if (p && p.tab && p.song && S.song && p.song.id === S.song.id) return p.tab.beats || [];
  return (tabView && tabView.tab && tabView.tab.beats) || [];
}
/** A dragged stretch, widened to whole bars (beats when zoomed well in). Alt or Snap off: as dragged. */
function snapped(a, b, exact) {
  const list = beats();
  if (exact || !wavePrefs.snap || !list.length || !ruler) return { start: a, end: b };
  const px = ruler.clientWidth / span();
  const beat = list.length > 1 ? (list[list.length - 1].t - list[0].t) / (list.length - 1) : 0.5;
  const fine = beat * px > 40;
  const at = fine ? list.map((x) => x.t) : barTimes({ beats: list, length: S.duration }, S.duration);
  let lo = at[0] <= a ? at[0] : 0;
  let hi = S.duration;
  for (const t of at) {
    if (t <= a + (fine ? beat / 2 : 0.01)) lo = t;
    if (t >= b - (fine ? beat / 2 : 0.01)) {
      hi = t;
      break;
    }
  }
  if (hi <= lo) hi = at.find((t) => t > lo) || S.duration;
  return { start: lo, end: Math.min(S.duration, hi) };
}
const nearEdge = (clientX) => {
  const r = (lanes.get('mix') || {}).lane?.getBoundingClientRect();
  if (!S.loop || !r) return null;
  const x = (t) => r.left + ((t - S.view.start) / span()) * r.width;
  if (Math.abs(clientX - x(S.loop.start)) < 7) return 'start';
  if (Math.abs(clientX - x(S.loop.end)) < 7) return 'end';
  return null;
};
/** Drag one end of the loop. */
function dragEdge(edge) {
  const other = edge === 'start' ? S.loop.end : S.loop.start;
  S.dragging = 'edge';
  const move = (e) => {
    const t = Math.max(0, Math.min(S.duration, timeAtX(e.clientX)));
    const s = snapped(t, t, e.altKey);
    // one end at a time: the start snaps back to a bar, the end on to one
    const v = edge === 'start' ? s.start : s.end;
    if (Math.abs(v - other) > 0.2) setLoop({ start: Math.min(v, other), end: Math.max(v, other) });
  };
  const up = () => {
    S.dragging = null;
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', up);
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
}
const sectionAt = (t) => (S.song && S.song.sections ? S.song.sections : []).find((s) => t >= s.start && t < s.end);
function loopSection(t) {
  const sec = sectionAt(t);
  if (!sec) return;
  setLoop({ start: sec.start, end: sec.end, label: sec.label });
  seek(sec.start);
}
function panBy(d) {
  setView(S.view.start + d, S.view.end + d);
  S.follow = false;
}

let wired = false;
/** Once: `body` stays when its contents are made again for each song (these used to pile up, four more every song). */
function wireTimeline() {
  if (wired) return;
  wired = true;
  const col = body;
  const onLaneArea = (e) => e.target.closest && e.target.closest('.lane');
  col.addEventListener('mousemove', (e) => {
    if (!onLaneArea(e) && !S.dragging) {
      if (S.hoverX !== null) {
        S.hoverX = null;
        hoverLabel.hidden = true;
        requestDraw();
      }
      return;
    }
    const mixLane = lanes.get('mix').lane;
    const x = e.clientX - mixLane.getBoundingClientRect().left;
    S.hoverX = x;
    const t = timeAtX(e.clientX);
    hoverLabel.hidden = false;
    hoverLabel.textContent = fmtTime(t, true);
    hoverLabel.style.left = `${mixLane.offsetLeft + x}px`;
    hoverLabel.style.top = `${ruler.offsetTop + ruler.offsetHeight + 3}px`;
    if (S.dragging === 'seek') seek(t);
    else if (onLaneArea(e)) onLaneArea(e).style.cursor = nearEdge(e.clientX) ? 'ew-resize' : '';
    requestDraw();
  });
  col.addEventListener('mouseleave', () => {
    S.hoverX = null;
    hoverLabel.hidden = true;
    requestDraw();
  });
  col.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !onLaneArea(e)) return;
    const edge = nearEdge(e.clientX);
    if (edge) return dragEdge(edge);
    S.dragging = 'seek';
    seek(timeAtX(e.clientX));
    const up = () => {
      S.dragging = null;
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mouseup', up);
  });
  col.addEventListener('dblclick', (e) => onLaneArea(e) && loopSection(timeAtX(e.clientX)));
  col.addEventListener(
    'wheel',
    (e) => {
      if (!onLaneArea(e) && !e.target.closest('.ruler')) return;
      e.preventDefault();
      if (!e.ctrlKey && (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) {
        if (span() < S.duration - 0.01) panBy(((e.deltaX || e.deltaY) / 600) * span());
        return;
      }
      zoomBy(e.deltaY > 0 ? 1.25 : 0.8, timeAtX(e.clientX));
      if (engine.position < S.view.start || engine.position > S.view.end) S.follow = false;
    },
    { passive: false }
  );
}

/** The ruler: sections, markers, and dragging a loop. Made again with each song, so wired each time. */
function wireRuler() {
  const el = ruler;
  let rulerDrag = null;
  const flagAt = (e) => {
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    return y > 17 ? flagHits.find((f) => x >= f.x0 && x <= f.x1) : null;
  };
  el.addEventListener('mousemove', (e) => {
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const hit = y <= 18 ? S.sectionHits.find((s) => x >= s.x0 && x <= s.x1) : null;
    const idx = hit ? hit.i : null;
    if (idx !== S.hoverSection) {
      S.hoverSection = idx;
      requestDraw();
    }
    el.style.cursor = !rulerDrag && nearEdge(e.clientX) ? 'ew-resize' : flagAt(e) ? 'pointer' : '';
  });
  el.addEventListener('mouseleave', () => {
    S.hoverSection = null;
    requestDraw();
  });
  el.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const flag = flagAt(e);
    if (flag) return seek(flag.m.t);
    const edge = nearEdge(e.clientX);
    if (edge) return dragEdge(edge);
    rulerDrag = { t0: timeAtX(e.clientX), x0: e.clientX, moved: false, y: e.clientY - el.getBoundingClientRect().top };
    const move = (ev) => {
      if (!rulerDrag || (!rulerDrag.moved && Math.abs(ev.clientX - rulerDrag.x0) <= 4)) return;
      rulerDrag.moved = true;
      const t = Math.max(0, Math.min(S.duration, timeAtX(ev.clientX)));
      setLoop(snapped(Math.min(rulerDrag.t0, t), Math.max(rulerDrag.t0, t), ev.altKey));
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      const d = rulerDrag;
      rulerDrag = null;
      if (!d || d.moved) return;
      const hit = d.y <= 18 && S.hoverSection !== null ? S.song.sections[S.hoverSection] : null;
      seek(hit ? hit.start : d.t0);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });
  el.addEventListener('dblclick', (e) => !flagAt(e) && loopSection(timeAtX(e.clientX)));
  el.addEventListener('contextmenu', (e) => {
    const flag = flagAt(e);
    if (!flag) return;
    e.preventDefault();
    markerMenu(S.song.id, flag.m, e.clientX, e.clientY, (t) => seek(t));
  });
}

/** The overview strip: press outside the window to jump it there, drag to move along the song. */
function wireOverview(el) {
  const at = (clientX) => {
    const r = el.getBoundingClientRect();
    return ((clientX - r.left) / Math.max(1, r.width)) * S.duration;
  };
  el.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !S.duration) return;
    const whole = span() >= S.duration - 0.01;
    const t = at(e.clientX);
    const inside = !whole && t >= S.view.start && t <= S.view.end;
    const grab = inside ? t - S.view.start : span() / 2;
    const move = (ev) => {
      if (whole) return seek(at(ev.clientX));
      setView(at(ev.clientX) - grab, at(ev.clientX) - grab + span());
      S.follow = false;
    };
    if (!inside) move(e);
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (span() < S.duration - 0.01) panBy(((e.deltaX || e.deltaY) / 600) * span());
    },
    { passive: false }
  );
}

function setLoop(loop) {
  S.loop = loop && loop.end - loop.start > 0.1 ? loop : null;
  engine.setLoop(S.loop);
  repeat.sync(S.loop);
  loopBtn.classList.toggle('on', !!S.loop);
  updateLoopTag();
  drawScrub();
  emit('stage-loop', S.loop);
  requestDraw();
}

function updateLoopTag() {
  if (!loopTag) return;
  if (!S.loop) {
    loopTag.hidden = true;
    return;
  }
  loopTag.hidden = false;
  loopTag.innerHTML = `<span>${esc(S.loop.label || `${fmtTime(S.loop.start, true)} to ${fmtTime(S.loop.end, true)}`)}</span>`;
  const x = h('button', { type: 'button', title: 'Stop looping', html: icon('x') });
  x.onclick = () => setLoop(null);
  loopTag.append(x);
}

export function toggleSectionLoop() {
  if (S.loop) return setLoop(null);
  const t = engine.position;
  const sec = (S.song && S.song.sections ? S.song.sections : []).find((s) => t >= s.start && t < s.end);
  if (sec) setLoop({ start: sec.start, end: sec.end, label: sec.label });
  else if (S.duration) setLoop({ start: t, end: Math.min(S.duration, t + 8) });
}

// -------------------------------------------------------------- drawing --
const RULER_COLORS = {
  // 4.8: warm road-case colours, like the rest of the app (were navy)
  sectionA: 'rgba(58, 51, 43, 0.85)',
  sectionB: 'rgba(46, 41, 35, 0.85)',
  sectionHover: 'rgba(84, 69, 43, 0.95)',
  sectionActive: 'rgba(241, 206, 104, 0.22)',
  sectionText: '#cec4b1',
  sectionActiveText: '#ffe4a0',
  tick: 'rgba(214, 200, 175, 0.35)',
  tickText: '#8f8676',
  loop: 'rgba(255, 181, 71, 0.16)',
  loopEdge: 'rgba(255, 181, 71, 0.8)',
  playhead: '#ffc978',
};
const BEAM_COLORS = { core: '#ffd9a0', hover: 'rgba(236, 238, 246, 0.22)' };
const SPECTRUM_COLORS = { top: '#ffc978', bottom: 'rgba(255, 122, 69, 0.55)' };

function smoothLevel(key, v) {
  const prev = S.levels.get(key) || 0;
  const next = v > prev ? prev + (v - prev) * 0.55 : prev + (v - prev) * 0.12;
  S.levels.set(key, next);
  return next;
}

function frame() {
  S.rafPending = false;
  if (!S.song || !lanes.size) return;
  // Under the full-screen highway nothing here is visible: drawing the stem
  // lanes, waveform and spectrum every frame only stole time from it (lag).
  if (document.getElementById('app').classList.contains('under-highway')) return;
  // 4.18: the same on any other page (Songs, Jam, Tones…): this page isn't showing, so nothing is drawn.
  // A slow look now and then picks it up again when you come back.
  if (!root.offsetParent) {
    if (engine.playing) setTimeout(requestDraw, 250);
    return;
  }
  drawScrub();
  const t = engine.position;
  const playing = engine.playing;
  let animating = false;
  if (tabView && tabView.visible) {
    // The tab draws itself; keep the clock and spectrum going here.
    if (drawSpectrum(spectrum, playing ? engine.spectrum() : null, engine.sampleRate || 48000, S.spectrum, SPECTRUM_COLORS)) animating = true;
    const tc = fmtTime(t, true);
    if (tc !== S.lastTimecode) {
      timecode.firstChild.textContent = tc;
      S.lastTimecode = tc;
    }
    if (playing || animating) requestDraw();
    return;
  }

  if (playing && S.follow && wavePrefs.follow && span() < S.duration - 0.01) {
    const s = span();
    if (t < S.view.start || t > S.view.start + s * 0.62) setView(t - s * 0.3, t - s * 0.3 + s);
  }

  S.kind = practiceNow && practiceNow.tab ? practiceNow.kind : 'guitar';
  paintMixes();
  if (followShown !== (wavePrefs.follow && S.follow)) paintTools();

  const master = smoothLevel('master', engine.masterLevel());
  for (const rec of lanes.values()) {
    const lvl = smoothLevel(rec.name, engine.level(rec.index));
    rec.gel.style.setProperty('--glow', String(Math.min(0.9, lvl * 3.2).toFixed(3)));
    if (rec.wave.draw(S.view, t, { level: lvl, beam: playing })) animating = true;
    if (lvl > 0.002) animating = true;
  }
  if (beamCanvas) {
    const W = beamCanvas.width;
    const x = S.duration ? ((t - S.view.start) / span()) * W : null;
    const dpr = window.devicePixelRatio || 1;
    const loopPx = S.loop ? [((S.loop.start - S.view.start) / span()) * W, ((S.loop.end - S.view.start) / span()) * W] : null;
    drawBeam(beamCanvas, x, playing ? master : 0, S.hoverX === null ? null : S.hoverX * dpr, BEAM_COLORS, loopPx, gridLines(W / dpr, dpr));
  }
  if (rulerCanvas) {
    const drawn = drawRuler(rulerCanvas, {
      view: S.view,
      sections: S.song.sections,
      loop: S.loop,
      hoverSection: S.hoverSection,
      t,
      colors: RULER_COLORS,
      duration: S.duration,
      bars: barMarks(rulerCanvas.clientWidth),
      markers: markers.list(S.song.id),
    });
    S.sectionHits = drawn.sections;
    flagHits = drawn.flags;
  }
  if (overCanvas && S.duration) drawOverview(overCanvas, { peaks: S.mixPeaks, duration: S.duration, view: S.view, t, loop: S.loop, markers: markers.list(S.song.id) });
  if (drawSpectrum(spectrum, playing ? engine.spectrum() : null, engine.sampleRate || 48000, S.spectrum, SPECTRUM_COLORS)) animating = true;

  const tc = fmtTime(t, true);
  if (tc !== S.lastTimecode) {
    timecode.firstChild.textContent = tc;
    S.lastTimecode = tc;
  }
  if (playing || animating || S.dragging) requestDraw();
}

/** Bar starts in view, once they're far enough apart to read. */
function barMarks(width) {
  const list = beats();
  if (!list.length || !width) return [];
  const bars = list.filter((b) => b.m >= 0);
  if (bars.length < 2 || ((bars[bars.length - 1].t - bars[0].t) / (bars.length - 1)) * (width / span()) < 26) return [];
  const out = [];
  bars.forEach((b, i) => b.t >= S.view.start && b.t <= S.view.end && out.push({ t: b.t, n: i + 1 }));
  return out;
}
/** Bar and beat lines over the lanes, in canvas pixels. */
function gridLines(width, dpr) {
  const list = beats();
  if (!list.length || !width) return null;
  const px = width / span();
  const beat = list.length > 1 ? (list[list.length - 1].t - list[0].t) / (list.length - 1) : 0.5;
  if (beat * px * 4 < 26) return null;
  const out = [];
  for (const b of list) {
    if (b.t < S.view.start || b.t > S.view.end) continue;
    if (b.m < 0 && beat * px < 26) continue;
    out.push({ x: (b.t - S.view.start) * px * dpr, bar: b.m >= 0 });
  }
  return out;
}

// ------------------------------------------------------------- scrubber --
const SC = { bins: null, for: null, hover: null };
function drawScrub() {
  if (!S.song || !root.offsetParent) return;
  const peaks = S.mixPeaks;
  if (peaks && SC.for !== peaks) {
    SC.bins = overview(peaks, 900);
    SC.for = peaks;
  }
  if (!peaks) SC.bins = null;
  const d = S.duration || 1;
  drawBars(scrub, SC.bins, engine.position / d, { loop: S.loop ? [S.loop.start / d, S.loop.end / d] : null, hover: SC.hover });
}
scrub.addEventListener('mousemove', (e) => {
  const r = scrub.getBoundingClientRect();
  SC.hover = (e.clientX - r.left) / r.width;
  drawScrub();
});
scrub.addEventListener('mouseleave', () => {
  SC.hover = null;
  drawScrub();
});
scrub.addEventListener('mousedown', (e) => {
  const r = scrub.getBoundingClientRect();
  seek(((e.clientX - r.left) / r.width) * (S.duration || 0));
  const move = (ev) => seek(((ev.clientX - r.left) / r.width) * (S.duration || 0));
  const up = () => {
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', up);
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
});

export function requestDraw() {
  if (S.rafPending) return;
  S.rafPending = true;
  requestAnimationFrame(frame);
}

// --------------------------------------------------------------- loading --
function setHead(song) {
  const thumb = np.querySelector('.thumb');
  // 4.5: same picture as before: leave it (it used to be rebuilt, and blinked)
  const src = song && song.art ? api.artUrl(song, 128) : '';
  const cur = thumb.querySelector('img');
  if (src && cur && cur.getAttribute('src') === src) {
    np.querySelector('.np-title').textContent = song.title;
    np.querySelector('.np-artist').textContent = song.artist;
    np.classList.toggle('idle', false);
    timecode.lastChild.textContent = ` / ${fmtTime(song.length || 0)}`;
    return;
  }
  thumb.innerHTML = '';
  if (song && song.art) {
    const img = h('img', { src, alt: '' });
    img.onerror = () => (thumb.innerHTML = icon('music'));
    thumb.append(img);
  } else thumb.innerHTML = icon('music');
  np.querySelector('.np-title').textContent = song ? song.title : 'Nothing playing';
  np.querySelector('.np-artist').textContent = song ? song.artist : 'Double-click a song to open it here';
  np.classList.toggle('idle', !song);
  timecode.lastChild.textContent = ` / ${fmtTime(song ? song.length : 0)}`;
}

function setPlayIcon() {
  if (playBtn.dataset.pl !== String(!!engine.playing)) {
    playBtn.dataset.pl = String(!!engine.playing);
    playBtn.innerHTML = icon(engine.playing ? 'pause' : 'play');
  }
  drawScrub();
  playBtn.title = engine.playing ? 'Pause (Space)' : 'Play (Space)';
  state.playing = engine.playing;
  emit('playing');
}

const jot = (text) => api.app && api.app.note && Promise.resolve(api.app.note(text)).catch(() => {});
// when you last pressed or clicked anything: a song that stops long after that wasn't stopped by you
let touched = 0;
for (const ev of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(ev, () => (touched = performance.now()), true);
// these stop a song on purpose, and show why themselves (a card, a box, a note)
const SAYS_WHY = /unloadAll|\.reset|drumplay|keys\.js|tuning-check|songsync|companion-link|ocarina|piecelisten|startTraining|finishTraining|endTraining/;
engine.addEventListener('stopped', (e) => {
  const { at, by } = e.detail;
  const how = by.join(' < ');
  jot(`Song stopped at ${at.toFixed(1)} s by ${how}`);
  if (performance.now() - touched < 3000 || SAYS_WHY.test(how) || document.querySelector('.hw-syncbox:not([hidden])')) return;
  // 4.66: never a song that stops for no reason you can see
  toast({ title: 'The song stopped by itself', message: 'You didn’t stop it. Why is written down in Settings › About and help › Show log.', kind: 'info', timeout: 9000, actions: [{ label: 'Play on', onClick: () => !engine.playing && toggle() }] });
});
// the speakers went quiet while it played (audio-engine.js _check wakes them)
engine.addEventListener('sound', (e) => {
  const { on, state: how, at } = e.detail;
  jot(on ? 'The speakers take sound again: the song goes on' : `The speakers stopped taking sound at ${(at || 0).toFixed(1)} s (${how}): opening them again`);
  toast(on ? { title: 'The sound is back', kind: 'ok', timeout: 2500 } : { title: 'The speakers dropped out', message: 'Stagehand is opening them again. The song goes on from here.', kind: 'info', timeout: 6000 });
});
engine.addEventListener('state', () => {
  setPlayIcon();
  requestDraw();
  // 4.4: while a song plays, a split in the background takes half the CPU
  if (api.stems.playing && S.toldPlaying !== engine.playing) {
    S.toldPlaying = engine.playing;
    api.stems.playing(engine.playing).catch(() => {});
  }
});
engine.addEventListener('ended', () => {
  if (S.borrowed) return; // the timing check's song ended, not yours
  const s = state.settings;
  if (s && s.playback.endAction === 'next') actions.playAdjacent(1);
});
engine.addEventListener('mix', () => lanes.forEach(refreshLane));

function showLoadingState(msg) {
  const mix = lanes.get('mix');
  if (mix) mix.note.textContent = msg;
}

/**
 * Where the open song is: 'loading' (decoding, reading), 'ready' (it can play),
 * 'error' (it couldn't open: S.error says why). Every screen reads this, so none
 * shows an old song or a spinner that never ends.
 */
function setPhase(phase) {
  S.phase = phase;
  emit('stage-phase');
}

export function loadInfo() {
  return { phase: S.phase || (S.song ? 'ready' : 'none'), song: S.song, error: S.error, code: S.errorCode || null, note: S.loadNote || '', prev: S.prevSong, waitId: S.waitPlay, waiting: S.waitPlay ? S.waitStatus || S.status || { state: 'queued' } : null, split: !!S.splitting, deciding: !!S.deciding, coming: !S.waitPlay && S.status && /^(queued|running)$/.test(S.status.state) ? S.status : null };
}

// The song starts by itself: unless something it needs is still being made ready (its drum part), which then starts it.
// It used to play for a moment and stop again.
let gate = null;
const start = () => (gate && gate() ? undefined : engine.play());

// 4.11: finding a song's audio in Rocksmith's folder can take a moment the first time: say so
try {
  api.on('audio:search', (p) => {
    if (S.phase !== 'loading' || !S.song) return;
    if (p.state === 'indexing') S.loadNote = `Reading your Rocksmith folder for the first time: ${p.done} of ${p.total} files…`;
    else if (p.state === 'looking' && p.songId === S.song.id) S.loadNote = S.loadNote || 'Looking for this song’s audio in your Rocksmith folder…';
    else return;
    showLoadingState(S.loadNote);
    emit('stage-phase');
  });
} catch (_) {
  /* tests without the bridge */
}

/** 4.11: the song's audio is in Rocksmith's folder and we don't know where that is: ask, then open the song again. */
export async function findGameThenRetry() {
  const { pickGameFolder } = await import('./actions.js');
  if (await pickGameFolder()) return retry();
}

/** Open the song again from the start (after it failed). */
export function retry() {
  if (S.song) return load(S.song, { autoplay: S.autoplay !== false });
}

/** Back to the song you had before a new one failed to open. */
export function backToPrevious() {
  if (S.prevSong) return load(S.prevSong, { autoplay: false });
}

/** Stop waiting for the stems and play the full mix now. */
export function playNow() {
  stopWaiting();
  if (S.phase === 'ready' && !engine.playing) engine.play();
}

export async function load(song, { autoplay = true, at = 0, loop = null, quiet = false } = {}) {
  const token = ++S.token;
  S.borrowed = false;
  S.splitting = S.deciding = S.askedSplit = false;
  // the old song leaves the player now: it can't keep playing under the new title
  engine.unloadAll();
  stopWaiting();
  // the last song that opened fine, to go back to if this one fails
  if (S.song && S.song.id !== song.id && S.phase === 'ready') S.prevSong = S.song;
  S.autoplay = autoplay;
  S.song = song;
  const um = song.user && song.user.mix;
  S.mix = { you: um && um.you != null ? um.you : null, song: um && um.song != null ? um.song : null, stems: { ...((um && um.stems) || {}) } };
  S.solo = {};
  S.info = null;
  S.stems = [];
  S.loop = null;
  repeat.reset();
  S.error = null;
  S.duration = song.length || 0;
  S.view = { start: 0, end: Math.max(1, S.duration) };
  S.follow = true;
  S.status = state.stems.get(song.id) || { state: song.hasStems ? 'ready' : 'none' };
  state.nowPlaying = song.id;
  S.mixPeaks = null;
  setPhase('loading');
  emit('playing');
  emit('stage-song');
  setHead(song);
  if (tabView) tabView.setSong(song);
  if (highway) highway.songChanged(song);
  loopBtn.classList.remove('on');
  playBtn.disabled = true;
  stemModeBtn.disabled = true;
  buildBody();
  S.errorCode = null;
  S.loadNote = '';
  showLoadingState('Decoding audio…');
  lanes.get('mix').lane.classList.add('scanning');
  try {
    let info;
    try {
      info = await api.audio.prepare(song.id);
    } catch (err) {
      if (err.code === 'NEED_VGMSTREAM') {
        if (token !== S.token) return;
        S.error = 'The song audio decoder isn’t installed yet.';
        setPhase('error');
        return showDecoderPrompt(song, autoplay);
      }
      throw err;
    }
    if (token !== S.token) return;
    S.info = info;
    showLoadingState('Drawing waveform…');
    const data = await loadTrackData(info.url);
    if (token !== S.token) return;
    await engine.reset(info.sampleRate, info.frames);
    if (token !== S.token) return; // another song was picked while the player got ready
    // Master levels are global. Old per-song snapshots must not silence the next song.
    const songLevel = mixer.master ?? engine.master ?? 0.85;
    engine.setMaster(songLevel);
    vol.value = String(songLevel);
    vol.style.setProperty('--p', `${Math.round(songLevel * 100)}%`);
    // Preserve the current instrument level across every song and tone change.
    for (const name of STEM_ORDER) {
      const pref = stemPref(name);
      Object.assign(engine.tracks[trackIndex(name)], { volume: pref.volume, muted: pref.muted, solo: false });
    }
    engine.loadTrack(0, 'mix', data.buffer, data.wav);
    S.duration = info.duration;
    S.view = { start: 0, end: S.duration };
    engine.setMode('mix');
    // back from the timing check: where you were, repeating what you repeated
    if (at > 0) engine.seek(Math.min(at, S.duration));
    if (loop) setLoop(loop);
    timecode.lastChild.textContent = ` / ${fmtTime(S.duration)}`;
    const mix = lanes.get('mix');
    mix.lane.classList.remove('scanning');
    mix.wave.setPeaks(data.peaks, S.duration);
    S.mixPeaks = data.peaks;
    refreshLane(mix);
    playBtn.disabled = false;
    S.deciding = !!autoplay; // (whether it's split first is asked next)
    setPhase('ready');
    emit('stage-loaded');
    if (autoplay) {
      // with stems on the way, start once they're in, so the mix doesn't change under you
      const wait = await stemsFirst(song, token);
      // (an older song still finishing up must never press play on the new one)
      if (token !== S.token) return;
      S.deciding = false;
      if (wait) startWaiting(token);
      else {
        emit('stage-phase');
        await start();
      }
    }
    if (!quiet)
      api.songs
        .played(song.id)
        .then((s) => s && upsertSongs([s]))
        .catch(() => {});
    requestDraw();
    await loadStems(token);
  } catch (err) {
    if (token !== S.token) return;
    stopWaiting();
    S.error = err.message;
    S.errorCode = err.code || null;
    // once the audio is in, a later hiccup (stems) doesn't make the song unplayable
    if (S.phase !== 'ready') {
      engine.unloadAll();
      setPhase('error');
    }
    const mix = lanes.get('mix');
    if (mix) {
      mix.lane.classList.remove('scanning');
      mix.note.textContent = '';
      const again = h('button.btn.small', { type: 'button', text: 'Try again' });
      again.onclick = () => retry();
      mix.note.append(h('span.stage-error', { text: `Could not play this song. ${err.message}` }), again);
      if (err.code === 'AUDIO_NO_GAME') {
        const find = h('button.btn.small.primary', { type: 'button', text: 'Find my Rocksmith folder' });
        find.onclick = () => findGameThenRetry();
        mix.note.append(find);
      }
      if (S.prevSong) {
        const back = h('button.btn.small.ghost', { type: 'button', text: `Back to ${S.prevSong.title}` });
        back.onclick = () => backToPrevious();
        mix.note.append(back);
      }
    }
  }
}

async function loadStems(token, { switchMode = true } = {}) {
  const song = S.song;
  let st;
  try {
    st = await api.stems.status(song.id);
  } catch (_) {
    st = { state: 'none' };
  }
  if (token !== S.token) return;
  state.stems.set(song.id, st);
  S.status = st;
  if (st.state === 'ready') {
    const names = STEM_ORDER.filter((n) => st.stems.some((x) => x.name === n));
    S.stems = [];
    // rebuild lanes for the stems that exist, keeping the mix lane's peaks
    const mixPeaks = lanes.get('mix').wave.peaks;
    S.stems = names; // lanes are built for these names
    buildBody();
    S.stems = [];
    lanes.get('mix').wave.setPeaks(mixPeaks, S.duration);
    lanes.get('mix').wave.revealAt = 0;
    S.loadingStems = true;
    renderStemsCall();
    // 4.4: every stem is fetched and decoded at once (they used to come one after another)
    const t0 = performance.now();
    const fetchStem = async (n) => {
      const url = st.stems.find((x) => x.name === n).url;
      try {
        return await loadTrackData(url, undefined, { rate: engine.sampleRate, frames: engine.frames });
      } catch (e) {
        // the stems may have just been converted: ask where they are now and try once more
        const fresh = await api.stems.status(song.id);
        const f = fresh && fresh.stems && fresh.stems.find((x) => x.name === n);
        if (!f || f.url === url) throw e;
        return loadTrackData(f.url, undefined, { rate: engine.sampleRate, frames: engine.frames });
      }
    };
    const loaded = await Promise.all(names.map((n) => fetchStem(n).then((data) => ({ n, data }), (err) => ({ n, err }))));
    if (token !== S.token) return; // another song opened meanwhile: this one's news is old
    for (const { n, data, err } of loaded) {
      try {
        if (err) throw err;
        if (data.wav.frames !== engine.frames || data.wav.sampleRate !== engine.sampleRate) {
          throw new Error('Stem length does not match the song; separate stems again');
        }
        engine.loadTrack(trackIndex(n), n, data.buffer, data.wav);
        S.stems.push(n);
        const rec = lanes.get(n);
        rec.lane.classList.remove('scanning');
        rec.wave.setPeaks(data.peaks, S.duration);
        refreshLane(rec);
      } catch (e) {
        lanes.get(n)?.lane.classList.remove('scanning');
        toast({ title: `Could not load the ${STEM_LABEL[n].toLowerCase()} stem`, message: e.message, kind: 'err' });
      }
    }
    if (api.stems.note) api.stems.note(`${song.title}: ${S.stems.length} stems (${st.format || 'wav'}) loaded in ${Math.round(performance.now() - t0)} ms`).catch(() => {});
    S.loadingStems = false;
    stemModeBtn.disabled = !S.stems.length;
    const prefer = state.settings ? state.settings.stems.preferStems !== false : true;
    // a part you keep off needs the stems playing, whatever the setting
    const heldOff = S.stems.some((n) => partHeldOff(n));
    if (S.stems.length && ((switchMode && prefer) || heldOff)) setMode('stems');
    else setMode(engine.mode);
    renderStemsCall();
    if (tabView) tabView.stemsChanged();
    if (highway) highway.stemsChanged();
    requestDraw();
    if (S.waitPlay === token) {
      stopWaiting();
      await start();
    }
    return;
  }
  if (st.state === 'none' && !noStems(song) && state.settings && state.settings.stems.auto && (await actions.engineReady())) {
    if (token === S.token) S.askedSplit = true;
    await actions.requestStems([song.id]);
    await api.stems.prioritize(song.id).catch(() => {});
    S.status = state.stems.get(song.id) || st;
  }
  renderStemsCall();
}

/** The open song's stems were re-stored losslessly (WAV → FLAC): same audio, new files. */
export async function stemsMoved() {
  if (!S.song) return;
  const token = S.token;
  try {
    const st = await api.stems.status(S.song.id);
    if (token !== S.token || !st) return;
    state.stems.set(S.song.id, st);
    S.status = st;
  } catch (_) {}
}

export async function reloadStems() {
  if (!S.song) return;
  engine.unloadStems();
  S.stems = [];
  engine.setMode('mix');
  stemModeBtn.disabled = true;
  const mixPeaks = lanes.get('mix') && lanes.get('mix').wave.peaks;
  buildBody();
  if (mixPeaks) {
    lanes.get('mix').wave.setPeaks(mixPeaks, S.duration);
    lanes.get('mix').wave.revealAt = 0;
  }
  await loadStems(S.token, { switchMode: false });
}

function renderStemsCall() {
  if (tabView) tabView.statusChanged();
  if (!stemsCall) return;
  const st = S.status || { state: 'none' };
  const busy = st.state === 'running' || st.state === 'queued';
  for (const n of S.stemNames) {
    const rec = lanes.get(n);
    if (rec) rec.lane.classList.toggle('scanning', busy || (!!S.loadingStems && !S.stems.includes(n)));
  }
  // 4.0.2: while the song waits for its stems, the floating progress card says it all;
  // showing this box under it as well put two loading screens on the screen at once
  if (S.stems.length || st.state === 'ready' || S.waitPlay || noStems(S.song)) {
    stemsCall.hidden = true;
    return;
  }
  stemsCall.hidden = false;
  const a0 = state.engine && state.engine.advice;
  const pct = Math.round((st.progress || 0) * 100);
  const where = st.deviceName ? (st.device === 'cuda' ? `on your ${st.deviceName}` : 'on your CPU') : '';
  const heading = st.state === 'queued' ? 'Waiting to split this song' : `Splitting instruments${where ? ` ${where}` : ''}, ${pct}%`;
  // Progress ticks only update text, so buttons stay clickable while it runs.
  const key = [st.state, st.device, st.note, a0 && a0.action, state.engine && state.engine.installed].join('|');
  const sub = st.state === 'queued' ? `${splitFirst()}. This one is next.` : st.note || 'You can keep listening to the full mix meanwhile.';
  if (busy && stemsCall.dataset.key === key && stemsCall.querySelector('h3')) {
    stemsCall.querySelector('h3').textContent = heading;
    stemsCall.querySelector('.progress').style.setProperty('--p', `${pct}%`);
    const p = stemsCall.querySelector('p');
    if (p && p.textContent !== sub) p.textContent = sub;
    return;
  }
  stemsCall.dataset.key = busy ? key : '';
  stemsCall.innerHTML = '';
  const box = h('div.box');
  if (busy) {
    box.append(
      h('h3', { text: heading }),
      h('div.progress', { style: { '--p': `${pct}%` } }, h('i')),
      h('p', { text: sub })
    );
    const row = h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'center' } });
    const a = state.engine && state.engine.advice;
    if (st.device === 'cpu' && a && a.action) {
      box.append(h('p', { text: a.action === 'driver' ? `Your ${a.gpu} could do this much faster once its driver is updated.` : `Your ${a.gpu} could do this many times faster.`, style: { color: 'var(--tungsten-hi)' } }));
      const fix = h('button.btn.small', { type: 'button', text: a.action === 'driver' ? 'Get NVIDIA driver' : 'Switch to GPU' });
      fix.onclick = () => import('./dialogs.js').then((d) => d.fixDevice(a));
      row.append(fix);
    }
    const cancel = h('button.btn.small.ghost', { type: 'button', text: 'Cancel' });
    cancel.onclick = async () => {
      await api.stems.cancel(S.song.id);
    };
    row.append(cancel);
    box.append(row);
  } else if (st.state === 'error') {
    box.append(h('h3', { text: 'Stem separation failed' }), h('p', { text: st.message || 'The engine stopped unexpectedly.' }));
    const retry = h('button.btn', { type: 'button', text: 'Try again' });
    retry.onclick = () => actions.requestStems([S.song.id], { force: true });
    box.append(retry);
  } else if (state.engine && state.engine.installed) {
    box.append(
      h('h3', { text: 'Split this song into instruments' }),
      h('p', { text: 'Each instrument gets its own lane with volume, mute and solo, so you can drop the guitar and play along.' })
    );
    const go = h('button.btn.primary', { type: 'button', html: `${icon('split')}<span>Split stems</span>` });
    go.onclick = () => actions.requestStems([S.song.id]);
    box.append(go);
  } else {
    box.append(
      h('h3', { text: 'Split songs into instruments' }),
      h('p', { text: 'Stagehand can separate guitar, bass, drums, vocals and keys with Demucs, running on your own PC. It needs a one-time download of about 1 to 3 GB.' })
    );
    const go = h('button.btn.primary', { type: 'button', text: 'Set up stem separation' });
    go.onclick = () => actions.requestStems([S.song.id]);
    box.append(go);
  }
  stemsCall.append(box);
}

function showDecoderPrompt(song, autoplay) {
  const mix = lanes.get('mix');
  mix.lane.classList.remove('scanning');
  mix.note.textContent = '';
  stemsCall.hidden = false;
  stemsCall.style.gridRow = '4 / -1';
  stemsCall.innerHTML = '';
  const box = h('div.box');
  box.append(
    h('h3', { text: 'One small download to play Rocksmith audio' }),
    h('p', { text: 'Rocksmith stores songs in a game audio format. Stagehand uses vgmstream (a few MB, open source) to play it. It installs into Stagehand’s own folder.' })
  );
  const prog = h('div.progress', { hidden: true }, h('i'));
  const go = h('button.btn.primary', { type: 'button', text: 'Install audio decoder' });
  const manual = h('button.btn.ghost', { type: 'button', text: 'I have vgmstream-cli' });
  go.onclick = async () => {
    go.disabled = true;
    manual.disabled = true;
    go.innerHTML = '<span class="spin"></span><span>Installing</span>';
    prog.hidden = false;
    const off = api.on('tools:progress', (p) => prog.style.setProperty('--p', `${Math.round((p.value || 0) * 100)}%`));
    try {
      await api.tools.installVgmstream();
      off();
      toast({ title: 'Audio decoder installed' });
      load(song, { autoplay });
    } catch (err) {
      off();
      go.disabled = false;
      manual.disabled = false;
      go.textContent = 'Try again';
      toast({ title: 'Could not install the decoder', message: err.message, kind: 'err' });
    }
  };
  manual.onclick = async () => {
    const p = await api.dialog.pickFile({ title: 'Find vgmstream-cli', filters: [{ name: 'vgmstream-cli', extensions: ['exe', '*'] }] });
    if (!p) return;
    state.settings = await api.settings.set({ tools: { vgmstream: p } });
    load(song, { autoplay });
  };
  box.append(prog, h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'center', marginTop: '8px' } }, go, manual));
  stemsCall.append(box);
}

// ---------------------------------------------------------------- public --
// ------------------------------------------------- waiting for stems --
const waitBox = h('div.stem-wait', { hidden: true, role: 'status' });
document.body.append(waitBox);

/** 4.63.1: sheet music and your own riffs have no recording to take apart: never split, never waited for. */
const noStems = (song) => !!(song && (song.piece || song.riff));

/** Should this song wait for its stems before it starts? Starts splitting it if needed. */
async function stemsFirst(song, token) {
  if (noStems(song)) return false;
  if (!state.settings || !state.settings.stems || state.settings.stems.waitFirst === false) return false;
  let st;
  try {
    st = await api.stems.status(song.id);
  } catch (_) {
    return false;
  }
  if (token !== S.token) return false;
  if (st.state === 'queued') {
    // it's in line behind another song: this one goes first, now
    await api.stems.prioritize(song.id, { now: true }).catch(() => {});
    return (S.waitStatus = st), token === S.token;
  }
  if (st.state === 'running') {
    // (maybe split ahead in the background: now you're waiting for it, it gets the full PC)
    api.stems.prioritize(song.id, { now: true }).catch(() => {});
    return (S.waitStatus = st), true;
  }
  if (st.state === 'ready') return (S.waitStatus = st), true;
  if (st.state === 'none' && state.engine && state.engine.installed && (await actions.engineReady())) {
    if (token === S.token) S.askedSplit = true;
    await actions.requestStems([song.id]);
    await api.stems.prioritize(song.id, { now: true }).catch(() => {});
    const st2 = state.stems.get(song.id);
    // (it didn't join the line, e.g. there's no audio to split: waiting for it would never end)
    if (!st2 || !['queued', 'running', 'ready'].includes(st2.state)) return false;
    S.waitStatus = st2;
    return token === S.token;
  }
  return false; // nothing to wait for (no stem engine yet): play the full mix
}

/**
 * An instrument's part is written from the split song (drums always, piano when it can). One order for all of them:
 * is this song split? If not, split it now, ahead of everything else; the part is written as soon as it's in.
 * It asks once per song (a split you stopped stays stopped) unless again: you've just picked the instrument, or pressed
 * Try again. must: it can't do without, so then the splitter is offered too when it isn't there yet.
 * → 'ready'; 'coming' (loadInfo() has how far: waiting or coming); 'engine', 'stopped', 'failed', 'no': it won't be; 'gone'
 */
export async function needStems({ again = false, must = false } = {}) {
  const song = S.song;
  const token = S.token;
  if (!song || noStems(song)) return 'no';
  const look = () => api.stems.status(song.id).catch(() => ({ state: 'none' }));
  let st = await look();
  if (token !== S.token) return 'gone';
  if (st.state === 'ready') return 'ready';
  // a song that's opening decides this itself first (stemsFirst)
  while (token === S.token && (S.phase === 'loading' || (S.phase === 'ready' && S.deciding))) await new Promise((r) => setTimeout(r, 60));
  if (token !== S.token) return 'gone';
  st = await look();
  if (token !== S.token) return 'gone';
  if (st.state === 'ready') return 'ready';
  if (S.phase !== 'ready') return 'no';
  if (st.state !== 'queued' && st.state !== 'running') {
    if (S.askedSplit && !again) return st.state === 'error' ? 'failed' : 'stopped';
    if (!(await actions.engineReady())) {
      if (must && again) actions.requestStems([song.id]); // (it asks to set the splitter up, then splits this song)
      if (token === S.token) S.askedSplit = true;
      return 'engine';
    }
    if (token !== S.token) return 'gone';
    S.askedSplit = true;
    await actions.requestStems([song.id]);
    st = await look();
    if (token !== S.token) return 'gone';
    if (st.state === 'ready') return 'ready';
    if (st.state !== 'queued' && st.state !== 'running') return 'no';
  }
  await api.stems.prioritize(song.id, { now: true }).catch(() => {});
  if (token !== S.token) return 'gone';
  if (!S.status || S.status.state !== 'ready') S.status = st; // (it can't have finished meanwhile, but if it did, that stands)
  renderStemsCall();
  return 'coming';
}

// 4.4: the song waits for its stems however long they take (the user wants the stems
// from the first note). It used to give up after 15 s and start with the full mix.
// "Play now with the full mix" still starts it at once, and a split that fails or is
// cancelled starts it with the full mix.
function startWaiting(token) {
  S.waitPlay = token;
  S.splitting = (S.waitStatus || S.status || {}).state !== 'ready';
  // (they should be there in a moment. If not, the card comes after all, with its Play now)
  if (!S.splitting)
    setTimeout(() => {
      if (S.waitPlay !== token) return;
      S.splitting = true;
      renderWaiting(S.waitStatus || S.status);
      emit('stage-phase');
    }, 8000);
  renderWaiting(S.waitStatus || S.status);
  // after 4.26.0: the Unmixer card (the user's animation) instead of the plain card and its sticker;
  // the plain card stays until the animation has loaded, and if it can't load
  if (!unmixerReady())
    loadUnmixer().then((ok) => {
      if (ok && S.waitPlay === token) renderWaiting(S.waitStatus || S.status);
    });
  emit('stage-waiting', true);
  emit('stage-phase');
  renderStemsCall();
}

function stopWaiting() {
  if (!S.waitPlay) return;
  S.waitPlay = 0;
  waitBox.hidden = true;
  if (waitCard) waitCard.destroy();
  waitCard = null;
  waitBox.replaceChildren();
  emit('stage-waiting', false);
  emit('stage-phase');
  renderStemsCall();
}

/** Before the split itself shows a percentage: what it's doing (reading the song, starting up). */
export function stemsStep(st) {
  const m = String((st && st.message) || '');
  if (/decod/i.test(m)) return 'Reading the song for the stems…';
  if (/start/i.test(m)) return 'Starting the stem splitter…';
  return 'Splitting the stems…';
}

let waitCard = null;

function renderWaiting(st) {
  if (!S.waitPlay) return;
  st = st || { state: 'queued' };
  // split before: its stems are only being opened, a moment's work. The splitter's card is for splitting
  if (!S.splitting) return void (waitBox.hidden = true);
  if (waitCard && waitCard.jobKey !== S.waitPlay) {
    waitCard.destroy();
    waitCard = null;
  }
  if (!waitCard && unmixerReady()) {
    waitCard = stemCard({
      song: S.song,
      jobKey: S.waitPlay,
      onPlay: () => {
        stopWaiting();
        engine.play();
      },
    });
    if (waitCard) waitBox.replaceChildren(waitCard.el);
  }
  if (waitCard) {
    waitCard.feed(st);
    waitBox.classList.add('unmixer');
    waitBox.hidden = false;
    return;
  }
  waitBox.classList.remove('unmixer');
  const pct = st.state === 'ready' ? 100 : Math.round((st.progress || 0) * 100);
  const title = st.state === 'ready' ? 'Loading the stems' : st.state === 'queued' ? 'Waiting to split the stems' : pct ? `Splitting the stems · ${pct}%` : stemsStep(st);
  const left = stemsLeft(st);
  const note = st.state === 'queued' ? `${splitFirst()}. This one is next.` : st.state === 'ready' ? 'Almost there.' : 'Guitar, bass, drums and the rest, so you can mix them. The song starts by itself as soon as its stems are ready.';
  if (!waitBox.firstChild) {
    waitBox.innerHTML = `<div class="read-bar"><div class="rb-top"><span class="eq"><i></i><i></i><i></i><i></i></span><span class="rb-label"></span><span class="rb-count"></span></div><div class="rb-track"><i></i></div><div class="rb-note"></div><div class="sw-row"><span class="sw-song"></span></div></div>`;
    const now = h('button.btn.small', { type: 'button', html: `${icon('play')}<span>Play now with the full mix</span>` });
    now.onclick = () => {
      stopWaiting();
      engine.play();
    };
    waitBox.querySelector('.sw-row').append(now);
  }
  waitBox.querySelector('.rb-label').textContent = title;
  waitBox.querySelector('.rb-count').textContent = st.state === 'running' ? `${pct}%${left ? ` · ${left}` : ''}` : '';
  waitBox.querySelector('.rb-note').textContent = note;
  waitBox.querySelector('.sw-song').textContent = S.song ? `${S.song.title}${S.song.artist ? ` · ${S.song.artist}` : ''}` : '';
  waitBox.querySelector('.read-bar').classList.toggle('waiting', st.state === 'queued');
  waitBox.querySelector('.rb-track > i').style.width = `${Math.max(2, pct)}%`;
  waitBox.hidden = false;
}

export function toggle() {
  if (!S.song || playBtn.disabled) return;
  if (S.waitPlay) {
    // you pressed play while waiting for the stems: play the full mix now
    stopWaiting();
    if (!engine.playing) engine.play();
    return;
  }
  if (!engine.playing) S.follow = true;
  engine.toggle();
}
export function seekBy(d) {
  seek(engine.position + d);
}
export function setMode(mode) {
  if (mode === 'stems' && !S.stems.length) return;
  engine.setMode(mode);
  mixModeBtn.setAttribute('aria-pressed', String(mode === 'mix'));
  stemModeBtn.setAttribute('aria-pressed', String(mode === 'stems'));
  lanes.forEach(refreshLane);
  requestDraw();
}
export function toggleMode() {
  setMode(engine.mode === 'mix' ? 'stems' : 'mix');
}
export function toggleMute(i, solo = false) {
  const name = S.stemNames[i];
  if (!name) return;
  const t = engine.tracks[trackIndex(name)];
  setStem(name, solo ? { solo: !t.solo } : { muted: !t.muted });
}
export function zoom(dir) {
  if (tabView && tabView.visible) return tabView.zoom(dir);
  if (dir === 0) fit();
  else zoomBy(dir > 0 ? 1 / 1.6 : 1.6);
}
export function clearLoop() {
  if (S.loop) setLoop(null);
}
export function current() {
  return S.song;
}
export { engine };
export function duration() {
  return S.duration;
}
export function seekTo(t) {
  seek(t);
}
export function loop() {
  return S.loop;
}
export function mixPeaks() {
  const m = lanes.get('mix');
  return (m && m.wave.peaks) || S.mixPeaks || null;
}
/** The part you're playing (from the tab view), for labels. */
export function partLabel() {
  const t = tabView && tabView.tab;
  if (!t) return '';
  return { lead: 'Lead', rhythm: 'Rhythm', bass: 'Bass', combo: 'Lead' }[t.type] || '';
}
export function setSink(id) {
  rig.setSink(id);
  return engine.setSink(id);
}

// -------------------------------------------------------------- tab view --
let tabView = null;
let stageView = (() => {
  try {
    return localStorage.getItem('stagehand.stageView') === 'wave' ? 'wave' : 'tab';
  } catch (_) {
    return 'tab';
  }
})();

export function setStageView(v) {
  stageView = v === 'tab' ? 'tab' : 'wave';
  try {
    localStorage.setItem('stagehand.stageView', stageView);
  } catch (_) {}
  waveViewBtn.setAttribute('aria-pressed', String(stageView === 'wave'));
  tabViewBtn.setAttribute('aria-pressed', String(stageView === 'tab'));
  hwBtn.setAttribute('aria-pressed', 'false');
  body.hidden = stageView === 'tab';
  if (stageView === 'tab') tabView.show();
  else {
    tabView.hide();
    layout();
  }
  requestDraw();
}

/** T: the Tab view of the open song from anywhere, and on that page, Tab and Waveform in turn. */
export function toggleTab() {
  if (!S.song) return;
  if (state.page !== 'now') return openView('tab');
  setStageView(stageView === 'tab' ? 'wave' : 'tab');
}
/** 4.74: Tab or Waveform, because you asked for it. They show on no other occasion. */
export function openView(v) {
  setStageView(v);
  setPage('now');
}
/** 4.74: back to the open song (the bar at the bottom, H): always the highway. */
export function openSong() {
  if (!S.song) return;
  const open = openHighway();
  setPage('now');
  return open;
}

waveViewBtn.onclick = () => setStageView('wave');
tabViewBtn.onclick = () => setStageView('tab');

on('page', () => requestDraw()); // back on this page: draw it again
on('stems-update', (u) => {
  if (!S.song || u.songId !== S.song.id) return;
  S.status = u;
  // 4.0.9: the highway's panel reads waitStatus: keep it current (it stayed at its
  // first 0% while the split went on)
  if (S.waitPlay) S.waitStatus = u;
  if (S.waitPlay) {
    if (u.state === 'running' || u.state === 'queued') S.splitting = true;
    if (u.state === 'running' || u.state === 'queued' || u.state === 'ready') renderWaiting(u);
    else {
      // split failed or was cancelled: play the full mix
      stopWaiting();
      start();
    }
  }
  // (load() may already be loading them: don't load twice)
  if (u.state === 'ready' && !S.stems.length && !S.loadingStems && S.phase === 'ready') loadStems(S.token);
  else renderStemsCall();
  emit('stage-phase');
});
// 4.12: a song waiting in line says how far the split before it has got
on('stems-progress', (u) => {
  if (!S.song || !u || u.songId === S.song.id || !S.status || S.status.state !== 'queued') return;
  if (S.waitPlay) renderWaiting(S.waitStatus || S.status);
  else renderStemsCall();
});
// 4.4: the time left counts down between updates
on('stems-tick', () => {
  if (S.waitPlay && S.song) renderWaiting(S.waitStatus || S.status);
});
on('library', () => {
  if (!S.song) return;
  const fresh = state.songs.get(S.song.id);
  if (fresh && fresh !== S.song) {
    S.song = { ...fresh, sections: fresh.sections };
    setHead(S.song);
    timecode.lastChild.textContent = ` / ${fmtTime(S.duration || fresh.length)}`;
  }
});
function rebuildKeepingMix() {
  const mix = lanes.get('mix');
  const peaks = mix && mix.wave.peaks;
  buildBody();
  if (peaks) {
    lanes.get('mix').wave.setPeaks(peaks, S.duration);
    lanes.get('mix').wave.revealAt = 0;
    refreshLane(lanes.get('mix'));
  }
  renderStemsCall();
}

let lastModel = null;
on('settings', () => {
  const model = state.settings && state.settings.stems.model;
  if (S.song && !S.stems.length && lastModel && model !== lastModel) rebuildKeepingMix();
  lastModel = model;
});
on('engine', () => {
  if (S.song && !S.stems.length) renderStemsCall();
});

mixModeBtn.setAttribute('aria-pressed', 'true');
stemModeBtn.setAttribute('aria-pressed', 'false');
setHead(null);
buildBody();

tabView = createTabView(tabHost, {
  engine,
  stems: () => S.stems,
  stemStatus: () => S.status,
  setStem: (name, patch) => setStem(name, patch),
  setMode: (m) => setMode(m),
  seek: (t) => seek(t),
  setLoop: (loop) => setLoop(loop),
  getLoop: () => S.loop,
  repeat,
  toggle: () => toggle(),
  toggleSectionLoop: () => toggleSectionLoop(),
  openHighway: () => openHighway(),
  requestStems: () => S.song && actions.requestStems([S.song.id]).then(() => api.stems.prioritize(S.song.id).catch(() => {})),
  trackIndex: (name) => trackIndex(name),
  gel: (name) => (GEL[name] || GEL.other)[1],
  label: (name) => STEM_LABEL[name] || name,
  showView: (v) => setStageView(v),
});
setStageView(stageView);

// The timing check plays its own short song through this same player (the same
// sound path and delay as any song); afterwards the song you had comes back where you were.
function borrowPlayer() {
  const snap = { song: S.song, at: engine.position, loop: S.loop };
  S.token++; // a song still opening stops here
  stopWaiting();
  S.borrowed = true;
  engine.setLoop(null);
  engine.unloadAll();
  return snap;
}
function giveBack(snap) {
  if (!S.borrowed) return null;
  S.borrowed = false;
  engine.unloadAll();
  if (!snap || !snap.song || S.song !== snap.song) return null;
  return load(snap.song, { autoplay: false, at: snap.at, loop: snap.loop, quiet: true });
}

// ------------------------------------------------------------- highway --
let highway = null;
export function openHighway() {
  makeHighway();
  return highway.open(S.song);
}
/** Your own part on the highway (Play my part), from `at` seconds. */
export async function openPart(partId, at = null) {
  makeHighway();
  if (at !== null) seek(Math.max(0, at));
  return highway.openPart(S.song, partId);
}
/** The edit screen's highway preview (highway.js preview mode): the real highway in a box, on the editor's clock. */
export function previewHighway(song, tab, clock) {
  makeHighway();
  highway.preview(song, tab, clock);
}
export const previewTab = (tab) => highway && highway.previewTab(tab);
export const previewResize = () => highway && highway.previewResize();
export const endPreview = () => highway && highway.endPreview();
/** 4.37: a lesson ({ lesson, level, demo }, lessons.js) on the highway. */
export function openLesson(spec) {
  makeHighway();
  return highway.lesson(spec);
}
/** The timing check from anywhere (the guide): on the highway, back where you were after. */
export function openTimingCheck() {
  makeHighway();
  return highway.timingCheck(S.song);
}
function makeHighway() {
  if (!highway)
    highway = createHighway({
      engine,
      songLevel,
      setSongLevel,
      setYou,
      stems: () => S.stems,
      setMode: (m) => setMode(m),
      seek: (t) => seek(t),
      setLoop: (loop) => setLoop(loop),
      getLoop: () => S.loop,
      repeat,
      toggle: () => toggle(),
      setStem: (name, patch) => setStem(name, patch),
      trackIndex: (name) => trackIndex(name),
      gel: (name) => (GEL[name] || GEL.other)[1],
      label: (name) => STEM_LABEL[name] || name,
      stemStatus: () => S.status,
      loadInfo: () => loadInfo(),
      stemsStep: (st) => stemsStep(st),
      retry: () => retry(),
      backToPrevious: () => backToPrevious(),
      findGameThenRetry: () => findGameThenRetry(),
      playNow: () => playNow(),
      setGate: (g) => (gate = g),
      needStems: (o) => needStems(o),
      requestStems: () => S.song && actions.requestStems([S.song.id]).then(() => api.stems.prioritize(S.song.id).catch(() => {})),
      borrowPlayer: () => borrowPlayer(),
      giveBack: (snap) => giveBack(snap),
      // back to where you came from: Songs (the list, search and place), or the Piano, Drums or Coach page you started it on
      goBack: () => leaveSong(),
      showView: (v) => openView(v),
      onHighwayClosed: () => {
        if (tabView && tabView.visible) tabView.stemsChanged();
        else engine.setPlayAlong(null);
        requestDraw();
        if (tabView && tabView.visible && tabView.redraw) tabView.redraw();
      },
    });
}
export function highwayOpen() {
  return !!(highway && highway.isOpen);
}
hwBtn.onclick = () => openHighway();

// ------------------------------------------- for the Now playing panel --
export const hosts = { panel, partChips, guitarPill, scoreLine, recBtn, speedSeg, modeSeg, vol, volIcon };
export function stems() {
  return S.stems;
}
export function stemNames() {
  return S.stems.length ? S.stems : modelStems();
}
export function stemStatus() {
  return S.status;
}
export function stemVolume(name) {
  const t = engine.tracks[trackIndex(name)];
  const p = stemPref(name);
  return { volume: t && t.loaded ? t.volume : p.volume, muted: t && t.loaded ? !!t.muted : p.muted, solo: !!(t && t.solo) };
}
export { setStem, trackIndex, setLoop as setLoopRange, STEM_LABEL, GEL };
export function requestStemsNow() {
  return S.song && actions.requestStems([S.song.id]).then(() => api.stems.prioritize(S.song.id).catch(() => {}));
}
export function tabViewApi() {
  return tabView;
}
if (typeof window !== 'undefined') window.__stagePlaying = () => engine.playing; // for tests
