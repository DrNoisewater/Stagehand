/**
 * The drum highway: the guitar's road (same style, room, rails, light and text, drawn with the same R3 and HX that
 * highway.js uses) with a lane for each drum. New here: real drums and cymbals coming at you, the kit you hit at the
 * front, and the kick as a bar right across the road.
 *
 * It stands and moves exactly as the guitar's road does: the same camera, so your background shows, and one steady
 * speed. (4.65 set the speed by the beats, from moment to moment: every wobble in the tempo pulled the whole floor
 * along, further the later in the song. The user: “it's all very dizzying”. Never tie the road to the beat again.)
 *
 * Easy reading: a fast run as one block with its number, and a line down the right edge that says whether the groove
 * stays the same.
 */
import * as THREE from '../vendor/three/three.module.min.js';
import { col, mixHex } from './highway3d.js';
import { APPROACH_UNITS } from './highway-layout.js';
import { LANES as KIT, pieceOf } from './kitpieces.js';

const ZS = APPROACH_UNITS; // distance per second: the guitar's, and it never changes
export const ZF = ZS * 4; // how far you see: four seconds, as on the guitar
const NEAR = 27; // words lie on the road up to here: further off they'd only be specks
const W1 = 1.16; // a lane's width
const PAST = 1.3;
const PLAIN = { floor: '#0c2a3a', lit: '#123f57', mid: '#1b5a78', line: '#3fb6d6', rail: '#50e8ff' }; // Classic's road
const FEEL = { subtle: 0.45, clear: 1, big: 1.5 }; // Hit feedback, as on guitar and bass
const one = (a) => (a > 1 ? 1 : a); // an alpha never over 1
const SKIN = { classic: 0, inferno: 1, neon: 2, synthwave: 3, frozen: 4, ocean: 5, totality: 6 }; // what the drums are made of
const LANES = KIT.map((k) => ({ hex: k.hex, kind: k.kind, piece: k.id, label: k.name }));
const KICK = pieceOf('kick').hex;
const laneOf = (p) => LANES.findIndex((l) => l.piece === p);
const xOf = (i) => (i - (LANES.length - 1) / 2) * W1;
const HALF = (LANES.length * W1) / 2;

const VS = /* glsl */ `
attribute vec3 iCol; attribute vec4 iFx; attribute float zone;
varying vec3 vN; varying vec3 vP; varying vec3 vL; varying vec3 vCol; varying vec4 vFx; varying float vZone;
void main() {
  vCol = iCol; vFx = iFx; vZone = zone; vL = position;
  vN = normalize(mat3(instanceMatrix) * normal);
  vec4 w = instanceMatrix * vec4(position, 1.0);
  vP = w.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * w;
}`;
// iFx: x how solid, y own light (a hard hit, a hit just landed), z 1 = the kit at the front, w 1 = missed
const FS = /* glsl */ `
uniform float zFar; uniform float uTime; uniform float uSkin; uniform vec4 uFog;
varying vec3 vN; varying vec3 vP; varying vec3 vL; varying vec3 vCol; varying vec4 vFx; varying float vZone;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 + 1.7) * 0.15; }
float cell(vec2 p) { vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); vec2 o = vec2(hash(i + g), hash(i + g + 31.7)); float d = length(g + o - f); if (d < a) { b = a; a = d; } else b = min(b, d); } return b - a; }
/** The drums and cymbals in each style's own stuff. zone 0 head, 1 hoop, 2 shell, 3 cymbal; kit 1 for the ones at the front. */
vec3 finish(vec3 c, vec3 N, vec3 V, float r, float d1, float s1, float s2, float fr, float kit) {
  vec3 hue = vCol; vec2 sp = vZone > 1.5 && vZone < 2.5 ? vec2(atan(vL.z, vL.x) * 1.6, vL.y * 3.0) : vL.xz * 2.4;
  float rim = vZone < 0.5 ? smoothstep(0.05, 0.0, abs(r - 0.72)) : vZone < 1.5 ? 1.0 : vZone > 2.5 ? smoothstep(0.86, 0.98, r) : 0.0;
  float mid = vZone < 0.5 ? 1.0 - smoothstep(0.0, 0.8, r) : 0.0;
  if (uSkin < 1.5) { // Inferno: black rock with the colour burning through the cracks
    float k = cell(sp * 2.2); float crack = smoothstep(0.16, 0.0, k); float heat = fbm(sp * 2.0 + vec2(uTime * 0.25, -uTime * 0.18));
    vec3 rock = vec3(0.10, 0.075, 0.065) * (0.5 + 0.9 * d1) * (0.7 + 0.6 * fbm(sp * 9.0)) + s1 * 0.10; vec3 fire = mix(hue, vec3(1.0, 0.85, 0.5), 0.35 * heat);
    vec3 o = mix(rock, fire * 1.25, crack * (0.55 + 0.7 * heat)); o = mix(o, mix(hue, fire, heat) * (0.75 + 0.5 * heat), mid * mix(0.95, 0.25, kit) + (vZone > 2.5 ? 0.45 : 0.0));
    return mix(o, mix(hue, vec3(1.0, 0.9, 0.7), 0.35) * 1.1, rim * 0.9);
  }
  if (uSkin < 2.5) { // Neon Crystal: cut glass lit from its edges
    float facet = floor(atan(vL.z, vL.x) / 6.28318 * 12.0); float fl = 0.5 + 0.5 * sin(facet * 2.4 + N.y * 3.0); float cut = smoothstep(0.06, 0.0, abs(fract(atan(vL.z, vL.x) / 6.28318 * 12.0) - 0.5) - 0.44);
    vec3 o = hue * (0.10 + 0.34 * fl * (0.4 + d1)) + hue * fr * 0.9 + s1 * 0.8 + s2 * 0.4 + hue * (1.0 - cut) * 0.35 * (vZone < 0.5 || vZone > 2.5 ? smoothstep(0.1, 0.7, r) : 1.0);
    o += hue * mid * mix(0.75, 0.10, kit) + (vZone > 2.5 ? hue * smoothstep(0.03, 0.0, abs(fract(r * 4.0) - 0.5) * 0.25) * 0.7 : vec3(0.0));
    return mix(o, mix(hue, vec3(1.0), 0.55) * 1.15, rim);
  }
  if (uSkin < 3.5) { // Synthwave: chrome with a sunset in it
    vec3 R = reflect(-V, N); float h = R.y * 0.5 + 0.5; vec3 sky = mix(vec3(1.0, 0.42, 0.55), vec3(0.16, 0.05, 0.38), smoothstep(0.50, 0.95, h)); vec3 gnd = mix(vec3(0.05, 0.02, 0.12), vec3(0.25, 0.85, 1.0), smoothstep(0.40, 0.5, h) * 0.6); vec3 chrome = h > 0.5 ? sky : gnd;
    vec3 o = mix(chrome, hue, vZone < 1.5 && vZone > 0.5 ? 0.25 : 0.52) * (0.55 + 0.6 * d1) + s1 * 0.9;
    if (vZone < 0.5) { float g = smoothstep(0.06, 0.0, abs(fract(vL.x * 5.0) - 0.5) * 0.4) + smoothstep(0.06, 0.0, abs(fract(vL.z * 5.0) - 0.5) * 0.4); o = mix(mix(hue * 1.0, vec3(1.0, 0.92, 0.97), mid * 0.8), vec3(0.06, 0.02, 0.13) + hue * g * 0.22, kit); }
    return mix(o, mix(hue, vec3(1.0), 0.35) * 1.2, rim);
  }
  if (uSkin < 4.5) { // Frozen Lake: clear ice with the colour frozen inside
    float k = smoothstep(0.05, 0.0, cell(sp * 1.5)); float fro = fbm(sp * 7.0); vec3 ice = mix(vec3(0.70, 0.86, 0.96), hue, 0.62) * (0.45 + 0.55 * d1);
    vec3 o = ice + k * vec3(0.5, 0.6, 0.65) * 0.7 + s1 * 0.9 + fr * vec3(0.7, 0.9, 1.0) * 0.45; o = mix(o, hue * 0.95 + 0.25 * mid, mid * mix(0.75, 0.0, kit)); if (kit > 0.5 && vZone < 0.5) o = mix(o * 0.42, hue, rim * 0.9);
    float snow = smoothstep(0.35, 0.8, N.y) * smoothstep(0.42, 0.62, fro) * (vZone > 0.5 && vZone < 1.5 ? 1.0 : vZone > 2.5 ? smoothstep(0.55, 0.95, r) * 0.6 : 0.0); return mix(mix(o, mix(hue, vec3(1.0), 0.6), rim * 0.45), vec3(0.95, 0.98, 1.0), snow * 0.85);
  }
  if (uSkin < 5.5) { // Deep Ocean: mother of pearl, with light rippling over it
    float a = 6.0 * fr + 3.0 * fbm(sp * 1.6) + N.x * 2.0; vec3 pearl = 0.72 + 0.28 * cos(a + vec3(0.0, 2.1, 4.2)); float ca = smoothstep(0.20, 0.0, cell(sp * 1.3 + vec2(uTime * 0.12, uTime * 0.09)));
    vec3 o = mix(pearl, hue, 0.64) * (0.42 + 0.62 * d1) + ca * vec3(0.45, 0.9, 0.95) * 0.30 + s1 * 0.6 + fr * vec3(0.3, 0.85, 0.95) * 0.4; o = mix(o, mix(hue, vec3(1.0), 0.45 * mid), mid * mix(0.7, 0.0, kit)); if (kit > 0.5 && vZone < 0.5) o *= 0.45;
    return mix(o, mix(hue, vec3(0.8, 1.0, 1.0), 0.35) * 1.1, rim * 0.85);
  }
  // Totality: black as the moon, a burning ring round it
  vec3 o = vec3(0.035, 0.045, 0.065) + vec3(0.30, 0.36, 0.45) * pow(d1, 3.0) * 0.35 * (0.6 + 0.8 * fbm(sp * 5.0)) + s1 * 0.4 + hue * fr * 0.9; float cor = vZone < 0.5 ? smoothstep(0.30, 0.0, abs(r - 0.66)) : vZone > 2.5 ? smoothstep(0.5, 1.0, r) : 0.0;
  o += hue * cor * mix(0.95, 0.35, kit) * (0.75 + 0.5 * fbm(vec2(atan(vL.z, vL.x) * 3.0, r * 3.0 - uTime * 0.5))) + (vZone > 1.5 && vZone < 2.5 ? hue * 0.35 : vec3(0.0)); return mix(o, mix(hue, vec3(1.0, 0.95, 0.85), 0.6) * 1.25, rim);
}
void main() {
  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vP); if (dot(N, V) < 0.0) N = -N;
  vec3 L1 = normalize(vec3(-0.35, 0.9, 0.55)); vec3 L2 = normalize(vec3(0.7, 0.5, -0.7));
  float d1 = max(dot(N, L1), 0.0), d2 = max(dot(N, L2), 0.0);
  float s1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 60.0), s2 = pow(max(dot(N, normalize(L2 + V)), 0.0), 24.0);
  float fr = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  float r = length(vL.xz); float kit = vFx.z;
  vec3 warm = vec3(1.0, 0.72, 0.42); vec3 cool = vec3(0.55, 0.9, 1.0);
  vec3 c;
  if (vZone < 0.5) { // the head: coated skin, lit from inside in its colour
    float edge = smoothstep(0.30, 0.84, r);
    vec3 skin = mix(vec3(1.0), vCol, mix(0.30, 1.0, edge));
    c = skin * (0.60 + 0.42 * d1) + s1 * 0.25;
    c = mix(c, vCol * 1.1, smoothstep(0.66, 0.74, r) * 0.85);
    vec3 k = mix(vec3(0.10, 0.12, 0.15), vCol * 0.42, smoothstep(0.25, 0.86, r)) * (0.7 + 0.5 * d1) + s1 * 0.18; // at the front: a dark head
    k += vCol * smoothstep(0.035, 0.0, abs(r - 0.70)) * 0.95;
    c = mix(c, k, kit);
  } else if (vZone < 1.5) { // the hoop: chrome
    float env = 0.5 + 0.5 * sin(N.y * 5.0 + N.x * 3.0 + 0.6);
    c = mix(vec3(0.16, 0.19, 0.24), vec3(0.92, 0.96, 1.0), env * env) + s1 * 1.0 + s2 * warm * 0.6;
    c = mix(c, vCol, 0.22 + 0.25 * fr);
  } else if (vZone < 2.5) { // the shell: sparkle wrap
    float a = atan(vL.z, vL.x);
    float g = step(0.90, hash(floor(vec2(a * 46.0, vL.y * 90.0))));
    c = vCol * (0.26 + 0.62 * d1 + 0.2 * fr) + g * vCol * 0.55 + s1 * 0.5 + s2 * warm * 0.35;
    float lug = smoothstep(0.10, 0.06, abs(fract(a / 6.28318 * 8.0) - 0.5));
    c = mix(c, vec3(0.75, 0.8, 0.88) * (0.45 + 0.6 * d1) + s1, lug * 0.85);
  } else { // a cymbal: turned metal, with the bright wedges real ones show
    vec2 R = r > 0.001 ? vL.xz / r : vec2(0.0, 1.0);
    vec2 h = normalize(L1.xz + V.xz * 0.9);
    float w1 = pow(abs(dot(R, vec2(-h.y, h.x))), 14.0), w2 = pow(abs(dot(R, normalize(vec2(0.9, 0.5)))), 26.0);
    float gr = 0.90 + 0.10 * sin(r * 150.0) * (0.6 + 0.4 * sin(r * 37.0));
    vec3 metal = mix(vCol, vec3(1.0, 0.86, 0.55), 0.16);
    c = metal * gr * (0.42 + 0.36 * d1) + metal * w1 * 0.75 + mix(metal, vec3(1.0), 0.6) * w2 * 0.35 + s1 * 0.4;
    c *= mix(1.0, 0.72, smoothstep(0.20, 0.26, r) * (1.0 - smoothstep(0.26, 0.34, r)));
    c = mix(c, mix(vCol, vec3(1.0), 0.45), smoothstep(0.90, 0.97, r) * mix(0.9, 0.55, kit));
    c = mix(c, c * 0.62, kit);
  }
  if (uSkin > 0.5) c = finish(c, N, V, r, d1, s1, s2, fr, kit); else c += fr * mix(cool, vCol, 0.5) * 0.16;
  c = mix(c, mix(vCol, vec3(1.0), 0.6), clamp(vFx.y, 0.0, 1.0) * 0.8) + vCol * max(vFx.y - 1.0, 0.0);
  c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))) * 0.35, vFx.w);
  float z = -vP.z; float f = clamp((zFar - z) / (zFar * 0.28), 0.0, 1.0); if (z < 0.0 && kit < 0.5) f *= clamp(1.0 + z / 1.1, 0.0, 1.0);
  float a = vFx.x * f; if (a < 0.01) discard;
  c = mix(c, uFog.rgb, uFog.a * smoothstep(0.05, 0.85, z / zFar)); gl_FragColor = vec4(c, a);
}`;

/** calm(): less movement asked for. */
export function createDrumRoad({ R3, HX, calm = () => false }) {
  const T = THREE;
  const HF = { t: 0, zs: ZS, zFar: ZF, zPast: PAST, pulse: 0, heat: 0, fxK: 1, motion: true, quality: 2, camX: 0, W: 1, H: 1, vp: 300, vx: 0, bright: 1, own: true, haze: false, neckY: null };
  let look = null; // the highway's look in use
  let C = PLAIN; // its colours for the road

  // ---- the shapes: turned on a lathe, like the real things
  const mat = new T.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: FS,
    transparent: true,
    depthWrite: true,
    side: T.DoubleSide,
    uniforms: { zFar: { value: ZF }, uTime: { value: 0 }, uSkin: { value: 0 }, uFog: { value: new T.Vector4(0, 0, 0, 0) } },
  });
  function lathe(parts, cap, order) {
    const geos = parts.map(([zone, pts]) => {
      const g = new T.LatheGeometry(
        pts.map(([r, y]) => new T.Vector2(r, y)),
        40,
      );
      g.setAttribute('zone', new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(zone), 1));
      return g;
    });
    const n = geos.reduce((a, g) => a + g.attributes.position.count, 0);
    const pos = new Float32Array(n * 3),
      nor = new Float32Array(n * 3),
      zo = new Float32Array(n);
    const idx = [];
    let o = 0;
    for (const g of geos) {
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      zo.set(g.attributes.zone.array, o);
      for (const i of g.index.array) idx.push(i + o);
      o += g.attributes.position.count;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.BufferAttribute(nor, 3));
    g.setAttribute('zone', new T.BufferAttribute(zo, 1));
    g.setIndex(idx);
    const c = new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3),
      f = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    g.setAttribute('iCol', c);
    g.setAttribute('iFx', f);
    const m = new T.InstancedMesh(g, mat, cap);
    m.frustumCulled = false;
    m.renderOrder = order;
    m.count = 0;
    R3.scene.add(m);
    return { m, c, f, n: 0, cap };
  }
  const DRUM = [
    [
      0,
      [
        [0, 0.4],
        [0.5, 0.395],
        [0.84, 0.38],
      ],
    ],
    [
      1,
      [
        [0.84, 0.38],
        [0.85, 0.44],
        [0.9, 0.455],
        [0.955, 0.44],
        [0.965, 0.36],
        [0.92, 0.32],
      ],
    ],
    [
      2,
      [
        [0.92, 0.33],
        [0.92, 0.03],
        [0.86, 0],
      ],
    ],
  ];
  const CYM = [
    [
      3,
      [
        [0, 0.26],
        [0.1, 0.255],
        [0.17, 0.22],
        [0.23, 0.155],
        [0.45, 0.115],
        [0.75, 0.055],
        [1, 0],
        [1, -0.02],
        [0.6, 0.04],
        [0, 0.1],
      ],
    ],
  ];
  const S = { drum: lathe(DRUM, 260, 2), cym: lathe(CYM, 260, 2) };
  const M4 = new T.Matrix4(),
    Q = new T.Quaternion(),
    E3 = new T.Euler(),
    P3 = new T.Vector3(),
    S3 = new T.Vector3(),
    C3 = new T.Color();
  const RGB = new Map();
  const rgb = (hex) => {
    let c = RGB.get(hex);
    if (!c) {
      const n = parseInt(hex.slice(1), 16);
      RGB.set(hex, (c = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]));
    }
    return c;
  };
  function put(kind, x, y, z, r, h, hex, a, glow = 0, kit = 0, dead = 0, tx = 0, tz = 0) {
    const s = S[kind];
    if (s.n >= s.cap) return;
    M4.compose(P3.set(x, y, -z), Q.setFromEuler(E3.set(tx, 0, tz)), S3.set(r, h, r));
    s.m.setMatrixAt(s.n, M4);
    const c = rgb(hex);
    s.c.setXYZ(s.n, c[0], c[1], c[2]);
    s.f.setXYZW(s.n, a, glow, kit, dead);
    s.n++;
  }

  // ---- words, drawn on the glass over everything
  const font = '"Archivo", system-ui, sans-serif';
  function label(txt, x, y, z, { size = 0.4, min = 10, max = 40, color = '#fff', alpha = 1, weight = 800, plate = null, dy = 0, px = 0 } = {}) {
    if (alpha <= 0.02) return;
    const p = R3.project(x, y, z);
    if (!p[3]) return;
    const h = px || Math.max(min, Math.min(max, size * p[2]));
    const B = 44;
    const it = R3.text.image(`${txt}|${color}|${weight}|${plate}`, measure(txt, weight, B) + 26, B * 1.35, (g, w, hh) => {
      g.font = `${weight} ${B}px ${font}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (plate) {
        g.fillStyle = plate;
        g.beginPath();
        g.roundRect(1, 2, w - 2, hh - 4, 12);
        g.fill();
      } else {
        g.lineWidth = 7;
        g.lineJoin = 'round';
        g.strokeStyle = 'rgba(0,0,0,.72)';
        g.strokeText(txt, w / 2, hh / 2 + 2);
      }
      g.fillStyle = color;
      g.fillText(txt, w / 2, hh / 2 + 2);
    });
    const k = h / B;
    R3.text.quad(it, p[0] - (it.w * k) / 2, p[1] - (it.h * k) / 2 + dy, it.w * k, it.h * k, [1, 1, 1, alpha]);
  }
  const mc = document.createElement('canvas').getContext('2d');
  const measure = (t, w, b) => {
    mc.font = `${w} ${b}px ${font}`;
    return mc.measureText(t).width;
  };

  // ---- what's on screen
  const D = {
    W: 1,
    H: 1,
    feel: 'clear',
    read: true,
    lanes: LANES,
    fx: [], // hits: { lane (-1 the kick), at, v, hex }
    sparks: [],
    pads: {}, // the kit at the front: when each lane was last hit, how hard
    lit: LANES.map(() => 1), // how lit each lane is, eased
    was: 0,
    size(w, h) {
      D.W = w;
      D.H = h;
    },
    /** The highway's look (hwlooks.js), when it changes. */
    look(lk) {
      if (look === lk) return;
      look = lk;
      const p = lk.pal;
      C = lk.theme === 'classic' ? PLAIN : { floor: p.laneB, lit: p.laneA, mid: p.laneMid, line: p.laneLine, rail: p.rail, hot: p.railHot };
    },
    /** Which piece is at this spot on the screen (touch, mouse). */
    at(px, py) {
      const line = R3.project(0, 0, 0);
      if (py < line[1] - D.H * 0.16) return null;
      if (py > R3.project(0, 0, -0.46)[1]) return 'kick';
      const i = LANES.reduce((best, _, k) => (Math.abs(R3.project(xOf(k), 0, 0)[0] - px) < Math.abs(R3.project(xOf(best), 0, 0)[0] - px) ? k : best), 0);
      return Math.abs(R3.project(xOf(i), 0, 0)[0] - px) < line[2] * W1 ? LANES[i].piece : null;
    },
    /**
     * A hit (landed: it was one of the part's). mine: you played it, not the song's own drummer; dead: right on the
     * dot. Your own hits hit hardest.
     */
    hit(p, v, now, landed = true, { mine = true, dead = false } = {}) {
      const kick = p === 'kick';
      const i = kick ? -1 : laneOf(p);
      const hex = kick ? KICK : LANES[i].hex;
      const k = mine ? 1 : 0.55;
      D.pads[i] = { at: now, v, k: landed ? k : 0.4 };
      if (!landed) return;
      D.fx.push({ lane: i, at: now, v, k, hex, dead, cym: !kick && LANES[i].kind === 'cym', turn: Math.random() * 6.28 });
      if (HX.on && !kick) HX.hit(xOf(i), 0.35, 0, i, i, hex, v >= 0.9 || dead, false, 0, 0, v >= 0.6 && D.feel !== 'subtle' && !calm()); // the style's own sparks, shards or bubbles
      if (calm() || !look) return;
      const own = HX.style && HX.style.onHit ? 0.5 : 1;
      const n = Math.round((kick ? 16 * v : 10 + 34 * v * v) * k * own * FEEL[D.feel] * (look.fxK ?? 1));
      for (let q = 0; q < n; q++) {
        const life = 0.3 + Math.random() * 0.4;
        if (kick) {
          // the kick: up from both rails
          const s = q % 2 ? 1 : -1;
          D.sparks.push({ x: s * HALF, y: 0.05, z: -0.8 + Math.random() * 2.4, vx: s * (0.4 + Math.random() * 1.6), vy: 2.6 + Math.random() * 3.4 * v, vz: Math.random() * 1.5, at: now, life, hex });
          continue;
        }
        const a = Math.random() * Math.PI * 2;
        const s = 1.6 + Math.random() * 4.4 * v;
        D.sparks.push({ x: xOf(i) + Math.cos(a) * 0.3, y: 0.35, z: Math.sin(a) * 0.3, vx: Math.cos(a) * s, vy: 2.6 + Math.random() * 4.6 * v, vz: Math.sin(a) * s * 0.7, at: now, life, hex });
      }
      if (D.sparks.length > 420) D.sparks.splice(0, D.sparks.length - 420);
    },
    clear() {
      D.fx.length = D.sparks.length = 0;
      D.pads = {};
    },
    /** Another instrument has the road: nothing of the drums is drawn. */
    hide() {
      for (const k in S) S[k].m.count = 0;
      HX.grid.set(0, 0);
    },
  };

  /** The guitar's own angles (highway.js), straight down the middle: low enough that the background you picked shows. */
  function camera() {
    const { W, H } = D;
    const asp = W / H;
    const fov = 60;
    const F = H / 2 / Math.tan((fov * Math.PI) / 360);
    const el = 0.56; // from the camera down to the line you hit
    const pit = 0.36; // how far it looks down
    const share = asp > 1.5 ? 0.66 : asp > 1.1 ? 0.8 : 0.95; // of the screen's width (your score has the corner)
    const d = Math.max((F * (HALF * 2 + 1.2)) / (share * W) / Math.cos(el - pit), 5.6);
    const pos = [0, d * Math.sin(el), -d * Math.cos(el)];
    const lk = [0, pos[1] - Math.sin(pit), pos[2] + Math.cos(pit)];
    const dy = H * (asp > 1.1 ? 0.83 : 0.78) - (H / 2 + F * Math.tan(el - pit));
    R3.setCamera(pos, lk, fov, 0, dy);
    // the drums' names stay on the screen at any window shape
    const low = R3.project(0, 0, -1.25)[1] + 12;
    if (low > H) R3.setCamera(pos, lk, fov, 0, dy - (low - H));
  }

  /** Where the camera is: before the room behind it is drawn. */
  D.camera = camera;

  /** o: { t, clock (beats to seconds and back; bars and barAt from drumlevels.js), notes, fills, state(note) → { hit, miss }, bars, now, hands, count, keys, streak, loop } */
  D.draw = (o) => {
    const { t, now, pulse, heat } = o;
    const L = R3.L;
    const lanes = LANES;
    const hw = HALF;
    R3.begin();
    S.drum.n = S.cym.n = 0;
    const vp = R3.project(0, 0, ZF * 0.8); // the far end, where the background's floor begins
    const K = o.clock;
    const zs = ZS;
    const z = (tt) => (tt - t) * zs;
    const vis = t + ZF / zs;

    // a style with its own graphics draws the road, its rails and beat lines; the plain ones are for Classic
    const hd = HX.owns('floor');
    const u = mat.uniforms;
    u.uTime.value = now % 1000;
    u.uSkin.value = HX.on ? SKIN[look.theme] || 0 : 0;
    const fc = rgb(look.fogCol || '#000000');
    u.uFog.value.set(fc[0], fc[1], fc[2], look.fogK || 0);
    HX.grid.set(-hw, W1);
    if (HX.on) {
      Object.assign(HF, {
        t,
        zs,
        pulse,
        heat,
        fxK: look.fxK ?? 1,
        motion: !!look.motion && !calm(),
        quality: look.quality ?? 2,
        W: D.W,
        H: D.H,
        vp: Math.max(D.H * 0.12, vp[1]),
        vx: D.W / 2,
        bright: look.bright ?? 1,
        own: !!look.own,
        haze: !!look.haze && !calm(),
      });
      HX.begin(HF);
    }
    if (hd) {
      HX.lane(-PAST, ZF, -hw, hw);
      R3.mute(true);
    }

    // the floor under the road, and each lane: lit while it's needed, dimmer while it rests. A whole lane at a time,
    // slowly: nothing on the floor moves but the beats
    L.floor.flat(-hw, hw, -PAST, ZF, 0, col('#04090e', 0.93), col('#04090e', 0.86));
    const s0 = Math.floor(K.of(t - 0.1) / 2);
    const s1 = Math.ceil(K.of(vis) / 2); // half bars
    const use = o.use;
    const ease = Math.min(1, Math.max(0, now - D.was) * 2.5);
    D.was = now;
    for (let i = 0; i < lanes.length; i++) {
      const x0 = xOf(i) - W1 / 2,
        x1 = x0 + W1,
        xc = xOf(i);
      const hex = lanes[i].hex;
      let want = use ? 0 : 1;
      for (let s = s0; s < s1 && !want; s++) if (use(i, s)) want = 1;
      D.lit[i] += (want - D.lit[i]) * ease;
      const on = D.lit[i];
      const k = 0.4 + 0.6 * on;
      L.floor.flat(x0 + 0.02, x1 - 0.02, -PAST, ZF, 0.002, col(C.lit, 0.9 * k), col(C.floor, 0.95 * k));
      L.floor.flat(x0 + W1 * 0.17, x1 - W1 * 0.17, -PAST, ZF, 0.004, col(C.mid, 0.5 * k), col(C.mid, 0.28 * k));
      if (hd) R3.mute(false);
      if (hd && on < 0.98) L.alpha.flat(x0, x1, -PAST, ZF, 0.004, col('#000000', 0.34 * (1 - on)), col('#000000', 0.34 * (1 - on)));
      if (on > 0.02) {
        const c0 = col(hex, 0),
          near = col(hex, 0.15 * on),
          far = col(hex, 0.05 * on);
        L.soft.q(x0, 0.006, -PAST, xc, 0.006, -PAST, xc, 0.006, ZF, x0, 0.006, ZF, c0, near, far, c0);
        L.soft.q(xc, 0.006, -PAST, x1, 0.006, -PAST, x1, 0.006, ZF, xc, 0.006, ZF, near, c0, c0, far);
      }
      if (hd) R3.mute(true);
      if (i) L.floor.bar([x0, 0.006, -PAST], [x0, 0.006, ZF], 0.028, col(C.line, 0.34));
    }
    // the rails: cyan light tubes, warmer on a streak
    const rail = mixHex(C.rail, C.hot || '#ff9a3c', heat, 12);
    for (const s of [-1, 1]) {
      const x = s * hw;
      L.floor.bar([x, 0.01, -PAST], [x, 0.01, ZF], 0.075, col(rail, 0.95, 1.12));
      const g = 0.34 + 0.12 * pulse;
      L.soft.q(x - g, 0.012, -PAST, x, 0.012, -PAST, x, 0.012, ZF, x - g, 0.012, ZF, col(rail, 0), col(rail, 0.26), col(rail, 0.26), col(rail, 0));
      L.soft.q(x, 0.012, -PAST, x + g, 0.012, -PAST, x + g, 0.012, ZF, x, 0.012, ZF, col(rail, 0.26), col(rail, 0), col(rail, 0), col(rail, 0.26));
    }
    if (hd) R3.mute(false);
    else L.glow.halo(0, 0.4, ZF * 0.86, hw * 1.7, 2.1, rail, 0.26, 1, 'z', 24);
    // beats: bars bright, beats clear, the "and" faint; counted down the left side like a drummer counts
    const e1 = K.of(vis);
    for (let k = K.barAt(K.of(t - 0.13)); k < K.bars.length && K.bars[k].b <= e1; k++) {
      const bar = K.bars[k];
      for (let q = 0; q < bar.n * 2; q++) {
        const zz = z(K.at(bar.b + q / 2));
        if (zz < -PAST) continue;
        if (zz > ZF) break;
        if (q % 2 && zz > NEAR) continue;
        if (hd) {
          if (q % 2 === 0) HX.beat(zz, q === 0);
        } else L.floor.bar([-hw, 0.008, zz], [hw, 0.008, zz], q === 0 ? 0.07 : 0.032, col('#9fe9ff', q === 0 ? 0.62 : q % 2 ? 0.1 : 0.26));
        if (o.count && zz > 0.15 && zz < NEAR * 0.8)
          label(q % 2 ? '&' : String(q / 2 + 1), -hw - 0.42, 0, zz, { size: q % 2 ? 0.36 : 0.5, min: q % 2 ? 8 : 10, max: 34, color: q === 0 ? '#ffd640' : '#cdeefa', alpha: (q % 2 ? 0.5 : 0.95) * Math.min(1, (NEAR * 0.8 - zz) / 5) });
      }
    }
    for (const f of o.fills || []) {
      const zz = z(f.t);
      if (zz > 0.3 && zz < NEAR) label('FILL', hw + 0.62, 0, zz, { size: 0.42, min: 10, max: 30, color: '#ffd640', alpha: Math.min(1, (NEAR - zz) / 5) });
    }

    // easy reading: does the groove stay the same? A quiet line beside bars that repeat, gold where it changes
    for (const q of D.read ? o.bars || [] : []) {
      if (q.empty) continue;
      const a = Math.max(-PAST, z(K.at(q.b))),
        b = Math.min(ZF, z(K.at(q.b + q.n)));
      if (b <= a) continue;
      const hex = q.fill ? '#ff8a3c' : q.same ? '#4fd8c4' : '#ffd640';
      const x = hw + 0.17;
      const zz = z(K.at(q.b));
      L.floor.flat(x - 0.07, x + 0.07, a + 0.06, b - 0.06, 0.01, col(hex, q.same ? 0.5 : 0.95), col(hex, q.same ? 0.5 : 0.95));
      if (!q.same) L.glow.bar([x, 0.02, a + 0.06], [x, 0.02, b - 0.06], 0.1, col(hex, 0.5));
      if (zz > 0.2 && zz < NEAR && !q.fill) label(q.same ? `SAME ×${q.left}` : 'NEW', hw + (q.same ? 1.0 : 0.78), 0, zz + 0.1, { size: 0.4, min: 10, max: 26, color: hex, alpha: Math.min(1, (NEAR - zz) / 5) * (q.same ? 0.9 : 1) });
    }
    // a fast run is one block with its number on it
    for (const q of D.read ? o.rolls || [] : []) {
      const a = Math.max(0, z(q.t0) - 0.16),
        b = Math.min(ZF, z(q.t1) + 0.16);
      if (b <= a || z(q.t0) > ZF) continue;
      const kick = q.p === 'kick';
      const i = kick ? 0 : laneOf(q.p);
      const hex = kick ? KICK : lanes[i].hex;
      const x0 = kick ? -hw + 0.06 : xOf(i) - W1 * 0.46,
        x1 = kick ? hw - 0.06 : xOf(i) + W1 * 0.46;
      L.alpha.flat(x0, x1, a, b, 0.012, col(hex, 0.42), col(hex, 0.42));
      for (const zz of [a, b]) L.glow.bar([x0, 0.03, zz], [x1, 0.03, zz], 0.05, col(hex, 0.8));
      for (const x of [x0, x1]) L.glow.bar([x, 0.03, a], [x, 0.03, b], 0.05, col(hex, 0.8));
      if (z(q.t0) > 0.1 && a < NEAR) label(`×${q.n}`, kick ? 0 : xOf(i), 0.2, (a + b) / 2, { size: 0.62, min: 13, max: 44, color: '#ffffff', alpha: 0.95, weight: 900 });
    }

    // ---- the notes, the farthest first
    const N = o.notes;
    let far = 0;
    for (let hi = N.length; far < hi; ) {
      const m = (far + hi) >> 1;
      if (N[m].t > vis) hi = m;
      else far = m + 1;
    }
    for (let n = far - 1; n >= 0; n--) {
      const nt = N[n];
      if (nt.t < t - 0.5) {
        if (!nt.open || nt.t + nt.open < t - 0.2) {
          if (nt.t < t - 2) break;
          continue;
        }
      }
      const st = o.state(nt);
      const zz = z(nt.t);
      if (nt.p === 'kick') {
        if (st.hit || zz < -PAST) continue;
        const hex = KICK;
        const k = st.miss ? 0.25 : 1;
        const near = Math.max(0, 1 - Math.abs(zz) / 2.2);
        // two feet: the left foot's kicks are the left half, the right foot's the right half
        const two = nt.h;
        const xa = two ? (nt.h === 'L' ? -hw + 0.06 : 0.05) : -hw + 0.06,
          xb = two ? (nt.h === 'L' ? -0.05 : hw - 0.06) : hw - 0.06;
        L.solid.box(xa, xb, 0.015, 0.115, zz - 0.085, zz + 0.085, col(hex, k, 0.7), col(hex, k, 1.1), col(hex, k, 0.5));
        L.glow.bar([xa, 0.125, zz], [xb, 0.125, zz], 0.055, col(mixHex(hex, '#ffffff', 0.6), 0.75 * k));
        L.soft.q(xa, 0.02, zz - 0.42, xb, 0.02, zz - 0.42, xb, 0.02, zz, xa, 0.02, zz, col(hex, 0), col(hex, 0), col(hex, (0.28 + 0.2 * near) * k), col(hex, (0.28 + 0.2 * near) * k));
        L.soft.q(xa, 0.02, zz, xb, 0.02, zz, xb, 0.02, zz + 0.42, xa, 0.02, zz + 0.42, col(hex, 0.28 * k), col(hex, 0.28 * k), col(hex, 0), col(hex, 0));
        continue;
      }
      const i = laneOf(nt.p);
      const ln = lanes[i];
      const x = xOf(i);
      const cym = ln.kind === 'cym';
      const soft = nt.v < 0.4,
        hard = nt.v >= 0.88;
      // an open hi-hat: a shimmering tail for as long as it stays open
      if (nt.open && !st.miss) {
        const a = Math.max(st.hit ? 0 : -PAST, zz),
          b = Math.min(ZF, z(nt.t + nt.open));
        if (b > a) {
          for (let q = 0; q < 6; q++) {
            const u0 = a + ((b - a) * q) / 6,
              u1 = a + ((b - a) * (q + 1)) / 6;
            const wv = 0.23 + 0.05 * Math.sin(now * 16 + q * 1.7);
            L.alpha.flat(x - wv, x + wv, u0, u1, 0.1, col(ln.hex, 0.42), col(ln.hex, 0.42));
            L.glow.bar([x - wv, 0.105, u0], [x - wv, 0.105, u1], 0.035, col(ln.hex, 0.9));
            L.glow.bar([x + wv, 0.105, u0], [x + wv, 0.105, u1], 0.035, col(ln.hex, 0.9));
          }
          L.glow.bar([x - 0.34, 0.11, b], [x + 0.34, 0.11, b], 0.07, col('#ffffff', 0.85));
        }
      }
      if (st.hit || zz < -PAST) continue;
      const near = Math.max(0, 1 - Math.abs(zz) / 2.4);
      const rr = W1 * (soft ? 0.27 : hard ? 0.475 : 0.41) * (cym ? 1.06 : 1);
      const a = soft ? 0.86 : 1;
      const y = cym ? 0.13 : 0.01;
      L.floor.halo(x, 0.01, zz - 0.05, rr * 1.35, rr * 1.2, '#000000', 0.55, 1, 'y', 14);
      put(ln.kind, x, y, zz, rr, cym ? rr * 1.0 : rr * (soft ? 0.7 : 0.95), ln.hex, a, st.miss ? 0 : hard ? 0.1 + 0.12 * near : 0, 0, st.miss ? 1 : 0);
      if (!st.miss) {
        if (hard) {
          L.glow.halo(x, 0.014, zz, rr * 1.9, rr * 1.7, ln.hex, 0.42 + 0.25 * near, 1, 'y');
          ringFlat(x, y + (cym ? 0.02 : rr * 0.42), zz, rr * 1.13, 0.045, '#ffffff', 0.75);
        } else if (!soft) L.glow.halo(x, 0.014, zz, rr * 1.45, rr * 1.35, ln.hex, 0.24 + 0.2 * near, 1, 'y');
        if (nt.open) {
          ringFlat(x, y + 0.06, zz, rr * 1.2, 0.05, ln.hex, 0.95);
        }
      }
      if (o.hands && nt.h && zz > -0.2 && zz < 15) label(nt.h, x, y + (cym ? rr * 0.3 : rr * 0.42), zz, { size: soft ? 0.24 : 0.36, min: 7, max: 30, color: '#ffffff', alpha: Math.min(1, (15 - zz) / 4) * 0.95, weight: 900 });
    }

    // ---- the kit at the front, on the line you hit
    L.glow.bar([-hw, 0.016, 0], [hw, 0.016, 0], 0.05, col('#ffffff', 0.5 + 0.3 * pulse));
    const kp = D.pads[-1];
    const kAge = kp ? now - kp.at : 9;
    const ka = kp ? Math.max(0, 1 - kAge * 4.5) * kp.k : 0;
    const kh = KICK;
    // the kick: a tube across the front of the road, below the drums. It's stamped flat, and the whole kit jumps
    const kz = -0.8;
    const hop = kp && !calm() ? 0.11 * kp.v * kp.k * Math.sin(Math.min(1, kAge / 0.16) * Math.PI) : 0;
    L.solid.box(-hw, hw, 0.0, 0.12 - 0.09 * ka, kz - 0.08, kz + 0.08, col(kh, 1, 0.35 + 1.6 * ka), col(kh, 1, 0.55 + 1.9 * ka), col(kh, 1, 0.3));
    L.glow.bar([-hw, 0.13 - 0.09 * ka, kz], [hw, 0.13 - 0.09 * ka, kz], 0.03 + 0.07 * ka, col(mixHex(kh, '#ffffff', 0.5 + 0.4 * ka, 8), 0.5 + 0.5 * ka));
    lanes.forEach((ln, i) => {
      const p = D.pads[i];
      const age = p ? now - p.at : 9;
      const pw = p ? (0.45 + 0.55 * p.v) * p.k : 0;
      const k = Math.max(0, 1 - age * 4.5) * pw;
      const cym = ln.kind === 'cym';
      const x = xOf(i);
      const rr = W1 * 0.485;
      const still = calm();
      // a cymbal is thrown over and swings itself out; a drum is knocked down and springs back
      const sw = !still && cym && age < 2 ? Math.sin(age * 17) * Math.exp(-age * 2.6) * 0.62 * pw : 0;
      const dip = !still && !cym && age < 0.5 ? Math.cos(age * 24) * Math.exp(-age * 11) * 0.2 * pw : 0;
      const fat = still ? 1 : 1 + 0.16 * k;
      put(ln.kind, x, (cym ? 0.1 : 0.0) - dip + hop, 0, rr * (cym ? 1.05 : 1) * fat, (cym ? rr : rr * 0.8) * (cym ? 1 : 1 - dip), ln.hex, 1, k * 1.5, 1, 0, sw, sw * 0.4);
      L.glow.halo(x, 0.012, 0, rr * (1.6 + k), rr * (1.4 + k), ln.hex, one(0.16 + 0.8 * k), 1, 'y');
      if (o.keys) label(o.keys[ln.piece] || '', x, 0.42, 0, { size: 0.36, min: 12, max: 26, color: '#10151b', plate: 'rgba(240,246,250,.92)', alpha: 0.95 });
      if (o.names) label(ln.label, x, 0, kz - 0.42, { size: 0.24, min: 10, max: 17, color: '#d9ecf5', weight: 700, alpha: 0.95 });
    });
    if (o.names || o.keys) label(o.keys ? 'Space: kick' : 'Kick', 0, 0.1, kz, { size: 0.24, min: 10, max: 18, color: '#e9dcff', alpha: 0.95 });

    // ---- hits: this is what playing feels like. White-hot first, then its colour: the note bursts open, rings run out
    // over the road, a column of light goes up and a bolt goes down the lane. The kick stamps the whole road.
    // (The camera itself never moves: that would make you dizzy.)
    D.fx = D.fx.filter((f) => now - f.at < 0.75);
    const power = FEEL[D.feel] * (look && look.fxK !== undefined ? look.fxK : 1) * (HX.on ? 0.85 : 1); // a style adds its own light
    const still = calm();
    for (const f of D.fx) {
      const a = now - f.at;
      const g = power * f.k * (0.35 + 0.65 * f.v);
      const white = mixHex(f.hex, '#ffffff', 0.75, 8);
      const hot = Math.exp(-a / 0.055); // the first blink
      if (f.lane < 0) {
        const u = a / 0.55;
        if (u >= 1) continue;
        const fade = (1 - u) * (1 - u);
        // the road lights up from the front, the rails flare
        const c = col(f.hex, one(0.5 * fade * g)),
          none = col(f.hex, 0);
        L.soft.q(-hw, 0.018, -PAST, hw, 0.018, -PAST, hw, 0.018, 13, -hw, 0.018, 13, c, c, none, none);
        L.glow.halo(0, 0.1, kz, hw * 1.35, 1.3, f.hex, one(0.75 * fade * g), 1.3, 'z', 24);
        L.glow.bar([-hw, 0.09, kz], [hw, 0.09, kz], 0.1 + 0.2 * hot, col('#ffffff', one(hot * g)));
        for (const s of [-1, 1]) {
          const r0 = col(white, one(0.85 * fade * g)),
            r1 = col(f.hex, 0);
          L.soft.q(s * hw - 0.13, 0.03, -PAST, s * hw + 0.13, 0.03, -PAST, s * hw + 0.13, 0.03, 22, s * hw - 0.13, 0.03, 22, r0, r0, r1, r1);
          L.glow.halo(s * hw, 0.3, kz, 0.9 + 0.6 * f.v, 1.5, f.hex, one(0.6 * fade * g), 1.2);
        }
        // two waves race away down the road
        for (let q = 0; q < 2 && !still; q++) {
          const w = u * 1.15 - q * 0.16;
          if (w <= 0 || w >= 1) continue;
          const zz = w * 30;
          const al = one((1 - w) * (q ? 0.55 : 1) * g);
          L.glow.bar([-hw, 0.03, zz], [hw, 0.03, zz], 0.16 + w * 0.5, col(q ? f.hex : white, al));
          for (const s of [-1, 1]) L.glow.halo(s * hw, 0.05, zz, 0.9, 1.1, f.hex, al * 0.7, 1, 'y');
        }
        continue;
      }
      const x = xOf(f.lane);
      const u = a / (f.cym ? 0.6 : 0.42);
      if (u >= 1) continue;
      const out = 1 - (1 - u) * (1 - u) * (1 - u); // quick out, then easing
      const k = (1 - u) * (1 - u) * g;
      const kind = f.cym ? 'cym' : 'drum';
      // the note itself bursts open, up off the drum
      if (!still && a < 0.2) {
        const b = a / 0.2;
        put(kind, x, 0.12 + b * 0.75, 0, W1 * (0.5 + 0.42 * b), W1 * 0.42 * (1 - 0.5 * b), f.hex, one(0.85 * (1 - b) * power), 1.7 * (1 - b * 0.5));
      }
      // the blink: white in the middle, its colour all round
      L.glow.halo(x, 0.42, -0.05, W1 * (0.45 + 0.4 * f.v), W1 * (0.45 + 0.4 * f.v), '#ffffff', one(hot * g), 1.3, 'z', 20);
      L.glow.halo(x, 0.45, 0, W1 * (0.85 + 0.75 * f.v), W1 * (0.8 + 0.7 * f.v), f.hex, one(0.8 * k), 1.3, 'z', 20);
      L.glow.halo(x, 0.02, 0, W1 * (1.1 + 1.1 * out), W1 * (0.9 + 0.9 * out), f.hex, one(0.65 * k), 1.1, 'y');
      // rings running out over the road; one more, white, when it was right on the dot
      const wide = f.cym ? 1.5 : 1.05;
      if (still) ringFlat(x, 0.3, 0, W1 * 0.62, 0.09, white, one(k));
      else {
        ringFlat(x, 0.3, 0, W1 * (0.45 + wide * out), 0.15 * (1 - u) + 0.02, white, one(1.1 * k));
        if (f.v >= 0.5) ringFlat(x, 0.03, 0, W1 * (0.5 + wide * 1.7 * out), 0.24 * (1 - u) + 0.02, f.hex, one(0.7 * k));
        if (f.dead) ringFlat(x, 0.32, 0, W1 * (0.3 + wide * 0.6 * out), 0.07 * (1 - u) + 0.015, '#ffffff', one(k));
      }
      // the column of light
      const w = W1 * (0.3 + 0.2 * f.v),
        hh = (1.8 + 2.6 * f.v) * (0.55 + 0.45 * out);
      const c0 = col(f.hex, one(0.62 * k), 1.3),
        c1 = col(f.hex, 0);
      L.soft.q(x - w, 0.2, 0.1, x, 0.2, 0.1, x, hh, 0.1, x - w, hh, 0.1, c1, c0, c1, c1);
      L.soft.q(x, 0.2, 0.1, x + w, 0.2, 0.1, x + w, hh, 0.1, x, hh, 0.1, c0, c1, c1, c1);
      // its lane lights up, and a bolt shoots away down it
      const l0 = col(f.hex, one(0.6 * k));
      L.soft.q(x - W1 / 2, 0.02, -0.4, x + W1 / 2, 0.02, -0.4, x + W1 / 2, 0.02, 15, x - W1 / 2, 0.02, 15, l0, l0, c1, c1);
      if (!still) {
        const zz = u * 24;
        const bo = col(white, one((1 - u) * 0.9 * g));
        L.soft.q(x - W1 * 0.42, 0.03, zz - 2.6, x + W1 * 0.42, 0.03, zz - 2.6, x + W1 * 0.42, 0.03, zz, x - W1 * 0.42, 0.03, zz, c1, c1, bo, bo);
        // rays bursting outwards: a cymbal throws the most
        const c = R3.project(x, 0.32, 0);
        const rays = f.cym ? 12 : 8;
        const tint = rgb(white);
        const from = (0.5 + wide * out) * W1 * c[2];
        const len = (0.55 + 0.6 * f.v) * (1 - u) * W1 * c[2];
        for (let q = 0; q < rays; q++) {
          const an = f.turn + (q / rays) * Math.PI * 2;
          const cx = Math.cos(an),
            cy = Math.sin(an) * 0.62;
          const l = len * (q % 2 ? 0.6 : 1);
          R3.text.line(c[0] + cx * from, c[1] + cy * from, c[0] + cx * (from + l), c[1] + cy * (from + l), 3.4 * (1 - u) + 0.6, [tint[0], tint[1], tint[2], one(1.1 * k)]);
        }
      }
      // as hard as it goes: the whole line flashes
      if (f.v >= 0.88) L.glow.bar([-hw, 0.05, 0], [hw, 0.05, 0], 0.1 + 0.18 * hot, col(white, one(0.8 * hot * g)));
    }
    D.sparks = D.sparks.filter((s) => now - s.at < s.life);
    for (const s of D.sparks) {
      const a = now - s.at;
      const px = (b) => [s.x + s.vx * b, s.y + s.vy * b - 5.5 * b * b, s.z + s.vz * b];
      const p = px(a),
        q = px(Math.max(0, a - 0.035));
      if (p[1] < 0) continue;
      const A = R3.project(...p),
        B = R3.project(...q);
      const k = 1 - a / s.life;
      const c = rgb(s.hex);
      R3.text.line(B[0], B[1], A[0], A[1], 3.6 * k + 0.7, [c[0] * 0.4 + 0.6, c[1] * 0.4 + 0.6, c[2] * 0.4 + 0.6, k]);
    }
    for (const w of o.words || []) {
      const a = now - w.at;
      if (a > 0.6) continue;
      label(w.text, w.lane < 0 ? 0 : xOf(w.lane), 0.7 + a * 0.7, 0, { size: 0.3, min: 12, max: 24, color: w.color, alpha: 1 - a / 0.6, weight: 800 });
    }

    for (const k in S) {
      const s = S[k];
      s.m.count = s.n;
      s.m.instanceMatrix.needsUpdate = true;
      s.c.needsUpdate = true;
      s.f.needsUpdate = true;
    }
    if (HX.on) HX.end();
    R3.render(ZF, PAST);
  };
  /** A flat ring lying on the road. */
  const CI = Array.from({ length: 33 }, (_, i) => [Math.cos((i / 32) * Math.PI * 2), Math.sin((i / 32) * Math.PI * 2)]);
  function ringFlat(x, y, z, r, th, hex, a) {
    if (a < 0.01) return;
    const c = col(hex, a),
      r0 = r - th / 2,
      r1 = r + th / 2;
    for (let i = 0; i < 32; i++) {
      const [a0, b0] = CI[i],
        [a1, b1] = CI[i + 1];
      R3.L.glow.q(x + a0 * r0, y, z + b0 * r0, x + a0 * r1, y, z + b0 * r1, x + a1 * r1, y, z + b1 * r1, x + a1 * r0, y, z + b1 * r0, c, c, c, c);
    }
  }
  return D;
}
