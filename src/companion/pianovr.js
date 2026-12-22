/**
 * 4.43, redone in 4.58: the piano in the headset. Notes fall down a board that leans away from you and land on the
 * keys: on your own piano once it's found (pianoroom.js), with only light laid over it, or on a drawn one before
 * that. Keys glow as their note comes near and light when you press them: white-hot when it's right, red when not.
 */
import { keyLayout, nearNotes, WHITE_L, BLACK_L } from './pianolay.js';
import { roomWindow } from './roomwindow.js';
import { createLyricPane } from './lyricpane.js';

const HAND = ['#a47bff', '#ffc83a']; // left, right (the PC's own two unless it says otherwise)
const SPEED = 0.28; // metres a second, falling
const MAXN = 420;
const DEG = Math.PI / 180;
/**
 * How the notes come to you: lean = degrees the board leans away from upright, long = metres of notes shown, tall = how
 * much taller the names are drawn (so they still read on a low slope), sign = how much bigger the sign is (it's further
 * off). 4.61 (the user: way flatter, not flat, as PianoVision has it): 'lean' is a low slope, 20° up from the keys, and
 * it's the usual one; what it was before is 'steep'.
 */
export const LEANS = {
  up: { lean: 8, long: 0.78, tall: 1, sign: 1 },
  steep: { lean: 32, long: 0.78, tall: 1, sign: 1 },
  lean: { lean: 70, long: 1.15, tall: 1.7, sign: 1.45 },
  flat: { lean: 81, long: 1.25, tall: 2.3, sign: 1.5 },
};
const F = 'Archivo, system-ui, sans-serif';
const SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const PLAIN = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B']; // C major and A minor
const FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

/** '#rrggbb' → [r, g, b] 0–1, as the screen shows it (the shaders below write straight to it). */
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** Rainbow, as on the PC: teal at the bottom of the piano, through green, gold and orange, to pink at the top. */
function rainbow(midi) {
  const hh = (((172 - ((Math.max(21, Math.min(108, midi)) - 21) / 87) * 210) % 360) + 360) % 360;
  const a = 0.95 * 0.4;
  return [0, 8, 4].map((n) => {
    const k = (n + hh / 30) % 12;
    return 0.6 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  });
}

/** Many flat, round-cornered shapes with an edge, a glow and a note name each, drawn in one go. */
function quads(THREE, max, { radius, top = 99, names = null }) {
  const geo = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(1, 1);
  geo.index = plane.index;
  geo.setAttribute('position', plane.attributes.position);
  const at = {};
  for (const [k, n] of [['iPos', 3], ['iSize', 2], ['iCol', 3], ['iFx', 4]]) {
    at[k] = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n);
    at[k].setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(k, at[k]);
  }
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: { rad: { value: radius }, top: { value: top }, names: { value: names }, tall: { value: 1 } },
    vertexShader: `attribute vec3 iPos; attribute vec2 iSize; attribute vec3 iCol; attribute vec4 iFx;
      varying vec2 vP; varying vec2 vH; varying vec3 vC; varying vec4 vF; varying float vY;
      void main() {
        vec2 s = iSize + 0.014;
        vP = position.xy * s; vH = iSize * 0.5; vC = iCol; vF = iFx; vY = iPos.y + vP.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(iPos + vec3(vP, 0.0), 1.0);
      }`,
    fragmentShader: `uniform float rad; uniform float top; uniform float tall; uniform sampler2D names;
      varying vec2 vP; varying vec2 vH; varying vec3 vC; varying vec4 vF; varying float vY;
      void main() {
        float r = min(rad, min(vH.x, vH.y));
        vec2 q = abs(vP) - vH + r;
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
        float aa = max(fwidth(d), 0.0001);
        float body = 1.0 - smoothstep(-aa, aa, d);
        float edge = body * smoothstep(-0.0016 - aa, -0.0008, d);
        float halo = (1.0 - body) * exp(-max(d, 0.0) / 0.0022) * vF.z;
        vec3 c = mix(vC * (0.82 + 0.18 * smoothstep(-vH.x, vH.x, -vP.x)), min(vC * 1.15 + 0.35, 1.0), max(edge * 0.8, vF.z * 0.35 * body));
        float a = max(max(body * vF.x, edge * vF.y), halo * 0.55);
        if (vF.w >= 0.0) {
          vec2 t = (vP - vec2(0.0, -vH.y + 0.0095 * tall)) / vec2(0.0165, 0.0165 * tall) + 0.5;
          if (t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0) {
            vec4 n = texture2D(names, vec2((vF.w + t.x) / 12.0, t.y));
            c = mix(c, vec3(0.05, 0.05, 0.08), n.a * 0.92);
            a = max(a, n.a * body);
          }
        }
        a *= 1.0 - smoothstep(top * 0.72, top, vY);
        if (a < 0.004) discard;
        gl_FragColor = vec4(c, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  let n = 0;
  return {
    mesh,
    begin: () => (n = 0),
    /** c: [r, g, b]; fill, edge, glow 0–1; name: the note's number (0–11) or -1. */
    add(x, y, z, w, h, c, fill = 1, edge = 0, glow = 0, name = -1) {
      if (n >= max) return;
      at.iPos.setXYZ(n, x, y, z);
      at.iSize.setXY(n, w, h);
      at.iCol.setXYZ(n, c[0], c[1], c[2]);
      at.iFx.setXYZW(n, fill, edge, glow, name);
      n++;
    },
    end() {
      geo.instanceCount = n;
      for (const k in at) at[k].needsUpdate = true;
    },
  };
}

function canvasTexture(THREE, w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { c, g: c.getContext('2d'), t };
}

export function createPianoView(THREE) {
  const root = new THREE.Group();
  const keysG = new THREE.Group();
  const board = new THREE.Group(); // hinged at the back of the keys
  board.position.set(0, 0.012, -WHITE_L / 2 - 0.004);
  root.add(keysG, board);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const keyMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.05, transparent: true });
  let whites = null;
  let blacks = null;
  let lay = null;
  let half = 0;
  let idx = new Map(); // midi → { mesh, i, base, k (its place), down }
  // the drawn piano's body, behind and under its keys
  const body = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: '#17171c', roughness: 0.35, metalness: 0.2, transparent: true }));
  keysG.add(body);

  // the names, dark on the notes
  const nameTex = canvasTexture(THREE, 12 * 96, 96);
  nameTex.t.colorSpace = THREE.NoColorSpace;
  let flats = null;
  function drawNames(flat) {
    if (flats === flat) return;
    flats = flat;
    const { g, c, t } = nameTex;
    g.clearRect(0, 0, c.width, c.height);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    (flat === 2 ? PLAIN : flat ? FLAT : SHARP).forEach((s, i) => {
      g.font = `800 ${s.length > 1 ? 62 : 80}px ${F}`;
      g.fillText(s, i * 96 + 48, 52, 92);
    });
    t.needsUpdate = true;
  }
  drawNames(false);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { const f = flats; flats = null; drawNames(f); }).catch(() => {});

  // the board: dark glass with a lane for each key, fading out at the top
  const lanes = canvasTexture(THREE, 2048, 4);
  const boardMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: { map: { value: lanes.t }, dim: { value: 1 } },
    vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform float dim; varying vec2 vU; void main() { vec4 c = texture2D(map, vU); gl_FragColor = vec4(c.rgb, c.a * dim * (1.0 - smoothstep(0.62, 1.0, vU.y))); }',
  });
  lanes.t.colorSpace = THREE.NoColorSpace;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), boardMat);
  glass.renderOrder = 1;
  board.add(glass);

  const lines = quads(THREE, 40, { radius: 0.0004 });
  const notes = quads(THREE, MAXN, { radius: 0.0045, names: nameTex.t });
  lines.mesh.renderOrder = 2;
  notes.mesh.renderOrder = 3;
  board.add(lines.mesh, notes.mesh);
  // light lying on the keys themselves: every key's outline on a real piano, and the ones to play
  const pads = quads(THREE, 300, { radius: 0.0025 });
  pads.mesh.renderOrder = 4;
  pads.mesh.rotation.x = -Math.PI / 2; // (up on it is away from you)
  root.add(pads.mesh);
  const sparks = quads(THREE, 160, { radius: 0.001 });
  sparks.mesh.renderOrder = 5;
  board.add(sparks.mesh);

  // the sign over the board: the chord, the words, the score; or what the headset is waiting for
  const sign = canvasTexture(THREE, 1280, 220);
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.11), new THREE.MeshBasicMaterial({ map: sign.t, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  signMesh.renderOrder = 6;
  root.add(signMesh);
  let signSig = '';
  // 4.61: the words over the sign, as big as they should be, filling with light as they're sung
  const lyric = canvasTexture(THREE, 1400, 330);
  const lyricMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.165), new THREE.MeshBasicMaterial({ map: lyric.t, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  lyricMesh.renderOrder = 6;
  lyricMesh.visible = false;
  root.add(lyricMesh);
  const lyricPane = createLyricPane(lyric);
  /** The words at t (lines from the PC), or none. */
  function words(lines, t) {
    lyricMesh.visible = !!(lines && lines.length) && lyricPane.update(lines, t);
    if (!lyricMesh.visible) return;
    lyricMesh.position.copy(signMesh.position);
    lyricMesh.position.y += 0.145 * signMesh.scale.x;
    lyricMesh.scale.copy(signMesh.scale);
    lyricMesh.rotation.x = signMesh.rotation.x;
  }

  // your real piano, seen through the venue
  const view = roomWindow(THREE, new THREE.CapsuleGeometry(0.36, 1, 12, 32).rotateZ(Math.PI / 2), { depthTest: false }); // (the venue’s floor mustn’t cover it)
  root.add(view);

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  const white = new THREE.Color('#f4f1ea');
  const ebony = new THREE.Color('#15151b');
  const red = [1, 0.24, 0.24];
  const hot = [1, 1, 1];
  let part = null;
  let colours = HAND.map(rgb);
  let rain = false;
  const held = new Map(); // your keys that are down: midi → { ok, at }
  const flies = []; // sparks

  const colourOf = (midi, h) => (rain ? rainbow(midi) : colours[h ? 1 : 0]);

  function build(lo, hi) {
    if (lay && lay.lo0 === lo && lay.hi0 === hi) return;
    for (const m of [whites, blacks]) if (m) (keysG.remove(m), m.dispose());
    lay = keyLayout(lo, hi);
    lay.lo0 = lo;
    lay.hi0 = hi;
    half = lay.width / 2;
    const ws = lay.keys.filter((k) => !k.black);
    const bs = lay.keys.filter((k) => k.black);
    whites = new THREE.InstancedMesh(box, keyMat, ws.length);
    blacks = new THREE.InstancedMesh(box, keyMat, Math.max(1, bs.length));
    blacks.count = bs.length;
    idx = new Map();
    for (const [mesh, list, base] of [[whites, ws, white], [blacks, bs, ebony]]) {
      mesh.frustumCulled = false;
      list.forEach((k, i) => {
        const e = { mesh, i, base, k, x: k.x - half, w: k.w, black: k.black, down: -1 };
        idx.set(k.midi, e);
        dip(e, 0);
        mesh.setColorAt(i, base);
      });
      keysG.add(mesh);
    }
    body.scale.set(lay.width + 0.03, 0.05, 0.05);
    body.position.set(0, -0.012, -WHITE_L / 2 - 0.028);
    // the lanes: darker under black keys, a line at every octave (C) and a faint one between E and F
    const { g, c, t } = lanes;
    const px = c.width / lay.width;
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = 'rgba(12,13,20,.62)';
    g.fillRect(0, 0, c.width, c.height);
    for (const k of lay.keys) {
      if (k.black) {
        g.fillStyle = 'rgba(0,0,0,.42)';
        g.fillRect((k.x - k.w / 2) * px, 0, k.w * px, c.height);
      } else if (k.midi % 12 === 0 || k.midi % 12 === 5) {
        g.fillStyle = k.midi % 12 === 0 ? 'rgba(190,200,230,.42)' : 'rgba(190,200,230,.14)';
        g.fillRect((k.x - k.w / 2) * px - 1.5, 0, 3, c.height);
      }
    }
    t.needsUpdate = true;
  }
  /** A drawn key at rest (0) or pressed (1). */
  function dip(e, d) {
    if (e.down === d) return;
    e.down = d;
    const drop = d * 0.007;
    if (e.black) m4.compose(v.set(e.x, 0.006 - drop, -(WHITE_L - BLACK_L) / 2), q.identity(), sc.set(e.w, 0.022, BLACK_L));
    else m4.compose(v.set(e.x, -0.01 - drop, 0), q.identity(), sc.set(e.w * 0.95, 0.02, WHITE_L));
    e.mesh.setMatrixAt(e.i, m4);
    e.mesh.instanceMatrix.needsUpdate = true;
  }

  /** A key of your piano went down or up; now: the song's time; free: nothing is being asked for (the song is stopped). */
  function press(on, midi, now, free) {
    if (!on) return void held.delete(midi);
    let ok = false;
    if (part) for (const n of nearNotes(part.notes, now - 0.25, 0.5)) if (n[2] === midi && Math.abs(n[0] - now) < 0.25) ok = n;
    held.set(midi, { ok: !!ok, hand: ok ? ok[3] : 1, free: !ok && free, at: performance.now() });
    const e = idx.get(midi);
    if (!ok || !e) return;
    for (let i = 0; i < 9 && flies.length < 150; i++) flies.push({ x: e.x + (Math.random() - 0.5) * e.w, y: 0.004, vx: (Math.random() - 0.5) * 0.16, vy: 0.12 + Math.random() * 0.28, age: 0, life: 0.3 + Math.random() * 0.35, c: colourOf(midi, ok[3]) });
  }

  /**
   * p: the part from the PC (keys.js part()); now: the song's time; o: { dt, real (your own piano is there to see),
   * found (it's known where), ghost (a drawn one, not on yours yet), quiet (nothing to show yet: leave your piano
   * clear), lean (degrees), names }.
   */
  function update(p, now, o) {
    if (!p || !Array.isArray(p.notes)) return;
    if (p !== part) {
      part = p;
      build(p.lo, p.hi);
      const c = p.colours || {};
      colours = [c.L || HAND[0], c.R || HAND[1]].map(rgb);
      rain = !!c.rainbow;
      drawNames(/^(C major|A minor)/.test(p.name || '') ? 2 : /♭|^F |^D minor|^G minor|^C minor|^F minor/.test(p.name || ''));
    }
    keysG.visible = !o.real; // (never a drawn piano where you can see your own)
    board.visible = !o.quiet;
    // the window onto your piano: a wide one until it's known where it stands
    // (flat enough that your head stays outside it when you lean in, or the whole place would go)
    view.scale.set(((lay.width + 0.3) / 1.72) * (o.found ? 1 : 1.25), o.found ? 0.8 : 1, o.found ? 1 : 1.7);
    keyMat.opacity = body.material.opacity = o.ghost ? 0.55 : 1;
    boardMat.uniforms.dim.value = o.clear ? 0.72 : 1;
    const { lean, long, tall, sign: big } = o.lean;
    const AHEAD = long / SPEED; // seconds of notes shown
    board.rotation.x = -lean * DEG;
    glass.scale.set(lay.width, long, 1);
    glass.position.set(0, long / 2, -0.004);
    for (const m of [lines.mesh, notes.mesh]) m.material.uniforms.top.value = long;
    notes.mesh.material.uniforms.tall.value = tall;
    // the sign stands at the far end of the notes
    const s = Math.sin(lean * DEG);
    const c = Math.cos(lean * DEG);
    const far = long * (lean > 50 ? 0.92 : 0.8);
    signMesh.position.set(0, board.position.y + far * c + (lean > 50 ? 0.09 : 0.03), board.position.z - far * s);
    signMesh.rotation.x = -0.12;
    signMesh.scale.setScalar(big);

    // what each key is doing: how near its next note is, sounding, or pressed by you
    const near = new Map(); // midi → { k (0–1 closeness, 2 sounding), h }
    notes.begin();
    const list = nearNotes(p.notes, now, AHEAD);
    for (let i = list.length - 1; i >= 0; i--) {
      const [t, d, midi, h] = list[i];
      const e = idx.get(midi);
      if (!e) continue;
      const end = t + Math.max(d, 0.08);
      const k = t <= now ? 2 : Math.max(0, 1 - (t - now) / 0.8);
      const was = near.get(midi);
      if (k > 0 && (!was || k > was.k)) near.set(midi, { k, h });
      // the bar: its foot on the key when it sounds, going into it as it plays
      const y0 = Math.max(0, (t - now) * SPEED);
      const y1 = (end - now) * SPEED - 0.002;
      if (y1 <= y0 + 0.001) continue;
      const cc = colourOf(midi, h);
      const dim = e.black ? 0.8 : 1;
      notes.add(e.x, (y0 + y1) / 2, 0.001 + (e.black ? 0.001 : 0), e.black ? e.w * 0.96 : e.w * 0.86, Math.max(0.006, y1 - y0), [cc[0] * dim, cc[1] * dim, cc[2] * dim], 0.95, 1, t <= now ? 1 : 0.12, o.names && t > now - 0.05 ? midi % 12 : -1);
    }
    notes.end();

    // the bars, and the line the notes land on
    lines.begin();
    for (const b of p.bars || []) {
      if (b > now + AHEAD) break;
      if (b >= now) lines.add(0, (b - now) * SPEED, 0, lay.width, 0.0014, [0.75, 0.8, 0.95], 0.34);
    }
    lines.add(0, 0, 0.0012, lay.width, 0.0026, [1, 1, 1], 0.8, 0, 0.5);
    lines.end();

    // the light on the keys
    pads.begin();
    for (const [midi, e] of idx) {
      const n = near.get(midi);
      const mine = held.get(midi);
      const deep = e.black ? BLACK_L : WHITE_L;
      const z = e.black ? (WHITE_L - BLACK_L) / 2 : 0; // (up on the pads is away from you)
      const up = e.black ? 0.0185 : 0.0015;
      // a white key's light keeps to its front, clear of the black keys
      const [pz, ph] = e.black ? [z, deep * 0.94] : [-WHITE_L / 2 + 0.0255, 0.047];
      let lit = null;
      if (mine) lit = mine.ok ? hot : mine.free ? [0.62, 0.86, 1] : red;
      else if (n) lit = colourOf(midi, n.h);
      if (o.real) {
        if (!o.found) continue;
        if (!lit) pads.add(e.x, z, up, e.w * 0.95, deep * 0.98, e.black ? [0.62, 0.75, 1] : [0.8, 0.88, 1], 0, e.black ? 0.2 : 0.13);
      } else {
        dip(e, mine || (n && n.k === 2) ? 1 : 0);
        col.copy(e.base);
        if (lit && (mine || n.k === 2)) col.lerp(new THREE.Color().setRGB(lit[0], lit[1], lit[2], THREE.SRGBColorSpace), 0.75);
        e.mesh.setColorAt(e.i, col);
      }
      if (!lit) continue;
      // coming: it fills up as the note falls; sounding: full; yours: hot
      const k = mine ? 1 : n.k === 2 ? 0.85 : n.k * n.k * 0.7;
      pads.add(e.x, pz, up + 0.0006, e.w * 0.86, ph, lit, k, Math.min(1, 0.25 + k), mine ? 1 : n.k === 2 ? 0.8 : k * 0.4);
    }
    pads.end();
    if (!o.real) for (const m of [whites, blacks]) if (m.instanceColor) m.instanceColor.needsUpdate = true;

    sparks.begin();
    for (let i = flies.length - 1; i >= 0; i--) {
      const f = flies[i];
      f.age += o.dt;
      if (f.age > f.life) {
        flies.splice(i, 1);
        continue;
      }
      f.x += f.vx * o.dt;
      f.y += f.vy * o.dt;
      f.vy -= 0.5 * o.dt;
      const a = 1 - f.age / f.life;
      sparks.add(f.x, Math.max(0.002, f.y), 0.004, 0.0025 * a + 0.001, 0.0025 * a + 0.001, f.c, a, 0, a);
    }
    sparks.end();
  }

  /**
   * The sign: o = { look: null or { title, sub, share (0–1) } while the piano is being found, chord, next, words
   * [said, now, coming], score ('92%'), streak, note (a small line) }.
   */
  function say(o) {
    const sig = JSON.stringify(o);
    if (sig === signSig) return;
    signSig = sig;
    const { g, c, t } = sign;
    g.clearRect(0, 0, c.width, c.height);
    const big = !!o.look;
    const any = big || o.chord || o.next || o.words || o.score || o.note;
    signMesh.visible = !!any;
    if (!any) return;
    g.fillStyle = big ? 'rgba(17,19,24,.92)' : 'rgba(12,13,20,.66)';
    g.beginPath();
    g.roundRect(2, 2, c.width - 4, c.height - 4, 44);
    g.fill();
    g.textBaseline = 'middle';
    if (big) {
      g.strokeStyle = 'rgba(255,181,71,.8)';
      g.lineWidth = 5;
      g.stroke();
      g.textAlign = 'center';
      g.fillStyle = '#ffffff';
      g.font = `800 58px ${F}`;
      g.fillText(o.look.title, c.width / 2, 66, c.width - 80);
      g.fillStyle = '#b9c4cc';
      g.font = `500 38px ${F}`;
      g.fillText(o.look.sub, c.width / 2, 128, c.width - 80);
      // the keys heard so far, lighting up one by one
      for (let i = 0; i < 7; i++) {
        g.fillStyle = i < Math.round(o.look.share * 7) ? '#ffb547' : 'rgba(255,255,255,.16)';
        g.beginPath();
        g.roundRect(c.width / 2 - 7 * 32 + i * 64 + 6, 166, 52, 20, 10);
        g.fill();
      }
      t.needsUpdate = true;
      return;
    }
    g.textAlign = 'left';
    if (o.chord) {
      g.fillStyle = '#ffffff';
      g.font = `800 92px ${F}`;
      g.fillText(o.chord, 40, 78, 300);
    }
    if (o.next) {
      g.fillStyle = '#8f9bb0';
      g.font = `700 44px ${F}`;
      g.fillText(`then ${o.next}`, 44, 168, 290);
    }
    g.textAlign = 'right';
    if (o.score) {
      g.fillStyle = '#ffb547';
      g.font = `800 76px ${F}`;
      g.fillText(o.score, c.width - 40, 78, 220);
      g.fillStyle = '#aae6ff';
      g.font = `700 38px ${F}`;
      g.fillText(o.streak > 3 ? `${o.streak} in a row` : '', c.width - 42, 166, 240);
    }
    // the words, the one being sung now in white
    if (o.words) {
      const [said, now, coming] = o.words;
      g.font = `700 50px ${F}`;
      g.textAlign = 'left';
      const w = [said, now, coming].map((x) => g.measureText(x).width);
      const room = c.width - 2 * 330;
      const k = Math.min(1, room / (w[0] + w[1] + w[2] || 1));
      g.save();
      g.translate(c.width / 2 - ((w[0] + w[1] + w[2]) * k) / 2, o.note ? 84 : 110);
      g.scale(k, k);
      let x = 0;
      [['#7f8aa0', said], ['#ffffff', now], ['#c3cbdc', coming]].forEach(([f, s], i) => {
        g.fillStyle = f;
        g.fillText(s, x, 0);
        x += w[i];
      });
      g.restore();
    }
    if (o.note) {
      g.textAlign = 'center';
      g.fillStyle = '#9be8b4';
      g.font = `600 34px ${F}`;
      g.fillText(o.note, c.width / 2, o.words ? 166 : 110, c.width - 2 * 330);
    }
    t.needsUpdate = true;
  }

  /** Where it sits: { x, y, z, yaw, scale }, in the room. */
  function place(pp) {
    root.position.set(pp.x, pp.y, pp.z);
    root.rotation.set(0, pp.yaw || 0, 0);
    root.scale.setScalar(pp.scale || 1);
  }

  return {
    root,
    view,
    words,
    update,
    place,
    press,
    say,
    /** Half the drawn keyboard's width (metres). */
    get half() {
      return half;
    },
    letGo: () => held.clear(),
  };
}
