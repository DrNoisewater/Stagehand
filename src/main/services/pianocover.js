/**
 * 4.51: Pop2Piano piano covers, to try side by side with Stagehand's own piano parts.
 * Runs engine/stagehand_pop2piano.py on the stem engine's Python (PyTorch is already there); its few extra
 * Python parts and the model (about 240 MB) come with the "Pop2Piano" add-on. Each song's cover is kept
 * (by the song's audio), so it's written once.
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const { track } = require('./proctree');

const IS_WIN = process.platform === 'win32';
// pinned versions, tried together with Stagehand's engine (Python 3.12, PyTorch 2.8)
const PACKAGES = ['transformers==5.26.0', 'pretty_midi==0.2.11.post0', 'librosa==1.0.1', 'scipy==1.18.1', 'soundfile'];
const SETUP = 2; // bump when PACKAGES or the model change, so the add-on sets itself up again

class PianoCover extends EventEmitter {
  constructor({ tools, audio, library, dir, script, log = () => {} }) {
    super();
    Object.assign(this, { tools, audio, library, dir, script, log });
    this.busy = new Map(); // songId -> promise
  }

  modelDir() {
    return path.join(this.dir, 'model');
  }
  markFile() {
    return path.join(this.dir, 'ready.json');
  }

  async status() {
    const py = this.tools.enginePython();
    const mark = await fsp.readFile(this.markFile(), 'utf8').then(JSON.parse).catch(() => null);
    return { engine: !!py, installed: !!(py && mark && mark.v === SETUP && mark.python === py) };
  }

  _run(args, onLine) {
    const py = this.tools.enginePython();
    if (!py) return Promise.reject(new Error('The stem engine isn’t set up yet (Settings › Storage and add-ons).'));
    return new Promise((resolve, reject) => {
      const child = track(spawn(py, ['-u', ...args], { env: { ...process.env, ...this.tools.engineEnv(), HF_HUB_DISABLE_TELEMETRY: '1' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
      let err = '';
      let buf = '';
      const lines = (chunk) => {
        buf += chunk;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          if (line.startsWith('ERROR ')) err = line.slice(6);
          if (onLine) onLine(line);
        }
      };
      child.stdout.on('data', (d) => lines(String(d)));
      child.stderr.on('data', (d) => {
        const s = String(d);
        this.log(`Pop2Piano: ${s.trim().slice(-400)}`);
        if (!err && /Error/.test(s)) err = s.trim().split('\n').pop().slice(0, 300);
      });
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err || `Pop2Piano stopped (${code})`))));
    });
  }

  /** The add-on: the extra Python parts, then the model (once). onProgress({ step, value }). */
  async setup(onProgress = () => {}) {
    if (this._setup) return this._setup;
    this._setup = (async () => {
      const py = this.tools.enginePython();
      if (!py) throw new Error('Get the stem engine first (Settings › Storage and add-ons).');
      await fsp.mkdir(this.dir, { recursive: true });
      onProgress({ step: 'Installing Pop2Piano’s parts', value: 0.05 });
      const uv = path.join(this.tools.engineDir, 'uv', 'uv' + (IS_WIN ? '.exe' : ''));
      const install = fs.existsSync(uv) ? [uv, ['pip', 'install', '--python', py, ...PACKAGES]] : [py, ['-m', 'pip', 'install', ...PACKAGES]];
      await new Promise((resolve, reject) => {
        const child = track(spawn(install[0], install[1], { env: { ...process.env, ...this.tools.engineEnv() }, windowsHide: true }));
        let tail = '';
        const keep = (d) => (tail = (tail + String(d)).slice(-600));
        child.stdout.on('data', keep);
        child.stderr.on('data', keep);
        child.on('error', reject);
        child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`Installing Pop2Piano’s parts failed: ${tail.trim().split('\n').pop()}`))));
      });
      onProgress({ step: 'Downloading the Pop2Piano model (about 240 MB)', value: 0.4 });
      await this._run([this.script, '--prefetch', '--cache', this.modelDir()]);
      await fsp.writeFile(this.markFile(), JSON.stringify({ v: SETUP, python: py, at: Date.now() }));
      onProgress({ step: 'Ready', value: 1 });
      return this.status();
    })().finally(() => (this._setup = null));
    return this._setup;
  }

  async remove() {
    await fsp.rm(this.dir, { recursive: true, force: true });
  }

  coverFile(song, composer) {
    return path.join(this.dir, 'covers', `${song.audioKey}-${composer}.json`);
  }

  /** A song's cover: { notes: [[start, end, midi, velocity]] } (seconds in the song). beats: the chart's beat times. */
  async cover(songId, beats, { composer = 'composer1' } = {}, onProgress = () => {}) {
    const song = this.library.get(songId);
    if (!song || !song.audioKey) throw new Error('This song has no audio to listen to.');
    if (!/^composer\d{1,2}$/.test(composer)) composer = 'composer1';
    const file = this.coverFile(song, composer);
    const had = await fsp.readFile(file, 'utf8').then(JSON.parse).catch(() => null);
    if (had && Array.isArray(had.notes)) return had;
    const key = `${songId}|${composer}`;
    if (this.busy.has(key)) return this.busy.get(key);
    const job = (async () => {
      if (!(await this.status()).installed) throw new Error('Get the Pop2Piano add-on first (Settings › Storage and add-ons).');
      onProgress(0);
      const info = await this.audio.prepare(song);
      const wav = this.audio.wavPath(info.key);
      await fsp.mkdir(path.dirname(file), { recursive: true });
      const beatsFile = file + '.beats.json';
      await fsp.writeFile(beatsFile, JSON.stringify((beats || []).filter((b) => Number.isFinite(b))));
      try {
        await this._run([this.script, '--input', wav, '--beats', beatsFile, '--out', file + '.part', '--cache', this.modelDir(), '--composer', composer], (line) => {
          const m = /^PROGRESS ([\d.]+)/.exec(line);
          if (m) onProgress(Number(m[1]));
        });
        await fsp.rename(file + '.part', file);
      } finally {
        await fsp.unlink(beatsFile).catch(() => {});
      }
      return JSON.parse(await fsp.readFile(file, 'utf8'));
    })().finally(() => this.busy.delete(key));
    this.busy.set(key, job);
    return job;
  }
}

module.exports = { PianoCover, PACKAGES };
