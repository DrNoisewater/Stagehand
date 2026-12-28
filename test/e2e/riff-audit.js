/** 4.37: Jam riffs in the full page. Jam, drums on, Record riff for a few seconds of the pretend guitar
 * (a plucked A2 every second), Stop: the take card charts it; Play my riff opens it on its own highway
 * with its groove playing; Play has your recording in it, Play along only the groove; My riffs on Jam and on Songs
 * list it; rename it. Pictures: riff-*.png.
 *   SH_AUDIT=test/e2e/riff-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out> */
const path = require('path');
module.exports = async ({ page, outDir, check }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  for (let i = 0; i < 4 && (await page.locator('.modal').count()); i++) await page.keyboard.press('Escape'), await page.waitForTimeout(250);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addStyleTag({ content: '.lvup, .toasts { display: none !important; }' });
  const sleep = (ms) => page.waitForTimeout(ms);
  const shot = (name) => page.screenshot({ path: path.join(outDir, `riff-${name}.png`) });

  // drums were the last thing played: a riff must still open as what it was recorded on
  await page.evaluate(async () => (await import('./js/pick.js')).setPick({ i: 'drums' }));
  // Jam, the drums, Record riff
  await page.evaluate(() => window.__jam.open());
  await sleep(800);
  const rigOn = await page.evaluate(() => window.__rig && window.__rig.on);
  check(rigOn, 'the pretend guitar is plugged in');
  await page.locator('.jam-top .jam-chip:not(.jam-riff)').last().click(); // Drums
  await sleep(600);
  await page.locator('.jam-chip.jam-riff').click();
  await sleep(1800);
  const live = await page.evaluate(() => ({ pressed: document.querySelector('.jam-chip.jam-riff').getAttribute('aria-pressed'), time: document.querySelector('.jam-chip.jam-riff .np-rectime')?.textContent, lv: document.querySelector('.jam-chip.jam-riff .np-recmeter')?.style.getPropertyValue('--lv') }));
  check(live.pressed === 'true' && /^0:0\d$/.test(live.time || ''), `Record riff shows it's recording: the light, the time (${live.time}) and the level (${live.lv})`);
  await shot('recording');
  await sleep(3200);
  await page.locator('.jam-chip.jam-riff').click(); // Stop
  await page.waitForSelector('.tkc', { timeout: 5000 });
  await page.waitForSelector('.tkc.tkc-done, .tkc.tkc-failed', { timeout: 60000 });
  await sleep(1400);
  const card = await page.evaluate(() => ({
    done: !!document.querySelector('.tkc.tkc-done'),
    title: document.querySelector('.modal .modal-head, .modal h2')?.textContent || '',
    kind: document.querySelector('.tkc-kind')?.textContent,
    status: document.querySelector('.tkc-status')?.textContent,
    chips: [...document.querySelectorAll('.tkc-stat, .tkc-chip')].map((c) => c.innerText.replace(/\s+/g, ' ')),
    play: document.querySelector('.modal .btn.primary')?.textContent,
    crew: !!document.querySelector('.tkc .cameo'),
  }));
  check(card.done && /riff/i.test(card.kind) && /Play my riff/.test(card.play), `the riff card: charted, a riff, Play my riff (${JSON.stringify(card)})`);
  check(card.chips.some((c) => /\d+ note/i.test(c)), `notes heard from the pretend guitar (${card.chips.join(', ')})`);
  await shot('card');

  check(/Riff 1/.test(await page.locator('.rf-saved').textContent()), 'the card says where it’s kept');
  // the edit screen straight from the card, over Jam's full screen: all of it shows, not only its highway
  await page.locator('.modal .btn', { hasText: /Edit chart|Check the/ }).click();
  await page.waitForSelector('.ced', { state: 'attached', timeout: 8000 });
  await page.waitForFunction(() => !/Getting your take ready/.test(document.querySelector('.ced-status')?.textContent || ''), null, { timeout: 30000 });
  await sleep(500);
  const seen = await page.evaluate(() => { const c = document.querySelector('.ced-canvas'); const r = c.getBoundingClientRect(); return { shows: getComputedStyle(c).visibility, top: !!document.elementFromPoint(r.left + 200, r.top + r.height / 2)?.closest('.ced'), jam: document.querySelector('.jam').hidden }; });
  check(seen.shows === 'visible' && seen.top && seen.jam, `the edit screen shows over Jam (${JSON.stringify(seen)})`);
  await shot('editor-from-jam');
  await page.locator('.ced button[aria-label="Close"]').click();
  await sleep(500);
  const listed = await page.evaluate(() => [...document.querySelectorAll('#page-play .rf-card, .rf-page .rf-card')].map((c) => c.innerText.replace(/\s+/g, ' ')));
  check(listed.length > 0 && /Riff 1/.test(listed[0]), `My riffs is on the Jam page (${listed[0]})`);
  await shot('jam-page');

  // Play my riff: its own highway, its own groove
  const logs = [];
  page.on('console', (m) => logs.push(m.text()));
  await page.locator('.rf-page .rf-card .btn.primary').first().click();
  try {
    await page.waitForFunction(() => window.__shHighway && window.__shHighway.open() && window.__shHighway.tab(), null, { timeout: 20000 });
  } catch (e) {
    const st = await page.evaluate(async () => { const s = await import('./js/stage.js'); return { info: s.loadInfo(), hw: !!window.__shHighway, open: window.__shHighway && window.__shHighway.open(), toasts: [...document.querySelectorAll('.toast')].map((t) => t.textContent), msg: document.querySelector('.hw-msg')?.textContent }; });
    console.log('PLAY STATE', JSON.stringify({ ...st, info: { ...st.info, song: st.info.song && st.info.song.id } }), logs.slice(-8));
    await shot('play-fail');
    throw e;
  }
  await sleep(2500);
  const hw = await page.evaluate(() => {
    const t = window.__shHighway.tab();
    return { song: window.__shHighway.songId(), mine: !!t.mine, notes: t.notes.length + t.chordEvents.length, beats: t.beats.length, on: document.querySelector('.hw-parts').innerText.trim(), tuning: t.tuning.slice(0, 2), playing: !!document.querySelector('.highway:not([hidden])') };
  });
  check(/^riff:/.test(hw.song) && hw.mine && hw.notes > 0 && hw.beats > 0 && !/drums/i.test(hw.on), `the riff on its own highway, on the guitar: notes, bars from the groove (${JSON.stringify(hw)})`);
  await shot('highway');
  await page.evaluate(() => window.__shHighway.leave());
  await sleep(800);
  const where = await page.evaluate(() => ({ hw: window.__shHighway.open(), lib: !!document.querySelector('#page-library:not([hidden])'), chip: (() => { const c = [...document.querySelectorAll('.lib-tools .chip')].find((x) => /My riffs/.test(x.textContent)); return c ? { w: c.offsetWidth, h: c.offsetHeight, vis: getComputedStyle(c).visibility, disp: getComputedStyle(c.parentElement).display } : null; })() }));
  console.log('AFTER HW', JSON.stringify(where));

  // My riffs on the Songs page
  await page.evaluate(async () => (await import('./js/store.js')).setPage('songs'));
  await sleep(700);
  const btn = page.locator('.lib-tools .chip', { hasText: 'My riffs' });
  if ((await page.locator('.rf-shelf[hidden]').count()) > 0) await btn.click();
  await page.waitForSelector('.rf-shelf .rf-card', { timeout: 8000 });
  const shelf = await page.evaluate(() => [...document.querySelectorAll('.rf-shelf .rf-card')].map((c) => c.querySelector('.rf-name-line')?.textContent + ' | ' + c.querySelector('.rf-sub')?.textContent + ' | ' + [...c.querySelectorAll('.rf-chip')].map((x) => x.textContent).join(', ')));
  check(shelf.length === 1 && /^Riff 1/.test(shelf[0]) && /Rock · \d+ BPM/.test(shelf[0]), `My riffs on the Songs page (${shelf.join(' / ')})`);
  await page.locator('.rf-shelf').screenshot({ path: path.join(outDir, 'riff-shelf.png') });
  // rename it where it is
  await page.locator('.rf-shelf .rf-name-line').click();
  await page.locator('.rf-shelf .rf-rename').fill('Sunday groove');
  await page.keyboard.press('Enter');
  await sleep(600);
  const renamed = await page.evaluate(async () => (await (await import('./js/api.js')).api.parts.list('__riffs__')).map((p) => p.name));
  check(renamed[0] === 'Sunday groove', `renamed and kept (${renamed})`);

  // Play: the version with your recording in it
  await page.locator('.rf-shelf .btn.primary', { hasText: 'Play' }).click();
  await page.waitForFunction(() => window.__shHighway && window.__shHighway.open() && /:learn$/.test(window.__shHighway.songId() || ''), null, { timeout: 20000 });
  check(true, 'Play opens the riff with your recording in it');
  await page.keyboard.press('Escape');
  await sleep(500);
  // the edit screen, from the riff card: pick a note, a fret up, it's right, save
  await page.evaluate(async () => (await import('./js/store.js')).setPage('songs'));
  await sleep(500);
  await page.locator('.rf-shelf .btn', { hasText: 'Edit' }).click();
  await page.waitForSelector('.ced', { timeout: 8000 });
  await page.waitForFunction(() => !/Getting your take ready/.test(document.querySelector('.ced-status')?.textContent || ''), null, { timeout: 30000 });
  const takeOk = await page.evaluate(() => document.querySelector('.ced-status').textContent);
  check(!takeOk, `your take loads into the edit screen (${takeOk || 'ok'})`);
  await sleep(500);
  const before = await page.evaluate(() => document.querySelector('.ced').__test.notes().filter((n) => !n.maybe));
  check(before.length > 0, `the edit screen shows the riff's notes (${before.length})`);
  await page.screenshot({ path: path.join(outDir, 'riff-editor.png') });
  const n0 = before.find((n) => n.f < 20) || before[0];
  await page.locator('.ced-scroll').evaluate((el, x) => (el.scrollLeft = Math.max(0, x - 200)), n0.x);
  await sleep(200);
  const at = await page.evaluate((ev) => document.querySelector('.ced').__test.notes().find((n) => !n.maybe && n.ev === ev), n0.ev);
  const box = await page.locator('.ced-canvas').boundingBox();
  await page.mouse.click(box.x + at.x, box.y + at.y);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('c');
  await page.keyboard.press('Control+s');
  await sleep(800);
  const saved = await page.evaluate(async () => {
    const api = (await import('./js/api.js')).api;
    const [r] = await api.parts.list('__riffs__');
    const p = await api.parts.get('__riffs__', r.id);
    return { edited: !!p.edited, midis: p.events.filter((e) => e.keep !== false).map((e) => e.midi), tab: p.tab.notes.map((n) => n.f) };
  });
  check(saved.edited && saved.midis.includes(n0.midi + 1), `a note moved up a fret and saved into the chart (${JSON.stringify({ was: n0.midi, now: saved.midis, frets: saved.tab })})`);
  await page.locator('.ced button[aria-label="Close"]').click();
  await sleep(400);
  check(!(await page.locator('.ced').count()), 'the edit screen closes');
  // a part a song doesn't have, charted from its stems
  const sid = await page.evaluate(async () => { const { state } = await import('./js/store.js'); return [...state.songs.keys()][0]; });
  await page.evaluate(async (sid) => { const { state } = await import('./js/store.js'); (await import('./js/stempart.js')).chartFromStems(state.songs.get(sid), 'bass'); }, sid);
  await page.waitForSelector('.tkc.tkc-done, .tkc.tkc-failed', { timeout: 90000 });
  await sleep(800);
  const stemCard = await page.evaluate(() => ({ done: !!document.querySelector('.tkc.tkc-done'), title: document.querySelector('.tkc-title')?.textContent, sub: document.querySelector('.tkc-sub')?.textContent, status: document.querySelector('.tkc-status')?.textContent }));
  check(stemCard.done && /from the stems/.test(stemCard.title) && /bass stem/.test(stemCard.sub), `a bass part charted from the stems (${JSON.stringify(stemCard)})`);
  await page.screenshot({ path: path.join(outDir, 'riff-stemcard.png') });
  await page.locator('.modal .btn', { hasText: 'Close' }).click();
  const parts = await page.evaluate(async (sid) => (await (await import('./js/api.js')).api.tab.list(sid)).map((p) => p.name), sid);
  check(parts.some((n) => /Bass from the stems/.test(n)), `it's a part of the song now (${parts.join(', ')})`);
  check(!errs.length, `no page errors (${errs.slice(0, 3).join(' | ')})`);
};
