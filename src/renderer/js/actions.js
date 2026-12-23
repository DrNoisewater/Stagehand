/** User actions shared by the library, inspector, stage and menus. */
import { modeOf, INSTRUMENTS, canPlay, picked } from './pick.js';
import { api } from './api.js';
import { state, emit, bump, upsertSongs, loadLibrary, setSelection, setView, visibleSongs } from './store.js';
import { showMenu, toast, confirmDialog } from './ui.js';
import { newSetlist } from './sidebar.js';

let stageApi = null;
let inspectorApi = null;
let dialogsApi = null;
export function register({ stage, inspector, dialogs }) {
  if (stage) stageApi = stage;
  if (inspector) inspectorApi = inspector;
  if (dialogs) dialogsApi = dialogs;
}

export async function playSong(id, opts = {}) {
  const song = state.songs.get(id);
  if (!song || !stageApi) return;
  const pref = state.settings ? state.settings.playback.autoplay !== false : true;
  await stageApi.load(song, { autoplay: opts.autoplay ?? pref });
}

/**
 * Play along: straight into the note highway. If the song is already the one
 * playing, nothing restarts; you jump in wherever it is.
 */
export async function playAlong(id, { autoplay = true, prep = false } = {}) {
  const song = state.songs.get(id);
  if (!song || !stageApi) return;
  // 4.0.2: a file with no song audio inside used to open the highway over an error you
  // couldn't see; 4.0.3: official DLC looks for its audio in Rocksmith's folder instead
  // 4.11: a file without audio inside isn't a song without audio: official songs (Rocksmith 1 DLC
  // above all) keep it in Rocksmith's own folder, so every song gets its audio looked for
  // what you last picked: guitar, bass, piano or only the words, and your voice with it (pick.js)
  if (!song.piece && state.karaokeNext !== id && !(state.modeNext && state.modeNext.id === id)) state.modeNext = modeOf(song);
  const cur = stageApi.current && stageApi.current();
  // the same song carries on, unless it failed to open: then picking it again tries again
  const info = stageApi.loadInfo ? stageApi.loadInfo() : { phase: 'ready' };
  const same = cur && cur.id === id && info.phase !== 'error' && !info.cancelled; // (cancelled while it was made ready: from the start)
  // a new song starts loading (it becomes the current song straight away);
  // the same song just carries on from where it is
  // 4.16: a song picked in the headset opens paused (you're picking up the guitar)
  const loading = same ? null : stageApi.load(song, { autoplay, prep }); // prep: 4.65, everything made ready, then the headset counts you in
  if (same && autoplay && !stageApi.engine.playing) stageApi.toggle();
  // the highway first, so you never see the Tab view flash by
  if (stageApi.openHighway) stageApi.openHighway();
  const { setPage } = await import('./store.js');
  setPage('now');
  await loading;
}

/**
 * Karaoke (from the Karaoke page): the song from the top, on the stage with
 * the words only. The highway picks this up when it opens the song.
 */
export async function playKaraoke(id) {
  const song = state.songs.get(id);
  if (!song || !stageApi) return;
  state.karaokeNext = id;
  const cur = stageApi.current && stageApi.current();
  if (cur && cur.id === id && stageApi.engine && stageApi.engine.seek) stageApi.engine.seek(0); // from the top
  await playAlong(id);
}

/**
 * 4.18: open a song straight into one way of playing it, from anywhere in Stagehand:
 * 'guitar', 'sing' (beside your part), 'karaoke' or 'piano'. The highway picks this up when it opens.
 */
export async function playAs(id, mode, part = null) {
  if (mode === 'karaoke') return playKaraoke(id);
  const song = state.songs.get(id);
  if (!song || !stageApi) return;
  // 4.23: a part can be named too ('lead', 'rhythm', 'bass'): the song's buttons open straight on it
  state.modeNext = { id, mode, part };
  await playAlong(id);
}

/**
 * 4.37 (Coach): straight into one section of a song on the highway, looping it, on a part.
 * Below full speed the speed trainer is on: 5% faster each pass, up to full speed.
 */
export async function practiseSection(id, part, sec, speed = 1) {
  const song = state.songs.get(id);
  if (!song || !stageApi || !sec) return;
  state.modeNext = { id, mode: 'guitar', part };
  const loop = { start: sec.start, end: sec.end, label: sec.label };
  const at = Math.max(0, sec.start - 1.5); // a moment to come in
  const cur = stageApi.current && stageApi.current();
  const same = cur && cur.id === id && stageApi.loadInfo && stageApi.loadInfo().phase === 'ready';
  const loading = same ? null : stageApi.load(song, { autoplay: false, at, loop });
  if (stageApi.openHighway) stageApi.openHighway();
  const { setPage } = await import('./store.js');
  setPage('now');
  await loading;
  if (same) {
    if (stageApi.engine.playing) stageApi.toggle();
    stageApi.repeat.start(loop);
    stageApi.seekTo(at);
  }
  stageApi.engine.setSpeed(Math.min(1, speed));
  if (speed < 0.999) stageApi.repeat.setTrainer(true);
  if (!stageApi.engine.playing) stageApi.toggle();
}

/** 4.14: has this song been split into stems (or is it being split right now)? */
export function stemPhase(song) {
  if (!song) return 'none';
  const q = state.stems.get(song.id);
  if (song.hasStems || (q && q.state === 'ready')) return 'ready';
  if (q && (q.state === 'queued' || q.state === 'running')) return 'working';
  return 'none';
}

/**
 * 4.14 (the cover's middle button): play along on the highway and start splitting
 * the stems in the background, so the mixer is ready a few minutes in. Only when
 * stem splitting is already set up: this button never opens the setup.
 */
export async function playAlongWithStems(id) {
  const song = state.songs.get(id);
  if (!song) return;
  const go = playAlong(id);
  if (stemPhase(song) === 'none' && (await engineReady().catch(() => false))) {
    requestStems([id]).catch(() => {});
  }
  await go;
}

export function playAdjacent(dir) {
  const list = visibleSongs();
  if (!list.length) return;
  let idx = list.findIndex((s) => s.id === state.nowPlaying);
  idx = idx < 0 ? 0 : (idx + dir + list.length) % list.length;
  const id = list[idx].id;
  setSelection([id], { anchor: id, focus: id });
  playSong(id);
  emit('reveal', id);
}

export async function rate(id, n) {
  const s = await api.songs.setUser(id, { rating: n });
  if (s) upsertSongs([s]);
}

export async function toggleFav(ids) {
  const songs = ids.map((id) => state.songs.get(id)).filter(Boolean);
  const makeFav = !songs.every((s) => s.user && s.user.fav);
  const out = [];
  for (const s of songs) out.push(await api.songs.setUser(s.id, { fav: makeFav }));
  upsertSongs(out.filter(Boolean));
}

// ------------------------------------------------------ Rocksmith folder --
export async function pickGameFolder() {
  try {
    const r = await api.rocksmith.pickGame();
    if (r) {
      state.rs = r;
      bump();
      emit('rocksmith');
    }
    return r;
  } catch (err) {
    toast({ title: 'Not the Rocksmith folder', message: err.message, kind: 'err' });
    return null;
  }
}

export async function engineReady() {
  if (state.engine && state.engine.installed) return true;
  try {
    state.engine = await api.engine.status();
  } catch (_) {}
  return !!(state.engine && state.engine.installed);
}

export async function requestStems(ids, opts = {}) {
  if (!(await engineReady())) {
    dialogsApi && dialogsApi.engineSetup({ thenStems: ids });
    return;
  }
  const q = await api.stems.request(ids, opts);
  for (const item of q) state.stems.set(item.songId, item);
  emit('stems');
  if (ids.length > 1) toast({ title: 'Stem separation queued', message: `${q.length} song${q.length === 1 ? '' : 's'} waiting. Progress shows at the top right.`, kind: 'info' });
}

export async function addToSetlist(id, ids) {
  await api.setlists.add(id, ids);
  await loadLibrary();
  const sl = state.setlists.find((x) => x.id === id);
  toast({ title: `Added to ${sl ? sl.name : 'setlist'}`, message: `${ids.length} song${ids.length === 1 ? '' : 's'}` });
}

export async function removeFromSetlist(id, ids) {
  await api.setlists.removeSongs(id, ids);
  await loadLibrary();
}

export function editSongs(ids) {
  if (!inspectorApi) return;
  if (ids && ids.length) setSelection(ids, { anchor: ids[0], focus: ids[0] });
  inspectorApi.beginEdit();
}

export function songMenu(x, y, ids) {
  const songs = ids.map((id) => state.songs.get(id)).filter(Boolean);
  if (!songs.length) return;
  const one = songs.length === 1 ? songs[0] : null;
  const allFav = songs.every((s) => s.user && s.user.fav);
  const stemsReady = one && (one.hasStems || (state.stems.get(one.id) || {}).state === 'ready');
  const setlistItems = [
    { label: 'New setlist…', icon: 'plus', onClick: () => newSetlist(ids) },
    ...(state.setlists.length ? ['-'] : []),
    ...state.setlists.map((sl) => ({ label: sl.name, icon: 'setlist', onClick: () => addToSetlist(sl.id, ids) })),
  ];
  const items = [
    one ? { label: 'Play', icon: 'play', hint: 'Enter', onClick: () => playSong(one.id) } : null,
    one
      ? {
          label: 'Play it on',
          icon: 'highway',
          submenu: [
            ...INSTRUMENTS.filter(([k]) => canPlay(one, k)).map(([k, label, , ic]) => ({ label, icon: ic, hint: picked().i === k ? '✓' : '', onClick: () => import('./playmodes.js').then((m) => m.runMode(one.id, k)) })),
          ],
        }
      : null,
    { label: one ? 'Edit details' : `Edit ${songs.length} songs`, icon: 'edit', hint: 'F2', onClick: () => editSongs(ids) },
    { label: allFav ? 'Remove from favorites' : 'Add to favorites', icon: 'heart', onClick: () => toggleFav(ids) },
    { label: 'Add to setlist', icon: 'setlist', submenu: setlistItems },
    state.view.kind === 'setlist' ? { label: 'Remove from this setlist', icon: 'x', onClick: () => removeFromSetlist(state.view.id, ids) } : null,
    '-',
    stemsReady
      ? { label: 'Split stems again', icon: 'split', onClick: () => requestStems(ids, { force: true }) }
      : { label: one ? 'Split stems' : `Split stems for ${songs.length} songs`, icon: 'split', onClick: () => requestStems(ids) },
    stemsReady ? { label: 'Delete stems', icon: 'trash', onClick: () => deleteStems(one) } : null,
    // a part the song doesn't have, charted from its stems (stempart.js)
    one
      ? {
          label: 'Chart a part from the stems',
          icon: 'record',
          submenu: ['guitar', 'bass'].map((k) => {
            const has = (one.arrangements || []).some((a) => (k === 'bass' ? a.type === 'bass' : ['lead', 'rhythm', 'combo'].includes(a.type)));
            return { label: k === 'bass' ? 'Bass' : 'Guitar', sub: has ? 'The song has one' : 'Missing from this song', onClick: () => import('./stempart.js').then((m) => m.chartFromStems(one, k)) };
          }),
        }
      : null,
    '-',
    one ? { label: 'Show in Explorer', icon: 'external', onClick: () => api.shell.showItem(one.path) } : null,
    one ? { label: 'Restore a backup…', icon: 'restore', onClick: () => dialogsApi && dialogsApi.backups(one) } : null,
    { label: 'Rename files…', icon: 'wand', onClick: () => dialogsApi && dialogsApi.organize(ids) },
    one && one.artist ? { label: `More by ${one.artist}`, icon: 'person', onClick: () => setView({ kind: 'artist', id: one.artist }) } : null,
    one && one.artist ? { label: `What’s missing from ${one.artist}`, icon: 'pie', onClick: () => setView({ kind: 'discover', id: 'artist', artist: { id: null, name: one.artist }, from: 'search' }) } : null,
    '-',
    {
      label: songs.length === 1 ? 'Hide from library' : `Hide ${songs.length} songs from library`,
      icon: 'trash',
      danger: true,
      onClick: async () => {
        if (
          await confirmDialog({
            title: 'Hide from library?',
            message: 'The files stay on disk and Rocksmith still loads them. They come back if the file changes or you rescan everything.',
            confirm: 'Hide',
          })
        ) {
          await api.library.removeSongs(ids);
          await loadLibrary();
        }
      },
    },
  ];
  showMenu(x, y, items);
}

async function deleteStems(song) {
  await api.stems.remove(song.id);
  state.stems.set(song.id, { state: 'none' });
  song.hasStems = false;
  upsertSongs([song]);
  emit('stems');
  if (state.nowPlaying === song.id && stageApi) stageApi.reloadStems();
}

export function libraryMenu(x, y) {
  const visible = visibleSongs();
  showMenu(
    x,
    y,
    [
      { label: 'Rename files…', icon: 'wand', onClick: () => dialogsApi && dialogsApi.organize(state.selection.size ? [...state.selection] : visible.map((s) => s.id)) },
      { label: `Split stems for ${state.selection.size > 1 ? 'selected' : 'all shown'} songs`, icon: 'split', onClick: () => requestStems(state.selection.size > 1 ? [...state.selection] : visible.map((s) => s.id)) },
      { label: 'Find duplicate songs…', icon: 'copy', onClick: () => dialogsApi && dialogsApi.duplicates() },
      '-',
      { label: 'Check folders for changes', icon: 'refresh', onClick: () => api.library.rescan() },
      { label: 'Re-read every file', icon: 'refresh', onClick: () => api.library.rescan({ full: true }) },
      { label: 'Add folder…', icon: 'folderPlus', onClick: () => import('./sidebar.js').then((m) => m.addFolder()) },
    ],
    { align: 'right' }
  );
}
