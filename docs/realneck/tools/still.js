// node still.js <out prefix> <mod> <look> <w> <h> t1 t2 ...
const { chromium } = require('playwright'); const serve = require('./serve.js');
(async () => {
  const [out, mod, look, w, h, ...ts] = process.argv.slice(2);
  const port = 8100 + Math.floor(Math.random() * 800), s = await serve(port);
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(process.env.DSF || 1) });
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|404/i.test(m.text()) && console.log(m.text().slice(0, 800)));
  p.on('pageerror', (e) => console.log('ERR', e.stack.slice(0, 800)));
  await p.goto(`http://localhost:${port}/@s/view.html?mod=${encodeURIComponent(mod)}&look=${look}&chart=${process.env.CHART||"chart"}&t=${ts[0]}`);
  await p.waitForFunction('window.ready && (window.nv.ready || !/next|filmed/.test(location.search))', null, { timeout: 240000 });
  for (const t of ts) {
    const t0 = Date.now();
    await p.evaluate((t) => { eng.position = t; return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))); }, +t);
    if (process.env.WAIT) await p.waitForTimeout(+process.env.WAIT);
    await p.screenshot({ path: `${out}-${t}.png`, timeout: 240000 });
    console.log(t, Date.now() - t0, 'ms');
  }
  await b.close(); s.close();
})();
