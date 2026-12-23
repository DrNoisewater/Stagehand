/**
 * 4.43, redone in 4.58: the piano in the headset. Notes fall down a board that leans away from you and land on the
 * keys: on your own piano once it's found (pianoroom.js), with only light laid over it, or on a drawn one before
 * that. Keys glow as their note comes near.
 *
 * 4.62: what your keys did shows on the key itself, each in its own shape and movement as well as its colour, and is
 * over in under half a second, so the notes to come stay clear:
 *   right: a white frame springs open off the key and a light runs up its lane; while you hold it, the key stays lit
 *     and empties as the note runs out;
 *   wrong: a red cross that shakes, for as long as the key is down;
 *   missed: the note goes hollow and grey, and an empty grey frame sinks off the front of the key;
 *   let go early: the rest of the note goes hollow in its own colour.
 *
 * 4.65, made to be read at a glance: a dark, quiet board; what to play next is the brightest thing on it, with a strip
 * of light down to its key; its keys stay lit, a frame closing in on each until it's due. Later notes are calmer.
 */
import { keyLayout, nearNotes, WHITE_L, BLACK_L } from './pianolay.js';
import { chordsOf, LASTS } from './pianohits.js';
import { roomWindow } from './roomwindow.js';
import { createLyricPane } from './lyricpane.js';

const HAND = ['#a47bff', '#ffc83a']; // left, right (the PC's own two unless it says otherwise)
/** How fast the notes come at you (metres a second); the song's own speed is another thing. 4.63.1: it was 'fast' (the user: too quickly). */
export const FALLS = { slow: 0.13, normal: 0.18, fast: 0.28 };
const MAXN = 900; // (each note is a bar and its foot)
const GAP = 0.004; // metres between two notes on one key
const WHITE_NOTE = 0.0205; // a white key's note: the same width everywhere
const TOGETHER = 0.05; // seconds: notes starting this close are played as one (4.65)
const CALM = 0.45; // how bright a note far behind the next one is
const CLOSING = 0.7; // seconds the frame on a key takes to close in
const RUNS = [[10, 0.3], [25, 0.55], [50, 0.8], [100, 1]]; // notes in a row → how gold the line is
const DEG = Math.PI / 180;
/**
 * How the notes come to you: lean = degrees the board leans away from upright, long = metres of notes shown, tall = how
 * much taller the names are drawn (so they still read on a low slope), sign = how much bigger the sign is (it's further
 * off). 'lean' is the usual one. 4.63.1 (the user: lower, almost flat, as PianoVision has it): 8° up from the keys and
 * longer; the 20° it was is 'steep' now, and 'flat' lies all but level.
 */
export const LEANS = {
  up: { lean: 8, long: 0.78, tall: 1, sign: 1 },
  steep: { lean: 70, long: 1.15, tall: 1.7, sign: 1.45 },
  lean: { lean: 82, long: 1.35, tall: 2.3, sign: 1.7 },
  flat: { lean: 87, long: 1.45, tall: 2.6, sign: 1.8 },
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
  for (const [k, n] of [['iPos', 3], ['iSize', 2], ['iCol', 3], ['iFx', 4], ['iTurn', 1]]) {
    at[k] = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n);
    at[k].setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(k, at[k]);
  }
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: { rad: { value: radius }, top: { value: top }, names: { value: names }, tall: { value: 1 }, size: { value: 1 } },
    vertexShader: `attribute vec3 iPos; attribute vec2 iSize; attribute vec3 iCol; attribute vec4 iFx; attribute float iTurn;
      varying vec2 vP; varying vec2 vH; varying vec3 vC; varying vec4 vF; varying float vY;
      void main() {
        vec2 s = iSize + 0.014;
        vP = position.xy * s; vH = iSize * 0.5; vC = iCol; vF = iFx; vY = iPos.y + vP.y;
        float c = cos(iTurn), n = sin(iTurn);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(iPos + vec3(c * vP.x - n * vP.y, n * vP.x + c * vP.y, 0.0), 1.0);
      }`,
    // (4.65: fill below 0 is a strip of light, strongest at its foot; edge below 0 a black key's: dark, rimmed in its
    // colour, with a white name; glow past 1 lights it from inside)
    fragmentShader: `uniform float rad; uniform float top; uniform float tall; uniform float size; uniform sampler2D names;
      varying vec2 vP; varying vec2 vH; varying vec3 vC; varying vec4 vF; varying float vY;
      void main() {
        float r = min(rad, min(vH.x, vH.y));
        vec2 q = abs(vP) - vH + r;
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
        float aa = max(fwidth(d), 0.0001);
        float body = 1.0 - smoothstep(-aa, aa, d);
        float fade = 1.0 - smoothstep(top * 0.72, top, vY);
        if (vF.x < 0.0) {
          gl_FragColor = vec4(vC, -vF.x * body * fade * (1.0 - 0.85 * clamp(vP.y / (2.0 * vH.y) + 0.5, 0.0, 1.0)));
          return;
        }
        float dark = step(vF.y, -0.001);
        float edge = body * smoothstep(-0.0016 - 0.0007 * dark - aa, -0.0008, d);
        float core = clamp(vF.z - 1.0, 0.0, 1.0);
        float out1 = clamp(1.0 - d / 0.007, 0.0, 1.0);
        float halo = (1.0 - body) * out1 * out1 * vF.z;
        float mid = 1.0 - min(abs(vP.x) / vH.x, 1.0);
        vec3 c = vC * mix(0.82 + 0.18 * smoothstep(-vH.x, vH.x, -vP.x), 0.34 + 0.36 * core, dark);
        vec3 lift = min(vC * mix(1.15, 1.3, dark) + mix(0.35, 0.04 + 0.2 * core, dark) * max(vC.r, max(vC.g, vC.b)), 1.0); // (a black key's rim keeps its colour: white and hollow would look missed)
        c = mix(c, lift, max(edge * mix(0.8, 1.0, dark), min(vF.z, 1.0) * 0.3 * body * (1.0 - dark)));
        c = mix(c, vec3(1.0), core * (1.0 - dark) * mid * 0.5 * body);
        c = mix(vC, c, body);
        float a = max(max(body * vF.x, edge * abs(vF.y)), halo * 0.55);
        if (vF.w >= 0.0) {
          float tl = clamp(vH.y / (0.0095 * size), 0.6, tall); // (a short note's name is squeezed to fit it, never cut)
          vec2 t = (vP - vec2(0.0, -vH.y + 0.0095 * tl * size)) / (size * vec2(0.0165, 0.0165 * tl)) + 0.5;
          if (t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0) {
            vec4 n = texture2D(names, vec2((vF.w + t.x) / 12.0, t.y));
            c = mix(c, mix(vec3(0.03, 0.03, 0.06), vec3(1.0), dark * (0.55 + 0.45 * clamp((-vF.y - 0.86) / 0.14, 0.0, 1.0))), n.a * 0.96);
            a = max(a, n.a * body);
          }
        }
        a *= fade;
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
    /** c: [r, g, b]; fill, edge, glow 0–1; name: the note's number (0–11) or -1; turn: radians. */
    add(x, y, z, w, h, c, fill = 1, edge = 0, glow = 0, name = -1, turn = 0) {
      if (n >= max) return;
      at.iPos.setXYZ(n, x, y, z);
      at.iSize.setXY(n, w, h);
      at.iCol.setXYZ(n, c[0], c[1], c[2]);
      at.iFx.setXYZW(n, fill, edge, glow, name);
      at.iTurn.setX(n, turn);
      n++;
    },
    end() {
      geo.instanceCount = n;
      mesh.visible = n > 0;
      // (4.65: only what's in use goes to the graphics chip; it was all 900 of them, every picture)
      if (n)
        for (const k in at) {
          at[k].clearUpdateRanges();
          at[k].addUpdateRange(0, n * at[k].itemSize);
          at[k].needsUpdate = true;
        }
    },
  };
}

function canvasTexture(THREE, w, h, moves = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (moves) (t.generateMipmaps = false), (t.minFilter = THREE.LinearFilter); // (drawn again as you play: no smaller copies made each time)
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

  const lines = quads(THREE, 200, { radius: 0.0004 });
  const notes = quads(THREE, MAXN, { radius: 0.0045, names: nameTex.t });
  lines.mesh.renderOrder = 2;
  notes.mesh.renderOrder = 3;
  board.add(lines.mesh, notes.mesh);
  // light lying on the keys themselves: every key's outline on a real piano, and the ones to play
  const pads = quads(THREE, 300, { radius: 0.0025 });
  pads.mesh.renderOrder = 4;
  pads.mesh.rotation.x = -Math.PI / 2; // (up on it is away from you)
  root.add(pads.mesh);
  // names on the keys themselves: the next ones to play (4.65); the Cs and the two ends while the piano is being lined up
  const tags = quads(THREE, 40, { radius: 0.004, names: nameTex.t });
  tags.mesh.renderOrder = 5;
  tags.mesh.rotation.x = -Math.PI / 2;
  root.add(tags.mesh);
  // what flies off a key you hit: light up its lane, a ripple along the line, sparks (4.65)
  const beams = quads(THREE, 120, { radius: 0.003 });
  beams.mesh.renderOrder = 5;
  board.add(beams.mesh);

  // the sign over the board: the chord, the words, the score; or what the headset is waiting for
  const sign = canvasTexture(THREE, 1280, 220, true);
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.11), new THREE.MeshBasicMaterial({ map: sign.t, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  signMesh.renderOrder = 6;
  root.add(signMesh);
  let signSig = '';
  // 4.61: the words over the sign, as big as they should be, filling with light as they're sung
  const lyric = canvasTexture(THREE, 1400, 330, true);
  const lyricMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.165), new THREE.MeshBasicMaterial({ map: lyric.t, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  lyricMesh.renderOrder = 6;
  lyricMesh.visible = false;
  root.add(lyricMesh);
  const lyricPane = createLyricPane(lyric);
  lyricPane.dress(lyricMesh.material);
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
  const tint = new THREE.Color();
  const white = new THREE.Color('#f4f1ea');
  const ebony = new THREE.Color('#15151b');
  const red = [1, 0.24, 0.24];
  const grey = [0.62, 0.66, 0.74];
  const hot = [1, 1, 1];
  const calm = [0.62, 0.86, 1]; // your key, when nothing is asked for
  const amber = [1, 0.71, 0.28];
  let part = null;
  let colours = HAND.map(rgb);
  let rain = false;

  const colourOf = (midi, h) => (rain ? rainbow(midi) : colours[h ? 1 : 0]);

  // 4.65: what to play next, and the one after. The "focus" glides to each new group, so nothing flickers
  const next = new Map(); // midi → its note
  const then = new Map();
  let focus = 0;
  let focus2 = 0;
  let warm = 0; // the line, gold as your run grows
  const glide = (from, to, dt) => (to < from - 0.3 || to > from + 3 ? to : from + (to - from) * Math.min(1, (dt || 0.016) * 25));
  /** How much of being next a note d seconds after the focus has. */
  const lit = (d) => Math.max(0, Math.min(1, 1 - (d - TOGETHER) / 0.12));
  const scratch = [0, 0, 0];
  /** c at k of its brightness (one list reused: the shapes copy it). */
  const shade = (c, k) => ((scratch[0] = c[0] * k), (scratch[1] = c[1] * k), (scratch[2] = c[2] * k), scratch);
  /** From a towards b by k. */
  const blend = (a, b, k) => {
    for (let i = 0; i < 3; i++) scratch[i] = a[i] + (b[i] - a[i]) * k;
    return scratch;
  };
  const gold = [1, 0.86, 0.45];
  const cool = [0.86, 0.93, 1];
  const goldLine = [1, 0.74, 0.22];
  function ahead(list, now, hits) {
    next.clear();
    then.clear();
    let t0 = null;
    let t1 = null;
    for (const n of list) {
      if (n[0] < now - 0.16 || hits.did.has(n) || !idx.has(n[2])) continue;
      if (t0 == null) t0 = n[0];
      if (n[0] - t0 <= TOGETHER) next.set(n[2], n);
      else {
        if (t1 == null) t1 = n[0];
        if (n[0] - t1 > TOGETHER) break;
        then.set(n[2], n);
      }
    }
    return [t0, t1];
  }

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
    // 4.65: near-black glass, quiet: black keys' lanes a shade darker, a soft line at each C (a fainter one at F)
    const { g, c, t } = lanes;
    const px = c.width / lay.width;
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = 'rgba(10,12,19,.94)';
    g.fillRect(0, 0, c.width, c.height);
    for (const k of lay.keys) {
      const x = (k.x - k.w / 2) * px;
      if (k.black) {
        g.clearRect(x, 0, k.w * px, c.height);
        g.fillStyle = 'rgba(4,5,9,.95)';
        g.fillRect(x, 0, k.w * px, c.height);
      }
    }
    for (const k of lay.keys) {
      const m = k.midi % 12;
      if (k.black || (m !== 0 && m !== 5)) continue;
      g.fillStyle = m === 0 ? 'rgba(160,178,230,.3)' : 'rgba(150,165,210,.12)';
      g.fillRect((k.x - k.w / 2) * px - 1.5, 0, 3, c.height);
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

  /**
   * p: the part from the PC (keys.js part()); now: the song's time; o: { dt, real (your own piano is there to see),
   * found (it's known where), ghost (a drawn one, not on yours yet), quiet (nothing to show yet: leave your piano
   * clear), lean (one of LEANS), fall (one of FALLS), names, waiting (the song waits for you), streak, wall (ms), hits (pianohits.js: what your keys did), outline ([lowest, highest] while
   * it's being lined up: every key's edge, with its ends and its Cs named) }.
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
    boardMat.uniforms.dim.value = o.clear ? 0.9 : 1;
    const { lean, long, tall, sign: big } = o.lean;
    const SPEED = o.fall || FALLS.normal;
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
    signMesh.position.set(0, board.position.y + far * c + (lean > 50 ? 0.01 + 0.055 * big : 0.03), board.position.z - far * s);
    signMesh.rotation.x = -0.12;
    signMesh.scale.setScalar(big);

    const { hits, wall } = o;
    // what each key is doing: sounding now
    const near = new Map(); // midi → { h, end }
    const list = nearNotes(p.notes, now, AHEAD);
    const [t0, t1] = ahead(list, now, hits);
    if (t0 != null) focus = glide(focus, t0, o.dt);
    if (t1 != null) focus2 = glide(focus2, t1, o.dt);
    // the next note on the same key: a gap is kept before it, so two in a row are always two
    const after = new Map();
    notes.begin();
    lines.begin();
    for (let i = list.length - 1; i >= 0; i--) {
      const n = list[i];
      const [t, d, midi, h] = n;
      const e = idx.get(midi);
      if (!e) continue;
      const did = hits.of(n);
      let end = t + Math.max(d, 0.08);
      const later = after.get(midi);
      after.set(midi, t);
      if (later != null) end = Math.min(end, Math.max(t + 0.04, later - GAP / SPEED));
      const gone = did === 'miss' || did === 'let';
      if (t <= now && !gone) near.set(midi, { h, end });
      // the bar: its foot on the line when it sounds, going into it as it plays
      const y0 = Math.max(0, (t - now) * SPEED);
      const y1 = (end - now) * SPEED;
      if (y1 <= y0 + 0.001) continue;
      const cc = colourOf(midi, h);
      const w = e.black ? e.w * 0.98 : WHITE_NOTE;
      const z = 0.001 + (e.black ? 0.001 : 0);
      const tall0 = Math.max(0.016, y1 - y0);
      if (gone) {
        // missed: hollow and grey; let go: the rest of it hollow, in its own colour
        notes.add(e.x, y0 + tall0 / 2, z, w, tall0, did === 'miss' ? grey : cc, 0.1, 0.6, 0);
        continue;
      }
      const mine = t <= now && did === 'hit';
      // 4.65: how bright: full up to the next to play, then calmer the further behind it
      const u = Math.max(0, Math.min(1, (t - focus - 0.03) / 1.57));
      const bright = 1 - (1 - CALM) * u * u * (3 - 2 * u);
      const open = !did && t >= now - 0.16;
      const first = open ? lit(t - focus) : 0; // being next
      const second = open ? lit(Math.abs(t - focus2)) * (1 - first) : 0;
      const guide = first + 0.33 * second;
      // the strip of light from its foot down to its key
      if (guide > 0.01 && y0 > 0.004) lines.add(e.x, y0 / 2, -0.001, e.black ? e.w : e.w * 0.94, y0, cc, -0.85 * guide, 0, 0);
      const glow = mine ? 1.5 + 0.2 * Math.sin(wall / 60) : did === 'hit' ? 0.6 : first > 0 ? 0.08 + 1.92 * first : t <= now ? 0.7 : 0.06 * bright;
      const name = o.names && t > now - 0.05 ? midi % 12 : -1;
      notes.add(e.x, y0 + tall0 / 2, z, w, tall0, shade(cc, mine ? 1 : bright), 0.96, (e.black ? -1 : 1) * (0.75 + 0.25 * bright), glow, name);
      // its foot: where it starts is where you press; white-hot when it's next
      if (first > 0.01) notes.add(e.x, y0 + 0.0028, z + 0.0006, w * 0.94, 0.0056, blend(cc, hot, 0.5 + 0.5 * first), first, 0, first);
      else if (t > now) notes.add(e.x, y0 + 0.0014, z + 0.0004, w * 0.9, 0.0028, blend(shade(cc, bright), hot, 0.3 * bright), 0.9, 0, 0);
    }
    notes.end();

    // the bars, the ties between the keys of a chord, and the line the notes land on
    for (const b of p.bars || []) {
      if (b > now + AHEAD) break;
      if (b >= now) lines.add(0, (b - now) * SPEED, -0.0005, lay.width, 0.0018, cool, 0.24);
    }
    for (const ch of chordsOf(list)) {
      if (ch.t < now) continue;
      const a = idx.get(ch.lo);
      const z = idx.get(ch.hi);
      if (a && z) lines.add((a.x + z.x) / 2, (ch.t - now) * SPEED + 0.0016, 0.0004, z.x - a.x, 0.0022, rain ? hot : colours[ch.hand], 0.2 + 0.7 * lit(ch.t - focus));
    }
    // 4.65: the line warms from white to gold as your run grows
    let run = 0;
    for (const [at, k] of RUNS) if ((o.streak || 0) >= at) run = k;
    warm += (run - warm) * Math.min(1, (o.dt || 0.016) * 3);
    lines.add(0, -0.0028, 0.0008, lay.width + 0.006, 0.0075, [0.01, 0.01, 0.02], 0.9);
    lines.add(0, 0, 0.0014, lay.width + 0.006, 0.0018 + 0.0008 * warm, blend(cool, goldLine, warm), 1, 0, 0.6 + 0.6 * warm);
    lines.end();

    // the light on the keys
    const fx = new Map(hits.fx.map((f) => [f.midi, f]));
    const mine = hits.held;
    const breath = o.waiting ? 0.5 + 0.5 * Math.sin(wall / 320) : 1; // (waiting for you: the next keys breathe)
    // the keys a wrong one was meant to be, kept with its mark
    let wanted = null;
    for (const f of hits.fx) if (f.kind === 'wrong') wanted = f.want || (f.want = [...next.keys()]);
    pads.begin();
    tags.begin();
    for (const [midi, e] of idx) {
      const n = near.get(midi);
      const me = mine.get(midi);
      const due = o.outline ? null : next.get(midi);
      const soon = o.outline || due ? null : then.get(midi);
      const deep = e.black ? BLACK_L : WHITE_L;
      const z = e.black ? (WHITE_L - BLACK_L) / 2 : 0; // (up on the pads is away from you)
      const up = e.black ? 0.0185 : 0.0015;
      // a white key's light keeps to its front, clear of the black keys
      const [pz, ph] = e.black ? [z, deep * 0.94] : [-WHITE_L / 2 + 0.0255, 0.047];
      const w = e.w * 0.86;
      if (o.real) {
        if (!o.found) continue;
        const ends = o.outline && (midi === o.outline[0] || midi === o.outline[1]);
        if (o.outline) {
          // lining it up: every key's edge, plainly; the two ends in gold
          if (midi >= o.outline[0] && midi <= o.outline[1]) pads.add(e.x, z, up, e.w * 0.98, deep, ends ? amber : e.black ? [0.55, 0.75, 1] : [0.75, 0.92, 1], ends ? 0.22 : 0.03, e.black ? 0.75 : 0.85);
        } else if (!n && !me && !due && !soon) pads.add(e.x, z, up, e.w * 0.95, deep * 0.98, e.black ? [0.62, 0.75, 1] : [0.8, 0.88, 1], 0, e.black ? 0.2 : 0.13);
      } else {
        dip(e, me || n ? 1 : 0);
        col.copy(e.base);
        const c = me ? (me.kind === 'wrong' ? red : me.kind === 'hit' ? hot : calm) : n && !due ? colourOf(midi, n.h) : null;
        if (c) col.lerp(tint.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace), 0.75);
        e.mesh.setColorAt(e.i, col);
      }
      const f = fx.get(midi);
      const age = f ? Math.min(1, (wall - f.born) / 1000 / LASTS[f.kind]) : 1;
      if (me && me.kind === 'hit') {
        // held right: lit in its colour with a white edge, emptying from the back as the note runs out
        const end = me.note[0] + Math.max(me.note[1], 0.08);
        const left = Math.max(0, Math.min(1, (end - now) / Math.max(0.08, me.note[1])));
        const cc = colourOf(midi, me.note[3]);
        pads.add(e.x, pz, up + 0.0004, w, ph, cc, left > 0 ? 0.16 : 0.05, left > 0 ? 1 : 0.35, 0.2);
        if (left > 0.02) pads.add(e.x, pz - (ph * (1 - left)) / 2, up + 0.0008, w * 0.92, Math.max(0.003, ph * left), hot, 0.95, 0, 0.9);
      } else if (me && me.kind === 'wrong') {
        // a cross on the key, shaking off at first
        const sway = Math.sin(age * 22) * 0.0026 * (1 - age);
        const long = Math.hypot(w, w) * 0.9;
        pads.add(e.x + sway, pz, up + 0.0004, w, ph, red, 0.3, 1, 0.3);
        for (const a of [Math.PI / 4, -Math.PI / 4]) pads.add(e.x + sway, pz, up + 0.001, w * 0.2, long, hot, 0.95, 0, 0, -1, a);
      } else if (me) pads.add(e.x, pz, up + 0.0006, w, ph, calm, 0.8, 1, 0.5);
      else if (due) {
        // 4.65: the next key: lit all the while, a frame closing in on it until it's due
        const cc = colourOf(midi, due[3]);
        pads.add(e.x, pz, up + 0.0004, w, ph, cc, 0.72 + 0.23 * breath, 1, 0.5 + 0.7 * breath);
        const away = Math.max(0, Math.min(1, (due[0] - now) / CLOSING));
        if (due[0] - now < CLOSING) pads.add(e.x, pz, up + 0.0012, w * (1 + 1.1 * away), ph * (1 + 0.7 * away), blend(cc, hot, 0.65), 0, 1 - 0.45 * away, 0.5 * (1 - away));
        if (o.names) tags.add(e.x, e.black ? z - 0.012 : -WHITE_L / 2 + 0.021, up + 0.0022, e.black ? 0.019 : 0.022, 0.031, e.black ? cc : blend(cc, hot, 0.35), 0.98, e.black ? -1 : 1, 0.2, midi % 12);
      } else if (soon && !n) pads.add(e.x, pz, up + 0.0004, w * 0.9, ph * 0.92, colourOf(midi, soon[3]), 0, 0.5, 0);
      else if (n) pads.add(e.x, pz, up + 0.0004, w, ph, colourOf(midi, n.h), 0.6, 0.85, 0.6); // (sounding)
      // the key(s) you meant, pulsing by the wrong one
      if (wanted && wanted.includes(midi) && !me) {
        const k = 0.5 + 0.5 * Math.cos((wall % 180) / 28.6);
        pads.add(e.x, pz, up + 0.0016, w * (1.1 + 0.25 * k), ph * (1.05 + 0.15 * k), blend(colourOf(midi, (next.get(midi) || [0, 0, 0, 0])[3]), hot, 0.4), 0.3 * k, 1, 0.8 + k);
      }
      if (!f || age >= 1) continue;
      const fade = 1 - age;
      if (f.kind === 'hit') {
        // a frame springing open off the key: white-gold on time, smaller and in the hand's colour early or late
        const grow = 1 + (f.way ? 0.45 : 1) * (1 - fade * fade * fade);
        const cc = f.way ? colourOf(midi, f.note[3]) : gold;
        pads.add(e.x, pz, up + 0.0018, w * grow + 0.002, ph * (0.7 + 0.45 * grow), cc, f.way ? 0 : 0.35 * fade, fade * 0.95, fade * (f.way ? 0.5 : 1.3));
      } else if (f.kind === 'miss') {
        // an empty frame sinking off the front of the key
        pads.add(e.x, pz - 0.022 * age, up + 0.001 - 0.004 * age, w * (1 - 0.25 * age), ph * (0.8 - 0.3 * age), grey, 0, fade * 0.8, 0);
      }
    }
    pads.end();
    if (!o.real) for (const m of [whites, blacks]) if (m.instanceColor) m.instanceColor.needsUpdate = true;

    // a hit's marks: all of them low by the line and gone in a quarter second, so the next notes stay clear
    beams.begin();
    for (const f of hits.fx) {
      const e = idx.get(f.midi);
      if (!e) continue;
      const age = Math.min(1, (wall - f.born) / 1000 / LASTS[f.kind]);
      const fade = 1 - age;
      const go = 1 - fade * fade;
      if (f.kind === 'wrong') {
        // a thin line from the wrong key to the nearest wanted one, red turning to its colour
        let to = null;
        for (const m of f.want || []) if (Math.abs(m - f.midi) <= 12 && (to == null || Math.abs(m - f.midi) < Math.abs(to - f.midi))) to = m;
        const goal = to != null && idx.get(to);
        if (!goal) continue;
        const theirs = colourOf(to, (next.get(to) || [0, 0, 0, 1])[3]);
        const step = (goal.x - e.x) / 5;
        for (let i = 0; i < 5; i++) beams.add(e.x + step * (i + 0.5), 0.0045, 0.008, Math.abs(step) * 1.1, 0.0026, blend(red, theirs, i / 4), fade, 0, fade);
        continue;
      }
      if (f.kind !== 'hit') continue;
      const cc = colourOf(f.midi, f.note[3]);
      if (f.way) {
        // early: a short bar just above the line; late: just below it
        beams.add(e.x, f.way < 0 ? 0.015 : -0.012, 0.009, 0.03, 0.0055, blend(cc, hot, 0.35), Math.min(1, fade * 1.6), 0, fade);
        beams.add(e.x, 0.018 + 0.012 * go, 0.004, e.w * 0.4, 0.022 * fade + 0.003, cc, fade * 0.45, 0, 0.5 * fade);
        continue;
      }
      // on time: light up the lane, a ripple each way along the line, a few sparks
      beams.add(e.x, 0.012 + 0.06 * go, 0.004, e.w * 0.7 * (1 - 0.5 * age), 0.034 * fade + 0.003, gold, fade * 0.7, fade * 0.9, 1.4 * fade);
      for (let side = -1; side <= 1; side += 2) beams.add(e.x + side * (0.012 + 0.05 * go), 0, 0.006, 0.018 * fade + 0.004, 0.005 * fade + 0.0015, gold, fade, 0, 1.6 * fade);
      for (let i = 0; i < 5; i++) {
        const side = (i - 2) * (0.011 + 0.004 * (i & 1));
        beams.add(e.x + side * (0.4 + go * 1.4), 0.006 + (0.026 + 0.009 * ((i * 3) % 4)) * go, 0.009, 0.0036 * fade + 0.0012, 0.0036 * fade + 0.0012, i & 1 ? hot : gold, fade, 0, fade);
      }
    }
    beams.end();

    tags.mesh.material.uniforms.size.value = o.outline ? 1 : 1.3;
    if (o.outline && o.found)
      for (const [midi, e] of idx) {
        const ends = midi === o.outline[0] || midi === o.outline[1];
        if (!e.black && (ends || midi % 12 === 0)) tags.add(e.x, -WHITE_L / 2 + 0.013, 0.0032, 0.019, 0.019, ends ? amber : hot, 0.92, 0, 0, midi % 12);
      }
    tags.end();
  }

  /**
   * The sign: o = { look: null or { title, sub, share (0–1, or null: no lights) } while the piano is being found, chord, next, words
   * [said, now, coming], score ('92%'), streak, note (a small line) }.
   */
  let signAt = 0;
  let signIs = '';
  function say(o) {
    const sig = JSON.stringify(o);
    if (sig === signSig) return;
    // (the score moves with every note you hit: a few times a second is enough for that; the rest shows at once)
    const is = JSON.stringify([o.look, o.chord, o.next, o.words, o.note]);
    const t0 = performance.now();
    if (is === signIs && t0 - signAt < 400) return;
    signIs = is;
    signAt = t0;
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
      for (let i = 0; i < 7 && o.look.share != null; i++) {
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
    say,
    /** Half the drawn keyboard's width (metres). */
    get half() {
      return half;
    },
  };
}
