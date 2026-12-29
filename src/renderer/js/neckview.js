/**
 * Watch on real guitar: the song's notes on a realistic 3D guitar or bass neck, seen from the
 * player's side (Watch › Watch on real guitar, top bar of the highway).
 *
 * A dot in its string's colour (the highway's and tab's colours) sits where each finger goes. A coming
 * note fills from the middle and is full on the beat, and an arc leads to it from the note before. A chord
 * is a gold hand shape; a paper card at the right shows its name and chord box, with the next chord under
 * it. Between chords the card shows where the index finger sits. A bend has a ring to push the string to,
 * and a bent string carries its neighbours along. Jumps up the neck are announced ahead. The tab runs in
 * its own strip above the picture.
 *
 * The neck is painted here (rosewood, flame-maple sunburst, pearl, the room), nothing is downloaded;
 * the dots and words are drawn flat on top of it.
 *
 * It reads the same song clock as the highway (pause, seek and speed all follow) and only reads
 * the chart: nothing is scored here. Everything it makes is freed on close.
 *
 *   openNeckView({ engine, toggle, tab, title, sub, onClose }) → { close }
 *   neckOpen() → true while the view is up
 */
import * as THREE from '../vendor/three/three.module.min.js';
import { EffectComposer } from '../vendor/three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/addons/postprocessing/RenderPass.js';
import { OutputPass } from '../vendor/three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from '../vendor/three/addons/postprocessing/ShaderPass.js';
import { h, icon, esc } from './ui.js';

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

export function openNeckView({ engine, toggle, tab, title = '', sub = '', onClose } = {}) {
  if (current || !tab) return current;
  const kind = tab.type === 'bass' || tab.strings === 4 ? 'bass' : 'guitar';
  let dots = loadPrefs().dots === 'fret' ? 'fret' : 'finger'; // what the dots of a chord show
  const data = prepare(tab, kind);
  const texs = [];

  // the page: a top bar, the tab strip, then the picture
  const back = h('button.hw-back', { type: 'button', title: 'Back (Esc)', html: `${icon('chevronLeft')}<span>Back</span>` });
  const titleBox = h('div.hw-title', { html: `<b>${esc(title)}</b><span>${esc(sub)}</span>` });
  const playBtn = h('button.hw-play', { type: 'button', title: 'Play / pause (Space)' });
  const timeEl = h('div.hw-time');
  const dotsBtn = h('button.hw-chip', { type: 'button', title: 'What the dots of a chord show: which finger, or which fret' });
  const top = h('div.nv-top', null, back, titleBox, h('div.hw-transport', null, playBtn, timeEl), h('span.nv-grow'), dotsBtn);
  const tabC = h('canvas.nv-tab');
  const stageEl = h('div.nv-stage');
  const cvs = h('canvas.nv-gl');
  stageEl.append(cvs, h('div.nv-vignette'));
  const root = h('div.nv-root', { role: 'dialog', 'aria-label': 'Watch on real guitar' }, top, tabC, stageEl);
  const paintDots = () => (dotsBtn.textContent = dots === 'finger' ? 'Chords: finger' : 'Chords: fret');
  paintDots();
  dotsBtn.onclick = () => {
    dots = dots === 'finger' ? 'fret' : 'finger';
    savePrefs({ ...loadPrefs(), dots });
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
  const strings = [];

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
  renderer.shadowMap.autoUpdate = false; // shadows are only redrawn when the light or a string moves
  composer.addPass(new OutputPass());
  // a whisper of film grain, so flat dark areas don't look computer-made
  const grain = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, t: { value: 1 } },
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

  const group = new THREE.Group();
  scene.add(group);
  function build() {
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
    for (let s = 0; s < n; s++) {
      const m = new THREE.Mesh(new THREE.TubeGeometry(new SCurve(stringFn(s, null), 0, L + 5), TUBE_SEG, I.r[s] * 1.4, TUBE_RAD), s < I.wound ? M.wound : M.plain);
      m.castShadow = true;
      m.frustumCulled = false; // (it moves; its first bounds would go stale)
      group.add(m);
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
      if (x > L) y = sh(L) - (x - L) * 0.12;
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
  const LD = new THREE.Vector3(18, 34, 16).normalize();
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

  const chordNum = (c, s) => (dots === 'fret' ? c.frets[s] : c.fingers[s] || c.frets[s]);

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
    if (base === 1) { g.fillStyle = ink; g.fillRect(x - 1, top - sx * 0.24, w + 2, sx * 0.26); }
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
        if (!o.small) { g.fillStyle = DARKNUM[s] ? '#14100b' : '#fff'; g.font = F(R * 1.4); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(chordNum(c, s)), px, fy(f) + 1); }
      }
    });
    g.restore();
  }

  // ----- the song as the overlay reads it, in song seconds -----
  const FILL = 0.7, POP = 0.12, FADE = 0.12, GRID = 60;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const after = (list, t) => { let a = 0, b = list.length; while (a < b) { const m = (a + b) >> 1; if (list[m].t <= t) a = m + 1; else b = m; } return a; };

  function setupLook() {
    groups = chordGroups().map((c) => ({ ...c, t: c.t / K }));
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
    simulate();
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
      const see = (f) => { if (f === 0) open = true; else if (f > 0) { lo = Math.min(lo, f); hi = Math.max(hi, f); } };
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
        const nut = open || lo <= 2, a0 = nut ? 0 : lo - 1, a1 = Math.max(hi, a0 + span);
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

  let glKey = '', shadeKey = '', camFor = '', strKey = '', shadowX = 1e9, drawn = '';
  const shade = document.createElement('canvas'), gold = document.createElement('canvas');
  const stale = () => (drawn = mainKey = nextKey = '');
  // one picture, at song time T. The overlay is laid out as if the stage were about 1440 by 635 and then
  // scaled to the window, so nothing is cut off in a small one or tiny in a big one.
  function frame(T) {
    const cw = stageEl.clientWidth, ch = stageEl.clientHeight;
    if (!cw || !ch) return;
    const ratio = Math.min(1.5, devicePixelRatio || 1), zoom = clamp(Math.min(cw / 1440, ch / 635), 0.7, 2);
    const stamp = `${T}|${cw}x${ch}|${ratio}`;
    if (stamp === drawn) return; // paused and nothing has changed
    drawn = stamp;
    const now = T * K, W = cw / zoom, H = ch / zoom;
    dpr = ratio * zoom;
    const size = `${cw}x${ch}@${ratio}`;
    if (ov.dataset.size !== size) {
      ov.dataset.size = size;
      ov.width = Math.round(cw * ratio); ov.height = Math.round(ch * ratio);
      renderer.setPixelRatio(ratio);
      renderer.setSize(cw, ch, false);
      composer.setPixelRatio(ratio);
      composer.setSize(cw, ch);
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
    let sKey = '';
    for (let s = 0; s < I.n; s++) {
      const st = pressed[s];
      const k = st ? `${st.fr.toFixed(3)}|${st.off.toFixed(3)}|${st.push ? st.push.z.toFixed(3) + st.push.x.toFixed(2) : ''}` : '';
      const S = strings[s];
      if (k !== S.key) { S.key = k; shapeTube(S.m.geometry, stringFn(s, st), 0, I.L + 5, I.r[s] * 1.4); }
      sKey += k + ';';
    }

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
      const cx = (x0 + x1) / 2;
      placeKey(cx + 2);
      fill.position.set(cx - 20, 14, 24); fill.target.position.set(cx, 0, 0);
      rim.position.set(cx - 14, 10, -26); rim.target.position.set(cx, 0, 0);
    }
    if (cKey + sKey !== glKey) {
      glKey = cKey + sKey;
      // the shadows only need redoing when the light or a string moves
      if (sKey !== strKey || Math.abs((x0 + x1) / 2 - shadowX) > 0.2) {
        strKey = sKey;
        shadowX = (x0 + x1) / 2;
        renderer.shadowMap.needsUpdate = true;
      }
      composer.render();
    }

    // ----- everything drawn on top, flat and in true colours -----
    og.setTransform(dpr, 0, 0, dpr, 0, 0);
    og.clearRect(0, 0, W, H);
    const P = (x, y, z) => proj(_c.set(x, y, z));
    const at = (s, x, st) => proj(stringFn(s, st)(x, v3b));
    const rest = (s, x, f) => at(s, x, f > 0 ? { fr: f, off: 0 } : null);
    const dotAt = (f) => (f <= 0 ? -0.25 : fx(f) - Math.max(0.3 * (fx(f) - fx(f - 1)), 0.55));
    const where = (s, f) => rest(s, dotAt(f), f);
    const riding = (s, f) => { const st = live && pressed[s]; return st && st.fr > 0 ? at(s, dotAt(f) + (fx(st.fr) - fx(f)), st) : where(s, f); };
    const gapAt = (x) => { const a = P(x, 0.2, sz(0, x)), b = P(x, 0.2, sz(1, x)); return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    const gap = gapAt(Math.max(0, (x0 + x1) / 2));
    let R = Math.max(22, gap * 0.505);
    // neighbours on the same fret touch at most
    for (const c of [live && cur, ghost].filter(Boolean)) c.frets.forEach((f, s) => {
      if (f < 0 || c.frets[s + 1] !== f) return;
      const a = where(s, f), b = where(s + 1, f);
      R = Math.min(R, Math.hypot(a[0] - b[0], a[1] - b[1]) * 0.485);
    });
    const SR = Math.max(29, Math.min(56, gap * 0.62));
    const taken = [], rightEdge = W - 345;

    // the rest of the neck steps back into the dark (painted at quarter size, again only when the view moves)
    if (shadeKey !== cKey) {
      shadeKey = cKey;
      shade.width = Math.round(W / 4); shade.height = Math.round(H / 4);
      const g = shade.getContext('2d');
      g.fillStyle = 'rgba(3,2,5,.66)';
      g.fillRect(0, 0, shade.width, shade.height);
      g.globalCompositeOperation = 'destination-out';
      g.filter = 'blur(7px)';
      const z = (x) => wAt(Math.max(0, x)) / 2 + 1.5;
      const l = x0 - 0.3, r = x1 + 0.2;
      g.beginPath();
      for (const [x, sg] of [[l, -1], [r, -1], [r, 1], [l, 1]]) { const p = P(x, 0, sg * z(x)); g.lineTo(p[0] / 4, p[1] / 4); }
      g.closePath();
      g.fill();
    }
    og.drawImage(shade, 0, 0, W, H);
    const seg = (a, b, col, wd) => { og.strokeStyle = col; og.lineWidth = wd; og.lineCap = 'round'; og.beginPath(); og.moveTo(...a); og.lineTo(...b); og.stroke(); };
    // strings: sounding ones take their colour, ones left out of the chord go dim
    for (let s = 0; s < I.n; s++) {
      const st = pressed[s];
      if (live && cur.frets[s] < 0) {
        og.strokeStyle = 'rgba(5,3,6,.6)'; og.lineWidth = Math.max(3, gap * 0.095); og.lineCap = 'round';
        og.beginPath();
        for (let i = 0; i <= 30; i++) og.lineTo(...at(s, ((x1 + 8) * i) / 30, st));
        og.stroke();
      }
      else if (st && (sound.some((o) => o.n.s === s) || (live && cur.frets[s] >= 0))) {
        og.strokeStyle = STRING_COLORS[s] + 'b0'; og.lineWidth = Math.max(2, gap * 0.07); og.lineCap = 'round';
        const from = st.fr > 0 ? fx(st.fr) : 0;
        og.beginPath();
        for (let i = 0; i <= 30; i++) og.lineTo(...at(s, from + ((x1 + 6 - from) * i) / 30, st));
        og.stroke();
      }
    }

    // the gold hand shape
    const pop = (age) => (age >= 0 && age < POP ? 1 + 0.15 * (1 - age / POP) : 1);
    if (cur) {
      const bs = barres(cur), inBar = new Set(bs.flatMap((b) => b.strings));
      const nodes = [];
      cur.frets.forEach((f, s) => { if (f > 0 && !inBar.has(s)) nodes.push({ s, p: riding(s, f) }); });
      gold.width = Math.round(cw / 2); gold.height = Math.round(ch / 2);
      const g = gold.getContext('2d');
      g.scale(gold.width / W, gold.height / H);
      g.strokeStyle = g.fillStyle = GOLD;
      g.lineCap = g.lineJoin = 'round';
      g.lineWidth = R * 2.5;
      for (let i = 1; i < nodes.length; i++) { g.beginPath(); g.moveTo(...nodes[i - 1].p); g.lineTo(...nodes[i].p); g.stroke(); }
      for (const n of nodes) { g.beginPath(); g.arc(...n.p, R * 1.25, 0, 7); g.fill(); }
      for (const b of bs) {
        if (!nodes.length) continue;
        g.beginPath(); g.moveTo(...nodes[0].p); g.lineTo(...where(Math.max(b.lo, Math.min(b.hi, nodes[0].s)), b.f)); g.stroke();
      }
      og.globalAlpha = curA * (strum < 0.16 ? 0.42 + 0.2 * (1 - strum / 0.16) : 0.42);
      og.drawImage(gold, 0, 0, W, H);
      og.globalAlpha = 1;
    }

    const num = (t, p, r, col) => { og.fillStyle = col; og.font = F(r * (String(t).length > 1 ? 1.25 : 1.35)); og.textAlign = 'center'; og.textBaseline = 'middle'; og.fillText(String(t), p[0], p[1] + r * 0.07); };
    const circle = (p, r) => { og.beginPath(); og.arc(p[0], p[1], Math.max(0, r), 0, 7); };
    const ink = (s) => (DARKNUM[s] ? '#140e08' : '#fff');
    const solid = (s, p, r, t, al = 1) => {
      og.save();
      og.globalAlpha = al;
      og.shadowColor = 'rgba(0,0,0,.75)'; og.shadowBlur = 10 * dpr; og.shadowOffsetY = 4 * dpr;
      og.fillStyle = STRING_COLORS[s]; circle(p, r); og.fill();
      og.shadowColor = 'transparent';
      og.lineWidth = Math.max(2, r * 0.1); og.strokeStyle = '#0d090c'; circle(p, r); og.stroke();
      if (t !== '') num(t, p, r, ink(s));
      og.restore();
      taken.push([p[0] - r, p[1] - r, p[0] + r, p[1] + r]);
    };
    const refill = (s, p, r, t, q, al) => {
      solid(s, p, r, '', al);
      og.save();
      og.globalAlpha = al;
      og.fillStyle = 'rgba(10,8,12,.5)'; circle(p, r * 0.9); og.fill();
      og.fillStyle = STRING_COLORS[s]; circle(p, r * 0.9 * q); og.fill();
      og.restore();
      edged(t, p, r, al);
    };
    // to come: a ring that fills from the middle and is full on the beat
    const filling = (s, p, r, t, q, al = 1) => {
      og.save();
      og.globalAlpha = al;
      og.fillStyle = 'rgba(12,9,13,.85)'; circle(p, r); og.fill();
      og.lineWidth = r * 0.18; og.strokeStyle = STRING_COLORS[s]; circle(p, r * 0.91); og.stroke();
      // until the beat there is always a dark gap inside the ring: only the note being played is solid
      if (q > 0) {
        circle(p, r * 0.7 * q * q); og.clip();
        og.fillStyle = STRING_COLORS[s]; circle(p, r); og.fill();
      }
      og.restore();
      edged(t, p, r, al);
      taken.push([p[0] - r, p[1] - r, p[0] + r, p[1] + r]);
    };
    function edged(t, p, r, al) {
      og.save();
      og.globalAlpha = al;
      og.font = F(r * (String(t).length > 1 ? 1.25 : 1.35)); og.textAlign = 'center'; og.textBaseline = 'middle';
      og.lineJoin = 'round'; og.lineWidth = Math.max(3, r * 0.22); og.strokeStyle = '#0d090c';
      og.strokeText(String(t), p[0], p[1] + r * 0.07);
      og.fillStyle = '#fff'; og.fillText(String(t), p[0], p[1] + r * 0.07);
      og.restore();
    }
    const flash = (p, r, age, al = 1) => {
      if (age < 0 || age >= 0.18) return;
      const q = age / 0.18;
      og.save(); og.globalAlpha = al * (1 - q) * 0.9; og.strokeStyle = '#fff'; og.lineWidth = 3; circle(p, r * (1.1 + 0.7 * q)); og.stroke(); og.restore();
    };
    const openRing = (s, sounding, r, al = 1, q = 0) => {
      const p = where(s, 0);
      og.save();
      og.globalAlpha = al;
      og.fillStyle = sounding ? STRING_COLORS[s] + '70' : 'rgba(12,9,13,.6)'; circle(p, r); og.fill();
      if (q > 0) { og.fillStyle = STRING_COLORS[s] + '90'; circle(p, r * q); og.fill(); }
      og.lineWidth = r * 0.34; og.strokeStyle = '#0d090c'; circle(p, r * 0.88); og.stroke();
      og.lineWidth = r * 0.22; og.strokeStyle = STRING_COLORS[s]; circle(p, r * 0.88); og.stroke();
      og.restore();
      taken.push([p[0] - r, p[1] - r, p[0] + r, p[1] + r]);
    };
    const mute = (s, al) => {
      const p = where(s, 0), k = R * 0.42;
      og.save(); og.globalAlpha = al;
      og.fillStyle = 'rgba(14,11,15,.92)'; circle(p, R * 0.72); og.fill();
      seg([p[0] - k, p[1] - k], [p[0] + k, p[1] + k], '#aaa5ad', R * 0.2);
      seg([p[0] + k, p[1] - k], [p[0] - k, p[1] + k], '#aaa5ad', R * 0.2);
      og.restore();
    };
    const labels = [];
    const label = (text, p, r, col, px, up) => labels.push({ text, p, r, col, px, up });

    // the hops: from the note now to the next, and faintly on to the one after
    const spotNow = nowNote && T < nowNote.end ? nowNote : null;
    const path = [spotNow, ...coming.filter((n) => !spotNow || n.key !== spotNow.key)].filter(Boolean);
    const xOf = (n) => dotAt(n.f) - (n.back ? 0.38 * (fx(n.f) - fx(n.f - 1)) : 0);
    const spot = (n) => rest(n.s, xOf(n), n.f);
    for (let i = Math.min(path.length - 1, 2); i >= 1; i--) {
      const m = path[i - 1], n = path[i];
      if (n.t - T > FILL) continue;
      const a = spot(m), b = spot(n), wd = Math.max(3, SR * (i === 1 ? 0.13 : 0.07));
      hop(a, b, SR, SR * 0.9, i === 1 ? 0.95 : 0.4, wd, m.s >= 4 ? 1 : -1);
      const word = n.raw.tech === 'H' ? 'hammer-on' : n.raw.tech === 'P' ? 'pull-off' : '';
      if (word && i === 1) label(word, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], SR * 1.5, '#ffe9bd', 22);
    }
    // after a chord, far up the neck: an arrow shows the hand where it is going
    if (live && cur.frets.some((f) => f > 0) && coming.length && coming[0].t - T <= FILL && coming[0].f > 0 && !jumps.some((j) => Math.abs(j.t - coming[0].t) < 1e-3) && Math.abs(coming[0].f - Math.min(...cur.frets.filter((f) => f > 0))) >= 4) {
      const top = cur.frets.reduce((a, f, s) => (f > 0 ? s : a), 0);
      hop(where(top, cur.frets[top]), spot(coming[0]), R, SR, 0.95, Math.max(4, SR * 0.16), 1);
    }

    // the chord to come
    if (ghost) {
      const q = clamp01(1 - (ghost.t - T) / FILL), al = clamp01((FILL - (ghost.t - T)) / 0.12);
      ghost.frets.forEach((f, s) => {
        if (live && cur.frets[s] === f) return;
        if (f > 0) filling(s, where(s, f), R * (0.86 + 0.14 * q), chordNum(ghost, s), q, al);
        else if (f === 0) openRing(s, false, R * 0.94, al, q);
      });
    }
    if (cur) {
      const bs = barres(cur), inBar = new Set(bs.flatMap((b) => b.strings));
      for (const b of bs) {
        const a = where(b.lo, b.f), z = where(b.hi, b.f);
        og.globalAlpha = curA;
        seg(a, z, '#140e08', R * 2 * pop(strum) + 3);
        seg(a, z, GOLD, R * 2 * pop(strum) - 4);
        const mid = (b.lo + b.hi) / 2, m1 = where(Math.floor(mid), b.f), m2 = where(Math.ceil(mid), b.f);
        num(dots === 'fret' ? b.f : b.finger, [(m1[0] + m2[0]) / 2, (m1[1] + m2[1]) / 2], R * 1.05, '#140e08');
        og.globalAlpha = 1;
      }
      cur.frets.forEach((f, s) => {
        if (f < 0) mute(s, curA);
        else if (f === 0) { openRing(s, true, R * 0.94 * pop(strum), curA); flash(where(s, 0), R, strum, curA); }
        else if (!inBar.has(s)) { const p = riding(s, f); solid(s, p, R * pop(strum), chordNum(cur, s), curA); flash(p, R, strum, curA); }
      });
    }

    // a bend inside a chord is said too
    const bent = live && cur.raws.find((n) => n.bend && n.f > 0 && now < n.t + n.d);
    if (bent) { const m = Math.max(...bent.bend.map((b) => b[1])); label(m >= 2 && m < 3 ? 'Full bend' : `${ampName(m)} bend`, riding(bent.s, bent.f), R + 22, STRING_COLORS[bent.s], 32); }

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
      let r = SR * (0.76 + 0.14 * q), hide = false;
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
      if (hide || r < 9) return;
      placed.push({ o: { p, r }, rim: 1, grow: 1 });
      later.push({ n, rank, p, r, q });
    });
    later.reverse().forEach(({ n, rank, p, r, q }) => {
      const al = clamp01((1 - (n.t - T)) / 0.15) * [1, 0.92, 0.7][rank];
      if (n.raw.bend && rank === 0 && q > 0) target(n, r, al, false);
      filling(n.s, p, r, n.f, q, al);
    });
    // and the ones sounding
    for (let i = sound.length - 1; i >= 0; i--) {
      const { n, al } = sound[i], age = T - n.t, raw = n.raw;
      const { p, r } = nowAt[i];
      if (raw.bend && i === 0) target(n, SR, al, true);
      const again = coming.find((o) => o.key === n.key);
      // the same spot again: the dot dims and fills once more (a held one only just before)
      const redo = n.held ? 0.2 : FILL;
      if (again && age > 0.14 && again.t - T < redo) refill(n.s, p, r, n.f, clamp01(1 - (again.t - T) / redo), al);
      else solid(n.s, p, T < n.end ? r * 1.08 : r, n.f, al);
      // the note being played wears a white rim
      if (n === nowNote && T < n.end) { og.save(); og.strokeStyle = '#fff'; og.lineWidth = Math.max(3, SR * 0.11); circle(p, r * 1.08); og.stroke(); og.restore(); }
      flash(p, SR, age, al);
      // the bend has arrived: its ring locks white round the dot
      const top = raw.bend && i === 0 ? Math.max(...raw.bend.map((b) => b[1])) : 0;
      if (top && bendOnly(raw, now) >= top - 0.04) { og.save(); og.globalAlpha = al; og.strokeStyle = '#fff'; og.lineWidth = SR * 0.2; circle(p, r * 1.14); og.stroke(); og.restore(); }
      if (n.held && T < n.t + n.sus) {
        og.save(); og.globalAlpha = al; og.lineCap = 'round';
        for (const [col, wd] of [['#140e08', 11], ['#fff', 6]]) {
          og.strokeStyle = col; og.lineWidth = wd; og.beginPath();
          og.arc(p[0], p[1], SR * 1.28 + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01((n.t + n.sus - T) / n.sus)); og.stroke();
        }
        og.restore();
      }
      const word = raw.slide != null ? 'slide' : raw.tech === 'H' ? 'hammer-on' : raw.tech === 'P' ? 'pull-off' : '';
      if (word && i === 0 && !labels.some((l) => l.text === word)) label(word, p, SR + 12, STRING_COLORS[n.s], 22);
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
        for (const [col, wd] of [['#140e08', 14], ['#fff', 7]]) { og.strokeStyle = col; og.lineWidth = wd; og.beginPath(); og.moveTo(...a); og.quadraticCurveTo(...c, ...b); og.stroke(); }
        arrowHead(b, Math.atan2(b[1] - c[1], b[0] - c[0]), 17, '#fff');
      }
      og.restore();
      taken.push([q[0] - r, q[1] - r, q[0] + r, q[1] + r]);
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      label(steps >= 2 && steps < 3 ? 'Full bend' : `${ampName(steps)} bend`, mid, r + 22, STRING_COLORS[n.s], 32);
      if (on && raw.vib && now - raw.t > 0.25) label('Vibrato', mid, r + 22, STRING_COLORS[n.s], 26);
    }

    if (moved && moved.d) {
      const ps = [];
      moved.c.frets.forEach((f, s) => f > 0 && ps.push(where(s, f)));
      const mid = [ps.reduce((a, p) => a + p[0], 0) / ps.length, ps.reduce((a, p) => a + p[1], 0) / ps.length];
      label(`Same shape, ${moved.d > 0 ? 'up' : 'down'} ${Math.abs(moved.d)} fret${Math.abs(moved.d) > 1 ? 's' : ''}`, mid, R * 3.2, GOLD, 30, true);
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
      const col = played[k], on = col || soon.has(k);
      og.font = F(on ? 36 : 21, on ? 900 : 700);
      og.textAlign = 'center'; og.textBaseline = 'middle';
      og.shadowColor = '#000'; og.shadowBlur = 8 * dpr;
      og.fillStyle = col || (on ? '#fff' : 'rgba(214,206,194,.38)');
      og.fillText(String(k), p[0], p[1]);
      if (on) taken.push([p[0] - 24, p[1] - 20, p[0] + 24, p[1] + 20]);
      og.shadowBlur = 0; og.shadowColor = 'transparent';
    }

    // about to jump: chevrons run up the neck from the chord, and say where to
    const jj = jumps.find((j) => j.t - T < 0.8 && j.t - T > 0.1);
    if (jj && cur && cur.frets.some((f) => f > 0) && T < jj.from + 0.1) {
      const ps = [];
      cur.frets.forEach((f, s) => f > 0 && ps.push({ f, p: where(s, f) }));
      const top = Math.max(...ps.map((o) => o.f)), a = P(dotAt(top), 0.4, 0), b = P(dotAt(top) + 1, 0.4, 0);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const ahead = ghost ? ghost.frets.map((f, s) => (f > 0 ? where(s, f)[0] : 0)) : [];
      const from = Math.max(...ps.map((o) => o.p[0]), ...ahead) + R + 34, q = [from, a[1] + (d[1] / d[0]) * (from - a[0])];
      for (let i = 0; i < 3; i++) {
        const lit = 0.45 + 0.55 * clamp01(1 - Math.abs(((T * 5) % 3) - i));
        og.save(); og.translate(q[0] + d[0] * i * 40, q[1] + d[1] * i * 40); og.rotate(Math.atan2(d[1], d[0])); og.lineCap = og.lineJoin = 'round';
        for (const [col, wd] of [['#140e08', 17], [GOLD, 10]]) { og.strokeStyle = col; og.lineWidth = wd; og.globalAlpha = lit; og.beginPath(); og.moveTo(-12, -26); og.lineTo(14, 0); og.lineTo(-12, 26); og.stroke(); }
        og.restore();
        taken.push([q[0] + d[0] * i * 40 - 16, q[1] + d[1] * i * 40 - 30, q[0] + d[0] * i * 40 + 18, q[1] + d[1] * i * 40 + 30]);
      }
      label(`${ordinal(jj.f)} fret`, [q[0] + d[0] * 100, q[1] + d[1] * 100], 14, GOLD, 34);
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
    og.fillStyle = 'rgba(12,9,13,.94)'; og.strokeStyle = col; og.lineWidth = 3;
    og.beginPath(); og.roundRect(x - w / 2, y - hh / 2, w, hh, hh / 2); og.fill(); og.stroke();
    og.fillStyle = '#fff'; og.textAlign = 'center'; og.textBaseline = 'middle'; og.fillText(t, x, y + px * 0.07);
    og.restore();
  }
  function arrowHead(p, ang, sz, col) {
    og.save(); og.translate(...p); og.rotate(ang);
    og.fillStyle = col; og.strokeStyle = '#140e08'; og.lineWidth = 3;
    og.beginPath(); og.moveTo(sz * 0.6, 0); og.lineTo(-sz * 0.7, -sz * 0.7); og.lineTo(-sz * 0.7, sz * 0.7); og.closePath(); og.stroke(); og.fill();
    og.restore();
  }
  // an arc from dot a to dot b, ending in an arrow at b's edge
  function hop(a, b, ra, rb, al, wd, side) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    if (L < 1) return;
    let nx = -dy / L, ny = dx / L;
    if (dx < 0 ? ny < 0 : ny > 0) { nx = -nx; ny = -ny; } // forward goes over the top
    if (dx < 0) { nx = -nx; ny = -ny; } // ...and back comes under
    if (side < 0) { nx = -nx; ny = -ny; }
    const h = Math.max(ra, rb) * 1.5, c = [(a[0] + b[0]) / 2 + nx * h, (a[1] + b[1]) / 2 + ny * h];
    const at = (t) => [(1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]];
    let t0 = 0, t1 = 1;
    while (t0 < 0.5 && Math.hypot(at(t0)[0] - a[0], at(t0)[1] - a[1]) < ra + 3) t0 += 0.02;
    while (t1 > 0.5 && Math.hypot(at(t1)[0] - b[0], at(t1)[1] - b[1]) < rb + wd * 1.6) t1 -= 0.02;
    og.save(); og.globalAlpha = al; og.lineCap = 'round'; og.strokeStyle = '#ffe9bd'; og.lineWidth = wd;
    og.shadowColor = '#000'; og.shadowBlur = 8;
    og.beginPath();
    for (let i = 0; i <= 24; i++) og.lineTo(...at(t0 + ((t1 - t0) * i) / 24));
    og.stroke();
    const e = at(t1), f = at(t1 - 0.04);
    arrowHead(e, Math.atan2(e[1] - f[1], e[0] - f[0]), wd * 2, '#ffe9bd');
    og.restore();
  }
  // a torn piece of setlist paper, with a little grain
  function torn(g, w, hh) {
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
      const big = Math.round(Math.min(370, H - 230));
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
        // a chart with no chord names shows just the box, with more room for it
        if (chord.name) {
          g.font = F(chord.name.length > 4 ? 54 : chord.name.length > 2 ? 62 : 82);
          g.fillText(chord.name, 134, 86, 236);
        }
        const y = chord.name ? 108 : 34;
        diagram(g, chord, 72, y, 136, big - y - 24, { ink: '#1a140d', line: 'rgba(26,20,13,.65)' });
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
      g.fillStyle = '#f4efe4'; g.font = F(soon.name.length > 4 ? 22 : soon.name.length > 2 ? 27 : 34); g.fillText(soon.name, 14, 66, 100);
      diagram(g, soon, 136, 30, 78, 140, {});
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
  let closed = false;
  const step = (ts) => {
    if (closed) return;
    raf = requestAnimationFrame(step);
    const realDt = Math.min(0.25, (ts - lastNow) / 1000);
    lastNow = ts;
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
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const m = o.material;
      if (m) for (const x of Array.isArray(m) ? m : [m]) x.dispose();
    });
    for (const m of Object.values(M)) m.dispose();
    for (const t of texs) t.dispose();
    if (scene.environment) scene.environment.dispose();
    grain.dispose();
    composer.dispose();
    msRT.dispose();
    renderer.dispose();
    for (const c of [ov, shade, gold, tabC, main, next]) if (c) c.width = c.height = 0;
    try {
      renderer.forceContextLoss();
    } catch (_) {}
    root.remove();
    current = null;
    if (onClose) onClose();
  }

  build();
  setupLook();
  document.fonts.load(F(20)).then(stale, () => {}); // drawn again once the lettering is in
  raf = requestAnimationFrame(step);
  current = { close };
  return current;
}
