/**
 * The mixer on the play screen and the one instrument selector: real pages, a made-up song, pretend speakers and a
 * pretend piano. Two halves (PART=1 the selector, PART=2 the mixer), under a minute each: run them side by side.
 *   PART=1 SH_NO_PICS=1 SH_AUDIT=test/e2e/mixer-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <out>
 */
const { standIn } = require('./piano-cycle-audit.js');
module.exports = async ({ page, out }) => {
  let bad = 0;
  const ok = (yes, what, x = '') => (yes || bad++, console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${yes ? '' : ` ${JSON.stringify(x)}`}`));
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await page.evaluate(() => (localStorage.setItem('stagehand.highway', JSON.stringify({ syncChecked: true })), localStorage.removeItem('stagehand.pick'), localStorage.removeItem('stagehand.pianoSound')));
  // pretend speakers: the names Windows would give, one of them the piano itself
  await page.addInitScript(() => {
    const dev = (deviceId, label) => ({ kind: 'audiooutput', deviceId, label, groupId: '' });
    window.__outs = [dev('default', 'Default - Speakers (Realtek Audio)'), dev('spk', 'Speakers (Realtek Audio)'), dev('hp', 'Headphones (WH-1000XM4 Bluetooth)'), dev('pno', 'Speakers (Roland FP-30X)')];
    window.__sinks = [];
    navigator.mediaDevices.enumerateDevices = async () => [...window.__outs, { kind: 'audioinput', deviceId: 'mic', label: 'Microphone', groupId: '' }];
    AudioContext.prototype.setSinkId = async function (id) {
      if (typeof id === 'string' && id && !window.__outs.some((d) => d.deviceId === id)) throw new DOMException('gone', 'NotFoundError');
      this.__sink = typeof id === 'string' ? id : 'none';
    };
    const AC = window.AudioContext;
    window.__ctxs = [];
    window.AudioContext = class extends AC { constructor(o) { super(o); window.__ctxs.push([this, o]); } };
  });
  await page.reload();
  await page.waitForTimeout(2300);
  await page.evaluate(standIn, 300);
  await page.evaluate(async () => {
    const { api } = await import('./js/api.js');
    api.singer.status = async () => ({ installed: true });
    const { mic } = await import('./js/mic.js');
    mic.start = async () => true;
    mic.devices = async () => [{ id: '', label: 'Pretend' }];
    const { keyboard } = await import('./js/midi.js');
    const port = Object.assign(new EventTarget(), { id: 'p', name: 'Roland FP-30X MIDI 1', state: 'connected' });
    keyboard._access = async () => (keyboard.access = { inputs: new Map([['p', port]]) });
    window.__press = (midi, on = true, port2 = port) => port2.dispatchEvent(Object.assign(new Event('midimessage'), { data: [on ? 0x90 : 0x80, midi, on ? 96 : 0] }));
  });
  const wait = (ms) => page.waitForTimeout(ms);
  const at = () => page.evaluate(() => { const r = document.querySelector('.highway'); const H = r.__hw; return { inst: r.querySelector('.hw-inst').textContent, voice: r.querySelector('.hw-voices').hidden ? '' : r.querySelector('.hw-voice').textContent, keys: H.keys.active, sing: H.sing.active, only: H.sing.karaoke, song: H.song && H.song.id, pick: JSON.parse(localStorage.getItem('stagehand.pick') || '{}') }; });
  const choose = async (sel, label) => { await page.click(sel); await page.locator('.menu button', { hasText: label }).first().click(); await wait(350); };

  if (process.env.PART !== '2') await selector();
  if (process.env.PART !== '1') await mixer();
  ok(!errs.length, 'no page errors', errs);
  if (bad) process.exitCode = 1;

  // ---- the selector, from Songs to the play screen
  async function selector() {
  const id = await page.evaluate(async () => { const { state, setSelection, songModes } = await import('./js/store.js'); const s = [...state.songs.values()].find((x) => { const m = songModes(x); return m.lead && m.bass && m.words; }); document.querySelector('.nav-section[data-page="songs"]').click(); setSelection([s.id], { anchor: s.id, focus: s.id }); return s.id; });
  await wait(400);
  const det = () => page.evaluate(() => { const e = document.querySelector('.insp-pick'); return { play: e.querySelector('.glow-primary').textContent, line: e.querySelector('.pick-state').hidden ? '' : e.querySelector('.pick-state').textContent, lib: document.querySelector('#library .pick-inst').textContent, note: e.querySelector('.pick-note').hidden ? '' : e.querySelector('.pick-note').textContent }; });
  ok((await det()).play === 'Play Guitar', 'a song’s details: Play Guitar', await det());
  await choose('.insp-pick .pick-inst', 'Piano');
  let d = await det();
  ok(d.play === 'Play Piano' && /No arrangement yet/.test(d.line) && d.lib === 'Piano', 'Piano picked there: Play Piano, the arrangement’s state, and Songs shows it too', d);
  await page.click('.insp-pick .glow-primary');
  await page.waitForFunction(() => { const k = document.querySelector('.highway').__hw.keys.state; return k.arr && !k.loading; }, null, { timeout: 15000 });
  await page.evaluate(async () => { const st = await import('./js/stage.js'); if (!st.engine.playing) st.toggle(); });
  await wait(400);
  ok((await at()).keys, 'opened on the piano');
  await page.click('.hw-voice');
  await wait(400);
  let s = await at();
  ok(s.keys && s.sing && s.voice === 'Vocals on', 'vocals added beside the piano', s);
  await page.evaluate(async () => (await import('./js/stage.js')).seekTo(22));
  await wait(500);
  // nothing in the top bar runs into its neighbour or off the end
  const crowd = () => page.evaluate(() => { const b = [...document.querySelectorAll('.hw-top > *')].filter((e) => e.offsetWidth && !e.classList.contains('grow')).map((e) => [e.className, e.getBoundingClientRect(), e.scrollWidth - e.clientWidth]); const hit = []; b.forEach(([c, r], i) => { if (r.right > innerWidth + 1) hit.push(`${c} off the end`); if (i && r.left < b[i - 1][1].right - 1.5) hit.push(`${b[i - 1][0]} / ${c}`); }); return hit; });
  for (const [w, hh] of [[1920, 1080], [1600, 950], [1366, 768]]) {
    await page.setViewportSize({ width: w, height: hh });
    await wait(200);
    const c = await crowd();
    ok(!c.length, `the top bar fits at ${w} (piano, with vocals)`, c);
  }
  await page.setViewportSize({ width: 1600, height: 950 });
  if (out) await page.screenshot({ path: `${out}/piano-and-vocals.png` });
  await page.click('.hw-voice');
  await choose('.hw-inst', 'Lead');
  s = await at();
  ok(!s.keys && !s.sing && s.inst === 'Lead guitar' && s.song === id && s.pick.i === 'lead', 'piano straight to guitar, same song, no singing on the way', s);
  ok(!(await crowd()).length, 'the top bar fits on the guitar', await crowd());
  await page.click('.hw-voice');
  await choose('.hw-inst', 'Bass');
  s = await at();
  ok(s.inst === 'Bass' && s.sing, 'bass, still singing', s);
  await choose('.hw-inst', 'Vocals only');
  s = await at();
  ok(s.only && s.inst === 'Vocals only', 'only the words', s);
  await choose('.hw-inst', 'Piano');
  s = await at();
  ok(s.keys && s.sing && !s.only, 'back to the piano, singing as before', s);
  await page.click('.hw-back');
  }

  // ---- the mixer
  async function mixer() {
  await page.evaluate(async () => { const { state } = await import('./js/store.js'); (await import('./js/playmodes.js')).runMode([...state.songs.values()][0].id, 'piano'); });
  await page.waitForFunction(() => { const h = document.querySelector('.highway'); return h && h.__hw.keys.state.arr && !h.__hw.keys.state.loading; }, null, { timeout: 15000 });
  await page.evaluate(async () => { const st = await import('./js/stage.js'); if (!st.engine.playing) st.toggle(); });
  await page.click('.hw-mixer-chip');
  await page.click('.hw-mixer .mx-speakers .mx-fold'); // (the pickers are folded away)
  await wait(400);
  const mx = () => page.evaluate(() => { const q = (x) => document.querySelector(`.hw-mixer ${x}`); const t = (x) => (q(x) && q(x).offsetParent !== null ? q(x).textContent.trim() : ''); return { song: t('.mx-song-out .mx-out'), songNote: t('.mx-speakers > .mx-note'), you: t('.mx-you-out .mx-out'), youNote: t('.mx-you .mx-note'), keys: t('.mx-keys'), head: t('.mx-you .mx-head b'), level: !!t('.mx-you .mx-num'), bal: t('.mx-balance') }; });
  // the guitar's cable is in too: its sound engine has the speakers to itself, or shares them
  let m = await mx();
  ok(m.song === 'Test speakers', 'the song goes out with the guitar’s sound engine: its speakers’ name', m);
  await page.evaluate(() => window.__outs.push({ kind: 'audiooutput', deviceId: 'rig', label: 'Test speakers', groupId: '' }));
  const both = (alone) => page.evaluate(async (alone) => { const { pianoSound } = await import('./js/pianosound.js'); const { engine } = await import('./js/stage.js'); if (!pianoSound.on) await pianoSound.setOn(true); engine.nativeUp('Test speakers', alone); await new Promise((r) => setTimeout(r, 300)); pianoSound._path(); await pianoSound.ready(); const P = pianoSound._path(); document.querySelector('.hw-mixer').hidden || document.querySelector('.highway').__hw.mixer.paint(); await new Promise((r) => setTimeout(r, 200)); return { quick: P === pianoSound.paths.live, sink: P.ctx.__sink, ms: pianoSound.delayMs }; }, alone);
  let g = await both(true);
  m = await mx();
  ok(!g.quick && /to itself/.test(m.youNote) && /Let them share/.test(m.youNote), 'guitar’s engine alone on the speakers: the piano goes through it, the mixer says it’s late and offers to share', { g, m });
  const g2 = await both(false);
  m = await mx();
  ok(g2.quick && g2.sink === 'rig' && g2.ms <= g.ms - 60 && !/to itself/.test(m.youNote), 'shared: the piano takes its own quick path to the same speakers', { g, g2, m });
  console.log(`     piano heard after: ${g.ms} ms through the guitar’s engine, ${g2.ms} ms on its own path (this machine’s pretend speakers)`);
  // no guitar: the usual Windows output
  await page.evaluate(async () => { const { pianoSound } = await import('./js/pianosound.js'); const { rig } = await import('./js/rig.js'); rig.auto = false; await rig.stop(); await pianoSound.setOn(false); });
  await wait(700);
  m = await mx();
  ok(m.song === 'Speakers (Realtek Audio)', 'the song: the real name of its speakers', m);
  ok(!m.you && !m.level && /own volume knob/.test(m.youNote), 'the piano makes its own sound: no volume to turn here, and it says why', m);
  await page.locator('.mx-from button', { hasText: 'Stagehand' }).click();
  await wait(500);
  m = await mx();
  ok(/same as the song/.test(m.you) && /every note twice/.test(m.youNote), 'Stagehand makes it: where, and what to do about double notes', m);
  const press = await page.evaluate(async () => { const { pianoSound } = await import('./js/pianosound.js'); await pianoSound.ready(); let n = 0; const was = pianoSound._farVoice; const on = pianoSound.noteOn; pianoSound.noteOn = function (...a) { n++; return on.apply(this, a); }; window.__press(60); await new Promise((r) => setTimeout(r, 250)); const lv = pianoSound.level(); const v = pianoSound.voices.size; window.__press(60, false); delete pianoSound.noteOn; return { n, v, lv, ms: pianoSound.delayMs }; });
  ok(press.n === 1 && press.v === 1, 'one key, one note', press);
  m = await mx();
  ok(/Roland FP-30X.*C4/.test(m.keys), 'the keys coming in by USB, told apart from the sound', m);
  const sinks = () => page.evaluate(async () => { const { pianoSound } = await import('./js/pianosound.js'); const { engine } = await import('./js/stage.js'); return { piano: pianoSound.paths.live && pianoSound.paths.live.ctx.__sink, song: engine.ctx.__sink, songWant: engine.sinkId }; });
  await choose('.mx-song-out .mx-out', 'Your piano’s speakers');
  let k = await sinks();
  m = await mx();
  ok(k.song === 'pno' && k.piano === 'pno', 'the song on the piano’s speakers, the piano follows', k);
  await choose('.mx-you-out .mx-out', 'WH-1000XM4');
  await wait(200);
  k = await sinks();
  m = await mx();
  ok(k.song === 'pno' && k.piano === 'hp' && /Bluetooth/.test(m.youNote), 'the piano on headphones of its own, with a word about Bluetooth', { k, m });
  if (out) await page.screenshot({ path: `${out}/mixer.png`, clip: { x: 900, y: 0, width: 700, height: 620 } });
  // both pulled out, then back
  await page.evaluate(() => { window.__all = window.__outs; window.__outs = window.__outs.filter((x) => x.deviceId !== 'hp' && x.deviceId !== 'pno'); navigator.mediaDevices.dispatchEvent(new Event('devicechange')); });
  await wait(2000);
  k = await sinks();
  m = await mx();
  ok(k.song === '' && k.piano === '' && /Roland FP-30X\).*isn’t there now/.test(m.songNote) && /WH-1000XM4.*isn’t there now/.test(m.youNote), 'unplugged: both play on, and it says where and why', { k, m });
  await page.evaluate(() => { window.__outs = window.__all; navigator.mediaDevices.dispatchEvent(new Event('devicechange')); });
  await wait(2000);
  k = await sinks();
  ok(k.song === 'pno' && k.piano === 'hp', 'plugged in again: both go back', k);
  const lv = await page.evaluate(async () => { const { pianoSound } = await import('./js/pianosound.js'); const { songLevel } = await import('./js/stage.js'); const set = (q, v) => { const e = document.querySelector(q); e.value = v; e.dispatchEvent(new Event('input')); }; set('.mx-song .mx-level', '0.4'); set('.mx-you .mx-level', '0.6'); document.querySelector('.mx-you .mx-mute').click(); const a = [songLevel(), pianoSound.volume, pianoSound.muted]; document.querySelector('.mx-you .mx-mute').click(); return [...a, pianoSound.muted]; });
  ok(lv[0] === 0.4 && lv[1] === 0.6 && lv[2] === true && lv[3] === false, 'two levels of their own, and a mute that comes back', lv);
  await choose('.hw-inst', 'Lead');
  await wait(300);
  m = await mx();
  ok(m.head === 'Your guitar', 'on the guitar the same panel has the guitar', m);
  await page.click('.hw-mixer .mx-x');
  ok(await page.locator('.hw-mixer').isHidden(), 'closed again');
  }
};
