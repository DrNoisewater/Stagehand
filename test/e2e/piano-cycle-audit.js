/** Does leaving the piano leave anything running? Ten trips: open a song, piano, wait for its part, play, home, guitar.
 *   SH_AUDIT=test/e2e/piano-cycle-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>
 * CYCLES=10 trips (two songs, turn about), READ_MS=1500 how long the stand-in singer reader takes over a song
 * (the real one can't run here). Writes cycle.json: for each trip, how long the part took, how long the menu took to
 * answer a click, the waits between pictures, live loops, timers, workers, sound players, listeners and memory. */
const path = require('path');
const fs = require('fs');
module.exports = async ({ page, outDir, check }) => {
  const N = +process.env.CYCLES || 10;
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  // (the first-time timing check would stand in the way)
  await page.evaluate(() => localStorage.setItem('stagehand.highway', JSON.stringify({ ...JSON.parse(localStorage.getItem('stagehand.highway') || '{}'), syncChecked: true })));
  // NO_GHOST=1: the Ghost Piano's files can't be read (its cost, and the plain progress line in its place)
  if (process.env.NO_GHOST) await page.route('**/ghostpiano/**', (r) => r.abort());
  await page.reload();
  await page.waitForTimeout(3000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const metrics = async () => {
    await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
    const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    return { heapMB: +(m.JSHeapUsedSize / 1e6).toFixed(1), nodes: m.Nodes, listeners: m.JSEventListeners };
  };
  await page.evaluate(standIn, +process.env.READ_MS || 1500);
  const singer = await page.evaluate(async () => { const { api } = await import('./js/api.js'); try { api.singer.status = async () => ({ installed: true }); } catch (_) {} return !!(await api.singer.status().catch(() => ({}))).installed; });
  check(singer, 'the stand-in singer reader is there');
  for (let i = 0; i < 3 && (await page.locator('.modal').count()); i++) await page.keyboard.press('Escape');
  const ids = await page.evaluate(async () => {
    const { state } = await import('./js/store.js');
    return [...state.songs.values()].filter((s) => (s.arrangements || []).length).slice(0, 3).map((s) => s.id);
  });
  const watch = (ms) => page.evaluate((ms) => new Promise((done) => {
    const W = window.__alive;
    W.raf.clear();
    const gaps = [];
    let last = 0;
    const t0 = performance.now();
    const step = (t) => { if (last) gaps.push(t - last); last = t; if (performance.now() - t0 < ms) requestAnimationFrame(step); else {
      gaps.sort((a, b) => a - b);
      done({ mid: +gaps[gaps.length >> 1].toFixed(1), p95: +gaps[Math.floor(gaps.length * 0.95)].toFixed(1), worst: +gaps.at(-1).toFixed(1), frames: gaps.length, loops: [...W.raf].filter(([k, n]) => n > 8 && !/evaluate|eval at|<anonymous>/.test(k)).map(([k, n]) => `${k} ×${n}`) });
    } };
    requestAnimationFrame(step);
  }), ms);
  // PROFILE=1: where the page's time goes (making a part, sitting at home), the busiest functions first
  const profiled = async (name, run) => {
    if (!process.env.PROFILE) return run();
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
    await cdp.send('Profiler.start');
    const out = await run();
    const { profile } = await cdp.send('Profiler.stop');
    const self = new Map();
    const by = new Map(profile.nodes.map((n) => [n.id, n]));
    profile.samples.forEach((id, i) => {
      const f = by.get(id).callFrame;
      const k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`;
      self.set(k, (self.get(k) || 0) + (profile.timeDeltas[i] || 0) / 1000);
    });
    console.log(`PROFILE ${name} (${Math.round((profile.endTime - profile.startTime) / 1000)} ms)\n` + [...self].sort((a, b) => b[1] - a[1]).slice(0, 16).map(([k, v]) => `   ${v.toFixed(0)} ms  ${k}`).join('\n'));
    return out;
  };
  // the marks on <body> say what the page shows (showing.js)
  const marks = () => page.evaluate(() => [!!document.querySelector('body > .highway:not([hidden])'), document.body.classList.contains('hw-showing'), document.body.classList.contains('hw-whole')].join());
  const rows = [];
  const once = async (i) => {
    const id = ids[i % 2];
    const row = { trip: i + 1, song: i % 2 };
    const made = await profiled(`part ${i + 1}`, () => page.evaluate(async (id) => {
      const a = await import('./js/actions.js');
      const t0 = performance.now();
      a.playAs(id, 'piano').catch(() => {});
      for (;;) {
        await new Promise((r) => setTimeout(r, 15));
        const hw = document.querySelector('.highway').__hw;
        const K = hw.keys.state;
        if (K.song && K.song.id === id && K.arr && !K.loading) break;
        if (performance.now() - t0 > 40000) return { ms: -1 };
      }
      const { engine } = await import('./js/stage.js');
      const ready = performance.now() - t0;
      while (!engine.playing && performance.now() - t0 < ready + 4000) await new Promise((r) => setTimeout(r, 15));
      return { ms: Math.round(ready), times: document.querySelector('.highway').__hw.keys.state.times, play: Math.round(performance.now() - t0) };
    }, id));
    row.partMs = made.ms;
    row.playMs = made.play;
    row.steps = made.times;
    await page.waitForTimeout(700);
    row.marksUp = await marks();
    row.inPiano = await watch(1200);
    // home, and how long the menu takes to answer
    row.homeMs = await page.evaluate(async () => {
      const t0 = performance.now();
      document.querySelector('.hw-back').click();
      document.querySelector('.nav-section[data-page="play"]').click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return Math.round(performance.now() - t0);
    });
    // 4.62.1: with the song playing on, the list must not work out the whole page's look for every picture (it stuttered)
    await page.evaluate(async () => { const { engine } = await import('./js/stage.js'); engine.setLoop({ start: 2, end: 25 }); if (!engine.playing) await engine.play(); });
    await page.waitForTimeout(700);
    const style = async () => (await cdp.send('Performance.getMetrics')).metrics.find((x) => x.name === 'RecalcStyleDuration').value;
    const s0 = await style();
    row.homePlaying = await watch(2000);
    row.restyled = +(((await style()) - s0) / 2).toFixed(2); // (how much of the time)
    row.marks = await marks();
    await page.evaluate(async () => { const { engine } = await import('./js/stage.js'); engine.setLoop(null); engine.pause(); });
    await page.waitForTimeout(500);
    row.home = await profiled(`home ${i + 1}`, () => watch(1200));
    row.after = await page.evaluate(() => {
      const W = window.__alive;
      const t = {};
      for (const v of W.timers.values()) t[v.ms] = (t[v.ms] || 0) + 1;
      return { workers: [...W.workers].map((w) => w.__name), timers: W.timers.size, every: t, read: { ...W.read } };
    });
    Object.assign(row, await metrics());
    row.guitarMs = await page.evaluate(async (id) => {
      const a = await import('./js/actions.js');
      const t0 = performance.now();
      a.playAs(id, 'guitar').catch(() => {});
      for (;;) {
        await new Promise((r) => setTimeout(r, 15));
        const hw = document.querySelector('.highway').__hw;
        if (hw.open && !hw.keys.active && hw.tab && hw.song.id === id) break;
        if (performance.now() - t0 > 15000) return -1;
      }
      return Math.round(performance.now() - t0);
    }, id);
    await page.evaluate(() => document.querySelector('.hw-back').click());
    await page.waitForTimeout(200);
    rows.push(row);
    console.log(JSON.stringify(row));
  };
  // work left behind: start a part, go to another song straight away, twice; how long does the last one wait?
  const queue = await page.evaluate(async (list) => {
    const a = await import('./js/actions.js');
    const W = window.__alive;
    const before = { ...W.read };
    const K = () => document.querySelector('.highway').__hw.keys.state;
    const t0 = performance.now();
    const last = list.at(-1);
    for (const id of list) { a.playAs(id, 'piano').catch(() => {}); await new Promise((r) => setTimeout(r, 350)); }
    const t1 = performance.now();
    while (!(K().song && K().song.id === last && K().arr && !K().loading) && performance.now() - t0 < 25000) await new Promise((r) => setTimeout(r, 15));
    return { song: K().song && K().song.id === last, lastPartMs: Math.round(performance.now() - t1), read: { started: W.read.started - before.started, done: W.read.done - before.done, dropped: W.read.dropped - before.dropped } };
  }, ids);
  console.log('RAPID', JSON.stringify(queue));
  for (let i = 0; i < N; i++) await once(i);
  fs.writeFileSync(path.join(outDir, 'cycle.json'), JSON.stringify({ rows, queue, errs }, null, 1));
  check(!errs.length, `no page errors (${errs.slice(0, 3).join(' | ')})`);
  check(rows.every((r) => r.restyled < 0.3), `the list with a song playing: ${rows.map((r) => Math.round(r.restyled * 100)).join(', ')}% of the time goes on the page's look`);
  check(rows.every((r) => r.marksUp === 'true,true,true' && r.marks === 'false,false,false'), 'the page knows when the play screen is up');
  check(rows.every((r) => r.partMs > 0 && r.guitarMs > 0), 'every trip reached the piano part and the guitar');
};

/** Stand-ins on the page: a singer reader that takes READ ms, a piano, and a count of everything alive. */
function standIn(READ) {
  // count what's alive
  const W = (window.__alive = { workers: new Set(), timers: new Map(), raf: new Map(), read: { started: 0, done: 0, busy: 0, dropped: 0, tracks: 0, tracksDone: 0 } });
  const Real = window.Worker;
  const now = () => performance.now();
  let free = 0; // the stand-in reader does one job at a time, as the real one does
  class Reader extends EventTarget {
    constructor() { super(); this.jobs = new Set(); }
    set onmessage(f) { this.addEventListener('message', f); }
    set onerror(f) { this.addEventListener('error', f); }
    postMessage(m) {
      if (m.pace) return;
      if (m.stop) return void (this.jobs.delete(m.stop), W.read.dropped++, this.jobs.size || (free = now() + READ / 10)); // (it finishes the piece it's on)
      W.read.started++;
      if (m.wantTrack) W.read.tracks++;
      this.jobs.add(m.id);
      const start = (free = Math.max(now(), free));
      free = start + READ;
      const say = (data) => this.dead || this.dispatchEvent(new MessageEvent('message', { data }));
      const len = 3000;
      for (let i = 1; i <= 10; i++) setTimeout(() => {
        if (this.dead || !this.jobs.has(m.id)) { if (i === 1) free = Math.min(free, now()); return; }
        const midi = Float32Array.from({ length: 60 }, (_, k) => (k % 20 < 15 ? 62 + ((i + (k / 20 | 0)) * 2) % 12 : NaN));
        say({ id: m.id, progress: i / 10, piece: m.wantTrack ? { from: (i - 1) / 10, to: i / 10, midi } : undefined });
        if (i < 10) return;
        this.jobs.delete(m.id);
        W.read.done++;
        if (m.wantTrack) W.read.tracksDone++;
        say({ id: m.id, notes: [], line: null, by: 'model', track: { t0: 0, hop: 0.01, midi: new Float32Array(len).map((_, k) => (k % 40 < 30 ? 62 + ((k / 40) | 0) % 9 : NaN)), clear: new Float32Array(len).fill(0.9) } });
      }, start - now() + (READ * i) / 10);
    }
    terminate() { this.dead = true; free = 0; W.workers.delete(this); }
  }
  window.Worker = function (url, o) {
    const fake = /vocal-pitch-worker/.test(String(url));
    const w = fake ? new Reader() : new Real(url, o);
    w.__name = String(url).split('/').pop();
    W.workers.add(w);
    if (!fake) { const t = w.terminate.bind(w); w.terminate = () => (W.workers.delete(w), t()); }
    return w;
  };
  const si = window.setInterval.bind(window), ci = window.clearInterval.bind(window);
  window.setInterval = (f, ms, ...a) => { const id = si(f, ms, ...a); W.timers.set(id, { ms, at: (new Error().stack.split('\n')[2] || '').trim().slice(-60) }); return id; };
  window.clearInterval = (id) => (W.timers.delete(id), ci(id));
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => { const at = (new Error().stack.split('\n')[2] || '').replace(/^.*\/js\//, '').replace(/\)?$/, ''); W.raf.set(at, (W.raf.get(at) || 0) + 1); return raf(f); };
  const input = { id: 'k', name: 'Stage piano', state: 'connected', addEventListener() {}, removeEventListener() {} };
  navigator.requestMIDIAccess = async () => ({ inputs: new Map([['k', input]]), onstatechange: null });
}
module.exports.standIn = standIn;
