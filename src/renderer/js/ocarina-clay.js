/**
 * What makes the ocarina look fired and held, not drawn: its glaze (crackle, the clay showing where it runs thin round
 * the holes), holes you look down into, and the touch between hands and clay: the shade under a finger, the fingers
 * mirrored in the glaze, the glaze's colour on the skin over it. Used by ocarina-stage.js and ocarina-hand.js.
 */
import * as THREE from '../vendor/three/three.module.min.js';
import { HOLE_AT, LEFT, RIGHT, halfDepth, halfHeight, middle, faceY } from './ocarina-shape.js';

// ------------------------------------------------------------- the touch --
/** The bones of ten fingers, three each: from uA to uB, xyz in the scene and how thick it is there. */
export const makeTouch = () => ({
  uA: { value: Array.from({ length: 30 }, () => new THREE.Vector4(0, 99, 0, 0.1)) },
  uB: { value: Array.from({ length: 30 }, () => new THREE.Vector4(0, 98, 0, 0.1)) },
  uSkin: { value: new THREE.Color('#d99b7c') },
  uGlaze: { value: new THREE.Color('#2b6fd6') },
  uBody: { value: new THREE.Matrix4() }, // from the scene to the ocarina
});
export const TOUCH = `
uniform vec4 uA[30];
uniform vec4 uB[30];
uniform vec3 uSkin;
uniform vec3 uGlaze;
uniform mat4 uBody;
varying vec3 vAt;
/** How open p is to the light between the fingers (1: nothing near). from, to: bones that don't count. */
float byFingers(vec3 p, vec3 n, int from, int to) {
  float o = 1.0;
  for (int i = 0; i < 30; i++) {
    vec4 a = uA[i];
    vec4 b = uB[i];
    vec3 ab = b.xyz - a.xyz;
    float h = clamp(dot(p - a.xyz, ab) / dot(ab, ab), 0.0, 1.0);
    float r = mix(a.w, b.w, h);
    vec3 d = a.xyz + ab * h - p;
    float l2 = dot(d, d);
    float k = clamp(dot(n, d) * inversesqrt(l2) * 1.1 + 0.08, 0.0, 1.0) * min(1.0, r * r / l2);
    o *= i >= from && i < to ? 1.0 : 1.0 - 0.8 * k;
  }
  return o;
}
/** How much of what p sees is the ocarina (three balls along it, flattened as it is). */
float byClay(vec3 p, vec3 n) {
  vec3 q = (uBody * vec4(p, 1.0)).xyz;
  vec3 m = mat3(uBody) * n;
  q.y /= 0.74;
  m.y /= 0.74;
  m = normalize(m);
  vec4 A = vec4(-4.9, 0.0, -0.35, 3.2);
  vec4 B = vec4(1.6, 0.0, -0.3, 3.1);
  vec4 C = vec4(8.4, 0.0, -1.7, 1.2);
  float k = 0.0;
  for (int i = 0; i < 2; i++) {
    vec4 a = i == 0 ? A : B;
    vec4 b = i == 0 ? B : C;
    vec3 ab = b.xyz - a.xyz;
    float h = clamp(dot(q - a.xyz, ab) / dot(ab, ab), 0.0, 1.0);
    float r = mix(a.w, b.w, h);
    vec3 d = a.xyz + ab * h - q;
    float l = length(d);
    k = max(k, clamp(dot(m, d) / l, 0.0, 1.0) * min(1.0, r * r / (l * l)));
  }
  return k;
}
`;
/** The fingers in the mirror of the glaze: x how much, y how far off. */
const MIRROR = `
vec2 inMirror(vec3 p, vec3 u) {
  vec2 best = vec2(0.0, 9.0);
  for (int i = 0; i < 30; i++) {
    vec4 a = uA[i];
    vec4 b = uB[i];
    vec3 v = b.xyz - a.xyz;
    vec3 w = p - a.xyz;
    float bb = dot(u, v);
    float t = clamp((dot(v, w) - bb * dot(u, w)) / max(0.001, dot(v, v) - bb * bb), 0.0, 1.0);
    vec3 at = a.xyz + v * t;
    float along = max(0.0, dot(at - p, u));
    float r = mix(a.w, b.w, t);
    float m = 1.0 - smoothstep(r - 0.05 - 0.10 * along, r + 0.04 + 0.16 * along, length(p + u * along - at));
    m *= step(0.001, along);
    best = m > best.x ? vec2(m, along) : best;
  }
  return best;
}
`;
/** Where the point is in the scene, for the above (after three's own work on the vertex). */
export const TOUCH_AT = '\nvAt = (modelMatrix * vec4(transformed, 1.0)).xyz;';

// ------------------------------------------------------------- the glaze --
const ROUND = Math.PI * 2;
/** Where a spot of the body is on the painting: [x, y] and how many dots a centimetre is there, each way. */
function onPaint(cv, x, z, side) {
  const a0 = Math.atan2(faceY(x, z, side) / halfHeight(x), (z - middle(x)) / halfDepth(x));
  const a = a0 < 0 ? a0 + ROUND : a0;
  const round = Math.hypot(halfHeight(x) * Math.cos(a), halfDepth(x) * Math.sin(a));
  return [((x - LEFT) / (RIGHT - LEFT)) * cv.width, (a / ROUND) * cv.height, cv.width / (RIGHT - LEFT), cv.height / ROUND / round];
}
/** The glaze, painted: x along the body, y once round it. plain: only the glaze (the mouthpiece). */
export function paintGlaze(cv, gl, plain = false) {
  const W = cv.width;
  const H = cv.height;
  const x = cv.getContext('2d');
  const at = (cm) => ((cm - LEFT) / (RIGHT - LEFT)) * W;
  let s = plain ? 5 : 11;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  x.globalAlpha = 1;
  x.fillStyle = gl.base;
  x.fillRect(0, 0, W, H);
  // darker towards both ends
  if (!plain) {
    const gr = x.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0, gl.deep);
    gr.addColorStop(0.16, `${gl.deep}00`);
    gr.addColorStop(0.72, `${gl.deep}00`);
    gr.addColorStop(1, gl.deep);
    x.fillStyle = gr;
    x.fillRect(0, 0, W, H);
  }
  // it pooled and ran in the kiln: clouds of thick and thin, drawn out the way it ran
  const cloud = (px, py, rx, ry, c, k) => {
    x.save();
    x.translate(px, py);
    x.scale(rx, ry);
    const gr = x.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, c + k);
    gr.addColorStop(1, c + '00');
    x.fillStyle = gr;
    x.fillRect(-1, -1, 2, 2);
    x.restore();
  };
  const many = plain ? 0.4 : 1;
  for (let i = 0; i < 420 * many; i++) {
    const rad = 14 + r() * r() * 190;
    cloud(r() * W, r() * H, rad * (0.5 + r() * 0.5), rad * (0.8 + r()), r() < 0.45 ? gl.light : gl.deep, r() < 0.3 ? '36' : '1c');
  }
  // iron in the clay comes through: a few brown freckles, and pinholes
  for (let i = 0; i < 1500 * many; i++) {
    const big = r() < 0.05;
    x.globalAlpha = big ? 0.4 : 0.14 + r() * 0.24;
    x.fillStyle = r() < 0.55 ? gl.iron || '#4a2c18' : r() < 0.6 ? gl.deep : gl.light;
    x.beginPath();
    x.ellipse(r() * W, r() * H, (big ? 1.6 : 0.5) + r() * 1.3, (big ? 1.8 : 0.6) + r() * 1.7, r() * 3, 0, 7);
    x.fill();
  }
  // crackle: the glaze shrank more than the clay (bare clay has none)
  const step = plain ? 40 : 44;
  const nx = Math.ceil(W / step);
  const ny = Math.round(H / step);
  const spot = new Map();
  const node = (i, j) => {
    const key = `${i},${((j % ny) + ny) % ny}`;
    if (!spot.has(key)) spot.set(key, [(r() - 0.5) * 0.85, (r() - 0.5) * 0.85]);
    const [a, b] = spot.get(key);
    return [(i + a) * step, ((j + b) * H) / ny];
  };
  const crack = (a, b) => {
    x.globalAlpha = 0.05 + r() * r() * 0.24;
    x.lineWidth = 0.5 + r() * 0.6;
    x.beginPath();
    x.moveTo(...a);
    x.quadraticCurveTo((a[0] + b[0]) / 2 + (r() - 0.5) * 24, (a[1] + b[1]) / 2 + (r() - 0.5) * 24, ...b);
    x.stroke();
  };
  x.strokeStyle = gl.crack || gl.deep;
  if (!gl.matt) for (let i = -1; i <= nx; i++) for (let j = 0; j < ny; j++) {
    if (r() < 0.8) crack(node(i, j), node(i + 1, j));
    if (r() < 0.8) crack(node(i, j), node(i, j + 1));
    if (r() < 0.22) crack(node(i, j), node(i + 1, j + 1));
  }
  x.globalAlpha = 1;
  if (plain) return;
  // round each hole the glaze pulls back from the cut: a bare warm edge, then a thick dark roll of it
  for (const o of Object.values(HOLE_AT)) {
    const [px, py, kx, ky] = onPaint(cv, o.x, o.z, o.side);
    x.save();
    x.translate(px, py);
    x.scale(kx, ky);
    const R = o.r * 1.9;
    const gr = x.createRadialGradient(0, 0, 0, 0, 0, R);
    const k = (f) => Math.min(1, (o.r * f) / R);
    gr.addColorStop(0, gl.bare || '#b98a5e');
    gr.addColorStop(k(1.03), gl.bare || '#b98a5e');
    gr.addColorStop(k(1.12), `${gl.bare || '#b98a5e'}88`);
    gr.addColorStop(k(1.2), `${gl.deep}cc`);
    gr.addColorStop(k(1.42), `${gl.deep}55`);
    gr.addColorStop(1, `${gl.deep}00`);
    x.fillStyle = gr;
    x.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * ROUND;
      const wob = 1 + (r() - 0.5) * 0.03;
      x.lineTo(Math.cos(a) * R * wob, Math.sin(a) * R * wob);
    }
    x.fill();
    x.restore();
  }
  // trim at both ends, by a brush: never quite even
  x.strokeStyle = gl.trim;
  const ring = (cm, w, wave = 0, n = 0) => {
    for (let y = 0; y < H; y += 6) {
      const a = (y / H) * ROUND;
      const b = ((y + 7) / H) * ROUND;
      const go = (q) => at(cm) + Math.sin(q * n) * wave + Math.sin(q * 3 + cm) * 1.2;
      x.globalAlpha = 0.78 + 0.2 * Math.sin(a * 5 + cm * 3);
      x.lineWidth = w * (0.86 + 0.16 * Math.sin(a * 4 + cm));
      x.beginPath();
      x.moveTo(go(a), y);
      x.lineTo(go(b), y + 7);
      x.stroke();
    }
    x.globalAlpha = 1;
  };
  ring(7.75, 10);
  ring(8.1, 4);
  ring(-7.45, 5);
  ring(-7.75, 5, 12, 18);
}

const NOISE = `float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float soft3(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float waver(vec3 q) { return soft3(q) + 0.35 * soft3(q * 2.6); }`;
/** Fired clay under a clear coat, in touch with the hands. */
export function clayMaterial(map, touch) {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.55, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 1 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, touch);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vAt;
varying vec3 vOwn;
varying vec3 vWaver;
${NOISE}`)
      .replace('#include <project_vertex>', `#include <project_vertex>${TOUCH_AT}
vOwn = position;
vec3 wq = position * 1.25;
float wa = waver(wq);
vWaver = vec3(waver(wq + vec3(0.18, 0.0, 0.0)), waver(wq + vec3(0.0, 0.18, 0.0)), waver(wq + vec3(0.0, 0.0, 0.18))) - wa;`);
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>${TOUCH}${MIRROR}
varying vec3 vOwn;
varying vec3 vWaver;`
      )
      // made by hand: the coat isn't quite flat, so what it mirrors wavers
      .replace(
        '#include <clearcoat_normal_fragment_maps>',
        `#include <clearcoat_normal_fragment_maps>
clearcoatNormal = normalize(clearcoatNormal - (viewMatrix * vec4(vWaver, 0.0)).xyz * 0.07);`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
{
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  float open = byFingers(vAt, wn, 0, 0);
  // the crease where the mouthpiece meets the body
  vec2 b = vec2((vOwn.x + 0.6) / 2.1, (vOwn.y - 0.2) / 1.5);
  float crease = exp(-pow((length(b) - 1.0) / 0.28, 2.0)) * smoothstep(1.6, 2.7, vOwn.z) * (1.0 - smoothstep(3.0, 4.2, vOwn.z));
  open *= 1.0 - 0.35 * crease;
  vec3 shade = mix(uSkin * 0.16, vec3(1.0), open);
  reflectedLight.indirectDiffuse *= shade;
  reflectedLight.directDiffuse *= mix(vec3(1.0), shade, 0.45);
  reflectedLight.indirectSpecular *= open;
  vec3 v = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
  vec3 cn = inverseTransformDirection(clearcoatNormal, viewMatrix);
  vec2 mir = inMirror(vAt + wn * 0.03, reflect(-v, cn));
  float fr = 0.045 + 0.955 * pow(1.0 - clamp(dot(cn, v), 0.0, 1.0), 5.0);
  clearcoatSpecularIndirect = mix(clearcoatSpecularIndirect * mix(0.35, 1.0, open), uSkin * fr * 1.5 * (0.55 + 0.45 * smoothstep(0.0, 1.5, mir.y)), mir.x);
}`
      );
  };
  return m;
}

/** A hole cut through the clay: you see its wall go down, lit on the far side. win: the window the sound is made in. */
export function holeMaterial(o, X, Z, touch, win = false) {
  const n = new THREE.Vector3().crossVectors(Z, X).normalize();
  if (n.y * o.side < 0) n.negate();
  const m = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: true });
  const own = { uAt: { value: new THREE.Vector3(o.x, faceY(o.x, o.z, o.side), o.z) }, uX: { value: X }, uZ: { value: Z }, uN: { value: n }, uR: { value: o.r }, uOpen: { value: 1 }, uBare: { value: new THREE.Color('#b98a5e') } };
  m.userData = own;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, touch, own);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <project_vertex>', `#include <project_vertex>${TOUCH_AT}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform mat4 uBody;\nvarying vec3 vAt;\nuniform vec3 uAt;\nuniform vec3 uX;\nuniform vec3 uZ;\nuniform vec3 uN;\nuniform vec3 uBare;\nuniform float uR;\nuniform float uOpen;`)
      .replace(
        '#include <opaque_fragment>',
        `{
  vec3 p = (uBody * vec4(vAt, 1.0)).xyz - uAt;
  vec3 e = normalize(mat3(uBody) * (vAt - cameraPosition));
  vec2 q = vec2(dot(p, uX), dot(p, uZ));
  float down = max(0.12, -dot(e, uN));
  vec2 d = vec2(dot(e, uX), dot(e, uZ)) / down;
  float t = 9.0;
  vec2 wall = vec2(0.0);
  float edge;
  ${
    win
      ? `vec2 b = vec2(0.62, 0.3);
  vec2 far = (sign(d) * b - q) / (abs(d) + 0.0001) * sign(d) * sign(d);
  far = (b - q * sign(d)) / (abs(d) + 0.0001);
  t = min(far.x, far.y);
  wall = far.x < far.y ? vec2(-sign(d.x), 0.0) : vec2(0.0, -sign(d.y));
  vec2 out2 = abs(q) - b + 0.09;
  edge = 0.09 - (length(max(out2, 0.0)) + min(max(out2.x, out2.y), 0.0));
  // the lip that cuts the air slopes up out of it
  float ramp = (q.y + 0.3) / 0.6;`
      : `float a = dot(d, d) + 0.00001;
  float bb = dot(q, d);
  float c = dot(q, q) - uR * uR;
  t = (-bb + sqrt(max(0.0, bb * bb - a * c))) / a;
  wall = -(q + d * t) / uR;
  edge = uR - length(q);
  float ramp = 0.0;`
  }
  // the light comes from the upper left, over your shoulder
  float lit = 0.35 + 0.65 * max(0.0, dot(wall, normalize(vec2(dot(uX, vec3(-0.62, 0.0, 0.5)), dot(uZ, vec3(-0.62, 0.0, 0.5))))));
  float deep = exp(-t * 4.6) * (1.0 - smoothstep(0.42, 0.62, t));
  outgoingLight = uBare * (deep * lit * 0.85 * uOpen${win ? ' + 0.5 * uOpen * ramp * ramp * (1.0 - smoothstep(0.2, 0.9, t))' : ''}) + vec3(0.0035, 0.0028, 0.0025);
  // the cut edge catches the light
  outgoingLight += uBare * 0.35 * uOpen * lit * (1.0 - smoothstep(0.0, 0.05, edge));
  diffuseColor.a = smoothstep(-0.012, 0.012, edge);
}
#include <opaque_fragment>`
      );
  };
  m.customProgramCacheKey = () => (win ? 'oc-window' : 'oc-hole');
  return m;
}
