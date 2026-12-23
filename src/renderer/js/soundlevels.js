/**
 * The two levels every volume control shares: the song, and you (whatever you play, or your voice). The bottom
 * bar, the guitar card, the ghost strip and the Sound panel all read and set them here, and are told by 'change'
 * when they move from anywhere, so no two sliders ever disagree.
 */
import * as stage from './stage.js';
import { rig } from './rig.js';
import { pianoSound } from './pianosound.js';
import { autotune } from './autotune.js';
import { mic } from './mic.js';
import { want } from './pick.js';
import { on } from './store.js';

const SILENT = 0.005;
const VOICE_MAX = 1.5; // your voice can go louder than as sung (autotune.js)
const NAMES = { guitar: 'Your guitar', bass: 'Your bass', piano: 'Your piano', voice: 'Your voice' };
const before = {}; // the level each had before a mute, by 'song' or what you play

export const sound = new EventTarget();

let playing = null;
/** The play screen says what you're on (fn gives null while it's closed). */
export function setPlaying(fn) {
  playing = fn;
}
/** What you play: 'guitar' | 'bass' | 'piano' | 'voice' (only the words). */
export function who() {
  const p = playing && playing();
  if (p) return p;
  const i = want().i;
  return i === 'lead' || i === 'rhythm' ? 'guitar' : i;
}

const clamp = (v) => Math.max(0, Math.min(1, Number(v) || 0));

/** You: { kind, name, level 0–1, muted, usable (can it be changed here), why (when it can't) }. */
export function you(kind = who()) {
  let level;
  let muted;
  let why = '';
  if (kind === 'piano') {
    level = pianoSound.volume;
    muted = pianoSound.muted;
    if (!pianoSound.on) why = 'Your piano makes this sound itself. Use its own volume knob.';
  } else if (kind === 'voice') {
    level = autotune.vol / VOICE_MAX;
    muted = autotune.muted;
    why = !mic.on ? 'The microphone comes on when you sing.' : !autotune.picked ? 'Stagehand isn’t playing your voice back.' : '';
  } else {
    level = rig.knobs.volume ?? 0.7;
    muted = !!rig.muted;
    if (!rig.on) why = 'It isn’t connected. Plug in its cable and it starts by itself.';
  }
  return { kind, name: NAMES[kind], level: clamp(level), muted: muted || level <= SILENT, usable: !why, why };
}

export function setYou(v, kind = who()) {
  v = clamp(v);
  const was = you(kind);
  const up = v > was.level; // turning a muted one up is asking to hear it
  if (kind === 'piano') {
    const hushed = pianoSound.muted;
    pianoSound.setVolume(v);
    if (hushed && !up) pianoSound.setMuted(true);
  } else if (kind === 'voice') {
    autotune.setVol(v * VOICE_MAX);
    if (autotune.muted && up) autotune.setMuted(false);
  } else {
    stage.setYou(v);
    if (rig.muted && up) rig.setMuted(false);
  }
  changed();
}

export function muteYou(mute, kind = who()) {
  const s = you(kind);
  if (mute && s.level > SILENT) before[kind] = s.level;
  if (kind === 'piano') pianoSound.setMuted(mute);
  else if (kind === 'voice') autotune.setMuted(mute);
  else rig.setMuted(mute);
  if (!mute && s.level <= SILENT) setYou(before[kind] || (kind === 'voice' ? 0.8 / VOICE_MAX : kind === 'piano' ? 0.8 : 0.7), kind);
  changed();
}

/** The whole song: { level, muted }. */
export function song() {
  const level = stage.songLevel();
  return { level, muted: level <= SILENT };
}
export function setSong(v) {
  stage.setSongLevel(clamp(v));
  changed();
}
export function muteSong(mute) {
  const { level, muted } = song();
  if (mute) {
    if (!muted) before.song = level;
    setSong(0);
  } else if (muted) setSong(before.song || 0.85);
}

let queued = false;
function changed() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    sound.dispatchEvent(new Event('change'));
  });
}
// (later: stage.js, which makes the song's level, may still be loading)
setTimeout(() => {
  for (const t of ['change', 'level']) rig.addEventListener(t, changed);
  for (const x of [pianoSound, autotune, mic]) x.addEventListener('change', changed);
  stage.hosts.vol.addEventListener('input', changed);
  for (const t of ['stage-song', 'stage-loaded']) on(t, changed); // a song brings its own level
  window.addEventListener('play-pick', changed);
}, 0);
