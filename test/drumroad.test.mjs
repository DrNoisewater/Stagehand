/** The drums' road, drawn with made-up notes over a song whose tempo swings wildly (as in a drum solo): one speed from
 *  start to end, seen from the guitar's place, and nothing drawn with a bad number.
 *  node --no-warnings test/drumroad.test.mjs */
import assert from 'node:assert/strict';
import * as THREE from '../src/renderer/vendor/three/three.module.min.js';
const ctx = new Proxy({}, { get: (t, k) => (k === 'measureText' ? (s) => ({ width: String(s).length * 20 }) : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
const { createDrumRoad, ZF } = await import('../src/renderer/js/drumroad.js');
const lv = await import('../src/renderer/js/drumlevels.js');
const h3 = await import('../src/renderer/js/highway3d.js');
const bad = []; let quads = 0; const zsSeen = new Set();
const chk = (w, a) => { quads++; for (const x of a.flat(3)) if (typeof x === 'number' && !Number.isFinite(x)) bad.push(w); if (a.some((x) => x === undefined && w !== 'halo')) bad.push(w + ':undefined'); };
const layer = () => new Proxy({}, { get: (_, k) => (...a) => chk(String(k), a) });
const L = { floor: layer(), soft: layer(), glow: layer(), solid: layer(), alpha: layer() };
let cam = null, W = 1920, H = 1080;
const R3 = { scene: new THREE.Scene(), L, begin() {}, render() {}, mute() {},
  setCamera(pos, look, fov, dx, dy) { const c = new THREE.PerspectiveCamera(fov, W / H, .05, 400); c.position.set(pos[0], pos[1], -pos[2]); c.lookAt(look[0], look[1], -look[2]); c.updateMatrixWorld(); c.updateProjectionMatrix(); cam = { c, dy }; },
  project(x, y, z) { const v = new THREE.Vector3(x, y, -z).applyMatrix4(cam.c.matrixWorldInverse); const F = H / 2 / Math.tan(cam.c.fov * Math.PI / 360); const d = -v.z; return [W / 2 + F * v.x / d, H / 2 - F * v.y / d + cam.dy, F / d, d > .05]; },
  text: { image: () => ({ w: 40, h: 40 }), quad: (...a) => chk('text', a), line: (...a) => chk('line', a) } };
for (const on of [false, true]) {
  const HX = { on, owns: () => on, grid: { set() {} }, begin: (f) => zsSeen.add(f.zs), end() {}, lane() {}, beat() {}, hit: (...a) => chk('hxhit', a), hide() {}, style: on ? { onHit() {} } : null };
  const r = createDrumRoad({ R3, HX });
  const pal = { laneB: '#101010', laneA: '#202020', laneMid: '#303030', laneLine: '#404040', rail: '#50e8ff', railHot: '#ff9a3c' };
  const notes = [], beats = []; let bt = 0;
  for (let i = 0; i < 400; i++) { beats.push({ t: bt, m: i % 4 ? -1 : i / 4 }); bt += 0.3 + 1.2 * (0.5 + 0.5 * Math.sin(i / 5)) ** 2; }
  for (let i = 0; i < 1200; i++) notes.push({ t: i * 0.125 + 1, p: ['kick', 'hat', 'snare', 'crash', 'tom1', 'floor', 'ride'][i % 7], v: .3 + (i % 8) / 10, open: i % 14 === 1 ? .4 : 0 });
  const song = lv.makeSong(notes, beats, 160); const P = lv.setPart(song, 4, 'all');
  for (const [w, h] of [[1920, 1080], [1280, 720], [2560, 1080], [900, 1000]]) {
    W = w; H = h; r.size(w, h); r.camera(0);
    const y = (z) => Math.round(R3.project(0, 0, z)[1] / h * 100), x = Math.round(R3.project(-4.06, 0, -1.3)[0] / w * 100);
    const by = w > h ? 2 : 6; // (a narrow window moves back a little, so the whole road fits)
    assert.ok(Math.abs(y(5000) - 33) <= by && Math.abs(y(0) - 83) <= by && x > 0, `${w}x${h}: horizon ${y(5000)}%, line ${y(0)}%, left edge ${x}%`);
  }
  W = 1920; H = 1080; r.size(W, H);
  for (const theme of ['classic', 'inferno']) for (const feel of ['subtle', 'clear', 'big']) {
    r.look({ pal, theme, fxK: 1, motion: true }); r.feel = feel;
    for (let f = 0; f < 90; f++) {
      const t = 20 + f / 60, now = 100 + f / 60; r.camera();
      if (f % 6 === 0) for (const p of ['kick', 'snare', 'crash', 'tom1', 'hat']) r.hit(p, .3 + (f % 5) / 6, now, f % 12 === 0, { mine: f % 4 === 0, dead: f % 8 === 0 });
      const before = quads;
      r.draw({ t, now, pulse: .5, heat: .5, clock: P.clock, notes: P.notes, use: (i, s) => P.use.has(`${r.lanes[i].id}|${s}`), fills: P.showFills, rolls: P.rolls, bars: P.bars, count: true, names: true, hands: true, keys: { snare: 'D' }, words: [{ text: 'late', lane: 1, at: now - .1, color: '#fff' }], state: () => ({ hit: false, miss: false }) });
      globalThis.most = Math.max(globalThis.most || 0, quads - before);
    }
  }
  assert.deepEqual([...new Set(bad)], [], on ? 'HD style' : 'plain');
}
assert.deepEqual([...zsSeen], [ZF / 4]);
console.log('drumroad: all good');
