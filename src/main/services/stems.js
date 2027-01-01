'use strict';
/**
 * Stem separation queue. One job runs at a time (it uses the whole GPU/CPU);
 * results are cached per audio hash and model so they survive edits/renames.
 *
 * Each song gets its own engine (4.4.0 kept one open between songs; on Windows it
 * could hang and nothing split, so 4.4.1 went back to this). Stopping a split ends
 * the engine with everything it started: on Windows a venv's python.exe starts the
 * real Python as a child, and killing only the first left splits running unseen.
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');

const MODELS = {
  htdemucs_6s: { label: '6 stems: guitar, bass, drums, vocals, piano, other', stems: ['guitar', 'bass', 'drums', 'vocals', 'piano', 'other'] },
  // 4.19: a model made just for voices takes the singer out first, then the 6-stem model splits the rest
  singer_6s: { label: '6 stems with a cleaner singer (much slower)', stems: ['guitar', 'bass', 'drums', 'vocals', 'piano', 'other'] },
  htdemucs_ft: { label: '4 stems, highest quality (slower)', stems: ['bass', 'drums', 'vocals', 'other'] },
  htdemucs: { label: '4 stems, fast', stems: ['bass', 'drums', 'vocals', 'other'] },
};

const EXT = { wav: 'wav', flac: 'flac', opus192: 'opus', opus128: 'opus', opus256: 'opus' };

const { killTree } = require('./proctree');
// songs split ahead because you picked them in the list: at most this many waiting
const AHEAD_MAX = 3;

const KEY_RE = /^[a-f0-9]{8,40}$/;

/**
 * 4.4: a song's stem folder is named after it, so it can be found in Explorer:
 * "Artist - Title [1a2b3c4d]". The bracket holds the start of the audio key, and the
 * folder's meta.json holds the whole key: that is what the app goes by.
 */
/** The split with the cleaner singer: used whenever a song has it. */
const BETTER = 'singer_6s';

function folderName(song, key) {
  const raw = [song && song.artist, song && song.title].filter(Boolean).join(' - ') || 'Song';
  let n = String(raw)
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90)
    .replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n)) n = `_${n}`;
  return `${n || 'Song'} [${key.slice(0, 8)}]`;
}

class StemService extends EventEmitter {
  constructor({ stemsDir, audio, tools, settings, library, engineScript, log = () => {}}) {
    super();
    this.dir = stemsDir;
    this.audio = audio;
    this.tools = tools;
    this.settings = settings;
    this.library = library;
    this.script = engineScript;
    this.log = log;
    this.queue = [];
    this.current = null;
    this.states = new Map(); // songId -> {state, progress, message}
    this.upgrades = new Map(); // 4.19: songId -> the same, for a cleaner-singer job (the song stays ready meanwhile)
    this.seq = 0;
    this.rates = { cuda: [], cpu: [] }; // past splits: seconds per second of song
    // 4.4: which folder holds each audio key's stems, and what's in them, kept in memory:
    // asking the disk for every song in the library each time grew with the library
    this.index = null; // audio key -> folder name
    this.cache = new Map(); // `${key}/${model}` -> ready info (or null)
    this.busy = new Set(); // keys being written now (not renamed meanwhile)
    this.doneAt = new Map(); // key -> when its split finished (for the storing time)
  }

  // ------------------------------------------------------- folders --
  /** Finds every song's stem folder (once; the index is kept up to date after that). */
  _idx() {
    if (this.index) return this.index;
    this.index = new Map();
    let names = [];
    try {
      names = fs.readdirSync(this.dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    } catch (_) {}
    for (const name of names) {
      if (KEY_RE.test(name)) {
        if (!this.index.has(name)) this.index.set(name, name); // the old layout: the bare key
        continue;
      }
      const m = /\[([a-f0-9]{8})\]$/.exec(name);
      if (!m) continue;
      for (const model of Object.keys(MODELS)) {
        try {
          const meta = JSON.parse(fs.readFileSync(path.join(this.dir, name, model, 'meta.json'), 'utf8'));
          if (meta.key && meta.key.startsWith(m[1])) this.index.set(meta.key, name);
          break;
        } catch (_) {}
      }
    }
    return this.index;
  }

  /** The same index, read without blocking (at start, with many split songs, this took a moment). */
  async _idxAsync() {
    const index = new Map();
    let names = [];
    try {
      names = (await fsp.readdir(this.dir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
    } catch (_) {}
    const metaKey = async (name, key8) => {
      for (const model of Object.keys(MODELS)) {
        try {
          const meta = JSON.parse(await fsp.readFile(path.join(this.dir, name, model, 'meta.json'), 'utf8'));
          return meta.key && meta.key.startsWith(key8) ? meta.key : null;
        } catch (_) {}
      }
      return null;
    };
    for (let i = 0; i < names.length; i += 32) {
      const batch = names.slice(i, i + 32);
      const keys = await Promise.all(
        batch.map((name) => {
          if (KEY_RE.test(name)) return { key: name, bare: true }; // the old layout: the bare key
          const m = /\[([a-f0-9]{8})\]$/.exec(name);
          return m ? metaKey(name, m[1]).then((key) => key && { key }) : null;
        })
      );
      // (as _idx: a named folder wins over an old bare-key one)
      batch.forEach((name, k) => keys[k] && (!keys[k].bare || !index.has(keys[k].key)) && index.set(keys[k].key, name));
    }
    if (!this.index) this.index = index; // (something that looked meanwhile already has one)
    return this.index;
  }

  /** The folder that holds (or will hold) this key's stems. */
  keyDir(key) {
    return path.join(this.dir, this._idx().get(key) || key);
  }

  /** The file behind a stagehand://stems/<key>/<model>/<file> address. */
  fileFor(key, model, file) {
    if (!KEY_RE.test(key) || !MODELS[model]) return null;
    return path.join(this.keyDir(key), model, file);
  }

  _forget(key) {
    for (const m of Object.keys(MODELS)) this.cache.delete(`${key}/${m}`);
  }

  /** Clears every stem (Settings › Storage and add-ons). */
  async clearAll() {
    await fsp.rm(this.dir, { recursive: true, force: true });
    this.index = new Map();
    this.cache.clear();
  }

  model() {
    const m = this.settings.get().stems.model;
    return MODELS[m] ? m : 'htdemucs_6s';
  }

  _readyIn(key, model) {
    if (!key || !this._idx().has(key)) return null; // (no folder: nothing to ask the disk)
    const ck = `${key}/${model}`;
    if (this.cache.has(ck)) return this.cache.get(ck);
    const r = this._readyRead(key, model);
    this.cache.set(ck, r);
    return r;
  }

  _readyRead(key, model) {
    const dir = path.join(this.keyDir(key), model);
    const metaFile = path.join(dir, 'meta.json');
    if (!fs.existsSync(metaFile)) return null;
    try {
      const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
      const ext = EXT[meta.format] || 'wav';
      if (!meta.stems.every((s) => fs.existsSync(path.join(dir, `${s}.${ext}`)))) return null;
      return {
        model,
        format: meta.format || 'wav',
        stems: meta.stems.map((name) => ({ name, url: `stagehand://stems/${key}/${model}/${name}.${ext}` })),
        sampleRate: meta.sampleRate,
        frames: meta.frames,
        createdAt: meta.createdAt,
      };
    } catch (_) {
      return null;
    }
  }

  // ------------------------------------------------ storage formats --
  /** Writes one compressed stem next to the WAVs (the page encodes it). */
  async storeFile(song, model, name, ext, bytes) {
    if (!song || !song.audioKey || !MODELS[model] || !/^[a-z]+$/.test(name) || !['flac', 'opus'].includes(ext)) throw new Error('Bad stem');
    const dir = path.join(this.keyDir(song.audioKey), model);
    if (!fs.existsSync(path.join(dir, 'meta.json'))) throw new Error('No stems for this song');
    const buf = Buffer.from(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
    const f = path.join(dir, `${name}.${ext}`);
    await fsp.writeFile(`${f}.part`, buf);
    await fsp.rename(`${f}.part`, f);
    return buf.length;
  }

  /** Switches a song's stems to a stored format once every stem is there, and deletes the others. */
  async finishFormat(song, model, format) {
    if (!song || !song.audioKey || !MODELS[model] || !EXT[format]) throw new Error('Bad stem format');
    const dir = path.join(this.keyDir(song.audioKey), model);
    const metaFile = path.join(dir, 'meta.json');
    const meta = JSON.parse(await fsp.readFile(metaFile, 'utf8'));
    const ext = EXT[format];
    if (!meta.stems.every((s) => fs.existsSync(path.join(dir, `${s}.${ext}`)))) throw new Error('Some stems are missing in the new format');
    meta.format = format;
    meta.tidy = true; // the old files go at the next start
    await fsp.writeFile(`${metaFile}.part`, JSON.stringify(meta, null, 1));
    await fsp.rename(`${metaFile}.part`, metaFile);
    this._forget(song.audioKey);
    const done = this.doneAt.get(song.audioKey);
    if (done) {
      this.doneAt.delete(song.audioKey);
      this.log(`Stems for ${song.title} stored as ${format} in ${((Date.now() - done) / 1000).toFixed(1)} s`);
    }
    // The old files stay until the next start: a song that's open may still be reading them.
    this.emit('update', { songId: song.id, state: 'ready', ...this._readyIn(song.audioKey, model) });
    return this._readyIn(song.audioKey, model);
  }

  /**
   * At start: once, clear every stem (the user asked to remake them all as
   * FLAC). Then find the stem folders (quick), and tidy up in the background:
   * leftover files from a format switch, unfinished splits, and old folders
   * named by their key get the song's name.
   */
  async startup({ background = true } = {}) {
    const st = this.settings.get().stems || {};
    try {
      if (!st.cleared310) {
        await fsp.rm(this.dir, { recursive: true, force: true });
        await fsp.mkdir(this.dir, { recursive: true });
        this.settings.set({ stems: { cleared310: true, format: 'flac' } });
        this.log('Stems: cleared all stems (3.1 reset)');
        this.index = new Map();
        return;
      }
      // splits that never finished (the app closed, or the PC stopped)
      await fsp.rm(path.join(this.dir, '.work'), { recursive: true, force: true });
      this.index = null;
      await this._idxAsync();
    } catch (err) {
      this.log(`Stems: start failed: ${err.message}`);
    }
    const tidy = () => this.tidy().catch((err) => this.log(`Stems: tidying failed: ${err.message}`));
    if (background) this.tidying = new Promise((r) => setTimeout(r, 4000)).then(tidy);
    else await tidy();
  }

  /** The background part of startup (one folder at a time, never in the way of a split). */
  async tidy() {
    const st = this.settings.get().stems || {};
    const all = !st.tidied44; // once: look everywhere (older versions left files from format switches)
    const byKey = new Map();
    const songs = (this.library && this.library.data && this.library.data.songs) || {};
    for (const s of Object.values(songs)) if (s && s.audioKey && !byKey.has(s.audioKey)) byKey.set(s.audioKey, s);
    const t0 = Date.now();
    let renamed = 0;
    for (const [key, name] of [...this._idx()]) {
      if (this.busy.has(key)) continue;
      let dir = path.join(this.dir, name);
      try {
        const song = byKey.get(key);
        if (all) for (const f of await fsp.readdir(dir)) if (f.endsWith('.work')) await fsp.rm(path.join(dir, f), { recursive: true, force: true }); // (where older versions kept them)
        for (const model of Object.keys(MODELS)) {
          const mdir = path.join(dir, model);
          const metaFile = path.join(mdir, 'meta.json');
          let meta;
          try {
            meta = JSON.parse(await fsp.readFile(metaFile, 'utf8'));
          } catch (_) {
            continue;
          }
          this._learn(meta);
          let changed = false;
          if ((all || meta.tidy) && Array.isArray(meta.stems)) {
            const ext = EXT[meta.format] || 'wav';
            if (meta.stems.every((s) => fs.existsSync(path.join(mdir, `${s}.${ext}`)))) {
              for (const s of meta.stems) for (const e of ['wav', 'flac', 'opus']) if (e !== ext) await fsp.rm(path.join(mdir, `${s}.${e}`), { force: true });
              if (meta.tidy) {
                delete meta.tidy;
                changed = true;
              }
            }
          }
          if (!meta.key || (song && (meta.title !== song.title || meta.artist !== song.artist))) {
            meta.key = key;
            if (song) Object.assign(meta, { title: song.title || '', artist: song.artist || '' });
            changed = true;
          }
          if (changed) {
            await fsp.writeFile(`${metaFile}.part`, JSON.stringify(meta, null, 1));
            await fsp.rename(`${metaFile}.part`, metaFile);
          }
        }
        // an old folder named by its key: give it the song's name
        const want = song ? folderName(song, key) : null;
        if (want && name === key && !this.busy.has(key) && !fs.existsSync(path.join(this.dir, want))) {
          try {
            await fsp.rename(dir, path.join(this.dir, want));
            this.index.set(key, want);
            this._forget(key);
            renamed++;
          } catch (_) {} // (a file in use: try again next time)
        }
      } catch (_) {}
    }
    if (!st.tidied44 && this.settings.set) this.settings.set({ stems: { tidied44: true } });
    this.log(`Stems: ${this.index.size} songs with stems; tidied in ${Date.now() - t0} ms${renamed ? `, ${renamed} folders named after their songs` : ''}`);
  }

  /** Remembers how fast a past split went, for the time-left guess. */
  _learn(meta, at) {
    if (meta.model === BETTER) return; // (the cleaner singer takes far longer: it would spoil the time-left guess)
    if (!meta || !meta.seconds || !meta.frames || !meta.sampleRate) return;
    const list = this.rates[meta.device === 'cuda' ? 'cuda' : 'cpu'];
    list.push({ rate: meta.seconds / (meta.frames / meta.sampleRate), at: at || meta.createdAt || 0 });
    list.sort((a, b) => a.at - b.at);
    if (list.length > 20) list.splice(0, list.length - 20);
  }

  /**
   * 4.74: the graphics card takes several pieces of the song at once, so the splitter's news comes in big steps (a
   * three-minute song: 27%, 52%, 76%) and the bar stood still for seconds in between: it looked stuck at half way.
   * Between two reports it moves on at the speed of the last ones, and stops just short of where the next should be:
   * a split that really hangs still shows as one.
   */
  _step(job, value) {
    const now = Date.now();
    const s = job.step;
    if (s && value > s.v) job.pace = { by: value - s.v, ms: Math.max(1, now - s.at) };
    if (!s || value > s.v) job.step = { v: value, at: now };
    return (job.shown = Math.max(job.shown || 0, value));
  }
  _glide(job) {
    const s = job.step;
    if (!s || !job.pace || job.finished || job.cancelled || job.requeue || s.v >= 0.99) return;
    const shown = Math.min(0.985, s.v + job.pace.by * Math.min(0.9, (Date.now() - s.at) / job.pace.ms));
    if (shown < (job.shown || 0) + 0.004) return;
    const cur = this._cur(job);
    if (cur.state !== 'running') return;
    job.shown = shown;
    this._put(job, { ...cur, progress: Math.round(shown * 1000) / 1000 }); // (the time left stays as the real reports say)
  }

  /** Time left for a running split: from how fast it's going, smoothed. */
  _eta(job, song, progress) {
    // 4.4.1: only from how fast it's really going: a guess before it starts counted
    // down while the engine was still getting ready
    const now = Date.now();
    if (progress > 0.03 && job.sepStart) {
      const took = now - job.sepStart;
      const at = now + (took * (1 - progress)) / progress + 1500; // (+ writing the stems)
      job.etaAt = job.etaAt ? job.etaAt * 0.7 + at * 0.3 : at;
    }
    return { startedAt: job.startedAt, etaAt: job.etaAt || null, eta: job.etaAt ? Math.max(0, Math.round((job.etaAt - now) / 1000)) : null };
  }

  /** Every song with stems: its format and size on disk. */
  formats(songs) {
    const out = [];
    for (const song of songs) {
      if (!song.audioKey) continue;
      for (const model of Object.keys(MODELS)) {
        const r = this._readyIn(song.audioKey, model);
        if (!r) continue;
        const dir = path.join(this.keyDir(song.audioKey), model);
        let bytes = 0;
        for (const f of fs.readdirSync(dir)) bytes += fs.statSync(path.join(dir, f)).size;
        out.push({ songId: song.id, model, format: r.format, bytes, seconds: r.frames && r.sampleRate ? r.frames / r.sampleRate : null });
      }
    }
    return out;
  }

  ready(song) {
    if (!song || !song.audioKey) return null;
    const pref = this.model();
    return this._readyIn(song.audioKey, BETTER) || this._readyIn(song.audioKey, pref) || Object.keys(MODELS).map((m) => this._readyIn(song.audioKey, m)).find(Boolean) || null;
  }

  /** 4.19: this song has the split with the cleaner singer. */
  better(song) {
    return !!(song && song.audioKey && this._readyIn(song.audioKey, BETTER));
  }

  status(song) {
    if (!song) return { state: 'none' };
    const live = this.states.get(song.id);
    if (live && (live.state === 'queued' || live.state === 'running')) return live;
    const ready = this.ready(song);
    if (ready) return { state: 'ready', ...ready, better: !!this._readyIn(song.audioKey, BETTER), upgrade: this.upgrades.get(song.id) || null };
    if (live && live.state === 'error') return live;
    return { state: 'none' };
  }

  _set(songId, st) {
    this.states.set(songId, st);
    this.emit('update', { songId, ...st });
  }

  /** A job's news: a cleaner-singer job tells its own story, the song stays "ready" meanwhile. */
  _put(job, st) {
    if (!job.upgrade) return this._set(job.songId, st);
    this.upgrades.set(job.songId, st);
    this.emit('upgrade', { songId: job.songId, ...st });
  }

  _cur(job) {
    return (job.upgrade ? this.upgrades : this.states).get(job.songId) || {};
  }

  /** A running split's news, with its time left. */
  _running(job, song, st) {
    this._put(job, { ...st, state: 'running', ...(job.upgrade ? {} : this._eta(job, song, st.real ?? st.progress ?? 0)) });
  }

  /**
   * 4.19: makes the singer cleaner for a song that is already split. It waits behind every
   * ordinary split, the song keeps its stems meanwhile, and the new ones are used from then on.
   */
  upgrade(songId) {
    const song = this.library.get(songId);
    if (!song || !song.audioKey || !this.tools.enginePython()) return { ok: false };
    if (this._readyIn(song.audioKey, BETTER)) return { ok: true, better: true };
    const mine = (j) => j && j.songId === songId && j.upgrade;
    if (!mine(this.current) && !this.queue.some(mine)) {
      this.queue.push({ songId, upgrade: true, model: BETTER, force: true });
      this._put({ songId, upgrade: true }, { state: 'queued', progress: 0, message: 'Waiting' });
      this._pump();
    }
    return { ok: true, upgrade: this.upgrades.get(songId) || null };
  }

  /** Stops a cleaner-singer job (running or waiting). */
  cancelUpgrade(songId) {
    const i = this.queue.findIndex((j) => j.songId === songId && j.upgrade);
    if (i >= 0) this.queue.splice(i, 1);
    if (this.current && this.current.songId === songId && this.current.upgrade) {
      this.current.cancelled = true;
      this._stop(this.current);
    } else if (this.upgrades.delete(songId)) this.emit('upgrade', { songId, state: 'none' });
  }

  queueInfo() {
    const items = [];
    if (this.current) items.push({ songId: this.current.songId, ...this._cur(this.current), upgrade: !!this.current.upgrade });
    for (const j of this.queue) items.push({ songId: j.songId, ...this._cur(j), upgrade: !!j.upgrade });
    return items;
  }

  request(songIds, { force = false } = {}) {
    for (const id of songIds) {
      const song = this.library.get(id);
      if (!song) continue;
      // no song audio anywhere: nothing to split (official DLC may have it in another file)
      if (song.audioEntry === null && !song.audioFrom && song.audioFail) continue; // its audio was looked for and not found
      if (this.current && this.current.songId === id && !this.current.upgrade) {
        this.current.ahead = false;
        continue;
      }
      const queued = this.queue.find((j) => j.songId === id && !j.upgrade);
      if (queued) {
        // you asked for it: it stays in line, ahead of songs split on a hunch
        if (queued.ahead) {
          queued.ahead = false;
          this.queue.splice(this.queue.indexOf(queued), 1);
          this.queue.splice(this._askedEnd(), 0, queued);
        }
        continue;
      }
      if (!force && this.ready(song)) continue;
      // 4.12: before the songs split ahead (you used to wait behind up to three of them)
      this.queue.splice(this._askedEnd(), 0, { songId: id, force });
      this._set(id, { state: 'queued', progress: 0, message: 'Waiting' });
    }
    this._pump();
    return this.queueInfo();
  }

  /** Where a song you asked for joins the line: after the others you asked for, before the ones split ahead. */
  _askedEnd() {
    const at = this.queue.findIndex((j) => j.ahead || j.upgrade); // (cleaner-singer jobs wait behind everything)
    return at < 0 ? this.queue.length : at;
  }

  /**
   * 4.4: a song you picked in the list is split ahead, so it's often ready by the
   * time you press play. It waits behind songs being opened to play and never
   * stops a split that's running. Only the last few picks wait; older ones drop out.
   */
  ahead(songId) {
    const song = this.library.get(songId);
    if (!song || !this.tools.enginePython()) return false;
    if (song.audioEntry === null && !song.audioFrom && song.audioFail) return false;
    if ((this.current && this.current.songId === songId) || this.queue.some((j) => j.songId === songId)) return false;
    if (this.ready(song)) return false;
    const older = this.queue.filter((j) => j.ahead).sort((a, b) => a.pickedAt - b.pickedAt);
    while (older.length >= AHEAD_MAX) {
      const drop = older.shift();
      this.queue.splice(this.queue.indexOf(drop), 1);
      this.states.delete(drop.songId);
      this.emit('update', { songId: drop.songId, state: 'none' });
    }
    // after the songs opened to play, before everything else
    let at = this.queue.findIndex((j) => !j.playing);
    if (at < 0) at = this.queue.length;
    this.queue.splice(at, 0, { songId, force: false, ahead: true, pickedAt: ++this.seq });
    this._set(songId, { state: 'queued', progress: 0, message: 'Waiting' });
    this._pump();
    return true;
  }

  /** Moves a queued song to the front (e.g. the one being listened to). */
  prioritize(songId, { now = false } = {}) {
    const i = this.queue.findIndex((j) => j.songId === songId && !j.upgrade);
    if (i > 0) this.queue.unshift(this.queue.splice(i, 1)[0]);
    if (i >= 0) {
      this.queue[0].ahead = false;
      if (now) this.queue[0].playing = true;
    }
    if (this.current && this.current.songId === songId && !this.current.upgrade) {
      this.current.ahead = false;
      if (now && !this.current.playing) {
        // you're waiting for this one now: full speed
        this.current.playing = true;
        this._tune(this.current);
      }
    }
    // 3.8: the song you just opened to play goes first, right now: a split of another
    // song that's running is stopped and put back in line right after it
    // 4.0: also while that split is still getting its audio ready (no engine running yet):
    // it used to carry on regardless, and the song you opened waited for the whole split
    if (now && this.queue.length && this.queue[0].songId === songId && !this.queue[0].upgrade && this.current && (this.current.songId !== songId || this.current.upgrade) && !this.current.cancelled && !this.current.requeue) {
      this.current.requeue = true;
      this.log(`Stems: ${songId} jumps ahead of ${this.current.songId}`);
      this._stop(this.current);
    }
  }

  cancel(songId) {
    const i = this.queue.findIndex((j) => j.songId === songId && !j.upgrade);
    if (i >= 0) {
      this.queue.splice(i, 1);
      this.states.delete(songId);
      this.emit('update', { songId, state: 'none' });
    }
    if (this.current && this.current.songId === songId && !this.current.upgrade) {
      this.current.cancelled = true; // (checked before the engine starts, too)
      this._stop(this.current);
    }
  }

  /** Stops the running split: the engine is asked first, and closed if it doesn't stop soon. */
  _stop(job) {
    if (job.wake) job.wake();
    if (job.child) killTree(job.child);
  }

  _userLoad() {
    const l = (this.settings.get().stems || {}).cpuLoad;
    return ['full', 'half', 'low'].includes(l) ? l : 'full';
  }

  /** CPU threads for a split: half of them for a split in the background while a song plays. */
  _load(job) {
    const user = this._userLoad();
    return user === 'full' && this.playing && !job.playing ? 'half' : user;
  }

  /** Tells the engine a running split's new priority and CPU share. */
  _tune(job) {
    // (4.4.1: a running engine is left as it is; the next split gets the new priority)
    // 4.61: but it eases off the graphics card while a song plays, so the highway stays smooth: it looks for
    // this file between pieces (nothing is sent to it, so nothing can hang)
    if (!job.work) return;
    const f = path.join(job.work, 'gentle');
    if (this.playing) fsp.writeFile(f, '').catch(() => {});
    else fsp.rm(f, { force: true }).catch(() => {});
  }

  /** A song started or stopped playing (a split in the background takes half the CPU meanwhile). */
  setPlaying(on) {
    on = !!on;
    if (on === !!this.playing) return;
    this.playing = on;
    if (this.current) this._tune(this.current);
  }

  /** Closes the stem engine (when the app quits). */
  stopAll() {
    this.queue = [];
    if (this.current) {
      this.current.cancelled = true;
      if (this.current.child) killTree(this.current.child);
    }
  }

  async remove(song) {
    if (!song || !song.audioKey) return;
    await fsp.rm(this.keyDir(song.audioKey), { recursive: true, force: true });
    this._idx().delete(song.audioKey);
    this._forget(song.audioKey);
    this.states.delete(song.id);
    this.cancelUpgrade(song.id);
    this.emit('update', { songId: song.id, state: 'none' });
  }

  async _pump() {
    if (this.current || !this.queue.length) return;
    const job = this.queue.shift();
    this.current = job;
    this.emit('busy', true);
    job.glide = setInterval(() => this._glide(job), 600);
    if (job.glide.unref) job.glide.unref();
    try {
      await this._run(job);
    } catch (err) {
      if (job.requeue) {
        // stopped so the song you're about to play could go first: back in line, right after it
        const again = { songId: job.songId, force: job.force, upgrade: job.upgrade, model: job.model };
        if (job.upgrade) this.queue.push(again); // (a cleaner singer can wait: back to the end of the line)
        else this.queue.splice(Math.min(1, this.queue.length), 0, again);
        this._put(job, { state: 'queued', progress: 0, message: 'Waiting' });
      } else if (job.cancelled) {
        if (job.upgrade) {
          this.upgrades.delete(job.songId);
          this.emit('upgrade', { songId: job.songId, state: 'none' });
        } else {
          this.states.delete(job.songId);
          this.emit('update', { songId: job.songId, state: 'none' });
        }
      } else {
        this.log(`Stem separation failed: ${err.message}`);
        this._put(job, { state: 'error', progress: 0, message: err.message, code: err.code });
      }
    } finally {
      clearInterval(job.glide);
      this.current = null;
      if (!this.queue.length) this.emit('busy', false);
      setImmediate(() => this._pump());
    }
  }

  async _run(job) {
    const song = this.library.get(job.songId);
    if (!song) throw new Error('Song is no longer in the library');
    const python = this.tools.enginePython();
    if (!python) {
      const e = new Error('Stem separation is not set up yet');
      e.code = 'NEED_ENGINE';
      throw e;
    }
    const stopped = () => {
      if (job.requeue) throw new Error('Moved back in line');
      if (job.cancelled) throw new Error('Cancelled');
    };
    job.startedAt = Date.now();
    this._running(job, song, { progress: 0, message: 'Decoding audio' });
    // don't hold the song you opened up while this one's audio decodes: give way at once
    // (the decode carries on by itself and is kept for later)
    const giveWay = new Promise((resolve) => (job.wake = resolve));
    const decoding = this.audio.prepare(song);
    decoding.catch(() => {});
    const info = await Promise.race([decoding, giveWay]);
    job.wake = null;
    stopped(); // another song jumped ahead (or this was cancelled) while the audio was being decoded
    // a song that has the cleaner singer keeps it when it is split again
    const model = job.model || (job.force && this._readyIn(song.audioKey, BETTER) ? BETTER : this.model());
    const work = path.join(this.dir, '.work', `${info.key}.${model}.${crypto.randomBytes(3).toString('hex')}`);
    await fsp.mkdir(work, { recursive: true });
    job.work = work;
    this._tune(job);
    const tm = { start: job.startedAt, decoded: Date.now() };
    const s = this.settings.get().stems;
    this._running(job, song, { progress: 0, message: 'Starting engine' });

    let doneEvent = null;
    let device = null;
    let note = null;
    // 4.4.1: one engine per song again, as before 4.4.0 (the engine that stayed open
    // could hang on Windows and nothing split). It reads nothing from the app.
    job.load = this._load(job);
    const args = [
      '-u', this.script,
      '--input', this.audio.wavPath(info.key),
      '--outdir', work,
      '--model', model,
      '--shifts', String(s.shifts || 1),
      '--device', s.device || 'auto',
      '--cpu-load', job.load,
      '--gpu-load', s.gpuLoad === 'gentle' ? 'gentle' : 'full',
      // normal priority, as before 4.4.0: a split ahead may become the song you wait for
      '--priority', 'normal',
    ];
    let errTail = '';
    let errorEvent = null;
    await new Promise((resolve, reject) => {
      const child = spawn(python, args, { env: { ...process.env, ...this.tools.engineEnv() }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      job.child = child;
      tm.sent = Date.now();
      if (job.requeue || job.cancelled) killTree(child); // stopped between the last check and now
      let buf = '';
      child.stdout.on('data', (d) => {
        buf += d.toString();
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          let ev;
          try {
            ev = JSON.parse(line);
          } catch (_) {
            continue;
          }
          if (!tm.first) tm.first = Date.now();
          if (ev.event === 'status' && ev.message === 'Loading model') tm.load = Date.now();
          if (ev.event === 'status' && ev.message === 'Separating') tm.sep = Date.now();
          if (ev.event === 'status' && ev.message === 'Writing stems') tm.write = Date.now();
          if (ev.event === 'device' && !tm.device) tm.device = Date.now();
          const cur = this._cur(job);
          if (ev.event === 'progress') {
            if (!job.sepStart) job.sepStart = Date.now();
            const real = ev.value;
            this._running(job, song, { ...cur, progress: this._step(job, real), real, message: device ? `Separating on ${device}` : 'Separating', device: job.deviceKind, deviceName: device });
          } else if (ev.event === 'status') {
            if (/GPU|CPU/.test(ev.message)) note = ev.message;
            if (ev.message === 'Separating') job.sepStart = Date.now();
            this._running(job, song, { ...cur, message: ev.message, note });
          } else if (ev.event === 'device') {
            if (ev.fallback) job.step = job.pace = job.shown = null; // (the processor starts that part again)
            job.deviceKind = ev.device;
            device = ev.device === 'cuda' ? ev.name || 'GPU' : 'CPU';
            this.log(
              `Separating ${song.title} on ${device}${ev.threads ? `, ${ev.threads} CPU threads (${job.load}${job.load !== this._userLoad() ? ' while a song plays' : ''})` : ''}` +
                `${ev.cores ? `, ${ev.physical || '?'} cores (${ev.cores} with hyperthreads)` : ''}, ${job.playing ? 'normal priority: you are waiting for it' : 'below normal priority'}${ev.fallback ? `; GPU ${ev.fallback}` : ''}`
            );
            this._running(job, song, { ...cur, device: job.deviceKind, deviceName: device, note });
          } else if (ev.event === 'done') doneEvent = ev;
          else if (ev.event === 'error') errorEvent = ev;
        }
      });
      child.stderr.on('data', (d) => {
        errTail = (errTail + d.toString()).slice(-3000);
      });
      child.on('error', reject);
      child.on('close', (code) => {
        if (job.cancelled) return reject(new Error('Cancelled'));
        if (job.requeue) return reject(new Error('Moved back in line'));
        if (code === 0 && doneEvent) return resolve();
        const msg = errorEvent ? errorEvent.message : errTail.trim().split('\n').slice(-1)[0] || `Engine exited with code ${code}`;
        this.log(`Stem engine output:\n${errTail}`);
        reject(new Error(msg));
      });
    })
      .catch(async (err) => {
        await fsp.rm(work, { recursive: true, force: true });
        throw err;
      })
      .finally(() => {
        job.finished = true;
        job.child = null;
        job.work = null;
      });
    await fsp.rm(path.join(work, 'gentle'), { force: true });

    tm.done = Date.now();
    const meta = { model, key: info.key, title: song.title || '', artist: song.artist || '', stems: doneEvent.stems, sampleRate: doneEvent.sampleRate, frames: doneEvent.frames, seconds: doneEvent.seconds, device: doneEvent.device, deviceName: device, createdAt: Date.now() };
    this._learn(meta);
    await fsp.writeFile(path.join(work, 'meta.json'), JSON.stringify(meta, null, 1));
    this.busy.add(info.key);
    try {
      const idx = this._idx();
      let name = idx.get(info.key);
      if (!name) {
        name = folderName(song, info.key);
        if (fs.existsSync(path.join(this.dir, name))) name = info.key; // (taken by another song: very unlikely)
      }
      const final = path.join(this.dir, name, model);
      await fsp.mkdir(path.dirname(final), { recursive: true });
      await fsp.rm(final, { recursive: true, force: true });
      await fsp.rename(work, final);
      idx.set(info.key, name);
      this._forget(info.key);
    } finally {
      this.busy.delete(info.key);
    }
    const ready = this._readyIn(info.key, model);
    if (job.upgrade) {
      this.upgrades.delete(job.songId);
      this.emit('upgrade', { songId: job.songId, state: 'done' });
    } else this.states.delete(job.songId);
    const waiting = this.states.get(job.songId); // (an ordinary split of the same song may be in line)
    if (!waiting || !['queued', 'running'].includes(waiting.state)) this.emit('update', { songId: job.songId, state: 'ready', ...ready, better: model === BETTER, upgrade: null });
    this.doneAt.set(info.key, Date.now());
    const sec = (a, b) => (a && b ? `${((b - a) / 1000).toFixed(1)} s` : '?');
    this.log(
      `Stems for ${song.title} took ${meta.seconds}s on ${device || meta.device}${doneEvent.atOnce ? ` (${doneEvent.atOnce.join(' and ')} pieces at once${doneEvent.half ? ', half precision' : ''}${doneEvent.eased && doneEvent.eased.some(Boolean) ? `, then ${doneEvent.eased.filter(Boolean).join(' and ')}: the card was full` : ''})` : ''}. ` +
        `Timing: decode ${sec(tm.start, tm.decoded)}, engine start ${sec(tm.sent, tm.first)}, ` +
        `model ${sec(tm.load, tm.device)}, separate ${sec(tm.sep, tm.write)}, write ${sec(tm.write, tm.done)}, save ${sec(tm.done, Date.now())}`
    );
    this.emit('done', { songId: job.songId, ...ready, seconds: meta.seconds, device: meta.device, deviceName: device, note, upgrade: !!job.upgrade });
  }
}

module.exports = { StemService, MODELS, BETTER, folderName };
