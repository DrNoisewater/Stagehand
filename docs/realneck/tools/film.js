// node film.js <name> <mod> <look> <from frame> <to frame>
const { chromium } = require('playwright'); const serve = require('./serve.js'); const fs = require('fs');
(async () => {
  const [name, mod, look, a, b] = process.argv.slice(2), FPS = 24, dir = `film/${name}`; fs.mkdirSync(dir, { recursive: true });
  const port = 9000 + Math.floor(Math.random() * 900), s = await serve(port);
  const br = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await br.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
  await p.addInitScript(() => { window.__ms = 4; });
  await p.goto(`http://localhost:${port}/@s/view.html?mod=${encodeURIComponent(mod)}&look=${look}&chart=${process.env.CHART||"chart"}&t=0.8`);
  await p.waitForFunction("window.ready && (window.nv.ready || !/next|filmed/.test(location.search))", null, { timeout: 240000 });
  await p.addStyleTag({ content: '*{transition:none!important;animation:none!important}' });
  const t0 = Date.now();
  for (let i = +a; i < +b; i++) {
    const f = `${dir}/${String(i).padStart(4, '0')}.jpg`; if (fs.existsSync(f)) continue;
    await p.evaluate((t) => { eng.position = t; return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))); }, 0.8 + i / FPS);
    await p.screenshot({ path: f, type: 'jpeg', quality: 95, timeout: 240000 });
  }
  console.log(name, a, b, ((Date.now() - t0) / (b - a)).toFixed(0), 'ms a frame');
  await br.close(); s.close();
})();
