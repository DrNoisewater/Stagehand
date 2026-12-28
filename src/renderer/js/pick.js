/**
 * What you play: one choice for the whole app. Songs, a song's details and the play screen all show it and
 * change the same one: an instrument (or only the words), and your voice on or off beside it. The last one
 * you picked is kept. (It was remembered song by song, and "Sing & play" was a way to play of its own.)
 *
 * The buttons themselves are in playmodes.js.
 */
import { state, songModes } from './store.js';

/** [id, its name, on the Play button, icon] */
export const INSTRUMENTS = [
  ['lead', 'Lead guitar', 'Play Guitar', 'guitar'],
  ['rhythm', 'Rhythm guitar', 'Play Guitar', 'chords'],
  ['bass', 'Bass', 'Play Bass', 'bass'],
  ['piano', 'Piano', 'Play Piano', 'piano'],
  ['drums', 'Drums', 'Play Drums', 'drums'],
  ['voice', 'Vocals only', 'Sing it', 'music'],
];
export const instrumentOf = (i) => INSTRUMENTS.find((x) => x[0] === i) || INSTRUMENTS[0];

const KEY = 'stagehand.pick';
const read = (k) => {
  try {
    return localStorage.getItem(k);
  } catch (_) {
    return null;
  }
};
function first() {
  try {
    const p = JSON.parse(read(KEY));
    if (p && INSTRUMENTS.some((x) => x[0] === p.i)) return { i: p.i, v: !!p.v };
  } catch (_) {}
  // before this there was "Double-click plays as", and the highway's own last part
  const was = read('stagehand.playAs');
  let part = 'lead';
  try {
    part = JSON.parse(read('stagehand.highway') || '{}').part || 'lead';
  } catch (_) {}
  if (!['lead', 'rhythm', 'bass'].includes(part)) part = 'lead';
  return { i: was === 'piano' || was === 'drums' ? was : was === 'karaoke' ? 'voice' : part, v: was === 'sing' };
}
let pick = first();
let now = null; // what the open play screen is on (a Coach drill can differ from your own choice)
const mark = () => typeof document !== 'undefined' && document.documentElement && (document.documentElement.dataset.pick = pick.i);
mark();

/** Your choice: { i: 'lead' | 'rhythm' | 'bass' | 'piano' | 'drums' | 'voice', v: singing too }. */
export const picked = () => pick;
/** What a song opens as: what the play screen is on, or your choice. */
export const want = () => now || pick;
/** The play screen says what it's on (null: it closed). */
export function playingAs(v) {
  now = v ? { i: v.i, v: !!v.v } : null;
}
/** You picked something: it's kept, and everything that shows it is told ('play-pick'). */
export function setPick(p) {
  const next = { ...pick, ...p };
  next.v = !!next.v;
  if (next.i === pick.i && next.v === pick.v) return;
  pick = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(pick));
  } catch (_) {}
  mark();
  window.dispatchEvent(new Event('play-pick'));
}

/** Your own riff from Jam: it's played on what you recorded it with, whatever you play songs on. */
export const isRiff = (s) => !!s && (!!s.riff || /^riff:/.test(s.id || ''));

/** Can this song be played on it? */
export function canPlay(s, i) {
  const m = songModes(s);
  if (m.noAudio) return false;
  if (i === 'piano') return m.lead || m.rhythm || m.bass || m.words; // a piano part is written from the song
  if (i === 'drums') return !s.piece && !isRiff(s); // any song with audio (sheet music has none; a riff is yours)
  if (i === 'voice') return m.words;
  return !!m[i];
}
const NONE = { lead: 'This file has no guitar part.', rhythm: 'This file has no guitar part.', bass: 'This file has no bass part.', piano: 'This file has nothing to write a piano part from.', drums: 'Sheet music has no drums to play.', voice: 'This file has no words to sing.' };

/**
 * Your choice on this song: { i, v, ok, why, words }. Lead stands in for a missing rhythm part and the other way
 * round. v: singing too (only where the song has words). why: what's missing, in words ('' when nothing is).
 */
export function pickFor(s, p = pick) {
  const m = songModes(s);
  let i = p.i;
  if (i === 'lead' && !m.lead && m.rhythm) i = 'rhythm';
  else if (i === 'rhythm' && !m.rhythm && m.lead) i = 'lead';
  const ok = canPlay(s, i);
  return { i, v: !!p.v && i !== 'voice' && !!m.words, ok, words: !!m.words, why: ok ? '' : m.noAudio ? 'Its audio wasn’t found.' : NONE[i] };
}

/** How the play screen is asked for it (state.modeNext): { id, mode, part, vocals }. A song without the part opens on what it has. */
export function modeOf(s, p = pick) {
  const r = pickFor(s, p);
  if (r.ok && r.i === 'voice') return { id: s.id, mode: 'karaoke' };
  if (r.ok && (r.i === 'piano' || r.i === 'drums')) return { id: s.id, mode: r.i, vocals: r.v };
  return { id: s.id, mode: 'guitar', part: r.ok ? r.i : null, vocals: !!p.v && r.words };
}
/** A request like that, as a choice. */
export const pickOf = (m) => ({ i: m.mode === 'piano' || m.mode === 'drums' ? m.mode : m.mode === 'karaoke' ? 'voice' : m.part || 'lead', v: m.vocals ?? (m.mode === 'sing' || pick.v) });
/** Is this song opened (or showing) with the guitar aside? */
export function guitarAsideFor(id) {
  if (isRiff({ id })) return false;
  if (state.karaokeNext === id) return true;
  const i = state.modeNext && state.modeNext.id === id ? pickOf(state.modeNext).i : want().i;
  return i === 'piano' || i === 'drums' || i === 'voice';
}
