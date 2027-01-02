import { VenueRotation } from './venue-rotation.mjs';
import { did, venueLock } from './rewards.js';
import { APPROACH_UNITS, approachDepth, chordSpan, isChordRepeat } from './highway-layout.js';
/**
 * Note highway: the part coming toward you down a 3D fretboard, Rocksmith
 * style. Low E on top. The camera glides between hand positions, the clock
 * follows speaker time without additional smoothing, notes arrive early and slowly enough to read,
 * and every gem carries a big fret number.
 */
import { visualTime, sustainIndex, firstSustain, noteEnd, matchTiming, attackAgo } from './highway-timing.js';
import { api } from './api.js';
import { createLyricStage, lyricLines, lyricsTimingRow, watchLyricClicks } from './lyricstage.js';
import { openLyricLook, lyricsOpenRow } from './lyriclook.js';
import { h, icon, esc, showMenu, toast, instrumentTag, stemsLeft } from './ui.js';
import { rig, TONES } from './rig.js';
import { songToneChoice, saveToneChoice } from './tab.js';
import { tonelib, useTone, nowPlayingTone, activeSlot, slotKey, SLOT_GELS } from './tonelib.js';
import { linkChains, markRakes, noteTech, heldBend, bendStart, bendLabel, vibOf, vibPulse, vibratoAt, tremoloRate } from './performance-math.js';
import { TechniqueEar, FLASH, SKILLS, summarize, lessonMark, remember } from './technique.js';
import { createScope, miniGraph } from './lessonscope.js';
import { freshLesson, freshDone, canMake } from './lessonmaker.js';
import { createFluidDriver } from './reactive-bg.js';
import { createFeatures } from './music-features.js';
import { createVisuals } from './visuals.js';
import { createPerformanceTools } from './performance-tools.js';
import { VENUES, VENUE_ALIAS, createFire } from './venues.js';
import './captures.js';
import './realamps.js';
import { Analyzer, OnsetTracker, Judge, targetsFromTab, tuneShift, instrumentShift } from './detect.js';
import { createRenderer3D, col, mix, mixHex, rodShades } from './highway3d.js';
import { createStringLife, createSteel, gauge, isWound, neckShown } from './strings3d.js';
import { loadLooks, onLooks, resolveLook, budgetDrop } from './hwlooks.js';
import { createEvenPace, nextEase } from './evenpace.js';
import { createStyle } from './hwstyle.js';
import { createHD } from './hdstyle.js';
import { drawerLooks } from './hwlooks-pane.js';
import { createFluid } from './fluidbg.js';
import { tuningName, tuningPlan, myTuning, myCents, refLabel } from './tuning.js';
import { tuningGuide, checkTuning } from './tuning-check.js';
import { vrChip } from './vrbutton.js';
import { goToButton, openJump } from './jumpbox.js';
import { dropSection, dropInUse } from './dropui.js';
import { capoOf } from './songbadges.js';
import { COPPER, markCapo, fretText, capoChord } from './capo.js';
import { createCapoCard, shapeRun } from './capocard.js';
import { createWatchSign, watchMenu } from './watchsign.js';
import { createTuner } from './tuner.js';
import { breakdown, cheer } from './scorecard.js';
import { cameo } from './cameo.js';
import { stemCard, loadUnmixer, unmixerReady } from './stemcard.js';
import { StruggleWatch, nearestPick } from './struggle.js';
import { createHitFx, HIT_LEVELS, HIT_ROWS, hitFeel, wayOf, streakStep, hearHold } from './hitfx.js';
import { createGhostMenu } from './ghostmenu.js';
import { createClickTrack } from './clicktrack.js';
import { MIN_SPEED, MAX_SPEED } from './speed.js';
import { KEYS_LEVELS } from './piano-arrange.js';
import { LEVELS as DRUM_LEVELS } from './drumlevels.js';
import { createMixer } from './mixer.js';
import { pianoSound } from './pianosound.js';
import { state, on, splitFirst } from './store.js';
import { createClassicHighway } from './highway-classic.js';
import { trainingChart, trainingTimes, trainingAudio, TRAINING_SONG } from './training-song.js';
import { lessonChart, lessonAudio, LEVELS, saveResult, stars, PASS, UNITS, lessonById, skillOf } from './lessons.js';
import { createRepeat } from './repeat.js';
import { openNeckView, neckOpen } from './neckview.js';
import { paintSpeedChip, openSpeedPopover, createRepeatBar } from './speedpop.js';
import { openToneMenu } from './tonemenu.js';
import { createSing, singerTrack, readerPace } from './singlane.js';
import { createKeys } from './keys.js';
import { createDrums, drumSound } from './drumplay.js';
import { ZF as DRUM_ZF } from './drumroad.js';
import { want, setPick, playingAs, pickOf, instrumentOf, canPlay, isRiff, INSTRUMENTS } from './pick.js';
import { marksBody } from './showing.js';
import { loadPianoParts } from './piano-solo.js';

const STRING = ['#ff4b55', '#ffcf3a', '#3da5ff', '#ff9a3c', '#45d07c', '#b67dff'];
const STRING_DARK = ['#7a1d27', '#7a5e12', '#164e80', '#7a4515', '#1c6a3c', '#55307f'];
const FONT = "'Archivo', 'Segoe UI', sans-serif";

function load() {
  const base = { ahead: 4, flow: 1, lowTop: true, detect: true, venue: 'warehouse', fx: true, v: 36 };
  try {
    const saved = JSON.parse(localStorage.getItem('stagehand.highway') || '{}') || {};
    // 3.6: the 3D highway runs at the game's pace (measured off your videos), so older speed choices start fresh
    if (saved.v !== 36) {
      delete saved.ahead;
      delete saved.flow;
      delete saved.offsetMs;
    }
    // 4.23: play-along is scored and ends with its score card by default. The old "Score my playing" and
    // "Score card at the end" switches are gone; scoring comes back on once (practising without a
    // score is now its own, plainly named choice)
    if (!saved.scored423) {
      saved.detect = true;
      delete saved.scoreCard;
      saved.scored423 = 1;
    }
    // 4.2: always 4 seconds ahead (the user: "it should always look 4 seconds ahead")
    // 4.74: Watch is for the song you turn it on for. It was kept with the settings, and opening the real guitar turned
    // it on too: songs played on for days with nothing scored and no word about it
    delete saved.watch;
    return { ...base, ...saved, flow: 1, ahead: 4, v: 36 };
  } catch (_) {
    return base;
  }
}
const prefs = load();
/** Scoring is on: the switch (Practice without a score) and Watch (every note lights, nothing scored). */
const scoreOn = () => prefs.detect && !prefs.watch;
let artStorage;
try { artStorage = localStorage; } catch (_) {}
const venueRotation = new VenueRotation({ storage: artStorage });
const appearance = () => { try { return JSON.parse(localStorage.getItem('stagehand.appearance.v1') || '{}') || {}; } catch (_) { return {}; } };
const save = () => {
  try {
    localStorage.setItem('stagehand.highway', JSON.stringify({ ...prefs, watch: undefined }));
  } catch (_) {}
};

function lower(arr, t, key = 't') {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (arr[m][key] < t) lo = m + 1;
    else hi = m;
  }
  return lo;
}

function rr(ctx, x, y, w, hgt, r) {
  r = Math.min(r, w / 2, hgt / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + hgt, r);
  ctx.arcTo(x + w, y + hgt, x, y + hgt, r);
  ctx.arcTo(x, y + hgt, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function pretty(name) {
  const n = String(name || '').toLowerCase();
  const map = { noguitar: 'No guitar', prechorus: 'Pre-chorus', postchorus: 'Post-chorus', fadein: 'Fade in', fadeout: 'Fade out', buildup: 'Build-up' };
  return map[n] || (n ? n[0].toUpperCase() + n.slice(1) : '');
}

function webglWorks() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch (_) {
    return false;
  }
}

export function createHighway(stage) {
  // no WebGL (very old or broken graphics drivers): the 2D highway instead
  if (prefs.renderer === '2d' || !webglWorks()) return createClassicHighway(stage);
  const H = {
    open: false,
    song: null,
    parts: [],
    tab: null,
    targets: [],
    judge: null,
    raf: 0,
    clock: 0,
    last: 0,
    cam: { x: 10, d: 30, px: 40, ready: false },
    bursts: [],
    hits: [],
    lands: [],
    misses: [],
    shownHit: new Set(), // 4.61: notes whose hit already shows, heard right but not scored yet
    paused: true,
  };

  // ---------------------------------------------------------------- DOM --
  const root = h('div.highway', { hidden: true, role: 'dialog', 'aria-label': 'Note highway' });
  // the 3D scene on the graphics card, and a 2D layer on top for crisp text
  const glCanvas = h('canvas.hw-canvas.hw-gl');
  const canvas = h('canvas.hw-canvas');
  const top = h('div.hw-top');
  const back = h('button.hw-back', { type: 'button', title: 'Back (Esc)', html: `${icon('chevronLeft')}<span>Back</span>` });
  // every page of Stagehand is one click away from the highway (the song keeps playing): jumpbox.js
  const goBtn = goToButton('hw-go');
  const titleBox = h('div.hw-title');
  // what you play: one button with every part, the piano and only the words; Vocals on or off beside it. Each has its
  // options (level and the rest) at its end while it's on
  const instBtn = h('button.hw-chip.hw-inst', { type: 'button', 'aria-haspopup': 'menu', title: 'What you play. The song carries on' });
  const instBox = h('div.hw-split.hw-parts', null, instBtn);
  const voiceBtn = h('button.hw-chip.hw-voice', { type: 'button' });
  const voiceBox = h('div.hw-split.hw-voices', null, voiceBtn);
  const playAlong = h('button.hw-chip', { type: 'button' });
  // Watch: sit back with the song; every note lights up as if played, nothing is scored
  // your own part or riff on screen: fix its chart (charteditor.js), and the highway picks up the changes
  const editBtn = h('button.hw-chip', { type: 'button', title: 'Check and fix this chart', html: `${icon('edit')}<span>Edit chart</span>`, hidden: true });
  // 4.74: one button: it shows the ways to watch, a picture each (the highway, a real guitar). While you watch, it stops it
  const watchBtn = h('button.hw-chip.hw-watch', { type: 'button', 'aria-haspopup': 'menu' });
  const watchBox = h('div.hw-split', null, watchBtn);
  // Stagehand 3: the whole song plays; take your part out in the Mix panel instead.
  playAlong.style.display = 'none';
  // your guitar: one pill, a mute button and the tone (with REAL when a real amp plays)
  const guitarBtn = h('button.hw-rig-mute', { type: 'button' });
  const toneBtn = h('button.hw-chip.hw-rig-tone', { type: 'button', title: 'Tone for your guitar' });
  const rigBox = h('div.hw-rig', null, guitarBtn, toneBtn);
  // the gear at the top right opens the quick menu (ghostmenu.js, quickmenu.js), as does a mouse heading for the right
  // edge; it goes away again by itself unless you pin it
  const mixBtn = h('button.hw-chip.hw-set-btn', { type: 'button', title: 'Quick menu: sound, practice, what you play, how it looks', 'aria-expanded': 'false', html: `${icon('gear')}<span>Settings</span>` });
  let mixOpen = false; // the quick menu is pinned open
  // 4.29: every change to the mix or the guitar (each stem as it loads, a song tone) rebuilt the top
  // bar, the section strip and the whole open Settings panel (a blink). Now each piece is only redone
  // when what it shows changed.
  const shown = new Map();
  const changed = (k, v) => (shown.get(k) === v ? false : (shown.set(k, v), true));
  function setHtml(el, k, html) {
    if (changed(k, html)) el.innerHTML = html;
  }
  const score = h('div.hw-score');
  // the score sits up top (as in the game), leaving the fret numbers under the neck clear
  // switch straight to the Tab or Waveform view of the same song (Back goes to your songs)
  const views = h('div.hw-views', { role: 'group', 'aria-label': 'What you see' });
  const viewBtn = (v, label, ic, title) => {
    const b = h('button', { type: 'button', title, html: `${icon(ic)}<span>${label}</span>`, 'aria-pressed': String(v === 'hw') });
    b.dataset.v = v;
    if (v !== 'hw') b.onclick = () => switchView(v);
    return b;
  };
  views.append(viewBtn('tab', 'Tab', 'tuning', 'Tab view (T)'), viewBtn('hw', 'Highway', 'play', 'Note highway'), viewBtn('wave', 'Waveform', 'split', 'Waveforms and stem lanes'));
  // 4.74: the capo: its card before the song starts, its chip in the bar, its chord boxes (capocard.js)
  const capo = createCapoCard({
    stage,
    prefs,
    setPref: (k, v) => setPref(k, v),
    want: () => capoWant(),
    here: () => (H.tab && H.tab.capo > 0 && !aside() && !H.training && !H.preview ? H.tab.capo : 0),
    recount: () => {
      if (!H.tab) return;
      markCapo(H.tab, prefs.capoCount);
      H.warmed = H.capoOf = null;
    },
  });
  H.capo = capo; // tests
  const watchSign = createWatchSign({ root, play: () => setWatch(false), real: () => openNeck() });
  const sections = h('div.hw-sections');
  const bottom = h('div.hw-bottom', { hidden: true }); // 3.9: everything lives in the top bar now
  const playBtn = h('button.hw-play', { type: 'button', title: 'Play / pause (Space)' });
  const time = h('div.hw-time');
  // practice speed: one chip that opens the speed panel (keeps the top bar short)
  const speedChip = h('button.hw-chip.hw-speed-chip', { type: 'button', 'aria-haspopup': 'dialog' });
  // repeating one section or several, at its own speed (shared with the other views)
  const rep = stage.repeat || createRepeat({ engine: stage.engine, setLoop: (l) => stage.setLoop(l), getLoop: () => (stage.getLoop ? stage.getLoop() : null) });
  speedChip.onclick = () => openSpeedPopover(speedChip, { engine: stage.engine, repeat: rep });
  const transport = h('div.hw-transport', null, playBtn, time, speedChip);
  top.append(back, goBtn, titleBox, capo.chip, transport, h('span.grow'), score, h('span.grow'), views, instBox, voiceBox, editBtn, watchBox, vrChip(), playAlong, rigBox);
  const msg = h('div.hw-msg', { hidden: true });
  // what the song is doing when it isn't playing yet: loading, waiting for stems, or failed (with a way out)
  const statusBox = h('div.hw-status', { hidden: true, role: 'status' });
  const fpsBox = h('div.hw-fps', { hidden: true });
  // the lyrics: under the title, or between the sheet music and the falling notes on the piano (lyricstage.js)
  const lyricStage = createLyricStage();
  const lyricsBox = lyricStage.el;
  // the repeat bar hangs under the section strip
  const repBar = createRepeatBar(rep, stage.engine, { cls: 'hw-rep-bar' });
  root.append(glCanvas, canvas, top, sections, repBar, bottom, capo.shapes, msg, statusBox, capo.el, watchSign.el, fpsBox, lyricsBox);
  // a click on the words: the song waits while you change their look (lyriclook.js)
  watchLyricClicks(root, lyricsBox, [glCanvas, canvas, root], () => {
    const was = stage.engine.playing;
    if (was) stage.toggle();
    openLyricLook({ onClose: () => was && H.open && !stage.engine.playing && stage.toggle() });
  });
  document.body.append(root);
  marksBody(root);
  // 4.12: sing along, an add-on. Off until its chip is pressed; its lane sits where the lyrics are.
  // Karaoke (the same chip): the neck and notes step aside and the guitar isn't scored while it shows.
  const sing = createSing({
    root,
    stage,
    onVocals: (on) => choose({ v: on }),
    onChange: () => paintModes(),
    onLeave: () => choose({ i: guitarPart() }),
    onKaraoke: (on) => {
      root.classList.toggle('hw-karaoke', on);
      asideChanged();
    },
  });
  voiceBox.append(sing.chip);
  H.sing = sing; // tests
  // 4.15: Piano, an add-on. Off until its chip is pressed: then the neck steps aside for sheet music and
  // falling notes written from the song, played on a keyboard plugged in by USB.
  const keys = createKeys({
    root,
    stage,
    parts: pianoParts,
    singerTrack: (song, opts) => singerTrack(song, stage.engine, opts),
    readerPace,
    watching: () => !!prefs.watch, // 4.51: Watch plays the piano part for you
    watch: () => setWatch(true),
    more: () => setMixOpen(true, 'piano'),
    onShow: (on) => {
      root.classList.toggle('hw-keys-on', on);
      asideChanged();
      renderStatus();
    },
  });
  instBox.append(keys.chip);
  H.keys = keys; // tests
  // 4.65: drums, on a road of their own in the same room (drumplay.js; made once the graphics are, further down)
  var drums = null; // var: asked about before it's made
  const drumming = () => !!(drums && drums.active && !H.training && !H.preview);
  /** The guitar steps aside (karaoke, piano or drums): no neck, no guitar score. */
  const aside = () => sing.karaoke || keys.active || drumming();
  /**
   * 4.18: one way to change what you're playing, from anywhere on the highway:
   * 'guitar' (the part showing, or the part given), 'karaoke' (only the words), 'piano', 'drums'. vocals: your voice with it, on
   * or off (left out: as it was). 'sing' is the guitar with your voice.
   * Whatever was on steps aside by itself; the song keeps playing.
   */
  async function playAs(mode, partId = null, vocals) {
    if (!H.song || H.training || trainSnap) return;
    const part = mode === 'guitar' || mode === 'sing' ? (H.parts || []).find((p) => p.id === partId) || H.tab : null;
    playingAs({ i: mode === 'piano' || mode === 'drums' ? mode : mode === 'karaoke' ? 'voice' : typeOf(part), v: mode === 'sing' ? true : vocals ?? want().v });
    switching = true; // one mode steps aside before the next steps in: look once, at the end
    try {
      await switchTo(mode, partId);
    } finally {
      switching = false;
    }
    asideChanged();
  }
  var switching = false; // var: asked about before this line runs
  async function switchTo(mode, partId) {
    if (mode !== 'drums') drums.turn(false);
    if (mode === 'piano' || mode === 'drums') {
      sing.setKaraoke(false);
      sing.turn(want().v);
      keys.turn(mode === 'piano');
      drums.turn(mode === 'drums');
    } else if (mode === 'karaoke') {
      keys.turn(false);
      if (!sing.setKaraoke(true)) toast({ title: 'No words to sing', message: 'This song has no lyrics in it.', kind: 'info' });
    } else {
      keys.turn(false);
      sing.setKaraoke(false);
      sing.turn(want().v);
      if (partId && !(H.tab && H.tab.id === partId)) {
        await loadSong(H.song, partId);
        H.cam.ready = false;
      }
    }
    paintModes();
  }
  H.playAs = playAs; // tests
  const typeOf = (p) => (p && ['rhythm', 'bass'].includes(p.type) ? p.type : 'lead');
  const guitarPart = () => (['lead', 'rhythm', 'bass'].includes(prefs.part) ? prefs.part : 'lead');
  /** You picked something here: it's your choice everywhere from now on. partId: one part of several of its kind. */
  function choose(p, partId = null) {
    setPick(p);
    if (!('i' in p)) {
      playingAs({ ...want(), v: p.v });
      if (!sing.karaoke) sing.turn(p.v);
      return paintModes();
    }
    if (p.i === 'piano' || p.i === 'drums') return playAs(p.i, null, p.v);
    if (p.i === 'voice') return playAs('karaoke', null, p.v);
    const part = (H.parts || []).find((x) => x.id === partId) || (H.parts || []).find((x) => !x.bonus && (x.type === p.i || (p.i === 'lead' && x.type === 'combo')));
    return playAs('guitar', part ? part.id : null, p.v);
  }
  H.choose = choose; // the headset's part buttons, and tests
  /** What the two buttons say: what's really showing. */
  function paintModes() {
    const t = H.tab;
    const only = sing.karaoke;
    const i = only ? 'voice' : keys.active ? 'piano' : drumming() ? 'drums' : typeOf(t);
    const [, name, , ic] = instrumentOf(i);
    const own = !aside() && t && (t.mine || t.bonus || (H.parts || []).filter((p) => typeOf(p) === i).length > 1);
    setHtml(instBtn, 'inst', `${icon(ic)}<span>${esc(own ? t.name : name)}</span>${icon('chevron')}`);
    instBtn.setAttribute('aria-label', `Playing: ${name}. Pick another`);
    const words = !!(t && t.lyrics && t.lyrics.length);
    const on = only || (sing.active && words);
    voiceBox.hidden = only; // (it is the vocals)
    voiceBtn.disabled = !words;
    voiceBtn.setAttribute('aria-pressed', String(on));
    setHtml(voiceBtn, 'voice', `${icon('mic')}<span>${words ? `Vocals ${on ? 'on' : 'off'}` : 'No words'}</span>`);
    voiceBtn.title = !words ? 'This song has no words in it' : on ? 'You sing too. Click to only play' : 'Click to sing too, into a microphone, while you play';
    mixer.paint();
    (only ? instBox : voiceBox).append(sing.chip); // its options sit with whichever button it belongs to
  }
  voiceBtn.onclick = () => choose({ v: !sing.active });
  instBtn.onclick = () => {
    const r = instBtn.getBoundingClientRect();
    const s = state.songs.get(H.song && H.song.id) || H.song;
    if (!s) return;
    const at = sing.karaoke ? 'voice' : keys.active ? 'piano' : drumming() ? 'drums' : H.tab && H.tab.id;
    const strings = (H.parts || []).map((p) => {
      const [, name, , ic] = instrumentOf(typeOf(p));
      const usual = !p.mine && !p.bonus && H.parts.filter((x) => typeOf(x) === typeOf(p)).length === 1;
      return { label: usual ? name : p.name, icon: p.mine ? 'record' : ic, hint: at === p.id ? '✓' : '', title: p.mine ? 'Charted from your own take' : '', onClick: () => choose({ i: typeOf(p) }, p.id) };
    });
    const kinds = (H.parts || []).map(typeOf);
    // (one kind of guitar part is enough: a song with only a lead part isn't missing its rhythm)
    const gone = kinds.includes('bass') ? [] : [{ label: 'Bass (not in this file)', icon: 'guitar', disabled: true }];
    const rest = INSTRUMENTS.filter(([k]) => k === 'piano' || k === 'drums' || k === 'voice').map(([k, name, , ic]) => {
      const ok = canPlay(s, k);
      return { label: ok ? name : `${name} (not in this file)`, icon: ic, hint: at === k ? '✓' : '', disabled: !ok, onClick: () => choose({ i: k }) };
    });
    showMenu(r.left, r.bottom + 6, [{ heading: true, label: 'Play on' }, ...strings, ...gone, ...rest]);
  };
  let wasAside = false;
  /** Karaoke or Piano came on or went away. */
  function asideChanged() {
    if (switching) return;
    const now = aside();
    paintModes();
    syncDropPop();
    if (wasAside && !now && H.open) {
      // back to the guitar: its score starts again from here, and now is the time to say it needs tuning
      if (H.judge) {
        H.judge.rewind(stage.engine.position);
        H.judge.next = lower(H.judge.targets, stage.engine.position - H.judge.early);
        H.judge.events = []; H.judge.frames = []; H.judge.onsets = [];
      }
      if (H.tab && H.song && !H.song.piece && !H.training) checkTuning({ ...H.tab, type: instrument() === 'bass' ? 'bass' : H.tab.type }, H.song, { engine: stage.engine });
    }
    wasAside = now;
  }
  /** The song's parts for the piano part: lead, rhythm and bass (whichever it has), its words and beats. */
  async function pianoParts(song) {
    const list = H.song && H.song.id === song.id && H.parts ? H.parts : await api.tab.list(song.id);
    return loadPianoParts(list, id => api.tab.load(song.id, id));
  }
  root.__hw = H; // for tests
  root.__openSync = () => openSync(); // for tests
  H.openSync = () => openSync();
  // practice.js logs your sessions (Progress) from the highway's own score while it's open
  window.__shHighway = { sing, vocals: (v) => choose({ v }), open: () => H.open, judge: () => (scoreOn() && rig.on && !aside() ? H.judge : null), songId: () => H.song && H.song.id, part: () => (H.tab ? (H.tab.type === 'combo' ? 'lead' : H.tab.type) : null), tab: () => H.tab, targets: () => H.targets, leave: () => leave(),
    // the part of the song you keep stopping at, round and round and slower (clues.js)
    again: (t) => {
      const secs = (H.tab && H.tab.sections) || [];
      const i = secs.findIndex((x) => t >= x.start - 0.5 && t < x.end);
      if (i >= 0 && secs[i].end - secs[i].start < 45) repeatSections(i, i);
      else rep.start({ start: Math.max(0, t - 3), end: t + 9, label: 'That bit' });
      stage.engine.setSpeed(0.75);
      jumpTo(rep.loop ? rep.loop.start : t);
      if (!stage.engine.playing) stage.toggle();
    },
    // for "Go to" (jumpbox.js): close without picking a page, and what can be done here
    close: () => close(), pickAs: (i) => choose({ i }), tuner: () => H.toggleTuner(), openSpeed: () => speedChip.click(), actions: () => jumpActions(),
    // 4.16: for the Quest companion's highway (the same venue, string order, and whether the neck stepped aside)
    venue: () => H.decorVenue || VENUE_ALIAS[prefs.venue] || prefs.venue || 'warehouse', lowTop: () => prefs.lowTop !== false, aside: () => !!aside(), piano: () => (keys.active ? keys.part() : null), keys, drums: () => (drumming() ? drums.part() : null), drumkit: () => drums,
    // 4.61: for the headset: the words' lines, and the notes just heard right (before they are scored)
    playPart: (id) => { const p = (H.parts || []).find((x) => x.id === id); return !!p && (choose({ i: typeOf(p) }, id), true); }, // the headset picked a part
    lyrics: () => (prefs.lyrics !== false || sing.active || sing.karaoke ? H.lyricLines || [] : []), heard: () => H.hits || [] };
  const extras = createPerformanceTools({root,top,stage,H,rig});
  // the song and what you play, how loud and on which speakers (mixer.js); on the piano it takes the guitar's place in the bar
  const mixer = createMixer(root, { who: () => (sing.karaoke ? null : keys.active ? 'piano' : drumming() ? 'drums' : instrument() === 'bass' ? 'bass' : 'guitar') });
  H.mixer = mixer; // tests
  top.append(mixBtn); // the last thing in the top bar
  /** What "Go to" can do on the highway right now: the same things its own buttons do. */
  function jumpActions() {
    const list = [];
    const add = (label, icon, words, run, where = 'Highway', key = '') => list.push({ label, icon, words, run, where, key });
    add('Quick menu: sound, practice, look', 'sliders', ['sound and settings', 'volume', 'mix', 'timing', 'drop tuning', 'venue', 'how the highway looks'], () => setMixOpen(true), 'This song');
    add('Mixer: volumes and speakers', 'volume', ['volume', 'speakers', 'headphones', 'louder', 'quieter', 'output'], () => mixer.setOpen(true), 'Sound');
    if (!voiceBox.hidden && !voiceBtn.hidden) add('Vocals on or off', 'mic', ['sing', 'microphone', 'mic', 'karaoke'], () => voiceBtn.click(), 'This song');
    if (!watchBox.hidden) {
      add(prefs.watch ? 'Stop watching and play' : 'Watch the song play', 'eye', ['watch', 'demo', 'show me'], () => setWatch(!prefs.watch), 'This song');
      if (!keys.active && !drumming()) add('Watch on real guitar', 'neck', ['watch', 'neck', 'fingers', 'fretboard'], openNeck, 'This song');
    }
    const lv = keys.active ? keys.chip : drumming() ? drums.chip : null;
    if (lv) add('Difficulty', 'sliders', ['level', 'easier', 'harder', 'easy', 'medium', 'hard', 'expert', 'simple', 'how much to play'], () => lv.click(), 'This song');
    if (H.tab && H.tab.mine) add('Edit chart', 'edit', ['fix notes', 'chart editor'], () => editBtn.click(), 'This song');
    if (H.song) {
      add(extras.recording() ? 'Stop and save the clip' : 'Record a video clip', 'record', ['record', 'video', 'clip', 'film'], () => extras.record());
      add('Score attack', 'star', ['points', 'score', 'leaderboard'], () => extras.attack());
      add(click.on ? 'Metronome off' : 'Metronome on', 'clock', ['metronome', 'click', 'tempo', 'count', 'beat'], () => click.turn(!click.on), 'This song');
    }
    return list;
  }
  const practiceCheckpoint = () => window.__shPractice && window.__shPractice.checkpoint();
  const ctx = canvas.getContext('2d');
  const R3 = createRenderer3D(glCanvas);
  H.r3 = R3; // tests

  // 4.30: the highway's look (theme) and graphics settings (hwlooks.js). A look changes colours and
  // light only; where anything is drawn never depends on it.
  let looks = loadLooks();
  let lookBudget = 3; // Auto: 3 = every effect; stepped down on a slow PC before the picture gets less sharp
  let LK = resolveLook(looks, { budget: lookBudget });
  let P = LK.pal; // the floor and stage colours in use
  let lookWant = true; // a new look waits for the start of the next frame (like a new sharpness)
  function refreshLook() {
    LK = resolveLook(looks, { budget: lookBudget });
    P = LK.pal;
    lookWant = true;
    canDrop = budgetDrop(looks, lookBudget) >= 0;
    H.look = LK; // tests
    if (perfRef) {
      // a fixed sharpness from the graphics settings, or back to Auto's own
      const ratio = Math.min(window.devicePixelRatio || 1, 2, 1.5);
      if (LK.res !== 'auto') perfRef.want = Math.min(LK.res, 2 / ratio), perfRef.ratio = ratio;
      else if (R3 && R3.scale !== 1 && perfRef.manual) perfRef.want = 1, perfRef.ratio = ratio;
      perfRef.manual = LK.res !== 'auto';
    }
  }
  let perfRef = null;
  let canDrop = false; // the look has effects Auto can still turn off
  onLooks((st) => {
    looks = st;
    lookBudget = 3;
    refreshLook();
  });
  H.lookBudget = () => lookBudget; // tests

  let lastInteraction = performance.now();
  const wakeControls = () => { lastInteraction = performance.now(); root.classList.remove('hw-quiet'); };
  // anywhere in the window counts (menus sit outside the highway): the top bar never fades under your mouse
  document.addEventListener('pointermove', () => H.open && wakeControls());
  document.addEventListener('pointerdown', () => H.open && wakeControls());
  root.addEventListener('focusin', wakeControls);
  window.addEventListener('menu-close', () => H.open && wakeControls());
  document.addEventListener('keydown', () => { if (H.open) wakeControls(); });

  back.onclick = () => (trainSnap || !syncBox.hidden ? closeSync() : leave());
  // Back (and Esc) from the highway go to your song list; Tab/Waveform stay on the song
  function leave() {
    close();
    stage.goBack && stage.goBack();
  }
  function switchView(v) {
    close();
    stage.showView && stage.showView(v);
  }
  playBtn.onclick = () => stage.toggle();
  editBtn.onclick = async () => {
    if (!H.tab || !H.tab.mine) return;
    if (stage.engine.playing) stage.toggle();
    const songId = /^riff:/.test(H.song.id) ? '__riffs__' : H.song.id;
    const { openEditor } = await import('./charteditor.js');
    const { song, tab } = H; // the edit screen borrows this highway for its preview: back to these after
    const done = await openEditor({ songId, partId: tab.partId });
    if (done && done.saved && H.open) await loadSong(song, tab.id).then(() => (H.cam.ready = false));
  };
  /** Watching is for the song you turn it on for, and only until you say so (or the next song). */
  function setWatch(on) {
    if (!!prefs.watch === !!on) return;
    prefs.watch = !!on;
    resetJudge();
    applyPlayAlong();
    renderControls();
    if (!on && H.open) toast({ title: 'You’re on', message: 'Every note counts again.', kind: 'info', timeout: 2200 });
  }
  let neck = null;
  /** Watch on real guitar: Watch goes on (nothing is scored) and the 3D neck opens over the highway. */
  function openNeck() {
    if (!H.tab || !H.song || neckOpen()) return;
    const was = !!prefs.watch; // (closing it puts Watch back as it was: it used to stay on, and nothing was scored after)
    setWatch(true);
    neck = openNeckView({
      engine: stage.engine,
      toggle: () => stage.toggle(),
      tab: H.tab,
      title: H.song.title,
      sub: `${H.song.artist || ''}${H.tab.name ? ` · ${H.tab.name}` : ''}`,
      onClose: () => { neck = null; H.drawnAt = 0; root.style.visibility = ''; if (!was) setWatch(false); },
    });
    if (neck) root.style.visibility = 'hidden'; // nothing under it is painted meanwhile
    else if (!was) setWatch(false);
  }
  watchBtn.onclick = () => {
    if (prefs.watch) return setWatch(false);
    if (drumming()) return setWatch(true);
    const bass = instrument() === 'bass';
    watchMenu(watchBtn, keys.active ? [
      { pic: 'keys.webp', label: 'Watch the notes play', sub: 'Every key lights up as it’s played', onClick: () => (setWatch(true), keys.watchGhost(false)) },
      { pic: 'ghost.webp', label: 'Watch the ghost play', sub: 'Its hands, on the Ghost Piano', onClick: () => keys.watchGhost(true) },
    ] : [
      { pic: 'highway.webp', label: 'On the highway', sub: 'Every note lights up as it’s played', onClick: () => setWatch(true) },
      { pic: bass ? 'bass.webp' : 'guitar.webp', label: bass ? 'On a real bass' : 'On a real guitar', sub: 'Where each finger goes, on the neck', onClick: openNeck },
    ]);
  };
  playAlong.onclick = () => {
    if (!stage.stems().length) return toast({ title: 'Split stems first', message: 'Play along takes your part out of the song, which needs the song’s stems.', kind: 'info' });
    prefs.playAlong = !(prefs.playAlong ?? true);
    save();
    applyPlayAlong();
    renderControls();
  };
  guitarBtn.onclick = async () => {
    // Stagehand 3: the guitar is always on; this mutes it.
    if (rig.on) rig.setMuted(!rig.muted);
    else {
      rig.setSink(stage.engine.sinkId);
      const ok = await rig.start();
      if (ok) applyTone();
      if (!ok && rig.error) toast({ title: 'Couldn’t start your guitar input', message: rig.error, kind: 'err' });
    }
    renderControls();
  };
  // ------------------------------------------------------- options --
  // A small panel instead of a long menu: what you change most, as buttons
  // you can see at a glance. Timing is set by a sync check, not by guessing.
  // 3.9: the options live in the Master Settings pullout, with the mix and the Drop
  function toggle(label, on, onFlip, sub) {
    const b = h('button.hw-opt-toggle', { type: 'button', role: 'switch', 'aria-checked': String(!!on) }, h('span.hw-switch'), h('span', null, h('b', { text: label }), sub ? h('small', { text: sub }) : null));
    // 4.33: flip just this switch; rebuilding the whole block made the side menu jump back to the top
    b.onclick = () => {
      on = !on;
      onFlip();
      b.setAttribute('aria-checked', String(!!on));
    };
    return b;
  }
  // 4.31: style, background and graphics quality (hwlooks-pane.js), then the switches in three groups;
  // the frame rate counter and everything else about the look live in Settings › Highway
  function group(label, ...items) {
    return h('div.hw-opt-group', null, h('span.hw-opt-label', { text: label }), h('div.hw-opt-toggles', null, ...items));
  }
  /** The quick menu's Look page: style, background and picture quality (hwlooks-pane.js), then what shows. */
  const looksBox = drawerLooks({
    venue: () => H.decorVenue || VENUE_ALIAS[prefs.venue] || prefs.venue || 'warehouse',
    pick: (id) => { setPref('venue', id); did('venue'); },
    bgOpen: () => prefs.venueOpen === true,
    onBgFold: (v) => setPref('venueOpen', v),
    more: () => { setMixOpen(false); import('./dialogs.js').then((m) => m.settings('display', 'highway')); },
  });
  const lookRows = () => [
    looksBox,
    group('Show',
      toggle('Lyrics', prefs.lyrics !== false, () => setPref('lyrics', prefs.lyrics === false)),
      toggle('Chord names', prefs.chordNames !== false, () => setPref('chordNames', prefs.chordNames === false))),
    lyricsOpenRow(() => setMixOpen(false)),
    lyricsTimingRow(H.lyricLines),
    hitFeelRow(),
    group('Effects',
      toggle('Fire on a streak', prefs.fx, () => setPref('fx', !prefs.fx)),
      toggle('String sway', prefs.stringSway !== false, () => setPref('stringSway', prefs.stringSway === false)),
      toggle('Offer help when notes aren’t counting', !prefs.struggleOff, () => setPref('struggleOff', !prefs.struggleOff))),
  ];
  /** 4.61: how much light a note you hit makes (hitfx.js). It took over from the Hit burst switch. */
  function hitFeelRow() {
    const seg = h('div.hl-seg', { role: 'group', 'aria-label': 'Hit feedback' });
    for (const [v, text] of HIT_ROWS) {
      const b = h('button', { type: 'button', text, 'aria-pressed': String(hitFeel(prefs) === v) });
      b.onclick = () => {
        setPref('hitFeel', v);
        for (const x of seg.children) x.setAttribute('aria-pressed', String(x === b));
      };
      seg.append(b);
    }
    return h('div.hw-opt-group.hl-looks', null, h('span.hw-opt-label', { text: 'Hit feedback' }), seg);
  }
  // the Drop and your tuning, right here (3.9: there was nowhere to drop on the highway)
  const dropBox = h('div.hw-drop.drop3', {style:{'--gel':'var(--gel-bass)'}});
  function renderDropBox() {
    // 4.5: the same Drop console as the Play page (dropui.js), plus what this song needs
    dropBox.innerHTML = '';
    const kind = instrument() === 'bass' ? 'bass' : 'guitar';
    const songT = H.tab && H.tab.tuning ? `${tuningName(H.tab.tuning, kind)}${refLabel(H.tab.cents) ? ` ${refLabel(H.tab.cents)}` : ''}` : '';
    const mine = myTuning(kind);
    const plan = H.tab ? tuningPlan(H.tab.tuning, kind, mine, H.tab.cents || 0) : { same: true };
    const extra = [];
    if (H.tab) {
      const need = plan.same ? `${songT}: your ${kind} is ready` : plan.drop ? `${songT} song, your ${kind} is in ${tuningName(mine, kind)}: Drop −${plan.drop}` : plan.retune.length ? `${songT}: retune ${plan.retune.map((r) => `${r.from}→${r.to}`).join(', ')}${plan.ref ? ` (to ${plan.ref})` : ''}` : `${songT}: retune every string a little (to ${plan.ref})`;
      const g = h('button.dc-pill', { type: 'button', text: plan.same ? 'Check my tuning' : 'Tuning guide' });
      g.onclick = () => tuningGuide({ ...H.tab, type: kind === 'bass' ? 'bass' : H.tab.type }, H.song, stage.engine);
      extra.push(h(`div.dc-need${plan.same ? '.ok' : ''}`, null, h('span', { text: need }), g));
    }
    // 4.8: folded under its own head; it opens by itself when the Drop is in use. Folding it
    // yourself holds while this song is open (the quick menu's page is drawn often).
    const sid = H.song && H.song.id;
    if (dropFold.song !== sid) dropFold = { song: sid, open: undefined };
    dropBox.append(dropSection({ kind, compact: true, extra, open: dropFold.open, onOpen: (v, why) => why !== 'start' && (dropFold.open = v), onTuningChange: () => H.tab && rig.setSongTuning(H.tab.tuning, kind, H.tab.cents || 0) }));
  }
  let dropFold = { song: undefined, open: undefined };
  // (the console updates itself on Drop changes)

  // 4.8: the Drop pops out on the highway on its own when it's in use or the song wants it,
  // without opening the quick menu. Fold it to its head, or × to hide it until it
  // starts working again. Hidden while the quick menu is pinned (the Drop is in there).
  const dropPop = h('div.hw-droppop', { hidden: true });
  let pop = { song: undefined, kind: null, el: null, closed: false, seen: false };
  function renderDropPop() {
    const kind = instrument() === 'bass' ? 'bass' : 'guitar';
    const sid = H.song && H.song.id;
    if (!dropPop.isConnected) root.append(dropPop);
    if (!pop.el || pop.song !== sid || pop.kind !== kind) {
      if (pop.el && pop.el.destroy) pop.el.destroy(); // (or one stays listening for every song opened)
      pop = { song: sid, kind, el: null, closed: false, seen: false };
      dropPop.innerHTML = '';
      const x = h('button.hw-droppop-x', { type: 'button', title: 'Hide the Drop (it comes back when it starts working)', 'aria-label': 'Hide the Drop', html: icon('x') });
      x.onclick = () => {
        pop.closed = true;
        syncDropPop();
      };
      const el = dropSection({
        kind,
        compact: true,
        // 4.18: it never opens by itself here. Folded to its head while the Drop is working, nothing otherwise.
        open: false,
        autoOpen: false,
        onOpen: () => syncDropPop(),
      });
      el.querySelector('.dc-fold-head').append(x);
      pop.el = el;
      dropPop.append(el);
    }
    syncDropPop();
  }
  function syncDropPop() {
    if (!pop.el) return;
    // 4.18: only while the Drop is really working (a song that would like it is the tuning card's job),
    // and never while the guitar is aside (karaoke, piano)
    const use = dropInUse();
    if (use && !pop.was) pop.closed = false; // hidden with ×: back when it next starts working
    pop.was = use;
    dropPop.hidden = !(H.open && !mixOpen && !pop.closed && use && !H.training && !aside());
  }
  rig.addEventListener('drop', () => H.open && renderDropPop());

  // --------------------------------------------------------- score card --
  // 3.9: when a song ends, how it went: your accuracy (and whether it's a new
  // best), each section as a bar, what went best and what to work on (with a
  // one-click repeat), and how you did on chords, bends, slides… It sits to
  // the side and never blocks: close it, play again, or just go elsewhere.
  const card = h('div.hw-card', { hidden: true, role: 'dialog', 'aria-label': 'How you did' });
  root.append(card);
  const bandCls = (a) => (a >= 0.9 ? 'g' : a >= 0.7 ? 'y' : a >= 0.5 ? 'o' : 'r');
  function hideCard() {
    card.hidden = true;
    import('./encore.js').then((enc) => enc.hide()).catch(() => {});
  }
  // 4.12: how the singing went, when Sing was on: a line on the card, or a card of its own
  // when the guitar wasn't being scored
  const SING_LEVEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  /**
   * 4.23: the singing numbers, each on its own: pitch (only where there was a note to sing), words
   * sung (a voice heard), good lines, and how much of the song had a note at all. "Pitch not scored"
   * when nothing had a reliable note, so taking part alone never shows as perfect pitch.
   */
  const pctOf = (x) => (x === null || x === undefined ? '–' : `${Math.round(x * 100)}%`);
  function singFacts(v) {
    const facts = h('div.hw-card-facts.sing-facts');
    const fact = (val, l, title) => facts.append(h('div', { title: title || '' }, h('b', { text: val }), h('span', { text: l })));
    if (v.key) fact(`${Math.abs(v.key)} ${v.key < 0 ? 'lower' : 'higher'}`, 'your key', 'Where you sang it, against the singer. It’s kept for next time');
    fact(v.pitch === null || v.pitch === undefined ? 'Not scored' : pctOf(v.pitch), 'pitch', 'Of the time with a note to sing, how much you were on it');
    fact(pctOf(v.takingPart), 'words sung', 'Words where your voice was heard, note or not');
    fact(`${v.goodLines}/${v.lines}`, 'good lines', 'Lines where most words counted');
    fact(pctOf(v.coverage), 'had a note', 'How much of the song had a reliable note to sing; the rest was scored on timing only');
    fact(v.prev === undefined || v.prev === null ? '–' : pctOf(v.prev), `best (${(SING_LEVEL[v.level] || 'Medium').toLowerCase()})`, 'Your best on this level, counted the same way');
    return facts;
  }
  /** The big number in a ring: sized to fit (0%, 99% and 100% all sit inside the circle). */
  function ringEl(cls, frac, label, title) {
    const txt = `${Math.round(frac * 100)}`;
    const b = h('b', null, txt, h('small', { text: '%' }));
    b.style.fontSize = `${txt.length >= 3 ? 23 : 28}px`;
    return h(`div.${['hw-card-ring', cls, bandCls(frac)].filter(Boolean).join('.')}`, { style: { '--deg': `${Math.round(frac * 360)}deg` }, title: title || '' }, b, h('span', { text: label }));
  }
  function titleEl() {
    const t = H.song ? H.song.title : 'Song';
    return h('h3', { text: t, title: t });
  }
  /** The singer's own line on an instrument's card (Sing & play): their numbers, apart from the guitar's. */
  function singLine(vs) {
    const pitch = vs.pitch === null || vs.pitch === undefined ? 'pitch not scored' : `pitch ${pctOf(vs.pitch)}`;
    return h('div.hw-card-sing', null, h('span.sing-pct', { html: `${icon('mic')}<b>${pctOf(vs.acc ?? vs.pitch ?? vs.takingPart)}</b>` }), h('span', { text: `Singing · ${SING_LEVEL[vs.level] || 'Medium'} · ${pitch} · ${pctOf(vs.takingPart)} words sung · ${vs.goodLines}/${vs.lines} good lines${vs.coverage !== null && vs.coverage !== undefined && vs.coverage < 0.999 ? ` · ${pctOf(vs.coverage)} had a note` : ''}` }));
  }
  function againButton() {
    const again = h('button.hw-chip.hw-card-again', { type: 'button', html: `${icon('play')}<span>Play again</span>` });
    again.onclick = () => {
      hideCard();
      jumpTo(0);
      if (!stage.engine.playing) stage.toggle();
    };
    return h('div.hw-card-actions', null, again);
  }
  /** A word on how it went: dry, and always on your side. */
  const singCheer = (x) => (x >= 0.9 ? 'The singer has asked who that was.' : x >= 0.7 ? 'People have paid to hear worse. Often.' : x >= 0.45 ? 'You had it, and it had you. That’s a proper gig.' : 'Nobody ever got good by staying quiet. Once more, louder.');
  function showSingCard(v) {
    card.innerHTML = '';
    const x = h('button.hw-card-x', { type: 'button', title: 'Close', 'aria-label': 'Close', html: icon('x') });
    x.onclick = hideCard;
    const best = v.notes >= 20 && (v.prev === undefined || v.prev === null || v.acc > v.prev + 0.005);
    // Match the live score and saved best. Pitch and participation remain separate below.
    const ring = ringEl('sing', v.acc || 0, 'score', 'Share of syllables hit at this difficulty');
    const eyebrow = v.full === false ? 'Stopped early' : best ? (v.prev === undefined || v.prev === null ? 'First time singing it' : 'New best!') : 'Song complete';
    const how = `${v.karaoke ? 'Karaoke' : 'Sing & play'} · ${SING_LEVEL[v.level] || 'Medium'}${v.mode === 'rhythm' ? ' · timing only' : v.mode === 'stem' ? ' · notes from the recording' : ' · notes from the chart'}`;
    card.append(h('div.hw-card-head', null, ring, h('div.hw-card-titles', null, h('div.hw-card-eyebrow', { text: eyebrow }), titleEl(), h('p', { html: `${icon('mic')} ${esc(how)}` })), x));
    card.append(h('p.hw-card-say', { text: singCheer(v.acc) }));
    if (v.bestLine) card.append(h('p.hw-card-line', null, h('b', { text: 'Your best line' }), h('span', { text: `“${v.bestLine}”` })));
    card.append(singFacts(v), againButton());
    card.hidden = false;
  }
  // 4.15: how the piano went: a card of its own (the guitar isn't scored while piano is on)
  const KEYS_LEVEL = { expert: 'Expert', easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  function showKeysCard(v, vs) {
    card.innerHTML = '';
    const x = h('button.hw-card-x', { type: 'button', title: 'Close', 'aria-label': 'Close', html: icon('x') });
    x.onclick = hideCard;
    const hasPrev = v.prev !== undefined && v.prev !== null;
    const best = v.notes >= 20 && (!hasPrev || v.acc > v.prev + 0.005);
    const ring = ringEl('keys', v.acc, 'played');
    const hands = v.hands === 'R' ? ' · right hand' : v.hands === 'L' ? ' · left hand' : '';
    card.append(h('div.hw-card-head', null, ring, h('div.hw-card-titles', null, h('div.hw-card-eyebrow', { text: best ? (hasPrev ? 'New best!' : 'First time on piano') : 'Song complete' }), titleEl(), h('p', { html: `${icon('piano')} Piano · ${KEYS_LEVEL[v.level] || 'Medium'}${hands}` })), x));
    const facts = h('div.hw-card-facts');
    const fact = (val, l) => facts.append(h('div', null, h('b', { text: val }), h('span', { text: l })));
    fact(`${v.hit}/${v.notes}`, 'notes played');
    fact(String(v.bestStreak), 'longest streak');
    fact(hasPrev ? `${Math.round(v.prev * 100)}%` : '–', 'best before');
    card.append(facts);
    if (vs) card.append(singLine(vs));
    card.append(againButton());
    card.hidden = false;
  }
  // 4.65: ...and how the drums went
  function showDrumCard(v, vs) {
    card.innerHTML = '';
    const x = h('button.hw-card-x', { type: 'button', title: 'Close', 'aria-label': 'Close', html: icon('x') });
    x.onclick = hideCard;
    const hasPrev = v.prev !== undefined && v.prev !== null;
    const best = v.notes >= 20 && (!hasPrev || v.acc > v.prev + 0.005);
    const what = `${KEYS_LEVEL[v.level] || 'Easy'}${v.limbs === 'hands' ? ' · hands only' : v.limbs === 'feet' ? ' · kick only' : ''}`;
    card.append(h('div.hw-card-head', null, ringEl('drums', v.acc, 'played'), h('div.hw-card-titles', null, h('div.hw-card-eyebrow', { text: best ? (hasPrev ? 'New best!' : 'First time on drums') : 'Song complete' }), titleEl(), h('p', { html: `${icon('drums')} Drums · ${what}` })), x));
    const facts = h('div.hw-card-facts');
    const fact = (val, l) => facts.append(h('div', null, h('b', { text: val }), h('span', { text: l })));
    fact(`${v.hit}/${v.notes}`, 'notes played');
    fact(String(v.bestStreak), 'longest streak');
    fact(hasPrev ? `${Math.round(v.prev * 100)}%` : '–', 'best before');
    if (v.hands) fact(v.hands, 'your hands');
    if (v.feet) fact(v.feet, 'your kick');
    card.append(facts);
    if (vs) card.append(singLine(vs));
    card.append(againButton());
    card.hidden = false;
  }
  function showCard() {
    if (!H.tab) return;
    const vs = sing.result();
    if (drumming()) return void (drums.result() ? showDrumCard(drums.result(), vs) : vs && showSingCard(vs));
    const ks = keys.result();
    const b = H.judge && scoreOn() && rig.on && !aside() ? breakdown(H.tab, H.targets, H.judge) : null;
    if (!b || !b.notes) {
      if (ks) showKeysCard(ks, vs);
      else if (vs) showSingCard(vs);
      return;
    }
    const part = H.tab.type === 'combo' ? 'lead' : H.tab.type;
    const prev = H.prevBest && H.prevBest[part] !== undefined ? H.prevBest[part] : null;
    const isBest = prev === null ? b.notes >= 20 : b.acc > prev + 0.005;
    card.innerHTML = '';
    const x = h('button.hw-card-x', { type: 'button', title: 'Close', 'aria-label': 'Close', html: icon('x') });
    x.onclick = hideCard;
    const ring = ringEl('', b.acc, 'accuracy');
    const head = h('div.hw-card-head', null, ring, h('div.hw-card-titles', null, h('div.hw-card-eyebrow', { text: isBest ? (prev === null ? 'First score' : 'New best!') : 'Song complete' }), titleEl(), h('p', { text: cheer(b, prev) })), x);
    card.append(head);
    const facts = h('div.hw-card-facts');
    const fact = (v, l) => facts.append(h('div', null, h('b', { text: v }), h('span', { text: l })));
    fact(`${b.hit}/${b.notes}`, 'notes hit');
    fact(String(b.bestStreak), 'longest streak');
    fact(prev === null ? '–' : `${Math.round(prev * 100)}%`, 'best before');
    card.append(facts);
    if (vs) card.append(singLine(vs));
    if (b.sections.length) {
      const bars = h('div.hw-card-bars');
      for (const s of b.sections) {
        const bar = h(`button.hw-card-bar.${bandCls(s.acc)}`, { type: 'button', title: `${s.label}: ${Math.round(s.acc * 100)}% (${s.hit}/${s.notes}). Click to repeat it.` }, h('i', { style: { height: `${Math.max(4, Math.min(100, Math.round(s.acc * 100)))}%` } }));
        // 4.0.9: as tall as the accuracy (29% looked empty when 40% and below were drawn as nothing)
        bar.style.flexGrow = String(Math.max(0.5, s.end - s.start));
        bar.onclick = () => repeat(s);
        bars.append(bar);
      }
      card.append(h('div.hw-card-sub', { text: 'Section by section' }), bars);
    }
    const notes = h('div.hw-card-notes');
    if (b.strongest) notes.append(h('div.good', null, h('span', { html: icon('star') }), h('span', null, 'Best part: ', h('b', { text: `${b.strongest.label} · ${Math.round(b.strongest.acc * 100)}%` }))));
    if (b.weakest) {
      const rep = h('button.hw-chip', { type: 'button', html: `${icon('repeat')}<span>Repeat it</span>` });
      rep.onclick = () => repeat(b.weakest);
      notes.append(h('div.work', null, h('span', { html: icon('repeat') }), h('span', null, 'Work on: ', h('b', { text: `${b.weakest.label} · ${Math.round(b.weakest.acc * 100)}%` })), rep));
    }
    if (notes.childNodes.length) card.append(notes);
    // 4.60: how you played it, not only what: the weakest thing the Coach heard, with a drill for it
    const heard = H.ear ? summarize(H.ear, H.judge) : {};
    const instr = instrument();
    remember(instr, heard);
    const low = Object.entries(heard).filter(([, x]) => x.say !== 'good' && x.n >= 3).sort((x, y) => x[1].score - y[1].score)[0];
    if (low) {
      const [k, x] = low;
      const go = canMake(k, instr) ? h('button.hw-chip', { type: 'button', html: `${icon('sparkle')}<span>Drill it</span>` }) : null;
      if (go) go.onclick = () => { hideCard(); startTraining({ lesson: freshLesson(k, instr), level: 1, demo: false }); };
      card.append(h('div.hw-card-notes', null, h('div.work', null, h('span', { html: icon(SKILLS[k].icon) }), h('span', null, h('b', { text: `${SKILLS[k].name}: ` }), x.tip), go)));
    }
    if (b.kinds.length > 1) {
      const kinds = h('div.hw-card-kinds');
      for (const k of b.kinds) kinds.append(h(`span.${bandCls(k.acc)}`, { title: `${k.hit}/${k.notes}` }, `${k.label} `, h('b', { text: `${Math.round(k.acc * 100)}%` })));
      card.append(kinds);
    }
    // 4.1.6: the timing check, where people look after a run that went badly
    if (!prefs.syncChecked || b.acc < 0.6) {
      const tc = h('button.hw-chip', { type: 'button', html: `${icon('clock')}<span>Timing check</span>` });
      tc.onclick = () => {
        hideCard();
        openSync();
      };
      card.append(h('div.hw-card-notes', null, h('div.work', null, h('span', { html: icon('clock') }), h('span', { text: prefs.syncChecked ? 'Notes you played on time not counting? Run the timing check again.' : 'Haven’t done the timing check yet? 30 seconds, once, and notes you hit on time count.' }), tc)));
    }
    card.append(againButton());
    card.hidden = false;
    // 4.37: Encore says how it went and offers to loop the section that got away
    import('./encore.js').then((enc) => enc.afterSong({ card, acc: b.acc, prev, notes: b.notes, weakest: b.weakest, speed: stage.engine.speed || 1, onRepeat: () => b.weakest && repeat(b.weakest) })).catch(() => {});
  }
  function repeat(s) {
    hideCard();
    rep.start({ start: s.start, end: s.end, label: s.label });
    did('repeat');
    jumpTo(Math.max(0, s.start - 1));
    if (!stage.engine.playing) stage.toggle();
  }
  stage.engine.addEventListener('state', () => {
    if (stage.engine.playing) hideCard();
  });
  stage.engine.addEventListener('ended', () => { if(H.open && !trainSnap){ extras.ended(); sing.ended(); keys.ended(); drums.ended(); showCard(); } });
  H.showCard = showCard; // tests

  // ----------------------------------------------------- sync check --
  // The user: "it needs to be its own psarc-like style, actual notes on a highway,
  // the exact same as a regular song. No clicking spacebar to clicks". So the timing
  // check is a short song made for it (training-song.js), on this highway, through
  // the song player (the same sound path and delay as any song), scored like any
  // song. Your picks, heard the way scoring hears them, against the notes' times
  // say how late you play; the notes are then shown that much later.
  const syncBox = h('div.hw-syncbox', { hidden: true, role: 'dialog', 'aria-label': 'Timing check' });
  const trainBar = h('div.hw-trainbar', { hidden: true, role: 'status' });
  // 4.60: a bend or vibrato lesson shows the pitch: where it should go, and where yours goes
  const scopeCanvas = h('canvas.hw-scope-cv');
  const scopeBox = h('div.hw-scope', { hidden: true, 'aria-hidden': 'true' }, h('div.hw-scope-key', null, h('i.want'), 'the note', h('i.you'), 'you'), scopeCanvas);
  const scope = createScope(scopeCanvas);
  const scopeOn = () => !scopeBox.hidden && !!(H.training && H.training.lesson && H.ear);
  root.append(syncBox, trainBar, scopeBox);
  let syncHold = 0;
  let trainSnap = null; // the song you had, to go back to
  let trainTimer = 0;
  let trainToken = 0;
  window.__shHighway.training = () => !!(H.training || trainSnap);
  function openSync({ first = false } = {}) {
    if (H.training || trainSnap) return;
    if (stage.engine.playing) stage.toggle();
    syncBox.hidden = false;
    syncIntro({ first });
    holdSong();
  }
  /** The song may start a moment later (it was still loading): keep it paused while the box is open. */
  function holdSong() {
    clearInterval(syncHold);
    syncHold = setInterval(() => {
      if (syncBox.hidden || H.training) return clearInterval(syncHold);
      if (stage.engine.playing) stage.toggle();
    }, 200);
  }
  // 4.1.6: people don't know the timing check exists: the first time you open the
  // highway with your guitar plugged in, it introduces itself (twice at most, never once done)
  let syncAskedNow = false; // once each time Stagehand is opened, not song after song
  function maybeFirstSync() {
    if (syncAskedNow || !syncBox.hidden || H.training || trainSnap || prefs.syncChecked || (prefs.syncAsked || 0) >= 2 || !rig.on || prefs.watch || !(prefs.detect !== false)) return;
    if (prefs.offsetMs) return setPref('syncChecked', true); // done before 4.1.6
    syncAskedNow = true;
    setPref('syncAsked', (prefs.syncAsked || 0) + 1);
    openSync({ first: true });
  }
  /** Done, or cancelled: back to the song you had, where you were (or wherever you came from). */
  function closeSync() {
    if (H.training && H.training.lesson) import('./encore.js').then((enc) => enc.hide()).catch(() => {});
    syncBox.hidden = true;
    clearInterval(syncHold);
    endTraining();
    if (H.bare) {
      H.bare = false;
      if (H.open) close();
    }
  }
  /** The highway is closing (Back, another view): the timing check ends with it. */
  function closeTraining() {
    H.bare = false;
    syncBox.hidden = true;
    clearInterval(syncHold);
    endTraining();
  }
  const kindNow = () => (rig.instrument === 'bass' ? 'bass' : 'guitar');
  const topStrings = () => 'top three strings (red, yellow and blue)';

  function syncIntro({ first = false } = {}) {
    syncBox.innerHTML = '';
    const go = h('button.btn.primary', { type: 'button', text: 'Start' });
    const cancel = h('button.btn.ghost', { type: 'button', text: first ? 'Not now' : 'Cancel' });
    cancel.onclick = () => closeSync();
    if (!rig.on) {
      // the check is a song you play: nothing to do without your guitar
      const kind = kindNow();
      const connect = h('button.btn.primary', { type: 'button', text: `Connect my ${kind}` });
      const why = h('p.fine', { text: '' });
      connect.onclick = async () => {
        connect.disabled = true;
        rig.setSink(stage.engine.sinkId);
        const ok = await rig.start().catch(() => false);
        if (syncBox.hidden) return;
        if (ok) {
          applyTone();
          renderControls();
          return syncIntro({ first });
        }
        connect.disabled = false;
        why.textContent = rig.error || `Stagehand can’t hear your ${kind} yet. Check the cable and that the input is picked in Settings.`;
      };
      syncBox.append(
        h('div.hw-sync-ring', { html: icon('guitar') }),
        h('h3', { text: `Plug in your ${kind}` }),
        h('p', { text: `The timing check is a short song you play on your ${kind}, like any song on the highway. Plug it in, then press Connect.` }),
        why,
        h('div.hw-sync-actions', null, cancel, connect)
      );
      connect.focus();
      return;
    }
    const kind = kindNow();
    go.onclick = () => startTraining();
    if (first) {
      cancel.onclick = () => {
        closeSync();
        toast({ title: 'Any time you like', message: 'The timing check is in the quick menu: the gear at the top right.', kind: 'info', timeout: 6000 });
      };
      syncBox.append(
        cameo('event-timing', { enter: 'rise', cls: 'sync-cameo' }) || '',
        h('div.hw-sync-ring', { html: icon('clock') }),
        h('h3', { text: 'First, a 30-second timing check' }),
        h('p', { text: 'Every PC plays sound a little late, some more than others. This lines Stagehand up with your PC and how you play, so notes you hit on time count as hits. You only do it once.' }),
        h('p', { text: `It’s a short, easy song: play each note as it reaches the strings, only on the ${topStrings(kind)}, open or the first few frets.` }),
        h('p.fine', { text: 'Later: the gear at the top right, Timing check.' }),
        h('div.hw-sync-actions', null, cancel, go)
      );
    } else {
      syncBox.append(
        cameo('event-timing', { enter: 'rise', cls: 'sync-cameo' }) || '',
        h('div.hw-sync-ring', { html: icon('guitar') }),
        h('h3', { text: 'Timing check' }),
        h('p', { text: 'A short, easy song, about 30 seconds. Drumsticks count you in, then the notes come down the highway like any song.' }),
        h('p', { text: `Play each note as it reaches the strings, the way you normally play: only the ${topStrings(kind)}, open or the first few frets.` }),
        h('p.fine', { text: 'Stagehand listens to when you pick and lines the notes up with how you play.' }),
        h('div.hw-sync-actions', null, cancel, go)
      );
    }
    go.focus();
  }

  /** The training song on the highway, through the song player, scored like any song. */
  /**
   * The timing check's own song, or (4.37) a lesson: { lesson, level, demo } (lessons.js).
   * A lesson is played and scored the same way; Watch it (demo) plays the guide loud and isn't scored.
   */
  async function startTraining(spec = null) {
    const token = ++trainToken;
    clearInterval(trainTimer);
    const eng = stage.engine;
    if (eng.playing) eng.pause();
    syncBox.hidden = false;
    syncBox.innerHTML = '';
    const cancel = h('button.btn.ghost', { type: 'button', text: 'Cancel' });
    cancel.onclick = () => closeSync();
    syncBox.append(h('div.hw-sync-ring.live', { html: icon(spec ? spec.lesson.icon || 'guitar' : 'guitar') }), h('h3', { text: spec ? `Getting ${spec.lesson.title} ready…` : 'Getting the song ready…' }), h('div.hw-sync-actions', null, cancel));
    await new Promise((r) => setTimeout(r, 50)); // let that show before the song is made
    if (token !== trainToken) return;
    const kind = kindNow();
    const tab = spec ? lessonChart(spec.lesson, spec.level, kind, myTuning(kind), myCents(kind)) : trainingChart(kind, myTuning(kind), myCents(kind));
    let audio;
    try {
      audio = spec ? lessonAudio(tab, { guide: spec.demo ? 1 : 0.3, sr: eng.sampleRate || 48000 }) : trainingAudio(tab, eng.sampleRate || 48000);
    } catch (err) {
      syncBox.innerHTML = '';
      syncBox.append(h('div.hw-sync-ring', { html: icon('alert') }), h('h3', { text: 'The timing check didn’t start' }), h('p', { text: err.message || 'Something went wrong.' }), h('div.hw-sync-actions', null, cancel));
      return;
    }
    if (token !== trainToken) return;
    // the song you had leaves the player for now (it comes back after)
    if (!trainSnap) trainSnap = { song: H.song, parts: H.parts, tab: H.tab, lyricLines: H.lyricLines, speed: eng.speed || 1, detect: prefs.detect, watch: prefs.watch, player: stage.borrowPlayer ? stage.borrowPlayer() : null };
    if ((eng.speed || 1) !== 1) eng.setSpeed(1);
    await eng.reset(audio.wav.sampleRate, audio.wav.frames);
    if (token !== trainToken) return;
    eng.loadTrack(0, 'mix', audio.buffer, audio.wav);
    eng.setMode('mix');
    let notes = trainingTimes(tab);
    H.training = { tab, kind, notes, picks: [], end: notes[notes.length - 1] + 1.4, lesson: spec };
    H.syncPlay = { notes, played: H.training.picks }; // tests
    prefs.detect = !(spec && spec.demo); // scored, whatever the switch says (put back after); a lesson's Watch it isn't
    prefs.watch = false;
    H.song = spec ? { id: `__lesson-${spec.lesson.id}`, title: spec.lesson.title, artist: 'Stagehand lesson' } : TRAINING_SONG;
    H.parts = [];
    H.tab = tab;
    H.lyricLines = [];
    rig.setSongTuning(tab.tuning, kind, tab.cents || 0);
    H.scoringShift = tuneShift.st = rig.dropAmount();
    H.targets = buildTargets(tab);
    if (spec) {
      // a lesson counts every note and chord, and ends when its song does
      notes = H.targets.map((x) => x.t);
      Object.assign(H.training, { notes, end: tab.length - 0.4 });
    }
    resetJudge();
    H.cam.ready = false;
    root.classList.add('hw-training');
    rep.paused = true; // a repeat you had waits (it never counts the training song as a pass)
    syncBox.hidden = true;
    clearInterval(syncHold);
    renderControls();
    renderStatus();
    renderTrainBar(0);
    trainBar.hidden = false;
    scopeBox.hidden = !(spec && (spec.lesson.goals || []).some((g) => g === 'bend' || g === 'vibrato') && H.ear);
    scopeBox.classList.toggle('demo', !!(spec && spec.demo));
    await eng.play();
    if (token !== trainToken) return;
    trainTimer = setInterval(trainTick, 100);
  }

  /** Slow, Steady, Full speed; a fresh drill has its step instead. */
  const levelName = (L) => (L.lesson.fresh ? `step ${L.lesson.stage}` : LEVELS[L.level - 1].name);

  function renderTrainBar(t) {
    const tr = H.training;
    if (!tr) return;
    const n = tr.notes.length;
    const done = tr.notes.filter((T) => T < t - 0.2).length;
    const key = t < tr.notes[0] - 0.4 ? 'ready' : `n${done}`;
    if (trainBar.dataset.key === key) return;
    trainBar.dataset.key = key;
    trainBar.innerHTML = '';
    const L = tr.lesson;
    const stop = h('button.hw-chip', { type: 'button', text: 'Stop', title: L ? 'Stop the lesson (Esc)' : 'Stop the timing check (Esc)' });
    stop.onclick = () => closeSync();
    trainBar.append(
      h('span.hw-train-icon', { html: icon(L ? L.lesson.icon || 'guitar' : 'clock') }),
      h('b', { text: L ? `${L.lesson.title} · ${levelName(L)}` : 'Timing check' }),
      h('span', { text: key === 'ready' ? 'Get ready: the sticks count you in' : L ? (L.demo ? 'Watch and listen: this is how it goes' : L.lesson.cue) : 'Play each note as it reaches the strings · red, yellow and blue only' }),
      h('span.hw-train-count', { text: `${done} of ${n}` }),
      stop
    );
  }
  function trainTick() {
    const tr = H.training;
    if (!tr) return clearInterval(trainTimer);
    const eng = stage.engine;
    const t = eng.position;
    renderTrainBar(t);
    if (t >= tr.end || (!eng.playing && t > tr.notes[0])) finishTraining();
  }
  /** Picks heard by scoring (already less the input delay), placed by the attack itself. */
  function trainingPick(t, buf) {
    const p = H.training && !H.training.finished ? H.training.picks : null;
    if (!p) return;
    const at = t - attackAgo(buf, rig.sampleRate);
    if (!p.length || at - p[p.length - 1] > 0.12) p.push(at);
  }
  function finishTraining() {
    const tr = H.training;
    clearInterval(trainTimer);
    if (!tr) return;
    tr.finished = true;
    stage.engine.pause();
    trainBar.hidden = true;
    scopeBox.hidden = true;
    if (tr.lesson) return lessonResult(tr);
    const r = matchTiming(tr.notes, tr.picks);
    syncBox.hidden = false;
    syncResult(r.offs, tr.notes.length, { hits: H.judge ? H.judge.hits : null });
  }
  /** Back to the song you had: its part on the highway, its audio in the player, where you were. */
  function endTraining() {
    clearInterval(trainTimer);
    trainToken++;
    const s = trainSnap;
    if (!s) return;
    trainSnap = null;
    H.training = null;
    root.classList.remove('hw-training');
    rep.paused = false;
    trainBar.hidden = true;
    scopeBox.hidden = true;
    const eng = stage.engine;
    if (eng.playing) eng.pause();
    prefs.detect = s.detect;
    prefs.watch = s.watch;
    if (s.detect !== true) save();
    H.song = s.song;
    H.parts = s.parts || [];
    H.tab = s.tab;
    H.lyricLines = s.lyricLines || [];
    if (H.tab) {
      rig.setSongTuning(H.tab.tuning, instrument(), H.tab.cents || 0);
      H.scoringShift = tuneShift.st = rig.dropAmount();
      H.targets = buildTargets(H.tab);
    } else H.targets = [];
    if (s.speed !== 1 && eng.setSpeed) eng.setSpeed(s.speed);
    resetJudge();
    newWatch();
    H.cam.ready = false;
    if (stage.giveBack) stage.giveBack(s.player);
    if (H.open) {
      renderControls();
      renderStatus();
    }
  }

  /** 4.37: a lesson from anywhere (the Coach): on the open highway, or on a bare one that closes after. */
  async function lesson(spec) {
    if (H.open) return startTraining(spec);
    await openBare();
    H.bare = true;
    return startTraining(spec);
  }

  /** From anywhere (the guide): open the highway (on your song if one is open), then the check. */
  async function timingCheck(song) {
    if (H.open) return openSync();
    if (song) {
      await open(song);
    } else await openBare();
    H.bare = true; // when it's done, the highway closes again
    openSync();
  }

  /** The highway with no song on it (a lesson or the timing check brings its own). */
  async function openBare() {
    {
      H.open = true;
      root.hidden = false;
      document.getElementById('app').classList.add('under-highway');
      api.app.fullscreen(true).catch(() => {});
      H.loadToken = (H.loadToken || 0) + 1;
      H.song = null;
      H.tab = null;
      H.parts = [];
      H.targets = [];
      H.judge = null;
      H.lyricLines = [];
      showMsg(null);
      resize();
      H.clock = stage.engine.position;
      H.last = performance.now();
      hideCard();
      renderControls();
      renderStatus();
      loop();
    }
  }

  /** 4.37: how a lesson went: stars, the next level, or Your turn after Watch it. Encore has his say. */
  function lessonResult(tr) {
    const L = tr.lesson;
    const les = L.lesson;
    const lvName = levelName(L);
    syncBox.hidden = false;
    syncBox.innerHTML = '';
    const btn = (label, fn, cls = 'ghost') => {
      const x = h(`button.btn.${cls}`, { type: 'button', text: label });
      x.onclick = fn;
      return x;
    };
    const done = btn('Done', () => closeSync());
    const watch = btn(L.demo ? 'Watch again' : 'Watch it', () => startTraining({ ...L, demo: true }));
    const again = btn('Try again', () => startTraining({ ...L, demo: false }));
    const say = (text, acts, mood) => import('./encore.js').then((enc) => enc.show({ near: syncBox, text, acts, mood, size: 0.75, force: true })).catch(() => {});
    if (L.demo) {
      const go = btn('Your turn', () => startTraining({ ...L, demo: false }), 'primary');
      syncBox.append(
        h('div.hw-sync-eyebrow', { text: `${les.title} · ${lvName}` }),
        h('h3', { text: 'That’s how it goes' }),
        h('ol.hw-lesson-how', null, ...les.how.map(([b, t]) => h('li', null, h('b', { text: b }), h('span', { text: ` ${t}` })))),
        h('div.hw-sync-actions', null, done, watch, go)
      );
      go.focus();
      say('Your turn. Slow is fine: clean beats fast.', ['beckon'], 'calm');
      return;
    }
    const b = H.judge && rig.on ? breakdown(H.tab, H.targets, H.judge) : null;
    if (!b || !b.notes || b.acc === null) {
      syncBox.append(h('div.hw-sync-ring', { html: icon('alert') }), h('h3', { text: 'No notes heard' }), h('p', { text: 'Is your guitar plugged in and turned up? Stagehand didn’t hear the notes.' }), h('div.hw-sync-actions', null, done, again));
      again.focus();
      return;
    }
    // 4.60: how you played counts too: half the mark, in a lesson that's about it (bends, vibrato …)
    const goals = les.goals || [];
    const heard = H.ear ? summarize(H.ear, H.judge) : {};
    const acc = lessonMark(b.acc, heard, goals);
    remember(les.for, heard);
    const pct = Math.round(acc * 100);
    const st = stars(acc);
    const passed = acc >= PASS;
    const skill = skillOf(les);
    const step = les.fresh ? freshDone(les, acc) : null;
    const best = les.fresh || les.slice ? false : saveResult(les.id, L.level, acc);
    window.dispatchEvent(new Event('stagehand-lesson')); // the Coach page redraws its stars
    const nextLv = !les.fresh && passed && L.level < 3 ? L.level + 1 : null;
    const row = h('div.hw-lesson-stars', { 'aria-label': `${st} of 3 stars` }, ...[1, 2, 3].map((i) => h(`span${i <= st ? '.on' : ''}`, { text: '★' })));
    const actions = [done, watch, again];
    const fresh = () => startTraining({ lesson: freshLesson(skill, les.for), level: 1, demo: false });
    if (les.fresh) actions.push(btn('Another one', fresh, 'primary'));
    else if (nextLv) actions.push(btn(`Next: ${LEVELS[nextLv - 1].name}`, () => startTraining({ ...L, level: nextLv, demo: false }), 'primary'));
    else if (passed && les.slice) actions.push(btn('Now in the song', () => { closeSync(); import('./actions.js').then((a) => a.practiseSection(les.song, les.part, { start: les.slice.from, end: les.slice.to, label: les.where || 'This lick' }, 1)); }, 'primary'));
    else if (passed) {
      // the next lesson on the path
      const u = UNITS.find((x) => x.id === les.unit);
      const id = u && u.order[u.order.indexOf(les.id) + 1];
      const after = id && lessonById(id);
      actions.push(after ? btn(`Next: ${after.title}`, () => startTraining({ lesson: after, level: 1, demo: true }), 'primary') : btn('A fresh drill', fresh, 'primary'));
    }
    const verdict = les.fresh
      ? (step.stage > step.was ? `Step ${step.was} done. The next one is a little harder.` : step.stage < step.was ? 'The next one eases off a little.' : 'One more at this step.')
      : passed ? (nextLv ? `Passed. ${LEVELS[nextLv - 1].name} is open.` : 'You’ve got it at full speed.') : `${Math.round(PASS * 100)}% passes. Watch it once more, or try again.`;
    syncBox.append(
      h('div.hw-sync-eyebrow', { text: `${les.title} · ${lvName}${best ? ' · your best' : ''}` }),
      h('div.hw-sync-big', { text: `${pct}%` }),
      row,
      h('p', { text: verdict }),
      heardBox(heard, goals, b.acc),
      h('div.hw-sync-actions', null, ...actions)
    );
    (actions[actions.length - 1]).focus();
    const tip = goals.map((g) => heard[g]).filter((x) => x && x.say !== 'good').sort((x, y) => x.score - y.score)[0];
    if (st === 3) say(`<em>${pct}%!</em> Three stars. Take a bow.`, ['bow', 'conduct'], 'great');
    else if (passed) say(nextLv ? `<em>${pct}%</em>. Passed. Ready for ${LEVELS[nextLv - 1].name.toLowerCase()}?` : les.fresh ? `<em>${pct}%</em>. Another?` : `<em>${pct}%</em>${les.slice && L.level < 3 ? '' : ' at full speed'}. That’s yours now.`, ['fistpump'], 'great');
    else say(`<em>${pct}%</em>. ${tip ? tip.tip : `Nearly. ${les.how[0][0]}: ${les.how[0][1].charAt(0).toLowerCase()}${les.how[0][1].slice(1)}`}`, ['shrug'], 'low');
  }

  /** 4.60: what the Coach heard: a bar per thing the lesson is about, one tip, and each bend drawn over its target. */
  function heardBox(heard, goals, notesAcc) {
    const rows = goals.filter((g) => heard[g]);
    if (!rows.length) return '';
    const line = (name, ico, score, title = '') => h(`div.hw-heard-row${score >= 0.85 ? '.good' : score >= 0.6 ? '.close' : '.weak'}`, { title }, h('span.ico', { html: icon(ico) }), h('b', { text: name }), h('span.bar', null, h('i', { style: { width: `${Math.round(score * 100)}%` } })), h('em', { text: `${Math.round(score * 100)}%` }));
    const box = h('div.hw-heard', null, line('Right notes', 'target', notesAcc));
    for (const g of rows) box.append(line(SKILLS[g].name, SKILLS[g].icon, heard[g].score, `${heard[g].good} of ${heard[g].n}`));
    if (goals.includes('bend') || goals.includes('vibrato')) {
      const pics = H.ear.spots.map((s) => miniGraph(s, H.ear.traces.get(s.id), H.ear.results.get(s.id))).filter((x, i) => x && (H.ear.spots[i].kinds.includes('bend') || H.ear.spots[i].kinds.includes('vibrato'))).slice(0, 8);
      if (pics.length) box.append(h('div.hw-heard-pics', { html: pics.join('') }), h('div.hw-scope-key', null, h('i.want'), 'the note', h('i.you'), 'you'));
    }
    const worst = rows.map((g) => heard[g]).sort((x, y) => x.score - y.score)[0];
    box.append(h('p.hw-heard-tip', { text: worst.tip }));
    return box;
  }

  function syncResult(offs, N, { hits = null } = {}) {
    syncBox.innerHTML = '';
    const again = h('button.btn.ghost', { type: 'button', text: 'Try again' });
    again.onclick = () => startTraining();
    if (offs.length < N / 2) {
      const cancel = h('button.btn.ghost', { type: 'button', text: 'Cancel' });
      cancel.onclick = () => closeSync();
      syncBox.append(
        cameo('event-rough', { enter: 'peek', cls: 'sync-cameo' }) || '',
        h('div.hw-sync-ring', { html: icon('alert') }),
        h('h3', { text: 'Not enough notes heard' }),
        h('p', { text: `Only ${offs.length} of ${N} notes were heard near the strings. Pick a little harder, one note at a time, as each one arrives.` }),
        h('div.hw-sync-actions', null, cancel, again)
      );
      again.focus();
      return;
    }
    const sorted = [...offs].sort((a, b) => a - b);
    const trim = sorted.slice(Math.floor(sorted.length * 0.2), Math.ceil(sorted.length * 0.8));
    const mean = trim.reduce((a, b) => a + b, 0) / trim.length;
    const ms = Math.round(mean / 5) * 5;
    const spread = Math.round(Math.sqrt(trim.reduce((a, b) => a + (b - mean) ** 2, 0) / trim.length));
    const use = Math.max(-300, Math.min(300, ms));
    H.syncResult = { ms: use, spread, heard: offs.length, notes: N, hits }; // tests
    // your picks as dots around the note (centre line): see how steady they were
    const strip = h('div.hw-sync-strip', null, h('i.beat'));
    for (const o of offs) {
      const d = h('i.tap');
      d.style.left = `${50 + Math.max(-48, Math.min(48, o / 5))}%`;
      strip.append(d);
    }
    const avg = h('i.avg');
    avg.style.left = `${50 + Math.max(-48, Math.min(48, use / 5))}%`;
    strip.append(avg);
    const ok = h('button.btn.primary', { type: 'button', text: use === 0 ? 'Keep in sync' : `Use ${use > 0 ? '+' : ''}${use} ms` });
    ok.onclick = () => {
      setPref('offsetMs', use);
      did('timing');
      closeSync();
      toast({ title: use ? `Notes now ${Math.abs(use)} ms ${use > 0 ? 'later' : 'earlier'}` : 'Notes in sync', message: 'Only the picture moves; scoring is not affected.' });
    };
    const reset = h('button.btn.ghost', { type: 'button', text: 'Reset to 0' });
    reset.onclick = () => {
      setPref('offsetMs', 0);
      closeSync();
    };
    const steady = spread < 25 ? 'Nice and steady.' : spread < 45 ? 'A bit uneven: try again for a surer result.' : 'Quite uneven: try again, picking just as each note reaches the strings.';
    const said = use === 0 ? 'You play right on the notes: nothing to change.' : `You play ${Math.abs(use)} ms ${use > 0 ? 'after' : 'before'} the notes reach the strings. The notes will move to match how you play. ${steady}`;
    syncBox.append(
      cameo(spread < 25 ? 'event-sync-good' : 'event-timing', { enter: spread < 25 ? 'spin' : 'rise', cls: 'sync-cameo' }) || '',
      h('div.hw-sync-eyebrow', { text: hits !== null ? `Timing check · ${hits} of ${N} notes hit` : 'Timing check' }),
      h('div.hw-sync-big', { text: `${use > 0 ? '+' : ''}${use} ms` }),
      h('p', { text: said }),
      h('div.hw-sync-legend', null, h('span', { text: 'early' }), h('span', { text: 'on the note' }), h('span', { text: 'late' })),
      strip,
      h('div.hw-sync-actions', null, reset, again, ok),
      h('p.fine', { text: `Set now: ${prefs.offsetMs ? `${prefs.offsetMs > 0 ? '+' : ''}${prefs.offsetMs} ms` : '0 ms'}. Afterwards you’re back ${trainSnap && trainSnap.song ? `at ${trainSnap.song.title}` : 'where you were'}.` })
    );
    ok.focus();
  }

  // ------------------------------------------------------------- tones --
  function songToneAt(t) {
    const st = H.tab && H.tab.songTones;
    if (!st) return null;
    let key = st.base;
    for (const c of st.changes) {
      if (c.t <= t + 0.02) key = c.key;
      else break;
    }
    return st.tones.find((x) => x.key === key) || st.tones[0];
  }
  function applyTone() {
    if (!H.tab || !rig.on) return;
    if (H.tab.songTones) rig.prepareTones(H.tab.songTones.tones);
    if(rig.autoSong)rig.dispatchEvent(new Event('song-auto'));
  }
  function followTone(t) {}
  function chooseTone(id) {
    if (H.song) {
      songToneChoice[H.song.id] = id;
      saveToneChoice();
    }
    if (id === 'song') {
      rig.autoSong=true;rig.dispatchEvent(new Event('song-auto'));
      H.toneKey = null;
      if (rig.on) applyTone();
    } else if ((tonelib.list || []).some((t) => t.id === id)) useTone(id); // remembers the slot, like keys 1–9
    else rig.setTone(id);
    renderControls();
  }
  // 4.1.9: the tone menu is its own module (tonemenu.js): keys 1–9, the song's tones, search
  const toneMenuAt = (anchor) =>
    openToneMenu(anchor, {
      kind: H.tab && H.tab.type === 'bass' ? 'bass' : 'guitar',
      songTones: () => (H.tab && H.tab.songTones) || null,
      songToneNow: () => songToneAt(stage.engine.position),
      chooseTone,
      pause: () => stage.engine.playing && stage.toggle(),
    });
  toneBtn.onclick = () => toneMenuAt(toneBtn);
  // 4.35: one line on the quick menu's You page for the tone (and the Loop switcher's side); it opens
  // the same tone menu as the top bar's chip, so the panel stays short
  function toneLine() {
    const np = nowPlayingTone() || {};
    const slot = activeSlot();
    const loop = rig.hasLoopSwitch() ? rig.loopSide() : '';
    const b = h('button.hw-tone-line', { type: 'button', title: 'Pick a tone: your 20 keys, the song’s tones, the Loop switcher', style: { '--gel': np.gel || '#ffb547' } });
    b.append(
      h('span.hw-tl-lbl', { text: 'Tone' }),
      h('b.hw-tl-key', { text: slot > 0 ? slotKey(slot) : '·' }),
      h('span.hw-tl-name', { text: np.name || 'Tone' }),
      loop ? h(`span.hw-tl-loop.${loop}`, { text: `Loop ${loop}` }) : '',
      h('span.hw-tl-more', { text: '›' })
    );
    b.onclick = () => toneMenuAt(b);
    return b;
  }

  // --------------------------------------------------------- quick menu --
  function setMixOpen(on, page = '') {
    if (on) ghost.open(page);
    else ghost.hide(true);
  }
  // 4.2: the tuner, on the quick menu's You page (it was a floating box from the Tools menu).
  // Closed until you open it (U, or its row); it only listens while it's showing.
  const hwTuner = createTuner();
  hwTuner.el.classList.add('hw-tuner');
  let tunerOn = false;
  const tunerSec = h('div.hw-tuner-sec');
  function renderTunerSec() {
    tunerSec.innerHTML = '';
    tunerSec.classList.toggle('open', tunerOn);
    const head = h('button.hw-tuner-head', { type: 'button', 'aria-expanded': String(tunerOn), title: tunerOn ? 'Fold the tuner away (U)' : 'Open the tuner (U)' }, h('span.hw-tuner-ic', { html: icon('tuning') }), h('b', { text: 'Tuner' }), h('kbd', { text: 'U' }), h('span.hw-tuner-chev', { html: icon(tunerOn ? 'chevronUp' : 'chevron') }));
    head.onclick = () => setTunerOpen(!tunerOn);
    tunerSec.append(head);
    if (tunerOn) tunerSec.append(hwTuner.el);
  }
  function setTunerOpen(on) {
    tunerOn = on;
    hearTuner();
    renderTunerSec();
  }
  H.toggleTuner = () => {
    if (ghost.shown && tunerOn && ghost.pages.page === 'you') {
      setTunerOpen(false);
      if (ghost.held) ghost.hide(true); // it only came for the tuner
      return;
    }
    ghost.open('you', true);
    setTunerOpen(true);
    tunerSec.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  /** The tuner only listens while you can see it. */
  function hearTuner() {
    if (tunerOn && H.open && ghost.shown && ghost.pages.page === 'you') hwTuner.show();
    else hwTuner.hide();
  }
  mixBtn.onclick = () => ghost.press();
  const mine = () => (drumming() ? 'drums' : instrument());
  const click = createClickTrack({ engine: stage.engine, beats: () => H.tab && H.tab.beats, tickAt: (at, strong) => pianoSound.tickAt(at, strong) });
  H.click = click; // tests
  const plainSong = () => !!(H.song && (H.song.piece || H.song.riff)); // (sheet music and riffs: nothing to split)
  const ghost = createGhostMenu(root, {
    // a page of its own for what's on: the piano's (the drums could hand over theirs the same way)
    own: () => (keys.active ? keys.menuPage : null),
    songLevel: () => stage.songLevel(),
    setSong: (v) => stage.setSongLevel(v),
    // (on the piano, "yours" is the piano's own volume)
    yours: () => (keys.active ? 'Your piano' : drumming() ? 'Your drums' : instrument() === 'bass' ? 'Your bass' : 'Your guitar'),
    yourLevel: () => (keys.active ? pianoSound.volume : drumming() ? drumSound.volume : rig.knobs.volume ?? 0.7),
    setYours: (v) => (keys.active ? pianoSound.setVolume(v) : drumming() ? drumSound.setVolume(v) : stage.setYou(v)),
    muted: () => (drumming() ? !!drumSound.muted : !keys.active && (!rig.on || !!rig.muted)),
    setMuted: (m) => (drumming() ? drumSound.setMuted(m) : rig.on ? rig.setMuted(m) : guitarBtn.click()),
    canMute: () => !keys.active,
    level: (which) => (which === 'song' ? Math.sqrt(stage.engine.masterLevel ? stage.engine.masterLevel() : 0) * 1.4 : !keys.active && !drumming() && rig.on ? Math.sqrt((rig.levels() || {}).output || 0) * 1.5 : 0),
    /** The recording's own instruments; or, while it isn't split, what to say about that. */
    parts() {
      const list = plainSong() ? [] : stage.stems().map((name) => ({
        id: name,
        name: name === 'piano' ? 'Keys' : stage.label(name),
        color: stage.gel(name),
        get: () => stage.engine.tracks[stage.trackIndex(name)] || {},
        set: (o) => stage.setStem(name, o),
        level: () => stage.engine.level(stage.trackIndex(name)) * 2.6,
      }));
      if (list.length || plainSong() || !H.song) return { list };
      const st = splitNow();
      if (st.state === 'queued' || st.state === 'running') return { list, note: splitText(st), pct: st.state === 'running' ? Math.max(2, Math.round((st.progress || 0) * 100)) : 0 };
      return { list, note: 'Split this song to set the drums, bass, vocals and guitar separately.', pct: null, split: stage.requestStems ? () => stage.requestStems() : null };
    },
    speakers: () => mixer.setOpen(true),
    speed: () => stage.engine.speed || 1,
    setSpeed: (v) => { stage.engine.setSpeed(v); if (v < 1) did('slow'); },
    speedMin: MIN_SPEED,
    speedMax: MAX_SPEED,
    sections() {
      const secs = (H.tab && H.tab.sections) || [];
      const r = loopSections(rep.loop);
      return secs.length < 2 ? [] : secs.map((x, i) => {
        const isOn = !!r && i >= r[0] && i <= r[1];
        return { label: secLabel(i), on: isOn, flip: () => (isOn ? rep.stop() : repeatSections(i, i)) };
      });
    },
    /** Easy to Expert: the piano's and the drums' (guitar songs have one level). */
    levels() {
      if (keys.active) return { now: keys.level(), list: Object.entries(KEYS_LEVELS).map(([id, l]) => ({ id, name: l.name, title: l.hint })), set: (id) => keys.control('level', id) };
      if (drumming()) return { now: drums.level(), list: DRUM_LEVELS.map((l) => ({ id: l.id, name: l.name, title: l.hint })), set: (id) => drums.setPref('level', id) };
      return null;
    },
    click: () => click.on,
    flipClick: () => click.turn(!click.on),
    scored: () => !!prefs.detect,
    flipScore: () => setPref('detect', !prefs.detect),
    attack: { can: () => !aside(), on: () => extras.attacking(), flip: () => extras.attack() },
    clip: { on: () => extras.recording(), flip: () => extras.record() },
    /** What you can play in this song, and what you're on. */
    playing() {
      const s = (H.song && state.songs.get(H.song.id)) || H.song;
      const at = sing.karaoke ? 'voice' : keys.active ? 'piano' : drumming() ? 'drums' : typeOf(H.tab);
      const has = (k) => (H.parts || []).some((p) => typeOf(p) === k);
      const NAMES = { lead: 'Lead', rhythm: 'Rhythm', bass: 'Bass', piano: 'Piano', drums: 'Drums' };
      return {
        parts: INSTRUMENTS.filter(([k]) => NAMES[k]).map(([k, , , ic]) => ({ name: NAMES[k], icon: ic, on: at === k, ok: k === 'piano' || k === 'drums' ? !!s && canPlay(s, k) : has(k), pick: () => at !== k && choose({ i: k }) })),
        words: !voiceBtn.disabled,
        singing: !sing.karaoke && sing.active,
      };
    },
    flipSing: () => !voiceBtn.disabled && !sing.karaoke && voiceBtn.click(),
    youRows() {
      renderTunerSec();
      if (!aside()) renderDropBox();
      return aside() ? [tunerSec] : [toneLine(), tunerSec, dropBox];
    },
    lookRows,
    timing: () => openSync(),
    goTo: () => openJump(),
    allSettings: () => import('./dialogs.js').then((m) => m.settings()),
    /** What a page shows that can change from outside it. */
    key(page) {
      const song = H.song && H.song.id;
      if (page === 'sound') {
        const st = splitNow();
        return [song, mine(), keys.active, stage.stems().map((n) => [n, !!(stage.engine.tracks[stage.trackIndex(n)] || {}).solo]).join(), stage.stems().length ? '' : `${st.state}${Math.round((st.progress || 0) * 100)}${splitText(st)}`].join('|');
      }
      if (page === 'practice') return [song, H.tab && H.tab.id, keys.active ? keys.level() : drumming() ? drums.level() : '', rep.loop ? `${rep.loop.start}-${rep.loop.end}` : '', click.on, prefs.detect, extras.attacking(), extras.recording()].join('|');
      if (page === 'you') {
        const kind = instrument();
        const np = nowPlayingTone() || {};
        return [song, H.tab && H.tab.id, sing.karaoke, keys.active, drumming(), sing.active, voiceBtn.disabled, np.name, np.gel, activeSlot(), rig.hasLoopSwitch() && rig.loopSide(), myTuning(kind), myCents(kind)].join('|');
      }
      return [song, H.lyricLines ? H.lyricLines.length : 0].join('|');
    },
    shows: () => hearTuner(),
    gear: mixBtn,
    rolling: () => !!stage.engine.playing,
    pinned(yes) {
      mixOpen = yes;
      mixBtn.setAttribute('aria-pressed', String(yes));
      syncDropPop();
    },
    changed() {
      mixBtn.setAttribute('aria-expanded', String(ghost.shown));
      hearTuner();
    },
    // never while a check or lesson, the neck view, a menu or a dialog is up (look: worth a proper look round)
    allowed: (look) => H.open && !H.preview && mixer.el.hidden && !H.training && !trainSnap && syncBox.hidden && !neck && !(keys.active && keys.state && keys.state.loading) && !root.classList.contains('hw-quiet')
      && !(look && document.querySelector('.menu[role="menu"], .modal-backdrop, .jumpbox, .popover:not([hidden]), .perf-panel:not([hidden]), .speed-pop, .hw-card:not([hidden])')),
    below: () => (dropPop.hidden || !dropPop.isConnected ? 96 : dropPop.getBoundingClientRect().bottom - root.getBoundingClientRect().top + 12),
  });
  H.ghost = ghost; // tests
  /** How the open song's split is going, in words. */
  function splitText(st) {
    if (st.state === 'queued') return `${splitFirst()}. This song is next.`;
    if (st.state !== 'running') return '';
    const pct = Math.round((st.progress || 0) * 100);
    const left = stemsLeft(st);
    return `${pct ? `Splitting stems · ${pct}%` : stage.stemsStep ? stage.stemsStep(st) : 'Splitting stems…'}${left ? ` · ${left}` : ''}`;
  }
  /** The open song's split, newest news first (the stage may read it a moment later). */
  function splitNow() {
    const song = stage.loadInfo ? stage.loadInfo().song : null;
    return (song && state.stems.get(song.id)) || (stage.stemStatus && stage.stemStatus()) || { state: 'none' };
  }

  // 4.2: string order lives in Settings › Highway; it tells the highway here
  // 4.5: the developer menu's venue tour shows each venue for a moment (nothing is saved)
  window.addEventListener('stagehand:preview-venue', (e) => {
    if (e.detail) H.decorVenue = e.detail;
  });
  window.addEventListener('stagehand:highway-pref', (e) => {
    const d = e.detail || {};
    if (d.key === 'lowTop') setPref('lowTop', !!d.value);
    if (d.key === 'showFps') setPref('showFps', !!d.value); // 4.30: from the graphics settings
    if (['lyrics', 'chordNames', 'fx', 'hitFeel'].includes(d.key)) setPref(d.key, d.value); // from Settings › Highway
    if (d.key === 'venue' && VENUES.some((v) => v.id === d.value)) { setPref('venue', d.value); did('venue'); } // 4.31: from Settings › Highway
  });
  function setPref(k, v) {
    prefs[k] = v;
    if (k === 'venue') { H.decorVenue = v; venueRotation.use(v); }
    if (k === 'offsetMs') prefs.syncChecked = true; // 4.1.6: you've done a timing check
    save();
    if (k === 'detect') resetJudge();
  }

  // ------------------------------------------------- 4.1.6: need a hand? --
  // Missing lots of notes while clearly playing along: offer the timing check
  // (or the tuning check). Once per song each time you open it; sooner the
  // first time through a song; never while you've said not to.
  // 4.1.7 (user: "that happens too often"): at most once per app start, then not for 3 days
  let helpShownNow = false;
  const HELP_REST_MS = 3 * 24 * 3600 * 1000;
  const helpResting = () => helpShownNow || syncAskedNow || (prefs.helpAt && Date.now() - prefs.helpAt < HELP_REST_MS);
  function newWatch() {
    H.watch = new StruggleWatch({ checked: !!prefs.syncChecked });
  }
  function watchNote(e, tg) {
    if (!H.watch || H.training || prefs.struggleOff || !stage.engine.playing || helpResting()) return;
    const st = H.judge && H.judge.state.get(e.id);
    const near = nearestPick(H.judge && H.judge.onsets, tg.t);
    // offsets are in song time: at another speed, turn them into real milliseconds
    const off = st && st.offset !== null && st.offset !== undefined ? st.offset : near;
    H.watch.add({ hit: e.hit, tried: e.hit || near !== null, offset: off === null || off === undefined ? off : off / (stage.engine.speed || 1) });
    if (!syncBox.hidden) return;
    const v = H.watch.verdict();
    if (v) offerHelp(v);
  }
  function offerHelp(v) {
    helpShownNow = true;
    setPref('helpAt', Date.now());
    const kind = instrument() === 'bass' ? 'bass' : 'guitar';
    const timing = { label: 'Timing check', onClick: () => openSync() };
    const tune = { label: 'Check my tuning', onClick: () => H.tab && tuningGuide({ ...H.tab, type: kind === 'bass' ? 'bass' : H.tab.type }, H.song, stage.engine) };
    const never = { label: 'Don’t ask again', onClick: () => setPref('struggleOff', true) };
    // the other calibration: strum hard for 4 seconds and Stagehand sets your input level
    const level = {
      label: 'Set input level',
      onClick: async () => {
        if (stage.engine.playing) stage.toggle();
        toast({ title: 'Strum hard for 4 seconds', message: 'As hard as you play. Stagehand sets your input level.', kind: 'info', timeout: 4500 });
        const r = await rig.calibrate(4).catch(() => null);
        toast(r ? { title: 'Input level set', message: `Your hardest strum peaked at ${Math.round(r.peakDb)} dB. Press Space to carry on.`, kind: 'ok' } : { title: 'Didn’t hear anything', message: 'Check the cable is plugged in, then try again and strum hard.', kind: 'info' });
      },
    };
    const way = v.ms > 0 ? 'late' : 'early';
    if (v.why === 'timing')
      toast({
        title: 'Notes not counting?',
        message: Math.abs(v.ms) >= 55 ? `You’re playing about ${Math.abs(v.ms)} ms ${way}. A 30-second timing check fixes that.` : 'A 30-second timing check, or setting your input level, usually fixes it.',
        kind: 'info',
        timeout: 15000,
        actions: [timing, level, never],
      });
    else
      toast({
        title: 'Notes not counting?',
        message: `Check your ${kind} is in tune for this song, or set your input level.`,
        kind: 'info',
        timeout: 15000,
        actions: [tune, level, never],
      });
  }

  // ------------------------------------------------------------ opening --
  async function open(song) {
    if (!song) return toast({ title: 'Pick a song first', message: 'Double-click a song, then open the highway.', kind: 'info' });
    H.open = true;
    H.openedAt = performance.now();
    root.hidden = false;
    document.getElementById('app').classList.add('under-highway');
    api.app.fullscreen(true).catch(() => {});
    H.cam.ready = false;
    // what it opens as is known before its notes are read, so nothing starts and stops again
    playingAs(isRiff(song) ? { i: typeOf(H.song && H.song.id === song.id && H.tab) } : state.karaokeNext === song.id ? { i: 'voice' } : state.modeNext && state.modeNext.id === song.id ? pickOf(state.modeNext) : null);
    if (!H.song || H.song.id !== song.id || !H.tab) await loadSong(song);
    else applyPlayAlong();
    resize();
    H.clock = stage.engine.position;
    H.last = performance.now();
    H.prevBest = H.song && state.best ? { ...(state.best[H.song.id] || {}) } : null;
    sing.setBest(H.prevBest);
    sing.setOpen(true);
    keys.setBest(H.prevBest ? H.prevBest.keys : undefined);
    keys.setOpen(true);
    drums.setBest(H.prevBest ? H.prevBest.drums : undefined);
    drums.setOpen(true);
    // opened from the Karaoke page: the words only, for this visit
    if (state.karaokeNext) {
      const want = state.karaokeNext === song.id;
      state.karaokeNext = null;
      if (want) (keys.turn(false), drums.turn(false), sing.setKaraoke(true) || toast({ title: 'No words to sing', message: 'This song has no lyrics in it.', kind: 'info' }));
    }
    // 4.18: opened from a "play it on…" button somewhere else in Stagehand
    if (state.modeNext) {
      const m = state.modeNext;
      state.modeNext = null;
      if (m.id === song.id) {
        const p = m.part ? (H.parts || []).find((x) => !x.bonus && (x.type === m.part || (m.part === 'lead' && x.type === 'combo'))) : null;
        playAs(m.mode, p ? p.id : null, m.vocals);
      }
    }
    wasAside = aside();
    paintModes();
    newWatch();
    hideCard();
    resetJudge();
    renderControls();
    renderStatus();
    loop();
    setTimeout(() => H.open && H.tab && maybeFirstSync(), 700);
  }

  function close() {
    const mode = keys.active ? keys : drumming() ? drums : null;
    if (mode && H.song && stage.engine.duration) {
      const easier = () => (mode === keys ? keys.control('level', 'easy') : drums.setPref('level', 'easy'));
      const left = { done: stage.engine.position / stage.engine.duration, level: mode.level(), easier };
      import('./clues.js').then((c) => c.leftSong(left)).catch(() => {});
    }
    prefs.watch = false; // (you came back to play)
    if (neck) neck.close();
    closeTraining();
    H.open = false;
    playingAs(null);
    mixer.setOpen(false);
    ghost.hide(true);
    click.stop();
    sing.setOpen(false);
    keys.setOpen(false);
    drums.setOpen(false);
    extras.close();
    hwTuner.hide();
    tunerOn = false;
    practiceCheckpoint();
    dropFluid();
    visuals.drop();
    root.hidden = true;
    cancelAnimationFrame(H.raf);
    H.raf = 0;
    wake();
    document.getElementById('app').classList.remove('under-highway');
    api.app.fullscreen(false).catch(() => {});
    stage.onHighwayClosed && stage.onHighwayClosed();
  }

  async function loadSong(song, partId) {
    // Only the newest request may fill the highway: a slow answer for an older song
    // (or part) must never put its notes under the new song's title.
    const token = (H.loadToken = (H.loadToken || 0) + 1);
    H.decorVenue = venueRotation.forSong(song.id, {
      enabled: !!appearance().rotateVenues,
      eligible: VENUES.filter(v => v.photo && !venueLock(v.id)).map(v => v.id),
      fallback: VENUE_ALIAS[prefs.venue] || prefs.venue || 'warehouse',
    });
    // 4.5: a venue that's locked now (a progression reset) falls back to the warehouse
    if (venueLock(H.decorVenue)) H.decorVenue = 'warehouse';
    if (isRiff(song)) playingAs({ i: 'lead' }); // never on the drums or the piano, whatever you last picked
    else if (isRiff(H.song) && H.open) playingAs(null);
    if (prefs.watch && H.song && H.song.id !== song.id) prefs.watch = false; // (each song is played until you say you're watching)
    H.song = song;
    root.classList.toggle('hw-piece', !!song.piece); // 4.61: sheet music: only the piano shows (no guitar parts, no singing)
    H.tab = null;
    H.targets = [];
    H.judge = null;
    H.lyricLines = [];
    showMsg(`Reading ${song.title || 'the part'}…`);
    try {
      const parts = await api.tab.list(song.id);
      if (token !== H.loadToken) return;
      H.parts = parts;
      const want = partId || pickPart();
      if (!want) throw new Error('This song has no guitar or bass part.');
      const tab = await api.tab.load(song.id, want);
      if (token !== H.loadToken) return;
      H.tab = tab;
      if (isRiff(song)) playingAs({ i: typeOf(tab) });
      if (!song.piece) {
        prefs.part = H.tab.type === 'combo' ? 'lead' : H.tab.type;
        save();
      }
      rig.setSongTuning(H.tab.tuning, instrument(), H.tab.cents || 0); // 4.3: this song's pitch, not the last one's
      rig.setTempoFromBeats(H.tab.beats); // 4.20: Invader's Sync follows the song's beat
      H.scoringShift=tuneShift.st=rig.dropAmount();
      H.targets = buildTargets(H.tab);
      H.lyricLines = lyricLines(H.tab.lyrics, { written: !!song.piece });
      sing.setSong(song, song.piece ? [] : H.tab.lyrics || []);
      keys.setSong(song);
      drums.setSong(song);
      paintModes();
      showMsg(null);
      applyPlayAlong();
      resetJudge();
      H.toneKey = null;
      applyTone();
    } catch (err) {
      if (token !== H.loadToken) return;
      showMsg(`Couldn’t read the part for ${song.title || 'this song'}: ${err.message}`);
    }
    renderControls();
    renderStatus();
  }

  let waitCard = null;
  let loadingCard = false;
  function dropWaitCard() {
    if (!waitCard) return;
    waitCard.destroy();
    waitCard = null;
    statusBox.dataset.key = '';
    statusBox.replaceChildren();
  }

  /** Is this song on the piano, or about to open there? */
  function onPiano(id) {
    if (state.modeNext && state.modeNext.id === id) return state.modeNext.mode === 'piano';
    return keys.songId === id ? keys.active : want().i === 'piano';
  }
  /** The panel in the middle when the song can't play yet, and why. */
  function renderStatus() {
    sing.look(); // (its card waits while the splitter's is up)
    const info = stage.loadInfo ? stage.loadInfo() : null;
    if (!H.open || !info || !info.song || H.training) {
      statusBox.hidden = true;
      dropWaitCard();
      keys.split(null);
      return;
    }
    if (!info.deciding) drums.split(info.waiting || info.coming || null, !!info.waiting);
    // on the piano there's one card, the piano's own, from the first moment: it shows the stems too
    // (also when the piano was picked later and the song had to be split for it)
    const stems = info.waiting || (keys.songId === info.song.id && keys.state.stemsFirst ? info.coming : null);
    const mine = stems && onPiano(info.song.id);
    keys.split(mine && keys.songId === info.song.id ? stems : null);
    if (mine || (info.phase === 'loading' && keys.songId === info.song.id && keys.active && keys.state.loading)) {
      dropWaitCard();
      statusBox.hidden = true;
      statusBox.dataset.key = '';
      return;
    }
    const title = esc(info.song.title || 'this song');
    let html = '';
    let key = '';
    // (split before, its stems are only being opened: still “Opening”, never the splitter's card)
    if (info.phase === 'loading' || (info.phase === 'ready' && (info.deciding || (info.waiting && !info.split)))) {
      key = `loading:${info.song.id}:${info.note || ''}`;
      html = `<div class="hw-st-box"><span class="hw-st-spin"></span><b>Opening ${title}…</b><span>${esc(info.note || 'Getting the song audio ready.')}</span></div>`;
    } else if (info.phase === 'error') {
      key = `error:${info.song.id}:${info.error}`;
      html = `<div class="hw-st-box bad"><b>${title} didn’t open</b><span>${esc(info.error || 'Something went wrong.')}</span><div class="hw-st-acts">${info.code === 'AUDIO_NO_GAME' ? '<button type="button" class="btn small primary" data-act="game">Find my Rocksmith folder</button>' : ''}<button type="button" class="btn small${info.code === 'AUDIO_NO_GAME' ? ' ghost' : ' primary'}" data-act="retry">Try again</button>${info.prev ? `<button type="button" class="btn small ghost" data-act="prev">Back to ${esc(info.prev.title)}</button>` : ''}</div></div>`;
    } else if (info.waiting && (waitCard || unmixerReady())) {
      // after 4.26.0: the Unmixer card (the user's animation) while the song waits for its stems
      if (!waitCard || waitCard.jobKey !== info.waitId || !statusBox.contains(waitCard.el)) {
        dropWaitCard();
        waitCard = stemCard({ song: info.song, jobKey: info.waitId, onPlay: () => stage.playNow() });
        if (waitCard) {
          statusBox.dataset.key = `unmixer:${info.waitId}`;
          statusBox.replaceChildren(h('div.hw-st-unmixer', null, waitCard.el));
        }
      }
      if (waitCard) {
        waitCard.feed(info.waiting);
        statusBox.hidden = false;
        return;
      }
    } else if (info.waiting) {
      if (!loadingCard) {
        loadingCard = true;
        loadUnmixer().then((ok) => ok && renderStatus());
      }
      const st = info.waiting;
      const pct = st.state === 'ready' ? 100 : Math.round((st.progress || 0) * 100);
      const left = stemsLeft(st);
      const what = (st.state === 'ready' ? 'Loading the stems' : st.state === 'queued' ? 'Waiting to split the stems' : pct ? `Splitting the stems · ${pct}%` : stage.stemsStep ? stage.stemsStep(st) : 'Splitting the stems…') + (left ? ` · ${left}` : '');
      key = `wait:${info.song.id}:${st.state}`;
      // 4.12: waiting in line says which song is split first, and how far it has got
      const sub = st.state === 'queued' ? `${esc(splitFirst())}. ${title} is next.` : `${title} starts by itself as soon as its stems are ready.`;
      if (statusBox.dataset.key === key && (st.state === 'running' || st.state === 'queued')) {
        const b = statusBox.querySelector('b');
        if (b) b.textContent = what;
        const sp = statusBox.querySelector('.hw-st-box > span');
        if (sp && sp.innerHTML !== sub) sp.innerHTML = sub;
        const bar = statusBox.querySelector('.hw-st-bar > i');
        if (bar) bar.style.width = `${Math.max(2, pct)}%`;
        statusBox.hidden = false;
        return;
      }
      html = `<div class="hw-st-box"><b>${what}</b><span>${sub}</span><div class="hw-st-bar"><i style="width:${Math.max(2, pct)}%"></i></div><div class="hw-st-acts"><button type="button" class="btn small" data-act="now">Play now with the full mix</button></div></div>`;
    }
    dropWaitCard();
    if (!html) {
      statusBox.hidden = true;
      statusBox.dataset.key = '';
      return;
    }
    if (statusBox.dataset.key !== key) {
      statusBox.dataset.key = key;
      statusBox.innerHTML = html;
    }
    statusBox.hidden = false;
  }
  statusBox.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'retry') stage.retry();
    else if (b.dataset.act === 'game') stage.findGameThenRetry();
    else if (b.dataset.act === 'prev') stage.backToPrevious();
    else if (b.dataset.act === 'now') stage.playNow();
  };
  on('stage-phase', () => renderStatus());
  on('stems-update', () => H.open && renderStatus());
  on('stems-tick', () => H.open && renderStatus()); // (the time left counts down)

  function pickPart() {
    const i = want().i;
    const kind = ['lead', 'rhythm', 'bass'].includes(i) ? i : guitarPart();
    const p = H.parts.find((x) => x.type === kind && !x.bonus) || H.parts.find((x) => x.type === kind) || (kind === 'lead' ? H.parts.find((x) => x.type === 'combo') : null) || H.parts[0];
    return p && p.id;
  }

  function showMsg(text) {
    msg.hidden = !text;
    msg.textContent = text || '';
  }

  /** Gems and chords for drawing, with a flag for repeated chords (drawn as a frame only, like Rocksmith). */
  /** The capo this song wants as you play it now ({ id, capo, kind }), or null when it isn't a guitar's business. */
  function capoWant() {
    if (!H.open || H.preview || H.training || trainSnap || aside() || prefs.watch || !H.song || H.song.piece || isRiff(H.song)) return null;
    const kind = instrument();
    if (H.tab) return { id: H.song.id, capo: H.tab.capo > 0 ? H.tab.capo : 0, kind };
    const c = capoOf(state.songs.get(H.song.id) || H.song); // (its notes are still being read)
    return c ? { id: H.song.id, capo: c.fret, kind } : null;
  }
  /** 4.74: a chord with a capo on: the shape your hand makes and the chord you hear. */
  const shapeOf = (tab, i) => {
    const c = tab.chords[i];
    return c.capo !== undefined ? c.capo : (c.capo = capoChord(c.name, c.frets, tab));
  };
  function buildTargets(tab) {
    H.cap = tab.capo > 0 ? tab.capo : 0;
    markCapo(tab, prefs.capoCount);
    const t = targetsFromTab(tab);
    let prev = null;
    for (const x of t) {
      if (x.kind === 'chord' || (x.kind === 'mute' && x.notes.length > 1)) {
        const shape = (tab.handShapes || []).find((hs) => hs.start <= x.t + 0.001 && x.t < hs.end - 0.001);
        x.repeat = isChordRepeat(prev, x, !!shape && prev?.shape === shape);
        x.shape = shape;
        x.name = x.chord !== undefined && tab.chords[x.chord] ? tab.chords[x.chord].name : '';
        if (tab.capo && x.chord !== undefined && tab.chords[x.chord]) x.capo = shapeOf(tab, x.chord);
        prev = x;
      } else if (x.notes.length === 1) prev = null;
    }
    // your own parts and riffs: a spot Stagehand wasn't sure of isn't scored until you've checked it
    if (tab.mine) {
      const unsureAt = new Set((tab.chordEvents || []).filter((c) => c.unsure).map((c) => c.t));
      for (const x of t) if (x.notes.some((n) => n.unsure) || (x.notes.length > 1 && unsureAt.has(x.t))) x.unsure = true;
    }
    H.sustainEnds = sustainIndex(t);
    linkChains(t); // a picked note's gem shows the bends and vibrato of the notes held on from it
    markRakes(t);
    return t;
  }

  function updateLyrics(t) {
    const L = H.lyricLines || [];
    if (lyricStage.lines !== L) lyricStage.set(L);
    root.classList.toggle('hw-worded', prefs.lyrics !== false && L.length > 0 && !sing.active); // (the Ghost Piano leaves room for them)
    lyricStage.update(t, prefs.lyrics !== false && !sing.active && !(keys.active && keys.state.loading) && !(drumming() && drums.loading), (H.preview ? H.preview.engine : stage.engine).speed); // (Sing has its own words; the wait card needs the room)
  }

  function instrument() {
    return H.tab && H.tab.type === 'bass' ? 'bass' : 'guitar';
  }

  function applyPlayAlong() {
    const on = H.open && !prefs.watch && (prefs.playAlong ?? true) && stage.stems().length > 0 && H.tab; // watching: hear the whole song
    stage.engine.setPlayAlong(on ? (drumming() ? 'drums' : instrument()) : null);
    if (on) stage.setMode('stems');
  }

  // The Drop changes what pitches you play: re-aim the scoring here too.
  rig.addEventListener('drop', () => {
    if (!H.tab) return;
    const shift=rig.dropAmount();
    if(H.scoringShift===shift)return;
    H.scoringShift=shift;
    tuneShift.st = shift;
    H.targets = buildTargets(H.tab);
    resetJudge();
  });

  // ------------------------------------------------------------ scoring --
  const analyzer = { an: null, on: null, buf: new Float32Array(8192) };
  function resetJudge() {
    const scored = H.targets.filter((x) => !x.unsure);
    H.judge = scored.length ? new Judge(scored) : null;
    practiceCheckpoint();
    if (H.judge) {
      H.judge.reset(stage.engine.position);
      H.judge.next = lower(H.judge.targets, stage.engine.position - H.judge.early);
    }
    analyzer.an = new Analyzer(rig.sampleRate);
    analyzer.on = new OnsetTracker();
    // 4.60: hears how each note is played (bends, vibrato, how long it rings …): technique.js
    H.ear = H.targets.length ? new TechniqueEar(H.targets, { shift: instrumentShift.st }) : null;
    H.words = [];
    clearHits();
    H.lands = [];
    H.landNext = undefined;
  }
  /** Nothing hit yet: the lights, and the hits shown before they were scored. */
  function clearHits() {
    H.bursts = [];
    H.hits = [];
    H.misses = [];
    H.shownHit.clear();
  }

  function listen(songT) {
    if (prefs.watch && !H.training && rig.on && stage.engine.playing && !aside()) hearWatching(songT);
    if (!H.judge || !scoreOn() || !rig.on || !stage.engine.playing || aside()) return;
    const buf = rig.samples(analyzer.buf);
    if (!buf) return;
    if (!analyzer.an || analyzer.an.sr !== rig.sampleRate) analyzer.an = new Analyzer(rig.sampleRate);
    // What you play reaches us a little after you play it.
    const delay = ((rig.latencyMs || 20) / 1000 + 0.03) * stage.engine.speed;
    const t = songT - delay;
    const f = analyzer.an.frame(buf);
    const onset = analyzer.on.update(t, f);
    H.judge.push(t, f, onset);
    hearHolds(t, f);
    if (H.ear) hearHow(t, buf, f.rms);
    if (H.training && onset === 'attack') trainingPick(t, buf); // the timing check
  }

  /** 4.74: you're watching, but that's you playing along: the sign asks. */
  function hearWatching(t) {
    const buf = rig.samples(analyzer.buf);
    if (!buf) return;
    if (!analyzer.an || analyzer.an.sr !== rig.sampleRate) analyzer.an = new Analyzer(rig.sampleRate);
    if (analyzer.on.update(t, analyzer.an.frame(buf)) === 'attack') watchSign.heard(t);
  }
  on('hands', (kind) => prefs.watch && stage.engine.playing && (kind === 'piano' ? keys.active : kind === 'drums' && drumming()) && watchSign.heard(H.clock, true));

  /** 4.61: a held note's light follows what's heard: steady while it rings, dull once you let go (hitfx.js). */
  const holdHow = { alone: true, bend: 0, shift: 0 };
  let holdAt = 0;
  function hearHolds(t, f) {
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - holdAt) / 1000));
    holdAt = now;
    for (const h of H.hits) {
      const tg = H.targets[h.id];
      if (!tg || h.ring === undefined || t >= h.until || t < tg.t) continue;
      const next = H.targets[h.id + 1];
      holdHow.alone = !next || next.t > t; // another note has come since: the pitch heard may be that one's
      holdHow.bend = maxBend(tg.notes[0]);
      holdHow.shift = instrumentShift.st;
      hearHold(h, tg, f, t, dt, holdHow);
    }
  }

  /** 4.60: how the note was played, and one word about it by your strings: every note a lesson is about, only bends and vibrato in a song. */
  function hearHow(t, buf, rms) {
    H.ear.push(t, { buf, sr: rig.sampleRate, rms, speed: stage.engine.speed || 1 });
    const goals = H.training ? (H.training.lesson && H.training.lesson.lesson.goals) || [] : ['bend', 'vibrato'];
    for (const { spot, res } of H.ear.events.splice(0)) {
      const kind = goals.find((k) => res[k] && res[k].say !== 'good') || goals.find((k) => res[k]);
      if (!kind || !FLASH[kind]) continue;
      H.words.push({ text: FLASH[kind][res[kind].say], good: res[kind].say === 'good', at: performance.now(), s: spot.nt.s, id: spot.id });
    }
  }

  /** Newly judged notes light up (or don't); with no scoring, notes still land with a soft flash. */
  function processEvents(t) {
    const scoring = H.judge && scoreOn() && rig.on;
    if (scoring) {
      // 4.61: a hit shows the moment it's heard right. The score waits until the note's time is up
      // (0.3 s after it), which put the light on the note before the one you were playing.
      const J = H.judge;
      if (J.confirmed && J.confirmed.size) {
        for (let i = J.next; i < J.targets.length && J.targets[i].t < H.clock + J.early; i++) {
          const tg = J.targets[i];
          const r = J.confirmed.get(tg.id);
          if (r && !H.shownHit.has(tg.id) && !J.state.has(tg.id)) {
            H.shownHit.add(tg.id);
            showHit(tg, r.onset && tg.kind !== 'mute' ? (r.onset.t - tg.t) * 1000 : null);
          }
        }
      }
      for (const e of J.events.splice(0)) onJudged(e);
    }
    const T = H.targets;
    if (H.landNext === undefined || H.landNext > T.length || (H.landNext > 0 && T[H.landNext - 1].t > t + 0.05)) H.landNext = lower(T, t);
    while (H.landNext < T.length && T[H.landNext].t <= t) {
      const tg = T[H.landNext++];
      // the backgrounds see every note land, in its string's colour
      if ((H.preview ? H.preview.engine.playing : stage.engine.playing) && t - tg.t < 0.2) for (const n of tg.notes) if (!n.mute && !n.linked) feat.note(n.s, n.f, false);
      // Watch: each note lands as a hit (the same light as playing it), unscored
      if ((prefs.watch || H.preview) && (H.preview ? H.preview.engine.playing : stage.engine.playing) && t - tg.t < 0.2 && !tg.linked) {
        showHit(tg, 0, true);
        continue;
      }
      if ((!scoring || tg.unsure) && (H.preview ? H.preview.engine.playing : stage.engine.playing) && t - tg.t < 0.2) {
        const now = performance.now();
        H.lands.push({ id: tg.id, at: now, until: tg.t + (tg.sus || 0) });
      }
    }
  }

  // ------------------------------------------------------------- render --
  let W = 0;
  let HH = 0;
  let dpr = 1;
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    // 4.23: the highway's own box (smaller than the window when the TV safe area is on)
    W = ((document.documentElement.dataset.safe || H.preview) && root.clientWidth) || window.innerWidth;
    HH = ((document.documentElement.dataset.safe || H.preview) && root.clientHeight) || window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(HH * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${HH}px`;
    if (R3) {
      R3.resize(W, HH, Math.min(dpr, 1.5)); // the 3D picture needs no more than 1.5x on 4K screens (text stays sharp)
      const most = LK.res === 'auto' ? 1.5 : 2; // pixels drawn per screen pixel at most (4.30: more when you pick it)
      if (R3.scale > 1 && Math.min(dpr, 1.5) * R3.scale > most + 1e-6) R3.setScale(LK.res === 'auto' ? 1 : most / Math.min(dpr, 1.5), Math.min(dpr, 1.5)); // moved to a sharper screen
    }
  }
  window.addEventListener('resize', () => H.open && resize());

  // Keeps the highway smooth on slow graphics: if frames take too long, the
  // 3D picture renders at a lower resolution.
  // 4.17: and sharper on fast ones: on an ordinary screen a PC with time to spare draws the picture
  // above its size (up to 1.5x, then shrunk to fit: smoother strings and edges, less shimmer). That is
  // only decided while paused or before the first note, never while you play; if frames then suffer,
  // it steps back down (and never tries that size again this session).
  // 4.73.1: a PC where the extra sharpness made fast songs choppy doesn't get it again for a month
  const SHARP_OFF = 'stagehand.sharpOff';
  const sharpOff = (() => { try { return Date.now() - Number(localStorage.getItem(SHARP_OFF) || 0) < 30 * 864e5; } catch (_) { return false; } })();
  const perf = { noGlow: false, acc: 0, n: 0, since: 0, msAcc: 0, best: Infinity, cap: sharpOff ? 1 : 1.5, want: 0, stalls: 0, manual: false, every: 1, eased: [] };
  const even = createEvenPace();
  H.perfState = perf;
  perfRef = perf;
  refreshLook();
  // 4.29: a new sharpness empties the canvas, so it is put in just before a frame is drawn, never after
  // one (that frame showed empty: a flash as a split finished or Settings opened).
  function setScale(s, ratio) {
    perf.want = s;
    perf.ratio = ratio;
  }
  function applyScale() {
    // 4.30: a new look or effect step goes in here too, before the frame is drawn
    if (lookWant && R3) {
      lookWant = false;
      R3.setLook(LK);
      HX.use(LK);
    }
    if (!perf.want) return;
    if (R3 && perf.want !== R3.scale) R3.setScale(perf.want, perf.ratio);
    perf.want = 0;
  }
  /**
   * 4.73.1: pictures that keep coming late while a song plays (a fast one shows it most). Until now only an average
   * under 38 a second counted, so a song could stay choppy to its end with the picture drawn sharper than it needs.
   */
  function easeOff() {
    const auto = LK.res === 'auto';
    const ratio = Math.min(dpr, 1.5);
    if (perf.gaveUp) return;
    if (perf.soft && even.late > perf.soft * 0.7) {
      // even a softer picture didn't help: something else holds it up, so you get everything back but the extra sharpness
      perf.gaveUp = true;
      visuals.light = 1;
      if (auto) {
        lookBudget = 3;
        refreshLook();
        setScale(1, ratio);
      }
      return;
    }
    const drop = budgetDrop(looks, lookBudget);
    const step = nextEase({ auto, scale: R3.scale, moving: visuals.on && visuals.light === 1, effects: drop >= 0, refresh: even.refresh, late: even.late, every: perf.every, capped: !!LK.fpsCap });
    if (!step) return;
    perf.eased.push(step);
    if (step === 'sharp') {
      perf.cap = 1;
      setScale(1, ratio);
      try { localStorage.setItem(SHARP_OFF, String(Date.now())); } catch (_) {}
    } else if (step === 'background') visuals.light = 0.7;
    else if (step === 'effects') {
      lookBudget = drop;
      perf.drops = 2; // (they stay off: bringing them back would bring the choppiness back)
      refreshLook();
    } else if (step === 'pace') {
      perf.every = 2;
      perf.beat = even.refresh;
      if (auto && lookBudget < 3) {
        // twice the time for each picture now: the effects come back (and go again if it's still too much)
        lookBudget = 3;
        refreshLook();
      }
    } else {
      perf.soft = even.late;
      setScale(0.75, ratio);
    }
  }
  function govern(ms, dt, gap = dt * 1000, behind = 0) {
    if (!R3) return;
    if (!stage.engine.playing) even.clear();
    else if (even.push(gap, behind, ms)) easeOff();
    if (LK.res !== 'auto') return; // 4.30: a sharpness you picked yourself stays as it is
    // a few long frames are the page busy elsewhere (stems loading, a panel being built), not the
    // graphics: they don't count (many in a row, or more than a second and a half of them, do)
    if (dt * 1000 > Math.max(50, perf.best * 4)) {
      const skip = perf.stalls < 10 && (!canDrop || (perf.stallMs || 0) < 1500);
      perf.stalls++;
      perf.stallMs = (perf.stallMs || 0) + gap;
      if (skip) return;
    } else perf.stalls = perf.stallMs = 0;
    // capped: the wait between pictures is on purpose. Otherwise the real wait (up to 250 ms a picture),
    // so a very slow graphics card is noticed within a second or two, not after many slow pictures
    perf.acc += LK.fpsCap ? ms : Math.max(ms, Math.min(gap, 250));
    perf.msAcc += ms;
    perf.n++;
    if (perf.n < 60 && perf.acc < 1200) return;
    const avg = perf.acc / perf.n;
    const cpu = perf.msAcc / perf.n;
    perf.acc = 0;
    perf.msAcc = 0;
    perf.n = 0;
    perf.best = Math.min(perf.best, avg); // about one screen refresh
    const ratio = Math.min(dpr, 1.5);
    const top = Math.min(perf.cap, 1.5 / ratio); // never more than 1.5 pixels per screen pixel
    const calm = !stage.engine.playing || (H.targets && H.targets.length && H.clock < H.targets[0].t - 1.5);
    const drop = avg > 26 ? budgetDrop(looks, lookBudget) : -1;
    if (drop >= 0) {
      // 4.30: too slow: the costliest effects go first (mirror floor, then bloom), sharpness last
      lookBudget = drop;
      perf.drops = (perf.drops || 0) + 1;
      refreshLook();
    } else if (calm && lookBudget < 3 && (perf.drops || 0) < 2 && avg < Math.min(18, perf.best * 1.1) && cpu < 6) {
      // plenty of time again (a busy moment had passed): the effects come back, at most once
      lookBudget = 3;
      refreshLook();
    } else if (avg > 26 && R3.scale > 1) {
      perf.cap = 1;
      setScale(1, ratio);
    } else if (avg > 26 && R3.scale > 0.5) setScale(R3.scale > 0.75 ? 0.75 : 0.5, ratio);
    else if (calm && R3.scale > 1 && avg > perf.best * 1.25) {
      // the sharper picture costs frames: back down a step, and stay there
      perf.cap = R3.scale - 0.25;
      setScale(perf.cap, ratio);
    } else if (calm && R3.scale >= 1 && R3.scale + 0.25 <= top + 1e-6 && avg < Math.min(18, perf.best * 1.1) && cpu < 6) {
      setScale(R3.scale + 0.25, ratio);
    }
    H.perf = { avg, glow: R3.glow, scale: R3.scale, effects: lookBudget };
  }

  // 4.74: while a song waits for its split, nothing is drawn here: the graphics card is the splitter's (the user: “it
  // seemed to go faster if I returned to the main menu”). A small, soft picture of the stage stays behind the card, and
  // the big pictures' memory is handed back. It all returns the moment the stems are in, or you play or open the menu.
  const still = h('canvas.hw-still', { hidden: true, 'aria-hidden': 'true' });
  root.prepend(still);
  function shouldRest(eng) {
    if (H.preview || H.training || neck || eng.playing || !mixer.el.hidden || !H.tab) return false;
    const i = stage.loadInfo ? stage.loadInfo() : null;
    const st = i && ((i.split && i.waiting) || (((keys.active && keys.state.loading) || (drumming() && drums.loading)) && i.coming));
    return !!st && (st.state === 'running' || st.state === 'queued');
  }
  function rest(now) {
    if (now - (H.openedAt || 0) < 1500) return; // (the venue's photo is still on its way)
    applyScale();
    draw(H.vis ?? 0, 0.016);
    still.width = 480;
    still.height = Math.max(1, Math.round((480 * HH) / W));
    const g = still.getContext('2d');
    g.fillStyle = '#0c0a08';
    g.fillRect(0, 0, still.width, still.height);
    try { g.drawImage(glCanvas, 0, 0, still.width, still.height); } catch (_) {}
    still.hidden = false;
    H.resting = { scale: R3.scale };
    R3.setScale(0.1, Math.min(dpr, 1.5));
    draw(H.vis ?? 0, 0.016); // (drawn once this small: the big ones are let go)
    visuals.drop();
    dropFluid();
    root.classList.add('hw-resting');
  }
  function wake() {
    if (!H.resting) return;
    clearTimeout(H.restTimer);
    R3.setScale(H.resting.scale, Math.min(dpr, 1.5));
    H.resting = null;
    H.cam.ready = false;
    H.drawnAt = 0;
    still.hidden = true;
    root.classList.remove('hw-resting');
  }
  const wakeNow = () => H.resting && H.open && !shouldRest(stage.engine) && loop();
  stage.engine.addEventListener('state', wakeNow);
  on('stage-phase', wakeNow);

  function loop() {
    cancelAnimationFrame(H.raf);
    clearTimeout(H.restTimer);
    const step = (now) => {
      if (!H.open) return;
      H.stepStart = performance.now();
      if (shouldRest(stage.engine)) {
        if (!H.resting) rest(now);
        if (H.resting) {
          H.last = H.lastNow = now;
          H.vclock = H.holdAt = H.clock = H.lastClock = stage.engine.position;
          updateHud(H.clock);
          if (keys.active) keys.frame(H.clock, H.clock, false, 1);
          if (drumming()) drums.frame(H.clock, H.clock, false, 1);
          H.restTimer = setTimeout(() => H.open && H.resting && (H.raf = requestAnimationFrame(step)), 200);
          return;
        }
      } else wake();
      const dt = Math.min(0.1, (now - H.last) / 1000);
      H.last = now;
      // The song clock (engine.position) follows the speakers, but it arrives
      // in small uneven steps (audio is handed over in chunks). Drawn as is,
      // fast notes judder. The picture runs on its own smooth clock that
      // advances with real time and is pulled gently onto the song clock
      // (no drift, no added delay); a seek, pause or loop snaps it at once.
      const eng = H.preview ? H.preview.engine : stage.engine; // previewing for the edit screen: its clock
      const raw = eng.position;
      H.clock = raw; // scoring keeps the exact song clock
      const realDt = Math.min(0.25, (now - (H.lastNow || now)) / 1000);
      H.lastNow = now;
      // 4.29: after a start or a jump the song clock waits for the sound to reach the speakers; the
      // picture waits with it (it ran ahead, then snapped back: a hitch as the song started)
      if (!eng.playing || !Number.isFinite(H.vclock) || Math.abs(raw - H.vclock) > 0.2) H.vclock = H.holdAt = raw;
      else if (raw === H.holdAt) H.vclock = raw;
      else {
        H.holdAt = NaN;
        H.vclock += realDt * (eng.speed || 1);
        H.vclock += (raw - H.vclock) * Math.min(1, realDt * 4);
      }
      if (Number.isFinite(H.lastClock) && (raw < H.lastClock - 0.05 || raw - H.lastClock > 0.5)) {
        if (H.judge) {
          H.judge.rewind(raw);
          H.judge.next = lower(H.judge.targets, raw - H.judge.early);
          H.judge.events = []; H.judge.frames = []; H.judge.onsets = [];
        }
        if (H.ear) H.ear.rewind(raw);
        if (H.watch) H.watch.reset();
        H.landNext = lower(H.targets, raw);
        H.lands = [];
        clearHits();
        H.cam.ready = false;
      }
      H.lastClock = H.clock;
      listen(H.clock);

      // your timing nudge: positive shows notes later (they reach the neck later)
      const vis = visualTime(H.vclock, H.training && !H.training.lesson ? 0 : prefs.offsetMs, eng.speed); // the timing check measures from 0; a lesson plays like a song
      H.vis = vis; // lyrics follow the same timing as the notes
      if (H.judge) H.judge.setPace(eng.speed);
      if (H.judge && eng.playing && scoreOn() && rig.on && !aside()) H.judge.tick(H.clock - (((rig.latencyMs || 20) / 1000 + 0.03) * eng.speed));
      processEvents(vis);
      followTone(H.clock);
      applyScale();
      // 4.30: a frame rate cap draws fewer pictures; the song clock, listening and scoring above still run every frame
      // 4.73.1: or every second one of a fast screen's, when it can't keep up with all of them (easeOff)
      const cap = LK.fpsCap;
      const wait = cap ? 1000 / cap - 4 : perf.every > 1 ? perf.beat * 1.5 : 0;
      if (!neck && (!wait || !H.drawnAt || now - H.drawnAt >= wait)) { // the 3D neck view is up: skip the highway's own drawing
        const gap = H.drawnAt ? now - H.drawnAt : 16; // the real wait since the last picture (not capped)
        const ddt = wait && H.drawnAt ? Math.min(0.1, gap / 1000) : dt;
        H.drawnAt = now;
        const f0 = performance.now();
        draw(vis, ddt);
        // 4.30: while the look still has effects to give up, Auto goes by the real wait between pictures
        govern(performance.now() - f0, ddt, canDrop ? gap : ddt * 1000, H.stepStart - now);
      }
      if (prefs.showFps) {
        const ours = performance.now() - (H.stepStart || now);
        H.other = (H.other || 0) * 0.95 + Math.max(0, dt * 1000 - ours) * 0.05;
        H.worst = Math.max((H.worst || 0) * 0.995, dt * 1000);
        H.fpsAcc = (H.fpsAcc || 0) * 0.95 + dt * 0.05;
        if (now - (H.fpsShown || 0) > 250) {
          H.fpsShown = now;
          const tm = H.timing || {};
          fpsBox.textContent = `${Math.round(1 / Math.max(0.001, H.fpsAcc))} fps · worst ${Math.round(H.worst)} ms · ours ${(tm.build + tm.gpu || 0).toFixed(1)} ms (scene ${(tm.build || 0).toFixed(1)}, draw ${(tm.gpu || 0).toFixed(1)}) · waiting ${H.other.toFixed(1)} ms · ${R3 ? Math.round(R3.scale * 100) : 0}% · late ${Math.round(even.late * 100)}%, app busy ${Math.round(even.page * 100)}%${perf.eased.length ? ` · eased ${perf.eased.join(', ')}` : ''} · ${R3 ? R3.gpuName : ''}`;
        }
      }
      if (fpsBox.hidden !== !prefs.showFps) fpsBox.hidden = !prefs.showFps;
      if (now - (H.quietAt || 0) > 250) {
        H.quietAt = now;
        root.classList.toggle('hw-quiet', eng.playing && now - lastInteraction > (ghost.shown ? 5000 : 2500) && !ghost.kept && !mixOpen && !document.querySelector('.menu[role="menu"]') && !root.querySelector(':focus-visible'));
      }
      if (H.capoOf !== H.targets) {
        H.capoOf = H.targets;
        H.capoRun = H.cap && H.tab && !H.training ? shapeRun(H.tab, H.targets, anchorAt) : null;
        capo.reset();
      }
      capo.frame(H.tab, H.capoRun, H.clock);
      updateHud(H.clock);
      ghost.frame();
      if (H.training) click.stop();
      else click.frame();
      const held = !!H.training || (keys.active && keys.state.loading) || (drumming() && drums.loading); // the timing check's own song isn't for singing; a piano part being written has the stage
      sing.hold(held);
      if (sing.active && !held) sing.frame(H.clock, vis, eng.playing, eng.speed || 1);
      if (keys.active && !H.training) keys.frame(H.clock, vis, eng.playing, eng.speed || 1);
      if (drumming()) drums.frame(H.clock, vis, eng.playing, eng.speed || 1);
      H.raf = requestAnimationFrame(step);
    };
    H.raf = requestAnimationFrame(step);
  }

  /** The hand position (anchor) in play at time t. */
  function anchorAt(t) {
    const A = H.tab.anchors || [];
    if (!A.length) return { fret: 1, width: 4 };
    let i = lower(A, t + 0.0001) - 1;
    if (i < 0) i = 0;
    return A[i];
  }

  // ================================================================ 3D ==
  // A real 3D scene on the graphics card (highway3d.js), laid out like
  // Rocksmith 2014 as seen in your own gameplay videos:
  //   x runs along the neck (about a unit per fret), y is height above the
  //   highway floor (each string at its own height, low E on top by default),
  //   z is time ahead (0 = the neck, where you play).
  // The neck stands upright at z = 0 across the bottom of the screen. The
  // floor runs from it to a far vanishing point; your hand position is a lit
  // channel on that floor. Frets are nearly even in width so fret 20 reads
  // as easily as fret 3. Text (fret numbers, chord names, MISS…) is drawn
  // crisp on a 2D layer on top, placed by the 3D camera.
  const RATIO = 0.982; // each fret this much narrower than the one before
  const XF = (f) => (f < 0 ? f : (1 - Math.pow(RATIO, f)) / (1 - RATIO));
  const FX = (x) => (x < 0 ? x : Math.log(Math.max(1e-6, 1 - x * (1 - RATIO))) / Math.log(RATIO));
  const laneC = (f) => (XF(f - 1) + XF(f)) / 2;
  const laneW = (f) => XF(f) - XF(f - 1);
  const INLAYS = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];
  const PAST = 0.14; // seconds a note keeps travelling past the neck toward you, fading
  const CAM_LOOK = 6.5; // a roaming solo stays pulled back, as in your KO clip // seconds of hand positions the camera frames ahead

  const G = {};

  function geometry(t) {
    const n = H.tab.strings;
    G.n = n;
    G.t = t;
    G.L = prefs.ahead;
    G.gy = n === 4 ? 0.36 : 0.27; // height per string (upright neck: every string at z = 0)
    G.hl = 0.14; // the bottom string above the floor
    G.gap = G.gy;
    G.yMid = G.hl + ((n - 1) / 2) * G.gy;
    G.yTop = G.hl + (n - 1) * G.gy;
    G.zs = APPROACH_UNITS * (prefs.flow ?? 1); // world units per song second, never tied to the camera
    G.zF = G.zs * G.L;
  }
  const level = (s) => (prefs.lowTop ? G.n - 1 - s : s);
  const nY = (L) => G.hl + L * G.gy;
  const strH = (s) => nY(level(s));
  const zOf = (time) => approachDepth(time, G.t, prefs.flow ?? 1);
  const anX0 = (an) => XF(an.near ? Math.max(an.fret - 1, Math.min(H.cap, an.fret + 1)) : an.fret - 1); // (by the capo it starts at the capo)
  const anX1 = (an) => XF(an.fret - 1 + (an.width || 4));
  const noteX = (nt, a) => (nt.f === 0 ? (anX0(a) + anX1(a)) / 2 : laneC(nt.f));
  // 4.31: each style's own floor, rails, light and hit effect (hwstyle.js; Classic draws none of it)
  const styleFx = createStyle({ R3, G, XF, zOf, noteX, strH, anchorAt, STRING, anX0, anX1, lower, beats: () => H.tab.beats || [], calm: () => calmMotion() });
  // 4.34: a style with its own graphics (hdstyle.js, styles/<id>.js) draws the floor, notes, strings and
  // effects itself; the usual pieces are still laid out in the same places but not shown (R3.mute)
  const life = createStringLife(R3.THREE); // which strings are awake, and how much of the neck shows
  const steel = createSteel(R3, life); // Classic's own strings
  const HX = createHD(R3, { ratio: RATIO, strings: life.U });
  H.hx = HX; // tests
  drums = H.drums = createDrums({
    root,
    stage,
    R3,
    HX,
    repeat: rep,
    beats: () => H.tab && H.tab.beats,
    watching: () => !!prefs.watch,
    calm: () => calmMotion(),
    onShow: (on) => {
      root.classList.toggle('hw-drums-on', on); // the guitar's own controls leave the bar
      H.cam.ready = false;
      applyPlayAlong();
      asideChanged();
      renderStatus();
    },
  });
  instBox.append(drums.chip);
  if (stage.setGate) stage.setGate(() => drums.holds() || sing.holds() || capo.holds());
  // the kit at the front of the road can be played by touch or mouse too
  root.addEventListener('pointerdown', (e) => {
    if (!H.open || !drumming() || (e.target !== canvas && e.target !== glCanvas) || (e.button && e.pointerType === 'mouse')) return;
    const r = canvas.getBoundingClientRect();
    if (drums.press(e.clientX - r.left, e.clientY - r.top)) e.preventDefault();
  });
  const HF = { t: 0, zs: 16, zFar: 40, zPast: 1, pulse: 0, heat: 0, fxK: 1, motion: true, quality: 2, camX: 0, W: 1, H: 1, vp: 300, vx: 0, bright: 1, own: true, haze: false, neckY: null };
  function hxBegin(t) {
    if (!HX.on) return;
    HF.t = t;
    HF.zs = G.zs;
    HF.zFar = G.zF;
    HF.zPast = G.zs * PAST;
    HF.pulse = G.pulse || 0;
    HF.heat = G.heat || 0;
    HF.fxK = LK.fxK ?? 1;
    HF.motion = !!LK.motion && !calmMotion();
    HF.quality = LK.quality ?? 2;
    HF.camX = G.camX || 0;
    HF.W = R3.W;
    HF.H = R3.H;
    HF.vp = G.vpY || R3.H * 0.4;
    HF.vx = G.vpX || R3.W / 2;
    HF.bright = LK.bright ?? 1;
    HF.own = !!LK.own;
    HF.haze = !!LK.haze && !calmMotion();
    HF.neckY = R3.project(G.camX || 0, G.yTop, 0)[1];
    HX.begin(HF);
  }
  /** How lit each string is by what you just hit (0..1), for a style's own strings. */
  const strGlow = [0, 0, 0, 0, 0, 0, 0, 0];
  function stringGlow(t) {
    strGlow.fill(0);
    const now = performance.now();
    for (const b of H.bursts || []) {
      const k = Math.max(Math.exp(-(now - b.at) / 180), t < b.until ? 0.45 * (b.hit ? b.hit.ring : 1) : 0);
      if (k > strGlow[b.s]) strGlow[b.s] = k;
    }
    return strGlow;
  }

  // ---- camera --
  /** Frets (as lane edges, lo..hi) that the next few seconds of play use. */
  function playRange(t, horizon) {
    const A = H.tab.anchors || [];
    let lo = Infinity;
    let hi = -Infinity;
    const take = (a, b) => {
      lo = Math.min(lo, a);
      hi = Math.max(hi, b);
    };
    const an = anchorAt(t);
    take(an.fret - 1, an.fret - 1 + (an.width || 4));
    for (let i = lower(A, t); i < A.length && A[i].t < t + horizon; i++) take(A[i].fret - 1, A[i].fret - 1 + (A[i].width || 4));
    const T = H.targets;
    for (let i = lower(T, t - 0.2); i < T.length && T[i].t < t + horizon; i++) {
      for (const nt of T[i].notes) {
        if (nt.f > 0) take(nt.f - 1, nt.f);
        const sl = nt.slideTo !== undefined ? nt.slideTo : nt.slideUnpitchTo;
        if (sl > 0) take(sl - 1, sl);
      }
    }
    if (!isFinite(lo)) return { lo: 0, hi: 5 };
    return { lo, hi };
  }

  /** The stretch of neck to show for a range: room each side, at least ~11 frets. */
  function viewFor(r) {
    let lo = r.lo - 1.6;
    let hi = r.hi + 1.4;
    const MIN = H.preview ? 9 : 11;
    if (hi - lo < MIN) {
      const c = (lo + hi) / 2;
      lo = c - MIN / 2;
      hi = c + MIN / 2;
    }
    // 4.74: by the capo it stands where the nut does on any other song, and the frets behind it stay out of the way
    const wall = H.cap && !H.preview ? H.cap - 2.2 : -2.5;
    if (lo < wall) {
      hi += wall - lo;
      lo = wall;
    }
    if (hi > 24.8) {
      lo = Math.max(wall, lo - (hi - 24.8));
      hi = 24.8;
    }
    return { lo, hi };
  }

  const PREVIEW_UP = 0.34;
  const CAM = { fov: 60, yaw: 0.075, neckY: 0.83, fill: 0.88 };
  function camera(t, dt) {
    const c = H.cam;
    const want = viewFor(playRange(t, CAM_LOOK));
    const fr = c.frame;
    if (!fr || !c.ready) c.frame = { ...want, slack: 0 };
    else if (want.lo < fr.lo - 0.05 || want.hi > fr.hi + 0.05) {
      // something coming doesn't fit: take it in now (keep what still fits, so it pans)
      c.frame = { lo: Math.min(want.lo, fr.lo), hi: Math.max(want.hi, fr.hi), slack: 0 };
      if (c.frame.hi - c.frame.lo > want.hi - want.lo + 2.5) c.frame = { ...want, slack: 0 };
    } else if (want.hi - want.lo < (fr.hi - fr.lo) * 0.8) {
      // more room than needed: close in once it has stayed that way a moment
      fr.slack += dt;
      if (fr.slack > 3.5) c.frame = { ...want, slack: 0 };
    } else fr.slack = 0;
    const x0 = XF(c.frame.lo);
    const x1 = XF(c.frame.hi);
    const tx = (x0 + x1) / 2;
    const span = x1 - x0;
    // zoomed right out (a solo roaming the neck) the camera drops a little lower and flatter
    const zoomK0 = Math.max(0, Math.min(1, (span - 9.5) / 9));
    c.zk = c.ready && c.zk !== undefined ? c.zk + (zoomK0 - c.zk) * Math.min(1, dt * 2.5) : zoomK0;
    const zoomK = c.zk;
    // the edit screen looks from higher up: you're reading the notes there, not playing them
    const up = H.preview ? PREVIEW_UP : 0;
    const elev = 0.56 - 0.1 * zoomK + up; // angle from the camera down to the neck
    const pitch = 0.36 - 0.05 * zoomK + up * 0.75; // how far the camera looks down
    const F = HH / 2 / Math.tan(((CAM.fov / 2) * Math.PI) / 180); // focal length in pixels
    const dView = (F * span) / (CAM.fill * W); // depth that fits the span across the screen at the neck
    const td = dView / Math.cos(elev - pitch);
    if (!c.ready) Object.assign(c, { x: tx, d: td, vx: 0, vd: 0, ready: true });
    else {
      // a critically damped glide: quick to pull back, gentle coming in
      const w = td > c.d ? 4.2 : 2.2;
      for (let left = dt; left > 1e-6; left -= 1 / 120) {
        const st = Math.min(left, 1 / 120);
        c.vx += (4.2 * 4.2 * (tx - c.x) - 2 * 4.2 * c.vx) * st;
        c.x += c.vx * st;
        c.vd += (w * w * (td - c.d) - 2 * w * c.vd) * st;
        c.d += c.vd * st;
      }
    }
    const d = c.d;
    const yaw = H.preview ? 0 : CAM.yaw; // the edit screen's strings lie level; when you play:  looking a touch left: the strings fall gently to the right, the highway leans in
    const target = [c.x, G.yMid, 0];
    const ce = Math.cos(elev);
    const pos = [target[0] + d * ce * Math.sin(yaw), target[1] + d * Math.sin(elev), -d * ce * Math.cos(yaw)];
    const look = [pos[0] - Math.sin(yaw) * Math.cos(pitch), pos[1] - Math.sin(pitch), pos[2] + Math.cos(yaw) * Math.cos(pitch)];
    // shift the picture (not the camera) so the neck sits low on the screen
    const neckAt = HH / 2 + F * Math.tan(elev - pitch);
    const dy = HH * (CAM.neckY + 0.04 * zoomK) - neckAt;
    R3.setCamera(pos, look, CAM.fov, 0, dy);
    // keep the gold fret numbers under the neck on screen at any window shape
    const below = R3.project(c.x, -0.25, -0.1);
    const numBottom = below[1] + 8 + Math.min(48, below[2] * 0.42 * laneW(Math.max(1, Math.round(FX(c.x)))));
    if (numBottom > HH - 10) R3.setCamera(pos, look, CAM.fov, 0, dy - (numBottom - (HH - 10)));
    G.camX = c.x;
    G.F = F;
    G.zoomK = zoomK;
    c.f = FX(c.x); // camera centre in frets (tests read this)
    c.px = scaleAt(c.x, G.yMid, 0); // pixels per unit at the neck (tests)
    H.projection = {
      point: (f, s, time) => {
        const p = R3.project(laneC(f), strH(s), zOf(time));
        return [p[0], p[1]];
      },
      neck: (f, s) => {
        const p = R3.project(laneC(f), strH(s), 0);
        return [p[0], p[1]];
      },
    };
  }

  const PX = (x, y, z) => R3.project(x, y, z)[0];
  const PY = (x, y, z) => R3.project(x, y, z)[1];
  const scaleAt = (x, y, z) => R3.project(x, y, z)[2];
  /** Drums: their own camera and road, in the same room with the same look. */
  function drawDrums(t, dt) {
    life.rest();
    steel.hide(); // (coming from the guitar, its last strings lay across the drums)
    drums.road.size(W, HH);
    drums.road.feel = hitFeel(prefs);
    drums.road.look(LK);
    drums.road.camera(performance.now() / 1000);
    G.zF = DRUM_ZF;
    G.camX = 0;
    drawBackdrop(t);
    streakLook(dt);
    drums.draw(t, { pulse: G.pulse, heat: G.heat });
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }
  function draw(t, dt) {
    const tab = H.tab;
    const T0 = performance.now();
    if (!tab) {
      drawBackdrop(t);
      HX.hide();
      R3.begin();
      steel.hide();
      R3.render(40, 1);
      return;
    }
    if (drumming()) return drawDrums(t, dt);
    if (H.warmed !== H.targets) {
      H.warmed = H.targets;
      warmLabels(tab);
    }
    geometry(t);
    camera(t, dt);
    drawBackdrop(t);
    streakLook(dt);
    if (aside()) {
      // karaoke or piano: the stage only, no neck and no guitar notes
      HX.hide();
      R3.begin();
      steel.hide();
      R3.render(G.zF, G.zs * PAST);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
      return;
    }
    const T1 = performance.now();
    const a = anchorAt(t);
    let f0 = 0;
    let f1 = 24;
    while (f0 < 24 && PX(XF(f0 + 1), 0, 0) < -40) f0++;
    while (f1 > 0 && PX(XF(f1 - 1), 0, 0) > W + 40) f1--;
    G.f0 = f0;
    G.f1 = f1;
    R3.begin();
    steel.hide();
    hxBegin(t);
    buildFloor(t, a, f0, f1);
    if (LK.sig.rails !== 'tube') styleFx.ambient(LK, P, a);

    buildNeck(t, a, f0, f1);
    if (H.cap) buildCapo(a);
    drawStreak(a);
    buildApproach(t, a);
    buildNotes(t, a);
    buildLands(t, a);
    buildHits(t, a);
    buildBendGauge(t);
    drawNeckFront(t, a, f0, f1);
    drawLabels();
    drawHitsFront(t, a, dt);
    drawWords();
    if (scopeOn()) scope.draw(H.ear, t, { mine: !H.training.lesson.demo });
    drawFire(a, dt);
    HX.end();
    const T2 = performance.now();
    R3.render(G.zF, G.zs * PAST);
    const T3 = performance.now();
    const T4 = T3;
    const k = 0.9;
    const tm = (H.timing = H.timing || { venue: 0, build: 0, gpu: 0, text: 0 });
    tm.venue = tm.venue * k + (T1 - T0) * (1 - k);
    tm.build = tm.build * k + (T2 - T1) * (1 - k);
    tm.gpu = tm.gpu * k + (T3 - T2) * (1 - k);
    tm.text = tm.text * k + (T4 - T3) * (1 - k);
  }

  // labels gathered while building the scene, drawn on the 2D layer afterwards
  const labels = [];
  function label(text, x, y, z, opts) {
    labels.push({ text, x, y, z, ...opts });
  }
  // Text and badges: drawn once into images in a texture on the graphics
  // card (R3.text), then placed as flat quads each frame. Nothing is painted
  // on the processor while you play.
  const GB = 64; // base size the images are drawn at
  const measureCtx = document.createElement('canvas').getContext('2d');
  function glyph(text, style, weight) {
    const key = `${text}|${style}|${weight}`;
    const have = R3.text.items.get(key); // drawn already: no font set or text measured again
    if (have) return have;
    const font = `${weight} ${GB}px ${FONT}`;
    measureCtx.font = font;
    const tw = measureCtx.measureText(text).width;
    const pill = style.startsWith('pill:');
    const disc = style === 'disc';
    const pad = style === 'glow' || style.startsWith('streak') ? 24 : pill ? 4 : 12;
    let w = Math.ceil(tw) + pad * 2 + (pill ? GB * 0.9 : 0);
    let hgt = GB + pad * 2;
    if (disc) w = hgt = GB * 1.4 + 8;
    return R3.text.image(key, w, hgt, (g, W2, H2) => {
      g.font = font;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const cx = W2 / 2;
      const cy = H2 / 2 + 3;
      if (disc) {
        g.beginPath();
        g.arc(cx, H2 / 2, GB * 0.66, 0, Math.PI * 2);
        g.fillStyle = 'rgba(245, 250, 255, 0.95)';
        g.fill();
        g.fillStyle = '#20252c';
        g.fillText(text, cx, cy);
        return;
      }
      if (pill) {
        rr(g, 2, H2 / 2 - GB * 0.62, W2 - 4, GB * 1.24, GB * 0.62);
        g.fillStyle = 'rgba(8, 12, 22, 0.85)';
        g.fill();
        g.fillStyle = style.slice(5);
        g.fillText(text, cx, cy);
        return;
      }
      if (style === 'plain') {
        g.fillStyle = 'rgba(90, 200, 205, 0.7)';
        g.fillText(text, cx, cy);
        return;
      }
      const grad = (a, b) => {
        const gr = g.createLinearGradient(0, cy - GB / 2, 0, cy + GB / 2);
        gr.addColorStop(0, a);
        gr.addColorStop(1, b);
        return gr;
      };
      if (style === 'glow') {
        g.shadowColor = 'rgba(255, 170, 30, 0.6)';
        g.shadowBlur = 16;
        g.fillStyle = grad('#ffe08a', '#f0a020');
        g.fillText(text, cx, cy);
        return;
      }
      g.lineJoin = 'round';
      g.lineWidth = GB * (style.startsWith('streak') ? 0.12 : 0.16);
      g.strokeStyle = 'rgba(5, 8, 15, 0.85)';
      g.strokeText(text, cx, cy);
      if (style === 'gold') g.fillStyle = grad('#ffe9a8', '#f3a51f');
      else if (style === 'capo') g.fillStyle = grad('#ffdcc2', '#ff8a45');
      else if (style === 'grey') g.fillStyle = grad('#a0a4b4', '#6a6f82');
      else if (style === 'chord') g.fillStyle = grad('#ffffff', '#c9d2e6');
      else if (style === 'streakHot' || style === 'streakCool') {
        g.shadowColor = style === 'streakHot' ? '#ff7a1f' : '#4fe3ff';
        g.shadowBlur = 18;
        g.fillStyle = style === 'streakHot' ? grad('#fff3b0', '#ff6a1f') : grad('#ffffff', '#7fe8ff');
      } else g.fillStyle = style;
      g.fillText(text, cx, cy);
    });
  }
  const WHITE = [1, 1, 1, 1];
  const tint = (a) => (a >= 0.999 ? WHITE : [1, 1, 1, a]);
  /** Text at (x, y) screen pixels, fs tall; base 'middle' | 'top' | 'bottom'; align 'center' | 'left' | 'right'. */
  function txt(text, style, weight, x, y, fs, base = 'middle', alpha = 1, align = 'center') {
    if (alpha <= 0.01 || fs < 4) return;
    const gi = glyph(text, style, weight);
    const k = fs / GB;
    const dw = gi.w * k;
    const dh = gi.h * k;
    const top = base === 'top' ? y - dh * 0.18 : base === 'bottom' ? y - dh * 0.82 : y - dh / 2;
    const left = align === 'left' ? x : align === 'right' ? x - dw : x - dw / 2;
    R3.text.quad(gi, left, top, dw, dh, tint(alpha));
  }
  const blit = (text, style, weight, x, y, fs, base = 'middle') => txt(text, style, weight, x, y, fs, base);
  /** A number that keeps changing, right-aligned at x: put together from the ten digits, so a new one is never a new picture. */
  function count(n, style, weight, x, y, fs) {
    const s = String(n);
    for (let i = s.length - 1; i >= 0; i--) {
      txt(s[i], style, weight, x, y, fs, 'bottom', 1, 'right');
      x -= ((glyph(s[i], style, weight).w - 48) * fs) / GB; // (48: the room round a streak digit, for its glow)
    }
  }
  /**
   * 4.73.1: every label a song needs, drawn before it starts. A chord name or fret number used to be drawn and sent to
   * the graphics card the moment it first showed, and the streak's number on every hit: a hitch each time, most of
   * all in fast songs and songs with many chords.
   */
  function warmLabels(tab) {
    if (R3.text.used > 0.3 && !stage.engine.playing) R3.text.fresh(); // the last song's labels make room
    const frets = new Set(INLAYS);
    const names = new Set();
    const bends = new Set();
    for (const tg of H.targets || []) {
      if (tg.kind === 'chord' && tg.name) names.add(tg.name);
      for (const nt of tg.notes) {
        frets.add(nt.f);
        const b = maxBend(nt);
        if (b > 0.25) bends.add(bendLabel(b));
      }
    }
    for (const a of tab.anchors || []) for (let f = a.fret; f < a.fret + (a.width || 4) && f <= 24; f++) frets.add(f);
    for (const f of frets) {
      const s = String(f);
      for (const [style, w] of [['gold', 900], ['#f4cf75', 800], ['#ffffff', 800], ['glow', 900]]) glyph(s, style, w);
      if (INLAYS.includes(f)) for (const [style, w] of [['plain', 700], ['rgba(90, 210, 220, 0.8)', 800]]) glyph(s, style, w);
    }
    for (let f = 1; f <= 4; f++) glyph(String(f), 'disc', 800);
    if (H.cap) {
      // a capo song: its own numbers and names
      for (const f of frets) if (f > H.cap) (glyph(String(f - H.cap), 'capo', 900), glyph(String(f), 'plain', 700));
      for (const s of ['CAPO', String(H.cap), '×']) glyph(s, 'capo', 900);
      for (const tg of H.targets || []) if (tg.capo && R3.text.used < 0.6) (glyph(tg.capo.shape, 'capo', 900), glyph(`sounds ${tg.capo.sounds}`, '#f4e6cf', 800));
    }
    for (let d = 0; d < 10; d++) for (const style of ['streakCool', 'streakHot']) glyph(String(d), style, 900);
    for (const [s, style, w] of [['IN A ROW', '#aae6ff', 800], ['IN A ROW', '#ffb070', 800], ['ON FIRE', '#ffb070', 800], ['MISS', '#aacdd7', 900], ['EARLY', '#9fe6ff', 900], ['LATE', '#ffd38a', 900], ['×', 'gold', 900], ['×', '#ffffff', 900]]) glyph(s, style, w);
    for (const b of bends) glyph(`↑${b}`, '#fff3d6', 900);
    for (const n of names) {
      if (R3.text.used > 0.75) break; // (the rest when they come: room is kept for them)
      if (prefs.chordNames !== false) glyph(n, 'chord', 900);
      if (prefs.chordLabels) glyph(n, 'pill:#ffffff', 800);
    }
  }

  function drawLabels() {
    for (const l of labels) {
      const [sx, sy, sc, front] = R3.project(l.x, l.y, l.z);
      if (!front) continue;
      const fs = Math.round(Math.max(l.min || 10, Math.min(l.max || 36, (l.size || 0.4) * sc)));
      if (fs < (l.hide || 0)) continue;
      const y = sy + (l.dy || 0) * fs;
      const style = l.pill ? `pill:${l.color || '#ffe2b0'}` : l.capo ? (l.grey ? 'grey' : 'capo') : l.gold ? (l.grey ? 'grey' : 'gold') : l.color || '#ffffff';
      txt(l.text, style, l.weight || 900, sx, y, fs, l.base || 'middle', l.alpha ?? 1);
    }
    labels.length = 0;
  }

  /** Flames off the neck outside your hand position, and the streak badge. */
  function drawFire(a, dt) {
    const yTop = PY(anX0(a), nY(G.n - 1) + 0.3, 0);
    const yBot = PY(anX0(a), -0.25, 0);
    const ha = PX(anX0(a), -0.25, 0);
    const hb = PX(anX1(a), -0.25, 0);
    const n0 = Math.max(0, PX(XF(0), -0.25, 0));
    // the fire is the one thing still drawn in 2D, and only while it burns
    if (G.heat > 0.01 || H.fireOn) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, HH);
      fire.update(Math.min(0.05, dt || 0.016), G.heat, [[n0, ha - 24], [hb + 24, W]], yBot + 2);
      fire.draw(ctx);
      H.fireOn = G.heat > 0.01;
    }
    const streak = streakNow();
    if (streak >= 8 && !mixOpen) { // (the settings panel covers this corner: the glance box takes over, below)
      const hot = G.heat;
      const fs = Math.round(Math.min(40, HH * 0.04) * (1 + 0.08 * G.pulse));
      const x = W - 40;
      const y = Math.min(yTop - 24, HH * 0.62);
      count(streak, hot > 0.5 ? 'streakHot' : 'streakCool', 900, x, y, fs * 1.3);
      txt(hot >= 0.99 ? 'ON FIRE' : 'IN A ROW', hot > 0.5 ? '#ffb070' : '#aae6ff', 800, x, y + fs * 0.35, fs * 0.4, 'middle', 1, 'right');
    }
  }

  // The venue behind the highway, lit by the beat and by how well you're playing.
  const fire = createFire();
  function beatPulse(t) {
    const B = (H.tab && H.tab.beats) || [];
    const i = lower(B, t + 0.0001) - 1;
    if (i < 0 || !stage.engine.playing) return 0;
    const k = Math.max(0, t - B[i].t);
    return Math.exp(-k * (B[i].m >= 0 ? 5 : 7)) * (B[i].m >= 0 ? 1 : 0.65);
  }
  function drawBackdrop(t) {
    const streak = streakNow();
    const want = Math.max(0, Math.min(1, (streak - 8) / 32));
    H.heat = (H.heat || 0) + (want - (H.heat || 0)) * (want < (H.heat || 0) ? 0.08 : 0.03);
    G.heat = prefs.fx ? H.heat : 0;
    G.pulse = beatPulse(t || 0);
    // 4.30: a look with its own room shows that instead of the venue
    const v = LK.own ? null : VENUES.find((x) => x.id === (H.decorVenue || VENUE_ALIAS[prefs.venue] || prefs.venue || 'warehouse'));
    // the picture's floor line goes where the highway's far end meets the floor; it drifts a little with the camera
    const vpY = H.tab && G.zF ? R3.project(G.camX || 0, 0, G.zF * 0.8)[1] : HH * 0.4;
    G.vpY = vpY;
    G.vpX = H.tab && G.zF ? R3.project(G.camX || 0, 0, G.zF * 4)[0] : W / 2;
    R3.setHorizon(vpY, G.vpX);
    R3.venueTop = H.preview ? 0.1 : 0.22; // looking down, the crowd sits near the top edge
    // 4.35.1: a new background shows once it's ready (photo loaded, moving picture built); until then the
    // old one stays. Before, a pick showed a stand-in photo or nothing for a moment, and building the new
    // one stopped the highway (the user's "flickering and lag when selecting").
    const shift = ((G.camX || 0) - 10) / 14;
    const wantId = v ? v.id : 'own';
    const isScene = (x) => !!(x && x.scene);
    const isInk = (x) => !!(x && x.fluid && !x.scene);
    let show = v;
    if (wantId !== H.bgShown) {
      let ready = true;
      if (v?.photo) ready = R3.photoReady(v.photo);
      else if (isScene(v)) ready = !H.open || visuals.ready(v.scene);
      else if (isInk(v) && H.open) {
        fluid.ensure();
        ready = fluid.ready || fluid.failed;
      }
      if (!ready) {
        const old = H.bgShown === 'own' ? null : VENUES.find((x) => x.id === H.bgShown);
        show = old || (H.bgShown === 'own' ? null : FALLBACK_VENUE && R3.photoReady(FALLBACK_VENUE.photo) ? FALLBACK_VENUE : { id: '' });
      }
    }
    // the one shown and the one coming are both kept going
    if (!H.open || !(isScene(show) || isScene(v))) visuals.drop();
    if (!H.open || !(isInk(show) || isInk(v))) dropFluid();
    R3.setVenue(show && (show.photo || show.fluid) ? show : null, vpY, shift, G.pulse * 0.5, G.heat * 0.5);
    H.bgShown = show ? show.id : 'own';
    if (isScene(show) && H.open) {
      const now = performance.now();
      feat.update(stage.engine, rig, now);
      // if the moving picture can't be drawn right now, the photo shows instead of black
      if (!visuals.draw(show.scene, feat, now)) R3.setVenue(FALLBACK_VENUE, vpY, shift, G.pulse * 0.5, G.heat * 0.5);
    }
    if ((isInk(v) || isInk(show)) && H.open) driveFluid(t || 0);
    if (isInk(show) && H.open && (fluid.failed || !fluid.ready)) R3.setVenue(FALLBACK_VENUE, vpY, shift, G.pulse * 0.5, G.heat * 0.5);
  }

  const streakNow = () => H.forceStreak ?? (drumming() ? drums.streak : H.judge && scoreOn() && rig.on ? H.judge.streak : 0);
  // 4.17: a streak you can see, in gentle steps (4.61: at 10, 25, 50 and 100 in a row): the fret wires, the
  // rails' glow and the sparks warm a little more at each, and the light under the strings reaches further out
  // (hitfx.js). G.tierW goes 0..1 and eases (no jumps, no pulsing); a broken streak lets go slowly.
  function streakLook(dt) {
    const want = prefs.fx ? streakStep(streakNow()) : 0;
    const cur = H.tierW || 0;
    H.tierW = cur + (want - cur) * Math.min(1, (dt || 0.016) * (want < cur ? 1.6 : 1.8));
    if (Math.abs(H.tierW - want) < 0.002) H.tierW = want;
    if (want > (H.tierWas || 0)) H.tierUp = performance.now();
    H.tierWas = want;
    G.tierW = H.tierW;
  }
  function drawStreak(a) {
    if (G.tierW > 0.01) hitFx.streak(R3, G.tierW, a, (performance.now() - (H.tierUp || -1e9)) / 1000, P.rail, P.railHot, calmMotion());
  }

  // Audio-driven backgrounds follow the audible song bus and processed instrument.
  const FALLBACK_VENUE = VENUES.find((x) => x.id === 'warehouse' && x.photo) || VENUES.find((x) => x.photo) || null;
  const fluid = createFluid(root);
  const feat = createFeatures(); // one reading of the music shared by Fluid and the scenes
  const visuals = createVisuals(root, { highway: true });
  const ink = createFluidDriver({ highway: true });
  H.feat = feat;
  H.prefs = prefs; // for the tests
  function dropFluid() {
    fluid.drop();
  }
  function driveFluid() {
    fluid.ensure();
    const now = performance.now();
    feat.update(stage.engine, rig, now);
    if (!fluid.ready || now - (H.inkAt || 0) < 40) return;
    H.inkAt = now;
    fluid.send(ink(feat, now / 1000));
  }

  /** Cyan edges that warm to orange as you heat up. */
  // 4.30: the floor and stage colours come from the highway look (Classic: the same as always)
  const railCol = (a, k = 1) => mix(P.rail, P.railHot, G.heat || 0, a, k);
  // 4.75: the boxes round chords and round your hand never take a string's colour (on a streak they went the
  // orange of the G string, and an open G got lost in them): they go white-hot, as no string is white
  const boxHex = () => mixHex(P.box, '#ffffff', 0.8 * (G.heat || 0), 8);
  const boxCol = (a, k = 1) => mix(P.box, '#ffffff', 0.8 * (G.heat || 0), a, k);
  const BLANK = col('#000000', 0); // no light (the soft edge of a glow)
  // ------------------------------------------------------------ floor --
  function buildFloor(t, a, f0, f1) {
    const { floor, glow, soft } = R3.L;
    const zF = G.zF;
    const zN = -G.zs * PAST;
    const hdF = HX.owns('floor'); // 4.34: the style's own surface (the pieces below keep their places, unseen)
    if (hdF) R3.mute(true);
    // every fret's line runs off to the vanishing point, faint
    const lineC = col(P.line, P.lineA);
    for (let f = 0; f <= 24; f++) floor.bar([XF(f), 0, zN], [XF(f), 0, zF], 0.035, lineC);
    // hand positions: dark blue channels, one per fret, bright edges, stepping across the floor
    const A = H.tab.anchors || [];
    for (let i = Math.max(0, lower(A, t) - 1); i < A.length && A[i].t < t + G.L; i++) {
      const an = A[i];
      const za = Math.max(zN, zOf(an.t));
      const next = A[i + 1];
      const zb = Math.min(zF, zOf(next ? next.t : an.end || an.t + 600));
      if (zb <= za) continue;
      const xa = anX0(an);
      const xb = anX1(an);
      if (hdF) HX.lane(za, zb, xa, xb);
      for (let f = an.fret; f < an.fret + (an.width || 4); f++) {
        const l = XF(f - 1);
        const r = XF(f);
        const w = r - l;
        floor.flat(l, r, za, zb, 0.002, col(P.laneA, P.laneFill), col(P.laneB, P.laneFill));
        floor.flat(l + w * 0.18, r - w * 0.18, za, zb, 0.004, col(P.laneMid, P.laneMidA), col(P.laneMid, P.laneMidA / 2));
      }
      const tube = LK.sig.rails === 'tube' || (LK.sig.rails === 'hd' && !HX.on);
      if (!tube) styleFx.floorPattern(LK, P, an, xa, xb, za, zb, an.t <= t + 0.0001 && (!next || next.t > t));
      for (let f = an.fret; f < an.fret - 1 + (an.width || 4); f++) floor.bar([XF(f), 0.006, za], [XF(f), 0.006, zb], 0.04, col(P.laneLine, P.laneLineA));
      // the bright rails
      const tw = G.tierW || 0;
      if (!tube) for (const x of [xa, xb]) styleFx.rail(LK, P, x, za, zb, railCol);
      else for (const x of [xa, xb]) {
        floor.bar([x, 0.008, za], [x, 0.008, zb], 0.07, railCol(0.95, 1.1));
        // 4.17: a soft glow either side of the rail (was a flat band), wider and brighter on a streak
        const gw = 0.18 + 0.1 * tw;
        const gc = railCol(0.2 + 0.1 * tw, 1);
        soft.q(x - gw, 0.01, za, x, 0.01, za, x, 0.01, zb, x - gw, 0.01, zb, BLANK, gc, gc, BLANK);
        soft.q(x, 0.01, za, x + gw, 0.01, za, x + gw, 0.01, zb, x, 0.01, zb, gc, BLANK, BLANK, gc);
      }
      // a new hand position: a light bar across its front edge and its fret numbers on the floor
      if (za > G.zs * 0.3 && za < zF * 0.9) {
        floor.bar([xa, 0.008, za], [xb, 0.008, za], 0.07, boxCol(0.8, 1.2));
        glow.bar([xa, 0.01, za], [xb, 0.01, za], 0.25, boxCol(0.2));
        const inA = (f) => f >= an.fret && f < an.fret + (an.width || 4);
        for (let f = Math.max(1, an.fret - 4); f <= Math.min(24, an.fret + (an.width || 4) + 4); f++) {
          if (!inA(f) && !INLAYS.includes(f)) continue;
          if (an.near && f <= H.cap) continue;
          label(String(fretText(f, an, H.cap)), laneC(f), 0, za - 0.35, { size: 0.42 * laneW(f), min: 9, max: 26, weight: an.near ? 900 : 800, capo: an.near, color: inA(f) ? '#ffffff' : 'rgba(90, 210, 220, 0.8)', alpha: Math.max(0, Math.min(1, (zF - za) / (zF * 0.45))) });
        }
      }
    }
    // 4.17: a soft glow where the highway meets the distance, so the far end melts into the stage
    // light instead of just stopping (steady: it never pulses)
    if (prefs.fx !== false) {
      const an = anchorAt(t + G.L * 0.9);
      const hx = mixHex(P.rail, P.railHot, G.heat || 0, 8);
      glow.halo((anX0(an) + anX1(an)) / 2, 0.5, zF * 0.82, 10, 2.6, hx, 0.32, 1, 'z', 24);
    }
    // beat lines across the hand position: bars brighter
    const beats = H.tab.beats || [];
    for (let i = lower(beats, t); i < beats.length && beats[i].t < t + G.L; i++) {
      const z = zOf(beats[i].t);
      if (z < 0.05) continue;
      const bar = beats[i].m >= 0;
      const an = anchorAt(beats[i].t);
      floor.bar([anX0(an), 0.007, z], [anX1(an), 0.007, z], bar ? 0.06 : 0.03, col(P.beat, bar ? P.beatA : P.beatA * 0.36));
      if (hdF) HX.beat(z, bar);
    }
    if (hdF) R3.mute(false);
  }

  // ------------------------------------------------------------- neck --
  /** A round dot facing you (an inlay, its glow): centre colour cIn fading to cOut at the rim. */
  const DISC = Array.from({ length: 17 }, (_, i) => [Math.cos((i / 16) * Math.PI * 2), Math.sin((i / 16) * Math.PI * 2)]);
  function disc(layer, cx, cy, z, r, cIn, cOut) {
    for (let k = 0; k < 16; k += 2) {
      const [a0, b0] = DISC[k];
      const [a1, b1] = DISC[k + 1];
      const [a2, b2] = DISC[k + 2];
      layer.q(cx, cy, z, cx + a0 * r, cy + b0 * r, z, cx + a1 * r, cy + b1 * r, z, cx + a2 * r, cy + b2 * r, z, cIn, cOut, cOut, cOut);
    }
  }
  /**
   * A soft band of light along a string, h above and below it: ka at its left end, kb at its right. At depth z,
   * clear of the string itself (behind it, or just in front): a band that cuts through it shows as dashes.
   */
  function stringLight(xa, xb, y, h, hex, ka, kb, z = 0.062) {
    if (ka < 0.004 && kb < 0.004) return;
    const g = R3.L.soft;
    const o = col(hex, 0);
    const ca = col(hex, ka);
    const cb = col(hex, kb);
    g.q(xa, y - h, z, xb, y - h, z, xb, y, z, xa, y, z, o, o, cb, ca);
    g.q(xa, y, z, xb, y, z, xb, y + h, z, xa, y + h, z, ca, cb, o, o);
  }
  function buildNeck(t, a, f0, f1) {
    const { solid, alpha, glow } = R3.L;
    const n = G.n;
    const xn = XF(-3);
    const xe = XF(24) + 0.8;
    const yb = -0.25;
    const yt = G.yTop + 0.32;
    // how much of the neck shows: where you play now and in a moment, fading out past it
    let lo = anX0(a);
    let hi = anX1(a);
    const A = H.tab.anchors || [];
    for (let i = lower(A, t); i < A.length && A[i].t < t + 0.9; i++) {
      lo = Math.min(lo, anX0(A[i]));
      hi = Math.max(hi, anX1(A[i]));
    }
    life.step(t, lo, hi, H.targets, lower(H.targets, t - 8), (nt) => noteX(nt, a), (anX1(a) - anX0(a)) * 0.6);
    const show = (x) => neckShown(life.play, x);
    // your hand position, faintly lit on the neck
    alpha.up(anX0(a), anX1(a), yb, yt, 0.06, col(P.wash, 0.05), col(P.wash, 0.1));
    // inlay dots between the strings, as on a real fretboard (4.16.2: round dots with a soft glow, were
    // tall see-through panels): gold in your hand position, teal elsewhere; two at the 12th and 24th
    const midY = (G.hl + G.yTop) / 2;
    for (const f of INLAYS) {
      if (f < f0 - 1 || f > f1 + 1) continue;
      const sk = show(laneC(f));
      if (sk < 0.03) continue;
      const inA = f >= a.fret && f < a.fret + (a.width || 4);
      const w = laneW(f);
      const c = laneC(f);
      const r = Math.min(w * 0.12, 0.075);
      const ys = f % 12 === 0 ? [G.hl + (G.yTop - G.hl) * 0.28, G.hl + (G.yTop - G.hl) * 0.72] : [midY];
      for (const y of ys) {
        disc(alpha, c, y, 0.055, r, inA ? col('#ffe39a', 0.9) : col(P.inlay, P.inlayA * sk), inA ? col('#ffc040', 0.82) : col(P.inlayEdge, P.inlayA * 0.857 * sk));
        // 4.17: a soft round glow (was a hard-edged disc)
        glow.halo(c, y, 0.06, r * 3, r * 3, inA ? '#ffc446' : P.inlayEdge, inA ? 0.2 : 0.06 * sk);
      }
    }
    // fret wires: round metal posts standing across the strings (lit from above, a bright edge
    // where the light catches them), the nut ivory and a little wider. 4.17: polished, with a sharper
    // shine; a streak warms them (10, 20, 30 in a row), most in your hand position
    const warm = G.tierW || 0;
    const inHand = (f) => f >= a.fret - 1 && f <= a.fret - 1 + (a.width || 4);
    // 4.34: a style's own strings and frets: round, shaded and lit on the graphics card
    const hdT = HX.owns('tube');
    const sg = hdT ? stringGlow(t) : null;
    if (hdT) solid.muted = true;
    for (let f = Math.max(0, f0 - 1); f <= Math.min(24, f1 + 1); f++) {
      const x = XF(f);
      const sk = Math.round(show(x) * 16) / 16; // in steps: the colours are kept
      if (sk < 0.05) continue;
      const rod = hdT || sk === 1 ? solid : alpha;
      if (f === 0) {
        rod.rodY(x, 0, yb, yt, 0.04, rodShades('#e4dcc6', 'post', 6, sk));
        if (hdT) HX.tube(2, x, yb, 0, x, yt, 0, 0.04, '#e4dcc6', 0);
      } else {
        const w = warm * (inHand(f) ? 0.6 : 0.3);
        rod.rodY(x, 0, yb, yt, 0.021, rodShades(w > 0.01 ? mixHex('#a9adb8', '#ffbe82', w, 12) : '#a9adb8', 'wire', 6, sk));
        if (hdT) HX.tube(1, x, yb, 0, x, yt, 0, 0.021, '#a9adb8', w);
        if (w > 0.05) glow.upSoft(x - 0.09, x + 0.09, yb, yt, -0.01, col('#ff9a50', 0.14 * w), col('#ffb070', 0.05 * w));
      }
    }
    // the strings (strings3d.js): each its own thickness, asleep until its next note is near
    const sway = stringSway(a);
    const fxK = 0.4 + 0.6 * Math.min(1, LK.fxK ?? 1);
    if (!hdT) steel.begin(xn, xe);
    for (let s = 0; s < n; s++) {
      const y = strH(s);
      const th = gauge(n, s);
      const sw = sway.get(s);
      const wound = isWound(n, s);
      if (!hdT) steel.put(s, y, th, wound, STRING[s], sw);
      else if (!sw) HX.tube(0, xn, y, 0, xe, y, 0, th, STRING[s], sg[s], s, wound);
      else {
        // 4.17: the string you hit sways a little around its fret, slowly, and settles at once
        const xa = Math.max(xn, sw.x - SWAY_W * 2.2);
        const xb = Math.min(xe, sw.x + SWAY_W * 2.2);
        HX.tube(0, xn, y, 0, xa, y, 0, th, STRING[s], sg[s], s, wound);
        let px = xa;
        let py = y;
        for (let k = 1; k <= 16; k++) {
          const x = xa + ((xb - xa) * k) / 16;
          const u = (x - sw.x) / SWAY_W;
          const yy = y + sw.d * Math.exp(-u * u);
          HX.tube(0, px, py, 0, x, yy, 0, th, STRING[s], sg[s], s, wound, px - xn);
          px = x;
          py = yy;
        }
        HX.tube(0, xb, y, 0, xe, y, 0, th, STRING[s], sg[s], s, wound, xb - xn);
      }
      // its shadow on the floor and a faint light behind it (never over the metal), fading out with it
      const { x: p0, y: p1, z: far } = life.play;
      const z0 = 0.05 + s * 0.012;
      for (let k = 0; k < 7; k++) {
        const xa = k < 3 ? p0 - far * (1 - k / 3) : k === 3 ? p0 : p1 + (far * (k - 4)) / 3;
        const xb = k < 3 ? p0 - far * (1 - (k + 1) / 3) : k === 3 ? p1 : p1 + (far * (k - 3)) / 3;
        const ka = show(xa);
        const kb = show(xb);
        R3.L.floor.q(xa, 0.004, z0 - th * 1.1, xb, 0.004, z0 - th * 1.1, xb, 0.004, z0 + th * 1.1, xa, 0.004, z0 + th * 1.1, col('#000000', 0.22 * ka), col('#000000', 0.22 * kb), col('#000000', 0.22 * kb), col('#000000', 0.22 * ka));
        stringLight(xa, xb, y, th * 3.4, STRING[s], 0.045 * ka, 0.045 * kb);
      }
      // awake: light along it, brightest where the note lands
      const w = life.wake[s];
      if (w.y > 0.03) {
        const amp = (u) => w.y * Math.exp(-u * u) * fxK;
        for (let k = -7; k < 7; k++) {
          const ua = k / 3.4;
          const ub = (k + 1) / 3.4;
          stringLight(w.x + ua * w.z, w.x + ub * w.z, y, 0.13, STRING[s], 0.6 * amp(ua), 0.6 * amp(ub));
          stringLight(w.x + ua * w.z, w.x + ub * w.z, y, th * 1.2, '#ffffff', 0.2 * amp(ua), 0.2 * amp(ub), -th * 1.15);
        }
      }
    }
    // the hand position's edges at the neck: two bright posts, the same height as the frets
    // (3.12: they used to stand taller, which looked off to the user)
    for (const x of [anX0(a), anX1(a)]) {
      solid.rodY(x, -0.05, yb, yt, 0.03, rodShades('#fff4fb', 'post', 6));
      if (hdT) HX.tube(3, x, yb, -0.05, x, yt, -0.05, 0.03, P.postA, 0.15);
      glow.upSoft(x - 0.15, x + 0.15, yb, yt, -0.085, col(P.postA, 0.22), col(P.postB, 0.18));
    }
    solid.muted = false;
  }

  /** Where the capo sits: just behind its fret wire, as on a real neck. → left edge, right edge, middle */
  function capoX() {
    const wire = XF(H.cap);
    const w = Math.min(0.46, laneW(H.cap) * 0.5);
    return [wire - 0.1 - w, wire - 0.1, wire - 0.1 - w / 2];
  }
  /**
   * 4.74: the capo itself: a rubber pad across the strings with a copper bar on it. Behind it the neck goes dark (those
   * strings don't sound), and a copper line runs up the road from it, so a shape by the capo is seen from where it starts.
   */
  function buildCapo(a) {
    const { solid, alpha, glow, floor } = R3.L;
    const [x0, x1, xm] = capoX();
    const yb = -0.25;
    const yt = G.yTop + 0.32;
    const back = XF(Math.max(-3, H.cap - 6));
    const k = a.near ? 1 : 0.55;
    alpha.up(back, x0, yb, yt, -0.12, col('#070504', 0.66), col('#070504', 0.66));
    floor.q(back, 0.005, 0.1, x1, 0.005, 0.1, x1, 0.005, G.zF, back, 0.005, G.zF, col('#050403', 0.5 * k), col('#050403', 0.5 * k), col('#050403', 0), col('#050403', 0));
    floor.bar([x1, 0.01, 0.1], [x1, 0.01, G.zF * 0.9], 0.045, col(COPPER, 0.75 * k), col(COPPER, 0.05));
    solid.box(x0, x1, yb + 0.03, yt + 0.02, -0.16, 0.1, col('#1c1612'), col('#3a2e25'), col('#0d0a08'));
    const p = (x1 - x0) * 0.22;
    solid.box(x0 + p, x1 - p, yb, yt + 0.07, -0.2, -0.15, mix('#a5562a', COPPER, 0.75, 1, 1.1), col('#ffd9bd', 1, 1.1), col('#7a3c1c'));
    glow.upSoft(xm - p * 0.5, xm + p * 0.5, yb + 0.04, yt + 0.02, -0.206, col('#ffe7d4', 0.5), col('#ffe7d4', 0.25));
    glow.upSoft(x0 - 0.16, x1 + 0.16, yb, yt, -0.11, col(COPPER, 0.2 * k), col(COPPER, 0.12 * k));
  }

  // 4.17: how the strings you just hit sway: a small, slow swing around the fret, gone in half a second
  // (slow and soft on purpose: a thin line that shakes fast reads as flicker)
  const SWAY_W = 1.3; // how far along the string the swing reaches (world units, about a fret)
  const SWAY_HZ = 4.5;
  function stringSway(a) {
    const out = new Map();
    if (prefs.stringSway === false || !H.bursts || !H.bursts.length) return out;
    const now = performance.now();
    for (const b of H.bursts) {
      const age = (now - b.at) / 1000;
      if (age < 0 || age > 0.7) continue;
      const cur = out.get(b.s);
      if (cur && cur.at >= b.at) continue;
      const d = 0.034 * Math.exp(-age / 0.17) * Math.sin(2 * Math.PI * SWAY_HZ * age);
      out.set(b.s, { at: b.at, x: b.f === 0 ? noteX(b, a) : laneC(b.f), d });
    }
    for (const [s, v] of out) if (Math.abs(v.d) < 0.0015) out.delete(s);
    return out;
  }

  // ------------------------------------------------------- approach --
  // 4.2.1 (user's Rocksmith clips): the neck lights up for a note BEFORE it lands, whether
  // or not you play it. Measured frame by frame at 60 fps:
  // - each coming note's spot on the neck (its string, its fret) shows as a dim outline about
  //   a second early, getting brighter as the note closes in, and glows while it's held;
  // - the two fret wires around it light up as white posts about 0.15 s before it lands,
  //   brightest as it lands, stay lit (dimmer) through its sustain, then fade;
  // - a chord's frame does the same at the neck: an outline that brightens, a flash as it lands.
  const TARGET_LEAD = 1.0; // s before landing that a note's spot on the neck shows
  const POST_LEAD = 0.16; // s before landing that its fret wires light
  const POST_FADE = 0.22; // s for the posts to fade after the note (or its sustain) ends
  const BOX_LEAD = 0.5; // s before a chord lands that its box at the neck starts to light
  const BOX_HOLD = 0.6; // s a chord's box stays faintly lit after it lands
  const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

  /** How lit the wires around a note are at time t: rising before it lands, held while it rings. */
  function postLight(t, t0, t1) {
    if (t < t0) return 0.95 * smooth(1 - (t0 - t) / POST_LEAD) ** 1.5;
    const flash = 0.45 + 0.55 * Math.exp(-(t - t0) / 0.12);
    if (t <= t1) return Math.max(flash, 0.5);
    return Math.max(0, (t1 > t0 + 0.05 ? 0.5 : flash) * (1 - (t - t1) / POST_FADE));
  }

  function buildApproach(t, a) {
    const { solid, alpha, glow } = R3.L;
    const T = H.targets;
    if (!T || !T.length) return;
    const spots = new Map(); // one per string and fret: the soonest note there
    const posts = new Map(); // fret wire x → how lit
    let frame = null; // the chord frame at the neck, the brightest one
    const post = (x, k) => {
      if (k < 0.02) return;
      const key = x.toFixed(3);
      posts.set(key, Math.max(posts.get(key) || 0, k));
    };
    for (let i = Math.max(0, lower(T, t - 8)); i < T.length && T[i].t < t + TARGET_LEAD; i++) {
      const tg = T[i];
      const st = judged(tg);
      const missed = !!(st && st.result === 'miss');
      const an = anchorAt(tg.t);
      const chord = isChord(tg);
      const box = chord ? chordBox(tg, an) : null;
      let end = tg.t;
      for (const nt of tg.notes) end = Math.max(end, noteEnd(nt, tg));
      if (t > end + POST_FADE) continue;
      // the fret wires: a missed note's go dark as soon as it's judged
      const pk = missed ? 0 : postLight(t, tg.t, end);
      if (chord) {
        post(box[0], pk);
        post(box[1], pk);
      } else {
        for (const nt of tg.notes) {
          if (nt.linked) continue;
          if (nt.f === 0) {
            post(anX0(an), pk * 0.8);
            post(anX1(an), pk * 0.8);
          } else {
            post(XF(nt.f - 1), pk);
            post(XF(nt.f), pk);
          }
        }
      }
      // the chord's frame at the neck
      // (4.2.1b: a full-height box, lit as the chord comes in, flashing as it lands, then
      // staying faintly lit for a moment, so a strummed passage keeps its box on the neck)
      if (chord && !missed) {
        const dt = tg.t - t;
        const ring = Math.max(end, tg.t + BOX_HOLD);
        const fk = dt > 0 ? (dt < BOX_LEAD ? 0.15 + 0.55 * smooth(1 - dt / BOX_LEAD) ** 2 : 0) : t <= ring ? Math.max(0.32, Math.exp(dt / 0.13)) : 0.32 * (1 - (t - ring) / 0.3);
        if (fk > 0.02 && (!frame || fk > frame.k)) frame = { k: fk, box, tg, flash: dt <= 0 ? Math.exp(dt / 0.13) : 0 };
      }
      // each note's spot on the neck
      for (const nt of tg.notes) {
        if (nt.linked) continue;
        const key = nt.s * 64 + nt.f;
        const ne = noteEnd(nt, tg);
        let k;
        if (tg.t > t) k = 0.18 + 0.62 * smooth(1 - (tg.t - t) / TARGET_LEAD) ** 2;
        else if (t <= ne) k = Math.max(0.55, Math.exp(-(t - tg.t) / 0.12));
        else k = 0.55 * (1 - (t - ne) / POST_FADE);
        if (k <= 0.02) continue;
        const cur = spots.get(key);
        // the soonest coming note wins; a ringing one keeps its spot lit
        if (!cur || (tg.t <= t && t <= ne) || (cur.at > t && tg.t < cur.at)) spots.set(key, { nt, tg, an, box, k, at: tg.t, missed, landed: tg.t <= t });
      }
    }
    // the spots: an outline in the string's colour, filled in and glowing as the note arrives
    const z = -0.012;
    const hdSpot = HX.owns('gem');
    for (const { nt, an, box, k, missed, landed } of spots.values()) {
      const hex = missed ? '#5a6078' : STRING[nt.s];
      const y = strH(nt.s);
      let x0, x1, hh;
      if (nt.f === 0) {
        x0 = (box ? box[0] : anX0(an)) + 0.1;
        x1 = (box ? box[1] : anX1(an)) - 0.1;
        hh = G.gy * 0.14;
      } else {
        const x = laneC(nt.f);
        const hw = laneW(nt.f) * (box ? 0.27 : 0.3);
        x0 = x - hw;
        x1 = x + hw;
        hh = G.gy * (box ? 0.4 : 0.44);
      }
      const kk = missed ? Math.min(k, 0.3) : k;
      const r = Math.min(x1 - x0, 2 * hh) * 0.12;
      const socket = nt.f !== 0 && HX.style?.gem?.cut;
      if (socket) {
        HX.gem(3, (x0+x1)/2, y, z, (x1-x0)/2, hh, 0.008, r, hex, missed, kk, 0, 1, 0);
        R3.mute(true);
      }
      const rc = col(hex, Math.min(1, 0.35 + kk), 0.8 + 1.4 * kk);
      glow.up(x0, x1, y + hh - r, y + hh, z, rc);
      glow.up(x0, x1, y - hh, y - hh + r, z, rc);
      glow.up(x0, x0 + r, y - hh, y + hh, z, rc);
      glow.up(x1 - r, x1, y - hh, y + hh, z, rc);
      alpha.up(x0, x1, y - hh, y + hh, z + 0.004, col(hex, 0.08 + 0.3 * kk));
      if (socket) R3.mute(false);
      // the last moments and while it rings: a white-hot rim and a halo in the string's colour
      // (4.34.1: not with a style's own notes: its gem lands there and glows itself; a white rim on top washed it out)
      if (!missed && kk > 0.6 && !hdSpot) {
        const hot = (kk - 0.6) / 0.4;
        const p = r * 0.5;
        glow.up(x0 + p, x1 - p, y + hh - r - p * 0.3, y + hh - p, z - 0.002, col('#ffffff', 0.85 * hot, 1.4));
        glow.up(x0 + p, x1 - p, y - hh + p, y - hh + r + p * 0.3, z - 0.002, col('#ffffff', 0.85 * hot, 1.4));
        const R = (x1 - x0) * 0.35;
        glow.halo((x0 + x1) / 2, y, z + 0.006, (x1 - x0) / 2 + R * 1.4, hh + R, hex, (landed ? 0.42 : 0.27) * hot, 1.3);
      }
    }
    // the fret wires: a white post with a warm pink glow, the same height as the frets
    const hdT = HX.owns('tube');
    if (hdT) solid.muted = glow.muted = true;
    for (const [xs, k] of posts) {
      const x = Number(xs);
      solid.box(x - 0.03, x + 0.03, -0.2, G.yTop + 0.32, -0.1, -0.03, col('#fff6ee', Math.min(1, k * 1.1), 1 + 1.2 * k));
      glow.upSoft(x - 0.22, x + 0.22, -0.2, G.yTop + 0.32, -0.105, col('#ff7a9a', 0.5 * k, 1.2), col('#ff9a6a', 0.18 * k));
      if (hdT) HX.tube(3, x, -0.2, -0.065, x, G.yTop + 0.32, -0.065, 0.03, P.postA, Math.min(1, k));
    }
    solid.muted = glow.muted = false;
    // the chord's box at the neck (as in Rocksmith): a rectangle as wide as the chord's frame,
    // from under the bottom string to just above the top one. Thin neon lines with a soft
    // glow (4.2.1c, user: "a little closer, and soften it"): cyan along the top and bottom,
    // pink-white posts for the sides, small bright top corners, hardly lit inside.
    if (frame) {
      const [xa, xb] = frame.box;
      const k = frame.k;
      const hot = frame.flash;
      const y0 = Math.max(-0.2, nY(0) - G.gy * 0.7);
      const y1 = nY(G.n - 1) + G.gy * 0.6;
      const z = -0.06;
      const zg = z - 0.004;
      const lit = Math.min(1, 0.55 * k + 0.35 * hot);
      const g0 = boxCol(0);
      // top and bottom: a thin bright core and a soft glow fading away from it
      const core = mix(boxHex(), '#ffffff', 0.08 + 0.15 * hot, Math.min(1, 0.3 + lit), 0.9 + 0.5 * lit);
      const th = 0.028; // line half-width
      const R = 0.2 + 0.08 * hot;
      const gc = boxCol(0.3 * lit, 1.1);
      for (const y of [y0, y1]) {
        glow.up(xa - th, xb + th, y - th, y + th, zg - 0.002, core);
        glow.quad([xa - R * 0.4, y - R, zg], [xb + R * 0.4, y - R, zg], [xb + R * 0.4, y, zg], [xa - R * 0.4, y, zg], g0, g0, gc, gc);
        glow.quad([xa - R * 0.4, y, zg], [xb + R * 0.4, y, zg], [xb + R * 0.4, y + R, zg], [xa - R * 0.4, y + R, zg], gc, gc, g0, g0);
      }
      // the sides: pink-white posts with a soft pink glow, cyan where they meet the top
      const pc = col('#ffe6f2', Math.min(1, 0.25 + lit), 0.9 + 0.5 * lit);
      const pg = col('#ff6ec4', 0.28 * lit, 1.1);
      const p0 = col('#ff6ec4', 0);
      const Rs = 0.16 + 0.06 * hot;
      for (const x of [xa, xb]) {
        glow.up(x - th, x + th, y0, y1, zg - 0.002, pc);
        glow.quad([x - Rs, y0, zg], [x, y0, zg], [x, y1, zg], [x - Rs, y1, zg], p0, pg, pg, p0);
        glow.quad([x, y0, zg], [x + Rs, y0, zg], [x + Rs, y1, zg], [x, y1, zg], pg, p0, p0, pg);
        // a small bright corner where the side meets the top
        const cR = 0.11 + 0.05 * hot;
        const cc = mix(boxHex(), '#ffffff', 0.4, Math.min(0.9, 0.35 * lit + 0.3 * hot), 1.4);
        glow.quad([x - cR, y1 - cR, zg - 0.003], [x + cR, y1 - cR, zg - 0.003], [x + cR, y1, zg - 0.003], [x - cR, y1, zg - 0.003], g0, g0, cc, cc);
        glow.quad([x - cR, y1, zg - 0.003], [x + cR, y1, zg - 0.003], [x + cR, y1 + cR, zg - 0.003], [x - cR, y1 + cR, zg - 0.003], cc, cc, g0, g0);
      }
      // only a breath of light inside, a little more as it lands
      alpha.up(xa, xb, y0, y1, z + 0.02, boxCol(0.015 + 0.04 * hot), boxCol(0.01 + 0.02 * hot));
    }
  }

  /** In front of the neck: fret numbers, the next chord's name, finger numbers as a chord lands. */
  function drawNeckFront(t, a, f0, f1) {
    const T = H.targets;
    const yb = -0.25;
    const inA = (f) => f >= a.fret && f < a.fret + (a.width || 4);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let f = Math.max(1, f0); f <= f1; f++) {
      if (!inA(f) && !INLAYS.includes(f)) continue;
      const [x, y0, sc] = R3.project(laneC(f), yb, -0.1);
      if (x < 14 || x > W - 14) continue;
      const big = inA(f);
      const fs = Math.round(Math.max(14, Math.min(big ? 48 : 30, sc * (big ? 0.42 : 0.3) * laneW(f))));
      if (a.near) {
        // by the capo: counted from it, in its copper; the guitar's own fret small underneath
        if (f <= H.cap) continue;
        const top = Math.round(fs * 0.86);
        txt(String(f - H.cap), 'capo', 900, x, y0 + 4, top, 'top', big ? 1 : 0.5);
        if (big) txt(String(f), 'plain', 700, x, y0 + 6 + top * 0.98, Math.max(12, fs * 0.36), 'top', 0.9);
        continue;
      }
      blit(String(f), big ? 'glow' : 'plain', big ? 900 : 700, x, y0 + 6, fs, 'top');
    }
    if (H.cap) {
      // the capo's own name, under it
      const [x, y0, sc] = R3.project(capoX()[2], yb, -0.1);
      if (x > 20 && x < W - 20) {
        const fs = Math.max(12, Math.min(19, sc * 0.2));
        txt('CAPO', 'capo', 900, x, y0 + 5, fs, 'top', a.near ? 1 : 0.7);
        txt(String(H.cap), 'capo', 900, x, y0 + 5 + fs * 1.05, fs * 1.5, 'top', a.near ? 1 : 0.7);
      }
    }
    // finger numbers on the neck: the coming chord's, or the shape you're holding
    const fingers = new Map();
    const HS = H.tab.handShapes || [];
    const hi = lower(HS, t + 0.0001, 'start') - 1;
    const hs = hi >= 0 && t < HS[hi].end ? HS[hi] : null;
    const shape = hs && H.tab.chords[hs.chord];
    if (shape && shape.frets) shape.frets.forEach((f, s) => {
      const finger = shape.fingers && shape.fingers[s];
      if (f > 0 && finger > 0) fingers.set(s, { f, finger, alpha: 0.55 });
    });
    let nextChord = null;
    for (let i = lower(T, t - 0.08); i < T.length && T[i].t < t + 0.45; i++) {
      if (T[i].kind === 'chord') {
        nextChord = T[i];
        break;
      }
    }
    if (nextChord) {
      const sh = H.tab.chords[nextChord.chord];
      fingers.clear();
      for (const nt of nextChord.notes) {
        const finger = sh && sh.fingers && sh.fingers[nt.s];
        if (nt.f > 0 && finger > 0) fingers.set(nt.s, { f: nt.f, finger, alpha: 0.95 });
      }
    }
    for (const [s, finger] of fingers) {
      const [px, py, sc] = R3.project(laneC(finger.f), strH(s), -0.1);
      const fs = Math.max(14, Math.min(34, G.gap * sc * 0.8));
      txt(String(finger.finger), 'disc', 800, px, py, fs * 1.4 / 1.4, 'middle', finger.alpha);
    }
    // the coming chord's name: small, just above the strings at your hand position (as in Rocksmith)
    if (prefs.chordNames !== false) {
      for (let i = lower(T, t - 0.05); i < T.length && T[i].t < t + 1.6; i++) {
        const tg = T[i];
        if (tg.kind !== 'chord' || !(tg.name || tg.capo)) continue;
        const k = Math.min(1, (1.6 - (tg.t - t)) / 0.4);
        const an = anchorAt(tg.t);
        const [x, y, sc] = R3.project(anX0(an), G.yTop + G.gy * 1.3, -0.1);
        const fs = Math.round(Math.max(18, Math.min(30, sc * 0.42)));
        if (an.near && tg.capo) {
          // the shape you know, in the capo's copper, and the chord it sounds
          txt(tg.capo.shape, 'capo', 900, x - 12, y - fs * 0.62, fs * 1.2, 'bottom', Math.max(0, k), 'right');
          txt(`sounds ${tg.capo.sounds}`, '#f4e6cf', 800, x - 12, y, fs * 0.58, 'bottom', Math.max(0, k), 'right');
        } else txt(tg.name, 'chord', 900, x - 12, y, fs, 'bottom', Math.max(0, k), 'right');
        break;
      }
    }
  }

  // ------------------------------------------------------------- notes --
  // charts often give a full bend as 1.97 or 2.03: name it by the nearest quarter step
  const maxBend = (nt) => (nt.bends && nt.bends.length ? Math.max(...nt.bends.map((p) => p.step)) : nt.bend || 0);
  const HEARD = { result: 'hit' }; // 4.61: heard right, scored in a moment
  const judged = (tg) => (H.judge && scoreOn() && rig.on ? H.judge.state.get(tg.id) || (H.shownHit.has(tg.id) ? HEARD : undefined) : null);
  /** How well a held note still rings (1 unless you were heard letting go). */
  function ringOf(id) {
    for (const h of H.hits) if (h.id === id) return h.ring ?? 1;
    return 1;
  }
  const isChord = (tg) => tg.kind === 'chord' || (tg.kind === 'mute' && tg.notes.length > 1);

  function buildNotes(t, a) {
    const T = H.targets;
    const zF = G.zF;
    const i0 = lower(T, t - PAST);
    const sustain0 = firstSustain(H.sustainEnds || [], t);
    const i1 = lower(T, t + G.L);
    // sustain ribbons, under the gems
    for (let i = sustain0; i < i1; i++) {
      const tg = T[i];
      if (!tg.sus || tg.sus < 0.06) continue;
      const t0 = Math.max(tg.t, t);
      const t1 = Math.min(tg.t + tg.sus, t + G.L);
      if (t1 <= t0) continue;
      const an = anchorAt(tg.t);
      const st = judged(tg);
      for (const nt of tg.notes) {
        const end = Math.min(t1, noteEnd(nt, tg));
        if (end > t0) buildTrail(nt, tg, t0, end, an, st);
      }
    }
    for (let i = i1 - 1; i >= i0; i--) {
      const tg = T[i];
      const z = zOf(tg.t);
      if (z > zF) continue;
      const st = judged(tg);
      const missed = st && st.result === 'miss';
      const hit = st && st.result === 'hit';
      if (z < 0 && hit) continue; // a hit note bursts on the neck instead
      const an = anchorAt(tg.t);
      if (isChord(tg)) buildChord(tg, z, an, missed);
      else for (const nt of tg.notes) buildGem(nt, z, an, missed, tg.kind === 'mute');
      if (tg.rake) buildRake(tg, an);
    }
  }

  /**
   * A note's sustain from t0 to t1 (song times): a flat glowing ribbon at its
   * string's height. Each technique has its own look, so they read at a glance:
   * a bend climbs (with ↑ and how far); vibrato swells the ribbon into beads, one
   * for every push of your finger, at the speed it really goes and as wide as the chart
   * says it is (4.60); tremolo picking is a sharp sideways zigzag with hard corners
   * (as in Rocksmith), one corner for every stroke of the pick, so the two never look alike.
   */
  function buildTrail(nt, tg, t0, t1, an, st) {
    const { alpha, glow } = R3.L;
    const open = nt.f === 0;
    const missed = st && st.result === 'miss';
    const held = st && st.result === 'hit' && G.t >= tg.t;
    // 4.61: let go too soon: the rest of the ribbon goes dull at once (not grey like a miss)
    const rings = held ? ringOf(tg.linked ? tg.parent : tg.id) : 1;
    const holding = held && rings > 0.5;
    const hex = missed ? '#5a6078' : rings < 0.98 ? mixHex('#39405a', STRING[nt.s], 0.25 + 0.75 * rings, 8) : STRING[nt.s];
    const x0 = noteX(nt, an);
    const slideTo = nt.slideTo !== undefined ? nt.slideTo : nt.slideUnpitchTo;
    const x1 = slideTo !== undefined ? laneC(Math.max(1, slideTo)) : x0;
    const full = open ? 0.5 * (anX1(an) - anX0(an)) - 0.15 : laneW(Math.max(1, nt.f)) * 0.16;
    const half = nt.vibrato && !open ? full * 0.55 : full; // (vibrato: a thin ribbon with beads on it)
    const L0 = level(nt.s);
    const lw = laneW(Math.max(1, nt.f || an.fret));
    const duration = noteEnd(nt, tg) - tg.t;
    const vib = !!nt.vibrato && !open;
    const V = vibOf(nt);
    const swell = vib ? 0.35 + V.wide * 0.9 : 0; // how far a bead sticks out past the ribbon (gentle, normal, wide)
    const trem = !!nt.tremolo && !open;
    // 4.60: a zig is one pick stroke, a zag the next: an even split of the song's own beat (it was always 6 a second)
    if (trem && !tg.strokes) tg.strokes = tremoloRate(H.tab && H.tab.beats, tg.t);
    const TREM_HZ = trem ? tg.strokes / 2 : 6;
    const posAt = (time) => {
      const u = duration > 0 ? (time - tg.t) / duration : 0;
      const e = Math.min(1, Math.max(0, u));
      let x = x0 + (x1 - x0) * (e * e * (3 - 2 * e));
      const age = Math.max(0, time - tg.t);
      const ease = Math.min(1, age / 0.12);
      // tremolo: a sideways triangle wave (straight lines, sharp corners)
      if (trem) {
        const ph = (age * TREM_HZ) % 1;
        x += (ph < 0.5 ? ph * 4 - 1 : 3 - ph * 4) * lw * 0.3 * ease;
      }
      // 4.37: the ribbon's height is exactly how far to bend, and nothing else. Vibrato used
      // to move it up and down too, so a held bend with vibrato looked like bend-release-bend
      // and turned into a squiggle; vibrato is the ribbon's width (below)
      const bend = heldBend(nt, time);
      const direction = L0 > (G.n-1)/2 ? -1 : 1; // push lower strings inward; pull upper strings inward
      const L = L0 + direction * bend * .70;
      return [x, nY(L) - G.gy * 0.12, zOf(time), L];
    };
    // enough points for the vibrato wave to stay round and the tremolo corners sharp
    // (4.73.1: a plain held note is a straight ribbon: a third of the points look the same, and a held chord has six of them)
    const b0 = nt.linked ? bendStart(nt) : 0;
    const bending = maxBend(nt) > 0 || b0 > 0 || vib;
    const straight = !bending && !trem && slideTo === undefined;
    const steps = Math.max(straight ? 2 : 6, Math.min(vib || trem ? 400 : 120, Math.round((t1 - t0) * (trem ? TREM_HZ * 16 : vib ? V.hz * 12 : straight ? 12 : 40))));
    let prev = null;
    let peak = null;
    // 4.34: a style's own sustain ribbon (the usual one keeps its place, unseen)
    const hdR = HX.owns('trail');
    if (hdR) R3.mute(true);
    let prevT = t0;
    let prevLift = 0;
    const wave = [];
    for (let k = 0; k <= steps; k++) {
      const tk = t0 + ((t1 - t0) * k) / steps;
      const p = posAt(tk);
      const L = p[3];
      if (!peak || Math.abs(L - L0) > Math.abs(peak.L - L0)) peak = { p, L };
      if (prev) {
        // a bend glows warmer and brighter the higher it goes
        const lift = bending ? Math.min(1, Math.abs(L - L0) / 1.5) : 0;
        if (hdR) HX.trail(prev[0], prev[1], prev[2], prevT, p[0], p[1], p[2], tk, half, hex, missed, holding ? 1 : 0, prevLift, lift);
        prevLift = lift;
        const c = col(hex, holding ? 0.75 : 0.58, (holding ? 1.3 : 1) + lift * 0.5);
        alpha.quad([prev[0] - half, prev[1], prev[2]], [prev[0] + half, prev[1], prev[2]], [p[0] + half, p[1], p[2]], [p[0] - half, p[1], p[2]], c);
        const ec = missed ? col('#7a7f96', 0.8) : lift > 0.05 ? col('#fff3d6', 0.95, 1.4 + lift) : col(hex, 0.95, holding ? 2.2 : 1.5);
        for (const side of [-1, 1]) alpha.bar([prev[0] + side * half, prev[1] + 0.002, prev[2]], [p[0] + side * half, p[1] + 0.002, p[2]], trem ? 0.06 : vib ? 0.05 : 0.035, trem && !missed && lift <= 0.05 ? col('#ffffff', 0.95, holding ? 1.8 : 1.3) : ec);
        if (!missed) glow.quad([prev[0] - half * 1.6, prev[1], prev[2]], [prev[0] + half * 1.6, prev[1], prev[2]], [p[0] + half * 1.6, p[1], p[2]], [p[0] - half * 1.6, p[1], p[2]], col(hex, holding ? 0.3 : 0.12));
        // 4.17: while you hold it, a white-hot core runs down its middle with a slow, faint ripple
        // travelling along it (about once a second at any spot, and only ±15 %: no flashing)
        if (holding && !missed && prefs.fx !== false) {
          const rip = (zz) => 0.5 * (0.85 + 0.15 * Math.sin(zz * 0.9 - G.t * 7.5));
          const cw = half * 0.32;
          glow.quad([prev[0] - cw, prev[1] + 0.003, prev[2]], [prev[0] + cw, prev[1] + 0.003, prev[2]], [p[0] + cw, p[1] + 0.003, p[2]], [p[0] - cw, p[1] + 0.003, p[2]], col('#ffffff', rip(prev[2]), 1.3), col('#ffffff', rip(prev[2]), 1.3), col('#ffffff', rip(p[2]), 1.3), col('#ffffff', rip(p[2]), 1.3));
        }
      }
      // 4.60: vibrato: beads down the ribbon, so the height still says how far to bend and each
      // bead says "push" (kept and drawn after the loop, so the HD styles' own ribbons show it too)
      if (vib && prev && !missed) wave.push([prevT, prev, tk, p]);
      prev = p;
      prevT = tk;
    }
    if (hdR) R3.mute(false);
    // (gold once your own vibrato is going, white until then)
    const mine = holding && H.shaking && H.shaking.on;
    const beadC = mine ? '#ffc446' : '#ffffff';
    for (const [ta, pa, tb, pb] of wave) {
      const ka = vibPulse(nt, ta);
      const kb = vibPulse(nt, tb);
      const wa = full * (0.55 + (0.45 + swell) * ka);
      const wb = full * (0.55 + (0.45 + swell) * kb);
      alpha.quad([pa[0] - wa, pa[1] + 0.005, pa[2]], [pa[0] + wa, pa[1] + 0.005, pa[2]], [pb[0] + wb, pb[1] + 0.005, pb[2]], [pb[0] - wb, pb[1] + 0.005, pb[2]], mix(hex, beadC, 0.2 + 0.5 * (ka + kb) / 2, holding ? 0.9 : 0.75, 1.1));
      for (const side of [-1, 1]) glow.bar([pa[0] + side * wa, pa[1] + 0.007, pa[2]], [pb[0] + side * wb, pb[1] + 0.007, pb[2]], 0.045, col(beadC, 0.9, holding ? 2 : 1.4));
    }
    // 4.37: where a bend starts, a ladder stands on the note: a rung for every half step up
    // to a gold bar at how far to bend, with the amount on top, so you know before you pick
    const mb = maxBend(nt) > b0 + 0.25 ? maxBend(nt) : 0;
    const dirB = L0 > (G.n - 1) / 2 ? -1 : 1;
    const yB = (b) => nY(L0 + dirB * b * 0.7) - G.gy * 0.12;
    const zS = zOf(Math.max(t0, tg.t));
    if (mb > 0 && t0 <= tg.t + 0.01) {
      const xs = posAt(tg.t)[0] - half * 1.25;
      alpha.bar([xs, yB(0), zS], [xs, yB(mb), zS], 0.04, col('#fff3d6', 0.8));
      for (let k = 1; k < mb - 0.25; k++) alpha.bar([xs - 0.07, yB(k), zS], [xs + 0.07, yB(k), zS], 0.03, col('#fff3d6', 0.75));
      glow.bar([xs - 0.14, yB(mb), zS], [xs + 0.14, yB(mb), zS], 0.06, col('#ffc446', 0.95, 1.6));
      if (zS >= 0) label(`↑${bendLabel(mb)}`, xs, yB(mb) + G.gy * 0.35, zS, { size: 0.32, min: 12, max: 26, color: '#fff3d6', base: 'bottom' });
    }
    // 4.37: a held-on part says what to do: keep the bend, let it down, shake it
    if (nt.linked && t0 <= tg.t + 0.01 && zS >= 0) {
      const endB = heldBend(nt, noteEnd(nt, tg));
      const what = [];
      if (b0 > 0.25 && endB > b0 - 0.4) what.push(`hold ↑${bendLabel(Math.max(b0, endB))}`);
      if (b0 > 0.25 && endB <= b0 - 0.4) what.push(endB < 0.25 ? '↓ let down' : `↓ to ${bendLabel(endB)}`);
      if (vib) what.push(nt.vib === 3 ? '〰 wide vibrato' : '〰 vibrato');
      if (what.length) label(what.join('  '), posAt(tg.t)[0], yB(Math.max(b0, endB)) + G.gy * 0.35, zS, { size: 0.26, min: 11, max: 22, color: '#fff3d6', base: 'bottom' });
    }
  }

  /** 4.60: a rake or a sweep is one move of the pick: a bright line joins its strings, with its name. */
  function buildRake(tg, an) {
    const { glow } = R3.L;
    const R = tg.rake;
    const at = (x) => [noteX(x.notes[0], an), strH(x.notes[0].s), zOf(x.t) - 0.03];
    let prev = at(R.list[0]);
    if (prev[2] < 0 || prev[2] > G.zF * 0.9) return;
    const hex = STRING[R.list[R.list.length - 1].notes[0].s];
    for (const x of R.list.slice(1)) {
      const p = at(x);
      glow.bar(prev, p, 0.14, col(hex, 0.35, 1.2));
      glow.bar(prev, p, 0.05, col('#ffffff', 0.9, 1.6));
      prev = p;
    }
    const a = at(R.list[0]);
    label(`${R.kind} ${R.down ? '↓' : '↑'}`, a[0], Math.max(a[1], prev[1]) + G.gy * 0.75, a[2], { size: 0.26, min: 11, max: 20, color: '#fff3d6', base: 'bottom' });
  }

  /**
   * 4.0: while you hold a bend at the neck, a small gauge stands on its string:
   * a rail up to how far to bend (with the amount), a bright mark where the
   * chart's bend is right now, and a white mark for how far you've bent (heard
   * from your guitar), so you can match it.
   * 4.60: your mark follows your string at once (it used to lag), and its colour says how close:
   * green in tune, white still under, red past it. Vibrato has the gauge too: the string-coloured
   * mark rocks at the speed to shake, and yours rocks with your finger.
   */
  function buildBendGauge(t) {
    const { alpha, glow } = R3.L;
    const T = H.targets;
    let heard = null;
    const live = rig.on && stage.engine.playing && H.ear ? H.ear.live(H.ear.at) : null;
    H.shaking = live && live.spot.kinds.includes('vibrato') ? H.ear.shaking() : null;
    for (let i = Math.max(0, lower(T, t - 8)); i < T.length && T[i].t <= t; i++) {
      const tg = T[i];
      for (const nt of tg.notes) {
        const held = nt.linked ? bendStart(nt) : 0;
        const shake = !!nt.vibrato && nt.f !== 0 && (tg.sus || 0) > 0.3 && !isChord(tg);
        const bends = maxBend(nt) > 0 || held > 0;
        if (t > noteEnd(nt, tg) || !(bends || shake)) continue;
        const an = anchorAt(tg.t);
        const L0 = level(nt.s);
        const dir = L0 > (G.n - 1) / 2 ? -1 : 1; // the same way the sustain ribbon bends
        const big = bends ? 1 : 2.4; // vibrato on a straight note moves so little that it's drawn larger
        const yAt = (b) => nY(L0 + dir * b * 0.7 * big);
        const x = noteX(nt, an) + laneW(Math.max(1, nt.f || an.fret)) * 0.32;
        const wide = vibOf(nt).wide;
        const top = bends ? Math.max(maxBend(nt), held) : wide;
        const plain = heldBend(nt, t);
        const now = shake ? plain + vibratoAt(nt, t, plain) : plain;
        const z = -0.06;
        alpha.bar([x, yAt(0), z], [x, yAt(top), z], 0.07, col('#fff3d6', 0.45));
        // the target: a bar across, gold
        glow.bar([x - 0.18, yAt(top), z], [x + 0.18, yAt(top), z], 0.06, col('#ffc446', 0.95, 1.6));
        // a rung for every half step, and the amount above the gold bar
        if (bends) for (let k = 1; k < top - 0.25; k++) alpha.bar([x - 0.09, yAt(k), z], [x + 0.09, yAt(k), z], 0.03, col('#fff3d6', 0.6));
        label(bends ? `↑${bendLabel(top)}` : nt.vib === 3 ? '〰 wide' : '〰', x, yAt(top) + G.gy * 0.3, 0.02, { size: 0.24, min: 11, max: 20, color: '#ffc446', base: 'bottom' });
        // where the chart is right now
        glow.bar([x - 0.13, yAt(now), z - 0.002], [x + 0.13, yAt(now), z - 0.002], 0.09, col(STRING[nt.s], 1, 2));
        // how far you've bent, heard from your guitar
        if (rig.on && stage.engine.playing) {
          let mine;
          if (live && live.p !== null && live.spot.nt.s === nt.s) mine = live.p + live.spot.nt.f - nt.f;
          else {
            if (heard === null) {
              const p = rig.pitch();
              heard = p ? p.midi + p.cents / 100 : NaN;
            }
            mine = heard - (nt.midi + instrumentShift.st);
          }
          const off = mine - plain;
          const near = shake ? off > -wide - 0.3 && off < wide + 0.3 : Math.abs(off) < 0.3;
          const c = near ? '#6dffa8' : off > 0 ? '#ff6b5e' : '#ffffff';
          if (Number.isFinite(mine) && mine > -0.9 && mine < top + 1.5) glow.bar([x - 0.17, yAt(Math.max(-0.3, mine)), z - 0.004], [x + 0.17, yAt(Math.max(-0.3, mine)), z - 0.004], 0.045, col(c, 0.95, 1.9));
        }
      }
    }
  }

  /**
   * 4.17: a note's dim reflection in the stage floor (a wet-stage look): the block mirrored under the
   * floor, faint, fading away from the floor line, gone near the neck and far away.
   */
  function gemReflection(x0, x1, y0, y1, z, hex, fade) {
    if (z < 0.05 || LK.refl !== 'simple') return; // 4.30: the look's reflections (a mirror floor draws its own)
    const k = Math.min(1, z / (G.zs * 0.35)) * Math.max(0, Math.min(1, (G.zF * 0.8 - z) / (G.zF * 0.3))) * fade;
    if (k < 0.02) return;
    const rk = LK.reflWish === 'full' ? 2.4 : 1; // 4.31: a style that wants a full reflection gets a clear one even on Simple
    R3.L.floor.q(x0, -y0, z, x1, -y0, z, x1, -y1, z, x0, -y1, z, col(hex, 0.2 * k * rk, 1.1), col(hex, 0.2 * k * rk, 1.1), col(hex, 0.03 * k * rk), col(hex, 0.03 * k * rk));
  }

  /**
   * A note: a glassy block in its string's colour at its string's height in
   * its fret's lane, facing you, with a bright rim; a thin stem down to the
   * floor with its fret number there.
   */
  /**
   * 4.30: note finishes. face: the block's front (dark to string colour); top/bot: the raised face inside
   * the rim; faceK its brightness; bevel: how the edge round the face is lit; rim: the glowing rim's
   * strength (rimW: how much white is in it); bar: the light bar across the middle (barHex: its colour);
   * shine, halo, edge: the shine, the glow as a note nears, an open string's top light.
   * Only colours and light: every finish draws the same shapes in the same places.
   */
  const GEM_FINISH = {
    solid: { face: 0.42, top: 0.62, bot: 0.3, faceK: 1, bevel: 'string', rim: 1, rimW: 0, bar: 1, barHex: null, shine: 1, halo: 1, edge: 1 },
    satin: { face: 0.6, top: 0.8, bot: 0.56, faceK: 1, bevel: 'satin', rim: 0.45, rimW: 0, bar: 0, barHex: null, shine: 0.55, halo: 0.6, edge: 0.6 },
    glass: { face: 0.15, top: 0.42, bot: 0.05, faceK: 1.05, bevel: 'chrome', rim: 0.9, rimW: 0.6, bar: 0.3, barHex: null, shine: 1.8, halo: 0.8, edge: 1.2 },
    neon: { face: 0.1, top: 0.2, bot: 0.04, faceK: 1, bevel: 'dark', rim: 1.35, rimW: 0, bar: 0, barHex: null, shine: 0, halo: 1.1, edge: 0.4 },
    paint: { face: 0.72, top: 0.82, bot: 0.66, faceK: 0.92, bevel: 'paint', rim: 0.4, rimW: 0, bar: 1.4, barHex: '#f0c062', shine: 0.25, halo: 0.6, edge: 0.5 },
    flat: { face: 0.92, top: 0.92, bot: 0.92, faceK: 1, bevel: 'flat', rim: 0.9, rimW: 0.85, bar: 0, barHex: null, shine: 0, halo: 0.45, edge: 0.8 },
  };
  function buildGem(nt, z, an, missed, mute, inChord = false, box = null, flare = 0, fade = 1, hold = false) {
    // held on from the note before (linkNext): no new gem, its sustain just carries on
    if (nt.linked) return;
    const { solid, alpha, glow } = R3.L;
    const hdG = HX.owns('gem'); // 4.34: the style's own note (the usual one keeps its place, unseen)
    const s = nt.s;
    const hex = missed ? '#5a6078' : STRING[s];
    const dark = missed ? '#3c4050' : STRING_DARK[s];
    const near = Math.max(0, 1 - Math.abs(z) / (G.zs * 0.5));
    const big = 1 + flare * 0.25;
    const y = strH(s);
    const DEPTH = 0.14;
    // 4.30: the look's note finish (gemFinish): colour and light only, the block's shape and size never change
    const F = GEM_FINISH[LK.gem] || GEM_FINISH.solid;
    const faceT = F.face;
    const rimM = F.rim;
    const shineM = F.shine;
    const rimK = (missed ? 0.8 : 1.4 + 0.8 * near + 2 * flare) * fade * rimM;
    if (nt.f === 0) {
      // an open string: a bar across the hand position (or the chord's frame)
      const xa = (box ? box[0] : anX0(an)) + 0.1;
      const xb = (box ? box[1] : anX1(an)) - 0.1;
      const hh = G.gy * 0.14 * big;
      if (hdG) {
        R3.mute(true);
        HX.gem(1, (xa + xb) / 2, y, z, (xb - xa) / 2, hh, DEPTH, hh * 0.8, hex, missed, near, flare, fade, gemFlags(nt, mute, inChord) + (hold ? 16 : 0));
      }
      solid.box(xa, xb, y - hh, y + hh, z, z + DEPTH, mix(dark, hex, faceT, fade), col(hex, fade, 1.2), col(dark, fade));
      if (LK.shadows && !missed && z > 0.05) R3.L.floor.halo((xa + xb) / 2, 0.003, z + DEPTH * 0.5, (xb - xa) / 2 + 0.15, 0.22, '#000000', 0.3 * fade, 1, 'y', 12);
      glow.up(xa, xb, y - hh, y + hh, z - 0.005, col(hex, 0.55 * fade * (missed ? 0.3 : 1), rimK));
      // 4.17: a light line along its top edge, a soft glow as it nears, its reflection on the floor
      if (!missed) {
        glow.up(xa, xb, y + hh * 0.45, y + hh, z - 0.007, col('#ffffff', 0.35 * fade * F.edge, 1));
        if (near > 0.05) glow.acrossSoft(xa - 0.1, xb + 0.1, y - hh * 4, y + hh * 4, z + 0.01, col(hex, 0.16 * near * fade * F.halo));
        gemReflection(xa, xb, y - hh, y + hh, z, hex, fade * 0.5);
      }
      if (hdG) R3.mute(false);
      return;
    }
    const x = laneC(nt.f);
    const lw = laneW(nt.f);
    const hw = lw * (inChord ? 0.27 : 0.3) * big;
    const hh = G.gy * (inChord ? 0.4 : 0.44) * big;
    if (!inChord && z > G.zs * 0.1 && z < G.zF * 0.75) {
      // a thin stem down to the floor, a mark in the lane, and the fret number there
      alpha.up(x - 0.012, x + 0.012, 0, y - hh, z + DEPTH * 0.5, col(hex, 0.75));
      alpha.flat(x - lw * 0.32, x + lw * 0.32, z - 0.05, z + 0.09, 0.012, col(hex, 0.55));
      label(mute || nt.mute ? '×' : String(fretText(nt.f, an, H.cap)), x, 0, z - 0.3, { size: 0.42 * lw, min: 11, max: 36, gold: true, grey: missed, capo: an.near });
    }
    // the block: dark glass front, lit top, darker sides
    if (hdG) {
      R3.mute(true);
      HX.gem(0, x, y, z, hw, hh, DEPTH, Math.min(hw, hh) * 0.32, hex, missed, near, flare, fade, gemFlags(nt, mute, inChord) + (hold ? 16 : 0));
    }
    solid.box(x - hw, x + hw, y - hh, y + hh, z, z + DEPTH, mix(dark, hex, missed ? 0.15 : faceT, fade, 1 + 0.3 * near), col(hex, fade, 1.1), col(dark, fade, 0.85));
    // 4.30: a soft contact shadow on the floor under the note (looks with shadows)
    if (LK.shadows && !missed && z > 0.05) R3.L.floor.halo(x, 0.003, z + DEPTH * 0.5, hw * 1.7, 0.24, '#000000', 0.32 * fade, 1, 'y', 12);
    // bright rim around the front, and a light bar across the middle
    const rim = Math.min(hw, hh) * 0.3;
    // 4.17: inside the rim the face is raised and bevelled like a cut stone: the top bevel catches the
    // light, the bottom one is in shadow, the face itself lighter at the top
    const bev = rim * 0.75;
    const BZ = 0.02;
    const ox = hw - rim;
    const oy = hh - rim;
    const ix = ox - bev;
    const iy = oy - bev;
    const zb = z - 0.001;
    const zi = z - BZ;
    const kf = 1 + 0.3 * near;
    // the bevel round the face: lit from above in the string's colour (solid), chrome (glass), dark
    // (neon), chipped warm paint (painted), or one flat colour (flat)
    const [cTop, cBot, cL, cR] = missed || F.bevel === 'string'
      ? [mix(hex, '#ffffff', missed ? 0.1 : 0.4, fade, 1.15 * kf), col(dark, fade, 0.8), mix(dark, hex, 0.62, fade, kf), mix(dark, hex, 0.38, fade, kf)]
      : F.bevel === 'satin'
        ? [mix(hex, '#ffffff', 0.22, fade, kf), mix(dark, hex, 0.35, fade, 0.9), mix(dark, hex, 0.7, fade, kf), mix(dark, hex, 0.55, fade, kf)]
        : F.bevel === 'chrome'
          ? [col('#eef2f7', fade, kf), col('#2e343c', fade), col('#b9c2cc', fade, kf), col('#6f7a86', fade, kf)]
          : F.bevel === 'dark'
            ? [mix(dark, '#000000', 0.3, fade), mix(dark, '#000000', 0.7, fade), mix(dark, '#000000', 0.5, fade), mix(dark, '#000000', 0.6, fade)]
            : F.bevel === 'paint'
              ? [mix(hex, '#f3e4c4', 0.45, fade, kf), mix(dark, '#1a120a', 0.35, fade), mix(dark, hex, 0.75, fade, kf), mix(dark, hex, 0.5, fade, kf)]
              : [col(hex, fade, kf), col(hex, fade, kf), col(hex, fade, kf), col(hex, fade, kf)];
    solid.q(x - ox, y + oy, zb, x + ox, y + oy, zb, x + ix, y + iy, zi, x - ix, y + iy, zi, cTop, cTop, cTop, cTop);
    solid.q(x - ix, y - iy, zi, x + ix, y - iy, zi, x + ox, y - oy, zb, x - ox, y - oy, zb, cBot, cBot, cBot, cBot);
    solid.q(x - ox, y - oy, zb, x - ix, y - iy, zi, x - ix, y + iy, zi, x - ox, y + oy, zb, cL, cL, cL, cL);
    solid.q(x + ix, y - iy, zi, x + ox, y - oy, zb, x + ox, y + oy, zb, x + ix, y + iy, zi, cR, cR, cR, cR);
    const fTop = mix(dark, hex, missed ? 0.25 : F.top, fade, kf * F.faceK);
    const fBot = mix(dark, hex, missed ? 0.1 : F.bot, fade, kf * F.faceK);
    solid.q(x - ix, y - iy, zi, x + ix, y - iy, zi, x + ix, y + iy, zi, x - ix, y + iy, zi, fBot, fBot, fTop, fTop);
    // 4.2.1: in its last tenth of a second the rim goes white-hot, as in Rocksmith
    const rimHex = F.rimW ? mixHex(hex, '#ffffff', F.rimW, 8) : hex;
    const rc = flare > 0.05 || (near > 0.8 && !missed) ? col('#ffffff', fade, rimK) : col(missed ? hex : rimHex, fade, rimK);
    const zf = zi - 0.006;
    glow.up(x - hw, x + hw, y + hh - rim, y + hh, zf, rc);
    glow.up(x - hw, x + hw, y - hh, y - hh + rim, zf, rc);
    glow.up(x - hw, x - hw + rim, y - hh, y + hh, zf, rc);
    glow.up(x + hw - rim, x + hw, y - hh, y + hh, zf, rc);
    // the light bar across the middle (painted notes: a strip of gold gaffer tape)
    glow.up(x - hw * 0.55, x + hw * 0.55, y - rim * 0.45, y + rim * 0.45, zf, col(missed || !F.barHex ? hex : F.barHex, fade * 0.9 * (missed ? 1 : F.bar), rimK * 0.9));
    if (!missed) {
      // a soft shine across the top left of the face (still: it never moves or blinks)
      glow.bar([x - ix, y + iy * 0.05, zf], [x - ix * 0.05, y + iy, zf], Math.min(ix, iy) * 0.55, col('#ffffff', 0.05 * fade * shineM), col('#ffffff', 0.2 * fade * shineM), 'z');
      // a light inside that grows as the note reaches the neck, and a soft round glow around it
      if (near > 0.05) {
        glow.halo(x, y, zf - 0.002, ix * 1.3, iy * 1.4, mixHex(hex, '#ffffff', 0.5, 8), 0.5 * near * near * fade * F.halo, 1.2);
        glow.halo(x, y, z + 0.01, hw * 2.6, hh * 2.4, hex, 0.24 * near * fade * F.halo, 1.1);
      }
      gemReflection(x - hw, x + hw, y - hh, y + hh, z, hex, fade);
    }
    if (hdG) R3.mute(false);
    if (nt.accent && !missed) {
      const p = rim * 1.6;
      for (const [a0, a1, b0, b1] of [[x - hw - p, x + hw + p, y + hh + p * 0.4, y + hh + p], [x - hw - p, x + hw + p, y - hh - p, y - hh - p * 0.4], [x - hw - p, x - hw - p * 0.4, y - hh - p, y + hh + p], [x + hw + p * 0.4, x + hw + p, y - hh - p, y + hh + p]]) glow.up(a0, a1, b0, b1, zf, col('#ffffff', 0.9 * fade, 1.5));
    }
    const tech = nt._tech || (nt._tech = noteTech(nt));
    if (tech.bend > 0 && !missed) {
      // a bend (also one coming later on a note held from this one): a bright upward chevron on the note's face
      const cy = y + hh * 0.05;
      const ac = col('#fff3d6', fade, 1.6);
      glow.bar([x - hw * 0.55, cy - hh * 0.35, zf - 0.003], [x, cy + hh * 0.45, zf - 0.003], rim * 0.95, ac, undefined, 'z');
      glow.bar([x, cy + hh * 0.45, zf - 0.003], [x + hw * 0.55, cy - hh * 0.35, zf - 0.003], rim * 0.95, ac, undefined, 'z');
    }
    if (mute || nt.mute) {
      glow.bar([x - hw * 0.5, y - hh * 0.6, zf - 0.002], [x + hw * 0.5, y + hh * 0.6, zf - 0.002], rim * 0.9, col('#ffffff', fade, 1.3), undefined, 'z');
      glow.bar([x - hw * 0.5, y + hh * 0.6, zf - 0.002], [x + hw * 0.5, y - hh * 0.6, zf - 0.002], rim * 0.9, col('#ffffff', fade, 1.3), undefined, 'z');
    }
    // technique tags above the note
    if (!inChord && z > 0.2) {
      const marks = [];
      if (nt.hammerOn) marks.push('H');
      if (nt.pullOff) marks.push('P');
      if (nt.tap) marks.push('T');
      if (nt.palmMute) marks.push('PM');
      if (nt.harmonic) marks.push('◆');
      if (nt.pinchHarmonic) marks.push('PH');
      if (nt.slap) marks.push('S');
      if (nt.pop) marks.push('Pop');
      // every technique shows on the gem, together (a bend with vibrato says both), even
      // when it happens later on a note held on from this one
      if (tech.bend) marks.push(`${tech.pre ? 'pre ' : ''}↑${bendLabel(tech.bend)}${tech.release ? '↓' : ''}`);
      if (tech.vibrato) marks.push('~');
      if (nt.tremolo) marks.push('///');
      if (tech.slide && !(nt.sus > 0.06 && !nt.chain)) marks.push(tech.slide === 'up' ? '↗' : '↘');
      if (marks.length) label(marks.join(' '), x, y + hh + G.gy * 0.35, z, { size: 0.24, min: 12, max: 20, hide: 11, weight: 800, pill: true });
    }
  }

  /** 4.34: what a style's own note shows: 1 accent, 2 muted, 4 a bend, 8 in a chord. */
  function gemFlags(nt, mute, inChord) {
    const tech = nt._tech || (nt._tech = noteTech(nt));
    return (nt.accent ? 1 : 0) + (mute || nt.mute ? 2 : 0) + (tech.bend > 0 ? 4 : 0) + (inChord ? 8 : 0);
  }

  /** Where a chord's frame sits across the neck. */
  function chordBox(tg, an) {
    const [left, right] = chordSpan(tg.notes, an);
    return [XF(left), XF(right)];
  }

  /**
   * A chord: an upright glowing frame standing on the highway across the
   * hand position, from the floor to just above the top string. The first
   * of a run holds its notes; repeats are lower, empty frames, so the
   * strumming reads as steps.
   */
  function buildChord(tg, z, an, missed, flare = 0) {
    const { alpha, glow, solid } = R3.L;
    const [xa, xb] = chordBox(tg, an);
    // as in the game, the frame reaches just above the highest string the chord uses
    const topL = Math.max(...tg.notes.map((nt) => level(nt.s)));
    const yT = nY(topL) + G.gy * 0.55;
    const DZ = 0.3;
    const accent = tg.notes.some((x) => x.accent);
    const ec = missed ? col('#6e748c', 0.9) : boxCol(1, 0.85 + 2 * flare);
    const w = 0.04;
    // 4.2.1c: at the neck the box there takes over; drawing this frame too showed a second,
    // smaller box inside it. Its notes still land.
    if (z < G.zs * 0.03 && !missed && !flare) {
      if (tg.repeat) return;
      for (const nt of tg.notes) buildGem(nt, z, an, missed, tg.kind === 'mute', true, [xa, xb], flare);
      return;
    }
    // smoked glass inside, the top face, and a dimmer back frame for depth (4.34: a style can tint the glass)
    const cg = HX.chordGlass();
    alpha.up(xa, xb, 0, yT, z, missed ? col('#3a3e4c', 0.3) : col(cg ? cg[0] : '#0b2a36', 0.42), missed ? col('#3a3e4c', 0.3) : col(cg ? cg[1] : '#103a48', 0.42));
    alpha.flat(xa, xb, z, z + DZ, yT, missed ? col('#5a6078', 0.25) : col(cg ? cg[1] : '#0e3646', 0.6));
    const bc = missed ? col('#6e748c', 0.4) : boxCol(0.5, 0.9);
    for (const [p, q] of [[[xa, 0, z + DZ], [xa, yT, z + DZ]], [[xb, 0, z + DZ], [xb, yT, z + DZ]], [[xa, yT, z + DZ], [xb, yT, z + DZ]]]) alpha.bar(p, q, w * 0.7, bc, bc, 'z');
    alpha.bar([xa, yT, z], [xa, yT, z + DZ], w, bc);
    alpha.bar([xb, yT, z], [xb, yT, z + DZ], w, bc);
    // the front frame, glowing (4.34: a style's own frame, drawn like its notes)
    const hdG = HX.owns('gem');
    if (hdG) {
      R3.mute(true);
      const fh = missed ? '#6e748c' : boxHex();
      HX.gem(2, xa, (yT + w) / 2, z - w, w, (yT + w) / 2, 2 * w, w * 0.9, fh, missed, 0, flare, 1, 0);
      HX.gem(2, xb, (yT + w) / 2, z - w, w, (yT + w) / 2, 2 * w, w * 0.9, fh, missed, 0, flare, 1, 0);
      HX.gem(2, (xa + xb) / 2, yT, z - w, (xb - xa) / 2 + w, w, 2 * w, w * 0.9, fh, missed, 0, flare, 1, 0);
    }
    solid.box(xa - w, xa + w, 0, yT + w, z - w, z + w, ec);
    solid.box(xb - w, xb + w, 0, yT + w, z - w, z + w, ec);
    solid.box(xa - w, xb + w, yT - w, yT + w, z - w, z + w, ec);
    if (!missed) {
      const gc = boxCol(0.1 + 0.3 * flare);
      glow.up(xa - 0.12, xa + 0.12, 0, yT + 0.1, z - 0.01, gc);
      glow.up(xb - 0.12, xb + 0.12, 0, yT + 0.1, z - 0.01, gc);
      glow.up(xa - 0.12, xb + 0.12, yT - 0.1, yT + 0.12, z - 0.01, gc);
    }
    if (hdG) R3.mute(false);
    if (accent && !missed) {
      const p = 0.09;
      const c = col('#ffffff', 0.85, 1.2);
      glow.up(xa - p - 0.03, xb + p + 0.03, yT + p, yT + p + 0.03, z - 0.01, c);
      glow.up(xa - p - 0.03, xa - p, 0, yT + p + 0.03, z - 0.01, c);
      glow.up(xb + p, xb + p + 0.03, 0, yT + p + 0.03, z - 0.01, c);
    }
    if (tg.kind === 'mute') label('×', (xa + xb) / 2, yT / 2, z, { size: 0.5, min: 12, max: 40 });
    if (tg.repeat) return; // the same chord again: just its frame, so the rhythm reads at a glance
    if (z > G.zs * 0.15) {
      for (const f of [...new Set(tg.notes.filter((n) => n.f > 0).map((n) => n.f))]) label(String(fretText(f, an, H.cap)), laneC(f), 0, z - 0.3, { size: 0.32, min: 8, max: 28, hide: 9, weight: an.near ? 900 : 800, capo: an.near, color: '#f4cf75' });
    }
    for (const nt of tg.notes) buildGem(nt, z, an, missed, tg.kind === 'mute', true, [xa, xb], flare);
    const named = an.near && tg.capo ? tg.capo.shape : tg.name;
    if (named && z > 0.2 && prefs.chordLabels) label(named, xa + 0.6, yT + G.gy * 0.5, z, { size: 0.24, min: 11, max: 22, hide: 11, weight: 800, pill: true, color: '#ffffff' });
  }

  // --------------------------------------------------------- hit feel --
  // The moment a note lands and you hit it, its string blazes along its whole
  // length, light posts stand at its fret, the note flares on the neck and
  // sparks fly. A held note keeps its string lit. Miss it and nothing lights:
  // the note passes the neck, grey.
  // 4.61: hitfx.js draws it, the same way in every style; a style's own sparks and shock wave come on top.
  const hitFx = createHitFx({ G, XF, anX0, anX1, noteX, laneC, laneW, strH, STRING, chordBox });
  /** A note played right. ms: how far off it was, early (−) or late, in the song's own time (null: not known). */
  function showHit(tg, ms, watched = false) {
    const now = performance.now();
    for (const n of tg.notes) if (!n.mute) feat.note(n.s, n.f, true);
    // in real time, with your timing check's delay taken off: playing with what you hear is on time
    const off = watched ? 0 : ms === null ? null : ms / (stage.engine.speed || 1) - (H.training && !H.training.lesson ? 0 : prefs.offsetMs || 0);
    const hit = { id: tg.id, at: now, chord: isChord(tg), until: tg.t + (tg.sus || 0), offset: off, way: wayOf(off), ring: 1 };
    H.hits.push(hit);
    for (const nt of tg.notes) H.bursts.push({ s: nt.s, f: nt.f, at: now, until: hit.until, hit });
  }
  function onJudged(e) {
    extras.judged(e);
    const tg = H.targets[e.id];
    if (!tg) return;
    watchNote(e, tg);
    if (!e.hit) {
      if (H.misses.length > 6) H.misses.shift();
      H.misses.push({ id: e.id, at: performance.now() });
      return;
    }
    // (shown already, the moment it was heard; otherwise now)
    if (H.shownHit.delete(e.id)) return;
    const st = H.judge && H.judge.state.get(e.id);
    showHit(tg, st && tg.kind !== 'mute' ? st.offset : null);
    // 4.17: the sparks are worked out from the hit itself, in buildSparks
  }
  /** Drops what has burnt out (in place: nothing new is made each frame). */
  function keepLit(list, now, t) {
    let n = 0;
    for (const x of list) if (now - x.at < 700 || t < x.until) list[n++] = x;
    list.length = n;
  }

  function buildHits(t, a) {
    const now = performance.now();
    keepLit(H.hits, now, t);
    keepLit(H.bursts, now, t);
    const F = HIT_LEVELS[hitFeel(prefs)]; // 4.61: Hit feedback: Subtle, Clear, Big
    const calm = calmMotion();
    // 4.31: the style's Effects: Full 1 (as always), Calm about half, Off none (only the note's own flare)
    const fxK = LK.fxK ?? 1;
    // 4.34: each new hit, once, to a style's own effects (sparks, a flare on its floor, shimmer)
    // 4.34.1: a style with its own hit effect owns the whole look of a hit: the usual white flash, the
    // string's blaze and the ring are left out (they would cover its sparks); Hit feedback and Effects still
    // reach it (e.burst, F.fxK)
    const ownHit = HX.on && !!(HX.style && HX.style.onHit);
    const burstOn = F !== HIT_LEVELS.subtle && !calm;
    if (HX.on) for (const h of H.hits) {
      if (h.hx) continue;
      h.hx = true;
      const tg = H.targets[h.id];
      if (!tg) continue;
      const an = anchorAt(tg.t);
      const ago = Math.min(0.5, Math.max(0, (now - h.at) / 1000));
      for (const nt of tg.notes) if (!nt.linked) HX.hit(nt.f === 0 ? noteX(nt, an) : laneC(nt.f), strH(nt.s), 0, nt.s, nt.f, STRING[nt.s], deadOn(h), h.chord, h.until, ago, burstOn && !h.way); // (a little early or late: half a ring instead of the style's whole one)
    }
    // 1. a style with its own frets: its light posts at the fret wires around what you hit (the chord's box
    // for a chord). The usual frets are lit already as the note lands (buildApproach).
    const hdT = HX.owns('tube');
    const posts = new Map();
    if (hdT) for (const h of H.hits) {
      const tg = H.targets[h.id];
      const k = Math.max(Math.exp(-(now - h.at) / 180)*.4, t < h.until ? .12 : 0) * fxK;
      if (k < 0.03) continue;
      const an = anchorAt(tg.t);
      const xs = h.chord ? chordBox(tg, an) : tg.notes.flatMap((nt) => (nt.f === 0 ? [anX0(an), anX1(an)] : [XF(nt.f - 1), XF(nt.f)]));
      for (const x of xs) posts.set(x.toFixed(3), Math.max(posts.get(x.toFixed(3)) || 0, k));
    }
    // no taller than the frets (4.0.6: taller ones read as pieces sticking out of the neck); 4.34.1: the style's hot colour, not white
    for (const [xs, k] of posts) HX.tube(3, Number(xs), -0.2, -0.065, Number(xs), G.yTop + 0.32, -0.065, 0.035, P.railHot || P.postA, Math.min(1, k * 2.5));
    // 2. the note itself flares on the neck, and stays lit while it rings
    for (const h of H.hits) {
      const tg = H.targets[h.id];
      const age = (now - h.at) / 1000;
      const holding = t < h.until;
      if (!tg) continue;
      if (h.ring === undefined) h.ring = 1;
      const k = Math.max((1 - (age / 0.24) ** 2) * (0.5 + 0.5 * F.pop), holding ? (0.25 + 0.5 * F.hold) * h.ring : 0);
      if (k < 0.04) continue;
      const an = anchorAt(tg.t);
      const fl = Math.exp(-age / 0.11) * F.flare;
      if (h.chord) {
        const box = chordBox(tg, an);
        for (const nt of tg.notes) buildGem(nt, -0.02, an, false, false, true, box, fl, Math.min(1, k * 1.2), holding);
      } else for (const nt of tg.notes) buildGem(nt, -0.02, an, false, tg.kind === 'mute', true, null, fl, Math.min(1, k * 1.2), holding);
    }
    // 3. 4.61: the flash, the ring, the light along the string and on the floor, the glow while it's held
    for (const h of H.hits) {
      const tg = H.targets[h.id];
      if (!tg) continue;
      h.dead = deadOn(h);
      hitFx.hit(R3, h, tg, anchorAt(tg.t), now, t, F, calm, ownHit, HX.on ? 0.4 : 1);
    }
    // a miss: a hollow grey note that sinks, and nothing else
    for (const m of H.misses) {
      const tg = H.targets[m.id];
      if (tg) hitFx.miss(R3, (now - m.at) / 1000, tg, anchorAt(tg.t), F);
    }
    if (LK.sparks) buildSparks(now, fxK * F.sparks); // 4.30: a look can leave the sparks out
    else if (!(HX.style && HX.style.onHit)) styleFx.hits(LK, H.hits, H.targets); // 4.31: the style's own hit effect (4.34: or its own particles)
  }

  // 4.23: less movement: the app's calm setting or Windows' "show animations" switched off
  const reduceQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const calmMotion = () => document.documentElement.dataset.calm === 'true' || !!(reduceQuery && reduceQuery.matches);
  const deadOn = (h) => h.offset !== null && h.offset !== undefined && Math.abs(h.offset) <= 30;
  // a small, fixed random sequence per hit (the same every frame, so sparks never flicker)
  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /**
   * 4.17: sparks in the 3D world (were 2-pixel lines on the screen): little streaks of light that fly
   * up and out from the note you hit, fall, and fade, white-hot at first and cooling to the string's
   * colour (to gold on a long streak). More of them on a dead-on hit. Where each one goes is fixed when
   * you hit, so the same moment always looks the same.
   */
  function buildSparks(now, fxK = 1) {
    const { glow } = R3.L;
    const warm = G.tierW || 0;
    for (const h of H.hits) {
      const age = (now - h.at) / 1000;
      if (age > 0.5) continue;
      const tg = H.targets[h.id];
      if (!tg || h.way) continue; // (4.61: sparks fly for a note on time)
      const an = anchorAt(tg.t);
      const dead = deadOn(h);
      const chord = tg.notes.length > 1;
      for (const nt of tg.notes) {
        if (nt.mute) continue;
        const rnd = seeded((h.id + 1) * 7919 + nt.s * 104729);
        const x0 = noteX(nt, an);
        const y0 = strH(nt.s);
        const n0 = (chord ? 3 : 6) + (dead ? (chord ? 2 : 4) : 0) + Math.round(warm * 2);
        const n = Math.ceil(n0 * (fxK < 0.6 ? 0.5 : Math.min(1.4, 0.4 + 0.6 * fxK))); // Calm or Subtle: half as many, fainter
        const hot = warm > 0.5 ? mixHex(STRING[nt.s], '#ffc060', (warm - 0.3) * 0.8, 8) : STRING[nt.s];
        for (let i = 0; i < n; i++) {
          const ang = Math.PI / 2 + (rnd() - 0.5) * 2.8; // mostly up, fanning out
          const sp = (2.6 + rnd() * 3.4) * (dead ? 1.15 : 1);
          const vx = Math.cos(ang) * sp;
          const vy = Math.sin(ang) * sp * 0.8;
          const vz = -(0.4 + rnd() * 1.2); // toward you
          const life = 0.26 + rnd() * 0.22 + (dead ? 0.08 : 0);
          if (age > life) continue;
          const u = age / life;
          const at = (tt) => [x0 + vx * tt, y0 + vy * tt - 7 * tt * tt, -0.1 + vz * tt];
          const head = at(age);
          const tail = at(Math.max(0, age - 0.06));
          const cool = Math.min(1, u * 1.6);
          const a = (1 - u) * (1 - u * 0.4);
          const c = mix('#ffffff', hot, cool, Math.min(1, a * fxK), 2.2 - 0.7 * cool);
          glow.bar(head, tail, 0.034 * (1 - u * 0.5), c, col(hot, 0), 'z');
        }
      }
    }
  }

  /** MISS and EARLY / LATE spelled out: only with Hit feedback on Big (4.61: the shape of the light says it otherwise). */
  function drawHitsFront(t, a, dt) {
    if (!HIT_LEVELS[hitFeel(prefs)].words) return;
    const now = performance.now();
    // a small MISS over the note you missed (only the latest, so they never pile up)
    const m = H.misses[H.misses.length - 1];
    if (m && now - m.at < 700 && H.targets[m.id]) {
      const tg = H.targets[m.id];
      const an = anchorAt(tg.t);
      const age = (now - m.at) / 700;
      const [px, py] = R3.project(noteX(tg.notes[0], an), G.yTop + G.gy * 1.2 + age * 0.15, 0);
      txt('MISS', '#aacdd7', 900, px, py, Math.round(Math.min(26, HH * 0.022)), 'middle', Math.min(1, (1 - age) * 2.2));
    }
    for (const h of H.hits) {
      const age = (now - h.at) / 1000;
      if (!h.way || age >= 0.7) continue;
      const tg = H.targets[h.id];
      const an = anchorAt(tg.t);
      const top = tg.notes.reduce((m, q) => (strH(q.s) > strH(m.s) ? q : m), tg.notes[0]);
      const [px, py0] = R3.project(noteX(tg.notes[0], an), strH(top.s), 0);
      txt(h.offset < 0 ? 'EARLY' : 'LATE', h.offset < 0 ? '#9fe6ff' : '#ffd38a', 900, px, py0 - 26 - age * 30, Math.round(Math.min(22, HH * 0.02)), 'bottom', Math.min(1, (0.7 - age) * 3));
    }
  }

  /** 4.60: one word about how you played it: "↑ more", "wider", or a tick. */
  function drawWords() {
    const now = performance.now();
    H.words = (H.words || []).filter((w) => now - w.at < 1100).slice(-2);
    for (const w of H.words) {
      const tg = H.targets[w.id];
      if (!tg || !w.text) continue;
      const age = (now - w.at) / 1100;
      const an = anchorAt(tg.t);
      const [px, py] = R3.project(noteX(tg.notes[0], an) + laneW(Math.max(1, tg.notes[0].f || an.fret)) * 0.9, strH(w.s), 0);
      txt(w.text, w.good ? '#6dffa8' : '#ffd38a', 900, px, py - age * 22, Math.round(Math.min(30, HH * 0.028)), 'middle', Math.min(1, (1 - age) * 2.5), 'left');
    }
  }

  /** Without scoring: notes still land with a soft flash on their string, so the timing reads. */
  function buildLands(t, a) {
    const { glow } = R3.L;
    const now = performance.now();
    H.lands = H.lands.filter((l) => now - l.at < 400 || t < l.until);
    for (const l of H.lands) {
      const tg = H.targets[l.id];
      const age = (now - l.at) / 1000;
      const k = Math.max(Math.exp(-age / 0.15), t < l.until ? 0.45 : 0);
      if (k < 0.05) continue;
      const an = anchorAt(tg.t);
      for (const nt of tg.notes) {
        const x = noteX(nt, an);
        const y = strH(nt.s);
        const r = laneW(Math.max(1, nt.f || an.fret)) * 0.95;
        glow.halo(x, y, -0.07, r, r * 0.55, STRING[nt.s], 0.6 * k, 1.4); // 4.17: round and soft (was a rectangle)
      }
      const box = isChord(tg) ? chordBox(tg, an) : null;
      for (const nt of tg.notes) buildGem(nt, -0.02, an, false, tg.kind === 'mute', true, box, 0, k * 0.8);
    }
  }

  // -------------------------------------------------------------- HUD --
  let lastSec = -2;
  let scoreHtml = null;
  const setScore = (html) => {
    if (html !== scoreHtml) score.innerHTML = scoreHtml = html;
  };
  // 4.61: the essentials (streak and accuracy) close to the strings while the settings panel covers the right side
  const glStreak = h('b.hw-glance-n');
  const glAcc = h('i');
  const glance = h('div.hw-glance', { 'aria-hidden': 'true' }, glStreak, h('span.hw-glance-bar', null, glAcc), h('span.hw-glance-pct'));
  root.append(glance);
  let glKey = '';
  function updateGlance() {
    const on = mixOpen && !!H.judge && scoreOn() && rig.on && !aside() && !H.training && H.judge.judged > 0;
    const pct = on ? Math.round(H.judge.accuracy * 100) : 0;
    const n = on ? streakNow() : 0;
    const key = on ? `${n}|${pct}` : '';
    if (key === glKey) return;
    glKey = key;
    glance.classList.toggle('on', on);
    if (!on) return;
    glStreak.textContent = String(n);
    glance.dataset.step = String(streakStep(n) * 4);
    glAcc.style.transform = `scaleX(${pct / 100})`;
    glance.lastChild.textContent = `${pct}%`;
  }
  let lastTime = '';
  function updateHud(t) {
    updateGlance();
    const tab = H.tab;
    const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const tt = `${fmt(Math.max(0, t))} / ${fmt(stage.engine.duration || 0)}`;
    if (tt !== lastTime) time.textContent = lastTime = tt;
    if (playBtn.dataset.pl !== String(!!stage.engine.playing)) {
      playBtn.dataset.pl = String(!!stage.engine.playing);
      playBtn.innerHTML = icon(stage.engine.playing ? 'pause' : 'play');
    }
    if (tab) {
      const secs = tab.sections;
      let cur = -1;
      secs.forEach((s, i) => {
        if (t >= s.start && t < s.end) cur = i;
      });
      if (cur !== lastSec) {
        lastSec = cur;
        for (const b of sections.querySelectorAll('button')) b.classList.toggle('on', Number(b.dataset.i) === cur);
      }
      const head = sections.querySelector('.hw-head');
      const total = stage.engine.duration || tab.length || 1;
      if (head) head.style.left = `${Math.min(100, (t / total) * 100)}%`;
    }
    renderLoop();
    updateLyrics(H.vis ?? t);
    // your best on this part (full speed), from Progress
    const bestRec = H.song && state.best ? state.best[H.song.id] : null;
    const partKey = H.tab ? (H.tab.type === 'combo' ? 'lead' : H.tab.type) : null;
    const best = bestRec && partKey ? bestRec[partKey] : undefined;
    const bestHtml = best !== undefined ? `<b class="hw-best">${Math.round(best * 100)}%</b><span>best</span>` : '';
    if (H.judge && scoreOn() && rig.on) {
      const acc = H.judge.accuracy;
      setScore(`<b>${acc === null ? '–' : Math.round(acc * 100) + '%'}</b><span>accuracy</span>${bestHtml}<b>${H.judge.streak}</b><span>streak</span><b>${H.judge.hits}/${H.judge.judged}</b><span>notes</span>`);
    } else if (scoreOn() && !rig.on) {
      setScore('<span>Turn on <b>Your guitar</b> to see how you’re playing</span>');
    } else setScore('');
  }

  function jumpTo(t) {
    stage.seek(t);
    if (H.judge) H.judge.rewind(t);
    if (H.ear) H.ear.rewind(t);
  }
  // The repeat: the bar under the strip ("Repeating Verse 2 → Chorus 3", its speed,
  // Speed up each time, ✕), and the repeated sections marked on the strip.
  let loopKey = '';
  /** "Verse 2": the name, numbered when the song has more than one. */
  function secLabel(i) {
    const secs = H.tab ? H.tab.sections : [];
    const n = pretty(secs[i] && secs[i].name);
    let k = 0;
    let all = 0;
    secs.forEach((x, j) => {
      if (pretty(x.name) !== n) return;
      all++;
      if (j <= i) k++;
    });
    return all > 1 ? `${n} ${k}` : n;
  }
  /** The sections a loop covers, as [first, last], or null. */
  function loopSections(loop) {
    const secs = H.tab ? H.tab.sections : [];
    if (!loop || !secs.length) return null;
    if (Number.isInteger(loop.from) && Number.isInteger(loop.to) && secs[loop.from] && secs[loop.to]) return [loop.from, loop.to];
    let a = -1;
    let b = -1;
    secs.forEach((x, i) => {
      if (x.start >= loop.start - 0.05 && x.end <= loop.end + 0.05) {
        if (a < 0) a = i;
        b = i;
      }
    });
    return a < 0 ? null : [a, b];
  }
  /** Repeat sections a..b (either order). The first one you picked stays the anchor for Shift+click. */
  function repeatSections(a, b, anchor = a) {
    const secs = H.tab.sections;
    const i = Math.min(a, b);
    const j = Math.max(a, b);
    const label = i === j ? secLabel(i) : `${secLabel(i)} → ${secLabel(j)}`;
    rep.start({ start: secs[i].start, end: secs[j].end, label, from: i, to: j, anchor });
    did('repeat');
    // carry on if you're already playing inside it, else start just before it
    const t = stage.engine.position;
    if (t < secs[i].start - 1.5 || t >= secs[j].end) jumpTo(Math.max(0, secs[i].start - 1));
    renderLoop(true);
  }
  function renderLoop(force) {
    const loop = rep.loop || (stage.getLoop ? stage.getLoop() : null);
    const key = loop ? `${loop.start}-${loop.end}` : '';
    if (key === loopKey && !force) return;
    loopKey = key;
    root.classList.toggle('hw-repeating', !!loop);
    const r = loopSections(loop);
    for (const b of sections.querySelectorAll('button[data-i]')) {
      const i = Number(b.dataset.i);
      const inside = !!(r && i >= r[0] && i <= r[1]);
      b.classList.toggle('looping', inside);
      b.classList.toggle('loop-first', inside && i === r[0]);
      b.classList.toggle('loop-last', inside && i === r[1]);
      const rp = b.querySelector('.hw-sec-rep');
      if (rp) {
        const t = inside ? 'Stop repeating' : r ? `Repeat ${secLabel(i)} (Shift+click: stretch the repeat to here)` : `Repeat ${secLabel(i)} (Shift+click another to repeat several)`;
        rp.title = t;
        rp.setAttribute('aria-label', t);
      }
    }
  }
  rep.addEventListener('change', () => H.open && renderLoop(true));

  function renderControls() {
    if (H.open) renderDropPop();
    const t = H.tab;
    setHtml(titleBox, 'title', H.song ? `<b>${esc(H.song.title)}</b><span>${esc(H.song.artist)}${t ? ` · ${esc(t.tuningName || '')}` : ''}</span>` : '');
    capo.look();
    paintModes();
    const hasStems = stage.stems().length > 0;
    const w = !!prefs.watch && !sing.karaoke;
    watchBtn.setAttribute('aria-pressed', String(w));
    setHtml(watchBtn, 'watch', `${icon('eye')}<span>${w ? 'Stop watching' : 'Watch'}</span>${w || drumming() ? '' : icon('chevron')}`);
    watchBtn.title = w ? 'Stop watching and play it yourself' : 'See how it’s played. Nothing is scored';
    watchSign.paint(w && H.open && !H.training && !H.preview && !!H.tab, !keys.active && !drumming());
    editBtn.hidden = !(t && t.mine && t.partId);
    const pa = hasStems && (prefs.playAlong ?? true);
    playAlong.setAttribute('aria-pressed', String(pa));
    playAlong.textContent = hasStems ? (pa ? `Play along · ${instrument()} muted` : 'Play along') : 'Play along · needs stems';
    const muted = rig.on && rig.muted;
    guitarBtn.classList.toggle('muted', muted);
    guitarBtn.setAttribute('aria-pressed', String(rig.on && !rig.muted));
    guitarBtn.title = !rig.on ? 'Your guitar isn’t connected' : muted ? 'Your guitar is muted: click to hear it' : 'Mute your guitar';
    guitarBtn.setAttribute('aria-label', guitarBtn.title);
    setHtml(guitarBtn, 'guitar', icon(muted || !rig.on ? 'volumeOff' : 'volume'));
    const mineT = (tonelib.list || []).find((x) => x.id === rig.toneId);
    const cur = rig.mode === 'song' ? songToneAt(stage.engine.position) : null;
    // the key it's on and its name; guitar or bass only when that isn't what you picked
    const toneName = rig.mode === 'song' ? (cur && cur.name && !/^(default|base|tone)$/i.test(cur.name) ? cur.name : 'Song’s own tone') : rig.mode === 'live' && rig.liveTone ? rig.liveTone.name : mineT ? mineT.name : (TONES.find((x) => x.id === rig.toneId) || {}).name || 'Tone';
    const onKey = activeSlot();
    const odd = rig.instrument && rig.instrument !== instrument();
    setHtml(toneBtn, 'tone', `${onKey ? `<b class="hw-tone-key" style="--gel:${onKey === 1 ? '#ff6b3d' : SLOT_GELS[onKey - 1]}">${esc(slotKey(onKey))}</b>` : icon('amp')}${odd ? instrumentTag(rig) : ''}<span>${esc(toneName)}</span>${rig.capture ? '<span class="real-badge sm" title="A real amp is playing">REAL</span>' : ''}${icon('chevron')}`);
    toneBtn.title = `Your tone: ${toneName}${rig.mode === 'song' ? ' (the song’s own)' : ''}${rig.capture ? ', through a real amp' : ''}. Click for all of them, or press its number.`;
    toneBtn.hidden = !rig.on;
    rigBox.classList.toggle('real', !!rig.capture);
    paintSpeedChip(speedChip, stage.engine.speed || 1);
    // section strip (the same song part and length: left as it is)
    const total = (t && (stage.engine.duration || t.length)) || 1;
    if (!changed('sections', JSON.stringify([t && t.id, total, t && t.sections]))) return;
    sections.innerHTML = '';
    if (t && t.sections.length) {
      // 4.2: a long section (some songs have only one or two) goes to the spot you click,
      // like the arrow keys; a normal one goes to its start. The time shows as you hover.
      const LONG = 30;
      const fmt = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
      const spotIn = (b, e, a, z) => {
        const r = b.getBoundingClientRect();
        const f = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
        return a + f * (z - a);
      };
      const hoverTime = (b, a, z, name) => {
        if (z - a <= LONG) return;
        b.onpointermove = (e) => {
          b.title = `${name}: click to go to ${fmt(spotIn(b, e, a, z))}`;
        };
      };
      if (t.sections[0].start > 0.5) {
        const b0 = h('button', { type: 'button', text: '', title: 'The start' });
        const z0 = t.sections[0].start;
        b0.style.flexGrow = String(z0);
        b0.onclick = (e) => jumpTo(z0 > LONG ? spotIn(b0, e, 0, z0) : 0);
        hoverTime(b0, 0, z0, 'The start');
        sections.append(b0);
      }
      // Drag across the strip (press on one section, let go on another) to repeat them all.
      let drag = null;
      const secAt = (e) => {
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const b = el && el.closest && el.closest('.hw-sections button[data-i]');
        return b ? Number(b.dataset.i) : null;
      };
      const pick = (a, z) => {
        for (const b of sections.querySelectorAll('button[data-i]')) {
          const i = Number(b.dataset.i);
          b.classList.toggle('hw-pick', a !== null && i >= Math.min(a, z) && i <= Math.max(a, z));
        }
      };
      const onMove = (e) => {
        if (!drag) return;
        const i = secAt(e);
        if (i === null || i === drag.to) return;
        drag.to = i;
        drag.moved = drag.to !== drag.from;
        pick(drag.moved ? drag.from : null, drag.to);
      };
      const endDrag = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', endDrag);
        window.removeEventListener('pointercancel', endDrag);
        const d = drag;
        drag = null;
        pick(null, 0);
        if (d && d.moved) {
          repeatSections(d.from, d.to);
          sections.dataset.dragged = '1'; // the click that follows is not a jump
          setTimeout(() => delete sections.dataset.dragged, 0);
        }
      };
      sections.onpointerdown = (e) => {
        const i = secAt(e);
        if (i === null || e.button !== 0 || e.shiftKey) return;
        drag = { from: i, to: i, moved: false };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', endDrag);
        window.addEventListener('pointercancel', endDrag);
      };
      t.sections.forEach((s, i) => {
        // click: jump there (and stop any repeat). The ⟲ on the section repeats it, on purpose only.
        // Shift+click (or Shift+⟲) stretches the repeat to this section; so does a drag across the strip.
        const long = s.end - s.start > LONG;
        const b = h('button', { type: 'button', title: `${secLabel(i)}: click to ${long ? 'go to that spot' : 'jump here'}. Shift+click to repeat up to here.` });
        hoverTime(b, s.start, s.end, secLabel(i));
        b.append(h('span.hw-sec-name', { text: pretty(s.name) }));
        const repBtn = h('span.hw-sec-rep', { role: 'button', title: `Repeat ${secLabel(i)}`, 'aria-label': `Repeat ${secLabel(i)}`, html: icon('repeat') });
        b.append(repBtn);
        b.style.flexGrow = String(Math.max(0.01, s.end - s.start));
        b.dataset.i = String(i);
        b.onclick = (e) => {
          if (sections.dataset.dragged) return;
          const loop = rep.loop || (stage.getLoop ? stage.getLoop() : null);
          const r = loopSections(loop);
          if (e.shiftKey) {
            // stretch the repeat from the section you picked first to this one
            // (nothing repeating: from the section that's playing)
            let anchor = r ? (Number.isInteger(loop.anchor) ? loop.anchor : r[0]) : t.sections.findIndex((x) => stage.engine.position >= x.start && stage.engine.position < x.end);
            if (anchor < 0) anchor = i;
            repeatSections(anchor, i, anchor);
          } else if (e.target.closest('.hw-sec-rep')) {
            if (r && i >= r[0] && i <= r[1]) rep.stop();
            else repeatSections(i, i);
          } else {
            if (loop) rep.stop();
            if (long) {
              // near the start of the section: its start (with a second's run-up), else the spot
              const at = spotIn(b, e, s.start, s.end);
              jumpTo(at - s.start < 3 ? Math.max(0, s.start - 1) : at);
            } else jumpTo(Math.max(0, s.start - 1));
          }
          renderLoop();
        };
        sections.append(b);
      });
      sections.append(h('i.hw-head'));
      renderLoop(true);
      void total;
      lastSec = -2;
    }
  }

  document.addEventListener(
    'keydown',
    (e) => {
      if (!H.open || H.preview || neckOpen()) return; // the 3D neck view takes the keys while it's up, the edit screen its own
      // a menu that's open handles its own keys (arrows, Enter, Escape)
      if (document.querySelector('.menu[role="menu"]')) return;
      if (!syncBox.hidden || trainSnap) {
        if (e.key === 'Escape') closeSync();
        // the timing check plays to the end: no pausing or skipping (Space would press a button)
        if (trainSnap && syncBox.hidden && !e.target.closest?.('input, select, textarea')) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      if (e.key === 'Escape') {
        if (ghost.used) setMixOpen(false);
        else if (keys.ghosting) keys.watchGhost(false);
        else leave();
        e.preventDefault();
        e.stopPropagation();
      } else if ((e.key === 't' || e.key === 'T') && !e.ctrlKey && !e.altKey && !e.metaKey) {
        switchView('tab');
        e.preventDefault();
        e.stopPropagation();
      } else if (drumming() && drums.busyKeys && !e.ctrlKey && !e.altKey && !e.metaKey && e.key.length === 1 && e.code !== 'Space') {
        // drumming on the keys, and one beside them went down too (P is next to L, T is over by D): nothing happens
        e.preventDefault();
        e.stopPropagation();
      } else if (e.code === 'Space' || (drumming() && (e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.altKey && !e.metaKey)) {
        // held down a moment too long it used to stop and start the song over and over. And while you drum on the
        // keys, Space is the kick: it never stops the song, not even when a menu had the keys a moment ago
        if (!e.repeat && !(e.code === 'Space' && stage.engine.playing && drumming() && drums.onKeys)) stage.toggle();
        e.preventDefault();
        e.stopPropagation();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const to = stage.engine.position + (e.key === 'ArrowLeft' ? -5 : 5);
        stage.seek(Math.max(0, to));
        if (H.judge) H.judge.rewind(to);
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );
  rig.addEventListener('change', () => H.open && renderControls());
  stage.engine.addEventListener('speed', () => H.open && renderControls());
  stage.engine.addEventListener('mix', () => H.open && renderControls());

  return {
    open,
    close,
    timingCheck,
    /**
     * The edit screen's preview: this highway, your look and venue, drawing `tab` in a box
     * (the .hw-preview rule places it) on the edit screen's clock: engine = { position, playing,
     * speed } read every frame. Notes light as played; nothing is scored. endPreview() puts
     * the highway back as it was (it reloads its song when next opened).
     */
    preview(song, tab, engine) {
      H.wasOpen = H.open && !H.preview ? H.song : null;
      if (H.open && !H.preview) cancelAnimationFrame(H.raf);
      H.preview = { engine };
      root.classList.add('hw-preview');
      H.song = song;
      H.tab = tab;
      H.parts = [];
      H.targets = buildTargets(tab);
      H.judge = null;
      H.hits = [];
      H.bursts = [];
      H.lands = [];
      H.landNext = undefined;
      if (!H.decorVenue || venueLock(H.decorVenue)) H.decorVenue = VENUE_ALIAS[prefs.venue] || prefs.venue || 'warehouse';
      if (venueLock(H.decorVenue)) H.decorVenue = 'warehouse';
      H.open = true;
      root.hidden = false;
      H.cam.ready = false;
      resize();
      H.last = performance.now();
      H.vclock = NaN;
      loop();
    },
    previewTab(tab) {
      if (!H.preview) return;
      H.tab = tab;
      H.targets = buildTargets(tab);
      H.landNext = undefined;
    },
    previewResize() {
      if (H.preview) (resize(), (H.cam.ready = false));
    },
    endPreview() {
      if (!H.preview) return;
      H.preview = null;
      root.classList.remove('hw-preview');
      cancelAnimationFrame(H.raf);
      H.raf = 0;
      H.open = false;
      root.hidden = true;
      // forget the preview's chart: opening the highway reads the song again
      H.loadToken = (H.loadToken || 0) + 1;
      H.song = null;
      H.tab = null;
      H.targets = [];
      H.judge = null;
      const back = H.wasOpen;
      H.wasOpen = null;
      if (back) open(back);
    },
    /** Your own part (Play my part): the highway on that part, read fresh so a new part is there. */
    async openPart(song, partId) {
      await open(song);
      if (!(H.tab && H.tab.id === partId)) await switchTo('part', partId);
    },
    lesson,
    get isOpen() {
      return H.open;
    },
    songChanged(song) {
      if (!song || (H.song && song.id === H.song.id && H.tab)) return;
      if (H.open) loadSong(song).then(() => (H.cam.ready = false));
      else {
        // closed: forget the old song now, so opening the highway always reads the new one
        H.loadToken = (H.loadToken || 0) + 1;
        H.song = null;
        H.tab = null;
        H.targets = [];
        H.judge = null;
      }
    },
    stemsChanged() {
      if (H.open) {
        applyPlayAlong();
        renderControls();
      }
    },
  };
}
