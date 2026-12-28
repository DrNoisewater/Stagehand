/**
 * The numbers that change all the time: the score, a streak, the clock. Their letters are drawn once, on one picture;
 * writing a number is only putting letters side by side. (Drawing the whole score card again on every note you hit cost
 * more than the note.)
 */
import * as THREE from '/three/three.module.min.js';
import { Batch, TO_SCREEN } from './batch.js';

const WIDE = 1280;
const TALL = 80;
const PX = 56; // how big the letters are drawn
const PAD = 5;
export const LINE = TALL / PX; // how tall its cell is, for a letter size of 1
export const WORDS = ['in a row', 'good lines'];
const SET = [...'0123456789%–:/×.', ...WORDS];

/** One picture for all of them. paint(): again, once the lettering has arrived. */
export function glyphSheet() {
  const c = document.createElement('canvas');
  c.width = WIDE;
  c.height = TALL;
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  const at = new Map(); // letter → [from, how wide], both along the picture (0 to 1), and how wide it is in heights
  const sheet = { tex, at, version: 0 };
  const paint = () => {
    const g = c.getContext('2d');
    g.clearRect(0, 0, WIDE, TALL);
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = '#fff';
    g.font = `800 ${PX}px Archivo, system-ui, sans-serif`;
    let x = PAD;
    // (every digit as wide as the widest: a clock's figures must not shuffle)
    let digit = 0;
    for (let i = 0; i < 10; i++) digit = Math.max(digit, g.measureText(String(i)).width);
    for (const s of SET) {
      const own = g.measureText(s).width;
      const w = Math.min(WIDE - PAD - x, /^\d$/.test(s) ? digit : own);
      g.fillText(s, x + (w - own) / 2, TALL / 2 + 3, w);
      at.set(s, [(x - PAD / 2) / WIDE, (w + PAD) / WIDE, (w + PAD) / TALL, w / TALL]);
      x += w + PAD * 2;
    }
    tex.needsUpdate = true;
    sheet.version++;
  };
  paint();
  if (document.fonts) document.fonts.load(`800 ${PX}px Archivo`).then(paint).catch(() => {});
  sheet.mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { map: { value: tex } },
    vertexShader: `attribute vec4 iA; attribute vec4 iB; attribute vec4 iD; varying vec2 vU; varying vec3 vC; ${TO_SCREEN}
      void main() { vU = vec2(iB.z + uv.x * iB.w, uv.y); vC = toScreen(iD.rgb); gl_Position = projectionMatrix * modelViewMatrix * vec4(iA.xyz + vec3(position.xy * iB.xy, 0.0), 1.0); }`,
    fragmentShader: 'uniform sampler2D map; varying vec2 vU; varying vec3 vC; void main() { gl_FragColor = vec4(vC, texture2D(map, vU).a); }',
  });
  return sheet;
}

const plane = () => new THREE.PlaneGeometry(1, 1);

/** Numbers standing on something: put its `mesh` on the card they belong to. */
export class Glyphs {
  constructor(sheet, max = 32, order = 1) {
    this.sheet = sheet;
    this.batch = new Batch(plane(), sheet.mat, max, order);
    this.mesh = this.batch.mesh;
    this.mesh.position.z = 0.001;
    this.seen = 0;
  }
  /** The lettering came in since these were written: they have to be written again. */
  get stale() {
    return this.seen !== this.sheet.version;
  }
  begin() {
    this.batch.begin();
    this.seen = this.sheet.version;
  }
  /** How wide a text would be, at a height of 1. word: one of WORDS after it. */
  width(text, word = '') {
    let w = 0;
    for (let i = 0; i < text.length; i++) w += this._of(text[i]);
    return word ? w + 0.18 + this._of(word) : w;
  }
  _of(s) {
    const q = this.sheet.at.get(s);
    return q ? q[3] : 0;
  }
  _put(s, x, y, tall, c) {
    const q = this.sheet.at.get(s);
    if (q) this.batch.add(x + (q[3] * tall) / 2, y, 0, 1, q[2] * tall, tall, q[0], q[1], 0, 0, 0, 1, c.r, c.g, c.b, 0);
    return q ? q[3] * tall : 0;
  }
  /** Writes text (and a word after it). side: 0 it starts at x, 1 it ends there. tall: metres. c: a THREE.Color. */
  write(text, x, y, tall, c, side = 0, word = '') {
    let at = side ? x - this.width(text, word) * tall : x;
    for (let i = 0; i < text.length; i++) at += this._put(text[i], at, y, tall, c);
    if (word) this._put(word, at + 0.18 * tall, y, tall, c);
  }
  end() {
    this.batch.end();
  }
}
