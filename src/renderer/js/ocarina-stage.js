/**
 * The ocarina and the two hands on it, in 3D, as you see them when you play. Used by ocarinapage.js.
 *
 *   const stage = createOcarinaStage(host)
 *   stage.show({ fingers, want, mode, breath, ok })   what the hands do and which holes are asked for
 *   stage.onTouch = ({ hole, finger, note, set })     a finger or a hole was clicked (it moves by itself; note: what that plays, or null)
 *   stage.burst(colour)  setView('mine' | 'front')  setGlaze(id)  setSkin(id)  start()  stop()  dispose()
 *
 * Drag to look round it (underneath too), wheel to come closer, double-click to go back.
 * The shape is ocarina-shape.js, the hands ocarina-hand.js; how they hold it is worked out ahead (ocarina-hands.js,
 * tools/pose-ocarina.mjs).
 */
import * as THREE from '../vendor/three/three.module.min.js';
import { covered, CHART, HOLES } from './ocarina.js';
import { HOLE_AT, MOUTH, LEFT, RIGHT, halfDepth, halfHeight, middle, faceY, faceNormal } from './ocarina-shape.js';
import { HANDS } from './ocarina-hands.js';
import { buildHand, FINGERS, SKINS } from './ocarina-hand.js';
import { sleeve } from './ocarina-sleeve.js';
import { Finger, Knocks, pulled, LAND, HEARD } from './ocarina-moves.js';
import { makeTouch, paintGlaze, clayMaterial, holeMaterial } from './ocarina-clay.js';
export { SKINS };

const D = Math.PI / 180;
/** The clay: id, name, the swatch, and how it's glazed. */
export const GLAZES = [
  ['blue', 'Lake blue', '#2c6fd6', { base: '#2a63c6', deep: '#0b2569', light: '#7db0f4', trim: '#d9b45a', crack: '#0b2766' }],
  ['clay', 'Bare clay', '#b8693f', { base: '#b0633b', deep: '#5f2c16', light: '#e2a073', trim: '#3c2012', bare: '#8f4f2d', matt: true }],
  ['forest', 'Forest green', '#2f8a52', { base: '#33955f', deep: '#114a30', light: '#7fd6a0', trim: '#e2c476' }],
  ['night', 'Midnight', '#2a2c45', { base: '#3a3e63', deep: '#12142a', light: '#7f86c9', trim: '#b9c4e6' }],
  ['bone', 'Bone white', '#e8dfc9', { base: '#ded3b8', deep: '#94835f', light: '#fffaf0', trim: '#2c5f9e', crack: '#6b5532' }],
];
const glazeOf = (id) => (GLAZES.find((g) => g[0] === id) || GLAZES[0])[3];

// ----------------------------------------------------------- the ocarina --
const W = 2048;
const H = 1024;
function bodyShape() {
  const nx = 110;
  const na = 88;
  const p = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= nx; i++) {
    const u = 0.5 - 0.5 * Math.cos((i / nx) * Math.PI); // closer together at the ends
    const x = LEFT + (RIGHT - LEFT) * Math.max(0.00002, Math.min(0.99998, u));
    const d = halfDepth(x);
    const h = halfHeight(x);
    const m = middle(x);
    for (let k = 0; k <= na; k++) {
      const a = (k / na) * Math.PI * 2;
      p.push(x, Math.sin(a) * h, m + Math.cos(a) * d);
      uv.push((x - LEFT) / (RIGHT - LEFT), 1 - k / na);
    }
    if (i) for (let k = 0; k < na; k++) {
      const a = (i - 1) * (na + 1) + k;
      idx.push(a, a + na + 1, a + 1, a + 1, a + na + 1, a + na + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the seam underneath: both edges share their normals
  const n = g.attributes.normal;
  for (let i = 0; i <= nx; i++) {
    const a = i * (na + 1);
    const b = a + na;
    const v = [0, 1, 2].map((q) => n.getComponent(a, q) + n.getComponent(b, q));
    const l = Math.hypot(...v) || 1;
    for (const at of [a, b]) n.setXYZ(at, v[0] / l, v[1] / l, v[2] / l);
  }
  return g;
}

const ease = (t) => t * t * (3 - 2 * t);
/** The mouthpiece's cross-section at t (0 in the body, 1 at your lips): centre, half-width, half-height. */
const beak = (t) => {
  const k = ease(Math.min(1, t * 1.05));
  // smoothed into the body by a thumb while the clay was wet: it widens where they meet
  const f = Math.exp(-((t / 0.17) ** 2));
  return { z: MOUTH.z0 + (MOUTH.z1 - MOUTH.z0) * t, y: MOUTH.y0 + (MOUTH.y1 - MOUTH.y0) * k, w: MOUTH.w0 + (MOUTH.w1 - MOUTH.w0) * k + 1.1 * f, h: MOUTH.h0 + (MOUTH.h1 - MOUTH.h0) * k + 0.44 * f };
};
function mouthShape() {
  const nt = 40;
  const na = 48;
  const p = [];
  const uv = [];
  const idx = [];
  const ring = (z, y, w, h, t) => {
    for (let k = 0; k <= na; k++) {
      const a = (k / na) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const e = 2 / 2.7; // a little squarer than an ellipse
      p.push(MOUTH.x + Math.sign(c) * Math.pow(Math.abs(c), e) * w, y + Math.sign(s) * Math.pow(Math.abs(s), e) * h, z);
      uv.push(t, k / na);
    }
  };
  let n = 0;
  const add = (...a) => {
    ring(...a);
    if (n) for (let k = 0; k < na; k++) {
      const q = (n - 1) * (na + 1) + k;
      idx.push(q, q + 1, q + na + 1, q + 1, q + na + 2, q + na + 1);
    }
    n++;
  };
  for (let i = 0; i <= nt; i++) {
    const t = i / nt;
    const b = beak(t);
    add(b.z, b.y, b.w, b.h, t);
  }
  const b = beak(1);
  for (const [dz, k] of [[0.08, 0.97], [0.14, 0.9], [0.17, 0.78], [0.17, 0.001]]) add(b.z + dz, b.y, b.w - (1 - k) * 0.6 * (k < 0.01 ? b.w / 0.6 : 1), b.h * k, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A flat ring or disc that lies on the clay: from r0 to r1 round (x, z), lifted by `up`. */
function onClay(o, r0, r1, up, rings = 3) {
  const n = 48;
  const p = [];
  const nn = [];
  const uv = [];
  const idx = [];
  const [nx, ny, nz] = faceNormal(o.x, o.z, o.side);
  const N = new THREE.Vector3(nx, ny, nz);
  const X = new THREE.Vector3(1, 0, 0).addScaledVector(N, -N.x).normalize();
  const Z = new THREE.Vector3().crossVectors(N, X);
  for (let j = 0; j <= rings; j++) {
    const r = r0 + ((r1 - r0) * j) / rings;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = o.x + (X.x * Math.cos(a) + Z.x * Math.sin(a)) * r;
      const z = o.z + (X.z * Math.cos(a) + Z.z * Math.sin(a)) * r;
      const f = faceNormal(x, z, o.side);
      p.push(x + f[0] * up, faceY(x, z, o.side) + f[1] * up, z + f[2] * up);
      nn.push(...f);
      uv.push(i / n, j / rings);
    }
    if (j) for (let i = 0; i < n; i++) {
      const a = (j - 1) * (n + 1) + i;
      idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.userData = { X, Z };
  return g;
}

const dotTexture = (stops, size = 128) => {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [k, v] of stops) g.addColorStop(k, v);
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
/** An arrow to float over a hole: up is "lift this finger", down is "put it down". */
function arrowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.lineCap = x.lineJoin = 'round';
  const path = () => {
    x.beginPath();
    x.moveTo(64, 104);
    x.lineTo(64, 30);
    x.moveTo(34, 58);
    x.lineTo(64, 28);
    x.lineTo(94, 58);
  };
  x.strokeStyle = 'rgba(0,0,0,.55)';
  x.lineWidth = 30;
  path();
  x.stroke();
  x.strokeStyle = '#fff';
  x.lineWidth = 17;
  path();
  x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------- the stage --
const COVER = new THREE.Color('#ffd166'); // a hole to cover
const OPEN = new THREE.Color('#9fd8ff'); // a hole to leave open
const GOOD = new THREE.Color('#7dff9b');
const LIFT = new THREE.Color('#ff8a3d'); // a finger that has to come up
const DOWN = new THREE.Color('#3fb0ff'); // a finger that has to go down
const VIEWS = {
  // yaw: round it (0 is from where you sit), pitch: how high up, far: how far off
  mine: { yaw: 0, pitch: 1.37, far: 29.6, look: [0.3, 0, 0.7] },
  front: { yaw: Math.PI, pitch: 0.79, far: 29.8, look: [0.4, 0, 0.4] },
};

export function createOcarinaStage(host, { thumbs = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'oc-canvas';
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.autoClear = false;
  const scene = new THREE.Scene();

  // light: a warm window up to the left, a cool one behind, and a soft room for the glaze to mirror
  const room = new THREE.Scene();
  const panel = (col, k, w, ht, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, ht), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  room.background = new THREE.Color('#0c0f16');
  // (a window of six panes: it's what the glaze mirrors)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) panel('#fff1de', 12, 2.1, 1.75, -7 + (i - 1) * 2.5 * 0.4, 9 + (i - 1) * 0.3 + (0.5 - j) * 1.2, 3 + (i - 1) * 2.4 - (0.5 - j) * 1.7);
  panel('#ffe6cb', 3, 3, 9, 11, 6, 1);
  panel('#9cc4ff', 5, 12, 2.4, 1, 6, -12);
  panel('#5f6d86', 0.8, 30, 30, 0, -9, 0);
  const pm = new THREE.PMREMGenerator(renderer);
  const envRT = pm.fromScene(room, 0.03);
  scene.environment = envRT.texture;
  pm.dispose();
  const key = new THREE.DirectionalLight('#fff0df', 2.5);
  key.position.set(-9, 20, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  Object.assign(key.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 50 });
  key.shadow.radius = 7;
  key.shadow.intensity = 0.86;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.05;
  const rim = new THREE.DirectionalLight('#86b8ff', 1.6);
  rim.position.set(6, 8, -14);
  const under = new THREE.DirectionalLight('#ffd9b8', 1.5); // for the thumbs underneath
  under.position.set(-3, -14, 8);
  scene.add(key, rim, under, new THREE.HemisphereLight('#cfe0ff', '#4a3324', 0.55));

  const all = new THREE.Group();
  scene.add(all);

  // the ocarina
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const glazeTex = new THREE.CanvasTexture(cv);
  glazeTex.colorSpace = THREE.SRGBColorSpace;
  glazeTex.anisotropy = 8;
  glazeTex.wrapT = THREE.RepeatWrapping;
  const felt = makeTouch();
  const clay = clayMaterial(glazeTex, felt);
  const beakCv = document.createElement('canvas');
  beakCv.width = 512;
  beakCv.height = 1024;
  const beakTex = new THREE.CanvasTexture(beakCv);
  beakTex.colorSpace = THREE.SRGBColorSpace;
  beakTex.anisotropy = 8;
  beakTex.wrapT = THREE.RepeatWrapping;
  const beakClay = clayMaterial(beakTex, felt);
  const trim = new THREE.MeshPhysicalMaterial({ roughness: 0.32, metalness: 0.75, clearcoat: 0.4 });
  const dark = new THREE.MeshStandardMaterial({ color: '#070504', roughness: 1, envMapIntensity: 0 });
  const add = (g, m, shadow = true) => {
    const o = new THREE.Mesh(g, m);
    o.castShadow = shadow;
    o.receiveShadow = true;
    all.add(o);
    return o;
  };
  add(bodyShape(), clay);
  add(mouthShape(), beakClay);
  // a band round the mouthpiece where it leaves the body, and the slot you blow into
  for (const [t, w] of [[0.33, 0.13], [0.9, 0.07]]) {
    const b = beak(t);
    const pts = [];
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pts.push(new THREE.Vector3(MOUTH.x + Math.sign(c) * Math.pow(Math.abs(c), 2 / 2.7) * b.w * 1.005, b.y + Math.sign(s) * Math.pow(Math.abs(s), 2 / 2.7) * b.h * 1.005, b.z));
    }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 96, w, 10, true), trim);
  }
  let soft = 1; // how strong a glow is: less on a pale glaze
  const cuts = []; // the holes' materials
  {
    const b = beak(1);
    const slot = add(new THREE.BoxGeometry(b.w * 1.15, 0.16, 0.05), dark, false);
    slot.position.set(MOUTH.x, b.y, b.z + 0.17);
    // the window underneath, where the sound is made
    const w = { x: MOUTH.x, z: 1.75, side: -1, r: 0.6 };
    const g = onClay(w, 0, 0.72, 0.015, 5);
    cuts.push(holeMaterial(w, g.userData.X, g.userData.Z, felt, true));
    add(g, cuts[0], false).renderOrder = 2;
  }
  // the holes, and a ring of light round each that says what to do with it
  const holes = {};
  const arrowTex = arrowTexture();
  for (const id of HOLES) {
    const o = HOLE_AT[id];
    const g = onClay(o, 0, o.r * 1.04, 0.015, 5);
    const m = holeMaterial(o, g.userData.X, g.userData.Z, felt);
    cuts.push(m);
    add(g, m, false).renderOrder = 2;
    const big = Math.max(o.r * 1.2, 0.3);
    const ring = add(onClay(o, big + (o.r > 0.3 ? 0.38 : 0.06), big + (o.r > 0.3 ? 0.52 : 0.15), 0.035, 2), new THREE.MeshBasicMaterial({ color: OPEN, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), false);
    ring.renderOrder = 3;
    const glow = add(onClay(o, big * 0.6, big + (o.r > 0.3 ? 1.05 : 0.4), 0.03, 8), new THREE.MeshBasicMaterial({ color: OPEN, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, alphaMap: ringFade() }), false);
    glow.renderOrder = 3;
    const arrow = new THREE.Sprite(new THREE.SpriteMaterial({ map: arrowTex, transparent: true, opacity: 0, depthTest: false, toneMapped: false }));
    const n = faceNormal(o.x, o.z, o.side);
    arrow.userData.at = new THREE.Vector3(o.x + n[0], faceY(o.x, o.z, o.side), o.z + n[2]);
    arrow.scale.setScalar(1.5);
    arrow.renderOrder = 20;
    all.add(arrow);
    holes[id] = { o, cut: m, ring, glow, arrow, n: new THREE.Vector3(...n), k: 0, a: 0 };
  }
  function ringFade() {
    if (ringFade.t) return ringFade.t;
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 64;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, '#000');
    g.addColorStop(0.5, '#fff');
    g.addColorStop(1, '#000');
    x.fillStyle = g;
    x.fillRect(0, 0, 4, 64);
    return (ringFade.t = new THREE.CanvasTexture(c));
  }

  // light and dust when something goes right
  const puffTex = dotTexture([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.75)'], [1, 'rgba(255,255,255,0)']], 64);
  const motes = [];
  for (let i = 0; i < 44; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    s.visible = false;
    s.userData = { life: 0, v: new THREE.Vector3() };
    all.add(s);
    motes.push(s);
  }
  const wash = new THREE.PointLight('#fff', 0, 40, 1.4);
  wash.position.set(0, 7, 0);
  scene.add(wash);

  // ---- hands
  const S = { fingers: null, set: null, want: null, mode: 'demo', breath: 0, ok: false };
  const fingers = {}; // 'LI' → { move: its animation, slid, wrong, lit, … }
  const moves = { L: {}, R: {} };
  for (const id of HOLES) {
    if (id.startsWith('S')) continue;
    const move = new Finger(id[1]);
    fingers[id] = { id, f: id[1], move, slid: 0, toSlid: 0, lit: 0, colour: new THREE.Color() };
    moves[id[0]][id[1]] = move;
  }
  const knocks = new Knocks();
  let air = 0; // your breath in it, 0 to 1
  const lean = { L: { x: 0, v: 0 }, R: { x: 0, v: 0 } };
  let hands = null;
  let gone = false;
  let open = false; // ready to be drawn
  let skin = 'warm';
  const make = (side) => buildHand(side, { pose: HANDS[side], scale: HANDS.scale, skin, touch: felt });
  const ready = Promise.all([make('left'), make('right')]).then(([l, r]) => {
    if (gone) return;
    hands = { L: l, R: r };
    for (const [h, side] of [[l, 'left'], [r, 'right']]) h.root.add(sleeve(HANDS[side]));
    all.add(l.root, r.root);
    // the graphics card gets it all ready before the first picture, so nothing sticks
    return renderer.compileAsync(scene, cam).catch(() => {});
  }).finally(() => {
    open = true;
    wake();
  });

  // ---- which way you look, and the little window with your thumbs
  const cam = new THREE.PerspectiveCamera(30, 1, 1, 120);
  const eye = { yaw: 0, pitch: VIEWS.mine.pitch, far: VIEWS.mine.far };
  const turnBy = { yaw: 0, pitch: 0, zoom: 1 }; // how far you've dragged it
  let grab = null;
  let over = null; // the finger under the pointer
  const look = new THREE.Vector3(...VIEWS.mine.look);
  let view = 'mine';
  const low = new THREE.PerspectiveCamera(30, 1, 1, 80);
  const peek = document.createElement('div');
  peek.className = 'oc-peek';
  peek.innerHTML = '<span>Your thumbs, from underneath</span>';
  peek.hidden = !thumbs;
  host.append(peek);

  let sharp = 1.5; // how fine it's drawn on an ordinary screen; less when the computer can't keep up
  let slow = 0;
  let size = [0, 0];
  let box = { x: 0, y: 0, w: 0, h: 0 };
  function fit() {
    const w = Math.max(2, host.clientWidth);
    const ht = Math.max(2, host.clientHeight);
    if (size[0] === w && size[1] === ht) return;
    size = [w, ht];
    renderer.setPixelRatio(Math.min(2, (window.devicePixelRatio || 1) * sharp));
    renderer.setSize(w, ht, false);
    cam.aspect = w / ht;
    // both hands always fit across: step back when the window is narrow
    cam.fov = Math.min(52, Math.max(27, 2 * Math.atan(Math.tan(15.2 * D) * Math.max(1, 1.62 / cam.aspect)) / D));
    cam.updateProjectionMatrix();
    const pw = Math.round(Math.max(150, Math.min(300, w * 0.24)));
    const ph = Math.round(pw * 0.6);
    box = { x: w - pw - 14, y: ht - ph - 14, w: pw, h: ph };
    peek.style.cssText = `position:absolute;left:${box.x}px;top:${box.y}px;width:${pw}px;height:${ph}px;pointer-events:none`;
    low.aspect = pw / ph;
    low.updateProjectionMatrix();
    wake();
  }
  const ro = new ResizeObserver(fit);
  ro.observe(host);

  // ---- drawing
  let on = false;
  let raf = 0;
  let last = 0;
  let awake = 0; // draws every frame until then; after it, only the slow breathing
  let flash = 0;
  const flashCol = new THREE.Color();
  const calm = () => (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) || document.documentElement.dataset.decoration === 'reduced';
  const wake = (ms = 1200) => {
    awake = Math.max(awake, performance.now() + ms);
    if (on && !raf) raf = requestAnimationFrame(frame);
  };
  const tmp = new THREE.Vector3();
  function frame(now) {
    raf = 0;
    if (!on || !open) return;
    const quiet = now > awake;
    if (quiet && calm()) return;
    if (quiet && now - last < 45) return void (raf = requestAnimationFrame(frame));
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    if (!quiet && now - last < 400) slow = slow * 0.97 + Math.min(60, now - last) * 0.03;
    if (slow > 24 && sharp > 0.8) {
      sharp = sharp > 1 ? 1 : 0.75;
      slow = 0;
      size = [0, 0];
    }
    last = now;
    step(dt, now / 1000);
    draw();
    raf ||= requestAnimationFrame(frame); // (one only: moving the eye may have asked already)
  }
  /** A finger's spring: k is how quick it is (75: there in a twentieth of a second), d a little under 1 lets it land with a bounce. */
  const spring = (x, v, to, k, d, dt) => {
    const n = Math.max(1, Math.ceil(dt / 0.004));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      v += ((to - x) * k * k - 2 * d * k * v) * h;
      x += v * h;
    }
    return [x, v];
  };
  const pose = [0, 0, 0, 0];
  const LEAST = [-0.02, -0.03, -0.06, -0.3]; // how far past its hole each joint may go
  function step(dt, t) {
    for (const side of ['L', 'R']) {
      const hand = hands && hands[side];
      const H = side === 'L' ? HANDS.left : HANDS.right;
      let lifted = 0;
      for (const f of FINGERS) {
        const x = fingers[side + f];
        const mv = x.move;
        mv.step(dt);
        x.slid += (x.toSlid - x.slid) * Math.min(1, dt * 34);
        const inAir = Math.min(1, Math.max(0, mv.root));
        lifted += inAir;
        if (!hand) continue;
        // a finger in the air is never quite still, and comes along with the one beside it
        const c = x.id.charCodeAt(1);
        const live = calm() ? 0 : (Math.sin(t * 1.3 + c) + 0.6 * Math.sin(t * 2.9 + c * 2.1)) * 0.022 * inAir;
        const along = pulled(moves[side], f) * (0.12 + 0.88 * inAir);
        const P = H.fingers[f];
        const k = [mv.root + live + along, mv.root + live + along, mv.mid + live * 0.5 + along * 0.7, mv.end + along * 0.4];
        for (let i = 0; i < 4; i++) pose[i] = P.down[i] + (P.up[i] - P.down[i]) * Math.max(LEAST[i], k[i]) + (P.slide ? (P.slide[i] - P.down[i]) * x.slid * (1 - inAir) : 0);
        hand.set(f, pose);
        hand.press(f, mv.press * (S.fingers === null && !S.set ? 0.3 : 1));
        const pulse = 0.72 + 0.28 * Math.sin(t * 7);
        const lit = x.wrong ? pulse : S.ok ? 0 : x === over ? 0.3 : 0;
        x.lit += (lit - x.lit) * Math.min(1, dt * 26);
        if (x.wrong) x.colour.copy(x.wrong === 'up' ? LIFT : DOWN);
        else if (S.ok) x.colour.copy(GOOD);
        else if (x === over) x.colour.set('#ffffff');
        hand.light(f, x.colour, x.lit);
      }
      // the whole hand gives a little with what its fingers do
      const l = lean[side];
      [l.x, l.v] = spring(l.x, l.v, lifted / 5, 16, 0.8, dt);
      if (hand) {
        const alive = calm() ? 0 : Math.sin(t * 0.8 + (side === 'L' ? 0 : 2)) * 0.12;
        hand.sway(l.x * 0.9 + alive, 0, (side === 'L' ? 1 : -1) * l.x * 0.7);
        hand.cup(-0.6 * Math.min(1, Math.max(0, moves[side].P.root)));
      }
    }
    for (const [id, x] of Object.entries(holes)) {
      const m = x.ring.material;
      const g = x.glow.material;
      const small = id.startsWith('S');
      const want = x.want; // 'cover', 'open' or null
      const bad = x.bad; // 'up', 'down' or null
      const col = bad ? (bad === 'up' ? LIFT : COVER) : S.ok && want === 'cover' ? GOOD : want === 'cover' ? COVER : OPEN;
      const to = want === null ? 0 : want === 'cover' ? 1 : small ? 0 : 0.3;
      x.k += (to - x.k) * Math.min(1, dt * 40);
      const pulse = bad ? 0.6 + 0.4 * Math.sin(t * 7) : 1;
      m.color.copy(col);
      g.color.copy(col);
      const quiet = S.ok && !bad ? 0.45 : 1; // right: step back, so you see the fingers
      m.opacity = x.k * (want === 'cover' || bad ? 0.95 * pulse : 0.8) * quiet;
      g.opacity = (want === 'cover' || bad ? 0.36 : 0.08) * x.k * pulse * (quiet < 1 ? 0.22 : 1) * soft;
      x.ring.visible = x.glow.visible = x.k > 0.01;
      x.a += ((bad ? 1 : 0) - x.a) * Math.min(1, dt * 30);
      x.arrow.visible = x.a > 0.02;
      if (x.arrow.visible) {
        const bob = (Math.sin(t * 6) * 0.5 + 0.5) * 0.45;
        const dir = x.bad || x.badWas;
        x.arrow.material.opacity = x.a;
        x.arrow.material.color.copy(dir === 'up' ? LIFT : DOWN);
        // (underneath, up on the screen is away from you too: the arrow turns with the hole's side)
        x.arrow.material.rotation = dir === 'up' ? 0 : Math.PI;
        x.arrow.position.copy(x.arrow.userData.at).addScaledVector(x.n, 1.1 + (dir === 'up' ? bob : 0.45 - bob));
      }
      if (bad) x.badWas = bad;
    }
    for (const s of motes) {
      const u = s.userData;
      if (u.life <= 0) continue;
      u.life -= dt / u.long;
      if (u.life <= 0) {
        s.visible = false;
        continue;
      }
      u.v.multiplyScalar(1 - dt * 1.5);
      u.v.y += dt * 1.5;
      s.position.addScaledVector(u.v, dt);
      s.material.opacity = Math.sin(Math.min(1, u.life) * Math.PI) * 0.9;
      s.scale.setScalar(u.size * (1.3 - u.life * 0.5));
    }
    flash = Math.max(0, flash - dt * 1.6);
    wash.color.copy(flashCol);
    wash.intensity = flash * flash * 420;
    // it gives a little under every pad that lands, and comes up as you breathe into it
    const kn = knocks.step(dt);
    const blowing = S.mode === 'live' ? (S.fingers === null && !S.set ? 0 : 0.6 + 0.4 * Math.min(1, S.breath || 0)) : S.ok ? 0.8 : 0;
    air += (blowing - air) * Math.min(1, dt * (blowing > air ? 9 : 3.5));
    if (!calm()) {
      all.position.y = Math.sin(t * 0.9) * 0.1 + kn.up + air * 0.16;
      all.rotation.z = Math.sin(t * 0.55) * 0.006 + kn.z * D;
      all.rotation.x = Math.sin(t * 0.7) * 0.008 + kn.x * D - air * 0.022;
    }
    // the eye goes round it, never through it
    const V = VIEWS[view];
    const k = calm() ? 1 : Math.min(1, dt * (grab ? 30 : 6));
    let da = V.yaw + turnBy.yaw - eye.yaw;
    if (!grab) da = ((((da + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
    const dp = Math.max(-1.5, Math.min(1.5, V.pitch + turnBy.pitch)) - eye.pitch;
    const dz = V.far * turnBy.zoom - eye.far;
    eye.yaw += da * k;
    eye.pitch += dp * k;
    eye.far += dz * k;
    look.lerp(tmp.set(...V.look), k);
    if (Math.abs(da) + Math.abs(dp) + Math.abs(dz) > 0.004) wake(200);
  }
  /** Where the fingers are now, for the shade and the mirror (ocarina-clay.js). */
  const THICK = [0.86, 0.76, 0.66, 0.56];
  function feel() {
    all.updateMatrixWorld(true);
    felt.uBody.value.copy(all.matrixWorld).invert();
    if (!hands) return;
    let i = 0;
    for (const side of ['L', 'R']) for (const f of FINGERS) {
      const hand = hands[side];
      const end = hand.tipOf(f, ends);
      const fat = f === 'T' ? 1.18 : f === 'P' ? 0.86 : 1;
      for (let k = 1; k < 4; k++) {
        const from = felt.uA.value[i].setFromMatrixPosition(hand.bones[f + k].matrixWorld);
        from.w = THICK[k - 1] * fat;
        if (k > 1) felt.uB.value[i - 1].copy(from);
        // (the last one stops inside the fingertip, not at its end)
        else felt.uB.value[i + 2].set(end.x, end.y, end.z, THICK[3] * fat);
        i++;
      }
      const last3 = felt.uB.value[i - 1];
      const w = last3.w;
      last3.lerp(felt.uA.value[i - 1], 0.24).w = w;
    }
    for (const [id, x] of Object.entries(holes)) x.cut.userData.uOpen.value = id[0] === 'S' ? 1 : 0.2 + 0.8 * Math.min(1, Math.max(0, fingers[id].move.root) * 1.4);
  }
  const ends = new THREE.Vector3();
  function draw() {
    fit();
    const [w, ht] = size;
    cam.position.set(look.x + Math.sin(eye.yaw) * Math.cos(eye.pitch) * eye.far, look.y + Math.sin(eye.pitch) * eye.far, look.z + Math.cos(eye.yaw) * Math.cos(eye.pitch) * eye.far);
    cam.lookAt(look);
    feel();
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, ht);
    renderer.clear();
    under.intensity = eye.pitch < 0 ? 2 : 0.25;
    renderer.shadowMap.autoUpdate = true;
    const arrows = (side) => Object.values(holes).forEach((x) => (x.arrow.visible = x.a > 0.02 && x.o.side === side));
    arrows(eye.pitch < 0 ? -1 : 1);
    renderer.render(scene, cam);
    if (!thumbs) return;
    // underneath: left stays on the left
    const s = view === 'front' ? -1 : 1;
    low.up.set(0, 0, s);
    low.position.set(-0.1, -20, 3.5 * s);
    low.lookAt(-0.1, 0, 0.8);
    renderer.setScissorTest(true);
    renderer.setViewport(box.x, ht - box.y - box.h, box.w, box.h);
    renderer.setScissor(box.x, ht - box.y - box.h, box.w, box.h);
    renderer.clear();
    under.intensity = 2.4;
    renderer.shadowMap.autoUpdate = false; // (the same shadows)
    arrows(-1);
    renderer.render(scene, low);
    renderer.setScissorTest(false);
  }

  // ---- touching it
  const flat = new THREE.Vector3();
  /** What's under the pointer: { id, hole } for a finger or a hole, or null. The little window counts too. */
  function under_(ev) {
    const r = canvas.getBoundingClientRect();
    let x = ev.clientX - r.left;
    let y = ev.clientY - r.top;
    const inPeek = x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h;
    const c = inPeek ? low : cam;
    const [w, ht] = inPeek ? [box.w, box.h] : size;
    if (inPeek) {
      x -= box.x;
      y -= box.y;
    }
    const at = (v) => {
      flat.copy(v).project(c);
      return [(flat.x * 0.5 + 0.5) * w, (0.5 - flat.y * 0.5) * ht, v.distanceTo(c.position)];
    };
    const cm = (d) => ht / (2 * Math.tan((c.fov * D) / 2) * d); // how many dots a centimetre is, that far off
    let best = null;
    const see = (id, hole, far, d) => far < 1 && (!best || d < best.d) && (best = { id, hole, d });
    const below = c.position.y < 0;
    for (const [id, h] of Object.entries(holes)) {
      if ((h.o.side < 0) !== below) continue;
      const [px, py, d] = at(tmp.set(h.o.x, faceY(h.o.x, h.o.z, h.o.side), h.o.z));
      see(id, true, Math.hypot(px - x, py - y) / (cm(d) * Math.max(0.42, h.o.r * 1.3)), d);
    }
    if (hands)
      for (const f of Object.values(fingers)) {
        const hand = hands[f.id[0]];
        const pts = [1, 2, 3].map((k) => at(new THREE.Vector3().setFromMatrixPosition(hand.bones[f.f + k].matrixWorld)));
        pts.push(at(hand.tipOf(f.f, new THREE.Vector3())));
        for (let i = 0; i < 3; i++) {
          const [a, b] = [pts[i], pts[i + 1]];
          const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
          const u = Math.max(0, Math.min(1, ((x - a[0]) * ux + (y - a[1]) * uy) / (ux * ux + uy * uy || 1)));
          const d = a[2] + (b[2] - a[2]) * u;
          see(f.id, false, Math.hypot(a[0] + ux * u - x, a[1] + uy * u - y) / (cm(d) * 0.78), d - 0.7);
        }
      }
    return best;
  }
  /** The chart's note for a set of covered holes, or null. */
  const noteOf = (set) => {
    const n = Object.keys(CHART).find((k) => CHART[k].length === set.size && CHART[k].every((h) => set.has(h)));
    return n === undefined ? null : +n;
  };
  function touch(hit) {
    const set = new Set(S.set || (S.fingers === null || S.fingers === undefined ? covered(72) : covered(S.fingers)));
    const { id } = hit;
    if (set.has(id)) {
      set.delete(id);
      if (id === 'LM') set.delete('SL');
      if (id === 'RM') set.delete('SR');
    } else {
      set.add(id);
      if (id === 'SL') set.add('LM');
      if (id === 'SR') set.add('RM');
    }
    const note = noteOf(set);
    show({ fingers: note, set });
    api.onTouch({ hole: id, finger: id === 'SL' ? 'LM' : id === 'SR' ? 'RM' : id, note, set });
  }
  const hover = (ev) => {
    const hit = under_(ev);
    const f = hit ? fingers[hit.id === 'SL' ? 'LM' : hit.id === 'SR' ? 'RM' : hit.id] : null;
    canvas.style.cursor = hit ? 'pointer' : 'grab';
    if (f !== over) {
      over = f;
      wake(400);
    }
  };
  const evs = {
    pointerdown(ev) {
      if (ev.button) return;
      grab = { x: ev.clientX, y: ev.clientY, far: 0, yaw: turnBy.yaw, pitch: turnBy.pitch, hit: under_(ev) };
      canvas.setPointerCapture(ev.pointerId);
    },
    pointermove(ev) {
      if (!grab) return hover(ev);
      const [dx, dy] = [ev.clientX - grab.x, ev.clientY - grab.y];
      grab.far = Math.max(grab.far, Math.hypot(dx, dy));
      if (grab.far < 6) return;
      canvas.style.cursor = 'grabbing';
      over = null;
      const V = VIEWS[view];
      turnBy.yaw = grab.yaw - dx * 0.008;
      turnBy.pitch = Math.max(-1.5 - V.pitch, Math.min(1.5 - V.pitch, grab.pitch + dy * 0.008));
      wake();
    },
    pointerup(ev) {
      const g = grab;
      grab = null;
      if (g && g.far < 6 && g.hit) touch(g.hit);
      hover(ev);
    },
    pointercancel: () => (grab = null),
    pointerleave() {
      if (!grab && over) {
        over = null;
        wake(400);
      }
    },
    dblclick(ev) {
      if (under_(ev)) return;
      Object.assign(turnBy, { yaw: 0, pitch: 0, zoom: 1 });
      wake();
    },
    wheel(ev) {
      ev.preventDefault();
      turnBy.zoom = Math.max(0.45, Math.min(1.5, turnBy.zoom * Math.exp(ev.deltaY * 0.001)));
      wake();
    },
  };
  for (const [k, fn] of Object.entries(evs)) canvas.addEventListener(k, fn, { passive: false });

  function show(next) {
    Object.assign(S, next);
    if (!next.set && 'fingers' in next) S.set = null;
    const on1 = S.set || (S.fingers === null || S.fingers === undefined ? null : covered(S.fingers));
    const want = S.want === null || S.want === undefined ? null : covered(S.want);
    const judge = on1 && want && S.mode === 'live' && !S.ok;
    for (const x of Object.values(fingers)) {
      const down = on1 ? on1.has(x.id) : null;
      const to = down === null ? 0.45 : down ? 0 : 1;
      // (heard: the finger was already on its way)
      const was = x.move.root;
      const early = S.mode === 'live' ? HEARD : 0;
      if (x.move.go(to, early) && to === 0 && was > 0.2) {
        const o = HOLE_AT[x.id];
        const k = (0.5 + was * 0.5) * o.side;
        knocks.add({ wait: (LAND - early) * x.move.pace, x: 0.22 * k * (o.z + 0.6), z: -0.075 * k * o.x, up: -0.035 * k });
      }
      const small = on1 && x.f === 'M' && on1.has(`S${x.id[0]}`);
      x.toSlid = small ? 1 : 0;
      x.wrong = judge && down !== want.has(x.id) ? (down ? 'up' : 'down') : null;
    }
    for (const [id, x] of Object.entries(holes)) {
      x.want = want ? (want.has(id) ? 'cover' : 'open') : null;
      x.bad = judge && on1.has(id) !== want.has(id) ? (on1.has(id) ? 'up' : 'down') : null;
    }
    wake();
  }

  const api = {
    ready,
    show,
    onTouch: () => {},
    /** Something went right: a wash of light and motes out of the ocarina. */
    burst(colour = '#ffd166') {
      flashCol.set(colour);
      flash = 1;
      if (!calm())
        for (const s of motes) {
          const id = HOLES[Math.floor(Math.random() * 10)];
          const o = holes[id];
          s.position.set(o.o.x, faceY(o.o.x, o.o.z, o.o.side) + 0.6, o.o.z);
          s.userData.v.set((Math.random() - 0.5) * 9, 3 + Math.random() * 7, (Math.random() - 0.5) * 9);
          Object.assign(s.userData, { life: 1, long: 0.9 + Math.random() * 1.1, size: 0.25 + Math.random() * 0.6 });
          s.material.color.set(colour).lerp(new THREE.Color('#fff'), Math.random() * 0.5);
          s.visible = true;
        }
      wake(2400);
    },
    setView(v) {
      view = VIEWS[v] ? v : 'mine';
      Object.assign(turnBy, { yaw: 0, pitch: 0, zoom: 1 });
      wake(1800);
    },
    async setSkin(id) {
      skin = SKINS.some((x) => x[0] === id) ? id : 'warm';
      felt.uSkin.value.set(SKINS.find((x) => x[0] === skin)[2]);
      await ready;
      if (hands) await Promise.all([hands.L.skin(skin), hands.R.skin(skin)]);
      wake();
    },
    setGlaze(id) {
      const g = glazeOf(id);
      paintGlaze(cv, g);
      paintGlaze(beakCv, g, true);
      glazeTex.needsUpdate = beakTex.needsUpdate = true;
      felt.uGlaze.value.set(g.base);
      soft = id === 'bone' ? 0.45 : 1;
      for (const m of cuts) m.userData.uBare.value.set(g.bare || '#b98a5e');
      const matt = !!g.matt;
      for (const m of [clay, beakClay]) {
        m.clearcoat = matt ? 0.12 : 1;
        m.roughness = matt ? 0.82 : 0.55;
      }
      trim.color.set(g.trim);
      trim.metalness = matt || id === 'bone' ? 0 : 0.75;
      wake();
    },
    start() {
      if (on) return;
      on = true;
      last = performance.now();
      fit();
      wake();
    },
    stop() {
      on = false;
      cancelAnimationFrame(raf);
      raf = 0;
    },
    dispose() {
      gone = true;
      this.stop();
      ro.disconnect();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        for (const m of [].concat(o.material || [])) {
          for (const k of ['map', 'alphaMap', 'normalMap']) if (m[k]) m[k].dispose();
          m.dispose();
        }
      });
      envRT.dispose();
      renderer.dispose();
      canvas.remove();
      peek.remove();
    },
  };
  return api;
}
