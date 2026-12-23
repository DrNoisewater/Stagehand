/**
 * Search in the headset: every song and all the sheet music at once, best first, small typos forgiven, with the same
 * matching as the search box on the PC. Nothing typed yet: what you played last. It works a few milliseconds a picture,
 * so a big library never makes the headset stutter. Pure (test/companion-find.test.mjs).
 */
import { normText, matchSong } from '../renderer/js/searchmatch.js'; // (the PC serves this one file at that address too)

const when = (s, recent) => Math.max(Number(recent[s.id]) || 0, Number(s.played) || 0);

export class SongFinder {
  constructor() {
    this.list = [];
    this.version = 0; // goes up when the list changes
    this.job = null;
    this.asked = null;
  }
  /** What to look for (again only when something about it changed). recent: { id: when picked in the headset }. */
  ask(q, songs = [], sheets = [], recent = {}) {
    const full = normText(q);
    const a = this.asked;
    if (a && a.full === full && a.songs === songs && a.sheets === sheets) return;
    this.asked = { full, songs, sheets };
    this.job = { full, terms: full.split(' ').filter(Boolean), songs, sheets, recent, i: 0, out: [] };
  }
  /** Something was played: the list of what you played last is out of date. */
  forget() {
    this.asked = null;
  }
  get busy() {
    return !!this.job;
  }
  /** Works on it for up to ms. → true when there's a new list. */
  step(ms = 4, now = () => performance.now()) {
    const j = this.job;
    if (!j) return false;
    const until = now() + ms;
    const n = j.songs.length + j.sheets.length;
    while (j.i < n) {
      const s = j.i < j.songs.length ? j.songs[j.i] : j.sheets[j.i - j.songs.length];
      const at = when(s, j.recent);
      if (!j.terms.length) at && j.out.push([at, s, j.i]);
      else {
        const sc = matchSong(s, j.terms, j.full);
        // (one you've played goes before one you haven't, a song before a piece of the same name)
        if (sc) j.out.push([sc + (at ? 6 : 0) - (j.i < j.songs.length ? 0 : 1), s, j.i]);
      }
      j.i++;
      if (j.i % 16 === 0 && now() > until) return false;
    }
    j.out.sort((a, b) => b[0] - a[0] || a[2] - b[2]);
    // a wild guess is no use beside something that really fits
    const best = j.out.length ? j.out[0][0] : 0;
    this.list = (j.terms.length ? j.out.filter((x) => x[0] >= best * 0.1) : j.out.slice(0, 30)).map((x) => x[1]);
    if (!j.terms.length && !this.list.length) this.list = j.songs.slice().sort((a, b) => (Number(b.added) || 0) - (Number(a.added) || 0)).slice(0, 30);
    this.job = null;
    this.version++;
    return true;
  }
}

/** The whole search in one go (the page's own list). */
export function findSongs(q, songs, sheets, recent) {
  const f = new SongFinder();
  f.ask(q, songs, sheets, recent);
  f.step(Infinity);
  return f.list;
}
/** The sheet music as the search reads it: found by what people know it from, and by “sheet music” or “piano”. */
export const readSheets = (list) => (list || []).map((s) => ({ ...s, album: s.know || '', author: 'sheet music piano' }));
