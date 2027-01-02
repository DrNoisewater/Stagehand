/** 4.75: Getting started in the real page: one screen, three lights, for each instrument, with and without songs,
 * the gold button, and How to read the highway.
 *   SH_AUDIT=test/e2e/guide-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out> */
const path = require('path');
module.exports = async ({ page, outDir, check }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const wait = (ms) => page.waitForTimeout(ms);
  const closeAll = async () => { for (let i = 0; i < 4 && (await page.locator('.modal').count()); i++) { await page.keyboard.press('Escape'); await wait(250); } };
  const open = async () => { await page.evaluate(async () => (await import('./js/guide.js')).openGuide()); await wait(900); };
  // nothing of the sound check may be cut off or need scrolling
  const fits = () => page.evaluate(() => [...document.querySelectorAll('.sck-modal > .body, .sck-card')].map((e) => e.scrollHeight - e.clientHeight).filter((n) => n > 2));
  await closeAll();
  for (const [w, ht] of [[1100, 700], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: ht });
    await open();
    check((await page.locator('.sck-inst').allTextContents()).join() === 'Guitar,Bass,Piano,Drums,Just singing', `five ways to play (${w})`);
    for (const k of ['guitar', 'bass', 'piano', 'drums', 'voice']) {
      await page.locator(`.sck-inst[data-i="${k}"]`).click();
      await wait(500);
      const got = await page.evaluate(async () => (await import('./js/pick.js')).picked().i);
      check(got === (k === 'guitar' ? 'lead' : k), `${k} sets the app's choice (${got})`);
      const over = await fits();
      check(!over.length, `${k} fits at ${w}x${ht} (${over})`);
      await page.screenshot({ path: path.join(outDir, `check-${w}-${k}.png`) });
    }
    check((await page.locator('.sck-acts button', { hasText: /^Listen$/ }).count()) === 1, 'the microphone waits to be asked');
    check((await page.evaluate(async () => (await import('./js/mic.js')).mic.on)) === false, 'the microphone is off');
    await page.locator('.sck-acts button', { hasText: /^Listen$/ }).click();
    await wait(1800);
    await page.screenshot({ path: path.join(outDir, `check-${w}-listening.png`) });
    // a drum hit from the computer's keys lights the second lamp, and with songs in, the tour is offered
    await page.locator('.sck-inst[data-i="drums"]').click();
    check((await page.evaluate(async () => (await import('./js/mic.js')).mic.on)) === false, 'and off again after');
    await page.keyboard.press('d');
    await wait(500);
    check((await page.locator('.sck-card.lit').count()) === 3, 'three lights');
    check((await page.locator('.sck-tour').count()) === 1, 'the tour is offered');
    await page.screenshot({ path: path.join(outDir, `check-${w}-lit.png`) });
    await page.locator('.sck-link', { hasText: 'How to read the highway' }).click();
    await wait(500);
    check((await page.locator('.sck-how li').count()) === 6, 'how to read the highway: six strings');
    await page.screenshot({ path: path.join(outDir, `check-${w}-how.png`) });
    await page.keyboard.press('Escape');
    await wait(300);
    check((await page.locator('.sck').count()) === 1, 'Esc closes the small window only');
    await closeAll();
    check(!(await page.locator('.sck').count()), 'Esc closes the sound check');
  }
  // no songs yet: the gold button sleeps, and "Set it up for me" does its work
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.evaluate(async () => {
    const { state } = await import('./js/store.js');
    const { api } = await import('./js/api.js');
    window.__songs = [...state.songs];
    state.songs.clear();
    try { api.imports.readySongs = async () => ({ watch: true, target: { path: 'Music' }, watchDir: 'Downloads' }); } catch (_) {}
  });
  await open();
  check(await page.locator('.sck-gold').isDisabled(), 'no songs: the gold button sleeps');
  check((await page.locator('.sck-slot.full').count()) === 0, 'no songs: empty places');
  await page.screenshot({ path: path.join(outDir, 'check-nosongs.png') });
  await page.locator('.sck-cream', { hasText: 'Set it up for me' }).click();
  await wait(700);
  await page.screenshot({ path: path.join(outDir, 'check-setup.png') });
  check(!(await fits()).length, 'no songs, set up: fits');
  // songs land while the window is open
  await page.evaluate(async () => { const { state, bus } = await import('./js/store.js'); for (const [k, v] of window.__songs) state.songs.set(k, v); bus.dispatchEvent(new Event('library')); });
  await wait(500);
  check(!(await page.locator('.sck-gold').isDisabled()) && (await page.locator('.sck-slot.full').count()) > 0, 'songs land and the button wakes');
  await page.locator('.sck-inst[data-i="guitar"]').click();
  await page.locator('.sck-gold').click();
  await wait(2500);
  const on = await page.evaluate(async () => ({ modal: !!document.querySelector('.sck'), page: (await import('./js/store.js')).state.page }));
  check(!on.modal && on.page === 'now', `the gold button plays a song (${on.page})`);
  check(!errs.length, `no errors on the page (${errs.join('; ')})`);
};
