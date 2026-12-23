/**
 * Piano on the highway: play the song on a keyboard plugged in by USB.
 *
 * Stagehand writes the piano part from the song itself (piano-arrange.js):
 * the singer's tune in the right hand, the guitar's riff where nobody sings,
 * the band's chords, the bass line in the left hand. It shows as real sheet
 * music (a grand staff scrolling past a playhead, piano-sheet.js) over
 * glowing notes falling onto a keyboard, as in the piano videos. Your keys are
 * scored note by note. Off until you pick Piano: nothing is read or
 * opened before that, and the guitar is left alone.
 */
import { createGhost } from './pianoghost.js';
import { createGhostPlayer } from './ghostplayer.js';
import { savedPart, keepPart, chartMark, hasPart, setPartState, takeAgain, listParts } from './piano-saved.js';
import { api } from './api.js';
import { on } from './store.js';
import { want } from './pick.js';
import { h, icon, showMenu, stemsLeft, toast } from './ui.js';
import { keyboard } from './midi.js';
import { pianoSound, SOUNDS, FUNNY, SOUND_GROUPS } from './pianosound.js';
import { songSync } from './songsync.js';
import { pianoDials } from './pianotone.js';
import { hasPitch } from './sing.js';
import { bassFromStem } from './piano-bass.js';
import { prepOf, stepSays } from './prep.js';
import { soloArrangement } from './piano-solo.js';
import { melodyArrangement, vocalOnly } from './piano-melody.js';
import { pianistArrangement } from './piano-pianist.js';
import { PIANO_PARTS, MORE_PARTS, partOr } from './pianoparts.js';
import { singerTune } from './piano-tune.js';
import { arrange, coverArrangement, mixArrangement, KeysJudge, KEYS_LEVELS, noteName, partEvents, findKey } from './piano-arrange.js';
import { createSheet } from './piano-sheet.js';
import { pieceArrangement } from './piano-piece.js';

const KEY = 'stagehand.keys';
const WRONG = '#ff5c5c';
/** Seconds of music falling above the keyboard. */
const AHEAD = 3;

export const KEYS_LOOKS = [
  ['both', 'Sheet music and falling notes'],
  ['fall', 'Falling notes only'],
  ['sheet', 'Sheet music only'],
];
/** 4.18 the colours of the notes: one for each hand (right, left), or one for every note across the keys. */
export const KEYS_COLOURS = {
  neon: { name: 'Violet and gold', R: '#ffc83a', L: '#a47bff' },
  stage: { name: 'Green and blue', R: '#8fe36a', L: '#5fb0ff' },
  sunset: { name: 'Pink and orange', R: '#ff9838', L: '#ff5aa5' },
  ice: { name: 'Ice', R: '#7fe9ff', L: '#7a8cff' },
  rainbow: { name: 'Rainbow across the keys', R: '#ffd166', L: '#4fd1c5', rainbow: true },
};
const GLOWS = [
  ['low', 'A little', 0.5],
  ['mid', 'Glowing', 1],
  ['high', 'Lots', 1.7],
];
const BACKDROPS = [
  ['dark', 'Dark, like the piano videos'],
  ['stage', 'The stage behind'],
];
/** How many keys are drawn: a real piano's sizes (lowest and highest key), or just what the song uses. */
export const KEYS_SIZES = [
  ['88', '88 keys (a full piano)', 21, 108],
  ['76', '76 keys', 28, 103],
  ['61', '61 keys', 36, 96],
  ['49', '49 keys', 36, 84],
  ['fit', 'Only the keys this song uses', 0, 0],
];
const DEFAULTS = { level: 'medium', hands: 'both', look: 'both', colours: 'neon', glow: 'mid', backdrop: 'dark', size: '88', names: true, arranger: 'pianist', hear: true, wait: false };
const HANDS = [
  ['both', 'Both hands'],
  ['R', 'Right hand only'],
  ['L', 'Left hand only'],
];

let prefCache = null;
let prefRaw;
function readPrefs() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch (_) {}
  if (prefCache && raw === prefRaw) return prefCache;
  prefRaw = raw;
  try {
    prefCache = { ...DEFAULTS, ...(JSON.parse(raw || '{}') || {}) };
  } catch (_) {
    prefCache = { ...DEFAULTS };
  }
  if (!KEYS_COLOURS[prefCache.colours]) prefCache.colours = DEFAULTS.colours;
  // 4.58: everyone starts on the new Pianist part once (any part can still be picked after)
  if (!prefCache.pianistFirst) {
    prefCache = { ...prefCache, arranger: 'pianist', pianistFirst: true };
    try {
      localStorage.setItem(KEY, JSON.stringify(prefCache));
      prefRaw = localStorage.getItem(KEY);
    } catch (_) {}
  }
  prefCache.arranger = partOr(prefCache.arranger); // (one that's hidden now plays Pianist)
  return prefCache;
}
function writePref(k, v) {
  const p = { ...readPrefs(), [k]: v };
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch (_) {
    prefCache = p;
  }
}

/** A colour moved towards white (0 = itself, 1 = white). */
function lighten(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const c = (sh) => Math.round(((n >> sh) & 255) + (255 - ((n >> sh) & 255)) * k);
  return `rgb(${c(16)}, ${c(8)}, ${c(0)})`;
}
function hsl(hh, sat, li) {
  // to #rrggbb, so it can be lightened like the others
  const a = sat * Math.min(li, 1 - li);
  const f = (n) => {
    const k = (n + hh / 30) % 12;
    return Math.round(255 * (li - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
/** Rainbow: teal at the bottom of the piano, through green, gold and orange, to pink at the top. */
const rainbowAt = (midi) => hsl((((172 - ((Math.max(21, Math.min(108, midi)) - 21) / 87) * 210) % 360) + 360) % 360, 0.95, 0.6);
const tintCache = new Map();
/** The colour of a note (its bar, its key, its sparks) and the same colour white-hot. */
function tint(theme, midi, hand) {
  const key = `${theme}|${KEYS_COLOURS[theme].rainbow ? midi : hand}`;
  let c = tintCache.get(key);
  if (!c) {
    const base = KEYS_COLOURS[theme].rainbow ? rainbowAt(midi) : KEYS_COLOURS[theme][hand] || KEYS_COLOURS[theme].R;
    c = { base, top: lighten(base, 0.45), hot: lighten(base, 0.82) };
    tintCache.set(key, c);
  }
  return c;
}

const isBlack = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);

/**
 * root: the highway; stage: the song player; parts(song): loads the song's
 * parts { lead, rhythm, bass, lyrics, beats, length }; onShow(on): the
 * highway steps the neck aside (on) or brings it back.
 */
export function createKeys({ root, stage, parts, onShow, notesFromStem, singerTrack, readerPace = () => {}, warmReader = () => {}, watching = () => false, watch = () => {} }) {
  listParts();
  // 4.61: sheet music (a piece) has a level of its own: as written unless you pick an easier one
  const isPiece = () => !!(S.song && S.song.piece);
  let pieceP = null;
  function prefs() {
    const p = readPrefs();
    if (!isPiece()) return p;
    if (!pieceP || pieceP.of !== p) pieceP = { of: p, p: { ...p, level: KEYS_LEVELS[p.pieceLevel] ? p.pieceLevel : 'expert' } };
    return pieceP.p;
  }
  const setPref = (k, v) => writePref(k === 'level' && isPiece() ? 'pieceLevel' : k, v);
  const levelName = (id) => (isPiece() && id === 'expert' ? 'As written' : (KEYS_LEVELS[id] || {}).name || '');
  const chip = h('button.hw-chip.hw-more.hw-keys-chip', { type: 'button', hidden: true, 'aria-haspopup': 'menu', title: 'Your piano: level, hands, look, sound, size, keyboard' });
  const view = h('div.hw-piano', { hidden: true, 'aria-hidden': 'true' });
  const sheetCv = h('canvas.pk-sheet');
  const fallCv = h('canvas.pk-fall');
  const sheetBox = h('div.pk-sheet-box', null, sheetCv);
  const tape = h('div.pk-tape', { text: 'Piano' });
  const score = h('div.pk-score', { hidden: true });
  const badge = h('div.pk-badge', { hidden: true });
  const keyName = h('div.pk-key');
  // 4.52: which piano part is showing, one press to swap (to compare Stagehand's with Pop2Piano's)
  const which = h('div.pk-which', { role: 'group', 'aria-label': 'Piano part' });
  // what's on screen, to report back: the part, the level and the app's version (big, in the part's colour)
  const now = h('div.pk-now');
  // 4.56.1: while the part is written, a card in the middle says what's happening and how far along it is;
  // the song waits, and starts by itself the moment the part is ready
  const waitTitle = h('div.pk-wait-title');
  const waitStep = h('div.pk-wait-step');
  // the Ghost Piano (pianoghost.js): made when the card shows, gone when it goes. The plain lines under it are for
  // while its pictures load, and if they can't.
  const waitScene = h('div.pk-wait-scene');
  const waitFill = h('div.pk-wait-fill');
  const waitBar = h('div.pk-wait-bar', null, waitFill);
  const waitNote = h('div.pk-wait-note', { text: 'The song starts by itself when it’s ready' });
  const waitStop = h('button.quiet', { type: 'button', text: 'Stop' });
  const waitGo = h('button', { type: 'button', text: 'Play now' });
  const waitWatch = h('button.quiet', { type: 'button', text: 'Watch the ghost play', hidden: true });
  const wait = h('div.pk-wait', { hidden: true, role: 'status' }, waitScene, h('div.pk-wait-plain', null, waitTitle, waitStep, waitBar), h('div.pk-wait-foot', null, waitNote, waitStop, waitWatch, waitGo));
  const ghost = createGhost(waitScene, { onPlay: (id) => S.job && id === S.job.id && playFinished(), onReady: (ok) => wait.classList.toggle('scene', ok) });
  // Watch the ghost (ghostplayer.js): its hands play the finished part, over the sheet and the falling notes
  const ghostBox = h('div.pk-wait-scene');
  const ghostBack = h('button.quiet', { type: 'button', text: 'Back to the notes' });
  const ghostView = h('div.pk-wait.pk-watch', { hidden: true }, ghostBox, h('div.pk-wait-foot', null, h('div.pk-wait-note', { text: 'It plays exactly what you hear. Nothing is scored.' }), ghostBack));
  const player = createGhostPlayer(ghostBox, {
    onToggle: () => stage.toggle(),
    onFail: () => {
      watchGhost(false);
      toast({ title: 'The ghost didn’t show up', message: 'Its pictures couldn’t be opened. The notes play on as usual.', kind: 'info' });
    },
  });
  let appVersion = '';
  if (api.app && api.app.info) api.app.info().then((i) => ((appVersion = (i && i.version) || ''), paintWhich())).catch(() => {});
  sheetBox.append(tape, keyName, score);
  // 4.61: the piano's volume, low and high notes, always one move away
  const dials = pianoDials();
  dials.el.classList.add('pk-dials');
  view.append(sheetBox, fallCv, badge, which, now, dials.el, wait, ghostView);
  root.append(view);
  const g = fallCv.getContext('2d');
  const sheet = createSheet(sheetCv);

  const S = {
    song: null,
    on: false,
    open: false,
    arr: null, // the written piano part (all levels)
    notes: [], // what's being played: this level, these hands
    judge: null,
    loading: false,
    token: 0,
    range: [48, 84],
    lastT: 0,
    vis: 0,
    clockAt: 0, // performance.now() of the last frame, with its song time, for timing key presses
    speed: 1,
    secs: 0,
    at: 0,
    slowest: 1,
    lastResult: null,
    best: undefined,
    sparks: [],
    flare: new Map(), // key → { at, c } a burst where a note was hit
    wrongAt: new Map(), // key → when a wrong key went down
    playing: false,
    waitText: '',
    waitJob: null, // the background job (Activity) the part is waiting on
    hold: false, // the song waits for the part
    held: false, // ...and this paused it, so this starts it again
    free: false, // 4.65: you said to play this song without waiting for its part
    opening: false, // the piano is being opened: whether there's a part to wait for isn't known yet
    job: null, // the part being written { id, song, ctl }: one at a time
    stemsFirst: false, // the part waits for the song's stems, then it's written from them
    peek: false, // looking for a saved part: a moment, so no card
    finished: false, // just written, and nothing has started the song: the card says so, with Play lit
    failed: '', // why it couldn't be written
    why: '', // why a part there already is being written again
    step: 'chart', // what's being done, as the Ghost Piano names it
    stuck: null, // 4.58 Wait for me: the notes the song is waiting for (their numbers)
    ghosting: false, // watching the ghost's hands instead of the notes
    shownOf: null, // ...and the notes it was last given
    asked: -Infinity, // Wait for me has looked after every note up to here
    eased: false, // Wait for me stopped the song in this run: it isn't scored
  };
  const live = () => S.on && S.open;
  let sentPart = null; // the part as the headset last got it

  function paintChip() {
    chip.hidden = !S.song || !S.on;
    const html = `<span>${levelName(prefs().level)}</span>${icon('chevron')}`; // your level, and all its options
    if (chip.__html !== html) chip.innerHTML = chip.__html = html;
  }

  /** How the view looks: what shows, the colours, the backdrop. */
  function paintLook() {
    const p = prefs();
    view.dataset.look = p.look;
    view.dataset.backdrop = p.backdrop;
    root.classList.toggle('hw-keys-dark', !view.hidden && p.backdrop === 'dark');
  }
  /** The two hands' colours on the sheet music (Rainbow keeps its two plain ones there). */
  const handColours = () => {
    const c = KEYS_COLOURS[prefs().colours];
    return { R: c.R, L: c.L };
  };

  function paintBadge(text, action = null) {
    if (S.loading && !action) {
      S.waitText = text || '';
      badge.hidden = true;
      return void paintWait();
    }
    badge.textContent = text || '';
    if (text && action) {
      const b = h('button', { type: 'button', text: action.label });
      b.onclick = action.onClick;
      badge.append(' ', b);
    }
    badge.classList.toggle('has-action', !!(text && action));
    badge.hidden = !text;
  }

  // Easy is a solo melody. If the player explicitly asks to practise
  // their left hand, give them Solo's simplified bass instead of silence.
  function easyBass(p) {
    return !isPiece() && (p.arranger === 'solo' || p.arranger === 'melody') && p.level === 'easy' && p.hands === 'L';
  }
  function levelNotes(p) {
    if (easyBass(p)) return S.arr.levels.medium.filter(n => n.hand === 'L');
    return S.arr.levels[p.level] || S.arr.levels.medium;
  }

  /** The part to play: this level, these hands. */
  function pick() {
    paintWhich();
    if (!S.arr) return;
    autoStop();
    const p = prefs();
    const all = levelNotes(p);
    S.notes = p.hands === 'both' ? all : all.filter((n) => n.hand === p.hands);
    // sheet music has no band under it: the hand you leave out is played for you
    S.others = isPiece() && p.hands !== 'both' ? all.filter((n) => n.hand !== p.hands) : [];
    S.all = isPiece() ? all : S.notes; // (Watch plays you the whole piece)
    cueStop();
    pianoSound.warm();
    S.judge = new KeysJudge(S.notes);
    S.judge.rewind(stage.engine.position);
    S.stuck = null;
    S.asked = stage.engine.position;
    S.eased = false;
    // the keyboard drawn: the notes' range, whole octaves, at least three of them
    let lo = Infinity;
    let hi = -Infinity;
    for (const n of all) {
      lo = Math.min(lo, n.midi);
      hi = Math.max(hi, n.midi);
    }
    if (lo === Infinity) (lo = 48), (hi = 84);
    S.range = keyRange(lo, hi, p.size);
    S.pedals = p.hands === 'R' ? [] : (S.arr.pedals && S.arr.pedals[p.level]) || [];
    sheet.set({ notes: S.notes, grid: S.arr.grid, key: S.arr.key, chords: S.arr.chords, feel: S.arr.feel, words: S.arr.sources.tuneless ? S.arr.words : [], pedals: S.pedals });
    const sig = (S.arr.grid.bars[1] || {}).sig;
    keyName.textContent = `${S.arr.key.name} · ${sig ? sig.join('/') : `${S.arr.grid.bars[1] ? S.arr.grid.bars[1].beats : 4}/4`}${S.arr.feel === 'swing' ? ' · swing' : ''}`;
    S.secs = 0;
    S.at = Date.now();
    S.slowest = stage.engine.speed || 1;
    S.sparks = [];
    S.flare.clear();
    paintScore();
  }

  /**
   * The keys drawn. A piano size (88, 76, 61, 49) draws that whole keyboard, so the picture lines up with
   * the piano in front of you (wider if the song goes past it); 'fit' draws only the octaves the song uses.
   */
  function keyRange(lo, hi, size) {
    const sz = KEYS_SIZES.find((x) => x[0] === String(size));
    if (sz && sz[0] !== 'fit') {
      let a = Math.min(sz[2], lo);
      let b = Math.max(sz[3], hi);
      if (isBlack(a)) a--;
      if (isBlack(b)) b++;
      return [Math.max(21, a), Math.min(108, b)];
    }
    lo = Math.max(21, lo - (((lo % 12) + 12) % 12));
    hi = Math.min(108, hi + (11 - (((hi % 12) + 12) % 12)));
    while (hi - lo < 36) (lo = Math.max(21, lo - 12)), hi - lo < 36 && (hi = Math.min(108, hi + 12));
    if (isBlack(lo)) lo--;
    if (isBlack(hi)) hi++;
    return [lo, hi];
  }

  /** 4.51: a Pop2Piano cover of the song (written once, then kept), or null with the reason on the badge. */
  async function coverFor(song, src, token) {
    if (!api.pianocover) return null;
    const st = await api.pianocover.status().catch(() => ({}));
    if (!st.installed) {
      paintBadge('Pop2Piano isn’t set up yet, so this is Stagehand’s piano part.', { label: 'Get Pop2Piano', onClick: async () => {
        const { needExtra } = await import('./extras.js');
        if (await needExtra('pop2piano', 'to write Pop2Piano piano covers')) prepare();
      } });
      return null;
    }
    const any = src.lead || src.rhythm || src.bass;
    const beats = ((src.beats || (any && any.beats) || [])).map((b) => (typeof b === 'number' ? b : b.t)).filter(Number.isFinite);
    paintBadge('Pop2Piano is writing the cover… (a few minutes the first time, see Activity)');
    const { setJob } = await import('./activity.js');
    const id = `pianocover-${song.id}`;
    const job = (patch) => setJob(id, { kind: 'pianocover', label: 'Pop2Piano cover', song: song.title || '', ...patch });
    const off = api.on ? api.on('pianocover:progress', (p) => p && p.songId === song.id && job({ state: 'running', progress: p.value, phase: 'Listening and writing' })) : null;
    job({ state: 'running', progress: null, phase: 'Starting' });
    try {
      const cover = await api.pianocover.make(song.id, beats);
      job({ state: 'done', progress: 1, phase: `${cover.notes.length} notes` });
      return cover && cover.notes && cover.notes.length ? cover : null;
    } catch (e) {
      job({ state: 'failed', progress: null, phase: e.message || 'It stopped' });
      if (token === S.token) paintBadge(`Pop2Piano couldn’t write this one: ${e.message}`);
      return null;
    } finally {
      if (typeof off === 'function') off();
    }
  }

  let jobs = 0;
  /** A new part to write: the last one, if it's still going, isn't wanted any more. */
  function newJob() {
    dropJob();
    S.job = { id: `${S.song.id}:${++jobs}`, song: S.song, ctl: new AbortController() };
    S.step = 'chart';
    ghost.begin(S.job.id, { stage: 'chart' });
    return S.job;
  }
  /** The card shows the split on its own (the part is ready, or waits for the stems). */
  function stemsJob() {
    if (!S.job && S.song) newJob();
  }
  /** Stops writing: another song, another instrument, or Stop. The singer reader lets go of it too. */
  function dropJob() {
    const j = S.job;
    S.job = null;
    if (!j) return;
    j.ctl.abort();
    wake(); // (its steps see they aren't wanted any more)
    ghost.leave();
    if (S.loading) setPartState(j.song.id, null);
  }
  /** What's being done now. */
  function stepTo(step, says) {
    S.step = step;
    paintBadge(says);
  }
  /** The song's key, from every note the band plays (null when there are none). */
  function songKey(src) {
    const weights = Array(12).fill(0);
    for (const t of [src.lead, src.rhythm, src.bass]) for (const e of partEvents(t)) for (const m of e.midis) weights[m % 12]++;
    return weights.some(Boolean) ? findKey(weights) : null;
  }
  /** 4.62.1: a first draft from the chart alone (a moment's work), for the ghost's hands to play until the real part is ready. */
  function draftFor(job, src) {
    job.drafted = true;
    let notes = [];
    try {
      notes = pianistArrangement({ ...src, track: null }).levels.medium;
    } catch (e) {
      console.warn('Ghost Piano, draft:', e);
    }
    ghost.chart(job.id, src, songKey(src), notes);
  }

  // 4.62.1: the song you're listening to comes first. Back at your songs with one playing, the part waits (the singer
  // reader and the writing both make the app and the song stutter); it goes on when the song stops, or back here.
  let resting = []; // steps waiting for that
  function pace() {
    const playing = stage.engine.playing;
    const hold = playing && !live();
    readerPace(hold ? 'hold' : playing || !live() ? 'calm' : 'full');
    if (!hold) wake();
  }
  function wake() {
    const list = resting;
    resting = [];
    for (const go of list) go();
  }
  const rest = () => (stage.engine.playing && !live() ? new Promise((go) => resting.push(go)) : null);
  stage.engine.addEventListener('state', pace);
  // how much of the whole job each step is: listening to the singer is nearly all of it, once the song is open and the
  // reader ready. 4.65: those two have their own bit of the bar (it stood at nothing until the first notes came)
  const SHARE = { chart: [0, 0.02], open: [0.02, 0.05], ready: [0.05, 0.1], tune: [0.1, 0.92], bass: [0.92, 0.97], write: [0.97, 1] };
  const DOING = { chart: 'Reading the band’s parts', tune: 'Picking out the tune for your right hand', bass: 'Finding the bass line for your left hand', write: 'Writing both hands' };

  /** How far the part is: { pct (0–1, or null), doing }. */
  function writes() {
    const j = S.waitJob;
    const p = j && Number.isFinite(j.progress) ? Math.max(0, Math.min(1, j.progress)) : null;
    if (j && j.kind === 'pianocover') return { pct: p, doing: 'Pop2Piano is writing the cover' };
    if (S.step !== 'tune') return { pct: SHARE[S.step] ? SHARE[S.step][0] : null, doing: DOING[S.step] || '' };
    if (p !== null) return { pct: SHARE.tune[0] + p * (SHARE.tune[1] - SHARE.tune[0]), doing: DOING.tune };
    const phase = (j && j.phase) || '';
    return { pct: SHARE[/ready/i.test(phase) ? 'ready' : 'open'][0], doing: phase || DOING.tune };
  }
  /** 4.65: the part as prep.js wants it, or null when this song isn't on the piano or its part is there. */
  function prep() {
    if (!live()) return null;
    if (S.failed) return { on: false, failed: S.failed };
    if (!S.loading && !S.opening) return null;
    return { on: true, saved: S.peek, ...(S.stemsFirst || S.opening || S.peek || !S.job ? { pct: null, doing: '' } : writes()) };
  }
  /** May the song start? Not while its part is still coming, unless you said to play without it. */
  const holds = () => live() && !S.free && (S.opening || (S.loading && (S.hold || S.peek)));

  /** 4.56.1: the wait card, and the song held until the part is ready (then it plays, every time). */
  function paintWait() {
    wait.hidden = !(((S.loading && !S.peek) || (S.split && !(S.split.state === 'ready' && (S.arr || S.peek))) || S.finished || S.failed) && live());
    if (!wait.hidden) {
      const info = stage.loadInfo ? stage.loadInfo() : {};
      // (the split is done and the part is being written from it already: that's what the card shows)
      const st = S.split && !(S.split.state === 'ready' && S.loading && !S.stemsFirst) ? S.split : null;
      let doing = S.step;
      let title = 'Creating your piano part';
      let status = null; // null: the scene's own words for the step
      let pct = null;
      let footer = S.why || (S.song ? [S.song.title, S.song.artist].filter(Boolean).join(' · ') : '');
      if (S.failed) {
        doing = 'error';
        title = 'Needs attention';
        status = footer = S.failed;
      } else if (st) {
        // the stems come first: this card says how far along they are, so there's never a second card
        doing = 'stems';
        pct = st.state === 'running' && st.progress > 0 ? Math.min(1, st.progress) : null;
        const left = pct === null ? '' : stemsLeft(st);
        if (S.arr && !S.loading) title = 'Your piano part is ready';
        status = st.state === 'ready' ? 'Loading the stems' : st.state === 'queued' ? 'Waiting to split the stems' : `Splitting the stems${left ? ` · ${left}` : ''}`;
      } else if (S.finished) {
        doing = 'ready';
        title = 'Your piano part is ready';
        pct = 1;
      } else if (info.phase === 'loading' || info.deciding) {
        status = 'Opening the song';
        pct = null;
      } else {
        const w = writes();
        pct = w.pct;
        const j = S.waitJob;
        if (j && !Number.isFinite(j.progress) && j.phase && doing === 'tune') status = j.phase; // (opening the song, getting ready)
      }
      const words = status || S.waitText || (doing === 'ready' ? 'Press Play when you’re ready' : 'Getting started…');
      waitTitle.textContent = title;
      const step = S.finished || S.failed ? '' : stepSays(prepOf(info, prep()));
      if (step && footer === (S.song ? [S.song.title, S.song.artist].filter(Boolean).join(' · ') : '')) footer = `${step}${footer}`;
      waitStep.textContent = `${step}${words}${pct !== null && pct < 1 ? ` · ${Math.floor(pct * 100)}%` : ''}`;
      waitBar.hidden = !!S.failed || S.finished;
      waitBar.classList.toggle('busy', pct === null);
      waitBar.classList.toggle('going', !S.finished && !S.failed); // (a light along the bar: something is always moving)
      waitFill.style.width = pct === null ? '' : `${Math.round(pct * 1000) / 10}%`;
      if (S.job && !S.finished && !S.failed) ghost.tell(S.job.id, { stage: doing, title, status, progress: pct, footer });
      waitStop.hidden = !!(st && S.arr && !S.loading); // (the part is there: only the stems are still coming)
      waitStop.textContent = S.failed ? 'Try again' : S.finished ? 'Look at it first' : 'Cancel';
      waitGo.hidden = !(st || S.hold || S.finished || S.failed);
      waitWatch.hidden = !S.finished;
      waitGo.textContent = S.finished || (st && S.arr) ? 'Play now' : 'Play without it';
      const starts = S.held || info.starts || stage.engine.playing || info.phase !== 'ready';
      waitNote.textContent = S.failed ? '' : S.finished ? 'Saved: it opens straight away from now on' : !st && !S.hold ? 'Playing while it’s written' : starts ? 'The song starts by itself when it’s ready' : 'Press Play when it’s ready';
    }
    ghost.show(!wait.hidden);
    if (!S.loading && !S.failed) release();
  }
  function release(play = true) {
    S.hold = false;
    const was = S.held;
    S.held = false;
    if (!play) return void (stage.stay && stage.stay());
    if (was && !stage.engine.playing) stage.toggle();
    else if (stage.go) stage.go(); // (it was going to start, and waited for this)
  }
  /** Play on the card: the song and its finished part, once. */
  function playFinished() {
    if (!S.finished) return;
    S.finished = false;
    if (!stage.engine.playing) stage.toggle();
    paintWait();
  }
  waitGo.onclick = () => {
    waitGo.blur();
    if (S.finished) return playFinished();
    // 4.65: said once, it holds: the song isn't stopped again when its part starts being written
    S.free = true;
    const split = S.split;
    S.split = null;
    S.failed = '';
    S.hold = S.held = false;
    stage.playNow();
    if (split && S.stemsFirst) prepare({ why: S.why });
    paintWait();
  };
  waitWatch.onclick = () => {
    waitWatch.blur();
    watchGhost(true);
    if (!stage.engine.playing) stage.toggle();
  };
  waitStop.onclick = () => {
    waitStop.blur();
    if (S.failed) return void prepare();
    if (S.finished) {
      S.finished = false;
      return paintWait();
    }
    cancel();
  };
  /** 4.65: not now: the writing stops, and the split it waited for, and nothing starts. Create it (or picking the song again) starts over. */
  function cancel() {
    if (!S.song) return;
    const mid = S.loading || S.opening;
    S.token++;
    dropJob();
    if (mid) setPartState(S.song.id, null);
    S.loading = S.peek = S.stemsFirst = S.opening = S.finished = false;
    S.split = null;
    S.failed = '';
    release(false);
    if (stage.cancelWait) stage.cancelWait();
    paintWhich();
    if (!S.arr) paintBadge('Stopped: there’s no piano part for this song yet.', { label: 'Create it', onClick: () => (stage.retry ? stage.retry({ autoplay: true, prep: false }) : prepare()) });
  }
  import('./activity.js').then(({ watchJobs }) => watchJobs((j) => {
    if (!S.loading || !S.song || !String(j.id).endsWith(S.song.id)) return;
    if (j.kind === 'stems') return; // (the split has its own step)
    S.waitJob = ['running', 'queued', 'finalizing'].includes(j.state) ? j : null;
    paintWait();
  })).catch(() => {});

  /** 4.52: the switch on screen: the part showing is lit; it pulses while being written. */
  function paintWhich() {
    dials.paint(pianoSound.on || watching() || isPiece() ? '' : 'Your piano makes its own sound now: use the buttons on it. These work when Stagehand makes the sound (Piano tab), and in Watch.');
    which.hidden = isPiece() || PIANO_PARTS.length < 2; // (nothing to pick)
    which.replaceChildren(...PIANO_PARTS.map(([id, label]) => {
      const on = (prefs().arranger || 'pianist') === id;
      const b = h('button', { type: 'button', text: label, 'data-id': id, 'aria-pressed': String(on) });
      b.classList.toggle('on', on);
      b.classList.toggle('busy', on && S.loading);
      b.onclick = () => setArranger(id);
      return b;
    }));
    const id = prefs().arranger || 'pianist';
    const name = Object.fromEntries(PIANO_PARTS)[id] || 'Pianist';
    const lvl = easyBass(prefs()) ? 'Easy bass' : levelName(prefs().level);
    now.dataset.id = isPiece() ? 'piece' : id;
    now.classList.toggle('busy', S.loading);
    now.textContent = `${isPiece() ? 'Sheet music' : S.arr?.fallback ? 'Classic (fallback)' : name}${S.loading ? ' · writing…' : ''}${lvl ? ` · ${lvl}` : ''}${appVersion ? ` · v${appVersion}` : ''}`;
    paintWait();
  }

  function setArranger(id) {
    if ((prefs().arranger || 'pianist') === id) return;
    log(false);
    setPref('arranger', id);
    S.arr = null;
    prepare();
  }

  /**
   * The Pianist (4.58) and Melody (4.56) parts. The singer's tune is read off the vocals stem (or the song itself until it's
   * split) by the singer reader add-on; the bass comes from the chart, or the bass stem where it has none.
   */
  async function prepareMelody(src, song, token, job, fresh) {
    const pianist = prefs().arranger === 'pianist';
    const words = (src.lyrics || []).filter((w) => Number.isFinite(w.t));
    const key = songKey(src);
    let track = null;
    // (the bass is found meanwhile, on a processor core of its own; not while a song plays)
    const early = singerTrack && !stage.engine.playing ? bassFromStem(api, song, stage.engine).catch(() => null) : null;
    if (singerTrack) {
      stepTo('tune', 'Picking out the tune for your right hand…');
      track = await singerTrack(song, { signal: job.ctl.signal, fresh, onPiece: (x) => ghost.sung(job.id, x) }).catch(() => null);
      if (token !== S.token) return;
    }
    // with no words charted, only a split vocals track tells the singer from the guitar
    if (pianist && !words.length && track?.from !== 'vocals') track = null;
    let tune = track && !pianist ? singerTune(track, { words, key }) : [];
    if (!words.length && !pianist) tune = track?.from === 'vocals' ? vocalOnly(tune, src.lead) : [];
    S.took('singer');
    S.reading = !!track;
    stepTo('bass', 'Finding the bass line for your left hand…');
    await rest();
    if (token !== S.token) return;
    src.bassEvents = (early && (await early)) || (await bassFromStem(api, song, stage.engine).catch(() => []));
    if (token !== S.token) return;
    S.took('bass');
    stepTo('write', 'Writing both hands…');
    await rest();
    if (token !== S.token) return;
    let arr;
    if (pianist) {
      arr = pianistArrangement({ ...src, track, sift: words.length ? null : (list) => vocalOnly(list, src.lead) });
      tune = arr.sources.voice ? [1] : []; // (only whether there is one matters below)
    } else arr = melodyArrangement({ ...src, tune });
    const split = track?.from === 'vocals';
    arr.checkStems = !split || !src.bassEvents.length;
    S.arr = arr;
    S.took('write');
    if (!(await finish(song, token, { melody: true, track: !!track, split, tune: !!tune.length, words: !!words.length, lead: !!src.lead }))) return;
    sayPart();
  }

  /** The part is written: saved first, then ready to play. False when it isn't wanted any more. */
  async function finish(song, token, say) {
    S.made = { ...S.madeFrom, say };
    const kept = await keepPart(song, S.kind, S.arr, S.made).catch((e) => {
      console.warn('Saving the piano part', e);
      return false;
    });
    if (token !== S.token) return false;
    S.took('save');
    S.unsaved = !kept && !!api.pianoparts;
    S.loading = false;
    setPartState(song.id, null);
    const info = stage.loadInfo ? stage.loadInfo() : {};
    // the song starts by itself; when it wasn't going to, the card stays with Play lit
    S.finished = live() && !watching() && !S.held && !info.starts && !info.prep && !stage.engine.playing && info.phase === 'ready' && !info.waiting;
    paintWhich();
    pick();
    if (S.finished) ghost.done(S.job && S.job.id, { notes: S.notes, key: S.arr.key.name, chords: S.arr.chords });
    return true;
  }

  /** The line under the piano: what the part was made from, and what would make it better. */
  function sayPart() {
    const say = (S.made && S.made.say) || {};
    if (S.unsaved) return paintBadge('This part couldn’t be saved, so it will be written again next time. Is the disk full?');
    if (!say.melody) return paintBadge(keyboard.input ? '' : 'Plug your piano in by USB to play along (you can still watch)');
    const pianist = S.kind === 'pianist';
    const part = pianist ? 'Pianist' : 'Melody';
    const { track, split, tune, words, lead } = say;
    const canSplit = stage.requestStems && !split && !(stage.stems && stage.stems().includes('vocals'));
    const splitBtn = canSplit ? { label: 'Split the song', onClick: () => (stage.requestStems(), paintBadge('Splitting… the piano part will update when ready')) } : null;
    if (!track && (words || !lead)) {
      paintBadge(`${part} · The singer’s tune needs the singer reader add-on.`, { label: 'Get it', onClick: async () => {
        const { needExtra } = await import('./extras.js');
        if (await needExtra('singer', 'to read the singer’s tune for the piano')) prepare({ why: 'The singer reader is here, so the part is being written with the singer’s tune.' });
      } });
    } else if (!tune && words) paintBadge(`${part} · No clear singing found, so the verses use chords.`, splitBtn);
    else if (!tune && !lead) paintBadge(`${part} · No words charted: split the song so the singer can be told from the guitar.`, splitBtn);
    else if (!tune) paintBadge(`${part} · No words charted, so the lead guitar is the tune.`);
    else paintBadge(split ? (pianist ? 'Pianist · The singer’s tune over the song’s own chords and bass.' : 'Melody · The singer’s tune, the bass, and the riffs in between.') : `${part} · Tune read from the whole song. Split it for a cleaner tune.`, splitBtn);
  }

  /** What's there to write from now, that a part written before it could do without. */
  async function madeOf(song) {
    const [st, singer] = await Promise.all([api.stems.status(song.id).catch(() => null), api.singer ? api.singer.status().catch(() => null) : null]);
    return { stems: !!(st && st.state === 'ready'), reader: !!(singer && singer.installed) };
  }

  /** 4.61: sheet music: the notes are already written, so there's nothing to wait for. */
  async function preparePiece(song, token) {
    S.arr = null;
    S.notes = [];
    S.judge = null;
    try {
      const piece = song.score || (await api.pieces.get(song.id.slice(6)));
      if (token !== S.token) return;
      S.arr = pieceArrangement(piece);
      pick();
      paintBadge(keyboard.input ? '' : 'Plug your piano in by USB to play along (you can still watch)');
    } catch (e) {
      if (token === S.token) paintBadge(`Couldn’t open this piece: ${e.message}`);
    }
  }

  /**
   * The part for this song: the saved one, straight away; else it's written, and saved. fresh: write it again whatever is
   * saved. why: why it's being written again, for the screen.
   */
  async function prepare({ fresh = false, why = '' } = {}) {
    const song = S.song;
    if (!song) return;
    const token = ++S.token;
    // (the split it waited for is done: the same card goes on, with its next step)
    const carry = S.stemsFirst && S.job && S.job.song === song;
    if (!carry) dropJob();
    if (takeAgain(song.id)) fresh = true;
    const clock = (S.times = { from: performance.now() }); // how long each step took (for the checks)
    let step = clock.from;
    S.took = (name) => {
      const now = performance.now();
      clock[name] = Math.round(now - step);
      step = now;
    };
    autoStop();
    cueStop();
    S.refreshPending = S.finished = S.unsaved = S.reading = S.stemsFirst = false;
    S.failed = '';
    if (isPiece()) return preparePiece(song, token);
    const kind = (S.kind = prefs().arranger || 'pianist');
    S.loading = true;
    S.opening = false;
    S.waitJob = null;
    S.waitText = '';
    S.why = why || (fresh ? 'Writing this part again from the start, because you asked.' : '');
    S.arr = null;
    // 4.52: nothing from the last song or the other part stays on screen while this one is written
    S.notes = [];
    S.judge = null;
    keyName.textContent = '';
    paintScore();
    sheetCv.width = sheetCv.width;
    let src = null;
    try {
      const wants = await (async () => {
        if (fresh || why) return true;
        // a part that's there opens without the card, and without holding the song
        await listParts();
        if (token !== S.token) return false;
        S.peek = hasPart(song.id, kind);
        S.hold = !S.peek;
        paintWhich();
        const [had, here] = await Promise.all([savedPart(song, kind, async () => (src = await parts(song))), madeOf(song)]);
        if (token !== S.token) return false;
        if (had.arr) {
          const { stems, reader } = had.made;
          if (stems === false && here.stems) S.why = 'The song has been split since, so its piano part is being written again with the singer and the bass.';
          else if (reader === false && here.reader) S.why = 'The singer reader is here now, so this part is being written again with the singer’s tune.';
          else {
            S.arr = had.arr;
            S.made = had.made;
            S.loading = S.peek = S.hold = false;
            S.took('saved');
            setPartState(song.id, null);
            paintWhich();
            pick();
            sayPart();
            return false;
          }
        } else S.why = had.why;
        return true;
      })();
      if (!wants || token !== S.token) return;
      S.peek = false;
      S.hold = !S.free;
      // 4.65: whether the song is split first is known once it's open. A part begun before that was written from the
      // whole recording, thrown away when the stems came, and written again
      if (stage.loadInfo && (stage.loadInfo().phase === 'loading' || stage.loadInfo().deciding) && stage.decided) {
        stemsJob();
        paintWhich();
        await stage.decided();
        if (token !== S.token) return;
      }
      const info = stage.loadInfo ? stage.loadInfo() : {};
      if (!S.split && info.waiting && info.song && info.song.id === song.id) S.split = info.waiting;
      if (S.split && S.split.state !== 'ready') {
        // the stems are coming: written once, from them (split())
        S.stemsFirst = true;
        stemsJob();
        paintWhich();
        const j = S.job;
        src = src || (await parts(song).catch(() => null)); // (only for the ghost: the part itself reads it again)
        if (src && token === S.token && S.job === j) draftFor(j, src);
        return;
      }
      stemsJob();
      const job = S.job;
      setPartState(song.id, 'creating');
      paintWhich();
      paintBadge('Reading the band’s parts…');
      const [read, here] = await Promise.all([src || parts(song), madeOf(song)]);
      src = read;
      if (token !== S.token) return;
      S.madeFrom = { chart: chartMark(src), ...here };
      S.took('read');
      if (!job.drafted) draftFor(job, src);
      if (['pianist', 'melody'].includes(prefs().arranger)) return void (await prepareMelody(src, song, token, job, fresh));
      // Solo also checks pitched songs for runs and incorrect chart phrases.
      // A long run of a single placeholder pitch is common in lyric-only CDLC.
      const pitches = (src.lyrics || []).filter(w => hasPitch(w.p));
      if (prefs().arranger === 'solo' && pitches.length >= 16 && pitches.every(w => w.p === pitches[0].p))
        src.lyrics = src.lyrics.map(w => ({ ...w, p: null }));
      const pitched = (src.lyrics || []).filter(w => hasPitch(w.p)).length;
      let fromStem = false;
      const solo = prefs().arranger === 'solo';
      const words = src.lyrics || [];
      const chartTune = words.length && pitched / words.length >= 0.6;
      // No lyric track? Read the isolated vocals in windows. Never feed
      // these placeholder times to the sheet, or use them as word pitches.
      const windows = solo && !words.length && src.length > 0
        ? Array.from({ length: Math.ceil(src.length / 15) }, (_, i) => ({ t: i * 15, d: Math.min(15, src.length - i * 15) }))
        : words;
      const reader = !!(await api.singer?.status().catch(() => null))?.installed;
      if (token !== S.token) return;
      if (windows.length && (solo || !chartTune || reader) && notesFromStem) {
        stepTo('tune', reader ? 'Listening to the singer… (about a minute, the first time)' : 'Checking the vocal stem…');
        const found = await notesFromStem(song, windows, { line: true, windows: !words.length }).catch(() => null);
        if (token !== S.token) return;
        if (found?.line?.length) src.singerLine = found.line;
        if (solo && words.length && found) src.singerWords = found;
        if (!solo && found && !chartTune) {
          src.lyrics = words.map((w, i) => (w.p >= 36 && w.p <= 96 ? w : { ...w, p: Number.isFinite(found[i]?.p) ? Math.round(found[i].p) : w.p }));
        }
        fromStem = !!(found?.line?.length || (words.length && found?.some(n => hasPitch(n?.p))));
      }
      if (solo) {
        stepTo('bass', 'Checking for an isolated bass track…');
        src.bassEvents = await bassFromStem(api, song, stage.engine).catch(() => []);
        if (token !== S.token) return;
      }
      await rest();
      if (token !== S.token) return;
      S.arr = solo ? soloArrangement(src) : arrange(src);
      S.arr.checkStems = solo && (!fromStem || !src.bassEvents.length);
      if (prefs().arranger === 'pop2piano' || prefs().arranger === 'mix') {
        // 4.51, to compare: the whole part from a Pop2Piano cover of the recording
        const cover = await coverFor(song, src, token);
        if (token !== S.token) return;
        if (cover) {
          const mix = prefs().arranger === 'mix';
          S.arr = (mix ? mixArrangement : coverArrangement)(S.arr, cover.notes);
          if (!(await finish(song, token, {}))) return;
          paintBadge(mix ? 'The Mix: Stagehand’s tune on top, Pop2Piano’s hands underneath.' : 'Pop2Piano’s cover (a test).');
          return;
        }
        S.arr.fallback = true; // (not kept: the next try may get its cover)
        S.loading = false;
        setPartState(song.id, null);
        paintWhich();
        pick();
        return;
      }
      if (!(await finish(song, token, {}))) return;
      if (solo) {
        const { stemVoice, stemBass } = S.arr.sources;
        const used = [stemVoice && 'vocals', stemBass && 'bass'].filter(Boolean);
        const canSplit = stage.requestStems && !fromStem && !src.bassEvents.length &&
          !(stage.stems && stage.stems().includes('vocals'));
        const label = used.length ? 'Solo · Chart + isolated ' + used.join(' and ')
          : canSplit ? 'Solo · Chart only. Split the song to check vocals and bass.'
          : 'Solo · Using chart notes';
        paintBadge(label, canSplit ? { label: 'Split the song', onClick: () => {
          stage.requestStems();
          paintBadge('Splitting… the piano part will update when ready');
        } } : null);
      } else if (S.arr.sources.tuneless) {
        // the chart has the words but not the singer's notes: the recording has them, once it's split
        const canSplit = stage.requestStems && !(stage.stems && stage.stems().includes('vocals'));
        paintBadge('This chart has words without pitches, so the verses use chords.', canSplit ? { label: 'Split the song', onClick: () => (stage.requestStems(), paintBadge('Splitting… the piano part will update when ready')) } : null);
      } else if (fromStem && !reader && S.arr.sources.voice) {
        // 4.50: the tune came off the singer's recording with the built-in reader; the add-on reads it far better
        if (token !== S.token) return;
        paintBadge('The tune is read from the singer’s recording. Get the singer reader for a much truer tune.', { label: 'Get it (345 MB)', onClick: async () => {
          paintBadge('Downloading the singer reader… (see Activity)');
          const { extra } = await import('./extras.js');
          await extra('singer').get();
          if ((await api.singer.status().catch(() => ({}))).installed && token === S.token) (S.arr = null), prepare();
        } });
      } else if (!keyboard.input) paintBadge('Plug your piano in by USB to play along (you can still watch)');
      else paintBadge('');
    } catch (e) {
      if (token !== S.token) return;
      console.warn('Piano part', e);
      S.loading = S.peek = false;
      S.arr = null;
      S.failed = `Couldn’t write the piano part: ${e.message}`;
      setPartState(song.id, 'attention', S.failed);
      ghost.fail(S.job && S.job.id, S.failed);
      paintWhich();
      if (!live()) paintBadge(S.failed);
    }
  }

  const SPLIT_NOW = 'The stems are ready, so the part is being written again with the singer and the bass.';
  // the song finished splitting while its piano part had no tune: write it again with the singer's notes
  on('stems-update', (u) => {
    if (!u || u.state !== 'ready' || !S.song || u.songId !== S.song.id || !S.arr || !(S.arr.sources.tuneless || S.arr.checkStems) || S.loading) return;
    if (S.made && S.made.stems) return; // (it was written from them already)
    // Never discard an active score or replace notes under the player's fingers.
    if (live() && !watching() && (S.secs > 0 || S.judge?.judged)) {
      S.refreshPending = true;
      paintBadge('Stems ready. Reopen Piano to use them.', { label: 'Restart scoring with stems', onClick: () => {
        log(false);
        prepare({ why: SPLIT_NOW });
      } });
      return;
    }
    S.arr = null;
    if (live() && !view.hidden) prepare({ why: SPLIT_NOW });
  });

  async function begin() {
    if (!live() || !S.song) return;
    const song = S.song;
    view.hidden = false;
    S.opening = !S.arr && !S.loading; // (nothing starts until it's known whether there's a part to wait for)
    paintLook();
    onShow && onShow(true);
    const ok = await keyboard.start('keys').catch(() => null);
    if (S.song !== song) return; // (another one meanwhile: it opens by itself)
    if (!live()) return void (S.opening = false);
    if (!ok && !S.arr && !S.loading) paintBadge('Plug your piano in by USB to play along (you can still watch)');
    pace();
    if (!S.arr && !S.loading) await prepare();
    else if (S.loading) paintWait(); // (it went on being written while you were away)
    else if (S.arr) paintBadge(ok ? '' : 'Plug your piano in by USB to play along (you can still watch)');
    if (S.song !== song) return;
    S.opening = false;
    if (!S.loading && !S.failed) release();
  }

  function end() {
    log(false);
    autoStop();
    cueStop();
    S.finished = S.opening = false;
    S.failed = '';
    if (S.stemsFirst || S.peek) (S.token++, dropJob(), (S.loading = S.peek = S.stemsFirst = false)); // (nothing being written yet: begin() asks again)
    release();
    pace();
    if (S.refreshPending) S.arr = null;
    keyboard.stop('keys');
    view.hidden = true;
    ghost.show(false);
    ghostView.hidden = true;
    player.show(false);
    S.shownOf = null;
    paintLook();
    onShow && onShow(false);
  }

  /** Piano on or off for this song (remembered for the song). */
  function turn(on) {
    if (!S.song) return;
    if (isPiece()) on = true; // (sheet music has nothing else to show)
    const was = S.on;
    S.on = !!on;
    paintChip();
    if (S.on && !was && S.open) begin();
    else if (!S.on && was) {
      // another instrument: a part that isn't finished isn't wanted now (going to Songs lets it finish)
      if (S.job && S.loading) (S.token++, dropJob(), (S.loading = false));
      end();
    }
    if (S.on) api.app.activity && api.app.activity(`Piano: ${S.song.title}`).catch(() => {});
  }

  /** Writes the run so far to your stats (as the part "keys") and starts a fresh one. */
  function log(full) {
    const j = S.judge;
    if (!j || !S.song || watching()) return null; // Watch is never scored
    j.tick(full ? Infinity : S.lastT);
    const sum = j.summary();
    const eased = S.eased;
    S.eased = false;
    if (!eased && sum.notes >= 8 && S.secs >= 5 && j.hits > 0) {
      S.lastResult = { ...sum, level: prefs().level, hands: prefs().hands, prev: S.best, songId: S.song.id };
      if (isPiece()) api.pieces.played(S.song.id.slice(6), { acc: sum.acc, notes: sum.notes, level: prefs().level, hands: prefs().hands, speed: S.slowest, full: !!full }).catch(() => {});
      // (a piece isn't in your songs: its time still counts, as free playing)
      api.stats.log({ songId: isPiece() ? null : S.song.id, part: 'keys', seconds: S.secs, accuracy: sum.acc, notes: sum.notes, hit: sum.hit, speed: S.slowest, at: S.at, bestStreak: sum.bestStreak, ...(full ? { full: true } : {}) }).catch(() => {});
      if (S.slowest >= 0.999 && sum.notes >= 20) S.best = Math.max(S.best || 0, sum.acc);
    }
    S.secs = 0;
    S.at = Date.now();
    return sum;
  }

  function paintScore() {
    const j = S.judge;
    const txt = j && j.judged ? `${Math.round(j.accuracy * 100)}%${j.streak >= 4 ? ` ×${j.streak}` : ''}` : '';
    if (score.textContent !== txt) {
      score.textContent = txt;
      score.hidden = !txt;
    }
  }

  // -------------------------------------------- Watch: the ghost's hands --
  /** The ghost's hands play the part (Watch goes on with it), or back to the notes. */
  function watchGhost(on) {
    S.ghosting = !!on;
    if (on) watch();
    if (on && S.finished) (S.finished = false), paintWait(); // (the ready card makes room: the ghost has its own Play)
    ghostUp();
  }
  /** Is it up? Only while Watch is on and there's a part to play; put away with either. */
  function ghostUp() {
    if (!watching()) S.ghosting = false;
    const up = S.ghosting && live() && !!S.arr && !S.loading && wait.hidden;
    if (up && S.shownOf !== S.all) {
      S.shownOf = S.all;
      player.part({ notes: S.all, grid: S.arr.grid, chords: S.arr.chords, key: S.arr.key.name, title: S.song.title, footer: [S.song.artist, levelName(prefs().level)].filter(Boolean).join(' · ') });
    }
    if (up !== player.on) {
      ghostView.hidden = !up;
      player.show(up);
      if (!up) S.shownOf = null;
    }
    return up;
  }
  ghostBack.onclick = () => {
    ghostBack.blur();
    watchGhost(false);
  };
  /** What each part of the song is putting out right now, for the three valves (nothing without its stems). */
  function stemLevels() {
    const out = { voice: 0, guitar: 0, bass: 0 };
    for (const name of stage.stems()) {
      const k = name === 'vocals' ? 'voice' : name;
      if (k in out) out[k] = Math.min(1, stage.engine.level(stage.trackIndex(name)) * 5);
    }
    return out;
  }

  // ----------------------------------------------- Watch: it plays itself --
  // 4.51: with Watch on, every note of the part is played for you, lit as it's hit (its sound: cueSound below)
  const auto = { at: -Infinity, down: [] }; // down: { midi, end }
  function autoStop() {
    for (const n of auto.down) if (S.judge) S.judge.release(S.vis, n.midi);
    auto.down = [];
  }
  function autoPlay(vis, playing) {
    const on = watching() && playing && S.notes && S.notes.length && S.judge;
    if (!on || vis < auto.at - 0.05 || vis - auto.at > 0.5) {
      // stopped, or jumped: let go of everything and carry on from here
      autoStop();
      auto.at = vis;
      if (!on) return;
    }
    for (let i = auto.down.length - 1; i >= 0; i--) {
      const n = auto.down[i];
      if (n.end > vis) continue;
      S.judge.release(n.end, n.midi);
      auto.down.splice(i, 1);
    }
    const notes = S.notes;
    let lo = 0;
    let hi = notes.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (notes[m].t <= auto.at) lo = m + 1;
      else hi = m;
    }
    for (let i = lo; i < notes.length && notes[i].t <= vis; i++) {
      const n = notes[i];
      const k = S.judge.press(n.t, n.midi);
      const c = tint(prefs().colours, n.midi, n.hand);
      S.flare.set(n.midi, { at: performance.now(), c });
      if (k >= 0) burst(n.midi, c);
      auto.down = auto.down.filter((x) => x.midi !== n.midi);
      auto.down.push({ midi: n.midi, end: n.t + Math.max(0.08, n.d - 0.02) });
    }
    auto.at = vis;
  }

  // ----------------------------------------- what's played for you, heard --
  // 4.61: Watch's notes, the hand you leave out of a piece, and its metronome. They used to be struck when the
  // picture reached them, so they were heard late by the whole wait to the speakers (and by any stutter). Now each
  // is set a moment ahead on the player's own clock, and goes out exactly with its place in the song.
  const cue = { to: 0, now: 0, sec: 0, speed: 1, on: false, over: 0, of: null, ends: null, voices: [] };
  const CUE_AHEAD = 0.4; // seconds set ahead
  function cueStop(keepRinging = false) {
    if (!cue.on && !cue.voices.length) return;
    const now = stage.engine.ctx ? stage.engine.ctx.currentTime : 0;
    for (const v of cue.voices) if (!keepRinging || v.from > now) v.v.stop();
    cue.voices = [];
    cue.on = false;
  }
  /** When each of these notes stops ringing: its own end, or when the pedal comes up, or when its key is struck again. */
  function cueEnds(notes) {
    const next = new Map();
    const out = new Array(notes.length);
    const feet = S.pedals || [];
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      let end = n.t + Math.max(0.08, n.d - 0.02);
      let a = 0;
      let b = feet.length;
      while (a < b) {
        const m = (a + b) >> 1;
        if (feet[m].t <= end) a = m + 1;
        else b = m;
      }
      const f = feet[a - 1];
      if (f && end < f.t + f.d) end = f.t + f.d;
      if (next.has(n.midi)) end = Math.min(end, next.get(n.midi) - 0.01);
      next.set(n.midi, n.t);
      out[i] = Math.max(n.t + 0.05, end);
    }
    return out;
  }
  function cueSound(playing) {
    const eng = stage.engine;
    const list = !playing || S.loading || !S.arr ? null : watching() ? (prefs().hear !== false ? S.all : null) : S.others;
    const ticks = playing && isPiece() && S.arr && !S.loading ? S.arr.ticks : null;
    const go = (list && list.length) || ticks ? eng.goingOut() : null;
    if (!go || !eng.ctx) return cueStop(!!S.stuck);
    const now = eng.ctx.currentTime;
    const loop = eng.loop;
    let sec = go.sec + (now - go.time) * go.speed;
    if (loop && sec >= loop.end) sec = loop.start + ((sec - loop.end) % Math.max(0.05, loop.end - loop.start));
    const due = cue.sec + (now - cue.now) * cue.speed;
    if (cue.on && cue.of === list && cue.speed === go.speed && Math.abs(sec - due) < 0.08) {
      // carrying on
    } else if (cue.on && cue.of === list && cue.speed === go.speed && loop && Math.abs(sec - (loop.start + due - loop.end)) < 0.08) {
      cue.to = loop.start + cue.over; // round the loop: its first notes are set already
      cue.over = 0;
    } else {
      cueStop();
      cue.on = true;
      cue.to = sec - 0.03;
      cue.over = 0;
      if (cue.of !== list) {
        cue.of = list;
        cue.ends = list ? cueEnds(list) : null;
      }
    }
    cue.sec = sec;
    cue.now = now;
    cue.speed = go.speed;
    const put = (from, to, base) => {
      // base: the audio clock when song time 0 would go out
      const at = (x) => base + x / go.speed;
      if (list) {
        let a = 0;
        let b = list.length;
        while (a < b) {
          const m = (a + b) >> 1;
          if (list[m].t < from) a = m + 1;
          else b = m;
        }
        for (let i = a; i < list.length && list[i].t < to; i++) {
          const n = list[i];
          const v = pianoSound.playAt(n.midi, n.vel || (n.hand === 'L' ? 78 : n.role === 'chord' ? 65 : 92), at(n.t), at(cue.ends[i]));
          if (v) cue.voices.push({ v, from: at(n.t), to: at(cue.ends[i]) });
        }
      }
      if (ticks) {
        for (const k of ticks) {
          if (k.t < from || k.t >= to || !(k.count || prefs().click)) continue;
          const v = pianoSound.tickAt(at(k.t), k.strong);
          if (v) cue.voices.push({ v, from: at(k.t), to: at(k.t) + 0.1 });
        }
      }
    };
    const until = sec + CUE_AHEAD * go.speed;
    const base = now - sec / go.speed;
    const stop = loop ? Math.min(until, loop.end) : until;
    if (stop > cue.to) {
      put(cue.to, stop, base);
      cue.to = stop;
    }
    if (loop && until > loop.end) {
      const over = until - loop.end;
      if (over > cue.over) {
        put(loop.start + cue.over, loop.start + over, base + (loop.end - loop.start) / go.speed);
        cue.over = over;
      }
    }
    if (cue.voices.length > 60) cue.voices = cue.voices.filter((v) => v.to > now - 0.5);
  }

  // ------------------------------------------------------- Wait for me --
  // 4.58: the song stops at each note until its keys are down, then goes on by itself
  function waitFor(vis, playing) {
    const on = prefs().wait && !watching() && keyboard.input && S.judge && !S.loading;
    if (!on) return void (S.stuck = null);
    if (vis < S.asked - 0.3 || vis - S.asked > 1) (S.stuck = null), (S.asked = vis - 0.001); // the song jumped
    if (!playing) return;
    if (S.stuck) {
      // Play was pressed instead: that chord is skipped
      if (performance.now() - S.stuck.at < 400) return;
      S.asked = S.stuck.t;
      S.stuck = null;
    }
    const due = [];
    let t0 = null;
    for (let i = S.judge.next; i < S.notes.length && S.notes[i].t <= vis + 0.03; i++) {
      const n = S.notes[i];
      if (n.t <= S.asked) continue;
      if (t0 === null) t0 = n.t;
      due.push(i);
    }
    if (!due.length) return;
    // the rest of the same chord comes along
    const last = S.notes[due[due.length - 1]].t;
    for (let i = due[due.length - 1] + 1; i < S.notes.length && S.notes[i].t < last + 0.03; i++) due.push(i);
    if (due.every((i) => S.judge.result[i] === 'hit')) return void (S.asked = last);
    S.stuck = { ids: due, t: last, at: performance.now() };
    S.eased = true;
    stage.engine.pause();
  }
  /** A key went down while the song waits: its note counts, and once the chord is complete the song goes on. */
  function unstick(midi) {
    const k = S.stuck;
    if (!k) return -1;
    const i = k.ids.find((x) => S.notes[x].midi === midi && S.judge.result[x] !== 'hit');
    if (i !== undefined && S.judge.press(S.notes[i].t, midi) !== i) return -1;
    if (k.ids.every((x) => S.judge.result[x] === 'hit')) {
      S.asked = k.t;
      S.stuck = null;
      if (!stage.engine.playing) stage.toggle();
    }
    return i === undefined ? -1 : i;
  }

  // ------------------------------------------------------- your keys --
  keyboard.addEventListener('note', (e) => {
    if (!live() || !S.judge || songSync.tapping) return;
    // when the key went down, in song time (on the clock the notes are drawn by)
    // 4.18: counted from the moment the key moved, not from the last picture drawn (a busy PC draws
    // late, and a press between two pictures was timed as if it came with the first)
    const since = S.playing && S.clockAt ? Math.max(-250, Math.min(250, e.at - S.clockAt)) : 0;
    const t = S.vis + (since / 1000) * S.speed;
    if (e.on) {
      const i = S.stuck ? unstick(e.midi) : S.judge.press(t, e.midi);
      if (i >= 0) {
        const c = tint(prefs().colours, e.midi, S.notes[i].hand);
        S.flare.set(e.midi, { at: performance.now(), c });
        burst(e.midi, c);
      } else S.wrongAt.set(e.midi, performance.now());
      if (S.lastResult) S.lastResult = null;
    } else S.judge.release(t, e.midi);
    paintScore();
  });
  keyboard.addEventListener('change', () => {
    if (!live()) return;
    if (keyboard.input && /Plug your piano/.test(badge.textContent)) paintBadge('');
  });

  chip.onclick = () => {
    const r = chip.getBoundingClientRect();
    const check = (f) => () => (f() ? '✓' : '');
    const P = (k, v) => check(() => String(prefs()[k]) === String(v));
    // the menu opens at once; the keyboards are read when their side menu opens
    let list = [];
    keyboard.devices().then((l) => (list = l)).catch(() => {});
    const vocals = stage.stems && stage.stems().includes('vocals') ? stage.engine.tracks[stage.trackIndex('vocals')] : null;
    const repick = (k, v) => () => {
      if (String(prefs()[k]) === String(v)) return;
      log(false);
      setPref(k, v);
      paintChip();
      pick();
    };
    const look = (k, v) => () => (setPref(k, v), paintLook());
    showMenu(r.left, r.bottom + 6, [
      { heading: true, label: 'How much to play' },
      ...Object.entries(KEYS_LEVELS).map(([id, l]) => ({ label: levelName(id), hint: P('level', id), title: isPiece() ? '' : l.hint, keep: true, onClick: repick('level', id) })),
      '-',
      { label: 'In Watch, hear the piano part', hint: P('hear', true), keep: true, title: 'With Watch on (top bar), the piano plays its part out loud', onClick: () => (setPref('hear', !prefs().hear), cueStop()) },
      isPiece() ? { label: 'Metronome', hint: check(() => !!prefs().click), keep: true, title: 'A tick on every beat (you’re always counted in)', onClick: () => setPref('click', !prefs().click) } : null,
      ...(PIANO_PARTS.length > 1 && !isPiece() ? [{ label: 'Piano part', submenu: PIANO_PARTS.map(([id, , label]) => ({ label, hint: P('arranger', id), keep: true, onClick: () => setArranger(id) })) }] : []),
      { label: 'Hands', submenu: HANDS.map(([id, label]) => ({ label, hint: P('hands', id), keep: true, onClick: repick('hands', id) })) },
      { label: 'Show', submenu: KEYS_LOOKS.map(([id, label]) => ({ label, hint: P('look', id), keep: true, onClick: look('look', id) })) },
      {
        label: 'Look',
        submenu: [
          { heading: true, label: 'Colours' },
          ...Object.entries(KEYS_COLOURS).map(([id, c]) => ({ label: c.name, hint: P('colours', id), keep: true, onClick: look('colours', id) })),
          '-',
          { heading: true, label: 'Glow' },
          ...GLOWS.map(([id, label]) => ({ label, hint: P('glow', id), keep: true, onClick: look('glow', id) })),
          '-',
          { heading: true, label: 'Behind the notes' },
          ...BACKDROPS.map(([id, label]) => ({ label, hint: P('backdrop', id), keep: true, onClick: look('backdrop', id) })),
          '-',
          { label: 'Note names on the notes', hint: check(() => prefs().names !== false), keep: true, onClick: () => setPref('names', prefs().names === false) },
        ],
      },
      {
        label: 'Sound',
        submenu: [
          { label: 'From the piano', hint: check(() => !pianoSound.on), keep: true, onClick: () => pianoSound.setOn(false) },
          '-',
          ...SOUND_GROUPS.map(([g, glabel]) => ({ label: glabel, submenu: SOUNDS.filter((x) => x[2] === g).map(([id, label]) => ({ label: FUNNY.has(id) ? `${label} 🤪` : label, hint: check(() => pianoSound.on && pianoSound.voice === id), keep: true, onClick: () => (pianoSound.setVoice(id), pianoSound.on || pianoSound.setOn(true)) })) })),
        ],
      },
      { label: 'Wait for me', hint: check(() => !!prefs().wait), keep: true, title: 'The song stops at each note until you’ve played it, then goes on. Good for learning; it isn’t scored', onClick: () => control('wait', !prefs().wait) },
      { label: 'Piano size', submenu: KEYS_SIZES.map(([id, label]) => ({ label, hint: P('size', id), keep: true, onClick: () => (setPref('size', id), S.arr && rerange()) })) },
      vocals ? { label: 'Take the singer out of the song', hint: check(() => vocals.muted), keep: true, onClick: () => stage.setStem('vocals', { muted: !vocals.muted }) } : null,
      {
        label: 'Keyboard',
        submenu: () => (list.length ? list.map((d) => ({ label: d.label, hint: check(() => keyboard.input && keyboard.input.id === d.id), keep: true, onClick: () => keyboard.setDevice(d.id, d.label) })) : [{ label: 'No keyboard plugged in', disabled: true }]),
      },
      '-',
      isPiece() || !S.arr ? null : { label: 'Write this part again', title: 'Listens to the singer and writes the whole part from the start. The saved one is kept until the new one is ready', onClick: () => (log(false), prepare({ fresh: true })) },
    ]);
  };
  /** The piano size changed: the same part, the same score, a different keyboard drawn. */
  function rerange() {
    const all = levelNotes(prefs());
    let lo = Infinity;
    let hi = -Infinity;
    for (const n of all) (lo = Math.min(lo, n.midi)), (hi = Math.max(hi, n.midi));
    if (lo === Infinity) (lo = 48), (hi = 84);
    S.range = keyRange(lo, hi, prefs().size);
    S.sparks = [];
  }

  /** 4.58: one of the piano's choices changed from the headset's menu (or here). */
  function control(k, v) {
    const p = prefs();
    if (k === 'arranger') return !isPiece() && PIANO_PARTS.some((x) => x[0] === v) && setArranger(v);
    if (k === 'level' ? !KEYS_LEVELS[v] : k === 'hands' ? !HANDS.some((x) => x[0] === v) : k === 'size' ? !KEYS_SIZES.some((x) => x[0] === v) : false) return;
    if (k === 'wait' || k === 'names') v = v === true || v === 'true';
    if (String(p[k]) === String(v)) return;
    if (k === 'level' || k === 'hands') {
      log(false);
      setPref(k, v);
      paintChip();
      return pick();
    }
    setPref(k, v);
    if (k === 'size' && S.arr) rerange();
    if (k === 'wait') S.stuck = null;
  }

  // ----------------------------------------------------------- drawing --
  /** Sparks thrown up where a note you hit lands (placed on its key the next time the keys are drawn). */
  function burst(midi, c) {
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.7;
      const v = 120 + Math.random() * 280;
      S.sparks.push({ midi, x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.35 + Math.random() * 0.5, age: 0, c, size: 1 + Math.random() * 2.2, g: 520 });
    }
    if (S.sparks.length > 500) S.sparks.splice(0, S.sparks.length - 500);
  }

  /** The keyboard's layout across width W: x and width of each key. */
  let laid = null;
  function layout(W) {
    const [lo, hi] = S.range;
    if (laid && laid.W === W && laid.lo === lo && laid.hi === hi) return laid;
    let whites = 0;
    for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites++;
    const ww = W / whites;
    const pos = new Map();
    let wi = 0;
    for (let m = lo; m <= hi; m++) {
      if (!isBlack(m)) {
        pos.set(m, { x: wi * ww, w: ww, black: false });
        wi++;
      } else pos.set(m, { x: wi * ww - ww * 0.31, w: ww * 0.62, black: true });
    }
    laid = { pos, ww, W, lo, hi };
    return laid;
  }

  function roundRect(x, y, w, hh, r) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, hh, Math.max(0, Math.min(r, w / 2, hh / 2)));
    else g.rect(x, y, w, hh);
  }

  /**
   * 4.61: for each note, when its key was struck before it and when it's struck again (either hand), so two strikes
   * of one key are always drawn as two bars with a gap between them.
   */
  let strikes = null;
  function strikesOf(notes) {
    if (strikes && strikes.notes === notes && strikes.n === notes.length) return strikes;
    const before = new Float64Array(notes.length).fill(-Infinity);
    const after = new Float64Array(notes.length).fill(Infinity);
    const last = new Map();
    notes.forEach((n, i) => {
      const was = last.get(n.midi);
      if (was !== undefined && n.t > notes[was].t) {
        after[was] = n.t;
        before[i] = notes[was].t + notes[was].d;
      }
      last.set(n.midi, i);
    });
    strikes = { notes, n: notes.length, before, after };
    return strikes;
  }

  function drawFall(t, dtReal) {
    const W = fallCv.clientWidth;
    const Hh = fallCv.clientHeight;
    if (!W || !Hh) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (fallCv.width !== Math.round(W * dpr) || fallCv.height !== Math.round(Hh * dpr)) {
      fallCv.width = Math.round(W * dpr);
      fallCv.height = Math.round(Hh * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, Hh);
    const P = prefs();
    const theme = P.colours;
    const glow = (GLOWS.find((x) => x[0] === P.glow) || GLOWS[1])[2];
    const dark = P.backdrop === 'dark';
    const { pos, ww } = layout(W);
    const kh = Math.round(Math.min(Hh * 0.3, Math.max(64, ww * 5.4)));
    const line = Hh - kh;
    const pps = line / AHEAD;
    const Y = (time) => line - (time - t) * pps;
    const now = performance.now();

    // the floor the notes fall through: a line at each C (fainter at each F), bar lines across
    if (!dark) {
      const bg = g.createLinearGradient(0, 0, 0, line);
      bg.addColorStop(0, 'rgba(8, 9, 14, 0.0)');
      bg.addColorStop(1, 'rgba(8, 9, 14, 0.55)');
      g.fillStyle = bg;
      g.fillRect(0, 0, W, line);
    }
    for (const [m, p] of pos) {
      if (p.black) continue;
      if (m % 12 === 0 || m % 12 === 5) {
        g.fillStyle = m % 12 === 0 ? 'rgba(255, 255, 255, 0.085)' : 'rgba(255, 255, 255, 0.035)';
        g.fillRect(Math.round(p.x), 0, 1, line);
      }
    }
    if (S.arr) {
      const G = S.arr.grid;
      for (const b of G.bars) {
        const y = Y(G.timeOf(b.k0));
        if (y < -2) break;
        if (y > line) continue;
        g.fillStyle = 'rgba(255, 255, 255, 0.06)';
        g.fillRect(0, Math.round(y), W, 1);
      }
    }

    // the sustain pedal: a thin line down the left edge wherever the part says to hold it down (lit when it's time),
    // with its name at the foot, which lights while your own pedal is down. 4.62.1: only once you've used a pedal, and
    // no longer a wide yellow bar: over the lowest key it looked like a note to play
    if (keyboard.hasPedal && S.pedals && S.pedals.length) {
      const px = 1;
      const pw = 3;
      for (const pd of S.pedals) {
        const y0 = Y(pd.t + pd.d);
        const y1 = Y(pd.t);
        if (y1 < 0) break;
        if (y0 > line) continue;
        const on = t >= pd.t && t < pd.t + pd.d;
        g.fillStyle = on ? 'rgba(255, 255, 255, 0.8)' : 'rgba(255, 255, 255, 0.28)';
        g.fillRect(px, Math.max(0, y0) + 1, pw, Math.min(line, y1) - Math.max(0, y0) - 2);
      }
      g.fillStyle = keyboard.pedal ? '#ffffff' : 'rgba(255, 255, 255, 0.45)';
      g.font = "700 10px 'Archivo', 'Segoe UI', sans-serif";
      g.fillText('Pedal', px + pw + 4, line - 10);
    }

    // the notes: long glowing bars. First every halo (wide and soft), then the white keys' bars, then the black keys'
    // on top of them (4.61: a black key sits over its neighbours, so its bar does too, with a dark edge round it).
    const j = S.judge;
    const notes = S.notes;
    const sounding = new Map(); // key → its colour, for notes that should be down now
    const from = j ? Math.max(0, j.next - 120) : 0; // (a long held note stays until it ends)
    const { before, after } = strikesOf(notes);
    g.globalCompositeOperation = 'lighter';
    for (let pass = 0; pass < 3; pass++) {
      if (pass === 1) g.globalCompositeOperation = 'source-over';
      for (let i = from; i < notes.length; i++) {
        const n = notes[i];
        if (n.t > t + AHEAD + 0.1) break;
        if (n.t + n.d < t - 0.3) continue;
        const p = pos.get(n.midi);
        if (!p || (pass && p.black !== (pass === 2))) continue;
        const res = j ? j.result[i] : null;
        // a very short note is still tall enough to see, and always ends clear of the next one on its key
        const y0 = Math.max(Math.min(Y(n.t + n.d), Y(n.t) - 6), Y(after[i]) + 5);
        const y1 = Math.min(line, Y(n.t));
        if (y1 <= y0) continue;
        const on = t >= n.t && t < n.t + n.d;
        const c = tint(theme, n.midi, n.hand);
        if (on && pass) sounding.set(n.midi, c);
        const pad = p.black ? 0.5 : Math.max(1.5, p.w * 0.1);
        const x = p.x + pad;
        const w = p.w - pad * 2;
        const rad = Math.min(7, w / 2);
        const miss = res === 'miss';
        const dim = n.role === 'chord' ? 0.78 : 1;
        if (pass === 0) {
          if (miss) continue;
          // the halo, in four soft layers (a blur would cost far more)
          const k = glow * dim * (on || res === 'hit' ? 1.8 : 1);
          g.fillStyle = c.base;
          // (it stops halfway to another strike of the same key, so the gap between them stays dark)
          const up = Math.max(0, (y0 - Y(after[i])) / 2 - 1);
          const down = Math.max(0, (Y(before[i]) - Y(n.t)) / 2 - 1);
          const halo = (grow, a) => {
            const a0 = Math.min(grow, up);
            g.globalAlpha = Math.min(1, a * k);
            roundRect(x - grow, y0 - a0, w + grow * 2, y1 - y0 + a0 + Math.min(grow, down), rad + grow);
            g.fill();
          };
          halo(22, 0.028);
          halo(13, 0.055);
          halo(7, 0.1);
          halo(3, 0.2);
          continue;
        }
        if (p.black) {
          g.globalAlpha = 0.8;
          g.fillStyle = '#08090e';
          roundRect(x - 1.5, y0 - 1.5, w + 3, y1 - y0 + 3, rad + 1.5);
          g.fill();
        }
        // the bar: light at the top, its full colour where it lands, a bright rim, a gloss down one side
        g.globalAlpha = miss ? 0.3 : dim;
        const grd = g.createLinearGradient(0, y0, 0, y1);
        if (miss) (grd.addColorStop(0, '#6c6a78'), grd.addColorStop(1, '#6c6a78'));
        else (grd.addColorStop(0, c.top), grd.addColorStop(Math.min(0.9, 60 / Math.max(61, y1 - y0)), c.base), grd.addColorStop(1, on ? c.hot : c.base));
        g.fillStyle = grd;
        roundRect(x, y0, w, y1 - y0, rad);
        g.fill();
        if (!miss) {
          g.globalAlpha = 0.85 * dim;
          g.lineWidth = 1.25;
          g.strokeStyle = c.hot;
          roundRect(x + 0.6, y0 + 0.6, w - 1.2, y1 - y0 - 1.2, rad);
          g.stroke();
          if (w > 7 && y1 - y0 > 10) {
            g.globalAlpha = 0.28 * dim;
            g.fillStyle = '#ffffff';
            roundRect(x + w * 0.16, y0 + 4, Math.max(1.5, w * 0.2), y1 - y0 - 8, 2);
            g.fill();
          }
        }
        // held right: the part you've held burns white-hot
        if (j && res === 'hit' && j.heldTo[i] > n.t) {
          const yh = Math.max(y0, Y(Math.min(j.heldTo[i], n.t + n.d)));
          g.globalAlpha = 0.6;
          g.fillStyle = c.hot;
          roundRect(x, yh, w, Math.max(0, y1 - yh), rad);
          g.fill();
        }
        // the note's name on long enough bars
        if (P.names !== false && y1 - y0 > 26 && w >= 13) {
          g.globalAlpha = 0.9;
          g.fillStyle = '#0b0d12';
          g.font = `800 ${Math.max(9, Math.min(13, w * 0.5))}px 'Archivo', 'Segoe UI', sans-serif`;
          g.textAlign = 'center';
          g.fillText(noteName(n.midi, S.arr ? S.arr.key.fifths : 0), x + w / 2, y1 - 7);
          g.textAlign = 'left';
        }
      }
    }
    g.globalAlpha = 1;

    // where a note is landing: a beam of light up its lane, a white-hot spot on the line, sparks drifting up
    g.globalCompositeOperation = 'lighter';
    for (const [m, c] of sounding) {
      const p = pos.get(m);
      const cx = p.x + p.w / 2;
      const beam = g.createLinearGradient(0, line, 0, line - line * 0.55);
      beam.addColorStop(0, c.base);
      beam.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = Math.min(0.5, 0.16 * glow);
      g.fillStyle = beam;
      g.fillRect(p.x - 1, line - line * 0.55, p.w + 2, line * 0.55);
      const r = Math.max(18, ww * 1.5) * (0.8 + 0.4 * glow);
      const spot = g.createRadialGradient(cx, line, 0, cx, line, r);
      spot.addColorStop(0, '#ffffff');
      spot.addColorStop(0.25, c.top);
      spot.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = Math.min(1, 0.75 * glow);
      g.fillStyle = spot;
      g.fillRect(cx - r, line - r, r * 2, r);
      if (S.playing && S.sparks.length < 500 && Math.random() < 0.5 * glow) {
        S.sparks.push({ x: cx + (Math.random() - 0.5) * p.w, y: line - 2, vx: (Math.random() - 0.5) * 46, vy: -(40 + Math.random() * 130), life: 0.5 + Math.random() * 0.8, age: 0.001, c, size: 1 + Math.random() * 1.8, g: -20 });
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';

    // the line the notes land on: a thin line of light (every colour of the keys under Rainbow)
    let edge = '#ffe9b0';
    if (KEYS_COLOURS[theme].rainbow) {
      edge = g.createLinearGradient(0, 0, W, 0);
      const [lo, hi] = S.range;
      for (let i = 0; i <= 8; i++) edge.addColorStop(i / 8, rainbowAt(lo + ((hi - lo) * i) / 8));
    }
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = edge;
    g.globalAlpha = Math.min(0.5, 0.1 * glow);
    g.fillRect(0, line - 7, W, 9);
    g.globalAlpha = Math.min(0.7, 0.22 * glow);
    g.fillRect(0, line - 3, W, 5);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 0.95;
    g.fillRect(0, line - 1, W, 2);
    g.globalAlpha = 1;

    // the keys
    const held = keyboard.held;
    const keyCol = (m) => {
      if (!held.has(m)) return null;
      const f = S.flare.get(m);
      const c = (f && f.c) || sounding.get(m);
      return c ? c.base : WRONG;
    };
    const drawKey = (m, p) => {
      const top = line + 1;
      const kH = p.black ? kh * 0.62 : kh - 1;
      const hot = keyCol(m);
      const due = sounding.get(m);
      const lit = hot || (due && due.base);
      if (!p.black) {
        const kg = g.createLinearGradient(0, top, 0, top + kH);
        kg.addColorStop(0, '#fbf9f4');
        kg.addColorStop(0.86, '#e9e5dc');
        kg.addColorStop(1, '#c9c4b8');
        g.fillStyle = kg;
        roundRect(p.x + 0.5, top, p.w - 1, kH, 3);
        g.fill();
        if (lit) {
          const lg = g.createLinearGradient(0, top, 0, top + kH);
          lg.addColorStop(0, hot ? hot : lighten(lit, 0.25));
          lg.addColorStop(1, hot ? lighten(hot, 0.35) : lighten(lit, 0.55));
          g.globalAlpha = hot ? 1 : 0.8;
          g.fillStyle = lg;
          roundRect(p.x + 0.5, top, p.w - 1, kH, 3);
          g.fill();
          g.globalAlpha = 1;
        }
        if (m % 12 === 0 && p.w >= 13) {
          g.fillStyle = 'rgba(40, 34, 28, 0.5)';
          g.font = `700 ${Math.max(8, Math.min(12, p.w * 0.42))}px 'Archivo', 'Segoe UI', sans-serif`;
          g.textAlign = 'center';
          g.fillText(`C${Math.floor(m / 12) - 1}`, p.x + p.w / 2, top + kH - 6);
          g.textAlign = 'left';
        }
      } else {
        const kg = g.createLinearGradient(0, top, 0, top + kH);
        kg.addColorStop(0, '#1c1b1f');
        kg.addColorStop(0.85, '#0a0a0c');
        kg.addColorStop(1, '#26252b');
        g.fillStyle = kg;
        roundRect(p.x, top - 1, p.w, kH, 2.5);
        g.fill();
        if (lit) {
          g.globalAlpha = hot ? 1 : 0.85;
          g.fillStyle = hot || lit;
          roundRect(p.x + 1, top - 1, p.w - 2, kH - 2, 2);
          g.fill();
          g.globalAlpha = 1;
        }
      }
    };
    g.fillStyle = '#060608';
    g.fillRect(0, line, W, kh);
    for (const [m, p] of pos) if (!p.black) drawKey(m, p);
    for (const [m, p] of pos) if (p.black) drawKey(m, p);
    // a soft shadow under the line, so the keys sit below it
    const sh = g.createLinearGradient(0, line + 1, 0, line + 9);
    sh.addColorStop(0, 'rgba(0,0,0,0.45)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sh;
    g.fillRect(0, line + 1, W, 8);

    // light rising off the keys you're holding, sparks, a flash up the lane of a note just hit
    g.globalCompositeOperation = 'lighter';
    for (const m of held.keys()) {
      const p = pos.get(m);
      if (!p) continue;
      const col = keyCol(m);
      const r = ww * 2.4;
      const rg = g.createRadialGradient(p.x + p.w / 2, line, 0, p.x + p.w / 2, line, r);
      rg.addColorStop(0, col);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = Math.min(0.9, 0.5 * glow);
      g.fillStyle = rg;
      g.fillRect(p.x + p.w / 2 - r, line - r, r * 2, r);
    }
    for (const sp of S.sparks) {
      if (!sp.age) {
        const p = pos.get(sp.midi);
        if (!p) {
          sp.age = 9;
          continue;
        }
        sp.x = p.x + p.w / 2 + (Math.random() - 0.5) * p.w;
        sp.y = line - 2;
      }
      sp.age += dtReal;
      sp.x += sp.vx * dtReal;
      sp.y += sp.vy * dtReal;
      sp.vy += sp.g * dtReal;
      const a = Math.max(0, 1 - sp.age / sp.life);
      g.globalAlpha = a;
      g.fillStyle = sp.age < 0.08 ? '#ffffff' : sp.c.hot;
      g.beginPath();
      g.arc(sp.x, sp.y, sp.size * 0.7, 0, 6.3);
      g.fill();
      g.globalAlpha = a * 0.25;
      g.fillStyle = sp.c.base;
      g.beginPath();
      g.arc(sp.x, sp.y, sp.size * 2.4, 0, 6.3);
      g.fill();
    }
    S.sparks = S.sparks.filter((sp) => sp.age < sp.life);
    for (const [m, f] of S.flare) {
      const age = (now - f.at) / 1000;
      if (age > 0.35 && !held.has(m)) {
        S.flare.delete(m);
        continue;
      }
      const p = pos.get(m);
      if (!p) continue;
      const a = Math.max(0, 0.5 - age);
      if (a <= 0) continue;
      const fg = g.createLinearGradient(0, line, 0, line - ww * 7);
      fg.addColorStop(0, f.c.base);
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = a;
      g.fillStyle = fg;
      g.fillRect(p.x, line - ww * 7, p.w, ww * 7);
    }
    for (const [m, at] of S.wrongAt) if (now - at > 300 && !held.has(m)) S.wrongAt.delete(m);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  return {
    chip,
    /** Piano is on and showing: the neck steps aside and the guitar isn't scored. */
    get active() {
      return live();
    },
    /**
     * 4.43: the part being played, for the headset: { lo, hi, notes: [[t, d, midi, hand, vel]] } (hand 0 left, 1 right).
     * 4.58: with its chords, words, bars, pedal, colours and the choices the headset's menu shows; while the part is
     * being written, only the choices and `writing`.
     */
    part() {
      if (!live()) return null;
      const p = prefs();
      const [lo, hi] = S.range;
      const key = [S.song && S.song.id, S.token, S.loading, lo, hi, p.level, p.hands, p.arranger, p.wait, p.names, p.size, p.colours, S.notes.length, pianoSound.volume, pianoSound.lows, pianoSound.highs].join('|');
      if (sentPart && sentPart.key === key && sentPart.of === S.notes) return sentPart.out;
      const r = (x) => Math.round(x * 1000) / 1000;
      const at = (k) => r(S.arr.grid.timeOf(k));
      const opts = { level: p.level, hands: p.hands, arranger: p.arranger, more: MORE_PARTS, wait: !!p.wait, names: p.names !== false, size: String(p.size), volume: pianoSound.volume, lows: pianoSound.lows, highs: pianoSound.highs };
      const out = { key, lo, hi, level: p.level, opts, writing: S.loading, notes: [], keyboard: !!keyboard.input };
      if (S.arr) {
        out.notes = S.notes.map((n) => [r(n.t), r(n.d), n.midi, n.hand === 'L' ? 0 : 1, n.vel || 80]);
        out.name = S.arr.key && S.arr.key.name;
        out.bars = (S.arr.grid.bars || []).map((b) => at(b.k0));
        out.chords = (S.arr.chords || []).map((c) => [at(c.k), c.name]);
        out.words = (S.arr.words || []).map((w) => [at(w.k), w.text]);
        out.pedals = (S.pedals || []).map((x) => [r(x.t), r(x.d)]);
        const c = KEYS_COLOURS[p.colours];
        out.colours = { L: c.L, R: c.R, rainbow: !!c.rainbow };
      }
      sentPart = { key, of: S.notes, out };
      return out;
    },
    /** 4.58: how it's going, for the headset: { acc, streak, judged }, or null. */
    score() {
      const j = S.judge;
      return live() && j && j.judged && !watching() ? { acc: j.accuracy, streak: j.streak, judged: j.judged } : null;
    },
    /** The song whose piano part this is. */
    get songId() {
      return S.song ? S.song.id : null;
    },
    /** The song is waiting for its stems ({ state, progress, … }), or null: shown on the piano's own card. */
    split(st) {
      if (!st && !S.split) return;
      S.split = st || null;
      // it was waiting for the stems: they're here (or not coming), so it's written now
      if (live() && S.stemsFirst && (!st || st.state === 'ready')) return void prepare({ why: S.why });
      if (st && live()) stemsJob();
      // (split, only its files still being written: the singer reader gets ready beside that, not beside the splitting,
      // which needs all of the graphics card)
      if (st && live() && S.stemsFirst && st.progress > 0.97 && !S.warmed) (S.warmed = true), warmReader();
      paintWait();
    },
    /** 4.58: true while Wait for me holds the song. */
    waiting: () => !!(live() && S.stuck),
    prep,
    holds,
    cancel,
    control,
    setSong(song) {
      // (the same one, opened again after Cancel: its part is asked for again)
      if (S.song && song && S.song.id === song.id) return void (live() && !S.arr && !S.loading && !isPiece() && ((S.free = false), prepare()));
      S.hold = S.held = S.free = S.warmed = S.opening = false; // a new song plays (or not) by itself
      cueStop();
      if (S.job) (S.token++, dropJob(), (S.loading = false));
      if (live()) end();
      S.song = song || null;
      S.arr = null;
      S.refreshPending = false;
      S.judge = null;
      S.notes = [];
      S.lastResult = null;
      S.best = undefined;
      S.token++;
      S.loading = S.peek = S.finished = S.stemsFirst = false;
      S.failed = S.why = '';
      S.split = null;
      S.made = null;
      S.on = !!(song && (song.piece || want().i === 'piano'));
      paintChip();
      paintWhich();
      if (live()) begin();
    },
    setBest(v) {
      S.best = v;
    },
    setOpen(open) {
      if (S.open === open) return;
      S.open = open;
      if (open && S.on) begin();
      else if (!open && S.on) end();
    },
    /** Every frame while the highway shows: t the song clock, vis the picture's clock. */
    frame(t, vis, playing, speed = 1) {
      if (!live()) return;
      if (playing && S.loading && S.hold) {
        // the song waits for its piano part, and starts again when it's ready
        stage.engine.pause();
        S.held = true;
        playing = false;
      }
      if (playing && S.finished) (S.finished = false), paintWait(); // (started from anywhere: Space, the headset)
      autoPlay(vis, playing);
      waitFor(vis, playing);
      cueSound(playing && stage.engine.playing);
      const now = performance.now();
      const dtReal = Math.min(0.1, (now - (S.clockAt || now)) / 1000);
      S.clockAt = now;
      S.vis = vis;
      S.playing = playing;
      S.speed = speed;
      const j = S.judge;
      if (j) {
        if (vis < S.lastT - 0.05 || vis - S.lastT > 0.5) {
          j.rewind(vis);
          if (!j.judged) S.eased = false; // from the top again: a fresh run
        }
        j.setPace(speed);
        if (playing) {
          j.tick(vis);
          S.secs += Math.max(0, Math.min(0.25, vis - S.lastT));
          S.slowest = Math.min(S.slowest, speed);
        }
        j.events.length = 0;
      }
      S.lastT = vis;
      S.playing = playing;
      const look = view.dataset.look;
      if (ghostUp()) {
        // (the notes underneath aren't drawn: one picture at a time)
        player.frame(vis, { playing, speed, seconds: stage.engine.duration || 0, levels: stemLevels });
        return;
      }
      if (look !== 'sheet') drawFall(vis, dtReal);
      if (S.arr && j && look !== 'fall') sheet.draw(vis, { W: sheetBox.clientWidth, H: sheetBox.clientHeight, colors: handColours(), state: (i) => (j ? j.result[i] : null) });
      if (playing) paintScore();
    },
    ended() {
      if (!live()) return null;
      log(true);
      return S.lastResult;
    },
    result() {
      return S.lastResult;
    },
    turn,
    watchGhost,
    get ghosting() {
      return player.on;
    },
    state: S, // tests
    ghost, // tests
    player, // tests
  };
}

// 4.44: the Piano tab (pianopage.js) shows and changes the same choices
export { readPrefs as keysPrefs, writePref as setKeysPref, GLOWS as KEYS_GLOWS, BACKDROPS as KEYS_BACKDROPS, HANDS as KEYS_HANDS };
