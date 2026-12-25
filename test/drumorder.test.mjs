/** The order of things when you pick the drums: a chart someone made, if one fits; else, is the song split? If not, split
 *  it; then read the part, straight away.
 *  With the real drums (drumplay.js) and the real needStems (stage.js), on a pretend page.
 *  node --no-warnings test/drumorder.test.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// ---- a page with just enough on it
class Node_ extends EventTarget {}
class El extends Node_ {
  constructor(tag) {
    super();
    Object.assign(this, { tag, children: [], attrs: {}, dataset: {}, hidden: false, textContent: '', innerHTML: '', className: '', width: 1, height: 1 });
    this.style = { setProperty() {} };
    const on = new Set();
    this.classList = { add: (c) => on.add(c), remove: (c) => on.delete(c), toggle: (c, v) => (v ?? !on.has(c) ? on.add(c) : on.delete(c)), contains: (c) => on.has(c) };
  }
  setAttribute(k, v) { this.attrs[k] = v; if (k === 'hidden') this.hidden = true; }
  removeAttribute(k) { delete this.attrs[k]; }
  append(...c) { this.children.push(...c); }
  replaceChildren(...c) { this.children = c; }
  querySelector() { return this === document ? null : new El('i'); }
  querySelectorAll() { return []; }
  closest() { return null; }
  getElementById() { return new El('div'); }
  insertBefore(c) { this.children.push(c); }
  prepend(...c) { this.children.unshift(...c); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 1, height: 1, bottom: 1, right: 1 }; }
  getContext() { return new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 9 }) : () => {}), set: () => true }); }
  blur() {}
  focus() {}
  remove() {}
}
const kept = { 'stagehand.pick': '{"i":"drums","v":false}' };
globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => (kept[k] = String(v)), removeItem: (k) => delete kept[k] };
globalThis.Node = Node_;
globalThis.document = Object.assign(new El('document'), { documentElement: new El('html'), body: new El('body'), createElement: (t) => new El(t), createTextNode: (t) => Object.assign(new El('#'), { textContent: t }) });
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.requestAnimationFrame = () => 0;

// ---- the computer's side: the splitter and the reader
const did = [];
let splits = {}; // song → its split
let readNow = null; // finishes the reading
let engineIn = true;
let chart = null; // what's found online
const parts = {}; // the saved parts
globalThis.window = Object.assign(new EventTarget(), {
  stagehand: {
    app: { activity: async () => {} },
    pianoparts: { list: async () => Object.keys(parts).map((id) => ({ id, kind: 'drums', rev: parts[id].rev })), get: async (id) => parts[id] || null, put: async (id, kind, rev, value) => ((parts[id] = { rev, value }), did.push('saved')) },
    drumparts: { chart: async () => ({ part: chart, sure: true }), write: () => (did.push('read'), new Promise((r) => (readNow = () => r({ notes: [{ t: 1, p: 'snare', v: 0.8 }], seconds: 9 })))) },
    stems: { status: async (id) => splits[id] || { state: 'none' }, prioritize: async () => did.push('first in line') },
  },
});
const READY = { state: 'ready', stems: [{ name: 'drums', url: 'x.wav' }] };

// ---- the player, with the real needStems out of stage.js
const src = readFileSync(new URL('../src/renderer/js/stage.js', import.meta.url), 'utf8');
const body = /export (async function needStems[\s\S]*?\n})\n/.exec(src)[1];
const P = { song: null, token: 0, phase: 'ready', deciding: false, askedSplit: false, status: null };
const actions = {
  engineReady: async () => engineIn,
  requestStems: async ([id]) => {
    did.push(engineIn ? 'split' : 'offer the splitter');
    if (engineIn) (splits[id] = { state: 'queued' }), (P.status = splits[id]);
  },
};
const needStems = new Function('S', 'api', 'actions', 'noStems', 'renderStemsCall', `return ${body}`)(P, window.stagehand, actions, (s) => !!s.piece, () => {});
const engine = Object.assign(new EventTarget(), { playing: false, position: 0, duration: 60, sampleRate: 44100, speed: 1, mode: 'mix', pause() { this.playing = false; did.push('pause'); } });
let carded = null; // the splitter's own card is up for a song that's opening
const stage = {
  engine, needStems,
  toggle: () => ((engine.playing = !engine.playing), did.push(engine.playing ? 'play' : 'pause')),
  stems: () => [], trackIndex: () => -1, seek() {},
  loadInfo: () => ({ phase: P.phase, song: P.song, waiting: carded, coming: !carded && P.status && /queued|running/.test(P.status.state) ? P.status : null }),
};
// the kit's sounds and the unpacking of stems aren't needed here (and bring the whole player with them)
registerHooks({
  resolve: (to, from, next) => (to === './stemformat.js' ? { url: 'data:text/javascript,export const readStem = async () => ({ frames: 2, rate: 44100, l: [1, 2], r: [1, 2] });', shortCircuit: true } : to === './drumsound.js' ? { url: 'data:text/javascript,export const drumSound = { hit() {}, sounds: () => false, setOwn() {}, ownOf: () => null };', shortCircuit: true } : next(to, from)),
});
const { createDrums } = await import('../src/renderer/js/drumplay.js');
const THREE = await import('../src/renderer/vendor/three/three.module.min.js');
const drums = createDrums({ root: new El('div'), stage, R3: { scene: new THREE.Scene() }, HX: { on: false, grid: { set() {} }, owns: () => false }, beats: () => [] });
const S = drums.state;
const tick = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 1)); };
/** The split says how it's going, as the highway passes it on. */
const news = async (id, st) => {
  P.status = splits[id] = st;
  const i = stage.loadInfo();
  drums.split(i.waiting || i.coming || null, !!i.waiting);
  drums.frame(engine.position, engine.position, engine.playing);
  await tick();
};
const open = async (id, more = {}) => {
  did.length = 0;
  Object.assign(P, { song: { id, title: id }, token: P.token + 1, askedSplit: false, status: null, phase: 'ready', deciding: false }, more);
  engine.playing = false;
  drums.setSong(P.song);
  drums.setOpen(true);
};
const test = async (name, fn) => (await fn(), console.log(`ok   ${name}`));

await test('not split: it is split first, then read at once, and nothing says “no drum part”', async () => {
  await open('a');
  await tick();
  assert.deepEqual(did, ['split', 'first in line']);
  assert.ok(S.stemsFirst && S.coming && S.hold && !S.failed);
  await news('a', { state: 'running', progress: 0.4 });
  assert.equal(S.failed, '');
  await news('a', READY);
  assert.deepEqual(did.slice(2), ['read']);
  readNow();
  await tick();
  assert.equal(S.part.notes.length, 1);
  assert.ok(did.includes('saved') && !did.includes('pause'));
});
await test('split already: straight to reading, never split again', async () => {
  splits.b = READY;
  await open('b');
  await tick();
  assert.deepEqual(did, ['read']);
  readNow();
  await tick();
});
await test('picked while another instrument plays: the song waits for the whole part, then goes on by itself, once', async () => {
  drums.turn(false);
  await open('c');
  drums.turn(false);
  await tick();
  did.length = 0;
  Object.assign(P, { askedSplit: false, status: null });
  delete splits.c;
  engine.playing = true;
  drums.turn(true);
  await tick();
  await news('c', { state: 'running', progress: 0.5 });
  assert.ok(!engine.playing && S.hold && S.coming);
  await news('c', READY);
  readNow();
  await tick();
  assert.ok(engine.playing && S.part);
  assert.deepEqual(did, ['split', 'first in line', 'pause', 'read', 'saved', 'play']);
});
await test('“Play without the notes”: nothing stops the song after that', async () => {
  await open('g');
  await tick();
  Object.assign(S, { hold: false, held: false }); // (what the button does)
  engine.playing = true;
  did.length = 0;
  await news('g', { state: 'running', progress: 0.5 });
  await news('g', READY);
  drums.frame(1, 1, engine.playing);
  readNow();
  await tick();
  assert.ok(engine.playing && !did.includes('pause') && S.part);
});
await test('a song that is opening decides by itself; it starts once, when the part is there', async () => {
  await open('d', { phase: 'loading', deciding: true });
  await tick();
  assert.deepEqual(did, []);
  splits.d = carded = { state: 'running', progress: 0.1 };
  Object.assign(P, { phase: 'ready', deciding: false, askedSplit: true });
  await tick(90);
  assert.ok(S.stemsFirst && !S.coming && !S.failed); // (the splitter's own card is up)
  splits.d = READY;
  carded = null;
  drums.split(null);
  assert.ok(drums.holds()); // the player asks: may it start?
  await tick();
  assert.deepEqual(did, ['first in line', 'read']);
  readNow();
  await tick();
  assert.deepEqual(did.filter((x) => x === 'play' || x === 'pause'), ['play']);
});
await test('a split you stopped isn’t started again behind your back, only when you pick the drums or press Try again', async () => {
  await open('e');
  await tick();
  await news('e', { state: 'none' });
  assert.match(S.failed, /stopped/);
  assert.equal(did.filter((x) => x === 'split').length, 1);
  drums.turn(false);
  drums.turn(true);
  await tick();
  assert.equal(did.filter((x) => x === 'split').length, 2);
  assert.equal(S.failed, '');
});
await test('no splitter yet: it says so, and offers it only when you ask', async () => {
  engineIn = false;
  await open('f');
  await tick();
  assert.match(S.failed, /set up/);
  assert.deepEqual(did, []);
  drums.turn(false);
  drums.turn(true);
  await tick();
  assert.deepEqual(did, ['offer the splitter']);
  engineIn = true;
  await news('f', { state: 'queued' }); // set up: the split begins by itself
  assert.ok(!S.failed && S.coming);
});
await test('someone has charted it: that is the part, with nothing split or read', async () => {
  chart = { notes: [{ t: 1, p: 'kick', v: 0.7 }, { t: 2, p: 'snare', v: 0.7 }], seconds: 9, by: 'Someone', from: 'Chorus Encore', chart: true };
  await open('h');
  await tick();
  assert.deepEqual(did, ['saved']);
  assert.equal(S.part.notes.length, 2);
  assert.ok(!S.failed && !S.hold && !S.stemsFirst);
  did.length = 0;
  await open('h'); // the next time it's simply there
  await tick();
  assert.deepEqual(did, []);
  assert.equal(S.part.notes.length, 2);
});
await test('a song read before charts came first gets its chart, and keeps what was read', async () => {
  splits.b = READY;
  assert.equal(parts.b.value.asked, true); // (asked then, and there was none)
  delete parts.b.value.asked;
  await open('b');
  await tick();
  assert.deepEqual(did, ['saved']);
  assert.equal(S.part.notes.length, 2);
  assert.equal(parts.b.value.read.length, 1);
});
await test('no chart, asked once: a song that has its own part is not looked up again', async () => {
  chart = null;
  await open('c');
  await tick();
  assert.deepEqual(did, []);
  assert.equal(S.part.notes.length, 1);
});
await test('a chart found once is kept for good: the site gone, a newer Stagehand', async () => {
  chart = null; // (nothing to be had online any more)
  parts.h.rev = 0; // saved by an older version
  for (let i = 0; i < 2; i++) {
    await open('h');
    await tick();
    assert.deepEqual(did, i ? [] : ['saved']);
    assert.ok(S.part.notes.length === 2 && S.raw.chart);
  }
  const { REV } = await import('../src/renderer/js/drumplay.js');
  assert.equal(parts.h.rev, REV);
});
console.log('drumorder: all good');
process.exit(0);
