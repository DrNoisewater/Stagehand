'use strict';
/**
 * The Quest companion (4.16): the headset's browser opens a page served by Stagehand on
 * the home network and follows the PC's song. Off until switched on (Settings › Quest headset):
 * nothing listens on the network before that.
 *
 * - HTTPS (the headset only allows VR on a secure page) with Stagehand's own certificate,
 *   made once and kept, so the browser only asks about it once.
 * - Pairing: a 4-digit code shown on the PC; the headset gets a key it keeps, the PC keeps
 *   its fingerprint. Both remember each other; reconnecting needs nothing.
 * - One WebSocket per headset: the library, the song clock and play state from the PC;
 *   song picks, play/pause and seeks from the headset (the page on the PC does them).
 * - 4.64: Stagehand's own Quest app comes in by /app, without HTTPS (it isn't a page, so nothing asks it for a
 *   certificate). It never says its key: both sides prove they have it (handshake.js on the headset's side).
 *
 * Node built-ins only.
 */
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const net = require('net');
const http = require('http');
const https = require('https');
const { execFile } = require('child_process');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { performance } = require('perf_hooks');
const ws = require('../core/ws');
const { makeCert, certNames } = require('../core/selfcert');
const { vrCode, NEEDS_SHELL } = require('./vrcode');

const DEFAULT_PORT = 7787;
const MAX_CONNS = 8;
const WRONG_LIMIT = 5; // wrong codes before the code changes
const PAIR_WAIT = 120e3; // a page that hasn't paired is let go after this
const QUIET = 5000; // ms without a word from a headset that's in the song: it's gone
const SILENT = 3000; // ms without a word (it says something every second): the song is played here meanwhile
const CALM = 2000; // ms it has to be answering again before the song goes back to it
const DEAD = 5 * 60e3; // ms without a word: the link itself is given up
const TYPES = { '.jpg': 'image/jpeg', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.ttf': 'font/ttf', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.avif': 'image/avif', '.ogg': 'audio/ogg' };

/** Milliseconds on a clock both Electron processes share (wall time at start + a steady clock since). */
const nowMs = () => performance.timeOrigin + performance.now();
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const code4 = () => String(crypto.randomInt(0, 10000)).padStart(4, '0');

// network cards that aren't the home network: virtual machines, WSL, VPNs
const VIRTUAL = /vEthernet|VirtualBox|VMware|WSL|Hyper-V|Default Switch|Host-Only|Loopback|docker|veth|^br-|Bluetooth|Teredo|isatap|Npcap|Virtual/i;
const VPN = /VPN|tailscale|ZeroTier|Hamachi|Radmin|WireGuard|Wintun|NordLynx|OpenVPN|TAP-|^tun|^tap|Mullvad|Proton|Surfshark|ExpressVPN|Cisco AnyConnect|GlobalProtect|FortiClient|Zscaler|Cloudflare WARP/i;

/** The PC's addresses on the home network, the likeliest first (with the network card's name). */
function addresses(ifaces = os.networkInterfaces()) {
  const out = [];
  for (const [name, list] of Object.entries(ifaces)) {
    for (const a of list || []) {
      if (a.internal || (a.family !== 'IPv4' && a.family !== 4)) continue;
      if (/^169\.254\./.test(a.address)) continue; // no network yet
      const vpn = VPN.test(name);
      const virtual = vpn || VIRTUAL.test(name);
      // home routers almost always hand out 192.168.x.x or 10.x.x.x; 172.16–31 is mostly WSL, Docker or Hyper-V
      const home = /^192\.168\./.test(a.address) ? 0 : /^10\./.test(a.address) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a.address) ? 2 : 3;
      out.push({ address: a.address, name, vpn, rank: (virtual ? 10 : 0) + home });
    }
  }
  return out.sort((a, b) => a.rank - b.rank).map(({ address, name, vpn }) => ({ address, name, vpn }));
}

const isLoopback = (ip) => !ip || /^(127\.|::1$|::ffff:127\.)/.test(ip);
const plainIp = (ip) => String(ip || '').replace(/^::ffff:/, '');
/** From this computer, its cable, or the home network: the only places the app comes from. */
const isHome = (ip) => isLoopback(ip) || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|f[cd]|fe80:)/i.test(plainIp(ip));
/** The Quest app says where it's from as itself, or not at all; a web page somewhere can't pretend to be it. */
const ownOrigin = (o) => !o || /^https?:\/\/(app\.local|localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
/** Something only a holder of the key (hex) can work out. */
const mac = (key, text) => crypto.createHmac('sha256', Buffer.from(key, 'hex')).update(text).digest('hex');
const same = (a, b) => typeof a === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const ARRIVE = 12e3; // ms newer files take at most to reach the app and be put to use, if it does so at once
const ASKS = 6000; // ms within which an app that wants newer files has asked for them
const isCode = (h) => (/^[0-9a-f]{16}$/.test(h) ? h : null); // the name of a copy of the headset's files
const PIECE = 60000; // letters in one message to the app: its connection takes no long ones (link.js joins them)
/** Sends a text in pieces when it's long, never through the middle of a letter. */
function pieces(send) {
  return (text) => {
    const t = typeof text === 'string' ? text : JSON.stringify(text);
    if (t.length <= PIECE) return send(t);
    let ok = true;
    for (let i = 0; i < t.length; ) {
      let to = Math.min(t.length, i + PIECE);
      if (to < t.length && (t.charCodeAt(to - 1) & 0xfc00) === 0xd800) to--;
      ok = send((to < t.length ? '~0' : '~1') + t.slice(i, to));
      i = to;
    }
    return ok;
  };
}
// how far a visitor from another device got, furthest last
const STEPS = ['knock', 'cert', 'page', 'link'];

function songRow(s) {
  const parts = [];
  for (const a of s.arrangements || []) {
    const t = a.type === 'jvocals' ? 'vocals' : a.type;
    if (t && !parts.includes(t)) parts.push(t);
  }
  // 4.19: when it was last played and added, for the headset's Recent list
  const u = s.user || {};
  return { id: s.id, title: s.title || '', artist: s.artist || '', album: s.album || '', year: s.year || null, length: Math.round(Number(s.length) || 0), parts, played: Number(u.lastPlayed) || 0, added: Number(s.addedAt) || 0 };
}

/** The parts of the song on the PC (lead, rhythm, bass, bonus ones), made safe to pass on. */
function partList(p) {
  if (!p || typeof p !== 'object' || !p.song || !Array.isArray(p.list)) return null;
  const list = p.list
    .filter((x) => x && typeof x.id === 'string' && x.id.length <= 80)
    .slice(0, 12)
    .map((x) => ({ id: x.id, name: String(x.name || x.type || 'Part').slice(0, 40), type: String(x.type || '').slice(0, 12), bonus: !!x.bonus, tuning: x.tuning ? String(x.tuning).slice(0, 40) : '' }));
  return { song: String(p.song), list };
}

/** How the words look on the PC, made safe to pass on (companion/wordlook.js reads it). */
function wordLook(l) {
  const colour = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  const num = (v) => (Number.isFinite(v) ? Math.max(0.5, Math.min(2, v)) : 1);
  const sets = Array.isArray(l.sets) ? l.sets.filter((s) => Array.isArray(s) && s.length === 12 && s.every(colour)).slice(0, 8) : [];
  return { look: l.look === 'line' ? 'line' : 'glow', font: /^[a-z]{1,16}$/.test(l.font) ? l.font : 'stage', scale: num(l.scale), size: num(l.size), next: l.next !== false, plain: colour(l.plain) ? l.plain : undefined, sets: sets.length ? sets : undefined };
}

class Companion extends EventEmitter {
  /**
   * dir: where the certificate is kept. settings: the Settings store (`companion` section).
   * library: { songs() } → song records. staticDir: the page. fontsDir: the app's fonts.
   * artFile(song, size) → a picture file for a song (or null).
   */
  constructor({ dir, settings, library, staticDir, fontsDir = null, rendererDir = null, artFile = null, version = '', log = () => {}, pcName = os.hostname(), exe = process.execPath, platform = process.platform, countLoopback = false }) {
    super();
    this.dir = dir;
    this.settings = settings;
    this.library = library;
    this.staticDir = staticDir;
    this.fontsDir = fontsDir || (rendererDir ? path.join(rendererDir, 'fonts') : null);
    this.rendererDir = rendererDir;
    this.artFile = artFile;
    this.version = version;
    this.log = log;
    this.pcName = pcName;
    this.server = null;
    this.port = null;
    this.code = null;
    this.wrong = 0;
    this.conns = new Set();
    this.last = null; // the last state from the page
    this.words = null; // how the words look on it
    this.chart = null; // the notes the PC's highway shows
    this.sung = new Map(); // the words sung, marked (for a headset joining late)
    this.marks = new Map(); // target id -> 1 hit / 0 miss, this time through
    this.score = null;
    this.parts = null; // 4.19: the song's parts, as the PC last listed them { song, list }
    this.error = null;
    this._libTimer = null;
    this.exe = exe;
    this.platform = platform;
    this.countLoopback = countLoopback; // tests: a visit from this PC counts as one from the headset
    this.reach = null; // the furthest another device got since switched on: { at, from, step }
    this.firewall = null; // Windows Firewall, as last checked (Windows only)
    this._fwAt = 0;
    this._fwBusy = null;
    this._sockets = new Set();
    this._left = new Map(); // how the app stood on a headset that has gone (you look here with it off your head)
    this.houseUntil = 0; // 4.64: the app just put on by cable is let in without a code
  }

  cfg() {
    const c = (this.settings.get() && this.settings.get().companion) || {};
    return { on: !!c.on, port: c.port === 0 ? 0 : Number(c.port) || DEFAULT_PORT, devices: Array.isArray(c.devices) ? c.devices : [] };
  }

  /** At app start: listen only if it was left on. */
  async startup() {
    if (this.cfg().on) await this.start().catch((e) => this.log(`Quest companion failed to start: ${e.message}`));
  }

  status() {
    const c = this.cfg();
    // Windows Firewall looked at again now and then while no headset has got through (Settings shows it)
    if (this.server && this.platform === 'win32' && !this._fwBusy && Date.now() - this._fwAt > 60e3 && !(this.reach && this.reach.step === 'link')) {
      this._fwAt = Date.now();
      setImmediate(() => this.checkFirewall().catch(() => {}));
    }
    const { online, worn, ears } = this._who();
    return {
      on: !!this.server,
      wanted: c.on,
      port: this.port,
      addresses: this.server ? addresses().map((a) => a.address) : [],
      where: this.server ? addresses().map(({ address, name }) => ({ address, name })) : [],
      vpn: this.server ? (addresses().find((a) => a.vpn) || {}).name || null : null,
      url: this.server ? this.urls()[0] || null : null,
      reach: this.server ? this.reach : null,
      firewall: this.server ? this.firewall : null,
      code: this.server ? this.code : null,
      error: this.error,
      clients: online.size,
      worn: worn.size, // headsets on a head now, not just switched on somewhere
      sound: ears.length, // 4.58: headsets that can be heard: on a head, answering, and able to make sound
      early: Math.max(0, ...ears.map((x) => x.early || 0)),
      version: this.version,
      // isApp: the Quest app, not the headset's browser. app: the version it was put on with (null: from before it could
      // say). vr: the Stagehand whose VR code it last ran. cable: only a new app, by cable, will do
      devices: c.devices.map((d) => ({ id: d.id, name: d.name, added: d.added, seen: d.seen, online: online.has(d.id), worn: worn.has(d.id), copy: this._copyOf(d.id), isApp: d.name === 'Meta Quest app', app: (d.app && d.app.v) || null, vr: d.vr || null, cable: d.name === 'Meta Quest app' && ((d.app && d.app.shell) || 1) < NEEDS_SHELL })),
    };
  }

  urls() {
    return addresses().map((a) => `https://${a.address}:${this.port}`);
  }

  async setOn(on) {
    this.settings.set({ companion: { on: !!on } });
    if (on) await this.start();
    else await this.stop();
    return this.status();
  }

  async _cert() {
    const keyFile = path.join(this.dir, 'companion-key.pem');
    const certFile = path.join(this.dir, 'companion-cert.pem');
    try {
      const [key, cert] = await Promise.all([fsp.readFile(keyFile, 'utf8'), fsp.readFile(certFile, 'utf8')]);
      const x = new crypto.X509Certificate(cert);
      // kept while it lasts and still names the PC's address (a router can give the PC a new one)
      const main = addresses()[0];
      const named = !main || (x.subjectAltName || '').split(/,\s*/).includes(`IP Address:${main.address}`);
      if (new Date(x.validTo) - Date.now() > 30 * 24 * 3600e3 && new Date(x.validFrom) <= Date.now() && named) return { key, cert };
    } catch (_) {}
    const made = makeCert({ names: certNames([...addresses().map((a) => a.address), this.pcName]) });
    await fsp.mkdir(this.dir, { recursive: true });
    await fsp.writeFile(keyFile, made.key, { mode: 0o600 });
    await fsp.writeFile(certFile, made.cert);
    return made;
  }

  async start() {
    if (this.server) return this.status();
    this.error = null;
    let key, cert;
    try {
      ({ key, cert } = await this._cert());
    } catch (e) {
      this.error = `Its security certificate couldn't be made (${e.message})`;
      this._changed();
      throw e;
    }
    const tlsServer = https.createServer({ key, cert }, (req, res) => this._http(req, res).catch((e) => {
      this.log(`Quest companion: ${req.url} failed: ${e.message}`);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }));
    tlsServer.on('upgrade', (req, socket) => this._upgrade(req, socket));
    // the headset's first visit, before the certificate is accepted on its warning page, ends this way
    tlsServer.on('tlsClientError', (_e, sock) => this._reached(sock && (sock.remoteAddress || (sock._parent && sock._parent.remoteAddress)), 'cert'));
    // someone typed the address without https:// (the headset's browser then asks with plain http): sent on to https
    const plain = http.createServer((req, res) => this._redirect(req, res));
    plain.on('upgrade', (req, socket) => this._upgrade(req, socket, true)); // the Quest app
    // one port for both: a secure visit starts with a TLS handshake (first byte 22), a plain one with text
    const server = net.createServer((sock) => {
      this._sockets.add(sock);
      sock.on('close', () => this._sockets.delete(sock));
      sock.on('error', () => {});
      this._reached(sock.remoteAddress, 'knock');
      sock.setTimeout(15e3, () => sock.destroy());
      sock.once('data', (buf) => {
        sock.setTimeout(0);
        sock.pause();
        sock.unshift(buf);
        (buf[0] === 0x16 ? tlsServer : plain).emit('connection', sock);
        process.nextTick(() => sock.resume());
      });
    });
    server.on('error', () => {});
    this._tls = tlsServer;
    this._plain = plain;
    const want = this.cfg().port;
    let port = null;
    // the same address every time if we can (the headset keeps it); a nearby one if it's taken
    for (const p of want ? [want, want + 1, want + 2, want + 3, 0] : [0]) {
      try {
        await new Promise((resolve, reject) => {
          const fail = (e) => (server.removeListener('listening', ok), reject(e));
          const ok = () => (server.removeListener('error', fail), resolve());
          server.once('error', fail);
          server.once('listening', ok);
          server.listen(p, '0.0.0.0');
        });
        port = server.address().port;
        break;
      } catch (e) {
        if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') {
          this.error = e.message;
          throw e;
        }
      }
    }
    if (!port) {
      this.error = 'No free network port';
      this._changed();
      throw new Error(this.error);
    }
    this.server = server;
    this.port = port;
    this._vrCode().catch((e) => this.log(`Quest app: the headset's files couldn't be read: ${e.message}`)); // (ready before a headset asks)
    this.reach = null;
    this.firewall = null;
    this._fwAt = 0;
    if (port !== want && want === DEFAULT_PORT && !this.cfg().devices.length) this.settings.set({ companion: { port } });
    this.code = code4();
    this.wrong = 0;
    this.log(`Quest companion on ${this.urls().join(', ') || `port ${port}`}`);
    this._changed();
    this.checkFirewall().catch(() => {});
    return this.status();
  }

  async stop() {
    const s = this.server;
    if (!s) return this.status();
    this.server = null;
    this.port = null;
    this.code = null;
    this._unwatch();
    for (const c of this.conns) (c.vr = false), c.close(1001);
    this.conns.clear();
    const closed = new Promise((r) => s.close(() => r()));
    for (const sock of this._sockets) sock.destroy();
    this._sockets.clear();
    for (const x of [this._tls, this._plain]) if (x && x.closeAllConnections) x.closeAllConnections();
    this._tls = this._plain = null;
    await closed;
    this.log('Quest companion off');
    this._changed();
    return this.status();
  }

  /** 4.64: the app has just been put on a headset by cable: for a while it's let in without a code, by that cable only. */
  openHouse(minutes = 10) {
    this.houseUntil = Date.now() + minutes * 60e3;
  }

  newCode() {
    if (this.server) {
      this.code = code4();
      this.wrong = 0;
      this._changed();
    }
    return this.status();
  }

  forget(id) {
    const devices = this.cfg().devices.filter((d) => d.id !== id);
    this.settings.set({ companion: { devices } });
    for (const c of this.conns) if (c.device && c.device.id === id) {
      c.send(JSON.stringify({ type: 'forgotten' }));
      c.close(4001);
    }
    this._changed();
    return this.status();
  }

  /**
   * Settings › Try it again: a headset that gave up on these files gets them once more. Its app (boot.js) never takes a
   * copy with a name that failed there, so they go under a new one.
   */
  tryCode(id) {
    const now = this._code && this._codeIs;
    if (now) {
      this.settings.set({ companion: { devices: this.cfg().devices.map((d) => (d.id === id ? { ...d, again: { of: now, n: ((d.again && d.again.of === now && d.again.n) || 0) + 1 } } : d)) } });
      for (const c of this.conns) if (c.app && c.device && c.device.id === id) c.close(4002); // (it's back in a moment, and hears the new name)
      this._left.delete(id);
    }
    this._changed();
    return this.status();
  }

  /** Where the page on the PC is (30 times a second while a headset is connected). */
  pushState(st) {
    if (!st || typeof st !== 'object') return;
    const s = {
      type: 'state',
      song: st.song && st.song.id ? { id: String(st.song.id), title: String(st.song.title || ''), artist: String(st.song.artist || ''), length: Number(st.song.length) || 0 } : null,
      pos: Number(st.pos) || 0,
      playing: !!st.playing,
      speed: Number(st.speed) || 1,
      at: Number(st.at) || nowMs(),
      phase: st.phase ? String(st.phase) : null,
      part: st.part ? String(st.part) : null,
      notice: st.notice ? String(st.notice) : null,
      partId: st.partId ? String(st.partId).slice(0, 80) : null,
      sound: st.sound === 'headset' ? 'headset' : 'pc', // 4.58: where the song plays
    };
    if (/^[a-z][a-z0-9-]{0,31}$/.test(st.venue)) s.venue = st.venue; // the background the PC's highway has
    if (Number.isFinite(st.lyricMs) && st.lyricMs) s.lyricMs = Math.max(-5000, Math.min(5000, st.lyricMs)); // the Words timing slider
    // how the words look (said when it changes; kept for a headset joining late)
    if (st.ly && typeof st.ly === 'object') s.ly = this.words = wordLook(st.ly);
    if (Number.isFinite(st.lag) && st.lag) s.lag = Math.max(-0.5, Math.min(0.5, st.lag)); // 4.62: how far the time the PC scores the piano in is from the song's (s)
    const ps = st.pscore; // 4.58: how the piano is going
    if (ps && typeof ps === 'object') s.pscore = { acc: Number(ps.acc) || 0, streak: Number(ps.streak) || 0, judged: Number(ps.judged) || 0, waiting: !!ps.waiting };
    const mx = st.mix; // 4.63.1: the song's and the piano's level, and how late the song is
    if (mx && typeof mx === 'object') {
      const q = mx.match;
      s.mix = { song: Number(mx.song) || 0, piano: Number(mx.piano) || 0, own: !!mx.own, ms: Number(mx.ms) || 0, match: q && /^(tap|done|fail)$/.test(q.step) ? { step: q.step, n: Number(q.n) || 0, of: Number(q.of) || 0 } : null };
    }
    const ds = st.dscore; // 4.65: how the drums are going
    if (ds && typeof ds === 'object') s.dscore = { acc: Number(ds.acc) || 0, streak: Number(ds.streak) || 0, judged: Number(ds.judged) || 0 };
    if (st.kit) s.kit = true; // (a drum kit is plugged into this computer)
    if (typeof st.dprompt === 'string' && st.dprompt) s.dprompt = st.dprompt.slice(0, 120); // what the drums ask of you
    // 4.19: the song's parts (sent when they change; kept for a headset joining late)
    if (st.parts) {
      const pl = partList(st.parts);
      if (pl) this.parts = pl;
    }
    if (this.parts && s.song && this.parts.song !== s.song.id) this.parts = null;
    // 4.61: notes just heard right, before they're scored: [id, early -1 / on time 0 / late 1]
    if (Array.isArray(st.heard)) s.heard = st.heard.filter((e) => Array.isArray(e) && Number.isInteger(e[0])).slice(0, 40).map((e) => [e[0], Math.sign(Number(e[1]) || 0)]);
    // hits and misses from the PC's judge (only what's new; a headset joining late gets them all, below)
    const j = st.judge && typeof st.judge === 'object' ? st.judge : null;
    if (j) {
      if (j.reset || j.off) this.marks.clear();
      const ev = Array.isArray(j.ev) ? j.ev.filter((e) => Array.isArray(e) && Number.isInteger(e[0])).map((e) => [e[0], e[1] ? 1 : 0]) : [];
      for (const [id, r] of ev) this.marks.set(id, r);
      s.judge = j.off ? { off: true } : { hits: Number(j.hits) || 0, judged: Number(j.judged) || 0, streak: Number(j.streak) || 0, best: Number(j.best) || 0, ev, reset: !!j.reset };
      this.score = j.off ? null : { ...s.judge, ev: undefined, reset: undefined };
    }
    if (st.parts && this.parts) s.parts = this.parts;
    // singing: your voice, the lines so far and the words just marked
    const sg = st.sing && typeof st.sing === 'object' ? st.sing : null;
    if (!sg || sg.reset) this.sung.clear();
    if (sg) {
      const ev = Array.isArray(sg.ev) ? sg.ev.filter((e) => Array.isArray(e) && Number.isInteger(e[0])).slice(0, 2000).map((e) => [e[0], e[1] ? 1 : 0]) : [];
      for (const [word, r] of ev) this.sung.set(word, r);
      s.sing = { v: Number.isFinite(sg.v) ? sg.v : null, ok: !!sg.ok, lines: Number(sg.lines) || 0, of: Number(sg.of) || 0, streak: Number(sg.streak) || 0, acc: Number.isFinite(sg.acc) ? sg.acc : null, ev, reset: !!sg.reset };
    }
    // the tune to sing, or a piano part, being made: how it's going
    const pr = st.prep;
    if (pr && typeof pr === 'object' && (pr.what === 'sing' || pr.what === 'piano')) {
      const say = (v) => (typeof v === 'string' ? v.slice(0, 120) : '');
      s.prep = { what: pr.what, title: say(pr.title), says: say(pr.says), left: say(pr.left), share: Number.isFinite(pr.share) ? Math.max(0, Math.min(1, pr.share)) : null, holds: !!pr.holds };
    }
    this.last = { ...s, judge: undefined, parts: undefined, heard: undefined, ly: undefined };
    const text = JSON.stringify(s);
    for (const c of this.conns) if (c.device) c.send(text);
  }

  /** 4.58: a piece of the song, for the headsets that play it: 'S', rate, its first sample's number, when it's due. */
  pushAudio(a) {
    if (!a || !a.d || !a.d.buffer || a.d.length > 32768 || !Number.isFinite(a.at)) return;
    const buf = Buffer.alloc(24 + a.d.length * 2);
    buf.writeUInt32LE(0x53, 0);
    buf.writeUInt32LE(Number(a.rate) || 48000, 4);
    buf.writeDoubleLE(Number(a.i) || 0, 8);
    buf.writeDoubleLE(a.at, 16);
    Buffer.from(a.d.buffer, a.d.byteOffset, a.d.length * 2).copy(buf, 24);
    for (const c of this.conns) if (this._hears(c)) c.sendBytes(buf);
  }

  /** 4.58: a piano key that just moved ('key'), or a note to sound in the headset ('voice'). */
  pushLive(m) {
    if (m && m.type === 'sheets' && Array.isArray(m.list)) {
      // 4.61: the sheet music's list (kept for a headset joining later)
      this.sheets = { type: 'sheets', list: m.list.filter((x) => x && /^piece:[\w-]{1,40}$/.test(x.id)).slice(0, 5000) };
      const all = JSON.stringify(this.sheets);
      for (const c of this.conns) if (c.device) c.send(all);
      return;
    }
    if (!m || (m.type !== 'key' && m.type !== 'voice' && m.type !== 'drumhit')) return;
    const text = JSON.stringify(m);
    for (const c of this.conns) if (c.device && (m.type !== 'voice' || this._hears(c))) c.send(text);
  }

  /** 4.48: the highway's Enter VR: every connected headset shows its big Enter VR (one tap there starts it). */
  askVr() {
    const text = JSON.stringify({ type: 'ask-vr', at: Date.now() });
    let n = 0;
    for (const c of this.conns) if (c.device) c.send(text), n++;
    return n;
  }

  /** The notes of the part the PC's highway shows (once per song and part), for the VR highway. */
  pushChart(chart) {
    if (!chart || typeof chart !== 'object' || !chart.song) return;
    this.chart = { ...chart, type: 'chart' };
    this.marks.clear();
    this.sung.clear();
    const text = JSON.stringify(this.chart);
    for (const c of this.conns) if (c.device) c.send(text);
  }

  /** What a headset joining now needs: the notes, where the song is, and the marks so far. */
  _catchUp(c) {
    if (this.chart) c.send(JSON.stringify(this.chart));
    if (this.sheets) c.send(JSON.stringify(this.sheets));
    if (this.last) {
      const judge = this.score ? { ...this.score, ev: [...this.marks], reset: true } : undefined;
      const sing = this.last.sing && { ...this.last.sing, ev: [...this.sung], reset: true };
      c.send(JSON.stringify({ ...this.last, judge, sing, parts: this.parts || undefined, ly: this.words || undefined }));
    }
  }

  /** The library changed: the headsets get the new list (once things settle). */
  libraryChanged() {
    if (!this.server || ![...this.conns].some((c) => c.device)) return;
    clearTimeout(this._libTimer);
    this._libTimer = setTimeout(() => {
      const text = JSON.stringify(this._libraryMsg());
      for (const c of this.conns) if (c.device) c.send(text);
    }, 1000);
  }

  _libraryMsg() {
    const songs = (this.library.songs() || []).filter((s) => s && s.id).map(songRow);
    songs.sort((a, b) => a.artist.localeCompare(b.artist, undefined, { sensitivity: 'base' }) || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
    return { type: 'library', songs };
  }

  _changed() {
    this._told = this._whoKey();
    this.emit('status', this.status());
  }

  /** Who's there: headsets that answer, the ones on a head, and the ones that would hear the song. */
  _who() {
    const here = [...this.conns].filter((x) => x.device && !this._asleep(x));
    return { online: new Set(here.map((x) => x.device.id)), worn: new Set(here.filter((x) => x.vr).map((x) => x.device.id)), ears: here.filter((x) => this._hears(x)) };
  }
  _whoKey() {
    const w = this._who();
    return `${[...w.online]}|${[...w.worn]}|${w.ears.length}`;
  }

  /** Not a word for a while: the headset sleeps, is switched off or out of Wi-Fi, though the link itself still looks open. */
  _asleep(c) {
    return Date.now() - c.heard > QUIET;
  }
  /** Would somebody hear the song in this headset, now? Only then does it go there: else this computer plays it. */
  _hears(c) {
    const now = Date.now();
    if (!c.device || !c.sound || !c.vr) return false;
    if (now - c.heard > SILENT) c.hushed = now;
    return !c.hushed || now - c.hushed > CALM;
  }

  // ------------------------------------------------- can the headset get here --
  /** Another device got this far (only the furthest step is kept; a new device starts over). */
  _reached(ip, step) {
    if (!this.server) return;
    if (isLoopback(ip) && !this.countLoopback) return;
    const from = plainIp(ip);
    const r = this.reach;
    if (r && r.from === from && STEPS.indexOf(step) <= STEPS.indexOf(r.step)) {
      r.at = Date.now();
      return;
    }
    if (r && r.from !== from && STEPS.indexOf(step) < STEPS.indexOf(r.step) && Date.now() - r.at < 60e3) return;
    this.reach = { at: Date.now(), from, step };
    this._changed();
  }

  _redirect(req, res) {
    const host = /^[A-Za-z0-9.\-[\]:]{1,100}$/.test(req.headers.host || '') ? req.headers.host : `${addresses()[0] ? addresses()[0].address : 'localhost'}:${this.port}`;
    const to = `https://${host}${req.url && req.url.startsWith('/') ? req.url : '/'}`;
    const safe = to.replace(/[<>"&]/g, '');
    res.writeHead(307, { Location: to, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' });
    res.end(`<!doctype html><meta charset="utf-8"><title>Stagehand</title><p>Stagehand is at <a href="${safe}">${safe}</a></p>`);
  }

  /**
   * Windows Firewall (Windows only): which network the PC is on (Private or Public) and whether
   * Stagehand is let in, blocked, or has no rule yet. Asks Windows only; changes nothing.
   * → { state: 'allowed' | 'blocked' | 'no-rule' | 'off' | 'unknown', network, netName, at }
   */
  async checkFirewall() {
    if (this.platform !== 'win32' || !this.server) return null;
    if (this._fwBusy) return this._fwBusy;
    this._fwBusy = (async () => {
      const main = addresses()[0];
      const exe = this.exe.replace(/'/g, "''");
      const script = `$ErrorActionPreference='SilentlyContinue'
$exe='${exe}'
$o=@{}
$o.nets=@(Get-NetConnectionProfile | % { @{ alias=$_.InterfaceAlias; name=$_.Name; cat=$_.NetworkCategory.ToString() } })
$o.profiles=@(Get-NetFirewallProfile -PolicyStore ActiveStore | % { @{ name=$_.Name; on=$_.Enabled.ToString(); allowRules=$_.AllowInboundRules.ToString(); inbound=$_.DefaultInboundAction.ToString() } })
$f=@(Get-NetFirewallApplicationFilter -PolicyStore ActiveStore | ? { $_.Program -and ([Environment]::ExpandEnvironmentVariables($_.Program) -ieq $exe) })
$r=@($f | Get-NetFirewallRule) + @(Get-NetFirewallRule -DisplayName 'Stagehand Quest headset' -PolicyStore ActiveStore)
$o.rules=@($r | ? { $_ -and $_.Direction.ToString() -eq 'Inbound' -and $_.Enabled.ToString() -eq 'True' } | % { @{ name=$_.DisplayName; action=$_.Action.ToString(); profile=$_.Profile.ToString() } })
$o | ConvertTo-Json -Depth 4 -Compress`;
      const out = await runPowerShell(script, 30e3).catch(() => null);
      this.firewall = readFirewall(out, main ? main.name : null);
      this._fwAt = Date.now();
      this._changed();
      return this.firewall;
    })().finally(() => (this._fwBusy = null));
    return this._fwBusy;
  }

  /**
   * The "let the headset in" button: one rule letting devices on the home network reach
   * Stagehand's companion port (Windows asks for permission first), and the block rules
   * Windows makes when its own question was closed turned off.
   * → { ok, cancelled, firewall }
   */
  async allowFirewall() {
    if (this.platform !== 'win32') return { ok: false, firewall: null };
    const exe = this.exe.replace(/'/g, "''");
    const ports = [...new Set([this.port || DEFAULT_PORT, DEFAULT_PORT, DEFAULT_PORT + 1, DEFAULT_PORT + 2, DEFAULT_PORT + 3])].join(',');
    const inner = `$exe='${exe}'
Get-NetFirewallApplicationFilter | ? { $_.Program -and ([Environment]::ExpandEnvironmentVariables($_.Program) -ieq $exe) } | Get-NetFirewallRule | ? { $_.Direction.ToString() -eq 'Inbound' -and $_.Action.ToString() -eq 'Block' } | Disable-NetFirewallRule
Remove-NetFirewallRule -DisplayName 'Stagehand Quest headset' -ErrorAction SilentlyContinue
New-NetFirewallRule -DisplayName 'Stagehand Quest headset' -Description 'Lets a Meta Quest on your home network open Stagehand (Settings, Quest headset).' -Direction Inbound -Action Allow -Protocol TCP -LocalPort ${ports} -Program $exe -RemoteAddress @('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16') -Profile Any | Out-Null
exit 0`;
    const b64 = Buffer.from(inner, 'utf16le').toString('base64');
    const outer = `try { $p = Start-Process powershell -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','${b64}'; exit $p.ExitCode } catch { exit 5 }`;
    let code = 0;
    try {
      await runPowerShell(outer, 120e3);
    } catch (e) {
      code = typeof e.code === 'number' ? e.code : 1;
    }
    const firewall = await this.checkFirewall().catch(() => null);
    return { ok: code === 0, cancelled: code === 5, firewall };
  }

  // ------------------------------------------------------------ the page --
  async _http(req, res) {
    const u = new URL(req.url, 'https://x');
    const head = { 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, head);
      return res.end();
    }
    const parts = u.pathname.split('/').filter(Boolean).map((p) => decodeURIComponent(p));
    if (parts[0] === 'art') {
      const dev = this._deviceFor(u.searchParams.get('k'));
      const song = dev && parts[1] ? this.library.get(parts[1]) : null;
      const file = song && this.artFile ? await this.artFile(song, Math.min(512, Number(u.searchParams.get('size')) || 256)).catch(() => null) : null;
      if (!file) {
        res.writeHead(404, head);
        return res.end();
      }
      const buf = await fsp.readFile(file);
      res.writeHead(200, { ...head, 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400' });
      return res.end(buf);
    }
    let base = this.staticDir;
    let rel = parts.length ? parts : ['index.html'];
    if (rel.length === 1 && rel[0] === 'index.html') this._reached(req.socket && req.socket.remoteAddress, 'page');
    if (parts[0] === 'sound' && this.rendererDir) {
      // 4.58: the piano's sounds, so the headset can make them itself (only these files)
      base = path.join(this.rendererDir, 'js');
      rel = parts.length === 2 && /^piano(voices|grand|funny)\.js$/.test(parts[1]) ? [parts[1]] : ['..'];
    } else if (/^renderer\/js\/(searchmatch|drumsound|drumlevels)\.js$/.test(parts.join('/')) && this.rendererDir) {
      base = path.join(this.rendererDir, 'js'); // the search box's matching, and the drum kit's sounds: as the PC has them
      rel = [parts[2]];
    } else if (parts[0] === 'sounds' && this.rendererDir) {
      base = path.join(this.rendererDir, 'sounds');
      rel = parts.slice(1);
    } else if (parts[0] === 'fonts' && this.fontsDir) {
      base = this.fontsDir;
      rel = parts.slice(1);
    } else if ((parts[0] === 'three' || parts[0] === 'venues') && this.rendererDir) {
      // shared with the app: the 3D library and the venue pictures
      base = parts[0] === 'three' ? path.join(this.rendererDir, 'vendor', 'three') : path.join(this.rendererDir, 'venues');
      rel = parts.slice(1);
    }
    if (rel.some((p) => p === '..' || p.includes('\\') || p.includes('\0'))) {
      res.writeHead(404, head);
      return res.end();
    }
    const file = path.join(base, ...rel);
    if (!(file + path.sep).startsWith(base + path.sep) && file !== base) {
      res.writeHead(404, head);
      return res.end();
    }
    let buf;
    try {
      buf = await fsp.readFile(file);
    } catch (_) {
      res.writeHead(404, head);
      return res.end();
    }
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const extra = type.startsWith('text/html') ? { 'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; connect-src 'self' wss:; style-src 'self' 'unsafe-inline'; font-src 'self'" } : {};
    res.writeHead(200, { ...head, ...extra, 'Content-Type': type, 'Content-Length': buf.length });
    res.end(req.method === 'HEAD' ? undefined : buf);
  }

  _deviceFor(token) {
    if (!token || typeof token !== 'string' || token.length < 20) return null;
    const h = hash(token);
    return this.cfg().devices.find((d) => d.hash === h) || null;
  }

  // ------------------------------------------------------------ the link --
  _upgrade(req, socket, plain = false) {
    const u = new URL(req.url, 'https://x');
    const ok = plain ? u.pathname === '/app' && isHome(socket.remoteAddress) && ownOrigin(req.headers.origin) : u.pathname === '/ws';
    if (!ok || this.conns.size >= MAX_CONNS) return socket.end('HTTP/1.1 404 Not Found\r\n\r\n');
    const c = ws.accept(req, socket);
    if (!c) return;
    c.app = plain;
    c.copy = { runs: null, bad: null, next: null, want: null, sent: 0, since: 0 };
    c.cable = plain && isLoopback(socket.remoteAddress);
    if (plain) c.send = pieces(c.send.bind(c));
    this._reached(socket.remoteAddress, 'link');
    c.device = null;
    c.heard = Date.now();
    this.conns.add(c);
    this._watch();
    c.waitTimer = setTimeout(() => !c.device && c.close(4000), PAIR_WAIT);
    c.on('message', (text) => {
      let m;
      try {
        m = JSON.parse(text);
      } catch (_) {
        return;
      }
      if (m && typeof m === 'object') this._message(c, m);
    });
    c.on('close', () => {
      clearTimeout(c.waitTimer);
      const had = !!c.device;
      if (had && c.copy.want) this._left.set(c.device.id, Object.assign(c.copy, { until: Date.now() }));
      this.conns.delete(c);
      this._gone(c);
      if (had) this._keepDevice(c.device.id, { seen: Date.now() });
      if (had) this._changed();
    });
  }

  /** 4.62: a headset that was in the song has gone quiet (off your head and asleep, out of Wi-Fi): the song stops there. */
  _gone(c) {
    if (!c.vr || c.lost) return;
    c.lost = true; // (said once; a word from it and it's back)
    if (this.last && this.last.playing && ![...this.conns].some((x) => x.vr && !x.lost)) this.emit('cmd', { type: 'pause', gone: true });
  }
  /** Looks for that while a headset is linked (it says something at least once a second), and tells the page who's there. */
  _watch() {
    if (this._watching) return;
    this._watching = setInterval(() => {
      const now = Date.now();
      for (const c of this.conns) {
        if (c.vr && now - c.heard > QUIET) this._gone(c);
        if (now - c.heard > DEAD) c.socket.destroy(); // (it makes a new link when it wakes up)
      }
      if (this._whoKey() !== this._told) this._changed();
      if (!this.conns.size) this._unwatch();
    }, 500);
    if (this._watching.unref) this._watching.unref();
  }
  _unwatch() {
    clearInterval(this._watching);
    this._watching = null;
  }

  /** Keeps something heard from a known headset (not for one that was forgotten). */
  _keepDevice(id, more) {
    const devices = this.cfg().devices;
    if (devices.some((d) => d.id === id)) this.settings.set({ companion: { devices: devices.map((d) => (d.id === id ? { ...d, ...more } : d)) } });
  }

  _welcome(c, dev, extra = {}) {
    clearTimeout(c.waitTimer);
    c.device = { id: dev.id, name: dev.name };
    const devices = this.cfg().devices.map((d) => (d.id === dev.id ? { ...d, seen: Date.now() } : d));
    this.settings.set({ companion: { devices } });
    const rest = (more = {}) => {
      c.send(JSON.stringify({ type: 'welcome', ...extra, ...more, device: c.device, pc: { name: this.pcName, version: this.version }, now: nowMs() }));
      c.send(JSON.stringify(this._libraryMsg()));
      this._catchUp(c);
      this._changed();
    };
    if (!c.app) return rest();
    // (the app also hears where this computer can be found next time, and which headset files it has)
    const at = addresses().map((a) => ({ host: a.address, port: this.port }));
    this._vrCode().then(
      (code) => {
        // (the name it goes by on this headset: another one than the real one after Try it again)
        const it = c.copy;
        const again = dev.again && dev.again.of === code.hash && it.runs !== code.hash ? dev.again.n : 0;
        it.want = again ? hash(`${code.hash}|${again}`).slice(0, 16) : code.hash;
        it.since = Date.now();
        if (it.runs === it.want) this._keepDevice(dev.id, { vr: this.version }); // (it runs this Stagehand's)
        this.log(`Quest app: ${dev.id} runs ${it.runs ? `VR code ${it.runs}` : 'an older copy (4.66.1 or before)'}, this computer has ${it.want}${it.bad ? `; ${it.bad} didn't work there` : ''}`);
        rest({ at, code: it.want });
        if (it.runs !== it.want) this._soon(ASKS + 100, () => !it.runs && !it.sent && this.conns.has(c) && this.log(`Quest app: ${dev.id} doesn't ask for VR code ${it.want}: it didn't work there before`));
      },
      () => rest({ at })
    );
  }
  /** Settings hears again how things stand, a little later. */
  _soon(ms, first = () => {}) {
    const t = setTimeout(() => this.server && (first(), this._changed()), ms);
    if (t.unref) t.unref();
  }

  /**
   * How an app stands with its VR code, or stood when it was last here: 'current'; 'updating'; 'soon' (it has the newest, and goes over to it
   * when nothing's playing); 'reopen' (the same, but only when it's opened again); 'bad' (the newest didn't work
   * there); 'dark' (it's the newest, and its picture stopped); null when there's nothing to say for sure.
   * Copies up to 4.66.1 don't say what they are. They ask for newer files every time they connect, unless those
   * are the very ones that failed there: that's how they're told apart.
   */
  _copyOf(id) {
    const c = [...this.conns].filter((x) => x.app && x.device && x.device.id === id && x.copy.want).pop();
    const it = c ? c.copy : this._left.get(id);
    if (!it) return null;
    const { runs, want, bad, next, sent, since, dark } = it;
    if (runs === want) return dark ? 'dark' : c ? 'current' : null;
    if (bad === want) return 'bad';
    if (sent || next === want) return Date.now() - sent < ARRIVE ? (c ? 'updating' : null) : runs ? 'soon' : 'reopen';
    return !runs && (it.until || Date.now()) - since > ASKS ? 'bad' : null;
  }
  /** The app says how its VR code is doing: something went wrong ('trouble'), or it gets no picture out ('broken'). For the log. */
  _copySays(c, m) {
    const it = c.copy;
    if ((it.said = (it.said || 0) + 1) > 20) return;
    const why = String(m.why || '').replace(/[^\x20-\x7e\u00a0-\uffff]+/g, ' ').slice(0, 900);
    const of = isCode(m.hash);
    this.log(`Quest app: VR code ${of} ${m.is === 'broken' ? 'gets no picture out' : 'had trouble'}: ${why}`);
    if (m.is !== 'broken' || !of) return;
    if (of === it.runs) it.dark = true;
    else it.bad = of;
    this._changed();
  }

  /** A headset we haven't met: it gets a key of its own to keep. */
  _newDevice(c, name) {
    const token = crypto.randomBytes(24).toString('base64url');
    const dev = { id: `q_${crypto.randomBytes(5).toString('hex')}`, name, hash: hash(token), added: Date.now(), seen: Date.now() };
    this.settings.set({ companion: { devices: [...this.cfg().devices, dev] } });
    return this._welcome(c, dev, { token });
  }

  /**
   * 4.64: the Quest app says who it is (hello: its id and a question for us), is asked one back, and answers it. Our
   * welcome answers its question, so it knows this is the computer it was paired with before it takes anything from it.
   */
  _appHello(c, m, name) {
    const ask = () => c.send(JSON.stringify({ type: 'need-code', pc: { name: this.pcName } }));
    if (m.type === 'hello') {
      c.copy = { runs: isCode(m.code), bad: isCode(m.bad), next: isCode(m.next), want: null, sent: 0, since: 0 }; // (which files it runs)
      c.theirs = /^[0-9a-f]{32}$/.test(m.nonce) ? m.nonce : '';
      c.nonce = crypto.randomBytes(16).toString('hex');
      c.claims = this.cfg().devices.find((d) => d.id === m.id) || null;
      if (c.claims) return c.send(JSON.stringify({ type: 'challenge', nonce: c.nonce }));
      if (c.cable && Date.now() < this.houseUntil) {
        this.houseUntil = 0;
        return this._newDevice(c, name);
      }
      return ask();
    }
    const dev = c.claims;
    c.claims = null; // (one try for each question)
    if (!dev || !c.theirs || !same(m.mac, mac(dev.hash, `app|${c.theirs}|${c.nonce}`))) return ask();
    return this._welcome(c, dev, { proof: mac(dev.hash, `pc|${c.nonce}|${c.theirs}`) });
  }

  /** The headset's files as they are on this computer (read once, while Stagehand runs). */
  _vrCode() {
    if (!this._code) {
      this._code = vrCode({ staticDir: this.staticDir, rendererDir: this.rendererDir });
      this._code.then((code) => (this._codeIs = code.hash), () => (this._code = null));
    }
    return this._code;
  }

  /** What the app doesn't have yet of them. have: { address: hash }. Signed, so it runs nothing that isn't from here. */
  async _sendCode(c, have) {
    const code = await this._vrCode();
    const files = {};
    for (const [at, h] of Object.entries(code.files)) if (!have || have[at] !== h) files[at] = code.text(at);
    const body = JSON.stringify({ hash: c.copy.want || code.hash, all: code.files, files });
    const dev = this.cfg().devices.find((d) => c.device && d.id === c.device.id);
    if (!dev) return;
    c.send(JSON.stringify({ type: 'code', body, mac: mac(dev.hash, `code|${c.theirs}|${body}`) }));
    this.log(`Quest app: ${dev.id} asked for VR code ${c.copy.want}: ${Object.keys(files).length} files, ${Math.round(body.length / 1024)} KB`);
    c.copy.sent = Date.now();
    this._changed();
    this._soon(ARRIVE + 100);
  }

  _message(c, m) {
    const name = String(m.name || 'Quest').slice(0, 40);
    c.heard = Date.now();
    c.lost = false;
    if (m.type === 'ping') {
      // the headset works out how far its clock is from ours (allowed before pairing: it says nothing)
      return c.send(JSON.stringify({ type: 'pong', id: m.id, t0: m.t0, pc: nowMs() }));
    }
    if (c.app && (m.type === 'hello' || m.type === 'answer')) return this._appHello(c, m, name);
    if (m.type === 'hello') {
      const dev = this._deviceFor(m.token);
      if (dev) return this._welcome(c, dev);
      return c.send(JSON.stringify({ type: 'need-code', pc: { name: this.pcName } }));
    }
    if (m.type === 'pair') {
      if (!this.code) return;
      if (String(m.code || '') !== this.code) {
        this.wrong++;
        let left = WRONG_LIMIT - this.wrong;
        if (left <= 0) {
          // too many tries: a new code, so guessing gets nowhere
          this.code = code4();
          this.wrong = 0;
          left = WRONG_LIMIT;
          this._changed();
          return c.send(JSON.stringify({ type: 'bad-code', left, changed: true }));
        }
        return c.send(JSON.stringify({ type: 'bad-code', left }));
      }
      this.code = code4(); // a code works once
      this.wrong = 0;
      return this._newDevice(c, name);
    }
    if (!c.device) return;
    if (m.type === 'copy' && c.app) return this._copySays(c, m);
    if (m.type === 'about' && c.app) {
      const v = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(m.app) ? m.app : null;
      const shell = Number.isInteger(m.shell) && m.shell > 0 && m.shell < 1000 ? m.shell : 1;
      this._keepDevice(c.device.id, { app: { v, shell } });
      return this._changed();
    }
    if (m.type === 'code' && c.app) return void this._sendCode(c, m.have).catch((e) => this.log(`Quest app: its code couldn't be sent: ${e.message}`));
    // from a paired headset: the page on the PC does it, exactly as if you'd clicked there
    if (m.type === 'pick' && typeof m.id === 'string' && (this.library.get(m.id) || (this.sheets && this.sheets.list.some((x) => x.id === m.id)))) return this.emit('cmd', { type: 'pick', id: m.id, from: c.device.name });
    if (m.type === 'pause' && m.auto) return this.emit('cmd', { type: 'pause', auto: true }); // the headset's own doing, nobody pressed it
    if (m.type === 'play' || m.type === 'pause' || m.type === 'toggle') return this.emit('cmd', { type: m.type });
    if (m.type === 'seek' && Number.isFinite(Number(m.t))) return this.emit('cmd', { type: 'seek', t: Math.max(0, Number(m.t)) });
    // 4.19: everything from inside the headset: start over, the part, the speed
    if (m.type === 'restart') return this.emit('cmd', { type: 'seek', t: 0 });
    if (m.type === 'mode' && (m.mode === 'piano' || m.mode === 'drums') && typeof m.id === 'string' && this.library.get(m.id)) return this.emit('cmd', { type: 'mode', mode: m.mode, id: m.id });
    // 4.65: air drums in the headset: a hit (its time on this computer's clock), and the drums' choices
    if (m.type === 'drum-hit' && /^(crash|hat|snare|tom1|tom2|floor|ride|kick)$/.test(m.piece) && Number.isFinite(m.at)) return this.emit('cmd', { type: 'drum-hit', piece: m.piece, vel: Math.max(0, Math.min(1, Number(m.vel) || 0.7)), at: m.at, open: !!m.open, quiet: !!m.quiet });
    if (m.type === 'drum-set' && ((m.k === 'level' && /^(easy|medium|hard|expert)$/.test(m.v)) || (m.k === 'limbs' && /^(all|hands|feet)$/.test(m.v)) || (m.k === 'read' && typeof m.v === 'boolean'))) return this.emit('cmd', { type: 'drum-set', k: m.k, v: m.v });
    if (m.type === 'sing-set' && ((m.k === 'on' && typeof m.v === 'boolean') || (m.k === 'level' && /^(easy|medium|hard)$/.test(m.v)))) return this.emit('cmd', { type: 'sing-set', k: m.k, v: m.v });
    if (m.type === 'part' && typeof m.id === 'string' && this.parts && this.parts.list.some((p) => p.id === m.id)) return this.emit('cmd', { type: 'part', id: m.id });
    if (m.type === 'speed' && Number.isFinite(Number(m.to))) return this.emit('cmd', { type: 'speed', to: Math.max(0.25, Math.min(1.5, Number(m.to))) });
    // a background picked in the headset: the PC's highway takes it, as if picked there
    if (m.type === 'venue' && /^[a-z][a-z0-9-]{0,31}$/.test(m.id)) return this.emit('cmd', { type: 'venue', id: m.id });
    // 4.62: it's in the song now, or has left it
    if (m.type === 'vr') {
      if (c.vr === !!m.on) return;
      c.vr = !!m.on;
      c.hushed = 0; // (it says so itself: nothing to wait for)
      return this._changed(); // (the song goes there, or comes back here)
    }
    // 4.58: the headset can be heard (or not), its music choice, and the piano's choices
    if (m.type === 'sound-ready') {
      c.sound = !!m.on;
      c.early = Math.max(0, Math.min(200, Number(m.early) || 0)); // 4.64: how long before its moment the app needs the song, ms
      return this._changed();
    }
    if (m.type === 'sound') return this.emit('cmd', { type: 'sound', to: m.to === 'headset' ? 'headset' : 'pc' });
    if (m.type === 'sound-late') return this.emit('cmd', { type: 'sound-late' });
    if (m.type === 'balance' || m.type === 'song-late') return this.emit('cmd', { type: m.type, dir: Number(m.dir) < 0 ? -1 : 1 }); // 4.63.1
    if (m.type === 'match') return this.emit('cmd', { type: 'match' });
    if (m.type === 'piano-set' && /^(level|hands|wait|names|size)$/.test(m.k) && /^[\w-]{1,16}$/.test(String(m.v))) return this.emit('cmd', { type: 'piano-set', k: m.k, v: m.v });
    if (m.type === 'piano-set' && /^(volume|lows|highs)$/.test(m.k) && Number.isFinite(Number(m.v))) return this.emit('cmd', { type: 'piano-set', k: m.k, v: Math.max(-1, Math.min(1, Number(m.v))) }); // 4.61
    if (m.type === 'library') {
      if (this.sheets) c.send(JSON.stringify(this.sheets));
      return c.send(JSON.stringify(this._libraryMsg()));
    }
  }
}

/** Runs a PowerShell script (Windows); resolves with what it printed. */
function runPowerShell(script, timeout) {
  return new Promise((resolve, reject) => {
    const b64 = Buffer.from(script, 'utf16le').toString('base64');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', b64], { windowsHide: true, timeout, maxBuffer: 4 << 20 }, (err, stdout) => (err ? reject(err) : resolve(String(stdout || ''))));
  });
}

/** What Windows said, in plain terms, for the network card the PC's address is on. */
function readFirewall(text, cardName) {
  const at = Date.now();
  let o = null;
  try {
    o = JSON.parse(String(text || '').trim());
  } catch (_) {}
  if (!o || typeof o !== 'object') return { state: 'unknown', network: null, netName: null, at };
  const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []);
  const nets = arr(o.nets);
  const net0 = nets.find((n) => cardName && String(n.alias).toLowerCase() === String(cardName).toLowerCase()) || nets[0] || null;
  const network = net0 ? ({ Public: 'Public', Private: 'Private', DomainAuthenticated: 'Domain' }[net0.cat] || null) : null;
  const profiles = arr(o.profiles);
  const prof = network && profiles.find((p) => p.name === network);
  if (prof && prof.on === 'False') return { state: 'off', network, netName: net0 && net0.name, at };
  const applies = (r) => !network || /Any/i.test(r.profile) || String(r.profile).split(/,\s*/).includes(network);
  const rules = arr(o.rules).filter(applies);
  let state = 'no-rule';
  if (rules.some((r) => r.action === 'Block')) state = 'blocked';
  else if (prof && prof.allowRules === 'False') state = 'blocked';
  else if (rules.some((r) => r.action === 'Allow')) state = 'allowed';
  else if (prof && prof.inbound === 'Allow') state = 'allowed';
  return { state, network, netName: net0 ? net0.name || null : null, at };
}

module.exports = { Companion, addresses, nowMs, songRow, partList, readFirewall, DEFAULT_PORT };
