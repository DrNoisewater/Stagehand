/** Watch the ghost: its hands play the finished piano part, in time with the song.
 *   SH_AUDIT=test/e2e/ghost-watch-audit.js SH_NO_PICS=1 node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>
 * From the Watch menu: the right keys down at the right moment, the hands on them, chord and bar from the part, pause,
 * jumping, what a picture costs, and nothing left running after. About 40 seconds. PIC=1 saves pictures. */
const path = require('path');

module.exports = async ({ page, outDir }) => {
  let bad = 0;
  const ok = (v, what, x) => (console.log(`${v ? 'ok  ' : 'FAIL'} ${what}${v ? '' : ' ' + JSON.stringify(x)}`), v || bad++);
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => /Ghost Piano:/.test(m.text()) && errs.push(m.text()));
  const wait = (ms) => page.waitForTimeout(ms);
  await page.evaluate(() => localStorage.setItem('stagehand.highway', JSON.stringify({ ...JSON.parse(localStorage.getItem('stagehand.highway') || '{}'), syncChecked: true })));
  await page.reload();
  await wait(2500);
  for (let i = 0; i < 3 && (await page.locator('.modal').count()); i++) await page.keyboard.press('Escape');
  await page.evaluate(async () => {
    const { state } = await import('./js/store.js');
    const s = [...state.songs.values()].filter((x) => (x.arrangements || []).length)[0];
    (await import('./js/playmodes.js')).runMode(s.id, 'piano');
  });
  await page.waitForFunction(() => { const h = document.querySelector('.highway'); return h && h.__hw && h.__hw.keys.state.arr && !h.__hw.keys.state.loading; }, null, { timeout: 25000 });
  await wait(600);
  await page.click('.hw-chip.hw-watch').catch(() => {}); // 4.74: one button, a picture for each way
  await wait(200);
  const items = await page.$$eval('.menu[role=menu] button', (b) => b.map((x) => x.textContent));
  ok(items.some((t) => /Watch the ghost play/.test(t)) && !items.some((t) => /real guitar/.test(t)), 'the Watch menu on the piano', items);
  await page.click('.menu[role=menu] button:has-text("Watch the ghost play")');
  await page.waitForFunction(() => document.querySelector('.highway').__hw.keys.player.scene, null, { timeout: 8000 }).catch(() => {});
  const up = await page.evaluate(() => { const K = document.querySelector('.highway').__hw.keys; const S = K.state; return { scene: !!K.player.scene, on: K.player.on, ghosting: S.ghosting, arr: !!S.arr, loading: S.loading, all: S.all && S.all.length, finished: S.finished, live: K.active, watch: JSON.parse(localStorage.getItem('stagehand.highway') || '{}').watch, wait: document.querySelector('.pk-wait').hidden, waits: [...document.querySelectorAll('.pk-wait')].map((x) => [x.className, x.hidden]) }; });
  ok(up.scene, 'the ghost is at the piano', { up, errs });
  if (!up.scene) return void (process.exitCode = 1);
  await page.evaluate(async () => { const st = await import('./js/stage.js'); const K = document.querySelector('.highway').__hw.keys; const n = K.state.all; if (!st.engine.playing) st.toggle(); st.engine.seek(Math.max(0, n[Math.floor(n.length / 3)].t - 0.5)); });
  // every picture for six seconds: which keys should be down (the part itself) and which are
  const run = await page.evaluate(async () => {
    const K = document.querySelector('.highway').__hw.keys;
    const P = K.player;
    const all = K.state.all;
    const out = { frames: 0, wrong: 0, late: 0, tips: 0, held: 0, hops: [], gaps: [], left: 0, right: 0, chords: new Set(), bars: new Set(), fall: 0 };
    await new Promise((r) => setTimeout(r, 900));
    const f0 = P.frames;
    const m0 = P.ms;
    let was = performance.now();
    const end = was + 6000;
    while (performance.now() < end) {
      await new Promise((r) => requestAnimationFrame(r));
      const now = performance.now();
      out.gaps.push(now - was);
      was = now;
      const s = P.scene;
      const t = s.state.time;
      const down = new Set(s.state.notes.map((n) => n.midi));
      out.frames++;
      for (const n of all) if (n.t <= t && t < n.t + Math.min(n.d, 0.1) - 0.02 && n.d > 0.12 && !down.has(n.midi)) out.late++;
      for (const m of down) if (!all.some((n) => n.midi === m && n.t <= t + 1e-6 && n.t + n.d > t - 1e-6)) out.wrong++;
      for (const side of ['left', 'right']) {
        const on = s.state.notes.filter((n) => n.hand === side && t - n.start > 0.05);
        if (on.length) out[side]++;
        for (const n of on.slice(0, 5)) {
          const x = window.GhostPiano.key(n.midi).x + 60;
          out.held++;
          if (s[side].tips.some((q) => q.p > 0.5 && Math.abs(q.x - x) < 8)) out.tips++;
        }
      }
      if (s.state.chord) out.chords.add(s.state.chord.join(''));
      out.bars.add(s.state.bar);
    }
    out.gaps.sort((a, b) => a - b);
    return { ...out, hops: 0, gaps: 0, p50: out.gaps[out.gaps.length >> 1], p95: out.gaps[Math.floor(out.gaps.length * 0.95)], draw: (P.ms - m0) / (P.frames - f0), pictures: P.frames - f0, every: P.every, chords: [...out.chords], bars: [...out.bars], sum: { ...P.scene.state, notes: 0, hands: 0, layers: 0 } };
  });
  console.log(`     ${run.pictures} pictures in 6 s, ${run.draw.toFixed(1)} ms each; page every ${run.p50.toFixed(0)} ms (slowest 1 in 20: ${run.p95.toFixed(0)} ms)${run.every === 2 ? ', eased to 30 a second' : ''}`);
  console.log('    ', JSON.stringify(run.sum));
  ok(run.wrong === 0 && run.late === 0, 'only the part’s own keys go down, and none is late', run);
  ok(run.left > 0 && run.right > 0, 'both hands play', run);
  ok(run.tips / run.held > 0.9, `a finger is on the key: ${Math.round((100 * run.tips) / run.held)}%`, run);
  ok(run.chords.length > 0 && run.bars.length > 1, 'chord and bar move with the song', run);
  if (process.env.PIC) await page.screenshot({ path: path.join(outDir, 'watch-1.png') });
  // paused: the picture stays, and costs nothing
  await page.evaluate(async () => (await import('./js/stage.js')).toggle());
  await wait(400);
  const f1 = await page.evaluate(() => document.querySelector('.highway').__hw.keys.player.frames);
  await wait(700);
  const p = await page.evaluate(() => { const P = document.querySelector('.highway').__hw.keys.player; return { f: P.frames, status: P.scene.state.status, label: P.scene.state.playLabel }; });
  ok(p.f - f1 <= 1 && p.status === 'Paused' && p.label === 'Play', 'paused: it holds still, and says so', { f1, p });
  // jump while paused: the hands go there
  const at = await page.evaluate(async () => {
    const st = await import('./js/stage.js');
    const K = document.querySelector('.highway').__hw.keys;
    const n = K.state.all.find((x) => x.hand !== 'L' && x.t > 20 && x.d > 0.2) || K.state.all[K.state.all.length - 1];
    st.engine.seek(n.t + 0.05);
    await new Promise((r) => setTimeout(r, 500));
    const s = K.player.scene;
    return { want: n.midi, got: s.state.notes.map((x) => x.midi), time: s.state.time, t: n.t };
  });
  ok(at.got.includes(at.want), 'a jump while paused: the hands are there', at);
  // Play on the piano itself
  const box = await page.locator('.pk-watch canvas').boundingBox();
  await page.mouse.click(box.x + (box.width * (1366 - 60)) / 1416, box.y + (box.height * (990 - 94)) / 936);
  await wait(500);
  ok(await page.evaluate(async () => (await import('./js/stage.js')).engine.playing), 'Play on the piano starts the song');
  if (process.env.PIC) await page.screenshot({ path: path.join(outDir, 'watch-2.png') });
  // a full octave: a finger at each end
  const oct = await page.evaluate(() => { const s = document.querySelector('.highway').__hw.keys.player.scene; const was = { ...s.state }; s.update({ hands: { left: [36, 48], right: [64, 76] } }); s.draw(1, true); const on = ['left', 'right'].map((h) => s[h].tips.filter((q) => q.p > 0.5).map((q) => q.n)); s.update(was); return on; });
  ok(oct.every((x) => x.length === 2), 'octaves: a finger at each end', oct);
  // the words, then the singing lane: above the piano, never over it
  const room = (what) => page.evaluate(async (what) => {
    const H = document.querySelector('.highway').__hw;
    const st = await import('./js/stage.js');
    if (st.engine.playing) st.toggle();
    if (what === '.hw-sing') { const { mic } = await import('./js/mic.js'); mic.start = async () => true; document.querySelector('.hw-voice').click(); await new Promise((r) => setTimeout(r, 900)); }
    else { const { lyricLines } = await import('./js/lyric-lines.js'); H.lyricLines = lyricLines('The quick brown fox jumps over the lazy dog tonight+'.split(' ').map((w, i) => ({ t: 14 + i * 0.4, d: 0.35, w }))); st.engine.seek(15); await new Promise((r) => setTimeout(r, 500)); }
    const el = document.querySelector(what);
    const a = el.getBoundingClientRect();
    const b = document.querySelector('.pk-watch canvas').getBoundingClientRect();
    return { shown: !el.hidden && a.height > 10, bottom: Math.round(a.bottom), piano: Math.round(b.top), wide: Math.round(b.width) };
  }, what);
  for (const [what, name] of [['.hw-lyrics', 'the words'], ['.hw-sing', 'the singing lane']]) {
    const r = await room(what);
    ok(r.shown && r.bottom <= r.piano + 4 && r.wide > 700, `${name} above the piano`, r);
    if (process.env.PIC) await page.screenshot({ path: path.join(outDir, `watch${what.replace('.hw', '')}.png`) });
  }
  // Escape: back to the notes, still on the song; then nothing left
  await page.keyboard.press('Escape');
  await wait(300);
  const back = await page.evaluate(() => { const K = document.querySelector('.highway').__hw.keys; return { up: K.ghosting, scene: !!K.player.scene, hidden: document.querySelector('.pk-watch').hidden, open: document.querySelector('.highway').__hw.open, cv: document.querySelectorAll('.pk-watch canvas').length }; });
  ok(!back.up && !back.scene && back.hidden && back.open && !back.cv, 'Escape: back to the notes, the scene put away', back);
  // watch turned off while it's up
  await page.evaluate(() => document.querySelector('.highway').__hw.keys.watchGhost(true));
  await wait(500);
  await page.click('.hw-chip.hw-watch');
  await wait(300);
  const off = await page.evaluate(() => { const K = document.querySelector('.highway').__hw.keys; return { up: K.ghosting, wish: K.state.ghosting }; });
  ok(!off.up && !off.wish, 'Watch off: the ghost goes too', off);
  ok(!errs.length, 'no page errors', errs);
  if (bad) process.exitCode = 1;
};
