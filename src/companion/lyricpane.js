/**
 * The words in the headset, as they are on the PC (renderer/js/lyricstage.js), in the look picked there (wordlook.js):
 * one line up front, light running through the word being sung and glowing on for a moment after, a held word heating up;
 * or the word in its colour with a bar running under it. The next line waits small below and glides up when its turn
 * comes; three lights count you in after a break.
 * lines: [[t, how long, text, joined to the next], …] for every line, already made ready by the PC (lyric-lines.js).
 *
 * A line's letters are drawn once, a little at a time, while the line before it is being sung. After that nothing is
 * drawn again: which letters are lit, and how brightly, is a few numbers a picture, and the graphics card does the rest.
 * (It was one big picture drawn afresh forty times a second while someone sang, and the whole game stood still for it.)
 */
import * as THREE from '/three/three.module.min.js';
import { Batch } from './batch.js';
import { outline } from './outline.js';
import { cleanLook, lineAt, wordsAt, endOf, LEAD, AFTER, readyLook, lettersOf, loadLetters, mixLab, heatOf, TODAY } from './wordlook.js';

const textOf = (line) => line.map((w) => w[2] + (w[3] ? '' : ' ')).join('').trim();

// everything is laid out in dots of a 1400 dots wide board, up is more, 0 the middle of it
export const BOARD = 1400;
const ROW = 176; // a line's own picture: as wide as the board, this tall
const FOOT = 60; // from its lower edge to the line the letters stand on
const PX = 90; // how big its letters are drawn
const ROOM = 1330; // the widest a line gets
const MAIN = -4; // where the line up front stands (its letters' foot)
const NEXT = -108; // and the next one
const SMALL = 0.55;
const RISE = 0.18; // seconds a line takes from below to up front
const MAXW = 60; // syllables in a line, at most
const [BACK, LETTER, GLOW, BAR, DOT] = [0, 1, 2, 3, 4];

const VERT = `attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec4 iD; attribute vec4 iE; attribute vec4 iF;
  varying vec2 vP; varying vec2 vU; varying vec4 vC; varying vec4 vD; varying vec4 vE; varying vec4 vF; varying vec2 vS;
  void main() { vP = position.xy * 2.0; vS = iA.zw; vU = mix(iB.xy, iB.zw, position.xy + 0.5); vC = iC; vD = iD; vE = iE; vF = iF;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(iA.xy + position.xy * iA.zw, 0.0, 1.0); }`;
// a line's picture: red the letters, green the letters with their dark edge. A smaller copy of it (the card makes them
// itself) is the same letters out of focus: that's the glow
const FRAG = `uniform sampler2D mapA; uniform sampler2D mapB; varying vec2 vP; varying vec2 vU; varying vec4 vC; varying vec4 vD; varying vec4 vE; varying vec4 vF; varying vec2 vS;
  float soft(float l, float by) { vec2 o = exp2(l) * by / vec2(${BOARD}.0, ${ROW}.0); vec4 a = vec4(vU + o, vU - o); vec4 b = vec4(vU.x + o.x, vU.y - o.y, vU.x - o.x, vU.y + o.y);
    return 0.25 * (vF.w < 0.5 ? textureLod(mapA, a.xy, l).r + textureLod(mapA, a.zw, l).r + textureLod(mapA, b.xy, l).r + textureLod(mapA, b.zw, l).r
      : textureLod(mapB, a.xy, l).r + textureLod(mapB, a.zw, l).r + textureLod(mapB, b.xy, l).r + textureLod(mapB, b.zw, l).r); }
  void main() {
    vec4 a = texture2D(mapA, vU); vec4 b = texture2D(mapB, vU); vec4 m = vF.w < 0.5 ? a : b;
    if (vE.w < 0.5) { float r = length(vP); float k = r < 0.72 ? mix(0.74, 0.5, r / 0.72) : 0.5 * (1.0 - smoothstep(0.72, 1.0, r)); gl_FragColor = vec4(vec3(0.016, 0.02, 0.039) * k, k) * vC.a; return; }
    if (vE.w < 1.5) { float d = m.g * 0.78 * (1.0 - m.r); gl_FragColor = vec4(vC.rgb * m.r, m.r + d) * vC.a; return; }
    if (vE.w < 2.5) {
      float em = vF.z; float lit = 1.0 - smoothstep(vD.w - 0.12 * em, vD.w + 0.3 * em, vU.x);
      // (its own letters glow, not the ones beside it: the light close by stops in the gap between two words)
      float near = smoothstep(vF.x - 0.42 * em, vF.x - 0.06 * em, vU.x) * (1.0 - smoothstep(vF.y - 0.2 * em, vF.y + 0.18 * em, vU.x));
      float wide = smoothstep(vF.x - 0.8 * em, vF.x + 0.1 * em, vU.x) * (1.0 - smoothstep(vF.y - 0.3 * em, vF.y + 0.7 * em, vU.x));
      float own = step(vF.x, vU.x) * step(vU.x, vF.y);
      float h = (1.0 - (1.0 - min(1.0, soft(2.6, 0.5) * 0.95)) * (1.0 - min(1.0, soft(3.8, 0.5) * 1.05))) * near;
      float f = min(1.0, 0.75 * (soft(4.6, 0.5) + soft(4.6, 1.25))) * wide * (1.0 - h);
      vec3 c = vD.rgb * h + vE.rgb * f; float k = h * 0.75 + f * 0.45; float t = m.r * own;
      gl_FragColor = vec4(mix(c, vC.rgb, t), mix(k, 1.0, t)) * lit * vC.a; return; }
    if (vE.w < 3.5) { vec2 q = abs(vP) * vS * 0.5 - vS * 0.5 + vS.y * 0.5; float d = length(max(q, 0.0)) - vS.y * 0.5; gl_FragColor = vec4(vC.rgb, 1.0) * vC.a * (1.0 - smoothstep(-0.8, 0.8, d)); return; }
    float r = length(vP) * vS.x * 0.5; float dot = 1.0 - smoothstep(vD.w - 1.5, vD.w, r); float g = vD.x * (1.0 - smoothstep(vD.w, vS.x * 0.5, r)) * 0.55;
    gl_FragColor = vec4(vC.rgb * max(dot, g), max(dot, g * 0.7)) * vC.a;
  }`;

/** One line's picture, and where its syllables are in it. */
class Row {
  constructor() {
    const c = document.createElement('canvas');
    c.width = BOARD;
    c.height = ROW;
    this.c = c;
    this.tex = new THREE.CanvasTexture(c);
    this.tex.anisotropy = 4;
    this.x = new Float32Array(MAXW + 1); // where each syllable begins, in dots, and where the last one ends
    this.forget();
  }
  forget() {
    this.lines = null;
    this.i = -1;
    this.key = '';
    this.step = 0;
    this.ready = false;
  }
  is(lines, i, key) {
    return this.lines === lines && this.i === i && this.key === key;
  }
  /** Starts on line i. */
  want(lines, i, key) {
    Object.assign(this, { lines, i, key, step: 0, ready: false });
  }
  /** Does a little of what's left. → true when it's all there. */
  work(look) {
    if (this.ready || this.i < 0) return this.ready;
    const g = this.c.getContext('2d');
    const line = this.lines[this.i];
    const l = lettersOf(look, PX);
    const say = (s) => (l.upper ? s.toUpperCase() : s);
    if (!this.step) {
      g.font = l.font;
      let narrow = l.narrow;
      // (a browser has the narrow letters themselves; the app presses the wide ones together)
      if (narrow < 1 && 'fontStretch' in g) (g.fontStretch = 'condensed'), (narrow = 1);
      else if ('fontStretch' in g) g.fontStretch = 'normal';
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
      g.lineJoin = 'round';
      const all = say(textOf(line));
      const wide = Math.max(1, g.measureText(all).width) * narrow;
      const k = Math.min(1, ROOM / wide);
      this.text = all;
      this.from = (BOARD - wide * k) / 2;
      this.wide = wide * k;
      this.k = k; // how much smaller it had to be drawn to fit
      this.sx = k * narrow;
      let said = '';
      this.n = Math.min(MAXW, line.length);
      for (let j = 0; j < this.n; j++) {
        this.x[j] = this.from + g.measureText(said).width * this.sx;
        said += say(line[j][2] + (line[j][3] ? '' : ' '));
      }
      this.x[this.n] = this.from + this.wide;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#000';
      g.fillRect(0, 0, BOARD, ROW);
    } else {
      g.save();
      g.translate(this.from, ROW - FOOT);
      g.scale(this.sx, this.k);
      if (this.step === 1) {
        g.lineWidth = 12;
        g.strokeStyle = '#0f0';
        outline(g, this.text, 0, 0);
      } else {
        g.fillStyle = '#ff0';
        g.fillText(this.text, 0, 0);
      }
      g.restore();
    }
    if (++this.step < 3) return false;
    this.tex.needsUpdate = true;
    return (this.ready = true);
  }
}

/** The words, to hang where they belong. wide: how wide the board is, metres. */
export function createLyricPane({ wide = 2.7, order = 0 } = {}) {
  const rows = [new Row(), new Row()];
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: { mapA: { value: rows[0].tex }, mapB: { value: rows[1].tex } },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
  const batch = new Batch(new THREE.PlaneGeometry(1, 1), mat, MAXW * 3 + 8, order, 6);
  const mesh = new THREE.Group();
  mesh.visible = false;
  mesh.add(batch.mesh);
  batch.mesh.scale.setScalar(wide / BOARD);
  const at = new Float32Array(MAXW * 4);
  const mix = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  let asked = null; // what the computer said of the look, as it came
  let look = readyLook(TODAY);
  let front = 0; // which of the two pictures is the line up front
  let shown = -1; // the line that is
  let of = null;
  let rise = 1; // 0: where the next line waits, 1: up front
  let seen = 0; // how much of it all is there (it fades in after a break or a jump)
  let below = 0; // and of the next line
  let back = 0; // how wide the dark behind it is
  let last = 0;

  /** x, y the middle, w wide, h tall; the piece of the picture; then the rest, as the shader wants it. */
  function put(x, y, w, h, u0, v0, u1, v1, r, g, b, a, kind, row, dr = 0, dg = 0, db = 0, dw = 0, er = 0, eg = 0, eb = 0, fx = 0, fy = 0, fz = 0) {
    let i = batch.next();
    if (i < 0) return;
    const { a: to } = batch;
    to[i++] = x; to[i++] = y; to[i++] = w; to[i++] = h;
    to[i++] = u0; to[i++] = v0; to[i++] = u1; to[i++] = v1;
    to[i++] = r; to[i++] = g; to[i++] = b; to[i++] = a;
    to[i++] = dr; to[i++] = dg; to[i++] = db; to[i++] = dw;
    to[i++] = er; to[i++] = eg; to[i++] = eb; to[i++] = kind;
    to[i++] = fx; to[i++] = fy; to[i++] = fz; to[i] = row;
  }
  /** How big row r is shown when its letters should be `big` times their usual size: never wider than the board. */
  const sizeFor = (r, big) => Math.min(big / r.k, ROOM / r.wide);
  const ease = (k) => 1 - (1 - k) ** 3;

  function draw(line, t, rest, lights) {
    const r = rows[front];
    const other = rows[1 - front];
    const big = look.size;
    const lift = Math.max(0, big - 1) * 96; // (bigger words need more room: upwards)
    const up = ease(rise);
    const next = look.next && other.ready && other.i === shown + 1 ? other : null;
    const s1 = sizeFor(r, big);
    const s = s1 + (sizeFor(r, big * SMALL) - s1) * (1 - up);
    const foot = MAIN + lift + (NEXT - MAIN) * Math.max(1, big * 0.9) * (1 - up);
    const s2 = next ? sizeFor(next, big * SMALL) : 0;
    const footNext = MAIN + lift + (NEXT - MAIN) * Math.max(1, big * 0.9);
    // the dark behind the words, as wide as they are
    const wants = Math.max(420, r.wide * s, next ? next.wide * s2 : 0) + 260;
    back = !back || seen === 0 ? wants : back + (wants - back) * 0.2;
    const top = foot + 80 * s + (rest ? 60 : 0);
    const low = (next ? footNext - 30 * s2 : foot - 40 * s) - 20;
    const tall = (top - low) * 1.4;
    batch.begin();
    put(0, (top + low) / 2, back, tall, 0, 0, 0, 0, 0, 0, 0, seen, BACK, 0);

    const letters = (row, j, x0, x1, size, y, cr, cg, cb, a) => put((( x0 + x1) / 2 - BOARD / 2) * size, y + (ROW / 2 - FOOT) * size, (x1 - x0) * size, ROW * size, x0 / BOARD, 0, x1 / BOARD, 1, cr, cg, cb, a, LETTER, row);
    if (next) letters(1 - front, 0, 0, BOARD, s2, footNext, 0.84, 0.867, 0.925, 0.74 * seen * below);

    const n = r.n;
    wordsAt(line, t, at, look.glow ? AFTER : 0.18);
    const y = foot + (ROW / 2 - FOOT) * s;
    for (let j = 0; j < n; j++) {
      const p = at[j * 4];
      const lit = at[j * 4 + 1];
      const gone = at[j * 4 + 2];
      const set = look.labs[(shown + at[j * 4 + 3]) % look.labs.length];
      const singing = p > 0 && p < 1;
      // still to come: pale; sung: grey. (With the line: the word being sung in its colour)
      if (look.glow || p <= 0) mixLab(look.white, GREY, gone, mix, 0);
      else if (singing) mixLab(set[9], set[9], 0, mix, 0);
      else mixLab(set[10], GREY, gone, mix, 0);
      const x0 = j ? r.x[j] : 0;
      const x1 = j < n - 1 ? r.x[j + 1] : BOARD;
      letters(front, j, x0, x1, s, foot, mix[0], mix[1], mix[2], seen);
    }
    for (let j = 0; j < n; j++) {
      const p = at[j * 4];
      const lit = at[j * 4 + 1];
      if (lit <= 0.01) continue;
      const set = look.labs[(shown + at[j * 4 + 3]) % look.labs.length];
      const x0 = r.x[j];
      const x1 = r.x[j + 1];
      if (look.glow) {
        const heat = heatOf(line[j][1], p);
        const h1 = Math.min(1, heat * 2);
        const h2 = Math.max(0, heat * 2 - 1);
        for (let c = 0; c < 3; c++) h2 > 0 ? mixLab(set[c * 3 + 1], set[c * 3 + 2], h2, mix, c * 3) : mixLab(set[c * 3], set[c * 3 + 1], h1, mix, c * 3);
        const em = PX * r.k;
        const pad = em * 0.9;
        const to = p >= 1 ? 9 : (x0 + (x1 - x0) * p) / BOARD;
        put(((x0 + x1) / 2 - BOARD / 2) * s, y, (x1 - x0 + 2 * pad) * s, (ROW + pad * 0.6) * s, (x0 - pad) / BOARD, -(pad * 0.3) / ROW, (x1 + pad) / BOARD, 1 + (pad * 0.3) / ROW,
          mix[0], mix[1], mix[2], lit * seen, GLOW, front, mix[3], mix[4], mix[5], to, mix[6], mix[7], mix[8], x0 / BOARD, (j < n - 1 ? x1 : x1 + em * 0.4) / BOARD, em / BOARD);
      } else if (p > 0 && at[j * 4 + 2] <= 0) {
        mixLab(set[9], set[9], 0, mix, 0);
        const w = Math.max(10, (x1 - x0 - (line[j][3] ? 0 : 20 * r.k)) * p);
        put((x0 + w / 2 - BOARD / 2) * s, foot - 25 * s, w * s, 10 * s, 0, 0, 0, 0, mix[0], mix[1], mix[2], seen, BAR, front);
      }
    }
    if (rest)
      for (let i = 0; i < 3; i++) {
        const on = i < lights;
        mixLab(on ? look.labs[0][9] : look.white, look.white, 0, mix, 0);
        put((i - 1) * 46, foot + 108 * s, 84, 84, 0, 0, 0, 0, mix[0], mix[1], mix[2], (on ? 1 : 0.25) * seen, DOT, front, on ? 1 : 0, 0, 0, on ? 15 : 11);
      }
    batch.end();
  }

  const GREY = readyLook({ ...TODAY, plain: '#aab1c0' }).white;
  return {
    mesh,
    /** How much higher than usual it all stands, metres: bigger words need more room. */
    get lift() {
      return (Math.max(0, look.size - 1) * 180 * wide) / BOARD;
    },
    /** For tests: how many pieces were drawn, and whether the line up front is ready. */
    stats: () => ({ pieces: batch.n, ready: rows[front].ready, seen, lit: shown }),
    /** Every picture. said: the look the computer picked (or nothing). Returns whether there's anything to show. */
    update(lines, t, said = null) {
      const wall = performance.now();
      const dt = Math.min(0.1, Math.max(0, (wall - last) / 1000));
      last = wall;
      if (said !== asked) {
        asked = said;
        look = readyLook(cleanLook(said));
        loadLetters(look.font, () => (asked = undefined)); // (once it's here, everything is drawn in it)
      }
      const { key } = look;
      const now = lineAt(lines, t);
      mesh.visible = false;
      if (now.i < 0 || !lines) {
        // nothing to show just now: the line to come is made ready meanwhile
        shown = -1;
        seen = 0;
        let i = 0;
        const n = lines ? lines.length : 0;
        while (i < n && lines[i][0][0] < t) i++;
        if (i >= n) return false;
        if (!rows[front].is(lines, i, key)) rows[front].want(lines, i, key);
        rows[front].work(look);
        return false;
      }
      if (now.i !== shown || lines !== of) {
        const flows = lines === of && now.i === shown + 1 && !now.rest;
        if (rows[1 - front].is(lines, now.i, key)) front = 1 - front;
        // (the next line was down there already: it moves up; anything else fades in)
        rise = flows && rows[front].ready && look.next && below > 0.5 ? 0 : 1;
        if (!flows) seen = 0;
        below = 0;
        shown = now.i;
        of = lines;
      }
      const r = rows[front];
      if (!r.is(lines, shown, key)) (r.want(lines, shown, key), (rise = 1), (seen = 0));
      if (!r.work(look)) return false;
      // the one after it, a little at a time
      const more = shown + 1 < lines.length;
      const other = rows[1 - front];
      const soon = more && lines[shown + 1][0][0] - endOf(lines[shown]) < 8;
      if (more && !other.is(lines, shown + 1, key)) other.want(lines, shown + 1, key), (below = 0);
      const there = more && other.work(look);
      rise = Math.min(1, rise + dt / RISE);
      seen = Math.min(1, seen + dt / 0.25);
      below = there && soon ? Math.min(1, below + dt / 0.3) : 0;
      const lights = now.rest ? Math.max(0, Math.min(3, Math.floor(LEAD - now.wait) + 1)) : 0;
      const was = seen;
      seen *= Math.max(0, Math.min(1, (endOf(lines[shown]) + 1.2 - t) / 0.3)); // (and out again, when nothing follows)
      draw(lines[shown], t, !!now.rest, lights);
      seen = was;
      return (mesh.visible = true);
    },
  };
}
