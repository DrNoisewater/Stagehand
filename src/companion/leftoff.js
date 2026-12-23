/**
 * Where you were, kept on the headset: the song and how far in, and the menu's page and search. It outlives a closed
 * page, a headset gone to sleep and the PC started again. Pure but for the page's own storage
 * (test/companion-find.test.mjs).
 */
const KEY = 'stagehand.vr.left';
const DAY = 24 * 3600e3;
export const MENU = ['tab', 'sort', 'top', 'sheets', 'search', 'q', 'ftop'];
const KIND = { tab: 'string', sort: 'string', top: 'number', sheets: 'boolean', search: 'boolean', q: 'string', ftop: 'number' };

/** → { at, inVr (the page went away while you were in there), song: { id, title, artist, len, pos } | null, menu } */
export function read(text, now = Date.now()) {
  const none = { at: 0, inVr: false, song: null, menu: {} };
  let d = null;
  try {
    d = JSON.parse(text || 'null');
  } catch (_) {}
  if (!d || typeof d !== 'object' || !(Number(d.at) > 0) || now - d.at > 7 * DAY) return none;
  const s = d.song;
  const song = s && typeof s.id === 'string' && Number.isFinite(s.pos) ? { id: s.id, title: String(s.title || ''), artist: String(s.artist || ''), len: Number(s.len) || 0, pos: Math.max(0, s.pos) } : null;
  // (the menu's page only for the same day: after that you start at your songs)
  const menu = {};
  if (now - d.at < DAY / 2 && d.menu && typeof d.menu === 'object') for (const k of MENU) if (typeof d.menu[k] === KIND[k]) menu[k] = d.menu[k];
  if (menu.tab && !['songs', 'play'].includes(menu.tab)) menu.tab = 'songs';
  return { at: Number(d.at), inVr: !!d.inVr && now - d.at < DAY / 2, song, menu };
}
export function load() {
  try {
    return read(localStorage.getItem(KEY));
  } catch (_) {
    return read('');
  }
}
export function save(left) {
  try {
    localStorage.setItem(KEY, JSON.stringify(left));
  } catch (_) {}
}
