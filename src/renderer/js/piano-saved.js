/**
 * Finished piano parts, saved. A part is written once for each song and then opens straight away, on any instrument
 * switch, song change or restart (main/services/savedparts.js keeps the files).
 *
 *   savedPart(song, kind, src)   the saved part, ready to play, or { why } saying why it has to be written again
 *   keepPart(song, kind, …)      saves a finished one
 *   partState(songId)            'ready' | 'creating' | 'attention' | 'none', with { why }, for the song's page
 * 'piano-part' is sent to the window each time a song's state changes.
 */
import { api } from './api.js';
import { makeGrid } from './piano-arrange.js';

// Raise PART when the arrangers write noticeably better parts: every saved part is then written again when it's next
// opened (the screen says so). The singer's line is kept apart (READER), so that takes seconds, not a minute.
// Volume, sound, colours, level, hands and piano size never touch the saved part.
export const PART = 1;
export const READER = 1;

// ------------------------------------------------------- packing --
/** A part as plain data (its ruler is rebuilt from the beats and bars). */
export function packPart(arr) {
  const { grid, ...rest } = arr;
  return { ...rest, grid: { beats: grid.beatTimes, bars: grid.bars, feel: grid.feel } };
}
/** ...and back. Throws when something's missing, so a damaged file is written again instead of half opened. */
export function openPart(o) {
  const g = o && o.grid;
  if (!g || !Array.isArray(g.beats) || g.beats.length < 2 || !Array.isArray(g.bars) || !g.bars.length) throw new Error('no beats');
  if (!o.levels || !Array.isArray(o.levels.medium) || !o.key || !o.sources) throw new Error('no notes');
  for (const list of Object.values(o.levels)) for (const n of list) if (!Number.isFinite(n.t) || !Number.isFinite(n.d) || !(n.midi >= 21 && n.midi <= 108)) throw new Error('a note is damaged');
  const grid = makeGrid(g.beats.map((t) => ({ t, m: -1 })));
  grid.bars.splice(0, Infinity, ...g.bars); // (kept as the same list: barAt reads it)
  if (g.feel) grid.feel = g.feel;
  return { ...o, grid };
}

/** The chart in one number: its notes, words and beats. The same, and a part written from it still fits. */
export function chartMark(src) {
  let h = 2166136261;
  const add = (x) => (h = Math.imul(h ^ Math.round((Number(x) || 0) * 1000), 16777619));
  for (const tab of [src.lead, src.rhythm, src.bass]) {
    add(tab ? 7 : 3);
    if (!tab) continue;
    (tab.tuning || []).forEach(add);
    add(tab.cents);
    add(tab.capo);
    for (const n of tab.notes || []) add(n.t), add(n.s), add(n.f), add(n.sus);
    for (const c of tab.chordEvents || []) add(c.t), (c.strings || []).forEach((x) => (add(x.s), add(x.f)));
  }
  for (const w of src.lyrics || []) add(w.t), add(w.d), add(w.p);
  for (const b of src.beats || []) add(b.t), add(b.m);
  return h >>> 0;
}

// The singer's line, small: a note to 1/400 of a semitone, and how clear it is
const b64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768));
  return btoa(s);
};
const un64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export function packTrack(t) {
  const midi = Uint16Array.from(t.midi, (m) => (Number.isFinite(m) ? Math.max(1, Math.min(65535, Math.round(m * 400))) : 0));
  const clear = Uint8Array.from(t.clear, (c) => Math.round(Math.max(0, Math.min(1, c || 0)) * 255));
  return { t0: t.t0, hop: t.hop, from: t.from, midi: b64(new Uint8Array(midi.buffer)), clear: b64(clear) };
}
export function openTrack(o) {
  const midi = Float32Array.from(new Uint16Array(un64(o.midi).buffer), (m) => (m ? m / 400 : NaN));
  const clear = Float32Array.from(un64(o.clear), (c) => c / 255);
  if (!midi.length || midi.length !== clear.length || !(o.hop > 0)) throw new Error('damaged');
  return { t0: o.t0, hop: o.hop, from: o.from, midi, clear };
}

// ---------------------------------------------------- what's saved --
const had = new Map(); // song id → { kinds: Set, old: Set } what's on disk
const now = new Map(); // song id → { state: 'creating' | 'attention', why }
const BAD = 'stagehand.pianoTrouble'; // songs whose part couldn't be written, and why (kept, so it still says so tomorrow)
const readBad = () => {
  try {
    return JSON.parse(localStorage.getItem(BAD) || '{}') || {};
  } catch (_) {
    return {};
  }
};
function setBad(id, why) {
  const all = readBad();
  if (why ? all[id] === why : !(id in all)) return;
  if (why) all[id] = why;
  else delete all[id];
  try {
    localStorage.setItem(BAD, JSON.stringify(all));
  } catch (_) {}
}
const tell = (songId) => window.dispatchEvent(new CustomEvent('piano-part', { detail: { songId } }));

let listed = null;
/** Reads what's on disk, once. */
export function listParts() {
  if (!listed)
    listed = (api.pianoparts ? api.pianoparts.list() : Promise.resolve([])).then((list) => {
      for (const f of list || []) if (f.kind !== 'singer' && f.kind !== 'sing') note(f.id, f.kind, f.rev);
      tell(null);
    }).catch(() => {});
  return listed;
}
function note(id, kind, rev) {
  const e = had.get(id) || had.set(id, { kinds: new Set(), old: new Set() }).get(id);
  e.kinds.delete(kind);
  e.old.delete(kind);
  (rev === PART ? e.kinds : e.old).add(kind);
}
/** Is there a saved part to open (without opening it)? */
export const hasPart = (songId, kind) => !!had.get(songId)?.kinds.has(kind);

export function partState(songId, kind = 'pianist') {
  listParts(); // ('piano-part' says when they're in)
  const n = now.get(songId);
  if (n) return { ...n };
  const why = readBad()[songId];
  if (why) return { state: 'attention', why };
  const e = had.get(songId);
  if (e && e.kinds.has(kind)) return { state: 'ready' };
  return { state: 'none', old: !!(e && e.old.has(kind)) };
}
/** The part is being written ('creating'), couldn't be ('attention', with why), or neither (null). */
export function setPartState(songId, state, why = '') {
  if (state) now.set(songId, { state, why });
  else now.delete(songId);
  if (state === 'attention') setBad(songId, why || 'It couldn’t be written.');
  else if (state === 'creating') setBad(songId, '');
  tell(songId);
}
export function forgetAll() {
  had.clear();
  tell(null);
}

// Regenerate was pressed: this song's part is written from scratch next time, whatever is saved
const again = new Set();
export const askAgain = (songId) => again.add(songId);
export function takeAgain(songId) {
  return again.delete(songId);
}

/**
 * The saved part: { arr, made }, or { why } when there's none to use (why: '' the first time, else the reason it's
 * written again, in words). read(): the chart, only asked for when the song's file has changed since.
 */
export async function savedPart(song, kind, read) {
  if (!api.pianoparts) return { why: '' };
  const f = await api.pianoparts.get(song.id, kind).catch(() => null);
  if (!f) return had.get(song.id)?.kinds.delete(kind), { why: '' };
  if (f.broken) return had.get(song.id)?.kinds.delete(kind), { why: 'The saved part was damaged, so it’s being written again.' };
  if (f.rev !== PART) return { why: 'Stagehand writes better piano parts now, so this one is being written again.' };
  let arr;
  try {
    arr = openPart(f.value.part);
  } catch (e) {
    console.warn('Saved piano part', e);
    return { why: 'The saved part was damaged, so it’s being written again.' };
  }
  const { made = {} } = f.value;
  if (!f.same) {
    // the file was edited, copied or moved: the part still fits if the chart in it is the same
    if (chartMark(await read()) !== made.chart) return { why: 'The song’s chart has changed, so its piano part is being written again.' };
    api.pianoparts.put(song.id, kind, PART, f.value).catch(() => {});
  }
  note(song.id, kind, PART);
  return { arr, made };
}

/** Saves a finished part. made: what it was written from { chart, stems, reader, say }. */
export async function keepPart(song, kind, arr, made) {
  if (!api.pianoparts) return false;
  await api.pianoparts.put(song.id, kind, PART, { part: packPart(arr), made });
  note(song.id, kind, PART);
  return true;
}

/** The singer's line from this very recording, if it was read before. */
export async function savedTrack(song, url) {
  if (!api.pianoparts) return null;
  const f = await api.pianoparts.get(song.id, 'singer').catch(() => null);
  if (!f || f.broken || f.rev !== READER || f.value.url !== url) return null;
  try {
    return openTrack(f.value.track);
  } catch (_) {
    return null;
  }
}
export const keepTrack = (song, url, track) => (api.pianoparts ? api.pianoparts.put(song.id, 'singer', READER, { url, track: packTrack(track) }).catch(() => false) : Promise.resolve(false));
