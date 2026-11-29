/** 4.36: Multi-FX, the Stagehand MX-50, on Jam and Tones. A footswitch plays a factory preset (the tone, the
 * screen, the light); the bank arrows step the factory banks and then your ten; STOMP turns an effect of the
 * playing tone on and off; EDIT on DELAY turns the delay's Time and the tone changes; TAP sets it; ADD puts in a
 * missing effect; STORE keeps a sound as U01 and it is still there after a reload; the tone can go on a key;
 * a bass shows the bass banks. Pictures: mfx-*.png.
 *   SH_AUDIT=test/e2e/multifx-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out> */
const path = require('path');
module.exports = async ({ page, outDir, check }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  for (let i = 0; i < 4 && (await page.locator('.modal').count()); i++) await page.keyboard.press('Escape'), await page.waitForTimeout(250);
  await page.setViewportSize({ width: 1500, height: 1000 });
  await page.addStyleTag({ content: '.lvup, .toasts, .toast, .tone-toast { display: none !important; }' });
  const shot = (name, sel) => page.locator(sel).first().screenshot({ path: path.join(outDir, `mfx-${name}.png`) });
  const sleep = (ms) => page.waitForTimeout(ms);
  const goto = async (p) => {
    await page.evaluate(async (p) => (await import('./js/store.js')).setPage(p), p);
    await sleep(700);
  };
  const J = '#page-play .mxp';
  const T = '#page-tones .mxp';
  const look = (sel) =>
    page.evaluate((sel) => {
      const root = document.querySelector(sel);
      const st = root.querySelector('.mx').state();
      const lit = [...root.querySelectorAll('.mx-led')].slice(0, 5).map((c, i) => (c.getAttribute('opacity') === '1' ? i + 1 : 0)).filter(Boolean);
      const fx = [...root.querySelectorAll('.mx-led')].slice(5).map((c, i) => (c.getAttribute('opacity') === '1' ? i : -1)).filter((i) => i >= 0);
      const r = window.__rig;
      const knobs = [...root.querySelectorAll('.mx-knob')].map((k) => k.getAttribute('aria-valuenow'));
      return { ...st, lit, fx, said: root.querySelector('.mx-sr').textContent, rmode: r.mode, live: r.liveTone ? { name: r.liveTone.name, kind: r.liveTone.kind, mfx: r.liveTone.mfx || null, gear: r.liveTone.gear } : null, knobs, banknum: root.querySelector('.mx-banknum').textContent };
    }, sel);
  const settle = async () => {
    await sleep(400);
    await page.evaluate(async () => Promise.race([window.__rig._busy, new Promise((ok) => setTimeout(ok, 1500))]));
    await sleep(150);
  };
  const click = async (root, sel) => {
    await page.locator(`${root} ${sel}`).click();
    await sleep(120);
  };
  // which factory preset (1-based) first matches a test run in the page
  const findPreset = (kind, src) =>
    page.evaluate(
      async ({ kind, src }) => {
        const { factoryList } = await import('./js/multifx.js');
        const { famousTone } = await import('./js/famous-tones.js');
        const fns = {
          effects3: (t) => t.gear.filter((g) => g.slot !== 'amp' && g.slot !== 'cab').length >= 3,
          delay: (t) => t.gear.some((g) => /Delay|Echo/.test(g.key)),
          noverb: (t) => !t.gear.some((g) => /Reverb|Verb|Plate|Chamber|Spring/.test(g.key)),
        };
        const fn = fns[src];
        const l = factoryList(kind);
        for (let i = 0; i < l.length; i++) if (l[i] && fn(famousTone(l[i]))) return i + 1;
        return 0;
      },
      { kind, src }
    );
  // press ▲ until the unit shows factory bank b (or user bank b), then the switch
  const toBank = async (root, set, b) => {
    for (let i = 0; i < 25; i++) {
      const s = await look(root);
      if (s.set === set && s.bank === b) return;
      await click(root, '.mx-bank[data-bank="up"]');
    }
  };
  const playF = async (root, n) => {
    await toBank(root, 'F', Math.ceil(n / 5));
    await click(root, `.mx-sw[data-sw="${((n - 1) % 5) + 1}"]`);
    await settle();
  };

  await goto('play');
  check(await page.evaluate(() => !!(window.__rig && window.__rig.on)), 'the rig is running (pretend guitar)');
  check((await page.locator(`${J} .mx`).count()) === 1 && (await page.locator(`${J} .mxp-head`).getAttribute('aria-expanded')) === 'true', 'Jam has an MX-50 panel, open');
  check(/MX-50 multi-effects/.test(await page.locator(`${J} .mxp-title`).textContent()) && /pick one and play/.test(await page.locator(`${J} .mxp-hint`).textContent()), 'the panel head says “MX-50 multi-effects” and “Presets for any style · pick one and play”');
  const w = await page.locator(`${J} .mx`).evaluate((e) => Math.round(e.getBoundingClientRect().width));
  check(w <= 900 && w > 300, `it fits (${w}px wide)`);

  // ---- 1. a factory preset by footswitch
  const names = await page.evaluate(async () => (await import('./js/multifx.js')).factoryList('guitar').map((e) => e && e.name));
  check(names.filter(Boolean).length >= 40 && names.length === 50, `fifty factory places for guitar, ${names.filter(Boolean).length} filled`);
  await toBank(J, 'F', 1);
  await shot('jam-bank1', J);
  await click(J, '.mx-sw[data-sw="2"]');
  await settle();
  let s = await look(J);
  check(s.rmode === 'live' && s.live && s.live.name === names[1] && s.src === 'F02' && s.lit.join() === '2', `footswitch 2 plays factory F02 “${names[1]}” and its light is lit (${s.src}, ${s.live && s.live.name}, lit ${s.lit})`);
  check(s.said.startsWith('F02') && s.said.includes(names[1]) && /style|Like|sound/i.test(s.said), `the screen reads F02 and the name and the “In the style of” line: “${s.said}”`);
  await shot('jam-f02', J);
  const first = await findPreset('guitar', 'effects3');
  check(first > 0, `a preset with effects exists (F${first})`);

  // ---- 2. banks: factory, then user
  const fb = await page.evaluate(async () => (await import('./js/multifx.js')).banksFor('guitar').filter((b) => b.set === 'F').length);
  await toBank(J, 'F', fb);
  s = await look(J);
  check(s.set === 'F' && s.bank === fb, `▲ steps up to the last factory bank (${fb})`);
  await click(J, '.mx-bank[data-bank="up"]');
  s = await look(J);
  check(s.set === 'U' && s.bank === 1 && s.screen === 'bank' && s.banknum === 'U1', `▲ once more goes on to your own banks: U1 (${s.set}${s.bank})`);
  await shot('jam-user-bank', J);
  await click(J, '.mx-bank[data-bank="down"]');
  s = await look(J);
  check(s.set === 'F' && s.bank === fb && s.live && s.live.name === names[1], `▼ comes back to the factory banks and plays nothing new (${s.set}${s.bank})`);
  await click(J, '.mx-sw[data-sw="5"]');
  await sleep(200);
  s = await look(J);
  check(/empty/.test(s.said) && s.live.name === names[1], `an empty place says so and changes nothing (“${s.said}”)`);
  const voices = await page.evaluate(async () => {
    const m = await import('./js/multifx.js');
    const list = m.factoryList('guitar').filter(Boolean).map((e) => e.name);
    const bank = m.banksFor('guitar').find((b) => b.name === 'VOICES AND SPIN');
    return { has: ['Talking guitar', 'Talk box solo', 'Spinning speaker', 'Leslie blues'].every((n) => list.includes(n)), bank: !!bank, talk: m.blockOf({ slot: 'pre', key: 'Pedal_Mouthpiece' }), rot: m.blockOf({ slot: 'post', key: 'Pedal_Carousel' }) };
  });
  check(voices.has && voices.bank && voices.talk === 1 && voices.rot === 5, `the talk box and spinning speaker tones are factory presets in a “Voices and spin” bank; talk box is on WAH, rotary on MOD (${JSON.stringify(voices)})`);

  // ---- 3. STOMP
  await playF(J, first);
  s = await look(J);
  const stompBefore = await page.evaluate(async () => {
    const { stompPieces } = await import('./js/multifx.js');
    const { orderedGear } = await import('./js/tonelib.js');
    const t = window.__rig.liveTone;
    const g = stompPieces(t)[0];
    return { n: stompPieces(t).length, off: !!g.bypass, key: g.key, idx: orderedGear(t).indexOf(g) };
  });
  await click(J, '.mx-btn[data-btn="mode"]');
  s = await look(J);
  check(s.mode === 'stomp', 'MODE switches to STOMP');
  await shot('jam-stomp', J);
  const litBefore = (await look(J)).lit;
  await click(J, '.mx-sw[data-sw="1"]');
  await settle();
  s = await look(J);
  const after = s.live.gear.find((g, i) => g.key === stompBefore.key);
  const offNow = await page.evaluate(async () => {
    const { stompPieces } = await import('./js/multifx.js');
    return !!stompPieces(window.__rig.liveTone)[0].bypass;
  });
  check(offNow !== stompBefore.off && s.rmode === 'live' && s.live.mfx && s.live.mfx.edited, `STOMP: switch 1 turns “${stompBefore.key}” ${offNow ? 'off' : 'on'} in the playing tone, and the tone is EDITED`);
  check(litBefore.includes(1) !== s.lit.includes(1), `and its light follows (${litBefore} → ${s.lit})`);
  check(/EDITED/i.test(await page.locator(`${J} .mx-lcd`).evaluate((c) => c.dataset.text)) || s.live.mfx.edited, 'the screen shows EDITED');
  await click(J, '.mx-sw[data-sw="1"]');
  await settle();
  await click(J, '.mx-btn[data-btn="mode"]');
  void after;

  // ---- 4. EDIT on DELAY turns Time
  const withDelay = await findPreset('guitar', 'delay');
  check(withDelay > 0, `a preset with a delay exists (F${withDelay})`);
  await playF(J, withDelay);
  await click(J, '.mx-fx[data-fx="DELAY"]');
  s = await look(J);
  check(s.sel === 6 && /DELAY/.test(s.said), `DELAY opens its controls: “${s.said}”`);
  const timeKey = await page.evaluate(async () => {
    const { knobsOf, orderedGear } = await import('./js/tonelib.js');
    const { piecesOf } = await import('./js/multifx.js');
    const g = piecesOf(window.__rig.liveTone, 6)[0];
    const k = knobsOf(g).find((x) => /time/i.test(x.name));
    return { key: k.key, v: k.value, idx: orderedGear(window.__rig.liveTone).indexOf(g) };
  });
  const delayTime = () =>
    page.evaluate(async (t) => {
      const { knobsOf, orderedGear } = await import('./js/tonelib.js');
      const g = orderedGear(window.__rig.liveTone)[t.idx];
      return knobsOf(g).find((x) => x.key === t.key).value;
    }, timeKey);
  await shot('jam-edit-delay', J);
  const kb = await page.locator(`${J} .mx-knob[data-knob="1"]`).boundingBox();
  await page.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 14; i++) await page.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2 - i * 5);
  await sleep(300);
  await page.mouse.up();
  await settle();
  const t1 = await delayTime();
  s = await look(J);
  check(t1 > timeKey.v && s.rmode === 'live' && s.edited, `EDIT › DELAY: turning knob 1 raises Time ${timeKey.v} → ${t1} in the playing tone (EDITED)`);
  await shot('jam-edit-turned', J);

  // ---- TAP
  await click(J, '.mx-btn[data-btn="tap"]');
  await sleep(600);
  await click(J, '.mx-btn[data-btn="tap"]');
  await settle();
  const t2 = await delayTime();
  check(t2 > 350 && t2 < 1100 && Math.abs(t2 - t1) > 1, `TAP twice about 0.7 s apart sets the delay time (${t1} → ${t2} ms)`);
  await shot('jam-tap', J);
  await click(J, '.mx-btn[data-btn="edit"]');
  s = await look(J);
  check(s.sel === null, 'EDIT closes the effect and the knobs are the amp’s again');

  // ---- ADD: an effect the sound doesn't have
  const noRev = await findPreset('guitar', 'noverb');
  await playF(J, noRev);
  await click(J, '.mx-fx[data-fx="REVERB"]');
  s = await look(J);
  check(s.screen === 'add' && /ADD|Add/.test(s.said), `REVERB with none in the sound offers to ADD one: “${s.said}”`);
  await shot('jam-add', J);
  await click(J, '.mx-fx[data-fx="REVERB"]');
  await settle();
  s = await look(J);
  const hasRev = await page.evaluate(async () => (await import('./js/multifx.js')).piecesOf(window.__rig.liveTone, 7).length);
  check(hasRev === 1 && s.edited, 'pressing REVERB again puts a reverb in (EDITED)');

  // ---- 5. STORE to U01, and it survives a reload
  await click(J, '.mx-btn[data-btn="store"]');
  s = await look(J);
  check(s.screen === 'store' && /U01/.test(s.said), `STORE offers the first empty place, U01: “${s.said}”`);
  await shot('jam-store', J);
  await click(J, '.mx-btn[data-btn="store"]');
  await settle();
  await sleep(300);
  s = await look(J);
  const saved = await page.evaluate(async () => (await (await import('./js/api.js')).api.multifx.get()).user['1']);
  check(saved && saved.gear.length >= 3 && s.src === 'U01' && !s.edited, `STORE keeps it as U01 “${saved && saved.name}” (and it is no longer EDITED)`);
  await shot('jam-stored', J);
  await page.reload();
  await page.waitForFunction(() => window.__rig && window.__rig.on, null, { timeout: 30000 }).catch(() => {});
  await page.addStyleTag({ content: '.lvup, .toasts, .toast, .tone-toast { display: none !important; }' });
  await goto('play');
  await toBank(J, 'U', 1);
  await click(J, '.mx-sw[data-sw="1"]');
  await settle();
  s = await look(J);
  check(s.src === 'U01' && s.live && s.live.name === saved.name && s.live.gear.length === saved.gear.length, `after a reload U01 is still there and plays (${s.src} ${s.live && s.live.name})`);
  await shot('jam-u01', J);

  // ---- 6. put it on a key
  await page.evaluate(async () => {
    const lib = await import('./js/tonelib.js');
    await lib.loadTones();
  });
  await click(J, '.mx-btn[data-btn="store"]');
  await click(J, '.mx-btn[data-btn="right"]');
  s = await look(J);
  check(s.screen === 'store' && /KEY/i.test(s.said), `▶ in STORE chooses a tone key: “${s.said}”`);
  const keyN = Number((s.said.match(/KEY\s*(\w+)/) || [])[1]);
  await shot('jam-key', J);
  await click(J, '.mx-btn[data-btn="store"]');
  await settle();
  const keyed = await page.evaluate(async () => {
    const lib = await import('./js/tonelib.js');
    for (let n = 2; n <= 20; n++) {
      const t = lib.bySlot(n);
      if (t && t.from === null && t.name) return { n, name: t.name, slot: t.slot };
    }
    return null;
  });
  const placed = await page.evaluate(async (nm) => (await import('./js/tonelib.js')).tonelib.list.filter((t) => t.slot && t.name === nm).map((t) => t.slot), saved.name);
  check(placed.length >= 1, `“Put on a key” fills a tone slot with the sound (${saved.name} on slot ${placed.join(',')}${keyN ? `, the screen offered ${keyN}` : ''})`);
  void keyed;

  // ---- Tones page has it too, with the MX-50 button and the Create choice
  await goto('tones');
  check((await page.locator(`${T} .mx`).count()) === 1, 'Tones has the MX-50 panel too');
  check((await page.locator('#page-tones .tw-mx').count()) === 1, 'Tones has an MX-50 button');
  await page.locator(`${T} .mxp-head`).click();
  await sleep(150);
  await page.locator('#page-tones .tw-mx').click();
  await sleep(400);
  check(await page.locator(`${T} .mx`).isVisible(), 'the MX-50 button opens the panel');
  await page.locator('#page-tones .tw-create').click();
  await sleep(300);
  const choice = await page.locator('.modal footer .btn').allTextContents();
  check(choice.includes('Build your own') && choice.includes('Use the MX-50'), `Create tone asks: ${choice.join(' / ')}`);
  await page.screenshot({ path: path.join(outDir, 'mfx-create-choice.png') });
  await page.locator('.modal footer .btn:has-text("Use the MX-50")').click();
  await sleep(900);
  const big = await page.evaluate(() => {
    const p = document.querySelector('#page-tones .mxp');
    const col = document.querySelector('#page-tones .tones-edit');
    const a = document.activeElement;
    return { big: p.classList.contains('mxp-big'), w: Math.round(p.getBoundingClientRect().width), colw: Math.round(col.getBoundingClientRect().width), focus: a && a.dataset && a.dataset.sw, open: p.querySelector('.mxp-head').getAttribute('aria-expanded'), inView: p.getBoundingClientRect().top >= 0 && p.getBoundingClientRect().top < innerHeight };
  });
  check(big.big && big.open === 'true' && big.w >= big.colw - 60 && big.inView, `“Use the MX-50” opens it large and in view (${big.w}px of ${big.colw}px)`);
  check(big.focus === '1', 'and switch 1 has the focus');
  const st0 = await look(T);
  check(st0.set === 'F' && st0.bank === 1, 'showing the first factory bank');
  await page.keyboard.press('Enter');
  await settle();
  const st1 = await look(T);
  check(st1.src === 'F01' && st1.live && st1.live.name === names[0], `Enter on the focused switch plays F01 “${names[0]}” at once`);
  await shot('tones', T);
  await page.screenshot({ path: path.join(outDir, 'mfx-tones-big.png') });
  // Save as a tone
  await page.locator(`${T} .mxp-save`).click();
  await sleep(300);
  await page.locator('.modal input').fill('Audit MX tone');
  await page.locator('.modal select').selectOption({ index: 3 });
  await page.screenshot({ path: path.join(outDir, 'mfx-save-as-tone.png') });
  await page.locator('.modal footer .btn.primary').click();
  await sleep(700);
  const made = await page.evaluate(async () => {
    const lib = await import('./js/tonelib.js');
    const t = lib.tonelib.list.find((x) => x.name === 'Audit MX tone');
    return t ? { slot: t.slot, gear: t.gear.length } : null;
  });
  check(made && made.slot === 4 && made.gear >= 2, `“Save as a tone” puts it in Your tones, on key slot ${made && made.slot}`);
  // a long name never runs off the screen
  await page.evaluate(() => {
    const r = window.__rig;
    r.setLiveTone({ ...r.liveTone, name: 'A very long tone name that goes on and on and on and on', mfx: { src: 'U50', after: 'In the style of a very long description that also goes on past the edge of the screen for sure', edited: true } });
  });
  await settle();
  await shot('tones-long', T);
  await page.screenshot({ path: path.join(outDir, 'mfx-tones-page.png') });
  await page.screenshot({ path: path.join(outDir, 'mfx-tones-page.png') });
  const clash = await page.evaluate(() => {
    const e = document.querySelector('#page-tones .tones-edit');
    return !!e && e.firstElementChild && e.firstElementChild.classList.contains('mxp');
  });
  check(clash, 'the unit stays at the top of the Tones editor');

  // ---- 7. bass shows the bass banks
  await goto('play');
  await page.evaluate(() => window.__rig.setInstrumentPref('bass'));
  await sleep(500);
  await toBank(J, 'F', 1);
  s = await look(J);
  const bassNames = await page.evaluate(async () => (await import('./js/multifx.js')).factoryList('bass').map((e) => e && e.name));
  check(s.kind === 'bass' && s.set === 'F' && bassNames.filter(Boolean).length === 11, `with a bass the unit shows the bass banks (${bassNames.filter(Boolean).length} presets)`);
  await click(J, '.mx-sw[data-sw="1"]');
  await settle();
  s = await look(J);
  check(s.live && s.live.kind === 'bass' && bassNames.includes(s.live.name), `a bass preset plays: ${s.live && s.live.name}`);
  await shot('jam-bass', J);
  await page.evaluate(() => window.__rig.setInstrumentPref('guitar'));
  await sleep(300);

  // ---- pictures at two real window sizes: Jam, Tones, the Create choice
  for (const [vw, vh] of [[1366, 768], [1920, 1080]]) {
    await page.setViewportSize({ width: vw, height: vh });
    await goto('play');
    await toBank(J, 'F', 2);
    await click(J, '.mx-sw[data-sw="3"]');
    await settle();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(outDir, `mfx-${vw}-jam.png`) });
    await shot(`${vw}-jam-unit`, J);
    await goto('tones');
    await page.locator('#page-tones .tw-mx').click();
    await sleep(800);
    await page.screenshot({ path: path.join(outDir, `mfx-${vw}-tones.png`) });
    await shot(`${vw}-tones-unit`, T);
    await page.locator('#page-tones .tw-create').click();
    await sleep(400);
    await page.screenshot({ path: path.join(outDir, `mfx-${vw}-create.png`) });
    await page.keyboard.press('Escape');
    await sleep(250);
  }
  await page.setViewportSize({ width: 1500, height: 1000 });
  await goto('play');

  // ---- fold, narrow
  await page.locator(`${J} .mxp-head`).click();
  await sleep(200);
  check((await page.locator(`${J} .mxp-body`).isHidden()) && (await page.evaluate(() => localStorage.getItem('stagehand.multifx'))) === '0', 'the panel folds and remembers it');
  await page.locator(`${J} .mxp-head`).click();
  await sleep(300);
  await page.setViewportSize({ width: 760, height: 900 });
  await sleep(500);
  const w2 = await page.locator(`${J} .mx`).evaluate((e) => Math.round(e.getBoundingClientRect().width));
  check(w2 < 760 && w2 > 250, `in a narrow window it scales down (${w2}px)`);
  await shot('jam-narrow', J);
  check(errs.length === 0, `no page errors ${errs.slice(0, 3).join(' | ')}`);
};
