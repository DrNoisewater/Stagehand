/**
 * Watch on real guitar: the song's notes on a realistic 3D guitar or bass neck, seen from the
 * player's side (Watch › Watch on real guitar, top bar of the highway).
 *
 * A little ivory ball bounces from note to note in time, like the one over the words in a sing-along: it lands on
 * each note as it's played, hovers over a held one in time with the beat, and goes ahead to wait when there's a
 * rest (`ballAt`). A small plain dot in its string's colour sits where each finger goes; a coming note is a ring
 * that fills and is full on the beat. The fret is said small, beside the note now and the next one, and under the
 * neck. A chord is a gold hand shape; a paper card at the right shows its name and chord box, with the next chord
 * under it. Between chords the card shows where the index finger sits. A bend has a ring to push the string to,
 * and a bent string carries its neighbours along. Jumps up the neck are announced ahead. The tab runs in
 * its own strip above the picture.
 *
 * Kept quick: the 3D picture has a most number of dots (SIZES) whatever the screen, is drawn every other time or
 * so while only a note's light is dying away, and steps down in size when pictures come late. The ball, dots and
 * words are drawn flat on top, always sharp.
 *
 * There are four guitars (LOOKS), each with its own wood, inlays, light and floor; the picks in the top bar
 * (or G) swap them while the song plays: the new one is made ready behind the old one, then fades in. The
 * boards and floors are pictures in art/neck/ (made by tools/realneck/); the dots and words are drawn flat on top.
 *
 * It reads the same song clock as the highway (pause, seek and speed all follow) and only reads
 * the chart: nothing is scored here. Everything it makes is freed on close.
 *
 *   openNeckView({ engine, toggle, tab, title, sub, onClose }) → { close, pick, ready }
 *   neckOpen() → true while the view is up
 */
import * as THREE from '../vendor/three/three.module.min.js';
import { FullScreenQuad } from '../vendor/three/addons/postprocessing/Pass.js';
import { h, icon, esc } from './ui.js';
import { COPPER, capoChord } from './capo.js';

const KEY = 'stagehand.neckview';
const K = 92 / 60; // the scene counts in beats at 92 per minute; the song's seconds are scaled to that
const STRING_COLORS = ['#ff4b55', '#ffcf3a', '#3da5ff', '#ff9a3c', '#45d07c', '#b67dff']; // the same as the highway and tab
const OPEN = { guitar: [40, 45, 50, 55, 59, 64], bass: [28, 33, 38, 43] };
const GOLD = '#f2b544';
const DARKNUM = [false, true, false, true, true, false]; // strings whose colour wants a dark number
const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const F = (px, w = 900) => `${w} ${px}px Archivo,"Segoe UI",system-ui,sans-serif`;
const TAB_FONT = (wt, px) => `${wt} ${px}px "Segoe UI Variable Display","Segoe UI",system-ui,sans-serif`;
const SHAPES = {
  guitar: { L: 64.8, w0: 4.3, w12: 5.25, n: 6, frets: 22, joint: 16, cm: 0.58, body: 1, r: [0.058, 0.046, 0.036, 0.022, 0.017, 0.0135], wound: 3 },
  bass: { L: 86.4, w0: 3.9, w12: 5.3, n: 4, frets: 20, joint: 15, cm: 0.62, body: 1.22, r: [0.1, 0.085, 0.067, 0.05], wound: 4 },
};

const ART = new URL('../art/neck/', import.meta.url).href;
/** The guitars to choose from, in the order of their picks. The first is the one you start with. */
export const LOOKS = [
  { id: 'bird', name: 'Free Bird' },
  { id: 'stage', name: 'Under the lights' },
  { id: 'sun', name: 'Sunday morning' },
  { id: 'studio', name: 'The photo shoot' },
];

let current = null;
// how many dots the 3D picture is drawn with, from the best down: it steps down on a graphics card that can't keep up
const SIZES = [2.6e6, 1.7e6, 1.1e6, 0.7e6];
let size3d = -1; // which of them (kept with your picks: it starts one better than it ended)
export const neckOpen = () => !!current;

const clampSize = (n) => Math.max(0, Math.min(SIZES.length - 1, Math.round(n) || 0));
const loadPrefs = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
};
const savePrefs = (p) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch (_) {}
};

const lowerBound = (arr, t) => {
  let a = 0;
  let b = arr.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (arr[m].t < t) a = m + 1;
    else b = m;
  }
  return a;
};

/** The chart's notes and chords as the scene wants them: times in beats, one list, fingers worked out. */
function prepare(tab, kind) {
  const nStr = kind === 'bass' ? 4 : 6;
  const anchors = (tab.anchors || []).slice().sort((a, b) => a.t - b.t);
  const anchorAt = (t) => {
    if (!anchors.length) return { fret: 1 };
    const i = Math.max(0, lowerBound(anchors, t + 0.0001) - 1);
    return anchors[i];
  };
  const out = [];
  const make = (x, t, sus, finger, chordName) => {
    if (!(x.s >= 0 && x.s < nStr) || !(x.f >= 0)) return;
    const slide = x.slideTo !== undefined ? x.slideTo : x.slideUnpitchTo;
    const n = { t: t * K, s: x.s, f: x.f, d: Math.max(sus || 0, 0.14) * K, gf: x.f > 0 && finger > 0 ? finger : 0 };
    if (slide !== undefined && slide > 0 && slide !== x.f) n.slide = slide;
    if (x.hammerOn) n.tech = 'H';
    else if (x.pullOff) n.tech = 'P';
    if (x.vibrato) n.vib = 1;
    if (chordName) n.chord = chordName;
    const pts = x.bends || [];
    if (pts.length) {
      const rel = pts[pts.length - 1].t < t - 0.05; // bend times are song times, or from the note's start
      const arr = pts.map((p) => [Math.max(0, rel ? p.t : p.t - t) * K, Math.min(3, Math.max(0, p.step))]);
      if (arr[0][0] > 0.02) arr.unshift([0, 0]);
      for (let i = 1; i < arr.length; i++) if (arr[i][0] <= arr[i - 1][0]) arr[i][0] = arr[i - 1][0] + 0.01;
      if (Math.max(...arr.map((p) => p[1])) > 0) n.bend = arr;
    } else if (x.bend > 0) n.bend = [[0, 0], [Math.max(0.08, Math.min(0.3, (sus || 0) * 0.3)) * K, Math.min(3, x.bend)]];
    out.push(n);
  };
  for (const x of tab.notes || []) make(x, x.t, x.sus, 0, null);
  for (const ce of tab.chordEvents || []) {
    const shape = (tab.chords || [])[ce.chord];
    ce.strings.forEach((x, i) => make(x, ce.t, ce.sus, shape && shape.fingers ? shape.fingers[x.s] : 0, i === 0 && shape && shape.name ? shape.name : null));
  }
  out.sort((a, b) => a.t - b.t || a.s - b.s);
  let maxD = 0;
  let maxF = 0;
  for (const n of out) {
    if (n.d > maxD) maxD = n.d;
    maxF = Math.max(maxF, n.f, n.slide || 0);
  }
  return { notes: out, maxD, maxF, anchorAt };
}

function stringNames(tab, kind) {
  return OPEN[kind].map((m, i) => {
    const nm = NOTE_NAMES[(((m + (Number(tab.tuning && tab.tuning[i]) || 0)) % 12) + 12) % 12];
    return kind === 'guitar' && i === 5 && nm === 'E' ? 'e' : nm;
  });
}

/** Opens the view on the guitar picked last. It stays open while you go from one guitar to another. */
export function openNeckView({ look, onClose, ...song } = {}) {
  if (current || !song.tab) return current;
  const known = (id) => LOOKS.some((l) => l.id === id);
  const first = [look, loadPrefs().look].find(known) || LOOKS[0].id;
  if (size3d < 0) size3d = clampSize(loadPrefs().size - 1);
  let view = null, coming = null; // the guitar on screen, and the one being made ready behind it
  const close = () => {
    if (!current) return;
    document.removeEventListener('keydown', onKey, true);
    if (coming) coming.close();
    view.close();
    current = coming = null;
    if (onClose) onClose();
  };
  const pick = (id) => {
    if (!current || !known(id) || id === (coming || view).look) return;
    if (coming) coming.close();
    coming = null;
    savePrefs({ ...loadPrefs(), look: id });
    view.mark(id);
    if (id === view.look) return;
    let v;
    try {
      v = makeView({ ...song, look: id, close, pick, behind: true });
    } catch (e) {
      console.warn('neck view', e);
      return view.mark(view.look);
    }
    coming = v;
    v.ready.catch((e) => console.warn('neck view', e)).then(() => {
      if (coming !== v) return;
      const old = view;
      view = v;
      coming = null;
      v.show();
      setTimeout(old.close, 260);
    });
  };
  const onKey = (e) => {
    if (e.target && e.target.closest && e.target.closest('input, select, textarea')) return;
    if (document.querySelector('.menu[role="menu"]')) return;
    if (e.key === 'Escape') close();
    else if (e.code === 'Space') song.toggle();
    else if (e.code === 'KeyG' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      if (!e.repeat) pick(LOOKS[(LOOKS.findIndex((l) => l.id === (coming || view).look) + 1) % LOOKS.length].id);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  view = makeView({ ...song, look: first, close, pick });
  document.addEventListener('keydown', onKey, true);
  current = { close, pick, ready: view.ready };
  return current;
}

/** One guitar: its page, its 3D scene and everything drawn on it. */
function makeView({ engine, toggle, tab, title = '', sub = '', look, close, pick, behind = false }) {
  const kind = tab.type === 'bass' || tab.strings === 4 ? 'bass' : 'guitar';
  const DOTS = { plain: 'Dots: plain', finger: 'Dots: fingers', fret: 'Dots: frets' }; // what the dots of a chord show
  let dots = DOTS[loadPrefs().show] ? loadPrefs().show : 'plain';
  const data = prepare(tab, kind);
  const CAP = tab.capo > 0 ? Math.min(12, tab.capo) : 0; // 4.74: the capo's on the neck too; open strings ring from it
  const texs = [];
  let closed = false, compiling = null;

  // the page: a top bar, the tab strip, then the picture
  const back = h('button.hw-back', { type: 'button', title: 'Back (Esc)', html: `${icon('chevronLeft')}<span>Back</span>` });
  const titleBox = h('div.hw-title', { html: `<b>${esc(title)}</b><span>${esc(sub)}</span>` });
  const playBtn = h('button.hw-play', { type: 'button', title: 'Play / pause (Space)' });
  const timeEl = h('div.hw-time');
  const dotsBtn = h('button.hw-chip', { type: 'button', title: 'What the dots of a chord show: nothing, which finger, or which fret' });
  const picks = h('div.nv-picks', { role: 'group', 'aria-label': 'Guitar' });
  const picked = h('span.nv-picked', { 'aria-live': 'polite' });
  picks.append(picked, ...LOOKS.map((l) => h('button.nv-pick', { type: 'button', title: `${l.name} (G for the next guitar)`, 'aria-label': l.name, 'data-look': l.id, html: `<img src="${ART}pick-${l.id}.webp" alt="" draggable="false">`, onclick: () => pick(l.id) })));
  const mark = (id) => {
    for (const b of picks.querySelectorAll('.nv-pick')) {
      b.setAttribute('aria-pressed', String(b.dataset.look === id));
      b.classList.toggle('wait', b.dataset.look === id && id !== look);
    }
  };
  mark(look);
  const top = h('div.nv-top', null, back, titleBox, h('div.hw-transport', null, playBtn, timeEl), h('span.nv-grow'), picks, dotsBtn);
  const tabC = h('canvas.nv-tab');
  const stageEl = h(behind ? 'div.nv-stage' : 'div.nv-stage.opening');
  const cvs = h('canvas.nv-gl');
  stageEl.append(cvs, h('div.nv-vignette'));
  const root = h(behind ? 'div.nv-root.behind' : 'div.nv-root', { role: 'dialog', 'aria-label': 'Watch on real guitar' }, top, tabC, stageEl);
  const paintDots = () => (dotsBtn.textContent = DOTS[dots]);
  paintDots();
  dotsBtn.onclick = () => {
    dots = { plain: 'finger', finger: 'fret', fret: 'plain' }[dots];
    savePrefs({ ...loadPrefs(), show: dots });
    paintDots();
    stale();
  };
  document.body.append(root);

  const tc = tabC.getContext('2d');
  const near = (a, b) => {
    const out = [];
    for (let i = lowerBound(data.notes, a - data.maxD); i < data.notes.length && data.notes[i].t <= b; i++) if (data.notes[i].t + data.notes[i].d >= a) out.push(data.notes[i]);
    return out;
  };

  const I = { ...SHAPES[kind] }; // this instrument's measures
  I.frets = Math.max(I.frets, Math.min(24, data.maxF));
  I.names = stringNames(tab, kind);
  const fx = (n) => I.L * (1 - Math.pow(2, -n / 12));
  const wAt = (x) => I.w0 + ((I.w12 - I.w0) * Math.max(x, 0)) / (I.L / 2);
  const xe = fx(I.frets) + 0.7; // where the fretboard ends
  const FULL = fx(24) + 0.7; // the pictures of the boards are 24 frets long
  const strings = [];

  // ---------- the look: which guitar, in which light ----------
  const LOOK = {
    stage: { spot: 0.34, board: 'rose', bind: 0xd9c08c, side: 0x15100c, neck: 'mahogany', body: 'burst', head: 0x0b0a0b, logo: '#d9b25c', metal: [0xd9d2c4, 0.17], hard: [0xd2cec6, 0.13], guard: null, floor: 'stage', floorK: 1.35, env: 'stage', envK: 1, sun: [-0.72, 0.62, -0.31], sunC: 0xffc88f, sunI: 3.4, soft: 0.10, exp: 1.05, shade: 0.42, dim: 0.5, neckC: 0xffffff },
    sun: { spot: 0.3, board: 'maple', bind: null, side: 0x100e0c, neck: 'maplewood', body: 0x7fb0a4, head: 0xffffff, logo: '#2a1c10', metal: [0xdedbd4, 0.15], hard: [0xd6d8da, 0.1], guard: 0xf1ece0, floor: 'sun', floorK: 1.7, env: 'apartment', envK: 0.8, envC: 2.0, envR: 3.36, sun: [-0.62, 0.62, -0.48], sunC: 0xffd9a2, sunI: 5.0, soft: 0.035, exp: 0.92, shade: 0.34, dim: 0.42, neckC: 0xffffff },
    bird: { spot: 0.34, board: 'birds', bind: 0x24120b, over: true, side: 0xe9e2cf, neck: 'mahogany', body: 'burst', flame: [[0.050, 0.46, 0.56], [0.022, 0.27, 0.40], [0.006, 0.085, 0.16], [0.002, 0.022, 0.045]], fl: 0.75, rim: 0xd9b27a, open: true, pair: true, head: 0x021218, logo: '#e6c27a', metal: [0xdcd8d0, 0.14], hard: [0xd6d6d4, 0.11], guard: null, floor: 'bird', floorK: 1.0, env: 'evening', envK: 1, sun: [-0.66, 0.62, -0.42], sunC: 0xffd09a, sunI: 3.6, soft: 0.09, exp: 1.05, shade: 0.4, dim: 0.5, neckC: 0xffffff },
    studio: { spot: 0.34, board: 'ebony', bind: 0xe9e2cf, side: 0x111011, neck: 'mahogany', body: 'black', head: 0x070708, logo: '#e8c878', metal: [0xe2ddd2, 0.12], hard: [0xe2b765, 0.14], guard: null, floor: 'studio', floorK: 0.6, env: 'boxes', envK: 1, sun: [0.70, 0.64, -0.32], sunC: 0xf3f6ff, sunI: 2.6, soft: 0.16, exp: 1.05, shade: 0.45, dim: 0.5, neckC: 0x6b4a3c },
  }[look];
  const OWN = kind === 'bass' ? 'bass-' : ''; // a bass has its own, longer boards

  // ---------- renderer, camera, light ----------
  const renderer = new THREE.WebGLRenderer({ canvas: cvs, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = LOOK.exp;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 600);
  // multisampled, so strings and fret wire stay smooth
  const msRT = new THREE.WebGLRenderTarget(16, 16, { samples: 4, type: THREE.HalfFloatType });
  const softRT = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false });
  renderer.shadowMap.autoUpdate = false; // shadows are only redrawn when the light moves
  // the lens: sharp where the hand is, softer the further along the neck. The soft picture is worked out at half
  // size (nobody can tell, it's a blur), then both are put together with the film look in one go
  const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const LENS = { px: { value: new THREE.Vector2(1, 1) }, a: { value: new THREE.Vector3() }, b: { value: new THREE.Vector3() }, big: { value: 10 } };
  const COC = `uniform vec2 px; uniform vec3 a, b; uniform float big;
      float coc(vec2 p) { vec3 q = vec3(p, 1.0); float d = max(dot(a, q), dot(b, q)); return big * smoothstep(0.0, 1.0, d); }`;
  const lens = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { ...LENS, tSharp: { value: msRT.texture } },
    vertexShader: VERT,
    fragmentShader: `uniform sampler2D tSharp; varying vec2 vUv; ${COC}
      void main() {
        vec2 p = vUv / px; float r = coc(p);
        vec4 c = min(texture2D(tSharp, vUv), vec4(12.0));
        if (r > 0.6) {
          float w = 1.0;
          for (int i = 1; i < 22; i++) {
            float f = float(i), t = r * sqrt(f / 21.0), an = f * 2.39996;
            vec2 o = t * vec2(cos(an), sin(an));
            float k = smoothstep(t - 2.0, t, coc(p + o) + 1.0);
            c += min(texture2D(tSharp, (p + o) * px), vec4(12.0)) * k; w += k;
          }
          c /= w;
        }
        gl_FragColor = c;
      }`,
  });
  // film: a little grain, darker corners, a touch more contrast in the colours
  const film = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { ...LENS, tSharp: { value: msRT.texture }, tSoft: { value: softRT.texture } },
    vertexShader: VERT,
    fragmentShader: `uniform sampler2D tSharp, tSoft; varying vec2 vUv; ${COC}
      void main() {
        gl_FragColor = vec4(mix(texture2D(tSharp, vUv).rgb, texture2D(tSoft, vUv).rgb, smoothstep(0.5, 2.6, coc(vUv / px))), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 c = gl_FragColor.rgb;
        vec2 q = vUv - vec2(0.46, 0.5); c *= 1.0 - 0.55 * smoothstep(0.16, 0.62, dot(q, q) * 1.5);
        float n = fract(sin(dot(vUv * 917.3 + 1.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        float l = dot(c, vec3(0.3, 0.6, 0.1));
        gl_FragColor = vec4(mix(vec3(l), c, 1.08) + n * mix(0.028, 0.012, l), 1.0);
      }`,
  });
  const lensQuad = new FullScreenQuad(lens), filmQuad = new FullScreenQuad(film);
  function shoot() {
    renderer.setRenderTarget(msRT);
    renderer.render(scene, camera);
    renderer.setRenderTarget(softRT);
    lensQuad.render(renderer);
    renderer.setRenderTarget(null);
    filmQuad.render(renderer);
  }

  const waits = []; // the pictures still on their way
  const loadTex = (name, srgb) => {
    const t = new THREE.Texture();
    waits.push(new THREE.ImageLoader().loadAsync(`${ART}${name}.webp`).then((im) => im.decode().then(() => im, () => im)).catch(() => {
      // a picture that isn't there: plain dark wood, so the notes can still be followed
      const c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = c.height = 4;
      g.fillStyle = srgb ? '#3a2016' : 'rgb(150,120,0)';
      g.fillRect(0, 0, 4, 4);
      return c;
    }).then((im) => { t.image = im; t.needsUpdate = true; }));
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    texs.push(t);
    return t;
  };
  // what the metal and the lacquer see: a stage rig painted here, or a real room
  {
    const pm = new THREE.PMREMGenerator(renderer);
    if (['stage', 'boxes', 'evening'].includes(LOOK.env)) {
      const env = new THREE.Scene();
      env.add(new THREE.Mesh(new THREE.SphereGeometry(80, 32, 16), new THREE.MeshBasicMaterial({ color: 0x0c0a0b, side: THREE.BackSide })));
      const panel = (c, k, p, s) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(...s), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) }));
        m.position.set(...p);
        env.add(m);
      };
      if (LOOK.env === 'boxes') {
        panel(0xffffff, 10, [-16, 32, -40], [44, 7, 1]); // one long soft box behind
        panel(0xdfe8ff, 6, [47, 20, -22], [1, 30, 7]); // a strip to the right
        panel(0xffe2c0, 2.4, [-47, 18, -12], [1, 26, 16]); // a warm one to the left
        panel(0xe8efff, 0.38, [0, 46, 0], [90, 1, 50]);
        panel(0x10131a, 1, [0, -30, 0], [120, 1, 120]);
      } else if (LOOK.env === 'evening') {
        panel(0xffdcae, 11, [-10, 33, -39], [62, 5, 1]); // a long lamp behind
        panel(0xffb060, 6, [-46, 18, -20], [1, 22, 16]); // a warm one to the left
        panel(0x7fb4ff, 2.4, [46, 24, -20], [1, 28, 18]); // the last blue of the window
        panel(0xfff0dc, 0.55, [0, 46, -4], [80, 1, 40]);
        panel(0x3a2415, 1, [0, -30, 0], [120, 1, 120]);
      } else {
      panel(0xffd9a8, 12, [-10, 33, -39], [70, 5, 1]); // the truss behind you
      panel(0xffa24a, 7, [-46, 20, -24], [1, 26, 12]); // amber from the left
      panel(0x7a5cff, 2.6, [46, 24, -26], [1, 26, 10]); // violet from the right
      panel(0xfff0dc, 0.5, [0, 46, -8], [80, 1, 34]); // the house lights
      panel(0x4a2a1c, 1, [0, -30, 0], [120, 1, 120]); // the rug below
      for (let i = 0; i < 7; i++) panel(i % 3 ? 0xffc58a : 0x9f8cff, 45, [-39 + i * 13, 27, -44], [2, 2, 2]); // the cans
      }
      scene.environment = pm.fromScene(env, 0.012).texture;
      env.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      pm.dispose();
    } else {
      waits.push(fetch(`${ART}${LOOK.env}.bin`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(LOOK.env)))).then((b) => {
        if (closed) return;
        const px = new Uint16Array(b);
        // a camera's contrast: the window burns, the walls fall away
        if (LOOK.envC) for (let i = 0; i < px.length; i += 4) {
          const c = [0, 1, 2].map((q) => Math.max(0, THREE.DataUtils.fromHalfFloat(px[i + q]) || 0)), k = Math.min(9, Math.pow((c[0] + c[1] + c[2]) / 3 / 0.95, LOOK.envC));
          for (let q = 0; q < 3; q++) px[i + q] = THREE.DataUtils.toHalfFloat(Math.min(80, c[q] * k));
        }
        const t = new THREE.DataTexture(px, 512, 256, THREE.RGBAFormat, THREE.HalfFloatType);
        t.mapping = THREE.EquirectangularReflectionMapping;
        t.minFilter = t.magFilter = THREE.LinearFilter;
        t.needsUpdate = true;
        scene.environment = pm.fromEquirectangular(t).texture;
        scene.environmentRotation.set(0, LOOK.envR, 0);
        t.dispose();
        pm.dispose();
      }));
    }
    scene.environmentIntensity = LOOK.envK;
  }
  const LD = new THREE.Vector3(...LOOK.sun).normalize(); // towards the main light
  const key = new THREE.DirectionalLight(LOOK.sunC, LOOK.sunI);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 110 });
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  scene.add(key, key.target);

  function canvasTex(w, hh, draw, srgb = true) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = hh;
    draw(c.getContext('2d'), w, hh);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    texs.push(t);
    return t;
  }

  // ---------- what the shaders know about the strings and the notes ----------
  const RAD = 30.5; // the board is part of a cylinder this big round (12 inches)
  const crown = (z) => -(z * z) / (2 * RAD);
  const NS = I.n, ND = 10;
  const U = {
    uS: { value: Array.from({ length: NS }, () => new THREE.Vector4()) }, // where it's held, the finger, how far it's bent
    uP: { value: Array.from({ length: NS }, () => new THREE.Vector2(1, 0)) }, // pushed along by its neighbour
    uV: { value: Array.from({ length: NS }, (_, i) => new THREE.Vector4(0, 0, 0, I.r[i] * 1.3)) }, // swing, light, dimmed, thickness
    uC: { value: Array.from({ length: NS }, (_, i) => new THREE.Color(STRING_COLORS[i])) },
    uW: { value: 0 },
    uD: { value: Array.from({ length: ND }, () => new THREE.Vector4(0, 0, 1, 0)) },
    uE: { value: Array.from({ length: ND }, () => new THREE.Color()) },
    uSun: { value: LD },
    uSoft: { value: LOOK.soft },
  };
  const GL = `
    #define NS ${NS}
    #define ND ${ND}
    uniform vec4 uS[NS]; uniform vec2 uP[NS]; uniform vec4 uV[NS]; uniform vec3 uC[NS]; uniform float uW;
    const float LL = ${I.L.toFixed(3)};
    float spAt(float x) { return (${I.w0.toFixed(3)} + ${((I.w12 - I.w0) / (I.L / 2)).toFixed(6)} * max(x, 0.0) - 0.72) / float(NS - 1); }
    float kinkAt(float x, float xd) {
      float xx = clamp(x, 0.0, LL), a = xx / xd, b = (LL - xx) / (LL - xd);
      return max(0.0, -log(exp(-70.0 * a) + exp(-70.0 * b)) / 70.0) / (1.0 - log(2.0) / 70.0);
    }
    float strZ(int i, float x) {
      float sp = spAt(x), z = sp * float(NS - 1) * 0.5 - float(i) * sp;
      if (abs(uS[i].z) > 1e-4) z += uS[i].z * kinkAt(x, uS[i].y);
      if (abs(uP[i].y) > 1e-4) z += uP[i].y * kinkAt(x, uP[i].x);
      return z;
    }
    float strY(int i, float x, float z) {
      float s0 = 0.26, sL = 0.56, y;
      if (uS[i].x > 0.0) y = x <= uS[i].x ? mix(s0, 0.125, x / uS[i].x) : mix(0.125, sL, clamp((x - uS[i].x) / (LL - uS[i].x), 0.0, 1.0));
      else y = s0 + 0.3 * min(x, LL) / LL;
      return y - z * z / ${(2 * RAD).toFixed(1)};
    }
    // how far along the string its colour runs: all the way for a single note, a short way in a chord
    float run(int i, float x) { return uS[i].w > 0.0 ? 1.0 - smoothstep(0.0, uS[i].w, x - uS[i].x) : 1.0; }
    // how wide string i swings at x: still at the finger and the bridge, widest between
    float swing(int i, float x) {
      if (uV[i].x < 2e-4) return 0.0;
      float u = clamp((x - uS[i].x) / (LL - uS[i].x), 0.0, 1.0);
      return uV[i].x * max(0.0, sin(3.14159 * u) + 0.22 * sin(9.4248 * u) * cos(uW * 1.7 + float(i)) + 0.12 * sin(15.708 * u) * cos(uW * 2.9));
    }`;
  // on the board, frets, nut and binding: soft string shadows, dirt-dark corners, and the light notes throw
  const WORN = `
    uniform vec4 uD[ND]; uniform vec3 uE[ND]; uniform vec3 uSun; uniform float uSoft; varying vec3 vN3;
    float fretX(float k) { return LL * (1.0 - exp2(-k / 12.0)); }
    void neckLight(vec3 p, float onBoard, out float sun, out float ao, out vec3 spill) {
      sun = 1.0; ao = 1.0; spill = vec3(0.0);
      for (int i = 0; i < NS; i++) {
        float z0 = strZ(i, p.x), h = strY(i, p.x, z0) - p.y, r = uV[i].w;
        if (h > -0.05) {
          h = max(h, 0.0);
          vec2 q = p.xz + uSun.xz * (h / uSun.y);
          float d = abs(q.y - strZ(i, q.x)), s = h * uSoft + 0.010 + swing(i, q.x) * 0.8;
          sun *= 1.0 - 0.94 * min(1.0, r / s) * (1.0 - smoothstep(abs(r - s), r + s, d));
          float e = length(vec2(p.z - z0, h));
          ao *= 1.0 - 0.62 * r / max(e, r);
        }
        if (uV[i].y > 0.004) {
          float g = uV[i].y * smoothstep(-0.2, 0.6, p.x - uS[i].x) * run(i, p.x);
          float e2 = (p.z - z0) * (p.z - z0) + h * h;
          spill += uC[i] * g * 0.05 / (e2 + 0.045);
        }
      }
      for (int i = 0; i < ND; i++) {
        if (uD[i].w <= 0.0) break; // (they come packed, the empty ones last)
        vec2 o = p.xz - uD[i].xy; float d2 = dot(o, o) / (uD[i].z * uD[i].z);
        spill += uE[i] * uD[i].w * (exp(-d2 * 0.42) * 0.9 + 0.35 / (1.0 + d2 * 1.6));
      }
      if (onBoard > 0.5) {
        float n = -12.0 * log2(max(1e-3, 1.0 - max(p.x, 0.0) / LL)), k0 = floor(n);
        for (int j = 0; j < 2; j++) {
          float k = k0 + float(j);
          if (k > ${I.frets.toFixed(1)}) continue;
          float dx = p.x - fretX(k), w = k < 0.5 ? 0.02 : 0.115, hh = k < 0.5 ? 0.34 : 0.105, a = abs(dx) - w;
          ao *= 1.0 - 0.72 * exp(-max(a, 0.0) / (hh * 0.55));
          float side = -dx * sign(uSun.x), len = hh * abs(uSun.x) / uSun.y;
          if (side > 0.0) sun *= smoothstep(-0.02 - uSoft * 0.1, 0.02 + uSoft * 0.1, side - w - len);
        }
      }
    }`;
  const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`shader: ${a}`); return s.replace(a, b); };
  const patch = (mat, id, vert, frag) => {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U, mat.userData.u || {});
      sh.vertexShader = swap(swap(sh.vertexShader, '#include <common>', `#include <common>\n${vert[0]}`), '#include <begin_vertex>', `#include <begin_vertex>\n${vert[1]}`);
      sh.fragmentShader = swap(sh.fragmentShader, '#include <common>', `#include <common>\n${GL}\n${frag.head || ''}`);
      for (const [a, b] of frag.put) sh.fragmentShader = swap(sh.fragmentShader, a, `${a}\n${b}`);
    };
    mat.customProgramCacheKey = () => id;
    return mat;
  };
  const NVERT = ['varying vec3 vN3;', 'vN3 = (modelMatrix * vec4(transformed, 1.0)).xyz;'];
  const lit = (mat, id, onBoard, metal = 0, more = []) => patch(mat, id, NVERT, {
    head: WORN,
    put: [...more, ['#include <aomap_fragment>', `{
      float su, ao; vec3 sp; neckLight(vN3, ${onBoard.toFixed(1)}, su, ao, sp);
      reflectedLight.directDiffuse *= su; reflectedLight.directSpecular *= su;
      reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= mix(ao, 1.0, 0.25) * mix(1.0, su, 0.35);
      reflectedLight.directDiffuse += sp * (${metal ? 'vec3(0.20)' : 'diffuseColor.rgb * 1.5 + 0.012'});
    }`]],
  });

  // ---------- materials ----------
  const boardMap = loadTex(`${OWN}${LOOK.board}-color`, true), boardMaps = loadTex(`${OWN}${LOOK.board}-maps`, false);
  const neckMap = loadTex(LOOK.neck, true);
  neckMap.wrapS = neckMap.wrapT = THREE.MirroredRepeatWrapping;
  const metal = (c, r, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 1, roughness: r, ...o });
  const lacquer = (o) => new THREE.MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05, ...o });
  const M = {
    board: lit(new THREE.MeshPhysicalMaterial({ map: boardMap, roughnessMap: boardMaps, bumpMap: boardMaps, bumpScale: LOOK.board === 'maple' ? 0.8 : (LOOK.board === 'rose' || LOOK.board === 'birds') ? 0.9 : 1.1, roughness: 1, clearcoat: LOOK.board === 'maple' ? 0.55 : 0, clearcoatRoughness: 0.12 }), 'nv-board', 1, 0, [
      // shell inlays: the colour in each fold turns as the view moves
      ['#include <map_fragment>', `float shell = texture2D(roughnessMap, vMapUv).b;
        if (shell > 0.05) {
          vec3 V = normalize(cameraPosition - vN3); float ph = shell * 1.2 + dot(V.xz, vec2(1.6, 0.9)) + vN3.x * 0.02;
          vec3 fire = 0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.33, 0.62) + ph * 1.3));
          diffuseColor.rgb *= 0.74 + 0.5 * mix(vec3(dot(fire, vec3(0.33))), fire, ${LOOK.board === 'rose' ? '0.25' : '0.5'});${LOOK.board === 'birds' ? ' diffuseColor.rgb *= 1.35;' : ''}
        }`],
    ]),
    neck: lacquer({ map: neckMap, color: LOOK.neckC, clearcoat: 0.7, clearcoatRoughness: 0.18 }),
    bind: lit(lacquer({ color: LOOK.bind || 0xffffff, map: LOOK.bind ? null : neckMap, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.14 }), LOOK.bind ? 'nv-bind' : 'nv-bindw', 0),
    bone: lit(lacquer({ color: 0xe8dcc0, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.2 }), 'nv-bone', 0),
    fret: lit(metal(...LOOK.metal), 'nv-fret', 0, 1),
    mark: new THREE.MeshPhysicalMaterial({ color: LOOK.side, roughness: 0.3 }),
    chrome: metal(LOOK.hard[0], LOOK.hard[1]),
    nickel: metal(LOOK.hard[0], LOOK.hard[1] + 0.12),
    plastic: new THREE.MeshPhysicalMaterial({ color: LOOK.guard ? 0xefe9da : 0x0e0d0e, roughness: 0.38, clearcoat: 0.3 }),
    guard: LOOK.guard ? lacquer({ color: LOOK.guard, roughness: 0.4, clearcoat: 0.8 }) : null,
    head: LOOK.head === 0xffffff ? lacquer({ map: neckMap }) : lacquer({ color: LOOK.head, roughness: 0.3 }),
    body: null,
  };
  {
    if (LOOK.pair) { M.head.clearcoat = 0.3; M.head.roughness = 0.5; M.mark.emissive.set(LOOK.side).multiplyScalar(0.4); }
    // flame maple under a burst, black, or a plain colour; the flame turns as the view moves
    const burst = LOOK.body === 'burst', black = LOOK.body === 'black';
    const FLAME = LOOK.flame || [[0.62, 0.30, 0.055], [0.40, 0.115, 0.018], [0.085, 0.012, 0.004], [0.006, 0.003, 0.002]], V3 = (i) => `vec3(${FLAME[i].map((v) => v.toFixed(4)).join()})`;
    if (LOOK.rim) M.rim = lacquer({ color: LOOK.rim, roughness: 0.4 });
    M.body = patch(lacquer({ color: burst ? 0xffffff : black ? 0x050506 : LOOK.body, roughness: burst ? 0.38 : 0.45, clearcoatRoughness: 0.03 }), burst ? 'nv-burst' : 'nv-solid', NVERT, {
      head: `varying vec3 vN3;
        float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }`,
      put: burst ? [['#include <map_fragment>', `
        vec2 p = vN3.xz - vec2(${(I.L * (1 - Math.pow(2, -I.joint / 12)) + 24 * I.body).toFixed(2)}, 0.0);
        float r = length(p * vec2(0.046, 0.062)) + (vn(p * 0.12) - 0.5) * 0.08;
        float side = sign(p.y) , m = abs(p.y);
        float wv = p.x * 2.4 + side * m * 0.55 + 3.4 * vn(vec2(p.x * 0.22, m * 0.35)) + 1.2 * vn(vec2(p.x * 0.9, m * 1.4));
        vec3 V = normalize(cameraPosition - vN3);
        float fl = sin(wv + V.x * 5.0 * side) * (0.55 + 0.45 * vn(p * 0.4 + 7.0));
        float gr = vn(vec2(p.x * 0.7, p.y * 13.0)) - 0.5;
        vec3 c = mix(${V3(0)}, ${V3(1)}, smoothstep(0.15, 0.55, r));
        c = mix(c, ${V3(2)}, smoothstep(0.5, 0.82, r)); c = mix(c, ${V3(3)}, smoothstep(0.8, 1.0, r));
        diffuseColor.rgb = c * (1.0 + ${(LOOK.fl || 0.34).toFixed(2)} * fl + 0.14 * gr);`]] : [],
    });
  }
  // strings: the winding is a thread you can see, steel is one bright line; they light up when they sound
  const strMats = [];
  for (let s = 0; s < I.n; s++) {
    const wound = s < I.wound, pitch = wound ? [0.060, 0.052, 0.045, 0.042][s] || 0.05 : 1;
    const m = metal(wound ? 0xc9c0ae : 0xe6e8ec, wound ? 0.26 : 0.13, { transparent: true });
    strMats.push(patch(m, `nv-str${s}`, ['varying vec3 vN3; varying vec2 vT;', 'vN3 = transformed; vT = uv;'], {
      head: 'varying vec3 vN3; varying vec2 vT;',
      put: [
        ['#include <normal_fragment_maps>', `
          ${wound ? `float tw = vT.x * ${((I.L + 5) / pitch).toFixed(3)} + vT.y, wq = fract(tw) * 2.0 - 1.0, fd = 1.0 - smoothstep(0.22, 0.55, fwidth(tw));
          vec3 al = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
          normal = normalize(normal + al * wq * 0.95 * fd);
          roughnessFactor = mix(0.42, roughnessFactor, fd);
          diffuseColor.rgb *= mix(0.72, 0.48 + 0.52 * sqrt(1.0 - wq * wq), fd);` : ''}
          float sw = swing(${s}, vN3.x) / uV[${s}].w;
          diffuseColor.a *= 1.0 - smoothstep(0.25, 1.0, sw);`],
        ['#include <aomap_fragment>', `
          float dimmed = 1.0 - 0.72 * uV[${s}].z; reflectedLight.directSpecular *= dimmed; reflectedLight.indirectSpecular *= dimmed;
          float under = 0.55 + 0.45 * smoothstep(-0.9, 0.5, (vec4(normal, 0.0) * viewMatrix).y); reflectedLight.indirectSpecular *= under;
          totalEmissiveRadiance += uC[${s}] * uV[${s}].y * smoothstep(-0.1, 0.4, vN3.x - uS[${s}].x) * run(${s}, vN3.x) * 0.85;`],
      ],
    }));
  }
  // a ringing string is a blur: how much of the time it is at each place across its swing
  const blurMat = (s) => new THREE.ShaderMaterial({
    uniforms: { ...U, uBase: { value: new THREE.Color(s < I.wound ? 0xb8ad98 : 0xd8dce4).multiplyScalar(0.55 * LOOK.exp) } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `${GL}
      attribute float side; varying float vD; varying float vA; varying float vX;
      void main() {
        vec3 p = position; vA = swing(${s}, p.x); vX = p.x;
        vD = side * (vA + uV[${s}].w); p.z += vD; p.y += uV[${s}].w * 0.4;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `${GL}
      uniform vec3 uBase; varying float vD; varying float vA; varying float vX;
      float at(float t) { return asin(clamp(t / vA, -1.0, 1.0)) / 3.14159; }
      void main() {
        if (vX < uS[${s}].x || vA < 0.004) discard;
        float r = uV[${s}].w, c = at(vD + r) - at(vD - r), on = smoothstep(0.25, 1.0, vA / r);
        vec3 col = uBase * (1.0 - 0.7 * uV[${s}].z) + uC[${s}] * uV[${s}].y * run(${s}, vX) * 1.25;
        gl_FragColor = vec4(col, clamp(c * 1.25, 0.0, 1.0) * on);
      }`,
  });

  // the floor, far below and out of focus
  const floorTex = loadTex(`floor-${LOOK.floor}`, true);
  {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(320, 200), new THREE.MeshBasicMaterial({ map: floorTex, toneMapped: false, color: new THREE.Color(LOOK.floorK, LOOK.floorK, LOOK.floorK) }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(8, -105, -40);
    scene.add(m);
  }
  scene.background = new THREE.Color(0x020102);

  // ---------- geometry helpers ----------
  // neck space: x runs from the nut (0) to the bridge saddles (L), y is up (fretboard top at 0),
  // z runs across: the low string's edge (+z) faces the player
  const shapeOf = (pts) => {
    const s = new THREE.Shape();
    pts.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)));
    s.closePath();
    return s;
  };
  const mesh = (g, mat, cast = true) => {
    const m = new THREE.Mesh(g, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  // a flat piece cut from a shape (in x and z), top face at y = top
  function slab(shape, depth, mat, top, bevel = 0) {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 8, curveSegments: 64 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, top - depth - bevel, 0);
    return mesh(g, mat);
  }
  function rrect(w, d, r) {
    const s = new THREE.Shape(), x = -w / 2, y = -d / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + d - r);
    s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
    s.lineTo(x + r, y + d);
    s.quadraticCurveTo(x, y + d, x, y + d - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }
  // a box with rounded corners and softened top edges, centred on (x, y, z)
  function rbox(sx, sy, szz, mat, x, y, z, r = 0.2) {
    r = Math.min(r, sx / 2 - 0.01, szz / 2 - 0.01, sy / 2 - 0.01);
    const b = r * 0.6;
    const g = new THREE.ExtrudeGeometry(rrect(sx - 2 * b, szz - 2 * b, Math.max(0.01, r - b)), { depth: Math.max(0.01, sy - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 5, curveSegments: 10 });
    g.rotateX(-Math.PI / 2);
    g.computeBoundingBox();
    g.translate(0, -(g.boundingBox.max.y + g.boundingBox.min.y) / 2, 0);
    const m = mesh(g, mat);
    m.position.set(x, y, z);
    return m;
  }
  function cyl(r, len, mat, x, y, z, axis, seg = 32, r2 = r) {
    const g = new THREE.CylinderGeometry(r2, r, len, seg);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    const m = mesh(g, mat);
    m.position.set(x, y, z);
    return m;
  }
  // a skin over a grid of points: at(u, v) gives [x, y, z], uv(u, v) where the picture goes
  function skin(NU, NV, at, mat, uv = null, flip = false, cast = true) {
    const pos = [], uvs = [], idx = [];
    for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) {
      const p = at(i / NU, j / NV);
      pos.push(...p);
      uvs.push(...(uv ? uv(p, i / NU, j / NV) : [i / NU, j / NV]));
    }
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j, b = a + NV + 1;
      if (flip) idx.push(a, b, a + 1, a + 1, b, b + 1);
      else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return mesh(g, mat, cast);
  }

  // string geometry: low string at +z, toward the player
  const spAt = (x) => (wAt(Math.max(0, x)) - 0.72) / (I.n - 1);
  const sz = (s, x) => {
    const sp = spAt(x);
    return (sp * (I.n - 1)) / 2 - s * sp;
  };
  const sh = (x) => 0.26 + (0.3 * Math.min(x, I.L)) / I.L;
  const dotX = (fr) => (fr <= 0.001 ? -0.75 : fx(fr) - 0.4 * (fx(fr) - fx(fr - 1)));
  const dirOf = (s) => (s >= I.n / 2 ? 1 : -1); // treble strings bend toward the low strings, low strings away
  // a string's tube: points along it, a ring of points round each; reshaped in place by shapeTube
  const TUBE_SEG = 240, TUBE_RAD = 14;
  const RING_SIN = Float32Array.from({ length: TUBE_RAD + 1 }, (_, j) => Math.sin((j / TUBE_RAD) * Math.PI * 2));
  const RING_COS = Float32Array.from({ length: TUBE_RAD + 1 }, (_, j) => -Math.cos((j / TUBE_RAD) * Math.PI * 2));
  const tubePts = new Float32Array((TUBE_SEG + 1) * 3), _tp = new THREE.Vector3();
  function shapeTube(geo, f, a, b, rad) {
    for (let i = 0; i <= TUBE_SEG; i++) {
      f(a + ((b - a) * i) / TUBE_SEG, _tp);
      tubePts[i * 3] = _tp.x;
      tubePts[i * 3 + 1] = _tp.y;
      tubePts[i * 3 + 2] = _tp.z;
    }
    const P = geo.attributes.position.array, Nn = geo.attributes.normal.array;
    for (let i = 0; i <= TUBE_SEG; i++) {
      const i0 = Math.max(0, i - 1) * 3, i1 = Math.min(TUBE_SEG, i + 1) * 3;
      let tx = tubePts[i1] - tubePts[i0], ty = tubePts[i1 + 1] - tubePts[i0 + 1], tz = tubePts[i1 + 2] - tubePts[i0 + 2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      // the ring's sides: N = up × T, B = T × N (the string runs along the neck, never straight up)
      const nl = Math.hypot(tz, tx) || 1, nx = tz / nl, nz = -tx / nl;
      const bx = ty * nz, by = tz * nx - tx * nz, bz = -ty * nx;
      const px = tubePts[i * 3], py = tubePts[i * 3 + 1], pz = tubePts[i * 3 + 2];
      for (let j = 0; j <= TUBE_RAD; j++) {
        const k = (i * (TUBE_RAD + 1) + j) * 3, c = RING_COS[j], sn = RING_SIN[j];
        const ox = c * nx + sn * bx, oy = sn * by, oz = c * nz + sn * bz;
        Nn[k] = ox;
        Nn[k + 1] = oy;
        Nn[k + 2] = oz;
        P[k] = px + rad * ox;
        P[k + 1] = py + rad * oy;
        P[k + 2] = pz + rad * oz;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
  }
  class SCurve extends THREE.Curve {
    constructor(f, a, b) {
      super();
      this.f = f;
      this.a = a;
      this.b = b;
    }
    getPoint(t, o = new THREE.Vector3()) {
      return this.f(this.a + (this.b - this.a) * t, o);
    }
  }
  const group = new THREE.Group();
  scene.add(group);
  const ribbons = [];
  function build() {
    const w0 = I.w0, we = wAt(xe), L = I.L, n = I.n, HALF = Math.PI / 2;
    const wb = we + 0.4, bw = 0.12; // the binding's width
    // the board: a slice of a cylinder, its picture laid flat over it
    skin(160, 24, (u, v) => { const x = xe * u, z = (v - 0.5) * wAt(x); return [x, crown(z), z]; }, M.board, (p) => [p[0] / FULL, 0.5 - p[2] / (wAt(FULL) + 0.4)]);
    // its edges: rounded over, bound in cream or the neck's own wood
    const EDGE = [[0, 0], [0.45, 0], [0.75, -0.012], [0.93, -0.045], [1, -0.1], [1, -0.3], [1, -0.56]];
    for (const sg of [1, -1]) skin(80, EDGE.length - 1, (u, v) => {
      const e = EDGE[Math.round(v * (EDGE.length - 1))], x = -0.02 + (xe + 0.02) * u, z = wAt(x) / 2;
      return [x, crown(z) + e[1], sg * (z + bw * e[0])];
    }, M.bind, (p) => [p[0] / 40, 0.5 + p[1] * 0.35 + p[2] * 0.08], sg < 0);
    // the back of the neck: a rounded C, a little deeper toward the body
    const x0 = -3.4, x1 = xe + 6;
    skin(80, 40, (u, v) => {
      const x = x0 + (x1 - x0) * (u * u * 0.35 + u * 0.65), back = Math.max(0, Math.min(1, -x / 3)), hw = wAt(Math.max(0, Math.min(x, xe))) / 2 + bw - 0.05 * back, D = (1.65 + 0.45 * Math.min(1, Math.max(0, x) / (L * 0.55))) * (1 - 0.42 * back * back * (3 - 2 * back)), th = Math.PI * v;
      return [x, -0.5 - 0.14 * Math.min(1, back * 6) - D * Math.pow(Math.sin(th), 0.62), hw * Math.sign(Math.cos(th)) * Math.pow(Math.abs(Math.cos(th)), 0.9)];
    }, M.neck, (p, u, v) => [p[0] / 40, v * 0.8]);
    // side dots on the edge the player looks at
    for (const k of [3, 5, 7, 9, 12, 15, 17, 19, 21, 24].filter((q) => q <= I.frets)) {
      const x = (fx(k - 1) + fx(k)) / 2;
      for (const dx of k % 12 === 0 ? [-0.3, 0.3] : [0]) cyl(0.1, 0.01, M.mark, x + dx, crown(wAt(x) / 2) - 0.24, wAt(x) / 2 + bw + 0.001, 'z', 24).receiveShadow = false;
    }
    // fret wire: a crown over the board's curve, its ends filed at a slant
    for (let k = 1; k <= I.frets; k++) {
      const X = fx(k), hw = wAt(X) / 2 - 0.02 + (LOOK.bind && !LOOK.over ? 0 : bw * 0.7), W2 = 0.125, HH = 0.112;
      skin(12, 64, (u, v) => {
        const z = (v * 2 - 1) * hw, end = Math.min(1, (hw - Math.abs(z)) / 0.09), th = Math.PI * u, e = Math.sin(HALF * Math.max(0.0, end));
        return [X - Math.cos(th) * W2 * (0.75 + 0.25 * e), crown(z) - 0.012 + HH * Math.pow(Math.sin(th), 0.85) * (0.12 + 0.88 * e), z];
      }, M.fret, null, false);
    }
    // the bone nut, rounded over, with the strings sitting down in it
    skin(20, 40, (u, v) => {
      const z = (v - 0.5) * (w0 + bw * 2), P = [[0.012, -0.5], [0.012, 0.18], [0, 0.262], [-0.06, 0.292], [-0.2, 0.28], [-0.34, 0.235], [-0.42, 0.13], [-0.43, -0.7]];
      const f = u * (P.length - 1), i = Math.min(P.length - 2, Math.floor(f)), t = f - i, end = Math.min(1, (0.5 - Math.abs(v - 0.5)) / 0.02);
      return [P[i][0] + (P[i + 1][0] - P[i][0]) * t, P[i][1] + (P[i + 1][1] - P[i][1]) * t + crown(z) - (1 - end) * 0.05, z];
    }, M.bone, null, true);

    if (CAP) {
      // the capo: a rubber pad pressed on the strings just behind its fret, and a copper bar over it
      const x = fx(CAP) - Math.min(1.05, 0.36 * (fx(CAP) - fx(CAP - 1))), w = wAt(x) + bw * 2, y = sh(x);
      rbox(0.95, 0.42, w + 0.3, M.plastic, x, y + 0.14, 0, 0.16);
      rbox(0.78, 0.5, w + 1.1, metal(0xe07a3c, 0.24), x, y + 0.56, 0.1, 0.22);
      rbox(0.7, 1.5, 0.34, metal(0xe07a3c, 0.24), x, y - 0.1, w / 2 + 0.5, 0.14);
    }

    // the headstock: the strings run straight to their posts, six (or four) in a line
    const six = n === 6, gap = six ? 2.5 : 3.6, first = six ? 4.1 : 5.4, HT = -0.62;
    const pair = six && !!LOOK.pair, out = (s) => (pair && s > 2 ? -1 : 1);
    const post = (s) => pair ? [-(4.6 + (s > 2 ? 5 - s : s) * 3.5), sz(s, 0) + out(s) * 0.12] : [-(first + s * gap), sz(s, 0) * 1.0 + (six ? 0.02 : 0.05) * s];
    const lastX = -(first + (n - 1) * gap);
    const hd = new THREE.Shape(), Pt = (x, z) => [x, -z];
    const zA = post(0)[1] + 1.25, zB = post(n - 1)[1] + 1.25;
    hd.moveTo(...Pt(0, -w0 / 2 + 0.7));
    hd.lineTo(...Pt(-0.9, -w0 / 2 + 0.6));
    hd.bezierCurveTo(...Pt(-1.5, -w0 / 2 - 0.1), ...Pt(-2.1, -w0 / 2 - 0.35), ...Pt(-3.1, -w0 / 2 - 1.55));
    hd.bezierCurveTo(...Pt(-4.6, -w0 / 2 - 2.9), ...Pt(-7.2, -w0 / 2 - 2.6), ...Pt(-9.4, -w0 / 2 - 1.95));
    hd.bezierCurveTo(...Pt(-12, -w0 / 2 - 1.3), ...Pt(lastX + 1.2, -w0 / 2 - 1.5), ...Pt(lastX - 0.6, -w0 / 2 - 2.0));
    hd.bezierCurveTo(...Pt(lastX - 3.2, -w0 / 2 - 2.6), ...Pt(lastX - 4.6, zB - 2.4), ...Pt(lastX - 2.6, zB - 0.3));
    hd.bezierCurveTo(...Pt(lastX - 2.0, zB + 0.25), ...Pt(lastX - 1.2, zB + 0.2), ...Pt(lastX, zB));
    hd.lineTo(...Pt(-first, zA));
    hd.bezierCurveTo(...Pt(-first + 1.6, zA + 0.3), ...Pt(-2.0, w0 / 2 + 0.75), ...Pt(-1.6, w0 / 2 + 0.25));
    hd.bezierCurveTo(...Pt(-1.4, w0 / 2), ...Pt(-1.2, w0 / 2 - 0.4), ...Pt(-0.9, w0 / 2 - 0.6));
    hd.lineTo(...Pt(0, w0 / 2 - 0.7));
    if (pair) {
      // ours: a waist, two shoulders and a wave at the tip
      const h = new THREE.Shape(), w = w0 / 2;
      h.moveTo(...Pt(0, -w + 0.7)); h.lineTo(...Pt(-0.9, -w + 0.6));
      h.bezierCurveTo(...Pt(-1.5, -w - 0.1), ...Pt(-1.9, -w - 0.2), ...Pt(-2.5, -w - 0.8));
      h.bezierCurveTo(...Pt(-3.2, -w - 1.5), ...Pt(-4.2, -w - 1.45), ...Pt(-5.4, -w - 1.3));
      h.bezierCurveTo(...Pt(-8.4, -w - 0.85), ...Pt(-11, -w - 0.6), ...Pt(-13.2, -w - 1.0));
      h.bezierCurveTo(...Pt(-14.8, -w - 1.2), ...Pt(-15.8, -w - 0.4), ...Pt(-15.2, -w + 0.7));
      h.bezierCurveTo(...Pt(-14.4, 0), ...Pt(-14.2, 0.9), ...Pt(-14.9, w - 0.3));
      h.bezierCurveTo(...Pt(-15.4, w + 0.7), ...Pt(-14.4, w + 1.1), ...Pt(-13.0, w + 0.9));
      h.bezierCurveTo(...Pt(-11, w + 0.6), ...Pt(-8.4, w + 0.85), ...Pt(-5.4, w + 1.3));
      h.bezierCurveTo(...Pt(-4.2, w + 1.45), ...Pt(-3.2, w + 1.5), ...Pt(-2.5, w + 0.8));
      h.bezierCurveTo(...Pt(-1.9, w + 0.2), ...Pt(-1.5, w + 0.1), ...Pt(-0.9, w - 0.6));
      h.lineTo(...Pt(0, w - 0.7));
      hd.curves = h.curves; hd.currentPoint.copy(h.currentPoint);
      rbox(3.0, 0.1, 1.5, M.plastic, -2.7, HT + 0.05, 0, 0.05);
    }
    const headM = slab(hd, 0.95, M.head, HT, 0.12);
    skin(8, 2, (u, v) => [-0.3 - 2.4 * u, HT - 0.008 - 0.02 * u, (v - 0.5) * (w0 + bw * 2 - 0.06 * u)], M.head, null, true);
    if (M.head.map) { const u = headM.geometry.attributes.uv, p = headM.geometry.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) / 40, 0.3 + p.getZ(i) * 0.06); }
    // the name on it
    const name = canvasTex(1024, 256, (g, w, hh) => { g.font = 'italic 900 170px Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = LOOK.logo; g.fillText('Stagehand', w / 2, hh / 2, w - 40); });
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 2.1), new THREE.MeshPhysicalMaterial({ map: name, transparent: true, metalness: LOOK.guard ? 0 : 0.85, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }));
    tag.rotation.set(-HALF, 0, 0.09);
    tag.position.set(-9.2, HT + 0.004, -w0 / 2 - 0.35);
    if (pair) { tag.scale.setScalar(0.78); tag.rotation.z = 0.12; tag.position.set(-8.6, HT + 0.004, 0); }
    tag.receiveShadow = true;
    group.add(tag);
    for (let s = 0; s < n; s++) {
      const [px, pz] = post(s), k = six ? 1 : 1.45, sr = I.r[s] * 1.35, mat = strMats[s];
      cyl(0.5 * k, 0.1, M.chrome, px, HT + 0.05, pz, 'y', 6 * 8, 0.44 * k);
      cyl(0.36 * k, 0.12, M.chrome, px, HT + 0.15, pz, 'y', 40, 0.3 * k);
      cyl(0.2 * k, 0.95, M.chrome, px, HT + 0.5, pz, 'y', 32);
      cyl(0.23 * k, 0.06, M.chrome, px, HT + 0.98, pz, 'y', 32, 0.17 * k);
      cyl(0.09 * k, 0.012, M.plastic, px, HT + 1.012, pz, 'y', 24);
      const kz = pair ? out(s) * (w0 / 2 + 1.55) : pz + 3.0;
      cyl(0.15 * k, pair ? Math.abs(kz - pz) : 2.1, M.chrome, px, HT - 0.75, pair ? (pz + kz) / 2 : pz + 1.5, 'z', 20);
      const key_ = rbox(1.15 * k, 0.42, 1.25 * k, M.chrome, px, HT - 0.75, kz, 0.2);
      key_.rotation.x = 0.15 * (s % 3) - 0.1;
      // the string over the nut, down to its post, and three turns round it
      const turns = s < I.wound ? 2.6 : 4.2, pr = 0.2 * k + sr, yb = HT + 0.72, y0 = yb - turns * sr * 2.1, pts = [new THREE.Vector3(-0.02, sh(0) + crown(sz(s, 0)), sz(s, 0)), new THREE.Vector3(-0.34, sh(0) + crown(sz(s, 0)) - 0.03, sz(s, 0))];
      const tz = pz + pr * out(s); // it goes on at the player's side of the post
      for (let i = 1; i < 6; i++) pts.push(new THREE.Vector3(-0.34 + (px + 0.34) * (i / 6), sh(0) - 0.03 + (yb - sh(0)) * (i / 6), sz(s, 0) + (tz - sz(s, 0)) * (i / 6)));
      for (let i = 0; i <= turns * 14; i++) { const a = HALF - (i / 14) * Math.PI * 2 * -1; pts.push(new THREE.Vector3(px + Math.cos(a) * pr, yb - (i / (turns * 14)) * (yb - y0), pz + Math.sin(a) * pr * out(s))); }
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 260, sr, 8);
      const m = mesh(g, s < I.wound ? M.nickel : M.chrome);
      m.receiveShadow = false;
      void mat;
    }

    // the body: carved top, glued in at the heel
    const j = fx(I.joint), kk = I.body, P = (x, y) => [j + x * kk, -y * kk];
    const bs = new THREE.Shape();
    bs.moveTo(...P(0, 3.4));
    bs.bezierCurveTo(...P(-4, 7), ...P(-2, 14.5), ...P(7, 15.6));
    bs.bezierCurveTo(...P(14, 16.6), ...P(17, 13), ...P(21, 14));
    bs.bezierCurveTo(...P(30, 16.8), ...P(43, 17.2), ...P(43, 0));
    bs.bezierCurveTo(...P(43, -17.2), ...P(30, -16.6), ...P(21, -14));
    bs.bezierCurveTo(...P(16.5, -12.6), ...P(13, -15), ...P(7, -14.2));
    bs.bezierCurveTo(...P(3, -13.6), ...P(1.2, -10), ...P(2.6, -6));
    bs.bezierCurveTo(...P(3.4, -4), ...P(1.2, -3.4), ...P(0, -3.4));
    const cx = j + 21 * kk, bp = bs.getPoints(64).map((p) => new THREE.Vector2(cx + (p.x - cx) * 1.018, p.y * 1.018));
    if (LOOK.bind) slab(new THREE.Shape(bp), 4.3, M.rim || M.bind, -1.6, 0);
    slab(bs, 4.4, M.body, -1.42, 0.62);
    if (M.guard) {
      const gd = new THREE.Shape();
      gd.moveTo(...P(xe - j - 1.5, 3.0));
      gd.bezierCurveTo(...P(1.5, 6), ...P(1, 11.5), ...P(7, 12.6));
      gd.bezierCurveTo(...P(14, 13.6), ...P(18, 10), ...P(26, 9.6));
      gd.bezierCurveTo(...P(29, 8), ...P(27, 3), ...P(26, 0));
      gd.bezierCurveTo(...P(25, -5), ...P(20, -7), ...P(14, -9));
      gd.bezierCurveTo(...P(9, -10.5), ...P(3, -9), ...P(4, -5));
      gd.lineTo(...P(xe - j - 1.5, -3.0));
      slab(gd, 0.16, M.guard, -1.24, 0.03);
    }
    // the pickups: two in their covers, or three slim ones
    const ps = M.guard ? [xe + 2.4, xe + 7.2, L - 4.4] : n === 6 ? [xe + 3.2, L - 5.2] : [L - 17, L - 9];
    for (const px of ps) {
      const sp = spAt(px), zl = sp * (n - 1) + 2.4;
      if (M.guard) rbox(1.9, 0.75, zl + 0.6, M.plastic, px, -0.9, 0, 0.9);
      else { rbox(5.2, 0.5, zl + 1.4, M.plastic, px, -1.05, 0, 0.5); if (LOOK.open) for (const d of [-1, 1]) rbox(1.92, 0.5, zl, M.plastic, px + d * 1.0, -0.62, 0, 0.7); else rbox(4.1, 0.5, zl, M.chrome, px, -0.62, 0, 0.3); }
      for (let s = 0; s < n; s++) cyl(M.guard ? 0.24 : 0.2, 0.1, M.nickel, px - (M.guard ? 0 : 1.0), M.guard ? -0.5 : -0.33, sz(s, px), 'y', 24, M.guard ? 0.22 : 0.17);
      if (LOOK.open) for (let s = 0; s < n; s++) cyl(0.2, 0.06, M.nickel, px + 1.0, -0.355, sz(s, px), 'y', 24, 0.19);
    }
    const zb = spAt(L) * (n - 1) + 2.4;
    rbox(1.05, 0.7, zb, M.chrome, L + 0.35, -0.68, 0, 0.2);
    for (let s = 0; s < n; s++) rbox(0.78, 0.46, spAt(L) * 0.8, M.chrome, L, -0.1, sz(s, L), 0.12);
    for (const zz of [-1, 1]) cyl(0.3, 1.25, M.chrome, L + 0.35, -0.62, zz * (zb / 2 + 0.4), 'y');
    rbox(1.5, 1.0, zb + 1.2, M.chrome, L + 5.2, -0.9, 0, 0.42);
    for (const zz of [-1, 1]) cyl(0.42, 0.9, M.chrome, L + 5.2, -1.1, zz * (zb / 2 + 0.85), 'y');

    // the strings are made once and reshaped in place each picture (they bend and ring)
    for (let s = 0; s < n; s++) {
      const m = new THREE.Mesh(new THREE.TubeGeometry(new SCurve(stringFn(s, null), 0, L + 5), TUBE_SEG, I.r[s] * 1.3, TUBE_RAD), strMats[s]);
      m.frustumCulled = false; // (it moves; its first bounds would go stale)
      m.renderOrder = 2;
      group.add(m);
      // the blur of a ringing one: a flat ribbon along it
      const g = new THREE.BufferGeometry(), N = TUBE_SEG + 1, side = new Float32Array(N * 2), idx = [];
      for (let i = 0; i < N; i++) { side[i * 2] = -1; side[i * 2 + 1] = 1; if (i < N - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
      g.setAttribute('side', new THREE.BufferAttribute(side, 1));
      g.setIndex(idx);
      const r = new THREE.Mesh(g, blurMat(s));
      r.frustumCulled = false;
      r.renderOrder = 3;
      group.add(r);
      ribbons.push(r);
      strings.push({ m, key: '-' });
    }
  }

  // ---------- note state ----------
  const ease = (u) => u * u * (3 - 2 * u);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function nFret(n, now) {
    if (n.slide == null) return n.f;
    return n.f + (n.slide - n.f) * ease(clamp((now - n.t - 0.1 * n.d) / (0.7 * n.d), 0, 1));
  }
  // the bend in semitones (without vibrato), and with vibrato
  function bendOnly(n, now) {
    const u = now - n.t, p = n.bend;
    let b = 0;
    if (p) {
      if (u <= p[0][0]) b = p[0][1];
      else if (u >= p[p.length - 1][0]) b = p[p.length - 1][1];
      else
        for (let i = 1; i < p.length; i++)
          if (u < p[i][0]) {
            b = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * ease((u - p[i - 1][0]) / (p[i][0] - p[i - 1][0]));
            break;
          }
    }
    return b;
  }
  function nBend(n, now) {
    let b = bendOnly(n, now);
    const u = now - n.t;
    // vibrato: a plain note is pushed and let back; a bent one sags a little and comes back up to its pitch
    if (n.vib && u > 0.25) b += (b > 0.3 ? -0.45 : 0.4) * (0.5 - 0.5 * Math.cos((u - 0.25) * Math.PI * 7)) * clamp((u - 0.25) / 0.4, 0, 1);
    return b;
  }
  // a string's shape: pressed down onto its fret, pushed sideways by a bend
  const KB = 70; // how tight the corner at the finger is
  // 0 at the nut and the bridge, 1 at the finger, straight in between
  const kink = (x, xd) => {
    const xx = clamp(x, 0, I.L), a = xx / xd, b = (I.L - xx) / (I.L - xd);
    return Math.max(0, -Math.log(Math.exp(-KB * a) + Math.exp(-KB * b)) / KB) / (1 - Math.log(2) / KB);
  };
  function stringFn(s, st) {
    const L = I.L;
    return (x, o) => {
      let y = sh(x), z = sz(s, x);
      if (st && st.fr > 0) {
        const xF = fx(st.fr), yF = 0.125;
        y = x <= xF ? sh(0) + (yF - sh(0)) * (x / xF) : yF + (sh(L) - yF) * clamp((x - xF) / (L - xF), 0, 1);
        if (st.off) z += st.off * kink(x, dotX(st.fr));
      }
      // carried along by the string being bent next to it, and held down a little by the fingertip
      if (st && st.push) {
        const q = kink(x, st.push.x);
        z += st.push.z * q;
        if (!(st.fr > 0)) y -= Math.max(0, y - 0.15) * q * clamp(Math.abs(st.push.z) / 0.25, 0, 1);
      }
      y += crown(z);
      if (x > L) y -= (x - L) * 0.12 + (st && st.fr > 0 ? 0 : 0);
      return o.set(x, y, z);
    };
  }

  // A bent string can't pass through the ones beside it: the finger carries them along, bunched up in front of it.
  // held: what is pressed on each string ({ fr, off }, or null); gives back the same with each neighbour's push
  const BUNCH = 0.27; // how close two strings get under a fingertip, middle to middle
  function carry(held) {
    const o = held.map((h) => (h ? h.off : 0)), by = Array(I.n).fill(0);
    const go = (from, to) => {
      // from the bent string outward, each one only as far as it has to
      const dir = to < from ? 1 : -1, x = by[from] || (held[from] && held[from].off ? dotX(held[from].fr) : 0);
      if (!x || o[from] * dir <= 0) return;
      const need = o[from] * dir + BUNCH - spAt(x);
      if (need > o[to] * dir) { o[to] = need * dir; by[to] = x; }
    };
    for (let s = I.n - 1; s > 0; s--) go(s, s - 1);
    for (let s = 0; s < I.n - 1; s++) go(s, s + 1);
    return held.map((h, s) => (by[s] ? { fr: 0, off: 0, ...h, push: { x: by[s], z: o[s] - (h ? h.off : 0) } } : h));
  }

  // ---------- tab strip ----------
  const ROWS = (n) => Array.from({ length: n }, (_, i) => n - 1 - i); // high string on top, as tab is written
  function drawTab(now) {
    const d = Math.min(2, devicePixelRatio || 1), w = tabC.clientWidth, hh = tabC.clientHeight;
    if (!w || !hh) return;
    if (tabC.width !== Math.round(w * d) || tabC.height !== Math.round(hh * d)) {
      tabC.width = Math.round(w * d);
      tabC.height = Math.round(hh * d);
    }
    tc.setTransform(d, 0, 0, d, 0, 0);
    tc.clearRect(0, 0, w, hh);
    const n = I.n, top = 22, gap = (hh - 38) / (n - 1), px = Math.round(w * 0.24), ppb = clamp(w / 8, 90, 200), fs = clamp(gap * 0.82, 11, 17);
    // string lines in their colours, names at the left
    tc.font = TAB_FONT(700, 11);
    tc.textAlign = 'center';
    tc.textBaseline = 'middle';
    ROWS(n).forEach((s, i) => {
      const y = top + i * gap;
      tc.fillStyle = STRING_COLORS[s];
      tc.fillText(I.names[s], 16, y);
      tc.strokeStyle = STRING_COLORS[s] + '38';
      tc.lineWidth = 1;
      tc.beginPath();
      tc.moveTo(30, y + 0.5);
      tc.lineTo(w, y + 0.5);
      tc.stroke();
    });
    // the "now" line with a soft glow behind it
    const gl = tc.createLinearGradient(px - 40, 0, px + 4, 0);
    gl.addColorStop(0, 'rgba(255,255,255,0)');
    gl.addColorStop(1, 'rgba(255,255,255,.07)');
    tc.fillStyle = gl;
    tc.fillRect(px - 40, 4, 44, hh - 8);
    tc.fillStyle = 'rgba(255,255,255,.85)';
    tc.fillRect(px - 1, 6, 2, hh - 12);
    for (const nt of near(now - 2, now + (w - px) / ppb + 1)) {
      const x = px + (nt.t - now) * ppb;
      if (x < 34 || x > w + 30) continue;
      const y = top + (n - 1 - nt.s) * gap, act = now >= nt.t && now < nt.t + nt.d, past = nt.t + nt.d <= now;
      const col = STRING_COLORS[nt.s];
      // how long it rings: a faint bar in its colour
      const len = Math.max(0, nt.d * ppb - 6);
      if (len > 14) {
        tc.fillStyle = col + (past ? '22' : '44');
        tc.fillRect(x, y - 2, len, 4);
      }
      const t = String(nt.f);
      tc.font = TAB_FONT(800, fs);
      const bw = Math.max(fs * 1.25, tc.measureText(t).width + 10), bh = fs * 1.3;
      tc.globalAlpha = past ? 0.35 : 1;
      tc.fillStyle = act ? col : '#121117';
      tc.beginPath();
      tc.roundRect(x - bw / 2, y - bh / 2, bw, bh, bh / 2.6);
      tc.fill();
      tc.lineWidth = 1.5;
      tc.strokeStyle = col;
      tc.stroke();
      tc.fillStyle = act ? '#0b0a0e' : '#fff';
      tc.fillText(t, x, y + 1);
      tc.strokeStyle = col;
      tc.fillStyle = col;
      tc.lineWidth = 1.6;
      tc.font = TAB_FONT(800, fs * 0.62);
      const ex = x + bw / 2 + 3;
      if (nt.bend) {
        const P = nt.bend, up = P[0][1] < P[P.length - 1][1] || P[0][1] === 0, amt = Math.max(...P.map((b) => b[1]));
        tc.beginPath();
        tc.moveTo(ex, y);
        tc.quadraticCurveTo(ex + 9, y, ex + 9, y - gap * 0.75);
        tc.stroke();
        tc.beginPath();
        tc.moveTo(ex + 5, y - gap * 0.55);
        tc.lineTo(ex + 9, y - gap * 0.8);
        tc.lineTo(ex + 13, y - gap * 0.55);
        tc.stroke();
        tc.fillText(up ? ampName(amt) : 'rel', ex + 9, y - gap * 1.0);
      }
      if (nt.slide != null) {
        const dn = nt.slide < nt.f;
        tc.beginPath();
        tc.moveTo(ex, y + (dn ? -4 : 4));
        tc.lineTo(ex + 14, y + (dn ? 4 : -4));
        tc.stroke();
        tc.fillText(String(nt.slide), ex + 22, y);
      }
      if (nt.vib) {
        tc.beginPath();
        for (let i = 0; i <= 14; i++) tc.lineTo(x - 10 + i * 1.5, y - bh * 0.78 + Math.sin(i * 1.5) * 1.8);
        tc.stroke();
      }
      if (nt.tech) tc.fillText(nt.tech === 'H' ? 'h' : 'p', x - bw / 2 - 6, y - bh * 0.55);
      tc.globalAlpha = 1;
    }
    // fade out at both ends
    const fl = tc.createLinearGradient(30, 0, 70, 0);
    fl.addColorStop(0, '#0a0a0f');
    fl.addColorStop(1, 'rgba(10,10,15,0)');
    tc.fillStyle = fl;
    tc.fillRect(30, 0, 40, hh);
    const fr2 = tc.createLinearGradient(w - 60, 0, w, 0);
    fr2.addColorStop(0, 'rgba(10,10,15,0)');
    fr2.addColorStop(1, '#0a0a0f');
    tc.fillStyle = fr2;
    tc.fillRect(w - 60, 0, 60, hh);
  }

  const ampName = (a) => (a >= 3 ? '1½' : a >= 2 ? 'full' : '½');

  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), v3 = new THREE.Vector3();
  // the key light moves with the camera in steps of one shadow pixel, so shadows never shimmer
  const LR = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), LD).normalize();
  const LU = new THREE.Vector3().crossVectors(LD, LR);
  const TEX = 30 / 2048;
  function placeKey(x) {
    const p = _a.set(x, 0, 0), u = Math.round(p.dot(LR) / TEX) * TEX, v = Math.round(p.dot(LU) / TEX) * TEX, w = p.dot(LD);
    key.target.position.copy(LR).multiplyScalar(u).addScaledVector(LU, v).addScaledVector(LD, w);
    key.position.copy(key.target.position).addScaledVector(LD, 42);
  }

  // ---------- what goes on top of the neck: dots, words and the card ----------
  const ov = h('canvas', { style: 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none' });
  const og = ov.getContext('2d');
  stageEl.append(ov);
  const jumps = [];
  let groups, singles, maxSus = 0, G;
  let dpr = 1; // real pixels to one of the overlay's own (screen density times the window's size)

  // every strum of a chord: its time, name, fret and finger on each string (-1: not played)
  function chordGroups() {
    const out = [];
    for (let i = 0; i < data.notes.length; ) {
      let j = i + 1;
      while (j < data.notes.length && Math.abs(data.notes[j].t - data.notes[i].t) < 1e-6) j++;
      if (j - i > 1) {
        const ns = data.notes.slice(i, j), frets = Array(I.n).fill(-1), fingers = Array(I.n).fill(0);
        for (const n of ns) { frets[n.s] = n.f; fingers[n.s] = n.gf; }
        const name = (ns.find((n) => n.chord) || {}).chord || '';
        out.push({ t: ns[0].t, end: ns[0].t + Math.max(...ns.map((n) => n.d)), name, frets, fingers, key: name + frets.join(), raws: ns });
      }
      i = j;
    }
    return out;
  }
  // notes of one finger on one fret across two or more strings are one barre
  function barres(c) {
    const by = {};
    c.frets.forEach((f, s) => { if (f > 0 && c.fingers[s]) (by[`${c.fingers[s]}:${f}`] || (by[`${c.fingers[s]}:${f}`] = [])).push(s); });
    return Object.entries(by).filter(([, l]) => l.length > 1).map(([k, l]) => ({ finger: +k.split(':')[0], f: +k.split(':')[1], lo: Math.min(...l), hi: Math.max(...l), strings: l }));
  }

  const boxNum = (c, s) => (dots === 'fret' ? c.frets[s] : c.fingers[s] || c.frets[s]); // in the card's chord box
  const chordNum = (c, s) => (dots === 'plain' ? '' : boxNum(c, s)); // on the neck

  // a chord diagram: low string left, nut or "5fr", dots in string colours with finger or fret numbers, o and x
  function diagram(g, c, x, y, w, hh, o = {}) {
    const n = I.n, fr = c.frets.filter((f) => f > 0), max = Math.max(...fr, 1), base = max <= 4 ? 1 : Math.min(...fr);
    const rows = Math.max(4, max - base + 1), sx = w / (n - 1), top = y + sx * 0.95, sy = (hh - sx * 0.95) / rows;
    const ink = o.ink || '#f4efe4';
    g.save();
    g.lineCap = 'round';
    g.strokeStyle = o.line || 'rgba(244,239,228,.5)';
    g.lineWidth = Math.max(1, sx * 0.07);
    for (let s = 0; s < n; s++) { g.beginPath(); g.moveTo(x + s * sx, top); g.lineTo(x + s * sx, top + rows * sy); g.stroke(); }
    for (let r = 0; r <= rows; r++) { g.beginPath(); g.moveTo(x, top + r * sy); g.lineTo(x + w, top + r * sy); g.stroke(); }
    if (base === 1) { g.fillStyle = c.capo ? '#d9692c' : ink; g.fillRect(x - 1, top - sx * 0.24, w + 2, sx * 0.26); }
    else if (!o.noBase) { g.fillStyle = ink; g.font = F(Math.min(22, sx * 0.82), 800); g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(`${base}fr`, x - Math.min(18, sx * 0.65), top + sy * 0.5); }
    const R = Math.min(sx * 0.49, sy * 0.45), fy = (f) => top + (f - base + 0.5) * sy;
    const bs = barres(c), inBar = new Set();
    for (const b of bs) {
      b.strings.forEach((s) => inBar.add(s));
      g.strokeStyle = o.ink ? '#1a140d' : GOLD;
      g.lineWidth = R * 1.8;
      g.beginPath(); g.moveTo(x + b.lo * sx, fy(b.f)); g.lineTo(x + b.hi * sx, fy(b.f)); g.stroke();
      g.fillStyle = o.ink ? '#fff' : '#14100b'; g.font = F(R * 1.45); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(dots === 'fret' ? b.f : b.finger), x + ((b.lo + b.hi) / 2) * sx, fy(b.f) + 1);
    }
    c.frets.forEach((f, s) => {
      const px = x + s * sx, my = y + sx * 0.28;
      if (f < 0 && !o.noMute) {
        g.strokeStyle = o.ink ? '#6b6154' : '#8d8a90'; g.lineWidth = sx * 0.11; const k = sx * 0.2;
        g.beginPath(); g.moveTo(px - k, my - k); g.lineTo(px + k, my + k); g.moveTo(px + k, my - k); g.lineTo(px - k, my + k); g.stroke();
      } else if (f === 0) {
        g.lineWidth = sx * 0.15; g.strokeStyle = STRING_COLORS[s];
        g.beginPath(); g.arc(px, my, sx * 0.25, 0, 7); g.stroke();
        if (o.ink) { g.lineWidth = 1; g.strokeStyle = '#1a140d'; g.beginPath(); g.arc(px, my, sx * 0.34, 0, 7); g.stroke(); }
      } else if (f > 0 && !inBar.has(s)) {
        g.fillStyle = STRING_COLORS[s]; g.strokeStyle = '#14100b'; g.lineWidth = Math.max(1.2, R * 0.14);
        g.beginPath(); g.arc(px, fy(f), R, 0, 7); g.fill(); g.stroke();
        if (!o.small) { g.fillStyle = DARKNUM[s] ? '#14100b' : '#fff'; g.font = F(R * 1.4); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(boxNum(c, s)), px, fy(f) + 1); }
      }
    });
    g.restore();
  }

  // ----- the song as the overlay reads it, in song seconds -----
  const DOTTED = new Set([3, 5, 7, 9, 12, 15, 17, 19, 21, 24]);
  const FILL = 0.7, POP = 0.12, FADE = 0.12, GRID = 60;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const after = (list, t) => { let a = 0, b = list.length; while (a < b) { const m = (a + b) >> 1; if (list[m].t <= t) a = m + 1; else b = m; } return a; };

  function setupLook() {
    groups = chordGroups().map((c) => ({ ...c, t: c.t / K }));
    if (CAP) for (const c of groups) {
      // by the capo the card shows the shape you know, its frets counted from the capo (on the neck they're the guitar's own)
      const a = data.anchorAt(c.t), sh2 = a && a.near !== false && a.fret <= CAP + 3 ? capoChord(c.name, c.frets, tab) : null;
      if (!sh2) continue;
      c.card = { ...c, name: sh2.shape, sounds: sh2.sounds, frets: c.frets.map((f) => (f > 0 ? Math.max(0, f - CAP) : f)), capo: CAP };
    }
    const chordTimes = new Set(groups.map((c) => c.t.toFixed(3)));
    singles = data.notes.filter((n) => !chordTimes.has((n.t / K).toFixed(3))).map((n) => ({ raw: n, t: n.t / K, sus: n.d / K, s: n.s, f: n.f, key: `${n.s}:${n.f}` }));
    for (const n of singles) maxSus = Math.max(maxSus, n.sus);
    singles.forEach((n, i) => {
      const nx = singles[i + 1], gr = groups[after(groups, n.t)];
      const next = Math.min(nx ? nx.t : 1e9, gr ? gr.t : 1e9);
      n.held = n.sus > 0.4;
      n.end = n.sus > 0.15 ? Math.min(n.t + n.sus, next) : Math.min(next, n.t + 0.35);
    });
    // a jump: the next thing played is more than 7 frets from the one before
    let prev = null;
    for (const e of [...groups.map((c) => ({ t: c.t, fr: c.frets.filter((f) => f > 0) })), ...singles.map((n) => ({ t: n.t, fr: n.f > 0 ? [n.f] : [] }))].sort((a, b) => a.t - b.t)) {
      if (!e.fr.length) continue;
      const f = Math.min(...e.fr);
      if (prev && Math.abs(f - prev.f) > 7 && e.t - prev.t < 2) jumps.push({ t: e.t, from: Math.min(prev.t + 0.1, e.t - 0.3), f: e.fr.length > 1 ? f : e.fr[0] });
      prev = { t: e.t, f };
    }
    // same fret on the next string just after: it sits a little back, so neither dot covers the other
    singles.forEach((n, i) => {
      for (let j = i - 1; j >= 0 && n.t - singles[j].t < 0.5; j--) if (singles[j].f === n.f && n.f > 0 && Math.abs(singles[j].s - n.s) === 1 && !singles[j].back) n.back = true;
    });
    lands = [...groups.map((c) => ({ t: c.t, sus: c.end / K - c.t, c })), ...singles.map((n) => ({ t: n.t, sus: n.sus, n }))].sort((a, b) => a.t - b.t);
    simulate();
  }

  // ----- the ball: it bounces from note to note, like the one over the words in a sing-along -----
  // It is worked out from the song's time alone, so any moment can be asked for: pause, seek and speed all follow
  let lands = []; // everything it lands on, in order: { t, sus, and n (a note) or c (a chord) }
  const dotAt = (f) => (f <= 0 ? (CAP ? fx(CAP) + 0.55 : -0.25) : fx(f) - Math.max(0.3 * (fx(f) - fx(f - 1)), 0.55));
  const xOf = (n) => dotAt(n.f) - (n.back ? 0.38 * (fx(n.f) - fx(n.f - 1)) : 0);
  // where it touches down: on the string at a note's dot, or in the middle of a chord's shape
  const spotOf = (e, held = null) => {
    if (e.n) {
      const f = e.n.f, st = held && held[e.n.s];
      return st && st.fr > 0 ? stringFn(e.n.s, st)(xOf(e.n) + fx(st.fr) - fx(f), new THREE.Vector3()) : stringFn(e.n.s, f > 0 ? { fr: f, off: 0 } : null)(xOf(e.n), new THREE.Vector3());
    }
    if (e.mid) return e.mid.clone();
    const on = e.c.frets.map((f, s) => [f, s]), down = on.filter(([f]) => f > 0), all = down.length ? down : on.filter(([f]) => f === 0), o = new THREE.Vector3();
    for (const [f, s] of all) o.x += dotAt(f) / all.length, o.z += sz(s, dotAt(f)) / all.length;
    o.y = 0.2 + crown(o.z);
    e.mid = o.clone();
    return o;
  };
  const beatAt = (t) => {
    const b = tab.beats || [], i = Math.min(b.length - 1, after(b, t));
    return i > 0 ? clamp(b[i].t - b[i - 1].t, 0.3, 0.8) : 0.5;
  };
  // up and down between two moments, touching at both: as many bounces as there are beats in it
  const bob = (T, t0, t1, beat, h) => { const m = Math.max(1, Math.round((t1 - t0) / beat)), u = (((T - t0) / (t1 - t0)) * m) % 1; return { h: h * 4 * u * (1 - u), age: (u * (t1 - t0)) / m }; };
  function ballAt(T, held = null) {
    const i = after(lands, T) - 1, a = lands[i], b = lands[i + 1];
    if (!a && !b) return null;
    const fly = (p, q, u, dur) => {
      const far = p.distanceTo(q), top = clamp(0.9 + 0.13 * far, 1, 2.8) * clamp(dur / 0.34, 0.4, 1.2);
      return { p: p.lerp(q, u), h: 4 * top * u * (1 - u), al: 1, fly: true };
    };
    if (!a) { // before the first note: it waits over it, in time
      const t0 = b.t - beatAt(b.t) * Math.ceil((b.t - T) / beatAt(b.t) + 1e-6), o = bob(T, t0, b.t, beatAt(b.t), 0.7);
      return { p: spotOf(b), ...o, al: 1 };
    }
    const pa = spotOf(a, held), stay = Math.max(a.sus, 0.8), age = T - a.t, beat = beatAt(a.t);
    if (!b) return age > stay + 0.6 ? null : { p: pa, ...bob(T, a.t, a.t + stay + 0.6, beat, 0.6), al: clamp01((stay + 0.6 - age) / 0.4) };
    const gap = b.t - a.t, pb = spotOf(b);
    if (gap > stay + 1.5) { // a rest: over to the next one early, and wait there
      const go = a.t + stay, there = go + 0.5;
      if (T < go) return { p: pa, ...bob(T, a.t, go, beat, 0.6), al: 1 };
      if (T < there) return fly(pa, pb, (T - go) / 0.5, 0.5);
      return { p: pb, ...bob(T, there, b.t, beat, 0.7), al: 1 };
    }
    const dur = gap < 0.72 ? gap : 0.5, go = b.t - dur;
    if (T < go) return { p: pa, ...bob(T, a.t, go, beat, 0.6), al: 1 };
    const o = fly(pa, pb, (T - go) / dur, dur);
    if (dur === gap) o.age = age;
    return o;
  }
  // its picture: an ivory ball in warm light, drawn once
  const ballPic = document.createElement('canvas');
  {
    const g = ballPic.getContext('2d'), c = 96;
    ballPic.width = ballPic.height = c * 2;
    const glow = g.createRadialGradient(c, c, 30, c, c, 94);
    glow.addColorStop(0, 'rgba(255,214,130,.85)'); glow.addColorStop(0.5, 'rgba(255,190,90,.3)'); glow.addColorStop(1, 'rgba(255,180,70,0)');
    g.fillStyle = glow; g.fillRect(0, 0, c * 2, c * 2);
    const ball = g.createRadialGradient(c - 15, c - 18, 3, c, c, 46);
    ball.addColorStop(0, '#fffdf6'); ball.addColorStop(0.42, '#fbeecb'); ball.addColorStop(0.78, '#e9b95b'); ball.addColorStop(1, '#8a5418');
    g.fillStyle = ball; g.beginPath(); g.arc(c, c, 46, 0, 7); g.fill();
    g.lineWidth = 4; g.strokeStyle = 'rgba(20,12,8,.85)'; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(c - 16, c - 21, 11, 7, -0.6, 0, 7); g.fill();
  }

  // the chord ringing at T (held until something else is played), and since when something else has been
  function chordAt(T) {
    const i = after(groups, T) - 1;
    if (i < 0) return null;
    const c = groups[i], j = after(singles, c.t), one = singles[j] && singles[j].t <= T ? singles[j].t : null;
    const gone = one !== null ? one : c.t + 2;
    const alpha = T < gone ? 1 : one !== null ? 0 : 1 - (T - gone) / FADE;
    return alpha > 0 ? { c, alpha, live: T < gone } : null;
  }

  // where the view and the hand are at every 1/60 s of the song, so any moment can be asked for
  function simulate() {
    const end = Math.max(engine.duration || 0, ...[groups, singles].map((l) => (l.length ? l[l.length - 1].t : 0))) + 3;
    const N = Math.ceil(end * GRID), dt = 1 / GRID, W_ = 7, span = 4;
    G = { x0: new Float32Array(N), x1: new Float32Array(N), hand: new Uint8Array(N) };
    let A0 = 0, A1 = span, loose = 0, x0 = -1.25, x1 = fx(span) + 0.25, v0 = 0, v1 = 0, hand = 1, other = 0;
    for (let i = 0; i < N; i++) {
      const T = i * dt;
      let lo = 99, hi = 0, open = false;
      const see = (f) => { if (f === 0 && CAP) f = CAP + 1; if (f === 0) open = true; else if (f > 0) { lo = Math.min(lo, f); hi = Math.max(hi, f); } };
      // about to jump: look only at what is before it; once under way: only at what is after
      const jp = jumps.find((j) => T < j.t + 0.3 && j.t - T < 1.6);
      const gliding = jp && T >= jp.from;
      const skip = (t) => jp && (gliding ? t < jp.t - 1e-6 : t >= jp.t - 1e-6);
      for (let j = after(groups, T - 0.3); j < groups.length && groups[j].t <= T + 1.2; j++) if (!skip(groups[j].t)) groups[j].frets.forEach(see);
      const held = chordAt(T);
      if (held && held.live && !skip(held.c.t)) held.c.frets.forEach(see);
      for (let j = after(singles, T - 0.3 - maxSus); j < singles.length && singles[j].t <= T + 1.2; j++) {
        const n = singles[j];
        if (n.end < T - 0.3 || skip(n.t)) continue;
        see(n.f);
        if (n.raw.slide != null) see(n.raw.slide);
      }
      if (hi || open) {
        if (!hi) { lo = 1; hi = 3; }
        const nut = open || lo <= 2, a0 = nut ? 0 : CAP && lo <= CAP + 3 ? CAP - 1 : lo - 1, // (by the capo: the capo's in the picture)
          a1 = Math.max(hi, a0 + span);
        const fits = (nut ? A0 === 0 : A0 <= lo - 1) && A1 >= hi;
        const tight = A1 - A0 <= a1 - a0 + 1 && Math.abs(A0 - a0) <= 1;
        loose = fits && !tight ? loose + dt : 0;
        if (!fits || loose > 0.8) { A0 = a0; A1 = a1; loose = 0; }
      }
      const g0 = A0 === 0 ? -1.25 : fx(A0) - 0.25, g1 = fx(A1) + 0.25;
      const w = gliding ? 16 : W_;
      v0 += (w * w * (g0 - x0) - 2 * w * v0) * dt; x0 += v0 * dt;
      v1 += (w * w * (g1 - x1) - 2 * w * v1) * dt; x1 += v1 * dt;
      if (Math.abs(g0 - x0) < 0.01 && Math.abs(v0) < 0.05) { x0 = g0; v0 = 0; }
      if (Math.abs(g1 - x1) < 0.01 && Math.abs(v1) < 0.05) { x1 = g1; v1 = 0; }
      G.x0[i] = x0; G.x1[i] = x1;
      // the hand: where the chart puts the index finger, without hopping there and back for a moment
      const anchor = Math.max(1, data.anchorAt(T + 0.05).fret), n = singles[after(singles, T + 0.05) - 1];
      other = anchor !== hand ? other + dt : 0;
      if (other > 0.7 || (anchor !== hand && n && n.f > 0 && (n.f < hand || n.f > hand + 4))) { hand = anchor; other = 0; }
      G.hand[i] = hand;
    }
    for (let i = 1, a = 0; i <= N; i++) {
      if (i < N && G.hand[i] === G.hand[a]) continue;
      if (a && i - a < 0.4 * GRID) G.hand.fill(G.hand[a - 1], a, i);
      a = i;
    }
  }

  // the same chord shape moved along the neck: how many frets
  function shifted(a, b) {
    let d = null;
    for (let s = 0; s < I.n; s++) {
      const p = a.frets[s], q = b.frets[s];
      if (p < 0 && q < 0) continue;
      if (p <= 0 || q <= 0 || a.fingers[s] !== b.fingers[s]) return 0;
      if (d === null) d = q - p;
      else if (q - p !== d) return 0;
    }
    return d || 0;
  }

  let glKey = '', shadeKey = '', spotKey = '', camFor = '', strKey = '', keyX = 1e9, drawn = '', shotAt = 0, shotCam = '';
  const shade = document.createElement('canvas'), pool = document.createElement('canvas');
  const stale = () => (drawn = mainKey = nextKey = '');
  // one picture, at song time T. The overlay is laid out as if the stage were about 1440 by 635 and then
  // scaled to the window, so nothing is cut off in a small one or tiny in a big one.
  function frame(T) {
    const cw = stageEl.clientWidth, ch = stageEl.clientHeight;
    if (!cw || !ch) return;
    const ratio = Math.min(1.5, devicePixelRatio || 1), zoom = clamp(Math.min(cw / 1440, ch / 635), 0.7, 2);
    const sharp = Math.min(ratio, Math.sqrt(SIZES[size3d] / (cw * ch))); // the 3D picture's own dots to a screen's
    const stamp = `${T}|${cw}x${ch}|${ratio}|${size3d}`;
    if (stamp === drawn) return; // paused and nothing has changed
    drawn = stamp;
    const now = T * K, W = cw / zoom, H = ch / zoom;
    dpr = ratio * zoom;
    const size = `${cw}x${ch}@${ratio}*${size3d}`;
    if (ov.dataset.size !== size) {
      ov.dataset.size = size;
      ov.width = Math.round(cw * ratio); ov.height = Math.round(ch * ratio);
      renderer.setPixelRatio(sharp);
      renderer.setSize(cw, ch, false);
      msRT.setSize(cvs.width, cvs.height);
      softRT.setSize(Math.ceil(cvs.width / 2), Math.ceil(cvs.height / 2));
      glKey = shadeKey = camFor = mainKey = nextKey = '';
      if (cardEl) cardEl.remove();
      cardEl = null;
    }
    const gi = Math.max(0, Math.min(G.x0.length - 1, T * GRID)), i0 = Math.floor(gi), i1 = Math.min(G.x0.length - 1, i0 + 1), u = gi - i0;
    const x0 = G.x0[i0] + (G.x0[i1] - G.x0[i0]) * u, x1 = G.x1[i0] + (G.x1[i1] - G.x1[i0]) * u;

    // ----- what is happening -----
    const held = chordAt(T), cur = held ? held.c : null, curA = held ? held.alpha : 0, live = held && held.live;
    const strum = live ? T - cur.t : 9;
    // notes sounding (or just let go), one per spot
    const sound = [];
    const last = after(singles, T) - 1, lastChord = groups[after(groups, T) - 1];
    for (let j = last; j >= 0 && singles[j].t > singles[last].t - 1e-3; j--) {
      const n = singles[j];
      if (T >= n.end + FADE || (lastChord && lastChord.t > n.t)) continue;
      sound.push({ n, al: T < n.end ? 1 : 1 - (T - n.end) / FADE });
    }
    const nowNote = sound.length ? sound[0].n : null;
    // the next spots to be played, a repeated one shown once
    const coming = [];
    const jp = jumps.find((j) => T < j.t && j.t - T < 1.6), waiting = jp && T < jp.from;
    for (let j = after(singles, T); j < singles.length && singles[j].t <= T + 1 && coming.length < 3; j++) {
      const n = singles[j];
      if (waiting && n.t >= jp.t - 1e-6) break;
      if (!coming.some((o) => o.key === n.key)) coming.push(n);
    }
    let ng = after(groups, T);
    while (live && ng < groups.length && groups[ng].key === cur.key) ng++;
    const nextChord = groups[ng] || null;
    const ghost = nextChord && nextChord.t - T <= FILL && !(coming.length && coming[0].t < nextChord.t) ? nextChord : null;
    // same shape, other fret: said from a little before the change until a little after it
    let moved = null;
    if (live && nextChord && nextChord.t - T < 1.5 && !(coming.length && coming[0].t < nextChord.t)) moved = { d: shifted(cur, nextChord), c: nextChord };

    // ----- the 3D guitar: only drawn again when the view or a string has moved -----
    let pressed = Array(I.n).fill(null);
    if (live) for (const n of cur.raws) {
      const on = n.f > 0 && now < n.t + n.d;
      pressed[n.s] = { fr: on ? nFret(n, now) : n.f, off: on ? dirOf(n.s) * nBend(n, now) * I.cm : 0 };
    }
    for (const { n } of sound) {
      if (T < n.end && !pressed[n.s]) pressed[n.s] = { fr: nFret(n.raw, now), off: dirOf(n.s) * nBend(n.raw, now) * I.cm };
    }
    pressed = carry(pressed);
    let sKey = '', vKey = '';
    // how much a string rings: struck at its note, dying away, stopped when it is let go
    const RING = I.n === 6 ? [0.2, 0.185, 0.165, 0.14, 0.12, 0.1] : [0.24, 0.22, 0.19, 0.16], LAST = I.n === 6 ? [1.7, 1.5, 1.3, 1.1, 0.95, 0.85] : [2, 1.8, 1.6, 1.4];
    // in a chord the fingers are the news: an open string rings as plain metal, coloured only by the nut
    const inChord = (s) => !!cur && cur.frets[s] >= 0 && !sound.some((o) => o.n.s === s);
    const ring = (s) => {
      let t0 = -1, k = 0, al = 1;
      if (cur && cur.frets[s] >= 0) { t0 = cur.t; k = cur.frets[s] ? 0.6 : 0.4; al = curA; }
      for (const o of sound) if (o.n.s === s) { t0 = o.n.t; k = o.n.raw.tech ? 0.6 : 1; al = o.al; }
      if (t0 < 0 || T < t0) return { swing: 0, light: 0 };
      const age = T - t0, strike = clamp01(age / 0.02);
      return { swing: strike * k * al * al * RING[s] * Math.exp(-age / LAST[s]), light: al * strike * (0.42 + 0.58 * Math.exp(-age / 0.55)) };
    };
    U.uW.value = T * 7;
    for (let s = 0; s < I.n; s++) {
      const st = pressed[s];
      const k = st ? `${st.fr.toFixed(3)}|${st.off.toFixed(3)}|${st.push ? st.push.z.toFixed(3) + st.push.x.toFixed(2) : ''}` : '';
      const S = strings[s];
      if (k !== S.key) {
        S.key = k;
        shapeTube(S.m.geometry, stringFn(s, st), 0, I.L + 5, I.r[s] * 1.3);
        const a = ribbons[s].geometry.attributes.position;
        for (let i = 0; i <= TUBE_SEG; i++) for (let q = 0; q < 2; q++) a.setXYZ(i * 2 + q, tubePts[i * 3], tubePts[i * 3 + 1], tubePts[i * 3 + 2]);
        a.needsUpdate = true;
      }
      sKey += k + ';';
      const on = st && st.fr > 0;
      U.uS.value[s].set(on ? fx(st.fr) : 0, on ? dotX(st.fr) : 1, on ? st.off : 0, inChord(s) ? (cur.frets[s] > 0 ? 3.4 : 1.7) : 0);
      U.uP.value[s].set(st && st.push ? st.push.x : 1, st && st.push ? st.push.z : 0);
      const v = ring(s);
      U.uV.value[s].set(v.swing, v.light, live && cur.frets[s] < 0 ? 1 : 0, I.r[s] * 1.3);
      vKey += `${U.uS.value[s].w}|${v.swing.toFixed(3)}|${v.light.toFixed(2)}|${U.uV.value[s].z};`;
    }

    let dk = 0;
    const lamp = (f, s, k, r, col) => {
      if (dk >= ND || f < 0 || k <= 0) return;
      const x = f > 0 ? fx(f) - Math.max(0.3 * (fx(f) - fx(f - 1)), 0.55) : 0.15, st = pressed[s];
      U.uD.value[dk].set(x, sz(s, x) + (st && st.fr > 0 ? st.off * kink(x, dotX(st.fr)) : 0), r, k);
      U.uE.value[dk++].set(col);
    };
    if (cur) cur.frets.forEach((f, s) => lamp(f, s, curA * (f ? 1 : 0.25) * (0.42 + 0.5 * Math.exp(-Math.max(0, T - cur.t) / 0.25)), 0.62, STRING_COLORS[s]));
    for (const { n, al } of sound) lamp(nFret(n.raw, now), n.s, al * (0.6 + 0.7 * Math.exp(-Math.max(0, T - n.t) / 0.25)), 0.85, STRING_COLORS[n.s]);
    if (ghost) ghost.frets.forEach((f, s) => f > 0 && !(live && cur.frets[s] === f) && lamp(f, s, 0.28 * clamp01(1 - (ghost.t - T) / FILL), 0.6, STRING_COLORS[s]));
    for (const n of coming) lamp(n.f, n.s, 0.3 * clamp01(1 - (n.t - T) / FILL), 0.7, STRING_COLORS[n.s]);
    for (let i = dk; i < ND; i++) U.uD.value[i].w = 0;
    vKey += U.uD.value.map((v) => `${v.x.toFixed(2)},${v.z.toFixed(2)},${v.w.toFixed(2)}`).join();

    const rect = [40, 45, W - 350, H - 40]; // the card has the right edge
    const cKey = `${x0.toFixed(3)},${x1.toFixed(3)}`;
    const proj = (p) => { const v = v3.copy(p).project(camera); return [(v.x + 1) * W / 2, (1 - v.y) * H / 2]; };
    if (cKey !== camFor) {
      camFor = cKey;
      const pts = [];
      for (const x of [x0, x1]) {
        for (const sg of [1, -1]) pts.push(new THREE.Vector3(x, 0.3, sg * (wAt(x) / 2 + 0.15)));
        pts.push(new THREE.Vector3(Math.max(x, 0.9), -0.7, wAt(x) / 2 + 1.15));
      }
      const yaw = (13 * Math.PI) / 180, pitch = (60 * Math.PI) / 180; // the player's own view, from above the low string
      const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      camera.fov = 24;
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
      const Tg = new THREE.Vector3((x0 + x1) / 2, 0, 0.3);
      let D = 40;
      for (let it = 0; it < 40; it++) {
        camera.position.copy(Tg).addScaledVector(dir, D);
        camera.lookAt(Tg);
        camera.updateMatrixWorld();
        const q = pts.map(proj), xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
        const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
        const me = camera.matrixWorld.elements, upp = (2 * D * Math.tan((camera.fov * Math.PI) / 360)) / H;
        const dx = (Math.max(...xs) + Math.min(...xs)) / 2 - (rect[0] + rect[2]) / 2;
        const dy = (Math.max(...ys) + Math.min(...ys)) / 2 - (rect[1] + rect[3]) / 2;
        Tg.addScaledVector(_a.set(me[0], me[1], me[2]), dx * upp * 0.8).addScaledVector(_b.set(me[4], me[5], me[6]), -dy * upp * 0.8);
        D *= 1 + (Math.max(bw / (rect[2] - rect[0]), bh / (rect[3] - rect[1])) - 1) * 0.7;
      }
    }
    // the view or a string on the move is drawn every time; a note's light just dying away, every other time or so
    const clock = performance.now(), moving = cKey !== shotCam || sKey !== strKey || !engine.playing;
    if (cKey + sKey + vKey !== glKey && (moving || clock - shotAt > 24)) {
      glKey = cKey + sKey + vKey;
      shotAt = clock;
      shotCam = cKey;
      strKey = sKey;
      // the lens is sharp between these two lines across the neck, and soft beyond them
      const edge = (x, sg) => {
        const p = proj(_c.set(x, 0, wAt(x) / 2)), q = proj(_c.set(x, 0, -wAt(x) / 2)), k = renderer.getPixelRatio() * (cw / W), Hp = ch * renderer.getPixelRatio();
        const ax = p[0] * k, ay = Hp - p[1] * k, bx = q[0] * k, by = Hp - q[1] * k, l = Math.hypot(bx - ax, by - ay), nx = (by - ay) / l, ny = -(bx - ax) / l, d = 330 * k;
        return [(sg * nx) / d, (sg * ny) / d, (-sg * (nx * ax + ny * ay)) / d];
      };
      const pr = renderer.getPixelRatio();
      LENS.px.value.set(1 / cvs.width, 1 / cvs.height);
      LENS.big.value = 11 * pr * (cw / W);
      LENS.a.value.set(...edge(Math.max(x0, -0.4) - 0.5, -1));
      LENS.b.value.set(...edge(x1 + 1.5, 1));
      // the shadows only need redoing when the light has moved along the neck (the strings' own are in the wood's light)
      if (Math.abs((x0 + x1) / 2 - keyX) > 3) {
        keyX = (x0 + x1) / 2;
        placeKey(keyX + 2);
        renderer.shadowMap.needsUpdate = true;
      }
      shoot();
    }

    // ----- everything drawn on top, flat and in true colours -----
    og.setTransform(dpr, 0, 0, dpr, 0, 0);
    og.clearRect(0, 0, W, H);
    const P = (x, y, z) => proj(_c.set(x, y, z));
    const at = (s, x, st) => proj(stringFn(s, st)(x, v3b));
    const rest = (s, x, f) => at(s, x, f > 0 ? { fr: f, off: 0 } : null);
    const where = (s, f) => rest(s, dotAt(f), f);
    const riding = (s, f) => { const st = live && pressed[s]; return st && st.fr > 0 ? at(s, dotAt(f) + (fx(st.fr) - fx(f)), st) : where(s, f); };
    const gapAt = (x) => { const a = P(x, 0.2, sz(0, x)), b = P(x, 0.2, sz(1, x)); return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    const gap = gapAt(Math.max(0, (x0 + x1) / 2));
    let R = clamp(gap * (dots === 'plain' ? 0.27 : 0.36), dots === 'plain' ? 11 : 15, 26); // a chord's dots
    // neighbours on the same fret touch at most
    for (const c of [live && cur, ghost].filter(Boolean)) c.frets.forEach((f, s) => {
      if (f < 0 || c.frets[s + 1] !== f) return;
      const a = where(s, f), b = where(s + 1, f);
      R = Math.min(R, Math.hypot(a[0] - b[0], a[1] - b[1]) * 0.485);
    });
    const SR = clamp(gap * 0.29, 12, 24); // a single note's dot
    const BR = clamp(gap * 0.27, 11, 21); // the ball
    const taken = [], rightEdge = W - 345;

    // the rest of the neck steps back into the dark (painted at quarter size, again only when the view moves)
    if (shadeKey !== cKey) {
      shadeKey = cKey;
      shade.width = Math.round(W / 4); shade.height = Math.round(H / 4);
      const g = shade.getContext('2d');
      g.fillStyle = `rgba(3,2,4,${LOOK.shade})`;
      g.fillRect(0, 0, shade.width, shade.height);
      g.globalCompositeOperation = 'destination-out';
      g.filter = 'blur(16px)';
      const z = (x) => wAt(Math.max(0, x)) / 2 + 9;
      const l = x0 - 0.3, r = x1 + 0.2;
      g.beginPath();
      for (const [x, sg] of [[l, -1], [r, -1], [r, 1], [l, 1]]) { const p = P(x, 0, sg * z(x)); g.lineTo(p[0] / 4, p[1] / 4); }
      g.closePath();
      g.fill();
    }
    og.drawImage(shade, 0, 0, W, H);
    const seg = (a, b, col, wd) => { og.strokeStyle = col; og.lineWidth = wd; og.lineCap = 'round'; og.beginPath(); og.moveTo(...a); og.lineTo(...b); og.stroke(); };
    // sounding strings light up in the picture itself; here only the haze round them
    og.save();
    og.globalCompositeOperation = 'screen';
    og.lineCap = 'round';
    for (let s = 0; s < I.n; s++) {
      const l = U.uV.value[s].y, st = pressed[s];
      if (l < 0.02) continue;
      const from = U.uS.value[s].x, run = U.uS.value[s].w, to = run ? from + run : x1 + 6;
      if (inChord(s) && cur.frets[s] === 0) continue;
      let tint = STRING_COLORS[s];
      if (run) { tint = og.createLinearGradient(...at(s, from, st), ...at(s, to, st)); tint.addColorStop(0, STRING_COLORS[s]); tint.addColorStop(1, STRING_COLORS[s] + '00'); }
      for (const [wd, a] of [[0.34, 0.10], [0.17, 0.16]]) {
        og.strokeStyle = tint; og.globalAlpha = a * l; og.lineWidth = gap * wd;
        og.beginPath();
        for (let i = 0; i <= 30; i++) og.lineTo(...at(s, from + ((to - from) * i) / 30, st));
        og.stroke();
      }
    }
    og.restore();

    // the hand shape: a pool of light on the wood under the fingers, everything round it stepped back
    const pop = (age) => (age >= 0 && age < POP ? 1 + 0.15 * (1 - age / POP) : 1);
    const GLIDE = 0.15;
    // where each finger is, a barre at both its ends
    const hand = (c, ride) => {
      const bs = barres(c), inBar = new Set(bs.flatMap((b) => b.strings)), o = [];
      for (const b of bs) o.push({ k: `${b.finger}a`, p: where(b.lo, b.f) }, { k: `${b.finger}b`, p: where(b.hi, b.f) });
      c.frets.forEach((f, s) => { if (f > 0 && !inBar.has(s)) o.push({ k: `${c.fingers[s]}a`, p: ride ? riding(s, f) : where(s, f) }); });
      return o;
    };
    const mid2 = (l) => [l.reduce((a, o) => a + o.p[0], 0) / l.length, l.reduce((a, o) => a + o.p[1], 0) / l.length];
    // one outline round everything the hand holds
    const around = (pts) => {
      const l = pts.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      if (l.length < 3) return l;
      const half = (v) => { const o = []; for (const p of v) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (p[1] - o[o.length - 2][1]) - (o[o.length - 1][1] - o[o.length - 2][1]) * (p[0] - o[o.length - 2][0]) <= 0) o.pop(); o.push(p); } o.pop(); return o; };
      return [...half(l), ...half(l.slice().reverse())];
    };
    // the outline itself, r away from the fingers
    const edge = (l, r) => {
      const path = new Path2D(), n = l.length;
      if (n === 1) { path.arc(l[0][0], l[0][1], r, 0, 7); return path; }
      for (let i = 0; i < n; i++) {
        const a = l[(i + n - 1) % n], b = l[i], c = l[(i + 1) % n];
        const t1 = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2;
        let t2 = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.PI / 2;
        while (t2 < t1 - 1e-6) t2 += Math.PI * 2;
        path.arc(b[0], b[1], r, t1, t2);
      }
      path.closePath();
      return path;
    };
    const nextHand = ghost ? hand(ghost) : [];
    if (cur) {
      let now2 = hand(cur, true);
      // just before the next chord the shape is already on its way there, as a hand is
      const g = live && nextHand.length && now2.length ? clamp01(1 - (ghost.t - T) / GLIDE) : 0;
      if (g > 0) {
        const e = g * g * (3 - 2 * g), ma = mid2(now2), mb = mid2(nextHand), was = new Map(now2.map((o) => [o.k, o.p])), will = new Map(nextHand.map((o) => [o.k, o.p]));
        now2 = [...new Set([...was.keys(), ...will.keys()])].map((k) => { const a = was.get(k) || ma, b = will.get(k) || mb; return { k, p: [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e] }; });
      }
      if (now2.length) {
        const l = around(now2.map((o) => o.p)), key = `${W}x${H}|${R.toFixed(1)}|${l.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`)}`;
        if (key !== spotKey) {
          spotKey = key;
          pool.width = Math.round(W / 4); pool.height = Math.round(H / 4);
          const c = pool.getContext('2d');
          c.fillStyle = `rgba(3,2,4,${LOOK.spot})`; c.fillRect(0, 0, pool.width, pool.height);
          c.globalCompositeOperation = 'destination-out';
          c.filter = `blur(${Math.max(3, R / 7).toFixed(1)}px)`;
          c.scale(0.25, 0.25);
          c.fill(edge(l, R * 1.75));
        }
        og.save();
        og.globalAlpha = curA;
        og.drawImage(pool, 0, 0, W, H);
        const shape = edge(l, (R * 1.3 + 7) * (strum < POP ? 1 + 0.1 * (1 - strum / POP) : 1)), hit = Math.exp(-Math.max(0, strum) / 0.16);
        og.globalCompositeOperation = 'screen';
        og.globalAlpha = curA * (0.2 + 0.3 * hit);
        og.fillStyle = GOLD; og.fill(shape);
        og.globalCompositeOperation = 'source-over';
        og.globalAlpha = curA;
        og.lineJoin = 'round';
        og.strokeStyle = 'rgba(13,9,12,.8)'; og.lineWidth = 6; og.stroke(shape);
        og.strokeStyle = 'rgba(242,181,68,.13)';
        for (const wd of [10, 16, 24]) { og.lineWidth = wd * (1 + 0.6 * hit); og.stroke(shape); }
        og.strokeStyle = GOLD; og.lineWidth = 3; og.stroke(shape);
        og.strokeStyle = 'rgba(255,240,205,.85)'; og.lineWidth = 1; og.stroke(shape);
        og.restore();
      }
    }
    // where the hand goes next: the same outline, dashed
    if (nextHand.length && !(live && ghost.t - T < GLIDE)) {
      const path = edge(around(nextHand.map((o) => o.p)), (R * 1.3 + 7));
      og.save();
      og.globalAlpha = clamp01((FILL - (ghost.t - T)) / 0.15) * 0.9;
      og.strokeStyle = 'rgba(13,9,12,.7)'; og.lineWidth = 5; og.stroke(path);
      og.setLineDash([9, 8]); og.lineCap = 'round';
      og.strokeStyle = GOLD; og.lineWidth = 2.5; og.stroke(path);
      og.restore();
    }

    const num = (t, p, r, col) => { og.fillStyle = col; og.font = F(r * (String(t).length > 1 ? 1.25 : 1.35)); og.textAlign = 'center'; og.textBaseline = 'middle'; og.fillText(String(t), p[0], p[1] + r * 0.07); };
    const circle = (p, r) => { og.beginPath(); og.arc(p[0], p[1], Math.max(0, r), 0, 7); };
    const ink = (s) => (DARKNUM[s] ? '#140e08' : '#fff');
    const solid = (s, p, r, t, al = 1) => {
      og.save();
      og.globalAlpha = al;
      og.fillStyle = 'rgba(0,0,0,.38)'; circle([p[0], p[1] + r * 0.22], r * 1.22); og.fill();
      og.fillStyle = STRING_COLORS[s]; circle(p, r); og.fill();
      const sheen = og.createLinearGradient(p[0] - r * 0.5, p[1] - r, p[0] + r * 0.3, p[1] + r);
      sheen.addColorStop(0, 'rgba(255,255,255,.42)'); sheen.addColorStop(0.42, 'rgba(255,255,255,.05)'); sheen.addColorStop(0.6, 'rgba(0,0,0,0)'); sheen.addColorStop(1, 'rgba(0,0,0,.26)');
      og.fillStyle = sheen; circle(p, r); og.fill();
      og.lineWidth = Math.max(2, r * 0.1); og.strokeStyle = '#0d090c'; circle(p, r); og.stroke();
      og.lineWidth = Math.max(1, r * 0.05); og.strokeStyle = 'rgba(255,255,255,.5)'; og.beginPath(); og.arc(p[0], p[1], r * 0.89, Math.PI * 1.08, Math.PI * 1.75); og.stroke();
      if (t !== '') num(t, p, r, ink(s));
      og.restore();
      taken.push([p[0] - r, p[1] - r, p[0] + r, p[1] + r]);
    };
    const refill = (s, p, r, q, al) => {
      solid(s, p, r, '', al);
      og.save();
      og.globalAlpha = al;
      og.fillStyle = 'rgba(10,8,12,.5)'; circle(p, r * 0.9); og.fill();
      og.fillStyle = STRING_COLORS[s]; circle(p, r * 0.9 * q); og.fill();
      og.restore();
    };
    // to come: a ring that fills from the middle and is full on the beat
    const filling = (s, p, r, t, q, al = 1) => {
      og.save();
      og.globalAlpha = al;
      og.fillStyle = 'rgba(12,9,13,.8)'; circle(p, r); og.fill();
      og.lineWidth = Math.max(2.5, r * 0.18); og.strokeStyle = STRING_COLORS[s]; circle(p, r * 0.9); og.stroke();
      // until the beat there is always a dark gap inside the ring: only the note being played is solid
      if (q > 0) { og.fillStyle = STRING_COLORS[s]; circle(p, r * 0.68 * q * q); og.fill(); }
      og.restore();
      if (t !== '') edged(t, p, r * 1.3, al);
      taken.push([p[0] - r, p[1] - r, p[0] + r, p[1] + r]);
    };
    function edged(t, p, px, al) {
      og.save();
      og.globalAlpha = al;
      og.font = F(px, 800); og.textAlign = 'center'; og.textBaseline = 'middle';
      og.lineJoin = 'round'; og.lineWidth = Math.max(3, px * 0.24); og.strokeStyle = 'rgba(13,9,12,.9)';
      og.strokeText(String(t), p[0], p[1] + px * 0.05);
      og.fillStyle = '#f7edd6'; og.fillText(String(t), p[0], p[1] + px * 0.05);
      og.restore();
    }
    // the fret, small, beside a note's dot: there when you look for it
    const tag = (n, p, r, al) => { if (n.f > 0) edged(n.raw.slide != null ? `${n.f}→${n.raw.slide}` : n.f, [p[0] + r + (n.f > 9 || n.raw.slide != null ? 13 : 9), p[1] + r * 0.95], 15, al); };
    const flash = (p, r, age, al = 1) => {
      if (age < 0 || age >= 0.18) return;
      const q = age / 0.18;
      og.save(); og.globalAlpha = al * (1 - q) * 0.9; og.strokeStyle = '#fff'; og.lineWidth = 3; circle(p, r * (1.1 + 0.7 * q)); og.stroke(); og.restore();
    };
    const openRing = (s, sounding, r, al = 1, q = 0) => {
      const p = where(s, 0);
      og.save();
      og.globalAlpha = al;
      og.fillStyle = 'rgba(12,9,13,.6)'; circle(p, r); og.fill();
      if (q > 0) { og.fillStyle = STRING_COLORS[s] + '90'; circle(p, r * q); og.fill(); }
      og.lineWidth = r * 0.34; og.strokeStyle = '#0d090c'; circle(p, r * 0.88); og.stroke();
      og.lineWidth = r * 0.22; og.strokeStyle = STRING_COLORS[s]; circle(p, r * 0.88); og.stroke();
      og.restore();
      taken.push([p[0] - r, p[1] - r, p[0] + r, p[1] + r]);
    };
    const OR = clamp(gap * 0.24, 9, 16); // an open string's ring at the nut
    const mute = (s, al) => {
      const p = where(s, 0), k = OR * 0.4;
      og.save(); og.globalAlpha = al;
      og.fillStyle = 'rgba(14,11,15,.92)'; circle(p, OR * 0.75); og.fill();
      seg([p[0] - k, p[1] - k], [p[0] + k, p[1] + k], '#aaa5ad', 2);
      seg([p[0] + k, p[1] - k], [p[0] - k, p[1] + k], '#aaa5ad', 2);
      og.restore();
    };
    const labels = [];
    const label = (text, p, r, col, px, up) => labels.push({ text, p, r, col, px, up });

    // from the note now to the next: the ball shows the way, a word says how it's played
    const spotNow = nowNote && T < nowNote.end ? nowNote : null;
    const path = [spotNow, ...coming.filter((n) => !spotNow || n.key !== spotNow.key)].filter(Boolean);
    const spot = (n) => rest(n.s, xOf(n), n.f);
    if (path.length > 1 && path[1].t - T <= FILL) {
      const a = spot(path[0]), b = spot(path[1]), word = { H: 'hammer-on', P: 'pull-off' }[path[1].raw.tech];
      if (word) label(word, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], SR * 1.5, '#ffe9bd', 15);
    }

    // the chord to come
    if (ghost) {
      const q = clamp01(1 - (ghost.t - T) / FILL), al = clamp01((FILL - (ghost.t - T)) / 0.12);
      ghost.frets.forEach((f, s) => {
        if (live && cur.frets[s] === f) return;
        if (f > 0) filling(s, where(s, f), R * (0.86 + 0.14 * q), chordNum(ghost, s), q, al);
        else if (f === 0) openRing(s, false, OR, al, q);
      });
    }
    if (cur) {
      const bs = barres(cur), inBar = new Set(bs.flatMap((b) => b.strings));
      for (const b of bs) {
        const a = where(b.lo, b.f), z = where(b.hi, b.f);
        og.globalAlpha = curA;
        seg(a, z, '#140e08', R * 1.8 * pop(strum) + 3);
        seg(a, z, GOLD, R * 1.8 * pop(strum) - 2);
        const mid = (b.lo + b.hi) / 2, m1 = where(Math.floor(mid), b.f), m2 = where(Math.ceil(mid), b.f);
        if (dots !== 'plain') num(dots === 'fret' ? b.f : b.finger, [(m1[0] + m2[0]) / 2, (m1[1] + m2[1]) / 2], R * 1.05, '#140e08');
        og.globalAlpha = 1;
      }
      cur.frets.forEach((f, s) => {
        if (f < 0) mute(s, curA);
        else if (f === 0) { openRing(s, true, OR * pop(strum), curA); }
        else if (!inBar.has(s)) { const p = riding(s, f); solid(s, p, R * pop(strum), chordNum(cur, s), curA); flash(p, R, strum, curA); }
      });
    }

    // a bend inside a chord is said too
    const bent = live && cur.raws.find((n) => n.bend && n.f > 0 && now < n.t + n.d);
    if (bent) { const m = Math.max(...bent.bend.map((b) => b[1])); label(m >= 2 && m < 3 ? 'Full bend' : `${ampName(m)} bend`, riding(bent.s, bent.f), R + 18, STRING_COLORS[bent.s], 19); }

    // single notes to come
    // no dot covers another: the one played now keeps its place, each later one shrinks to fit
    const placed = [];
    const nowAt = sound.map(({ n }) => {
      const raw = n.raw, fr = nFret(raw, now);
      const x = xOf(n) + (raw.slide != null ? (dotAt(raw.slide) - dotAt(n.f)) * clamp01((fr - n.f) / (raw.slide - n.f)) : 0);
      const own = pressed[n.s], p = at(n.s, x, n.f > 0 ? { fr, off: dirOf(n.s) * nBend(raw, now) * I.cm, push: own && own.push } : null);
      const o = { p, r: SR * pop(T - n.t), k: 1 };
      placed.push({ o, rim: SR * 0.06, grow: T < n.end ? 1.08 : 1 });
      return o;
    });
    if (cur && curA > 0.5) cur.frets.forEach((f, s) => f > 0 && placed.push({ o: { p: where(s, f), r: R }, rim: 1, grow: 1, fixed: true }));
    const later = [];
    coming.forEach((n, rank) => {
      if (sound.some((o) => o.n.key === n.key && T < o.n.end + FADE)) return;
      const q = clamp01(1 - (n.t - T) / FILL), p = spot(n);
      let r = SR * (0.84 + 0.12 * q), hide = false;
      for (const d of placed) {
        const gapPx = Math.hypot(p[0] - d.o.p[0], p[1] - d.o.p[1]) - 2;
        let other = d.o.r * d.grow + d.rim;
        if (r + other <= gapPx) continue;
        if (gapPx < other * 0.9) { hide = true; break; }
        r = Math.max(gapPx - other, gapPx * 0.42);
        // if that is still too big, the earlier one gives way a little
        if (r + other > gapPx && !d.fixed) d.o.r = (gapPx - r - d.rim) / d.grow;
        else if (r + other > gapPx) r = gapPx - other;
        other = 0;
      }
      if (hide || r < 6) return;
      placed.push({ o: { p, r }, rim: 1, grow: 1 });
      later.push({ n, rank, p, r, q });
    });
    later.reverse().forEach(({ n, rank, p, r, q }) => {
      const al = clamp01((1 - (n.t - T)) / 0.15) * [1, 0.92, 0.7][rank];
      if (n.raw.bend && rank === 0 && q > 0) target(n, r, al, false);
      filling(n.s, p, r, '', q, al);
      if (rank === 0) tag(n, p, r, al);
    });
    // and the ones sounding
    for (let i = sound.length - 1; i >= 0; i--) {
      const { n, al } = sound[i], age = T - n.t, raw = n.raw;
      const { p, r } = nowAt[i];
      if (raw.bend && i === 0) target(n, SR, al, true);
      const again = coming.find((o) => o.key === n.key);
      // the same spot again: the dot dims and fills once more (a held one only just before)
      const redo = n.held ? 0.2 : FILL;
      if (again && age > 0.14 && again.t - T < redo) refill(n.s, p, r, clamp01(1 - (again.t - T) / redo), al);
      else solid(n.s, p, T < n.end ? r * 1.08 : r, '', al);
      if (i === 0) tag(n, p, r, al);
      // the note being played wears a white rim
      if (n === nowNote && T < n.end) { og.save(); og.strokeStyle = '#fff'; og.lineWidth = 2.5; circle(p, r * 1.08); og.stroke(); og.restore(); }
      flash(p, SR, age, al);
      // the bend has arrived: its ring locks white round the dot
      const top = raw.bend && i === 0 ? Math.max(...raw.bend.map((b) => b[1])) : 0;
      if (top && bendOnly(raw, now) >= top - 0.04) { og.save(); og.globalAlpha = al; og.strokeStyle = '#fff'; og.lineWidth = SR * 0.2; circle(p, r * 1.14); og.stroke(); og.restore(); }
      if (n.held && T < n.t + n.sus) {
        og.save(); og.globalAlpha = al; og.lineCap = 'round';
        for (const [col, wd] of [['#140e08', 6], ['#fff', 3]]) {
          og.strokeStyle = col; og.lineWidth = wd; og.beginPath();
          og.arc(p[0], p[1], SR * 1.28 + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01((n.t + n.sus - T) / n.sus)); og.stroke();
        }
        og.restore();
      }
      const word = raw.slide != null ? 'slide' : raw.tech === 'H' ? 'hammer-on' : raw.tech === 'P' ? 'pull-off' : '';
      if (word && i === 0 && !labels.some((l) => l.text === word)) label(word, p, SR + 12, STRING_COLORS[n.s], 15);
    }

    // a bend: the ring the string has to reach; white once it is there
    function target(n, r, al, on) {
      const raw = n.raw, steps = Math.max(...raw.bend.map((b) => b[1]));
      const st = { fr: n.f, off: dirOf(n.s) * steps * I.cm }, q = at(n.s, xOf(n), st);
      const have = on ? bendOnly(raw, now) : 0, locked = on && have >= steps - 0.04;
      og.save();
      og.globalAlpha = al;
      og.lineCap = 'round';
      og.strokeStyle = locked ? '#fff' : STRING_COLORS[n.s];
      og.lineWidth = locked ? r * 0.16 : r * 0.14;
      if (!locked) og.setLineDash([r * 0.36, r * 0.26]);
      circle(q, r * 1.04); og.stroke();
      og.setLineDash([]);
      const p = spot(n);
      if (on && have < steps * 0.6) {
        const a = [p[0] + r * 1.15, p[1]], b = [q[0] + r * 1.2, q[1] + 2], c = [Math.max(a[0], b[0]) + r, (a[1] + b[1]) / 2];
        for (const [col, wd] of [['#140e08', 7], ['#fff', 3.5]]) { og.strokeStyle = col; og.lineWidth = wd; og.beginPath(); og.moveTo(...a); og.quadraticCurveTo(...c, ...b); og.stroke(); }
        arrowHead(b, Math.atan2(b[1] - c[1], b[0] - c[0]), 9, '#fff');
      }
      og.restore();
      taken.push([q[0] - r, q[1] - r, q[0] + r, q[1] + r]);
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      label(steps >= 2 && steps < 3 ? 'Full bend' : `${ampName(steps)} bend`, mid, r + 18, STRING_COLORS[n.s], 19);
      if (on && raw.vib && now - raw.t > 0.25) label('Vibrato', mid, r + 18, STRING_COLORS[n.s], 16);
    }

    if (moved && moved.d) {
      const ps = [];
      moved.c.frets.forEach((f, s) => f > 0 && ps.push(where(s, f)));
      const mid = [ps.reduce((a, p) => a + p[0], 0) / ps.length, ps.reduce((a, p) => a + p[1], 0) / ps.length];
      label(`Same shape, ${moved.d > 0 ? 'up' : 'down'} ${Math.abs(moved.d)} fret${Math.abs(moved.d) > 1 ? 's' : ''}`, mid, R * 3.2 + 8, GOLD, 18, true);
    }

    // fret numbers: the one being played in its string's colour, the coming ones white
    const played = {}, soon = new Set();
    if (live) cur.frets.forEach((f, s) => f > 0 && !played[f] && (played[f] = STRING_COLORS[s]));
    if (spotNow && spotNow.f > 0) played[Math.round(nFret(spotNow.raw, now))] = STRING_COLORS[spotNow.s];
    for (const n of coming) if (n.t - T <= FILL) soon.add(n.f);
    if (ghost) ghost.frets.forEach((f) => f > 0 && soon.add(f));
    for (let k = 1; k <= I.frets; k++) {
      const x = (fx(k - 1) + fx(k)) / 2, p = P(x, -0.6, wAt(x) / 2 + 0.95);
      if (p[0] < 20 || p[0] > W - 335 || p[1] > H - 18 || p[1] < 14) continue;
      const capo = k === CAP, col = capo ? COPPER : played[k], on = col || soon.has(k);
      if (k < CAP || (!on && !DOTTED.has(k))) continue; // the rest only where a neck has its dots
      og.font = F(on ? 22 : 14, on ? 850 : 650);
      og.textAlign = 'center'; og.textBaseline = 'middle';
      og.fillStyle = col || (on ? '#fff' : 'rgba(240,234,224,.5)');
      og.lineJoin = 'round'; og.lineWidth = on ? 5 : 3; og.strokeStyle = 'rgba(10,7,9,.82)'; const say = capo ? `Capo ${k}` : String(k), half = capo ? 36 : 15;
      og.strokeText(say, p[0], p[1]);
      og.fillText(say, p[0], p[1]);
      if (on) taken.push([p[0] - half, p[1] - 13, p[0] + half, p[1] + 13]);
    }

    // about to jump: chevrons run up the neck from the chord, and say where to
    const jj = jumps.find((j) => j.t - T < 0.8 && j.t - T > 0.1);
    if (jj && cur && cur.frets.some((f) => f > 0) && T < jj.from + 0.1) {
      const ps = [];
      cur.frets.forEach((f, s) => f > 0 && ps.push({ f, p: where(s, f) }));
      const top = Math.max(...ps.map((o) => o.f)), a = P(dotAt(top), 0.4, 0), b = P(dotAt(top) + 1, 0.4, 0);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const ahead = ghost ? ghost.frets.map((f, s) => (f > 0 ? where(s, f)[0] : 0)) : [];
      const from = Math.max(...ps.map((o) => o.p[0]), ...ahead) + R + 30, q = [from, a[1] + (d[1] / d[0]) * (from - a[0])];
      for (let i = 0; i < 3; i++) {
        const lit = 0.45 + 0.55 * clamp01(1 - Math.abs(((T * 5) % 3) - i));
        og.save(); og.translate(q[0] + d[0] * i * 22, q[1] + d[1] * i * 22); og.rotate(Math.atan2(d[1], d[0])); og.lineCap = og.lineJoin = 'round';
        for (const [col, wd] of [['#140e08', 9], [GOLD, 5]]) { og.strokeStyle = col; og.lineWidth = wd; og.globalAlpha = lit; og.beginPath(); og.moveTo(-6, -13); og.lineTo(7, 0); og.lineTo(-6, 13); og.stroke(); }
        og.restore();
        taken.push([q[0] + d[0] * i * 22 - 9, q[1] + d[1] * i * 22 - 16, q[0] + d[0] * i * 22 + 10, q[1] + d[1] * i * 22 + 16]);
      }
      label(`${ordinal(jj.f)} fret`, [q[0] + d[0] * 56, q[1] + d[1] * 56], 8, GOLD, 20);
    }

    // the ball: its shadow on the wood, where it has just been, then itself
    const put = (o) => { const y = o.p.y + o.h, q = P(o.p.x, y, o.p.z); return [q[0], q[1] - BR * 0.95, 1 + 0.07 * o.h]; };
    const ball = ballAt(T, pressed);
    if (ball) {
      const g = P(ball.p.x, 0.1, ball.p.z), at = put(ball), hit = ball.age === undefined ? 0 : Math.exp(-ball.age / 0.05);
      og.save();
      og.fillStyle = `rgba(0,0,0,${(0.5 / (1 + ball.h * 0.9)) * ball.al})`;
      og.beginPath(); og.ellipse(g[0], g[1], BR * (0.95 + ball.h * 0.16), BR * (0.5 + ball.h * 0.08), 0.2, 0, 7); og.fill();
      if (ball.fly) for (let i = 9; i > 0; i--) {
        const was = ballAt(T - i * 0.013, pressed);
        if (!was || !was.fly) continue;
        const q = put(was);
        og.fillStyle = `rgba(255,206,112,${0.3 * (1 - i / 10)})`; circle(q, BR * (0.95 - i * 0.065)); og.fill();
      }
      const r = BR * at[2] * (96 / 46);
      og.globalAlpha = ball.al;
      og.translate(at[0], at[1] + BR * 0.3 * hit); og.scale(1 + 0.22 * hit, 1 - 0.28 * hit);
      og.drawImage(ballPic, -r, -r, r * 2, r * 2);
      og.restore();
      taken.push([at[0] - BR, at[1] - BR, at[0] + BR, at[1] + BR]);
    }

    // words go where they cover no dot
    for (const l of labels) {
      og.font = F(l.px, 900);
      const w = og.measureText(l.text).width + l.px * 1.3, hh = l.px * 1.65, r = l.r;
      const [px, py] = l.p;
      const tries = [[r + w / 2, 0], [0, -r - hh / 2], [-r - w / 2, 0], [0, r + hh / 2], [r + w / 2, -r], [-r - w / 2, -r], [r + w / 2, r], [-r - w / 2, r], [0, -r * 2 - hh], [0, r * 2 + hh], [r * 2 + w / 2, 0]];
      let best = null;
      if (l.up) tries.unshift([0, -r - hh / 2], [0, -r * 1.6 - hh]);
      for (const [dx, dy] of tries) {
        const x = Math.max(w / 2 + 8, Math.min(rightEdge - w / 2, px + dx)), y = Math.max(hh / 2 + 8, Math.min(H - hh / 2 - 8, py + dy));
        const over = taken.reduce((a, b) => a + Math.max(0, Math.min(b[2], x + w / 2) - Math.max(b[0], x - w / 2)) * Math.max(0, Math.min(b[3], y + hh / 2) - Math.max(b[1], y - hh / 2)), 0);
        if (!best || over < best.over) best = { x, y, over };
        if (!over) break;
      }
      pill(l.text, best.x, best.y, l.col, l.px);
      taken.push([best.x - w / 2, best.y - hh / 2, best.x + w / 2, best.y + hh / 2]);
    }

    cards(T, H, live ? cur : null, nextChord, G.hand[i0], spotNow || nowNote, strum);
    drawTab(now);
  }
  const v3b = new THREE.Vector3();

  const ordinal = (n) => `${n}${[, 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`;
  function pill(t, x, y, col, px) {
    og.save();
    og.font = F(px, 900);
    const w = og.measureText(t).width + px * 1.3, hh = px * 1.65;
    og.fillStyle = 'rgba(12,9,13,.9)'; og.strokeStyle = col; og.lineWidth = 2;
    og.beginPath(); og.roundRect(x - w / 2, y - hh / 2, w, hh, hh / 2); og.fill(); og.stroke();
    og.fillStyle = '#fff'; og.textAlign = 'center'; og.textBaseline = 'middle'; og.fillText(t, x, y + px * 0.07);
    og.restore();
  }
  function arrowHead(p, ang, sz, col) {
    og.save(); og.translate(...p); og.rotate(ang);
    og.fillStyle = col; og.strokeStyle = '#140e08'; og.lineWidth = 2;
    og.beginPath(); og.moveTo(sz * 0.6, 0); og.lineTo(-sz * 0.7, -sz * 0.7); og.lineTo(-sz * 0.7, sz * 0.7); og.closePath(); og.stroke(); og.fill();
    og.restore();
  }
  // a torn piece of setlist paper, with a little grain
  const papers = new Map(); // (its grain is a lot of small strokes: made once for each size, not on every note)
  function torn(g, w, hh) {
    const m = g.getTransform(), id = `${w}x${hh}@${m.a}`;
    if (!papers.has(id)) {
      const c = document.createElement('canvas');
      c.width = g.canvas.width; c.height = g.canvas.height;
      const pg = c.getContext('2d');
      pg.setTransform(m);
      tear(pg, w, hh);
      papers.clear();
      papers.set(id, c);
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(papers.get(id), 0, 0); g.restore();
  }
  function tear(g, w, hh) {
    let k = 7;
    const j = () => ((k = (k * 16807) % 2147483647) / 2147483647) * 6;
    g.beginPath();
    for (let x = 0; x <= w; x += 11) g.lineTo(Math.min(x, w - 1), 2 + j());
    g.lineTo(w - 3, hh - 8);
    for (let x = w; x >= 0; x -= 9) g.lineTo(Math.max(x, 1), hh - 2 - j() * 1.6);
    g.closePath();
    const gr = g.createLinearGradient(0, 0, w, hh);
    gr.addColorStop(0, '#efe6d2'); gr.addColorStop(1, '#d8ccb1');
    g.fillStyle = gr;
    g.fill();
    g.save(); g.clip();
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(80,60,35,${j() / 40})`; g.fillRect((j() / 6) * w, (j() / 6) * hh, 1.5, 1.5); }
    g.restore();
  }

  // ----- the paper card: the chord now (or where the hand is) and the chord to come -----
  let cardEl, main, next, bar, barBg, mainKey = '', nextKey = '';
  function cards(T, H, chord, nextChord, hand, nowNote, strum) {
    if (!cardEl) {
      const zoom = dpr / Math.min(1.5, devicePixelRatio || 1);
      cardEl = h('div', { style: `position:absolute;right:${16 * zoom}px;top:${14 * zoom}px;width:300px;height:${H - 28}px;transform:scale(${zoom});transform-origin:100% 0;pointer-events:none` });
      stageEl.append(cardEl);
      const big = Math.round(Math.max(230, Math.min(370, H - 230)));
      // drawn at the screen's own sharpness, laid out in the overlay's units
      const paper = (w, hh, style) => {
        const c = h('canvas', { style: `${style};width:${w}px;height:${hh}px` });
        c.width = Math.round(w * dpr); c.height = Math.round(hh * dpr);
        c.getContext('2d').scale(c.width / w, c.height / hh);
        return c;
      };
      main = paper(268, big, 'position:absolute;left:30px;top:0;filter:drop-shadow(0 10px 18px rgba(0,0,0,.75))');
      next = paper(230, 184, `position:absolute;left:49px;top:${big + 18}px;background:rgba(16,13,18,.92);border:1px solid rgba(242,181,68,.35);border-radius:10px`);
      barBg = h('div', { style: `position:absolute;left:8px;top:8px;width:8px;height:${big + 194}px;border-radius:6px;background:rgba(242,181,68,.18)` });
      bar = h('div', { style: `position:absolute;left:8px;width:8px;border-radius:6px;background:${GOLD}` });
      cardEl.append(main, next, barBg, bar);
    }
    const big = parseFloat(main.style.height);
    const ahead = [];
    if (!chord) for (let j = after(singles, T - 0.001); j < singles.length && singles[j].t <= T + 2; j++) ahead.push(singles[j]);
    if (!chord && nowNote) ahead.unshift(nowNote);
    const key = chord ? `c${chord.key}` : `n${hand}|${nowNote ? nowNote.key : ''}|${ahead.map((n) => n.key).join()}`;
    if (key !== mainKey) {
      mainKey = key;
      const g = main.getContext('2d');
      g.clearRect(0, 0, 268, big);
      torn(g, 268, big);
      g.fillStyle = '#1a140d'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      if (chord) {
        if (chord.card) chord = chord.card;
        // a chart with no chord names shows just the box, with more room for it
        if (chord.name) {
          g.font = F(chord.name.length > 4 ? 54 : chord.name.length > 2 ? 62 : 82);
          g.fillText(chord.name, 134, 86, 236);
        }
        if (chord.capo) { g.font = F(15, 750); g.fillStyle = '#8a3d12'; g.fillText(`capo ${chord.capo} · sounds ${chord.sounds}`, 134, big - 14, 236); g.fillStyle = '#1a140d'; }
        const y = chord.name ? 108 : 34;
        diagram(g, chord, 72, y, 136, big - y - (chord.capo ? 42 : 24), { ink: '#1a140d', line: 'rgba(26,20,13,.65)' });
      } else {
        g.font = F(17, 700);
        g.fillText('Index finger', 134, 34);
        g.font = F(54);
        g.fillText(`Fret ${hand}`, 134, 86);
        handBox(g, hand, ahead, nowNote, 72, 112, 140, big - 140);
      }
    }
    const soon = nextChord && nextChord.t - T < 3 ? nextChord : null;
    const nk = soon ? soon.key : '';
    if (nk !== nextKey && soon) {
      const g = next.getContext('2d');
      g.clearRect(0, 0, 230, 184);
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.fillStyle = '#b6ad9e'; g.font = F(17, 700); g.fillText('Next', 14, 28);
      g.fillStyle = '#f4efe4'; const nx = soon.card || soon;
      g.font = F(nx.name.length > 4 ? 22 : nx.name.length > 2 ? 27 : 34); g.fillText(nx.name, 14, 66, 100);
      diagram(g, nx, 136, 30, 78, 140, {});
    }
    nextKey = nk;
    next.style.display = barBg.style.display = bar.style.display = soon ? 'block' : 'none';
    if (soon) {
      let start = chord ? chord.t : soon.t - 3;
      if (chord) for (let i = after(groups, T) - 2; i >= 0 && groups[i].key === chord.key; i--) start = groups[i].t;
      const left = clamp01((soon.t - T) / Math.max(0.1, soon.t - start)), hh = big + 194;
      bar.style.top = `${8 + hh * (1 - left)}px`;
      bar.style.height = `${hh * left}px`;
    }
    main.style.transform = `rotate(-1.2deg) scale(${strum < POP ? 1 + 0.025 * (1 - strum / POP) : 1})`;
  }
  // the hand's four or five frets, drawn like a chord diagram, with the notes of the next moments
  function handBox(g, base, notes, nowNote, x, y, w, hh) {
    const top = Math.max(...notes.map((n) => n.f).filter((f) => f >= base && f < base + 5), base + 3);
    const rows = top - base + 1, sx = w / (I.n - 1), sy = hh / rows;
    g.strokeStyle = 'rgba(26,20,13,.65)'; g.lineWidth = 1.6; g.lineCap = 'round';
    for (let s = 0; s < I.n; s++) { g.beginPath(); g.moveTo(x + s * sx, y); g.lineTo(x + s * sx, y + rows * sy); g.stroke(); }
    for (let r = 0; r <= rows; r++) { g.beginPath(); g.moveTo(x, y + r * sy); g.lineTo(x + w, y + r * sy); g.stroke(); }
    g.fillStyle = '#1a140d'; g.font = F(20, 800); g.textAlign = 'right'; g.textBaseline = 'middle';
    for (let r = 0; r < rows; r++) g.fillText(String(base + r), x - 20, y + (r + 0.5) * sy);
    const R = Math.min(sx * 0.6, sy * 0.45), seen = new Set();
    const list = nowNote ? [...notes.filter((n) => n.key !== nowNote.key), nowNote] : notes;
    for (const n of list) {
      if (n.f < base || n.f >= base + rows || seen.has(n.key)) continue;
      seen.add(n.key);
      const on = nowNote && n.key === nowNote.key, r = on ? R : R * 0.6;
      g.fillStyle = STRING_COLORS[n.s]; g.strokeStyle = '#14100b'; g.lineWidth = on ? 3.5 : 1.5;
      g.beginPath(); g.arc(x + n.s * sx, y + (n.f - base + 0.5) * sy, r, 0, 7); g.fill(); g.stroke();
    }
  }

  // the same song clock the highway reads, smoothed between its small steps
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let vclock = engine.position || 0;
  let lastNow = performance.now();
  let lastTimeText = '';
  let lastPlaying = null;
  let raf = 0;
  let seen = 0, late = 0, lateAt0 = 0, settled = false;
  const step = (ts) => {
    if (closed) return;
    raf = requestAnimationFrame(step);
    const realDt = Math.min(0.25, (ts - lastNow) / 1000);
    lastNow = ts;
    // too much for the graphics card: a slightly softer picture rather than a jerky one (the ball stays sharp). It goes
    // by how many pictures came late, not by the time they took: a screen only ever shows them on its own beat
    if (engine.playing && !settled && realDt < 0.2 && ++seen > 0) {
      if (realDt > 0.0215) late++;
      if (seen >= 45) {
        const share = late / seen;
        seen = late = 0;
        if (share > 0.25 && size3d < SIZES.length - 1) {
          if (!lateAt0) lateAt0 = share;
          size3d++;
          seen = -20;
        } else if (share > 0.25 && share > lateAt0 * 0.85) { settled = true; size3d = 0; } // smaller didn't help: it isn't the picture's size
      }
    }
    const raw = engine.position || 0;
    if (!engine.playing || !Number.isFinite(vclock) || Math.abs(raw - vclock) > 0.2) {
      vclock = raw;
    } else {
      vclock += realDt * (engine.speed || 1);
      vclock += (raw - vclock) * Math.min(1, realDt * 4);
    }
    frame(vclock);
    const tt = `${fmt(Math.max(0, raw))} / ${fmt(engine.duration || 0)}`;
    if (tt !== lastTimeText) timeEl.textContent = lastTimeText = tt;
    if (lastPlaying !== !!engine.playing) {
      lastPlaying = !!engine.playing;
      playBtn.innerHTML = icon(lastPlaying ? 'pause' : 'play');
    }
  };

  back.onclick = () => close();
  playBtn.onclick = () => toggle();

  // closing frees everything made here
  function free() {
    if (closed) return;
    closed = true;
    savePrefs({ ...loadPrefs(), size: size3d });
    cancelAnimationFrame(raf);
    root.remove();
    Promise.resolve(compiling).then(freeAll); // (not while the graphics card is still being told about it)
  }
  function freeAll() {
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const m = o.material;
      if (m) for (const x of Array.isArray(m) ? m : [m]) x.dispose();
    });
    for (const m of Object.values(M)) if (m) m.dispose(); // (only one guitar has a pickguard)
    for (const t of texs) t.dispose();
    for (const m of strMats) m.dispose();
    if (scene.environment) scene.environment.dispose();
    for (const x of [lens, film, lensQuad, filmQuad, msRT, softRT]) x.dispose();
    renderer.dispose();
    for (const c of [ov, shade, pool, tabC, main, next]) if (c) c.width = c.height = 0;
    try {
      renderer.forceContextLoss();
    } catch (_) {}
  }

  build();
  setupLook();
  document.fonts.load(F(20)).then(stale, () => {}); // drawn again once the lettering is in
  // the first picture waits for the wood and the light, and for the graphics card to be ready with them
  const ready = Promise.allSettled(waits).then(async () => {
    if (closed) return;
    renderer.setRenderTarget(msRT);
    compiling = renderer.compileAsync(scene, camera).catch(() => {});
    renderer.setRenderTarget(null);
    await Promise.race([compiling, new Promise((ok) => setTimeout(ok, 4000))]);
    if (closed) return;
    renderer.shadowMap.needsUpdate = true;
    lastNow = performance.now();
    vclock = engine.position || 0;
    raf = requestAnimationFrame(step); // (first: a picture that fails must not stop the ones after it)
    stageEl.classList.remove('opening');
    frame(vclock);
  });
  const show = () => {
    dots = DOTS[loadPrefs().show] ? loadPrefs().show : 'plain';
    paintDots();
    stale();
    root.classList.remove('behind');
    picked.textContent = LOOKS.find((l) => l.id === look).name;
    picked.classList.add('on');
  };
  return { look, close: free, mark, show, ready };
}
