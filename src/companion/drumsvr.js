/**
 * 4.65: drums in the headset. The drum road in the room (the PC's, renderer/js/drumroad.js: seven lanes, real drum and
 * cymbal shapes, the kick as a bar right across, the count, SAME / NEW / FILL, runs as one block), and air drums: pads
 * round you, your controllers as sticks. A hit lights up here at once and goes to the PC, which makes the sound and
 * scores it. Everything drawn is instanced and made once: nothing new per frame.
 */
import * as THREE from '/three/three.module.min.js';
import { INDEX_TIP } from './handpose.js';
import { drumSound } from '../renderer/js/drumsound.js'; // (the PC's own kit, served at that address too)
import { IDS, NAMES, HEX, CYM, KICK, layout, lanePoint, kickPoint, roadPoint, Stick, loadKit, drag, airOn, HOME } from './drumhit.js';
import { KitFind, keptKit, mineLayout } from './kitfind.js';
import { RoomAnchor } from './roomanchor.js';
import { outline } from './outline.js';

const AT = 'stagehand.vrdrums'; // where you've put the pads, and whether they're on
const STICK = 0.3; // metres from the hand to the stick's tip
const WINDOW = 0.12; // s: a hit this near a note is that note
const ALONE = 8; // s without a hit: the song's drummer has it again (notes light by themselves)
const NEAR_AS = { 1: [6], 6: [1, 0], 0: [6], 3: [4], 4: [3, 5], 5: [4] }; // the same as the PC's judge
const WORDS = [...Array.from({ length: 12 }, (_, i) => String(i + 1)), '&', 'NEW', 'FILL', ...Array.from({ length: 30 }, (_, i) => `×${i + 3}`), ...Array.from({ length: 16 }, (_, i) => `SAME ×${i + 1}`), ...NAMES, 'R', 'L', 'early', 'late', 'Kick: trigger', 'Kick: foot'];
const COLS = 8;
const ROWS = Math.ceil(WORDS.length / COLS);
const CELL = new Map(WORDS.map((w, i) => [w, i]));
const ROLL = Array.from({ length: 64 }, (_, i) => CELL.get(`×${Math.max(3, Math.min(32, i))}`));
const SAME = Array.from({ length: 64 }, (_, i) => CELL.get(`SAME ×${Math.max(1, Math.min(16, i))}`));
const BEAT = Array.from({ length: 12 }, (_, i) => CELL.get(String(i + 1)));
const NAME = NAMES.map((n) => CELL.get(n));
const KICK_BY = { mine: CELL.get('Kick: foot'), air: CELL.get('Kick: trigger') }; // what plays it: never a stick

// the PC's drum look (drumroad.js, Classic): zone 0 head, 1 hoop, 2 shell, 3 cymbal
const VS = `attribute float zone; attribute vec3 iCol; attribute vec4 iFx;
varying vec3 vN; varying vec3 vW; varying vec3 vL; varying vec3 vCol; varying vec4 vFx; varying float vZone;
void main(){ vCol = iCol; vFx = iFx; vZone = zone; vL = position;
  mat4 m = modelMatrix * instanceMatrix; vN = normalize(mat3(m) * normal); vec4 w = m * vec4(position, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
  // (a pad never covers a note: all pads lie at the very back, still right among themselves)
  if (iFx.z > 0.5) gl_Position.z = gl_Position.w * (0.999 + 0.0005 * (gl_Position.z / gl_Position.w + 1.0)); }`;
// iFx: x how solid, y own light, z 1 = one of the pads, w 1 = missed
const FS = `varying vec3 vN; varying vec3 vW; varying vec3 vL; varying vec3 vCol; varying vec4 vFx; varying float vZone;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW); if (dot(N, V) < 0.0) N = -N;
  vec3 L1 = normalize(vec3(-0.35, 0.9, 0.55)); float d1 = max(dot(N, L1), 0.0);
  float s1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 40.0); float fr = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  float r = length(vL.xz); float kit = vFx.z; vec3 c;
  if (vZone < 0.5) { vec3 skin = mix(vec3(1.0), vCol, mix(0.30, 1.0, smoothstep(0.30, 0.84, r)));
    c = skin * (0.60 + 0.42 * d1) + s1 * 0.25; c = mix(c, vCol * 1.1, smoothstep(0.66, 0.74, r) * 0.85);
    vec3 k = mix(vec3(0.10, 0.12, 0.15), vCol * 0.42, smoothstep(0.25, 0.86, r)) * (0.7 + 0.5 * d1) + s1 * 0.18;
    k += vCol * smoothstep(0.05, 0.0, abs(r - 0.70)) * 0.95; c = mix(c, k, kit);
  } else if (vZone < 1.5) { float env = 0.5 + 0.5 * sin(N.y * 5.0 + N.x * 3.0 + 0.6);
    c = mix(vec3(0.16, 0.19, 0.24), vec3(0.92, 0.96, 1.0), env * env) + s1; c = mix(c, vCol, 0.22 + 0.25 * fr);
  } else if (vZone < 2.5) { float a = atan(vL.z, vL.x); float g = step(0.90, hash(floor(vec2(a * 46.0, vL.y * 90.0))));
    c = vCol * (0.26 + 0.62 * d1 + 0.2 * fr) + g * vCol * 0.55 + s1 * 0.5;
    c = mix(c, vec3(0.75, 0.8, 0.88) * (0.45 + 0.6 * d1) + s1, smoothstep(0.10, 0.06, abs(fract(a / 6.28318 * 8.0) - 0.5)) * 0.85);
  } else { vec2 R = r > 0.001 ? vL.xz / r : vec2(0.0, 1.0); vec2 h = normalize(L1.xz + V.xz * 0.9);
    float w1 = pow(abs(dot(R, vec2(-h.y, h.x))), 14.0); float gr = 0.93 + 0.07 * sin(r * 60.0);
    vec3 metal = mix(vCol, vec3(1.0, 0.86, 0.55), 0.16); c = metal * gr * (0.42 + 0.36 * d1) + metal * w1 * 0.75 + s1 * 0.4;
    c = mix(c, mix(vCol, vec3(1.0), 0.45), smoothstep(0.90, 0.97, r) * mix(0.9, 0.55, kit)); c = mix(c, c * 0.62, kit);
  }
  c += fr * mix(vec3(0.55, 0.9, 1.0), vCol, 0.5) * 0.16;
  c = mix(c, mix(vCol, vec3(1.0), 0.6), clamp(vFx.y, 0.0, 1.0) * 0.8);
  c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))) * 0.35, vFx.w);
  gl_FragColor = vec4(c, vFx.x); }`;

const DRUM = [
  [0, [[0, 0.4], [0.5, 0.395], [0.84, 0.38]]],
  [1, [[0.84, 0.38], [0.85, 0.44], [0.9, 0.455], [0.955, 0.44], [0.965, 0.36], [0.92, 0.32]]],
  [2, [[0.92, 0.33], [0.92, 0.03], [0.86, 0]]],
];
const CYMBAL = [[3, [[0, 0.26], [0.1, 0.255], [0.17, 0.22], [0.23, 0.155], [0.45, 0.115], [0.75, 0.055], [1, 0], [1, -0.02], [0.6, 0.04], [0, 0.1]]]];
function lathe(parts) {
  const pos = [];
  const nor = [];
  const zone = [];
  const idx = [];
  let o = 0;
  for (const [z, pts] of parts) {
    const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 28);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) zone.push(z);
    for (const i of g.index.array) idx.push(i + o);
    o += g.attributes.position.count;
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('zone', new THREE.Float32BufferAttribute(zone, 1));
  g.setIndex(idx);
  return g;
}

// which way each spark flies: [across x, across z, how fast out, how fast up] (spread evenly, the same every time)
const SPRAY = Array.from({ length: 64 }, (_, i) => {
  const a = i * 2.39996;
  return [Math.cos(a), Math.sin(a), 0.22 + 0.33 * ((i * 0.618) % 1), 0.35 + 0.65 * ((i * 0.367) % 1)];
});

const raw = HEX.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));

/** Which way up each thing is, and the score card: all the drawing of the drums. */
export function createDrumsVr({ scene, base, hw, send, pcNow, pcOffset = () => 0, offset = () => 0, speakers = () => null }) {
  let calm = false;
  try {
    calm = !!globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (_) {}
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(AT) || '{}') || {};
  } catch (_) {}
  let kit = loadKit(saved.kit);
  const choice = { kit: saved.withKit, none: saved.without };
  const keep = () => {
    try {
      localStorage.setItem(AT, JSON.stringify({ kit, withKit: choice.kit, without: choice.none, mine, onMine: choice.mine, size }));
    } catch (_) {}
  };

  const root = new THREE.Group();
  root.visible = false;
  base.add(root);

  // ------------------------------------------------------- your own kit --
  let mine = saved.mine && Array.isArray(saved.mine.pads) ? saved.mine : null; // { pads: in the kit's frame, uuid }
  choice.mine = saved.onMine;
  let size = Number(saved.size) >= 0.6 && Number(saved.size) <= 1.5 ? Number(saved.size) : 1;
  let room = null; // the kit's frame in the room now { x, y, z, yaw }; null: not known
  let toAnchor = false;
  let finding = false;
  let offered = false;
  const finder = new KitFind();
  const spot = new RoomAnchor({
    onMade: (uuid) => {
      toAnchor = false;
      if (mine) (mine.uuid = uuid), keep();
    },
  });

  const mesh = (geo, mat, cap, order = 0) => {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.frustumCulled = false;
    m.count = 0;
    m.renderOrder = order;
    root.add(m);
    return m;
  };
  // ---- drums and cymbals
  const drumMat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, side: THREE.DoubleSide });
  const shape = (parts) => {
    const g = lathe(parts);
    const col = new THREE.InstancedBufferAttribute(new Float32Array(200 * 3), 3);
    const fx = new THREE.InstancedBufferAttribute(new Float32Array(200 * 4), 4);
    g.setAttribute('iCol', col);
    g.setAttribute('iFx', fx);
    return { m: mesh(g, drumMat, 200, 2), col, fx, n: 0 };
  };
  const drum = shape(DRUM);
  const cym = shape(CYMBAL);
  // ---- flat things: bars (kick, beats, groove, runs), rings, soft light
  const tinted = (geo, mat, cap, order) => {
    const m = mesh(geo, mat, cap, order);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    return { m, n: 0, cap };
  };
  const basic = (o) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, ...o });
  const solid = tinted(new THREE.BoxGeometry(1, 1, 1), basic({ opacity: 0.92 }), 96, 1);
  const sheer = tinted(new THREE.BoxGeometry(1, 1, 1), basic({ opacity: 0.38 }), 160, 1);
  const lines = tinted(new THREE.BoxGeometry(1, 1, 1), basic({ opacity: 0.3 }), 64, 0);
  const rings = tinted(new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2), basic({ blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), 48, 3);
  const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.4, 'rgba(255,255,255,.4)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const glows = tinted(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), basic({ map: glowTex, blending: THREE.AdditiveBlending, opacity: 0.8 }), 48, 1);
  const shade = tinted(new THREE.BoxGeometry(1, 1, 1), basic({ opacity: 0.66 }), 220, 0); // a resting lane
  // your own kit's pads: a ring and a faint middle, drawn before the notes
  const edges = tinted(new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2), basic({ blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), 8, 1);
  const discs = tinted(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), basic({ opacity: 0.16, side: THREE.DoubleSide }), 8, 0);
  // ---- what a hit does: sparks, a ring running out, a blink, a short column of light, the kick's bar. All add light.
  const lit3 = (o) => basic({ blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...o });
  const shock = tinted(new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2), lit3(), 32, 3);
  const blink = tinted(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), lit3({ map: glowTex }), 32, 3);
  const beamGeo = new THREE.CylinderGeometry(0.7, 1, 1, 20, 1, true).translate(0, 0.5, 0);
  // (bright at the drum, gone at the top)
  beamGeo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: beamGeo.attributes.position.count }, (_, i) => Array(3).fill(1 - beamGeo.attributes.position.getY(i))).flat(), 3));
  const beam = tinted(beamGeo, lit3({ vertexColors: true, opacity: 0.4 }), 16, 3);
  const spark = tinted(new THREE.OctahedronGeometry(1), lit3(), 320, 3);
  const stamp = tinted(new THREE.BoxGeometry(1, 1, 1), lit3({ opacity: 0.85 }), 12, 3);
  // ---- words: one picture of them all, a little card each
  const sheet = document.createElement('canvas');
  sheet.width = COLS * 128;
  sheet.height = ROWS * 64;
  const wordsTex = new THREE.CanvasTexture(sheet);
  function drawWords() {
    const g = sheet.getContext('2d');
    g.clearRect(0, 0, sheet.width, sheet.height);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 8;
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(0,0,0,.75)';
    g.fillStyle = '#fff';
    WORDS.forEach((w, i) => {
      const x = (i % COLS) * 128 + 64;
      const y = Math.floor(i / COLS) * 64 + 34;
      g.font = `800 ${w.length > 7 ? 26 : w.length > 5 ? 30 : 42}px Archivo, system-ui, sans-serif`;
      outline(g, w, x, y, 122);
      g.fillText(w, x, y, 122);
    });
    wordsTex.needsUpdate = true;
  }
  drawWords();
  if (document.fonts) document.fonts.load('800 42px Archivo').then(drawWords).catch(() => {});
  const wordGeo = new THREE.PlaneGeometry(2, 1);
  const cells = new THREE.InstancedBufferAttribute(new Float32Array(128), 1);
  wordGeo.setAttribute('cell', cells);
  const wordMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { map: { value: wordsTex } },
    vertexShader: `attribute float cell; varying vec2 vU; varying vec3 vT; void main(){ vU = vec2((mod(cell, ${COLS}.0) + uv.x) / ${COLS}.0, 1.0 - (floor(cell / ${COLS}.0) + 1.0 - uv.y) / ${ROWS}.0); vT = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: 'uniform sampler2D map; varying vec2 vU; varying vec3 vT; void main(){ vec4 c = texture2D(map, vU); if (c.a < 0.05) discard; gl_FragColor = vec4(c.rgb * vT, c.a); }',
  });
  const words = tinted(wordGeo, wordMat, 128, 4);
  // ---- the road itself (made again only when the layout changes)
  const roadMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const road = new THREE.Mesh(new THREE.BufferGeometry(), roadMat);
  road.frustumCulled = false;
  road.renderOrder = -1;
  root.add(road);
  // ---- the score
  const card = document.createElement('canvas');
  card.width = 512;
  card.height = 128;
  const cardTex = new THREE.CanvasTexture(card);
  const cardMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.2), new THREE.MeshBasicMaterial({ map: cardTex, transparent: true, depthWrite: false, fog: false }));
  root.add(cardMesh);
  let cardSig = '';

  let L = layout(true);
  let mode = 'air'; // air, flat (a plugged-in kit, not placed), mine (on your kit), find (placing it)
  let air = true;
  let built = null;
  const pt = [0, 0, 0, 0];
  const pt2 = [0, 0, 0, 0];
  const m4 = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const E = new THREE.Euler();
  const P = new THREE.Vector3();
  const S = new THREE.Vector3();
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.75);
  const flat = new THREE.Quaternion();
  const C = new THREE.Color();
  const WHITE = new THREE.Color('#ffffff');
  const GOLD = new THREE.Color('#ffd640');
  const PALE = new THREE.Color('#cdeefa');
  const TEAL = new THREE.Color('#4fd8c4');
  const ORANGE = new THREE.Color('#ff8a3c');
  const EARLY = new THREE.Color('#8fdcff');
  const colour = HEX.map((h) => new THREE.Color(h));
  const dim = new THREE.Color('#555a66');

  function buildRoad() {
    const pos = [];
    const col = [];
    const idx = [];
    const a = [0, 0, 0];
    const strip = (lane, from, to, rgb, alpha, lift) => {
      const N = 48;
      const start = pos.length / 3;
      for (let k = 0; k <= N; k++) {
        // (more pieces near you, where it curves and is seen biggest)
        const u = L.len * (k / N) ** 1.4;
        const far = 1 - Math.max(0, (u / L.len - 0.6) / 0.4);
        lanePoint(L, lane, u, a);
        const s = u >= L.bend ? 1 : Math.max(0.6, u / L.bend);
        pos.push(a[0] + from * s, a[1] + lift, a[2], a[0] + to * s, a[1] + lift, a[2]);
        for (let j = 0; j < 2; j++) col.push(rgb.r, rgb.g, rgb.b, alpha * far);
        if (k) {
          const n = start + k * 2;
          idx.push(n - 2, n - 1, n, n - 1, n + 1, n);
        }
      }
    };
    const floor = new THREE.Color('#0c2a3a');
    const rail = new THREE.Color('#50e8ff');
    const w = L.lane;
    L.lanes.forEach((i, k) => {
      strip(i, -w * 0.48, w * 0.48, floor, L.mine ? 0.7 : 0.88, -0.006);
      strip(i, -w * 0.07, w * 0.07, colour[i], 0.45, -0.003);
      if (k === 0) strip(i, -w * 0.55, -w * 0.48, rail, 0.9, 0);
      if (k === L.lanes.length - 1) strip(i, w * 0.48, w * 0.55, rail, 0.9, 0);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx);
    road.geometry.dispose();
    road.geometry = g;
    cardMesh.position.set(0, L.mine ? L.roadY + 0.45 : L.air ? -0.22 : 0.42, L.air ? -2.3 : -2.2);
  }

  // ---------------------------------------------------------- the part --
  let part = null; // the chart's drums, as sent
  let N = []; // [t, piece, strength, open for, hand]
  let was = new Int8Array(0); // 0 to come, 1 hit, -1 missed
  let beats = []; // [t, number in its bar (0 first), beats in the bar]
  let lit = 0;
  let prev = 0;
  let songT = 0;
  let speed = 1;
  let lastHit = -1e9; // when you last hit something (ms)
  let drummed = 0; // the notes the song's drummer has got to
  function load(p) {
    part = p;
    N = p.notes || [];
    was = new Int8Array(N.length);
    beats = [];
    const bars = p.bars || [];
    for (let i = 0; i < bars.length; i++) {
      const [t, n] = bars[i];
      const next = bars[i + 1] ? bars[i + 1][0] : t + (i ? t - bars[i - 1][0] : 2);
      for (let k = 0; k < n; k++) beats.push([t + ((next - t) * k) / n, k]);
    }
    drummed = lit = prev = 0;
  }
  function after(list, t) {
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (list[m][0] < t) lo = m + 1;
      else hi = m;
    }
    return lo;
  }
  /** How many beats in, and back: from the beats sent. */
  function beatOf(t) {
    const n = beats.length;
    if (n < 2) return t * 2;
    const i = Math.max(0, Math.min(n - 2, after(beats, t) - 1));
    return i + (t - beats[i][0]) / (beats[i + 1][0] - beats[i][0] || 0.5);
  }
  function timeOf(b) {
    const n = beats.length;
    if (n < 2) return b / 2;
    const i = Math.max(0, Math.min(n - 2, Math.floor(b)));
    return beats[i][0] + (b - i) * (beats[i + 1][0] - beats[i][0]);
  }

  // ------------------------------------------------------------- hits --
  const pads = Array.from({ length: 8 }, () => ({ at: -1e9, v: 0, p: 0, yours: false }));
  // the last hits, for what flies off them (made once, used round and round)
  const bursts = Array.from({ length: 24 }, () => ({ at: -1e9, pad: 0, p: 0, yours: false, seed: 0 }));
  let burstNo = 0;
  const word = { at: -1e9, pad: 0, early: false };
  /** Pad i was struck. v: how hard; good: on a note; yours: not the song's own drummer. */
  function light(i, v, wall, good = true, yours = true) {
    const q = pads[i];
    q.at = wall;
    q.v = v;
    q.yours = yours;
    q.p = (0.35 + 0.65 * v) * (good ? 1 : 0.65) * (yours ? 1 : 0.35);
    const b = bursts[burstNo++ % bursts.length];
    b.at = wall;
    b.pad = i;
    b.p = q.p;
    b.yours = yours;
    b.seed = (burstNo * 29) % SPRAY.length;
  }
  /** A drum was hit, here or on the PC's kit: light it now, and take the note it belongs to. → was there one. */
  function struck(i, v, t, wall) {
    lastHit = wall;
    const w = WINDOW * speed;
    let best = -1;
    let bd = w;
    for (let pass = 0; pass < 2 && best < 0; pass++) {
      for (let k = after(N, t - w); k < N.length && N[k][0] <= t + w; k++) {
        const d = Math.abs(N[k][0] - t);
        if (was[k] || d > bd) continue;
        if (pass ? !(NEAR_AS[i] || []).includes(N[k][1]) && L.to[N[k][1]] !== L.to[i] : N[k][1] !== i) continue;
        best = k;
        bd = d;
      }
    }
    light(L.to[i], v, wall, best >= 0);
    if (best < 0) return false;
    was[best] = 1;
    const ms = ((t - N[best][0]) / speed) * 1000;
    if (Math.abs(ms) > 35) (word.at = wall), (word.pad = L.to[i]), (word.early = ms < 0);
    return true;
  }
  // the controllers' buzz: a sharp knock and a short tail. [strength, ms] twice, and when the tail starts
  const BUZZ = { drum: [1, 16, 0.45, 38, 18], cym: [0.65, 12, 0.3, 30, 24], kick: [1, 18, 0.6, 40, 20] };
  let pointers = [];
  const buzzNo = [0, 0];
  function pulse(a, v, ms) {
    try {
      const q = a.pulse(Math.max(0, Math.min(1, v)), ms);
      if (q && q.catch) q.catch(() => {});
    } catch (_) {}
  }
  function buzz(pointer, kind, strength) {
    const gp = pointer && pointer.source && pointer.source.gamepad;
    const a = gp && gp.hapticActuators && gp.hapticActuators[0];
    if (!a || !a.pulse) return;
    const [v1, ms1, v2, ms2, then] = BUZZ[kind];
    const no = (buzzNo[pointer.i] += 1);
    pulse(a, v1 * strength, ms1);
    // (not over the knock of a newer hit)
    setTimeout(() => buzzNo[pointer.i] === no && pulse(a, v2 * strength, ms2), then);
  }
  // the headset's own speakers, so a pad sounds the moment the stick lands (speakers(): { ctx, node }, once unlocked)
  let wired = false;
  function wire() {
    if (wired || !speakers()) return;
    wired = true;
    drumSound.useBus({ extraOut: async () => speakers(), addEventListener() {}, extraLatency: 0 });
    drumSound.ensure().catch(() => (wired = false));
  }
  /** → true when it sounds here (then the PC keeps quiet about it). */
  function sound(i, v) {
    try {
      if (!wired || !drumSound.ctx) return false;
      drumSound.hit(IDS[i], v, { always: true });
      return true;
    } catch (_) {
      return false;
    }
  }
  function play(i, v, pointer, ago = 0) {
    const quiet = sound(i, v);
    const wall = performance.now();
    const good = struck(i, v, songT - (ago / 1000) * speed, wall);
    send({ type: 'drum-hit', piece: IDS[i], vel: Math.round(v * 100) / 100, at: pcNow() - ago - offset(), open: false, quiet });
    const strength = (0.35 + 0.65 * v) * (good ? 1 : 0.7);
    // the kick is felt in both hands
    if (i === KICK) for (const p of pointers) buzz(p, 'kick', strength);
    else buzz(pointer, CYM[i] ? 'cym' : 'drum', strength);
  }

  // ----------------------------------------------------------- sticks --
  const sticks = [new Stick(), new Stick(), new Stick(), new Stick()]; // two controllers, two hands
  const wood = new THREE.MeshStandardMaterial({ color: 0xe0b374, roughness: 0.55, emissive: 0x2a1d0c });
  const rods = [];
  function rod(ctrl) {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.008, STICK + 0.04, 10).rotateX(-Math.PI / 2), wood);
    shaft.position.z = -(STICK - 0.04) / 2;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.01, 12, 8), wood);
    tip.position.z = -STICK;
    g.add(shaft, tip);
    ctrl.add(g);
    return g;
  }
  const tipAt = new THREE.Vector3();
  const lastKick = [0, 0];
  // the grips: who has hold, and where they were when they took it
  const held = [null, null];
  let grab = null; // { kit, from, who }
  const gripAt = (p) => {
    tipAt.setFromMatrixPosition(p.ctrl.matrixWorld);
    base.worldToLocal(tipAt);
    return [tipAt.x, tipAt.y, tipAt.z];
  };
  function regrab() {
    const who = held.filter(Boolean);
    grab = who.length ? { kit: { ...kit }, who, from: who.map(gripAt) } : null;
  }

  function setLayout(m) {
    mode = m;
    air = m === 'air';
    const key = m === 'mine' ? `mine ${size} ${JSON.stringify(mine.pads)}` : m === 'air' ? 'air' : 'flat';
    if (built === key) return;
    built = key;
    L = m === 'mine' ? mineLayout(mine.pads, size) : layout(air);
    buildRoad();
    for (const s of sticks) s.armed.fill(0), s.lost();
  }
  function place() {
    const home = mode === 'mine' || mode === 'find' ? scene : base; // (your kit is in the room, wherever the highway is)
    if (root.parent !== home) home.add(root);
    if (mode === 'find' || mode === 'mine') {
      const at = mode === 'mine' ? room : null;
      root.position.set(at ? at.x : 0, at ? at.y : 0, at ? at.z : 0);
      root.rotation.set(0, at ? at.yaw : 0, 0);
      root.scale.setScalar(1);
    } else if (air) {
      root.position.set(kit.x, kit.y, kit.z);
      root.rotation.set(0, kit.yaw, 0);
      root.scale.setScalar(kit.s);
    } else {
      // where the other highways are, tilted and sized as you set them
      root.position.copy(hw.position);
      root.rotation.copy(hw.rotation);
      root.scale.copy(hw.scale);
    }
  }

  // ------------------------------------------------------------ drawing --
  function put(kind, x, y, z, r, h, i, glow = 0, onKit = 0, dead = 0, solidity = 1, swing = 0) {
    const s = kind ? cym : drum;
    if (s.n >= 200) return;
    s.m.setMatrixAt(s.n, m4.compose(P.set(x, y, z), Q.setFromEuler(E.set(swing, 0, swing * 0.4)), S.set(r, h, r)));
    const c = raw[i];
    s.col.setXYZ(s.n, c[0], c[1], c[2]);
    s.fx.setXYZW(s.n, solidity, glow, onKit, dead);
    s.n++;
  }
  function item(set, x, y, z, sx, sy, sz, c, k = 1, q = flat) {
    if (set.n >= set.cap || k <= 0.01) return;
    set.m.setMatrixAt(set.n, m4.compose(P.set(x, y, z), q, S.set(sx, sy, sz)));
    set.m.setColorAt(set.n, C.copy(c).multiplyScalar(k));
    set.n++;
  }
  function say(cell, x, y, z, h, c, k = 1) {
    if (cell === undefined || words.n >= words.cap || k <= 0.05) return;
    cells.array[words.n] = cell;
    item(words, x, y, z, h, h, h, c, k, tilt);
  }
  const sets = [discs, edges, shade, solid, sheer, lines, rings, glows, words, shock, blink, beam, spark, stamp];

  const ahead = new THREE.Vector3(0, 0, 1);
  const way = new THREE.Vector3();
  const lean = new THREE.Quaternion();
  const BLACK = new THREE.Color(0, 0, 0);
  const end = [0, 0, 0];
  /** A flat strip from pt to pt2, lying as the road does (it slopes and curves). */
  function span(set, w, h, up, c, k = 1) {
    way.set(pt[0] - pt2[0], pt[1] - pt2[1], pt[2] - pt2[2]);
    const long = way.length();
    if (long > 1e-4) item(set, (pt[0] + pt2[0]) / 2, (pt[1] + pt2[1]) / 2 + up, (pt[2] + pt2[2]) / 2, w, h, long, c, k, lean.setFromUnitVectors(ahead, way.divideScalar(long)));
  }
  /** Darkens a lane from u0 to u1 metres off: in short pieces where it curves. */
  function rest(i, u0, u1) {
    for (let a = u0; a < u1 - 0.005; ) {
      const b = Math.min(u1, a + (a < 1.2 ? 0.13 : 0.4));
      lanePoint(L, i, a, pt);
      lanePoint(L, i, b, pt2);
      span(shade, L.lane * 0.96 * (b >= L.bend ? 1 : Math.max(0.6, b / L.bend)), 0.001, -0.001, BLACK);
      a = b;
    }
  }

  /** A damped spring: down fast, back, over once, still. Its deepest is 1. */
  const spring = (age) => (age < 0 || age > 0.36 ? 0 : Math.exp(-age * 12) * Math.sin(age * 24) * 1.95);

  /** What flies off the drums just hit. None of it hides a note: it only adds light, and is soon gone. */
  function drawHits(wall) {
    for (const b of bursts) {
      const age = (wall - b.at) / 1000;
      if (age < 0 || age > 0.45) continue;
      const q = L.pads[b.pad];
      const [x, y, z] = q.c;
      const c = colour[b.pad];
      const left = 1 - age / 0.45;
      if (calm) continue; // (the drum's own light says it)
      if (b.pad === KICK) {
        // a bar, never a ring (that would be in front of the drums round it): it stamps the road beyond the drums, and
        // another bar runs a little way up it
        roadPoint(L, 0.4, pt);
        item(stamp, 0, pt[1] + 0.008, pt[2], L.width * (0.75 + 0.3 * Math.min(1, age * 14)), 0.005, 0.012 + 0.022 * b.p * left, c, left * left * b.p * 0.8);
        roadPoint(L, 0.4 + age * 1.6, pt);
        item(stamp, 0, pt[1] + 0.006, pt[2], L.width, 0.003, 0.008, c, left * left * b.p * 0.6);
      }
      // the blink: white, gone in a tenth of a second
      if (b.yours && age < 0.1) item(blink, x, y + 0.008, z, q.r * (1 + b.p * 0.5), 1, q.r * (b.pad === KICK ? 0.6 : 1 + b.p * 0.5), WHITE, (1 - age / 0.1) * b.p * (b.pad === KICK ? 0.35 : 0.6));
      // a ring running outward (gone before it's over the next drum)
      const wide = q.r * (1 + (age / 0.45) ** 0.6 * 0.7 * b.p);
      if (b.pad !== KICK) item(shock, x, y + 0.006, z, wide, 1, wide, c, left * left * b.p * 1.3);
      // a short column of light
      if (b.yours && age < 0.2 && b.pad !== KICK) item(beam, x, y, z, q.r * 0.6, 0.06 + 0.12 * b.p, q.r * 0.6, c, (1 - age / 0.2) * b.p);
      // sparks, up and out
      const many = Math.round(b.yours ? 6 + 16 * b.p : 10 * b.p);
      for (let n = 0; n < many; n++) {
        const [dx, dz, out, up] = SPRAY[(b.seed + n) % SPRAY.length];
        const fly = age * (0.8 + 0.7 * b.p);
        const far = q.r * (0.25 + 1.3 * out) + out * fly * 1.6;
        const size = 0.006 * left * (0.5 + b.p) * (0.6 + up);
        // (long the way they fly: streaks, not dots)
        way.set(dx * out, up - 3.6 * age, dz * out).normalize();
        item(spark, x + dx * far, y + 0.01 + up * fly - 1.8 * age * age, z + dz * far, size * 0.55, size * 0.55, size * 2.4, n % 3 ? c : WHITE, left, lean.setFromUnitVectors(ahead, way));
      }
    }
  }

  /** Words over two lines at most; what doesn't fit is left off. */
  function twoLines(g, words, wide) {
    const out = [''];
    for (const w of words.split(/\s+/)) {
      const at = out.length - 1;
      const more = out[at] ? `${out[at]} ${w}` : w;
      if (!out[at] || g.measureText(more).width <= wide) out[at] = more;
      else if (!at) out.push(w);
      else {
        out[at] += '…';
        break;
      }
    }
    return out;
  }
  /** said: what comes before anything the drums have to say (the computer is gone, the count to the song). */
  function drawCard(st, title, said) {
    const sc = st && st.dscore;
    const acc = sc && sc.judged ? Math.round(sc.acc * 100) : -1;
    const run = sc ? sc.streak : 0;
    // (failed: why there's no part, from a PC that says so)
    const note = said || (part && part.failed ? String(part.failed) : st && st.dprompt ? st.dprompt : !part || part.writing ? 'Reading the drums on the computer…' : !N.length ? 'No drum notes here' : '');
    const sig = `${title}|${acc}|${run}|${note}`;
    if (sig === cardSig) return;
    cardSig = sig;
    const g = card.getContext('2d');
    g.clearRect(0, 0, 512, 128);
    g.fillStyle = 'rgba(10,12,16,.62)';
    g.beginPath();
    g.roundRect(0, 0, 512, 128, 22);
    g.fill();
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = '#eceef6';
    g.font = '800 30px Archivo, system-ui, sans-serif';
    g.fillText(title, 22, 40, 320);
    g.fillStyle = note ? '#ffb547' : '#97a3aa';
    g.font = '500 22px Archivo, system-ui, sans-serif';
    // (nothing scored yet: the words have the whole width)
    const wide = note && acc < 0 ? 468 : 330;
    const lines = twoLines(g, note || (run ? `${run} in a row` : 'Play along when you’re ready'), wide);
    lines.forEach((l, i) => g.fillText(l, 22, lines.length > 1 ? 76 + i * 28 : 90, wide));
    g.textAlign = 'right';
    g.fillStyle = '#ffb547';
    g.font = '800 48px Archivo, system-ui, sans-serif';
    if (wide < 400) g.fillText(acc < 0 ? '–' : `${acc}%`, 490, 64);
    cardTex.needsUpdate = true;
  }

  function draw(t, wall, playing) {
    const o = (part && part.opts) || {};
    const read = o.read !== false;
    drum.n = cym.n = 0;
    for (const s of sets) s.n = 0;
    const bt = beatOf(t);
    // one steady speed, never tied to the beat (a wobble in the tempo pulled the whole road along: see drumroad.js)
    const zs = L.len / 2.4;
    const until = t + L.len / zs;
    const joined = wall - lastHit < ALONE * 1000;
    const laneW = L.lane;
    const wide = L.width;

    // the lanes this half bar doesn't need go dark
    const R = part.lanes || [];
    for (let k = Math.max(0, after(R, t) - 1); k < R.length && R[k][0] <= until; k++) {
      const [t0, t1, mask] = R[k];
      const a = Math.max(0, (t0 - t) * zs);
      const b = Math.min(L.len, (t1 - t) * zs);
      if (b <= a) continue;
      for (const i of L.lanes) {
        let needed = false;
        for (let p = 0; p < 7; p++) if (L.to[p] === i && mask & (1 << p)) needed = true;
        if (!needed) rest(i, a, b);
      }
    }

    // beats across the road, counted down its left side
    for (let k = after(beats, t - 0.05); k < beats.length && beats[k][0] <= until; k++) {
      const u = (beats[k][0] - t) * zs;
      const bar = beats[k][1] === 0;
      kickPoint(L, u, pt);
      const w = pt[3];
      roadPoint(L, u, pt);
      if (u > 0.15) item(lines, 0, pt[1] - 0.002, pt[2], L.air && !L.mine ? w : wide, 0.002, bar ? 0.014 : 0.005, PALE, bar ? 1.3 : 0.6);
      if (o.count !== false && u > 0.15) say(BEAT[beats[k][1]], -wide / 2 - 0.12, pt[1] + 0.02, pt[2], bar ? 0.07 : 0.052, bar ? GOLD : PALE, Math.min(1, (L.len - u) * 2));
    }
    if (read) {
      // the same groove, a new one, or a fill: a coloured line down the right
      for (const q of part.groove || []) {
        const [t0, t1, same, fill, left] = q;
        if (t1 < t || t0 > until) continue;
        const a = Math.max(L.bend, (t0 - t) * zs);
        const b = Math.min(L.len, (t1 - t) * zs);
        const c = fill ? ORANGE : same ? TEAL : GOLD;
        if (b > a + 0.02) {
          roadPoint(L, a + 0.01, pt), roadPoint(L, b - 0.01, pt2);
          pt[0] = pt2[0] = wide / 2 + 0.05;
          span(solid, 0.018, 0.004, 0, c, same ? 0.5 : 0.95);
        }
        const u = (t0 - t) * zs;
        if (u > L.bend * 0.6 && u < L.len && !fill) roadPoint(L, u, pt), say(same ? SAME[left] : CELL.get('NEW'), wide / 2 + (same ? 0.23 : 0.18), pt[1] + 0.02, pt[2], 0.056, c);
      }
      // a fast run is one block with its number
      for (const [t0, t1, i, many] of part.rolls || []) {
        if (t1 < t || t0 > until) continue;
        const a = Math.max(0, (t0 - t) * zs - 0.03);
        const b = Math.min(L.len, (t1 - t) * zs + 0.03);
        const pieces = 4;
        for (let k = 0; k < pieces; k++) {
          const u = a + ((b - a) * (k + 0.5)) / pieces;
          const half = ((b - a) / pieces) * 0.49;
          if (i === KICK) kickPoint(L, u - half, pt), kickPoint(L, u + half, pt2);
          else lanePoint(L, i, u - half, pt), lanePoint(L, i, u + half, pt2);
          span(sheer, i === KICK ? pt[3] : laneW * 0.9, 0.004, 0.008, colour[i]);
        }
        const u = (a + b) / 2;
        if (i === KICK) kickPoint(L, u, pt);
        else lanePoint(L, i, u, pt);
        say(ROLL[many], pt[0], pt[1] + 0.07, pt[2], 0.05, WHITE);
      }
    }
    for (const q of part.groove || []) {
      const u = (q[0] - t) * zs;
      if (q[3] && u > L.bend * 0.6 && u < L.len * 0.8) roadPoint(L, u, pt), say(CELL.get('FILL'), wide / 2 + 0.18, pt[1] + 0.02, pt[2], 0.056, GOLD);
    }

    // nobody playing: the song's drummer strikes them, softly
    const now = after(N, t);
    if (playing && !joined && now > drummed && now - drummed < 8) {
      for (let k = drummed; k < now; k++) light(L.to[N[k][1]], N[k][2], wall, true, false);
    }
    drummed = now;

    // the notes, the farthest first
    const from = after(N, t - 1.2);
    for (let k = after(N, until) - 1; k >= from; k--) {
      const n = N[k];
      const [nt, i, v, open, side] = n;
      const u = (nt - t) * zs;
      // (nobody playing: each one lights its drum by itself, as on the PC)
      if (!was[k] && nt < t - WINDOW * speed) was[k] = joined ? -1 : 1;
      const hit = was[k] === 1 && nt <= t + WINDOW;
      const miss = was[k] === -1;
      if (hit || u < -0.14) continue;
      const fade = Math.min(1, (L.len - u) / (L.len * 0.25));
      const near = u < L.bend ? 1 - Math.max(0, u) / L.bend : 0;
      if (i === KICK) {
        kickPoint(L, u, pt);
        const two = side === 'L' || side === 'R';
        const w = two ? pt[3] * 0.48 : pt[3] * 0.98;
        item(solid, pt[0] + (two ? (side === 'L' ? -1 : 1) * pt[3] * 0.25 : 0), pt[1] + 0.015, pt[2], w, 0.022, 0.034, miss ? dim : colour[i], fade);
        continue;
      }
      lanePoint(L, i, u, pt);
      const soft = v < 0.4;
      const hard = v >= 0.88;
      const far = laneW * (soft ? 0.27 : hard ? 0.47 : 0.4);
      const r = far + (L.pads[i].r * (soft ? 0.45 : 0.7) - far) * near;
      put(CYM[i], pt[0], pt[1] + (CYM[i] ? 0.012 : 0.001), pt[2], r, r * (CYM[i] ? 1 : soft ? 0.6 : 0.8), i, miss ? 0 : hard ? 0.2 : 0.05 * near, 0, miss ? 1 : 0, fade);
      if (miss) continue;
      if (hard) item(rings, pt[0], pt[1] + r * 0.45, pt[2], r * 1.14, 1, r * 1.14, WHITE, fade * 0.8);
      if (open) {
        const b = Math.min(L.len, (nt + open - t) * zs);
        for (let a = u; a < b - 0.005; a += 0.3) {
          lanePoint(L, i, a, pt), lanePoint(L, i, Math.min(b, a + 0.3), pt2);
          span(sheer, laneW * 0.42, 0.004, 0.02, colour[i]);
        }
      }
      if (o.hands && side && u < 1.6) say(CELL.get(side), pt[0], pt[1] + r * 0.6 + 0.02, pt[2], 0.026, WHITE);
    }

    // the kit: the pads you hit (or the line the notes land on)
    const next = after(N, t - 0.02);
    // the kick makes the drums jump a little (not your real ones)
    const kicked = (wall - pads[KICK].at) / 1000;
    const jump = calm || L.mine || kicked < 0 || kicked > 0.14 ? 0 : Math.sin((kicked / 0.14) * Math.PI) * 0.012 * pads[KICK].p;
    for (let i = 0; i < 8; i++) {
      if (L.to[i] !== i) continue; // (not one you have: its notes go to another)
      const q = L.pads[i];
      const hitAt = pads[i];
      const age = (wall - hitAt.at) / 1000;
      const k = Math.max(0, 1 - age * 5) * (hitAt.yours ? 0.4 + 0.6 * hitAt.v : 0.3);
      // knocked down and springing back: a full hit goes about 4 cm
      const dip = calm ? 0 : spring(age) * 0.042 * hitAt.p;
      const [x, y, z] = q.c;
      if (i === KICK) {
        // a bar like the ones that come down the road, not a round pad: a foot (or a trigger) plays it, never a stick
        const w = L.air ? q.r * 2 : wide;
        const deep = L.air ? q.r * 0.55 : 0.028;
        item(solid, x, y - dip * 0.8, z, w, 0.022, deep, colour[i], 0.45 + 0.55 * k);
        if (k) item(glows, x, y + 0.012, z, w * 0.7, 1, deep * 1.6, colour[i], k);
      } else if (L.mine) {
        // your real drum stays in sight: a ring round it with a faint middle, lit when you hit
        item(discs, x, y, z, q.r, 1, q.r, colour[i], 0.8 + 0.6 * k);
        item(edges, x, y + 0.006, z, q.r, 1, q.r, colour[i], 0.8 + 0.6 * k);
        if (k) item(glows, x, y + 0.004, z, q.r * 1.3, 1, q.r * 1.3, colour[i], k);
      } else {
        // a cymbal tips away and swings; a drum goes down
        const swing = calm || !CYM[i] || age > 1.6 ? 0 : -Math.cos(age * 17) * Math.exp(-age * 3.2) * Math.min(1, age * 30) * 0.42 * hitAt.p;
        const down = jump - (CYM[i] ? dip * 0.35 : dip);
        put(CYM[i], x, y - (CYM[i] ? 0.014 : q.r * 0.42) + down, z, q.r, q.r * (CYM[i] ? 0.9 : 0.8), i, k * 0.8, 1, 0, 1, swing);
        item(glows, x, y - 0.03 + down, z, q.r * 1.7, 1, q.r * 1.7, colour[i], 0.22 + 0.75 * k);
      }
      // the next one for this pad: light filling it from the middle, at its rim when it's time. (It used to be a ring closing
      // in from outside, which lay over the drums beside it: whose ring was whose?)
      for (let n = next; n < N.length && N[n][0] < t + 0.6; n++) {
        if (L.to[N[n][1]] !== i || was[n] || !playing) continue;
        const left = Math.max(0, N[n][0] - t) / 0.6;
        const full = 1 - left;
        if (i === KICK) item(solid, x, y + 0.013, z, (L.air ? q.r * 2 : wide) * full, 0.004, L.air ? q.r * 0.55 : 0.028, WHITE, 0.15 + 0.35 * full);
        else item(rings, x, y + (CYM[i] && !L.mine ? 0.02 : 0.006), z, q.r * full, 1, q.r * full, WHITE, 0.35 + 0.65 * full);
        break;
      }
      if (o.names !== false) say(i === KICK && L.air ? (L.mine ? KICK_BY.mine : KICK_BY.air) : NAME[i], x, y - (i === KICK ? 0.045 : 0.035), z + (i === KICK && L.air ? q.r * 0.3 : q.r) + (L.air ? 0.012 : 0.05), !L.air ? 0.02 : i === KICK ? 0.042 : 0.024, PALE, 0.95);
    }
    drawHits(wall);
    const age = (wall - word.at) / 1000;
    if (age < 0.6) {
      const [x, y, z] = L.pads[word.pad].c;
      say(CELL.get(word.early ? 'early' : 'late'), x, y + 0.09 + (calm ? 0 : age * 0.08), z, 0.034, word.early ? EARLY : ORANGE, 1 - age / 0.6);
    }

    for (const s of [drum, cym]) {
      s.m.count = s.n;
      s.m.instanceMatrix.needsUpdate = true;
      s.col.needsUpdate = true;
      s.fx.needsUpdate = true;
    }
    for (const s of sets) {
      s.m.count = s.n;
      s.m.instanceMatrix.needsUpdate = true;
      s.m.instanceColor.needsUpdate = true;
    }
    cells.needsUpdate = true;
  }

  /** Placing the kit: a ring where each drum has been found. */
  function drawFound(wall) {
    drum.n = cym.n = 0;
    for (const s of sets) s.n = 0;
    for (let i = 0; i < 7; i++) {
      const p = finder.place(i);
      if (!p) continue;
      const k = Math.max(0, 1 - (wall - pads[i].at) / 500);
      const r = (CYM[i] ? 0.17 : 0.14) * size;
      item(rings, p[0], p[1], p[2], r, 1, r, colour[i], 0.8 + k);
      item(glows, p[0], p[1] - 0.004, p[2], r, 1, r, colour[i], 0.25 + 0.75 * k);
      say(NAME[i], p[0], p[1] + 0.05, p[2], 0.03, PALE, 1);
    }
    for (const s of [drum, cym]) s.m.count = 0;
    for (const s of sets) {
      s.m.count = s.n;
      s.m.instanceMatrix.needsUpdate = true;
      s.m.instanceColor.needsUpdate = true;
    }
    cells.needsUpdate = true;
  }
  const headAt = [0, 0, 0];

  return {
    root,
    /** On your own kit now: only the kit makes hits, and hands holding sticks press nothing. */
    get mine() {
      return root.visible && mode === 'mine';
    },
    get finding() {
      return finding;
    },
    /** Where the score card is, in the room: the words and the singing lane stand over it. */
    cardAt(out) {
      cardMesh.updateWorldMatrix(true, false);
      return cardMesh.localToWorld(out.set(0, 0, 0));
    },
    /** For the menu. */
    info: () => ({ air, mine: mode === 'mine', saved: !!mine, found: finder.count, kick: finder.kick, finding }),
    /** True once, when a kit is plugged in and hasn't been placed: time to offer it. */
    offer(st) {
      if (offered || !root.visible || !st || !st.kit || finding || choice.mine === false || choice.kit === true || (mine && (room || spot.busy))) return false;
      return (offered = true);
    },
    find() {
      finder.clear();
      finding = true;
      offered = true;
      choice.mine = true;
      choice.kit = false;
    },
    /** For tests: as if drum i had been tapped at p. */
    tapped(i, p) {
      finder.taps[i] = [p];
    },
    findAgain() {
      finder.clear();
    },
    /** Done: keeps what was found. → false when nothing was. */
    finishFind() {
      if (!finding) return false;
      finding = false;
      const k = keptKit(finder.places(), headAt);
      if (!k) return false;
      mine = { pads: k.pads, uuid: mine && mine.uuid };
      room = k.frame;
      toAnchor = true;
      built = null;
      keep();
      return true;
    },
    cancelFind() {
      finding = false;
    },
    /** Air drums, your kit, or neither (a kit plugged in, not placed). */
    choose(what) {
      choice.kit = what === 'air';
      choice.mine = what === 'mine';
      keep();
    },
    size(dir) {
      size = Math.round(Math.max(0.7, Math.min(1.4, size + dir * 0.1)) * 10) / 10;
      keep();
    },
    /** A new time in the headset: the spot the kit hung on, if the headset still knows it. */
    session(s) {
      room = null;
      offered = false;
      spot.start(s, mine && mine.uuid).catch(() => {});
    },
    sessionEnd() {
      spot.clear();
      room = null;
      finding = false;
    },
    /** The headset moved its middle: what's in the room goes along (move: a pose → a pose; none: nobody can say). */
    moved(move) {
      if (move && room) room = move(room);
      else if (!move && !spot.anchor) room = null;
    },
    /** Every picture in the headset, for the spot in the room. */
    anchor(frame, ref, sure) {
      if (toAnchor) {
        if (room) spot.make(frame, ref, room);
        return;
      }
      const at = mine && spot.read(frame, ref, sure);
      if (at) room = at;
    },
    stats: () => ({ mode, air, drums: drum.n, cymbals: cym.n, words: words.n }),
    get air() {
      return air;
    },
    get kit() {
      return kit;
    },
    /** Where the pads are, for tests: in the room. */
    padAt(i) {
      root.updateWorldMatrix(true, false);
      return root.localToWorld(new THREE.Vector3(...L.pads[i].c)).toArray();
    },
    /** Where the kit's frame is, for tests. */
    get room() {
      return room;
    },
    /** Air drums on or off (kept for with a kit, and without). */
    setAir(on, hasKit) {
      choice[hasKit ? 'kit' : 'none'] = !!on;
      keep();
    },
    padsHome() {
      kit = { ...HOME };
      keep();
    },
    /** Once a frame. o: { part (null: no drums), st, now (song s), wall, dt, pointers, hands, playing, menuOpen, quiet, note } */
    frame(o) {
      const on = !!o.part;
      root.visible = on;
      if (!on) {
        for (const r of rods) if (r) r.visible = false;
        grab = null;
        return false;
      }
      const st = o.st || {};
      pointers = o.pointers;
      if (o.part !== part) load(o.part);
      headAt[0] = o.head.x;
      headAt[1] = o.head.y;
      headAt[2] = o.head.z;
      const onMine = !!st.kit && mine && room && choice.mine !== false && choice.kit !== true;
      setLayout(finding ? 'find' : onMine ? 'mine' : airOn(choice, !!st.kit) ? 'air' : 'flat');
      if (air) wire();
      road.visible = cardMesh.visible = mode !== 'find';
      speed = st.speed || 1;
      // (on your kit the notes run by what you hear, which is what your hits are scored by)
      songT = o.now + (mode === 'mine' && o.playing ? Number(st.lag) || 0 : 0);
      if (songT < prev - 0.05 || songT - prev > 0.5) {
        // a jump: what's ahead is to be played again
        was.fill(0, after(N, songT - 0.02));
        lastHit = -1e9;
      }
      prev = songT;
      if (grab) {
        kit = drag(grab.kit, grab.from, grab.who.map(gripAt));
      }
      place();
      root.updateWorldMatrix(true, false);
      for (const p of o.pointers) {
        const live = air && !o.quiet && p.source && !p.isHand;
        if (live && !rods[p.i]) rods[p.i] = rod(p.ctrl);
        if (rods[p.i]) rods[p.i].visible = !!live;
        if (p.shape && live) p.shape.visible = false;
        const c = sticks[p.i];
        if (live && !grab) {
          tipAt.set(0, 0, -STICK).applyMatrix4(p.ctrl.matrixWorld);
          root.worldToLocal(tipAt);
          const h = c.step(L.pads, tipAt.x, tipAt.y, tipAt.z, o.dt, o.wall);
          if (h) play(h.pad, h.vel, p, (1 - h.frac) * o.dt * 1000);
        } else c.lost();
        // bare hands: the pointing finger is the stick (not while the menu is there to be pressed)
        const d = o.hands[p.i];
        const h2 = sticks[2 + p.i];
        if (air && !o.quiet && !o.menuOpen && d.on) {
          tipAt.set(d.pts[INDEX_TIP * 3], d.pts[INDEX_TIP * 3 + 1], d.pts[INDEX_TIP * 3 + 2]);
          root.worldToLocal(tipAt);
          const h = h2.step(L.pads, tipAt.x, tipAt.y, tipAt.z, o.dt, o.wall);
          if (h) play(h.pad, h.vel, null);
        } else h2.lost();
      }
      if (mode === 'find') {
        // the tips: your pointing fingers, or your controllers
        for (const p of o.pointers) {
          const d = o.hands[p.i];
          if (d.on) finder.history.add(p.i, o.wall, d.pts[INDEX_TIP * 3], d.pts[INDEX_TIP * 3 + 1] - 0.008, d.pts[INDEX_TIP * 3 + 2]);
          else if (p.source && !p.isHand) {
            tipAt.set(0, 0, -0.03).applyMatrix4(p.ctrl.matrixWorld);
            finder.history.add(2 + p.i, o.wall, tipAt.x, tipAt.y, tipAt.z);
          }
        }
        const got = finder.step(o.wall, headAt);
        if (got >= 0) light(got, 1, o.wall);
        drawFound(o.wall);
        return true;
      }
      drawCard(st, (st.song && st.song.title) || 'Drums', o.note);
      draw(songT, o.wall, o.playing);
      return true;
    },
    /** A trigger pulled away from any button: the kick. */
    trigger(p) {
      if (!root.visible || !air || !p.source || p.isHand) return false;
      const wall = performance.now();
      if (wall - lastKick[p.i] > 60) play(KICK, 0.8, p);
      lastKick[p.i] = wall;
      return true;
    },
    /** A grip squeezed away from the panels: the pads come with it (not while the song plays). */
    squeeze(p, playing) {
      if (!root.visible || !air || playing || p.isHand) return false;
      held[p.i] = p;
      regrab();
      return true;
    },
    release(i) {
      if (!held[i]) return;
      held[i] = null;
      regrab();
      keep();
    },
    /** A hit on the kit plugged into the PC: { p: piece, v, at (the PC's clock) }. */
    pcHit(m) {
      const i = IDS.indexOf(m && m.p);
      if (i < 0 || !root.visible) return;
      if (finding) return finder.hit(i, (Number(m.at) || 0) - pcOffset() - performance.timeOrigin); // (on this headset's clock)
      const late = Math.max(0, Math.min(400, pcNow() - (Number(m.at) || 0)));
      struck(i, Math.max(0.45, Math.min(1, Number(m.v) || 0.7)), songT - (late / 1000) * speed, performance.now());
    },
  };
}
