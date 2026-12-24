/**
 * A real-looking hand that moves like one. Used by ocarina-stage.js; its bones also by tools/pose-ocarina.mjs.
 *
 *   const hand = await buildHand('left' | 'right', { pose, scale })
 *   hand.set(finger, [spread, first, middle, end] in degrees)   hand.press(finger, 0–1)   hand.light(finger, colour, how much)
 *
 * The shape is MakeHuman's (CC0), the skin baked for it: colours from MakeHuman's photographed skins, every fold, vein and
 * pore worked out on this hand (art/ocarina/, LICENSE.txt there). One hand is stored; the right is its mirror.
 */
import * as THREE from '../vendor/three/three.module.min.js';
import { TOUCH, TOUCH_AT } from './ocarina-clay.js';

const D = Math.PI / 180;
export const FINGERS = ['T', 'I', 'M', 'R', 'P'];
const CHAIN = { T: ['T1', 'T2', 'T3'], I: ['I0', 'I1', 'I2', 'I3'], M: ['M0', 'M1', 'M2', 'M3'], R: ['R0', 'R1', 'R2', 'R3'], P: ['P0', 'P1', 'P2', 'P3'] };
/** Whose hands: id, name, swatch. */
export const SKINS = [
  ['light', 'Light', '#e0b39a'],
  ['warm', 'Warm', '#c99a7e'],
  ['dark', 'Dark', '#7a4d38'],
];

/** hand.bin, opened: { head, arrays }. */
export function openHand(buf) {
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const T = { i2: Int16Array, u2: Uint16Array, u1: Uint8Array };
  const arrays = {};
  for (const [k, [at, len, t]] of Object.entries(head.arrays)) arrays[k] = new T[t](buf, 4 + n + at, len);
  return { head, arrays };
}
/** Every joint at rest, in cm: name → matrix in the hand's own space (its origin the wrist, fingers along -z, its back up). */
export function restOf(head, side, scale) {
  const flip = side === 'right' ? -1 : 1;
  const rest = {};
  const put = (n, p, m) => {
    // mirrored: the place flips across, and so do the turns
    const e = flip < 0 ? [m[0], -m[1], -m[2], -m[3], m[4], m[5], -m[6], m[7], m[8]] : m;
    rest[n] = new THREE.Matrix4().set(e[0], e[3], e[6], p[0] * scale * flip, e[1], e[4], e[7], p[1] * scale, e[2], e[5], e[8], p[2] * scale, 0, 0, 0, 1);
  };
  for (const [n, , p, m] of head.bones) put(n, p, m);
  FINGERS.forEach((f, i) => put(`${f}4`, head.tips[i], head.bones.find((b) => b[0] === `${f}3`)[3]));
  return rest;
}

let model = null;
const loadModel = () => (model ||= fetch(new URL('../art/ocarina/hand.bin', import.meta.url)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`hand ${r.status}`)))).then(openHand));
const texture = (name, srgb) =>
  new THREE.TextureLoader().loadAsync(new URL(`../art/ocarina/${name}`, import.meta.url).href).then((t) => {
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  });

/**
 * Skin. Light goes into it and comes out redder a little further on: so the red follows the hand's broad shape, the blue
 * every pore, and shadows end in a warm edge. Folds over a joint smooth out as it bends, and a pressed fingertip goes pale.
 */
function skinMaterial(map, relief, u, touch) {
  const m = new THREE.MeshPhysicalMaterial({ map, normalMap: relief, roughness: 1, metalness: 0, ior: 1.42, envMapIntensity: 0.8 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, touch);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 extra;\nattribute float pad;\nuniform float uPress[5];\nvarying vec4 vExtra;\nvarying float vPress;\nvarying vec3 vAt;')
      .replace('#include <project_vertex>', `#include <project_vertex>${TOUCH_AT}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vExtra = extra;
int fv = int(extra.x + 0.5);
float pr = 0.0;
for (int i = 0; i < 5; i++) if (i == fv) pr = uPress[i];
vPress = pr * abs(pad);
transformed -= objectNormal * 0.11 * pr * max(pad, 0.0); // the pad gives a little against the clay`
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>${TOUCH}\nuniform float uHand;\nuniform vec4 uLight[5];\nuniform float uBend[5];\nvarying vec4 vExtra;\nvarying float vPress;\nvec3 skinN;`)
      .replace(
        '#include <lights_physical_pars_fragment>',
        THREE.ShaderChunk.lights_physical_pars_fragment.replace(
          'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
          `vec3 nl = vec3( dot( skinN, directLight.direction ), dot( normalize( mix( skinN, geometryNormal, 0.45 ) ), directLight.direction ), dot( normalize( mix( skinN, geometryNormal, 0.8 ) ), directLight.direction ) );
	vec3 wrap = vec3( 0.42, 0.16, 0.09 );
	vec3 soft = clamp( ( nl + wrap ) / ( 1.0 + wrap ), 0.0, 1.0 );
	reflectedLight.directDiffuse += soft * soft * ( 1.0 + wrap * 0.5 ) * directLight.color * BRDF_Lambert( material.diffuseColor );`
        )
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
int fi = int(vExtra.x + 0.5);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.45, 0.4, 0.15))) * vec3(1.42, 1.2, 0.96), clamp(vPress, 0.0, 1.0) * 0.6);`
      )
      .replace('#include <roughnessmap_fragment>', 'vec4 relief = texture2D(normalMap, vNormalMapUv);\nfloat roughnessFactor = relief.b;')
      .replace(
        '#include <normal_fragment_maps>',
        `skinN = normal;
{
  float bend = 0.0;
  for (int i = 0; i < 5; i++) if (i == fi) bend = uBend[i];
  vec3 mapN = vec3(relief.xy * 2.0 - 1.0, 0.0);
  mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy)));
  mapN.xy *= 1.0 - 0.7 * bend * vExtra.z;
  normal = normalize(tbn * mapN);
}`
      )
      // the shade between the fingers and against the clay (redder, as light goes through skin), and the glaze's colour on it
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
{
  vec3 wn = inverseTransformDirection(skinN, viewMatrix);
  float open = byFingers(vAt, wn, (fi + int(uHand + 0.5)) * 3, (fi + int(uHand + 0.5)) * 3 + 3);
  float by = byClay(vAt, wn);
  vec3 shade = pow(vec3(max(open, 0.02)), vec3(0.7, 1.05, 1.15));
  reflectedLight.indirectDiffuse *= shade * (1.0 - 0.8 * by);
  reflectedLight.indirectDiffuse += material.diffuseColor * uGlaze * by * 0.22 * open;
  reflectedLight.directDiffuse *= mix(vec3(1.0), shade, 0.4);
  reflectedLight.indirectSpecular *= open * (1.0 - 0.7 * by);
}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
float edge = pow(1.0 - clamp(dot(normalize(vViewPosition), skinN), 0.0, 1.0), 3.0);
totalEmissiveRadiance += diffuseColor.rgb * vec3(0.22, 0.05, 0.025) * edge; // light through the thin of a finger
for (int i = 0; i < 5; i++) if (i == fi) { vec4 L = uLight[i]; float on = smoothstep(0.42, 0.8, L.a) * vExtra.y; totalEmissiveRadiance += L.rgb * L.a * vExtra.y * (0.22 * on + 2.2 * edge); diffuseColor.rgb = mix(diffuseColor.rgb, L.rgb, on * 0.42); }`
      );
  };
  return m;
}

/** One hand, held as `pose` says (HANDS.left or .right). */
export async function buildHand(side, { pose, scale, skin = 'warm', touch }) {
  const [{ head, arrays: A }, map, relief] = await Promise.all([loadModel(), texture(`skin-${skin}.webp`, true), texture('skin-relief.jpg')]);
  const flip = side === 'right' ? -1 : 1;
  const n = A.uv.length / 2;
  const g = new THREE.BufferGeometry();
  const P = new Float32Array(n * 3);
  const N = new Float32Array(n * 3);
  const k = (head.scale / 32767) * scale;
  for (let i = 0; i < n * 3; i++) {
    const f = i % 3 ? 1 : flip;
    P[i] = A.position[i] * k * f;
    N[i] = (A.normal[i] / 32767) * f;
  }
  const uv = new Float32Array(A.uv.length);
  for (let i = 0; i < uv.length; i++) uv[i] = i % 2 ? 1 - A.uv[i] / 65535 : A.uv[i] / 65535;
  const ex = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) ex[i] = i % 4 ? A.extra[i] / 255 : A.extra[i];
  let idx = A.index;
  if (flip < 0) {
    idx = new Uint16Array(A.index);
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  }
  // the pad of each fingertip (it gives when pressed: above 0) and the nail side over it (it goes pale: below 0)
  const rest = restOf(head, side, scale);
  const pad = new Float32Array(n);
  const inv = FINGERS.map((f) => rest[`${f}4`].clone().invert());
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    if (ex[i * 4 + 1] < 0.4) continue;
    v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(inv[ex[i * 4]]);
    const near = Math.exp(-(((v.z - 0.35) / 0.75) ** 2 + (v.x / 0.75) ** 2));
    pad[i] = v.y < 0.15 ? near : -near;
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('extra', new THREE.BufferAttribute(ex, 4));
  g.setAttribute('pad', new THREE.BufferAttribute(pad, 1));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(A.skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(A.skinWeight, 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));

  const bones = {};
  const rel = {};
  const names = head.bones.map((b) => b[0]);
  for (const x of names) (bones[x] = new THREE.Bone()).name = x;
  // everything hangs from the wrist (the forearm too), so the wrist is what's placed
  const parent = { arm: 'wrist' };
  for (const [x, p] of head.bones) if (x !== 'wrist' && x !== 'arm') parent[x] = p;
  for (const x of names) {
    const m = parent[x] ? rest[parent[x]].clone().invert().multiply(rest[x]) : rest[x].clone();
    m.decompose(bones[x].position, bones[x].quaternion, bones[x].scale);
    rel[x] = bones[x].quaternion.clone();
    if (parent[x]) bones[parent[x]].add(bones[x]);
  }
  const tipAt = Object.fromEntries(FINGERS.map((f) => [f, new THREE.Vector3().setFromMatrixPosition(rest[`${f}3`].clone().invert().multiply(rest[`${f}4`]))]));
  const u = { uLight: { value: FINGERS.map(() => new THREE.Vector4(0, 0, 0, 0)) }, uBend: { value: [0, 0, 0, 0, 0] }, uPress: { value: [0, 0, 0, 0, 0] }, uHand: { value: side === 'right' ? 5 : 0 } };
  const mesh = new THREE.SkinnedMesh(g, skinMaterial(map, relief, u, touch));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const root = new THREE.Group();
  root.add(bones.wrist, mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(names.map((x) => bones[x])), new THREE.Matrix4());
  const wrist = bones.wrist;
  wrist.position.fromArray(pose.wrist.p);
  wrist.quaternion.fromArray(pose.wrist.q);
  rel.wrist = wrist.quaternion.clone();
  const at = wrist.position.clone();

  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const turn = (b, x, y, z = 0) => bones[b].quaternion.copy(rel[b]).multiply(q.setFromEuler(e.set(x * D, y * D, z * D, 'YXZ')));
  return {
    root,
    mesh,
    wrist,
    bones,
    /** a: [across, first joint, middle, end] in degrees from rest; more bends it. */
    set(f, a) {
      const js = CHAIN[f];
      const o = f === 'T' ? 0 : 1;
      turn(js[o], -a[1], a[0]);
      turn(js[o + 1], -a[2], 0);
      turn(js[o + 2], -a[3], 0);
      u.uBend.value[FINGERS.indexOf(f)] = Math.max(0, Math.min(1, (f === 'T' ? a[3] : a[2]) / 55));
    },
    /** The hand itself gives a little: degrees about its own axes, and cm along its back. */
    sway(x, y, z, up = 0) {
      turn('wrist', x, y, z);
      wrist.position.copy(at);
      wrist.position.y += up;
    },
    /** The palm closes a little on the little finger's side (below 0: opens, as that finger lifts). */
    cup(k) {
      turn('R0', -2.2 * k, 0);
      turn('P0', -4.5 * k, 0);
    },
    press: (f, k) => (u.uPress.value[FINGERS.indexOf(f)] = k),
    light: (f, c, k) => u.uLight.value[FINGERS.indexOf(f)].set(c.r, c.g, c.b, k),
    tipOf: (f, out) => out.copy(tipAt[f]).applyMatrix4(bones[`${f}3`].matrixWorld),
    async skin(id) {
      const old = mesh.material.map;
      mesh.material.map = await texture(`skin-${id}.webp`, true);
      old.dispose();
    },
  };
}
