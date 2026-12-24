/** The Quest app (quest/), laid out as it's packed and run in a pretend Quest 3 (IWER, as in companion-back.js). ~40 s.
 * Stagehand closed: the card that says to open it. Opened: the code, once. Closed and opened again: straight back.
 *   IWER=<somewhere>/node_modules/iwer/build/iwer.min.js node test/e2e/quest-app.js <outDir>
 * Writes closed, code, in, back .png. Uses this machine's port 7787, as the cable does.
 */
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const { Companion, nowMs } = require('../../src/main/services/companion');
const { Settings } = require('../../src/main/services/settings');
const { stage } = require('../../quest/stage');

const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'questapp-'));
fs.mkdirSync(out, { recursive: true });
let bad = 0;
const check = (ok, s) => {
  if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'FAIL', s);
};
const KIND = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.ogg': 'audio/ogg' };
(async () => {
  const { www } = await stage(path.join(out, 'app'));
  const missing = [];
  const files = http.createServer((q, r) => {
    const at = decodeURIComponent(q.url.split('?')[0]);
    fs.readFile(path.join(www, at === '/' ? 'index.html' : at), (e, b) => {
      if (e && at !== '/favicon.ico') missing.push(at);
      r.writeHead(e ? 404 : 200, { 'content-type': KIND[path.extname(at)] || 'text/html' });
      r.end(b);
    });
  });
  await new Promise((r) => files.listen(0, '127.0.0.1', r));

  const settings = new Settings(path.join(out, 'settings.json'));
  await settings.load();
  settings.set({ companion: { port: 7787, devices: [] } });
  const songs = Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, title: ['Enter Sandman', 'Back in Black', 'One'][i] || `Song ${i}`, artist: 'Someone', arrangements: [{ type: 'lead' }], length: 200 }));
  const st = { song: null, pos: 0, playing: false, phase: null };
  const cmds = [];
  let c = null;
  const push = (more = {}) => c.pushState({ ...Object.assign(st, more), speed: 1, at: nowMs(), partId: 'p' });
  const open = async () => {
    c = new Companion({ dir: path.join(out, 'Quest'), settings, library: { songs: () => songs, get: (id) => songs.find((s) => s.id === id) }, staticDir: ROOT + '/src/companion', rendererDir: ROOT + '/src/renderer', fontsDir: ROOT + '/src/renderer/fonts' });
    c.on('cmd', (m) => {
      cmds.push(m);
      if (m.type === 'pick') push({ song: { ...songs.find((s) => s.id === m.id) }, pos: 0, phase: 'ready' }), c.pushChart({ song: m.id, part: 'lead', name: 'Lead', strings: 6, tuning: [0, 0, 0, 0, 0, 0], lowTop: true, venue: 'warehouse', length: 200, beats: [], sections: [], anchors: [], targets: [] });
      if (m.type === 'play') push({ playing: true });
      if (m.type === 'pause') push({ playing: false });
    });
    await c.setOn(true);
    push();
  };

  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 760 } });
  await ctx.addInitScript({ path: process.env.IWER });
  await ctx.addInitScript(() => {
    const I = window.IWER;
    const D = (window.__xr = new I.XRDevice(I.metaQuest3));
    try {
      delete Navigator.prototype.xr;
    } catch (_) {}
    D.installRuntime({ forceInstall: true });
    D.stereoEnabled = false;
    D.position.set(0, 1.6, 0);
    setInterval(() => (D.position.x += 0.004 * Math.sin(performance.now() / 300)), 100); // (on a head: it moves a little)
    // as in the app: no worklets; and nothing here looks round a real network
    Object.defineProperty(BaseAudioContext.prototype, 'audioWorklet', { get: () => undefined });
    const Real = window.WebSocket;
    window.__knocks = 0;
    window.WebSocket = function (url) {
      window.__knocks++;
      if (/^ws:\/\/127\.0\.0\.1:/.test(url)) return new Real(url);
      const nobody = { readyState: 0, close() {} };
      setTimeout(() => ((nobody.readyState = 3), nobody.onclose && nobody.onclose()), 60);
      return nobody;
    };
    window.close = () => (window.__closed = true);
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => check(false, `page error: ${e.message} ${(e.stack || '').split('\n')[1]}`));
  page.on('console', (m) => /error|warning/.test(m.type()) && !/WebSocket|GPU stall|favicon|GL Driver/.test(m.text()) && console.log('     says:', m.text().slice(0, 300)));
  const S = (fn, a) => page.evaluate(fn, a);
  const look = () => S(() => {
    const q = window.__quest;
    if (!q) return null;
    const s = q.stage;
    return { inVr: s.inVr, shown: s.menu.shown, card: s.menu.model.card, tab: s.menu.model.tab, room: s.passthrough, words: s.menu.buttons().map((b) => `${b.label} ${b.sub || ''}`).join(' | '), heard: q.headAudio.ready };
  }).catch(() => null);
  const until = async (fn, ms = 9000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      const l = await look();
      if (l && fn(l)) return l;
      await page.waitForTimeout(60);
    }
    console.log('     was:', JSON.stringify(await look()));
    return null;
  };
  const press = (id) => S((x) => window.__quest.stage.press(x), id);

  await page.goto(`http://127.0.0.1:${files.address().port}/`);
  let l = await until((x) => x.inVr && x.card === 'pc');
  check(l && /Open Stagehand on your computer/.test(l.words), 'Stagehand closed: straight into VR, and it says to open it');
  check(l && l.room, 'in your own room meanwhile');
  await S(() => window.__quest.stage.menu.toggle());
  check((await look()).card === 'pc', 'the menu can’t get in front of it');
  await page.waitForTimeout(500);
  await page.screenshot({ path: out + '/closed.png' });

  await open();
  l = await until((x) => x.card === 'code');
  check(!!l, 'opened: found by itself, and it asks for the code');
  const wrong = c.code === '5555' ? '6666' : '5555';
  for (const d of wrong) await press(`pc:${d}`);
  l = await until((x) => /not the code/.test(x.words));
  check(!!l, 'a wrong code says so');
  await press(`pc:${c.code[0]}`);
  await press(`pc:${c.code[1]}`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: out + '/code.png' });
  for (const d of c.code.slice(2)) await press(`pc:${d}`);
  l = await until((x) => x.shown && !x.card && x.tab === 'songs');
  check(l && /Enter Sandman/.test(l.words) && !l.room, 'in: your songs, on the stage');
  await page.waitForTimeout(400);
  await page.screenshot({ path: out + '/in.png' });

  // its own speakers, without a worklet: a tone sent is a tone heard
  check(!!(await until((x) => x.heard)) && c.status().sound === 1 && c.status().early === 100, 'the song can play in the headset, sent a little sooner');
  await S(() => {
    const a = window.__quest.headAudio;
    window.__ear = a.ctx.createAnalyser();
    a.out.connect(window.__ear);
  });
  const t0 = nowMs() + 300;
  let loud = 0;
  for (let i = 0; i < 60; i++) {
    const d = new Int16Array(2048);
    for (let k = 0; k < 1024; k++) d[k * 2] = d[k * 2 + 1] = 12000 * Math.sin((2 * Math.PI * 440 * (i * 1024 + k)) / 48000);
    c.pushAudio({ rate: 48000, i: i * 1024, at: t0 + (i * 1024) / 48, d });
    if (i > 40) loud = Math.max(loud, await S(() => { const b = new Float32Array(2048); window.__ear.getFloatTimeDomainData(b); return Math.max(...b); }));
    await page.waitForTimeout(18);
  }
  check(loud > 0.3 && loud < 0.42, `and is heard, as loud as it was sent (${loud.toFixed(2)})`);

  // a song, and Stagehand goes away in the middle of it
  await press('go:s2');
  check(!!(await until(() => st.playing)), '▶ plays');
  push({ pos: 40 });
  await page.waitForTimeout(300);
  await c.stop();
  st.playing = false;
  l = await until((x) => x.card === 'pc');
  check(!!l, 'closed in the middle of a song: the card again');
  await open();
  l = await until((x) => x.card === 'back');
  check(l && /computer is back/.test(l.words) && /One/.test(l.words), 'opened again: no code, and the way back into the song');
  await page.waitForTimeout(300);
  await page.screenshot({ path: out + '/back.png' });
  await press('card:menu');

  // the app opened anew: known, so straight to the songs; nothing asked
  st.song = null;
  push();
  await page.reload();
  l = await until((x) => x.inVr && x.shown && !x.card, 12000);
  check(!!l, 'the app opened again: straight in');
  check(c.cfg().devices.length === 1, 'one headset, once');
  await press('exit');
  await press('exit');
  await page.waitForTimeout(300);
  check(await S(() => window.__closed === true), 'Leave closes the app');
  check(!missing.length, `everything it asks for is in it ${missing.join(' ')}`);
  await browser.close();
  await c.stop();
  files.close();
  console.log(bad ? `${bad} wrong` : 'All fine', out);
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
