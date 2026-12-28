/**
 * Many small shapes drawn in one go. Each has a place, a size, a turn, a colour and one number of its own; all of it is
 * one block of numbers, and only the part in use is handed to the graphics card. What the headset's drums, words and
 * scores are made of: a thing more on the road is a few numbers more, never one more thing to draw.
 */
import * as THREE from '/three/three.module.min.js';

// (what add() writes for a shape: place + strength, size + a spare, turn (or what the shape wants), colour + kind)

export class Batch {
  /** geometry: one shape; mat: how it's drawn (its shader reads iA, iB, … four numbers each, `fours` of them); max: the most at once. */
  constructor(geometry, mat, max, order = 0, fours = 4) {
    this.max = max;
    this.n = 0;
    this.each = fours * 4;
    this.a = new Float32Array(max * this.each);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.a, this.each, 1).setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.InstancedBufferGeometry();
    g.index = geometry.index;
    for (const k of Object.keys(geometry.attributes)) g.setAttribute(k, geometry.attributes[k]);
    for (let i = 0; i < fours; i++) g.setAttribute(`i${'ABCDEF'[i]}`, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4));
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.visible = false;
  }
  begin() {
    this.n = 0;
  }
  /** One more. turn: x, y, z, w (none: 0, 0, 0, 1). */
  add(x, y, z, k, sx, sy, sz, spare, qx, qy, qz, qw, r, g, b, kind) {
    if (this.n >= this.max) return;
    const { a } = this;
    let i = this.n++ * this.each;
    a[i++] = x;
    a[i++] = y;
    a[i++] = z;
    a[i++] = k;
    a[i++] = sx;
    a[i++] = sy;
    a[i++] = sz;
    a[i++] = spare;
    a[i++] = qx;
    a[i++] = qy;
    a[i++] = qz;
    a[i++] = qw;
    a[i++] = r;
    a[i++] = g;
    a[i++] = b;
    a[i] = kind;
  }
  /** The same, for a shape of another make: where in `a` its numbers go, or -1 when it's full. */
  next() {
    return this.n < this.max ? this.n++ * this.each : -1;
  }
  /** That was all of them: nothing to show is nothing to draw. */
  end() {
    const { n, mesh, buffer } = this;
    mesh.visible = n > 0;
    if (!n) return;
    mesh.geometry.instanceCount = n;
    buffer.clearUpdateRanges();
    buffer.addUpdateRange(0, n * this.each);
    buffer.needsUpdate = true;
  }
}

/** Colours are mixed as light and shown as a screen shows them: worked out once a shape, not once a dot. */
export const TO_SCREEN = 'vec3 toScreen(vec3 c) { return min(mix(1.055 * pow(max(c, vec3(0.0)), vec3(0.41666)) - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))), vec3(1.0)); }';
export const TURN = 'vec3 turn(vec4 q, vec3 p) { return p + 2.0 * cross(q.xyz, cross(q.xyz, p) + q.w * p); }';

/** What a light shape is (its kind): plain all over, soft, or fading from its foot (y 0) to its top. 0 to 1: a ring that wide open. */
export const PLAIN = 2;
export const SOFT = 3;
export const RISING = 4;
/** What every flat or glowing shape is drawn with. iB.w: 0 covers what's behind it, 1 only adds light to it. */
export function lightMaterial(more = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    vertexShader: `attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec4 iD;
      varying vec3 vP; varying vec4 vC; varying float vK; ${TO_SCREEN} ${TURN}
      void main() { vP = position; vK = iD.w; vC = vec4(toScreen(iD.rgb) * iA.w, iA.w * (1.0 - iB.w));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(iA.xyz + turn(iC, position * iB.xyz), 1.0); }`,
    fragmentShader: `varying vec3 vP; varying vec4 vC; varying float vK;
      void main() {
        float a = 1.0;
        if (vK < 1.5) { float r = length(vP.xz); float w = max(fwidth(r), 0.002); a = (1.0 - smoothstep(1.0 - w, 1.0, r)) * (vK > 0.0 ? smoothstep(vK - w, vK, r) : 1.0); }
        else if (vK > 3.5) a = 1.0 - vP.y;
        else if (vK > 2.5) { float t = clamp((length(vP.xz) - 0.0625) / 0.9375, 0.0, 1.0); a = t < 0.4 ? 1.0 - 1.5 * t : 0.66667 * (1.0 - t); }
        gl_FragColor = vC * a;
      }`,
    ...more,
  });
}
