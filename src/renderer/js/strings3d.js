/**
 * The strings (4.68, "Steel that wakes up", the user's pick of five mock-ups): thick and wound at the low end,
 * thin and plain at the high end, fading out where nobody plays. Each one sleeps until it's needed, then lights
 * up in its colour where its next note lands.
 *
 * createStringLife(THREE): which strings are awake and where, and the stretch of neck that shows: the same
 * numbers for every style (hdstyle.js reads them as uniforms, highway.js for the light around them).
 * createSteel(R3): Classic's own strings, drawn by the graphics card. The other styles keep their own material.
 */
const GAUGE = {
  4: [0.054, 0.047, 0.04, 0.033], // a bass: wound all the way up
  6: [0.044, 0.037, 0.031, 0.024, 0.0195, 0.0165],
};
export const gauge = (n, s) => (GAUGE[n] || GAUGE[6])[s] ?? 0.0165;
export const isWound = (n, s) => (n === 4 || s < 3 ? 1 : 0);

const LEAD = 1.5; // a string starts to wake this long before its note (song seconds)
const REACH = 3.2; // how far past where you play the strings fade out (world units, about three frets)

/** How much of the neck shows at x (1 where you play, 0 past the fade). */
export function neckShown(P, x) {
  const k = Math.max(0, 1 - Math.max(0, P.x - x, x - P.y) / P.z);
  return k * k * (3 - 2 * k);
}

export function createStringLife(THREE) {
  const play = new THREE.Vector3(-99, 99, 1); // from, to, fade
  const wake = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 1, 0)); // where, how much, how wide
  let lastT = null;
  let lastAt = 0;
  return {
    play,
    wake,
    U: { uPlay: { value: play }, uWake: { value: wake } },
    /** Nothing of a guitar on the road (drums): nothing fades, nothing wakes. */
    rest() {
      play.set(-99, 99, 1);
      for (const w of wake) w.set(0, 0, 1, 0);
      lastT = null;
    },
    /**
     * Once a frame. t: song seconds; lo, hi: the neck you use now and next; targets (by time) and `first`, the
     * place in them to start from; xOf(note): where along the neck it is; wide: an open string's stretch.
     */
    step(t, lo, hi, targets, first, xOf, wide) {
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastAt) / 1000);
      const jump = lastT === null || Math.abs(t - lastT) > 0.6; // opened, or gone to another place in the song
      lastT = t;
      lastAt = now;
      const g = jump ? 1 : 1 - Math.exp(-dt * 6);
      play.set(jump ? lo : play.x + (lo - play.x) * g, jump ? hi : play.y + (hi - play.y) * g, REACH);
      const want = [];
      for (let i = first; i < targets.length && targets[i].t < t + LEAD; i++) {
        const tg = targets[i];
        const to = tg.t - t;
        if (to < -Math.max(0.12, tg.sus || 0)) continue;
        const k = to > 0 ? Math.pow(1 - to / LEAD, 1.4) : 0.85;
        for (const nt of tg.notes) if (!want[nt.s] || k > want[nt.s].k) want[nt.s] = { k, x: xOf(nt), open: nt.f === 0 };
      }
      // it moves softly: a string that's played fast must glow, not flicker
      const gk = jump ? 1 : 1 - Math.exp(-dt * 11);
      const gx = jump ? 1 : 1 - Math.exp(-dt * 15);
      for (let s = 0; s < wake.length; s++) {
        const w = wake[s];
        const q = want[s];
        if (q) {
          const wd = q.open ? wide : 0.55 + 1.9 * q.k;
          if (w.y < 0.04) w.x = q.x;
          w.x += (q.x - w.x) * gx;
          w.z += (wd - w.z) * gx;
        }
        w.y += ((q ? 0.18 + 0.82 * q.k : 0) - w.y) * gk;
      }
    },
  };
}

// What a sleeping string is made of: steel, the low ones wrapped in bronze-nickel. Classic's shader and every
// style's tube (hdstyle.js) use these same lines. Fragment shaders only (fwidth).
export const STEEL_GLSL = /* glsl */ `
// how much the metal is held back: 0 is the full shine, higher is quieter. The wake-up glow itself isn't touched.
const float ST_CALM = 0.45;
float stSq(float x) { return x * x; }
// where on the string you're looking: -1 its underside, 1 its top
float stAcross(vec3 n, vec3 v) { return dot(n, normalize(cross(v, vec3(1.0, 0.0, 0.0)))); }
// the wrap: x is how high on a turn (0 in the groove), y the light that turn catches
vec2 stTurn(float w) {
  float s = fract(w) * 2.0 - 1.0;
  return vec2(1.0 - s * s * s * s, exp(-stSq((s + 0.25) / 0.38)));
}
vec2 stWrap(float x, float h, float r) {
  float w = (x + h * r * 1.2) / (0.035 + r * 0.9); // one turn each; thicker strings have coarser wrap; slanted
  // In a small or low picture the turns get coarser, so a wound string never goes flat: always about six pixels
  // to a turn. Only past that is it an even tone, never a shimmer.
  float lv = max(log2(max(fwidth(x), 1e-6) / (0.035 + r * 0.9) / 0.17), 0.0);
  float k = min(floor(lv), 2.0);
  vec2 turn = mix(stTurn(w * exp2(-k)), stTurn(w * exp2(-min(k + 1.0, 2.0))), smoothstep(0.0, 1.0, min(lv - k, 1.0)));
  return mix(turn, vec2(0.8, 0.34), smoothstep(2.4, 3.2, lv));
}
// how much the grooves darken whatever light is on the string
float stTurns(float x, float h, float r, float wound) { return mix(1.0, mix(0.4 + 0.6 * stWrap(x, h, r).x, 0.92, ST_CALM), wound); }
// n, v: normal and way to the eye (view space). col: the string's colour. lamp: the stage light it reflects.
vec3 stSteel(vec3 n, vec3 v, vec3 col, vec3 lamp, float x, float str, float wound, float r) {
  float h = stAcross(n, v);
  float fh = fwidth(h) * 0.5; // on a thin string the sharp lines widen to what a pixel can show
  float wt = sqrt(0.0225 + fh * fh);
  float wl = sqrt(0.0144 + fh * fh);
  float top = exp(-stSq((h - 0.45) / wt)) * sqrt(0.15 / wt); // the bright line along the top
  float low = exp(-stSq((h + 0.68) / wl)) * sqrt(0.12 / wl); // a faint second reflection underneath
  float body = mix(0.12, 0.62, smoothstep(-0.5, 0.65, h)) * (1.0 - 0.4 * exp(-stSq((h + 0.2) / 0.24)));
  // stage lights caught along its length
  float lamps = 0.86 + 0.2 * sin(x * 1.7 + str * 2.1) + 0.13 * sin(x * 4.3 + str * 5.3);
  float spot = pow(0.5 + 0.5 * sin(x * 2.6 + str * 1.9), 6.0);
  vec3 tint = col / max(max(col.r, max(col.g, col.b)), 0.05);
  vec3 tone = mix(vec3(0.82, 0.86, 0.93), vec3(0.86, 0.72, 0.5), wound);
  // the string's colour is light on the metal: a tint, and a rim low down
  vec3 c = tone * mix(vec3(1.0), tint, 0.22) * body * lamps;
  c += mix(lamp, tint, 0.4) * low * 0.4 * lamps;
  c += tint * (1.0 - smoothstep(-0.75, 0.0, h)) * 0.4;
  vec3 shine = mix(vec3(1.0), lamp, 0.3);
  vec2 wr = stWrap(x, h, r);
  c *= mix(1.0, mix(0.3 + 0.75 * wr.x, 0.9, ST_CALM), wound); // gentler from turn to groove
  c += shine * top * (0.65 + 0.5 * spot) * lamps * mix(1.0, 0.35 * wr.x, wound) * (1.0 - ST_CALM);
  c += shine * wound * wr.y * (0.1 + 0.5 * smoothstep(-0.3, 0.6, h)) * lamps * (1.0 - ST_CALM); // each turn catches the light
  return c * (1.0 - 0.5 * ST_CALM); // and all of it a shade darker
}
`;

const SEGS = 160;
const SIDES = 10;
const VS = /* glsl */ `
attribute vec3 aS;        // which string, along (0..1), angle around it
uniform vec4 uStr[8];     // height, radius, wound, how far it swings now
uniform float uSwing[8];  // where along it
uniform vec3 uCol[8];
uniform vec4 uWake[8];
uniform vec2 uEnds;
varying vec3 vN;
varying vec3 vNv;
varying vec3 vV;
varying vec3 vCol;
varying vec4 vWk;
varying float vX;
varying float vWound;
varying float vStr;
varying float vR;
void main() {
  int s = int(aS.x + 0.5);
  vec4 S = uStr[s];
  float x = mix(uEnds.x, uEnds.y, aS.y);
  float u = (x - uSwing[s]) / 1.3;
  vN = vec3(0.0, sin(aS.z), cos(aS.z));
  vCol = uCol[s]; vWk = uWake[s]; vX = x; vWound = S.z; vStr = aS.x; vR = S.y;
  vNv = normalMatrix * vN;
  // a string this guitar doesn't have has no thickness
  vec4 mv = modelViewMatrix * vec4(x, S.x + S.w * exp(-u * u) + vN.y * S.y, vN.z * S.y, 1.0);
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;
const FS = /* glsl */ `
uniform vec3 uPlay;
uniform float uGain;
varying vec3 vN;
varying vec3 vNv;
varying vec3 vV;
varying vec3 vCol;
varying vec4 vWk;
varying float vX;
varying float vWound;
varying float vStr;
varying float vR;
${STEEL_GLSL}
void main() {
  float k = max(0.0, 1.0 - max(0.0, max(uPlay.x - vX, vX - uPlay.y)) / uPlay.z);
  float side = k * k * (3.0 - 2.0 * k);
  float wu = (vX - vWk.x) / vWk.z;
  float wake = vWk.y * exp(-wu * wu);
  vec3 n = normalize(vNv);
  vec3 v = normalize(vV);
  // asleep: bare metal. Worked out before the discard, so every pixel's neighbours are there for fwidth.
  vec3 c = stSteel(n, v, vCol, vec3(0.8, 0.86, 1.0), vX, vStr, vWound, vR);
  float turns = stTurns(vX, stAcross(n, v), vR, vWound);
  float a = max(side * 0.96, wake);
  if (a < 0.012) discard;
  float d = max(0.0, dot(normalize(vN), vec3(0.0, 0.8, 0.6)));
  vec3 lit = (vCol * (0.9 + 0.35 * d) + vec3(1.0) * pow(d, 12.0) * 0.7) * turns;
  c = mix(c, lit, min(1.0, wake * 1.15) * 0.9);
  gl_FragColor = vec4(c * uGain, a);
}`;

export function createSteel(R3, life) {
  const { THREE, scene } = R3;
  const N = 8;
  const v = [];
  const idx = [];
  for (let s = 0; s < N; s++) for (let i = 0; i <= SEGS; i++) for (let j = 0; j < SIDES; j++) v.push(s, i / SEGS, (j / SIDES) * Math.PI * 2);
  for (let s = 0; s < N; s++)
    for (let i = 0; i < SEGS; i++)
      for (let j = 0; j < SIDES; j++) {
        const a = (s * (SEGS + 1) + i) * SIDES;
        const j1 = (j + 1) % SIDES;
        idx.push(a + j, a + SIDES + j, a + SIDES + j1, a + j, a + SIDES + j1, a + j1);
      }
  const geo = new THREE.BufferGeometry();
  const at = new THREE.BufferAttribute(new Float32Array(v), 3);
  geo.setAttribute('aS', at);
  geo.setAttribute('position', at); // three.js wants one; the shader works its own out
  geo.setIndex(idx);
  const str = Array.from({ length: N }, () => new THREE.Vector4());
  const cols = Array.from({ length: N }, () => new THREE.Vector3());
  const swing = new Float32Array(N);
  const ends = new THREE.Vector2();
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: FS,
    uniforms: { uStr: { value: str }, uSwing: { value: swing }, uCol: { value: cols }, uEnds: { value: ends }, uGain: R3.L.solid.mat.uniforms.gain, ...life.U },
    transparent: true,
    depthWrite: true,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 2.5; // after the notes, before anything see-through
  mesh.visible = false;
  scene.add(mesh);
  return {
    hide() {
      mesh.visible = false;
    },
    begin(x0, x1) {
      ends.set(x0, x1);
      for (const q of str) q.set(0, 0, 0, 0);
      mesh.visible = true;
    },
    put(s, y, r, wound, hex, sway) {
      const n = parseInt(hex.slice(1), 16);
      cols[s].set(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
      str[s].set(y, r, wound, sway ? sway.d : 0);
      swing[s] = sway ? sway.x : 0;
    },
  };
}
