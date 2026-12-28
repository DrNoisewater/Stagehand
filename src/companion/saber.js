/**
 * A blade of light out of each controller: what you touch the buttons with, and your drum sticks. Brass in the hand,
 * a white-hot core, and a glow in the hand's own colour. Only ever there with a real controller in your hand (bare hands
 * have fingers for it).
 */
import * as THREE from '/three/three.module.min.js';
import { TO_SCREEN } from './batch.js';

export const SABER = 0.3; // metres from the hand to the tip
const FROM = 0.035; // where the blade leaves the brass
const UP = 0.14; // seconds to come out, or go back in
const COLOUR = ['#5fe3ff', '#ffb547']; // left, right

let blade = null;
let brass = null;
function shapes() {
  if (blade) return;
  blade = new THREE.CapsuleGeometry(0.0095, 1, 6, 16).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
  brass = new THREE.LatheGeometry([[0.0001, -0.075], [0.0115, -0.075], [0.0135, -0.07], [0.0135, -0.06], [0.011, -0.056], [0.011, 0.008], [0.0145, 0.012], [0.0145, 0.022], [0.0115, 0.028], [0.0125, FROM], [0.0001, FROM]].map(([r, y]) => new THREE.Vector2(r, y)), 18).rotateX(-Math.PI / 2);
}

/** Put `root` on the controller. */
export function createSaber() {
  shapes();
  const root = new THREE.Group();
  root.visible = false;
  const hilt = new THREE.Mesh(brass, new THREE.MeshStandardMaterial({ color: 0xb98a3e, roughness: 0.35, metalness: 0.55, emissive: 0x2c1e0a }));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: { reach: { value: 1 }, tint: { value: new THREE.Color(COLOUR[1]) }, hot: { value: 0 } },
    // (it's stretched only along its length: its round ends stay round)
    vertexShader: `uniform float reach; varying vec3 vN; varying vec3 vV; varying vec3 vX;
      void main() { vX = normalize(normalMatrix * vec3(0.0, 0.0, 1.0)); vec3 p = position; float e = clamp(-p.z, 0.0, 1.0); p.z = p.z + e - e * reach; vN = normalize(normalMatrix * normal);
        vec4 m = modelViewMatrix * vec4(p, 1.0); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }`,
    // the middle white-hot, the edge its colour, gone at the rim
    fragmentShader: `uniform vec3 tint; uniform float hot; varying vec3 vN; varying vec3 vV; varying vec3 vX; ${TO_SCREEN}
      void main() { vec3 v = normalize(vV); vec3 N = normalize(vN); vec3 side = v - dot(v, vX) * vX; // (from any side, along it too, the light is in its middle)
        float n = max(dot(N, v), dot(N, side) / max(length(side), 0.05)); float core = smoothstep(0.84 - hot * 0.3, 0.985, n);
        vec3 t = toScreen(tint); vec3 c = mix(t, vec3(1.0), core); float a = mix(n * (0.75 + hot * 0.25), 1.0, core); gl_FragColor = vec4(c * a, a * mix(0.4, 1.0, core)); }`,
  });
  const light = new THREE.Mesh(blade, mat);
  light.position.z = -FROM;
  light.renderOrder = 21; // (over the menu: you see what you're about to touch)
  light.frustumCulled = false;
  root.add(hilt, light);
  let out = 0; // 0 in the hilt, 1 all the way out
  let flash = 0;
  return {
    root,
    /** A touch, or a drum: it flares. */
    hit: (k = 1) => (flash = Math.max(flash, k)),
    /** Which hand it's in: 0 left, 1 right. */
    side: (i) => void mat.uniforms.tint.value.set(COLOUR[i ? 1 : 0]),
    /** Once a picture. on: it's wanted; reach: how much of it is seen (it goes into something), 0 to 1. → whether it's there to touch things with. */
    update(on, dt, reach = 1) {
      out = Math.max(0, Math.min(1, out + (on ? dt : -dt) / UP));
      flash = Math.max(0, flash - dt * 6);
      root.visible = out > 0;
      if (!root.visible) return false;
      const k = 1 - (1 - out) ** 3;
      mat.uniforms.reach.value = Math.max(0.001, Math.min((SABER - FROM) * k, SABER * reach - FROM));
      mat.uniforms.hot.value = flash;
      return on && out > 0.5;
    },
  };
}
