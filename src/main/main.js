'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net, Menu, clipboard, MessageChannelMain, safeStorage, desktopCapturer, screen, powerSaveBlocker } = require('electron');
const { Display } = require('./services/display');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { pathToFileURL } = require('url');

const { Psarc, safeEdit, restoreBackup } = require('./core/psarc');
const rocksmith = require('./core/rocksmith');
const { dirSize, readWavSound } = require('./core/files');
const { Settings } = require('./services/settings');
const { Library, norm } = require('./services/library');
const { Dupes, findDuplicates } = require('./services/dupes');
const { Tools } = require('./services/tools');
const { killTracked } = require('./services/proctree');
const { AudioService } = require('./services/audio');
const { ClipSessions } = require('./services/clip-sessions');
const { AudioFinder } = require('./services/audiofind');
const { StemService, MODELS } = require('./services/stems');
const { DrumParts } = require('./services/drumparts');
const { DrumCharts } = require('./services/drumcharts');
const { SavedParts } = require('./services/savedparts');
const { WaysBook } = require('./services/waysbook');
const { vocalDifficulty } = require('./core/vocaldiff');
const { ArtService } = require('./services/art');
const { Companion } = require('./services/companion'); // 4.16: the Quest companion (off until switched on)
const { QuestApp } = require('./services/questapp'); // puts the Quest app on a headset over USB
const { Organizer } = require('./services/organize');
const { RsProfiles } = require('./services/rsprofiles');
const { MusicBrainz } = require('./services/musicbrainz');
const { HearIt } = require('./services/hearit'); // hear a song on Discover before getting it
const { OfficialList } = require('./services/officiallist');
const officialList = new OfficialList();
const { Discover, IGNITION } = require('./services/discover');
const { Importer } = require('./services/importer');
const { Covers, imageType } = require('./services/covers');
const { TabService } = require('./services/tabs');
const { RigAudio } = require('./services/rigaudio');
const { ToneStore, ToneIndex } = require('./services/tones');
const { MultiFxStore } = require('./services/multifx');
const { Stats, Takes } = require('./services/stats');
const { coachRuns, coachSkills, coachDays, ArtistTags } = require('./services/coach');
const { Levels } = require('./services/levels');
const { CareerBackups } = require('./services/profile-backup');
const { lifetime } = require('./services/lifetime');
const { Captures } = require('./services/captures');
const { Parts, RIFFS } = require('./services/parts');
const { Pieces } = require('./services/pieces');
const { RsExport, findWwise } = require('./services/rsexport');
// Your Jam riffs play like songs: 'riff:<id>' (what you jammed over) or 'riff:<id>:learn' (with your recording)
const riffOf = (id) => {
  const m = /^riff:([a-z0-9-]{6,40})(:learn)?$/.exec(String(id || ''));
  return m ? { id: m[1], variant: m[2] ? 'learn' : 'play' } : null;
};
const { GreenRoom } = require('./services/greenroom');

protocol.registerSchemesAsPrivileged([
  { scheme: 'stagehand', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } },
]);

const IS_WIN = process.platform === 'win32';
const BLANK_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const ROOT = path.join(__dirname, '..', '..');
const RENDERER = path.join(__dirname, '..', 'renderer');
const DRUMS_SCRIPT = path.join(ROOT, 'engine', 'stagehand_drums.py').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
const ENGINE_SCRIPT = path.join(ROOT, 'engine', 'stagehand_stems.py').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
const ICON = path.join(ROOT, 'build', IS_WIN ? 'icon.ico' : 'icon.png');
const APP_ID = 'app.stagehand.desktop'; // how Windows knows the app on the taskbar

if (process.env.STAGEHAND_HOME) {
  // Isolated profile for tests and portable use.
  app.setPath('userData', path.join(process.env.STAGEHAND_HOME, 'electron'));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let win = null;
let D = null;
let settings;
let library;
let tools;
let audio;
let finder;
let stems;
let drumParts;
let drumCharts;
let waysBook; // how your songs are played, for putting a riff on the neck
let savedParts; // finished piano parts, kept so each is written once
let art;
let companion = null; // 4.16: the Quest companion
let questApp = null;
let organizer;
let rsprofiles;
let rigAudio;
let mb;
let hearIt = null;
let artistTags = null; // 4.37: the styles of your library's artists, for the Coach
let discover;
let importer;
let songFinder = null; // 4.12: CustomsForge in a Stagehand window
let covers;
let tabs;
let toneStore;
let multiFxStore;
let toneIndex;
let stats;
let levels; // 4.4: points and levels
let careerBackups; // 4.5: backups of stats/levels/tones…
/** 4.5: the developer menu works only when developer mode is on (Settings › About and help, or STAGEHAND_DEV=1). */
const devOn = () => process.env.STAGEHAND_DEV === '1' || !!(settings && settings.get().developer === true);
const needDev = () => {
  if (!devOn()) throw new Error('Developer mode is off');
};
let takes;
let parts; // your own parts (Record take, transcribed)
let pieces = null; // 4.61: sheet music for the piano
const partsStore = { audioPath: (...a) => parts.audioPath(...a) }; // (the file server has its own `parts`)
let captures;
let room; // Backstage (4.3; Friends before)
let updates; // 4.1.4: newer Stagehand from GitHub releases
const logLines = [];
let clipSessions = null;
let activity = '';
let crashNote = null;
const crashTimes = [];

function log(line) {
  const entry = `[${new Date().toISOString()}] ${line}`;
  logLines.push(entry);
  if (logLines.length > 500) logLines.shift();
  if (!app.isPackaged) console.log(entry);
}

function makeDirs() {
  const home = process.env.STAGEHAND_HOME;
  const roaming = home ? path.join(home, 'data') : app.getPath('userData');
  const local = home
    ? path.join(home, 'local')
    : IS_WIN && process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'Stagehand')
      : path.join(app.getPath('userData'), 'local');
  return {
    roaming,
    local,
    audio: path.join(local, 'Cache', 'audio'),
    art: path.join(local, 'Cache', 'art'),
    stems: path.join(local, 'Stems'),
    pianoParts: path.join(local, 'PianoParts'),
    drumWork: path.join(local, 'Cache', 'drums'),
    tools: path.join(local, 'Tools'),
    engine: path.join(local, 'Engine'),
    backups: path.join(local, 'Backups'),
    profileBackups: path.join(local, 'Backups', 'Rocksmith profiles'),
    replaced: path.join(local, 'Backups', 'Replaced songs'),
    musicbrainz: path.join(local, 'Cache', 'musicbrainz'),
    covers: path.join(local, 'Cache', 'covers'),
    staging: path.join(local, 'Imports'),
    takes: path.join(roaming, 'Takes'),
    parts: path.join(roaming, 'Parts'),
    pieces: path.join(roaming, 'Sheet music'),
    drumCharts: path.join(roaming, 'Drum charts'), // found online once, kept for good (the site may be gone one day)
    captures: path.join(roaming, 'Captures'),
  };
}

/** What a song is looked up by (always the same, so what was found once is found again). */
const chartSong = (s) => ({ id: s.id, title: s.title, artist: s.artist, seconds: s.duration || 0 });

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
  // 4.16: a headset following along gets the new song list too (nothing happens when it's off)
  if (companion && (channel === 'library:songs' || channel === 'library:reset')) companion.libraryChanged();
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return { ok: true, value: await fn(...args) };
    } catch (err) {
      log(`${channel} failed: ${err.stack || err.message}`);
      return { ok: false, error: err.message || String(err), code: err.code || null, field: err.field || null };
    }
  });
}

function withStems(s) {
  return { ...s, hasStems: !!stems.ready(s), betterStems: stems.better(s), official: officialList.isOfficial(s) };
}

/** 4.61: a piece of sheet music plays like a song called 'piece:<id>'. */
const pieceOf = (id) => {
  const m = /^piece:([a-z0-9-]{1,40})$/.exec(String(id || ''));
  return m ? m[1] : null;
};

function requireSong(id) {
  if (pieceOf(id)) return { id, piece: true, title: 'Sheet music', artist: '', path: null, arrangements: [] };
  if (riffOf(id)) return { id, riff: true, title: 'My riff', artist: '', path: null, arrangements: [] };
  const s = library.get(id);
  if (!s) throw Object.assign(new Error('That song is no longer in the library'), { code: 'NO_SONG' });
  return s;
}

// ---------------------------------------------------------------- editing --
const fileLocks = new Map();
async function withFileLock(filePath, fn) {
  const key = norm(filePath);
  const prev = fileLocks.get(key) || Promise.resolve();
  let release;
  const next = new Promise((r) => (release = r));
  const chained = prev.then(() => next);
  fileLocks.set(key, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (fileLocks.get(key) === chained) fileLocks.delete(key);
  }
}

/**
 * 3.8: reading a song (its audio, its parts) only waits for a save that's under way,
 * not for other reads: before, a slow audio decode held the part reading for the
 * same song up (and the other way round), so a song could sit "stuck".
 */
async function withFileRead(filePath, fn) {
  const pending = fileLocks.get(norm(filePath));
  if (pending) await pending;
  return fn();
}

async function saveEdits(items) {
  const results = [];
  const groups = new Map();
  for (const it of items) {
    const song = library.get(it.songId);
    if (!song) {
      results.push({ songId: it.songId, ok: false, error: 'Song not found' });
      continue;
    }
    try {
      rocksmith.normalizeChanges(it.changes);
    } catch (err) {
      results.push({ songId: it.songId, ok: false, error: err.message, field: err.field });
      continue;
    }
    const k = norm(song.path);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ song, changes: it.changes });
  }
  const updated = [];
  let n = 0;
  for (const group of groups.values()) {
    const filePath = group[0].song.path;
    const np = norm(filePath);
    send('edit:progress', { done: n, total: groups.size, file: path.basename(filePath) });
    library.paused.add(np);
    try {
      await withFileLock(filePath, async () => {
        const psarc = await Psarc.open(filePath);
        const replacements = new Map();
        try {
          const view = {
            names: psarc.names,
            read: async (name) => replacements.get(name) || psarc.read(name),
          };
          for (const g of group) {
            const { replacements: r } = await rocksmith.buildEdit(view, g.song.songKey, g.changes);
            for (const [k, v] of r) replacements.set(k, v);
          }
        } finally {
          await psarc.close();
        }
        if (!replacements.size) {
          group.forEach((g) => results.push({ songId: g.song.id, ok: true, unchanged: true }));
          return;
        }
        const b = settings.get().backups;
        const res = await safeEdit(filePath, replacements, { backupDir: b.enabled ? D.backups : null, keepBackups: b.keep });
        log(`Saved ${filePath}: ${res.replaced.join(', ')}`);
        // Only text inside manifests changed, so the decoded audio and stems still apply.
        const fresh = await library.refreshFile(filePath, { keepAudio: true });
        updated.push(...fresh);
        group.forEach((g) => results.push({ songId: g.song.id, ok: true, replaced: res.replaced, backupPath: res.backupPath }));
      });
    } catch (err) {
      log(`Save failed for ${filePath}: ${err.stack || err.message}`);
      group.forEach((g) => results.push({ songId: g.song.id, ok: false, error: err.message, code: err.code }));
    } finally {
      library.paused.delete(np);
      n++;
    }
  }
  send('edit:progress', { done: n, total: groups.size, finished: true });
  if (updated.length) send('library:songs', updated.map(withStems));
  return { results, songs: updated.map(withStems) };
}

async function listBackups(songId) {
  const song = requireSong(songId);
  const folder = path.join(D.backups, path.basename(song.path).replace(/\.psarc$/i, ''));
  let names = [];
  try {
    names = (await fsp.readdir(folder)).filter((f) => /\.psarc$/i.test(f));
  } catch (_) {
    return [];
  }
  const out = [];
  for (const n of names) {
    const p = path.join(folder, n);
    const st = await fsp.stat(p);
    out.push({ path: p, name: n, size: st.size, at: st.mtimeMs, beforeRestore: n.includes('_before-restore_') });
  }
  return out.sort((a, b) => b.at - a.at);
}

// ----------------------------------------------------------- detection --
async function detectRocksmith() {
  const found = new Set();
  const roots = [];
  if (IS_WIN) {
    const steam = ['C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam'];
    for (const s of steam) {
      roots.push(s);
      try {
        const vdf = await fsp.readFile(path.join(s, 'steamapps', 'libraryfolders.vdf'), 'utf8');
        for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) roots.push(m[1].replace(/\\\\/g, '\\'));
      } catch (_) {}
    }
    for (const d of 'DEFGH') roots.push(`${d}:\\SteamLibrary`);
  } else {
    roots.push(path.join(app.getPath('home'), '.steam', 'steam'), path.join(app.getPath('home'), '.local', 'share', 'Steam'));
  }
  for (const r of roots) {
    const dlc = path.join(r, 'steamapps', 'common', 'Rocksmith2014', 'dlc');
    if (fs.existsSync(dlc)) found.add(dlc);
  }
  const have = new Set(library.data.folders.map((f) => norm(f.path)));
  return [...found].filter((p) => !have.has(norm(p)));
}

// ------------------------------------------------------------- protocol --
function notFound() {
  return new Response('Not found', { status: 404 });
}

// 4.67.1: the app's own code and styles come straight off the disk. A start asks for some 250 small files, and passing
// each one through the file loader made the window a third slower to be ready.
const CODE_TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json' };

async function serve(req) {
  const u = new URL(req.url);
  const parts = decodeURIComponent(u.pathname).split('/').filter(Boolean);
  let file = null;
  if (u.host === 'app') {
    file = path.join(RENDERER, ...parts);
    if (!(file + path.sep).startsWith(RENDERER + path.sep)) return notFound();
    if (!parts.length) file = path.join(RENDERER, 'index.html');
    const type = CODE_TYPES[path.extname(file)];
    if (type) {
      const body = await fsp.readFile(file).catch(() => null);
      return body ? new Response(body, { status: 200, headers: { 'Content-Type': type } }) : notFound();
    }
  } else if (u.host === 'audio') {
    // 4.27.1: preview clips are named pv<hex> (4.26); this used to turn them all away, so previews were silent
    if (parts.length !== 1 || !/^(pv)?[a-f0-9]{8,40}\.wav$/.test(parts[0])) return notFound();
    file = path.join(D.audio, parts[0]);
  } else if (u.host === 'stems') {
    if (parts.length !== 3 || !/^[a-f0-9]{8,40}$/.test(parts[0]) || !MODELS[parts[1]] || !/^[a-z]+\.(wav|flac|opus)$/.test(parts[2])) return notFound();
    // 4.4: the folder is named after the song; the address keeps the audio key
    file = stems.fileFor(parts[0], parts[1], parts[2]);
    if (!file) return notFound();
  } else if (u.host === 'model') {
    // 4.50: the singer reader add-on
    if (parts.length !== 1 || parts[0] !== 'rmvpe.onnx') return notFound();
    file = tools.singerModelPath();
  } else if (u.host === 'cover') {
    const f = parts.length === 1 ? await covers.file(parts[0], Number(u.searchParams.get('size')) || 250) : null;
    // No cover: a transparent pixel, so the page keeps its drawn placeholder without logging errors.
    if (!f) return new Response(BLANK_PNG, { status: 200, headers: { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=3600', 'X-Stagehand-Cover': 'none' } });
    const buf = await fsp.readFile(f);
    return new Response(buf, { status: 200, headers: { 'Content-Type': imageType(buf), 'Cache-Control': 'max-age=31536000, immutable' } });
  } else if (u.host === 'capture') {
    if (parts.length !== 2) return notFound();
    file = captures.filePath(parts[0], parts[1]);
  } else if (u.host === 'riff') {
    // a Jam riff's audio, played like a song
    const m = parts.length === 2 && /^[a-z0-9-]{6,40}$/.test(parts[0]) ? /^(play|learn)\.wav$/.exec(parts[1]) : null;
    if (!m) return notFound();
    file = partsStore.audioPath(RIFFS, parts[0], m[1]);
  } else if (u.host === 'piece') {
    // 4.61: sheet music has no recording: silence of the right length (the piano plays it)
    const m = parts.length === 1 && pieces ? /^([a-z0-9-]{1,40})\.wav$/.exec(parts[0]) : null;
    if (!m) return notFound();
    try {
      const { body, size } = await pieces.silence(m[1]);
      return new Response(body, { status: 200, headers: { 'Content-Type': 'audio/wav', 'Content-Length': String(size), 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } });
    } catch (err) {
      log(`Sheet music: ${err.message}`);
      return notFound();
    }
  } else if (u.host === 'take') {
    if (parts.length !== 1 || !/^k_[a-f0-9]{10}$/.test(parts[0])) return notFound();
    await takes.list();
    file = takes.pathOf(parts[0]);
  } else if (u.host === 'art') {
    const song = library.get(parts[0]);
    if (!song) return notFound();
    try {
      file = await art.file(song, Number(u.searchParams.get('size')) || 256);
    } catch (err) {
      log(`Art failed for ${song.path}: ${err.message}`);
      return notFound();
    }
  }
  // (an async look: a blocking one here held up every picture, script and sound the window asks for)
  const st = file ? await fsp.stat(file).catch(() => null) : null;
  if (!st || st.isDirectory()) return notFound();
  const res = await net.fetch(pathToFileURL(file).toString());
  if (u.host === 'art') {
    const headers = new Headers(res.headers);
    headers.set('Cache-Control', 'max-age=31536000, immutable');
    headers.set('Content-Type', 'image/png');
    return new Response(res.body, { status: 200, headers });
  }
  if (u.host === 'app' && file.endsWith('.avif')) {
    // 4.9.1: the pictures are AVIF; say so plainly rather than rely on the file loader's guess
    const headers = new Headers(res.headers);
    headers.set('Content-Type', 'image/avif');
    return new Response(res.body, { status: res.status, headers });
  }
  if (u.host === 'take' || u.host === 'riff' || u.host === 'audio') {
    // (4.61: 'audio' too, for the piano's "Creating your piano part" picture, which listens in the background)
    // 4.1.2: the Recordings window sends a recording's sound into the sound engine,
    // which a browser only allows when the file says the app's own page may read it
    const headers = new Headers(res.headers);
    headers.set('Access-Control-Allow-Origin', 'stagehand://app');
    return new Response(res.body, { status: res.status, headers });
  }
  return res;
}

// ---------------------------------------------------------------- window --
let display = null;
function createWindow() {
  const st = settings.get().window;
  const opts = {
    width: 1440,
    height: 900,
    minWidth: 1060,
    minHeight: 680,
    show: false,
    backgroundColor: '#131826',
    title: 'Stagehand',
    icon: fs.existsSync(ICON) ? ICON : undefined,
    // 4.5: no Windows overlay buttons; the page draws its own minimize/maximize/close
    // (index.html .win-ctl) so they match the look. 'hidden' keeps the resize edges and snapping.
    titleBarStyle: 'hidden',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  };
  // 4.23: a place on a screen that's still there, and a smallest size that fits it (a TV at 150% is
  // smaller than the old fixed 1060×680, which ran off its edges)
  display = new Display({ screen, settings, getWin: () => win, send });
  Object.assign(opts, display.windowOptions(st.bounds));
  win = new BrowserWindow(opts);
  // the taskbar button (and a pin made from it) shows Stagehand's icon, not the one inside the app runtime's own program file
  if (IS_WIN && opts.icon && /^stagehand\.exe$/i.test(path.basename(process.execPath)))
    win.setAppDetails({ appId: APP_ID, appIconPath: ICON, appIconIndex: 0, relaunchCommand: `"${process.execPath}"`, relaunchDisplayName: 'Stagehand' });
  win.webContents.on('did-finish-load', () => display.apply());
  // 4.48: the window always shows: when the page is ready, or after 6 s whatever the page is doing
  // (the user once heard the app start but never saw it)
  let shown = false;
  const reveal = (why) => {
    if (shown || !win || win.isDestroyed()) return;
    shown = true;
    if (why) log(`Window shown ${why}`);
    if (st.maximized) win.maximize();
    win.show();
    win.focus();
  };
  win.once('ready-to-show', () => reveal(''));
  setTimeout(() => reveal('without waiting for the page (it was slow to draw)'), 6000);
  win.webContents.on('render-process-gone', (_e, d) => {
    log(`The page stopped (${d && d.reason}); loading it again`);
    reveal('after the page stopped');
    setTimeout(() => win && !win.isDestroyed() && win.webContents.reload(), 500);
  });
  win.loadURL('stagehand://app/index.html');

  const saveBounds = () => {
    if (!win || win.isDestroyed()) return;
    settings.set({ window: { bounds: win.isMaximized() ? st.bounds || win.getNormalBounds() : win.getBounds(), maximized: win.isMaximized() } });
  };
  // 3.9: the mouse's back button (Windows sends it as an app command)
  win.on('app-command', (_e, cmd) => {
    if (cmd === 'browser-backward') send('nav:back');
  });
  const winState = () => win && !win.isDestroyed() && send('win:state', { maximized: win.isMaximized(), fullscreen: win.isFullScreen() });
  for (const ev of ['maximize', 'unmaximize']) win.on(ev, winState);
  // 4.6.1: on Windows, isFullScreen() can still say true inside 'leave-full-screen', so the page
  // kept hiding the window buttons after the highway closed. Say what happened, then check again.
  win.on('enter-full-screen', () => send('win:state', { maximized: win.isMaximized(), fullscreen: true }));
  win.on('leave-full-screen', () => {
    send('win:state', { maximized: win.isMaximized(), fullscreen: false });
    setTimeout(winState, 250);
    setTimeout(winState, 1000);
  });
  win.on('resize', saveBounds);
  win.on('move', saveBounds);
  win.on('moved', () => display.moved());
  screen.on('display-removed', () => display.apply());
  screen.on('display-metrics-changed', () => display.apply());
  win.on('closed', () => (win = null));

  // 4.0.7: if the page dies (out of memory, a crash), bring it back by itself and say
  // what happened; a recording that was running is saved as far as it got
  win.webContents.on('render-process-gone', (_e, details) => {
    const reason = (details && details.reason) || 'crashed';
    if (reason === 'clean-exit') return;
    const words = { oom: 'it ran out of memory', crashed: 'it crashed', 'abnormal-exit': 'it stopped unexpectedly', killed: 'it was closed by Windows', 'launch-failed': 'it couldn’t start', 'integrity-failure': 'it failed a safety check' }[reason] || 'it stopped';
    log(`The window stopped (${reason}, exit code ${details && details.exitCode}). Doing: ${activity || 'nothing in particular'}`);
    if (rigAudio) rigAudio.pageGone();
    const note = { at: Date.now(), reason, words, activity, recordings: [] };
    crashNote = note;
    const doing = activity;
    activity = '';
    for (const s of clipSessions ? clipSessions.active() : []) {
      note.recordings.push({ title: s.title, saving: true });
      const entry = note.recordings[note.recordings.length - 1];
      clipSessions.close(s.id)
        .then((c) => (c.vbytes ? saveClip({ ...c, title: `${c.title} (saved after a crash)` }).finally(() => clipSessions.remove(c.dir)) : clipSessions.remove(c.dir).then(() => null)))
        .then((r) => { entry.saving = false; entry.name = r && r.take ? r.take.name : null; log(r ? `Saved the recording that was running: ${entry.name}` : 'The recording that was running had nothing in it yet.'); send('app:recovered', { ...entry }); })
        .catch((err) => { entry.saving = false; entry.error = err.message; log(`Couldn’t save the recording that was running: ${err.message}`); send('app:recovered', { ...entry }); });
    }
    const now = Date.now();
    crashTimes.push(now);
    while (crashTimes.length && now - crashTimes[0] > 120000) crashTimes.shift();
    if (crashTimes.length >= 3) {
      // the third time in two minutes: don't loop, ask
      dialog.showMessageBox(win, { type: 'error', title: 'Stagehand', message: 'Stagehand’s window keeps stopping.', detail: `This time ${words}${doing ? `, while: ${doing}` : ''}. Reload it, or close Stagehand and open it again.`, buttons: ['Reload', 'Close Stagehand'], defaultId: 0 })
        .then((r) => { if (!win || win.isDestroyed()) return; if (r.response === 0) win.loadURL('stagehand://app/index.html'); else win.close(); });
      return;
    }
    setTimeout(() => { if (win && !win.isDestroyed()) win.loadURL('stagehand://app/index.html'); }, 600);
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('stagehand://app/')) e.preventDefault();
  });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.control && input.shift && input.key.toLowerCase() === 'i') {
      win.webContents.toggleDevTools();
      e.preventDefault();
    }
  });
}

/** A song's remembered mix: { you, song, stems: { name: { v, on } } }. */
function cleanMix(m) {
  if (!m || typeof m !== 'object') return null;
  const num = (v, d) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(1.5, Number(v))) : d);
  const out = { you: num(m.you, 0.7), song: num(m.song, 0.85), stems: {} };
  for (const [k, v] of Object.entries(m.stems || {})) if (/^[a-z]{2,12}$/.test(k) && v) out.stems[k] = { v: num(v.v, 0.8), on: v.on !== false };
  return out;
}

/** Opens a TONE3000 sign-in/confirm page in a small window; resolves with the redirect URL it ends on. */
function openTone3000(url, redirect) {
  let w = null;
  let settled = false;
  const promise = new Promise((resolve, reject) => {
    w = new BrowserWindow({
      parent: win || undefined,
      width: 560,
      height: 800,
      title: 'TONE3000 · Stagehand',
      autoHideMenuBar: true,
      backgroundColor: '#0f1320',
      icon: fs.existsSync(ICON) ? ICON : undefined,
      webPreferences: { partition: 'persist:tone3000', sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    const hit = (u) => {
      if (settled || !String(u).startsWith(redirect)) return false;
      settled = true;
      resolve(String(u));
      setImmediate(() => w && !w.isDestroyed() && w.close());
      return true;
    };
    // the way back is a redirect to our address: catch it before anything loads
    w.webContents.session.webRequest.onBeforeRequest({ urls: [`${redirect}*`, `${redirect.replace('127.0.0.1', 'localhost')}*`] }, (d, cb) => {
      hit(d.url.replace('localhost', '127.0.0.1'));
      cb({ cancel: true });
    });
    w.webContents.on('will-redirect', (e, u) => hit(u) && e.preventDefault());
    w.webContents.on('will-navigate', (e, u) => hit(u) && e.preventDefault());
    // links that open new windows go to your browser
    w.webContents.setWindowOpenHandler(({ url: u }) => {
      if (/^https:\/\//.test(u)) shell.openExternal(u);
      return { action: 'deny' };
    });
    w.on('closed', () => {
      w = null;
      if (!settled) {
        settled = true;
        reject(Object.assign(new Error('Closed before confirming, so nothing was downloaded.'), { code: 'cancelled' }));
      }
    });
    w.loadURL(url).catch(() => {});
  });
  return { promise, close: () => w && !w.isDestroyed() && w.close() };
}

// ------------------------------------------------------------------ IPC --
/** A recorded clip (capture + optional WAV of the engine's sound) → an MP4 in your recordings. */
async function saveClip({ input, sound, title, songId, seconds, about = null }) {
  await fsp.mkdir(path.join(D.takes,'Videos'),{recursive:true});
  const rel=takes.freeName(String(title||'Jam Session'),'mp4','Videos');
  const file=path.join(D.takes,rel);
  const output=path.join(path.dirname(input),'export.mp4');
  const video=require('./services/video-export');
  const exe=await video.ensureEncoder(tools);
  await video.exportMp4(exe,input,output,sound||null);
  // 4.1.2: check the saved video's sound and log it, so "no sound" can be told apart
  // from "sound that couldn't be heard" (the cause the last few times)
  const level=await video.soundLevel(exe,output);
  const soundBytes=sound?(await fsp.stat(sound).catch(()=>({size:0}))).size:0;
  log(`Video saved: ${rel}, ${Math.round(Number(seconds)||0)} s; engine sound ${soundBytes?`${Math.round(soundBytes/1024)} KB`:'none'}; loudest ${level.peakDb===null?'no sound track':`${level.peakDb} dB`}`);
  await fsp.copyFile(output,file);
  const take=await takes.addVideo({file:rel,name:path.basename(rel,'.mp4').replace(/^SH - /,''),songId:songId||null,seconds:Number(seconds)||0,about});
  return {path:file,take,hasSound:level.hasSound,peakDb:level.peakDb};
}

function registerIpc() {
  // Native guitar rig: the page asks for a port, we hand one end to the helper relay.
  ipcMain.on('rig:connect', (e, kind) => {
    const { port1, port2 } = new MessageChannelMain();
    const k = kind === 'song' || kind === 'voice' || kind === 'mouth' ? kind : 'control';
    rigAudio.attach(port1, k);
    e.sender.postMessage('rig:port', { kind: k }, [port2]);
  });
  handle('rig:available', () => rigAudio.available());
  handle('rig:restartEngine', () => rigAudio.restartEngine());

  // Your tones, every tone in your songs, practice stats and takes (Stagehand 3).
  handle('tones:get', () => toneStore.get());
  handle('tones:save', (tone) => toneStore.save(tone));
  handle('tones:remove', (id) => toneStore.remove(id));
  handle('tones:setSlot', (id, slot) => toneStore.setSlot(id, slot));
  handle('tones:seed', (list) => toneStore.seed(list));
  handle('multifx:get', () => multiFxStore.get());
  handle('multifx:save', (n, preset) => multiFxStore.save(n, preset));
  handle('multifx:remove', (n) => multiFxStore.remove(n));
  handle('tones:library', () => toneIndex.list(library.data.songs ? Object.values(library.data.songs) : library.snapshot().songs, { onProgress: (p) => send('tones:progress', p) }));
  // Real amp captures (NAM) and TONE3000
  handle('cabs:ensure', id => require('./services/cabinets').ensureCab(path.join(D.captures,'Cabinets'),id,(url,opts)=>net.fetch(url,opts)));
  handle('cabs:bytes',async id=>{
    const file=await require('./services/cabinets').ensureCab(path.join(D.captures,'Cabinets'),id,(url,opts)=>net.fetch(url,opts));
    return new Uint8Array(await fsp.readFile(file));
  });
  handle('captures:get', () => captures.state());
  handle('captures:assign', (ampKey, packId) => captures.assign(ampKey, packId));
  handle('captures:remove', (packId) => captures.remove(packId));
  handle('captures:setKind', (packId, kind) => captures.setKind(packId, kind));
  handle('captures:addFiles', async (ampKey) => {
    const r = await dialog.showOpenDialog(win, { title: 'Add NAM captures (.nam files, or a .zip of them)', properties: ['openFile', 'multiSelections'], filters: [{ name: 'NAM captures', extensions: ['nam', 'zip'] }] });
    if (r.canceled || !r.filePaths.length) return null;
    return captures.addFiles(r.filePaths, ampKey || null);
  });
  handle('captures:setKey', (id) => captures.setClientId(id));
  handle('captures:connect', () => captures.connect());
  handle('captures:disconnect', () => captures.disconnect());
  handle('captures:useBrowser', (on) => captures.setUseBrowser(on));
  handle('captures:get3k', async(packKey,ampKey)=>{
    const result=await captures.get(packKey,ampKey);
    const ids=Object.keys(require('../renderer/data/cabs/manifest.json')).filter(id=>(/bass/i.test(ampKey||packKey)||!!captures.state().map.packs[packKey]?.bass) ? id.startsWith('bass-') : !id.startsWith('bass-'));
    const failed=[];
    await Promise.all(ids.map(id=>require('./services/cabinets').ensureCab(path.join(D.captures,'Cabinets'),id,(url,opts)=>net.fetch(url,opts)).catch(e=>{failed.push(id);log('Cabinet download: '+e.message);})));
    if(failed.length)result.cabWarning='The amp is ready, but the cabinet download failed. The modeled cabinet will play until the download is available.';
    return result;
  });
  handle('captures:browse', (ampKey, opts) => captures.browse(ampKey, opts));
  handle('stats:log', (s) => {
    const was = levels ? levels.state().level : 0;
    const e = stats.log(s);
    if (levels && room && levels.state().level !== was) room.announceSoon();
    return e;
  });
  handle('stats:summary', (period) => stats.summary(period));
  handle('stats:best', () => stats.best());
  // 4.37: the Coach: your runs per song and section, and the styles of music your artists play
  handle('coach:data', () => ({ runs: coachRuns(stats.data.sessions), skills: coachSkills(stats.data.sessions), days: coachDays(stats.data.sessions), tags: artistTags ? artistTags.all() : {}, pending: artistTags ? artistTags.pending() : 0 }));
  handle('coach:learn', (names) => (artistTags && Array.isArray(names) ? artistTags.learn(names.slice(0, 2000).map(String)) : 0));
  handle('levels:state', () => levels.state());
  handle('levels:did', async (id) => {
    const was = levels.state().level;
    const st = await levels.did(id);
    if (st.level !== was && room) room.announceSoon();
    return st;
  });
  handle('levels:title', (id) => levels.setTitle(id));

  // 4.5: lifetime statistics (never reset with progression), backups, export
  const songsLib = () => (library.data && library.data.songs) || {};
  handle('career:lifetime', () => {
    const l = lifetime({ sessions: stats.data.sessions, archive: stats.data.archive, songs: songsLib() });
    l.recovered = stats.recovered;
    return l;
  });
  handle('career:backups', () => careerBackups.list());
  handle('career:backup', () => careerBackups.backup('manual'));
  handle('career:export', async () => {
    const r = await dialog.showSaveDialog(win, { title: 'Export your career', defaultPath: `Stagehand career ${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return null;
    const st = levels.state();
    const out = {
      exported: new Date().toISOString(), version: app.getVersion(),
      lifetime: { ...lifetime({ sessions: stats.data.sessions, archive: stats.data.archive, songs: songsLib() }), masteryBySong: undefined },
      progression: { level: st.level, xp: st.xp, unlocked: st.unlocked, trophies: st.trophies.map((t) => ({ id: t.id, tier: t.metal, value: t.value })), titles: st.titles.filter((t) => t.earned).map((t) => t.name), timeline: st.timeline },
      sessions: stats.data.sessions,
      archive: stats.data.archive || null,
    };
    await fsp.writeFile(r.filePath, JSON.stringify(out, null, 1));
    return r.filePath;
  });

  // 4.5: the developer menu. Every call checks developer mode here, not only in the page.
  handle('dev:enabled', () => devOn());
  handle('dev:levels', async (op, ...args) => {
    needDev();
    const ops = {
      setLevel: () => levels.setLevel(args[0]),
      addXp: () => levels.addXp(Number(args[0]) || 0),
      setVenue: () => levels.setVenue(String(args[0]), args[1] === null ? null : !!args[1]),
      unlockAll: () => levels.unlockAll(!!args[0]),
      resetProgression: () => levels.resetProgression(),
      resetAchievements: () => levels.resetAchievements(),
      completeChallenge: () => levels.completeChallenge(String(args[0])),
      resetChallenges: () => levels.resetChallenges(),
    };
    if (!ops[op]) throw new Error(`Unknown: ${op}`);
    const st = await ops[op]();
    if (room) room.announceSoon();
    return st;
  });
  handle('dev:integrity', async (fix) => {
    needDev();
    let fixed = 0;
    if (fix) {
      await careerBackups.backup('before-dedupe');
      fixed = stats.dedupe();
      await stats.flush();
    }
    return { ...(await careerBackups.integrity({ sessions: stats.data.sessions })), fixed };
  });
  handle('dev:balance', (days) => {
    needDev();
    return require('./services/progression-sim').balanceReport({ days: Math.max(30, Math.min(730, Number(days) || 365)) });
  });
  handle('dev:restore', async (id) => {
    needDev();
    await stats.flush();
    const r = await careerBackups.restore(id, ['stats.json', 'levels.json']); // the career; other files are kept in the backup for by-hand recovery
    await stats.load();
    await levels.reload();
    return r;
  });
  handle('dev:testRecovery', async () => {
    needDev();
    // in a scratch folder: back up, damage the copy, read it back through recovery
    const tmp = await fsp.mkdtemp(path.join(app.getPath('temp'), 'sh-recovery-'));
    const tb = new CareerBackups({ dataDir: tmp, dir: path.join(tmp, 'backups'), log: () => {} });
    await fsp.writeFile(path.join(tmp, 'stats.json'), JSON.stringify({ sessions: stats.data.sessions.slice(-50) }));
    await tb.backup('test');
    await fsp.writeFile(path.join(tmp, 'stats.json'), '{"sessions": [ damaged');
    const r = await tb.safeRead(path.join(tmp, 'stats.json'));
    const ok = !!(r.data && Array.isArray(r.data.sessions) && r.recovered && fs.existsSync(r.corrupt));
    await fsp.rm(tmp, { recursive: true, force: true });
    return { ok, sessions: r.data ? r.data.sessions.length : 0 };
  });
  /** Removes sessions logged in the last N minutes (test playing). A backup is made first. */
  handle('dev:clearRecent', async (minutes) => {
    needDev();
    const m = Math.max(1, Math.min(7 * 24 * 60, Number(minutes) || 0));
    await careerBackups.backup('before-clear-test-data');
    const since = Date.now() - m * 60000;
    const n = stats.removeWhere((x) => x.at >= since);
    await stats.flush();
    levels._cache = null;
    return { removed: n };
  });
  /** Erases ALL lifetime statistics. Needs the exact phrase; a backup is always made first. */
  handle('dev:eraseLifetime', async (phrase) => {
    needDev();
    if (phrase !== 'ERASE MY LIFETIME STATS') throw new Error('Type the phrase exactly to erase lifetime statistics');
    const b = await careerBackups.backup('before-erase-lifetime');
    stats.data = { sessions: [] };
    await stats.flush();
    await levels.resetProgression();
    log(`Lifetime statistics erased from the developer menu (backup ${b.id})`);
    return { backup: b.id };
  });
  handle('clips:source', async () => {
    const sources=await desktopCapturer.getSources({types:['window'],thumbnailSize:{width:0,height:0}});
    const own=win;
    const id=own?.getMediaSourceId();const source=sources.find(s=>s.id===id);
    if(!source)throw Error('Stagehand’s window could not be captured.');
    return source.id;
  });
  handle('clips:prepare',()=>require('./services/video-export').ensureEncoder(tools).then(()=>true));
  // 3.13: no save box: the video goes straight into your recordings as "SH - <song>.mp4"
  // (or "SH - Jam Session.mp4"), never over an older one, and shows backstage (My clips)
  handle('clips:save',async(data,meta={})=>{
    if(!(data instanceof Uint8Array)||data.byteLength>650*1024*1024)throw Error('Clip exceeds the 650 MB limit.');
    const temp=await fsp.mkdtemp(path.join(app.getPath('temp'),'stagehand-video-'));
    const input=path.join(temp,'capture.webm');
    // the sound engine's sound, collected beside the video (4.0.6), joined in by the encoder
    const sound=meta&&meta.audio instanceof Uint8Array&&meta.audio.byteLength>44?path.join(temp,'sound.wav'):null;
    try{
      await fsp.writeFile(input,data);
      if(sound)await fsp.writeFile(sound,meta.audio);
      return await saveClip({input,sound,title:meta&&meta.title,songId:meta&&meta.songId,seconds:meta&&meta.seconds,about:meta&&meta.about});
    }finally{await fsp.rm(temp,{recursive:true,force:true});}
  });
  // 4.0.7: Record clip writes to disk while it records (clip-sessions.js)
  handle('clips:begin',(meta)=>clipSessions.begin(meta));
  handle('clips:chunk',(id,kind,data)=>clipSessions.chunk(id,kind,data));
  handle('clips:finish',async(id,meta={})=>{
    const s=await clipSessions.close(id);
    try{
      if(!s.vbytes)throw Error('Nothing was recorded.');
      return await saveClip({...s,seconds:Number(meta.seconds)||s.seconds});
    }finally{await clipSessions.remove(s.dir);}
  });
  handle('clips:cancel',(id)=>clipSessions.remove(id));
  // 4.0.7: what you were doing, for the note after a crash ("Recording a video of …")
  handle('app:activity',(t)=>{activity=String(t||'').slice(0,200);});
  handle('app:crashNote',()=>{const n=crashNote;crashNote=null;return n;});
  handle('takes:list' , () => takes.list());
  handle('parts:save', (part, pcm) => parts.save(part, pcm));
  handle('parts:get', (songId, id) => parts.get(songId, id));
  handle('parts:list', (songId) => parts.list(songId));
  handle('parts:audio', (songId, id) => parts.audio(songId, id));
  handle('parts:remove', (songId, id) => parts.remove(songId, id));
  handle('parts:saveAudio', (songId, id, variant, bytes) => parts.saveAudio(songId, id, variant, bytes));
  handle('parts:rename', (songId, id, name) => parts.rename(songId, id, name));
  handle('parts:draftAppend', (id, bytes, meta) => parts.draftAppend(id, bytes, meta));
  handle('parts:drafts', () => parts.drafts());
  handle('parts:draftRead', (id) => parts.draftRead(id));
  handle('parts:draftDrop', (id) => parts.draftDrop(id));
  handle('parts:show', (songId, id) => shell.showItemInFolder(parts.recordingPath(songId, id)));
  // Export for Rocksmith: what DLC Builder builds a song from (services/rsexport.js)
  handle('export:rocksmith', async (songId, partId) => {
    const r = await dialog.showOpenDialog(win, { title: 'Where should the export go?', buttonLabel: 'Export here', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const ex = new RsExport({ parts, RIFFS, library, tabs, audio, art, log });
    return ex.write(songId, partId, r.filePaths[0]);
  });
  handle('export:wwise', () => findWwise());
  handle('takes:save', (t) => takes.save(t));
  handle('takes:remove', async (id) => {
    const r = await takes.remove(id);
    if (room) await room.setShared(id, false).catch(() => {});
    return r;
  });
  // Backstage (4.3): everyone sees the videos you show there, and can message you.
  // Only videos (never audio takes or songs); the page makes the direct connection (js/friendlink.js).
  // 4.24: loops (sound recordings) can be shown too
  const shareable = (t) => !!t && (t.kind === 'video' || t.kind === 'audio');
  const sharedVideo = async (id) => {
    const t = (await takes.list()).find((x) => x.id === String(id));
    return shareable(t) && room.isShared(t.id) ? t : null;
  };
  handle('room:get', async () => {
    await room.prune((await takes.list()).filter(shareable).map((t) => t.id));
    return room.state();
  });
  handle('room:setName', (name) => room.setName(name));
  handle('room:leave', () => room.leave());
  handle('room:send', (to, text, about) => room.sendMessage(to, text, about));
  handle('room:hide', (addr, on) => room.hide(addr, on));
  handle('room:share', async (id, on) => {
    const t = (await takes.list()).find((x) => x.id === String(id));
    if (on && !shareable(t)) throw Object.assign(new Error('Only videos and loops can be shown backstage'), { code: 'NOT_VIDEO' });
    return room.setShared(String(id), on);
  });
  handle('room:connect', (addr, sdp) => room.connect(addr, sdp, { onStage: (stage) => send('room:progress', { addr, stage }) }));
  handle('room:answer', (conn, sdp) => room.answer(conn, sdp));
  // what someone watching may see and fetch: the videos you show, with what's in them (the tone too)
  handle('room:hostList', async () => {
    const { clipSummary } = require('./services/greenroom');
    const list = room.joined ? (await takes.list()).filter((t) => shareable(t) && room.isShared(t.id)) : [];
    return { name: room.data.name, recordings: list.map((t) => ({ ...clipSummary(t), name: t.name, seconds: t.seconds, tone: (t.about && t.about.tone) || null })) };
  });
  handle('room:hostRead', async (id, part, offset, length) => {
    const t = await sharedVideo(id);
    if (!t || (part !== 'video' && part !== 'audio')) throw Object.assign(new Error('That recording isn’t shown backstage'), { code: 'NOT_SHARED' });
    const fh = await fsp.open(takes.pathOf(t.id), 'r');
    try {
      const { size } = await fh.stat();
      const start = Math.max(0, Math.min(size, Number(offset) || 0));
      const n = Math.max(0, Math.min(size - start, Number(length) || 0, 4 << 20));
      const bytes = Buffer.alloc(n);
      if (n) await fh.read(bytes, 0, n, start);
      return { size, bytes };
    } finally {
      await fh.close();
    }
  });
  handle('takes:rename', (id, name) => takes.rename(id, name));
  // 4.1.4: updates: check, download (with progress), install (Setup /update closes and reopens Stagehand)
  handle('updates:state', () => (updates ? updates.state() : null));
  handle('updates:check', () => updates.check());
  handle('updates:download', async () => {
    let last = 0;
    const file = await updates.download((p, got, total) => {
      if (p - last < 0.01 && p < 1) return;
      last = p;
      send('updates:progress', { p, got, total });
    });
    return { ready: true, file: path.basename(file) };
  });
  handle('updates:install', async () => {
    const file = await updates.download();
    updates.install(file);
    // Setup waits for Stagehand to close; close now (it opens the new version afterwards)
    setTimeout(() => app.quit(), 700);
    return true;
  });
  handle('app:info', () => ({ version: app.getVersion(), platform: process.platform, packaged: app.isPackaged, dirs: D, models: MODELS }));
  handle('app:log', () => logLines.slice(-200));
  handle('app:note', (text) => log(String(text).slice(0, 400)));
  handle('win:fullscreen', (on) => {
    if (win && !win.isDestroyed()) win.setFullScreen(!!on);
    return !!(win && win.isFullScreen());
  });
  handle('win:minimize', () => { if (win && !win.isDestroyed()) win.minimize(); });
  handle('win:maximize', () => {
    if (!win || win.isDestroyed()) return false;
    if (win.isFullScreen()) win.setFullScreen(false);
    else if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return win.isMaximized();
  });
  handle('win:close', () => { if (win && !win.isDestroyed()) win.close(); });
  // 4.23: Settings › Look and screen
  handle('display:info', () => display && { ...display.info(), flickerFix: (settings.get().display || {}).flickerFix || 'off', flickerRunning: FLICKER_FIX });
  handle('display:set', (patch) => display && display.set(patch || {}));
  handle('display:reset', () => display && display.reset());
  handle('display:window', (o) => display && display.window(o || {}));
  handle('display:restore', (before) => display && display.restore(before));
  handle('display:flicker', (v) => {
    const fix = v === 'layers' || v === 'basic' ? v : 'off';
    settings.set({ display: { flickerFix: fix } });
    return { fix, running: FLICKER_FIX };
  });
  handle('display:restart', () => {
    app.relaunch();
    app.exit(0);
  });
  handle('win:state', () => (win && !win.isDestroyed() ? { maximized: win.isMaximized(), fullscreen: win.isFullScreen() } : { maximized: false, fullscreen: false }));

  handle('library:get', () => {
    const snap = library.snapshot();
    snap.songs = snap.songs.map(withStems);
    return snap;
  });
  handle('library:addFolder', async (folder) => {
    let p = folder;
    if (!p) {
      const r = await dialog.showOpenDialog(win, { title: 'Add a folder with Rocksmith songs', properties: ['openDirectory'] });
      if (r.canceled || !r.filePaths.length) return null;
      p = r.filePaths[0];
    }
    library.addFolder(p);
    return p;
  });
  handle('library:removeFolder', (p) => library.removeFolder(p));
  handle('library:rescan', (opts) => {
    library.scan(opts || {});
  });
  handle('library:detect', () => detectRocksmith());
  // 4.0: song files elsewhere on this PC that aren't in your library yet
  handle('import:scanPC', async () => {
    // where song files actually land: Downloads, and your import folder if you moved it
    let downloads = null;
    try {
      downloads = app.getPath('downloads');
    } catch (_) {}
    const places = [...new Set([downloads, importer.watchDir()].filter(Boolean))];
    const songs = library.snapshot().songs;
    const have = new Set(songs.map((x) => String(x.path || '').toLowerCase()));
    const haveNames = new Set(songs.map((x) => String(x.fileName || path.basename(x.path || '')).toLowerCase()));
    const { findSongs } = require('./services/songfinder');
    const found = await findSongs(places, { have, haveNames });
    return { places, found };
  });
  handle('library:removeSongs', (ids) => {
    library.removeSongs(ids);
    send('library:reset');
  });
  // 3.7: duplicate songs (the same song in several files): find, move extras aside, undo
  const dupes = () => new Dupes({ library, dir: path.join(D.backups, 'Duplicates') });
  handle('dupes:find', (stemIds) => findDuplicates(Object.values(library.data.songs), new Set(Array.isArray(stemIds) ? stemIds : [])));
  handle('dupes:remove', async (pairs) => {
    const r = await dupes().remove(Array.isArray(pairs) ? pairs : []);
    send('library:reset');
    return r;
  });
  handle('dupes:undo', async (id) => {
    const r = await dupes().undo(id);
    send('library:reset');
    return r;
  });

  handle('song:setUser', (id, patch) => {
    const allowed = {};
    if ('fav' in patch) allowed.fav = !!patch.fav;
    if ('rating' in patch) allowed.rating = Math.max(0, Math.min(5, Number(patch.rating) || 0));
    if ('notes' in patch) allowed.notes = String(patch.notes).slice(0, 2000);
    if ('mix' in patch) allowed.mix = cleanMix(patch.mix);
    const s = library.setUser(id, allowed);
    return s && withStems(s);
  });
  handle('song:played', (id) => {
    const s = library.markPlayed(id);
    return s && withStems(s);
  });

  handle('setlist:create', (name) => library.createSetlist(name));
  handle('setlist:rename', (id, name) => library.renameSetlist(id, name));
  handle('setlist:delete', (id) => library.deleteSetlist(id));
  handle('setlist:add', (id, songIds) => library.addToSetlist(id, songIds));
  handle('setlist:remove', (id, songIds) => library.removeFromSetlist(id, songIds));

  handle('edit:save', (items) => saveEdits(items));
  handle('edit:backups', (songId) => listBackups(songId));
  handle('edit:restore', async (songId, backupPath) => {
    const song = requireSong(songId);
    const list = await listBackups(songId);
    if (!list.some((b) => b.path === backupPath)) throw new Error('Unknown backup');
    const np = norm(song.path);
    library.paused.add(np);
    try {
      await withFileLock(song.path, () => restoreBackup(backupPath, song.path, { backupDir: D.backups }));
      const fresh = (await library.refreshFile(song.path)).map(withStems);
      send('library:songs', fresh);
      return fresh;
    } finally {
      library.paused.delete(np);
    }
  });

  handle('audio:prepare', async (songId) => {
    const r = riffOf(songId);
    if (r) return parts.audioInfo(RIFFS, r.id, r.variant);
    if (pieceOf(songId)) return pieces.audioInfo(pieceOf(songId));
    const song = requireSong(songId);
    return withFileRead(song.path, () => audio.prepare(song));
  });

  // 4.26: the short clip played when a song is clicked in Songs
  handle('audio:preview', async (songId) => {
    const song = requireSong(songId);
    return withFileRead(song.path, () => audio.preparePreview(song));
  });

  // your own parts come after the song's (they never replace one)
  handle('tab:list', async (songId) => pieceOf(songId) ? [{ id: 'piece', type: 'lead', name: 'Piano', bonus: false }] : riffOf(songId) ? (await parts.arrangements(RIFFS)).filter((a) => a.id === `mine:${riffOf(songId).id}`).map((a) => ({ ...a, bonus: false })) : [...tabs.list(requireSong(songId)), ...(await parts.arrangements(songId).catch(() => []))]);
  handle('tab:vocals', (songId) => {
    if (riffOf(songId) || pieceOf(songId)) return null;
    const song = requireSong(songId);
    return withFileRead(song.path, () => tabs.vocals(song));
  });
  // 4.19: how hard a set of words and notes is to sing (the real notes, once a song has been checked against its singer)
  handle('tab:vocalDiff', (lyrics) => vocalDifficulty(Array.isArray(lyrics) ? lyrics.slice(0, 20000) : []));
  handle('tab:load', (songId, arrId) => {
    if (pieceOf(songId)) return pieces.tab(pieceOf(songId));
    const song = requireSong(songId);
    if (riffOf(songId)) return parts.tab(RIFFS, `mine:${riffOf(songId).id}`);
    if (String(arrId || '').startsWith('mine:')) return parts.tab(songId, arrId);
    return withFileRead(song.path, () => tabs.load(song, arrId ? String(arrId) : null));
  });

  // 4.61: sheet music for the piano (pieces.js)
  handle('pieces:list', () => pieces.list());
  handle('pieces:get', (id) => pieces.get(String(id)));
  handle('pieces:import', async (paths) => {
    let files = Array.isArray(paths) ? paths.map(String) : null;
    if (!files) {
      const r = await dialog.showOpenDialog(win, {
        title: 'Add sheet music',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Sheet music (MIDI, MusicXML)', extensions: ['mid', 'midi', 'kar', 'mxl', 'musicxml', 'xml'] }],
      });
      if (r.canceled) return null;
      files = r.filePaths;
    }
    return pieces.import(files);
  });
  handle('pieces:edit', (id, patch) => pieces.edit(String(id), patch || {}));
  handle('pieces:remove', (id) => pieces.remove(String(id)));
  handle('pieces:favourite', (id, on) => pieces.favourite(String(id), !!on));
  handle('pieces:played', (id, r) => pieces.played(String(id), r || null));
  handle('pieces:watch', () => pieces.watch());

  handle('stems:status', (songId) => stems.status(library.get(songId)));
  handle('stems:request', (songIds, opts) => stems.request(songIds, opts || {}));
  handle('stems:prioritize', (songId, opts) => stems.prioritize(songId, opts || {}));
  handle('stems:ahead', (songId) => stems.ahead(songId));
  // 4.66: with a guitar in your hands nobody touches the mouse, and Windows switched the screen off (and the speakers
  // in it) in the middle of a song. While a song plays the screen stays on; paused, Windows does as it's set.
  let awake = null;
  handle('stems:playing', (on) => {
    if (on && awake === null) awake = powerSaveBlocker.start('prevent-display-sleep');
    else if (!on && awake !== null) awake = (powerSaveBlocker.stop(awake), null);
    stems.setPlaying(on);
    drumParts.setPlaying(on || !!stems.current);
  });
  handle('stems:note', (text) => log(`Stems: ${String(text).slice(0, 300)}`));
  handle('stems:cancel', (songId) => stems.cancel(songId));
  handle('stems:remove', (songId) => stems.remove(library.get(songId)));
  handle('stems:queue', () => stems.queueInfo());
  // Stem storage formats (Stagehand 3): the page compresses, we store.
  handle('stems:store', (songId, model, name, ext, bytes) => stems.storeFile(library.get(songId), model, name, ext, bytes));
  handle('stems:finish', (songId, model, format) => stems.finishFormat(library.get(songId), model, format));
  handle('stems:upgrade', (songId) => stems.upgrade(songId)); // 4.19: a cleaner singer for a song already split
  handle('stems:upgradeCancel', (songId) => stems.cancelUpgrade(songId));
  handle('stems:formats', () => stems.formats(library.snapshot().songs));

  handle('engine:status', async (refresh) => {
    if (refresh) await tools.detectGpus({ refresh: true });
    return tools.engineStatus({ refresh: !!refresh });
  });
  handle('engine:gpu', () => tools.chooseVariant('auto'));
  handle('engine:setup', (opts) => tools.setupEngine(opts || {}, (p) => send('engine:progress', p)));
  handle('engine:cancel', () => tools.cancelSetup());
  handle('engine:remove', () => tools.removeEngine());

  // how the songs in your library are played on the neck (waysbook.js)
  handle('ways:get', () => waysBook.get());
  // finished piano parts, kept (savedparts.js)
  handle('pianoparts:list', () => savedParts.list());
  handle('pianoparts:get', (songId, kind) => savedParts.get(String(songId), String(kind)));
  handle('pianoparts:put', (songId, kind, rev, value) => savedParts.put(String(songId), String(kind), rev, value));
  // a song's drum part, read off its drums stem (drumparts.js); kept with the piano parts
  // A chart a player made for it comes first (drumcharts.js, core/drumlay.js): ready in seconds, nothing split or read.
  // Only a song without one is read; a chart that fits only in places is then laid onto what was read (core/drumfit.js)
  handle('drumparts:chart', async (songId) => {
    const s = library.get(String(songId));
    if (!s) return { part: null, sure: true };
    const sound = async () => {
      const info = await withFileRead(s.path, () => audio.prepare(s));
      return readWavSound(audio.wavPath(info.key));
    };
    const job = drumCharts.write(chartSong(s), sound).catch((err) => (log(`Drum chart: ${err.message}`), { part: null, sure: false }));
    return Promise.race([job, new Promise((go) => setTimeout(go, 15000, { part: null, sure: false }))]); // (a slow site never holds the song up)
  });
  handle('drumparts:write', async (songId, sound) => {
    const s = library.get(String(songId));
    // the charts that couldn't be told to fit on the whole song get a second try on its drums alone, before anything is read
    const online = !!(s && sound && sound.online !== false);
    if (online) {
      const pcm = new Int16Array(sound.pcm instanceof ArrayBuffer ? sound.pcm : new Uint8Array(sound.pcm).slice().buffer);
      const look = drumCharts.write(chartSong(s), async () => ({ pcm, rate: sound.rate })).catch(() => null);
      const got = await Promise.race([look, new Promise((go) => setTimeout(go, 15000, null))]);
      if (got && got.part) return got.part;
    }
    const charts = online ? drumCharts.open(chartSong(s)).catch(() => []) : Promise.resolve([]);
    const part = await drumParts.write(String(songId), sound || {});
    const found = await Promise.race([charts, new Promise((go) => setTimeout(go, 20000, []))]); // (a slow site never holds the song up)
    return DrumCharts.lay(part, found);
  });
  // all of them at once, from the Drums page (the user picks which songs)
  handle('drumcharts:overview', () => drumCharts.overview(Object.values(library.data.songs).map(chartSong)));
  handle('drumcharts:grab', (songIds) => drumCharts.grab((Array.isArray(songIds) ? songIds : []).map((id) => library.get(String(id))).filter(Boolean).map(chartSong)));
  handle('drumcharts:stop', () => drumCharts.stop());
  handle('drumparts:status', (songId) => drumParts.status(String(songId)));
  handle('drumparts:cancel', (songId) => drumParts.cancel(String(songId)));
  handle('singer:status', () => tools.singerStatus());
  handle('singer:get', () => tools.getSinger((p) => send('singer:progress', p)));
  handle('singer:remove', () => tools.removeSinger());
  handle('tools:vgmstream', () => ({ path: tools.vgmstreamPath() }));
  handle('tools:installVgmstream', () => tools.installVgmstream((p) => send('tools:progress', p)));

  // 4.16: the Quest companion (Settings › Quest headset)
  handle('companion:status', () => companion.status());
  handle('companion:setOn', (on) => companion.setOn(!!on));
  handle('companion:forget', (id) => companion.forget(String(id || '')));
  handle('companion:newCode', () => companion.newCode());
  handle('companion:tryCode', (id) => companion.tryCode(String(id || '')));
  handle('companion:askVr', () => companion.askVr());
  handle('companion:allowFirewall', () => companion.allowFirewall()); // 4.18: asks Windows (one prompt) to let the headset in
  handle('questapp:status', () => questApp.status());
  handle('questapp:install', () => questApp.install());
  handle('questapp:cancel', () => questApp.cancel());
  ipcMain.on('companion:state', (_e, st) => companion && companion.pushState(st));
  ipcMain.on('companion:chart', (_e, ch) => companion && companion.pushChart(ch));
  ipcMain.on('companion:audio', (_e, a) => companion && companion.pushAudio(a));
  ipcMain.on('companion:live', (_e, m) => companion && companion.pushLive(m));

  handle('settings:get', () => settings.get());
  handle('settings:set', (patch) => {
    const before = settings.get().stems.model;
    const s = settings.set(patch || {});
    if (patch && patch.engine && 'python' in patch.engine) tools._engineStatus = null;
    if (patch && patch.stems && 'device' in patch.stems) send('engine:changed');
    if (s.stems.model !== before) send('stems:model', s.stems.model);
    return s;
  });

  handle('rs:read', () => rsprofiles.read());
  handle('rs:gameDir', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Find your Rocksmith 2014 folder', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths.length) return null;
    const d = r.filePaths[0];
    if (!fs.existsSync(path.join(d, 'Rocksmith2014.exe')) && !fs.existsSync(path.join(d, 'cache.psarc'))) {
      throw new Error('That folder doesn’t contain Rocksmith2014.exe. Pick the folder the game is installed in.');
    }
    settings.set({ rocksmith: { gameDir: d } });
    // 4.11: songs whose audio wasn't found get another look now that the folder is known
    try {
      await finder.reset();
      const again = library.forgetAudioSearch();
      if (again.length) send('library:songs', again.map(withStems));
      finder.index().catch((err) => log(`Audio search: ${err.message}`));
      log(`Rocksmith folder set to ${d}; ${again.length} song(s) will look for their audio again`);
    } catch (err) {
      log(`Audio search reset failed: ${err.message}`);
    }
    return rsprofiles.read();
  });

  // Discover: MusicBrainz search, artist pages, collection gaps, wanted songs.
  handle('discover:search', (q) => discover.search(String(q || '').slice(0, 200)));
  handle('discover:hear', (song) => hearIt.find(song || {}));
  handle('discover:hearClip', (url) => hearIt.clip(String(url || '').slice(0, 2000)));
  handle('discover:recent', () => discover.data.recent);
  handle('discover:clearRecent', () => {
    discover.data.recent = [];
    discover.saveSoon();
  });
  handle('discover:artist', (opts = {}) => discover.artist({ id: opts.id ? String(opts.id) : null, name: opts.name ? String(opts.name) : '', fresh: !!opts.fresh }));
  handle('discover:gaps', () => discover.gaps());
  handle('discover:checkGaps', (opts = {}) => discover.checkGaps({ keys: Array.isArray(opts.keys) ? opts.keys.map(String) : null, fresh: !!opts.fresh }));
  handle('discover:cancelGaps', () => discover.cancelGaps());
  handle('discover:wanted', () => discover.wanted());
  handle('discover:addWanted', (items) => discover.addWanted(Array.isArray(items) ? items.slice(0, 2000) : []));
  handle('discover:removeWanted', (ids) => discover.removeWanted(Array.isArray(ids) ? ids.map(String) : []));
  handle('discover:clearFound', () => discover.clearFound());
  // 4.25: Not available / Official DLC / back to Wanted; official DLC and asking for it; CustomsForge's updates
  handle('discover:setStatus', (o = {}) => discover.setStatus(Array.isArray(o.ids) ? o.ids.map(String).slice(0, 5000) : [], String(o.status || '')));
  handle('discover:official', () => discover.official());
  // 4.26: Collection gaps' missing songs (search them, get them in one go)
  handle('discover:gapSongs', (o = {}) => discover.gapSongs({ keys: Array.isArray(o.keys) ? o.keys.map(String).slice(0, 2000) : null, query: String(o.query || '').slice(0, 200) }));
  handle('discover:requestOfficial', (req = {}) =>
    discover.requestOfficial(
      { all: !!req.all, songs: Array.isArray(req.songs) ? req.songs.slice(0, 1000) : [], contact: String(req.contact || ''), note: String(req.note || '') },
      { name: (room && room.data && room.data.name) || '', version: app.getVersion() }
    )
  );
  handle('discover:updates', () => discover.updates());
  handle('discover:clearUpdates', (keys) => discover.clearUpdates(Array.isArray(keys) ? keys.map(String) : []));
  handle('discover:copy', (text) => clipboard.writeText(String(text || '').slice(0, 20000)));
  // 4.12: the song finder (finder.js): CustomsForge in a Stagehand window that types the wanted
  // song into its search box when you press Find, and takes what you download into your library
  // 4.25: it also reads the results you're looking at and the Updated CDLC list, drops pop-ups and ads
  const theFinder = () => {
    if (!songFinder) {
      const { createFinder } = require('./services/finder');
      const testSite = process.env.STAGEHAND_FINDER_URL || null; // (tests: a pretend site)
      songFinder = createFinder({
        parent: () => win,
        icon: ICON,
        stagingDir: D.staging,
        downloadsDir: () => process.env.STAGEHAND_DOWNLOADS || app.getPath('downloads'),
        importFiles: (paths) => importer.importFiles(paths, { origin: 'finder' }),
        onEvent: (e) => {
          if (e && e.type === 'updates') {
            try {
              if (discover && discover.setUpdates) discover.setUpdates(e.rows);
            } catch (err) {
              log(`Finder: keeping updates: ${err.message}`);
            }
          }
          send('finder:event', e);
        },
        prefs: { get: () => settings.get().finder || {}, set: (p) => settings.set({ finder: p }) },
        // only ever for a press of "Open in my browser" or "My browser" (tests: noted, not opened)
        openExternal: (u) => {
          if (process.env.STAGEHAND_NO_EXTERNAL) (global.__stagehandOpenedExternal = global.__stagehandOpenedExternal || []).push(u);
          else shell.openExternal(u);
        },
        clipboard,
        log,
        home: testSite || undefined,
        extraHosts: testSite ? [new URL(testSite).host] : [],
      });
      if (testSite) global.__stagehandFinder = songFinder; // (tests: what was stopped)
    }
    return songFinder;
  };
  handle('finder:open', (item) => theFinder().open(item || null));
  handle('finder:done', (summary = {}) => (songFinder ? songFinder.done({ title: String((summary && summary.title) || ''), text: String((summary && summary.text) || '') }) : { open: false }));
  handle('finder:updates', () => theFinder().updates());
  handle('discover:customsforge', (opts = {}) => {
    // In your own browser: Stagehand copies the search and opens the site. (4.12: the song
    // finder, above, is the usual way; it never reads the site or downloads by itself either.)
    if (opts.text) clipboard.writeText(String(opts.text).slice(0, 300));
    const url = opts.page === 'artists' ? `${IGNITION}artist` : IGNITION;
    if (opts.open !== false && !process.env.STAGEHAND_NO_EXTERNAL) shell.openExternal(url);
    return { url, copied: opts.text ? String(opts.text).slice(0, 300) : null };
  });

  handle('import:status', () => importer.status());
  handle('import:configure', (patch) => importer.configure(patch || {}));
  handle('import:files', async (paths) => {
    let files = Array.isArray(paths) ? paths.map(String) : null;
    if (!files) {
      const r = await dialog.showOpenDialog(win, {
        title: 'Import Rocksmith songs',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Rocksmith songs', extensions: ['psarc', 'zip'] }],
      });
      if (r.canceled || !r.filePaths.length) return null;
      files = r.filePaths;
    }
    // 3.13: a dropped folder brings in every song inside it (and its folders, a few levels down)
    const out = [];
    const walk = async (p, depth) => {
      let st;
      try {
        st = await fsp.stat(p);
      } catch (_) {
        return;
      }
      if (st.isDirectory()) {
        if (depth > 4 || out.length > 5000) return;
        let names = [];
        try {
          names = await fsp.readdir(p);
        } catch (_) {
          return;
        }
        for (const n of names) if (!n.startsWith('.')) await walk(path.join(p, n), depth + 1);
      } else if (/\.(psarc|zip)$/i.test(p)) out.push(p);
    };
    for (const f of files) await walk(f, 0);
    if (!out.length) return [];
    return importer.importFiles(out, { origin: Array.isArray(paths) ? 'drop' : 'manual' });
  });
  handle('import:waiting', (paths) => importer.importWaiting(Array.isArray(paths) ? paths.map(String) : null));
  handle('import:undo', (id) => importer.undo(String(id)));
  handle('import:retryLists', () => importer.flushLists());
  handle('import:clearHistory', () => importer.clearHistory());
  // 4.1.2 Getting started: ready for songs in one go. Without Rocksmith (or a folder
  // already chosen), new songs had nowhere to go: make "Stagehand Songs" in Music, use
  // it as a library folder and as where new songs go, and watch Downloads.
  handle('guide:readySongs', async () => {
    let made = null;
    if (!(await importer.target())) {
      let base;
      try { base = app.getPath('music'); } catch (_) { base = app.getPath('documents'); }
      made = path.join(base, 'Stagehand Songs');
      await fsp.mkdir(made, { recursive: true });
      await library.addFolder(made);
      await importer.configure({ target: made });
    }
    const st = await importer.configure({ watch: true });
    return { ...st, made };
  });
  handle('import:pickFolder', async (which) => {
    const r = await dialog.showOpenDialog(win, {
      title: which === 'target' ? 'Where should imported songs go?' : 'Which folder do your downloads go to?',
      properties: ['openDirectory'],
    });
    if (r.canceled || !r.filePaths.length) return null;
    return importer.configure(which === 'target' ? { target: r.filePaths[0] } : { watchDir: r.filePaths[0] });
  });

  handle('organize:preview', (opts) => organizer.plan(opts));
  handle('organize:apply', async (items) => {
    for (const it of items) library.paused.add(norm(it.from));
    try {
      const r = await organizer.apply(items);
      send('library:reset');
      return r;
    } finally {
      for (const it of items) library.paused.delete(norm(it.from));
    }
  });
  handle('organize:undo', async () => {
    const r = await organizer.undo();
    send('library:reset');
    return r;
  });
  handle('organize:last', () => organizer.lastBatch());

  handle('shell:showItem', (p) => shell.showItemInFolder(p));
  handle('shell:openPath', (p) => shell.openPath(p));
  handle('shell:openExternal', (url) => {
    if (!/^https:\/\//.test(url)) throw new Error('Only web links can be opened');
    return shell.openExternal(url);
  });
  handle('dialog:pickFile', async (opts = {}) => {
    const r = await dialog.showOpenDialog(win, { title: opts.title || 'Choose a file', properties: ['openFile'], filters: opts.filters });
    return r.canceled ? null : r.filePaths[0];
  });

  handle('cache:info', async () => ({
    audio: await dirSize(D.audio),
    stems: await dirSize(D.stems),
    art: await dirSize(D.art),
    backups: await dirSize(D.backups),
    engine: await dirSize(D.engine),
    singer: (await tools.singerStatus()).size,
    pianoparts: await dirSize(D.pianoParts),
    parts: await dirSize(D.parts),
  }));
  handle('cache:clear', async (which) => {
    if (which === 'audio') await audio.clear();
    else if (which === 'stems') await stems.clearAll();
    else if (which === 'pianoparts') await savedParts.clear();
    else if (which === 'art') await fsp.rm(D.art, { recursive: true, force: true });
    else throw new Error('Unknown cache');
  });
}

// ------------------------------------------------------------------ boot --
app.on('second-instance', () => {
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    // (opening Stagehand again brings back a window that never showed, or that sits off every screen)
    if (!win.isVisible()) win.show();
    const b = win.getBounds();
    if (!screen.getAllDisplays().some((d) => { const a = d.workArea; return b.x < a.x + a.width - 40 && b.x + b.width > a.x + 40 && b.y < a.y + a.height - 40 && b.y + b.height > a.y; })) win.center();
    win.focus();
  }
});

// 4.18: on a laptop with two graphics cards, draw on the fast one (the highway and the moving backgrounds)
app.commandLine.appendSwitch('force_high_performance_gpu');

// 4.24: Settings › Look and screen › Screen flicker fix, read before the window is made (it needs a restart).
// 'layers': Windows draws the window as one picture instead of moving parts of it on and off the graphics
// card's fast path (a known cause of flashes when a menu or panel covers a moving picture). The graphics
// card still draws everything. 'basic': no graphics card for the window at all (a last test: slower).
const FLICKER_FIX = (() => {
  try {
    const f = path.join(makeDirs().roaming, 'settings.json');
    const v = ((JSON.parse(fs.readFileSync(f, 'utf8')) || {}).display || {}).flickerFix;
    return v === 'layers' || v === 'basic' ? v : 'off';
  } catch (_) {
    return 'off';
  }
})();
if (FLICKER_FIX === 'layers') {
  app.commandLine.appendSwitch('disable-direct-composition');
  app.commandLine.appendSwitch('disable-direct-composition-video-overlays');
} else if (FLICKER_FIX === 'basic') app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  if (!gotLock) return; // a second copy never starts the sound engine (it would end the first one's)
  if (IS_WIN) app.setAppUserModelId(APP_ID);
  Menu.setApplicationMenu(null);
  D = makeDirs();
  for (const d of Object.values(D)) await fsp.mkdir(d, { recursive: true });

  settings = new Settings(path.join(D.roaming, 'settings.json'));
  await settings.load();
  library = new Library(path.join(D.roaming, 'library.json'));
  await library.load();
  library.on('log', log);
  // Chromium's network stack honours system proxies; Node's fetch is the fallback.
  const fetchImpl = async (url, opts) => {
    try {
      const r = await net.fetch(url, opts);
      if (r.ok) return r;
      log(`net.fetch ${url} answered ${r.status}, retrying with Node fetch`);
    } catch (err) {
      log(`net.fetch ${url} failed (${err.message}), retrying with Node fetch`);
    }
    return fetch(url, opts);
  };
  tools = new Tools({ toolsDir: D.tools, engineDir: D.engine, settings, fetchImpl, engineScript: ENGINE_SCRIPT });
  tools._log = log;
  finder = new AudioFinder({
    cacheFile: path.join(D.local, 'Cache', 'audio-index.json'),
    gameDir: () => (rsprofiles ? rsprofiles.gameDir() : null),
    folders: () => library.data.folders.map((f) => f.path),
    log,
    // 4.11: the first look through a big Rocksmith folder takes a moment: say how far it is
    onProgress: (p) => (p.done === p.total || p.done % 8 === 1) && send('audio:search', { state: 'indexing', done: p.done, total: p.total }),
  });
  audio = new AudioService({ cacheDir: D.audio, tools, library, settings, finder, onSong: (s) => send('library:songs', [withStems(s)]), onSearch: (p) => send('audio:search', { state: p.state, songId: p.song.id }), log });
  stems = new StemService({ stemsDir: D.stems, audio, tools, settings, library, engineScript: ENGINE_SCRIPT, log });
  savedParts = new SavedParts({ dir: D.pianoParts, library, log });
  drumParts = new DrumParts({ tools, settings, dir: D.drumWork, script: DRUMS_SCRIPT, log });
  await stems.startup();
  art = new ArtService({ cacheDir: D.art });
  tabs = new TabService({ log });
  waysBook = new WaysBook({
    file: path.join(D.local, 'Cache', 'how-songs-are-played.json'),
    songs: () => Object.values(library.data.songs || {}),
    parts: (song) => tabs.list(song),
    read: (song, id) => withFileRead(song.path, () => tabs.notes(song, id)),
    quiet: () => !stems.playing && !stems.current && !(rigAudio && rigAudio.inUse()), // never while a song plays or is being split, or you play
    slow: () => rigAudio && rigAudio.state !== 'idle', // your guitar's on: further apart
    log,
  });
  rigAudio = new RigAudio({ log, appRoot: path.join(__dirname, '..', '..') });
  toneStore = new ToneStore(path.join(D.roaming, 'tones.json'));
  await toneStore.load();
  multiFxStore = new MultiFxStore(path.join(D.roaming, 'multifx.json'));
  await multiFxStore.load();
  toneIndex = new ToneIndex({ file: path.join(D.local, 'Cache', 'tone-index.json'), log });
  // 4.5: a backup of your career files once a day, before anything reads (or migrates) them
  careerBackups = new CareerBackups({ dataDir: D.roaming, dir: path.join(D.local, 'Backups', 'Career'), version: app.getVersion(), log });
  await careerBackups.auto().catch((e) => log(`Career backup failed: ${e.message}`));
  stats = new Stats(path.join(D.roaming, 'stats.json'), { backups: careerBackups, log });
  await stats.load();
  if (stats.recovered) log(`Your practice history couldn’t be read and was ${stats.recovered.from ? `recovered from the backup ${stats.recovered.from}` : 'started fresh'}; the damaged file is kept as ${path.basename(stats.recovered.corrupt)}`);
  // 4.4: points and levels, worked out from your playing, what you've tried and new songs
  levels = new Levels({
    file: path.join(D.roaming, 'levels.json'),
    sessions: () => stats.data.sessions,
    added: () => Object.values((library.data && library.data.songs) || {}).map((s) => s.addedAt).filter(Number.isFinite),
    songs: () => (library.data && library.data.songs) || {}, // for artists and the song of the week
    backups: careerBackups,
    log,
  });
  await levels.load().catch((e) => log(`Levels failed to load: ${e.message}`));
  takes = new Takes(D.takes);
  parts = new Parts(D.parts, { log });
  pieces = new Pieces({ dir: D.pieces, dataDir: path.join(__dirname, 'data', 'pieces'), downloads: () => app.getPath('downloads'), log });
  pieces.on('added', (r) => send('pieces:added', r));
  clipSessions = new ClipSessions({ tempRoot: app.getPath('temp') });
  captures = new Captures({
    dir: D.captures,
    fetchImpl: (url, opts) => net.fetch(url, opts).catch(() => fetch(url, opts)),
    // TONE3000 in a small window of ours: no stray browser tab, closes itself when TONE3000 sends you back
    openAuth: process.env.STAGEHAND_T3K_OPEN ? null : (url, redirect) => openTone3000(url, redirect),
    // tests stand in for the browser by following the sign-in page's redirect themselves
    openExternal: (url) => (process.env.STAGEHAND_T3K_OPEN === 'fetch' ? fetch(url).then(() => true) : shell.openExternal(url)),
    focus: () => {
      if (win && !win.isDestroyed()) {
        if (win.isMinimized()) win.restore();
        win.focus();
      }
    },
    safeStorage,
    log,
  });
  await captures.load().catch((e) => log(`Captures failed to load: ${e.message}`));
  // Chromium's network stack first: it uses Windows' proxy settings (work and school networks); Node's as a fallback
  room = new GreenRoom({
    file: path.join(D.roaming, 'greenroom.json'),
    oldFile: path.join(D.roaming, 'friends.json'), // 4.1–4.2: only the name it had is offered
    level: () => levels.state().level,
    fetchImpl: (url, opts) => net.fetch(url, opts).catch((err) => (opts && opts.signal && opts.signal.aborted ? Promise.reject(err) : fetch(url, opts))),
    listClips: async () => (await takes.list()).filter((t) => t.kind === 'video' || t.kind === 'audio'),
    safeStorage,
    log,
  });
  await room.load().catch((e) => log(`Backstage failed to load: ${e.message}`));
  room.on('change', (st) => send('room:change', st));
  room.on('offer', (o) => send('room:offer', o));
  room.on('message', (m) => send('room:message', m));
  // 4.1.4: updates from GitHub releases: checked a little after start and every 6 hours
  const { Updates } = require('./services/updates');
  // (tests only: STAGEHAND_UPDATES_API points at a pretend GitHub; STAGEHAND_UPDATES_MARK records the Setup run instead of running it)
  const testApi = process.env.STAGEHAND_UPDATES_API;
  const testMark = process.env.STAGEHAND_UPDATES_MARK;
  updates = new Updates({
    current: app.getVersion(),
    dir: path.join(D.local, 'Updates'),
    fetchImpl: (url, opts) => {
      const u = testApi ? url.replace('https://api.github.com', testApi) : url;
      return net.fetch(u, opts).catch(() => fetch(u, opts));
    },
    log,
    ...(testMark ? { platform: 'win32', spawnImpl: (file, args) => (fs.writeFileSync(testMark, JSON.stringify({ file, args })), { unref() {} }) } : {}),
  });
  updates.on('change', (st) => send('updates:change', st));
  const autoCheck = () => settings.get().updates.check !== false && updates.check().then(() => updates.tidy());
  setTimeout(autoCheck, 8000);
  setInterval(autoCheck, 6 * 3600 * 1000).unref();
  captures.on('change', (st) => send('captures:change', st));
  organizer = new Organizer({ library, logFile: path.join(D.roaming, 'organize-log.json') });
  rsprofiles = new RsProfiles({ settings, backupDir: D.profileBackups, log, libraryFolders: () => library.data.folders.map((f) => f.path) });
  const userAgent = `Stagehand/${app.getVersion()} ( Rocksmith library manager for Windows )`;
  // MusicBrainz counts every request, so only retry with Node's fetch when Chromium's
  // network stack itself failed (no answer, or a proxy refusal), never on 503 "slow down".
  const politeFetch = async (url, opts) => {
    try {
      const r = await net.fetch(url, opts);
      if (r.status !== 403 && r.status !== 407) return r;
    } catch (_) {}
    return fetch(url, opts);
  };
  mb = new MusicBrainz({ cacheDir: D.musicbrainz, fetchImpl: politeFetch, userAgent, log });
  covers = new Covers({ dir: D.covers, fetchImpl: politeFetch, userAgent, log });
  hearIt = new HearIt({ fetchImpl: politeFetch, userAgent, log });
  discover = new Discover({ file: path.join(D.roaming, 'discover.json'), mb, library, log, official: officialList });
  artistTags = new ArtistTags({ file: path.join(D.roaming, 'artist-tags.json'), mb, log });
  artistTags.load().catch(() => {});
  await discover.load();
  // 4.25: a song request kept while offline goes out by itself: soon after start, then every 20 minutes
  {
    const retry = () => discover.retryRequests().catch((e) => log(`Song request retry: ${e.message}`));
    const t1 = setTimeout(retry, 30000);
    const t2 = setInterval(retry, 20 * 60 * 1000);
    if (t1.unref) t1.unref();
    if (t2.unref) t2.unref();
  }
  importer = new Importer({
    file: path.join(D.roaming, 'imports.json'),
    settings,
    library,
    discover,
    rsprofiles,
    stagingDir: D.staging,
    replacedDir: D.replaced,
    defaultWatchDir: process.env.STAGEHAND_DOWNLOADS || app.getPath('downloads'),
    trash: process.env.STAGEHAND_HOME ? (p) => fsp.unlink(p) : (p) => shell.trashItem(p),
    log,
  });
  await importer.load();
  discover.on('progress', (p) => send('discover:progress', p));
  discover.on('gaps', (g) => send('discover:gaps', g));
  importer.on('update', (st) => send('import:update', st));
  importer.on('imported', (r) => send('import:done', r));
  importer.on('songs', (songs) => {
    if (songs.length) send('library:songs', songs.map(withStems));
    send('library:reset'); // an update or undo also removed records
  });
  importer.on('lists', () => send('rocksmith:changed'));

  let resetTimer = null;
  library.on('reset', () => {
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => send('library:reset'), 60);
  });
  library.on('scan', (p) => {
    send('scan:progress', p);
    if (p.state === 'done') setTimeout(() => waysBook.start(), 20000);
    // 4.0.3: songs without their own audio (paid DLC): get the audio search ready in the background
    if (p.state === 'done' && Object.values(library.data.songs).some((s) => !s.audioEntry && !s.audioFrom)) {
      setTimeout(() => finder.index().catch((err) => log(`Audio search: ${err.message}`)), 3000);
    }
  });
  drumCharts = new DrumCharts({ dir: D.drumCharts, log });
  drumParts.on('update', (p) => send('drumparts:update', p));
  drumCharts.on('update', (job) => send('drumcharts:update', job));
  stems.on('update', (p) => send('stems:update', p));
  // 4.74: a split has the PC to itself: reading another song's drums goes gently meanwhile
  stems.on('busy', (on) => drumParts.setPlaying(on || !!stems.playing));
  stems.on('done', (p) => send('stems:done', p));
  stems.on('upgrade', (p) => send('stems:upgrade', p));

  protocol.handle('stagehand', (req) =>
    serve(req).catch((err) => {
      log(`protocol error ${req.url}: ${err.message}`);
      return new Response('Error', { status: 500 });
    })
  );
  // 4.16: the Quest companion; listens on the network only if you switched it on
  companion = new Companion({
    dir: path.join(D.roaming, 'Quest'),
    settings,
    library: { songs: () => Object.values(library.data.songs || {}), get: (id) => library.get(id) },
    staticDir: path.join(__dirname, '..', 'companion'),
    rendererDir: RENDERER,
    artFile: (song, size) => art.file(song, size),
    version: app.getVersion(),
    log,
  });
  companion.on('status', (st) => send('companion:status', st));
  companion.on('cmd', (c) => send('companion:cmd', c));
  companion.startup();
  questApp = new QuestApp({ dir: path.join(D.tools, 'quest-app'), companion, version: app.getVersion(), log, fetchImpl: (url, opts) => net.fetch(url, opts) });
  questApp.on('status', (st) => send('questapp:status', st));
  registerIpc();
  createWindow();
  library.watch();
  setTimeout(() => library.scan(), 800);
  setTimeout(() => importer.start().catch((e) => log(`Import watcher failed: ${e.message}`)), 1500);
  // the old Pop2Piano add-on is gone: its download and covers are cleared away, if they're still there
  setTimeout(() => {
    const old = path.join(D.local, 'PianoCover');
    if (!fs.existsSync(old)) return;
    fsp.rm(old, { recursive: true, force: true }).then(() => log('Deleted the old Pop2Piano folder'), (e) => log(`Couldn’t delete the old Pop2Piano folder: ${e.message}`));
  }, 20000);
});

let flushed = false;
app.on('before-quit', async (e) => {
  if (flushed) return;
  e.preventDefault();
  flushed = true;
  // If saving or cleaning up hangs, the app still ends (saves that finish normally are done well before).
  const hard = setTimeout(() => {
    try {
      killTracked();
    } catch (_) {}
    app.exit(0);
  }, 5000);
  try {
    library.close();
    const helperGone = rigAudio ? rigAudio.quit() : null;
    if (companion) companion.stop().catch(() => {});
    const questGone = questApp ? questApp.quit() : null;
    importer.stop();
    if (pieces) pieces.stop();
    discover.cancelGaps();
    stems.stopAll();
    drumParts.stopAll();
    killTracked();
    // every save gets to finish even if one fails (one failing used to let the app close on the others)
    const ends = await Promise.allSettled([helperGone, questGone, room ? room.close() : null, library.save(), settings.save(), waysBook ? waysBook.stop() : null, discover.save(), importer.save(), toneStore.flush(), multiFxStore ? multiFxStore.flush() : null, stats.flush(), pieces ? pieces.saving : null, toneIndex ? toneIndex.flush() : null]);
    for (const e of ends) if (e.status === 'rejected') log(`Saving on quit: ${e.reason && e.reason.message}`);
  } catch (_) {}
  clearTimeout(hard);
  app.quit();
});

app.on('window-all-closed', () => app.quit());
