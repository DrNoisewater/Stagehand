/** A Quest app somebody already has, against today's Stagehand: does it really come along? In a pretend Quest 3 (IWER). ~2 min.
 * First start, second start, newer files arriving late (also while a song plays), a copy that can't draw, one that
 * can't even start, and a good one after those. Closing and opening the app is a reload; everything else happens in place.
 *   git archive <old commit> quest src package.json build/icon.png | tar -x -C <oldApp>
 *   IWER=<somewhere>/node_modules/iwer/build/iwer.min.js node test/e2e/quest-update.js <oldApp> <outDir>
 * <oldApp> = . is today's own app. Uses this machine's port 7787, as the cable does.
 */
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const OLD = path.resolve(process.argv[2] || '.');
const out = process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), 'questupdate-'));
const { Companion, nowMs } = require('../../src/main/services/companion');
const { Settings } = require('../../src/main/services/settings');
const { vrCode } = require('../../src/main/services/vrcode');
const { stage } = require(path.join(OLD, 'quest', 'stage'));
const rendererDir = path.join(ROOT, 'src', 'renderer');

let bad = 0;
const check = (ok, s) => {
  if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'FAIL', s);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const KIND = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.ogg': 'audio/ogg' };

/** Today's headset files, changed: edits = { file: (text) => text }. */
async function copy(name, edits = {}) {
  const dir = path.join(out, `code-${name}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, 'src', 'companion'), dir, { recursive: true });
  for (const [f, change] of Object.entries(edits)) {
    const was = fs.readFileSync(path.join(dir, f), 'utf8');
    const now = change(was);
    if (now === was) throw new Error(`${name}: nothing changed in ${f}`);
    fs.writeFileSync(path.join(dir, f), now);
  }
  return { dir, hash: (await vrCode({ staticDir: dir, rendererDir })).hash };
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { www, hash: packed } = await stage(path.join(out, 'app'));
  const today = await copy('today');
  const newer = await copy('newer', { 'menu.js': (t) => `${t}\n// a newer one\n` });
  const dark = await copy('dark', { 'vr.js': (t) => t.replace('    renderer.render(scene, camera);\n    stats.frames++;', '    if (renderer.xr.isPresenting) throw new Error("made to fail");\n    renderer.render(scene, camera);\n    stats.frames++;') });
  const wreck = await copy('wreck', { 'quest.js': (t) => `${t}\n)(\n` });
  const good = await copy('good', { 'menu.js': (t) => `${t}\n// and a good one after those\n` });
  console.log('packed', packed, 'today', today.hash);

  const files = http.createServer((q, r) => {
    const at = decodeURIComponent(q.url.split('?')[0]);
    fs.readFile(path.join(www, at === '/' ? 'index.html' : at), (e, b) => {
      // (a browser can't be told where such an address leads: the kept copy gets one the page below answers)
      if (!e && at === '/boot.js') b = Buffer.from(String(b).replace('blob:stagehand-${code.hash}', 'http://stagehand-${code.hash}.test'));
      r.writeHead(e ? 404 : 200, { 'content-type': KIND[path.extname(at)] || 'text/html' });
      r.end(b);
    });
  });
  await new Promise((r) => files.listen(0, '127.0.0.1', r));

  // the computer
  const settings = new Settings(path.join(out, 'settings.json'));
  await settings.load();
  settings.set({ companion: { port: 7787, devices: [] } });
  const songs = Array.from({ length: 40 }, (_, i) => ({ id: `s${i}`, title: `Song ${i}`, artist: 'Someone', arrangements: [{ type: 'lead' }], length: 200 }));
  const st = { song: null, pos: 0, playing: false, phase: null };
  const log = [];
  let c = null;
  const push = (more = {}) => c.pushState({ ...Object.assign(st, more), speed: 1, at: nowMs(), partId: 'p' });
  const open = async (code) => {
    if (c) await c.stop();
    c = new Companion({ dir: path.join(out, 'Quest'), settings, library: { songs: () => songs, get: (id) => songs.find((s) => s.id === id) }, staticDir: code.dir, rendererDir, fontsDir: path.join(rendererDir, 'fonts'), version: '9.9.9', log: (s) => /Quest app/.test(s) && (log.push(s), console.log('     log:', s.slice(0, 260))) });
    await c.setOn(true);
    push({ song: null, pos: 0, playing: false, phase: null });
  };
  /** How Settings says the headset stands. */
  const settingsSay = async (what, ms = 20000) => {
    const t = Date.now();
    let is = null;
    while (Date.now() - t < ms) {
      const d = c.status().devices.find((x) => x.online);
      if ((is = d && d.copy) === what) return true;
      await wait(100);
    }
    console.log('     Settings said', is);
    return false;
  };

  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 760 } });
  await ctx.addInitScript({ path: process.env.IWER });
  await ctx.addInitScript(() => {
    globalThis.__hostModuleSources = {};
    const I = window.IWER;
    const D = (window.__xr = new I.XRDevice(I.metaQuest3));
    try {
      delete Navigator.prototype.xr;
    } catch (_) {}
    D.installRuntime({ forceInstall: true });
    D.stereoEnabled = false;
    D.position.set(0, 1.6, 0);
    setInterval(() => (D.position.x += 0.004 * Math.sin(performance.now() / 300)), 100); // (on a head: it moves a little)
    Object.defineProperty(BaseAudioContext.prototype, 'audioWorklet', { get: () => undefined });
    const Real = window.WebSocket;
    window.WebSocket = function (url) {
      if (/^ws:\/\/127\.0\.0\.1:/.test(url)) return new Real(url);
      const nobody = { readyState: 0, close() {} };
      setTimeout(() => ((nobody.readyState = 3), nobody.onclose && nobody.onclose()), 60);
      return nobody;
    };
    window.close = () => (window.__closed = true);
  });
  const page = await ctx.newPage();
  await page.route(/^http:\/\/stagehand-[0-9a-f]+\.test\//, async (r) => {
    const src = await page.evaluate((u) => globalThis.__hostModuleSources[u], r.request().url());
    r.fulfill({ status: src ? 200 : 404, contentType: 'text/javascript; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: src || '' });
  });
  page.on('pageerror', (e) => console.log('     page error:', e.message));
  page.on('console', (m) => /error|warning/.test(m.type()) && !/WebSocket|GPU stall|favicon|GL Driver/.test(m.text()) && console.log('     says:', m.text().slice(0, 200)));
  const look = () =>
    page
      .evaluate(() => {
        const q = window.__quest;
        const note = JSON.parse(localStorage.getItem('stagehand.boot') || '{}');
        if (!q) return { up: false, note };
        const s = q.stage;
        const xr = s.renderer.xr.getSession();
        return { up: true, code: q.code || null, same: window.__mark, inVr: s.inVr && !!xr && xr.visibilityState === 'visible', shown: s.menu.shown, card: s.menu.model.card, frames: s.stats.total, linked: !!(q.link.paired && q.link.proven), songs: q.link.songs.length, note, words: s.menu.buttons().map((b) => b.label).join(' | ').slice(0, 300), closed: !!window.__closed };
      })
      .catch(() => ({ up: false, note: {} }));
  const until = async (fn, ms = 20000) => {
    const t = Date.now();
    let l;
    while (Date.now() - t < ms) {
      l = await look();
      if (fn(l)) return { ...l, took: Date.now() - t };
      await wait(80);
    }
    console.log('     was:', JSON.stringify(l));
    return null;
  };
  /** Pictures keep coming in the headset. */
  const draws = async (l) => !!l && !!(await until((x) => x.up && x.inVr && x.frames > l.frames + 40, 15000));
  const url = `http://127.0.0.1:${files.address().port}/`;
  const reopen = () => page.goto(url);
  const mark = () => page.evaluate(() => (window.__mark = (window.__mark || 0) + 1));
  const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) });
  const isNew = fs.existsSync(path.join(www, 'pictures.js')); // (an app from this version on looks after itself)

  console.log('\nThe first start, by cable, Stagehand open');
  await open(today);
  c.openHouse();
  await reopen();
  let l = await until((x) => x.up && x.linked && x.songs && x.frames > 30);
  check(!!l, 'in, with your songs');
  if (packed === today.hash) check(await settingsSay('current'), 'Settings: up to date');
  else check(await settingsSay('reopen'), 'too late for this start in an old app: Settings says to open it again');

  console.log('\nThe second start');
  await reopen();
  l = await until((x) => x.up && x.linked && x.code === today.hash);
  check(!!l, `today’s copy, before anything showed (${l && l.took} ms)`);
  check(await settingsSay('current'), 'Settings: up to date');
  check(await draws(l), 'and it draws');
  if (packed !== today.hash) check(!!(await until((x) => !x.note.trying && !x.note.bad, 45000)), 'it’s noted as one that works');

  console.log('\nStagehand is updated and started again while the app stays open');
  await mark();
  await page.evaluate(() => (window.__was = window.__quest.stage.renderer));
  await open(newer);
  l = await until((x) => /newest/.test(x.words));
  check(!!l, 'the card says so for a moment');
  if (l) await shot('card');
  l = await until((x) => x.code === newer.hash && x.linked && x.inVr);
  check(l && l.same === 1 && !l.closed, `over to it in place, nothing pressed (${l && l.took} ms)`);
  check(await draws(l), 'and it draws');
  await wait(500);
  await shot('moved');
  l = await look();
  check(l.shown && /Song/.test(l.words), 'your songs are there');
  const memory = await page.evaluate(() => ({ was: window.__was.info.memory, now: window.__quest.stage.renderer.info.memory }));
  check(memory.was.textures <= 2 && memory.was.geometries <= 2 && memory.now.textures > 5, `the old copy’s pictures are off the graphics card (${JSON.stringify(memory)})`);
  check(await settingsSay('current'), 'Settings: up to date');

  console.log('\nNewer files, but a song starts at once');
  await c.stop();
  c = null;
  await wait(3500);
  await open(today);
  push({ song: { ...songs[2] }, pos: 1, playing: true, phase: 'playing' });
  const song = setInterval(() => push({ pos: st.pos + 0.1 }), 100);
  l = await until((x) => x.linked);
  await wait(6000);
  l = await look();
  check(l.code === newer.hash && !l.card, 'the song isn’t interrupted');
  check(await settingsSay('soon', 12000), 'Settings: it switches over once nothing is playing');
  clearInterval(song);
  push({ playing: false });
  await wait(8000);
  l = await look();
  check(l.code === newer.hash, 'nor a short break');
  l = await until((x) => x.code === today.hash && x.inVr && x.linked, 25000);
  check(l && l.same === 1, 'then it switches by itself');
  check(await draws(l), 'and it draws');
  l = await until((x) => x.card === 'back');
  check(!!l, 'and takes you back into your song');

  console.log('\nA newer copy that gets no picture out');
  await mark();
  await open(dark);
  l = await until((x) => x.up && x.code !== dark.hash && x.linked && x.note.bad === dark.hash, 40000);
  check(l && l.same === 2, `back on the app’s own copy, in place (${l && l.took} ms)`);
  check(await draws(l), 'and that draws');
  check(await settingsSay('bad'), 'Settings: it didn’t work on this headset');
  check(log.some((x) => /gets no picture out.*made to fail.*vr\.js/.test(x)), 'what went wrong is in the log');
  await reopen();
  l = await until((x) => x.up && x.linked && x.frames > 30);
  check(l && l.note.bad === dark.hash, 'opened again: straight to the copy that works');
  check(await settingsSay('bad'), 'and Settings still says so');

  console.log('\nTry it again');
  c.tryCode(c.status().devices[0].id);
  if (isNew) check(!!(await until((x) => x.up && x.linked && x.note.bad && x.note.bad !== dark.hash, 40000)), 'it was tried once more, and is still no good');
  else check(await settingsSay('reopen'), 'on its way once more, for when it’s opened again');

  console.log('\nOne that can’t even start');
  await open(wreck);
  if (!isNew) await settingsSay('reopen'), await reopen();
  l = await until((x) => x.up && x.linked && x.note.bad === wreck.hash && x.frames > 30, 40000);
  check(!!l, 'the app’s own copy again');
  check(await settingsSay('bad'), 'Settings: it didn’t work on this headset');

  console.log('\nAnd a good one after those');
  await open(good);
  if (!isNew) check(await settingsSay('reopen'), 'taken, for the next start'), await reopen();
  l = await until((x) => x.up && x.linked && x.code === good.hash && x.inVr, 40000);
  check(!!l, 'it’s on it');
  check(await draws(l), 'and it draws');
  check(await settingsSay('current'), 'Settings: up to date');

  await browser.close();
  await c.stop();
  files.close();
  console.log(bad ? `\n${bad} wrong` : '\nAll as it should be');
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
