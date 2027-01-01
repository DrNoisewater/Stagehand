/**
 * 4.61: sheet music for the piano, for the pages that show it (the Piano tab, the search box): the list, playing a
 * piece, bringing files in, favourites. The files themselves are looked after by src/main/services/pieces.js.
 */
import { api } from './api.js';
import { on as busOn, emit, setPage } from './store.js';
import { toast } from './ui.js';
import * as stage from './stage.js';

export const LEVELS = [null, 'First steps', 'Easy', 'Medium', 'Hard'];
/** Where players find sheet music on the web: files you download there come in by themselves (Downloads is watched). */
export const PLACES = [
  { id: 'mutopia', name: 'Mutopia', what: 'Free classical, MIDI', url: (q) => `https://www.mutopiaproject.org/cgibin/make-table.cgi?searchingfor=${encodeURIComponent(q)}&Instrument=Piano`, home: 'https://www.mutopiaproject.org/' },
  { id: 'musescore', name: 'MuseScore', what: 'Nearly everything, by players (free account; some need a subscription)', url: (q) => `https://musescore.com/sheetmusic?text=${encodeURIComponent(q)}`, home: 'https://musescore.com/sheetmusic' },
  { id: 'bitmidi', name: 'BitMidi', what: 'Pop, rock and games, MIDI', url: (q) => `https://bitmidi.com/search?q=${encodeURIComponent(q)}`, home: 'https://bitmidi.com/' },
];

let list = null;
let loading = null;

/** Every piece, yours first, then the library with the best loved first (see Pieces.list in the main process). */
export async function pieces({ fresh = false } = {}) {
  if (list && !fresh) return list;
  if (!loading) loading = api.pieces.list().then((l) => (list = l)).finally(() => (loading = null));
  return loading;
}
const changed = async () => {
  await pieces({ fresh: true }).catch(() => {});
  emit('pieces');
};

/** Plays a piece on the piano highway: falling notes and its real sheet music, you're counted in. */
export async function playPiece(p, { autoplay = true } = {}) {
  const song = { id: `piece:${p.id}`, title: p.title, artist: p.by || 'Sheet music', length: p.secs || 0, arrangements: [], hasStems: false, piece: true };
  try {
    (await import('./jam.js')).closeJam({ forSong: true });
    await stage.load(song, { autoplay, quiet: true });
    const open = stage.openHighway();
    setPage('now'); // Back comes back to where you picked it
    await open;
    api.pieces.played(p.id).then(changed).catch(() => {});
  } catch (err) {
    toast({ title: 'Couldn’t open the piece', message: err.message, kind: 'err' });
  }
}

/** Says what came in (and what couldn't be read, and why). */
function report(r, { from = '' } = {}) {
  if (!r) return;
  const n = r.added.length;
  if (n) {
    const one = r.added[0];
    toast({
      title: n === 1 ? `${one.title} is in your sheet music` : `${n} pieces added to your sheet music`,
      message: from || (r.failed.length ? `${r.failed.length} couldn’t be read: ${r.failed[0].why}` : ''),
      kind: 'ok',
      actions: n === 1 ? [{ label: 'Play it', onClick: () => playPiece(one) }] : [],
    });
  } else if (r.failed.length) toast({ title: r.failed.length === 1 ? `${r.failed[0].name} can’t be used` : `${r.failed.length} files can’t be used`, message: r.failed[0].why, kind: 'err' });
  else if (r.had.length) toast({ title: r.had.length === 1 ? 'You have that one already' : 'You have those already', message: r.had[0].title, kind: 'info' });
}

/** Brings files in: the ones given (dropped on the window), or picked in a window. Returns what happened, or null. */
export async function addSheets(paths = null) {
  try {
    const r = await api.pieces.import(paths);
    if (!r) return null;
    if (r.added.length) await changed();
    report(r);
    return r;
  } catch (err) {
    toast({ title: 'Couldn’t add the sheet music', message: err.message, kind: 'err' });
    return null;
  }
}
export const isSheet = (name) => /\.(mid|midi|kar|mxl|musicxml|pdf)$/i.test(name || '');

export async function favourite(p, on) {
  await api.pieces.favourite(p.id, on).catch(() => {});
  await changed();
}
export async function rename(p, { title, by }) {
  await api.pieces.edit(p.id, { title, by });
  await changed();
}
export async function removePiece(p) {
  await api.pieces.remove(p.id);
  await changed();
}

/** Opens one of the places in the browser; for the next half hour, sheet music that lands in Downloads comes in by itself. */
export async function findOnline(place, q = '') {
  await api.pieces.watch().catch(() => {});
  const url = q.trim() ? place.url(q.trim()) : place.home;
  api.shell.openExternal(url).catch((err) => toast({ title: 'Couldn’t open your browser', message: err.message, kind: 'err' }));
}

api.on('pieces:added', async (r) => {
  if (r.added.length) await changed();
  report(r, { from: 'From your Downloads' });
});
/** Pieces matching words, best first (for the search box). */
export function matching(all, q) {
  const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'“”".,:()]/g, '').toLowerCase();
  const words = plain(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out = [];
  (all || []).forEach((p, i) => {
    const t = plain(p.title);
    const b = plain(p.by);
    const k = plain(p.know); // (“wedding”, “tom and jerry”: what people know it from)
    if (!words.every((w) => t.includes(w) || b.includes(w) || k.includes(w))) return;
    out.push({ p, s: (t.startsWith(words.join(' ')) ? 4 : 0) + words.filter((w) => t.includes(w)).length + (p.added ? 1 : 0) + (p.fav ? 1 : 0) - i / 5000 });
  });
  return out.sort((a, b2) => b2.s - a.s).map((x) => x.p);
}
export const onPieces = (fn) => busOn('pieces', fn);
