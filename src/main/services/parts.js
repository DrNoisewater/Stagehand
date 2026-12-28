'use strict';
/**
 * Your own parts: guitar or bass parts made from what you played (Record
 * take, then transcribed). Each one keeps the dry recording, how it lines up
 * with the song, what was heard (note events), your corrections, and the
 * chart built from them. Kept next to the song, never inside its file, so a
 * song's own parts are never touched.
 *
 * Parts/<song>/<id>.json   the part
 * Parts/<song>/<id>.wav    the dry recording (32-bit float, mono)
 *
 * While a riff records it's also kept as a draft, so a closed app loses nothing:
 * <id>.draft (what's needed to make the part) and <id>.draft.pcm (raw floats so far).
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const KINDS = new Set(['lead', 'rhythm', 'bass']);
const safe = (s) => String(s || '').replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 120) || '_';

function wav(f32, rate) {
  const data = Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(3, 20); // IEEE float
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(32, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

function unwav(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF') throw new Error('Not a recording');
  let o = 12;
  let rate = 48000;
  while (o + 8 <= buf.length) {
    const id = buf.toString('ascii', o, o + 4);
    const len = buf.readUInt32LE(o + 4);
    if (id === 'fmt ') rate = buf.readUInt32LE(o + 12);
    if (id === 'data') {
      const bytes = buf.subarray(o + 8, o + 8 + len);
      const f = new Float32Array(bytes.length / 4);
      Buffer.from(f.buffer).set(bytes);
      return { rate, pcm: f };
    }
    o += 8 + len + (len & 1);
  }
  throw new Error('The recording is empty');
}

class Parts {
  constructor(dir, { log = () => {} } = {}) {
    this.dir = dir;
    this.log = log;
  }

  _songDir(songId) {
    return path.join(this.dir, safe(songId));
  }

  _file(songId, id, ext) {
    if (!/^[a-z0-9-]{6,40}$/.test(String(id))) throw new Error('Unknown part');
    if (!/^(json|wav|play\.wav|learn\.wav|draft|draft\.pcm)$/.test(ext)) throw new Error('Unknown file');
    return path.join(this._songDir(songId), `${id}.${ext}`);
  }

  /**
   * Saves a part (new or changed). The recording is written once, the first time,
   * and the part only after it, so a part on disk always has its recording.
   * Writes go to a temp file first, so a crash never leaves half a part.
   */
  async save(part, pcm) {
    if (!part || !part.songId) throw new Error('A part needs a song');
    const p = { ...part };
    p.id = p.id || crypto.randomUUID();
    p.type = KINDS.has(p.type) ? p.type : p.kind === 'bass' ? 'bass' : 'lead';
    p.saved = Date.now();
    await fsp.mkdir(this._songDir(p.songId), { recursive: true });
    if (pcm) {
      const f32 = pcm instanceof Float32Array ? pcm : new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength));
      const file = this._file(p.songId, p.id, 'wav');
      await fsp.writeFile(file + '.tmp', wav(f32, p.take && p.take.sr ? p.take.sr : 48000));
      await fsp.rename(file + '.tmp', file);
    }
    const file = this._file(p.songId, p.id, 'json');
    await fsp.writeFile(file + '.tmp', JSON.stringify(p));
    await fsp.rename(file + '.tmp', file);
    return { id: p.id, saved: p.saved };
  }

  /** Adds the newest stretch of a riff being recorded. meta: rate, marks and the rest. */
  async draftAppend(id, bytes, meta) {
    const pcm = this._file(RIFFS, id, 'draft.pcm');
    const file = this._file(RIFFS, id, 'draft');
    if (!meta || !(meta.rate > 0)) throw new Error('Unknown recording');
    await fsp.mkdir(this._songDir(RIFFS), { recursive: true });
    await fsp.appendFile(pcm, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    await fsp.writeFile(file + '.tmp', JSON.stringify(meta));
    await fsp.rename(file + '.tmp', file);
  }

  /** Drafts left behind: [{ id }]. Ones under a second, or already saved as riffs, are dropped. */
  async drafts() {
    let names = [];
    try {
      names = await fsp.readdir(this._songDir(RIFFS));
    } catch (_) {
      return [];
    }
    const out = [];
    for (const n of names.filter((x) => x.endsWith('.draft'))) {
      const id = n.slice(0, -'.draft'.length);
      try {
        if (names.includes(`${id}.json`)) {
          await this.draftDrop(id);
          continue;
        }
        const meta = JSON.parse(await fsp.readFile(this._file(RIFFS, id, 'draft'), 'utf8'));
        const { size } = await fsp.stat(this._file(RIFFS, id, 'draft.pcm'));
        if (size / 4 < meta.rate) await this.draftDrop(id);
        else out.push({ id });
      } catch (e) {
        this.log(`Parts: ${n} unreadable: ${e.message}`);
      }
    }
    return out;
  }

  /** A draft's { meta, pcm (bytes of 32-bit floats) }. */
  async draftRead(id) {
    const meta = JSON.parse(await fsp.readFile(this._file(RIFFS, id, 'draft'), 'utf8'));
    const raw = await fsp.readFile(this._file(RIFFS, id, 'draft.pcm'));
    return { meta, pcm: new Uint8Array(raw.subarray(0, raw.length - (raw.length % 4))) };
  }

  async draftDrop(id) {
    for (const ext of ['draft', 'draft.pcm']) await fsp.rm(this._file(RIFFS, id, ext), { force: true });
  }

  /** Where the dry recording is, to show it in its folder. */
  recordingPath(songId, id) {
    return this._file(songId, id, 'wav');
  }

  async get(songId, id) {
    return JSON.parse(await fsp.readFile(this._file(songId, id, 'json'), 'utf8'));
  }

  /** The dry recording: { rate, pcm (bytes of 32-bit floats) }. */
  async audio(songId, id) {
    const { rate, pcm } = unwav(await fsp.readFile(this._file(songId, id, 'wav')));
    return { rate, pcm: new Uint8Array(pcm.buffer) };
  }

  async list(songId) {
    let names = [];
    try {
      names = await fsp.readdir(this._songDir(songId));
    } catch (_) {
      return [];
    }
    const out = [];
    for (const n of names.filter((x) => x.endsWith('.json'))) {
      try {
        const p = JSON.parse(await fsp.readFile(path.join(this._songDir(songId), n), 'utf8'));
        out.push({ ...(songId === RIFFS ? { playable: names.includes(`${p.id}.play.wav`), heard: names.includes(`${p.id}.learn.wav`) } : {}), id: p.id, name: p.name, type: p.type, kind: p.kind, created: p.created, saved: p.saved, status: p.status, notes: p.tab ? p.tab.notes.length : 0, chords: p.tab ? p.tab.chordEvents.length : 0, unsure: p.tab ? p.tab.notes.filter((x) => x.unsure).length + p.tab.chordEvents.filter((x) => x.unsure).length : 0, takeId: p.takeId || null, seconds: p.take ? p.take.seconds : 0, backing: p.riff || null, length: p.tab ? p.tab.length : 0, chordNames: p.tab ? [...new Set(p.tab.chordEvents.map((c) => (p.tab.chords[c.chord] || {}).name).filter(Boolean))].slice(0, 6) : [] });
      } catch (e) {
        this.log(`Parts: ${n} unreadable: ${e.message}`);
      }
    }
    return out.sort((a, b) => a.created - b.created);
  }

  /** Your charted parts as arrangements, after the song's own (tab:list). */
  async arrangements(songId) {
    return (await this.list(songId))
      .filter((p) => p.status === 'ready')
      .map((p) => ({ id: `mine:${p.id}`, name: p.name, type: p.type, bonus: true, mine: true, notes: p.notes }));
  }

  /** The chart of one of your parts (tab:load). */
  async tab(songId, arrId) {
    const id = String(arrId).replace(/^mine:/, '');
    const p = await this.get(songId, id);
    if (!p.tab) throw Object.assign(new Error('This part hasn’t been charted yet.'), { code: 'NO_TAB' });
    return { ...p.tab, id: `mine:${p.id}`, name: p.name, mine: true, partId: p.id };
  }

  async remove(songId, id) {
    for (const ext of ['json', 'wav', 'play.wav', 'learn.wav']) await fsp.rm(this._file(songId, id, ext), { force: true });
  }

  /** A riff's playable audio (16-bit stereo WAV): 'play' (what you jammed over) or 'learn' (with your recording). */
  async saveAudio(songId, id, variant, bytes) {
    if (!['play', 'learn'].includes(variant)) throw new Error('Unknown audio');
    const file = this._file(songId, id, `${variant}.wav`);
    await fsp.writeFile(file + '.tmp', Buffer.from(bytes.buffer || bytes, bytes.byteOffset || 0, bytes.byteLength));
    await fsp.rename(file + '.tmp', file);
  }

  audioPath(songId, id, variant) {
    if (!['play', 'learn'].includes(variant)) return null;
    return this._file(songId, id, `${variant}.wav`);
  }

  /** What the player needs to open a riff's audio. */
  async audioInfo(songId, id, variant) {
    const file = this.audioPath(songId, id, variant);
    const fd = await fsp.open(file, 'r');
    try {
      const head = Buffer.alloc(44);
      await fd.read(head, 0, 44, 0);
      const channels = head.readUInt16LE(22);
      const sampleRate = head.readUInt32LE(24);
      const frames = head.readUInt32LE(40) / (2 * channels);
      return { url: `stagehand://riff/${id}/${variant}.wav`, sampleRate, channels, frames, duration: frames / sampleRate, bits: 16 };
    } finally {
      await fd.close();
    }
  }

  async rename(songId, id, name) {
    const p = await this.get(songId, id);
    p.name = String(name || '').trim().slice(0, 80) || p.name;
    if (p.tab) p.tab.name = p.name;
    await this.save(p);
    return p.name;
  }
}

/** Riffs from Jam are kept as your own parts under this name (no song). */
const RIFFS = '__riffs__';

module.exports = { Parts, wav, unwav, RIFFS };
