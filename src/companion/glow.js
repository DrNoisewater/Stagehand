/**
 * Light that sits on things: over the button you're at, over the one you just pressed, and the ring at your fingers
 * while you hold on to bring everything round. The panels under them are never drawn again for it.
 */
import * as THREE from '/three/three.module.min.js';
import { TO_SCREEN } from './batch.js';

const quad = () => new THREE.PlaneGeometry(1, 1);

/** The light over a button. put() it on a panel, at a place there (metres). */
export function createButtonLight(order) {
  const make = (colour, fill, rim) => {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      premultipliedAlpha: true,
      uniforms: { size: { value: new THREE.Vector2(1, 1) }, tint: { value: new THREE.Color(colour) }, k: { value: 0 }, r: { value: 0.008 } },
      vertexShader: 'uniform vec2 size; varying vec2 vP; void main() { vP = position.xy * (size + 0.024); gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 0.0, 1.0); }',
      fragmentShader: `uniform vec2 size; uniform vec3 tint; uniform float k; uniform float r; varying vec2 vP; ${TO_SCREEN}
        void main() { vec2 q = abs(vP) - size * 0.5 + r; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
          float w = fwidth(d); float inside = 1.0 - smoothstep(-w, w, d);
          float line = 1.0 - smoothstep(0.0011, 0.0011 + 1.5 * w, abs(d)); float halo = exp(-max(d, 0.0) * 380.0) * (1.0 - inside);
          float a = (inside * ${fill} + line * ${rim} + halo * ${(rim * 0.4).toFixed(2)}) * k; gl_FragColor = vec4(toScreen(tint) * a, a * 0.55); }`,
    });
    const mesh = new THREE.Mesh(quad(), mat);
    mesh.renderOrder = order;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.position.z = 0.0006;
    return mesh;
  };
  const near = make('#ffd28a', '0.13', '0.95');
  const press = make('#ffffff', '0.6', '1.0');
  let since = 1;
  let what = '';
  const lay = (mesh, on, b) => {
    if (mesh.parent !== on) on.add(mesh);
    mesh.position.x = b.x;
    mesh.position.y = b.y;
    mesh.material.uniforms.size.value.set(b.w, b.h);
    mesh.material.uniforms.r.value = Math.min(b.r || 0.008, b.h / 2);
  };
  return {
    near,
    press,
    /** The button you're at: on which panel, and where on it { x, y (its middle), w, h, r }, or null. */
    at(id, on, b, dt) {
      const k = near.material.uniforms.k;
      if (b) {
        if (id !== what) k.value = Math.min(k.value, 0.35);
        what = id;
        lay(near, on, b);
      }
      k.value += ((b ? 1 : 0) - k.value) * (1 - Math.exp(-dt / 0.045));
      near.visible = k.value > 0.02;
      if (!near.visible) what = '';
      since += dt;
      const p = Math.max(0, 1 - since / 0.2);
      press.material.uniforms.k.value = p * p;
      press.visible = p > 0;
    },
    /** That one was pressed. */
    hit(on, b) {
      lay(press, on, b);
      since = 0;
    },
  };
}

/** The ring that fills while you hold on, and opens when it's full. */
export function createHoldRing() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: { k: { value: 0 }, a: { value: 0 }, open: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // a dark groove, the light running round it from the top, a bright head on it
    fragmentShader: `uniform float k; uniform float a; uniform float open; varying vec2 vP; ${TO_SCREEN}
      void main() { float r = length(vP); float w = fwidth(r); float at = atan(vP.x, vP.y) / 6.2831853; at = at < 0.0 ? at + 1.0 : at;
        float radius = mix(0.62, 0.9, open); float wide = mix(0.1, 0.02, open);
        float band = 1.0 - smoothstep(wide - w, wide + w, abs(r - radius)); float on = k >= 1.0 ? 1.0 : 1.0 - smoothstep(k - 0.004, k + 0.004, at);
        float glow = exp(-abs(r - radius) * 13.0) * on * smoothstep(1.0, 0.85, r); float head = exp(-max(0.0, k - at) * 26.0) * on;
        vec3 gold = toScreen(vec3(1.0, 0.48, 0.07)); vec3 c = mix(gold, vec3(1.0, 0.96, 0.86), head) * band * on + gold * glow * 0.55 * (1.0 - band);
        float solid = band * mix(0.62, 1.0, on) + glow * 0.3; gl_FragColor = vec4(c, solid) * a * (1.0 - open); }`,
  });
  const mesh = new THREE.Mesh(quad(), mat);
  mesh.scale.setScalar(0.075);
  mesh.renderOrder = 31;
  mesh.visible = false;
  mesh.frustumCulled = false;
  let done = 1;
  return {
    mesh,
    /** Every picture. k: how full (0: nothing's held), at: where the fingers are, eye: turned to it. */
    frame(k, at, eye, dt) {
      const u = mat.uniforms;
      done = Math.min(1, done + dt / 0.3);
      if (k > 0) mesh.position.fromArray(at), (u.k.value = k), (done = 1);
      else if (done < 1) u.k.value = 1;
      u.a.value += ((k > 0 || done < 1 ? 1 : 0) - u.a.value) * (1 - Math.exp(-dt / 0.05));
      u.open.value = done < 1 ? 1 - (1 - done) ** 3 : 0;
      mesh.visible = u.a.value > 0.02 && (k > 0 || done < 1 || u.k.value < 1);
      if (mesh.visible) mesh.lookAt(eye);
    },
    /** It's full: it opens and is gone. */
    full(at) {
      mesh.position.fromArray(at);
      done = 0;
    },
  };
}
