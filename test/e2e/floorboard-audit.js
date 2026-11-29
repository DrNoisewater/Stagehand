/** 4.36: the Floorboard on Jam and Tones. Footswitches and the keys 1-0 / Shift + number pick slots and the
 * lights and screen follow; the bank arrows only browse (nothing changes until a switch is pressed); an
 * empty slot says so; a knob edits the playing tone's amp (on Jam and on Tones); the panel folds and
 * remembers it. Pictures: fb-*.png.
 *   SH_AUDIT=test/e2e/floorboard-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out> */
const path = require('path');
module.exports = async ({ page, outDir, check }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  for (let i = 0; i < 4 && (await page.locator('.modal').count()); i++) await page.keyboard.press('Escape'), await page.waitForTimeout(250);
  await page.setViewportSize({ width: 1500, height: 1000 });
  // the achievement cards and toasts would sit over the pictures
  await page.addStyleTag({ content: '.lvup, .toasts, .toast { display: none !important; }' });
  const shot = (name, sel) => page.locator(sel).first().screenshot({ path: path.join(outDir, `fb-${name}.png`) });
  const sleep = (ms) => page.waitForTimeout(ms);
  const goto = async (p) => {
    await page.evaluate(async (p) => (await import('./js/store.js')).setPage(p), p);
    await sleep(700);
  };
  // what the board shows right now
  const look = (sel) =>
    page.evaluate((sel) => {
      const root = document.querySelector(sel);
      const lit = [...root.querySelectorAll('.fb-led')].map((c, i) => (c.getAttribute('opacity') === '1' ? i + 1 : 0)).filter(Boolean);
      const st = root.querySelector('.fb').state();
      const r = window.__rig;
      const knobs = [...root.querySelectorAll('.fb-knob')].map((k) => k.getAttribute('aria-valuenow'));
      return { lit, bank: st.bank, slot: st.slot, msg: st.msg, said: root.querySelector('.fb-sr').textContent, mode: r.mode, toneId: r.toneId, knobs, banknum: root.querySelector('.fb-banknum').textContent };
    }, sel);
  const slotOfPlaying = () => page.evaluate(async () => (await import('./js/slotgrid.js')).playingSlot(window.__rig));
  const settle = async () => {
    await sleep(500);
    await page.evaluate(async () => Promise.race([window.__rig._busy, new Promise((ok) => setTimeout(ok, 1500))]));
    await sleep(150);
  };

  await goto('play');
  check(await page.evaluate(() => !!(window.__rig && window.__rig.on)), 'the rig is running (pretend guitar)');
  // a tone on a Shift slot, so there is something past the first bank
  await page.evaluate(async () => {
    const lib = await import('./js/tonelib.js');
    const src = lib.bySlot(3);
    await lib.saveTone({ name: 'Shifty', kind: src.kind, gear: src.gear.map((g) => ({ ...g, knobs: { ...(g.knobs || {}) } })), slot: 12 });
  });
  await sleep(300);
  // two tones with their own Loop switcher on one of them, to see LOOP A / B on the screen
  const J = '#page-play .fbp';
  check((await page.locator(`${J} .fb`).count()) === 1 && (await page.locator(`${J} .fbp-head`).getAttribute('aria-expanded')) === 'true', 'Jam has a Floorboard panel, open');
  const w = await page.locator(`${J} .fb`).evaluate((e) => Math.round(e.getBoundingClientRect().width));
  check(w <= 900 && w > 300, `it fits (${w}px wide)`);

  // ---- footswitches
  await page.locator(`${J} .fb-sw[data-sw="3"]`).click();
  await settle();
  let s = await look(J);
  check(s.lit.join() === '3' && s.slot === 3 && (await slotOfPlaying()) === 3, `footswitch 3 plays slot 3 and its light is the one lit (${JSON.stringify(s.lit)})`);
  const name3 = await page.evaluate(async () => (await import('./js/tonelib.js')).bySlot(3).name);
  check(s.said.includes(name3) && s.said.startsWith('P03'), `the screen reads P03 and the tone’s name: “${s.said}”`);
  await shot('jam-slot3', J);

  // ---- the keys
  await page.keyboard.press('5');
  await settle();
  s = await look(J);
  check(s.lit.join() === '5' && s.slot === 5, `key 5 moves the light to switch 5 (lit ${s.lit})`);
  await page.keyboard.press('Shift+2'); // slot 12 (Shift+2): the third bank
  await settle();
  s = await look(J);
  check(s.slot === 12 && s.bank === 2 && s.lit.join() === '2' && s.banknum === '3', `Shift+2 plays slot 12: the board goes to bank 3, light 2 (slot ${s.slot}, bank ${s.bank + 1}, lit ${s.lit})`);
  check(s.said.includes('Shifty') && s.said.startsWith('P12'), `the screen reads P12 Shifty: “${s.said}”`);
  await shot('jam-shift', J);
  await page.keyboard.press('7');
  await settle();
  s = await look(J);
  check(s.slot === 7 && s.bank === 1 && s.lit.join() === '2', `key 7 takes the board back to bank 2, light 2 (slot ${s.slot}, bank ${s.bank + 1})`);

  // ---- banks: browse only
  const before = s.toneId;
  await page.locator(`${J} .fb-bank[data-bank="up"]`).click();
  await sleep(200);
  s = await look(J);
  check(s.bank === 2 && s.msg === 'bank' && s.banknum === '3' && s.toneId === before && s.slot === 7, `▲ shows bank 3 on the screen and changes nothing that plays (still slot ${s.slot})`);
  check(s.lit.length === 0, 'no light is lit in a bank where nothing is playing');
  await shot('jam-bank-up', J);
  await page.locator(`${J} .fb-bank[data-bank="down"]`).click();
  await page.locator(`${J} .fb-bank[data-bank="down"]`).click();
  await sleep(200);
  s = await look(J);
  check(s.bank === 0 && s.banknum === '1' && s.toneId === before, `▼ twice shows bank 1 (still the same tone)`);
  await shot('jam-bank-1', J);
  await page.locator(`${J} .fb-bank[data-bank="down"]`).click(); // wraps to bank 4
  await sleep(200);
  s = await look(J);
  check(s.bank === 3 && s.banknum === '4', '▼ again wraps round to bank 4');
  // an empty slot: bank 4's switch 3 (slot 18)
  await page.locator(`${J} .fb-sw[data-sw="3"]`).click();
  await sleep(250);
  s = await look(J);
  check(s.msg === 'empty' && /empty/.test(s.said) && s.toneId === before && s.lit.length === 0, `an empty slot says “empty” and plays nothing (“${s.said}”)`);
  await shot('jam-empty', J);
  // the screen goes back to the tone on its own
  await sleep(3000);
  s = await look(J);
  check(s.msg === null, 'the message goes away by itself');

  // ---- slot 1 follows the song: the light goes there (a pretend press without a song says so)
  await page.keyboard.press('3');
  await settle();

  // ---- a knob on Jam
  s = await look(J);
  const k0 = Number(s.knobs[0]);
  check(Number.isFinite(k0), `the first knob holds a value (${s.knobs.join(', ')})`);
  const kb = await page.locator(`${J} .fb-knob[data-knob="1"]`).boundingBox();
  await page.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2 - i * 4);
  await sleep(100);
  s = await look(J);
  const k1 = Number(s.knobs[0]);
  check(k1 > k0 && s.msg === 'knob', `dragging up turns knob 1 up: ${k0} → ${k1}, and the screen shows it (${s.msg})`);
  await shot('jam-knob-turning', J);
  await page.mouse.up();
  await settle();
  const live = await page.evaluate(() => {
    const r = window.__rig;
    const amp = (r.liveTone && r.liveTone.gear.find((g) => g.slot === 'amp')) || null;
    return { mode: r.mode, amp: amp && amp.knobs };
  });
  const firstKey = await page.evaluate(async () => {
    const { knobsOf } = await import('./js/tonelib.js');
    const amp = window.__rig.liveTone.gear.find((g) => g.slot === 'amp');
    return knobsOf(amp)[0].key;
  });
  check(live.mode === 'live' && Math.abs(Number(live.amp[firstKey]) - k1) < 1e-6, `the tone being played holds the new value (${firstKey} = ${live.amp && live.amp[firstKey]}); it is a change not saved yet`);
  check((await page.locator('#page-play .rig-card .unsaved').count()) > 0, 'Jam’s rig card now says “Changed, not saved” with Save and Undo');
  // undo brings the tone back and the knob with it
  await page.locator('#page-play .rig-card button:has-text("Undo changes")').click();
  await settle();
  s = await look(J);
  check(Number(s.knobs[0]) === k0, `Undo changes puts the knob back (${s.knobs[0]})`);

  // ---- Tones page
  await goto('tones');
  const T = '#page-tones .fbp';
  check((await page.locator(`${T} .fb`).count()) === 1, 'Tones has a Floorboard panel too');
  await page.keyboard.press('2');
  await settle();
  s = await look(T);
  check(s.slot === 2 && s.lit.join() === '2', `on Tones key 2 lights switch 2 (slot ${s.slot}, lit ${s.lit})`);
  await page.keyboard.press('6');
  await settle();
  s = await look(T);
  check(s.slot === 6 && s.bank === 1 && s.lit.join() === '1', `on Tones key 6 lights switch 1 of bank 2 (slot ${s.slot}, lit ${s.lit})`);
  const t0 = Number((await look(T)).knobs[1]);
  const kb2 = await page.locator(`${T} .fb-knob[data-knob="2"]`).boundingBox();
  await page.mouse.move(kb2.x + kb2.width / 2, kb2.y + kb2.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(kb2.x + kb2.width / 2, kb2.y + kb2.height / 2 - i * 4);
  await sleep(100);
  const mid = await look(T);
  await page.mouse.up();
  await settle();
  s = await look(T);
  const t1 = Number(s.knobs[1]);
  check(t1 > t0 && mid.msg === 'knob', `on Tones, turning knob 2 changes the tone: ${t0} → ${t1} (${mid.msg})`);
  const inEditor = await page.evaluate(() => !!document.querySelector('#page-tones .te-dirty') && !document.querySelector('#page-tones .te-dirty').hidden);
  check(inEditor, 'the Tones editor says “Changed, not saved”');
  await shot('tones-knob', '#page-tones .fbp');
  await page.screenshot({ path: path.join(outDir, 'fb-tones-page.png') });

  // ---- fold, and remember
  await page.locator(`${T} .fbp-head`).click();
  await sleep(200);
  check((await page.locator(`${T} .fbp-body`).isHidden()) && (await page.locator(`${T} .fbp-head`).getAttribute('aria-expanded')) === 'false', 'the panel folds');
  check((await page.evaluate(() => localStorage.getItem('stagehand.floorboard'))) === '0', 'and remembers it');
  await goto('play');
  check(await page.locator(`${J} .fbp-body`).isHidden(), 'Jam’s panel is folded as well');
  await page.locator(`${J} .fbp-head`).click();
  await sleep(300);
  check(await page.locator(`${J} .fb`).isVisible(), 'and opens again');
  // a narrow window: it scales down
  await page.setViewportSize({ width: 760, height: 900 });
  await sleep(500);
  const w2 = await page.locator(`${J} .fb`).evaluate((e) => Math.round(e.getBoundingClientRect().width));
  check(w2 < 760 && w2 > 250, `in a narrow window it scales down (${w2}px)`);
  await shot('jam-narrow', J);
  check(errs.length === 0, `no page errors ${errs.slice(0, 3).join(' | ')}`);
};
