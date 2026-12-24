/**
 * Writes a song's drum part from its drums stem: engine/stagehand_drums.py on the stem engine's Python.
 * One song at a time, the one you're waiting for first. The page hands the stem over as plain sound (stems are
 * kept packed); the finished part goes back to the page, which keeps it with the piano parts (savedparts.js).
 *
 * 'update' { songId, state: 'queued' | 'running' | 'done' | 'error' | 'none', progress, message, download, device }
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const { track, killTree } = require('./proctree');

class DrumParts extends EventEmitter {
  constructor({ tools, settings, dir, script, log = () => {} }) {
    super();
    Object.assign(this, { tools, settings, dir, script, log });
    this.jobs = []; // waiting, in order
    this.current = null;
    this.playing = false;
    fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); // leftovers of a job that was cut off
  }

  status(songId) {
    const j = this.current && this.current.songId === songId ? this.current : this.jobs.find((x) => x.songId === songId);
    return j ? { songId, ...j.news } : { songId, state: 'none' };
  }

  _tell(job, news) {
    job.news = { ...job.news, ...news };
    this.emit('update', { songId: job.songId, ...job.news });
  }

  /** pcm: Int16 left/right taking turns. beats: the song's beats, [seconds, 1 for a bar's first] each. Resolves to the part { rev, seconds, notes }. */
  write(songId, { rate, pcm, beats = null }) {
    const had = this.current && this.current.songId === songId ? this.current : this.jobs.find((x) => x.songId === songId);
    if (had) return had.promise;
    const buf = Buffer.from(pcm instanceof ArrayBuffer ? new Uint8Array(pcm) : pcm);
    if (!(rate >= 8000 && rate <= 192000) || buf.length < 4) return Promise.reject(new Error('No sound to listen to'));
    const job = { songId, rate, buf, beats: Array.isArray(beats) ? beats.filter((b) => Array.isArray(b) && Number.isFinite(b[0])).map((b) => [b[0], b[1] ? 1 : 0]) : [], news: { state: 'queued', progress: 0, message: 'Waiting' } };
    job.promise = new Promise((resolve, reject) => Object.assign(job, { resolve, reject }));
    this.jobs.unshift(job); // the newest is the one on screen
    this._tell(job, {});
    this._next();
    return job.promise;
  }

  cancel(songId) {
    const i = this.jobs.findIndex((x) => x.songId === songId);
    if (i >= 0) {
      const [job] = this.jobs.splice(i, 1);
      this._tell(job, { state: 'none' });
      job.reject(new Error('Cancelled'));
    } else if (this.current && this.current.songId === songId) {
      this.current.cancelled = true;
      if (this.current.child) killTree(this.current.child);
    }
  }

  stopAll() {
    for (const j of [...this.jobs]) this.cancel(j.songId);
    if (this.current) this.cancel(this.current.songId);
  }

  /** A song is playing: the graphics card is shared with the highway meanwhile. */
  setPlaying(on) {
    this.playing = !!on;
    if (this.current) this._ease(this.current);
  }
  _ease(job) {
    const f = `${job.out}.gentle`;
    (this.playing ? fsp.writeFile(f, '') : fsp.rm(f, { force: true })).catch(() => {});
  }

  async _next() {
    if (this.current || !this.jobs.length) return;
    const job = this.jobs.shift();
    this.current = job;
    try {
      const part = await this._run(job);
      this.current = null;
      this._tell(job, { state: 'done', progress: 1 });
      job.resolve(part);
    } catch (err) {
      this.current = null;
      if (job.cancelled) this._tell(job, { state: 'none' });
      else {
        this.log(`Drum part failed: ${err.message}`);
        this._tell(job, { state: 'error', message: err.message });
      }
      job.reject(err);
    }
    this._next();
  }

  async _run(job) {
    const python = this.tools.enginePython();
    if (!python) throw Object.assign(new Error('The stem engine isn’t set up yet'), { code: 'NEED_ENGINE' });
    await fsp.mkdir(this.dir, { recursive: true });
    const base = path.join(this.dir, `${process.pid}-${Date.now()}`);
    const wav = `${base}.wav`;
    job.out = `${base}.json`;
    const head = Buffer.alloc(44);
    head.write('RIFF', 0);
    head.writeUInt32LE(36 + job.buf.length, 4);
    head.write('WAVEfmt ', 8);
    head.writeUInt32LE(16, 16);
    head.writeUInt16LE(1, 20);
    head.writeUInt16LE(2, 22);
    head.writeUInt32LE(job.rate, 24);
    head.writeUInt32LE(job.rate * 4, 28);
    head.writeUInt16LE(4, 32);
    head.writeUInt16LE(16, 34);
    head.write('data', 36);
    head.writeUInt32LE(job.buf.length, 40);
    const f = await fsp.open(wav, 'w');
    try {
      await f.write(head);
      await f.write(job.buf);
    } finally {
      await f.close();
    }
    job.buf = null;
    const beats = `${base}.beats.json`;
    await fsp.writeFile(beats, JSON.stringify(job.beats));
    if (this.playing) this._ease(job);
    this._tell(job, { state: 'running', message: 'Starting' });
    const s = this.settings.get().stems || {};
    const args = ['-u', this.script, '--input', wav, '--out', job.out, '--beats', beats, '--device', s.device || 'auto', '--cpu-load', s.cpuLoad || 'full', '--gpu-load', s.gpuLoad === 'gentle' ? 'gentle' : 'full', '--priority', 'normal'];
    try {
      await new Promise((resolve, reject) => {
        const child = track(spawn(python, args, { env: { ...process.env, ...this.tools.engineEnv() }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
        job.child = child;
        if (job.cancelled) killTree(child);
        let buf = '';
        let tail = '';
        let bad = null;
        let done = null;
        child.stdout.on('data', (d) => {
          buf += d.toString();
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i).trim();
            buf = buf.slice(i + 1);
            let ev;
            try {
              ev = JSON.parse(line);
            } catch (_) {
              continue;
            }
            if (ev.event === 'progress') this._tell(job, { progress: ev.value, download: undefined });
            else if (ev.event === 'status') this._tell(job, { message: ev.message, download: ev.download });
            else if (ev.event === 'device') this._tell(job, { device: ev.device });
            else if (ev.event === 'error') bad = ev.message;
            else if (ev.event === 'done') done = ev;
          }
        });
        child.stderr.on('data', (d) => (tail = (tail + d).slice(-3000)));
        child.on('error', reject);
        child.on('close', (code) => {
          job.child = null;
          if (job.cancelled) return reject(new Error('Cancelled'));
          if (code === 0 && done) {
            this.log(`Drum part: ${done.hits} hits in ${done.seconds} s on ${done.device}`);
            return resolve();
          }
          if (tail) this.log(`Drum reader output:\n${tail}`);
          reject(new Error(bad || `The drum reader stopped (${code})`));
        });
      });
      return JSON.parse(await fsp.readFile(job.out, 'utf8'));
    } finally {
      for (const x of [wav, beats, job.out, `${job.out}.part`, `${job.out}.gentle`]) fsp.rm(x, { force: true }).catch(() => {});
    }
  }
}

module.exports = { DrumParts };
