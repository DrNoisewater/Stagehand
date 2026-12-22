'use strict';
/**
 * 4.61: sheet music for the piano. Two shelves in one list:
 *   the library that comes with Stagehand (src/main/data/pieces: public domain, built by tools/build-pieces.js)
 *   your own: MIDI and MusicXML files you bring in (picked, dropped, or fetched from Downloads after "Find online")
 * A piece plays like a song with the id 'piece:<id>': silent audio of the right length, and the notes from here.
 * Your files are copied, never moved or changed. pieces.json keeps your list, favourites and best scores.
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { readJson, writeJsonAtomic } = require('../core/files');
const { readScore, leadOf, seconds, DIV } = require('../core/piece');
const { unpack } = require('../core/piecepack');

const SCORE_RE = /\.(mid|midi|kar|mxl|musicxml|xml)$/i;
/** What's picked up from Downloads by itself (a plain .xml could be anything). */
const SURE_RE = /\.(mid|midi|mxl|musicxml)$/i;
const TAIL = 2.5; // seconds of quiet after the last note
const RATE = 48000;
const MAX_FILE = 40e6;
const WATCH_FOR = 30 * 60 * 1000;
const WATCH_EVERY = 2500;

class Pieces extends EventEmitter {
  constructor({ dir, dataDir, downloads, log = () => {} }) {
    super();
    this.dir = dir; // yours: <id>.json and the file it came from
    this.dataDir = dataDir;
    this.downloads = downloads; // () => the folder to look in
    this.log = log;
    this.file = path.join(dir, 'pieces.json');
    this.mine = { added: [], marks: {} };
    this.library = null;
    this.open = new Map(); // the last few opened
    this.watching = null;
    this.saving = Promise.resolve();
  }

  async load() {
    if (!this.loading)
      this.loading = (async () => {
        const d = await readJson(this.file, null);
        if (d) this.mine = { added: Array.isArray(d.added) ? d.added : [], marks: d.marks || {} };
        // (the list damaged or gone: your pieces are still there, each with its own name in it)
        else await this._rebuild().catch(() => {});
        this.library = await readJson(path.join(this.dataDir, 'index.json'), []);
      })();
    return this.loading;
  }

  async _rebuild() {
    const names = (await fsp.readdir(this.dir).catch(() => [])).filter((n) => /^m[a-f0-9]{10}\.json$/.test(n));
    for (const n of names) {
      const p = await readJson(path.join(this.dir, n), null);
      if (p && p.notes) this.mine.added.push(this._row(n.slice(0, -5), p, p.added || Date.now()));
    }
    if (names.length) await this._save();
  }

  _save() {
    this.saving = this.saving.catch(() => {}).then(async () => {
      await fsp.mkdir(this.dir, { recursive: true });
      await writeJsonAtomic(this.file, this.mine);
    });
    return this.saving;
  }

  _row(id, p, added) {
    return { id, title: p.title, by: p.by, kind: '', level: p.level, secs: Math.round(p.secs), notes: p.notes.length / 5, key: p.key, added };
  }

  /** Every piece, yours first: { id, title, by, kind, level 1–4, secs, notes, key, added?, fav?, plays?, at?, best? }. */
  async list() {
    await this.load();
    return [...this.mine.added, ...this.library.map(({ at: _at, size: _size, ...x }) => x)].map((x) => ({ ...x, ...(this.mine.marks[x.id] || {}) }));
  }

  async info(id) {
    await this.load();
    return this.mine.added.find((x) => x.id === id) || this.library.find((x) => x.id === id) || null;
  }

  /** The notes of a piece, ready to play: with `lead`, the count-in's length in steps. */
  async get(id) {
    const had = this.open.get(id);
    if (had) return had;
    const row = await this.info(id);
    if (!row) throw Object.assign(new Error('That piece isn’t in your library any more'), { code: 'NO_SONG' });
    let p;
    if (row.added) {
      p = await readJson(path.join(this.dir, `${id}.json`), null);
      if (!p || !p.notes) throw new Error('This piece’s file is damaged or missing. Bring it in again.');
      p = { ...p, title: row.title, by: row.by };
    } else {
      const fd = await fsp.open(path.join(this.dataDir, 'notes.bin'), 'r');
      try {
        const buf = Buffer.alloc(row.size);
        await fd.read(buf, 0, row.size, row.at);
        p = unpack(buf, { title: row.title, by: row.by });
      } finally {
        await fd.close();
      }
    }
    p.id = id;
    p.level = row.level;
    p.lead = leadOf(p);
    // seconds of the whole thing: the count-in goes at the first tempo
    p.length = (p.lead / DIV) * (60 / p.tempo[0][1]) + seconds(p, p.end) + TAIL;
    this.open.set(id, p);
    while (this.open.size > 4) this.open.delete(this.open.keys().next().value);
    return p;
  }

  // ------------------------------------------------- played like a song --
  async audioInfo(id) {
    const p = await this.get(id);
    const frames = Math.ceil(p.length * RATE);
    return { url: `stagehand://piece/${id}.wav`, sampleRate: RATE, channels: 2, frames, duration: frames / RATE, bits: 16 };
  }

  /** The piece's "audio": silence as long as the piece (the piano makes the sound), written out as it's read. */
  async silence(id) {
    const { frames } = await this.audioInfo(id);
    const bytes = frames * 4;
    const head = Buffer.alloc(44);
    head.write('RIFF', 0, 'latin1');
    head.writeUInt32LE(36 + bytes, 4);
    head.write('WAVEfmt ', 8, 'latin1');
    head.writeUInt32LE(16, 16);
    head.writeUInt16LE(1, 20);
    head.writeUInt16LE(2, 22);
    head.writeUInt32LE(RATE, 24);
    head.writeUInt32LE(RATE * 4, 28);
    head.writeUInt16LE(4, 32);
    head.writeUInt16LE(16, 34);
    head.write('data', 36, 'latin1');
    head.writeUInt32LE(bytes, 40);
    let left = bytes;
    let first = true;
    const body = new ReadableStream({
      pull(c) {
        if (first) {
          first = false;
          return c.enqueue(new Uint8Array(head));
        }
        if (left <= 0) return c.close();
        const n = Math.min(left, 1 << 20);
        left -= n;
        c.enqueue(new Uint8Array(n));
      },
    });
    return { body, size: 44 + bytes };
  }

  /** An empty guitar chart with the piece's beats: what the highway needs to open. */
  async tab(id) {
    const p = await this.get(id);
    const beats = [];
    const spb = 60 / p.tempo[0][1];
    const lead = (p.lead / DIV) * spb;
    const [, a0, b0] = p.sigs[0];
    const step = (DIV * 4) / b0;
    for (let k = 0, i = 0; k < p.lead - 0.5; k += step, i++) beats.push({ t: (k / DIV) * spb, m: i % a0 === 0 ? 1 : -1 });
    let i = 0;
    let bar = 1;
    for (let k = 0; k < p.end && beats.length < 20000; bar++) {
      while (p.sigs[i + 1] && p.sigs[i + 1][0] <= k) i++;
      const [, a, b, odd] = p.sigs[i];
      const len = Math.max(1, odd || (a * DIV * 4) / b);
      const stop = Math.min(k + len, p.sigs[i + 1] ? p.sigs[i + 1][0] : Infinity);
      for (let x = k; x < stop; x += (DIV * 4) / b) beats.push({ t: lead + seconds(p, x), m: x === k ? bar : -1 });
      k = stop;
    }
    // words written under the tune: each lasts as long as its note is held, or a second or so, and at most to the next word
    const held = new Map();
    for (let i = 0; i < p.notes.length; i += 5) if (p.notes[i + 3] === 1) held.set(p.notes[i], Math.max(held.get(p.notes[i]) || 0, p.notes[i + 1]));
    const long = (k) => seconds(p, k + (held.get(k) || 0)) - seconds(p, k);
    const at = p.words.map(([k]) => lead + seconds(p, k));
    const lyrics = p.words.map(([k, w], j) => ({ t: at[j], d: Math.max(0.15, Math.min(Math.max(1.2, long(k)), (at[j + 1] ?? Infinity) - at[j])), w }));
    // a line ends where a singer breathes: after a comma or a stop, or before a word with a capital (once it's long enough)
    for (let j = 0, long = 0; j < lyrics.length; j++) {
      const w = lyrics[j].w;
      const next = lyrics[j + 1] && lyrics[j + 1].w;
      long += w.replace(/-$/, '').length + (/-$/.test(w) ? 0 : 1);
      if (!next || /-$/.test(w)) continue;
      const stop = /[,.;:!?]["”’')]*$/.test(w);
      if (long >= 16 && (stop || (/^["“‘']?\p{Lu}/u.test(next) && !/^(I|I[’'].*|O|God|Lord|Christ|Jesus|King|America.*)[,!.]?$/.test(next) && long >= 20))) (lyrics[j].w += '+'), (long = 0);
      else if (long >= 46) (lyrics[j].w += '+'), (long = 0);
    }
    return {
      id: 'piece', name: 'Piano', type: 'lead', strings: 6, tuning: [0, 0, 0, 0, 0, 0], tuningName: 'E Standard', capo: 0, length: p.length,
      beats, lyrics, sections: [], chords: [], notes: [], chordEvents: [], anchors: [{ t: 0, fret: 1, width: 4 }], handShapes: [], events: [], piece: true,
    };
  }

  // ------------------------------------------------------------ your own --
  /** Brings files in. Returns { added: [rows], had: [rows already here], failed: [{ name, why }] }. */
  async import(paths) {
    await this.load();
    const out = { added: [], had: [], failed: [] };
    const files = [];
    const walk = async (p, depth) => {
      const st = await fsp.stat(p).catch(() => null);
      if (!st || files.length > 2000) return;
      if (st.isDirectory()) {
        if (depth < 4) for (const n of await fsp.readdir(p).catch(() => [])) if (!n.startsWith('.')) await walk(path.join(p, n), depth + 1);
      } else if (SCORE_RE.test(p)) files.push([p, st.size]);
      else if (!depth) out.failed.push({ name: path.basename(p), why: /\.pdf$/i.test(p) ? 'A PDF is a picture of sheet music. Get the MIDI or MusicXML version instead.' : 'This isn’t a MIDI or MusicXML file.' });
    };
    for (const p of paths.slice(0, 500)) await walk(String(p), 0);
    for (const [p, size] of files) {
      const name = path.basename(p);
      try {
        if (size > MAX_FILE) throw new Error('This file is too big to be sheet music.');
        const buf = await fsp.readFile(p);
        const sha = crypto.createHash('sha1').update(buf).digest('hex');
        const id = `m${sha.slice(0, 10)}`;
        const had = this.mine.added.find((x) => x.id === id);
        if (had) {
          out.had.push(had);
          continue;
        }
        const piece = readScore(buf, name);
        const added = Date.now();
        await fsp.mkdir(this.dir, { recursive: true });
        await fsp.writeFile(path.join(this.dir, `${id}${path.extname(p).toLowerCase()}`), buf);
        await writeJsonAtomic(path.join(this.dir, `${id}.json`), { ...piece, added });
        const row = this._row(id, piece, added);
        this.mine.added.unshift(row);
        out.added.push(row);
      } catch (err) {
        if (err.code !== 'BAD_SCORE') this.log(`Sheet music: ${name}: ${err.message}`);
        out.failed.push({ name, why: err.code === 'BAD_SCORE' || /^This /.test(err.message) ? err.message : 'This file is damaged or isn’t sheet music.' });
      }
      await new Promise((r) => setImmediate(r)); // (a big folder mustn't hold everything else up)
    }
    if (out.added.length) {
      await this._save();
      this.log(`Sheet music: ${out.added.length} added${out.failed.length ? `, ${out.failed.length} couldn’t be read` : ''}`);
    }
    return out;
  }

  async edit(id, { title, by } = {}) {
    await this.load();
    const row = this.mine.added.find((x) => x.id === id);
    if (!row) throw new Error('Only pieces you brought in can be renamed');
    if (typeof title === 'string' && title.trim()) row.title = title.trim().slice(0, 160);
    if (typeof by === 'string') row.by = by.trim().slice(0, 120);
    this.open.delete(id);
    await this._save();
    return row;
  }

  /** Takes one of your pieces off the list. Its files go too (your own copy elsewhere isn't touched). */
  async remove(id) {
    await this.load();
    const i = this.mine.added.findIndex((x) => x.id === id);
    if (i < 0) return false;
    this.mine.added.splice(i, 1);
    delete this.mine.marks[id];
    this.open.delete(id);
    await this._save();
    for (const n of await fsp.readdir(this.dir).catch(() => [])) if (n.startsWith(`${id}.`)) await fsp.rm(path.join(this.dir, n), { force: true });
    return true;
  }

  _mark(id) {
    return this.mine.marks[id] || (this.mine.marks[id] = {});
  }

  async favourite(id, on) {
    if (!(await this.info(id))) return false;
    const m = this._mark(id);
    if (on) m.fav = Date.now();
    else delete m.fav;
    if (!Object.keys(m).length) delete this.mine.marks[id];
    await this._save();
    return !!on;
  }

  /** You opened a piece (no result), or played it: { acc, notes, level, hands, speed, full }. */
  async played(id, r = null) {
    if (!(await this.info(id))) return null;
    const m = this._mark(id);
    m.at = Date.now();
    if (!r) m.plays = (m.plays || 0) + 1;
    // your best: a whole run at full speed
    else if (r.full && r.speed >= 0.999 && Number.isFinite(r.acc)) {
      const key = `${['easy', 'medium', 'hard', 'expert'].includes(r.level) ? r.level : 'expert'}|${['L', 'R'].includes(r.hands) ? r.hands : 'both'}`;
      m.best = m.best || {};
      if (!(m.best[key] >= r.acc)) m.best[key] = Math.round(r.acc * 1000) / 1000;
    }
    await this._save();
    return m;
  }

  // ----------------------------------------------------------- Downloads --
  async _sheets() {
    const dir = this.downloads();
    const out = [];
    for (const n of await fsp.readdir(dir).catch(() => [])) {
      if (!SURE_RE.test(n)) continue;
      const p = path.join(dir, n);
      const st = await fsp.stat(p).catch(() => null);
      if (st && st.isFile() && st.size < MAX_FILE) out.push({ path: p, size: st.size, at: Math.max(st.mtimeMs, st.birthtimeMs || 0) });
    }
    return out;
  }

  /** After "Find online": sheet music you download in the next half hour comes in by itself. */
  async watch() {
    clearInterval(this.watching && this.watching.timer);
    const had = new Set((await this._sheets()).map((x) => `${x.path}|${x.size}`));
    const sizes = new Map();
    const w = { until: Date.now() + WATCH_FOR, busy: false };
    this.watching = w;
    w.timer = setInterval(async () => {
      if (Date.now() > w.until) return clearInterval(w.timer);
      if (w.busy) return;
      w.busy = true;
      try {
        for (const x of await this._sheets()) {
          const key = `${x.path}|${x.size}`;
          if (had.has(key) || !x.size) continue;
          // (still the same size as last time: the download is done)
          if (sizes.get(x.path) !== x.size) {
            sizes.set(x.path, x.size);
            continue;
          }
          had.add(key);
          this.emit('added', await this.import([x.path]));
        }
      } catch (err) {
        this.log(`Sheet music from Downloads: ${err.message}`);
      } finally {
        w.busy = false;
      }
    }, WATCH_EVERY);
    if (w.timer.unref) w.timer.unref();
    return true;
  }

  stop() {
    clearInterval(this.watching && this.watching.timer);
    this.watching = null;
  }
}

module.exports = { Pieces, SCORE_RE };
