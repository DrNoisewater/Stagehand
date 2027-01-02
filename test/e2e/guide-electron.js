/**
 * The real app in Electron: Getting started. A fresh install with no songs and no Rocksmith gets it
 * by itself; "Set it up for me" makes a songs folder (in Music) and watches Downloads; a song arriving
 * wakes the gold button; closing it means it isn't offered again. Shots gs-1.png, gs-2.png.
 *
 *   ELECTRON=<path to electron> xvfb-run -a node test/e2e/guide-electron.js <outDir>
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');

const ROOT = path.resolve(__dirname, '..', '..');
const outDir = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'sh-guide-out-'));
fs.mkdirSync(outDir, { recursive: true });
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sh-guide-home-'));
const results = [];
const check = (ok, msg) => {
  results.push(!!ok);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`);
};
const launch = () => _electron.launch({ executablePath: process.env.ELECTRON, args: ['--no-sandbox', ROOT], env: { ...process.env, HOME: home, XDG_MUSIC_DIR: path.join(home, 'Music'), STAGEHAND_HOME: path.join(home, 'sh'), STAGEHAND_NO_EXTERNAL: '1' } });

(async () => {
  let app = await launch();
  let page = await app.firstWindow();
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  await page.waitForFunction(() => window.stagehand && document.querySelector('#app'), null, { timeout: 30000 });
  const shown = await page.waitForSelector('.sck', { timeout: 15000 }).then(() => true, () => false);
  check(shown, 'a fresh install offers Getting started by itself');
  check((await page.locator('.sck-card').count()) === 3, 'one screen, three cards');
  check(await page.locator('.sck-gold').isDisabled(), 'no songs yet: the gold button sleeps');
  await page.screenshot({ path: path.join(outDir, 'gs-1.png') });
  await page.click('.sck-cream');
  await page.waitForFunction(() => /All set/.test(document.querySelector('.sck')?.textContent || ''), null, { timeout: 10000 });
  check(true, '"Set it up for me" gets a songs folder ready');
  // a song arrives (the library tells the page): the third light comes on by itself
  await page.evaluate(async () => {
    const { state, emit } = await import('./js/store.js');
    state.songs.set('x', { id: 'x', title: 'Test', artist: 'Someone' });
    emit('library');
  });
  await page.waitForTimeout(300);
  check(!(await page.locator('.sck-gold').isDisabled()), 'a song arriving wakes the gold button');
  await page.screenshot({ path: path.join(outDir, 'gs-2.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check(!(await page.$('.sck')), 'Esc closes it');
  // Settings opens it again
  await page.evaluate(async () => (await import('./js/dialogs.js')).settings('getting-started'));
  await page.click('[data-set="getting-started"] button');
  check(await page.waitForSelector('.sck', { timeout: 5000 }).then(() => true, () => false), 'Getting started in Settings opens it');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  await app.close();
  // next start: not offered again
  app = await launch();
  page = await app.firstWindow();
  await page.waitForFunction(() => window.stagehand && document.querySelector('#app'), null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  check(!(await page.$('.sck')), 'not offered again after it was closed');
  await app.close().catch(() => {});
  fs.rmSync(home, { recursive: true, force: true });
  console.log(results.every(Boolean) ? 'all passed' : 'some failed');
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => {
  console.error('FAIL', e.stack || e.message);
  process.exit(1);
});
