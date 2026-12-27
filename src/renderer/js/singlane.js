/**
 * Sing along on the highway: an add-on, off until you press the Sing chip.
 * A lane of its own across the top, as in the band games (words, a bar for each syllable
 * placed by its note, a dot for your voice). It never touches the neck, the
 * notes, the guitar's sound or the guitar's score, and it does nothing at
 * all while it is off: no microphone, no reading of the song.
 *
 * Karaoke is the same singing with the stage to yourself: the neck and the
 * notes step aside, the words go big in the middle, the singer is taken out
 * of the song when it has been split, and the guitar isn't scored.
 */
import { api } from './api.js';
import { keepTrack, savedTrack } from './piano-saved.js';
import { state as store, on as onStore } from './store.js';
import { h, icon, esc, showMenu, toast } from './ui.js';
import { want } from './pick.js';
import { mic } from './mic.js';
import { offerSinger, singerJob } from './singer-upgrade.js';
import { autotune, TUNE_STYLES, TUNE_NOTES, TUNE_LEVELS, TUNE_VOICES } from './autotune.js';
import { readPart, forLevel, SING_REV } from './singpart.js';
import { SingHelp, keyWords } from './singhelp.js';
import { createSingWait } from './singwait.js';
import { buildSing, SingJudge, SING_LEVELS, SING_LEVEL, SING_SCORING, pitchCoverage, pitchedShare, nearOctave, foldCents, flatChart, checkNotes, tuneNotes } from './sing.js';

const KEY = 'stagehand.sing';
// the stage's own colours (as the highway's top bar and cards): warm cream ink, stage gold,
// and the vocals colour for what you sang right
const CYAN = '#33c8e0';
const CYAN_SOFT = '#9be9f5';
const GOLD = '#f1ce68';
const INK = '#f5edda';
const INK_3 = '#a99e8c';
const TUNGSTEN = '#ffb547';
const FONT = "'Archivo', 'Segoe UI', sans-serif";
/** How late a voice comes in before it has been heard singing along (seconds): the microphone, the page and you. */
const MIC_DELAY = 0.1;
/** Seconds of song the lane shows ahead of now. 4.16.1: 4 → 5.5, so the words come in sooner
 *  ("it's kind of hard to see the words coming fast enough … to figure out what to actually sing"). */
// 4.23: how far ahead the lane shows (seconds): picked in the Sing menu
const AHEADS = [
  [2, 'Close (2 s)'],
  [3, 'Normal (3 s)'],
  [4, 'Far (4 s)'],
];

export const SING_LOOKS = [
  ['bars', 'Bars', 'A bar for every syllable, higher notes higher, and a dot for your voice'],
  ['words', 'Words', 'The lyrics as they are, lighting up as you sing them right'],
];

function prefs() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    // everybody used to start on Medium without choosing it: those start on Easy now (once: 2 marks it as done)
    const level = Object.hasOwn(SING_LEVELS, p.level) && (p.start === 2 || p.level !== 'medium') ? p.level : SING_LEVEL;
    return { look: 'bars', ...p, level, start: 2 };
  } catch (_) {
    return { level: SING_LEVEL, look: 'bars', start: 2 };
  }
}
/** 4.18.2: where a song's notes to sing come from: 'auto', 'chart' or 'recording' (kept per song). */
function notesPick(song) {
  const n = (song && prefs().notes) || {};
  return (song && n[song.id]) || 'auto';
}
function setNotesPick(song, id) {
  if (!song) return;
  const n = prefs().notes || {};
  if (id === 'auto') delete n[song.id];
  else n[song.id] = id;
  setPref('notes', n);
}

function setPref(k, v) {
  const p = prefs();
  p[k] = v;
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch (_) {}
}
export const singLook = () => (prefs().look === 'words' ? 'words' : 'bars');
export function setSingLook(v) {
  setPref('look', v === 'words' ? 'words' : 'bars');
  window.dispatchEvent(new Event('sing-look'));
}

// ------------------------------------------- notes from the vocals stem --
const PKEY = 'stagehand.singLines'; // 4.19: each syllable's note and line ('stagehand.singNotes' held one note each)
try {
  localStorage.removeItem('stagehand.singNotes');
} catch (_) {}
function cachedNotes(key) {
  try {
    const c = JSON.parse(localStorage.getItem(PKEY) || '[]');
    const e = c.find((x) => x.k === key);
    return e ? e.n.map((x) => (x ? { p: x[0], q: x[1], c: x[2] || null } : { p: null, c: null, q: 0 })) : null;
  } catch (_) {
    return null;
  }
}
function keepNotes(key, notes) {
  const pack = notes.map((x) => (x.p === null ? 0 : x.c ? [x.p, Math.round(x.q * 100) / 100, x.c] : [x.p, Math.round(x.q * 100) / 100]));
  // the last 20 songs sung (fewer when the browser's store is full)
  for (let keep = 19; keep >= 0; keep -= 5) {
    try {
      const c = JSON.parse(localStorage.getItem(PKEY) || '[]').filter((x) => x.k !== key);
      localStorage.setItem(PKEY, JSON.stringify([...c.slice(c.length - keep), { k: key, n: pack }]));
      return;
    } catch (_) {}
  }
}

/** The words' times in one number: a chart whose words were moved gets its part written again. */
function wordsMark(syl) {
  let h = 2166136261;
  for (const s of syl) {
    h = Math.imul(h ^ Math.round(s.t * 1000), 16777619);
    h = Math.imul(h ^ Math.round(s.d * 1000), 16777619);
  }
  return `${syl.length}:${h >>> 0}`;
}
/** The song's part to sing, as saved: { read, url, by }, or null. Kept on disk beside its piano and drum parts. */
async function savedSing(song, syl) {
  if (!api.pianoparts) return null;
  const f = await api.pianoparts.get(song.id, 'sing').catch(() => null);
  if (!f || f.broken || f.rev !== SING_REV || !f.value || f.value.words !== wordsMark(syl) || !Array.isArray(f.value.read) || f.value.read.length !== syl.length) return null;
  return f.value;
}
const keepSing = (song, syl, read, url, by) => (api.pianoparts ? Promise.resolve(api.pianoparts.put(song.id, 'sing', SING_REV, { words: wordsMark(syl), url, by, read: read.map(({ c, ...x }) => x) })).catch(() => {}) : null);

// 4.19: how far each song's notes were checked against the singer (kept for every song sung)
const CKEY = 'stagehand.singCheck';
/** { share, heard, notes, fixed, kept, blank, agreed, added } for a song whose notes were checked, or null. */
export function singCheck(songId) {
  try {
    return (JSON.parse(localStorage.getItem(CKEY) || '{}') || {})[songId] || null;
  } catch (_) {
    return null;
  }
}
function keepCheck(songId, check) {
  try {
    const all = JSON.parse(localStorage.getItem(CKEY) || '{}') || {};
    if (check) all[songId] = check;
    else delete all[songId];
    localStorage.setItem(CKEY, JSON.stringify(all));
  } catch (_) {}
  window.dispatchEvent(new CustomEvent('sing-check', { detail: { songId } }));
}
/** The mark in words: "Checked 94%", and the long version for a tooltip. */
export function checkWords(c) {
  if (!c) return null;
  const pct = Math.round(c.share * 100);
  const parts = [`${c.heard} of ${c.notes} notes were heard clearly on the singer’s recording and are sung as the singer sang them`];
  if (c.fixed) parts.push(`${c.fixed} of the chart’s notes were wrong and were replaced`);
  if (c.added) parts.push(`${c.added} had no note in the chart`);
  if (c.kept) parts.push(`${c.kept} couldn’t be heard and keep the chart’s note (the chart is right around them)`);
  if (c.blank) parts.push(`${c.blank} couldn’t be heard and are left open: any singing counts there`);
  return { short: `Checked ${pct}%`, pct, long: parts.join('. ') + '.' };
}

let worker = null;
let jobs = 0;
let busy = 0; // readings going on now
let freeing = 0;
const IDLE = 20000; // the reader (about 345 MB, on the graphics card) is put away this long after its last song
/** The singer reader, started when it's needed and put away again when nothing has asked for a while. */
function reader() {
  clearTimeout(freeing);
  busy++;
  if (!worker) {
    worker = new Worker(new URL('../workers/vocal-pitch-worker.js', import.meta.url), { type: 'module' });
    if (pace !== 'full') worker.postMessage({ pace });
  }
  return worker;
}
function readerDone() {
  busy = Math.max(0, busy - 1);
  clearTimeout(freeing);
  if (!busy) freeing = setTimeout(() => (worker && worker.terminate(), (worker = null)), IDLE);
}
/**
 * How hard the piano's readings work: 'full'; 'calm', with room between the pieces so menus stay quick; or 'hold', not
 * at all: a song is playing and nobody is waiting on the screen for the part. (4.62.1: a reader that hadn't started
 * yet missed being told, and one on the graphics card made the song and the menus stutter even with room left.)
 */
let pace = 'full';
export function readerPace(p) {
  if (p === pace) return;
  const held = pace === 'hold' || p === 'hold';
  pace = p;
  if (worker) worker.postMessage({ pace });
  if (held) for (const e of tracks.values()) if (e.say) e.say();
}
/** The singer reader's progress in Activity (it takes about a minute a song, the first time). */
function readingJob(song, p, phase = 'Listening to the vocals', label = 'Reading the singer’s notes') {
  import('./activity.js').then(({ setJob }) => setJob(`singer:${song.id}`, p === null
    ? { kind: 'singer', label, song: song.title || '', state: 'done', progress: null, phase: 'Done' }
    : { kind: 'singer', label, song: song.title || '', state: 'running', progress: p, phase })).catch(() => {});
}
const PIANO_JOB = 'Creating the piano part';
const SING_JOB = 'Finding the tune to sing';
/** 4.61: may the singer reader use the graphics card now? Not while a song plays (the highway needs it), nor when Settings say to split on the processor. */
const useCard = (engine) => !engine.playing && ((store.settings || {}).stems || {}).device !== 'cpu';

/** Every syllable's note and line ({ p, c, q }), read off the song's vocals stem (null when it has none). */
export async function notesFromStem(song, syl, engine, { line: wantLine = false, windows = false } = {}) {
  const st = await api.stems.status(song.id).catch(() => null);
  const f = st && st.state === 'ready' && Array.isArray(st.stems) ? st.stems.find((x) => x.name === 'vocals') : null;
  if (!f || !f.url) return null;
  // 4.50: the singer reader add-on, when it's downloaded (its notes are kept apart from the built-in reader's)
  const withModel = !!(api.singer && (await api.singer.status().catch(() => null) || {}).installed);
  // The same song ID and lyric count can survive a chart timing edit.
  let timing = 2166136261;
  for (const s of syl) {
    timing = Math.imul(timing ^ Math.round(s.t * 1000), 16777619);
    timing = Math.imul(timing ^ Math.round(s.d * 1000), 16777619);
  }
  const key = `${song.id}|${f.url}|${timing}|${syl.length}${windows ? '|windows' : ''}${withModel ? '|m' : ''}`;
  const had = cachedNotes(key);
  const hadLine = wantLine ? cachedLine(key) : null;
  if (had && had.length === syl.length && (!wantLine || hadLine)) return Object.assign(had, { line: hadLine });
  const { loadTrackData } = await import('./audio-engine.js');
  const data = await loadTrackData(f.url, undefined, { rate: engine.sampleRate, frames: engine.frames });
  const active = reader();
  const id = ++jobs;
  const found = await new Promise((resolve, reject) => {
    const cleanup = () => {
      active.removeEventListener('message', on);
      active.removeEventListener('error', failed);
      active.removeEventListener('messageerror', failed);
      readerDone();
      if (withModel) readingJob(song, null);
    };
    // A failed worker import must release every pending reader so Piano
    // can fall back to the chart. The next request gets a fresh worker.
    const failed = e => {
      cleanup();
      if (worker === active) { active.terminate(); worker = null; }
      reject(new Error(e.message || 'Vocal reader unavailable'));
    };
    const on = (e) => {
      if (e.data.id !== id) return;
      if (e.data.progress !== undefined) return void readingJob(song, e.data.progress);
      if (e.data.warn) return void console.warn(`Singer reader: ${e.data.warn}`);
      cleanup();
      e.data.error ? reject(new Error(e.data.error)) : resolve(Object.assign(e.data.notes, { line: e.data.line || null }));
    };
    active.addEventListener('message', on);
    active.addEventListener('error', failed);
    active.addEventListener('messageerror', failed);
    active.postMessage({ id, buffer: data.buffer, dataOffset: data.wav.dataOffset, frames: data.wav.frames, channels: data.wav.channels, sampleRate: data.wav.sampleRate, syl: syl.map((s) => ({ t: s.t, d: s.d })), modelUrl: withModel ? 'stagehand://model/rmvpe.onnx' : null, gpu: useCard(engine) }, [data.buffer]);
  });
  keepNotes(key, found);
  if (found.line) keepLine(key, found.line);
  return found;
}

/**
 * 4.56: the singer's whole line (the singer reader add-on on the vocals stem, or on the song itself when
 * it hasn't been split), for the piano parts: { t0, hop, midi, clear, from: 'vocals'|'song' }.
 * null when the add-on isn't there. Read once: kept on disk (piano-saved.js), and the last three here.
 * Two asks for the same song share one reading. signal: nobody wants it any more; when that's everybody, the
 * reading stops after the piece it's on, so the next song doesn't queue behind it. fresh: read it again.
 * onStep: how it's going, from the first moment: { step: 'open' | 'reader' | 'listen', progress (0…1 of that step, or null) }.
 * sing: it's for singing (somebody is waiting for it, so it never rests while a song plays), and with { words } it is read
 * by Stagehand's own reader when the add-on isn't there (by: 'own').
 */
const tracks = new Map(); // key → { job, pieces, hear, wanted, done, stop }
export async function singerTrack(song, engine, { song: useSong = true, onPiece = null, onStep = null, signal = null, fresh = false, sing = false, words = null } = {}) {
  if (onStep) onStep({ step: 'open', progress: null });
  const model = !!(api.singer && (await api.singer.status().catch(() => null) || {}).installed);
  if (!model && !words) return null;
  const st = await api.stems.status(song.id).catch(() => null);
  const f = st && st.state === 'ready' && Array.isArray(st.stems) ? st.stems.find((x) => x.name === 'vocals') : null;
  let url = f && f.url;
  let from = 'vocals';
  if (!url) {
    if (!useSong) return null;
    const info = await api.audio.prepare(song.id).catch(() => null);
    url = info && info.url;
    from = 'song';
  }
  if (!url || (signal && signal.aborted)) return null;
  const key = `${song.id}|${url}${model ? '' : '|own'}`;
  if (fresh && tracks.get(key)?.done) tracks.delete(key);
  let e = tracks.get(key);
  if (!e) {
    tracks.set(key, (e = readTrack(song, engine, url, from, fresh, { sing, words: model ? null : words })));
    const mine = e;
    e.job.then(() => (mine.done = true), () => tracks.get(key) === mine && tracks.delete(key));
    for (const [k, x] of tracks) if (tracks.size > 3 && x.done) tracks.delete(k);
  }
  e.wanted++;
  if (sing) e.hurry();
  if (onPiece) {
    e.pieces.forEach(onPiece); // (what was read before we came)
    e.hear.add(onPiece);
  }
  if (onStep) {
    if (e.at) onStep(e.at);
    e.follow.add(onStep);
  }
  let gone;
  const left = new Promise((_, no) => {
    gone = () => no(new Error('Not wanted any more'));
    if (signal) signal.addEventListener('abort', gone, { once: true });
  });
  try {
    return await (signal ? Promise.race([e.job, left]) : e.job);
  } finally {
    if (signal) signal.removeEventListener('abort', gone);
    e.hear.delete(onPiece);
    e.follow.delete(onStep);
    if (--e.wanted === 0 && !e.done) {
      if (tracks.get(key) === e) tracks.delete(key);
      e.stop();
    }
  }
}

// how much of the whole reading each step is, for the one number Activity and the piano's card show
const STEPS = { open: [0, 0.05, 'Opening the song'], reader: [0.05, 0.15, 'Warming up the singer reader'], listen: [0.15, 1, ''] };
function readTrack(song, engine, url, from, fresh, { sing = false, words = null } = {}) {
  const e = { pieces: [], hear: new Set(), follow: new Set(), at: null, wanted: 0, done: false, stop: () => (e.off = true), off: false, sing, hurry: () => (e.sing = true) };
  /** Where it is: the step, and how far through that step (null: no telling). */
  const say = (step, p = null) => {
    if (!step) {
      e.say = null;
      return readingJob(song, null);
    }
    e.at = { step, progress: p };
    e.say = () => say(step, p);
    const [a, b, phase] = STEPS[step];
    readingJob(song, a + (b - a) * (p || 0), pace === 'hold' && !e.sing ? 'Waiting while your song plays' : phase || (e.sing ? 'Listening to the singer' : 'Picking out the tune for your right hand'), e.sing ? SING_JOB : PIANO_JOB);
    e.follow.forEach((f) => f(e.at));
  };
  const stopped = () => {
    if (e.off) throw new Error('Not wanted any more');
  };
  e.job = (async () => {
    if (!fresh && !words) {
      const had = await savedTrack(song, url);
      if (had) return had;
    }
    stopped();
    // 4.56.1: shown straight away (opening the song and starting the reader took half a minute with nothing showing)
    say('open', 0.1);
    try {
      const { loadTrackData } = await import('./audio-engine.js');
      const data = await loadTrackData(url, undefined, { rate: engine.sampleRate, frames: engine.frames });
      stopped();
      say('reader', 0);
      const active = reader();
      const id = ++jobs;
      const track = await new Promise((resolve, reject) => {
        const cleanup = () => {
          active.removeEventListener('message', on);
          active.removeEventListener('error', failed);
          readerDone();
        };
        const failed = (ev) => {
          cleanup();
          if (worker === active) (active.terminate(), (worker = null));
          reject(new Error(ev.message || 'Singer reader unavailable'));
        };
        const on = (ev) => {
          if (ev.data.id !== id) return;
          if (ev.data.step) return void say(ev.data.step, ev.data.progress);
          if (ev.data.progress !== undefined) {
            if (ev.data.piece) {
              e.pieces.push(ev.data.piece);
              e.hear.forEach((f) => f(ev.data.piece));
            }
            return void say('listen', ev.data.progress);
          }
          if (ev.data.warn) return void console.warn(`Singer reader: ${ev.data.warn}`);
          cleanup();
          ev.data.error || !ev.data.track ? reject(new Error(ev.data.error || 'No singer line')) : resolve({ ...ev.data.track, from, by: ev.data.by });
        };
        active.addEventListener('message', on);
        active.addEventListener('error', failed);
        e.stop = () => {
          e.off = true;
          active.postMessage({ stop: id });
          cleanup();
          reject(new Error('Not wanted any more'));
        };
        e.hurry = () => {
          e.sing = true;
          active.postMessage({ hurry: id });
          if (e.say) e.say();
        };
        if (e.sing) active.postMessage({ hurry: id });
        active.postMessage({ id, buffer: data.buffer, dataOffset: data.wav.dataOffset, frames: data.wav.frames, channels: data.wav.channels, sampleRate: data.wav.sampleRate, syl: words ? words.map((s) => ({ t: s.t, d: s.d })) : [], modelUrl: words ? null : 'stagehand://model/rmvpe.onnx', wantTrack: true, gpu: useCard(engine) }, [data.buffer]);
      });
      if (track.by === 'model') keepTrack(song, url, track);
      return track;
    } finally {
      say(null);
    }
  })();
  e.job.catch(() => {});
  return e;
}
/** Tests: forget the songs read while the app has been open. */
export const forgetTracks = () => tracks.clear();

// 4.50: every note the singer sang (the piano's tune), the last 10 songs
const LKEY = 'stagehand.singerLine';
function cachedLine(key) {
  try {
    const e = JSON.parse(localStorage.getItem(LKEY) || '[]').find((x) => x.k === key);
    return e ? e.n.map(([t, d, midi]) => ({ t, d, midi })) : null;
  } catch (_) {
    return null;
  }
}
function keepLine(key, line) {
  try {
    const c = JSON.parse(localStorage.getItem(LKEY) || '[]').filter((x) => x.k !== key);
    localStorage.setItem(LKEY, JSON.stringify([...c.slice(-9), { k: key, n: line.map((n) => [n.t, n.d, n.midi]) }]));
  } catch (_) {}
}

// ------------------------------------------------------------ the lane --
/** The first time your voice is played back, a word about headphones. */
function tuneTip() {
  if (!autotune.wanted || prefs().tuneTipSeen) return;
  setPref('tuneTipSeen', true);
  toast({
    title: 'Your voice is on',
    message: 'You hear your tuned voice with the song. Headphones are best: with speakers, keep the microphone away from them, or it squeals.',
    kind: 'info',
    timeout: 12000,
  });
}
const nameOf = (list, id) => (list.find(([x]) => x === id) || list[0])[1];
/** "Auto-tune", "Auto-tune: Hard tune", "Voice: Giant" or both, for a button or a menu line. */
export function tuneLabel() {
  const a = autotune.style === 'off' ? '' : nameOf(TUNE_STYLES, autotune.style);
  const v = autotune.voice === 'normal' ? '' : nameOf(TUNE_VOICES, autotune.voice);
  if (autotune.picked && autotune.muted) return 'Voice muted';
  return a && v ? `${a} · ${v}` : a ? `Auto-tune: ${a}` : v ? `Voice: ${v}` : autotune.hear ? 'My voice' : 'Auto-tune';
}
/** Your voice in the song: plain, auto-tuned, or changed for fun (the Sing menu and the Karaoke page). */
export function tuneMenu() {
  // the ticks are read again after every press, so the menu stays open while you try things
  const check = (f) => () => (f() ? '✓' : '');
  const HOW = { off: 'No tuning', natural: 'A gentle nudge onto the note', pop: 'Tight, like a pop record', robot: 'Snaps hard from note to note: the T-Pain sound' };
  return [
    { heading: true, label: 'Your voice in the song' },
    { label: 'Hear my voice', title: 'Your voice played with the song, as it is', hint: check(() => autotune.hear), keep: true, onClick: () => (autotune.setHear(!autotune.hear), tuneTip()) },
    '-',
    { heading: true, label: 'Auto-tune: carries you onto the right note' },
    ...TUNE_STYLES.map(([id, name]) => ({ label: name, title: HOW[id] || '', hint: check(() => autotune.style === id), keep: true, onClick: () => (autotune.setStyle(id), autotune.setMuted(false), tuneTip()) })),
    { label: () => `Tune to: ${nameOf(TUNE_NOTES, autotune.notes).toLowerCase()}`, submenu: TUNE_NOTES.map(([id, name]) => ({ label: name, hint: check(() => autotune.notes === id), keep: true, onClick: () => autotune.setNotes(id) })) },
    '-',
    { heading: true, label: 'Just for fun' },
    { label: () => `Voice: ${nameOf(TUNE_VOICES, autotune.voice).toLowerCase()}`, submenu: TUNE_VOICES.map(([id, name, about]) => ({ label: name, title: about || '', hint: check(() => autotune.voice === id), keep: true, onClick: () => (autotune.setVoice(id), autotune.setMuted(false), tuneTip()) })) },
    '-',
    // muted: the choices above are kept for next time, but your voice isn't played
    { label: 'Mute my voice', hint: () => (autotune.picked ? (autotune.muted ? '✓' : '') : 'not playing'), keep: true, onClick: () => autotune.picked && (autotune.setMuted(!autotune.muted), tuneTip()) },
    { label: 'Voice volume', submenu: TUNE_LEVELS.map(([v, name]) => ({ label: name, hint: check(() => Math.abs(autotune.vol - v) < 0.01), keep: true, onClick: () => autotune.setVol(v) })) },
  ];
}

// the sound thread's note readings go to the microphone's tracker, which the score reads
autotune.addEventListener('pitch', (e) => mic.feed(e.detail));
const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
// 4.18.1: say when the microphone is pulled out and when it's back
mic.addEventListener('lost', () => toast({ title: 'Microphone unplugged', message: 'Plug it back in: it comes back by itself.', kind: 'info' }));
mic.addEventListener('back', () => toast({ title: 'Microphone back', message: mic.name ? mic.name.split(' (')[0] : '', kind: 'info' }));

// what the play screen is on (pick.js): singing beside what you play, or only the words
const wantVoice = () => want().v && want().i !== 'voice';
const wantOnly = () => want().i === 'voice';

/** Where each step sits on the one bar along the lane. */
const OVERALL = { split: [0, 0.4], open: [0.4, 0.43], reader: [0.43, 0.5], listen: [0.5, 0.98], write: [0.98, 1] };
const DOING = { split: 'Splitting the song', open: 'Opening the singer', reader: 'Warming up', listen: 'Listening to the singer', write: 'Writing down the tune' };
const NO_SPLIT = {
  engine: 'Timing only: the notes are read from the split song, and the splitter isn’t set up yet',
  stopped: 'Timing only: splitting the song was stopped, so its notes can’t be read',
  failed: 'Timing only: the song couldn’t be split, so its notes can’t be read',
  no: 'Timing only: this song can’t be split, so its notes can’t be read',
};

export function createSing({ root, stage, onKaraoke, onLeave, onVocals, onChange }) {
  const chip = h('button.hw-chip.hw-more.hw-sing-chip', { type: 'button', hidden: true, 'aria-haspopup': 'menu', title: 'Your singing: level, microphone, auto-tune, look' });
  const lane = h('div.hw-sing', { hidden: true, 'aria-hidden': 'true' });
  const cv = h('canvas');
  // the voice dot rides on a little LED meter (green, amber, red as you get louder)
  const meterBar = h('div.sw-meter');
  const meter = h('div.sw-meter-wrap', null, meterBar, h('i'));
  const nowRow = h('div.sw-now');
  const nextRow = h('div.sw-next');
  const wordsBox = h('div.sw-words', null, meter, h('div.sw-lines', null, nowRow, nextRow));
  const badge = h('div.sw-badge');
  // a strip of tape on the case saying what this lane is, as on the rest of the stage
  const tape = h('div.sw-tape', { text: 'Vocals' });
  // the score so far rides on a second strip of tape at the right, clear of the bars
  const scoreText = h('span');
  const phraseFill = h('span', { style: { display: 'block', height: '3px', transformOrigin: 'left center', transition: 'transform 80ms linear' } });
  const score = h('div.sw-score', { hidden: true }, scoreText, phraseFill);
  // auto-tune and the voice changer on their own strip of tape, right on the lane
  const tuneTape = h('button.sw-tape.sw-tune', { type: 'button', title: 'Click for auto-tune, voices and hearing yourself' });
  const paintTune = () => {
    tuneTape.innerHTML = icon('wand');
    tuneTape.append(h('span', { text: tuneLabel() }));
    // 4.18.1: it looked like a label; the arrow says it opens a menu
    tuneTape.insertAdjacentHTML('beforeend', `<i class="sw-tune-arrow">${icon('chevron')}</i>`);
    tuneTape.setAttribute('aria-pressed', String(autotune.wanted));
    tuneTape.setAttribute('aria-haspopup', 'menu');
    // a little wiggle until it has been opened once
    let opened = false;
    try {
      opened = localStorage.getItem('stagehand.tuneOpened') === '1';
    } catch (_) {}
    tuneTape.classList.toggle('sw-tune-new', !opened);
  };
  paintTune();
  autotune.addEventListener('change', paintTune);
  tuneTape.onclick = (e) => {
    e.stopPropagation();
    const r = tuneTape.getBoundingClientRect();
    try {
      localStorage.setItem('stagehand.tuneOpened', '1');
    } catch (_) {}
    tuneTape.classList.remove('sw-tune-new');
    showMenu(r.left, r.bottom + 6, tuneMenu());
  };
  // while the part is being found and the song plays on: a thin bar along the lane's edge
  const prepFill = h('i');
  const prepBar = h('div.sw-prep', { hidden: true }, prepFill);
  lane.append(tape, tuneTape, score, cv, wordsBox, prepBar, badge);
  root.append(lane);
  const card = createSingWait(root, { onGo: () => release(true, true), onStop: () => (S.karaoke ? onLeave && onLeave() : onVocals ? onVocals(false) : turn(false)) });
  const g = cv.getContext('2d');

  const S = {
    song: null,
    base: { syl: [], lines: [] }, // from the chart
    cur: { syl: [], lines: [] }, // what's being sung (may have notes from the recording)
    judge: null,
    mode: 'charted', // charted | stem | rhythm
    reading: false, // the part is being found: split, read, written
    full: null, // the whole part, before the level leaves anything out: { syl, lines }
    prep: null, // how that's going: { step, progress, left }
    hold: false, // the song waits for it
    due: false, // …and would be playing by now
    clicked: false, // you've just picked singing
    ctl: null, // stops the reading
    on: false, // singing is switched on for this song
    karaoke: false, // just the words: no neck, no notes, the guitar isn't scored
    tookOut: false, // karaoke took the singer out of the song (put back when it ends)
    open: false, // the highway is showing
    lastT: 0,
    secs: 0, // song time sung in this run
    at: 0,
    slowest: 1,
    trail: [],
    rng: null,
    lastResult: null,
    token: 0,
    line: -2,
    best: undefined,
  };

  const live = () => S.on && S.open && !!S.judge;

  /** The options button: there while you sing, saying your level. */
  function paintChip() {
    chip.hidden = !S.song || !S.on;
    const html = `<span>${esc(SING_LEVELS[prefs().level].name)}</span>${icon('chevron')}`;
    if (chip.__html !== html) chip.innerHTML = chip.__html = html;
  }

  function vocalsTrack() {
    if (!stage.stems || !stage.stems().includes('vocals')) return null;
    return stage.engine.tracks[stage.trackIndex('vocals')] || null;
  }

  function newJudge() {
    S.praise = null;
    S.rng = null;
    if (S.full) S.cur = { syl: forLevel(S.full.syl, prefs().level), lines: S.full.lines };
    S.judge = new SingJudge(S.cur.syl, S.cur.lines, prefs().level);
    if (!S.help || S.help.song !== S.song.id) {
      // your timing is this microphone's; your key is the one you sang this song in last time
      S.help = Object.assign(new SingHelp({ delay: myLag() }), { song: S.song.id });
      S.help.key = (prefs().keys || {})[S.song.id] || 0;
      S.told = false;
    }
    myKey();
    S.judge.rewind(stage.engine.position);
    S.lastT = stage.engine.position;
    S.secs = 0;
    S.at = Date.now();
    S.slowest = stage.engine.speed || 1;
    S.trail = [];
    S.line = -2;
  }

  // ------------------------------------------- your key and your timing --
  const LAGS = () => prefs().lags || {};
  const myLag = () => LAGS()[mic.deviceId || 'default'] ?? MIC_DELAY;
  /** The notes come to your key, on the levels that do that. */
  function myKey() {
    if (S.judge && S.help) S.judge.key = levelOf().ownKey ? S.help.key : 0;
  }
  /** Keeps what was learned about you: this microphone's delay, and your key in this song. */
  function keepHelp() {
    const H = S.help;
    if (!H || !S.song || H.song !== S.song.id) return;
    if (myLag() !== H.delay) setPref('lags', { ...LAGS(), [mic.deviceId || 'default']: H.delay });
    const keys = { ...(prefs().keys || {}) };
    if ((keys[S.song.id] || 0) === H.key) return;
    delete keys[S.song.id];
    if (H.key) keys[S.song.id] = H.key;
    setPref('keys', Object.fromEntries(Object.entries(keys).slice(-60)));
  }
  /** Listens to where and when you really sing, as you go (singhelp.js). */
  function learn(t, voice, speed) {
    const H = S.help;
    H.push(t, voice && voice.voiced && !voice.carried ? voice.midi : null, speed);
    if (Math.abs(t - (S.lookedAt || 0)) < 1) return;
    S.lookedAt = t;
    S.looks = (S.looks || 0) + 1;
    const found = H.look(S.cur.syl, { timing: S.looks % 3 === 0 && !Number.isFinite(prefs().micDelay) });
    if (found.key === undefined) return;
    myKey();
    paintBadge();
  }
  /** Singing it well, only not in the singer's key, on a level that wants the singer's: said once a song. */
  function offerKey() {
    const j = S.judge;
    if (S.told || !S.help.key || levelOf().ownKey || j.judged < 16 || j.accuracy > 0.45) return;
    S.told = true;
    toast({ title: 'You’ve got your own key', message: `You’re singing it ${keyWords(S.help.key)}, and steadily. Easy brings the notes to you.`, kind: 'info', timeout: 12000, actions: [{ label: 'Bring them to me', onClick: () => setLevel('easy') }] });
  }
  function setLevel(id) {
    if (prefs().level === id) return;
    setPref('level', id);
    paintChip();
    log(false);
    if (S.judge) newJudge();
    guide();
    paintBadge();
  }

  // --------------------------------------------------- the singer beside you --
  /** Karaoke keeps the singer softly under you (their own channel stays as you set it): on Just sing and Easy, or as you picked. */
  const guided = () => prefs().guide ?? !!levelOf().ownKey;
  /** How loud the singer is just now: quieter while you've got it, there for you when a line gets away. */
  function guide() {
    const v = vocalsTrack();
    const on = !!S.shown && guided();
    if (!v) return void (S.tookOut = false);
    if (S.shown && !on && !v.muted) {
      stage.setStem('vocals', { muted: true });
      S.tookOut = true;
    } else if (S.tookOut && (on || !S.shown)) {
      if (v.muted) stage.setStem('vocals', { muted: false });
      S.tookOut = false;
    }
    if (on && !S.guiding && stage.engine.mode !== 'stems' && stage.setMode) stage.setMode('stems'); // (the split song, not the original)
    // sung in another key, the singer steps further back: two keys at once pull at you
    if (stage.engine.setAside && (on || S.guiding)) stage.engine.setAside(stage.trackIndex('vocals'), on ? Math.round(Math.min(S.judge && S.judge.key ? 0.3 : 1, S.lean ?? 0.4) * 20) / 20 : 1);
    S.guiding = on;
  }
  function leanOn(hit) {
    S.lean = Math.max(0.2, Math.min(0.6, (S.lean ?? 0.4) + (hit ? -0.04 : 0.08)));
    if (S.guiding) guide();
  }

  // --------------------------------------------------- finding the part --
  /** How the finding is going, on the card (the song waits) or along the lane (it plays on). */
  function tell(step, progress = null) {
    const p = S.prep && S.prep.step === step ? S.prep : (S.prep = { step, since: performance.now() });
    p.progress = progress;
    const took = (performance.now() - p.since) / 1000;
    const secs = step === 'listen' && progress > 0.12 && took > 2 ? (took / progress) * (1 - progress) : 0;
    p.left = secs > 4 ? `about ${secs > 55 ? `${Math.ceil(secs / 60)} min` : `${Math.ceil(secs / 5) * 5} s`} left` : '';
    paintPrep();
  }
  function paintPrep() {
    const p = S.prep;
    const splitter = stage.loadInfo ? stage.loadInfo() : {};
    // the splitter's own card is up for a song that's only just opening: one card at a time
    const carded = !!(p && p.step === 'split' && splitter.waiting);
    const want = !!(p && S.hold && live() && !carded && performance.now() - S.asked > 220);
    if (want && !card.shown) {
      card.begin({ title: S.song.title || '', artist: S.song.artist || '', seconds: stage.engine.duration || S.song.duration || 0, lines: S.base.lines, big: S.karaoke });
      for (const x of S.heardBits) card.piece(x);
      if (stage.engine.playing) {
        // picked in the middle of a song: it stops for this, and goes on from the same place
        stage.engine.pause();
        S.due = true;
      }
    } else if (!want && card.shown && !(p && p.done)) card.hide();
    if (want) card.tell({ step: p.step, progress: p.progress, left: p.left });
    const strip = !!(p && !p.done && !S.hold && live());
    prepBar.hidden = !strip;
    if (strip) {
      const at = OVERALL[p.step];
      prepBar.classList.toggle('busy', p.progress === null);
      prepFill.style.transform = `scaleX(${at[0] + (at[1] - at[0]) * (p.progress || 0)})`;
    }
    paintBadge();
  }
  /** Is the song about to start by itself, and does it wait for its part? (release() starts it.) */
  function holds() {
    if (!S.on || !S.open || !S.hold || !S.reading) return false;
    return (S.due = true);
  }
  /** The song needn't wait any more. on: the part goes on being found while it plays. */
  function release(play = true, on = false) {
    const due = S.due;
    S.hold = S.due = false;
    if (!on && !(S.prep && S.prep.done)) card.hide();
    if (play && (due || on) && S.open && !stage.engine.playing) stage.toggle();
    if (on) paintPrep();
  }
  /** Stops looking: another song, or no more singing. */
  function dropPrep() {
    if (S.ctl) S.ctl.abort();
    S.ctl = null;
    S.reading = false;
    S.prep = null;
    S.heardBits = [];
    prepBar.hidden = true;
    card.hide();
  }

  /**
   * Works out what to sing. The part comes from the singer's own recording, once per song, and is saved: split the
   * song, listen to the singer, write down the notes (singpart.js), then check the chart's against them (checkNotes).
   * It's shown from the first moment, step by step. A song that isn't playing yet waits for it; one that is plays on, with the chart's notes
   * (or timing only) until the real ones are in. "Notes to sing" in the menu overrides it per song.
   */
  async function prepare(refresh = false) {
    const token = ++S.token;
    const song = S.song;
    const continuing = refresh && !!S.judge;
    const pick = notesPick(song);
    const again = S.clicked;
    S.clicked = false;
    if (S.ctl) S.ctl.abort();
    S.ctl = new AbortController();
    if (!continuing) {
      S.cur = S.base;
      S.check = S.full = null;
      S.heardBits = [];
      const share = pitchedShare(S.base.syl);
      S.flat = flatChart(S.base.syl);
      const chartOk = share > 0 && (pick === 'chart' || (pick === 'auto' && !S.flat));
      S.mode = chartOk ? 'charted' : 'rhythm';
      if (!chartOk && share > 0) S.cur = { syl: S.base.syl.map(x => ({ ...x, p: null })), lines: S.base.lines };
      newJudge();
      autotune.setSong(S.mode === 'charted' ? S.cur.syl : null);
      offerSinger(song);
      S.asked = performance.now();
      // (singing beside the guitar never stops a song that's already going)
      S.hold = pick !== 'chart' && (!stage.engine.playing || (S.karaoke && again));
    }
    const gone = () => token !== S.token || !S.on;
    if (pick === 'chart') {
      dropPrep();
      release();
      return paintBadge();
    }
    S.reading = true;
    S.failed = '';
    tell('open');
    setTimeout(() => token === S.token && S.prep && paintPrep(), 230); // (a saved part is open before the card would show)
    try {
      const [st, had, model] = await Promise.all([
        api.stems.status(song.id).catch(() => null),
        savedSing(song, S.base.syl),
        api.singer ? api.singer.status().then((x) => !!(x && x.installed), () => false) : false,
      ]);
      if (gone()) return;
      S.model = model;
      const f = st && st.state === 'ready' && Array.isArray(st.stems) ? st.stems.find((x) => x.name === 'vocals') : null;
      let read = had && (!f || had.url === f.url) && !(had.by === 'own' && model && f) ? had.read : null;
      if (!read) {
        if (!f) {
          if (st && st.state === 'ready') throw new Error('This song’s stems have no singer in them');
          return await split(token, again);
        }
        const track = await singerTrack(song, stage.engine, {
          song: false,
          sing: true,
          words: S.base.syl,
          signal: S.ctl.signal,
          onStep: (x) => !gone() && tell(x.step, x.progress),
          onPiece: (x) => {
            if (gone()) return;
            S.heardBits.push(x);
            if (card.shown) card.piece(x);
          },
        });
        if (gone()) return;
        if (!track) throw new Error('The singer couldn’t be read');
        tell('write');
        await new Promise((go) => setTimeout(go, 30)); // (the last step shows before the work starts)
        read = readPart(track, S.base.syl, S.base.lines);
        keepSing(song, S.base.syl, read, f.url, track.by === 'own' ? 'own' : 'model');
        if (gone()) return;
        if (!model) tellReader(song);
      }
      take(song, read, pick);
    } catch (e) {
      if (gone()) return;
      console.warn('Singing part', e);
      S.failed = 'The singer’s notes couldn’t be read, so this one is timing only.';
      if (S.mode === 'charted') S.failed = 'The singer’s notes couldn’t be read: these are the chart’s.';
    }
    done();
  }
  /** The part is in: the notes go up, and a song that waited starts. */
  function done() {
    S.reading = false;
    guide(); // (the song may only just have been split)
    const seen = card.shown;
    S.prep = seen ? { step: 'write', progress: 1, done: true } : null;
    if (seen && !S.failed) {
      card.notes(S.cur.syl.filter((x) => x.p !== null).map((x) => ({ t: x.t, d: x.d, p: x.p })));
      card.done();
      const token = S.token;
      setTimeout(() => token === S.token && ((S.prep = null), release()), 550);
    } else {
      S.prep = null;
      release();
    }
    prepBar.hidden = true;
    paintBadge();
  }
  function take(song, read, pick) {
    const { syl, check, lines } = checkNotes(S.base.syl, read, S.base.lines, pick === 'recording' ? 'recording' : 'auto');
    if (!(check.heard || check.talk) || !S.judge) return;
    S.full = { syl, lines };
    S.check = check;
    S.mode = 'stem';
    if (!S.judge.judged && S.secs < 1) newJudge();
    else {
      // Never reset the performance when background analysis completes.
      S.cur = { syl: S.judge.updateTargets(forLevel(syl, prefs().level)), lines };
      S.judge.lines = lines;
      S.rng = null;
    }
    keepCheck(song.id, check);
    // how hard it is to sing, from the notes the singer really sang (the Karaoke page's mark)
    if (api.tab && api.tab.vocalDiff)
      api.tab
        .vocalDiff(syl.map((x) => ({ t: x.t, d: x.d, p: x.p === null ? 0 : x.p })))
        .then((d) => d && d.level && keepCheck(song.id, { ...check, diff: { level: d.level, score: d.score, rate: d.rate, range: d.range, guess: d.guess, why: d.why } }))
        .catch(() => {});
    autotune.setSong(tuneNotes(S.cur.syl));
  }
  /** Stagehand's own reader did it: the add-on hears a singer far better. Said once. */
  function tellReader(song) {
    if (prefs().readerTold || !api.singer) return;
    setPref('readerTold', true);
    toast({ title: 'Truer notes to sing', message: 'The singer reader (345 MB) hears a voice far better than Stagehand does on its own.', kind: 'info', timeout: 14000, actions: [{ label: 'Get it', onClick: () => getReader(song) }] });
  }
  async function getReader(song = S.song) {
    const { needExtra } = await import('./extras.js');
    if ((await needExtra('singer', 'to read the singer’s notes for you to sing')) && S.song === song && S.on) prepare(true);
  }

  /** Karaoke shows or steps aside: the lane goes big, the singer leaves the song (and comes back after). */
  function stageKaraoke(on) {
    on = !!on && S.on && S.open;
    if (on) lane.dataset.k = '1';
    else delete lane.dataset.k;
    tape.textContent = on ? 'Karaoke' : 'Vocals';
    S.rng = null;
    S.trail = [];
    const other = S.shown !== on;
    S.shown = on;
    guide();
    if (other && onKaraoke) onKaraoke(on);
    paintBadge();
  }

  function paintBadge() {
    const kNote = S.karaoke && S.on && !vocalsTrack() ? 'The singer stays in: split this song to sing it on your own' : '';
    const rhythm = S.flat || notesPick(S.song) === 'recording' ? 'Timing only: this chart’s notes are guesses. Split the song to sing the singer’s real notes' : 'Timing only: this song has no notes to sing';
    const p = S.prep;
    // 4.23: what the notes are, in plain words. The old "checked: 71%" was how many of the chart's
    // notes were confirmed on the singer's recording, not your score; it now says what it is.
    const cw = S.mode === 'stem' ? checkWords(S.check) : null;
    const cov = pitchCoverage(S.cur.syl);
    let txt = '';
    if (S.micDead) txt = 'No sound from the microphone. Check it’s plugged in, or pick another in this menu.';
    else if (p && !p.done) txt = `${DOING[p.step]}${p.progress ? ` ${Math.floor(p.progress * 100)}%` : '…'}${p.left ? ` · ${p.left}` : ''}${S.mode === 'rhythm' ? ' · timing only until then' : ''}`;
    else if (S.failed) txt = S.failed;
    else if (S.mode === 'rhythm') txt = rhythm;
    else if (S.judge && S.judge.key) txt = `In your key: ${keyWords(S.judge.key)} than the singer`;
    else if (cov !== null && cov < 0.999) txt = `Vocal notes ready · ${Math.round(cov * 100)}% with a note to sing · some phrases are timing only`;
    else if (cov !== null) txt = 'Vocal notes ready';
    if (!txt) txt = kNote;
    badge.textContent = txt;
    badge.title = [cw ? `${cw.pct}% of the notes were confirmed on the singer’s recording. ${cw.long}` : '', S.mode === 'charted' ? 'Notes from the song’s chart.' : S.mode === 'stem' ? 'Notes read off the singer’s recording, checked against the chart.' : ''].filter(Boolean).join(' ');
    // a cleaner singer being made in the background for this song: how far along it is
    const up = S.song && !S.reading ? singerJob(S.song.id) : null;
    if (up) badge.textContent = `${badge.textContent ? badge.textContent + ' · ' : ''}Making the singer cleaner${up.state === 'running' && up.progress ? ` ${Math.round(up.progress * 100)}%` : '…'}`;
    badge.classList.toggle('sw-checked', !!cw && !S.micDead);
    badge.classList.toggle('sw-warn', !!S.micDead);
    badge.hidden = !badge.textContent || card.shown;
  }

  /**
   * 4.18.2: singing needs the song split: only the singer on their own gives the real notes (charts
   * often carry made-up ones), and karaoke takes the singer out. Starting to sing starts the split;
   * until it's done the words are scored on timing only.
   */
  function splitPhase() {
    const q = S.song && store.stems ? store.stems.get(S.song.id) : null;
    if (!S.song) return 'none';
    if (S.song.hasStems || (q && q.state === 'ready')) return 'ready';
    if (q && (q.state === 'queued' || q.state === 'running')) return 'working';
    return 'none';
  }
  async function split(token, again) {
    S.split = 'working';
    tell('split');
    const need = stage.needStems ? await stage.needStems({ must: true, again }) : 'no';
    if (token !== S.token || !S.on) return;
    if (need === 'ready') return void prepare(true);
    if (need === 'coming') return void splitting();
    S.split = 'none';
    S.failed = NO_SPLIT[need] || NO_SPLIT.no;
    done();
  }
  /** How the split is going. */
  function splitting() {
    const q = S.song && store.stems ? store.stems.get(S.song.id) : null;
    if (S.split === 'working' && S.reading) tell('split', q && q.state === 'running' && q.progress > 0 ? Math.min(1, q.progress) : null);
  }
  onStore('singer-upgrade', (u) => S.song && u && u.songId === S.song.id && S.on && paintBadge());
  onStore('stems', () => {
    if (!live() || !S.song || S.split !== 'working') return;
    const now = splitPhase();
    if (now === 'working') return splitting();
    S.split = now;
    if (now === 'ready') return void prepare(true);
    // (it failed or was stopped)
    S.failed = NO_SPLIT.failed;
    done();
  });

  async function begin() {
    if (!S.on || !S.open || !S.song) return;
    lane.hidden = false;
    lane.dataset.look = singLook();
    const activeSong = S.song;
    prepare();
    stageKaraoke(S.karaoke);
    const ok = await mic.start('sing');
    if (activeSong !== S.song || !S.on || !S.open) return;
    if (ok && !window.__NOFAST) autotune.listen('sing', true);
    if (!ok) {
      S.karaoke = false;
      turn(false);
      toast({ title: 'No microphone', message: mic.error || 'Plug in a microphone to sing along.', kind: 'err' });
      return;
    }
    const p = prefs();
    if (!p.tipSeen) {
      setPref('tipSeen', true);
      const v = vocalsTrack();
      toast({
        title: 'Singing is on',
        message: 'Headphones work best: the microphone also hears the speakers.',
        kind: 'info',
        timeout: 9000,
        actions: v && !v.muted && !S.karaoke ? [{ label: 'Take the singer out', onClick: () => stage.setStem('vocals', { muted: true }) }] : [],
      });
    }
  }

  function end(play = true) {
    log(false);
    keepHelp();
    S.token++;
    dropPrep();
    release(play);
    S.split = null;
    autotune.listen('sing', false);
    mic.stop('sing');
    autotune.setSong(null);
    S.judge = null;
    lane.hidden = true;
    stageKaraoke(false);
  }

  /** Singing beside what you play, on or off. (Your choice is kept in pick.js.) */
  function turn(on) {
    if (!S.song) return;
    const sings = !!on && S.base.syl.length > 0;
    if (sings === S.on && !S.karaoke) return;
    S.clicked = sings;
    apply(sings || S.karaoke);
    api.app.activity && sings && api.app.activity(`Singing ${S.song.title}`).catch(() => {});
  }

  /** Singing starts or stops (either kind). */
  function apply(on) {
    const was = S.on;
    S.on = on;
    paintChip();
    if (onChange) onChange();
    if (on && !was) begin();
    else if (on) stageKaraoke(S.karaoke);
    else if (was) end();
  }

  /**
   * Karaoke for this visit to the song (asked for from the Karaoke page; not
   * remembered, so the highway's own Sing button is always the kind beside
   * the guitar part). Says whether the song has words to sing.
   */
  function setKaraoke(on) {
    on = !!on && !!S.song && S.base.syl.length > 0;
    if (S.karaoke === on) return on;
    S.karaoke = on;
    S.clicked = on;
    apply(on || !!(S.song && wantVoice()));
    api.app.activity && on && api.app.activity(`Karaoke: ${S.song.title}`).catch(() => {});
    return on;
  }

  /** The words of the line you sang best, for the score card. */
  function bestLine(j) {
    let best = null;
    let top = 0.5;
    j.lines.forEach((l, n) => {
      if (j.lineResult[n] === null || j.syl.slice(l.from, l.to).filter((x) => !x.joined).length < 4) return;
      let on = 0;
      let all = 0;
      for (let i = l.from; i < l.to; i++) (on += Math.min(j.syl[i].d, j.good[i])), (all += j.syl[i].d);
      if (all > 0 && on / all > top) (top = on / all), (best = l);
    });
    return best ? j.syl.slice(best.from, best.to).map((x) => x.text + (x.joined ? '' : ' ')).join('').trim() : '';
  }

  /** Writes the run so far to your stats (as the part "vocals") and starts a fresh one. */
  function log(full) {
    const j = S.judge;
    if (!j || !S.song) return null;
    j.tick(full ? Infinity : S.lastT); // settle what's over (all of it when the song ended)
    const sum = j.summary();
    if (sum.notes >= 5 && S.secs >= 5) {
      const vocal = { scoring: SING_SCORING, mode: S.karaoke ? 'karaoke' : 'singplay', level: sum.level, source: S.mode, pitch: sum.pitch, takingPart: sum.takingPart, phrases: sum.phrases, coverage: sum.coverage };
      S.lastResult = { ...sum, key: j.key, bestLine: bestLine(j), mode: S.mode, karaoke: S.karaoke, prev: S.bests ? S.bests[`vocals_${sum.level}`] : undefined, songId: S.song.id, full: !!full };
      api.stats
        .log({ songId: S.song.id, part: 'vocals', seconds: S.secs, accuracy: sum.acc, notes: sum.notes, hit: sum.hit, speed: S.slowest, at: S.at, bestStreak: sum.bestStreak, vocal, ...(full ? { full: true } : {}) })
        .catch(() => {});
      if (S.slowest >= 0.999 && sum.notes >= 20) {
        S.bests = S.bests || {};
        const k = `vocals_${sum.level}`;
        S.bests[k] = Math.max(S.bests[k] || 0, sum.acc);
      }
    }
    S.secs = 0;
    S.at = Date.now();
    return sum;
  }

  async function options(el) {
    const r = el.getBoundingClientRect();
    const check = (f) => () => (f() ? '✓' : '');
    // the menu opens at once; the microphones are read when their side menu opens
    let list = [];
    mic.devices().then((l) => (list = l)).catch(() => {});
    const v = vocalsTrack();
    showMenu(r.left, r.bottom + 6, [
      { heading: true, label: 'Difficulty' },
      ...Object.entries(SING_LEVELS).map(([id, l]) => ({
        label: l.name,
        title: l.tell,
        sub: l.tell,
        hint: check(() => prefs().level === id),
        keep: true,
        onClick: () => {
          setLevel(id);
        },
      })),
      '-',
      v && S.karaoke ? { label: 'The singer sings along quietly', sub: 'Softly under you, a little louder when a line gets away', hint: check(() => guided() && !v.muted), keep: true, onClick: () => (setPref('guide', !(guided() && !v.muted)), v.muted && guided() && (S.tookOut = true), guide()) } : null,
      v && !S.karaoke ? { label: 'Take the singer out of the song', hint: check(() => v.muted), keep: true, onClick: () => stage.setStem('vocals', { muted: !v.muted }) } : null,
      api.singer && S.model === false ? { label: 'Get truer notes', sub: 'The singer reader (345 MB) hears the singer better', onClick: () => getReader() } : null,
      {
        label: 'Mic delay',
        sub: Number.isFinite(prefs().micDelay) ? 'Set by you' : `Found as you sing: ${Math.round((S.help ? S.help.delay : myLag()) * 1000)} ms`,
        submenu: [null, 0, 30, 60, 90, 120, 160, 200, 250, 300].map(ms => ({
          label: ms === null ? 'Automatic: found as you sing' : ms + ' ms', hint: check(() => (prefs().micDelay ?? null) === ms),
          keep: true, onClick: () => setPref('micDelay', ms === null ? undefined : ms),
        })),
      },
      {
        label: 'Microphone',
        submenu: () =>
          list.length
            ? list.map((d) => ({ label: d.label, hint: check(() => d.id === mic.deviceId), keep: true, onClick: () => mic.setDevice(d.id, d.label) }))
            : [{ label: 'No microphone found', disabled: true }],
      },
      { label: () => tuneLabel(), submenu: () => tuneMenu() },
      {
        label: 'Notes to sing',
        submenu: () =>
          [
            ['auto', 'Pick for me: the chart, checked against the singer'],
            ['chart', S.flat ? 'The chart’s notes only (they look made up)' : 'The chart’s notes only'],
            ['recording', 'The singer’s notes only, from the recording'],
          ].map(([id, name]) => ({
            label: name,
            hint: check(() => notesPick(S.song) === id),
            keep: true,
            onClick: () => {
              if (notesPick(S.song) === id) return;
              setNotesPick(S.song, id);
              if (S.on && S.song) prepare();
            },
          })),
      },
      {
        label: 'How far ahead',
        submenu: () => AHEADS.map(([v, name]) => ({ label: name, hint: check(() => aheadSecs() === v), keep: true, onClick: () => setPref('ahead', v) })),
      },
      S.karaoke
        ? null
        : { label: 'Lane size', submenu: () => [['compact', 'Compact'], ['tall', 'Taller']].map(([v, name]) => ({ label: name, hint: check(() => (prefs().laneSize || 'compact') === v), keep: true, onClick: () => setPref('laneSize', v) })) },
      { label: 'Look', submenu: SING_LOOKS.map(([id, name]) => ({ label: name, hint: check(() => singLook() === id), keep: true, onClick: () => setSingLook(id) })) },
      '-',
      S.karaoke ? { label: 'Leave karaoke', icon: 'x', onClick: () => onLeave && onLeave() } : { label: 'Stop singing', icon: 'x', onClick: () => (onVocals ? onVocals(false) : turn(false)) },
    ]);
  }
  chip.onclick = () => options(chip);
  window.addEventListener('sing-look', () => {
    lane.dataset.look = singLook();
    S.line = -2;
  });

  // ------------------------------------------------------------ drawing --
  /**
   * Sizes of the Bars look: the small lane above the highway (Sing & play), or the big stage of karaoke.
   * 4.23: karaoke's lane is sized from the window (about 45% of its height, between 300 and 720 px),
   * the pitch area takes most of it, and the words sit underneath in two rows: the line being sung,
   * then the next one. Sing & play can be made taller in its menu.
   */
  function lay() {
    if (lane.dataset.k) {
      const vh = (document.documentElement.dataset.safe && document.body.clientHeight) || window.innerHeight || 800;
      const H = Math.round(Math.max(300, Math.min(720, vh * 0.45)));
      const font = Math.round(Math.max(26, Math.min(52, H * 0.085)));
      const nextFont = Math.round(font * 0.66);
      const words = Math.round(font * 1.25 + nextFont * 1.35 + 18);
      return { H, top: 34, bot: H - words - 14, bh: Math.max(16, Math.round(H / 26)), font, wordY: H - words + font + 2, nextY: H - 14, nextFont, dot: Math.max(9, Math.round(H / 34)), big: true, nowAt: 0.18 };
    }
    const tall = prefs().laneSize === 'tall';
    return tall
      ? { H: 220, top: 30, bot: 168, bh: 14, font: 22, wordY: 202, dot: 8, nextY: 18, nextFont: 15, big: false, nowAt: 0.16 }
      : { H: 150, top: 28, bot: 104, bh: 11, font: 19, wordY: 134, dot: 6, nextY: 18, nextFont: 14, big: false, nowAt: 0.16 };
  }
  const aheadSecs = () => (AHEADS.some(([v]) => v === prefs().ahead) ? prefs().ahead : 3);
  const levelOf = () => SING_LEVELS[prefs().level];

  function size() {
    const w = lane.clientWidth;
    const Z = lay();
    const hgt = Z.H;
    if (cv.style.height !== `${hgt}px`) {
      cv.style.height = `${hgt}px`;
      if (lane.parentElement) lane.parentElement.style.setProperty('--sing-h', `${hgt}px`); // (the Ghost Piano leaves this much room)
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hgt * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(hgt * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { W: w, Hh: hgt, Z };
  }

  // The dot, words meter and scorer use the same target in overlapping windows.
  function currentTarget(voice) {
    return S.cur.syl[S.judge.targetIndex(S.voiceTime, voice)] || null;
  }

  /**
   * Where your voice is drawn. 4.23: your real pitch, moved to the octave nearest the note (so a low
   * voice isn't drawn off the bottom), never pulled onto the bar: what you see is what was heard.
   */
  function shownVoice(t, voice, target) {
    if (!voice || !voice.voiced) return null;
    const want = target && target.p !== null ? S.judge.target(target, S.voiceTime) : null;
    const near = want !== null ? want : S.view ? S.view.c : 60;
    const p = voice.midi === null || voice.midi === undefined ? null : nearOctave(voice.midi - (S.keyAt || 0), near);
    let ok = false;
    if (target && S.judge) {
      const i = S.cur.syl.indexOf(target);
      ok = i >= 0 && S.judge.on(i, voice);
    }
    return { p: p === null ? near : p, ok, pitched: p !== null, want };
  }

  /**
   * 4.23: the pitch view. The height of one semitone never changes during a song (the span is set once
   * from the tune, 12 to 19 semitones), so equal steps always look equal. When the tune goes beyond the
   * span, the view glides there ahead of time (it looks a few seconds forward) and only moves when a
   * note would be near the edge, so it never jumps in the middle of a note.
   */
  function viewRange(t, ahead, syl) {
    if (!S.rng || S.rng.of !== syl) {
      const ps = [];
      for (const x of syl) {
        if (x.p === null) continue;
        ps.push(x.p);
        if (x.c && SING_LEVELS[S.judge.level].lines) for (const [, v] of x.c) ps.push(v);
      }
      ps.sort((x, y) => x - y);
      const sLo = ps.length ? ps[Math.floor((ps.length - 1) * 0.03)] : 55;
      const sHi = ps.length ? ps[Math.ceil((ps.length - 1) * 0.97)] : 65;
      const span = Math.max(12, Math.min(19, sHi - sLo + 4));
      S.rng = { of: syl, span, whole: sHi - sLo + 4 <= span, mid: (sLo + sHi) / 2 };
      S.view = null;
      // a syllable with no note (any voice counts) sits beside its neighbours, not in the middle
      let last = null;
      for (const x of syl) x.p !== null ? (last = x.p) : (x.near = last);
      last = null;
      for (let i = syl.length - 1; i >= 0; i--) {
        const x = syl[i];
        if (x.p !== null) last = x.p;
        else if (x.near === null || x.near === undefined) x.near = last;
      }
    }
    const R = S.rng;
    const half = R.span / 2;
    if (R.whole) return (S.view = { c: R.mid, lo: R.mid - half, hi: R.mid + half, span: R.span });
    // the notes coming up (a little behind too, so a held note stays in view)
    let lo = Infinity;
    let hi = -Infinity;
    for (const x of syl) {
      if (x.t + x.d < t - 0.4) continue;
      if (x.t > t + ahead + 1.5) break;
      if (x.p === null) continue;
      lo = Math.min(lo, x.p);
      hi = Math.max(hi, x.p);
    }
    const v = S.view || { c: Number.isFinite(lo) ? (lo + hi) / 2 : R.mid, span: R.span };
    let want = v.c;
    if (Number.isFinite(lo)) {
      const edge = 1.5; // semitones of room kept at each edge
      if (hi - lo > R.span - 2 * edge) want = (lo + hi) / 2;
      else if (hi > v.c + half - edge) want = hi - half + edge;
      else if (lo < v.c - half + edge) want = lo + half - edge;
    }
    const dt = S.viewT === undefined ? 0 : Math.max(0, Math.min(0.1, Math.abs(t - S.viewT)));
    S.viewT = t;
    const c = S.view ? v.c + (want - v.c) * (1 - Math.exp(-dt / 0.45)) : want;
    return (S.view = { c, lo: c - half, hi: c + half, span: R.span });
  }

  /**
   * The words under the lane. 4.23: the line being sung stays still (it doesn't scroll), each syllable
   * lights as it's sung, and the next line waits underneath (karaoke) or above the lane (Sing & play).
   * A line too long for the lane is broken between words into parts that fit, never shrunk to
   * nothing; each part shows in turn.
   */
  function phraseRows(li, font, avail) {
    const key = `${li}|${font}|${Math.round(avail)}`;
    if (S.rows && S.rows.key === key && S.rows.of === S.cur) return S.rows.parts;
    const syl = S.cur.syl;
    const line = S.cur.lines[li];
    g.font = `800 ${font}px ${FONT}`;
    const parts = [];
    let cur = [];
    let w = 0;
    let word = [];
    let ww = 0;
    const flushWord = () => {
      if (!word.length) return;
      if (cur.length && w + ww > avail) {
        parts.push(cur);
        cur = [];
        w = 0;
      }
      cur.push(...word);
      w += ww;
      word = [];
      ww = 0;
    };
    for (let k = line.from; k < line.to; k++) {
      const s = syl[k];
      const text = s.joined ? `${s.text}-` : s.text;
      const sw = g.measureText(text).width;
      const gap = s.joined || k === line.to - 1 ? 0 : g.measureText(' ').width;
      word.push({ k, text, w: sw, gap });
      ww += sw + gap;
      if (!s.joined) flushWord();
    }
    flushWord();
    if (cur.length) parts.push(cur);
    S.rows = { key, of: S.cur, parts };
    return parts;
  }

  function drawPhrase(t, Z, W, nowX) {
    const j = S.judge;
    const syl = S.cur.syl;
    const L = S.cur.lines;
    const li = lineAt(t);
    const pad = Z.big ? Math.round(W * 0.06) : nowX;
    const avail = W - pad - (Z.big ? pad : 24);
    let nextText = '';
    let nextSoon = Infinity;
    if (li >= 0) {
      const parts = phraseRows(li, Z.font, avail);
      // the part holding the syllable to sing now (or the next one still to come)
      let pi = 0;
      for (let p = 0; p < parts.length; p++) {
        const last = parts[p][parts[p].length - 1];
        if (t <= syl[last.k].t + syl[last.k].d + 0.15) {
          pi = p;
          break;
        }
        pi = p;
      }
      const row = parts[pi];
      const rowW = row.reduce((a, x) => a + x.w + x.gap, 0);
      let x = Z.big ? Math.round((W - rowW) / 2) : pad;
      g.font = `800 ${Z.font}px ${FONT}`;
      g.textBaseline = 'alphabetic';
      for (const it of row) {
        const s = syl[it.k];
        const res = j ? (j.got(it.k) ? 'hit' : j.result[it.k]) : null;
        const gold = j && j.lineResult[s.line] === 1;
        g.fillStyle = '#000';
        g.fillText(it.text, x + 2, Z.wordY + 2);
        const base = res === 'hit' ? (gold ? GOLD : CYAN_SOFT) : res === 'miss' && !levelOf().ownKey ? 'rgba(169, 158, 140, 0.6)' : res && s.t + s.d < t ? INK_3 : INK; // (white until it's settled: your voice arrives a moment after the word)
        g.fillStyle = base;
        g.fillText(it.text, x, Z.wordY);
        // the word being sung fills from the left as it goes, in the warm stage light
        if (res !== 'miss' && t >= s.t && t < s.t + s.d) {
          const f = Math.max(0, Math.min(1, (t - s.t) / Math.max(0.05, s.d)));
          g.save();
          g.beginPath();
          g.rect(x - 2, Z.wordY - Z.font * 1.2, it.w * f + 2, Z.font * 1.6);
          g.clip();
          g.shadowColor = TUNGSTEN;
          g.shadowBlur = 14;
          g.fillStyle = res === 'hit' ? base : '#ffffff';
          g.fillText(it.text, x, Z.wordY);
          g.restore();
        }
        x += it.w + it.gap;
      }
      // what comes after this part: the rest of the line, or the next line
      if (pi + 1 < parts.length) {
        nextText = parts[pi + 1].map((x) => x.text + (x.gap ? ' ' : '')).join('');
        nextSoon = syl[parts[pi + 1][0].k].t - t;
      } else if (L[li + 1]) {
        const nl = L[li + 1];
        nextText = syl.slice(nl.from, nl.to).map((x, k) => x.text + (x.joined || k === nl.to - nl.from - 1 ? '' : ' ')).join('');
        nextSoon = nl.t0 - t;
      }
    } else {
      // between lines: the next one waits where the words will be
      let ni = 0;
      while (ni < L.length && L[ni].t0 <= t) ni++;
      const nl = L[ni];
      if (nl && nl.t0 - t < 12) {
        nextText = syl.slice(nl.from, nl.to).map((x, k) => x.text + (x.joined || k === nl.to - nl.from - 1 ? '' : ' ')).join('');
        nextSoon = nl.t0 - t;
      }
    }
    if (!nextText) return;
    g.font = `700 ${Z.nextFont}px ${FONT}`;
    g.textBaseline = 'middle';
    const label = nextSoon < 2.5 ? 'NEXT' : 'COMING UP';
    const lw = g.measureText(label).width + 10;
    const tw = Math.min(avail - lw, g.measureText(nextText).width);
    let lx = Z.big ? Math.round((W - lw - tw) / 2) : nowX;
    g.globalAlpha = 0.95;
    g.fillStyle = TUNGSTEN;
    g.fillText(label, lx, Z.nextY);
    lx += lw;
    g.fillStyle = '#000';
    g.fillText(nextText, lx + 1, Z.nextY + 1, avail - lw);
    g.fillStyle = nextSoon < 2.5 ? INK : INK_3;
    g.fillText(nextText, lx, Z.nextY, avail - lw);
    g.globalAlpha = 1;
  }

  function drawBars(t, voice) {
    const { W, Hh, Z } = size();
    if (!W) return;
    const j = S.judge;
    const syl = S.cur.syl;
    const LV = levelOf();
    const AHEAD = aheadSecs();
    g.clearRect(0, 0, W, Hh); // the road case behind is the lane's own (CSS)
    if ('fontStretch' in g) g.fontStretch = 'condensed';

    const nowX = Math.round(W * Z.nowAt); // you sing at the line near the lane's left end
    const pps = (W - nowX - 8) / AHEAD;
    const X = (time) => nowX + (time - t) * pps;
    const top = Z.top;
    const bot = Z.bot;
    // first syllable still on screen (a short dimmed history to the left of the line)
    let a = 0;
    let b = syl.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (syl[m].t + syl[m].d < t - nowX / pps - 0.2) a = m + 1;
      else b = m;
    }
    const V = viewRange(t, AHEAD, syl);
    const semi = (bot - top) / V.span; // pixels per semitone: the same all song
    const Y = (p) => bot - (p - V.lo) * semi;
    const clampY = (y) => Math.max(top - 4, Math.min(bot + 4, y));
    const midY = (top + bot) / 2;
    const fade = (x) => (x < nowX ? Math.max(0, Math.min(1, x / (nowX * 0.35))) * 0.55 : 1);
    const target = currentTarget(voice);

    // the ladder: a faint line for every semitone, a stronger one at every C, named at the left
    g.font = `700 ${Z.big ? 11 : 9}px ${FONT}`;
    g.textBaseline = 'middle';
    const showNames = Z.big || semi >= 9;
    for (let p = Math.ceil(V.lo); p <= Math.floor(V.hi); p++) {
      const y = Math.round(Y(p));
      if (y < top - 2 || y > bot + 2) continue;
      const own = p + j.key; // (in your own key the ladder says the notes you're really singing)
      const pc = ((own % 12) + 12) % 12;
      const oct = pc === 0;
      g.fillStyle = oct ? 'rgba(241, 206, 104, 0.2)' : 'rgba(245, 237, 218, 0.05)';
      g.fillRect(Z.big ? 34 : nowX, y, W - (Z.big ? 34 : nowX) - 8, oct ? 1.5 : 1);
      if (showNames && (oct || (semi >= 12 && pc !== 1 && pc !== 3 && pc !== 6 && pc !== 8 && pc !== 10))) {
        g.fillStyle = oct ? 'rgba(241, 206, 104, 0.75)' : 'rgba(245, 237, 218, 0.4)';
        g.fillText(oct ? `C${Math.floor(own / 12) - 1}` : NOTE_NAMES[pc], 8, y);
      }
    }

    // 4.23: the band you may sing in (the level's room either side of the note), around the note
    // to sing now and the next few: wide on Easy, narrow on Hard
    S.roomAt = (S.roomAt || j.room) + (j.room - (S.roomAt || j.room)) * 0.08; // (it opens and closes softly)
    const band = (S.roomAt / 100) * semi;
    const bandFor = (s, x0, x1, alpha) => {
      if (s.p === null) return;
      const y = clampY(Y(s.p));
      g.globalAlpha = alpha;
      g.fillStyle = 'rgba(51, 200, 224, 0.11)';
      g.fillRect(x0, y - band, x1 - x0, band * 2);
      g.fillStyle = 'rgba(51, 200, 224, 0.28)';
      g.fillRect(x0, Math.round(y - band), x1 - x0, 1);
      g.fillRect(x0, Math.round(y + band), x1 - x0, 1);
      g.globalAlpha = 1;
    };

    // bars: a pill at the note's height, its length the note's length. A word the singer slides, bends
    // or runs over is drawn along its line (not on Easy, which asks for the main note)
    const BH = Z.bh;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = a; i < syl.length; i++) {
      const s = syl[i];
      if (s.t > t + AHEAD + 0.3) break;
      const x0 = X(s.t);
      const x1 = Math.max(x0 + BH, X(s.t + s.d) - 3);
      const res = j ? j.result[i] : null;
      if (!res && s.t < t + 1.6 && s.t + s.d > t - 0.2) bandFor(s, Math.max(nowX, x0), x1, s === target ? 1 : 0.55);
      const off = s.p !== null && (Y(s.p) < top - 4 || Y(s.p) > bot + 4) ? (Y(s.p) < top ? -1 : 1) : 0;
      const y = clampY(s.p === null ? (Number.isFinite(s.near) ? Y(s.near) : midY) : Y(s.p));
      const gold = j && j.lineResult[s.line] === 1;
      const line = LV.lines && s.c && s.p !== null && x1 - x0 > BH * 1.5;
      const shape = () => {
        g.beginPath();
        if (!line) return g.roundRect ? g.roundRect(x0, y - BH / 2, x1 - x0, BH, BH / 2) : g.rect(x0, y - BH / 2, x1 - x0, BH);
        const xa = x0 + BH / 2;
        const xb = x1 - BH / 2;
        g.moveTo(xa, clampY(Y(s.c[0][1])));
        for (const [ct, cp] of s.c) g.lineTo(Math.max(xa, Math.min(xb, X(ct))), clampY(Y(cp)));
        g.lineTo(xb, clampY(Y(s.c[s.c.length - 1][1])));
      };
      const paint = (style, outline) => {
        shape();
        if (line) {
          g.strokeStyle = style;
          g.lineWidth = outline ? 1 : BH;
          g.stroke();
        } else if (outline) {
          g.strokeStyle = style;
          g.lineWidth = 1.5;
          g.stroke();
        } else {
          g.fillStyle = style;
          g.fill();
        }
      };
      g.globalAlpha = fade((x0 + x1) / 2) * (x0 > W - 40 ? Math.max(0, (W - x0) / 40) : 1);
      if (res === 'hit') {
        g.shadowColor = gold ? GOLD : CYAN;
        g.shadowBlur = 8;
        paint(gold ? GOLD : CYAN);
        g.shadowBlur = 0;
        continue;
      }
      const isNow = s === target;
      if (s.p === null && !res) {
        // no reliable note here: timing only, any voice counts, so the bar is a dashed outline
        g.setLineDash([4, 4]);
        paint('rgba(245, 237, 218, 0.42)', true);
        g.setLineDash([]);
      } else paint(res === 'miss' ? (LV.any ? 'rgba(245, 237, 218, 0.2)' : 'rgba(245, 237, 218, 0.08)') : isNow ? 'rgba(245, 237, 218, 0.5)' : 'rgba(245, 237, 218, 0.3)');
      // a note beyond the view: a small arrow on the edge says which way it goes
      if (off && !res) {
        const ay = off < 0 ? top - 2 : bot + 2;
        g.fillStyle = TUNGSTEN;
        g.beginPath();
        g.moveTo(x0 + 6, ay + off * 6);
        g.lineTo(x0, ay);
        g.lineTo(x0 + 12, ay);
        g.closePath();
        g.fill();
      }
      // the stretches you were on the note fill in
      if (j && j.spans[i].length) {
        g.save();
        g.beginPath();
        for (const [f, e] of j.spans[i]) {
          const xf = Math.max(x0, X(f));
          g.rect(xf, top - 20, Math.max(1.5, Math.min(x1, X(e)) - xf), bot - top + 40);
        }
        g.clip();
        paint(CYAN);
        g.restore();
      }
    }
    g.globalAlpha = 1;

    drawPhrase(t, Z, W, nowX);

    // now: a thin gold line in a soft beam of stage light
    const beam = g.createLinearGradient(nowX - 20, 0, nowX + 20, 0);
    beam.addColorStop(0, 'rgba(241, 206, 104, 0)');
    beam.addColorStop(0.5, 'rgba(241, 206, 104, 0.12)');
    beam.addColorStop(1, 'rgba(241, 206, 104, 0)');
    g.fillStyle = beam;
    g.fillRect(nowX - 20, top - 10, 40, bot - top + 20);
    g.fillStyle = GOLD;
    g.globalAlpha = 0.7;
    g.fillRect(nowX - 1, top - 10, 2, bot - top + 20);
    g.globalAlpha = 1;

    // what to sing right now: a small gold pointer at the note's height (Hard: only while a note is on)
    let aim = target && target.p !== null && t <= target.t + target.d ? target : null;
    if (!aim && prefs().level !== 'hard') {
      for (let i = j ? j.next : 0; i < syl.length && syl[i].t < t + 2.5; i++) {
        if (syl[i].p !== null && syl[i].t + syl[i].d > t) {
          aim = syl[i];
          break;
        }
      }
    }
    if (aim) {
      const y = clampY(Y(j.target(aim, Math.max(S.voiceTime, aim.t))));
      const r = Z.dot;
      g.globalAlpha = aim.t > t ? 0.45 : 0.95;
      g.fillStyle = GOLD;
      g.beginPath();
      g.moveTo(nowX - Z.dot - 4, y);
      g.lineTo(nowX - Z.dot - 4 - r, y - r * 0.75);
      g.lineTo(nowX - Z.dot - 4 - r, y + r * 0.75);
      g.closePath();
      g.fill();
      g.globalAlpha = 1;
    }

    // your voice: a bright dot on the now line at the pitch you're singing, with a trail behind it.
    // Gaps where you weren't singing stay gaps.
    const sv = shownVoice(t, voice, target);
    const dt = S.dotT === undefined ? 0 : Math.max(0, Math.min(0.1, t - S.dotT));
    S.dotT = t;
    if (sv && sv.pitched) {
      S.dotP = S.dotP === undefined || S.dotGone ? sv.p : S.dotP + (sv.p - S.dotP) * (1 - Math.exp(-dt / 0.03));
      S.dotGone = false;
      S.trail.push({ t, p: S.dotP, ok: sv.ok });
    } else S.dotGone = true;
    while (S.trail.length && S.trail[0].t < t - 1.2) S.trail.shift();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = Z.dot * 0.7;
    const tr = S.trail;
    const gap = (n) => tr[n].t - tr[n - 1].t > 0.12;
    let k = 0;
    while (k < tr.length - 1) {
      const ok = tr[k + 1].ok;
      g.beginPath();
      g.moveTo(X(tr[k].t), clampY(Y(tr[k].p)));
      let n = k + 1;
      for (; n < tr.length && !gap(n) && tr[n].ok === ok; n++) {
        const x0 = X(tr[n - 1].t);
        const y0 = clampY(Y(tr[n - 1].p));
        g.quadraticCurveTo(x0, y0, (x0 + X(tr[n].t)) / 2, (y0 + clampY(Y(tr[n].p))) / 2);
      }
      g.lineTo(X(tr[n - 1].t), clampY(Y(tr[n - 1].p)));
      g.globalAlpha = Math.max(0, 1 - (t - tr[n - 1].t) / 1.2) * (ok ? 0.85 : 0.55);
      g.strokeStyle = ok ? CYAN : '#ffffff';
      g.stroke();
      if (n >= tr.length) break;
      k = gap(n) ? n : n - 1;
    }
    g.globalAlpha = 1;
    const lastP = S.trail[S.trail.length - 1];
    if (sv && sv.pitched && lastP) {
      const y = clampY(Y(lastP.p));
      g.beginPath();
      g.arc(nowX, y, Z.dot, 0, Math.PI * 2);
      g.fillStyle = lastP.ok ? CYAN : '#ffffff';
      g.shadowColor = lastP.ok ? CYAN : 'rgba(255, 255, 255, 0.7)';
      g.shadowBlur = lastP.ok ? 16 : 8;
      g.fill();
      g.shadowBlur = 0;
      // Easy and Medium: an arrow beside the dot says which way to go when you're off the note
      if (!lastP.ok && sv.want !== null && prefs().level !== 'hard' && !LV.any) {
        const up = lastP.p < sv.want;
        const ax = nowX + Z.dot + 8;
        g.fillStyle = TUNGSTEN;
        g.beginPath();
        g.moveTo(ax, y + (up ? -Z.dot : Z.dot));
        g.lineTo(ax - Z.dot * 0.6, y);
        g.lineTo(ax + Z.dot * 0.6, y);
        g.closePath();
        g.fill();
      }
    } else if (mic.on) {
      // listening: a faint ring shows the microphone is alive and how loud it hears you
      const lv = Math.min(1, (voice ? voice.level : 0) * 8);
      g.beginPath();
      g.arc(nowX, midY, Z.dot * 0.8, 0, Math.PI * 2);
      g.strokeStyle = `rgba(245, 237, 218, ${0.18 + lv * 0.5})`;
      g.lineWidth = 1.5;
      g.stroke();
    }
    micWatch(voice);
    paintScore();
  }

  /**
   * 4.23: silence and a dead microphone look different. While a song plays, a microphone that has
   * given no sound at all for 8 seconds is said so on the lane (check it's plugged in, or pick
   * another), apart from quiet singing between lines.
   */
  function micWatch(voice) {
    const now = performance.now();
    if (voice && voice.level > 0.0005) S.micHeard = now;
    if (S.micHeard === undefined) S.micHeard = now;
    const dead = !!mic.on && now - S.micHeard > 8000 && stage.engine && stage.engine.playing;
    if (dead !== !!S.micDead) {
      S.micDead = dead;
      paintBadge();
    }
  }

  /** The score tape: how much you've sung right, and good lines in a row. */
  function paintScore() {
    const j = S.judge;
    const label = S.praise && S.voiceTime < S.praise.until ? S.praise.text + '  ' : '';
    // Just sing has no score, and Easy counts what went well; Medium and Hard keep their number
    const so = !j || !j.judged ? '' : levelOf().ownKey ? (j.goodLines ? `${j.goodLines} good ${j.goodLines === 1 ? 'line' : 'lines'}` : '') : `${Math.round(j.accuracy * 100)}%`;
    const txt = so ? `${label}${so}${j.streak >= 2 ? ` ×${j.streak}` : ''}` : label.trim();
    const li = j ? lineAt(S.voiceTime) : -1;
    const value = li >= 0 ? j.phrase(li) : 0;
    phraseFill.style.transform = `scaleX(${value})`;
    phraseFill.style.backgroundColor = value >= 0.7 ? GOLD : CYAN_SOFT;
    score.title = li < 0 || levelOf().any ? 'How it’s going' : `Phrase ${Math.round(value * 100)}% · ${j.streak} good lines in a row`;
    const display = txt || (value > 0 ? 'Opening line' : '');
    if (scoreText.textContent !== display) scoreText.textContent = display;
    score.hidden = !display;
  }

  /** The line on show at t: the one being sung stays until its last word is over. */
  function lineAt(t) {
    const L = S.cur.lines;
    let i = -1;
    for (let k = 0; k < L.length; k++) {
      if (L[k].t0 <= t) i = k;
      else break;
    }
    if (i < 0) i = L.length && L[0].t0 - 1.5 <= t ? 0 : -1;
    else if (t > L[i].t1 + 0.1 && L[i + 1] && L[i + 1].t0 - t < 2.5) i++;
    return i >= 0 && t < L[i].t1 + 1.5 ? i : -1;
  }

  function drawWords(t, voice) {
    const j = S.judge;
    const syl = S.cur.syl;
    const i = lineAt(t);
    wordsBox.style.visibility = i < 0 ? 'hidden' : 'visible';
    if (i < 0) { micWatch(voice); return paintScore(); }
    const line = S.cur.lines[i];
    const text = (k) => syl[k].text + (syl[k].joined || k === line.to - 1 ? '' : ' ');
    if (i !== S.line) {
      S.line = i;
      nowRow.innerHTML = '';
      for (let k = line.from; k < line.to; k++) nowRow.append(h('span', { text: text(k) }));
      const nx = S.cur.lines[i + 1];
      nextRow.textContent = nx ? syl.slice(nx.from, nx.to).map((s, k) => s.text + (s.joined || k === nx.to - nx.from - 1 ? '' : ' ')).join('') : '';
    }
    const spans = nowRow.children;
    for (let k = line.from; k < line.to; k++) {
      const res = j ? (j.got(k) ? 'hit' : j.result[k]) : null;
      const s = syl[k];
      const cls = res === 'hit' ? (j.lineResult[i] === 1 ? 'hit gold' : 'hit') : res === 'miss' && !levelOf().ownKey ? 'miss' : t >= s.t && t < s.t + s.d + 0.25 ? 'now' : s.t < t ? 'sung' : '';
      if (spans[k - line.from].className !== cls) spans[k - line.from].className = cls;
    }
    // your voice against the note: the dot sits in the middle when you're on it, above when sharp
    const target = currentTarget(voice);
    const dot = meter.lastChild;
    const cents = j ? j.room : levelOf().cents;
    if (voice && voice.voiced) {
      let off = target && target.p !== null && voice.midi !== null && voice.midi !== undefined ? foldCents(voice.midi - S.judge.key, S.judge.target(target, S.voiceTime)) : 0;
      const i = target ? syl.indexOf(target) : -1;
      const ok = i >= 0 && j ? j.on(i, voice) : !!target && Math.abs(off) <= cents;
      if (ok) off *= 0.3; // on the note: the dot settles in the middle
      dot.style.top = `${50 - Math.max(-50, Math.min(50, (off / 300) * 50))}%`;
      dot.className = ok ? 'ok' : 'off';
    } else dot.className = '';
    micWatch(voice);
    meterBar.style.setProperty('--lv', String(Math.min(1, (voice ? voice.level : 0) * 6)));
    paintScore();
  }

  return {
    chip,
    /** Singing is on and showing: the plain lyrics step aside. */
    get active() {
      return live();
    },
    /** Karaoke is showing: the highway clears the neck and the notes away and doesn't score the guitar. */
    get karaoke() {
      return live() && S.karaoke;
    },
    /** The song (or its lyrics) changed. */
    setSong(song, lyrics) {
      if (S.song && song && S.song.id === song.id && S.base.raw === lyrics) return;
      if (S.on) end(false); // (a new song starts by itself)
      S.song = song || null;
      S.full = null;
      S.base = buildSing(lyrics || []);
      S.base.raw = lyrics;
      S.cur = S.base;
      S.lastResult = null;
      S.rng = null;
      S.bests = null;
      S.karaoke = !!(song && S.base.syl.length && wantOnly()); // (a setlist carries on as it was)
      S.on = S.karaoke || !!(song && S.base.syl.length && wantVoice());
      paintChip();
      if (S.on && S.open) begin();
    },
    /** Your best singing score on this song before now (from your stats). */
    setBest(v) {
      // 4.23: your bests per level, counted the new way ({ vocals_easy, vocals_medium, vocals_hard })
      S.bests = v && typeof v === 'object' ? { ...v } : null;
    },
    /** The highway opened or closed. Closed, the microphone is let go. */
    setOpen(open) {
      if (S.open === open) return;
      S.open = open;
      if (open && S.on) begin();
      else if (!open) {
        if (S.judge) end(false);
        // karaoke was for that visit only
        if (S.karaoke) {
          S.karaoke = false;
          S.on = !!(S.song && S.base.syl.length && wantVoice());
          paintChip();
        }
      }
    },
    /** Every frame while the highway shows: t is the song clock, vis the picture's clock. */
    frame(t, vis, playing, speed = 1) {
      if (!live()) return;
      const j = S.judge;
      if (t < S.lastT - 0.05 || t - S.lastT > 0.5) {
        j.rewind(t);
        if (j.latest) {
          S.rng = null;
          autotune.setSong(tuneNotes(j.syl));
        }
        S.praise = null;
        S.trail = [];
      }
      const dt = Math.max(0, Math.min(0.25, t - S.lastT));
      S.lastT = t;
      const voice = mic.read();
      const delay = prefs().micDelay;
      S.voiceTime = t - (Number.isFinite(delay) ? delay / 1000 : S.help.delay) * speed;
      S.keyAt = (S.keyAt || 0) + (j.key - (S.keyAt || 0)) * 0.1; // (your dot glides over when your key is found)
      autotune.clock(t, playing ? speed : 0); // auto-tune follows the song's notes
      if (playing) {
        const tm = S.voiceTime;
        learn(t, voice, speed);
        j.push(tm, voice);
        j.tick(tm);
        for (const e of j.events) {
          if (e.type !== 'line') {
            if (S.guiding) leanOn(j.good[e.i] >= j.syl[e.i].d * 0.4);
            continue;
          }
          const text = e.share >= 0.999 ? 'Full line!' : e.share >= 0.85 ? 'Great!' : e.share >= 0.7 ? 'Nice!' : e.share >= 0.45 && levelOf().ownKey ? 'Keep it going!' : '';
          S.praise = text ? { text, until: tm + 1.15 } : null;
          offerKey();
        }
        j.events.length = 0;
        S.secs += dt;
        S.slowest = Math.min(S.slowest, speed);
        if (S.lastResult) S.lastResult = null; // a new run
      }
      if (lane.dataset.look === 'words') drawWords(vis, voice);
      else drawBars(vis, voice);
    },
    /** The song ended: settle, log, and hand back how the singing went (or null). */
    ended() {
      if (!live()) return null;
      log(true);
      return S.lastResult;
    },
    /** How the singing went in the run that just ended (for the score card), or null. */
    result() {
      return S.lastResult;
    },
    /** Step aside for a moment (the timing check plays its own song). */
    hold(v) {
      if (S.held === v) return;
      S.held = v;
      lane.style.display = v ? 'none' : '';
      paintChip(); // while Piano shows, Sing isn't lit: pressing it comes back to singing
    },
    turn,
    setKaraoke,
    holds,
    /** Something about the song opening changed (its own cards come and go): is ours the one to show? */
    look: () => S.prep && paintPrep(),
    state: S, // tests
  };
}
