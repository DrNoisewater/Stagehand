// node tools/realneck/swap.js: guitars swapped while the song plays; the clock, the keys and what's left behind are checked
const { chromium } = require('playwright'), serve = require('./serve.js'), assert = require('assert');
(async () => {
  const port = 8950, s = await serve(port), errs = [];
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => errs.push(e.stack.slice(0, 400)));
  p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errs.push(m.text().slice(0, 300)));
  await p.goto(`http://localhost:${port}/@s/view.html?t=0.5`);
  await p.waitForFunction('window.ready', null, { timeout: 40000 });
  const st = () => p.evaluate(() => ({ roots: document.querySelectorAll('.nv-root').length, on: [...document.querySelectorAll('.nv-root')].at(-1)?.querySelector('[aria-pressed=true]')?.dataset.look, behind: document.querySelectorAll('.nv-root.behind').length, saved: JSON.parse(localStorage.getItem('stagehand.neckview') || '{}').look }));
  const settled = (look) => p.waitForFunction((l) => { const r = document.querySelectorAll('.nv-root'); return r.length === 1 && !r[0].classList.contains('behind') && r[0].querySelector('.wait') === null && r[0].querySelector('[aria-pressed=true]').dataset.look === l; }, look, { timeout: 20000 });
  assert.equal((await st()).on, 'bird', 'starts on Free Bird');
  await p.evaluate(() => { eng.playing = true; const a = performance.now(), z = eng.position; setInterval(() => { if (eng.playing) eng.position = Math.min(13, z + (performance.now() - a) / 1000); }, 15); });
  await p.click('[data-look=sun]');
  const mid = await st();
  assert.ok(mid.roots === 2 && mid.behind === 1, 'the old guitar stays up while the new one is made ready: ' + JSON.stringify(mid));
  await settled('sun');
  assert.equal((await st()).saved, 'sun', 'remembered');
  await p.keyboard.press('g'); await settled('studio');
  // quick fingers: only the last one counts, nothing is left behind
  await p.evaluate(() => { for (const l of ['bird', 'sun', 'stage']) document.querySelector(`[data-look=${l}]`).click(); });
  await settled('stage');
  // changed your mind before it was ready
  await p.evaluate(() => { document.querySelector('[data-look=bird]').click(); document.querySelector('[data-look=stage]').click(); });
  await p.waitForTimeout(1500); await settled('stage');
  await p.keyboard.press('Space'); assert.equal(await p.evaluate('eng.playing'), false, 'Space still pauses');
  await p.keyboard.press('g'); await p.keyboard.press('Escape');
  await p.waitForTimeout(1500);
  assert.deepEqual([(await st()).roots, await p.evaluate('window.shut')], [0, true], 'Esc closes it, even mid-swap');
  await b.close(); s.close();
  assert.deepEqual(errs, []);
  console.log('ok   guitars swap mid-song: clock, keys, quick presses, closing');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
