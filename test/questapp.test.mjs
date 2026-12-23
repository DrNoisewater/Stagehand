// Putting the Quest app on a headset over USB (src/main/services/questapp.js), with a pretend adb and downloads.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { QuestApp, PKG, ADB_URL, apkUrl, downloadFile } = require('../src/main/services/questapp.js');

const HEAD = 'List of devices attached\n';
const QUEST = 'Q1 device product:eureka model:Quest_3 device:eureka\n';
const PHONE = 'P1 device product:panther model:Pixel_7 device:panther\n';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'questapp-'));
let n = 0;

/** devices: what each `adb devices` says in turn (the last one repeats). */
function make({ devices = [QUEST], install = [], download, platform = 'win32', running = false, ...more } = {}) {
  const calls = [];
  const dir = path.join(tmp, String(++n));
  let online = [];
  const companion = {
    port: 7790,
    setOn: async (on) => calls.push(`companion on ${on}`),
    openHouse: (m) => calls.push(`open house ${m}`),
    status: () => ({ devices: online }),
  };
  const run = async (file, args) => {
    calls.push(args.join(' '));
    if (args[0] === 'devices') return { code: 0, out: HEAD + (devices.length > 1 ? devices.shift() : devices[0]) };
    if (args.includes('getprop')) return { code: 0, out: args[1] === 'P1' ? 'Google\n' : 'Oculus\n' };
    if (args.includes('install')) return install.shift() || { code: 0, out: 'Success' };
    if (args.includes('am')) online = [{ id: 'a', online: true }];
    return { code: 0, out: '' };
  };
  const dl = download || (async (url, file, onPct) => {
    calls.push(`get ${url}`);
    onPct(50);
    fs.writeFileSync(file, 'x');
  });
  const unzipImpl = async (_zip, to) => {
    fs.mkdirSync(to, { recursive: true });
    fs.writeFileSync(path.join(to, 'adb.exe'), 'x');
  };
  const q = new QuestApp({ dir, companion, version: '9.9.9', run, download: dl, platform, unzipImpl, serverRunning: async () => running, poll: 5, ...more });
  const steps = [];
  q.on('status', (s) => steps.at(-1) !== s.step && steps.push(s.step));
  return { q, calls, steps, dir };
}
const has = (calls, re) => calls.some((c) => re.test(c));
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));
async function test(name, fn) {
  await fn();
  console.log(`ok   ${name}`);
}

await test('happy path: in order, then everything is tidied away', async () => {
  const { q, calls, steps, dir } = make();
  const s = await q.install();
  assert.deepEqual(steps, ['tools', 'app', 'plug', 'copy', 'start', 'done']);
  assert.equal(s.busy, false);
  assert.equal(s.headset, 'Quest 3');
  assert.ok(calls.includes(`get ${ADB_URL}`) && calls.includes(`get ${apkUrl('9.9.9')}`));
  const at = (re) => calls.findIndex((c) => re.test(c));
  assert.ok(at(/install -r -g/) < at(/companion on true/) && at(/open house 10/) < at(/reverse tcp:7787 tcp:7790/));
  assert.ok(at(/reverse/) < at(new RegExp(`am start -n ${PKG}/`)));
  await settle(); // the app connected, so the helper is stopped
  assert.ok(has(calls, /kill-server/));
  assert.ok(!fs.existsSync(dir));
});

await test('someone else’s adb is never stopped', async () => {
  const { q, calls, dir } = make({ running: true });
  await q.install();
  assert.ok(!has(calls, /kill-server/));
  assert.ok(!fs.existsSync(dir));
});

await test('no headset at first, then one', async () => {
  const { q, steps } = make({ devices: ['', '', QUEST] });
  assert.equal((await q.install()).step, 'done');
  assert.ok(steps.includes('plug'));
  await q.quit();
});

await test('not allowed yet, then allowed', async () => {
  const { q, steps } = make({ devices: ['Q1 unauthorized usb:1\n', QUEST] });
  assert.equal((await q.install()).step, 'done');
  assert.ok(steps.includes('allow'));
  await q.quit();
});

await test('a phone is left alone', async () => {
  const { q, calls } = make({ devices: [PHONE + QUEST] });
  await q.install();
  assert.ok(has(calls, /^-s Q1 install/) && !has(calls, /-s P1 /));
  await q.quit();
});

await test('a differently signed copy is replaced', async () => {
  const { q, calls } = make({ install: [{ code: 1, out: 'Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: x]' }] });
  const s = await q.install();
  assert.equal(s.step, 'done');
  assert.equal(s.fresh, true);
  assert.ok(has(calls, new RegExp(`uninstall ${PKG}`)));
  assert.equal(calls.filter((c) => / install -r/.test(c)).length, 2);
  await q.quit();
});

await test('no app for this version', async () => {
  const { q, dir } = make({
    download: async (url, file) => {
      if (url !== ADB_URL) throw Object.assign(new Error('404'), { status: 404 });
      fs.writeFileSync(file, 'x');
    },
  });
  const s = await q.install();
  assert.equal(s.step, 'error');
  assert.equal(s.error, 'This version of Stagehand has no Quest app yet.');
  assert.ok(!fs.existsSync(dir));
});

await test('cancel while waiting for the headset', async () => {
  const { q, calls, dir } = make({ devices: [''], poll: 1000 });
  const going = q.install();
  assert.equal(q.install(), going);
  await settle();
  q.cancel();
  const s = await going;
  assert.equal(s.step, 'idle');
  assert.equal(s.busy, false);
  assert.ok(has(calls, /kill-server/) && !has(calls, / install /));
  assert.ok(!fs.existsSync(dir));
});

await test('a download cut short is refused', async () => {
  const file = path.join(tmp, 'cut.bin');
  const fetchImpl = async () => new Response(new Blob(['abc']).stream(), { status: 200, headers: { 'content-length': '10' } });
  await assert.rejects(downloadFile('https://example.com/a', file, null, { fetchImpl }), /stopped early/);
  assert.ok(!fs.existsSync(file) && !fs.existsSync(file + '.part'));
  await assert.rejects(downloadFile('http://example.com/a', file), /secure/);
});

await test('not on Windows: nothing happens', async () => {
  const { q, calls } = make({ platform: 'linux' });
  const s = await q.install();
  assert.equal(s.error, 'Only on Windows');
  assert.equal(calls.length, 0);
});

fs.rmSync(tmp, { recursive: true, force: true });
