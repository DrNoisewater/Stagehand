// 4.64: the Quest app and Stagehand find each other and prove who they are (src/companion/findpc.js, link.js,
// handshake.js; src/main/services/companion.js, vrcode.js), over real connections on this machine. And how the app comes
// along with a newer Stagehand (quest.js, pictures.js): at the start, late, and when a copy doesn't work.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire, register } from 'node:module';
import { fileURLToPath } from 'node:url';
import { sha256, mac, hex, nonce } from '../src/companion/handshake.js';
import { networks, firstOpen, PcFinder, PORT } from '../src/companion/findpc.js';
import { PcLink } from '../src/companion/link.js';
import { Pictures } from '../src/companion/pictures.js';

const require = createRequire(import.meta.url);
const { Companion } = require('../src/main/services/companion.js');
const { Settings } = require('../src/main/services/settings.js');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'questlink-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('the headset’s own sums are the computer’s', () => {
  for (const t of ['', 'abc', 'é♯𝄞', 'x'.repeat(5000)]) {
    assert.equal(hex(sha256(t)), crypto.createHash('sha256').update(t).digest('hex'));
    const key = crypto.randomBytes(32).toString('hex');
    assert.equal(mac(key, t), crypto.createHmac('sha256', Buffer.from(key, 'hex')).update(t).digest('hex'));
  }
  assert.match(nonce(), /^[0-9a-f]{32}$/);
});

/** Pretend connections: `up` is who answers ('host:port'). */
function town(up) {
  const tried = [];
  const connect = (host, port) => {
    const s = { host, readyState: 0, close: () => (s.readyState = 3) };
    tried.push(`${host}:${port}`);
    setTimeout(() => {
      if (s.readyState) return;
      if (up.has(`${host}:${port}`)) (s.readyState = 1), s.onopen && s.onopen();
      else (s.readyState = 3), s.onclose && s.onclose();
    }, 1);
    return s;
  };
  return { tried, connect };
}
test('finding the computer: where it was, then the whole network, and not that again for a while', async () => {
  assert.deepEqual(networks(['192.168.7.20'], [{ host: '10.0.0.4' }]), ['192.168.7', '10.0.0']);
  assert.equal(networks([], [])[0], '192.168.1');
  assert.deepEqual(networks(['172.32.0.9', '8.8.8.8'], [{ host: '172.20.1.1' }])[0], '172.20.1');

  const up = new Set();
  let now = 0;
  let looks = 0;
  const { tried, connect } = town(up);
  let known = [{ host: '192.168.7.30', port: PORT + 2 }];
  const f = new PcFinder({ connect, known: () => known, mine: async () => ['192.168.7.20'], onLook: () => looks++, now: () => now, wait: 50 });
  up.add(`192.168.7.30:${PORT + 2}`);
  assert.equal((await f.find()).host, '192.168.7.30');
  assert.equal(looks, 0);
  up.clear();
  assert.equal(await f.find(), null); // Stagehand is closed
  assert.equal(looks, 1);
  assert.ok(tried.includes(`192.168.7.254:${PORT}`));
  up.add(`192.168.7.31:${PORT}`); // the router gave it a new address
  assert.equal(await f.find(), null); // (not all over again at once)
  assert.equal(looks, 1);
  now = 20000;
  assert.equal((await f.find()).host, '192.168.7.31');
  known = [];
  up.add(`127.0.0.1:${PORT}`); // the cable
  assert.equal((await f.find()).host, '127.0.0.1');
  assert.equal(await firstOpen([], connect, 10), null);
});

let n = 0;
const links = [];
test.afterEach(() => links.splice(0).forEach((l) => l.stop()));
async function pc() {
  const dir = path.join(tmp, String(++n));
  fs.mkdirSync(dir);
  const settings = new Settings(path.join(dir, 'settings.json'));
  await settings.load();
  settings.set({ companion: { port: 0 } });
  const songs = Array.from({ length: 900 }, (_, i) => ({ id: `s${i}`, title: `Ünïcode Söng 𝄞 number ${i} with a long name to go on with`, artist: `Band ${i}`, arrangements: [{ type: 'lead' }], length: 200 }));
  const c = new Companion({ dir: path.join(dir, 'Quest'), settings, library: { songs: () => songs, get: () => null }, staticDir: `${ROOT}/src/companion`, rendererDir: `${ROOT}/src/renderer`, version: '1.2.3' });
  await c.setOn(true);
  return c;
}
/** The app's side, as quest.js does it, without the picture. */
function app(c, saved = {}) {
  const heard = [];
  let mine = '';
  const link = new PcLink({
    open: () => new WebSocket(`ws://127.0.0.1:${c.port}/app`),
    hello: (l) => l.send({ type: 'hello', id: saved.id || null, nonce: (mine = nonce()), name: 'Meta Quest app' }),
    on: (what, m) => {
      heard.push(what === 'sound' ? { type: 'sound' } : m || { type: what });
      if (what === 'challenge') link.send({ type: 'answer', mac: mac(saved.key || '', `app|${mine}|${(link.theirs = m.nonce)}`) });
      if (what === 'welcome') {
        if (m.token) (saved.id = m.device.id), (saved.key = hex(sha256(m.token)));
        else link.proven = m.proof === mac(saved.key, `pc|${link.theirs}|${mine}`);
      }
    },
  });
  links.push(link);
  link.start();
  const until = async (type) => {
    for (let i = 0; i < 300; i++) {
      const m = heard.find((x) => x.type === type);
      if (m) return m;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(`Never heard ${type}: ${heard.map((x) => x.type)}`);
  };
  return { link, heard, saved, until, mine: () => mine };
}

test('the code once, then in by itself; and the computer proves who it is too', async (t) => {
  const c = await pc();
  t.after(() => c.stop());
  const a = app(c);
  await a.until('need-code');
  a.link.send({ type: 'pair', code: c.code === '0000' ? '1111' : '0000', name: 'Meta Quest app' });
  await a.until('bad-code');
  a.link.send({ type: 'pair', code: c.code, name: 'Meta Quest app' });
  const w = await a.until('welcome');
  assert.equal(w.pc.version, '1.2.3');
  assert.ok(w.at.every((x) => x.host && x.port === c.port));
  await a.until('library');
  assert.equal(a.link.songs.length, 900); // (it came in pieces, whole)
  assert.equal(a.link.songs.find((x) => x.id === 's899').title, 'Ünïcode Söng 𝄞 number 899 with a long name to go on with');
  a.link.stop();

  const b = app(c, a.saved);
  await b.until('welcome');
  assert.ok(b.link.proven && b.link.paired);
  assert.ok(!b.heard.some((x) => x.type === 'need-code' || x.token));
  b.link.stop();

  // somebody who knows the headset's name but not its key gets nothing
  const x = app(c, { id: a.saved.id, key: '00'.repeat(32) });
  await x.until('need-code');
  assert.ok(!x.heard.some((m) => m.type === 'welcome' || m.type === 'library'));
  x.link.stop();
});

test('put on by cable: the first one in needs no code, the next does', async (t) => {
  const c = await pc();
  t.after(() => c.stop());
  c.openHouse(10);
  const a = app(c);
  assert.ok((await a.until('welcome')).token);
  const b = app(c);
  await b.until('need-code');
  a.link.stop();
  b.link.stop();
  assert.equal(c.cfg().devices.length, 1);
});

test('newer files: only what differs, signed', async (t) => {
  const c = await pc();
  t.after(() => c.stop());
  c.openHouse();
  const a = app(c);
  const w = await a.until('welcome');
  const { files } = await c._vrCode();
  assert.ok(files['/quest.js'] && files['/three/three.module.min.js'] && files['/sound/pianogrand.js'] && !files['/app.js']);
  a.link.send({ type: 'code', have: { ...files, '/menu.js': 'old', '/gone.js': 'x' } });
  const m = await a.until('code');
  assert.equal(m.mac, mac(a.saved.key, `code|${a.mine()}|${m.body}`));
  const code = JSON.parse(m.body);
  assert.equal(code.hash, w.code);
  assert.deepEqual(Object.keys(code.files), ['/menu.js']);
  assert.equal(code.files['/menu.js'], fs.readFileSync(`${ROOT}/src/companion/menu.js`, 'utf8').replace(/\r\n/g, '\n'));
  a.link.stop();
});

test('a web page can’t pretend to be the app, and the app’s door leads nowhere else', async (t) => {
  const c = await pc();
  t.after(() => c.stop());
  const knock = (at, origin) =>
    new Promise((resolve) => {
      const r = http.request({ host: '127.0.0.1', port: c.port, path: at, headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', ...(origin && { origin }) } });
      r.on('upgrade', (res, s) => (s.destroy(), resolve(101)));
      r.on('response', (res) => (res.resume(), resolve(res.statusCode)));
      r.on('error', () => resolve(0));
      r.end();
    });
  assert.equal(await knock('/app'), 101);
  assert.equal(await knock('/app', 'https://app.local'), 101);
  assert.notEqual(await knock('/app', 'https://example.com'), 101);
  assert.notEqual(await knock('/ws'), 101);
});

test('the pictures: what counts as none, and one that goes wrong doesn’t end them', () => {
  let t = 0;
  let drawn = 0;
  let seen = true;
  const said = [];
  const p = new Pictures({ drawn: () => drawn, seen: () => seen, now: () => t, onTrouble: (e) => said.push(e.message), onGood: () => said.push('good'), onStuck: (e) => said.push(`stuck: ${e && e.message}`) });
  const go = (ms, frames = 0) => ((t += ms), (drawn += frames), p.look());
  const frame = p.around((bad) => {
    if (bad) throw new Error('oh');
    drawn++;
  });
  go(250, 20);
  seen = false;
  for (let i = 0; i < 100; i++) go(500); // asleep on the table
  drawn += 1000; // (flat pictures, seen by nobody)
  go(500);
  assert.deepEqual(said, []);
  seen = true;
  go(3600e3); // the headset slept for an hour in between
  for (let i = 0; i < 7; i++) go(500);
  assert.deepEqual(said, []); // not quite five seconds yet
  frame(false);
  go(500);
  for (let i = 0; i < 9; i++) frame(true), go(500);
  assert.ok(!said.some((x) => /stuck/.test(x)));
  go(500), go(500);
  assert.equal(said.filter((x) => x === 'stuck: oh').length, 1);
  for (let i = 0; i < 3; i++) go(250, 150);
  assert.equal(said.at(-1), 'good');
});

// quest.js itself, with a pretend stage (vr.js), pretend speakers, and boot.js pretended by the test
const stages = [];
const made = { fail: null, broken: null };
globalThis.__made = (o) => {
  if (made.fail) throw new Error(made.fail);
  const s = {
    o,
    busy: false,
    broken: made.broken,
    view: 'visible',
    inVr: false,
    stats: { total: 0 },
    prefs: {},
    gone: [],
    renderer: { setAnimationLoop: (f) => (s.frame = f), xr: { getSession: () => (s.inVr ? { visibilityState: s.view } : null) } },
    start: () => s.renderer.setAnimationLoop(() => {
      if (s.broken) throw new Error(s.broken);
      s.stats.total++;
    }),
    stop: () => s.gone.push('stop'),
    dispose: () => s.gone.push('dispose'),
    enter: async () => void (s.inVr = true),
    exit: () => ((s.inVr = false), s.gone.push('exit'), setTimeout(() => o.onExit({ cut: false }), 5)),
    link: () => {},
  };
  setInterval(() => s.frame && !s.gone.includes('stop') && s.frame(), 5);
  stages.push(s);
  return s;
};
const pretend = { './vr.js': 'export const createStage = (o) => globalThis.__made(o);', './headaudio.js': 'export class HeadAudio { unlock() { return Promise.resolve(); } relink() {} onSong() {} }' };
register(`data:text/javascript,${encodeURIComponent(`const P = ${JSON.stringify(pretend)};
export const resolve = (s, c, next) => (P[s] && /quest\\.js/.test(c.parentURL || '') ? { url: 'data:text/javascript,' + encodeURIComponent(P[s]), shortCircuit: true } : next(s, c));`)}`);

const box = new Map();
globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => void box.set(k, String(v)) };
globalThis.window ??= new EventTarget();
globalThis.document ??= { getElementById: () => ({}) };
const Real = globalThis.WebSocket;
const ticks = [];
const every = globalThis.setInterval;
globalThis.setInterval = (...a) => (ticks.push(every(...a)), ticks.at(-1)); // (the app never ends by itself)
test.after(() => ((globalThis.WebSocket = Real), (globalThis.setInterval = every)));
const till = async (is, ms = 8000) => {
  for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 15))) if (await is()) return true;
  return false;
};
/** The app on this computer: runs quest.js as boot.js does. from: the copy came from a computer (not the one packed in the app). */
async function run(c, { hash = 'aaaaaaaaaaaaaaaa', bad = null, from = true } = {}) {
  // (nothing here looks round a real network: only this one computer answers)
  globalThis.WebSocket = function (url) {
    if (/127\.0\.0\.1/.test(url) && c.at.port) return new Real(`ws://127.0.0.1:${c.at.port}/app`);
    const nobody = { readyState: 0, close() {} };
    setTimeout(() => nobody.onclose && nobody.onclose(), 5);
    return nobody;
  };
  box.set('stagehand.boot', JSON.stringify(from ? { trying: { hash, n: 1 } } : {}));
  const did = { kept: null, again: 0, fine: 0, quit: 0, error: null };
  const boot = { code: { hash, files: {} }, bad, keep: async (m) => void (did.kept = m), restart: async () => void did.again++, fine: () => did.fine++, quit: () => did.quit++ };
  const { start } = await import('../src/companion/quest.js');
  did.start = start(boot).catch((e) => (did.error = e));
  return did;
}
const know = (d) => box.set('stagehand.quest', JSON.stringify(d));
const copyOf = (c) => (c.status().devices.find((d) => d.online) || {}).copy;
/** A computer that this headset is paired with already. */
async function paired(t) {
  const c = await pc();
  c.at = { port: c.port };
  c.said = [];
  c.log = (s) => c.said.push(s);
  t.after(() => c.stop());
  t.after(() => {
    if (globalThis.__quest) globalThis.__quest.link.stop();
    ticks.splice(0).forEach(clearInterval);
    stages.length = 0;
  });
  const key = crypto.randomBytes(24).toString('base64url');
  c.settings.set({ companion: { devices: [{ id: 'q_1', name: 'Quest', hash: crypto.createHash('sha256').update(key).digest('hex'), added: 1, seen: 1 }] } });
  know({ id: 'q_1', key: hex(sha256(key)) });
  made.fail = made.broken = null;
  return c;
}

test('newer files are waited for at the start, however long they take', async (t) => {
  const c = await paired(t);
  const send = c._sendCode.bind(c);
  c._sendCode = (...a) => new Promise((r) => setTimeout(r, 2800)).then(() => send(...a)); // a slow Wi-Fi: past the 2.5 s an answer gets
  const did = await run(c);
  assert.ok(await till(() => did.again === 1));
  assert.equal(stages.length, 0); // nothing was shown before
  const { hash, files } = await c._vrCode();
  assert.equal(did.kept.hash, hash);
  assert.deepEqual(did.kept.all, files);
  await did.start;
  assert.equal(did.error, null);
});

test('late ones: in place when nothing is going on, never into a song', async (t) => {
  const c = await paired(t);
  const port = c.at.port;
  c.at.port = 0; // Stagehand is closed
  const did = await run(c);
  assert.ok(await till(() => stages.length === 1 && stages[0].inVr));
  const s = stages[0];
  s.busy = true; // (a song, as far as the stage knows)
  await new Promise((r) => setTimeout(r, 400));
  c.at.port = port;
  assert.ok(await till(() => did.kept));
  assert.equal(copyOf(c), 'updating');
  assert.equal(s.o.waiting(), null); // no card over the song
  await new Promise((r) => setTimeout(r, 1100));
  assert.equal(did.again, 0);
  assert.deepEqual(s.gone, []);
  const was = performance.now;
  s.busy = false;
  await new Promise((r) => setTimeout(r, 1100));
  assert.equal(did.again, 0); // not in a short break either
  performance.now = () => was.call(performance) + 15000;
  t.after(() => (performance.now = was));
  assert.ok(await till(() => s.o.waiting() && s.o.waiting().kind === 'new'));
  assert.ok(await till(() => did.again === 1));
  assert.deepEqual(s.gone, ['exit', 'stop', 'dispose']);
  assert.equal(did.quit, 0); // (it left the headset, not the app)
});

test('a copy that can’t draw makes way within seconds, and the computer knows', async (t) => {
  const c = await paired(t);
  const { hash } = await c._vrCode();
  made.broken = 'hands are gone';
  const did = await run(c, { hash });
  assert.ok(await till(() => stages.length === 1 && stages[0].inVr && copyOf(c) === 'current'));
  const s = stages[0];
  made.broken = null;
  assert.ok(await till(() => did.error, 9000));
  assert.equal(did.error.message, 'hands are gone'); // (so boot.js goes back to the app's own)
  assert.deepEqual(s.gone, ['exit', 'stop', 'dispose']);
  assert.ok(c.said.some((x) => /gets no picture out: Error: hands are gone \| at /.test(x)));

  // the app's own copy says which one failed; one from 4.66.1 or before is known by not asking for it
  const now = await run(c, { bad: hash, from: false });
  assert.ok(await till(() => copyOf(c) === 'bad'));
  assert.equal(now.kept, null);
  // Try it again: the same files under a name that hasn't failed
  c.tryCode('q_1');
  assert.ok(await till(() => now.kept));
  assert.notEqual(now.kept.hash, hash);
  assert.ok(await till(() => now.again === 1));
});

test('one that can’t even begin says so too; the app’s own never gives up', async (t) => {
  const c = await paired(t);
  const { hash } = await c._vrCode();
  made.fail = 'no graphics';
  const did = await run(c, { hash });
  assert.ok(await till(() => did.error));
  assert.ok(await till(() => c.said.some((x) => /gets no picture out: Error: no graphics/.test(x))));
  made.fail = null;
  made.broken = 'oh';
  const own = await run(c, { hash, from: false });
  assert.ok(await till(() => stages.length === 1 && stages[0].inVr));
  assert.ok(await till(() => copyOf(c) === 'dark', 9000));
  await own.start;
  assert.equal(own.error, null);
  assert.deepEqual(stages[0].gone, []);
});

test('older copies don’t say what they are: Settings goes by what they ask for', async (t) => {
  globalThis.WebSocket = Real;
  const c = await pc();
  t.after(() => c.stop());
  c.openHouse();
  const a = app(c);
  await a.until('welcome');
  assert.equal(copyOf(c), null); // too early to tell
  const conn = [...c.conns].find((x) => x.device);
  a.link.send({ type: 'code', have: {} });
  await a.until('code');
  assert.equal(copyOf(c), 'updating');
  conn.copy.sent -= 60000;
  assert.equal(copyOf(c), 'reopen'); // it's still that old copy
  a.link.drop();
  assert.ok(await till(() => c.status().devices.some((d) => !d.online)));
  assert.equal(c.status().devices[0].copy, 'reopen'); // (it's off your head by the time you look)
  a.link.stop();
  Object.assign(conn.copy, { sent: 0, until: conn.copy.since + 2000 });
  assert.equal(c.status().devices[0].copy, null); // it left too soon to tell
  conn.copy.until = conn.copy.since + 60000;
  assert.equal(c.status().devices[0].copy, 'bad'); // it never asked: these are the ones that failed there
});

test('the app says which one it is, and the computer keeps it for when the headset is off', async (t) => {
  const c = await paired(t);
  c.version = '4.70.0';
  const real = globalThis.fetch;
  t.after(() => (globalThis.fetch = real));
  let stamp = { app: '4.64.2', shell: 1 };
  globalThis.fetch = async (url) => (url === '/built.json' ? { json: async () => stamp } : real(url));
  const { hash } = await c._vrCode();
  globalThis.__quest = null;
  await run(c, { hash }); // (it runs what this computer has)
  assert.ok(await till(() => globalThis.__quest)); // (up: so it's stopped at the end)
  const dev = () => c.status().devices[0];
  assert.ok(await till(() => dev().app === '4.64.2'));
  assert.equal(dev().vr, '4.70.0');
  assert.equal(dev().cable, false); // (a new Stagehand alone never asks for the cable)
  globalThis.__quest.link.stop();
  c.conns.forEach((x) => x.close()); // (the headset goes to sleep)
  assert.ok(await till(() => !dev().online));
  assert.deepEqual([dev().app, dev().vr], ['4.64.2', '4.70.0']);
  assert.ok(dev().seen > 1);
});
test('an app from before the stamp: its version isn’t known, and that’s all', async (t) => {
  const c = await paired(t);
  const real = globalThis.fetch;
  t.after(() => (globalThis.fetch = real));
  globalThis.fetch = async (url) => (url === '/built.json' ? { json: async () => ({ hash: 'x', files: {} }) } : real(url));
  const { hash } = await c._vrCode();
  globalThis.__quest = null;
  await run(c, { hash });
  assert.ok(await till(() => globalThis.__quest));
  assert.ok(await till(() => c.settings.get().companion.devices[0].app));
  assert.deepEqual([c.status().devices[0].app, c.status().devices[0].cable], [null, false]);
});
