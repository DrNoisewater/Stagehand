/* 4.37: the Coach's Technique section, a lesson sheet, and a lesson on the highway (Watch it, then its result).
   SH_AUDIT=test/e2e/coach-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir> */
const path = require('path');
module.exports = async ({ page, outDir, check }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const shot = (n) => page.screenshot({ path: path.join(outDir, `coach-${n}.png`) });
  await page.evaluate(async () => (await import('./js/store.js')).setPage('coach'));
  await page.waitForTimeout(1500);
  check((await page.locator('#page-coach .co-step.skill').count()) === 1, 'today has a technique step');
  check((await page.locator('#page-coach .co-hero .co-go').count()) === 1, 'today says what to do next');
  await shot('page');
  for (const [tab, sel, n] of [['Songs', '.co-jump', 1], ['Skills', '.co-skill', 5], ['Path', '.co-lesson', 30]]) {
    await page.locator('#page-coach .co-tab', { hasText: tab }).click();
    await page.waitForTimeout(500);
    check((await page.locator(`#page-coach ${sel}`).count()) >= n, `${tab} shows`);
    await shot(tab.toLowerCase());
  }
  await page.locator('.co-lesson[title="Bends"]').click();
  await page.waitForTimeout(800);
  check((await page.locator('.co-sheet .co-level').count()) === 3, 'the lesson sheet has three levels');
  check(await page.locator('.co-sheet .co-level').nth(1).isDisabled(), 'Steady waits until Slow is passed');
  await shot('sheet');
  // Watch it: the lesson on the highway
  await page.locator('.modal button', { hasText: 'Watch it' }).click();
  await page.waitForFunction(() => { const r = document.querySelector('.highway'); return r && !r.hidden; }, null, { timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector('.highway .hw-trainbar').hidden, null, { timeout: 30000 });
  await page.waitForTimeout(9000);
  const bar = await page.locator('.highway .hw-trainbar').textContent();
  check(/Bends · Slow/.test(bar), `the bar names the lesson (${bar})`);
  await shot('highway-bend');
  await page.waitForTimeout(3000);
  await shot('highway-bend2');
  // skip to the end: the result
  await page.evaluate(async () => { const st = await import('./js/stage.js'); st.engine.seek(st.engine.duration ? st.engine.duration - 1.5 : 40); });
  await page.waitForFunction(() => { const b = document.querySelector('.highway .hw-syncbox'); return b && !b.hidden && /how it goes/.test(b.textContent); }, null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  await shot('watched');
  // Your turn: no guitar here, so nothing is heard
  await page.locator('.hw-syncbox button', { hasText: 'Your turn' }).click();
  await page.waitForTimeout(4000);
  await page.evaluate(async () => { const st = await import('./js/stage.js'); st.engine.seek(st.engine.duration ? st.engine.duration - 1.5 : 40); });
  await page.waitForFunction(() => { const b = document.querySelector('.highway .hw-syncbox'); return b && !b.hidden && /(No notes heard|%)/.test(b.textContent); }, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await shot('result');
  await page.locator('.hw-syncbox button', { hasText: 'Done' }).click();
  await page.waitForTimeout(1500);
  check(await page.evaluate(() => document.querySelector('.highway').hidden), 'Done closes the highway');
  check(!errs.length, `no page errors (${errs.join(' | ')})`);
};
