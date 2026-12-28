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
 */
import { keyLayout, nearNotes, WHITE_L, BLACK_L } from './pianolay.js';
import { chordsOf, LASTS } from './pianohits.js';
import { roomWindow } from './roomwindow.js';
import { Glyphs, glyphSheet, LINE } from './glyphs.js';
import { createLyricPane } from './lyricpane.js';

const HAND = ['#a47bff', '#ffc83a']; // left, right (the PC's own two unless it says otherwise)
/** How fast the notes come at you (metres a second); the song's own speed is another thing. 4.63.1: it was 'fast' (the user: too quickly). */
export const FALLS = { slow: 0.13, normal: 0.18, fast: 0.28 };
const MAXN = 900; // (each note is a bar and its foot)
const GAP = 0.004; // metres between two notes on one key
const WHITE_NOTE = 0.0185; // a white key's note: the same width everywhere, clear of the lines between lanes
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
  // (all of a piece's numbers side by side: one parcel a picture for the graphics card, no bigger than what's in it)
  const EACH = 13;
  const data = new THREE.InstancedInterleavedBuffer(new Float32Array(max * EACH), EACH);
  data.setUsage(THREE.DynamicDrawUsage);
  const nums = data.array;
  for (const [k, n, from] of [['iPos', 3, 0], ['iSize', 2, 3], ['iCol', 3, 5], ['iFx', 4, 8], ['iTurn', 1, 12]]) geo.setAttribute(k, new THREE.InterleavedBufferAttribute(data, n, from));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true, // (flat: once is enough)
    fog: false,
    uniforms: { rad: { value: radius }, top: { value: top }, names: { value: names }, tall: { value: 1 } },
    vertexShader: `attribute vec3 iPos; attribute vec2 iSize; attribute vec3 iCol; attribute vec4 iFx; attribute float iTurn;
      varying vec2 vP; varying vec2 vH; varying vec3 vC; varying vec4 vF; varying float vY;
      void main() {
        vec2 s = iSize + 0.014;
        vP = position.xy * s; vH = iSize * 0.5; vC = iCol; vF = iFx; vY = iPos.y + vP.y;
        float c = cos(iTurn), n = sin(iTurn);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(iPos + vec3(c * vP.x - n * vP.y, n * vP.x + c * vP.y, 0.0), 1.0);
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
          float tl = clamp(vH.y / 0.0095, 0.6, tall); // (a short note's name is squeezed to fit it, never cut)
          vec2 t = (vP - vec2(0.0, -vH.y + 0.0095 * tl)) / vec2(0.0165, 0.0165 * tl) + 0.5;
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
    /** c: [r, g, b]; fill, edge, glow 0–1; name: the note's number (0–11) or -1; turn: radians. */
    add(x, y, z, w, h, c, fill = 1, edge = 0, glow = 0, name = -1, turn = 0) {
      if (n >= max) return;
      let i = n++ * EACH;
      nums[i++] = x;
      nums[i++] = y;
      nums[i++] = z;
      nums[i++] = w;
      nums[i++] = h;
      nums[i++] = c[0];
      nums[i++] = c[1];
      nums[i++] = c[2];
      nums[i++] = fill;
      nums[i++] = edge;
      nums[i++] = glow;
      nums[i++] = name;
      nums[i] = turn;
    },
    end() {
      geo.instanceCount = n;
      mesh.visible = n > 0;
      if (!n) return;
      data.clearUpdateRanges();
      data.addUpdateRange(0, n * EACH);
      data.needsUpdate = true;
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

export function createPianoView(THREE, letters = glyphSheet()) {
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
  // the names of the C keys and the two ends, on the keys themselves, while the piano is being lined up
  const tags = quads(THREE, 24, { radius: 0.002, names: nameTex.t });
  tags.mesh.renderOrder = 5;
  tags.mesh.rotation.x = -Math.PI / 2;
  root.add(tags.mesh);
  // the light that runs up a lane when you hit its note
  const beams = quads(THREE, 40, { radius: 0.003 });
  beams.mesh.renderOrder = 5;
  board.add(beams.mesh);

  // the sign over the board: the chord, the words, the score; or what the headset is waiting for
  const sign = canvasTexture(THREE, 1280, 220);
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.11), new THREE.MeshBasicMaterial({ map: sign.t, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  signMesh.renderOrder = 6;
  root.add(signMesh);
  let signSig = '';
  // (the score and the streak are letters put side by side: the sign isn't drawn again for every key you hit)
  const signNums = new Glyphs(letters, 24, 7);
  signMesh.add(signNums.mesh);
  const SIGN_PX = 0.64 / 1280;
  const [AMBER, ICE] = ['#ffb547', '#aae6ff'].map((c) => new THREE.Color(c));
  let numsAre = '';
  // 4.61: the words over the sign, as big as they should be, filling with light as they're sung
  const lyricPane = createLyricPane({ wide: 0.7, order: 6 });
  const lyricMesh = lyricPane.mesh;
  root.add(lyricMesh);
  /** The words at t (lines from the PC) in the look picked there, or none. */
  function words(lines, t, look) {
    if (!lyricPane.update(lines, t, look)) return;
    lyricMesh.position.copy(signMesh.position);
    lyricMesh.position.y += 0.145 * signMesh.scale.x;
    lyricMesh.scale.copy(signMesh.scale);
    lyricMesh.rotation.x = signMesh.rotation.x;
  }

  /** Puts the singing lane (singvr.js) over the sign, above the words when they're there. It goes where the sign goes. */
  function over(group) {
    if (group.parent !== root) root.add(group);
    const big = signMesh.scale.x;
    group.position.copy(signMesh.position);
    group.position.y += (lyricMesh.visible ? 0.3 + lyricPane.lift : 0.165) * big;
    group.scale.setScalar(0.64 * big);
    group.rotation.set(signMesh.rotation.x, 0, 0);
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
    // the lanes: one for every key, as wide as the key. Black keys' are dark strips with an edge each side; a thin line
    // between two white ones where no black key parts them (E and F, B and C), a brighter one at every C
    const { g, c, t } = lanes;
    const px = c.width / lay.width;
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = 'rgba(17,19,29,.74)';
    g.fillRect(0, 0, c.width, c.height);
    for (const k of lay.keys) {
      const x = (k.x - k.w / 2) * px;
      if (k.black) {
        g.fillStyle = 'rgba(2,3,7,.88)';
        g.fillRect(x, 0, k.w * px, c.height);
        g.fillStyle = 'rgba(140,152,190,.34)';
        g.fillRect(x - 1, 0, 2, c.height);
        g.fillRect(x + k.w * px - 1, 0, 2, c.height);
      } else if (k.midi % 12 === 0 || k.midi % 12 === 5) {
        g.fillStyle = k.midi % 12 === 0 ? 'rgba(205,214,240,.62)' : 'rgba(150,162,200,.34)';
        g.fillRect(x - 1.5, 0, 3, c.height);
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

  /**
   * p: the part from the PC (keys.js part()); now: the song's time; o: { dt, real (your own piano is there to see),
   * found (it's known where), ghost (a drawn one, not on yours yet), quiet (nothing to show yet: leave your piano
   * clear), lean (one of LEANS), fall (one of FALLS), names, wall (ms), hits (pianohits.js: what your keys did), outline ([lowest, highest] while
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
    boardMat.uniforms.dim.value = o.clear ? 0.72 : 1;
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
    // what each key is doing: how near its next note is, or sounding
    const near = new Map(); // midi → { k (0–1 closeness, 2 sounding), h, end }
    const list = nearNotes(p.notes, now, AHEAD);
    // the next note on the same key: a gap is kept before it, so two in a row are always two
    const after = new Map();
    notes.begin();
    for (let i = list.length - 1; i >= 0; i--) {
      const n = list[i];
      const [t, d, midi, h] = n;
      const e = idx.get(midi);
      if (!e) continue;
      const did = hits.of(n);
      let end = t + Math.max(d, 0.08);
      const next = after.get(midi);
      after.set(midi, t);
      if (next != null) end = Math.min(end, Math.max(t + 0.04, next - GAP / SPEED));
      const gone = did === 'miss' || did === 'let';
      const k = t <= now ? (gone ? 0 : 2) : Math.max(0, 1 - (t - now) / 0.8);
      const was = near.get(midi);
      if (k > 0 && (!was || k > was.k)) near.set(midi, { k, h, end });
      // the bar: its foot on the line when it sounds, going into it as it plays
      const y0 = Math.max(0, (t - now) * SPEED);
      const y1 = (end - now) * SPEED;
      if (y1 <= y0 + 0.001) continue;
      const cc = colourOf(midi, h);
      const dim = e.black ? 0.72 : 1;
      const w = e.black ? e.w * 0.94 : WHITE_NOTE;
      const z = 0.001 + (e.black ? 0.001 : 0);
      const tall0 = Math.max(0.008, y1 - y0);
      if (gone) {
        // missed: hollow and grey; let go: the rest of it hollow, in its own colour
        notes.add(e.x, y0 + tall0 / 2, z, w, tall0, did === 'miss' ? grey : cc, 0.1, 0.6, 0);
        continue;
      }
      const mine = t <= now && did === 'hit';
      notes.add(e.x, y0 + tall0 / 2, z, w, tall0, [cc[0] * dim, cc[1] * dim, cc[2] * dim], 0.95, 1, mine ? 0.9 + 0.1 * Math.sin(wall / 60) : t <= now ? 0.45 : 0.08, o.names && t > now - 0.05 ? midi % 12 : -1);
      // its foot, brighter: where it starts is where you press
      if (t > now) notes.add(e.x, y0 + 0.0014, z + 0.0004, w * 0.9, 0.0028, [Math.min(1, cc[0] + 0.45), Math.min(1, cc[1] + 0.45), Math.min(1, cc[2] + 0.45)], 0.95, 0, 0);
    }
    notes.end();

    // the bars, the ties between the keys of a chord, and the line the notes land on
    lines.begin();
    for (const b of p.bars || []) {
      if (b > now + AHEAD) break;
      if (b >= now) lines.add(0, (b - now) * SPEED, 0, lay.width, 0.0014, [0.75, 0.8, 0.95], 0.34);
    }
    for (const ch of chordsOf(list)) {
      if (ch.t < now) continue;
      const a = idx.get(ch.lo);
      const z = idx.get(ch.hi);
      if (a && z) lines.add((a.x + z.x) / 2, (ch.t - now) * SPEED + 0.0016, 0.0004, z.x - a.x, 0.0022, rain ? hot : colours[ch.hand], 0.75);
    }
    lines.add(0, -0.0028, 0.0008, lay.width + 0.006, 0.0075, [0.01, 0.01, 0.02], 0.9);
    lines.add(0, 0, 0.0014, lay.width + 0.006, 0.0018, hot, 1, 0, 0.6);
    lines.end();

    // the light on the keys
    const fx = new Map(hits.fx.map((f) => [f.midi, f]));
    const mine = hits.held;
    pads.begin();
    for (const [midi, e] of idx) {
      const n = near.get(midi);
      const me = mine.get(midi);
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
        } else if (!n && !me) pads.add(e.x, z, up, e.w * 0.95, deep * 0.98, e.black ? [0.62, 0.75, 1] : [0.8, 0.88, 1], 0, e.black ? 0.2 : 0.13);
      } else {
        dip(e, me || (n && n.k === 2) ? 1 : 0);
        col.copy(e.base);
        const c = me ? (me.kind === 'wrong' ? red : me.kind === 'hit' ? hot : calm) : n && n.k === 2 ? colourOf(midi, n.h) : null;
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
      else if (n && !o.outline) {
        // coming: it fills up as the note falls; sounding: full
        const k = n.k === 2 ? 0.85 : n.k * n.k * 0.7;
        const h2 = n.k === 2 ? ph : ph * (0.25 + 0.75 * n.k);
        pads.add(e.x, pz, up + 0.0004, w, ph, colourOf(midi, n.h), 0, 0.35 + 0.5 * Math.min(1, n.k), 0);
        pads.add(e.x, pz - (ph - h2) / 2, up + 0.0006, w, h2, colourOf(midi, n.h), k, 0, n.k === 2 ? 0.6 : k * 0.3);
      }
      if (!f || age >= 1) continue;
      const fade = 1 - age;
      if (f.kind === 'hit') {
        // a frame springing open off the key
        const grow = 1 + 0.9 * (1 - fade * fade * fade);
        pads.add(e.x, pz, up + 0.0014, w * grow + 0.002, ph * (0.7 + 0.45 * grow), hot, 0, fade * 0.95, fade * 0.5);
      } else if (f.kind === 'miss') {
        // an empty frame sinking off the front of the key
        pads.add(e.x, pz - 0.022 * age, up + 0.001 - 0.004 * age, w * (1 - 0.25 * age), ph * (0.8 - 0.3 * age), grey, 0, fade * 0.8, 0);
      }
    }
    pads.end();
    if (!o.real) for (const m of [whites, blacks]) if (m.instanceColor) m.instanceColor.needsUpdate = true;

    // a hit's light up its lane: narrow and short, so it never hides the next note
    beams.begin();
    for (const f of hits.fx) {
      const e = f.kind === 'hit' && idx.get(f.midi);
      if (!e) continue;
      const age = Math.min(1, (wall - f.born) / 1000 / LASTS.hit);
      const y = 0.012 + 0.055 * (1 - (1 - age) * (1 - age));
      beams.add(e.x, y, 0.004, e.w * 0.5 * (1 - 0.5 * age), 0.02 * (1 - age) + 0.003, colourOf(f.midi, f.note[3]), (1 - age) * 0.55, (1 - age) * 0.9, 0.6 * (1 - age));
    }
    beams.end();

    tags.begin();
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
  function say(o) {
    const score = (!o.look && o.score) || '';
    const run = score && o.streak > 3 ? o.streak : 0;
    if (numsAre !== score + run || signNums.stale) {
      numsAre = score + run;
      signNums.begin();
      if (score) signNums.write(score, 600 * SIGN_PX, 32 * SIGN_PX, 76 * LINE * SIGN_PX, AMBER, 1);
      if (run) signNums.write(String(run), 598 * SIGN_PX, -56 * SIGN_PX, 38 * LINE * SIGN_PX, ICE, 1, 'in a row');
      signNums.end();
    }
    const { look, words: w3 } = o;
    const sig = look ? `!${look.title}|${look.sub}|${look.share}` : `${o.chord || ''}|${o.next || ''}|${o.note || ''}|${w3 ? w3.join('|') : ''}|${!!score}`;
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
    over,
    update,
    place,
    say,
    /** Half the drawn keyboard's width (metres). */
    get half() {
      return half;
    },
  };
}
