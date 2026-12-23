/** 4.62.1: the headset's menus and the piano's handles, taken hold of and let go, in a pretend Quest 3 with real hand and
 * controller input (IWER, Meta's open-source stand-in headset; it isn't part of Stagehand). ~30 s; writes fit, moved, dock, bar, sound, move, menu, play .png.
 * Run it after any change to vr.js or toolbar.js: nothing else draws them (4.63.1 was merged with a bar that stopped the picture).
 *   (cd <somewhere> && npm i iwer --ignore-scripts)
 *   IWER=<somewhere>/node_modules/iwer/build/iwer.min.js node test/e2e/companion-grab.js <outDir>
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const { Companion, nowMs } = require('../../src/main/services/companion');
const { Settings } = require('../../src/main/services/settings');

const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'vrgrab-'));
fs.mkdirSync(out, { recursive: true });
let bad = 0; const check = (ok, s) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', s); };
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); const f = (a) => a.map((v) => v.toFixed(3)).join(' ');
(async () => {
  const settings = new Settings(path.join(out, 'settings.json')); await settings.load(); settings.set({ companion: { port: 0 } });
  const songs = [{ id: 's1', title: 'Made-up', artist: 'Testers', arrangements: [{ type: 'lead' }], length: 60 }];
  const c = new Companion({ dir: path.join(out, 'Quest'), settings, library: { songs: () => songs, get: () => songs[0] }, staticDir: ROOT + '/src/companion', rendererDir: ROOT + '/src/renderer' });
  await c.setOn(true);
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 900, height: 700 }, deviceScaleFactor: Number(process.env.SCALE) || 1 });
  await ctx.addInitScript({ path: process.env.IWER });
  await ctx.addInitScript(() => { const I = window.IWER; const D = (window.__xr = new I.XRDevice(I.metaQuest3)); try { delete Navigator.prototype.xr; } catch (_) {} D.installRuntime({ forceInstall: true }); D.stereoEnabled = false; D.primaryInputMode = 'hand'; D.position.set(0, 1.6, 0); });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => (errs.push(e.message), console.log('page error:', e.message, (e.stack || '').split('\n')[1])));
  page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 200)));
  await page.goto(`https://127.0.0.1:${c.port}/`); await page.waitForSelector('#pair:not([hidden])');
  for (const d of c.code) await page.locator(`#pad button:text-is("${d}")`).click();
  await page.waitForSelector('#home:not([hidden])');
  const notes = []; for (let k = 0; k < 60; k++) notes.push([1 + k * 0.5, 0.4, 48 + (k * 5) % 30, k % 2, 80]);
  const piano = { key: 'k', lo: 21, hi: 108, level: 'hard', opts: { level: 'hard', hands: 'both', arranger: 'pianist', wait: false, names: true, size: '88', volume: 0.8, lows: 0, highs: 0 }, writing: false, notes, keyboard: true, bars: [], chords: [[1, 'D']], words: [], pedals: [], colours: { L: '#4aa3ff', R: '#ff9a3c', rainbow: false }, name: 'D major' };
  c.pushChart({ song: 's1', part: 'lead', name: 'Lead', strings: 6, tuning: [0,0,0,0,0,0], lowTop: true, venue: 'warehouse', length: 60, beats: [], sections: [], anchors: [], targets: [], piano });
  const sent = []; c.on('cmd', (m) => sent.push(m)); let mix = { song: 0.7, piano: 0.85, own: false, ms: 0, match: null };
  const st = (playing, t = 1) => c.pushState({ mix, song: { id: 's1', title: 'Made-up', artist: 'Testers', length: 60 }, pos: t, playing, speed: 1, at: nowMs(), partId: 'p', parts: { song: 's1', list: [] } });
  st(false);
  await page.locator('#preview').click(); await page.waitForTimeout(800);
  await page.evaluate(() => window.__companion.stage.enter('ar'));
  const S = (fn, a) => page.evaluate(fn, a);
  const look = () => S(() => { const s = window.__companion.stage; const cam = s.renderer.xr.getCamera(); cam.updateMatrixWorld(); const e = cam.matrixWorld.elements; return { on: s.renderer.xr.isPresenting, frames: s.stats.total, card: s.menu.model.card, tab: s.menu.model.tab, shown: s.menu.shown, bar: s.menu.barAt('menu'), dock: s.menu.barAt('dock'), held: s.menu.held, eye: [e[12], e[13], e[14]], handles: s.piano.room.handles(), state: s.piano.room.state, put: s.prefs.put }; });
  const frames = async (n = 4) => { const a = (await look()).frames; for (let i = 0; i < 400; i++) { if ((await look()).frames >= a + n) return; await page.waitForTimeout(15); } };
  // hands: held by where thumb and finger meet, or by a fingertip
  const hand = (anchor, at, pinch, side = 'right', pose = 'default') => S(({ anchor, at, pinch, side, pose }) => { const h = window.__xr.hands[side]; h.poseId = pose; h.setPin({ anchor, target: [at[0], at[1] + 1.6, at[2]] }); h.updatePinchValue(pinch); }, { anchor, at, pinch, side, pose });
  const glide = async (anchor, a, b, pinch, n = 6, pose) => { for (let i = 1; i <= n; i++) { await hand(anchor, a.map((v, k) => v + ((b[k] - v) * i) / n), pinch, 'right', pose); await frames(1); } };
  const away = [0.45, -0.45, 0.1];
  await hand('grasp', away, 0); await hand('grasp', [-0.45, -0.45, 0.1], 0, 'left'); await frames(8);
  let s = await look();
  check(s.on && s.shown && s.card === 'mark', `in the headset: set-up comes up by itself (${s.card}, ${s.state})`);
  const reach = async () => S(() => { const s = window.__companion.stage; const cam = s.renderer.xr.getCamera().matrixWorld.elements; return Math.max(...s.menu.buttons().filter((b) => !['label', 'value'].includes(b.kind)).map((b) => { const p = s.menu.pointOf(b.id).at; return Math.hypot(p[0] - cam[12], p[1] - (cam[13] - 0.2), p[2] - cam[14]); })); });
  check((await reach()) < 0.65, `its farthest button is ${(await reach()).toFixed(2)} m from the shoulders`);
  // a finger presses "Line it up by hand"
  const press = async (id) => { const p = await S((id) => window.__companion.stage.menu.pointOf(id), id); const on = (k) => p.at.map((v, i) => v + p.facing[i] * k); await glide('index-tip', on(0.12), on(0.004), 0, 6, 'point'); await frames(2); await glide('index-tip', on(0.004), on(0.12), 0, 4, 'point'); await hand('grasp', away, 0); await frames(3); };
  await press('byHand'); s = await look();
  check(s.card === 'fit' && !!s.handles, `a finger on “Line it up by hand” shows the handles (${s.card})`);
  await page.screenshot({ path: out + '/fit.png' });
  // pinch the bar, move, let go
  const carryIt = async (from, by, what = 'menu') => { const a = await look(); await glide('grasp', from.map((v, i) => v + [0.03, -0.05, 0.12][i]), from, 0.6, 5); await frames(2); const calm = await look(); await hand('grasp', from, 1); await frames(5); const got = (await look()).held; const to = from.map((v, i) => v + by[i]); await glide('grasp', from, to, 1, 10); await frames(2); for (const k of [0.9, 0.8, 0.7, 0.6]) { await hand('grasp', to, k); await frames(1); } await frames(3); const b = await look(); await glide('grasp', to, to.map((v, i) => v + [0.03, -0.05, 0.12][i]), 0.5, 4); await hand('grasp', away, 0); await frames(3); const e = await look(); return { a, calm, got, b, e, went: (what === 'menu' ? b.bar : b.dock).map((v, i) => v - (what === 'menu' ? a.bar : a.dock)[i]) }; };
  let by = [0.14, 0.09, -0.06];
  let r = await carryIt(s.bar, by);
  check(r.got === 'menu', `a pinch on its bar takes hold (${r.got})`);
  check(d3(r.went, by) < 0.03, `it went where the hand went (${f(r.went)} for ${f(by)})`);
  check(!r.b.held && r.e.card === 'fit' && d3(r.e.bar, r.b.bar) < 1e-6, 'let go: it stays, and nothing was pressed');
  await page.screenshot({ path: out + '/moved.png' });
  // by its edge, beside the buttons
  const edge = await S(() => { const s = window.__companion.stage; const b = s.menu.buttons().find((x) => x.id === 'steps:on'); const p = s.menu.pointOf(b.id); return p.at; });
 
  r = await carryIt([edge[0] - 0.14, edge[1], edge[2]], [-0.1, 0, 0.03]);
  check(r.got === 'menu' && d3(r.went, [-0.1, 0, 0.03]) < 0.03 && r.e.card === 'fit', `held by its left edge too (${r.got}, ${f(r.went)}, ${r.e.card})`);
  // another card stays put
  let bar = (await look()).bar; await press('steps:on'); s = await look();
  check(s.card === 'steps' && d3(s.bar, bar) < 0.03, `a bigger card stands on the same spot (${s.card}, ${d3(s.bar, bar).toFixed(3)} m off)`);
  await press('steps:off');
  // the piano's handles
  s = await look(); const low = s.handles.low;
  await hand('grasp', low, 0.6); await frames(3); await hand('grasp', low, 1); await frames(4);
  await glide('grasp', low, [low[0] - 0.05, low[1], low[2] + 0.03], 1, 8); await hand('grasp', [low[0] - 0.05, low[1], low[2] + 0.03], 0); await frames(4);
  let e = await look(); check(d3(e.handles.low, low) > 0.03 && d3(e.handles.high, s.handles.high) < 0.004 && d3(e.bar, s.bar) < 1e-6, `the piano's left handle moves its end only (${d3(e.handles.low, low).toFixed(3)} m; the other ${d3(e.handles.high, s.handles.high).toFixed(4)})`);
  await hand('grasp', away, 0); await frames(3);
  await press('lockPiano'); s = await look(); check(s.state === 'locked' && !s.shown, `a finger on Lock (${s.state})`);
  // the floating buttons
  r = await carryIt([s.dock[0], s.dock[1] + 0.02, s.dock[2]], [0.1, -0.08, 0.02], 'dock');
  check(r.got === 'dock' && d3(r.went, [0.1, -0.08, 0.02]) < 0.03, `the tool bar goes along too (${r.got}, ${f(r.went)})`);
  await frames(20); s = await look(); check(d3(s.dock, r.b.dock) < 0.01 && !s.shown, `and stay (${d3(s.dock, r.b.dock).toFixed(3)} m off)`);
  await page.screenshot({ path: out + '/dock.png' });
  // the tool bar at your waist, looked down at: every button shows, a tap on each does its thing
  const put = () => S(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => (localStorage.getItem(k) || '').includes('"put"'))) || '{}').put);
  check(!!((await put()) || {}).dock?.bar, 'where you put the tool bar is remembered');
  await S(() => window.__companion.stage.press('front')); await frames(4);
  const only = { style: 'button, #stageInfo { visibility: hidden !important; }' }; // (the headset's view alone)
  const nod = (deg) => S((deg) => { const a = (-deg * Math.PI) / 360; window.__xr.quaternion.set(Math.sin(a), 0, 0, Math.cos(a)); }, deg);
  await nod(48); await frames(30);
  const tools = () => S(() => window.__companion.stage.menu.tools);
  const tool = async (id) => { const p = await S((id) => window.__companion.stage.menu.toolAt(id), id); if (!p) return check(false, `${id} is on the bar`); const on = (k) => p.at.map((v, i) => v + p.facing[i] * k); await glide('index-tip', on(0.1), on(0), 0, 5, 'point'); await glide('index-tip', on(0), on(0.1), 0, 4, 'point'); await hand('grasp', away, 0); await frames(4); await page.waitForTimeout(380); };
  check((await tools()).join(' ') === '#go #menu #sound #move #hands #set', `the tool bar is there (${(await tools()).join(' ')})`);
  await page.screenshot({ path: out + '/bar.png', ...only });
  await tool('#sound'); check((await tools()).includes('#s:bal+'), 'a tap on Sound opens its row'); await page.screenshot({ path: out + '/sound.png', ...only });
  for (const [id, want] of [['#s:bal+', 'balance 1'], ['#s:bal-', 'balance -1'], ['#s:late+', 'song-late 1'], ['#s:match', 'match']]) { sent.length = 0; await tool(id); const got = sent.map((m) => [m.type, m.dir].filter((x) => x !== undefined).join(' ')); check(got.length === 1 && got[0] === want, `${id}: one tap tells the computer once (${got.join(', ') || 'nothing'})`); }
  mix = { ...mix, match: { step: 'tap', n: 3, of: 6 } }; st(false); await frames(6); check((await tools()).includes('#s:info'), 'Match shows how it’s going'); await page.screenshot({ path: out + '/match.png', ...only });
  mix = { ...mix, match: null }; st(false); await frames(4);
  await tool('#move'); check((await tools()).includes('#n:x+'), 'a tap on Move opens its steps'); await page.screenshot({ path: out + '/move.png', ...only }); await tool('#move');
  const goes = (types) => sent.filter((m) => types.includes(m.type)).length;
  sent.length = 0; await tool('#go'); for (let i = 0; i < 60 && !goes(['play', 'toggle']); i++) await page.waitForTimeout(100); // (it counts in first)
  check(goes(['play', 'toggle']) === 1, `Play answers a tap, once (${sent.map((m) => m.type).join(', ') || 'nothing'})`);
  st(true, 2); await frames(6); sent.length = 0; await tool('#go'); check(goes(['pause', 'toggle']) === 1, `Pause answers a tap, once (${sent.map((m) => m.type).join(', ') || 'nothing'})`); st(false); await frames(4);
  await nod(0); await frames(20); if ((await look()).shown) await S(() => window.__companion.stage.menu.close());
  // the menu: opens, is put somewhere, opens there again
  await S(() => window.__companion.stage.menu.open('play')); await frames(3); s = await look();
  check((await reach()) < 0.72, `the menu's farthest button is ${(await reach()).toFixed(2)} m from the shoulders`);
  await page.screenshot({ path: out + '/menu.png' });
  r = await carryIt(s.bar, [-0.12, 0.05, 0.02]);
  check(r.got === 'menu' && r.e.shown, `the menu, by its bar (${f(r.went)})`);
  bar = r.e.bar; await S(() => window.__companion.stage.menu.close()); await frames(2); await S(() => window.__companion.stage.menu.open('songs')); await frames(3);
  s = await look(); check(d3(s.bar, bar) < 0.005, `closed and opened again: the same place (${d3(s.bar, bar).toFixed(4)} m off)`);
  // from afar: a controller points at the bar, trigger; then the grip button on a button
  await S(() => { window.__xr.primaryInputMode = 'controller'; window.__xr.controllers.left.position.set(-0.6, 1.1, 0.2); }); await frames(6);
  const aimAt = (at) => S((at) => { const k = window.__xr.controllers.right; const p = [0.2, -0.2, 0.05]; k.position.set(p[0], p[1] + 1.6, p[2]); const d = at.map((v, i) => v - p[i]); const l = Math.hypot(...d); const [x, y, z] = d.map((v) => v / l); // (turns -z onto d)
    const q = [y * 1, -x * 1, 0, 1 - z]; const m = Math.hypot(...q); k.quaternion.set(q[0] / m, q[1] / m, 0, q[3] / m); }, at);
  const btn = (id, v) => S(({ id, v }) => window.__xr.controllers.right.updateButtonValue(id, v), { id, v });
  const swing = async (id, from, to) => { await aimAt(from); await frames(4); const a = await look(); await btn(id, 1); await frames(4); const h = (await look()).held; for (let i = 1; i <= 8; i++) { await aimAt(from.map((v, k) => v + ((to[k] - v) * i) / 8)); await frames(1); } await frames(2); await btn(id, 0); await frames(4); const b = await look(); return { h, went: b.bar.map((v, i) => v - a.bar[i]), held: b.held, tab: b.tab, shown: b.shown }; };
  bar = (await look()).bar; r = await swing('trigger', bar, [bar[0] + 0.15, bar[1] + 0.1, bar[2]]);
  check(r.h === 'menu' && r.went[0] > 0.08 && r.went[1] > 0.04 && !r.held, `a controller on the bar, trigger held (${r.h}, ${f(r.went)})`);
  let at = await S(() => window.__companion.stage.menu.pointOf('tab:view').at); r = await swing('squeeze', at, [at[0] - 0.15, at[1], at[2]]);
  check(r.h === 'menu' && r.went[0] < -0.08 && r.tab !== 'view', `the grip button anywhere on it, pressing nothing (${r.h}, ${f(r.went)}, ${r.tab})`);
  at = await S(() => window.__companion.stage.menu.pointOf('tab:view').at); await aimAt(at); await frames(3); await btn('trigger', 1); await frames(3); await btn('trigger', 0); await frames(3);
  s = await look(); check(s.tab === 'view' && !s.held, `the trigger on a button still presses it (${s.tab})`);
  await S(() => { window.__xr.primaryInputMode = 'hand'; }); await frames(5);
  // kept for next time
  const kept = await put();
  check(!!(kept && kept.menu && kept.menu.piano), `remembered for next time (${JSON.stringify(kept)})`);
  // Recenter view brings them back
  await S(() => window.__companion.stage.press('front')); await frames(4); s = await look();
  check(!s.put.menu.piano && s.shown && (await reach()) < 0.72, 'Recenter view brings the menu back in front');
  st(true, 5); await frames(6); s = await look(); check(!s.shown && s.state === 'locked', 'the song starts: the menu goes');
  await page.screenshot({ path: out + '/play.png' });
  check(!errs.length, `no page errors (${errs.length})`);
  console.log(bad ? `${bad} FAILED` : 'all passed'); await browser.close(); await c.stop(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
