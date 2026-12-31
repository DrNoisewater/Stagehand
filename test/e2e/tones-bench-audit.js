/** The Tones bench: add, swap, New tags, Before | Now, undo, Save over, Go back, rename, The Lab, Gear.
 *   SH_AUDIT=test/e2e/tones-bench-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out> */
const path = require('path');
module.exports = async ({ page, outDir, check }) => {
  const shot = (name) => page.screenshot({ path: path.join(outDir, `bench-${name}.png`) });
  const wait = (ms = 600) => page.waitForTimeout(ms);
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.stack || e.message));
  const click = async (sel) => (await page.locator(sel).first().click(), wait());
  const text = async (sel) => ((await page.locator(sel).first().textContent().catch(() => '')) || '').trim();
  const gear = () => page.locator('.tn-board .rb-piece').count();
  const vis = (sel) => page.locator(sel).first().isVisible();
  const stored = (name) => page.evaluate(async (n) => JSON.parse(JSON.stringify((await import('./js/tonelib.js')).tonelib.list.find((t) => t.name === n) || null)), name);
  const quiet = () => page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
  await page.addStyleTag({ content: '.enc-bubble, [class*="enc-"] { display:none !important; }' });
  for (let i = 0; i < 4 && (await page.locator('.modal').count()); i++) (await page.keyboard.press('Escape'), await wait(250));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(async () => (await import('./js/store.js')).setPage('tones'));
  await wait(1200);
  await page.locator('.mine-items .tone-item .ti-main', { hasText: 'Crunch' }).first().click();
  await wait(900);
  await quiet();
  await shot('1-picked');
  const name = await page.locator('.te-name').inputValue();
  const n0 = await gear();

  await click('.tn-add');
  check(await vis('.gsh') && !(await vis('.tones-list')), 'Add gear turns the lists into the shelf');
  await click('.gsh-card[data-key="Pedal_GermaniumDrive"], .gsh-card:not(.used)');
  check((await gear()) === n0 + 1 && (await page.locator('.rb-new').count()) === 1, 'a click adds a pedal, tagged New');
  check(/^Not saved: \+ /.test(await text('.te-dirty')), `the bar says what changed (${await text('.te-dirty')})`);
  await shot('2-added');
  await quiet();

  await click('.tn-swap');
  const had = await gear();
  const cards = page.locator('.gsh-card:not(.was):not(.used)');
  await cards.nth(1).click(); await wait();
  await cards.nth(3).click(); await wait();
  check((await gear()) === had && (await page.locator('.gsh-card.was').count()) === 1 && (await page.locator('.gsh-card.on').count()) === 1, 'swapping twice keeps the same spot, the one you had pinned');
  await quiet();
  await shot('3-swapping');
  await click('.gsh-done');
  check(await vis('.tones-list'), 'Done brings the lists back');

  await click('.te-ab [data-ab="before"]');
  check((await page.locator('.te-ab [data-ab="before"]').getAttribute('aria-pressed')) === 'true', 'Before');
  await click('.te-ab [data-ab="now"]');
  await page.locator('.tn-undo').click(); await wait();
  await page.locator('.tn-redo').click(); await wait();
  await click('.te-revert');
  check((await gear()) === n0 && !(await vis('.te-dirty')), 'Drop changes');
  await page.keyboard.press('Control+z'); await wait();
  check((await gear()) === n0 + 1, 'and Ctrl+Z brings the changes back');

  const was = await stored(name);
  await click('.te-save');
  check((await stored(name)).gear.length === was.gear.length + 1, 'Save over saves');
  await shot('4-saved-toast');
  await page.locator('.toast button', { hasText: 'Undo' }).last().click(); await wait(900);
  const after = await stored(name);
  check(after.gear.length === was.gear.length && !(after.past || []).length && (await gear()) === n0 + 1, 'the toast’s Undo restores the saved tone and keeps your changes');
  await click('.te-save');
  await quiet();
  await click('.te-back');
  await shot('5-go-back');
  check((await page.locator('.menu button', { hasText: 'before + ' }).count()) >= 1, 'Go back lists the earlier version');
  await page.locator('.menu button', { hasText: 'before + ' }).first().click(); await wait();
  check((await gear()) === n0 && (await vis('.te-dirty')), 'it loads unsaved');
  await click('.te-revert');
  await quiet();

  const box = page.locator('.te-name');
  await box.click(); await box.fill('Sunday Crunch'); await box.press('Enter'); await wait(900);
  check(!!(await stored('Sunday Crunch')), 'rename in place saves at once');
  await shot('6-renamed');
  await quiet();
  await page.locator('.mine-items .tone-item.on').hover();
  await click('.tone-item.on .ti-more');
  await shot('7-row-menu');
  await page.keyboard.press('Escape'); await wait(300);

  await click('.tn-add');
  await click('.gsh-card:not(.used)');
  await click('.gsh-done');
  await quiet();
  await click('.tn-lab');
  await wait(1500);
  check(/The Lab/.test(await text('.rr-title')) && (await vis('.rr-savenew')), 'The Lab has the draft, Save as new and Save over');
  await shot('8-lab');
  await click('.rr-close');
  check((await page.locator('.modal').count()) === 0 && (await vis('.te-dirty')) && (await page.locator('.rb-new').count()) === 1, 'closing hands the changes back, unsaved');
  await click('.te-revert');

  await click('.tn-gearlink');
  await wait(1500);
  await shot('9-gear');
  check(/Try it in Sunday Crunch/.test(await text('.sr-add')), `Gear offers Try it in (${await text('.sr-add')})`);
  await page.locator('#page-gear .sr-shelf', { hasText: 'Delay' }).click(); await wait();
  await page.locator('#page-gear .sr-card').nth(2).click(); await wait(900);
  await click('.sr-add');
  await wait(900);
  check((await vis('.te-dirty')) && (await page.locator('.rb-new').count()) === 1, 'Try it in adds the piece to the tone, unsaved');
  await shot('10-tried');
  await quiet();

  await page.setViewportSize({ width: 1200, height: 760 });
  await wait(900);
  await shot('11-small');
  await click('.tn-add');
  await shot('12-small-shelf');
  await click('.gsh-done');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => (document.documentElement.dataset.skin = 'tweed'));
  await click('.tn-add');
  await wait(900);
  await shot('13-tweed');
  check(!errs.length, `no page errors ${errs.join('\n')}`);
};
