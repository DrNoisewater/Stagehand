/**
 * Finished piano parts, kept on disk so a song's part is written once and then opens straight away, also after a
 * restart. The singer's line (the slow step, about a minute) is kept the same way under the kind 'singer', so a better
 * arranger can write the part again without listening to the whole song again.
 *
 * One small packed file each: <song id>-<song mark>.<kind>.r<rev>.json.gz
 *   song mark: the song's own name and size, so a file that moved to another folder still finds its part
 *   rev: which version of the writer made it (piano-saved.js)
 * Files are written beside the old one and swapped in, so a crash never leaves half a part.
 */
const fsp = require('fs').promises;
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { promisify } = require('util');
const { writeTextAtomic } = require('../core/files');

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);
const NAME = /^([\w-]{1,64})-([0-9a-f]{10})\.([a-z0-9]{1,20})\.r(\d{1,4})\.json\.gz$/;
const KINDS = new Set(['pianist', 'melody', 'stagehand', 'solo', 'mix', 'pop2piano', 'singer', 'sing', 'drums']);
const MOST = 40e6; // bytes unpacked: far more than any song needs

class SavedParts {
  constructor({ dir, library, log = () => {} }) {
    Object.assign(this, { dir, library, log });
    this.files = null; // file name → { id, mark, kind, rev, name }
  }

  async _names() {
    if (this.files) return this.files;
    const names = await fsp.readdir(this.dir).catch(() => []);
    const files = new Map();
    for (const name of names) {
      const m = NAME.exec(name);
      if (m && KINDS.has(m[3])) files.set(name, { name, id: m[1], mark: m[2], kind: m[3], rev: +m[4] });
      else if (/\.tmp$/.test(name)) fsp.rm(path.join(this.dir, name), { force: true }).catch(() => {}); // a save that never finished
    }
    return (this.files = files);
  }

  _song(songId) {
    const song = this.library.get(String(songId));
    if (!song) return null;
    const mark = crypto.createHash('sha1').update(`${String(song.songKey || '').toLowerCase()}|${song.fileSize || 0}`).digest('hex').slice(0, 10);
    // what the song's file was when the part was written: the same, and there's nothing to check again
    return { id: song.id, mark, stamp: `${song.fileSize || 0}|${song.mtimeMs || 0}` };
  }

  async _find(song, kind) {
    const all = [...(await this._names()).values()].filter((f) => f.kind === kind);
    return all.filter((f) => f.id === song.id).sort((a, b) => b.rev - a.rev)[0] || all.find((f) => f.mark === song.mark) || null;
  }

  /** What's saved, without opening anything: [{ id, kind, rev }] for the songs you have. */
  async list() {
    const out = [];
    const files = [...(await this._names()).values()];
    const marks = new Map();
    for (const s of Object.values((this.library.data || {}).songs || {})) marks.set(this._song(s.id)?.mark, s.id);
    for (const f of files) {
      const id = this.library.get(f.id) ? f.id : marks.get(f.mark);
      if (id) out.push({ id, kind: f.kind, rev: f.rev });
    }
    return out;
  }

  /** { value, rev, same } (same: the song's file hasn't changed since), { broken: true }, or null when there's none. */
  async get(songId, kind) {
    const song = KINDS.has(kind) && this._song(songId);
    const f = song && (await this._find(song, kind));
    if (!f) return null;
    const file = path.join(this.dir, f.name);
    try {
      const o = JSON.parse((await gunzip(await fsp.readFile(file), { maxOutputLength: MOST })).toString('utf8'));
      if (!o || typeof o !== 'object' || !o.value || typeof o.value !== 'object') throw new Error('nothing in it');
      return { value: o.value, rev: f.rev, same: o.stamp === song.stamp };
    } catch (e) {
      this.log(`Saved piano part unreadable, set aside: ${f.name}: ${e.message}`);
      this.files.delete(f.name);
      await fsp.rm(file, { force: true }).catch(() => {});
      return { broken: true };
    }
  }

  async put(songId, kind, rev, value) {
    const song = KINDS.has(kind) && this._song(songId);
    if (!song) throw new Error('That song isn’t in the library.');
    if (!Number.isInteger(rev) || rev < 0 || rev > 9999 || !value || typeof value !== 'object') throw new Error('That isn’t a piano part.');
    const text = JSON.stringify({ stamp: song.stamp, value });
    if (text.length > MOST) throw new Error('That part is too big to keep.');
    const name = `${song.id}-${song.mark}.${kind}.r${rev}.json.gz`;
    const files = await this._names();
    await writeTextAtomic(path.join(this.dir, name), await gzip(text));
    files.set(name, { name, id: song.id, mark: song.mark, kind, rev });
    // the one it takes over from
    for (const f of [...files.values()]) if (f.kind === kind && f.name !== name && f.id === song.id) await this._drop(f);
    return true;
  }

  async _drop(f) {
    this.files.delete(f.name);
    await fsp.rm(path.join(this.dir, f.name), { force: true }).catch(() => {});
  }

  async clear() {
    this.files = new Map();
    await fsp.rm(this.dir, { recursive: true, force: true });
  }
}

module.exports = { SavedParts };
