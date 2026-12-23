/** The Ghost Piano and saved piano parts, in the real page with a stand-in singer reader:
 *   SH_AUDIT=test/e2e/ghost-piano-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>
 * A fresh part (real data on the card, Play fires once), opening it again (also after a restart), stop and try again,
 * quick song changes, a failure, a damaged save, going home, and that nothing keeps running after leaving. */
const fs = require('fs');
const path = require('path');
const { standIn } = require('./piano-cycle-audit.js');
const PART = +process.env.PART || 0; // 1 or 2: half of it, each with its own <out>; 0: all
const READ = PART === 1 ? 2500 : 5000; // ms the stand-in reader takes over a song (long enough to stop it halfway)

module.exports = async ({ page, outDir, check, partsDir, restartParts, stemHold }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => /Ghost Piano:/.test(m.text()) && errs.push(m.text()));
  const setUp = async (read) => {
    await page.evaluate(() => localStorage.setItem('stagehand.highway', JSON.stringify({ ...JSON.parse(localStorage.getItem('stagehand.highway') || '{}'), syncChecked: true })));
    await page.reload();
    await page.waitForTimeout(2500);
    await page.evaluate(standIn, read);
    await page.evaluate(async () => {
      const { api } = await import('./js/api.js');
      api.singer.status = async () => ({ installed: true });
      window.__steps = [];
      window.__plays = 0;
      const { engine } = await import('./js/stage.js');
      const play = engine.play.bind(engine);
      engine.play = (...a) => (window.__plays++, play(...a));
    });
    for (let i = 0; i < 3 && (await page.locator('.modal').count()); i++) await page.keyboard.press('Escape');
  };
  /** The piano's state, the card's, the scene's. */
  const look = () => page.evaluate(() => {
    const K = document.querySelector('.highway').__hw.keys;
    const S = K.state;
    const g = K.ghost;
    const st = g.scene ? g.scene.piano.state : null;
    const wait = document.querySelector('.pk-wait');
    return { song: S.song && S.song.id, loading: S.loading, arr: !!S.arr, notes: S.notes.length, finished: S.finished, failed: S.failed, why: S.why, times: S.times, card: !wait.hidden, scene: wait.classList.contains('scene'), live: g.live, job: g.job,
      badge: document.querySelector('.pk-badge').hidden ? '' : document.querySelector('.pk-badge').textContent, playing: window.__plays, read: { ...window.__alive.read }, workers: [...window.__alive.workers].map((w) => w.__name),
      state: st && { stage: st.stage, title: st.title, status: st.status, progress: st.progress, time: st.time, count: st.count, key: st.key, chord: st.chord, bpm: st.bpm, bar: st.bar, levels: st.levels, canPlay: st.canPlay, notes: st.notes.map((n) => n.midi), footer: st.footer, match: st.match },
      draws: g.frames ? Math.round((g.ms / g.frames) * 10) / 10 : 0, score: g.scene ? g.scene.piano.score.map((n) => [Math.round(n.start * 100) / 100, n.midi, n.hand[0]]) : [] };
  });
  const till = async (fn, ms = 15000) => {
    const t0 = Date.now();
    let s;
    while (Date.now() - t0 < ms) {
      s = await look();
      if (fn(s)) return s;
      await page.waitForTimeout(40);
    }
    return Object.assign(s, { late: true });
  };
  const play = (id, mode = 'piano') => page.evaluate(async ([id, mode]) => void (await import('./js/actions.js')).playAs(id, mode).catch(() => {}), [id, mode]);
  const home = () => page.evaluate(() => document.querySelector('.hw-back').click());
  const part = (id) => page.evaluate(async (id) => (await import('./js/piano-saved.js')).partState(id), id);

  await setUp(READ);
  const ids = await page.evaluate(async () => {
    const { state } = await import('./js/store.js');
    return [...state.songs.values()].filter((s) => (s.arrangements || []).length).slice(0, 3).map((s) => s.id);
  });
  const [A, B] = ids;

  const partOne = async () => {
  // 1. a fresh part, with the song opened paused (as the headset opens one)
  check((await part(A)).state === 'none', 'a song without a part says so');
  await page.evaluate(async (id) => {
    const { state } = await import('./js/store.js');
    state.modeNext = { id, mode: 'piano' };
    (await import('./js/actions.js')).playAlong(id, { autoplay: false });
  }, A);
  let s = await till((x) => x.scene && x.state.stage === 'tune' && x.state.time > 2);
  check(!s.late && s.live, `the Ghost Piano is up while the singer is read (${s.state && s.state.stage}, ${Math.round((s.state.progress || 0) * 100)}%)`);
  check((await part(A)).state === 'creating', 'the song says its part is being created');
  check(!s.state.canPlay, 'Play is off while it’s written');
  // 4.62.1: the hands play a draft at the song's own speed, from the start, whatever the reader is doing
  s = await look();
  const [t0, at0] = [s.state.time, Date.now()];
  s = await till((x) => x.state && x.state.count > 0 && x.state.time > t0 + 1.5);
  const speed = (s.state.time - t0) / ((Date.now() - at0) / 1000);
  check(speed > 0.6 && speed < 1.15, `the hands play at the song’s speed (${Math.round(speed * 100)}%)`);
  if (!process.env.SH_NO_PICS) await page.screenshot({ path: path.join(outDir, 'ghost-writing.png') });
  const sungKeys = new Set(s.score.filter((n) => n[2] === 'r').map((n) => n[1]));
  check(sungKeys.size > 3, `the right hand has notes to play (${[...sungKeys].join(' ')})`);
  check(s.score.some((n) => n[2] === 'l') && s.state.count > 0, `the left hand has the chart’s bass, and the counter counts the singer’s notes (${s.state.count})`);
  check(s.state.key && s.state.bpm > 30 && s.state.bar > 0, `key ${s.state.key}, ${Math.round(s.state.bpm)} BPM, bar ${s.state.bar}, chord ${s.state.chord}`);
  s = await till((x) => x.finished, 9000);
  if (s.late) console.log('LATE', JSON.stringify({ ...s, score: 0, info: await page.evaluate(async () => { const i = (await import('./js/stage.js')).loadInfo(); return { ...i, song: i.song && i.song.id, prev: 0 }; }), state: await page.evaluate(async () => { const S = document.querySelector('.highway').__hw.keys.state; return { held: S.held, hold: S.hold, open: S.open, on: S.on }; }) }));
  check(!s.late && s.card && s.state.stage === 'ready' && s.state.canPlay && s.state.count > 0 && !s.state.title, `ready, with Play on (${s.state && s.state.count} notes)`);
  check(fs.readdirSync(partsDir).some((f) => /pianist\.r\d+\.json\.gz$/.test(f)) && (await part(A)).state === 'ready', 'it was saved before Play came on');
  if (!process.env.SH_NO_PICS) await page.screenshot({ path: path.join(outDir, 'ghost-ready.png') });
  const first = s.times;
  console.log(`each picture took ${s.draws} ms of the page's time (no graphics card here)`);
  // Play, at three window sizes
  for (const [w, h] of [[1920, 1080], [1024, 700], [1500, 620]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(250);
    const r = await page.evaluate(() => { const b = document.querySelector('.pk-ghost').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, plays: window.__plays }; });
    const at = (x, y) => [r.x + ((x - 60) * r.w) / 1416, r.y + ((y - 94) * r.h) / 936];
    check(Math.abs(r.w / r.h - 1416 / 936) < 0.01 && r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h, `${w}×${h}: the scene keeps its shape and fits (${Math.round(r.w)}×${Math.round(r.h)})`);
    await page.mouse.click(...at(1280, 990)); // just beside Play
    check((await look()).finished, `${w}×${h}: a click beside Play does nothing`);
    await page.mouse.move(...at(1366, 990));
    check((await page.evaluate(() => document.querySelector('.pk-ghost').style.cursor)) === 'pointer', `${w}×${h}: Play is under the pointer`);
  }
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.waitForTimeout(250);
  const before = (await look()).playing;
  const box = await page.evaluate(() => { const b = document.querySelector('.pk-ghost').getBoundingClientRect(); return [b.x + ((1366 - 60) * b.width) / 1416, b.y + ((990 - 94) * b.height) / 936]; });
  await page.mouse.dblclick(...box);
  await page.waitForTimeout(400);
  s = await look();
  check(s.playing - before === 1 && !s.card && !s.live, `Play started the song once, and the scene closed (${s.playing - before})`);

  // 2. home and back, then after a restart: no steps at all
  await home();
  await play(B, 'guitar');
  await till((x) => x.song === B);
  let reads = (await look()).read.tracks;
  await play(A);
  s = await till((x) => x.song === A && x.arr);
  check(!s.late && s.times.saved >= 0 && s.times.read === undefined && s.read.tracks === reads, `opened again from the saved part in ${s.times.saved} ms, nothing written`);
  const same = s.notes;
  await home();
  restartParts();
  await setUp(READ);
  await part(A);
  await page.waitForTimeout(500);
  check((await part(A)).state === 'ready', 'after a restart the song still says Ready');
  await play(A);
  s = await till((x) => x.song === A && x.arr);
  check(!s.late && s.times.saved >= 0 && s.times.read === undefined && s.read.tracks === 0 && s.notes === same, `after a restart: saved part in ${s.times.saved} ms, no reading, the same ${s.notes} notes`);
  const again = s.times;

  console.log('TIMES', JSON.stringify({ first, again }));
  };
  const partTwo = async () => {
  // 3. stop, then try again
  await play(B);
  s = await till((x) => x.song === B && x.scene && x.state.time > 1);
  const job1 = s.job;
  await page.click('.pk-wait-foot button.quiet');
  await page.waitForTimeout(300);
  s = await look();
  check(!s.loading && !s.card && !s.live && /Stopped/.test(s.badge) && s.read.dropped + s.read.done === 1, `Stop: the card goes and the reader lets go (“${s.badge}”; ${s.read.done ? 'it had just finished' : 'mid-read'})`);
  if (process.env.DBG) console.log(JSON.stringify({ ...s, score: 0, state: 0 }));
  await page.click('.pk-badge button');
  s = await till((x) => x.scene && x.state.time > 1);
  check(!s.late && s.job !== job1 && (s.state.count || 0) < 400, `try again is a new job (${job1} → ${s.job}, ${(s.state && s.state.count) || 0} notes read, ${s.late ? 'late' : 'in time'})`);
  // going home lets it finish, with nothing drawn
  await home();
  await page.waitForTimeout(300);
  s = await look();
  check(s.loading && !s.live && (await part(B)).state === 'creating', 'at home it goes on being written, with nothing drawn');
  if (process.env.DBG) console.log(JSON.stringify({ ...s, score: 0, state: 0, part: await part(B) }));
  // 4.62.1: with the song playing the part waits its turn; once it stops, it goes on
  const songOn = () => page.evaluate(async () => (await import('./js/stage.js')).engine.playing);
  if (await songOn()) {
    const was = (await part(B)).state;
    await page.waitForTimeout(3000);
    console.log(`the song plays: the part waits (${was} → ${(await part(B)).state})`);
    await page.evaluate(async () => (await import('./js/stage.js')).engine.pause());
  } else console.log('no song playing');
  s = await till((x) => !x.loading, 25000);
  if (s.late) console.log('LATE', JSON.stringify({ ...s, score: 0, state: 0, playing: await songOn() }));
  check(!s.late && (await part(B)).state === 'ready', 'and it was saved while you were away');

  // 4. quick song changes: only the last one is written, and it doesn't wait for the others
  await page.evaluate(async () => (await import('./js/singlane.js')).forgetTracks());
  for (const f of fs.readdirSync(partsDir)) fs.unlinkSync(path.join(partsDir, f));
  restartParts();
  const reads = (await look()).read;
  const t0 = Date.now();
  for (const id of [A, B, A, B]) (await play(id), await page.waitForTimeout(400));
  // (on a slow machine the last change may not have been taken in yet: B as it was before isn't the answer)
  await till((x) => x.song === B && x.read.tracks > reads.tracks);
  s = await till((x) => x.song === B && x.arr && !x.loading, 25000);
  check(!s.late && s.read.tracksDone - reads.tracksDone === 1, `four quick changes: ${s.read.tracks - reads.tracks} started, ${s.read.tracksDone - reads.tracksDone} finished, in ${Date.now() - t0 - 1600} ms (the reader takes ${READ})`);

  // 5. it fails: the real reason, nothing lit, Play off; then it works
  for (const f of fs.readdirSync(partsDir)) fs.unlinkSync(path.join(partsDir, f));
  restartParts();
  await play(A);
  await till((x) => x.song === A && x.state && x.state.stage === 'tune' && x.state.count > 0);
  await page.evaluate(async () => {
    // the arranger trips over a broken chart
    const S = document.querySelector('.highway').__hw.keys.state;
    S.took = (n) => { if (n === 'bass') throw new Error('the chart has a bar with no beats'); };
  });
  s = await till((x) => x.failed);
  await page.waitForTimeout(200);
  s = await look();
  check(/no beats/.test(s.failed) && s.card && s.state.stage === 'error' && !s.state.canPlay && !s.state.notes.length && s.state.levels.voice === 0 && s.score.length === 0, `a failure says why: “${s.state && s.state.footer}”`);
  check((await part(A)).state === 'attention', 'the song says Needs attention');
  if (!process.env.SH_NO_PICS) await page.screenshot({ path: path.join(outDir, 'ghost-failed.png') });
  await page.click('.pk-wait-foot button.quiet');
  s = await till((x) => x.arr && !x.loading);
  check(!s.late && (await part(A)).state === 'ready', 'Try again wrote it');

  // 6. a damaged save is written again, and says so
  await home();
  const file = fs.readdirSync(partsDir).find((f) => f.startsWith(A) && /pianist/.test(f));
  fs.writeFileSync(path.join(partsDir, file), fs.readFileSync(path.join(partsDir, file)).subarray(0, 900));
  await play(B, 'guitar');
  await till((x) => x.song === B);
  await play(A);
  s = await till((x) => x.song === A && x.why);
  check(/damaged/.test(s.why), `a damaged save: “${s.why}”`);
  s = await till((x) => x.arr && !x.loading);
  check(!s.late, 'and it was written again');

  };
  if (PART !== 2) await partOne();
  if (PART !== 1) await partTwo();

  // 7. piano → guitar: nothing of it stays
  await play(A, 'guitar');
  await page.waitForTimeout(400);
  await home();
  await page.waitForTimeout(500);
  s = await look();
  check(!s.live && !s.card && !(await page.locator('.pk-ghost').count()), 'nothing of the scene is left after leaving');
  check(!errs.length, `no page errors (${errs.slice(0, 3).join(' | ')})`);
};
