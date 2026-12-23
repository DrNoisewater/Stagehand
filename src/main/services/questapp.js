'use strict';
/**
 * Puts Stagehand's Quest app on a headset over a USB cable (Settings › Quest headset).
 * Google's adb is fetched for the job and removed again afterwards, and so is the app file.
 */
const fs = require('fs');
const fsp = fs.promises;
const net = require('net');
const path = require('path');
const { once, EventEmitter } = require('events');
const { spawn } = require('child_process');
const { track, killTree } = require('./proctree');
const { unzip } = require('../core/files');

const PKG = 'app.stagehand.quest';
const ACTIVITY = 'android.app.NativeActivity';
const apkUrl = (version) => `https://github.com/DrNoisewater/Stagehand/releases/download/v${version}/Stagehand-Quest.apk`;
const ADB_URL = 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip';
const APP_PORT = 7787; // the port the Quest app tries through the cable

/** Runs a program and says how it ended. Never throws. */
function runProgram(file, args, { signal, timeoutMs = 30000 } = {}) {
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    let child;
    try {
      child = track(spawn(file, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }));
    } catch (e) {
      return resolve({ code: -1, out: e.message });
    }
    const stop = () => killTree(child);
    const timer = setTimeout(stop, timeoutMs);
    if (signal) signal.addEventListener('abort', stop, { once: true });
    const end = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', stop);
      child.stdout.destroy();
      child.stderr.destroy();
      resolve({ code, out });
    };
    const feed = (c) => (out = (out + c).slice(-8000));
    child.stdout.on('data', feed);
    child.stderr.on('data', feed);
    child.on('error', (e) => {
      feed(e.message);
      end(-1);
    });
    child.on('close', end);
    // adb leaves a helper running that holds the pipes open, so 'close' may never come
    child.on('exit', (code) => setTimeout(() => end(code), 300));
  });
}

/** Downloads over HTTPS into a .part file, renamed only when every byte has arrived. */
async function downloadFile(url, file, onPct, { fetchImpl = fetch, signal } = {}) {
  if (!/^https:\/\//.test(url)) throw new Error('Only secure downloads');
  const res = await fetchImpl(url, { redirect: 'follow', signal });
  if (res.url && !/^https:\/\//.test(res.url)) throw new Error('Only secure downloads');
  if (res.status !== 200) throw Object.assign(new Error(`Download failed (${res.status}): ${url}`), { status: res.status });
  const total = res.headers.get('content-encoding') ? 0 : Number(res.headers.get('content-length')) || 0;
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const part = file + '.part';
  const out = fs.createWriteStream(part);
  const failed = new Promise((_, reject) => out.once('error', reject));
  failed.catch(() => {});
  let got = 0;
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      if (!out.write(Buffer.from(value))) await Promise.race([once(out, 'drain'), failed]);
      if (total && onPct) onPct(Math.min(100, Math.floor((got * 100) / total)));
    }
    await Promise.race([new Promise((resolve) => out.end(resolve)), failed]);
    if (total && got !== total) throw new Error('The download stopped early');
    await fsp.rename(part, file);
  } catch (e) {
    out.destroy();
    await fsp.rm(part, { force: true }).catch(() => {});
    throw e;
  }
}

/** Is an adb helper already running on this PC (someone else's)? */
function adbRunning() {
  return new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port: 5037 });
    const end = (yes) => {
      s.destroy();
      resolve(yes);
    };
    s.setTimeout(1000, () => end(false));
    s.once('connect', () => end(true));
    s.once('error', () => end(false));
  });
}

/** The lines of `adb devices -l` as { serial, state, model, product }. */
function parseDevices(out) {
  const list = [];
  for (const line of String(out).split(/\r?\n/)) {
    const m = /^(\S+)\s+(device|unauthorized|offline|authorizing)\b(.*)$/.exec(line.trim());
    if (!m || m[1].startsWith('emulator-')) continue;
    const tag = (k) => (new RegExp(`\\b${k}:(\\S+)`).exec(m[3]) || [])[1] || '';
    list.push({ serial: m[1], state: m[2], model: tag('model'), product: tag('product') });
  }
  return list;
}

/** An error whose message is meant for the user. */
const plain = (message) => Object.assign(new Error(message), { plain: true });

class QuestApp extends EventEmitter {
  /**
   * dir: where the downloads go. companion: the Quest companion. version: this Stagehand's.
   * run(file, args, { signal, timeoutMs }) → { code, out }; download(url, file, onPct, { signal }).
   */
  constructor({ dir, companion, version, log = () => {}, run = runProgram, download = null, platform = process.platform, fetchImpl, unzipImpl = unzip, serverRunning = adbRunning, poll = 1500, wait = 10 * 60000, linger = 120000 }) {
    super();
    Object.assign(this, { dir, companion, version, log, run, platform, unzip: unzipImpl, serverRunning, poll, wait, linger });
    this.download = download || ((url, file, onPct, o) => downloadFile(url, file, onPct, { ...o, fetchImpl }));
    this.state = { step: 'idle', pct: 0, error: null, headset: null, fresh: false };
    this.busy = null; // the install under way
    this.abort = null;
    this.ours = false; // we started the adb helper, so we stop it
    this._linger = null;
    this._cleaning = null;
  }

  status() {
    return { ...this.state, busy: !!this.busy, version: this.version };
  }

  _set(patch) {
    const next = { ...this.state, ...patch };
    if (Object.keys(next).every((k) => next[k] === this.state[k])) return;
    this.state = next;
    this.emit('status', this.status());
  }

  get _adbDir() {
    return path.join(this.dir, 'adb');
  }

  get _adb() {
    return path.join(this._adbDir, 'adb.exe');
  }

  get _apk() {
    return path.join(this.dir, 'Stagehand-Quest.apk');
  }

  install() {
    if (this.platform !== 'win32') {
      this._set({ step: 'error', error: 'Only on Windows' });
      return Promise.resolve(this.status());
    }
    if (this.busy) return this.busy;
    const abort = (this.abort = new AbortController());
    this.busy = this._install(abort.signal)
      .then(
        () => ({ step: 'done', error: null }),
        (e) => {
          if (abort.signal.aborted) return { step: 'idle', error: null };
          this.log(`Quest app: ${e.stack || e.message}`);
          return { step: 'error', error: e.plain ? e.message : 'That didn’t work. Check the internet and the cable, then try again.' };
        }
      )
      .then(async (end) => {
        await fsp.rm(this._apk, { force: true }).catch(() => {});
        if (end.step === 'done' && this.ours) this._waitForApp();
        else await this._cleanUp();
        this.busy = null;
        this._set({ ...end, pct: 0 });
        this.emit('status', this.status()); // busy changed
        return this.status();
      });
    return this.busy;
  }

  cancel() {
    if (this.abort) this.abort.abort();
    if (!this.busy) this._set({ step: 'idle', error: null, pct: 0 });
    return this.status();
  }

  /** The app is closing: stop what's under way and leave nothing behind. */
  async quit() {
    if (this.busy) {
      this.abort.abort();
      await this.busy;
    }
    if (this._linger) await this._cleanUp();
    else await this._cleaning;
  }

  /** Runs adb; stops here if the user cancelled. */
  async _cmd(signal, args, timeoutMs) {
    if (signal.aborted) throw new Error('Cancelled');
    const r = await this.run(this._adb, args, { signal, timeoutMs });
    if (signal.aborted) throw new Error('Cancelled');
    return r;
  }

  async _get(signal, url, file) {
    if (signal.aborted) throw new Error('Cancelled');
    await this.download(url, file, (pct) => this._set({ pct }), { signal });
    if (signal.aborted) throw new Error('Cancelled');
  }

  async _install(signal) {
    clearInterval(this._linger);
    this._linger = null;
    await this._cleaning;
    this._set({ step: 'tools', pct: 0, error: null, headset: null, fresh: false });
    const zip = path.join(this.dir, 'platform-tools.zip');
    await fsp.mkdir(this.dir, { recursive: true });
    // still here from the last go (the helper is still running): use it
    if (!(this.ours && fs.existsSync(this._adb))) {
      await this._get(signal, ADB_URL, zip);
      await this.unzip(zip, this._adbDir, { strip: 1 });
      await fsp.rm(zip, { force: true });
    }

    this._set({ step: 'app', pct: 0 });
    try {
      await this._get(signal, apkUrl(this.version), this._apk);
    } catch (e) {
      if (e.status === 404) throw plain('This version of Stagehand has no Quest app yet.');
      throw e;
    }

    this._set({ step: 'plug', pct: 0 });
    if (!this.ours) this.ours = !(await this.serverRunning());
    await this._cmd(signal, ['start-server']);
    const serial = await this._findHeadset(signal);

    this._set({ step: 'copy' });
    const push = () => this._cmd(signal, ['-s', serial, 'install', '-r', '-g', this._apk], 5 * 60000);
    let r = await push();
    if (/INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test(r.out)) {
      // a copy signed differently is on there: it has to go first (its saved piano place goes with it)
      await this._cmd(signal, ['-s', serial, 'uninstall', PKG], 60000);
      this._set({ fresh: true });
      r = await push();
    }
    if (r.code !== 0 || /Failure \[/.test(r.out)) {
      this.log(`Quest app: install said ${r.out}`);
      if (/INSUFFICIENT_STORAGE/.test(r.out)) throw plain('Your headset is full. Make some room, then try again.');
      throw plain('The app didn’t copy over. Check the cable, then try again.');
    }

    await this.companion.setOn(true);
    if (typeof this.companion.openHouse === 'function') this.companion.openHouse(10);
    this._set({ step: 'start' });
    this._known = this._online();
    // through the cable, so the app finds this PC the first time
    await this._cmd(signal, ['-s', serial, 'reverse', `tcp:${APP_PORT}`, `tcp:${this.companion.port}`]);
    const s = await this._cmd(signal, ['-s', serial, 'shell', 'am', 'start', '-n', `${PKG}/${ACTIVITY}`]);
    if (s.code !== 0) this.log(`Quest app: it didn’t open by itself: ${s.out}`); // it's installed all the same
  }

  /** Waits for a Quest to be plugged in and allowed. Phones are left alone. */
  async _findHeadset(signal) {
    const until = Date.now() + this.wait;
    const others = new Set(); // serials that turned out not to be a Quest
    for (;;) {
      const all = parseDevices((await this._cmd(signal, ['devices', '-l'])).out);
      const ready = all.filter((d) => d.state === 'device');
      let quest = ready.find((d) => /quest/i.test(d.model));
      for (const d of quest ? [] : ready) {
        if (others.has(d.serial)) continue;
        const r = await this._cmd(signal, ['-s', d.serial, 'shell', 'getprop', 'ro.product.manufacturer']);
        if (/\b(oculus|meta)\b/i.test(r.out)) {
          quest = d;
          break;
        }
        if (r.code === 0) others.add(d.serial);
      }
      if (quest) {
        this._set({ headset: quest.model.replace(/_/g, ' ') || 'Quest' });
        return quest.serial;
      }
      this._set({ step: all.some((d) => d.state === 'unauthorized') ? 'allow' : 'plug' });
      if (Date.now() >= until) throw plain('No headset showed up. Plug it in, then try again.');
      await new Promise((resolve) => {
        const t = setTimeout(resolve, this.poll);
        signal.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true });
      });
    }
  }

  /** The headsets connected to the companion right now. */
  _online() {
    const st = this.companion.status ? this.companion.status() : null;
    return new Set(((st && st.devices) || []).filter((d) => d.online).map((d) => d.id));
  }

  /** Stopping the helper cuts the cable link, so wait for the app to connect first (or 2 minutes). */
  _waitForApp() {
    const until = Date.now() + this.linger;
    this._linger = setInterval(() => {
      if (Date.now() >= until || [...this._online()].some((id) => !this._known.has(id))) this._cleanUp();
    }, Math.min(1000, this.poll));
    if (this._linger.unref) this._linger.unref();
  }

  /** Stops the adb helper if it's ours, and removes what was downloaded. */
  _cleanUp() {
    clearInterval(this._linger);
    this._linger = null;
    const ours = this.ours;
    this.ours = false;
    this._cleaning = (async () => {
      if (ours && fs.existsSync(this._adb)) await this.run(this._adb, ['kill-server'], { timeoutMs: 8000 });
      // Windows can hold adb.exe for a moment after it stops
      await fsp.rm(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    })().catch((e) => this.log(`Quest app: tidying up: ${e.message}`));
    return this._cleaning;
  }
}

module.exports = { QuestApp, PKG, ACTIVITY, ADB_URL, apkUrl, downloadFile, parseDevices };
