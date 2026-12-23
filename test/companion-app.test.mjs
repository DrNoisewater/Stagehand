// 4.64: the Quest app and Stagehand find each other and prove who they are (src/companion/findpc.js, link.js,
// handshake.js; src/main/services/companion.js, vrcode.js), over real connections on this machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { sha256, mac, hex, nonce } from '../src/companion/handshake.js';
import { networks, firstOpen, PcFinder, PORT } from '../src/companion/findpc.js';
import { PcLink } from '../src/companion/link.js';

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
