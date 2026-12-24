/** What the player wears on the Ocarina page: a sleeve on each arm (ocarina-stage.js hangs it on the hand). */
import * as THREE from '../vendor/three/three.module.min.js';

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const step = (a, b, x) => {
  const k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
/** The same numbers every time, so the cloth and leather never change between visits. */
const dice = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// ------------------------------------------------------- what it's made of --
/** Smooth speckle that wraps round at the edges: n cells across a w × h picture. */
function noise(w, ht, nx, ny, R) {
  const g = Float32Array.from({ length: nx * ny }, R);
  const out = new Float32Array(w * ht);
  for (let y = 0; y < ht; y++) {
    const fy = (y / ht) * ny;
    const y0 = Math.floor(fy);
    const ty = step(0, 1, fy - y0);
    for (let x = 0; x < w; x++) {
      const fx = (x / w) * nx;
      const x0 = Math.floor(fx);
      const tx = step(0, 1, fx - x0);
      const at = (i, j) => g[(i % nx) + (j % ny) * nx];
      out[x + y * w] = (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
    }
  }
  return out;
}
/** A picture from a function of each dot: [r, g, b]. */
function texture(w, ht, dot, colour = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = ht;
  const g = c.getContext('2d');
  const d = g.createImageData(w, ht);
  for (let y = 0; y < ht; y++) {
    for (let x = 0; x < w; x++) {
      const k = (x + y * w) * 4;
      const v = dot(x + y * w, x, y);
      d.data[k] = v[0];
      d.data[k + 1] = v[1];
      d.data[k + 2] = v[2];
      d.data[k + 3] = 255;
    }
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.flipY = false;
  t.anisotropy = 8;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** Which way the surface leans, from how high it is. */
const relief = (w, ht, high, k) =>
  texture(w, ht, (i, x, y) => {
    const dx = (high[((x + 1) % w) + y * w] - high[((x + w - 1) % w) + y * w]) * k;
    const dy = (high[x + ((y + 1) % ht) * w] - high[x + ((y + ht - 1) % ht) * w]) * k;
    const l = 255 / Math.hypot(dx, dy, 1) / 2;
    return [127.5 - dx * l, 127.5 - dy * l, 127.5 + l];
  }, false);

/** Linen: threads over and under, some thicker than others. About 6 cm of it. */
function linen() {
  const N = 512;
  const T = 8; // dots a thread
  const R = dice(71);
  const warp = Array.from({ length: N / T }, () => R());
  const weft = Array.from({ length: N / T }, () => R());
  const slubX = noise(N, N, 64, 6, R);
  const slubY = noise(N, N, 6, 64, R);
  const soft = noise(N, N, 9, 9, R);
  const fuzz = noise(N, N, 256, 256, R);
  const high = new Float32Array(N * N);
  const tone = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = x + y * N;
      const over = (Math.floor(x / T) + Math.floor(y / T)) % 2;
      const across = Math.sin((((over ? x : y) % T) + 0.5) * (Math.PI / T));
      const along = Math.sin((((over ? y : x) % T) + 0.5) * (Math.PI / T));
      const thread = over ? warp[Math.floor(x / T)] * 0.5 + slubX[i] * 0.5 : weft[Math.floor(y / T)] * 0.5 + slubY[i] * 0.5;
      high[i] = across * (0.6 + 0.4 * along) * (0.6 + thread * 0.8) + fuzz[i] * 0.25;
      tone[i] = 0.74 + across * 0.16 + (thread - 0.5) * 0.42 + (soft[i] - 0.5) * 0.16 + (fuzz[i] - 0.5) * 0.16;
    }
  }
  return {
    map: texture(N, N, (i) => [90 * tone[i], 94 * tone[i], 66 * tone[i]]),
    normal: relief(N, N, high, 1.7),
  };
}

// the leather: u goes round the arm, v across the cuff's edge, outside and back in
const LW = 1024;
const LH = 384;
const PROFILE = [
  // z, how far out from the wrist's side of it
  [0.5, 0], [-0.3, 0], [-0.62, 0.03], [-0.8, 0.16], [-0.82, 0.32], [-0.72, 0.47], [-0.52, 0.53], [-0.34, 0.47],
  [-0.22, 0.34], [-0.06, 0.34], [0.06, 0.27], [0.18, 0.35], [0.45, 0.38], [1.4, 0.39], [2.4, 0.39], [3.4, 0.39],
  [3.8, 0.38], [4.02, 0.35], [4.14, 0.27], [4.26, 0.34], [4.42, 0.34], [4.56, 0.48], [4.74, 0.52], [4.92, 0.4],
  [4.95, 0.2], [4.78, 0.03], [4.3, 0],
];
const SEAMS = [10, 18]; // where in the profile the stitches sink in
const along = (() => {
  const d = [0];
  for (let i = 1; i < PROFILE.length; i++) d.push(d[i - 1] + Math.hypot(PROFILE[i][0] - PROFILE[i - 1][0], PROFILE[i][1] - PROFILE[i - 1][1]));
  return d.map((x) => x / d[d.length - 1]);
})();

function leather() {
  const R = dice(1933);
  // grain: little pebbles with creases between them
  const cell = 7;
  const nx = Math.round(LW / cell);
  const ny = Math.round(LH / cell);
  const pts = Array.from({ length: nx * ny }, (_, i) => [((i % nx) + 0.1 + R() * 0.8) * (LW / nx), (Math.floor(i / nx) + 0.1 + R() * 0.8) * (LH / ny), R()]);
  const blotch = noise(LW, LH, 14, 5, R);
  const mottle = noise(LW, LH, 70, 26, R);
  const scuff = noise(LW, LH, 190, 22, R);
  const high = new Float32Array(LW * LH);
  const col = new Float32Array(LW * LH * 3);
  for (let y = 0; y < LH; y++) {
    const v = (y + 0.5) / LH;
    for (let x = 0; x < LW; x++) {
      const i = x + y * LW;
      const cx = Math.floor((x / LW) * nx);
      const cy = Math.floor((y / LH) * ny);
      let d1 = 1e9;
      let d2 = 1e9;
      let who = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const p = pts[((cx + ox + nx) % nx) + ((cy + oy + ny) % ny) * nx];
          let dx = Math.abs(p[0] - x);
          if (dx > LW / 2) dx = LW - dx;
          const d = Math.hypot(dx, p[1] - y);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            who = p[2];
          } else if (d < d2) d2 = d;
        }
      }
      const pebble = step(0, 3, d2 - d1);
      // worn pale on the two rolled edges, dark along the stitching
      const edge = Math.max(Math.exp(-(((v - along[5]) / 0.028) ** 2)), Math.exp(-(((v - along[22]) / 0.028) ** 2)));
      const wear = clamp(edge * (0.45 + blotch[i] * 0.9) + Math.max(0, scuff[i] - 0.72) * 1.4 * blotch[i]);
      let seam = 0;
      let hole = 0;
      for (const s of SEAMS) {
        const off = (v - along[s]) * LH;
        seam = Math.max(seam, Math.exp(-((off / 5) ** 2)));
        const u = ((x / LW) * STITCHES) % 1;
        hole = Math.max(hole, Math.exp(-((off / 3.5) ** 2) - ((Math.min(u, 1 - u) * (LW / STITCHES)) / 3.5) ** 2));
      }
      high[i] = pebble * 0.18 + mottle[i] * 0.5 - seam * 1.3 - hole * 1.6;
      const k = (0.88 + pebble * 0.06 + (blotch[i] - 0.5) * 0.45 + (mottle[i] - 0.5) * 0.28 + (who - 0.5) * 0.06) * (1 - seam * 0.3) * (1 - hole * 0.6);
      col[i * 3] = (92 + wear * 72) * k;
      col[i * 3 + 1] = (55 + wear * 57) * k;
      col[i * 3 + 2] = (33 + wear * 40) * k;
    }
  }
  return {
    map: texture(LW, LH, (i) => [col[i * 3], col[i * 3 + 1], col[i * 3 + 2]]),
    normal: relief(LW, LH, high, 1.6),
  };
}

const STITCHES = 40;
let made = null;
/** Painted once, and worn by both arms. */
function materials() {
  if (made) return made;
  const l = linen();
  const h = leather();
  made = {
    cloth: new THREE.MeshPhysicalMaterial({
      map: l.map, normalMap: l.normal, normalScale: new THREE.Vector2(0.8, 0.8), vertexColors: true,
      roughness: 0.96, sheen: 0.5, sheenColor: new THREE.Color('#9aa278'), sheenRoughness: 0.7,
      envMapIntensity: 0.35, specularIntensity: 0.25, side: THREE.DoubleSide,
    }),
    leather: new THREE.MeshStandardMaterial({ map: h.map, normalMap: h.normal, roughness: 0.55, envMapIntensity: 0.45, vertexColors: true, side: THREE.DoubleSide }),
    strap: new THREE.MeshStandardMaterial({ map: h.map, normalMap: h.normal, color: '#6e6a68', roughness: 0.48, envMapIntensity: 0.5, vertexColors: true, side: THREE.DoubleSide }),
    thread: new THREE.MeshStandardMaterial({ color: '#b59a6c', roughness: 0.75, envMapIntensity: 0.5 }),
    brass: new THREE.MeshStandardMaterial({ color: '#a8874a', metalness: 0.95, roughness: 0.34 }),
  };
  return made;
}

// ------------------------------------------------------------- the shapes --
const shade = (geo, mat) => {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
};
/** A skin stretched round the arm: at(a, j) gives [x, y, z, u, v, light] for each of n+1 places round and each row. */
function wrap(n, rows, start, at) {
  const p = [];
  const uv = [];
  const col = [];
  const idx = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i <= n; i++) {
      const [x, y, z, u, v, light = 1] = at(start + (i / n) * TAU, j, i / n);
      p.push(x, y, z);
      uv.push(u, v);
      col.push(light, light, light);
    }
    if (j) for (let i = 0; i < n; i++) {
      const a = (j - 1) * (n + 1) + i;
      idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1);
    }
  }
  const b = new THREE.BufferGeometry();
  b.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  b.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  b.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  b.setIndex(idx);
  b.computeVertexNormals();
  // no crease where it meets itself
  const nm = b.attributes.normal;
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  for (let j = 0; j < rows; j++) {
    const a = j * (n + 1);
    v.fromBufferAttribute(nm, a).add(w.fromBufferAttribute(nm, a + n)).normalize();
    nm.setXYZ(a, v.x, v.y, v.z);
    nm.setXYZ(a + n, v.x, v.y, v.z);
  }
  return b;
}
/** The wrist's side of the cuff at z: how wide and how deep. */
const INSIDE = [[-0.9, 3.15, 2.2], [-0.6, 3.15, 2.2], [0.6, 3.55, 2.65], [3.6, 3.9, 3.1], [4.6, 4.0, 3.2], [5.1, 4.0, 3.2]];
function inside(z) {
  let i = 1;
  while (i < INSIDE.length - 1 && INSIDE[i][0] < z) i++;
  const [z0, x0, y0] = INSIDE[i - 1];
  const [z1, x1, y1] = INSIDE[i];
  const k = clamp((z - z0) / (z1 - z0));
  return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
}
const onCuff = (a, z, out) => {
  const [rx, ry] = inside(z);
  return new THREE.Vector3(Math.cos(a) * (rx + out), Math.sin(a) * (ry + out), z);
};

function cuff(g, M, top, side, show) {
  const start = top + Math.PI;
  g.add(shade(wrap(48, PROFILE.length, start, (a, j, u) => {
    const [z, out] = PROFILE[j];
    // cut by hand: the edges wander a little
    const zz = z + (Math.sin(a * 2 + side) * 0.07 + Math.sin(a * 5 + side * 2) * 0.025) * (z < 1 || z > 4 ? 1 : 0);
    const p = onCuff(a, zz, out);
    // dim inside, where the light doesn't get
    return [p.x, p.y, p.z, u, along[j], j < 2 || j > 25 ? 0.3 : j === 2 ? 0.6 : 1];
  }), M.leather));
  const wob = (a, z) => z + Math.sin(a * 2 + side) * 0.07 + Math.sin(a * 5 + side * 2) * 0.025;

  // stitches, lying in their dents and following the edge
  const thread = new THREE.CapsuleGeometry(0.043, 0.24, 1, 4);
  const sew = new THREE.InstancedMesh(thread, M.thread, STITCHES * SEAMS.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  SEAMS.forEach((s, row) => {
    const [z, out] = PROFILE[s];
    for (let i = 0; i < STITCHES; i++) {
      const u = (i + 0.5) / STITCHES;
      const a = start + u * TAU;
      const at = (d) => onCuff(a + d, wob(a + d, z), out + 0.035);
      const dir = at(0.04).sub(at(-0.04)).normalize();
      q.setFromUnitVectors(up, dir);
      sew.setMatrixAt(i + row * STITCHES, m.compose(at(0), q, one));
    }
  });
  sew.castShadow = sew.receiveShadow = true;
  g.add(sew);

  // a small strap round it, buckled on top
  const band = [[1.78, 0.36], [1.81, 0.53], [1.92, 0.6], [2.62, 0.6], [2.73, 0.53], [2.76, 0.36]];
  g.add(shade(wrap(48, band.length, start, (a, j, u) => {
    const p = onCuff(a, band[j][0], band[j][1]);
    return [p.x, p.y, p.z, u * 1.3, 0.34 + j * 0.035, j === 0 || j === 5 ? 0.6 : 1];
  }), M.strap));
  const a = show;
  const at = onCuff(a, 2.27, 0.66);
  const out = onCuff(a, 2.27, 1.66).sub(at).normalize();
  const round = onCuff(a + 0.05, 2.27, 0.66).sub(onCuff(a - 0.05, 2.27, 0.66)).normalize();
  const buckle = new THREE.Group();
  buckle.position.copy(at);
  buckle.quaternion.setFromRotationMatrix(m.makeBasis(round, new THREE.Vector3().crossVectors(out, round), out));
  const frame = shade(new THREE.TorusGeometry(0.72, 0.14, 6, 4), M.brass);
  frame.geometry.rotateZ(Math.PI / 4);
  const pin = shade(new THREE.CapsuleGeometry(0.075, 0.82, 2, 6), M.brass);
  pin.rotation.z = Math.PI / 2;
  pin.position.set(0.06, 0, 0.08);
  buckle.add(frame, pin);
  g.add(buckle);
}

/** The linen: a doubled hem over the cuff, then cloth bunched up the arm. */
function shirt(g, M, top, side) {
  const R = dice(side > 0 ? 4177 : 911);
  // rings of bunched cloth, each wandering its own way and only going part way round
  const rings = [5.9, 7.0, 8.5, 10.4, 12.9, 16.2, 20.5, 25.5].map((z, i) => ({
    z: z + (R() - 0.5) * 0.8, tilt: (R() - 0.5) * 3.4, bend: (R() - 0.5) * 1.7, p: R() * TAU, q: R() * TAU,
    from: top + (R() - 0.5) * 3.2, deep: (i < 3 ? 0.74 : 0.56) * (0.8 + R() * 0.5), wide: 0.36 + i * 0.07,
  }));
  const pulls = Array.from({ length: 4 }, () => ({ p: R() * TAU, n: 2 + Math.floor(R() * 2), lean: (R() < 0.5 ? -1 : 1) * (0.45 + R() * 0.45), deep: 0.12 + R() * 0.1 }));
  const fold = (a, z) => {
    let d = 0;
    for (const r of rings) {
      const zc = r.z + Math.sin(a + r.p) * r.tilt + Math.sin(a * 3 + r.q) * r.bend * 0.6;
      const t = (z - zc) / r.wide;
      if (Math.abs(t) > 4) continue;
      const part = 0.06 + 0.94 * step(-0.35, 0.9, Math.cos(a - r.from));
      // a sharp ridge with a hollow just past it
      d += r.deep * part * (Math.exp(-t * t) - 0.55 * Math.exp(-((t - 1.5) ** 2)));
    }
    for (const p of pulls) {
      const s = Math.sin(a * p.n + z * p.lean + p.p);
      d += p.deep * Math.sign(s) * Math.abs(s) ** 1.6 * step(5.4, 8, z);
    }
    return d;
  };
  // [z, out from the sleeve's own size]: inside, round the lip, along the doubled hem, then on up the arm
  const hem = [[5.6, -0.34], [4.3, -0.34], [4.0, -0.25], [3.9, -0.08], [3.98, 0.08], [4.2, 0.14], [4.5, 0.13], [4.62, 0.09], [4.74, 0.14], [5.05, 0.13], [5.14, -0.06], [5.3, -0.1]];
  const zs = [];
  for (let z = 5.55; z < 33; z += z < 14 ? 0.48 : z < 21 ? 1 : 2.6) zs.push(z);
  const rows = [...hem, ...zs.map((z) => [z, 0])];
  const geo = wrap(52, rows.length, top + Math.PI, (a, j, u) => {
    const [z, lip] = rows[j];
    const free = step(5.0, 6.3, z);
    const puff = 0.42 * Math.exp(-(((z - 6.6) / 1.7) ** 2));
    const d = j < hem.length ? lip : fold(a, z) * free + puff + 0.05 * (1 - free) - 0.08 * (1 - free);
    const rx = 4.55 + Math.max(0, z - 4) * 0.06 + d;
    const ry = 3.75 + Math.max(0, z - 4) * 0.06 + d;
    const zz = z + (Math.sin(a * 2 + side * 3) * 0.14 + Math.sin(a * 3 + side) * 0.06) * (1 - step(5, 7, z));
    // darker down in the folds, and here and there a bit faded
    const light = clamp(1 + (j < hem.length ? (j < 3 ? -0.5 : j === 7 || j > 9 ? -0.25 : 0.04) : fold(a, z) * free * 0.65)
      + Math.sin(a * 2 + z * 0.37 + side) * Math.sin(a - z * 0.21) * 0.08, 0.45, 1.22);
    return [Math.cos(a) * rx, Math.sin(a) * ry, zz, u * 5, (j < 3 ? z - 1 : z) / 6, light];
  });
  g.add(shade(geo, M.cloth));
  // a row of small stitches holding the hem
  const n = 48;
  const sew = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.026, 0.24, 1, 3), M.thread, n);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const at = (a) => new THREE.Vector3(Math.cos(a) * 4.71, Math.sin(a) * 3.91, 4.88 + Math.sin(a * 2 + side * 3) * 0.14 + Math.sin(a * 3 + side) * 0.06);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    q.setFromUnitVectors(up, at(a + 0.03).sub(at(a - 0.03)).normalize());
    sew.setMatrixAt(i, m.compose(at(a), q, one));
  }
  sew.castShadow = sew.receiveShadow = true;
  g.add(sew);
}

/** A linen sleeve with a leather cuff, from the wrist off towards you. */
export function sleeve(P) {
  const g = new THREE.Group();
  g.position.fromArray(P.wrist.p);
  g.quaternion.fromArray(P.wrist.q);
  const M = materials();
  // which way round the arm is up, and which arm this is
  const side = P.wrist.p[0] < 0 ? -1 : 1;
  const back = g.quaternion.clone().invert();
  const round = (x, y, z) => {
    const v = new THREE.Vector3(x, y, z).applyQuaternion(back);
    return Math.atan2(v.y, v.x);
  };
  const top = round(0, 1, 0);
  // the buckle goes up and outwards, where the hand doesn't hide it
  cuff(g, M, top, side, round(side * 0.8, 0.6, 0));
  shirt(g, M, top, side);
  return g;
}
