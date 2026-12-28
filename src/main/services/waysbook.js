'use strict';
/**
 * Reads the songs in your library, a part at a time and only while nothing's
 * going on, and counts how their players get around the neck (core/ways.js).
 * A riff you record is then put on the neck the way your own songs are played.
 * Each song is read once; the counts are kept in one small file.
 */
const fsp = require('fs').promises;
const path = require('path');
const { newWays, picksOf, teach, pack, unpack } = require('../core/ways');

const V = 1; // raise it when the counting changes: the songs are then read again
const KEEP_EVERY = 25; // parts
const ENOUGH = 3000; // parts: more would say the same again

class WaysBook {
  /** read(song, partId) gives a part's chart; quiet() is true while there's nothing to disturb. */
  constructor({ file, songs, read, parts, quiet = () => true, slow = () => false, log = () => {}, gap = 1200 }) {
    Object.assign(this, { file, songs, read, parts, quiet, slow, log, gap });
    this.books = null;
    this.done = new Set();
    this.timer = null;
    this.busy = null;
    this.fresh = 0;
  }

  async load() {
    if (this.books) return;
    this.books = { guitar: newWays(), bass: newWays() };
    try {
      const d = JSON.parse(await fsp.readFile(this.file, 'utf8'));
      if (d.v !== V) return;
      unpack(d.guitar, this.books.guitar);
      unpack(d.bass, this.books.bass);
      this.done = new Set(d.done || []);
    } catch (_) {} // none yet, or spoilt: start again
  }

  async save() {
    if (!this.books || !this.fresh) return;
    this.fresh = 0;
    const text = JSON.stringify({ v: V, done: [...this.done], guitar: pack(this.books.guitar), bass: pack(this.books.bass) });
    await fsp.mkdir(path.dirname(this.file), { recursive: true });
    await fsp.writeFile(`${this.file}.tmp`, text);
    await fsp.rename(`${this.file}.tmp`, this.file);
  }

  /** What's known so far, small enough to send: { guitar, bass, parts }, or null when there's nothing. */
  async get() {
    await this.load();
    return this.done.size ? { guitar: pack(this.books.guitar), bass: pack(this.books.bass), parts: this.done.size } : null;
  }

  /** The next part not read yet, from anywhere in the library (so an early stop still saw a bit of everything). */
  _next() {
    if (this.done.size >= ENOUGH) return null;
    const songs = this.songs();
    if (!songs.length) return null;
    const from = Math.floor(Math.random() * songs.length);
    for (let i = 0; i < songs.length; i++) {
      const song = songs[(from + i) % songs.length];
      for (const p of this.parts(song)) if (!p.bonus && !this.done.has(p.id)) return { song, part: p };
    }
    return null;
  }

  /** Reads one part. False when there's nothing left to read. */
  async step() {
    await this.load();
    const n = this._next();
    if (!n) return false;
    this.done.add(n.part.id); // a part that can't be read isn't tried again and again
    this.fresh++;
    try {
      const kind = n.part.type === 'bass' ? 'bass' : 'guitar';
      teach(this.books[kind], picksOf(await this.read(n.song, n.part.id), kind));
    } catch (err) {
      this.log(`How songs are played: ${n.song.title || n.part.id} skipped: ${err.message}`);
    }
    if (this.fresh >= KEEP_EVERY) await this.save();
    return true;
  }

  start() {
    if (this.timer || this.busy) return;
    const go = async () => {
      this.timer = null;
      const more = this.quiet() ? await (this.busy = this.step()).finally(() => (this.busy = null)) : true;
      if (this.stopped) return;
      if (more) this.timer = setTimeout(() => go().catch((err) => this.log(`How songs are played: ${err.message}`)), this.gap * (!this.quiet() ? 10 : this.slow() ? 4 : 1));
      else await this.save();
    };
    this.stopped = false;
    this.timer = setTimeout(() => go().catch((err) => this.log(`How songs are played: ${err.message}`)), this.gap);
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.timer = null;
    if (this.busy) await this.busy.catch(() => {});
    await this.save();
  }
}

module.exports = { WaysBook };
