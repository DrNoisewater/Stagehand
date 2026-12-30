// node tools/realneck/still.js <out prefix> <look> <width> <height> <second> <second> …   (CHART=bass for the bass)
const { chromium } = require('playwright'), serve = require('./serve.js');
(async () => {
  const [out, look, w, h, ...ts] = process.argv.slice(2), port = 8100 + Math.floor(Math.random() * 800), s = await serve(port);
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(process.env.DSF || 1) });
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|404/i.test(m.text()) && console.log(m.text().slice(0, 800)));
  p.on('pageerror', (e) => console.log('ERR', e.stack.slice(0, 800)));
  await p.goto(`http://localhost:${port}/@s/view.html?look=${look}&chart=${process.env.CHART || 'tour'}&t=${ts[0]}`);
  await p.waitForFunction('window.ready', null, { timeout: 60000 });
  await p.addStyleTag({ content: '*,*::after{transition:none!important;animation:none!important}' });
  for (const t of ts) {
    await p.evaluate((t) => { eng.position = t; return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))); }, +t);
    await p.screenshot({ path: `${out}-${t}.png`, timeout: 60000 });
  }
  await b.close(); s.close();
})();
