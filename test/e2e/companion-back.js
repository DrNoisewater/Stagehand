/** Search, one-press play and coming back, in a pretend Quest 3 (IWER, as in companion-grab.js; set up the same way). ~40 s.
 * With the piano too: a part still being written, a piano not set up yet, sheet music.
 *   IWER=<somewhere>/node_modules/iwer/build/iwer.min.js node test/e2e/companion-back.js <outDir>
 * Writes songs, find, opening, back, offer .png.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const { Companion, nowMs } = require('../../src/main/services/companion');
const { Settings } = require('../../src/main/services/settings');

const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'vrback-'));
fs.mkdirSync(out, { recursive: true });
let bad = 0;
const check = (ok, s) => {
  if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'FAIL', s);
};
const NAMES = [['Enter Sandman', 'Metallica'], ['Back in Black', 'AC/DC'], ['One', 'Metallica'], ['Another One Bites the Dust', 'Queen'], ['Aerials', 'System Of A Down']];
(async () => {
  const settings = new Settings(path.join(out, 'settings.json'));
  await settings.load();
  settings.set({ companion: { port: 0 } });
  const songs = Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, title: (NAMES[i] || [`Made-up Song With a Rather Long Name ${i}`])[0], artist: (NAMES[i] || [0, `The Testers ${i % 9}`])[1], arrangements: ['lead', 'rhythm', 'bass', 'vocals'].slice(0, 1 + (i % 4)).map((type) => ({ type })), length: 200 }));
  const c = new Companion({ dir: path.join(out, 'Quest'), settings, library: { songs: () => songs, get: (id) => songs.find((s) => s.id === id) }, staticDir: ROOT + '/src/companion', rendererDir: ROOT + '/src/renderer', fontsDir: ROOT + '/src/renderer/fonts' });
  await c.setOn(true);
  const cmds = [];
  const st = { song: null, pos: 0, playing: false, phase: null };
  const push = (more = {}) => c.pushState({ ...Object.assign(st, more), speed: 1, at: nowMs(), partId: 'p' });
  const notes = Array.from({ length: 60 }, (_, k) => [1 + k * 0.5, 0.4, 48 + ((k * 5) % 30), k % 2, 80]);
  const pianoPart = (writing) => ({ key: writing ? 'w' : 'k', lo: 21, hi: 108, level: 'hard', opts: { level: 'hard', hands: 'both', arranger: 'pianist', wait: false, names: true, size: '88', volume: 0.8, lows: 0, highs: 0 }, writing, notes: writing ? [] : notes, keyboard: true, bars: [], chords: [], words: [], pedals: [], colours: { L: '#4aa3ff', R: '#ff9a3c', rainbow: false }, name: 'D major' });
  let atPiano = null; // the PC's in piano mode: the part it sends along
  const chart = (id) => c.pushChart({ ...(atPiano && { piano: atPiano }), song: id, part: 'lead', name: 'Lead', strings: 6, tuning: [0, 0, 0, 0, 0, 0], lowTop: true, venue: 'warehouse', length: 200, beats: [], sections: [], anchors: [], targets: [] });
  // a pretend PC: it opens what's picked after a moment, and plays, pauses and jumps when told
  c.on('cmd', (m) => {
    cmds.push({ ...m, t: Date.now() });
    if (m.type === 'pick' && !(st.song && st.song.id === m.id)) {
      const s = songs.find((x) => x.id === m.id) || { id: m.id, title: 'Moonlight Sonata', artist: 'Beethoven' };
      push({ song: { id: s.id, title: s.title, artist: s.artist, length: 200 }, pos: 0, playing: false, phase: 'loading' });
      setTimeout(() => (push({ phase: 'ready' }), chart(m.id)), 900);
    } else if (m.type === 'play') push({ playing: true });
    else if (m.type === 'pause') push({ playing: false });
    else if (m.type === 'seek') push({ pos: m.t });
  });
  const got = (type) => cmds.filter((m) => m.type === type).length;
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1000, height: 760 } });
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
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => check(false, `page error: ${e.message} ${(e.stack || '').split('\n')[1]}`));
  await page.goto(`https://127.0.0.1:${c.port}/`);
  await page.waitForSelector('#pair:not([hidden])');
  for (const d of c.code) await page.locator(`#pad button:text-is("${d}")`).click();
  await page.waitForSelector('#home:not([hidden])');
  push();
  c.pushLive({ type: 'sheets', list: [{ id: 'piece:moon', title: 'Moonlight Sonata', artist: 'Beethoven', know: 'films', level: 'hard' }] });
  const S = (fn, a) => page.evaluate(fn, a);
  const look = () => S(() => {
    const s = window.__companion.stage;
    return { inVr: s.inVr, shown: s.menu.shown, m: { ...s.menu.model, been: 0 }, quick: s.quick && s.quick.id, ids: s.menu.buttons().map((b) => b.id), words: s.menu.buttons().map((b) => `${b.label} ${b.sub || ''}`).join(' | '), go: s.menu.barAt('menu') };
  });
  const until = async (fn, ms = 8000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      const r = await fn();
      if (r) return r;
      await page.waitForTimeout(60);
    }
    return null;
  };
  const press = (id) => S((id) => window.__companion.stage.press(id), id);
  const card = (kind) => until(async () => ((await look().catch(() => null)) || { m: {} }).m.card === kind);
  const offer = () => S(() => !document.getElementById('askVr').hidden && document.getElementById('askVr').innerText);

  check((await page.locator('button:visible', { hasText: 'Enter VR' }).count()) === 1, 'one Enter VR on the page');
  await page.locator('#topVr').click();
  let s = await until(async () => { const l = await look().catch(() => null); return l && l.inVr && l.shown && l; });
  check(s && s.m.tab === 'songs' && !s.m.card, 'into VR: the songs');
  await page.screenshot({ path: out + '/songs.png' });

  await press('nav:find');
  for (const k of 'METALICA') await press(`key:${k}`);
  s = await until(async () => { const l = await look(); return l.ids.includes('go:s0') && l.ids.includes('go:s2') && !l.ids.includes('go:s1') && l; });
  check(!!s, 'typed with a slip (METALICA): both Metallica songs, and nothing else');
  await page.screenshot({ path: out + '/find.png' });
  await press('go:s2');
  s = await look();
  check(s.quick === 's2' && /One/.test(s.words) && /Opening/.test(s.words), '▶: it says it’s opening');
  await page.screenshot({ path: out + '/opening.png' });
  await until(() => got('play') === 1);
  s = await look();
  check(got('pick') === 1 && got('play') === 1 && !s.shown, 'and it plays by itself, the menu out of the way');

  // the headset comes off and goes back on, the session still there
  push({ pos: 42 });
  await S(() => window.__xr.updateVisibilityState('hidden'));
  await until(() => got('pause') === 1);
  check(!st.playing, 'off your head: it stops');
  check(/still open/.test((await until(offer)) || ''), 'the page has the one button too');
  await S(() => (window.__xr.position.set(1.5, 1.6, 1), window.__xr.updateVisibilityState('visible')));
  check(await card('back'), 'back on: Welcome back');
  check(!(await offer()), 'and the page’s button is gone');
  s = await look();
  check(/One · 0:4\d/.test(s.words) && /Keep playing/.test(s.words) && !/Resume/.test(s.words), 'it says which song and where');
  await page.waitForTimeout(300);
  const off = await S(() => { const p = window.__companion.stage.menu.pointOf('nav:resume').at; return Math.hypot(p[0] - 1.5, p[2] - 1); });
  check(off < 0.8, `it’s where you are now (${off.toFixed(2)} m away)`);
  await page.screenshot({ path: out + '/back.png' });

  // the headset's own menu over it, and the page's button pressed instead of the headset's Resume
  await S(() => window.__xr.updateVisibilityState('hidden'));
  await until(offer);
  await S(() => document.getElementById('askVrGo').click()); // (the pretend headset lies over the page)
  await S(() => window.__xr.updateVisibilityState('visible'));
  check((await card('back')) && (await look()).inVr, 'the page’s button works while VR is still open: the same card');

  // the headset ends it (it slept)
  await S(() => window.__companion.stage.renderer.xr.getSession().end());
  const words = await until(offer);
  check(/Welcome back/i.test(words || '') && /One/.test(words) && /Back into VR/.test(words), 'closed by the headset: one big Back into VR, with the song');
  await page.screenshot({ path: out + '/offer.png' });
  await S(() => document.getElementById('askVrGo').click()); // (the pretend headset lies over the page)
  check(await card('back'), 'and that lands on the same card');
  const n = got('play');
  await press('nav:resume');
  await until(() => got('play') > n);
  check(got('play') === n + 1 && got('pick') === 1, 'Keep playing: on from there');

  // the page itself went, and the PC was started again with nothing open
  await page.waitForTimeout(3300);
  push({ playing: false, song: null, pos: 0, phase: null });
  await page.reload();
  check(/One/.test((await until(offer)) || ''), 'the page opened afresh: it still knows');
  await S(() => document.getElementById('askVrGo').click()); // (the pretend headset lies over the page)
  check(await card('back'), 'the same card');
  check(/One · 0:4\d/.test((await look()).words), 'with the song and the place');
  const picks = got('pick');
  await press('nav:resume');
  await until(() => st.playing);
  check(got('pick') === picks + 1 && st.song && st.song.id === 's2' && st.pos >= 40 && st.playing, `it opens again and goes on at ${st.pos.toFixed(0)} s`);

  // at the piano: ▶ on a song whose part still has to be written, then on a piece of sheet music
  atPiano = pianoPart(true);
  let before = got('play');
  const closed = () => until(async () => !(await look()).shown); // (the song started and the menu stepped aside)
  await closed();
  await S(() => window.__companion.stage.menu.open('songs'));
  await press('go:s1');
  await until(() => st.song && st.song.id === 's1' && st.phase === 'ready');
  await page.waitForTimeout(400);
  await S(() => window.__companion.stage.menu.close()); // (the panel closed meanwhile)
  await S(() => (window.__companion.stage.quick.at -= 60000)); // (a minute goes by)
  await page.waitForTimeout(700);
  s = await look();
  check(s.quick === 's1' && got('play') === before, 'its piano part takes a minute to write: ▶ still waits for it');
  atPiano = pianoPart(false);
  chart('s1');
  check(await card('mark'), 'written: no piano set up yet, so that comes first');
  await press('card:cancel');
  await until(() => got('play') > before);
  check(got('play') === before + 1 && st.playing && st.song.id === 's1', 'Not now: the song starts all the same');
  before = got('play');
  await closed();
  await page.waitForTimeout(300);
  await S(() => window.__companion.stage.menu.open('songs'));
  await until(() => !st.playing);
  await press('nav:find');
  for (const k of 'MOON') await press(`key:${k}`);
  check(await until(async () => (await look()).ids.includes('go:piece:moon')), 'the search finds the sheet music');
  await press('go:piece:moon');
  await page.screenshot({ path: out + '/piece.png' });
  if (await until(async () => got('play') > before || (await look()).m.card === 'mark')) if (got('play') === before) await press('card:cancel');
  await until(() => got('play') > before);
  check(st.playing && st.song.id === 'piece:moon', '▶ on sheet music plays it');

  // left on purpose: nothing nags
  await press('exit', 'now');
  await S(() => window.__companion.stage.exit());
  await page.waitForTimeout(300);
  check(!(await offer()), 'Leave VR: just the page');
  await browser.close();
  await c.setOn(false);
  console.log(bad ? `${bad} failed` : 'all good', out);
  process.exit(bad ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
