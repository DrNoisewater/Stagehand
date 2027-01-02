/** 4.75: the App tour in the real page: six stops, Take me there from each, the stamps, the last page.
 *   SH_AUDIT=test/e2e/tour-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out> */
const path = require('path');
module.exports = async ({ page, outDir, check }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const wait = (ms) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: path.join(outDir, `${n}.png`) });
  await page.setViewportSize({ width: 1366, height: 768 });
  for (let i = 0; i < 3 && (await page.locator('.modal').count()); i++) await page.keyboard.press('Escape');
  await page.evaluate(async () => {
    localStorage.removeItem('stagehand.tour');
    (await import('./js/tour.js')).startTour();
  });
  await page.waitForSelector('.trx-sheet .trx-name');
  await wait(700);
  const at = () => page.evaluate(() => ({
    open: !!document.querySelector('.trx:not([hidden])'),
    num: document.querySelector('.trx-folio span:last-child')?.textContent,
    lit: document.querySelector('.trx-name[aria-current="true"]')?.textContent.trim(),
    stamps: document.querySelectorAll('.trx-been').length,
  }));
  check((await at()).num === '1 OF 6' && (await at()).lit === 'Scored live', 'the tour opens on the first stop');
  await wait(1800);
  check((await at()).lit === 'Watch it first', 'the features light up by themselves');
  await page.locator('.trx-name', { hasText: 'Capo songs' }).hover();
  await wait(1900);
  check((await at()).lit === 'Capo songs', 'pointing at one keeps it');
  await shot('stop1');

  // what's drawn fits its window, at every size
  for (const [w, h] of [[1100, 700], [1920, 1080], [2560, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await wait(600);
    const out = await page.evaluate(() => [...document.querySelectorAll('.trx button, .trx-caption, .trx-line')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1); }).map((e) => e.textContent).join(', '));
    check(!out, `nothing is cut off at ${w}x${h} ${out}`);
    await shot(`size-${w}`);
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await wait(300);

  // straight back out: no stamp
  const here = () => page.evaluate(async () => { const { state } = await import('./js/store.js'); return state.page; });
  await page.locator('.trx-take').click();
  await page.waitForSelector('.trx-note, .trx-tab');
  await wait(400);
  await page.locator('button', { hasText: 'Back to the tour' }).click();
  await page.waitForSelector('.trx:not([hidden])');
  await wait(2600);
  check((await at()).stamps === 0, 'leaving at once gives no stamp');

  const places = [['Scored live', 'songs'], ['Drums', 'drums'], ['Coach', 'coach'], ['Your rig', 'tones'], ['Record a riff', 'play'], ['Discover', 'discover']];
  for (let i = 0; i < places.length; i++) {
    const [name, want] = places[i];
    await page.locator('.trx-name', { hasText: name }).first().click();
    if (i === 1 || i === 3) { await wait(300); await shot(`stop${i + 1}`); }
    await page.locator('.trx-take').click();
    await page.waitForSelector('.trx-note, .trx-tab');
    await wait(900);
    const early = await page.locator('.trx-note .trx-stamp, .trx-tab .trx-stamp').count();
    await wait(2000);
    const late = await page.locator('.trx-note .trx-stamp, .trx-tab .trx-stamp').count();
    check((await here()) === want && !early && late, `stop ${i + 1}: Take me there opens ${want}, stamped only after the wait`);
    await shot(`there-${want}`);
    await page.locator('button', { hasText: 'Back to the tour' }).click();
    await page.waitForSelector('.trx:not([hidden])');
    check((await at()).num === `${i + 1} OF 6` && (await at()).stamps === i + 1, `back on stop ${i + 1} with ${i + 1} stamps`);
    if (i === 4) { await page.keyboard.press('ArrowRight'); } else if (i < 5) await page.locator('.trx-next').click();
    await wait(400);
  }

  // a window on the real page: the note folds to a tab and stays usable
  await page.locator('.trx-name', { hasText: 'Looks' }).click();
  await page.locator('.trx-take').click();
  await page.waitForSelector('.trx-tab');
  await wait(900);
  check(await page.locator('.modal [data-set="theme"]').count(), 'Looks opens the theme settings, the note folded');
  await shot('there-looks');
  await page.locator('.trx-tab button').click();
  await page.waitForSelector('.trx:not([hidden])');
  check(!(await page.locator('.modal').count()), 'coming back closes the window');

  await page.keyboard.press('Escape');
  await wait(500);
  check((await page.locator('.trx-news h2').textContent()) === 'LOCAL PLAYER SEEN EVERYWHERE' && (await page.locator('.trx-name').count()) === 33, 'Esc goes to the last page: all stamps, 33 names');
  await page.locator('.trx-name', { hasText: /^tuner$/ }).hover();
  check(/Press U/.test(await page.locator('.trx-say').textContent()), 'pointing at a name says what it is');
  await shot('last');
  await page.locator('.trx-name', { hasText: /^progress$/ }).click();
  await page.waitForSelector('.trx-note');
  await wait(600);
  check((await here()) === 'progress', 'a name on the bill goes there');
  await page.locator('.trx-note button').click();
  await page.waitForSelector('.trx:not([hidden]) .trx-last');
  await page.keyboard.press('Escape');
  await wait(300);
  check(!(await page.locator('.trx').count()) && !(await page.evaluate(() => document.documentElement.classList.contains('trx-up'))), 'Esc on the last page closes it');
  await page.evaluate(async () => (await import('./js/tour.js')).startTour({ page: 'last' }));
  await page.waitForSelector('.trx-last');
  await page.locator('.trx-play').click();
  await wait(500);
  check((await here()) === 'songs' && !(await page.locator('.trx').count()), 'Play something goes to Songs');
  check(!errs.length, `no errors on the page (${errs.join('; ')})`);
};
