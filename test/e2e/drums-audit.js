/** 4.65: Drums on the highway, in the full page (~1 min; PIC=1 for pictures; SH_ONLY_FOLDER=<folder> for songs of your own):
 *   SH_NO_PICS=1 SH_AUDIT=test/e2e/drums-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>
 * the part is read once and saved, the song waits for it, the notes light by themselves until you join in, then the
 * song's drums step aside and you're scored; levels; the hard part repeats; back to the guitar puts everything back. */
const path = require('path');
module.exports = async ({ page, outDir, check }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const shot = (n) => (process.env.PIC ? page.screenshot({ path: path.join(outDir, `drums-${n}.png`) }) : null);
  const H = (f, a) => page.evaluate(`(${f})(document.querySelector('.highway').__hw, ${JSON.stringify(a ?? null)})`);
  for (let i = 0; i < 3 && (await page.locator('.modal').count()); i++) await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1600, height: 900 });
  const id = await page.evaluate(async (want) => {
    const { state } = await import('./js/store.js');
    const list = [...state.songs.values()];
    const s = list.find((x) => x.title.includes(want)) || list.find((x) => (x.arrangements || []).some((a) => a.type === 'bass')) || list[0];
    await (await import('./js/actions.js')).playAlong(s.id).catch(() => {});
    return s.id;
  }, process.env.SONG || '-');
  await page.waitForFunction(() => { const r = document.querySelector('.highway'); return r && !r.hidden && r.__hw.tab; }, null, { timeout: 30000 });
  await page.waitForTimeout(800);
  for (let i = 0; i < 3 && (await page.locator('.hw-syncbox:not([hidden]) .btn.ghost').count()); i++) await page.locator('.hw-syncbox:not([hidden]) .btn.ghost').first().click().catch(() => {});
  if (process.env.HWTHEME) await page.waitForTimeout(1500);

  await H((H) => H.choose({ i: 'drums', v: false }));
  await page.waitForTimeout(900);
  check(await page.locator('.dp-wait').isVisible(), 'a card says the drums are being read');
  await shot('1-reading');
  const ready = await page.waitForFunction(() => { const D = document.querySelector('.highway').__hw.drums.state; return D.part && !D.loading; }, null, { timeout: 30000 }).then(() => true, () => false);
  const info = await H(async (H, id) => {
    const D = H.drums.state;
    const saved = await window.stagehand.pianoparts.get(id, 'drums');
    return { easy: D.part.notes.length, all: D.part.all.length, bars: D.part.clock.bars.length, saved: !!(saved && (saved.value || saved).value ), state: await (await import('./js/drumplay.js')).drumPartState(id), inst: document.querySelector('.hw-inst').textContent };
  }, id);
  check(ready && info.easy > 4 && info.all > info.easy && info.state === 'ready', `the part is read and saved (${JSON.stringify(info)})`);
  check(/Drums/.test(info.inst), 'the instrument button says Drums');

  // nobody playing: the notes light by themselves, nothing is scored
  const from = await H(async (H) => {
    const { engine } = await import('./js/stage.js');
    const t = Math.max(0, H.drums.state.part.notes.find((n) => n.t > 4).t - 1.5);
    engine.seek(t);
    if (!engine.playing) await engine.play();
    return t;
  });
  await page.waitForTimeout(3500);
  const auto = await H((H) => { const D = H.drums.state; return { lit: D.lit, judged: D.judge.judged, mine: D.mine, vis: D.vis, playing: D.playing }; });
  check(auto.playing && auto.lit > 0 && !auto.judged && !auto.mine, `until you join in, the notes play themselves (${JSON.stringify(auto)})`);
  await shot('2-watching');

  // join in on the computer's keys, right on time
  const play = await H(async (H, from) => {
    const { PIECES } = await import('./js/kitpieces.js');
    const { engine, trackIndex } = { ...(await import('./js/stage.js')) };
    const D = H.drums.state;
    H.drums.setPref('level', 'medium');
    engine.seek(from);
    const until = performance.now() + 5000;
    const done = new Set();
    let most = 0;
    while (performance.now() < until) {
      const t = D.vis + ((performance.now() - D.at) / 1000) * D.speed;
      for (const n of D.part.notes) {
        if (n.t > t + 0.004 || n.t < t - 0.1 || done.has(n.k)) continue;
        done.add(n.k);
        const p = PIECES.find((x) => x.id === n.p);
        window.dispatchEvent(new KeyboardEvent('keydown', { code: p.code, key: p.key, bubbles: true, cancelable: true }));
      }
      if (D.mine) most = Math.max(most, 1 - (engine.tracks[trackIndex('drums')].aside ?? 1));
      await new Promise((r) => setTimeout(r, 4));
    }
    return { pressed: done.size, hits: D.judge.hits, judged: D.judge.judged, acc: D.judge.accuracy, streak: D.judge.streak, aside: most, score: document.querySelector('.dp-hud').textContent, playing: engine.playing, off: D.judge.off };
  }, from);
  check(play.playing && play.hits >= 5 && play.acc > 0.6, `played on time, it's scored (${JSON.stringify(play)})`);
  check(play.aside === 1, 'the song’s drums step aside while you play');
  await shot('3-playing');

  const lv = await H((H) => ['easy', 'medium', 'hard', 'expert'].map((l) => (H.drums.setPref('level', l), H.drums.state.part.notes.length)));
  check(lv.every((n, i) => !i || n > lv[i - 1]), `each level adds notes (${lv.join(', ')})`);
  await page.waitForTimeout(600);
  await shot('4-expert');
  await page.locator('.hw-drums-chip').click();
  await page.waitForTimeout(300);
  await shot('5-menu');
  await page.locator('.menu >> text=Practise the hard part').click();
  await page.waitForTimeout(500);
  const loop = await H(async (H) => { const { engine } = await import('./js/stage.js'); return { on: !!engine.loop, speed: engine.speed }; });
  check(loop.on && loop.speed < 0.7, `the hard part goes round, slower (${JSON.stringify(loop)})`);

  // back to the guitar
  await H((H) => H.choose({ i: 'lead' }));
  await page.waitForTimeout(900);
  const back = await H(async (H) => {
    const { engine, trackIndex } = await import('./js/stage.js');
    const { kitInput } = await import('./js/kitinput.js');
    return { drums: H.drums.active, kit: kitInput.on, aside: engine.tracks[trackIndex('drums')].aside ?? 1, grid: H.hx.grid.y };
  });
  check(!back.drums && !back.kit && back.aside === 1 && back.grid === 0, `back to the guitar puts everything back (${JSON.stringify(back)})`);
  await shot('6-guitar');
  await H((H) => H.choose({ i: 'drums' }));
  await page.waitForTimeout(700);
  check(await H((H) => !!H.drums.state.part && H.drums.active && document.querySelector('.dp-wait').hidden), 'and drums again opens straight away');
  check(!errs.length, `no page errors (${errs.slice(0, 3).join(' | ')})`);
};
