// The headset's real pictures, one after another, with no headset: createStage as the Quest app starts it, in a pretend
// session, with controllers, then hands, on guitar, piano and drums, and every button of every page pressed. Nothing is
// looked at: it fails when anything throws, or when something is left stuck or empty. (4.65.0: every picture threw as soon as a controller was there, and the
// other headset tests all passed, because none of them ever drew one.)
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';

// (only what went wrong and where: not the line of the packed 3D library it was in)
for (const how of ['uncaughtException', 'unhandledRejection']) process.on(how, (e) => (console.error(e.stack || e), process.exit(1)));

// ------------------------------------------------ a browser, as little of one as it takes --
let clock = 1000; // ms: the pictures' own time, so nothing here waits
performance.now = () => clock;
const nothing = () => {};
/** An element or a drawing context: what isn't said here does nothing. */
const stub = (more = {}, answer = () => undefined) => new Proxy(more, { get: (o, k) => (k in o ? o[k] : k === 'then' ? undefined : answer(k)), set: (o, k, v) => ((o[k] = v), true) });

// what the Quest app's 2D pictures can do (its runtime's own list): anything else throws here too
const INK = 'save restore scale rotate translate transform setTransform resetTransform beginPath closePath moveTo lineTo quadraticCurveTo bezierCurveTo arc arcTo ellipse rect roundRect fill stroke clip fillRect strokeRect clearRect fillText strokeText drawImage putImageData setLineDash'.split(' ');
const said = new Set(); // every word drawn
const ink = (canvas) => ({
  canvas,
  ...Object.fromEntries(INK.map((k) => [k, nothing])),
  fillText: (t) => void said.add(String(t)),
  measureText: (t) => ({ width: String(t).length * 10 }),
  createLinearGradient: () => ({ addColorStop: nothing }),
  createRadialGradient: () => ({ addColorStop: nothing }),
  getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
});
const NUMBERS = { VERSION: 'WebGL 2.0', SHADING_LANGUAGE_VERSION: 'WebGL GLSL ES 3.00', VIEWPORT: [0, 0, 800, 600], SCISSOR_BOX: [0, 0, 800, 600], ACTIVE_UNIFORMS: 0, ACTIVE_ATTRIBUTES: 0 };
const glNames = new Map(); // a name's number, and back
const glKey = (k) => (glNames.has(k) || glNames.set(k, glNames.size + 1).set(glNames.size, k), glNames.get(k));
const webgl = (canvas) =>
  stub(
    {
      canvas,
      drawingBufferWidth: 800,
      drawingBufferHeight: 600,
      getParameter: (n) => NUMBERS[glNames.get(n)] ?? 4096,
      getProgramParameter: (_, n) => NUMBERS[glNames.get(n)] ?? true,
      getContextAttributes: () => ({ alpha: true, depth: true, stencil: false, antialias: true }),
      getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
      getSupportedExtensions: () => [],
      getExtension: () => null,
      checkFramebufferStatus: () => glKey('FRAMEBUFFER_COMPLETE'),
      makeXRCompatible: async () => {},
      getProgramInfoLog: () => '',
      getShaderInfoLog: () => '',
    },
    (k) => (typeof k === 'symbol' ? undefined : /^[A-Z][A-Z0-9_]*$/.test(k) ? glKey(k) : /^create/.test(k) ? () => ({}) : nothing)
  );
function element(tag) {
  const on = new EventTarget();
  const el = { tagName: tag.toUpperCase(), style: {}, width: 300, height: 150, clientWidth: 800, clientHeight: 600, addEventListener: on.addEventListener.bind(on), removeEventListener: on.removeEventListener.bind(on), dispatchEvent: on.dispatchEvent.bind(on), getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
  if (tag === 'canvas') el.getContext = (kind) => (el.ctx ??= kind === '2d' ? ink(el) : webgl(el));
  return el;
}
const kept = new Map();
const set = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
set('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) });
set('document', { createElement: element, createElementNS: (_, t) => element(t), fonts: { load: async () => [] } });
set('window', globalThis);
set('self', globalThis);
set('location', { href: 'http://stagehand.test/' });
set('innerWidth', 800);
set('innerHeight', 600);
const page = new EventTarget();
for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) set(k, page[k].bind(page));
set('requestAnimationFrame', () => 0);
set('cancelAnimationFrame', nothing);
set('Image', class extends EventTarget {});

registerHooks({
  resolve: (to, from, next) => next(to.startsWith('/three/') ? new URL(`../src/renderer/vendor/three/${to.slice(7)}`, import.meta.url).href : to.startsWith('/sound/') ? new URL(`../src/renderer/js/${to.slice(7)}`, import.meta.url).href : to, from),
});
const THREE = await import('../src/renderer/vendor/three/three.module.min.js');
const { createStage } = await import('../src/companion/vr.js');
const { prepChart, Marks } = await import('../src/companion/chart.js');
const { JOINTS, pretendHand } = await import('../src/companion/handpose.js');

// --------------------------------------------------------------------- a headset --
/** A place in the room, as the headset gives them. */
function placed(p, q = [0, 0, 0, 1]) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion(...q), new THREE.Vector3(1, 1, 1));
  return { position: { x: p[0], y: p[1], z: p[2], w: 1 }, orientation: { x: q[0], y: q[1], z: q[2], w: q[3] }, matrix: new Float32Array(m.elements), inverse: { matrix: new Float32Array(m.invert().elements) } };
}
set('XRRigidTransform', class { constructor(p, q) { Object.assign(this, placed([p.x, p.y, p.z], [q.x, q.y, q.z, q.w])); } });
set('XRWebGLLayer', class { constructor() { Object.assign(this, { framebuffer: null, framebufferWidth: 800, framebufferHeight: 600 }); } getViewport() { return { x: 0, y: 0, width: 400, height: 600 }; } });
class Session extends EventTarget {
  constructor() {
    super();
    Object.assign(this, { renderState: {}, inputSources: [], visibilityState: 'visible', enabledFeatures: ['hand-tracking', 'anchors'], supportedFrameRates: [72, 90, 120], next: [] });
  }
  updateRenderState(o) { Object.assign(this.renderState, o); }
  async requestReferenceSpace() { return (this.space ??= new EventTarget()); }
  async updateTargetFrameRate() {}
  requestAnimationFrame(f) { return this.next.push(f); }
  cancelAnimationFrame() {}
  async restorePersistentAnchor() { return { anchorSpace: {}, delete: nothing }; }
  async deletePersistentAnchor() {}
  async end() { this.tell('end'); }
  tell(type, more = {}) { this.dispatchEvent(Object.assign(new Event(type), more)); }
}
const look = new THREE.PerspectiveCamera(90, 1, 0.05, 100).projectionMatrix.elements;
let session = null;
let head = [0, 1.6, 0];
let turned = [0, 0, 0, 1]; // which way it looks
let knows = true; // it can see the room
set('XRFrame', class {});
set('navigator', { xr: { isSessionSupported: async () => true, requestSession: async () => (session = new Session()) }, userAgent: 'test' });
const frame = {
  predictedDisplayTime: 0,
  get session() { return session; },
  getViewerPose: () => ({ transform: placed(head, turned), emulatedPosition: !knows, views: ['left', 'right'].map((eye, i) => ({ eye, projectionMatrix: new Float32Array(look), transform: placed([head[0] + (i ? 0.03 : -0.03), head[1], head[2]]) })) }),
  getPose: (space) => (space.at ? { transform: placed(space.at, space.turn), emulatedPosition: false } : null),
  getJointPose: (joint) => ({ transform: placed(joint.at), radius: 0.008 }),
  createAnchor: async (at) => ({ anchorSpace: { at: [at.position.x, at.position.y, at.position.z] }, delete: nothing, requestPersistentHandle: async () => 'spot' }),
};
const button = () => ({ pressed: false, touched: false, value: 0 });
const aimed = { at: [0, 1.3, -0.2], turn: [0, 0, 0, 1] };
const controller = (side) => ({ handedness: side, targetRayMode: 'tracked-pointer', profiles: ['meta-quest-touch-plus'], targetRaySpace: { ...aimed }, gripSpace: { ...aimed }, gamepad: { buttons: Array.from({ length: 7 }, button), axes: [0, 0, 0, 0], hapticActuators: [{ pulse: async () => true }] } });
function hand(side) {
  const joints = new Map(JOINTS.map((jointName) => [jointName, { jointName, at: [0, 1.2, -0.3] }]));
  return { handedness: side, targetRayMode: 'tracked-pointer', profiles: ['generic-hand'], targetRaySpace: { ...aimed }, gripSpace: { ...aimed }, hand: joints };
}
/** What's in your hands from now on: controllers, bare hands, or nothing. */
function holding(...sources) {
  const removed = session.inputSources;
  session.inputSources = sources;
  session.tell('inputsourceschange', { removed, added: sources });
}
const pose = (source, o) => pretendHand(source.handedness, o).forEach((v, i) => (source.hand.get(JOINTS[(i / 3) | 0]).at[i % 3] = v));

// ------------------------------------------------------------ the computer, and what it sends --
const song = { id: 's1', title: 'Made-up Riff', artist: 'The Testers', length: 60 };
const songs = Array.from({ length: 30 }, (_, i) => ({ ...song, id: `s${i}`, title: `Song ${i}`, parts: ['lead', 'bass'] }));
const every = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const targets = every(80, (i) => ({ i, t: 1 + i * 0.4, k: i % 5 ? 'n' : 'c', c: i % 5 ? undefined : 'Em', d: 0, n: i % 5 ? [[i % 6, i % 12, i % 4 ? 0 : 0.6, i % 7 ? 0 : 1]] : [[0, 0, 0, 0], [1, 2, 0, 0], [2, 2, 0, 0]] }));
const lyrics = [[[1, 0.5, 'Oh '], [2, 0.5, 'yeah']]];
const guitar = prepChart({ song: 's1', part: 'lead', strings: 6, lowTop: true, venue: 'warehouse', length: 60, targets, beats: every(120, (i) => [i * 0.5, i % 4 ? -1 : i / 4]), anchors: [[0, 9, 1, 4], [9, 60, 5, 4]], sections: [['Verse', 0, 60]] });
const pianoPart = { key: 'k', lo: 21, hi: 108, level: 'hard', opts: { level: 'hard', hands: 'both', arranger: 'pianist', wait: false, names: true, size: '88', volume: 0.8, lows: 0, highs: 0 }, writing: false, notes: every(80, (k) => [1 + k * 0.4, 0.4, 48 + ((k * 5) % 30), k % 2, 80]), keyboard: true, bars: [0, 2, 4], chords: [[1, 'D'], [3, 'G']], words: [[1, 'oh'], [2, 'yeah']], pedals: [], colours: { L: '#4aa3ff', R: '#ff9a3c', rainbow: false }, name: 'D major' };
const drumPart = { key: 'd', opts: { level: 'hard', limbs: 'all', read: true, hands: true }, writing: false, notes: every(200, (k) => [1 + k * 0.125, k % 8, 0.3 + (k % 4) * 0.2, k % 8 === 1 && k % 3 === 0 ? 0.3 : 0, ['R', 'L', ''][k % 3]]), bars: every(30, (i) => [i * 2, 4]), rolls: [[3, 4, 2, 8], [5, 6, 7, 8]], groove: [[1, 3, 0, 0, 0], [3, 5, 1, 0, 2], [5, 6, 0, 1, 0]], lanes: [[0, 4, 0b1010], [4, 9, 0b1111111]] };
const sing = { notes: every(60, (k) => [1 + k * 0.5, 0.4, k % 7 ? 57 + (k % 9) : null, k]), level: 'easy', levels: [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']], key: '2 half steps lower', room: 1.5, karaoke: false };
const singing = (more) => ({ ...more, lyrics, sing, canSing: true, singOn: true });
const aside = (more) => ({ song: 's1', aside: true, lyrics: [], piano: null, drums: null, ...more });
let chart = null;
let state = null;
let waits = null;
const sent = [];
const marks = new Marks();
/** The song on the computer now. Its notes light up and go by as the pictures come. */
const now = (more = {}) => (state = { type: 'state', song, pos: 0, playing: false, speed: 1, at: clock, phase: 'ready', partId: 'p', lag: 0, ...state, ...more });

const stage = createStage({
  canvas: element('canvas'),
  getState: () => state,
  getChart: () => chart,
  getSongs: () => songs,
  getSheets: () => [{ id: 'piece:x', title: 'Für Elise', artist: 'Beethoven', length: 100 }],
  getParts: () => ({ song: 's1', list: [{ id: 'p', type: 'lead', tuning: 'E standard' }, { id: 'q', type: 'bass', tuning: 'E standard' }] }),
  arOk: () => true,
  marks,
  pcNow: () => clock,
  send: (m) => sent.push(m),
  onExit: nothing,
  app: true,
  waiting: () => waits,
});
stage.start();

/** So many pictures, as the headset asks for them. */
function pictures(n, each) {
  for (let i = 0; i < n; i++) {
    clock += 1000 / 72;
    frame.predictedDisplayTime = clock + 20;
    head = [0.01 * Math.sin(clock / 300), 1.6, 0];
    if (each) each(i / n, i);
    const due = session.next.splice(0);
    assert.ok(due.length, 'the headset’s pictures have stopped');
    for (const f of due) f(clock, frame);
  }
}
const settle = () => new Promise((r) => setImmediate(r));
const test = async (name, fn) => {
  await fn();
  await settle();
  console.log(`ok   ${name}`);
};

/** Everything your hands can do while the song goes on. */
function play(held) {
  pictures(20);
  now({ playing: true, pos: 0.5, at: clock });
  marks.heard([[0, 0]], clock); // (it can still come in as the song goes over to piano or drums)
  marks.apply({ ev: [[0, 1], [1, 0], [2, 1]], hits: 2, judged: 3, streak: 12, best: 12 });
  // swinging up and down at what's in front of you
  pictures(150, (k, i) => {
    const up = 1.05 + 0.25 * Math.sin(i / 3);
    for (const [j, s] of held.entries()) {
      const at = [(j ? 0.2 : -0.2) + 0.1 * Math.sin(i / 11), up, -0.25];
      if (s.hand) pose(s, { wrist: at, point: [0, -0.3, -1], pointing: i % 40 < 20, curl: i % 40 < 20 ? 0.2 : 1 });
      else (s.targetRaySpace.at = at), (s.gripSpace.at = at);
    }
    if (i % 25 === 5) for (const s of held) for (const what of ['selectstart', 'squeezestart', 'selectend', 'squeezeend']) session.tell(what, { inputSource: s, frame });
    if (i % 30 === 9) stage.pianoKey({ on: true, m: 60 + (i % 7), v: 80, at: clock }), stage.drumHit({ p: ['snare', 'kick', 'hat', 'ride'][i % 4], v: 0.8, at: clock });
    if (i === 60) now({ pos: 20, at: clock }); // (a jump)
  });
  now({ playing: false, pos: 22 });
  pictures(10);
}
/** Every page, and every button on it. */
function pressAll() {
  for (const tab of ['songs', 'play', 'piano', 'drums', 'place', 'view']) {
    stage.menu.open(tab);
    pictures(2);
    const ids = stage.menu.buttons().filter((b) => !b.off && !['label', 'value', 'pic'].includes(b.kind)).map((b) => b.id);
    assert.ok(ids.length > 8, `the ${tab} page is empty`);
    for (const id of ids) {
      if (id === 'exit' || id === 'close') continue;
      stage.menu.open(tab);
      stage.press(id);
      pictures(2);
      // (and one further in: a card it brought up)
      if (stage.menu.model.card) for (const b of stage.menu.buttons().filter((x) => !x.off && !['label', 'value', 'pic'].includes(x.kind))) stage.press(b.id), pictures(1);
    }
  }
  stage.menu.close();
  pictures(2);
}

now();
await stage.enter('vr');
await settle();
const SETS = { 'a guitar': () => guitar, 'a guitar song with words': () => ({ ...guitar, lyrics }), 'a piano': () => aside({ piano: pianoPart }), drums: () => aside({ drums: drumPart }), 'nothing (no notes yet)': () => null, 'singing with a guitar': () => singing(guitar), 'singing with a piano': () => singing(aside({ piano: pianoPart })), 'singing with drums': () => singing(aside({ drums: drumPart })), karaoke: () => ({ ...singing(aside({})), sing: { ...sing, karaoke: true } }) };
let runs = 0;
for (const [name, make] of Object.entries(SETS)) {
  for (const [with_, kind] of [['controllers', controller], ['hands', hand]]) {
    await test(`${name}, with ${with_}`, () => {
      kept.clear();
      marks.clear();
      now({ song, pos: 0, playing: false, kit: undefined });
      chart = make();
      const voiced = !!(chart && chart.sing);
      state.sing = voiced ? { v: 62, ok: true, lines: ++runs, of: 30, streak: 5, acc: 0.6, ev: [] } : undefined;
      if (voiced) marks.sing({ reset: true, ev: [[0, 1], [1, 0]] });
      said.clear();
      const held = [kind('left'), kind('right')];
      holding(...held);
      play(held);
      pressAll();
      if (voiced) assert.ok([...said].some((t) => t.startsWith('Vocals')), 'the singing lane was never drawn');
      // one goes away, then both
      holding(held[1]);
      pictures(3);
      holding();
      pictures(3);
    });
  }
}

await test('the tune or a piano part being made: a card that says how it’s going', () => {
  for (const [what, prep] of [[guitar, { what: 'sing', says: 'Listening to the singer', share: 0.4, left: 'about 20 s left', holds: true }], [singing(guitar), { what: 'sing', says: 'Warming up', share: null, left: '', holds: false }], [aside({ piano: { ...pianoPart, writing: true, notes: [] } }), { what: 'piano', title: 'Creating your piano part', says: 'Writing it', share: null, left: '' }], [aside({}), { what: 'piano', title: 'Creating your piano part', says: 'Splitting the song', share: 0.2, left: '' }]]) {
    said.clear();
    now({ song, pos: 0, playing: false, sing: undefined, prep });
    chart = what;
    pictures(20);
    if (prep.holds || prep.what === 'piano') assert.ok([...said].some((t) => t.includes(prep.says)), [...said].join(' | '));
  }
  state.prep = undefined;
  chart = guitar;
  pictures(5);
});

// ----------------------------------------------------- the computer goes on to something else --
const onDrums = (more = {}) => aside({ drums: { ...drumPart, ...more } });
/** A song open on the computer, stopped, and controllers in your hands. */
function open(what, more = {}) {
  stage.menu.close();
  kept.clear();
  sent.length = 0;
  now({ song, pos: 0, playing: false, kit: undefined, ...more });
  chart = what;
  holding(controller('left'), controller('right'));
  pictures(20);
}
await test('a page or a card about the drums goes when the song is a guitar’s', () => {
  open(onDrums(), { kit: true });
  stage.menu.open('drums');
  chart = guitar;
  pictures(3);
  assert.ok(stage.menu.buttons().length > 12, 'an empty page');
  open(onDrums(), { kit: true });
  stage.press('kitFind');
  pictures(3);
  assert.equal(stage.menu.model.card, 'kit');
  chart = guitar;
  pictures(3);
  assert.equal(stage.menu.model.card, null);
  assert.ok(!stage.drums.finding);
});
await test('the drums come back when you stop placing your kit any way at all', () => {
  open(onDrums(), { kit: true });
  stage.press('kitFind');
  pictures(3);
  assert.ok(stage.drums.finding);
  stage.menu.close();
  pictures(3);
  assert.ok(!stage.drums.finding);
});
await test('your own kit, all of it or a few drums: found, played, found again', () => {
  for (const have of [[0, 1, 2, 3, 4, 5, 6], [2], [1, 2, 5]]) {
    open(onDrums(), { kit: true });
    const held = [hand('left'), hand('right')];
    holding(...held);
    pictures(5);
    stage.press('kitFind');
    pictures(3);
    for (const i of have) stage.drums.tapped(i, [-0.45 + i * 0.15, 0.8 + (i % 3) * 0.1, -0.45]);
    pictures(3);
    stage.press('kitDone');
    pictures(3);
    assert.ok(stage.drums.mine && stage.drums.root.visible, 'the notes are on your drums');
    play(held);
    stage.press('kitFind');
    pictures(3);
    stage.press('kitRestart');
    pictures(3);
    stage.press('kitNo');
    pictures(3);
    assert.ok(stage.drums.mine);
  }
});
await test('no drum part: the headset says why, and the song you pressed starts anyway', () => {
  said.clear();
  open(aside({ drums: { key: 'n', opts: { level: 'hard' }, writing: true, notes: [], bars: [], rolls: [] } }));
  stage.press('go:s1');
  pictures(400);
  assert.ok([...said].some((t) => /^Reading the drums/.test(t)));
  assert.ok(!sent.some((m) => m.type === 'play' || m.type === 'toggle'));
  chart = aside({ drums: { key: 'n', opts: { level: 'hard' }, writing: false, failed: 'There are no drums in this song.', notes: [], bars: [], rolls: [] } });
  said.clear();
  pictures(400);
  assert.ok(said.has('There are no drums in this song.'), [...said].join(' | '));
  assert.ok(['Starting in 3', 'Starting in 1'].every((t) => said.has(t)), [...said].join(' | '));
  assert.ok(sent.some((m) => m.type === 'play' || m.type === 'toggle'), JSON.stringify(sent));
});
/** A controller pointing from one spot in the room at another. */
const point = (c, from, to) => {
  c.targetRaySpace.at = c.gripSpace.at = from;
  c.targetRaySpace.turn = c.gripSpace.turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(...to).sub(new THREE.Vector3(...from)).normalize()).toArray();
};
const facing = (deg) => (turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (deg * Math.PI) / 180).toArray());
const base = () => stage.guitar.root.parent;
await test('holding a thumbstick in brings it all round to where you look, once, even in a song', () => {
  for (const playing of [false, true]) {
    facing(0);
    session.space.dispatchEvent(new Event('reset')); // (the headset's own way: everything home)
    open(guitar, { playing });
    assert.ok(Math.abs(base().rotation.y) < 0.01, 'the headset’s own recentre puts it home');
    facing(70);
    const stick = session.inputSources[1].gamepad.buttons[3];
    stick.pressed = true;
    pictures(40); // half a second: not yet
    assert.ok(Math.abs(base().rotation.y) < 0.01);
    let was = base().rotation.y;
    let most = 0;
    pictures(100, () => ((most = Math.max(most, Math.abs(base().rotation.y - was))), (was = base().rotation.y)));
    assert.ok(Math.abs(base().rotation.y - (70 * Math.PI) / 180) < 0.01, `turned ${base().rotation.y}`);
    assert.ok(most < 0.35, 'it glides there');
    facing(20); // (still holding: it doesn't follow you about)
    pictures(140);
    assert.ok(Math.abs(base().rotation.y - (70 * Math.PI) / 180) < 0.01);
    stick.pressed = false;
    pictures(5);
  }
  facing(0);
  session.space.dispatchEvent(new Event('reset'));
  pictures(5);
  assert.ok(Math.abs(base().rotation.y) < 0.01);
});
await test('thumb and finger held together: round it comes; in a song only with your palm to your face', () => {
  const round = () => Math.abs(base().rotation.y - (60 * Math.PI) / 180) < 0.01;
  const pinch = (h, o, on) => {
    pose(h, o);
    if (on) h.hand.get('index-finger-tip').at = [...h.hand.get('thumb-tip').at];
  };
  // (a hand out in front, palm down: a pick, or a finger on the neck; and one raised, palm to your eyes)
  const picking = { wrist: [0.15, 1.2, -0.3], point: [-0.5, 0, -1], palm: [0, -1, 0] };
  const raised = { wrist: [-0.05, 1.5, -0.35], point: [0, 1, 0], palm: [0, 0, 1] };
  for (const [playing, how, comes] of [[false, picking, true], [true, picking, false], [true, raised, true]]) {
    facing(0);
    session.space.dispatchEvent(new Event('reset'));
    open(guitar, { playing });
    const held = [hand('left'), hand('right')];
    holding(...held);
    const both = (on) => (pinch(held[0], { ...picking, wrist: [-0.4, 0.8, -0.1] }, false), pinch(held[1], how, on));
    facing(60);
    both(false);
    pictures(20);
    both(true);
    pictures(40);
    assert.ok(Math.abs(base().rotation.y) < 0.01, 'not before its time');
    pictures(120);
    assert.equal(round(), comes, `${playing ? 'in a song' : 'no song on'}: ${base().rotation.y}`);
    both(false);
    pictures(5);
  }
  facing(0);
  session.space.dispatchEvent(new Event('reset'));
  pictures(3);
});
await test('a blade pushed into a button presses it, once', () => {
  open(guitar);
  const right = session.inputSources[1];
  stage.menu.open('play');
  pictures(30);
  const { at, facing: n } = stage.menu.pointOf('sooner');
  const push = (d) => {
    const tip = at.map((v, i) => v + n[i] * d);
    point(right, tip.map((v, i) => v + n[i] * 0.3), tip); // (the blade is as long as this)
    pictures(3);
  };
  const was = stage.prefs.offset;
  push(0.12);
  push(0.04);
  assert.equal(stage.prefs.offset, was, 'only near it');
  push(-0.02);
  assert.equal(stage.prefs.offset, was - 10);
  push(-0.08);
  pictures(100);
  assert.equal(stage.prefs.offset, was - 10, 'left in it: still once');
  push(0.06);
  push(-0.02);
  assert.equal(stage.prefs.offset, was - 20);
  stage.menu.close();
});

await test('the computer gone and back, and the headset left and entered again', async () => {
  for (const what of [guitar, aside({ piano: pianoPart }), onDrums()]) {
    open(what);
    now({ playing: true, at: clock });
    pictures(10);
    said.clear();
    stage.link(false);
    pictures(10);
    if (what.drums) assert.ok(said.has('Lost the computer: trying again…'), [...said].join(' | '));
    stage.link(true);
    pictures(10);
    session.end();
    await settle();
    await stage.enter('vr');
    await settle();
    holding(hand('left'), hand('right'));
    pictures(20);
  }
});
await test('every piano sound, with only what the Quest app can make sound with', async () => {
  const { SOUNDS, soundChain, makeVoice } = await import('/sound/pianovoices.js');
  const param = () => ({ value: 0, ...Object.fromEntries(['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'setValueCurveAtTime', 'cancelScheduledValues', 'cancelAndHoldAtTime'].map((k) => [k, nothing])) });
  const node = (...params) => () => ({ connect: (to) => (assert.ok(to), to), disconnect: nothing, start: nothing, stop: nothing, ...Object.fromEntries(params.map((k) => [k, param()])) });
  const app = {
    sampleRate: 48000,
    currentTime: 1,
    createGain: node('gain'),
    createBufferSource: node('playbackRate', 'detune'),
    createOscillator: node('frequency', 'detune'), // (no setPeriodicWave)
    createBiquadFilter: node('frequency', 'detune', 'Q', 'gain'),
    createDynamicsCompressor: node('threshold', 'knee', 'ratio', 'attack', 'release'),
    createBuffer: (n, length) => ({ length, getChannelData: () => new Float32Array(length) }),
  };
  const P = soundChain(app, node()(), 0.8);
  for (const [kind] of SOUNDS)
    for (const m of [24, 60, 100]) {
      makeVoice(P, kind, m, 0.8).release(2);
      makeVoice(P, kind, m, 0.2, 1.5).stop(2, 0.05);
    }
});
