/** The rig board (4.72: signal order, everything snaps to its place, new gear finds its own, your guitar), sliders on the EQ photos,
 * and the knob audit (every photo knob sits inside its picture and turns from its real pointer angle).
 *   SH_AUDIT=test/e2e/board-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out> */
const path = require('path');
module.exports = async ({ page, outDir, check }) => {
  const shot = async (name) => { await page.waitForTimeout(500); await page.screenshot({ path: path.join(outDir, `board-${name}.png`) }); };
  const go = async (name) => { await page.evaluate(async (n) => (await import('./js/store.js')).setPage(n), name); await page.waitForTimeout(900); };
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  for (let i = 0; i < 3 && (await page.locator('.modal').count()); i++) await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1600, height: 950 });

  // ---------------------------------------------------------------- the knob table
  const table = await page.evaluate(async () => {
    const { GEAR_PHOTOS } = await import('./js/gear-photos.js');
    const { loadGear } = await import('./js/gearspec.js');
    const DB = await loadGear();
    let knobs = 0, sliders = 0, bad = [], total = 0;
    for (const [key, e] of Object.entries(GEAR_PHOTOS)) {
      const names = new Set(((DB[key] || {}).k || []).map((k) => k[0].toLowerCase()));
      total += names.size;
      for (const [n, v] of Object.entries(e.knobs || {})) {
        knobs++;
        const ry = (v[2] * e.width) / e.height;
        if (!names.has(n) || v[0] - v[2] < -1 || v[0] + v[2] > 101 || v[1] - ry < -1 || v[1] + ry > 101 || Math.abs(v[3]) > 180) bad.push(`${key}/${n}`);
      }
      for (const [n, v] of Object.entries(e.sliders || {})) {
        sliders++;
        if (!names.has(n) || !(v[1] < v[2]) || v[3] < v[1] - 1 || v[3] > v[2] + 1 || (e.knobs || {})[n]) bad.push(`${key}/${n}`);
      }
    }
    return { knobs, sliders, bad, total };
  });
  check(table.knobs >= 530 && !table.bad.length, `every photo knob is a real control, inside its picture (${table.knobs} knobs${table.bad.length ? `; wrong: ${table.bad.slice(0, 5).join(', ')}` : ''})`);
  check(table.sliders >= 21, `the graphic EQs and the Lab’s faders have their sliders on the photo (${table.sliders})`);

  // ---------------------------------------------------------------- sliders in the showroom
  await go('gear');
  await page.waitForTimeout(1000);
  await page.locator('.sr-find').fill('8-Band Graphic');
  await page.waitForTimeout(500);
  await page.locator('.sr-grid .sr-card').first().click();
  await page.waitForTimeout(1200);
  const ns = await page.locator('.sr-show .gear-slider').count();
  check(ns === 8, `the 8-band EQ shows 8 sliders you can grab (${ns})`);
  await shot('eq-before');
  const sl = page.locator('.sr-show .gear-slider').nth(2);
  const name = await sl.getAttribute('aria-label');
  const strip = page.locator(`.sr-show .gb-strip .rknob[aria-label="${name}"]`);
  const b = await sl.locator('.photo-slide').boundingBox();
  const lane = await sl.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, lane.y + 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const max = Number(await strip.getAttribute('aria-valuemax'));
  check(Number(await strip.getAttribute('aria-valuenow')) === max, `dragging the ${name} slider to the top sets it to +${max} on the strip too`);
  const b2 = await sl.locator('.photo-slide').boundingBox();
  check(b2.y < b.y - 10 && Math.abs(b2.y - lane.y) < 3, 'and the cap on the photo is at the top of its slot');
  // the strip moves the photo
  await strip.focus();
  await page.keyboard.press('Home');
  await page.waitForTimeout(300);
  const b3 = await sl.locator('.photo-slide').boundingBox();
  check(Math.abs(b3.y + b3.height - (lane.y + lane.height)) < 3, 'turning it down on the strip slides the cap to the bottom');
  await shot('eq-moved');

  // a knob whose photo shows it off noon turns from where it really points
  await page.locator('.sr-find').fill('AD200');
  await page.waitForTimeout(500);
  await page.locator('.sr-grid .sr-card').first().click();
  await page.waitForTimeout(1200);
  await page.evaluate(() => { const k = document.querySelector('.sr-show .gear-hotspot.turns'); k.setValue(Number(k.getAttribute('aria-valuemin'))); });
  await page.waitForTimeout(300);
  const rot = await page.evaluate(() => {
    const cap = document.querySelector('.sr-show .gear-hotspot.turns .photo-cap');
    const m = new DOMMatrix(getComputedStyle(cap).transform);
    return { a0: parseFloat(cap.style.getPropertyValue('--a0')), deg: Math.round((Math.atan2(m.b, m.a) * 180) / Math.PI) };
  });
  check(rot.a0 !== 0 && rot.deg === Math.round(-135 - rot.a0), `a knob photographed off-centre starts from its own pointer (${rot.a0}°): all the way down turns the picture ${rot.deg}°`);
  await shot('ad200');
  await page.locator('.sr-find').fill('');

  // ---------------------------------------------------------------- the board
  await go('tones');
  await page.locator('.tw-create').click();
  await page.waitForTimeout(1500);
  const add = async (shelf, n) => {
    await page.locator(`.rr-shelf:has-text("${shelf}")`).click();
    await page.waitForTimeout(300);
    await page.locator('.rr-grid .rr-card:not(.other)').nth(n).click();
    await page.waitForTimeout(600);
  };
  await add('Drive', 1);
  await add('Drive', 3);
  await page.locator('.rr-shelf:has-text("Wah")').click();
  await page.waitForTimeout(300);
  await page.locator('.rr-grid .rr-card', { hasText: 'UK Wah' }).first().click();
  await page.waitForTimeout(600);
  await shot('pre-only');
  await add('Delay', 0);
  await add('Reverb', 1);
  await add('Rack', 0);
  await page.waitForTimeout(600);
  const lay = () => page.evaluate(() => {
    const rb = document.querySelector('.rig-room .rb');
    const R = rb.getBoundingClientRect();
    const mid = (el) => { const r = el.querySelector('.rb-art, .rb-jack-ico').getBoundingClientRect(); return { x: r.left + r.width / 2 - R.left, b: Math.round(r.bottom - R.top), l: r.left - R.left, r: r.right - R.left, t: r.top - R.top }; };
    const of = (sel) => [...rb.querySelectorAll(sel)].map(mid);
    const paths = [...rb.querySelectorAll('.rb-braid')].map((p) => { const bb = p.getBBox(); return { len: p.getTotalLength(), x0: bb.x, x1: bb.x + bb.width, y0: bb.y, y1: bb.y + bb.height }; });
    return { W: R.width, H: R.height, in: mid(rb.querySelector('.rb-jack.in')), out: mid(rb.querySelector('.rb-jack.out')), pre: of('.rb-piece.pre'), post: of('.rb-piece.post'), rack: of('.rb-piece.rack'), amp: of('.rb-piece.amp')[0], cab: of('.rb-piece.cab')[0], paths };
  });
  let L = await lay();
  // the rack units stand on each other in their case, the rest side by side
  const xs = [L.in.x, ...L.pre.map((p) => p.x), L.amp.x, ...L.post.map((p) => p.x), ...L.rack.slice(0, 1).map((p) => p.x), L.out.x];
  check(xs.every((x, i) => !i || x < xs[i - 1] + 1), 'the rig stands in signal order from your guitar on the right to the speakers on the left');
  check(L.amp.b <= L.cab.t + 4 && Math.abs(L.amp.x - L.cab.x) < 3, 'the amp head sits on its cabinet');
  const all = [...L.pre, ...L.post];
  const sorted = all.slice().sort((a, b) => a.l - b.l);
  check(sorted.every((p, i) => !i || p.l >= sorted[i - 1].r + 14), 'no two pedals overlap');
  check(L.paths.every((p) => p.y0 >= 0 && p.y1 <= L.H && p.x0 >= 0 && p.x1 <= L.W), 'no cable strays off the board');
  await shot('full');
  // new gear finds its own place, whatever it was added after
  const kinds = await page.evaluate(async () => { const { kindOf } = await import('./js/rigorder.js'); return window.__rig.liveTone.gear.map((g) => `${g.slot}:${kindOf(g.key)}`); });
  check(kinds[0] === 'pre:filter' && kinds.indexOf('post:delay') < kinds.indexOf('post:reverb'), `a wah added last goes in front of the drives, reverb after the echo (${kinds.join(' ')})`);

  // a small drag goes back to its place
  const first = page.locator('.rig-room .rb-piece.pre').first();
  const fb = await first.locator('.rb-art').boundingBox();
  await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
  await page.mouse.down();
  await page.mouse.move(fb.x + fb.width / 2 + 14, fb.y + fb.height / 2 - 20, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(1600); // (it clunks in, and that takes a moment)
  const fb3 = await page.locator('.rig-room .rb-piece.pre').first().locator('.rb-art').boundingBox();
  check(Math.abs(fb3.x - fb.x) < 2 && Math.abs(fb3.y - fb.y) < 2, `a pedal let go near its place snaps back into it (${[fb3.x - fb.x, fb3.y - fb.y].map((v) => v.toFixed(1)).join(', ')} px off)`);
  // swap: drag the first pedal past the second
  const order0 = await page.evaluate(() => window.__rig.liveTone.gear.filter((g) => g.slot === 'pre').map((g) => g.key));
  const second = await page.locator('.rig-room .rb-piece.pre').nth(1).locator('.rb-art').boundingBox();
  await page.mouse.move(fb3.x + fb3.width / 2, fb3.y + fb3.height / 2);
  await page.mouse.down();
  await page.mouse.move(second.x + 6, fb3.y + fb3.height / 2, { steps: 2 }); // (a quick flick)
  await shot('dragging');
  await page.mouse.up();
  await page.waitForTimeout(700);
  const order1 = await page.evaluate(() => window.__rig.liveTone.gear.filter((g) => g.slot === 'pre').map((g) => g.key));
  check(order1[0] === order0[1] && order1[1] === order0[0], 'dragging a pedal past its neighbour swaps their places in the chain');
  L = await lay();
  check(L.pre.every((p, i) => !i || p.x < L.pre[i - 1].x), 'and the board tidies itself back into order');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(500);
  const order2 = await page.evaluate(() => window.__rig.liveTone.gear.filter((g) => g.slot === 'pre').map((g) => g.key));
  check(order2[0] === order0[0], 'Ctrl+Z undoes the swap');
  // drag a pedal across the amp: it goes into the loop
  const lastPre = page.locator('.rig-room .rb-piece.pre').last();
  const lp = await lastPre.locator('.rb-art').boundingBox();
  const nPost = L.post.length;
  const ampBox = await page.locator('.rig-room .rb-piece.amp .rb-art').boundingBox();
  await page.mouse.move(lp.x + lp.width / 2, lp.y + lp.height / 2);
  await page.mouse.down();
  await page.mouse.move(ampBox.x + ampBox.width * 0.2, lp.y + lp.height / 2, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  check((await page.locator('.rig-room .rb-piece.post').count()) === nPost + 1, 'dragging a pedal across the amp puts it in the amp’s loop');
  // a click still picks
  await page.locator('.rig-room .rb-piece.cab .rb-art').click();
  await page.waitForTimeout(400);
  check((await page.locator('.rig-room .rb-piece.cab.sel').count()) === 1, 'a click still opens the piece');
  // labels on tape
  check((await page.locator('.rig-room .rb-gaffer').count()) >= 2 && (await page.locator('.rig-room .rb-tape').count()) >= 6, 'gear and groups are labelled on tape');
  await page.locator('.rr-name').fill('Tidy board');
  await page.waitForTimeout(200);
  check(/Tidy board/i.test(await page.locator('.rig-room .rb-sticker').textContent()), 'the tone’s name is on the board’s sticker');
  await shot('final');
  await page.setViewportSize({ width: 1180, height: 760 });
  await page.waitForTimeout(700);
  await shot('small');
  L = await lay();
  check(L.amp.t > 0 && L.W <= 1180 && L.out.l >= 0 && L.in.r <= L.W, 'the board still fits in a smaller window');
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.waitForTimeout(500);
  // the guitar that looks like yours
  await page.locator('.rig-room .rb-jack.in').click();
  await page.waitForTimeout(300);
  const many = await page.locator('.mg-one').count();
  await page.locator('.mg-one').nth(3).click();
  await page.waitForTimeout(300);
  const mine = await page.evaluate(() => [document.querySelector('.rig-room .rb-jack.in img').getAttribute('src'), JSON.parse(localStorage.getItem('stagehand.myInstrument') || '{}').guitar, document.querySelectorAll('.mg-pop').length]);
  check(many >= 8 && mine[0].includes(mine[1]) && !mine[2], `clicking the guitar lets you pick yours, and it stays (${many} to pick from, now ${mine[1]})`);
  await page.locator('.rr-save').click();
  await page.waitForTimeout(900);
  const saved = await page.evaluate(async () => { const { tonelib } = await import('./js/tonelib.js'); return tonelib.list.find((t) => t.name === 'Tidy board'); });
  check(!!saved && saved.gear.length >= 8 && !saved.gear.some((g) => g.at), 'the tone saves, every piece square in its place');
  await page.locator('.rr-close').click();
  await page.waitForTimeout(400);
  check(!errs.length, `no page errors${errs.length ? `: ${errs.slice(0, 3).join(' | ')}` : ''}`);
};
