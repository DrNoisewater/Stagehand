/** 4.65: a USB drum kit on the highway, in the full page (~45 s; PIC=1 for pictures), with a pretend kit:
 *   SH_NO_PICS=1 SH_AUDIT=test/e2e/drumkit-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>
 * nothing needs the mouse: its question is answered on the snare, two kicks start the song, hits score, the hi-hat foot
 * never counts against you, a new pad is named from the stool. */
const path = require('path');
module.exports = async ({ page, outDir, check }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const shot = (n) => (process.env.PIC ? page.screenshot({ path: path.join(outDir, `kit-${n}.png`) }) : null);
  const H = (f, a) => page.evaluate(`(${f})(document.querySelector('.highway').__hw, ${JSON.stringify(a ?? null)})`);
  for (let i = 0; i < 3 && (await page.locator('.modal').count()); i++) await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.evaluate(async () => {
    const pad = Object.assign(new EventTarget(), { id: 'k1', name: 'Alesis Nitro', manufacturer: 'Alesis', state: 'connected', type: 'input' });
    const access = Object.assign(new EventTarget(), { inputs: new Map([['k1', pad]]), outputs: new Map(), onstatechange: null });
    navigator.requestMIDIAccess = async () => access;
    window.__hit = (note, vel = 100) => {
      const e = new Event('midimessage');
      Object.defineProperty(e, 'data', { value: new Uint8Array([0x99, note, vel]) });
      pad.dispatchEvent(e);
    };
    const { state } = await import('./js/store.js');
    const list = [...state.songs.values()];
    const s = list.find((x) => (x.arrangements || []).some((a) => a.type === 'bass')) || list[0];
    await (await import('./js/actions.js')).playAlong(s.id).catch(() => {});
  });
  await page.waitForFunction(() => { const r = document.querySelector('.highway'); return r && !r.hidden && r.__hw.tab; }, null, { timeout: 30000 });
  await page.waitForTimeout(800);
  for (let i = 0; i < 3 && (await page.locator('.hw-syncbox:not([hidden]) .btn.ghost').count()); i++) await page.locator('.hw-syncbox:not([hidden]) .btn.ghost').first().click().catch(() => {});
  await H((H) => H.choose({ i: 'drums', v: false }));
  await page.waitForFunction(() => { const D = document.querySelector('.highway').__hw.drums.state; return D.part && !D.loading; }, null, { timeout: 30000 });
  const stop = () => H(async () => { const { engine } = await import('./js/stage.js'); if (engine.playing) await engine.pause(); });
  const now = () => H(async (H) => {
    const { engine } = await import('./js/stage.js');
    const { kitInput } = await import('./js/kitinput.js');
    const { drumSound } = await import('./js/drumsound.js');
    const c = document.querySelector('.dp-card');
    const D = H.drums.state;
    return { playing: engine.playing, kit: kitInput.name, own: drumSound.ownOf(kitInput.name) ?? null, prompt: D.prompt, card: c && !c.hidden ? c.textContent : '', judged: D.judge ? D.judge.judged : 0, extra: D.judge ? D.judge.extra ?? 0 : 0, streak: D.judge ? D.judge.streak : 0 };
  });
  await page.waitForTimeout(1200);
  await stop();
  await page.waitForTimeout(1500);
  let s = await now();
  check(s.kit === 'Alesis Nitro' && !s.playing && /kick twice/i.test(s.prompt), `the kit is found, and says how to start (${JSON.stringify(s)})`);
  check(/own sound/.test(s.card), 'it asks once whether you hear your kit’s own sound');
  await shot('1-question');
  await page.evaluate(() => window.__hit(38));
  await page.waitForTimeout(400);
  s = await now();
  check(s.own === true && !s.card && !s.playing, 'the snare answers it, and starts nothing');

  // two kicks: four clicks, then the song
  await H(async (H) => { const { engine } = await import('./js/stage.js'); H.drums.setPref('level', 'medium'); engine.seek(Math.max(0, H.drums.state.part.notes.find((n) => n.t > 4).t - 1.5)); });
  await page.evaluate(() => window.__hit(36));
  await page.waitForTimeout(320);
  await page.evaluate(() => window.__hit(36));
  const started = await page.waitForFunction(async () => (await import('./js/stage.js')).engine.playing, null, { timeout: 9000 }).then(() => true, () => false);
  check(started, 'two kicks count in and start the song');
  const play = await H(async (H) => {
    const { engine } = await import('./js/stage.js');
    const D = H.drums.state;
    const note = { kick: 36, snare: 38, hat: 42, tom1: 48, tom2: 45, floor: 43, ride: 51, crash: 49 };
    const until = performance.now() + 6000;
    const done = new Set();
    let foot = 0;
    while (performance.now() < until) {
      const t = D.vis + ((performance.now() - D.at) / 1000) * D.speed;
      for (const n of D.part.notes) if (n.t <= t + 0.004 && n.t > t - 0.1 && !done.has(n.k)) done.add(n.k), window.__hit(note[n.p]);
      if (performance.now() > foot) (foot = performance.now() + 333), window.__hit(44, 60); // the foot keeps time
      await new Promise((r) => setTimeout(r, 4));
    }
    const J = D.judge;
    return { pressed: done.size, hits: J.hits, judged: J.judged, acc: J.accuracy, streak: J.streak, extra: J.extra, playing: engine.playing };
  });
  check(play.playing && play.hits >= 5 && play.acc > 0.6, `your kit scores, and the hi-hat foot costs nothing (${JSON.stringify(play)})`);
  await shot('2-playing');
  await page.evaluate(() => window.__hit(27));
  await page.waitForTimeout(300);
  check(!(await now()).card, 'nothing pops up over a playing song');
  await stop();
  await page.waitForTimeout(1300);
  await page.evaluate(() => window.__hit(27));
  await page.waitForTimeout(1300);
  s = await now();
  check(/pad/i.test(s.card), `a pad it doesn’t know asks what it is, once you stop (${s.card.slice(0, 90)})`);
  await shot('3-newpad');
  check(!errs.length, `no page errors (${errs.slice(0, 3).join(' | ')})`);
};
