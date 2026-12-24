/** 4.65: the Ocarina page in the real page, with a pretend microphone the test plays.
 *   SH_AUDIT=test/e2e/ocarina-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>
 * - first time: blow, then all ten holes: the ocarina's kind is found
 * - Zelda's Lullaby note by note, with one wrong note
 * - Play it in time, to the finish card
 * OC_PART=1 does the first three, OC_PART=2 the rest (about a minute each, side by side); without it, all.
 * - Just play: the Song of Storms is recognised and played back */
const path = require('path');
module.exports = async ({ page, outDir, check }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  // With no graphics card the 3D hands take nearly all of each frame here, so the checks run in a small window with
  // the hands set aside, and drawing is held still while a picture is taken. A missed picture isn't a failure.
  const hands = (on) => page.evaluate((v) => (document.querySelector('.oc-host').style.display = v ? '' : 'none'), on);
  const shot = async (n) => {
    if (!process.env.OC_PICS) return;
    await page.setViewportSize({ width: 1440, height: 860 });
    await hands(true);
    await page.waitForTimeout(2500);
    await page.evaluate(() => { const real = window.requestAnimationFrame; const held = []; window.__thaw = () => { window.requestAnimationFrame = real; held.forEach((f) => real(f)); }; window.requestAnimationFrame = (f) => (held.push(f), 0); });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(outDir, `oc-${n}.png`), timeout: 30000 }).catch((e) => console.log('no picture', n, e.message.split('\n')[0]));
    await page.evaluate(() => window.__thaw());
    await hands(false);
    await page.setViewportSize({ width: 1000, height: 620 });
  };
  const wait = (ms) => page.waitForTimeout(ms);
  for (let i = 0; i < 3 && (await page.locator('.modal').count()); i++) await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1000, height: 620 });
  // a pretend microphone: an oscillator the test plays
  await page.evaluate(() => {
    let ctx, osc, amp, dest;
    const make = () => {
      if (ctx) return;
      ctx = new AudioContext();
      osc = ctx.createOscillator();
      amp = ctx.createGain();
      amp.gain.value = 0;
      dest = ctx.createMediaStreamDestination();
      osc.connect(amp).connect(dest);
      osc.start();
    };
    const hz = (m) => 440 * 2 ** ((m - 69) / 12);
    navigator.mediaDevices.getUserMedia = async () => (make(), await ctx.resume(), dest.stream.clone());
    navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'audioinput', deviceId: 'fake', label: 'Pretend microphone' }];
    window.__blow = (m) => {
      if (m === null) return amp.gain.setTargetAtTime(0, ctx.currentTime, 0.005);
      osc.frequency.setValueAtTime(hz(m), ctx.currentTime);
      amp.gain.setTargetAtTime(0.25, ctx.currentTime, 0.008);
    };
    // notes set ahead on the audio clock: [[midi, seconds from now, seconds long]]
    window.__tune = (list) => {
      const t = ctx.currentTime;
      for (const [m, at, len] of list) {
        osc.frequency.setValueAtTime(hz(m), t + at);
        amp.gain.setTargetAtTime(0.25, t + at, 0.008);
        amp.gain.setTargetAtTime(0, t + at + len, 0.008);
      }
    };
  });
  const peek = () => page.evaluate(async () => (await import('./js/ocarinapage.js')).ocarinaPeek());
  const blow = async (m, ms, gap = 160) => {
    await page.evaluate((n) => window.__blow(n), m);
    await wait(ms);
    await page.evaluate(() => window.__blow(null));
    await wait(gap);
  };

  // it's in the instrument button's list, not on the left
  check((await page.locator('#sidebar .nav-section[data-page="ocarina"]').count()) === 0, 'the Ocarina isn’t on the left');
  await page.locator('.nav-section[data-page="songs"]').click();
  await page.locator('#library .pick-inst').click();
  await page.locator('.menu button', { hasText: 'Ocarina' }).click();
  await wait(1500);
  await hands(false);
  check((await page.locator('#page-ocarina .oc-card.cal').count()) === 1, 'the first time, it asks for a note');
  await blow(76, 800, 500);
  await blow(72, 2000);
  let p = await peek();
  check(p.key === 'alto-c', `all ten holes covered: it’s an Alto C (${p.key})`);
  await page.locator('.oc-card button:has-text("Let’s play")').click();

  const part = process.env.OC_PART;
  let hint, spot;
  if (part !== '2') {
  // ---- note by note, with one wrong note
  await page.locator('.oc-pill[data-step="learn"]').click();
  await wait(400);
  const lullaby = [83, 86, 81, 83, 86, 81];
  await blow(lullaby[0], 350);
  await page.evaluate(() => window.__blow(77));
  await wait(500);
  hint = await page.locator('.oc-hint').textContent();
  check(/Lift|Put down/.test(hint), `a wrong note says which fingers to move (${hint})`);
  p = await peek();
  check(p.hands.fingers === 77 && p.hands.want === 86 && p.hands.mode === 'live', 'the hands show what’s being played, ringed for the right note');
  await shot('3-wrong-note');
  await page.evaluate(() => window.__blow(null));
  await wait(200);
  for (const n of lullaby.slice(1)) await blow(n, 350);
  await wait(400);
  const done = await page.locator('.oc-card.done').textContent().catch(() => '');
  check(/83%/.test(done), `the Lullaby is got through, one note not first time (${done.slice(0, 60)})`);

  // ---- Play it, in time
  // from the pretend microphone to the page: how long until a note that starts is handed to it
  const delay = await page.evaluate(async () => {
    const { ocarinaEar } = await import('./js/ocarina-mic.js');
    const real = ocarinaEar.onReading;
    const seen = [];
    for (let i = 0; i < 7; i++) {
      const t0 = performance.now();
      await new Promise((ok) => {
        ocarinaEar.onReading = (r) => { real(r); if (r.quick === 81) { seen.push(performance.now() - t0); ocarinaEar.onReading = real; ok(); } };
        window.__blow(81);
        setTimeout(ok, 1500);
      });
      ocarinaEar.onReading = real;
      window.__blow(null);
      await new Promise((ok) => setTimeout(ok, 250));
    }
    seen.sort((a, b) => a - b);
    return seen.length ? [Math.round(seen[0]), Math.round(seen[seen.length >> 1]), Math.round(seen[seen.length - 1])] : [];
  });
  check(delay.length && delay[1] < 120, `a note reaches the page quickly (ms: fastest, middle, slowest ${delay.join(', ')})`);
  await page.locator('.oc-pill[data-step="play"]').click();
  await page.evaluate(async () => {
    const { ocarinaPeek } = await import('./js/ocarinapage.js');
    const { songById, wholeSong } = await import('./js/ocarina-songs.js');
    const song = songById('lullaby');
    const spb = 60 / song.bpm;
    const at = ocarinaPeek().at;
    window.__tune(wholeSong(song).map((x) => [x.n, x.t * spb - at + 0.02, x.d * spb - 0.09]));
  });
  await wait(5000);
  console.log(JSON.stringify((await peek()).bar.notes.map((n) => n[1])));
  await page.locator('.oc-card.done').waitFor({ timeout: 20000 });
  await wait(1400);
  const card = await page.locator('.oc-card.done').textContent();
  const acc = Number((/(\d+)%/.exec(card) || [])[1]);
  check(acc >= 90, `Play it ends on a finish card with a score (${acc}%)`);
  await page.keyboard.press('Escape');

  }
  if (part === '1') return check(!errs.length, `no page errors (${errs.join(' | ')})`);

  // ---- Just play: the Song of Storms
  await page.locator('.oc-free').click();
  await wait(500);
  for (const n of [74, 77, 86, 74, 77, 86]) await blow(n, 260, 130);
  await wait(400);
  p = await peek();
  check(p.card === null && p.bar.free && p.bar.notes.length === 6, 'every note played lands on the bar');
  check((await page.locator('.oc-title').textContent()) === 'Song of Storms' && p.air === 'rain', 'the Song of Storms is recognised, and it rains');
  for (let i = 0; i < 40 && (p = await peek()).run !== 'demo'; i++) await wait(100);
  check(p.run === 'demo', 'the ocarina plays it back');
  await wait(400);

  // ---- pictures: just play, and a song in time
  await wait(4500);
  await page.locator('.oc-free').click();
  for (const n of [74, 81, 83]) await blow(n, 260, 130);
  await page.evaluate(() => window.__blow(86));
  await shot('8-just-play');
  await page.evaluate(() => window.__blow(null));
  await page.locator('.oc-row[data-id="lullaby"]').click();
  await page.locator('.oc-pill[data-step="slow"]').click();
  await page.evaluate(async () => {
    const { ocarinaPeek } = await import('./js/ocarinapage.js');
    const { songById, wholeSong } = await import('./js/ocarina-songs.js');
    const song = songById('lullaby');
    const spb = 60 / (song.bpm * 0.6);
    const at = ocarinaPeek().at;
    window.__tune(wholeSong(song).map((x) => [x.n, x.t * spb - at + 0.02, x.d * spb - 0.09]));
  });
  await wait(6500);
  await shot('6-playing');
  await page.evaluate(() => window.__blow(null));
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 860 });
  const share = await page.evaluate(() => document.querySelector('.oc-scene').clientHeight / document.getElementById('page-ocarina').clientHeight);
  check(share >= 0.5, `the stage takes most of the page (${Math.round(share * 100)}%)`);
  await page.setViewportSize({ width: 1000, height: 620 });

  // ---- a note on the bar can be clicked
  await page.locator('.oc-row[data-id="lullaby"]').click();
  await wait(1500);
  spot = (await peek()).bar.spots[1];
  const box = await page.locator('.oc-barcanvas').boundingBox();
  await page.mouse.click(box.x + spot[0], box.y + spot[1]);
  p = await peek();
  check(p.peeking === spot[2] && p.hands.fingers === spot[2], `a click on a bar note shows its fingers (${spot} ${p.peeking} ${p.hands.fingers} ${p.bar.spots.length})`);


  // ---- Listen, the smallest window, a light theme
  await page.locator('.oc-row[data-id="saria"]').click();
  await page.locator('.oc-listen').click();
  await wait(1200);
  await page.setViewportSize({ width: 1100, height: 650 });
  await wait(600);
  const spill = await page.evaluate(() => {
    const r = document.getElementById('page-ocarina').getBoundingClientRect();
    return [...document.querySelectorAll('.oc-bar, .oc-steps, .oc-pill, .oc-side, .oc-chips')].filter((e) => { const b = e.getBoundingClientRect(); return b.bottom > r.bottom + 1 || b.right > r.right + 1; }).map((e) => e.className);
  });
  check(!spill.length, `everything fits at 1100×650 (${spill.join(', ')})`);
  await page.setViewportSize({ width: 1440, height: 860 });
  await page.evaluate(() => (document.documentElement.dataset.skin = 'daylight'));
  await wait(600);
  await page.locator('.oc-add').click();
  await wait(700);
  await page.locator('.oc-pickhead .oc-x').click();
  await page.locator('.nav-section:has-text("Songs")').click();
  await wait(500);
  check(!errs.length, `no page errors (${errs.join(' | ')})`);
};
