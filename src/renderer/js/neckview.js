/**
 * Watch on real guitar: the song's notes on a realistic 3D guitar or bass neck, seen from the
 * player's side (Watch › Watch on real guitar, top bar of the highway).
 *
 * Each note is a marker in its string's colour (the highway's and tab's colours) with the finger (1 to 4,
 * 0 for open) or the fret; a ring closes onto it and lands on the beat. The picked string rings and glows
 * from the fret to the bridge; bends curve it sideways to a target ring (½, full, release); slides leave a
 * trail; hammer-ons and pull-offs get a small arc; vibrato wobbles; a chord gets an outline and its name.
 * A faint band shows where the hand sits. The tab runs in its own strip above the picture.
 *
 * Everything is painted here (rosewood, flame-maple sunburst, pearl, the room), nothing is downloaded.
 *
 * It reads the same song clock as the highway (pause, seek and speed all follow) and only reads
 * the chart: nothing is scored here. Everything it makes on the graphics card is freed on close.
 *
 *   openNeckView({ engine, toggle, tab, title, sub, onClose }) → { close }
 *   neckOpen() → true while the view is up
 */
import * as THREE from '../vendor/three/three.module.min.js';
import { EffectComposer } from '../vendor/three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/addons/postprocessing/OutputPass.js';
import { BokehPass } from '../vendor/three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from '../vendor/three/addons/postprocessing/ShaderPass.js';
import { h, icon, esc } from './ui.js';

const KEY = 'stagehand.neckview';
const K = 92 / 60; // the scene counts in beats at 92 per minute; the song's seconds are scaled to that
const LOOK = 1.6; // beats of notes shown ahead
const STRING_COLORS = ['#ff4b55', '#ffcf3a', '#3da5ff', '#ff9a3c', '#45d07c', '#b67dff']; // the same as the highway and tab
const OPEN = { guitar: [40, 45, 50, 55, 59, 64], bass: [28, 33, 38, 43] };
const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const SHAPES = {
  guitar: { L: 64.8, w0: 4.3, w12: 5.25, n: 6, frets: 22, joint: 16, cm: 0.58, body: 1, r: [0.058, 0.046, 0.036, 0.022, 0.017, 0.0135], wound: 3 },
  bass: { L: 86.4, w0: 3.9, w12: 5.3, n: 4, frets: 20, joint: 15, cm: 0.62, body: 1.22, r: [0.1, 0.085, 0.067, 0.05], wound: 4 },
};

let current = null;
export const neckOpen = () => !!current;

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
    const n = { t: t * K, s: x.s, f: x.f, d: Math.max(sus || 0, 0.14) * K, g: 0 };
    if (x.f > 0) n.g = finger > 0 ? finger : Math.max(1, Math.min(4, x.f - Math.max(1, anchorAt(t).fret) + 1));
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
  const lastOn = [];
  let maxD = 0;
  let maxF = 0;
  for (const n of out) {
    const p = lastOn[n.s];
    if (n.tech && p && n.t - p.t < 1.2 * K && n.t > p.t) n.prev = p;
    lastOn[n.s] = n;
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

export function openNeckView({ engine, toggle, tab, title = '', sub = '', onClose } = {}) {
  if (current || !tab) return current;
  const kind = tab.type === 'bass' || tab.strings === 4 ? 'bass' : 'guitar';
  let label = loadPrefs().dots === 'fret' ? 'fret' : 'finger';
  const data = prepare(tab, kind);
  const texs = [];

  // the page: a top bar, the tab strip, then the picture with two small labels over it
  const back = h('button.hw-back', { type: 'button', title: 'Back (Esc)', html: `${icon('chevronLeft')}<span>Back</span>` });
  const titleBox = h('div.hw-title', { html: `<b>${esc(title)}</b><span>${esc(sub)}</span>` });
  const playBtn = h('button.hw-play', { type: 'button', title: 'Play / pause (Space)' });
  const timeEl = h('div.hw-time');
  const dotsBtn = h('button.hw-chip', { type: 'button', title: 'What the note markers show: which finger, or which fret' });
  const top = h('div.nv-top', null, back, titleBox, h('div.hw-transport', null, playBtn, timeEl), h('span.nv-grow'), dotsBtn);
  const tabC = h('canvas.nv-tab');
  const stageEl = h('div.nv-stage');
  const cvs = h('canvas.nv-gl');
  const chordEl = h('div.nv-chord');
  const hintEl = h('div.nv-hint');
  stageEl.append(cvs, h('div.nv-vignette'), chordEl, hintEl);
  const root = h('div.nv-root', { role: 'dialog', 'aria-label': 'Watch on real guitar' }, top, tabC, stageEl);
  const paintDots = () => (dotsBtn.textContent = label === 'finger' ? 'Markers: finger' : 'Markers: fret');
  paintDots();
  dotsBtn.onclick = () => {
    label = label === 'finger' ? 'fret' : 'finger';
    savePrefs({ ...loadPrefs(), dots: label });
    paintDots();
  };
  document.body.append(root);

  const tc = tabC.getContext('2d');
  let win = [];
  const near = (a, b) => {
    const out = [];
    for (let i = lowerBound(data.notes, a - data.maxD); i < data.notes.length && data.notes[i].t <= b; i++) if (data.notes[i].t + data.notes[i].d >= a) out.push(data.notes[i]);
    return out;
  };

  const NV = { ...SHAPES[kind] };
  NV.frets = Math.max(NV.frets, Math.min(24, data.maxF));
  NV.names = stringNames(tab, kind);
  // each string keeps its colour from the highway and the tab: red low E, yellow A, blue D, orange G, green B, purple high e
  const COL = STRING_COLORS.map((c) => new THREE.Color(c));
  const rgb = (s, k = 1) => [COL[s].r * k, COL[s].g * k, COL[s].b * k];
  let I, fx, wAt, xe, group;
  let strings = [];
  let fretNums = [];
  let camX = null;
  let anchorS = 1;

  // ---------- renderer, camera, light ----------
  const renderer = new THREE.WebGLRenderer({ canvas: cvs, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 400);
  // multisampled, so strings and fret wire stay smooth
  const msRT = new THREE.WebGLRenderTarget(512, 512, { samples: 8, type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, msRT);
  composer.addPass(new RenderPass(scene, camera));
  // a camera lens: sharp where the hand plays, softly out of focus further along the neck and behind.
  // Glows, rings and labels live on layer 1: they are drawn after the lens, so they stay crisp.
  renderer.shadowMap.autoUpdate = false; // shadows are drawn once a picture, not once per pass
  const dof = new BokehPass(scene, camera, { focus: 28, aperture: 0.0003, maxblur: 0.006 });
  {
    const run = dof.render.bind(dof);
    dof.render = (...args) => {
      const bgk = scene.background;
      scene.background = null;
      run(...args);
      scene.background = bgk;
    };
  }
  composer.addPass(dof);
  const overlay = new RenderPass(scene, camera);
  overlay.clear = false;
  {
    const run = overlay.render.bind(overlay);
    overlay.render = (...args) => {
      const bgk = scene.background;
      scene.background = null;
      camera.layers.set(1);
      run(...args);
      camera.layers.set(0);
      scene.background = bgk;
    };
  }
  composer.addPass(overlay);
  // only the lit-up notes are bright enough to glow; the guitar itself never blooms
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.5, 0.5, 1.05);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  // a whisper of film grain, so flat dark areas don't look computer-made
  const grain = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, t: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D tDiffuse; uniform float t; varying vec2 vUv; void main() { vec4 c = texture2D(tDiffuse, vUv); float n = fract(sin(dot(vUv * 917.3 + t, vec2(12.9898, 78.233))) * 43758.5453); c.rgb += (n - 0.5) * 0.026; gl_FragColor = c; }',
  });
  composer.addPass(grain);

  // studio reflections: one big soft box overhead, two tall strips at the sides, a dark floor
  {
    const pm = new THREE.PMREMGenerator(renderer);
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.SphereGeometry(80, 32, 16), new THREE.MeshBasicMaterial({ color: 0x0b0a0a, side: THREE.BackSide })));
    const panel = (c, k, p, s) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...s), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) }));
      m.position.set(...p);
      env.add(m);
    };
    panel(0xfff4e6, 3.2, [0, 50, 6], [46, 1, 26]);
    panel(0xffd9b0, 1.6, [-48, 14, 16], [1, 30, 12]);
    panel(0xc9d6ff, 1.1, [48, 16, -12], [1, 30, 12]);
    panel(0xffffff, 0.9, [8, 18, 52], [30, 10, 1]);
    panel(0x1a1614, 1, [0, -30, 0], [120, 1, 120]);
    scene.environment = pm.fromScene(env, 0.035).texture;
    scene.environmentIntensity = 0.85;
    env.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    pm.dispose();
  }
  const key = new THREE.DirectionalLight(0xfff1df, 2.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 110 });
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  const fill = new THREE.DirectionalLight(0xb8c6ff, 0.35);
  const rim = new THREE.DirectionalLight(0xffc690, 0.9);
  scene.add(key, key.target, fill, fill.target, rim, rim.target, new THREE.HemisphereLight(0xd8d4ff, 0x20140c, 0.25));

  // ---------- textures (all painted here, nothing downloaded) ----------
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
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const hash = (x, y) => {
    let k = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
    k = Math.imul(k ^ (k >>> 13), 1274126177);
    return ((k ^ (k >>> 16)) >>> 0) / 4294967295;
  };
  const vnoise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (x, y, o = 4) => {
    let s = 0, a = 0.5, f = 1;
    for (let i = 0; i < o; i++) {
      s += a * vnoise(x * f, y * f);
      f *= 2.03;
      a *= 0.5;
    }
    return s;
  };
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const ramp = (stops, t) => {
    t = Math.max(0, Math.min(1, t));
    for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) return mix3(stops[i - 1][1], stops[i][1], (t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
    return stops[stops.length - 1][1];
  };
  function pixels(g, w, hh, fn) {
    const img = g.createImageData(w, hh);
    const d = img.data;
    for (let y = 0; y < hh; y++)
      for (let x = 0; x < w; x++) {
        const c = fn(x, y), i = (y * w + x) * 4;
        d[i] = c[0];
        d[i + 1] = c[1];
        d[i + 2] = c[2];
        d[i + 3] = 255;
      }
    g.putImageData(img, 0, 0);
  }
  // rosewood: long wavy grain with darker streaks, fine lines and open pores (also used as its bump)
  const ROSE = [[0, [24, 12, 8]], [0.35, [42, 22, 13]], [0.62, [64, 35, 20]], [0.85, [88, 50, 29]], [1, [104, 62, 36]]];
  const woodTex = canvasTex(2048, 256, (g, w, hh) => {
    pixels(g, w, hh, (x, y) => {
      const yy = y + 34 * fbm(x * 0.0016, y * 0.012, 3);
      const band = fbm(x * 0.0035, yy * 0.07, 4);
      const fine = vnoise(x * 0.02, yy * 0.75);
      const streak = Math.pow(fbm(x * 0.0012 + 7, yy * 0.03, 3), 2.2);
      return ramp(ROSE, band * 0.95 + fine * 0.22 - streak * 0.55 + 0.05);
    });
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = `rgba(6,2,1,${0.25 + rnd() * 0.45})`;
      g.fillRect(rnd() * w, rnd() * hh, 2 + rnd() * 10, 0.7 + rnd() * 0.8);
    }
  });
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  const woodBase = document.createElement('canvas');
  woodBase.width = woodTex.image.width;
  woodBase.height = woodTex.image.height;
  woodBase.getContext('2d').drawImage(woodTex.image, 0, 0);
  const woodBump = new THREE.CanvasTexture(woodBase);
  woodBump.wrapS = woodBump.wrapT = THREE.RepeatWrapping;
  texs.push(woodBump);
  // carved flame-maple top under a sunburst finish (amber centre to near-black edge)
  const BURST = kind === 'bass'
    ? [[0, [214, 150, 70]], [0.42, [176, 92, 34]], [0.7, [96, 36, 14]], [0.88, [36, 10, 5]], [1, [12, 4, 3]]]
    : [[0, [236, 172, 78]], [0.4, [206, 118, 40]], [0.68, [120, 44, 14]], [0.87, [42, 12, 5]], [1, [14, 4, 3]]];
  const burstTex = canvasTex(1024, 1024, (g, w, hh) => {
    pixels(g, w, hh, (x, y) => {
      const nx = x / w, ny = y / hh, r = Math.hypot((nx - 0.55) * 1.05, (ny - 0.5) * 1.25) / 0.62;
      const my = Math.abs(ny - 0.5);
      const flame = Math.sin(nx * 150 + fbm(nx * 4, my * 14, 3) * 9 + my * 10);
      const fig = 0.88 + 0.12 * flame * (0.6 + 0.4 * fbm(nx * 6, my * 3, 2));
      const c = ramp(BURST, r + (fbm(nx * 3, ny * 3, 2) - 0.5) * 0.08);
      return [c[0] * fig, c[1] * fig, c[2] * fig];
    });
  });
  // mother of pearl: milky with faint pink, green and blue clouds
  const pearlTex = canvasTex(256, 256, (g, w, hh) => {
    pixels(g, w, hh, (x, y) => {
      const a = fbm(x * 0.03, y * 0.03, 3), b = fbm(x * 0.05 + 9, y * 0.02, 3);
      return [150 + a * 36, 146 + b * 40, 140 + (1 - a) * 42];
    });
  });
  // the winding on wound strings: fine slanted ridges, as a bump
  const windTex = canvasTex(64, 64, (g, w, hh) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, hh);
    for (let i = -2; i < 10; i++) {
      const x = i * 8;
      const gr = g.createLinearGradient(x, 0, x + 8, 0);
      gr.addColorStop(0, '#fff');
      gr.addColorStop(0.5, '#2a2a2a');
      gr.addColorStop(1, '#fff');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 8, 0);
      g.lineTo(x + 24, hh);
      g.lineTo(x + 16, hh);
      g.fill();
    }
  }, false);
  windTex.wrapS = windTex.wrapT = THREE.RepeatWrapping;
  // the backdrop: a dark room, one warm pool of light behind the neck, a few soft out-of-focus lights
  const bgTex = canvasTex(1280, 720, (g, w, hh) => {
    g.fillStyle = '#060508';
    g.fillRect(0, 0, w, hh);
    const pool = g.createRadialGradient(w * 0.58, hh * 0.42, 10, w * 0.58, hh * 0.45, w * 0.62);
    pool.addColorStop(0, 'rgba(70,48,34,.95)');
    pool.addColorStop(0.45, 'rgba(30,20,18,.8)');
    pool.addColorStop(1, 'rgba(6,5,8,0)');
    g.fillStyle = pool;
    g.fillRect(0, 0, w, hh);
    g.globalCompositeOperation = 'lighter';
    g.filter = 'blur(6px)';
    const tints = ['255,190,120', '255,170,90', '150,170,255', '255,140,110'];
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w, y = hh * (0.05 + rnd() * 0.5), r = 10 + rnd() * 34, c = tints[i % 4];
      const gr = g.createRadialGradient(x, y, r * 0.7, x, y, r);
      gr.addColorStop(0, `rgba(${c},${0.05 + rnd() * 0.09})`);
      gr.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    }
    g.filter = 'none';
    g.globalCompositeOperation = 'source-over';
  });
  scene.background = bgTex;

  // ---------- materials ----------
  const M = {
    board: new THREE.MeshStandardMaterial({ map: woodTex, bumpMap: woodBump, bumpScale: 0.9, roughness: 0.62, envMapIntensity: 0.35 }),
    neck: new THREE.MeshPhysicalMaterial({ color: kind === 'bass' ? 0x2a1a12 : 0x4a2412, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.35, envMapIntensity: 0.7 }),
    bind: new THREE.MeshPhysicalMaterial({ color: 0xc9b994, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.35, envMapIntensity: 0.35 }),
    bone: new THREE.MeshStandardMaterial({ color: 0xeadfc8, roughness: 0.55, envMapIntensity: 0.4 }),
    fret: new THREE.MeshStandardMaterial({ color: 0xd8d6d0, metalness: 1, roughness: 0.26, envMapIntensity: 1 }),
    pearl: new THREE.MeshPhysicalMaterial({ map: pearlTex, roughness: 0.3, iridescence: 0.7, iridescenceIOR: 1.35, iridescenceThicknessRange: [220, 520], envMapIntensity: 0.22 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xc9ccd2, metalness: 1, roughness: 0.16, envMapIntensity: 1 }),
    nickel: new THREE.MeshStandardMaterial({ color: 0xb9b6ae, metalness: 1, roughness: 0.3, envMapIntensity: 0.9 }),
    plain: new THREE.MeshStandardMaterial({ color: 0xe4e6ea, metalness: 1, roughness: 0.22, envMapIntensity: 0.9 }),
    wound: new THREE.MeshStandardMaterial({ color: 0xc6c0b0, metalness: 1, roughness: 0.38, bumpMap: windTex, bumpScale: 1.2, envMapIntensity: 0.85 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x121213, roughness: 0.55, envMapIntensity: 0.4 }),
    body: new THREE.MeshPhysicalMaterial({ map: burstTex, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.55 }),
    zone: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, depthWrite: false, toneMapped: false }),
  };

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
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5, curveSegments: 64 });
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
    const g = new THREE.ExtrudeGeometry(rrect(sx - 2 * b, szz - 2 * b, Math.max(0.01, r - b)), { depth: Math.max(0.01, sy - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 4, curveSegments: 8 });
    g.rotateX(-Math.PI / 2);
    g.computeBoundingBox();
    g.translate(0, -(g.boundingBox.max.y + g.boundingBox.min.y) / 2, 0);
    const m = mesh(g, mat);
    m.position.set(x, y, z);
    return m;
  }
  function cyl(r, len, mat, x, y, z, axis, seg = 24) {
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    const m = mesh(g, mat);
    m.position.set(x, y, z);
    return m;
  }
  // the back of the neck: a rounded C shape swept along its length, a little deeper toward the body
  function neckBack(x0, x1) {
    const SEG = 60, COLS = 28, pos = [], idx = [];
    for (let i = 0; i <= SEG; i++) {
      const x = x0 + ((x1 - x0) * i) / SEG, hw = wAt(Math.max(0, Math.min(x, xe))) / 2 + 0.2;
      const D = 1.75 + 0.45 * Math.min(1, Math.max(0, x) / (I.L * 0.55));
      for (let j = 0; j <= COLS; j++) {
        const th = (Math.PI * j) / COLS;
        pos.push(x, -0.5 - D * Math.pow(Math.sin(th), 0.72), hw * Math.cos(th));
      }
    }
    for (let i = 0; i < SEG; i++)
      for (let j = 0; j < COLS; j++) {
        const a = i * (COLS + 1) + j, b = a + COLS + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return mesh(g, M.neck);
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
  const TUBE_SEG = 240, TUBE_RAD = 10;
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
  const zone = new THREE.Mesh(new THREE.BufferGeometry(), M.zone);
  zone.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  zone.geometry.setIndex([0, 2, 1, 1, 2, 3]);
  zone.renderOrder = 2;
  zone.frustumCulled = false;

  // soft shade where the fret wire meets the wood, at the nut, and along both edges of the board
  function shadeBoard() {
    const c = woodTex.image, g = c.getContext('2d'), W = c.width, H = c.height, wb = wAt(xe) + 0.4;
    g.drawImage(woodBase, 0, 0);
    const row = (z) => H * (0.5 + z / wb);
    g.save();
    g.filter = 'blur(5px)';
    g.strokeStyle = 'rgba(0,0,0,.5)';
    g.lineWidth = 12;
    for (const sg of [1, -1]) {
      g.beginPath();
      g.moveTo(0, row((sg * I.w0) / 2));
      g.lineTo(W, row((sg * wAt(xe)) / 2));
      g.stroke();
    }
    g.restore();
    const band = (px, r, a) => {
      const gr = g.createLinearGradient(px - r, 0, px + r, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(0.5, `rgba(0,0,0,${a})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(px - r, 0, 2 * r, H);
    };
    band(0, 16, 0.6);
    for (let k = 1; k <= I.frets; k++) band((fx(k) / xe) * W, 9, 0.42);
    woodTex.needsUpdate = true;
  }

  function build() {
    if (group) {
      scene.remove(group);
      group.traverse((o) => o.geometry && o.geometry.dispose());
    }
    group = new THREE.Group();
    scene.add(group);
    fx = (n) => I.L * (1 - Math.pow(2, -n / 12));
    wAt = (x) => I.w0 + ((I.w12 - I.w0) * Math.max(x, 0)) / (I.L / 2);
    xe = fx(I.frets) + 0.7;
    const w0 = I.w0, we = wAt(xe), L = I.L, n = I.n;
    for (const t of [woodTex, woodBump]) {
      t.repeat.set(1 / xe, 1 / (we + 0.4));
      t.offset.set(0, 0.5);
    }
    shadeBoard();
    // fretboard with a thin cream binding along both edges, and the rounded neck under it
    slab(shapeOf([[0, -w0 / 2], [xe, -we / 2], [xe, we / 2], [0, w0 / 2]]), 0.5, M.board, 0);
    for (const sg of [1, -1]) slab(shapeOf([[0, sg * w0 / 2], [xe, sg * we / 2], [xe, sg * (we / 2 + 0.1)], [0, sg * (w0 / 2 + 0.1)]]), 0.5, M.bind, 0.004);
    neckBack(-1.2, xe + 6);
    // side dots on the binding the player looks at, and pearl dot inlays on the board
    const marks = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24].filter((k) => k <= I.frets);
    for (const k of marks) {
      const x = (fx(k - 1) + fx(k)) / 2, w = wAt(x), dbl = k % 12 === 0;
      for (const dz of dbl ? [-w * 0.22, w * 0.22] : [0]) {
        const g = new THREE.CylinderGeometry(0.3, 0.3, 0.02, 40);
        const m = mesh(g, M.pearl, false);
        m.position.set(x, 0.003, dz);
      }
      for (const dx of dbl ? [-0.28, 0.28] : [0]) {
        const g = new THREE.CylinderGeometry(0.09, 0.09, 0.02, 20);
        g.rotateX(Math.PI / 2);
        const m = mesh(g, M.pearl, false);
        m.position.set(x + dx, -0.2, w / 2 + 0.105);
      }
    }
    // fret wire: a crowned bead half sunk into the board, ends dressed round
    for (let k = 1; k <= I.frets; k++) {
      const x = fx(k), len = wAt(x) - 0.12;
      const g = new THREE.CapsuleGeometry(0.075, len, 8, 16);
      g.rotateX(Math.PI / 2);
      g.scale(0.9, 1, 1);
      const m = mesh(g, M.fret);
      m.position.set(x, 0.01, 0);
    }
    // bone nut with its string slots behind it
    rbox(0.5, 0.62, w0 + 0.32, M.bone, -0.25, 0.06, 0, 0.12);
    // headstock: gloss black, tuners in a row along the player's side
    const hs = n === 6 ? 19 : 22, gap = n === 6 ? 2.45 : 3.7;
    slab(shapeOf([[0, -w0 / 2], [-1.5, -w0 / 2 - 0.35], [-hs + 2, -w0 / 2 - 0.9], [-hs, -w0 / 2 - 0.2], [-hs, w0 / 2 + 2.4], [-hs + 3, w0 / 2 + 3.4], [-3, w0 / 2 + 2.6], [-1.5, w0 / 2 + 0.5], [0, w0 / 2]]), 1.3, M.neck, -0.5, 0.18);
    const posts = [];
    for (let s = 0; s < n; s++) {
      const px = -4.2 - s * gap, pz = w0 / 2 + 1.4;
      cyl(0.42, 0.12, M.chrome, px, -0.44, pz, 'y'); // washer
      cyl(n === 6 ? 0.2 : 0.3, 1.15, M.chrome, px, 0.08, pz, 'y'); // post
      cyl(0.13, 2.6, M.chrome, px, -1.4, pz + 1.3, 'z'); // shaft out the side
      rbox(0.7, 0.28, 1.0, M.chrome, px, -1.4, pz + 2.9, 0.13); // key
      posts.push([px, pz]);
    }
    // strings past the nut, wound onto their posts
    for (let s = 0; s < n; s++) {
      const [px, pz] = posts[s], r = I.r[s] * 1.4, mat = s < I.wound ? M.wound : M.plain;
      const a = new THREE.Vector3(0, sh(0), sz(s, 0)), b = new THREE.Vector3(px + 0.1, 0.55, pz - (n === 6 ? 0.2 : 0.3));
      mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 8, r, 8), mat);
      cyl((n === 6 ? 0.2 : 0.3) + r * 1.5, 0.28, mat, px, 0.5, pz, 'y');
    }
    // the body: carved sunburst top with cream binding, glued in at the heel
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
    slab(new THREE.Shape(bp), 4.3, M.bind, -1.6, 0);
    slab(bs, 4.4, M.body, -1.42, 0.62);
    burstTex.repeat.set(1 / (47 * kk), 1 / (36 * kk));
    burstTex.offset.set(-(j - 4 * kk) / (47 * kk), 0.5);
    // two humbuckers in cream surrounds, black bobbins and nickel pole pieces
    const ps = n === 6 ? [xe + 3.2, L - 5.2] : [L - 17, L - 9];
    for (const px of ps) {
      const sp = spAt(px), zl = sp * (n - 1) + 2.4;
      rbox(5.2, 0.5, zl + 1.4, M.plastic, px, -1.05, 0, 0.5);
      rbox(4.1, 0.5, zl, M.nickel, px, -0.62, 0, 0.3);
      for (let s = 0; s < n; s++) cyl(0.18, 0.1, M.chrome, px - 1.0, -0.33, sz(s, px), 'y', 20);
    }
    // tune-o-matic bridge with saddles, and a stop tailpiece behind it
    const zb = spAt(L) * (n - 1) + 2.4;
    rbox(1.05, 0.7, zb, M.chrome, L + 0.35, -0.68, 0, 0.2);
    for (let s = 0; s < n; s++) rbox(0.78, 0.46, spAt(L) * 0.8, M.chrome, L, -0.1, sz(s, L), 0.12);
    for (const zz of [-1, 1]) cyl(0.3, 1.25, M.chrome, L + 0.35, -0.62, zz * (zb / 2 + 0.4), 'y');
    rbox(1.5, 1.0, zb + 1.2, M.chrome, L + 5.2, -0.9, 0, 0.42);
    for (const zz of [-1, 1]) cyl(0.42, 0.9, M.chrome, L + 5.2, -1.1, zz * (zb / 2 + 0.85), 'y');
    windTex.repeat.set((L + 5) / (I.r[0] * 1.1) / 8, 1);
    // the strings are made once and reshaped in place each picture (they bend and ring);
    // making a new tube per ringing string every picture made chords stutter
    strings = [];
    for (let s = 0; s < n; s++) {
      const m = new THREE.Mesh(new THREE.TubeGeometry(new SCurve(stringFn(s, null), 0, L + 5), TUBE_SEG, I.r[s] * 1.4, TUBE_RAD), s < I.wound ? M.wound : M.plain);
      m.castShadow = true;
      m.frustumCulled = false; // (it moves; its first bounds would go stale)
      group.add(m);
      strings.push({ m, key: '-', glow: Array.from({ length: 65 }, () => new THREE.Vector3()) });
    }
    // fret numbers, small, along the player's edge of the neck
    fretNums = [];
    for (let k = 1; k <= I.frets; k++) {
      const sp = sprite(), x = (fx(k - 1) + fx(k)) / 2;
      sp.position.set(x, -0.7, wAt(x) / 2 + 0.95);
      fretNums.push(sp);
      group.add(sp);
    }
    group.add(zone);
    pool.forEach((p) => group.add(p));
    pucks.forEach((p) => group.add(p.m));
    ribs.forEach((r) => group.add(r.mesh));
  }

  // ---------- sprites: note markers and small labels ----------
  const texCache = {};
  const tex = (k, w, hh, draw) => texCache[k] || (texCache[k] = canvasTex(w, hh, draw));
  const CS = 256, CR = 100, CK = (2 * CR) / CS; // marker picture size, marker radius, share of the picture it fills
  const FONT = (wt, px) => `${wt} ${px}px "Segoe UI Variable Display","Segoe UI",system-ui,sans-serif`;
  const shade = (hex, k) => {
    const c = new THREE.Color(hex);
    c.offsetHSL(0, 0, k);
    return '#' + c.getHexString();
  };
  // where a bend or slide has to arrive: a dashed ring, solid once it's reached
  function ghostTex(s, lock) {
    return tex(`g${s}${lock}`, CS, CS, (g) => {
      const c = CS / 2, r = CR, col = STRING_COLORS[s];
      g.fillStyle = lock ? col + '30' : col + '1a';
      g.beginPath();
      g.arc(c, c, r, 0, 7);
      g.fill();
      g.lineWidth = lock ? 14 : 10;
      g.strokeStyle = lock ? '#fff' : col;
      g.lineCap = 'round';
      if (!lock) g.setLineDash([26, 20]);
      g.beginPath();
      g.arc(c, c, r - 7, 0, 7);
      g.stroke();
    });
  }
  function fretTex(k, hot) {
    return tex(`f${k}${hot}`, 128, 96, (g) => {
      g.font = FONT(hot ? 800 : 600, hot ? 64 : 52);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.shadowColor = 'rgba(0,0,0,.9)';
      g.shadowBlur = 8;
      g.fillStyle = hot ? '#ffffff' : 'rgba(214,206,194,.62)';
      g.fillText(String(k), 64, 50);
    });
  }
  function pillTex(t, s) {
    return tex(`p${t}${s}`, 256, 96, (g, w, hh) => {
      g.font = FONT(800, 50);
      const tw = g.measureText(t).width + 44, x = (w - tw) / 2;
      g.fillStyle = 'rgba(12,11,14,.92)';
      g.beginPath();
      g.roundRect(x, 12, tw, hh - 24, (hh - 24) / 2);
      g.fill();
      g.lineWidth = 5;
      g.strokeStyle = STRING_COLORS[s];
      g.stroke();
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(t, w / 2, hh / 2 + 2);
    });
  }
  function tagTex(t, s) {
    return tex(`t${t}${s}`, 96, 96, (g) => {
      g.fillStyle = 'rgba(12,11,14,.94)';
      g.beginPath();
      g.arc(48, 48, 38, 0, 7);
      g.fill();
      g.lineWidth = 5;
      g.strokeStyle = STRING_COLORS[s];
      g.stroke();
      g.font = FONT(800, 50);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fff';
      g.fillText(t, 48, 51);
    });
  }
  function glowTex() {
    return tex('glow', 128, 128, (g) => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.2, 'rgba(255,255,255,.5)');
      r.addColorStop(0.55, 'rgba(255,255,255,.12)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 128, 128);
    });
  }
  function sprite() {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, depthWrite: false, toneMapped: false, transparent: true }));
    s.renderOrder = 10;
    s.layers.set(1);
    return s;
  }
  const pool = Array.from({ length: 220 }, sprite);
  let used = 0;
  // glow: colour multiplier (above 1 blooms); tint: a THREE.Color for the glow sprites
  function put(t, x, y, z, size, op = 1, glow = 1, order = 10, aspect = 1, add = false, tint = null) {
    const s = pool[used++];
    if (!s) return;
    s.visible = true;
    s.material.map = t;
    s.material.opacity = op;
    s.material.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending;
    if (tint) s.material.color.copy(tint).multiplyScalar(glow);
    else s.material.color.setScalar(glow);
    s.position.set(x, y, z);
    s.scale.set(size * aspect, size, 1);
    s.renderOrder = order;
  }

  // ---------- note discs: small glossy pucks in the string's colour that sit on the string, cast a real
  // shadow and catch the studio light; the finger (or fret) is printed on top, turned to read upright ----------
  const PR = 1, PH = 0.36, PE = 0.13;
  const puckGeo = (() => {
    const V = THREE.Vector2, P = [new V(0, 0), new V(PR - PE, 0)];
    for (let i = 1; i <= 6; i++) {
      const a = -Math.PI / 2 + ((Math.PI / 2) * i) / 6;
      P.push(new V(PR - PE + PE * Math.cos(a), PE + PE * Math.sin(a)));
    }
    for (let i = 0; i <= 6; i++) {
      const a = ((Math.PI / 2) * i) / 6;
      P.push(new V(PR - PE + PE * Math.cos(a), PH - PE + PE * Math.sin(a)));
    }
    P.push(new V(0.5, PH + 0.025), new V(0, PH + 0.03));
    return new THREE.LatheGeometry(P, 56);
  })();
  const decalGeo = new THREE.CircleGeometry(0.74, 48);
  // the number on a disc: dark on a lit disc (as in the tab strip), white on the others
  function digitTex(t, mode) {
    return tex(`d${t}${mode}`, 128, 128, (g) => {
      g.font = FONT(800, t.length > 1 ? 70 : 92);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (mode === 'on') {
        g.shadowColor = 'rgba(255,255,255,.45)';
        g.shadowBlur = 6;
        g.fillStyle = '#16120e';
      } else {
        g.shadowColor = 'rgba(0,0,0,.7)';
        g.shadowBlur = 8;
        g.shadowOffsetY = 2;
        g.fillStyle = mode === 'later' ? 'rgba(255,255,255,.8)' : '#fff';
      }
      g.fillText(t, 64, 69);
    });
  }
  const pucks = [];
  for (let i = 0; i < 90; i++) {
    const m = new THREE.Mesh(puckGeo, new THREE.MeshPhysicalMaterial({ roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 0.75 }));
    m.castShadow = true;
    m.visible = false;
    m.renderOrder = 6;
    const d = new THREE.Mesh(decalGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    d.position.y = PH + 0.036;
    d.rotation.x = -Math.PI / 2;
    d.renderOrder = 7;
    m.add(d);
    pucks.push({ m, d });
  }
  let puckUsed = 0;
  const _pm = new THREE.Matrix4(), _pn = new THREE.Vector3(), _pu = new THREE.Vector3(), _pr = new THREE.Vector3(), _pd = new THREE.Vector3(), _pc = new THREE.Vector3();
  // (x, y, z): where its base sits; size: across; state: on (being played), next, later
  function puck(s, state, txt, x, y, z, size, op) {
    const P = pucks[puckUsed++];
    if (!P) return;
    const { m, d } = P, mat = m.material, c = COL[s];
    // lies on the board, tipped part of the way toward the camera so the number reads easily
    _pc.subVectors(camL, _pd.set(x, y, z)).normalize();
    _pn.set(0, 1, 0).lerp(_pc, 0.45).normalize();
    _pu.copy(camU).addScaledVector(_pn, -camU.dot(_pn)).normalize();
    _pr.crossVectors(_pu, _pn);
    _pm.makeBasis(_pr, _pn, _pu.negate());
    m.quaternion.setFromRotationMatrix(_pm);
    m.position.set(x, y, z);
    m.scale.setScalar(size / 2);
    m.visible = true;
    mat.color.copy(c);
    mat.emissive.copy(c);
    if (state === 'on') mat.emissiveIntensity = 0.22;
    else if (state === 'next') mat.emissiveIntensity = 0.12;
    else {
      mat.color.multiplyScalar(0.32);
      mat.emissiveIntensity = 0.06;
    }
    mat.opacity = op;
    mat.transparent = op < 0.999;
    d.material.map = digitTex(txt, state);
    d.material.opacity = op;
  }

  // ---------- ribbons: soft lines that always face the camera (string glow, trails, arcs, rings, outlines) ----------
  const RIBN = 72, RIBP = 96, ribs = [];
  let ribUsed = 0;
  const camL = new THREE.Vector3(), camR = new THREE.Vector3(), camU = new THREE.Vector3(), _T = new THREE.Vector3(), _S = new THREE.Vector3(), _V = new THREE.Vector3();
  {
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const idx = [];
    for (let k = 0; k < RIBP - 1; k++)
      for (let j = 0; j < 3; j++) {
        const a = k * 4 + j, b = a + 1, c = a + 4, d = a + 5;
        idx.push(a, b, c, b, d, c);
      }
    for (let i = 0; i < RIBN; i++) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RIBP * 12), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(RIBP * 16), 4).setUsage(THREE.DynamicDrawUsage));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, mat);
      m.frustumCulled = false;
      m.visible = false;
      m.layers.set(1);
      ribs.push({ mesh: m, g });
    }
  }
  const WHITE = [1, 1, 1];
  // pts: the line's points; hw: half width (number or fn(u)); al: opacity (number or fn(u)); fe: how soft the edges are
  function ribbon(pts, hw, col, al, order = 8, fe = 0.5) {
    const r = ribs[ribUsed];
    if (!r) return;
    const n = Math.min(pts.length, RIBP);
    if (n < 2) return;
    ribUsed++;
    const P = r.g.attributes.position.array, C = r.g.attributes.color.array, off = [-1, -(1 - fe), 1 - fe, 1];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      _T.subVectors(b, a);
      _V.subVectors(camL, pts[i]);
      _S.crossVectors(_T, _V);
      if (_S.lengthSq() < 1e-12) _S.copy(camU);
      _S.normalize();
      const u = i / (n - 1), w = typeof hw === 'function' ? hw(u) : hw, A = typeof al === 'function' ? al(u) : al;
      for (let j = 0; j < 4; j++) {
        const k = i * 4 + j;
        P[k * 3] = pts[i].x + _S.x * w * off[j];
        P[k * 3 + 1] = pts[i].y + _S.y * w * off[j];
        P[k * 3 + 2] = pts[i].z + _S.z * w * off[j];
        C[k * 4] = col[0];
        C[k * 4 + 1] = col[1];
        C[k * 4 + 2] = col[2];
        C[k * 4 + 3] = j === 0 || j === 3 ? 0 : A;
      }
    }
    r.g.attributes.position.needsUpdate = true;
    r.g.attributes.color.needsUpdate = true;
    r.g.setDrawRange(0, (n - 1) * 18);
    r.mesh.visible = true;
    r.mesh.renderOrder = order;
  }
  function circlePts(c, R, seg = 40) {
    const o = [];
    for (let i = 0; i <= seg; i++) {
      const a = (Math.PI * 2 * i) / seg;
      o.push(new THREE.Vector3().copy(c).addScaledVector(camR, Math.cos(a) * R).addScaledVector(camU, Math.sin(a) * R));
    }
    return o;
  }
  // outline round a chord's markers: their convex hull pushed outward by R with round corners
  function hullOutline(pts, R, y) {
    const q = pts.map((p) => [p.x, p.z]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of q) {
      while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
      lo.push(p);
    }
    for (const p of q.slice().reverse()) {
      while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop();
      up.push(p);
    }
    const hl = lo.slice(0, -1).concat(up.slice(0, -1)), m = hl.length, out = [];
    for (let i = 0; i < m; i++) {
      const a = hl[(i + m - 1) % m], b = hl[i], c = hl[(i + 1) % m];
      const a0 = Math.atan2(-(b[0] - a[0]), b[1] - a[1]), a1 = Math.atan2(-(c[0] - b[0]), c[1] - b[1]);
      let da = a1 - a0;
      while (da < 0) da += Math.PI * 2;
      const st = Math.max(2, Math.ceil(da / 0.3));
      for (let k = 0; k <= st; k++) {
        const an = a0 + (da * k) / st;
        out.push(new THREE.Vector3(b[0] + R * Math.cos(an), y, b[1] + R * Math.sin(an)));
      }
    }
    if (out.length) out.push(out[0].clone());
    return out;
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
    if (n.vib && u > 0.25) b += 0.6 * Math.sin((u - 0.25) * Math.PI * 7) * clamp((u - 0.25) / 0.4, 0, 1);
    return b;
  }
  // the next bend move still to come (or just reached): where the string must go and when
  function bendGoal(n, now) {
    const P = n.bend;
    if (!P) return null;
    const u = now - n.t;
    for (let i = 1; i < P.length; i++) {
      if (P[i][1] === P[i - 1][1]) continue;
      let fin = true;
      for (let k = i + 1; k < P.length; k++) if (P[k][1] !== P[k - 1][1]) fin = false;
      if (u < P[i][0] + (fin ? n.d : 0.35)) return { from: P[i - 1][1], to: P[i][1], t1: P[i][0] };
    }
    return null;
  }
  function activeOn(s, now) {
    let a = null;
    for (const n of win) if (n.s === s && now >= n.t && now < n.t + n.d) a = n;
    return a;
  }
  // a string's shape: pressed down onto its fret, pushed sideways in a smooth curve by a bend, ringing after it's picked
  const KB = 11;
  function stringFn(s, st) {
    const L = I.L;
    return (x, o) => {
      let y = sh(x), z = sz(s, x);
      if (st && st.fr > 0) {
        const xF = fx(st.fr), yF = 0.125;
        y = x <= xF ? sh(0) + (yF - sh(0)) * (x / xF) : yF + (sh(L) - yF) * clamp((x - xF) / (L - xF), 0, 1);
        if (st.off) {
          const xd = dotX(st.fr), xx = Math.min(x, L), a = xx / xd, b = (L - xx) / (L - xd);
          z += (st.off * (-Math.log(Math.exp(-KB * a) + Math.exp(-KB * b)) / KB)) / (1 - Math.log(2) / KB);
        }
      }
      if (st && st.amp) {
        const x0 = st.fr > 0 ? fx(st.fr) : 0;
        if (x > x0 && x < L) {
          const w = Math.sin((Math.PI * (x - x0)) / (L - x0));
          y += st.amp * w * 0.4;
          z += st.amp * w;
        }
      }
      if (x > L) y = sh(L) - (x - L) * 0.12;
      return o.set(x, y, z);
    };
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
    tc.font = FONT(700, 11);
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
      tc.font = FONT(800, fs);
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
      tc.font = FONT(800, fs * 0.62);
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
  function techLabel(n) {
    let t = null;
    if (n.bend) {
      const P = n.bend, a = P[0][1], mx = Math.max(...P.map((b) => b[1])), e = P[P.length - 1][1];
      t = a > 0 ? (e < a ? 'Pre-bend and release' : `Pre-bend ${ampName(a)}`) : e < mx ? `Bend ${ampName(mx)} and release` : `Bend ${ampName(mx)}`;
    }
    if (n.vib) t = t ? t + ', vibrato' : 'Vibrato';
    if (t) return t;
    if (n.tech === 'H') return 'Hammer-on';
    if (n.tech === 'P') return 'Pull-off';
    if (n.slide != null) return `Slide ${n.slide > n.f ? 'up' : 'down'} to ${n.slide}`;
    return null;
  }
  let hintNow = '';
  let chordNow = '';
  const setHud = (el, v, cur) => {
    if (v === cur) return cur;
    if (v) el.innerHTML = v;
    el.classList.toggle('on', !!v);
    return v;
  };

  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), v3 = new THREE.Vector3();
  const AP = 1.1; // beats the timing ring takes to close on a marker
  // the player's own view: eyes above the low-string edge, toward the body, looking down along the neck
  const NV_CAM = { fov: 30, x: 11, y: 16, z: 18 };
  const cam = { v: 0, d: 1, dv: 0 };
  let slow = 0;
  // a smooth spring toward a moving goal (speed carries over between pictures, so no sudden starts or stops)
  const damp = (cur, goal, vel, T, dt) => {
    const w = 2 / T, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), ch = cur - goal, tmp = (vel + w * ch) * dt;
    return [goal + (ch + tmp) * e, (vel - w * tmp) * e];
  };
  // the key light moves with the camera in steps of one shadow pixel, so shadows never shimmer
  const LD = new THREE.Vector3(18, 34, 16).normalize();
  const LR = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), LD).normalize();
  const LU = new THREE.Vector3().crossVectors(LD, LR);
  const TEX = 30 / 2048;
  function placeKey(x) {
    const p = _a.set(x, 0, 0), u = Math.round(p.dot(LR) / TEX) * TEX, v = Math.round(p.dot(LU) / TEX) * TEX, w = p.dot(LD);
    key.target.position.copy(LR).multiplyScalar(u).addScaledVector(LU, v).addScaledVector(LD, w);
    key.position.copy(key.target.position).addScaledVector(LD, 42);
  }
  // one picture: songT in seconds; dt and sec in real seconds
  function frame(songT, dt, sec) {
    const now = songT * K;
    win = near(now - 0.3, now + LOOK + 0.05);
    // where the hand is now and where it is about to go: the camera aims a little ahead, so it is
    // already gliding when the hand shifts, and it eases in and out (it has weight, it never jerks)
    const af = (t) => Math.max(1, data.anchorAt(t).fret);
    const a = af(songT);
    const aim = fx(a * 0.45 + af(songT + 0.4) * 0.35 + af(songT + 0.9) * 0.2 + 1.6);
    const dGoal = clamp(0.8 + (0.2 * (fx(a + 1) - fx(a))) / (fx(2) - fx(1)), 0.8, 1); // closer in where frets are narrow
    if (camX === null) {
      anchorS = a;
      camX = aim;
      cam.v = 0;
      cam.d = dGoal;
      cam.dv = 0;
    }
    anchorS += (a - anchorS) * Math.min(1, dt * 6);
    [camX, cam.v] = damp(camX, aim, cam.v, 0.5, dt);
    [cam.d, cam.dv] = damp(cam.d, dGoal, cam.dv, 0.9, dt);
    const look = v3.set(camX + 1.5, -0.4, 0.4);
    // a slow, tiny drift, as if held by a steady hand
    const dx = Math.sin(sec * 0.23) * 0.2, dy = Math.sin(sec * 0.31 + 1.3) * 0.12;
    camera.position.set(look.x + NV_CAM.x * cam.d + dx, look.y + NV_CAM.y * cam.d + dy, look.z + NV_CAM.z * cam.d);
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    dof.uniforms.focus.value = camera.position.distanceTo(look);
    grain.uniforms.t.value = sec % 10;
    camera.updateMatrixWorld();
    const me = camera.matrixWorld.elements;
    camL.copy(camera.position);
    camR.set(me[0], me[1], me[2]);
    camU.set(me[4], me[5], me[6]);
    placeKey(camX + 2);
    fill.position.set(camX - 20, 14, 24);
    fill.target.position.set(camX, 0, 0);
    rim.position.set(camX - 14, 10, -26);
    rim.target.position.set(camX, 0, 0);
    // the hand's place: a faint lit band across the four frets it covers
    {
      const x0 = fx(Math.max(0, anchorS - 1)), x1 = fx(anchorS + 3), P = zone.geometry.attributes.position.array, y = 0.02;
      const z0 = wAt(x0) / 2, z1 = wAt(x1) / 2;
      P.set([x0, y, -z0, x0, y, z0, x1, y, -z1, x1, y, z1]);
      zone.geometry.attributes.position.needsUpdate = true;
    }
    ribs.forEach((r) => (r.mesh.visible = false));
    ribUsed = 0;
    pool.forEach((p) => (p.visible = false));
    used = 0;
    pucks.forEach((p) => (p.m.visible = false));
    puckUsed = 0;
    // strings: from the pressed fret to the bridge the string rings; behind the fret it stays still
    for (let s = 0; s < I.n; s++) {
      const n = activeOn(s, now);
      let st = null;
      if (n) {
        const age = now - n.t, fr = nFret(n, now), env = Math.max(0.12, Math.exp(-age * 2.4)) * clamp((n.t + n.d - now) / 0.2, 0, 1);
        st = { fr: fr > 0 ? fr : 0, off: dirOf(s) * nBend(n, now) * I.cm, amp: 0.09 * env * Math.sin(sec * 46 + s * 1.7), env };
      }
      const k = st ? `${st.fr.toFixed(3)}|${st.off.toFixed(3)}|${st.amp.toFixed(3)}` : '';
      const S = strings[s];
      S.st = st;
      S.n = n;
      if (k !== S.key) {
        S.key = k;
        shapeTube(S.m.geometry, stringFn(s, st), 0, I.L + 5, I.r[s] * 1.4);
      }
    }
    // a picked string glows in its colour, brightest just after the pick, fading as it rings out
    for (let s = 0; s < I.n; s++) {
      const st = strings[s].st;
      if (!st) continue;
      const x0 = st.fr > 0 ? fx(st.fr) : 0, f = stringFn(s, { fr: st.fr, off: st.off, amp: 0 }), pts = strings[s].glow;
      for (let i = 0; i <= 64; i++) f(x0 + ((I.L - x0) * i) / 64, pts[i]);
      const e = st.env, r = I.r[s];
      ribbon(pts, (u) => 0.1 + 0.16 * e * Math.sin(Math.PI * u) ** 0.6, rgb(s), (u) => 0.09 * (0.3 + e) * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.4, 7, 0.95);
      ribbon(pts, r * 1.2 + 0.01, rgb(s, 1.2), (u) => (0.22 + 0.4 * e) * (1 - 0.7 * u), 9, 0.35);
    }
    // ---- note markers ----
    const items = [], hot = new Set();
    for (const n of win) {
      if (!(n.t - now < LOOK && now < n.t + n.d + 0.15)) continue;
      const act = now >= n.t && now < n.t + n.d, past = now >= n.t + n.d, dtA = n.t - now, fr = nFret(n, now);
      if (act || (dtA > 0 && dtA < 0.6)) hot.add(Math.round(fr));
      const st = n.f > 0 ? { fr, off: dirOf(n.s) * nBend(n, now) * I.cm, amp: 0 } : null, sf = stringFn(n.s, st), x = dotX(fr);
      items.push({ n, act, past, dtA, fr, x, sf, st, p: sf(x, new THREE.Vector3()) });
    }
    const live = items.filter((i) => !i.past);
    const nextT = Math.min(...live.filter((i) => i.dtA > 0).map((i) => i.n.t));
    // size each marker to the string spacing; chord markers shrink so they never touch
    for (const it of live) {
      const chord = live.some((o) => o !== it && Math.abs(o.n.t - it.n.t) < 1e-6), sp = spAt(it.x);
      it.base = (chord ? sp * 0.96 : Math.min(1.7, sp * 1.45)) * (!it.act && it.n.t !== nextT ? 0.82 : 1);
      it.fit = 1;
    }
    for (const a2 of live)
      for (const b2 of live) {
        if (a2 === b2) continue;
        const dd = Math.hypot(a2.p.x - b2.p.x, a2.p.z - b2.p.z);
        if (dd < 0.3) continue;
        a2.fit = Math.min(a2.fit, Math.max(0.45, (2 * dd * 0.85) / (a2.base + b2.base)));
      }
    for (const it of items) {
      const goal = it.past ? it.n.sm || it.base : it.base * it.fit;
      it.n.sm = it.n.sm == null || it.n.t - now > LOOK - 0.05 ? goal : it.n.sm + (goal - it.n.sm) * Math.min(1, dt * 10);
      it.size = it.n.sm;
    }
    const byT = {};
    for (const it of live) (byT[it.n.t.toFixed(3)] || (byT[it.n.t.toFixed(3)] = [])).push(it);
    let hint = null, hintAt = null, chord = null;
    for (const it of items) {
      const { n, act, past, dtA, fr, x, sf, st, p } = it, hitAge = now - n.t, s = n.s, C = COL[s];
      const state = act ? 'on' : n.t === nextT ? 'next' : 'later', txt = label === 'finger' ? String(n.g || 0) : String(Math.round(fr));
      const op = act ? 1 : dtA > 0 ? clamp(1.6 - dtA / LOOK, 0.55, 1) : clamp(1 - (now - n.t - n.d) / 0.15, 0, 1);
      const covered = !act && !past && live.some((o) => o.act && o.n.s === s && Math.hypot(o.p.x - p.x, o.p.z - p.z) < 0.5 * it.size);
      const sAct = live.some((o) => o.act && o.n.s === s);
      const pop = act && hitAge < 0.25 ? 1 + 0.22 * Math.pow(1 - hitAge / 0.25, 2) : 1, dia = it.size * pop, py = p.y + 0.32;
      // where the string meets the fret: a small bright spot in the string's colour
      if (act && n.f > 0) {
        sf(fx(fr), _a);
        put(glowTex(), _a.x, _a.y + 0.05, _a.z, dia * 0.8, 0.4, 1.1, 9, 1, true, C);
      }
      // a slide: its path shown ahead of time, the place it ends, and a trail while it moves
      if (n.slide != null && !past) {
        const x1 = dotX(n.slide), x0 = dotX(n.f), sf2 = stringFn(s, { fr: n.slide, off: 0, amp: 0 }), pts = [], tr = [];
        for (let i = 0; i <= 24; i++) {
          sf2(x0 + ((x1 - x0) * i) / 24, _a);
          pts.push(new THREE.Vector3(_a.x, _a.y + 0.32, _a.z));
        }
        ribbon(pts, 0.05, rgb(s), 0.28 * op, 9, 0.6);
        if (act && Math.abs(x - x0) > 0.05) {
          for (let i = 0; i <= 24; i++) {
            sf(x0 + ((x - x0) * i) / 24, _a);
            tr.push(new THREE.Vector3(_a.x, _a.y + 0.32, _a.z));
          }
          ribbon(tr, (u) => 0.04 + 0.14 * u, rgb(s, 1.3), (u) => 0.85 * u, 13, 0.55);
        }
        sf2(x1, _a);
        put(ghostTex(s, 0), _a.x, _a.y + 0.32, _a.z, (dia * 0.95) / CK, 0.85 * op, 1, 12);
      }
      // hammer-on / pull-off: a small arc from the note before, marked h or p
      if (n.tech && n.prev && !past && (act || !sAct) && (act || dtA < 0.5)) {
        const q = n.prev, qf = q.f > 0 ? { fr: q.f, off: 0, amp: 0 } : null;
        stringFn(q.s, qf)(dotX(nFret(q, q.t)), _b);
        const A = new THREE.Vector3(_b.x, _b.y + 0.32, _b.z), B = new THREE.Vector3(p.x, py, p.z), Mid = A.clone().add(B).multiplyScalar(0.5);
        Mid.y += A.distanceTo(B) * 0.45 + 0.7;
        ribbon(new THREE.QuadraticBezierCurve3(A, Mid, B).getPoints(28), 0.05, rgb(s, 1.2), 0.9 * op, 13, 0.5);
        const m = new THREE.Vector3().copy(A).multiplyScalar(0.25).addScaledVector(Mid, 0.5).addScaledVector(B, 0.25);
        put(tagTex(n.tech === 'H' ? 'h' : 'p', s), m.x, m.y, m.z, 0.8, op, 1, 17);
      }
      // a bend: a ring where the string has to reach, filling and locking in when it gets there
      if (n.bend && !past && (act || (!sAct && dtA < 0.7))) {
        const gl = bendGoal(n, now);
        if (gl) {
          const lbl = gl.to < gl.from ? 'release' : ampName(gl.to - gl.from);
          const q = stringFn(s, { fr, off: dirOf(s) * gl.to * I.cm, amp: 0 })(x, _c).clone();
          const cur = bendOnly(n, now), prog = clamp((cur - gl.from) / (gl.to - gl.from), 0, 1), locked = act && prog > 0.985, ga = act ? 1 : 0.6 * op;
          const gd = it.size * 1.12;
          if (!locked) ribbon([new THREE.Vector3(p.x, py, p.z), new THREE.Vector3(q.x, q.y + 0.32, q.z)], 0.05, rgb(s), 0.5 * ga, 9, 0.6);
          put(ghostTex(s, locked ? 1 : 0), q.x, q.y + 0.32, q.z, gd / CK, ga, 1, 12);
          if (prog > 0.02 && !locked) put(glowTex(), q.x, q.y + 0.32, q.z, gd * 1.8 * prog, 0.4 * ga, 1.2, 12, 1, true, C);
          if (locked) {
            const ag = now - n.t - gl.t1;
            if (ag < 0.35) {
              const e = ag / 0.35;
              ribbon(circlePts(new THREE.Vector3(q.x, q.y + 0.32, q.z), (gd / 2) * (1 + 0.8 * e), 36), 0.06 * (1 - e) + 0.02, rgb(s, 1.6), 1 - e, 16, 0.5);
            }
          }
          const side = dirOf(s) * (gl.to > gl.from ? 1 : -1);
          put(pillTex(lbl, s), q.x, q.y + 0.4, q.z + side * (gd * 0.5 + 0.55), 0.72, 0.95 * ga, 1, 18, 256 / 96);
        }
      }
      // contact shadow on the wood, then the marker itself
      if (!covered) {
        puck(s, state, txt, p.x, p.y + 0.06, p.z, dia, op);
      }
      // timing: a ring in the string's colour closes onto the marker and lands on the beat; on the hit it flashes outward
      if (dtA > 0 && dtA < AP) {
        const u = dtA / AP;
        ribbon(circlePts(new THREE.Vector3(p.x, py, p.z), (dia / 2) * (1.04 + 0.8 * u), 48), 0.035 + 0.035 * (1 - u), rgb(s, 1.2), 0.25 + 0.75 * (1 - u), 16, 0.5);
      }
      if (act && hitAge < 0.3) {
        const e = hitAge / 0.3;
        ribbon(circlePts(new THREE.Vector3(p.x, py, p.z), (dia / 2) * (1.05 + 0.9 * e), 48), 0.07 * (1 - e) + 0.015, rgb(s, 2), (1 - e) * (1 - e), 17, 0.5);
        put(glowTex(), p.x, py, p.z, dia * (1.6 + 1.4 * e), 0.28 * (1 - e) * (1 - e), 1, 14, 1, true, C);
      }
      const lb = techLabel(n);
      if (lb && dtA < 0.9 && (act || dtA > 0) && (!hintAt || n.t < hintAt)) {
        hint = `<i style="--c:${STRING_COLORS[s]}"></i>${esc(lb)}`;
        hintAt = n.t;
      }
      if (n.chord && (act || (dtA > 0 && dtA < 0.6))) chord = n.chord;
    }
    // a chord: a fine outline joining its markers
    for (const k in byT) {
      const G = byT[k];
      if (G.length < 2) continue;
      const act = G.some((i) => i.act), op = act ? 1 : clamp(1.35 - G[0].dtA / LOOK, 0.5, 1);
      const R = Math.max(...G.map((i) => i.size)) / 2 + 0.18, hull = hullOutline(G.map((i) => i.p), R, G[0].p.y + 0.3);
      ribbon(hull, 0.03, WHITE, (act ? 0.55 : 0.3) * op, 10, 0.55);
      ribbon(hull, 0.14, WHITE, (act ? 0.07 : 0.035) * op, 9, 0.95);
    }
    hintNow = setHud(hintEl, hint || '', hintNow);
    chordNow = setHud(chordEl, chord ? esc(chord) : '', chordNow);
    fretNums.forEach((sp, i) => {
      const on = hot.has(i + 1);
      sp.material.map = fretTex(i + 1, on);
      sp.material.opacity = on ? 1 : 0.85;
      sp.scale.set(on ? 1.35 : 1.0, on ? 1.0 : 0.75, 1);
    });
    // if this PC can't keep a smooth picture, the lens blur and grain switch off by themselves
    slow = dt > 0.028 ? slow + dt : Math.max(0, slow - dt * 0.5);
    if (slow > 1.5 && dof.enabled) dof.enabled = grain.enabled = false;
    renderer.shadowMap.needsUpdate = true;
    composer.render();
    drawTab(now);
  }

  function resize() {
    const w = stageEl.clientWidth;
    const hh = stageEl.clientHeight;
    if (!w || !hh) return;
    renderer.setSize(w, hh, false);
    composer.setSize(w, hh);
    camera.aspect = w / hh;
    camera.fov = NV_CAM.fov * Math.max(1, Math.min(1.8, 1.78 / Math.max(0.5, camera.aspect)));
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(stageEl);

  // the same song clock the highway reads, smoothed between its small steps
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let vclock = engine.position || 0;
  let lastNow = performance.now();
  let lastTimeText = '';
  let lastPlaying = null;
  let raf = 0;
  let closed = false;
  const step = (ts) => {
    if (closed) return;
    raf = requestAnimationFrame(step);
    const realDt = Math.min(0.25, (ts - lastNow) / 1000);
    lastNow = ts;
    const raw = engine.position || 0;
    if (!engine.playing || !Number.isFinite(vclock) || Math.abs(raw - vclock) > 0.2) {
      if (Math.abs(raw - vclock) > 1) camX = null; // a jump: the camera lands there at once
      vclock = raw;
    } else {
      vclock += realDt * (engine.speed || 1);
      vclock += (raw - vclock) * Math.min(1, realDt * 4);
    }
    frame(vclock, Math.min(0.05, realDt), ts / 1000);
    const tt = `${fmt(Math.max(0, raw))} / ${fmt(engine.duration || 0)}`;
    if (tt !== lastTimeText) timeEl.textContent = lastTimeText = tt;
    if (lastPlaying !== !!engine.playing) {
      lastPlaying = !!engine.playing;
      playBtn.innerHTML = icon(lastPlaying ? 'pause' : 'play');
    }
  };

  const onKey = (e) => {
    if (e.target && e.target.closest && e.target.closest('input, select, textarea')) return;
    if (document.querySelector('.menu[role="menu"]')) return;
    if (e.key === 'Escape') close();
    else if (e.code === 'Space') toggle();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener('keydown', onKey, true);
  back.onclick = () => close();
  playBtn.onclick = () => toggle();

  // closing frees everything made here
  function close() {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey, true);
    ro.disconnect();
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const m = o.material;
      if (m) for (const x of Array.isArray(m) ? m : [m]) x.dispose();
    });
    for (const m of Object.values(M)) m.dispose();
    for (const t of texs) t.dispose();
    if (scene.environment) scene.environment.dispose();
    bloom.dispose();
    dof.dispose();
    grain.dispose();
    composer.dispose();
    msRT.dispose();
    renderer.dispose();
    try {
      renderer.forceContextLoss();
    } catch (_) {}
    root.remove();
    current = null;
    if (onClose) onClose();
  }

  I = NV;
  build();
  resize();
  raf = requestAnimationFrame(step);
  current = { close };
  return current;
}
