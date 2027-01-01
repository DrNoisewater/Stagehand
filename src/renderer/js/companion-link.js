/**
 * 4.16: the page's side of the Quest companion. While a headset is connected, tells it where
 * the song is (30 times a second while playing) and does what the headset asks (pick a song,
 * play, pause, seek), exactly as if you'd clicked here. With the companion off, or no headset
 * connected, this does nothing at all.
 */
import { api } from './api.js';
import * as stage from './stage.js';
import * as actions from './actions.js';
import { practice } from './practice.js';
import { clampSpeed } from './speed.js';
import { keyboard } from './midi.js';
import { headSound } from './headsound.js';
import { pianoSound } from './pianosound.js';
import { songSync } from './songsync.js';
import { kitInput } from './kitinput.js';
import { pieces, playPiece } from './pieces.js';
import { lyricsLate } from './lyricstage.js';
import { lyricStyle, lyricsLook, styleVersion, setOf, colourVars, FONTS, SIZES } from './lyric-style.js';
import { toast } from './ui.js';
import { state, setPage } from './store.js';
import { singNews } from './companion-singnews.js';

const r3 = (x) => Math.round((Number(x) || 0) * 1000) / 1000; // to a thousandth: the headset doesn't need more

let clients = 0;
let timer = 0;
let sent = null; // what the headset last heard: send again only when it changed (or now and then)

const now = () => performance.timeOrigin + performance.now();

/** Something on the PC's screen waiting for you that the headset should mention. */
const training = () => !!(window.__shHighway && window.__shHighway.training && window.__shHighway.training());
const syncBox = () => document.querySelector('.hw-syncbox:not([hidden])');
function notice() {
  if (training()) return 'training';
  if (syncBox()) return 'timing';
  return null;
}

// 4.19: the song's parts (lead, rhythm, bass, bonus ones), so the headset can pick one
let partsFor = null; // the song id the list below is for
let partsList = null;
let partsSent = null; // the song id whose list the headset last got
let partsAsked = null;
function partsOf(song) {
  if (!song) return null;
  if (partsFor === song.id) return partsList;
  if (partsAsked !== song.id) {
    partsAsked = song.id;
    Promise.resolve(api.tab.list(song.id))
      .then((list) => {
        if (partsAsked !== song.id) return;
        partsFor = song.id;
        partsList = (list || []).map((p) => ({ id: p.id, name: p.name, type: p.type, bonus: !!p.bonus, tuning: p.tuningName || '' }));
      })
      .catch(() => (partsAsked = null));
  }
  return null;
}
/** The part showing on the PC: the highway's when it's open, else the one the tab view plays. */
function partNow() {
  const hw = HW();
  const tab = hw && hw.open && hw.open() && hw.tab ? hw.tab() : null;
  if (tab) return tab.id || null;
  return (practice.tab && practice.tab.id) || null;
}

/** 4.58: how the piano is going, and whether the song waits for a note. */
const pianoScore = () => {
  const k = HW() && HW().keys;
  if (!k || !k.active) return undefined;
  return { ...(k.score() || { acc: 0, streak: 0, judged: 0 }), waiting: k.waiting() };
};

// 4.65: drums: the score, whether a kit is plugged in, and how far the time they're scored in is from the song's
const drumKit = () => (HW() && HW().drums && HW().drums() && HW().drumkit && HW().drumkit()) || null;
const drumScore = () => {
  const k = drumKit();
  return k ? k.score() || { acc: 0, streak: 0, judged: 0 } : undefined;
};
function drumLag() {
  const S = drumKit() && drumKit().state;
  const engine = stage.engine;
  if (!S || !S.playing || !engine || !engine.playing) return 0;
  const lag = S.vis + ((performance.now() - S.at) / 1000) * S.speed - (engine.position || 0);
  return Math.abs(lag) < 0.5 ? lag : 0;
}
/** A hit from the headset: its time is the PC's clock's; the drums score it where it was on the headset. */
function drumHit(c) {
  const k = drumKit();
  if (!k) return;
  const t = performance.now();
  const at = Math.max(t - 500, Math.min(t, Number(c.at) - performance.timeOrigin || t));
  const speed = (stage.engine && stage.engine.speed) || 1;
  k.strike({ piece: c.piece, vel: c.vel, at: at - (drumLag() / speed) * 1000, from: 'headset', open: !!c.open, quiet: !!c.quiet }); // (quiet: the headset has sounded it)
}
/** The lines and words beside the drum road: [from, to, same as before, a fill, how many more the same]. */
function groove() {
  const P = drumKit() && drumKit().state.part;
  if (!P) return [];
  return P.bars.filter((q) => !q.empty).map((q) => [r3(P.clock.at(q.b)), r3(P.clock.at(q.b + q.n)), q.same ? 1 : 0, q.fill ? 1 : 0, q.left]);
}

/** Which lanes each half bar needs, the rest go dark: [from, to, one bit a lane]. */
function lanes() {
  const P = drumKit() && drumKit().state.part;
  if (!P || !P.use || !P.notes.length) return [];
  const names = ['crash', 'hat', 'snare', 'tom1', 'tom2', 'floor', 'ride'];
  const out = [];
  const last = Math.floor(P.clock.of(Math.max(P.end, P.notes[P.notes.length - 1].t)) / 2) + 1;
  for (let s = Math.floor(P.clock.of(0) / 2); s <= last; s++) {
    const mask = names.reduce((m, p, i) => (P.use.has(`${p}|${s}`) ? m | (1 << i) : m), 0);
    out.push([r3(P.clock.at(s * 2)), r3(P.clock.at(s * 2 + 2)), mask]);
  }
  return out;
}

/** 4.63.1: how loud the song and the piano are, how late the song is, and how Match is going (the bar at the waist). */
const mixNow = () => {
  const k = HW() && HW().keys;
  if (!k || !k.active) return undefined;
  const m = songSync.match;
  return { ...songSync.levels(), ms: songSync.ms, match: m ? { step: m.step, n: m.n, of: m.of } : null };
};

/** 4.62: the time the PC scores the piano in runs a little apart from the song's (its picture's): by how much, in s. */
let lagNow = 0;
function pianoLag(engine) {
  const S = HW() && HW().keys && HW().keys.active && HW().keys.state;
  if (!S || !S.playing || !S.clockAt || !engine || !engine.playing) return lagNow;
  const lag = S.vis + ((performance.now() - S.clockAt) / 1000) * (engine.speed || 1) - (engine.position || 0);
  if (Math.abs(lag) < 0.5) lagNow = Math.abs(lag - lagNow) > 0.1 ? lag : lagNow + (lag - lagNow) * 0.1;
  return Math.round(lagNow * 1000) / 1000;
}

/** How the words look here, for the headset, its colours all worked out. (The usual gold has its own in there already.) */
export function wordLook() {
  const s = lyricStyle();
  const set = setOf(s);
  const font = FONTS.find((f) => f.id === s.font);
  return {
    look: lyricsLook(),
    font: s.font,
    scale: font.scale || 1,
    size: SIZES.find((x) => x[0] === s.size)[2],
    next: s.next,
    plain: set.plain,
    sets: set.id === 'gold' ? undefined : (set.words || [set.colors]).map((c) => Object.values(colourVars(c)).map((v) => v.slice(0, 7))),
  };
}
let lookSent = 0; // the version of that look the headset has

// singing (the microphone is this computer's): your voice and the words' marks for the headset's lane
let singSeen = null; // the marks it has; null: send them all again
function singState() {
  const sing = HW() && HW().sing;
  const n = sing && sing.headsetNow ? sing.headsetNow() : null;
  const piano = HW() && HW().keys && HW().keys.prep ? HW().keys.prep() : null;
  const out = {};
  if (n) {
    const news = singNews(n.result || [], singSeen);
    singSeen = news.seen;
    out.sing = { v: n.v, ok: n.ok, lines: n.lines, of: n.of, streak: n.streak, acc: n.acc, ev: news.ev, reset: news.reset || undefined };
  } else singSeen = null;
  // what's being made now, and how it's really going
  if (piano) out.prep = { what: 'piano', title: piano.title, says: piano.says, share: piano.share, left: piano.left };
  else if (n && n.prep) out.prep = { what: 'sing', says: n.prep.says, share: n.prep.share, left: n.prep.left, holds: n.prep.holds };
  return out;
}

function snapshot() {
  const song = stage.current();
  const engine = stage.engine;
  const info = stage.loadInfo ? stage.loadInfo() : {};
  return {
    song: song ? { id: song.id, title: song.title || '', artist: song.artist || '', length: stage.duration() || song.length || 0 } : null,
    pos: engine ? engine.position || 0 : 0,
    playing: !!(engine && engine.playing),
    speed: (engine && engine.speed) || 1,
    lyricMs: lyricsLate() || undefined, // the Words timing slider
    phase: info.phase || null,
    part: stage.partLabel ? stage.partLabel() || null : null,
    notice: notice(),
    partId: song ? partNow() : null,
    sound: headSound.want ? 'headset' : 'pc',
    venue: (HW() && HW().venue && HW().venue()) || undefined,
    pscore: pianoScore(),
    mix: mixNow(),
    dscore: drumScore(),
    kit: (drumKit() && kitInput.connected) ? true : undefined,
    lag: drumKit() ? r3(drumLag()) : pianoLag(engine),
    dprompt: (drumKit() && drumKit().state.prompt) || undefined,
    ...singState(),
    at: now(),
  };
}

// ------------------------------------------------- the notes, for the VR highway --
const HW = () => window.__shHighway || null;
let chartKey = null;
let chartTargets = null;
let chartPiano = null;
let chartDrums = null;
let chartSing = null;
const FLAG = { mute: 1, hopo: 2, bend: 4, slide: 8, harmonic: 16, vibrato: 32, palmMute: 64, tremolo: 128, accent: 256, tap: 512 };
function flags(n) {
  let f = 0;
  if (n.mute) f |= FLAG.mute;
  if (n.hammerOn || n.pullOff) f |= FLAG.hopo;
  if (n.bend > 0) f |= FLAG.bend;
  if (n.slideTo >= 0 || n.slideUnpitchTo >= 0) f |= FLAG.slide;
  if (n.harmonic || n.pinchHarmonic) f |= FLAG.harmonic;
  if (n.vibrato) f |= FLAG.vibrato;
  if (n.palmMute) f |= FLAG.palmMute;
  if (n.tremolo) f |= FLAG.tremolo;
  if (n.accent) f |= FLAG.accent;
  if (n.tap) f |= FLAG.tap;
  return f;
}
/** The part the highway shows, made small: what the headset needs to draw it (sent once per song and part). */
export function chartOf(song, tab, targets, { venue = null, lowTop = true } = {}) {
  const A = tab.anchors || [];
  // 4.74: by the capo a chord goes by the shape your hand makes (capo.js), as on the highway
  const byCapo = (t) => {
    let a = null;
    for (const x of A) if (x.t <= t + 0.0001) a = x;
    return !!(a && a.near);
  };
  return {
    song: song.id,
    part: tab.type === 'combo' ? 'lead' : tab.type,
    name: tab.name || '',
    strings: tab.strings || (tab.type === 'bass' ? 4 : 6),
    tuning: tab.tuning || [],
    capo: tab.capo || 0,
    length: r3(tab.length),
    venue,
    lowTop,
    beats: (tab.beats || []).map((b) => [r3(b.t), b.m]),
    sections: (tab.sections || []).map((x) => [x.name, r3(x.start), r3(x.end)]),
    anchors: A.map((a) => (a.near ? [r3(a.t), r3(a.end), a.fret, a.width, 1] : [r3(a.t), r3(a.end), a.fret, a.width])),
    targets: targets.map((x) => ({
      i: x.id,
      t: r3(x.t),
      d: r3(x.sus),
      k: x.kind === 'chord' ? 'c' : x.kind === 'mute' ? 'm' : 'n',
      c: (x.capo && byCapo(x.t) ? x.capo.shape : x.name) || '',
      r: x.repeat ? 1 : 0,
      l: x.linked ? 1 : 0,
      p: x.linked ? x.parent : undefined,
      n: x.notes.map((n) => [n.s, n.f, r3(n.sus), flags(n), n.slideTo >= 0 ? n.slideTo : n.slideUnpitchTo >= 0 ? n.slideUnpitchTo : -1, n.bend || 0]),
    })),
  };
}
// 4.61: the words, a line at a time: [[t, how long, text, joined to the next], …] (companion/lyricpane.js)
let linesOf = null;
let linesOut = [];
function linesFor(lines) {
  if (linesOf === lines) return linesOut;
  linesOf = lines;
  linesOut = (lines || []).filter((l) => l.words && l.words.length).map((l) => l.words.map((w) => [r3(w.t), r3(w.d), w.text, w.joined ? 1 : 0]));
  return linesOut;
}
// 4.61: a note heard right goes to the headset at once: [its id, early -1, on time 0, late 1]
const heardSent = new WeakSet();
function heardNews() {
  const hw = HW();
  const out = [];
  for (const x of (hw && hw.heard && !(hw.aside && hw.aside()) && hw.heard()) || []) {
    if (heardSent.has(x)) continue;
    heardSent.add(x);
    if (performance.now() - x.at < 400) out.push([x.id, x.way || 0]);
  }
  return out;
}
// 4.61: the sheet music, for the headset's list (once a headset is there, and when something comes in)
let sheetsFor = null;
function sendSheets() {
  pieces()
    .then((l) => {
      if (l === sheetsFor || clients <= 0) return;
      sheetsFor = l;
      api.companion.live({ type: 'sheets', list: l.map((p) => ({ id: `piece:${p.id}`, title: p.title, artist: p.by || '', know: p.know || '', level: p.level, played: p.at || 0, added: p.added || 0 })) });
    })
    .catch(() => {});
}
function sendChart() {
  const hw = HW();
  const song = stage.current();
  const tab = hw && hw.tab && hw.tab();
  const targets = hw && hw.targets && hw.targets();
  if (!song || !hw || (hw.open && !hw.open())) return; // (no highway yet: nothing to show there)
  const drums = hw.aside && hw.aside() && hw.drums ? hw.drums() : null;
  if (!drums && (!tab || !targets)) return;
  const venue = hw.venue ? hw.venue() : null;
  const lowTop = hw.lowTop ? hw.lowTop() : true;
  const aside = hw.aside ? hw.aside() : false;
  const piano = aside && hw.piano ? hw.piano() : null;
  const lines = hw.lyrics ? hw.lyrics() : [];
  const lyrics = linesFor(lines);
  const sing = (hw.sing && hw.sing.headset && hw.sing.headset()) || undefined; // (the same one until it changes)
  // the headset offers “Sing along” when the song has words and this computer can switch it
  const canSing = !!(hw.sing && hw.vocals && tab && tab.lyrics && tab.lyrics.length);
  const singOn = canSing && !!(hw.sing.active || hw.sing.karaoke);
  const key = `${tab && tab.capo ? tab.capoHow || 'near' : ''}${song.id}|${tab && tab.type}|${tab && tab.name}|${targets && targets.length}|${venue}|${lowTop}|${aside}|${lines.length}|${canSing}|${singOn}`;
  if (key === chartKey && targets === chartTargets && piano === chartPiano && drums === chartDrums && sing === chartSing) return;
  chartKey = key;
  chartPiano = piano; // (the same one comes back until something about it changed)
  chartDrums = drums;
  chartTargets = targets;
  chartSing = sing;
  singSeen = null; // (a chart clears the headset's marks: they all go again)
  const voice = { sing, canSing: canSing || undefined, singOn: singOn || undefined };
  try {
    api.companion.chart(aside ? { song: song.id, aside: true, piano: piano || undefined, drums: drums ? { ...drums, groove: groove(), lanes: lanes() } : undefined, lyrics, ...voice } : { ...chartOf(song, tab, targets, { venue, lowTop }), lyrics, ...voice });
  } catch (_) {}
}

// hits and misses, as the PC's judge calls them
let judgeSeen = null;
let judgeIds = new Set();
function judgeNews() {
  const hw = HW();
  const j = hw && hw.judge ? hw.judge() : null;
  if (!j || !j.state) {
    if (judgeSeen) {
      judgeSeen = null;
      judgeIds = new Set();
      return { off: true };
    }
    return null;
  }
  const out = { hits: j.hits, judged: j.judged, streak: j.streak, best: j.best, ev: [] };
  if (j !== judgeSeen || j.state.size < judgeIds.size) {
    // a new judge, or it started over (a seek): the headset clears its marks
    judgeSeen = j;
    judgeIds = new Set();
    out.reset = true;
  }
  for (const [id, v] of j.state) {
    if (judgeIds.has(id)) continue;
    judgeIds.add(id);
    out.ev.push([id, v.result === 'hit' ? 1 : 0]);
  }
  return out;
}

/** The voice moved, a word was marked, or what's being made got further. */
function singMoved(p, s) {
  const a = p.sing;
  const b = s.sing;
  if (JSON.stringify(p.prep) !== JSON.stringify(s.prep) || !a !== !b) return true;
  return !!b && (b.ev.length > 0 || !!b.reset || a.v !== b.v || a.ok !== b.ok || a.lines !== b.lines || a.of !== b.of || a.streak !== b.streak);
}

let ticks = 0;
function tick() {
  timer = 0;
  if (clients <= 0) return;
  sendChart();
  const s = snapshot();
  const list = partsOf(stage.current());
  // the list goes with the next report after it changes, and again every few seconds
  const partsDue = list && (partsSent !== partsFor || (sent && s.at - (sent.partsAt || 0) > 4000));
  if (partsDue) {
    s.parts = { song: partsFor, list };
    s.partsAt = s.at;
    partsSent = partsFor;
  } else if (sent) s.partsAt = sent.partsAt;
  if (lookSent !== styleVersion()) (s.ly = wordLook()), (lookSent = styleVersion());
  const jn = judgeNews();
  const heard = heardNews();
  if (heard.length) s.heard = heard;
  if (++ticks % 90 === 1) sendSheets();
  if (jn) s.judge = jn;
  const p = sent;
  // while paused, only when something changed (a seek, a new song) or once a second
  const moved = p && p.playing && s.playing ? Math.abs(s.pos - (p.pos + ((s.at - p.at) / 1000) * p.speed)) > 0.002 : true;
  const changed = !p || s.playing || p.playing !== s.playing || (p.song && p.song.id) !== (s.song && s.song.id) || Math.abs(p.pos - s.pos) > 0.01 || p.phase !== s.phase || p.part !== s.part || p.partId !== s.partId || !!s.parts || !!s.ly || p.lyricMs !== s.lyricMs || p.notice !== s.notice || p.speed !== s.speed || p.sound !== s.sound || p.venue !== s.venue || JSON.stringify(p.mix) !== JSON.stringify(s.mix) || (p.pscore || {}).streak !== (s.pscore || {}).streak || (p.pscore || {}).waiting !== (s.pscore || {}).waiting || JSON.stringify(p.dscore) !== JSON.stringify(s.dscore) || p.kit !== s.kit || p.dprompt !== s.dprompt || s.at - p.at > 1000 || singMoved(p, s);
  if (changed || moved || heard.length || (jn && ((jn.ev && jn.ev.length) || jn.reset || jn.off || !p || !p.judge || p.judge.streak !== jn.streak))) {
    sent = s;
    try {
      api.companion.state(s);
    } catch (_) {}
  }
  timer = setTimeout(tick, 33);
}

// 4.58: every key you press on the piano goes to the headset the moment it moves: it lights the key there, and
// with your fingertips it tells the headset where the piano is (companion/pianofind.js)
keyboard.addEventListener('note', (e) => {
  if (clients <= 0) return;
  try {
    api.companion.live({ type: 'key', on: !!e.on, m: e.midi, v: e.vel, at: performance.timeOrigin + e.at });
  } catch (_) {}
});

// 4.65: every hit on the drum kit (or keys) here goes to the headset at once, to light its drum
kitInput.addEventListener('hit', (e) => {
  if (clients <= 0) return;
  const h = e.detail;
  try {
    api.companion.live({ type: 'drumhit', p: h.piece, v: h.vel, at: performance.timeOrigin + h.at });
  } catch (_) {}
});

function setClients(n, ears = 0, early = 0) {
  headSound.setReady(n > 0 ? ears : 0, early, n);
  const before = clients;
  clients = Number(n) || 0;
  if (clients > before) (partsSent = null), (sheetsFor = null), (lookSent = 0); // a headset that just joined gets the parts list (and the sheet music)
  if (clients > 0 && !timer) {
    sent = null;
    tick();
  }
  if (clients <= 0 && timer) {
    clearTimeout(timer);
    timer = 0;
  }
}

// play pressed in the headset while the song is still opening on the PC: it plays once it's ready
let waitPlay = 0;
function playWhenReady() {
  clearTimeout(waitPlay);
  const until = Date.now() + 20000;
  let settle = 0;
  let played = false;
  const step = () => {
    if (!settle && stage.loadInfo && stage.loadInfo().phase === 'ready') settle = Date.now() + 1500;
    waitPlay = 0;
    const phase = stage.loadInfo ? stage.loadInfo().phase : 'ready';
    if (phase === 'ready' && stage.engine && stage.engine.duration !== 0) {
      // the PC may offer the timing check just as the song gets ready: play from the headset means "not now"
      const box = syncBox();
      const notNow = box && !training() && box.querySelector('.btn.ghost');
      if (notNow) notNow.click();
      if (!stage.engine.playing && (!played || notNow)) stage.toggle();
      played = true;
      // keep an eye out a moment longer, in case it shows up a beat later
      if (Date.now() < settle) waitPlay = setTimeout(step, 150);
      return;
    }
    if (phase === 'error' || Date.now() > until) return;
    waitPlay = setTimeout(step, 100);
  };
  step();
}

// 4.66.1 (the user: “the song paused… I'm not even using the Quest”): a headset stops the song by itself (off your head,
// asleep, its own menu up) only while you play from it: the last thing you pressed was in there, not on this computer
const PRESSED = new Set(['play', 'pause', 'toggle', 'pick', 'mode', 'seek', 'speed', 'part']);
let inHeadset = false;
for (const kind of ['pointerdown', 'keydown']) window.addEventListener(kind, (e) => e.isTrusted && (inHeadset = false), true);

/**
 * What you do in the headset happens on the play screen here, so that's what has to be up: a full-screen Jam steps
 * aside, and a song whose highway was closed gets it back (or nothing would score you, and a part you pick in there
 * would never reach you).
 */
async function onStage({ highway = true } = {}) {
  const { jamOpen, closeJam } = await import('./jam.js');
  if (jamOpen()) closeJam({ forSong: true });
  const song = stage.current();
  if (!highway || !song || (HW() && HW().open())) return;
  if (state.songs.has(song.id)) await actions.playAlong(song.id, { autoplay: false });
  else {
    const open = stage.openHighway();
    setPage('now');
    await open;
  }
  // (what was pressed in the headset needs the song's notes on the highway first: 3 seconds at most)
  for (let i = 0; i < 30 && !(HW() && HW().open() && HW().tab()); i++) await new Promise((r) => setTimeout(r, 100));
}
const FOR_THE_STAGE = new Set(['play', 'toggle', 'part', 'drum-set', 'piano-set', 'sing-set', 'match']);

async function command(c) {
  if (!c || !c.type) return;
  if (c.type === 'pause' && (c.gone || c.auto)) {
    if (!inHeadset) return;
  } else if (PRESSED.has(c.type)) inHeadset = true;
  if (c.type === 'drum-hit') return drumHit(c);
  if (c.type === 'pick' || c.type === 'mode') await onStage({ highway: false });
  else if (FOR_THE_STAGE.has(c.type) && !(c.type === 'toggle' && stage.engine && stage.engine.playing)) await onStage();
  if (c.type === 'sing-set') return void (c.k === 'on' ? HW() && HW().vocals && HW().vocals(!!c.v) : HW() && HW().sing && HW().sing.setLevel(c.v));
  if (c.type === 'drum-set') return void (HW() && HW().drumkit && HW().drumkit() && HW().drumkit().setPref(c.k, c.v));
  const engine = stage.engine;
  const ready = !stage.loadInfo || stage.loadInfo().phase === 'ready';
  if (c.type === 'pick') {
    clearTimeout(waitPlay);
    waitPlay = 0;
    if (/^piece:/.test(c.id)) {
      const p = (await pieces()).find((x) => `piece:${x.id}` === c.id);
      return p ? playPiece(p, { autoplay: false }) : undefined; // (Play in the headset starts it, like a song)
    }
    return actions.playAlong(c.id, { autoplay: false });
  }
  // 4.48: the headset's Play on piano: the song opens in piano mode (falling notes onto your keys)
  if (c.type === 'mode' && (c.mode === 'piano' || c.mode === 'drums')) {
    clearTimeout(waitPlay);
    waitPlay = 0;
    // (the song that's on: just the instrument changes, and the song goes on where it is)
    const on = stage.current();
    if (on && on.id === c.id && HW() && HW().open()) return HW().pickAs(c.mode);
    return (await import('./playmodes.js')).runMode(c.id, c.mode);
  }
  const wantPlay = c.type === 'play' || (c.type === 'toggle' && !(engine && engine.playing) && !waitPlay);
  if (wantPlay) {
    if (training()) return; // the timing check song is yours to play on the PC
    // play pressed in the headset while the PC offers the timing check: that's a "not now"
    const box = syncBox();
    const notNow = box && box.querySelector('.btn.ghost');
    if (notNow) notNow.click();
    if (!ready) return playWhenReady();
    if (engine && !engine.playing) stage.toggle();
    // the page may not have taken it yet (the player still getting the audio ready): try until it does
    setTimeout(() => engine && !engine.playing && playWhenReady(), 300);
    return;
  }
  if (c.type === 'pause' || c.type === 'toggle') {
    if (waitPlay) {
      clearTimeout(waitPlay);
      waitPlay = 0;
    }
    if (engine && engine.playing) {
      stage.toggle();
      // 4.65: never a song that stops for no reason you can see
      toast({ title: 'Paused by your Quest headset', message: c.gone ? 'It came off or went to sleep. Space goes on.' : 'Space goes on.', kind: 'info', timeout: 5000 });
    }
    return;
  }
  if (c.type === 'seek') return stage.seekTo(c.t);
  if (c.type === 'speed' && engine && engine.setSpeed) return engine.setSpeed(clampSpeed(Number(c.to) || 1));
  if (c.type === 'part') return switchPart(c.id);
  // a background picked in the headset: the very same pick as Settings or the highway's own picker (saved, rotation and all)
  if (c.type === 'venue') return void window.dispatchEvent(new CustomEvent('stagehand:highway-pref', { detail: { key: 'venue', value: c.id } }));
  if (c.type === 'sound') return headSound.set(c.to);
  if (c.type === 'sound-late') return headSound.late();
  if (c.type === 'balance') return songSync.balance(c.dir);
  if (c.type === 'song-late') return songSync.nudge(c.dir);
  if (c.type === 'match') return songSync.start();
  if (c.type === 'piano-set' && c.k === 'volume') return pianoSound.setVolume(Math.max(0, Math.min(1, Number(c.v) || 0)));
  if (c.type === 'piano-set' && (c.k === 'lows' || c.k === 'highs')) return pianoSound.setTone({ [c.k]: Math.max(-1, Math.min(1, Number(c.v) || 0)) });
  if (c.type === 'piano-set' && HW() && HW().keys) return HW().keys.control(c.k, c.v);
}

/** The headset picked a part: the PC switches to it, as if its part button was clicked. */
async function switchPart(id) {
  const hw = HW();
  if (hw && hw.open && hw.open()) {
    // the highway's own choice of instrument (it also brings the guitar back from piano or only the words)
    if (hw.playPart && hw.playPart(id)) return;
  }
  if (!practice.song || !(practice.parts || []).some((p) => p.id === id)) return;
  await practice.loadPart(id);
  const tv = stage.tabViewApi ? stage.tabViewApi() : null;
  if (tv && tv.selectPart) tv.selectPart(id);
}

// 4.66.2: a headset whose app needs you to do something about the newest Stagehand: said once each time it comes to that
const COPY_NEWS = {
  reopen: ['Your Quest has the newest Stagehand', 'Quit Stagehand on the headset and open it again to use it.', 'info'],
  bad: ['The newest Stagehand didn’t work on your Quest', 'It’s using an older one for now, so newer things are missing.', 'err'],
};
const copySaid = new Map();
function copyNews(st) {
  for (const d of (st && st.on && st.devices) || []) {
    if (!d.copy || copySaid.get(d.id) === d.copy) continue;
    copySaid.set(d.id, d.copy);
    const [title, message, kind] = COPY_NEWS[d.copy] || [];
    if (title) toast({ title, message, kind, timeout: 12000, actions: [{ label: 'See it in Settings', onClick: () => import('./dialogs.js').then((m) => m.settings('quest')) }] });
  }
}

try {
  api.on('companion:status', (st) => (setClients(st && st.on ? st.clients : 0, st && st.sound, st && st.early), copyNews(st)));
  api.on('companion:cmd', (c) => {
    sent = null; // answer straight away
    command(c).catch((e) => console.warn('Quest companion:', e));
  });
  // it may have been switched on before this page loaded
  if (api.companion && api.companion.status)
    Promise.resolve(api.companion.status())
      .then((st) => st && setClients(st.on ? st.clients : 0, st.sound, st.early))
      .catch(() => {});
} catch (_) {}
