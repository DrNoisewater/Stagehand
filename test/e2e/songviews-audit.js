/* 4.74: the Tab and Waveform views of the open song, on a made-up song with a capo on 2, chords, lyrics and stems.
   SH_AUDIO_SECS=60 SH_AUDIT=test/e2e/songviews-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir> */
const path = require('path');
module.exports = async ({ page, outDir, check }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.addStyleTag({ content: '.toasts, .toast-stack, .encore, .enc, .peek, .lvup, [class*="lvup"] { display: none !important; }' });
  await page.setViewportSize({ width: 1600, height: 900 });
  const snap = (n) => page.screenshot({ path: path.join(outDir, `sv-${n}.png`) });
  await page.evaluate(async () => {
    localStorage.removeItem('stagehand.markers');
    const { api } = await import('./js/api.js');
    const beat = 0.625;
    const beats = Array.from({ length: 97 }, (_, i) => ({ t: i * beat, m: i % 4 === 0 ? i / 4 : -1 }));
    const chords = [
      { name: 'A', frets: [5, 4, 2, 2, 2, 5], fingers: [3, 2, 0, 0, 0, 4] },
      { name: 'D', frets: [-1, 5, 4, 2, 3, 2], fingers: [-1, 3, 2, 0, 1, 0] },
      { name: 'E', frets: [-1, -1, 2, 4, 5, 4], fingers: [-1, -1, 0, 1, 3, 2] },
      { name: 'F#m', frets: [2, 4, 4, 2, 2, 2], fingers: [0, 2, 3, 0, 0, 0] },
    ];
    // in a chart 0 is an open string at the capo
    for (const c of chords) c.frets = c.frets.map((f) => (f === 2 ? 0 : f));
    const strings = (c) => chords[c].frets.map((f, s) => ({ s, f })).filter((x) => x.f >= 0);
    const chordEvents = [];
    const notes = [];
    for (let bar = 0; bar < 24; bar++) {
      const t = bar * 4 * beat;
      if (bar % 4 < 3) for (const k of [0, 2]) chordEvents.push({ t: t + k * beat, chord: (bar + (k ? 0 : 0)) % 4, sus: beat * 1.5, strings: strings(bar % 4).map((x) => ({ ...x, palmMute: bar % 8 === 1 })) });
      else {
        const n = (q, s, f, o = {}) => notes.push({ t: t + q * beat, s, f, sus: 0, ...o });
        n(0, 3, 4);
        n(0.5, 3, 6, { hammerOn: true });
        n(1, 4, 5, { sus: beat * 0.9, bend: 2 });
        n(2, 4, 7, { sus: beat * 0.8, slideTo: 9 });
        n(3, 5, 5, { sus: beat * 0.9, vibrato: 80 });
        for (let q = 0; q < 4; q += 0.5) n(q + 0.25, 0, 0, { palmMute: true });
      }
    }
    notes.sort((a, b) => a.t - b.t);
    const words = 'Sing it like you mean it the lights are low and the band is loud tonight we play until they pull the plug on us'.split(' ');
    const lyrics = words.map((w, i) => ({ t: 2.5 + i * 1.1, d: 0.9, w }));
    const tab = {
      name: 'Lead', type: 'lead', strings: 6, tuning: [0, 0, 0, 0, 0, 0], capo: 2, length: 60, beats, chords, chordEvents, notes, lyrics,
      sections: [['intro', 0, 10], ['verse', 10, 25], ['chorus', 25, 40], ['verse', 40, 50], ['outro', 50, 60]].map(([name, start, end], n) => ({ name, n, start, end })),
      anchors: [{ t: 0, end: 60, fret: 3, width: 4 }], handShapes: [], songTones: null, events: [],
    };
    api.tab.list = async () => [{ id: 'fake', type: 'lead', name: 'Lead', bonus: false, tuningName: 'E Standard', capo: 2 }];
    api.tab.load = async () => JSON.parse(JSON.stringify(tab));
    window.__copied = '';
    navigator.clipboard.writeText = async (t) => (window.__copied = t);
    const { state } = await import('./js/store.js');
    const stage = await import('./js/stage.js');
    const a = await import('./js/actions.js');
    const song = [...state.songs.values()][0];
    song.title = 'Paper Lanterns';
    song.artist = 'The Made-Ups';
    song.sections = tab.sections.map((s) => ({ label: s.name[0].toUpperCase() + s.name.slice(1), start: s.start, end: s.end }));
    await a.playSong(song.id, { autoplay: false });
    stage.openView('tab');
  });
  await page.waitForTimeout(2500);
  await page.evaluate(async () => {
    const h = document.querySelector('.highway:not([hidden]) [title^="Back"]');
    if (h) h.click();
    const stage = await import('./js/stage.js');
    const { setPage } = await import('./js/store.js');
    stage.openView('tab');
    setPage('now');
    stage.seekTo(11);
  });
  await page.waitForTimeout(700);
  const pos = () => page.evaluate(async () => (await import('./js/stage.js')).engine.position);
  const loop = () => page.evaluate(async () => (await import('./js/stage.js')).loop());
  check((await page.locator('.tab-bar .sv-capo').innerText()).includes('2') || (await page.locator('.sv-capo b').innerText()) === 'CAPO 2', 'Tab: the capo tag shows');
  await snap('1-tab-scroll');
  // the switches behind Show: two flipped, the menu staying open
  const show = async (...names) => {
    await page.locator('.tab-bar button:has-text("Show")').click();
    for (const n of names) await page.locator(`.menu button:has-text("${n}")`).click();
  };
  await show('Chord shapes', 'Fingers');
  check((await page.locator('.menu').count()) === 1, 'Show: the menu stays open while you flip switches');
  await snap('11-tab-show');
  await page.keyboard.press('Escape');
  // one line each, with the panel open
  const oneLine = async (sel, name) => {
    for (const w of [1600, 1920]) {
      await page.setViewportSize({ width: w, height: w === 1600 ? 900 : 1080 });
      await page.waitForTimeout(250);
      const h = await page.evaluate((s) => document.querySelector(s).offsetHeight, sel);
      check(h < 56, `${name}: the tool row is one line at ${w} (${h}px)`);
    }
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.waitForTimeout(250);
  };
  await oneLine('.tab-bar', 'Tab');
  await page.waitForTimeout(400);
  const box = await page.locator('.tab-canvas').boundingBox();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.5, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const l = await loop();
  check(l && Math.abs((l.start / 2.5) % 1) < 0.01 && Math.abs((l.end / 2.5) % 1) < 0.01, `Tab: dragging loops whole bars (${JSON.stringify(l)})`);
  await page.locator('.sv-float [title^="Copy"]').click();
  const text = await page.evaluate(() => window.__copied);
  check(/Capo 2/.test(text) && /\ne\|/.test(text), 'Tab: Copy puts text tab on the clipboard');
  await page.keyboard.press('k');
  await page.waitForTimeout(200);
  await page.keyboard.type('Tricky bit');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  await snap('2-tab-picked');
  await page.locator('.sv-float [title^="Forget"]').click();
  check(!(await loop()), 'Tab: Clear takes the loop off');
  await page.locator('.tab-bar .sv-seg [data-id="page"]').click();
  await page.waitForTimeout(500);
  await snap('3-tab-page');
  await page.locator('.tab-bar .sv-seg [data-id="focus"]').click();
  await show('Chord shapes');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await snap('4-tab-focus');
  await page.locator('.tab-bar [title^="More room"]').click();
  await page.waitForTimeout(500);
  check(!(await page.locator('.np-panel').isVisible()) && (await page.locator('.sv-bringback').isVisible()), 'More room hides the panel and offers it back');
  await snap('5-tab-focus-wide');
  await page.locator('.sv-bringback').click();

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.locator('.tab-bar .sv-seg [data-id="scroll"]').click();
  await page.waitForTimeout(600);
  await snap('6-tab-1280');

  await page.setViewportSize({ width: 1600, height: 900 });
  await page.locator('.np-views button:has-text("Waveform")').click();
  await page.waitForTimeout(2500);
  check((await page.locator('.sv-mixes .sv-chip').count()) === 6, 'Waveform: six quick mixes with all the parts there');
  await oneLine('.sv-wtools', 'Waveform');
  await page.locator('.sv-chip:has-text("Drums and bass")').click();
  await page.waitForTimeout(300);
  check((await page.locator('.sv-chip[aria-pressed="true"]').innerText()) === 'Drums and bass', 'Waveform: the mix chip stays lit');
  await page.locator('.sv-chip:has-text("Everything")').click();
  await page.locator('.sv-chip:has-text("No guitar")').click();
  const ruler = await page.locator('.stage-body .ruler').boundingBox();
  await page.mouse.move(ruler.x + ruler.width * 0.27, ruler.y + 28);
  await page.mouse.down();
  await page.mouse.move(ruler.x + ruler.width * 0.46, ruler.y + 28, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const w = await loop();
  check(w && Math.abs((w.start / 2.5) % 1) < 0.01 && Math.abs((w.end / 2.5) % 1) < 0.01, `Waveform: a dragged loop lands on bars (${JSON.stringify(w)})`);
  await snap('7-wave');
  const lane = await page.locator('.lane.mix').boundingBox();
  await page.mouse.move(lane.x + lane.width * 0.35, lane.y + 20);
  await page.mouse.wheel(0, -400);
  await page.mouse.wheel(0, -400);
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(500);
  await snap('8-wave-zoomed');
  await page.locator('.sv-wtools .sv-seg [data-id="l"]').click();
  await page.waitForTimeout(500);
  await snap('9-wave-large');
  await page.locator('.sv-wtools .sv-seg [data-id="m"]').click();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(700);
  await snap('10-wave-1280');
  const before = await pos();
  const over = await page.locator('.sv-over').boundingBox();
  await page.mouse.click(over.x + over.width * 0.8, over.y + over.height / 2);
  check(Math.abs((await pos()) - before) < 0.1, 'Waveform: the overview moves the view, not the song, when zoomed');
  // a bass part, and a light theme
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.evaluate(() => (document.documentElement.dataset.skin = 'daylight'));
  await page.waitForTimeout(500);
  await snap('12-light-wave');
  await page.evaluate(async () => {
    const { api } = await import('./js/api.js');
    const old = await api.tab.load();
    const four = (list) => list.filter((n) => n.s < 4);
    const bass = { ...old, type: 'bass', name: 'Bass', strings: 4, notes: four(old.notes), chordEvents: old.chordEvents.map((c) => ({ ...c, strings: four(c.strings) })), chords: old.chords.map((c) => ({ ...c, frets: c.frets.slice(0, 4), fingers: c.fingers.slice(0, 4) })) };
    api.tab.load = async () => JSON.parse(JSON.stringify(bass));
    const stage = await import('./js/stage.js');
    stage.openView('tab');
    await stage.tabViewApi().selectPart('fake');
    stage.seekTo(16);
  });
  await show('Chord shapes');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  await snap('13-light-bass');
  await page.evaluate(() => delete document.documentElement.dataset.skin);
  await page.waitForTimeout(300);
  await snap('14-bass');
  check(!errs.length, `no page errors ${errs.join(' | ')}`);
};
