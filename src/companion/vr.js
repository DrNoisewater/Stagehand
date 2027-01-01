/**
 * 4.16: the guitar highway in the headset (step 2). Drawn here with three.js (the same library the
 * PC's highway uses), at the headset's frame rate, from the notes the PC sent once and its clock.
 * Hits and misses come from the PC's judge. Works three ways: in VR (the venue all around you),
 * in passthrough (your room, the highway floating in front of you), or flat in the page (a preview).
 *
 * World units are metres. The 'local' space starts at your head when VR starts: you sit, the
 * neck lies in front of you a little below your eyes, the notes come at you from the distance.
 */
import * as THREE from '/three/three.module.min.js';
import { nearTargets, anchorAt, beatsBetween, level, sectionAt, FLAG } from './chart.js';
import { inSight, reel, KEY, loadPlace, nudge, nudgeGuitar, nudgePiano, resetHighway, resetGuitar, resetPiano, highwayPoint } from './place.js';
import { createPianoView, LEANS, FALLS } from './pianovr.js';
import { PianoRoom, compose, relative } from './pianoroom.js';
import { RoomAnchor } from './roomanchor.js';
import { HeadSpace } from './headspace.js';
import { Comeback, Worn } from './comeback.js';
import { layout as barLayout, at as barButton, draw as drawBarOn, Tap, W as BAR_W, ROW as BAR_ROW, WIDE as BAR_WIDE, TALL as BAR_TALL, SPOT as BAR_SPOT, IDLE as BAR_IDLE } from './toolbar.js';
import { PianoHits, Delay } from './pianohits.js';
import { sizeOf } from './pianomark.js';
import { createDrumsVr } from './drumsvr.js';
import { gripping } from './kitfind.js';
import { roomWindow } from './roomwindow.js';
import { menuModel, layout as menuLayout, panelHeight, goTo, goBack, goHome, goFind, typeKey, FINDING, PANEL_W, PANEL_H, panelAt, REACH, hit as menuHit, sortSongs, jumpTo, clampTop, ROWS, FOUND, W as MW, H as MH, SCENERY, photoOf } from './menu.js';
import { SongFinder } from './findsong.js';
import { load as loadLeft, save as saveLeft, MENU as LEFT_MENU } from './leftoff.js';
import { JOINTS as JOINT_NAMES, INDEX_TIP, THUMB_TIP, MIDDLE_TIP, palmToward, pinching, dist as apart } from './handpose.js';
import { createHandsView, controllerShape } from './hands.js';
import { createGuitarOutline } from './guitar.js';
import { createLyricPane } from './lyricpane.js';
import { createSingLane } from './singvr.js';
import { outline } from './outline.js';
import { SongFlow } from './songflow.js';
import { FaceHold } from './facehold.js';
import { Pace } from './pace.js';
import { Touch, piercing } from './touch.js';
import { createButtonLight, createHoldRing } from './glow.js';
import { createSaber, SABER } from './saber.js';
import { Glyphs, glyphSheet, LINE } from './glyphs.js';

const STRING = ['#ff4b55', '#ffcf3a', '#3da5ff', '#ff9a3c', '#45d07c', '#b67dff']; // the PC's string colours
const FRET_W = 0.085; // metres per fret across
const STR_H = 0.042; // between strings, up and down at the neck
const SPEED = 2.4; // metres per second of song, towards you
const AHEAD = 4.2; // seconds of notes shown
const FRETS = 24;
const MAX = 640; // notes drawn at once (plenty: a busy part shows ~150)
const DEG = Math.PI / 180;
const RECENT = 'stagehand.vr.recent';
const QUICK = 45000; // ms a song picked with ▶ gets to open on the PC
const PACE_AT = 'stagehand.vr.pace'; // how far this headset had to slow down last time
const PIANO_AT = 'stagehand.vrpiano'; // 4.58: where your piano is, from the spot the headset holds on to
const MENU_W = PANEL_W; // the menu panel, metres
const MENU_H = PANEL_H;
const GRIP = 0.09; // metres from a handle that a pinch takes hold of it
const COUNT = 3000; // ms from Resume to the song: time to get your hands back on the keys

const fretX = (f) => (f - 0.5) * FRET_W; // the middle of a fret's lane (fret 0, open, is left of fret 1)

function loadPrefs() {
  try {
    return loadPlace(localStorage.getItem(KEY));
  } catch (_) {
    return loadPlace(null);
  }
}

/** A texture with text on it (fret numbers, chord names, the score). */
function textCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { c, g: c.getContext('2d'), t };
}

/** Fret numbers 0–24 (and X for a muted note) in one picture; a note shows its number by picking its cell. */
function drawDigits(c) {
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '800 44px Archivo, system-ui, sans-serif';
  g.lineJoin = 'round';
  for (let i = 0; i <= 25; i++) {
    const x = (i + 0.5) * (c.width / 32);
    g.lineWidth = 6;
    g.strokeStyle = 'rgba(0,0,0,.85)';
    const s = i === 25 ? 'X' : String(i);
    outline(g, s, x, 34);
    g.fillStyle = '#fff';
    g.fillText(s, x, 34);
  }
}
function digitAtlas() {
  const { c, t } = textCanvas(2048, 64);
  drawDigits(c);
  // no smaller copies: they'd mix the clear edges in and darken the numbers seen at an angle
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const PART_GEL = { lead: '#ff6b3d', combo: '#ff6b3d', rhythm: '#ff6b3d', bass: '#8c7bff', vocals: '#33c8e0', piece: '#9bdb5a' }; // the page's own colours
const PART_TAG = { lead: 'LEAD', combo: 'LEAD', rhythm: 'RHY', bass: 'BASS', vocals: 'VOX', piece: 'SHEET' };
const DOTS = 7; // between the computer and the headset, while the app looks for Stagehand
/** The computer, the headset, and a light running between them; or the four boxes of the code. */
function paintPic(g, b, F, step) {
  const y = b.y + b.h / 2;
  g.lineJoin = g.lineCap = 'round';
  if (b.pic === 'digits') {
    for (let i = 0; i < 4; i++) {
      const x = b.x + i * 146;
      const here = i === b.typed.length;
      g.fillStyle = '#0f1113';
      g.strokeStyle = here ? '#ffb547' : '#59636b';
      g.lineWidth = here ? 5 : 3;
      g.beginPath();
      g.roundRect(x + 3, b.y + 3, 116, b.h - 6, 18);
      g.fill();
      g.stroke();
      g.fillStyle = '#eceef6';
      g.font = `800 72px ${F}`;
      g.textAlign = 'center';
      if (b.typed[i]) g.fillText(b.typed[i], x + 61, y + 4);
    }
    return;
  }
  const s = b.h / 250;
  g.lineWidth = 8;
  // the computer: a screen on its foot, dark, with Stagehand's light waiting on it
  const cx = b.x + b.w * 0.2;
  g.fillStyle = '#0f1113';
  g.strokeStyle = '#eceef6';
  g.beginPath();
  g.roundRect(cx - 105 * s, y - 88 * s, 210 * s, 132 * s, 14 * s);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(cx, y + 44 * s);
  g.lineTo(cx, y + 80 * s);
  g.moveTo(cx - 52 * s, y + 82 * s);
  g.lineTo(cx + 52 * s, y + 82 * s);
  g.stroke();
  g.fillStyle = '#ffb547';
  g.beginPath();
  g.moveTo(cx - 20 * s, y - 50 * s);
  g.lineTo(cx + 32 * s, y - 22 * s);
  g.lineTo(cx - 20 * s, y + 6 * s);
  g.closePath();
  g.fill();
  // the headset: its strap, its front, and the three dark eyes on it
  const hx = b.x + b.w * 0.8;
  g.beginPath();
  g.ellipse(hx, y - 18 * s, 118 * s, 74 * s, 0, Math.PI * 1.02, Math.PI * 1.98);
  g.stroke();
  g.fillStyle = '#eceef6';
  g.beginPath();
  g.roundRect(hx - 112 * s, y - 36 * s, 224 * s, 104 * s, 46 * s);
  g.fill();
  g.fillStyle = '#17191c';
  for (const at of [-56, 0, 56]) {
    g.beginPath();
    g.roundRect(hx + (at - 11) * s, y - 14 * s, 22 * s, 58 * s, 11 * s);
    g.fill();
  }
  const from = cx + 145 * s;
  const to = hx - 150 * s;
  for (let i = 0; i < DOTS; i++) {
    const near = (step - i + DOTS * 40) % (DOTS + 2);
    g.fillStyle = near === 0 ? '#ffb547' : near === 1 ? '#a9803f' : '#3a4249';
    g.beginPath();
    g.arc(from + ((to - from) * i) / (DOTS - 1), y, near === 0 ? 12 : 9, 0, Math.PI * 2);
    g.fill();
  }
}
/** Paints the menu's buttons on its picture (only when something on it changed). */
/** A background on the Scene page: its picture, its name, an amber edge on the one you're in. */
function paintTile(g, b, F, hov, thumb) {
  g.fillStyle = b.on ? '#ffb547' : hov ? '#3a4249' : '#24292d';
  g.beginPath();
  g.roundRect(b.x, b.y, b.w, b.h, 16);
  g.fill();
  const [x, y, w, h] = [b.x + 4, b.y + 4, b.w - 8, 150];
  g.fillStyle = '#0b0d14';
  g.fillRect(x, y, w, h);
  if (thumb) g.drawImage(thumb, x, y, w, h);
  else if (b.art === 'night') {
    g.fillStyle = '#bfd4ff';
    for (let i = 0; i < 40; i++) g.fillRect(x + ((i * 89) % (w - 6)), y + ((i * 47) % (h - 6)), i % 5 ? 3 : 5, i % 5 ? 3 : 5);
  } else if (b.art === 'room') {
    // a window, a sofa and the floor: your own place
    g.strokeStyle = '#ffb547';
    g.lineWidth = 6;
    g.strokeRect(x + 34, y + 30, 74, 66);
    g.beginPath();
    g.moveTo(x + 71, y + 30);
    g.lineTo(x + 71, y + 96);
    g.roundRect(x + 134, y + 62, 62, 34, 10);
    g.roundRect(x + 122, y + 86, 86, 26, 8);
    g.moveTo(x + 14, y + 122);
    g.lineTo(x + w - 14, y + 122);
    g.stroke();
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = b.on ? '#21170a' : '#eceef6';
  g.font = `800 30px ${F}`;
  g.fillText(b.label, b.x + b.w / 2, b.y + 182, b.w - 16);
}
function paintMenu({ g, c, t }, buttons, hoverId, tall = c.height, step = 0, thumbs = null) {
  const F = 'Archivo, system-ui, sans-serif';
  g.clearRect(0, 0, c.width, c.height);
  g.fillStyle = 'rgba(17,19,22,.95)';
  g.strokeStyle = 'rgba(255,181,71,.55)';
  g.lineWidth = 4;
  g.beginPath();
  g.roundRect(3, 3, c.width - 6, tall - 6, 30);
  g.fill();
  g.stroke();
  const box = (b, fill, r = 18) => {
    g.fillStyle = fill;
    g.beginPath();
    g.roundRect(b.x, b.y, b.w, b.h, r);
    g.fill();
  };
  for (const b of buttons) {
    const hov = hoverId === b.id && !b.off;
    g.globalAlpha = b.off ? 0.32 : 1;
    g.textBaseline = 'middle';
    if (b.kind === 'pic') paintPic(g, b, F, step);
    else if (b.kind === 'tile') paintTile(g, b, F, hov, thumbs && thumbs.get(b.art));
    else if (b.field) {
      // the search box: a glass, what you've typed (or what to type), and how many were found
      box(b, hov ? '#262c31' : '#0f1113', 16);
      g.strokeStyle = b.caret || hov ? '#ffb547' : '#59636b';
      g.lineWidth = 3;
      g.beginPath();
      g.roundRect(b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3, 15);
      g.stroke();
      const y = b.y + b.h / 2;
      g.strokeStyle = '#ffb547';
      g.lineWidth = 5;
      g.beginPath();
      g.arc(b.x + 38, y - 4, 12, 0, Math.PI * 2);
      g.moveTo(b.x + 47, y + 5);
      g.lineTo(b.x + 57, y + 15);
      g.stroke();
      g.textAlign = 'right';
      g.fillStyle = '#97a3aa';
      g.font = `500 26px ${F}`;
      if (b.sub) g.fillText(b.sub, b.x + b.w - 22, y + 2);
      g.textAlign = 'left';
      g.font = `${b.label ? 700 : 500} 36px ${F}`;
      g.fillStyle = b.label ? '#eceef6' : '#97a3aa';
      const room = b.w - 100 - (b.sub ? 170 : 0);
      g.fillText(b.label || b.hint || '', b.x + 78, y + 2, room);
      if (b.caret) {
        g.fillStyle = '#ffb547';
        g.fillRect(b.x + (b.label ? 82 + Math.min(room, g.measureText(b.label).width) : 70), y - 22, 4, 44);
      }
    } else if (b.kind === 'tab') {
      box(b, b.on ? '#ffb547' : hov ? '#3a4249' : '#24292d');
      g.fillStyle = b.on ? '#2a1c05' : '#eceef6';
      g.font = `800 36px ${F}`;
      g.textAlign = 'center';
      g.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 2, b.w - 16);
    } else if (b.kind === 'btn' || b.kind === 'primary') {
      const prim = b.kind === 'primary';
      box(b, prim ? (b.warn ? (hov ? '#f07a6c' : '#d9574a') : hov ? '#ffc978' : '#ffb547') : b.on ? (hov ? '#2a6370' : '#1f505b') : hov ? '#3a4249' : '#2c3135');
      if (b.on && !prim) {
        g.strokeStyle = '#5fe3ff';
        g.lineWidth = 4;
        g.beginPath();
        g.roundRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4, 16);
        g.stroke();
      }
      g.textAlign = 'center';
      g.fillStyle = prim ? '#21170a' : '#eceef6';
      const big = b.label.length <= 1 ? 54 : prim ? 40 : 32;
      g.font = `${prim ? 800 : 700} ${big}px ${F}`;
      const ty = b.sub ? b.y + b.h / 2 - 14 : b.y + b.h / 2 + 2;
      g.fillText(b.label, b.x + b.w / 2, ty, b.w - 20);
      if (b.sub) {
        g.font = `500 24px ${F}`;
        g.fillStyle = prim ? 'rgba(33,23,10,.75)' : '#9fb0b8';
        g.fillText(b.sub, b.x + b.w / 2, b.y + b.h / 2 + 24, b.w - 20);
      }
    } else if (b.kind === 'row') {
      box(b, b.on ? '#2a3238' : hov ? '#30373d' : '#1e2226', 16);
      if (b.on) {
        g.fillStyle = '#ffb547';
        g.fillRect(b.x, b.y + 12, 8, b.h - 24);
      }
      g.textAlign = 'left';
      g.fillStyle = '#eceef6';
      g.font = `700 36px ${F}`;
      // the name has the whole line; who it's by shares the next one with the parts
      const tags = new Set((b.parts || []).map((p) => PART_TAG[p]).filter(Boolean)).size;
      const low = b.y + b.h * 0.73;
      g.fillText(b.label, b.x + 28, b.y + b.h * 0.33, b.w - 48);
      g.fillStyle = '#97a3aa';
      g.font = `500 26px ${F}`;
      g.fillText(b.sub || '', b.x + 28, low, b.w - 60 - tags * 74);
      let x = b.x + b.w - 20;
      const seen = new Set();
      for (const p of [...(b.parts || [])].reverse()) {
        const tag = PART_TAG[p];
        if (!tag || seen.has(tag)) continue;
        seen.add(tag);
        x -= 66;
        g.fillStyle = PART_GEL[p];
        g.beginPath();
        g.roundRect(x, low - 15, 66, 28, 8);
        g.fill();
        g.fillStyle = '#111';
        g.font = `800 18px ${F}`;
        g.textAlign = 'center';
        g.fillText(tag, x + 33, low, 58);
        g.textAlign = 'left';
        x -= 8;
      }
    } else if (b.kind === 'label') {
      g.textAlign = b.right ? 'right' : 'left';
      const x = b.right ? b.x + b.w - 8 : b.x + 8;
      g.fillStyle = '#eceef6';
      g.font = `${b.big ? 800 : 700} ${b.big ? 42 : 32}px ${F}`;
      g.fillText(b.label, x, b.sub ? b.y + b.h / 2 - 16 : b.y + b.h / 2, b.w - 16);
      if (b.sub) {
        g.fillStyle = '#97a3aa';
        g.font = `500 ${b.big ? 28 : 24}px ${F}`;
        g.fillText(b.sub, x, b.y + b.h / 2 + 22, b.w - 16);
      }
    } else if (b.kind === 'value') {
      g.textAlign = 'center';
      g.fillStyle = '#ffc35a';
      g.font = `800 38px ${F}`;
      g.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + (b.sub ? -12 : 2), b.w - 8);
      if (b.sub) {
        g.font = `500 24px ${F}`;
        g.fillStyle = '#9fb0b8';
        g.fillText(b.sub, b.x + b.w / 2, b.y + b.h / 2 + 24, b.w - 8);
      }
    } else if (b.kind === 'bar') {
      const y = b.y + b.h / 2;
      g.fillStyle = hov ? '#3a4249' : '#2c3135';
      g.beginPath();
      g.roundRect(b.x, y - 9, b.w, 18, 9);
      g.fill();
      g.fillStyle = '#ffb547';
      g.beginPath();
      g.roundRect(b.x, y - 9, Math.max(18, b.w * (b.value || 0)), 18, 9);
      g.fill();
      g.fillStyle = '#eceef6';
      g.beginPath();
      g.arc(b.x + Math.max(9, b.w * (b.value || 0)), y, 20, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalAlpha = 1;
  g.textBaseline = 'alphabetic';
  t.needsUpdate = true;
}

export function createStage({ canvas, getState, getChart, getSongs = () => [], getSheets = () => [], getParts = () => null, arOk = () => false, marks, pcNow, pcOffset = () => 0, setSound = () => {}, send, onExit, onView = () => {}, app = false, waiting = () => null, onWaiting = () => {}, speakers = () => null }) {
  const prefs = loadPrefs();
  const savePrefs = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch (_) {}
  };
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  renderer.xr.setFoveation(0.4); // a little saving at the edges, the middle stays sharp
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x05070c, 6, 13);
  const camera = new THREE.PerspectiveCamera(72, 1, 0.02, 60); // the flat preview's view (the headset sets its own)
  camera.position.set(0, 0, 0);
  camera.lookAt(0, -0.22, -1.6);

  // ------------------------------------------------------------ the venue --
  const venue = new THREE.Group();
  scene.add(venue);
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(30, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { pulse: { value: 0 }, lights: { value: 1 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform float pulse; uniform float lights; varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 top = vec3(0.02,0.025,0.05); vec3 mid = vec3(0.09,0.06,0.12) * (1.0 + pulse*0.6); gl_FragColor = vec4(mix(mid, top, smoothstep(-0.1, 0.6, h)) * lights, 1.0); }',
    })
  );
  venue.add(sky);
  // stars for the moving-background venues (they're drawn flat on the PC; here they're all around you)
  const starGeo = new THREE.BufferGeometry();
  const sp = new Float32Array(1800 * 3);
  for (let i = 0; i < 1800; i++) {
    const u = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const r = 18 + Math.random() * 8;
    const k = Math.sqrt(1 - u * u);
    sp[i * 3] = Math.cos(a) * k * r;
    sp[i * 3 + 1] = Math.abs(u) * r * 0.9 - 2;
    sp[i * 3 + 2] = Math.sin(a) * k * r;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xbfd4ff, size: 0.06, transparent: true, opacity: 0.8, fog: false }));
  venue.add(stars);
  // a photo venue: a big curved screen in front of you, like standing on that stage
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x8c8c8c, side: THREE.BackSide, fog: false, transparent: true, opacity: 0 });
  const screen = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 20, 64, 1, true, Math.PI - 1.3, 2.6), screenMat);
  screen.position.set(0, 1.4, 0);
  venue.add(screen);
  // the floor under you: dark close by, fading out so the picture's own floor shows beyond
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(16, 48),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec2 vP; void main(){ float r = length(vP); gl_FragColor = vec4(0.03, 0.035, 0.05, 0.95 * (1.0 - smoothstep(2.5, 7.0, r))); }',
    })
  );
  floor.rotation.x = -Math.PI / 2;
  // the room is drawn before the highway (see-through things are otherwise drawn nearest last, and this floor
  // right under you would cover the highway)
  for (const m of [sky, stars, screen, floor]) m.renderOrder = -10;
  floor.position.y = -1.25;
  venue.add(floor);
  let venueName = null;
  const loader = new THREE.TextureLoader();
  // the house lights: whatever happens to the scenery (another one, or it turns to where you're facing) happens in the
  // moment they're down, like any scene change
  let lights = 1;
  const inDark = [];
  function sceneChange(what, at = venue.visible && renderer.xr.isPresenting) {
    if (at) inDark.push(what);
    else what();
  }
  function houseLights(dt) {
    if (inDark.length && lights > 0 && venue.visible) lights = Math.max(0, lights - dt / 0.12);
    else if (inDark.length) inDark.splice(0).forEach((f) => f());
    else if (lights < 1) lights = Math.min(1, lights + dt / 0.3);
    sky.material.uniforms.lights.value = lights;
    stars.material.opacity = 0.8 * lights;
  }
  function setVenue(name) {
    if (name === venueName) return;
    venueName = name;
    const photo = photoOf(name); // (none: the night sky)
    if (!photo) return sceneChange(() => ((screenMat.opacity = 0), (stars.visible = true)));
    // the picture's horizon (where its floor meets the far wall) a little below your eyes
    const HORIZON = { soundcheck: 0.45, warehouse: 0.49, jazz: 0.45, cellar: 0.45, opera: 0.53, studio: 0.32, rooftop: 0.37, festival: 0.45, canyon: 0.5, astral: 0.32 };
    // (the picture you had stays until the new one is here: no black between them)
    loader.load(`/venues/${photo}.jpg`, (tex) => {
      if (venueName !== name) return tex.dispose();
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.repeat.x = -1; // seen from inside the curve: turned the right way round
      tex.offset.x = 1;
      tex.anisotropy = 8;
      sceneChange(() => {
        if (venueName !== name) return tex.dispose();
        screen.position.y = -10.15 + (HORIZON[photo] || 0.45) * 20;
        stars.visible = false;
        if (screenMat.map) screenMat.map.dispose();
        else screenMat.needsUpdate = true;
        screenMat.map = tex;
        screenMat.opacity = 1;
      });
    });
  }

  // a background picked here shows at once, and stays until the computer says the same (or clearly didn't take it)
  let chosen = null;
  const venueNow = () => {
    const st = getState();
    const ch = getChart();
    if (chosen && ((st && st.venue === chosen.id) || performance.now() - chosen.at > 3000)) chosen = null;
    return (chosen && chosen.id) || (st && st.venue) || (ch && ch.venue) || 'warehouse';
  };
  // the little pictures on the Scene page: made one at a time from the big ones, the first time it's opened
  const thumbs = new Map();
  let thumbsAsked = false;
  function loadThumbs() {
    if (thumbsAsked) return;
    thumbsAsked = true;
    const todo = SCENERY.map(([id]) => photoOf(id)).filter(Boolean);
    const next = () => {
      const name = todo.shift();
      if (!name) return;
      const img = new Image();
      img.onload = () => {
        const small = document.createElement('canvas');
        small.width = 231;
        small.height = 150;
        const k = Math.max(small.width / img.width, small.height / img.height);
        small.getContext('2d').drawImage(img, (small.width - img.width * k) / 2, (small.height - img.height * k) / 2, img.width * k, img.height * k);
        thumbs.set(name, small);
        menuSig = '';
        setTimeout(next, 40);
      };
      img.onerror = () => setTimeout(next, 40);
      img.src = `/venues/${name}.jpg`;
    };
    next();
  }

  // ---------------------------------------------------------- the highway --
  // Made to look like the PC's 3D highway: a dark floor with a faint fret grid fading into the
  // distance, the hand's frets as a lit lane with bright edges, metal fret posts and the strings
  // where you play, gold numbers under the hand's frets, glowing gems with their numbers on them.
  // everything placed around you hangs off `base` (its origin: your eyes when VR started, or where
  // "Put it in front of me" was pressed)
  const base = new THREE.Group();
  scene.add(base);
  const hw = new THREE.Group(); // low in front of you, sloping away (height, distance, tilt and size are yours to set)
  base.add(hw);
  const neck = new THREE.Group(); // slides left and right to follow your hand on the neck
  hw.add(neck);
  const nStr = () => (getChart() && getChart().strings) || 6;
  const yOf = (s) => level(getChart(), s) * STR_H + 0.03;
  const LEN = AHEAD * SPEED;
  scene.add(new THREE.HemisphereLight(0xc8d4ff, 0x1a1a24, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(0.3, 2, 1.5);
  scene.add(sun);

  // the floor: a faint grid of fret lines and beat rows, fading into the distance
  const floorMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { fw: { value: FRET_W }, len: { value: LEN } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float fw; uniform float len; varying vec3 vP;
      void main(){
        float far = clamp((vP.y + len * 0.5) / len, 0.0, 1.0);
        float gx = abs(fract(vP.x / fw + 0.5) - 0.5) * fw;
        float line = 1.0 - smoothstep(0.0, fwidth(vP.x) * 1.5 + 0.0008, 0.5 * fw - gx);
        float a = (0.6 + line * 0.18) * (1.0 - far * far);
        vec3 base = vec3(0.035, 0.05, 0.07);
        vec3 c = mix(base, vec3(0.12, 0.3, 0.36), line * 0.45);
        gl_FragColor = vec4(c, a * 0.9);
      }`,
  });
  const floorPlane = new THREE.Mesh(new THREE.PlaneGeometry((FRETS + 6) * FRET_W, LEN), floorMat);
  floorPlane.rotation.x = -Math.PI / 2;
  floorPlane.position.set(fretX(FRETS / 2), 0, -LEN / 2);
  neck.add(floorPlane);
  // the hand's frets: a lit lane running into the distance, bright cyan edges
  const laneMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { width: { value: 0.34 }, fw: { value: FRET_W }, len: { value: LEN }, pulse: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float width; uniform float fw; uniform float len; uniform float pulse; varying vec2 vU;
      void main(){
        float x = vU.x * width;
        float edge = min(x, width - x);
        float rim = 1.0 - smoothstep(0.0025, 0.007, edge);
        float div = 1.0 - smoothstep(0.0, 0.0022, abs(fract(x / fw + 0.5) - 0.5) * fw);
        float far = vU.y;
        float fade = 1.0 - far * far;
        vec3 fill = vec3(0.07, 0.36, 0.46) * (1.0 + pulse * 0.35);
        vec3 c = fill + vec3(0.25, 0.95, 1.0) * rim + vec3(0.2, 0.5, 0.6) * div * 0.6;
        float a = (0.5 + rim * 0.5 + div * 0.2) * fade;
        gl_FragColor = vec4(c, a);
      }`,
  });
  const hand = new THREE.Mesh(new THREE.PlaneGeometry(1, LEN), laneMat);
  hand.rotation.x = -Math.PI / 2;
  hand.position.set(0, 0.0015, -LEN / 2);
  neck.add(hand);
  const m4 = new THREE.Matrix4();
  // metal fret posts across the neck, where you play
  const postH = STR_H * 5 + 0.07;
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0042, 0.0042, postH, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), FRETS + 1);
  posts.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array((FRETS + 1) * 3).fill(1), 3);
  const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.22);
  for (let f = 0; f <= FRETS; f++) posts.setMatrixAt(f, m4.compose(new THREE.Vector3(f * FRET_W, postH / 2 - 0.005, 0.01), lean, new THREE.Vector3(1, 1, 1)));
  neck.add(posts);
  // inlay marks between the strings (3, 5, 7, 9, 12 …), as on a real neck
  const INLAY = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];
  const inlays = new THREE.InstancedMesh(new THREE.PlaneGeometry(FRET_W * 0.62, STR_H * 2.6), new THREE.MeshBasicMaterial({ color: 0xffc35a, transparent: true, opacity: 0.16, depthWrite: false }), INLAY.length);
  INLAY.forEach((f, i) => inlays.setMatrixAt(i, m4.makeTranslation(fretX(f), STR_H * 2.5 + 0.03, -0.004)));
  neck.add(inlays);
  // the strings: a bright core and a soft glow behind
  const glowTex = (() => {
    const { c, g, t } = textCanvas(16, 64);
    const gr = g.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.5, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, c.width, c.height);
    t.needsUpdate = true;
    return t;
  })();
  const strW = (FRETS + 1) * FRET_W;
  const stringMid = fretX(FRETS / 2) - FRET_W / 2;
  const inString = STRING.map((c) => new THREE.Color(c));
  const strings = [
    new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0034, 0.0034, strW, 8).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial(), 6),
    new THREE.InstancedMesh(new THREE.PlaneGeometry(strW, 0.026), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }), 6),
  ];
  strings.forEach((m, glow) => {
    m.frustumCulled = false;
    inString.forEach((c, i) => m.setColorAt(i, glow ? c : c.clone().lerp(new THREE.Color(1, 1, 1), 0.15)));
    neck.add(m);
  });
  // fret numbers under the neck: gold under your hand, dim elsewhere
  const digits = digitAtlas();
  if (document.fonts) document.fonts.load('800 44px Archivo').then(() => drawDigits(digits.image)).then(() => (digits.needsUpdate = true)).catch(() => {});
  const numMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { map: { value: digits } },
    vertexShader: 'attribute float cell; attribute vec3 tint; varying vec2 vUv; varying vec3 vT; void main(){ vUv = vec2((cell + uv.x) / 32.0, uv.y); vT = tint; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform sampler2D map; varying vec2 vUv; varying vec3 vT; void main(){ vec4 c = texture2D(map, vUv); if (c.a < 0.04) discard; gl_FragColor = vec4(c.rgb * vT, c.a); }',
  });
  const numbers = (count, size) => {
    const g = new THREE.PlaneGeometry(size * 2, size * 2);
    const mesh = new THREE.InstancedMesh(g, numMat, count);
    g.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
    g.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3));
    mesh.frustumCulled = false;
    return mesh;
  };
  // 4.74: the capo: a dark pad across the strings with a copper bar on it, just behind its fret
  const capoBar = new THREE.Group();
  {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(FRET_W * 0.34, 1, 0.022), new THREE.MeshBasicMaterial({ color: 0x1c1410 }));
    const bar = new THREE.Mesh(new THREE.BoxGeometry(FRET_W * 0.18, 1, 0.01), new THREE.MeshBasicMaterial({ color: 0xff9a5c }));
    bar.position.z = 0.015;
    capoBar.add(pad, bar);
    capoBar.visible = false;
    neck.add(capoBar);
  }
  const edge = numbers(FRETS + 1, 0.036);
  for (let f = 0; f <= FRETS; f++) edge.geometry.attributes.cell.array[f] = f;
  neck.add(edge);

  // the notes: rounded, lit gems with a glow, their fret numbers, held-note tails, beat lines
  const gemShape = new THREE.Shape();
  {
    const w = FRET_W * 0.74;
    const h = 0.03;
    const r = 0.009;
    gemShape.moveTo(-w / 2 + r, -h / 2);
    gemShape.lineTo(w / 2 - r, -h / 2);
    gemShape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    gemShape.lineTo(w / 2, h / 2 - r);
    gemShape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    gemShape.lineTo(-w / 2 + r, h / 2);
    gemShape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    gemShape.lineTo(-w / 2, -h / 2 + r);
    gemShape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  }
  const gemGeo = new THREE.ExtrudeGeometry(gemShape, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 3, curveSegments: 4 }).translate(0, 0, -0.007);
  const gemMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.15 });
  // the gem's own colour also glows a little, so it reads in a dark venue
  gemMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_INSTANCING_COLOR\n totalEmissiveRadiance += vColor.rgb * 0.42;\n#endif');
  };
  const gems = new THREE.InstancedMesh(gemGeo, gemMat, MAX);
  gems.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  gems.frustumCulled = false;
  neck.add(gems);
  const haloTex = (() => {
    const { c, g, t } = textCanvas(128, 128);
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, 'rgba(255,255,255,.45)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, c.width, c.height);
    t.needsUpdate = true;
    return t;
  })();
  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(FRET_W * 1.7, 0.09), new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }), MAX);
  halos.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  halos.frustumCulled = false;
  neck.add(halos);
  // a faint line from each gem down to the floor, so you can tell how far off it is
  const drops = new THREE.InstancedMesh(new THREE.BoxGeometry(0.003, 1, 0.003), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false }), MAX);
  drops.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  drops.frustumCulled = false;
  neck.add(drops);
  const gemNums = numbers(MAX, 0.022);
  neck.add(gemNums);
  const tails = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }), MAX);
  tails.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  tails.frustumCulled = false;
  neck.add(tails);
  const beatsMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.002, 1), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.32, depthWrite: false }), 96);
  beatsMesh.frustumCulled = false;
  neck.add(beatsMesh);
  // sparks on a hit: soft flashes that rise and fade
  const SPARKS = 96;
  const sparks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.09, 0.09), new THREE.MeshBasicMaterial({ map: haloTex, color: 0xffffff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }), SPARKS);
  sparks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SPARKS * 3), 3);
  sparks.frustumCulled = false;
  neck.add(sparks);
  const flashes = [];
  // 4.61: the PC's own marks for a hit (renderer/js/hitfx.js): on time a whole ring opens, a little early the top half
  // rises, a little late the bottom half falls. A miss is a grey ring that sinks. A streak lights up under the strings.
  const RINGS = 40;
  const ringMesh = (len) => {
    const m = new THREE.InstancedMesh(new THREE.RingGeometry(0.03, 0.036, 40, 1, 0, len), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), RINGS);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 3), 3);
    m.frustumCulled = false;
    m.count = 0;
    neck.add(m);
    return m;
  };
  const ringWhole = ringMesh(Math.PI * 2);
  const ringHalf = ringMesh(Math.PI);
  const rings = []; // { x, y, s, way (-1, 0, 1, or null for a miss), wide, born }
  const streakLight = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.1), new THREE.MeshBasicMaterial({ map: haloTex, color: 0xffb547, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  streakLight.position.set(0, 0.012, 0.02);
  neck.add(streakLight);
  let streakNow = 0;
  // chord names, a few made as needed
  const chordLabels = [];
  const chordTex = new Map();
  let chordsOf = null; // the song whose names are being made
  let chordsLeft = [];
  /** The names in a new song are drawn while there's time, one a picture, not when their chord comes up the road. */
  function chordsAhead(ch) {
    if (chordsOf !== ch) {
      chordsOf = ch;
      chordsLeft = ch ? [...new Set(ch.targets.map((x) => x.k === 'c' && x.c).filter(Boolean))] : [];
      if (chordTex.size > 150) (chordTex.forEach((t) => t.dispose()), chordTex.clear());
    }
    while (chordsLeft.length) {
      const name = chordsLeft.pop();
      if (!chordTex.has(name)) return void chordTexture(name);
    }
  }
  function chordTexture(name) {
    let t = chordTex.get(name);
    if (t) return t;
    const { g, t: tex } = textCanvas(256, 64);
    g.font = '800 40px Archivo, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 7;
    g.strokeStyle = 'rgba(0,0,0,.8)';
    outline(g, name, 128, 34);
    g.fillStyle = '#ffe2a8';
    g.fillText(name, 128, 34);
    tex.needsUpdate = true;
    chordTex.set(name, tex);
    return tex;
  }
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.05), new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false }));
    m.visible = false;
    neck.add(m);
    chordLabels.push(m);
  }

  // ------------------------------------------------------------ the score --
  const hud = textCanvas(1024, 192);
  const hudMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.225), new THREE.MeshBasicMaterial({ map: hud.t, transparent: true, depthWrite: false, fog: false }));
  base.add(hudMesh);
  const letters = glyphSheet(); // (the drums' card and the piano's sign use the same)
  const hudNums = new Glyphs(letters, 40);
  hudMesh.add(hudNums.mesh);
  const HUD_PX = 1.2 / 1024; // metres a pixel of it
  const [AMBER, ICE, ASH] = ['#ffb547', '#aae6ff', '#97a3aa'].map((c) => new THREE.Color(c));
  let hudSig = '';
  let clockX = -1; // where the time stands on it, pixels (-1: something else is said there)
  const hudIs = { acc: null, run: null, of: null, secs: null, x: null };
  // 4.61: the words, between the far end of the highway and the score
  const lyricPane = createLyricPane({ wide: 2.7 });
  const lyricMesh = lyricPane.mesh;
  base.add(lyricMesh);
  const wordsLate = (st) => (((st && st.lyricMs) || 0) / 1000) * ((st && st.speed) || 1); // the PC's Words timing slider
  let hasWords = false; // this song has words: the score sits higher
  let wordsUp = 0; // and higher again when they're picked bigger on the computer, metres
  // singing: its lane stands where the words are, above them (singvr.js)
  const singLane = createSingLane(THREE);
  base.add(singLane.root);
  let karaoke = false; // only the words and your voice: big, straight ahead
  let laneUp = false; // the lane is up beside the highway: the score makes room
  const cardP = new THREE.Vector3();
  const singNow = { part: null, words: marks.words, voice: null, prep: null, now: 0, wall: 0, dt: 0 };
  let onDrumCard = false; // the words and the lane stand over the drums' card
  /** Words for a song that's on, with no piano or highway of notes to show them. */
  function karaokeNow(ch, st) {
    if (!ch || !st || !st.song || st.song.id !== ch.song || !ch.aside || ch.piano || ch.drums) return false;
    if (st.prep && st.prep.what === 'piano') return false; // (a piano part being made isn't karaoke)
    return !!(ch.sing || (ch.lyrics && ch.lyrics.length));
  }
  /** The lane (or the card while something's being made): where it is for what you're playing. */
  function drawSing(ch, st, now, wall, dt, onPiano, drumming) {
    const here = !!(ch && st && st.song && st.song.id === ch.song);
    const prep = (st && st.song && st.prep) || null;
    const off = waits || (drumming && drums.finding);
    singNow.part = (here && ch.sing) || null;
    singNow.voice = here ? st.sing : null;
    singNow.prep = prep;
    singNow.now = now;
    singNow.wall = wall;
    singNow.dt = dt;
    const as = off ? null : singLane.update(singNow);
    if (off) singLane.root.visible = false;
    if (onDrumCard !== drumming) {
      onDrumCard = drumming;
      if (!drumming) (lyricMesh.scale.setScalar(1), base.add(singLane.root), place()); // (back beside the highway)
    }
    const up = !!as && !onPiano && !drumming && !karaoke;
    if (up !== laneUp) (laneUp = up), place();
    if (drumming) {
      // over the drums' score card: the words, then the lane over them
      base.worldToLocal(drums.cardAt(cardP));
      const words = lyricMesh.visible;
      lyricMesh.position.set(cardP.x, cardP.y + 0.27, cardP.z);
      lyricMesh.rotation.set(0, 0, 0);
      lyricMesh.scale.setScalar(0.65);
      if (singLane.root.parent !== base) base.add(singLane.root);
      singLane.root.position.set(cardP.x, cardP.y + (words ? 0.66 + wordsUp * 0.65 : 0.36), cardP.z);
      singLane.root.rotation.set(0, 0, 0);
      singLane.root.scale.setScalar(1.5);
    } else if (onPiano) piano.over(singLane.root);
    else if (singLane.root.parent !== base) base.add(singLane.root), place(); // (back from the piano)
  }
  /** What the sign says before anything else: the computer is gone, or the count to the song. */
  function noteNow() {
    const count = goAt ? Math.max(1, Math.ceil((goAt - performance.now()) / 1000)) : 0;
    return linkGone ? 'Lost the computer: trying again…' : count ? `Starting in ${count}` : '';
  }
  function drawHud(now) {
    const st = getState();
    const ch = getChart();
    const sc = marks.score;
    const song = st && st.song;
    const sec = sectionAt(ch, now);
    const note = noteNow();
    const sung = karaoke && st ? st.sing : null; // (only singing: the score is your voice's)
    const says = karaoke || sc ? '' : ch ? 'no guitar heard' : 'notes coming from the PC…';
    const sig = `${song && song.id}|${song && song.title}|${sec}|${note}|${says}|${letters.version}`;
    if (sig !== hudSig) {
      hudSig = sig;
      const { g, c, t } = hud;
      g.clearRect(0, 0, c.width, c.height);
      g.fillStyle = 'rgba(10,12,16,.6)';
      g.beginPath();
      g.roundRect(0, 0, c.width, c.height, 30);
      g.fill();
      g.textBaseline = 'middle';
      g.textAlign = 'left';
      g.fillStyle = '#eceef6';
      g.font = '800 46px Archivo, system-ui, sans-serif';
      g.fillText(song ? song.title : 'Pick a song', 34, 62, 620);
      g.fillStyle = note ? '#ffb547' : '#97a3aa';
      g.font = '500 30px Archivo, system-ui, sans-serif';
      const line = note || [song && song.artist, sec, ''].filter((x, i) => x || i === 2).join('  ·  ');
      g.fillText(line, 34, 132, note ? 620 : 520);
      clockX = note ? -1 : 34 + Math.min(520, g.measureText(line).width) + (line ? 2 : 0);
      g.textAlign = 'right';
      g.fillStyle = '#aae6ff';
      g.font = '700 30px Archivo, system-ui, sans-serif';
      if (says) g.fillText(says, 990, 140);
      t.needsUpdate = true;
    }
    const acc = karaoke ? (sung && sung.acc != null ? Math.round(sung.acc * 100) : -2) : sc && sc.judged ? Math.round((sc.hits / sc.judged) * 100) : -1;
    const run = karaoke ? (sung && sung.of ? sung.lines : -1) : sc ? sc.streak : -1;
    const of = (karaoke && sung && sung.of) || 0;
    const secs = Math.floor(now);
    const is = hudIs;
    if (is.acc === acc && is.run === run && is.of === of && is.secs === secs && is.x === clockX && !hudNums.stale) return;
    Object.assign(is, { acc, run, of, secs, x: clockX });
    const at = (x) => (x - 512) * HUD_PX;
    hudNums.begin();
    if (acc > -2) hudNums.write(acc < 0 ? '–' : `${acc}%`, at(990), 26 * HUD_PX, 64 * LINE * HUD_PX, AMBER, 1);
    if (run >= 0) hudNums.write(karaoke ? `${run}/${of}` : String(run), at(990), -44 * HUD_PX, 30 * LINE * HUD_PX, ICE, 1, karaoke ? 'good lines' : 'in a row');
    if (clockX >= 0) hudNums.write(`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`, at(clockX), -36 * HUD_PX, 28 * LINE * HUD_PX, ASH);
    hudNums.end();
  }

  // ------------------------------------------------- the guitar outline --
  const guitar = createGuitarOutline({ colors: STRING });
  base.add(guitar.root);
  // 4.50: a window onto your real guitar. In the venue (a session that can show your room), a soft
  // oval around where your guitar sits lets your room through: look down and see your own guitar and
  // hands, the venue and highway everywhere else. (The headset tells apps where your hands are, but
  // not what its cameras see, so the window goes where the guitar was placed, not where it's seen.)
  const realGuitar = roomWindow(THREE, new THREE.SphereGeometry(1, 32, 16));
  base.add(realGuitar);
  function placeRealGuitar() {
    // the neck runs along x (the body towards +x): from past the headstock to the end of the body
    realGuitar.position.copy(guitar.root.position);
    realGuitar.quaternion.copy(guitar.root.quaternion);
    realGuitar.translateX(0.2);
    realGuitar.scale.set(0.62, 0.3, 0.3);
  }
  // 4.43: the piano, when the PC plays piano (falling notes onto a keyboard, on your own piano if lined up)
  const piano = createPianoView(THREE, letters);
  piano.root.visible = false;
  scene.add(piano.root); // (in the room itself: it stays on your piano when the highway is put somewhere else)
  // 4.65: the drums, when the PC plays drums: their road, and pads round you to hit (drumsvr.js)
  const drums = createDrumsVr({ scene, base, hw, send, pcNow, pcOffset, offset: () => prefs.offset || 0, speakers, glyphs: letters, flare: (i, v) => pointers[i].saber.hit(v) });
  /** The drum part the PC plays for the song that's on, or null. */
  const drumPart = () => {
    const ch = getChart();
    const st = getState();
    return ch && ch.drums && st && st.song && st.song.id === ch.song ? ch.drums : null;
  };
  // 4.62: where your piano is: set once and locked (pianoroom.js), hung on a spot in the room the headset holds on to
  const pianoRoom = new PianoRoom({
    saved: (() => {
      try {
        return JSON.parse(localStorage.getItem(PIANO_AT) || 'null');
      } catch (_) {
        return null;
      }
    })(),
    save: (o) => {
      try {
        localStorage.setItem(PIANO_AT, JSON.stringify(o));
      } catch (_) {}
    },
  });
  const spot = new RoomAnchor({ onMade: (uuid) => pianoRoom.anchored(uuid), onLost: () => pianoRoom.anchorLost() });
  // the headset changing its own idea of the room: the piano is put back on the real one; the highway and the menu come
  // to where you are now (that's what a recentre is for)
  const space = new HeadSpace({
    onShift: (by) => {
      pianoRoom.recentred(by);
      drums.moved(by);
      viewHome();
    },
    onLost: () => {
      pianoRoom.roomLost();
      drums.moved(null);
      viewHome();
    },
    // (you were looking just where its middle was already: nothing in the room moves, but what's ours still comes back)
    onSame: () => viewHome(),
  });
  const hits = new PianoHits(); // what your keys did, decided here the moment they arrive
  const delay = new Delay(); // from your key to its light, measured
  const back = new Comeback(); // the headset coming off and going back on
  const worn = new Worn(); // on a head, not just awake on a desk: only then may it stop the song by itself
  let goAt = 0; // Keep playing pressed: when the song starts
  let quick = null; // ▶ pressed on a song: it's opening on the PC, and starts by itself { id, song, pos, at, ready }
  let checkMiss = false; // the last notes couldn't say where the piano is
  let bothAt = 0; // both index fingers on the end keys: when they're read
  const pianoIs = () => pianoRoom.status(!(getChart() && getChart().piano && getChart().piano.keyboard === false));
  const nowNotes = Array.from({ length: 12 }, () => [0, 0, 0]);

  // ------------------------------------------------------------ the menu --
  // One panel; it opens in front of you, a little below your eyes, within reach, and stays where it opened.
  const menuTex = textCanvas(MW, MH);
  menuTex.t.generateMipmaps = false;
  menuTex.t.minFilter = THREE.LinearFilter;
  const menuMesh = new THREE.Mesh(new THREE.PlaneGeometry(MENU_W, MENU_H), new THREE.MeshBasicMaterial({ map: menuTex.t, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  menuMesh.renderOrder = 20; // always over the highway
  menuMesh.visible = false;
  scene.add(menuMesh);
  const mm = menuModel();
  let leaveUntil = 0; // Leave VR pressed once: a second press leaves
  let menuOpen = false;
  let hoverId = null;
  let menuSig = '';
  let menuDrawn = 0; // when it was last looked over
  let menuIn = 1; // it comes in: 0 to 1
  let buttons = [];
  let recent = {};
  try {
    recent = JSON.parse(localStorage.getItem(RECENT) || '{}') || {};
  } catch (_) {}
  // where you were, kept through a closed page or a headset gone to sleep (leftoff.js)
  let left = loadLeft();
  Object.assign(mm, left.menu);
  let leftAt = 0;
  /** Notes where you are: the song and how far, and the menu's page. in: you're in the headset now. */
  function noteLeft(inVr = !!session) {
    const st = getState();
    const s = st && st.song;
    leftAt = performance.now();
    left = { at: Date.now(), inVr, song: s ? { id: s.id, title: s.title, artist: s.artist, len: s.length, pos: rawNow() } : left.song, menu: Object.fromEntries(LEFT_MENU.map((k) => [k, mm[k]])) };
    saveLeft(left);
  }
  const findIn = (id) => (id && (getSongs().find((s) => s.id === id) || getSheets().find((s) => s.id === id))) || null;
  /** The PC has nothing open (it was started again, say): what you played last here, if it's still there. */
  function heldSong() {
    const st = getState();
    return st && !st.song && left.song && findIn(left.song.id) ? left.song : null;
  }
  // the search: it looks a little each picture, so typing never makes the headset stutter
  const finder = new SongFinder();
  function played(id) {
    recent[id] = Date.now();
    finder.forget();
    try {
      localStorage.setItem(RECENT, JSON.stringify(recent));
    } catch (_) {}
  }
  /** ▶: this song, now. It opens on the PC, and after a count of three it plays. */
  function quickPlay(id, from = null) {
    const st = getState();
    const song = findIn(id);
    if (!song) return;
    played(id);
    mm.card = null;
    if (from == null && st && st.playing && st.song && st.song.id === id) return closeMenu(); // (it's playing already)
    quick = { id, song, pos: from, at: performance.now(), ready: 0 };
    // (the one that's open already goes on from where it is, or from the top when it had ended)
    if (st && st.song && st.song.id === id && from == null && st.song.length && rawNow() > st.song.length - 3) quick.pos = 0;
    send({ type: 'pick', id });
    goTo(mm, { tab: 'play', letters: false });
    menuSig = '';
  }
  /** Is the song picked with ▶ open yet? Then it starts. */
  function quickNow(wall) {
    const st = getState();
    const here = st && st.song && st.song.id === quick.id;
    const ch = getChart();
    const its = ch && ch.song === quick.id;
    // its piano part is still being written: however long that takes, the song starts when it's done
    if (here && !st.playing && st.phase !== 'error' && its && ((ch.piano && ch.piano.writing) || (ch.drums && ch.drums.writing))) return void (quick.at = wall);
    if (wall - quick.at > QUICK || (here && (st.playing || (st.phase === 'error' && wall - quick.at > 1500)))) {
      quick = null;
      menuSig = '';
      return;
    }
    if (!here || st.phase !== 'ready' || back.quiet || linkGone) return;
    if (!quick.ready) quick.ready = wall;
    if (wall - quick.ready < (its ? 300 : 4000)) return;
    const { pos } = quick;
    quick = null;
    if (pos != null) send({ type: 'seek', t: pos });
    // a piano nobody has set up yet comes first, and then the song
    if (renderer.xr.isPresenting && pianoOn() && ['look', 'plug', 'hands'].includes(pianoIs().state)) {
      setUp();
      mm.after = 'resume';
    } else resume();
  }
  let sortedFor = null;
  let sorted = [];
  const songList = () => {
    const songs = (mm.sheets ? getSheets() : getSongs()) || [];
    const key = `${mm.sort}|${songs.length}`;
    if (sortedFor !== songs || sorted.key !== key) {
      sortedFor = songs;
      sorted = sortSongs(songs, mm.sort, recent);
      sorted.key = key;
    }
    return sorted;
  };
  // two buttons that float by the highway while the song is stopped: Go on and Menu
  const dockTex = textCanvas(512, 96);
  let dockSig = '';
  let dockIs = 'none'; // 'none' (no song yet: only Menu), 'stopped', or 'going' (playing, counting in, or waiting for you)
  function drawDock(first) {
    const sig = `${dockIs}|${first}`;
    if (sig === dockSig) return;
    dockSig = sig;
    const { g, c, t } = dockTex;
    g.clearRect(0, 0, c.width, c.height);
    const one = (x, label, icon, lit) => {
      g.fillStyle = lit ? '#ffb547' : 'rgba(19,21,23,.92)';
      g.strokeStyle = 'rgba(255,181,71,.8)';
      g.lineWidth = 5;
      g.beginPath();
      g.roundRect(x + 4, 4, 240, 88, 44);
      g.fill();
      g.stroke();
      g.fillStyle = lit ? '#21170a' : '#ffb547';
      icon(x + 34);
      g.font = '800 38px Archivo, system-ui, sans-serif';
      g.textBaseline = 'middle';
      g.fillStyle = lit ? '#21170a' : '#eceef6';
      g.fillText(label, x + 78, 50, 156);
    };
    if (dockIs === 'going') one(0, 'Pause', (x) => (g.fillRect(x + 2, 32, 10, 34), g.fillRect(x + 20, 32, 10, 34)));
    else {
      if (dockIs === 'stopped') one(0, first ? 'Play' : 'Go on', (x) => (g.beginPath(), g.moveTo(x, 30), g.lineTo(x + 30, 48), g.lineTo(x, 66), g.fill()), true);
      one(256, 'Menu', (x) => [0, 1, 2].forEach((i) => g.fillRect(x, 32 + i * 14, 34, 6)));
    }
    t.needsUpdate = true;
  }
  if (document.fonts) document.fonts.load('800 38px Archivo').then(() => (dockSig = beltSig = '')).catch(() => {});
  const DOCK_W = 0.3;
  const DOCK_H = (DOCK_W * 96) / 512;
  const pill = new THREE.Mesh(new THREE.PlaneGeometry(DOCK_W, DOCK_H), new THREE.MeshBasicMaterial({ map: dockTex.t, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  pill.renderOrder = 19;
  base.add(pill);
  /** Which of its buttons a place along it is (0–1), or null. */
  const dockAt = (u) => (u < 0.49 ? (dockIs === 'none' ? null : '#go') : u > 0.51 && dockIs !== 'going' ? '#menu' : null);
  const pressDock = (id) => (id === '#menu' || (!isPlaying() && isWaiting()) ? toggleMenu() : dockIs === 'going' ? stopSong() : resume());
  // 4.63.1: at the piano: the tool bar at your waist, in front of the keys (toolbar.js). Its second row is there while Sound or Move is on
  const barTex = textCanvas(BAR_W, BAR_ROW * 2);
  const barShape = (rows) => {
    const geo = new THREE.PlaneGeometry(BAR_WIDE, BAR_TALL * rows).translate(0, (-BAR_TALL * (rows - 1)) / 2, 0); // (the first row stays where it is)
    if (rows === 1) for (let i = 0; i < 4; i++) if (geo.attributes.uv.getY(i) < 0.5) geo.attributes.uv.setY(i, 0.5);
    return geo;
  };
  const barShapes = [barShape(1), barShape(2)];
  const belt = new THREE.Mesh(barShapes[0], new THREE.MeshBasicMaterial({ map: barTex.t, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  belt.renderOrder = 19;
  belt.visible = false;
  belt.rotation.order = 'YXZ';
  base.add(belt);
  let beltButtons = [];
  let beltSig = '';
  let beltAt = 0;
  let moving = 0; // Sound's or Move's row is there, and when it was last used
  let row2 = 'move'; // which of the two
  function drawBelt(first, wall) {
    const mix = (getState() || {}).mix;
    const po = mix && getChart()?.piano?.opts;
    if (po) po.volume = mix.piano; // (the Piano page's own dial follows)
    if (mix && mix.match && moving && row2 === 'sound') moving = wall; // (it stays while you press along)
    if (moving && wall - moving > BAR_IDLE) moving = 0;
    const o = { going: dockIs === 'going', first, open: moving ? row2 : '', mix: mix || undefined };
    const sig = `${o.going}|${first}|${o.open}|${o.open === 'sound' ? JSON.stringify(mix) : ''}`;
    if (sig === beltSig) return;
    beltSig = sig;
    beltButtons = barLayout(o);
    belt.geometry = barShapes[o.open ? 1 : 0];
    drawBarOn(barTex.g, beltButtons);
    barTex.t.needsUpdate = true;
  }
  function pressBelt(id) {
    const t = performance.now();
    if (id === '#s:info') return;
    if (!/^#(n|s):/.test(id) && t - beltAt < 350) return; // (one tap, one press: Pause must never be Pause and Go on)
    beltAt = t;
    const go = isPlaying() || isWaiting() || !!goAt; // (then the song goes on once the piano is set)
    if (id === '#go' || id === '#menu') pressDock(id);
    else if (id === '#sound') (moving = moving && row2 === 'sound' ? 0 : t), (row2 = 'sound');
    else if (id === '#s:match') send({ type: 'match' }), (moving = t);
    else if (id.startsWith('#s:')) send({ type: id.startsWith('#s:bal') ? 'balance' : 'song-late', dir: id.endsWith('+') ? 1 : -1 }), (moving = t);
    else if (id === '#move' && pianoRoom.pose) (moving = moving && row2 === 'move' ? 0 : t), (row2 = 'move');
    else if (id === '#hands' || id === '#move') byHand(), (mm.after = go ? 'resume' : null);
    else if (id === '#set') setUp(), (mm.after = go ? 'resume' : null);
    else if (id.startsWith('#n:')) pianoRoom.tweak(id.slice(3, -1), id.endsWith('+') ? 1 : -1), (moving = performance.now());
  }
  /** The floating buttons there are now: the bar at the piano, else the two by the highway. */
  let dock = pill;
  function useDock(m) {
    if (m === dock) return;
    dock = m;
    m.add(bars.dock.seen);
    if (carry && carry.what === 'dock') carry = null;
  }
  const dockSize = () => (dock === belt ? [BAR_WIDE, BAR_TALL / 2, BAR_TALL / 2 - BAR_TALL * (moving ? 2 : 1)] : [DOCK_W, DOCK_H / 2, -DOCK_H / 2]); // [width, its top, its foot]
  /** The button of the floating ones at a point of the room, or null. */
  function dockButton(x, y, z) {
    dock.worldToLocal(tv.set(x, y, z));
    if (dock !== belt) return dockAt(tv.x / DOCK_W + 0.5);
    const b = barButton(beltButtons, tv.x, tv.y);
    return b && b.id;
  }
  const pressFloat = (id) => (dock === belt ? pressBelt(id) : pressDock(id));
  // a button lights up while you're at it, flashes when it's pressed, clicks, and knocks in the hand that did it
  const buttonLight = createButtonLight(21);
  const spotAt = { x: 0, y: 0, w: 0, h: 0, r: 0 };
  /** Where a button is on its panel (metres, from the panel's middle), or null. */
  function buttonAt(id) {
    if (!id || id.startsWith('#move:')) return null;
    let b;
    let k;
    if (id[0] !== '#') {
      b = menuMesh.visible && buttons.find((x) => x.id === id);
      if (!b) return null;
      k = MENU_W / MW;
      (spotAt.x = (b.x + b.w / 2 - MW / 2) * k), (spotAt.y = (MH / 2 - b.y - b.h / 2) * k);
    } else if (dock === belt) {
      b = beltButtons.find((x) => x.id === id);
      if (!b) return null;
      k = BAR_WIDE / BAR_W;
      (spotAt.x = (b.x + b.w / 2 - BAR_W / 2) * k), (spotAt.y = BAR_TALL / 2 - (b.y + b.h / 2) * k);
    } else {
      b = PILLS[id];
      if (!b) return null;
      k = DOCK_W / 512;
      (spotAt.x = (b.x + b.w / 2 - 256) * k), (spotAt.y = 0);
    }
    (spotAt.w = b.w * k), (spotAt.h = b.h * k), (spotAt.r = (b.r || 18) * k);
    return spotAt;
  }
  const PILLS = { '#go': { x: 4, w: 240, h: 88, r: 44 }, '#menu': { x: 260, w: 240, h: 88, r: 44 } };
  const panelOf = (id) => (id[0] === '#' ? dock : menuMesh);
  function buzz(p, v, ms) {
    const gp = p && !p.isHand && p.source && p.source.gamepad;
    const a = gp && gp.hapticActuators && gp.hapticActuators[0];
    try {
      const r = a && a.pulse && a.pulse(v, ms);
      if (r && r.catch) r.catch(() => {});
    } catch (_) {}
  }
  // a stick on a rim, very short: made once, in the headset's own speakers
  let click = null;
  function tick(rate = 1, loud = 0.16) {
    try {
      const out = speakers();
      if (!out) return;
      const { ctx, node } = out;
      if (!click || click.sampleRate !== ctx.sampleRate) {
        const n = Math.round(ctx.sampleRate * 0.04);
        click = ctx.createBuffer(1, n, ctx.sampleRate);
        const d = click.getChannelData(0);
        for (let i = 0; i < n; i++) {
          const t = i / ctx.sampleRate;
          d[i] = 0.6 * Math.sin(2 * Math.PI * 1720 * t) * Math.exp(-t / 0.005) + 0.3 * Math.sin(2 * Math.PI * 2950 * t) * Math.exp(-t / 0.0022) + 0.25 * (Math.random() * 2 - 1) * Math.exp(-t / 0.0009);
        }
      }
      const s = ctx.createBufferSource();
      const g = ctx.createGain();
      s.buffer = click;
      s.playbackRate.value = rate;
      g.gain.value = loud;
      s.connect(g);
      g.connect(node);
      s.start();
    } catch (_) {}
  }
  /** A button is pressed by pointer p: said before it's done, while the button is still there. */
  function felt(id, p) {
    const b = buttonAt(id);
    if (b) buttonLight.hit(panelOf(id), b);
    buzz(p, 0.45, 14);
    tick();
  }
  // the same, small, over your wrist when you turn your palm to look at it
  const wristBtn = new THREE.Mesh(new THREE.CircleGeometry(0.024, 32), new THREE.MeshBasicMaterial({ map: (() => {
    const { g, t } = textCanvas(128, 128);
    g.fillStyle = 'rgba(19,21,23,.95)';
    g.beginPath();
    g.arc(64, 64, 60, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#ffb547';
    g.lineWidth = 7;
    g.stroke();
    g.fillStyle = '#ffb547';
    for (let i = 0; i < 3; i++) g.fillRect(36, 40 + i * 20, 56, 9);
    t.needsUpdate = true;
    return t;
  })(), transparent: true, depthTest: false, depthWrite: false }));
  wristBtn.renderOrder = 21;
  wristBtn.visible = false;
  scene.add(wristBtn);

  let matchUntil = 0; // "line it up with my hand": when the hand is read
  const isPlaying = () => {
    const st = getState();
    return !!(st && st.playing);
  };
  /** The song waits for you to play a note (Wait for me): not stopped, so nothing has to start it again. */
  const isWaiting = () => {
    const st = getState();
    return !!(st && st.pscore && st.pscore.waiting);
  };
  const pianoOn = () => {
    const ch = getChart();
    const st = getState();
    return !!(ch && ch.piano && st && st.song && st.song.id === ch.song);
  };
  /** auto: the headset's own doing (off your head, its menu up, the room lost), not something you pressed. */
  const stopSong = (auto = false) => {
    goAt = 0;
    if (isPlaying()) send(auto ? { type: 'pause', auto } : { type: 'pause' });
  };
  /** The one way back into the song, from wherever you are: the panel goes, a count of three, the same place. */
  function resume() {
    const held = heldSong();
    if (held) return quickPlay(held.id, held.pos), openPanel();
    closeMenu();
    const st = getState();
    if (waits || !st || !st.song || isPlaying() || isWaiting()) return;
    goAt = performance.now() + COUNT;
  }
  function menuCtx() {
    const st = getState();
    const ch = getChart();
    const coming = quick && !(st && st.song && st.song.id === quick.id) ? quick.song : null; // (▶ pressed: that one, though the PC still has the last)
    if (coming) return { ...ctxOf({ ...st, song: { ...coming, length: coming.length || 0 }, pos: 0, playing: false, partId: null }, null, null), pos: 0 };
    return ctxOf(st, ch, getParts());
  }
  function ctxOf(st, ch, parts) {
    const songId = st && st.song ? st.song.id : null;
    return {
      list: songList(),
      found: finder.list,
      finding: finder.busy,
      quick: !!quick,
      held: heldSong(),
      sheets: getSheets().length > 0,
      songId,
      title: st && st.song ? st.song.title : '',
      artist: st && st.song ? st.song.artist : '',
      playing: !!(st && st.playing),
      pos: rawNow(),
      len: st && st.song ? st.song.length : 0,
      parts: parts && parts.song === songId ? parts.list : [],
      partId: st && st.partId,
      speed: st && st.speed,
      venue: venueNow(),
      phase: st && st.phase,
      aside: !!(ch && ch.aside),
      sing: ch && ch.canSing && ch.song === songId ? { on: !!ch.singOn, level: ch.sing && ch.sing.level, levels: ch.sing && ch.sing.levels, karaoke: !!(ch.sing && ch.sing.karaoke) } : null,
      piano: !!(ch && ch.piano),
      drums: ch && ch.drums ? { ...drums.info(), kit: !!(st && st.kit), opts: ch.drums.opts || {} } : null,
      opts: ch && ch.piano ? ch.piano.opts : null,
      room: ch && ch.piano ? pianoIs() : null,
      trim: pianoRoom.moved,
      locked: !!(ch && ch.piano) && pianoRoom.locked,
      report: pianoRoom.report(),
      delay: delay.now,
      missed: checkMiss,
      waiting: isWaiting(),
      linkLost: linkWas,
      pc: waits,
      app,
      counting: bothAt ? Math.max(1, Math.ceil((bothAt - performance.now()) / 1000)) : 0,
      sound: st && st.sound,
      prefs,
      canPassthrough: canPass(),
      leaving: performance.now() < leaveUntil,
      passthrough,
      handsSeen: handsSeen(),
    };
  }
  function drawMenu(now = true) {
    // (whether anything on it has changed is asked 25 times a second; a press asks at once)
    if (menuSig && !now && performance.now() - menuDrawn < 40) return;
    menuDrawn = performance.now();
    const c = menuCtx();
    const left = matchUntil ? Math.ceil((matchUntil - performance.now()) / 1000) : 0;
    const step = waits && waits.kind !== 'code' ? Math.floor(performance.now() / 220) : 0; // (the light on its way to the computer)
    const sig = `${step}|${waits ? JSON.stringify(waits) : ''}|${mm.search}|${mm.q}|${mm.ftop}|${mm.digits}|${finder.version}|${finder.busy}|${!!quick}|${c.held && c.held.id}|${mm.tab}|${mm.sort}|${mm.top}|${mm.letters}|${mm.sheets}|${c.sheets}|${mm.placeWhat}|${c.songId}|${c.title}|${c.playing}|${Math.floor(c.pos)}|${c.len}|${c.partId}|${c.parts.map((p) => p.id).join(',')}|${c.speed}|${c.venue}|${c.phase}|${c.aside}|${JSON.stringify([c.drums, c.sing])}|${JSON.stringify(prefs)}|${c.canPassthrough}|${passthrough}|${c.handsSeen}|${c.list.length}|${left}|${c.piano}|${c.leaving}|${c.sound}|${mm.card}|${mm.after}|${mm.been.length}|${JSON.stringify([c.opts, c.trim, c.room && { ...c.room, share: 0 }, c.locked, c.counting, c.missed, c.waiting, c.linkLost, mm.tab === 'place' && c.locked ? [Math.round(c.report.drift ?? -1), Math.round(c.report.fixed), c.delay && Math.round(c.delay.all)] : 0])}`;
    if (sig === menuSig) return;
    menuSig = sig;
    buttons = menuLayout(mm, c);
    if (left > 0) {
      const b = buttons.find((x) => x.id === 'match');
      if (b) Object.assign(b, { label: `Hold still… ${left}`, sub: 'fretting hand on the 5th fret', off: false });
    }
    if (mm.tab === 'scene') loadThumbs();
    paintMenu(menuTex, buttons, null, panelHeight(mm), step, thumbs);
  }
  function openMenu(tab) {
    mm.card = null;
    if (tab) mm.tab = tab;
    if (mm.tab === 'piano' && !pianoOn()) mm.tab = 'play';
    if (mm.tab === 'drums' && !drumPart()) mm.tab = 'play';
    openPanel();
  }
  /** One thing over everything else: 'mark' and 'fit' (setting the piano up), 'back' and 'check' (coming back to the song). */
  function showCard(kind, after = null) {
    mm.card = kind;
    mm.after = after;
    mm.letters = false;
    openPanel();
  }
  // 4.62.1: the panel stands on its foot (the middle of its lower edge), where the bar is that you move it by. Where you
  // let it go is where it opens from then on: from your piano when you're at it, else from the middle of your view
  const menuFoot = new THREE.Vector3();
  const up = new THREE.Vector3();
  let moved = false; // you've moved it since it opened
  const barOf = (parent, wide) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0xc9ced8, transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, fog: false });
    const seen = new THREE.Mesh(new THREE.CapsuleGeometry(0.0045, wide, 6, 14).rotateZ(Math.PI / 2), mat);
    seen.renderOrder = 21;
    // (what a ray has to be on is bigger than what you see)
    const hit = new THREE.Mesh(new THREE.PlaneGeometry(wide + 0.1, 0.05), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    hit.position.z = 0.002;
    seen.add(hit);
    parent.add(seen);
    return { seen, hit, wide };
  };
  const bars = { menu: barOf(menuMesh, 0.13), dock: barOf(pill, 0.08) };
  const usedH = () => (panelHeight(mm) / MH) * MENU_H;
  /** Stands it on its foot, turned to your eyes. */
  function stand() {
    const half = usedH() / 2;
    menuMesh.position.copy(menuFoot);
    menuMesh.position.y += half;
    menuMesh.lookAt(headP);
    up.set(0, 1, 0).applyQuaternion(menuMesh.quaternion);
    menuMesh.position.copy(menuFoot).addScaledVector(up, half - (MENU_H / 2 - half)); // (a card is only the top of the panel)
    bars.menu.seen.position.y = MENU_H / 2 - usedH() - 0.032;
  }
  /** What a place of yours is kept from: [its name, where that is]. */
  const placeFrom = () =>
    pianoOn() && pianoRoom.pose ? ['piano', { ...pianoRoom.pose, scale: 1 }] : ['room', { ...baseAt(), scale: 1 }];

  function openPanel() {
    const stay = menuOpen && moved;
    goAt = 0;
    if (!menuOpen) menuIn = 0;
    menuOpen = true;
    if (glide) glide.foot = null; // (it opens where it's all going, not where it was)
    if (!stay) for (const p of pointers) p.touch.spent();
    // in front of you, where you look (but never above your eyes, nor down in your lap), turned to face you
    headNow();
    const down = mm.card ? (/^kit/.test(mm.card) ? 2 : 14) * DEG : // (the kit's cards sit up out of the way of the drums)
      Math.min(pianoOn() || drumPart() ? 18 : 32, Math.max(10, (-Math.asin(Math.max(-1, Math.min(1, fwd.y))) * 180) / Math.PI)) * DEG;
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
    fwd.normalize();
    const far = renderer.xr.isPresenting ? REACH + 0.02 : 0.62;
    menuMesh.visible = true;
    menuSig = '';
    if (stay) return stand(); // (another page or card, right where you hold it)
    moved = false;
    const [from, there] = placeFrom();
    const put = prefs.put.menu[from] && compose(there, { ...prefs.put.menu[from], yaw: 0 });
    if (put && inSight(put, headP.toArray(), fwd.toArray())) return menuFoot.set(put.x, put.y, put.z), stand();
    menuMesh.position.copy(headP).addScaledVector(fwd, far * Math.cos(down));
    menuMesh.position.y -= far * Math.sin(down);
    // at your piano: right in front of you, over the front of the keys, never behind them (panelAt)
    const own = pianoOn() && pianoRoom.pose;
    if (own) {
      const me = relative(own, { x: headP.x, y: headP.y, z: headP.z, yaw: 0 });
      if (Math.abs(me.x) < 0.9 && me.z > 0.25 && me.z < 0.75) { // (sitting at it; else in front of you, as anywhere)
        const to = compose({ ...own, scale: 1 }, { ...panelAt(me, panelHeight(mm)), yaw: 0 });
        menuMesh.position.set(to.x, to.y, to.z);
      }
    }
    menuMesh.lookAt(headP);
    menuFoot.copy(menuMesh.position).addScaledVector(up.set(0, 1, 0).applyQuaternion(menuMesh.quaternion), -usedH() / 2);
    stand();
  }
  function closeMenu() {
    menuOpen = false;
    menuMesh.visible = false;
    mm.letters = false;
    mm.card = null;
    bothAt = 0;
    linkWas = false;
    hoverId = null;
  }
  // 4.64, the Quest app: Stagehand isn't open on the computer (or wants its code first). One card says so, over your own
  // room, and nothing else shows; the moment it answers you're in your songs, or back where you were in one
  let waits = null;
  let faceAt = 0;
  function waitNow(wall) {
    const is = waiting();
    if (is && !waits) {
      linkWas = linkWas || isPlaying();
      quick = null;
      goAt = 0;
      if (mm.card === 'mark' || lining()) pianoRoom.cancel();
    } else if (!is && waits) {
      const mid = linkWas;
      closeMenu();
      linkWas = mid;
      passthrough = !!prefs.passthrough && sessionMode === 'immersive-ar';
      look();
      openSoon = { tab: 'songs', frames: 40, late: true }; // (a moment for the computer to say what it has open)
    }
    waits = is;
    if (!is) return;
    if (sessionMode === 'immersive-ar' && !passthrough) (passthrough = true), look();
    const card = is.kind === 'code' ? 'code' : 'pc';
    if (openSoon && !openSoon.late) {
      if (!renderer.xr.isPresenting || --openSoon.frames > 0) return;
      moved = false;
      showCard(card);
    } else if (mm.card !== card || !menuOpen) showCard(card);
    openSoon = null;
    // (you turned right round while it waited, or the headset was still finding its feet: the card comes along)
    headNow();
    if (renderer.xr.isPresenting && up.copy(menuFoot).sub(headP).normalize().dot(fwd) < 0.35) {
      faceAt = faceAt || wall;
      if (wall - faceAt > 1200) (moved = false), openPanel(), (faceAt = 0);
    } else faceAt = 0;
  }
  let toggledAt = 0;
  function toggleMenu() {
    const t = performance.now();
    if (t - toggledAt < 400 || back.quiet) return; // one gesture, one toggle
    toggledAt = t;
    if (waits) return void ((moved = false), openPanel()); // (the card comes to you, but there's nothing else to open)
    if (mm.card === 'mark' || mm.card === 'kit' || lining()) return; // (setting the piano or the kit up ends with its own buttons)
    if (menuOpen && !mm.card) closeMenu();
    else openMenu();
  }

  // ------------------------------------------------ setting the piano up --
  /** It's being put right by hand: the handles show. */
  const lining = () => mm.card === 'fit' || mm.card === 'steps';
  /** Line it up by hand, from where it's drawn now. */
  function byHand() {
    const after = mm.after;
    stopSong();
    pianoRoom.guess(pianoAt);
    showCard('fit', after);
  }
  let asked = false; // set-up came up by itself, this time in the headset
  function setUp() {
    asked = true;
    stopSong();
    const ch = getChart();
    const p = ch && ch.piano;
    const size = (pianoRoom.keys && sizeOf(...pianoRoom.keys)) || Number(p && p.opts && p.opts.size) || 88;
    pianoRoom.mark(size);
    showCard('mark');
  }
  /** Locked: the PC shows the keys your piano has, too. */
  function lockPiano() {
    pianoRoom.lock();
    const size = pianoRoom.keys && sizeOf(...pianoRoom.keys);
    const o = getChart()?.piano?.opts;
    if (size && o && String(o.size) !== String(size)) send({ type: 'piano-set', k: 'size', v: String(size) });
    const go = mm.after === 'resume';
    if (go) resume();
    else closeMenu();
  }

  /** Does what a menu button says. fx: where along the button it was pressed (0–1, for the song bar). */
  function act(id, fx = 0.5) {
    const st = getState();
    const i = id.indexOf(':');
    const k = i < 0 ? id : id.slice(0, i);
    const v = i < 0 ? '' : id.slice(i + 1);
    const pos = st ? rawNow() : 0;
    const len = st && st.song ? st.song.length : 0;
    // (anything but looking round or setting it up means: not that song after all)
    if (quick && (k === 'play' || id === 'nav:resume')) return; // (it starts by itself, once it's open)
    if (quick && !/^(venue|part|speed.?|dlv|dlm|drd|air|padsHome|kit\w+|ksize.|sooner|later|bar|back10|fwd10|up|down|scroll|key|lvl|hnd|arr|wait|names|dial|board|fall|sound)$/.test(k)) quick = null;
    const speedTo = (s) => send({ type: 'speed', to: Math.round(Math.max(0.25, Math.min(1.5, s)) * 100) / 100 });
    if (k === 'pc') onWaiting(v);
    else if (k === 'tab') goTo(mm, { tab: v, letters: false, search: false, ...(v === 'place' && pianoOn() ? { placeWhat: 'piano' } : {}) });
    else if (k === 'close') closeMenu();
    else if (id === 'nav:back') goBack(mm) || closeMenu();
    else if (id === 'nav:home') goHome(mm);
    else if (id === 'nav:resume') resume();
    else if (id === 'nav:find' || id === 'find') mm.tab === 'songs' && mm.search ? typeKey(mm, 'clear') : goFind(mm);
    else if (id === 'find:off') goHome(mm);
    else if (k === 'key') typeKey(mm, v);
    else if (k === 'go') quickPlay(v);
    else if (k === 'lucky') {
      const from = songList().filter((s) => s.id !== (st && st.song && st.song.id));
      if (from.length) quickPlay(from[Math.floor(Math.random() * from.length)].id);
    } else if (k === 'here') recenter();
    else if (id === 'card:menu') openMenu('play');
    else if (id === 'card:back') pianoRoom.marker && pianoRoom.marker.low ? pianoRoom.marker.back() : ((pianoRoom.marker = null), pianoRoom.cancel(), closeMenu());
    else if (id === 'card:cancel') {
      // (Not now, after ▶: the song you picked still starts)
      const go = mm.after === 'resume';
      pianoRoom.cancel();
      go ? resume() : closeMenu();
    }
    else if (k === 'setupPiano') pianoRoom.state === 'settle' ? (pianoRoom.move(), showCard('fit')) : setUp();
    else if (k === 'movePiano') stopSong(), pianoRoom.move(), showCard('fit');
    else if (k === 'byHand') byHand();
    else if (k === 'steps') showCard(v === 'on' ? 'steps' : 'fit', mm.after);
    else if (k === 'markAgain') setUp2();
    else if (k === 'lockPiano') lockPiano();
    else if (k === 'markSize') pianoRoom.marker && pianoRoom.mark(Number(v));
    else if (k === 'markBoth') bothAt = performance.now() + 3000;
    else if (/^t:\w+[-+]$/.test(id)) {
      const key = id.slice(2, -1);
      const dir = id.endsWith('+') ? 1 : -1;
      pianoRoom.nudge(key, key === 'z' ? -dir : dir); // (nearer is towards you)
    } else if (k === 'checkYes') {
      const go = mm.after === 'resume';
      pianoRoom.fine();
      go ? resume() : closeMenu();
    } else if (k === 'checkFix') {
      const after = mm.card ? mm.after : null;
      if (pianoRoom.putBack()) return after === 'resume' ? resume() : closeMenu();
      checkMiss = !pianoRoom.refind();
      if (!checkMiss) showCard('fit', after);
      else if (mm.card !== 'check') (mm.after = null), byHand(); // (pressed on the Place page: its handles, then)
    }
    else if (k === 'sort') {
      mm.sort = v;
      mm.top = 0;
      mm.letters = false;
    } else if (k === 'up' || k === 'down' || k === 'scroll') {
      const by = k === 'scroll' ? Number(v) : k === 'up' ? -1 : 1;
      if (mm.search) mm.ftop = clampTop(mm.ftop + by * (k === 'scroll' ? 1 : FOUND), finder.list.length, FOUND);
      else mm.top = clampTop(mm.top + by * (k === 'scroll' ? 1 : ROWS), songList().length);
    }
    else if (k === 'sheets') goTo(mm, { sheets: v === 'on', sort: v === 'on' ? 'recent' : 'artist', top: 0, letters: false });
    else if (k === 'letters') mm.letters ? goBack(mm) : goTo(mm, { letters: true });
    else if (k === 'letter') {
      const at = jumpTo(songList(), mm.sort, v);
      goBack(mm);
      if (at >= 0) mm.top = clampTop(at, songList().length);
    } else if (k === 'song') {
      send({ type: 'pick', id: v });
      played(v);
      goTo(mm, { tab: 'play' }); // next: the part, then Play (Back is the list, just as it was)
    } else if (k === 'play') {
      const was = !!(st && st.playing);
      send({ type: 'toggle' });
      if (!was) closeMenu(); // the song starts: the menu steps out of the way
    } else if (k === 'restart') send({ type: 'restart' });
    else if (k === 'back10') send({ type: 'seek', t: Math.max(0, pos - 10) });
    else if (k === 'fwd10') send({ type: 'seek', t: pos + 10 });
    else if (k === 'bar') len && send({ type: 'seek', t: Math.max(0, Math.min(1, fx)) * len });
    else if (k === 'part') send({ type: 'part', id: v });
    else if (k === 'piano' && st && st.song && st.song.id) send({ type: 'mode', mode: 'piano', id: st.song.id });
    else if (k === 'drums' && st && st.song && st.song.id) send({ type: 'mode', mode: 'drums', id: st.song.id });
    else if (k === 'dlv' || k === 'dlm' || k === 'drd') {
      // how much to play, hands or kick only, easy reading: the PC answers with the new part
      const opts = getChart()?.drums?.opts;
      const key = k === 'dlv' ? 'level' : k === 'dlm' ? 'limbs' : 'read';
      const val = k === 'drd' ? v === 'on' : v;
      if (opts) opts[key] = val;
      send({ type: 'drum-set', k: key, v: val });
    } else if (k === 'sing' || k === 'slv') {
      // sing along, and how forgiving it is: the PC does it and sends the part again
      const ch = getChart();
      if (k === 'sing' && ch) ch.singOn = v === 'on'; // (lit straight away)
      else if (ch && ch.sing) ch.sing.level = v;
      send({ type: 'sing-set', k: k === 'sing' ? 'on' : 'level', v: k === 'sing' ? v === 'on' : v });
    } else if (k === 'air') st && st.kit ? drums.choose(v === 'on' ? 'air' : 'off') : drums.setAir(v === 'on', false);
    else if (k === 'kitMine') drums.choose('mine');
    else if (k === 'kitFind') {
      stopSong();
      drums.find();
      if (canPass()) (passthrough = true), look(); // (your own kit is to be seen)
      showCard('kit');
    } else if (k === 'kitRestart') drums.findAgain();
    else if (k === 'kitDone') drums.finishFind(), closeMenu();
    else if (k === 'kitNo') drums.cancelFind(), closeMenu();
    else if (k === 'ksize-' || k === 'ksize+') drums.size(k === 'ksize+' ? 1 : -1);
    else if (k === 'padsHome') drums.padsHome();
    else if (k === 'speed-') speedTo(((st && st.speed) || 1) - 0.05);
    else if (k === 'speed+') speedTo(((st && st.speed) || 1) + 0.05);
    else if (k === 'speed1') speedTo(1);
    else if (k === 'sooner') nudge(prefs, 'offset', -1);
    else if (k === 'later') nudge(prefs, 'offset', 1);
    else if (k === 'what') goTo(mm, { placeWhat: v });
    else if (/^h:\w+[-+]$/.test(id)) nudge(prefs, id.slice(2, -1), id.endsWith('+') ? 1 : -1);
    else if (/^g:\w+[-+]$/.test(id)) {
      const key = id.slice(2, -1);
      let dir = id.endsWith('+') ? 1 : -1;
      if (key === 'z' || key === 'angle') dir = -dir; // Nearer is towards you; Flatter lays it down
      nudgeGuitar(prefs, key, dir);
    } else if (k === 'front') recenter();
    else if (k === 'resetHighway') {
      resetHighway(prefs);
      standAt(MIDDLE);
    } else if (/^p:\w+[-+]$/.test(id)) {
      const key = id.slice(2, -1);
      const dir = id.endsWith('+') ? 1 : -1;
      nudgePiano(prefs, key, key === 'z' ? -dir : dir); // (where it floats until it's on your own piano; nearer is towards you)
    } else if (k === 'dial') {
      // 4.61: the piano's dials: how loud, its lows, its highs
      const d = v.slice(0, -1);
      const o = getChart()?.piano?.opts;
      if (!o) return;
      const was = Number(o[d]) || 0;
      const to = Math.round(Math.max(d === 'volume' ? 0 : -1, Math.min(1, was + (v.endsWith('+') ? 0.1 : -0.1))) * 100) / 100;
      o[d] = to;
      send({ type: 'piano-set', k: d, v: to });
    } else if (k === 'resetGuitar') resetGuitar(prefs);
    else if (k === 'resetPiano') resetPiano(prefs), pianoRoom.forget();
    else if (k === 'board') prefs.board = v;
    else if (k === 'fall') prefs.fall = v;
    else if (k === 'sound') setSound(v);
    else if (PIANO_SET[k]) {
      const ch = getChart();
      const o = ch && ch.piano && ch.piano.opts;
      const val = v === 'on' ? true : v === 'off' ? false : v;
      if (o) o[PIANO_SET[k]] = val; // (lit straight away; the PC answers with the new part)
      send({ type: 'piano-set', k: PIANO_SET[k], v: val });
    }
    else if (k === 'match') matchUntil = performance.now() + 3000;
    else if (k === 'pass') setPassthrough(v === 'on');
    else if (k === 'venue') {
      // a background: here at once, and the computer picks it too, just as if it was picked there
      setPassthrough(v === 'room');
      if (v === 'room') return;
      chosen = { id: v, at: performance.now() };
      send({ type: 'venue', id: v });
    }
    else if (k === 'guitar') prefs.guitar.on = v === 'on';
    else if (k === 'hands') prefs.hands = v;
    else if (k === 'exit') {
      // a second press within 4 s leaves, so a stray poke doesn't take the headset out of the song
      if (performance.now() < leaveUntil || fx === 'now') return api.exit();
      leaveUntil = performance.now() + 4000;
    }
    savePrefs();
    place();
    menuSig = '';
  }

  // the old menu's names (4.16), kept so nothing that pressed them breaks
  const PIANO_SET = { lvl: 'level', hnd: 'hands', wait: 'wait', names: 'names' };
  const OLD_IDS = { near: 'h:dist-', far: 'h:dist+', up: 'h:height+', down: 'h:height-', back: 'back10', fwd: 'fwd10' };

  /** Marks the two ends again, from the fit or the check: the song goes on after it if it was to. */
  function setUp2() {
    const after = mm.after;
    setUp();
    mm.after = after;
  }
  // where the highway, the panels and the scenery stand: your eyes when VR started, or where you last had it all come round
  const MIDDLE = Object.freeze({ x: 0, y: 0, z: 0, yaw: 0 });
  const GLIDE = 0.32; // seconds it takes to come round
  let glide = null; // it's on its way: { k, from, to, foot: [the panel's, from and to] or null }
  /** Where it all stands, or is going. */
  const baseAt = () => (glide ? glide.to : { x: base.position.x, y: base.position.y, z: base.position.z, yaw: base.rotation.y });
  const venueAt = (p) => (venue.position.set(p.x, p.y, p.z), venue.rotation.set(0, p.yaw, 0));
  function baseTo(p) {
    base.position.set(p.x, p.y, p.z);
    base.rotation.set(0, p.yaw, 0);
  }
  /** At once: the headset has moved its own middle, and all you see has jumped anyway. */
  function standAt(p) {
    glide = null;
    baseTo(p);
    venueAt(p);
  }
  /** The headset recentred: the highway and the panel are where you are now. Your piano isn't touched by this. */
  function viewHome() {
    standAt(MIDDLE);
    hold.stop();
    moved = false;
    reopen = menuOpen;
  }
  let reopen = false;
  /**
   * The highway, the panels and the scenery come round to where you're looking, level with the floor. What's near you
   * glides there; the scenery turns while its lights are down, so the world never swings round your head. A piano or a kit
   * that's lined up in your room stays on the real one.
   */
  function comeRound() {
    headNow();
    const from = baseAt();
    if (glide) Object.assign(from, { x: base.position.x, y: base.position.y, z: base.position.z, yaw: base.rotation.y });
    const to = { x: headP.x, y: headP.y, z: headP.z, yaw: from.yaw + Math.atan2(Math.sin(headYaw - from.yaw), Math.cos(headYaw - from.yaw)) };
    glide = { k: 0, from, to, foot: null };
    dockSpot = null;
    if (menuOpen) {
      const was = menuFoot.clone();
      moved = false;
      openPanel();
      glide.foot = [was, menuFoot.clone()];
      menuFoot.copy(was);
      stand();
    }
    sceneChange(() => venueAt(to));
  }
  function gliding(dt) {
    if (!glide) return;
    const g = glide;
    g.k = Math.min(1, g.k + dt / GLIDE);
    const k = 1 - (1 - g.k) ** 3;
    for (const a of ['x', 'y', 'z']) base.position[a] = g.from[a] + (g.to[a] - g.from[a]) * k;
    base.rotation.set(0, g.from.yaw + (g.to.yaw - g.from.yaw) * k, 0);
    if (g.foot && menuOpen) menuFoot.lerpVectors(g.foot[0], g.foot[1], k), stand();
    if (g.k === 1) glide = null;
  }
  /** Recenter view, pressed: the menus you've put somewhere come back too (the way to find one again). */
  function recenter() {
    prefs.put = { menu: {}, dock: {} };
    comeRound();
  }

  function place() {
    hw.position.set(0, prefs.height, -prefs.dist);
    hw.rotation.x = -prefs.tilt * DEG; // the far end down: the whole highway faces your eyes
    hw.scale.setScalar(prefs.size);
    // the score: above the highway's far part, a little below straight ahead
    const far = highwayPoint(prefs, 3.6);
    // (singing: the lane over the words, and the score over that; only singing: all of it straight ahead)
    const low = hasWords ? 0.9 + wordsUp : 0.34; // the lane's foot, over the far end
    const up = laneUp ? low + 0.84 : hasWords ? 1.16 + wordsUp : 0.6;
    const stand = (mesh, y, z) => {
      mesh.position.set(0, y, z);
      mesh.rotation.set(-Math.atan2(-y, -z), 0, 0);
    };
    stand(hudMesh, karaoke ? 0.56 : far.y + up, karaoke ? -2.2 : far.z);
    stand(lyricMesh, karaoke ? -0.5 - wordsUp : far.y + 0.66, karaoke ? -2.2 : far.z);
    hudMesh.scale.setScalar(karaoke ? 1.3 : 1.6);
    if (singLane.root.parent === base) {
      stand(singLane.root, karaoke ? 0.02 : far.y + low + 0.31, karaoke ? -2.2 : far.z);
      singLane.root.scale.setScalar(karaoke ? 2.3 : 2.1);
    }
    pill.position.set(-0.36 * prefs.size - 0.16, prefs.height + 0.16, -prefs.dist + 0.05);
    // 4.62.1: looks just the same, but within reach of a bent arm: nearer and smaller by as much
    const near = Math.min(1, 0.5 / pill.position.length());
    pill.position.multiplyScalar(near);
    pill.scale.setScalar(near);
    if (prefs.put.dock.room) pill.position.copy(prefs.put.dock.room);
    pill.lookAt(base.localToWorld(tv2.set(0, 0, 0)));
    guitar.place(prefs.guitar);
    placeRealGuitar();
  }

  // -------------------------------------------------- pointing and pressing --
  // Controllers or hands: a ray from each (pinch or trigger presses), and with hands a fingertip
  // that touches the panel presses too. While a song plays and the menu is closed, pinches do
  // nothing (holding a pick is a pinch).
  const ray = new THREE.Raycaster();
  const headP = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const headAt = new THREE.Vector3();
  const headQ = new THREE.Quaternion();
  let headKnown = false;
  let headYaw = 0; // which way you face, whether you look up, down or straight
  /** Your head now: headP, where it looks (fwd) and headYaw. Between your eyes, and this very picture's. */
  function headNow() {
    if (!headKnown || !renderer.xr.isPresenting) {
      const cam = viewCam();
      cam.updateWorldMatrix(true, false);
      cam.matrixWorld.decompose(headAt, headQ, tv);
    }
    headP.copy(headAt);
    fwd.set(0, 0, -1).applyQuaternion(headQ);
    tv.set(1, 0, 0).applyQuaternion(headQ);
    headYaw = Math.atan2(-tv.z, tv.x);
  }
  const tmpM = new THREE.Matrix4();
  const tv = new THREE.Vector3();
  const tv2 = new THREE.Vector3();
  const targets = [];
  const handsView = createHandsView(scene);
  const handData = [0, 1].map(() => ({ pts: new Float32Array(75), radii: new Float32Array(25), on: false, side: 'left' }));
  let fake = null; // pretend hands (tests): [left points or null, right points or null]
  const pointers = [0, 1].map((i) => {
    const ctrl = renderer.xr.getController(i);
    const grip = renderer.xr.getControllerGrip(i);
    const hand = renderer.xr.getHand(i);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xffb547, transparent: true, opacity: 0.75 }));
    line.visible = false;
    ctrl.add(line);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd28a, depthTest: false }));
    dot.renderOrder = 22;
    dot.visible = false;
    scene.add(dot);
    const shape = controllerShape();
    grip.add(shape);
    // the blade in your hand, while there's something to touch or to hit with it
    const saber = createSaber();
    ctrl.add(saber.root);
    // the small ball that goes on your end keys (setting the piano up with a controller)
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.004, 16, 12), new THREE.MeshBasicMaterial({ color: 0x5fe3ff, depthTest: false, transparent: true }));
    ball.renderOrder = 22;
    ball.position.set(0, 0, -0.03);
    ball.visible = false;
    ctrl.add(ball);
    const p = { i, ctrl, grip, hand, line, dot, ball, shape, source: null, isHand: false, side: 'none', aim: null, buttons: [false, false], stickAt: 0, touch: new Touch(), saber, reach: 1, cutAt: 0, atPanel: false, pin: false, pinOn: false, palm: false, pinch: false, pinchAt: 0, closed: false, gap: 1, opening: false, held: null, rest: 0, rested: false, tap: new Tap() };
    ctrl.addEventListener('connected', (e) => {
      p.source = e.data;
      p.isHand = !!(e.data && e.data.hand);
      p.side = (e.data && e.data.handedness) || 'none';
      saber.side(p.side === 'left' ? 0 : 1);
      p.touch.spent();
    });
    ctrl.addEventListener('disconnected', () => {
      p.source = null;
      p.isHand = false;
      if (carry && carry.p === p) putDown();
      drums.release(i);
    });
    ctrl.addEventListener('selectstart', () => {
      if (back.quiet || stickHand(p.i)) return;
      if (p.held || handleBy(p)) return void (p.isHand || take(p)); // (taking hold of a handle; a hand's own pinch is read in pointing())
      if ((carry && carry.p === p) || (p.isHand && nearPanel(p))) return; // (a pinch at a panel holds it: read in pulling())
      if (!p.isHand && performance.now() - p.cutAt < 300) return; // (the blade has just pressed something: that was it)
      const a = aim(p);
      if (a && !a.blank) return a.move ? lift(p, a) : (a.id && felt(a.id, p), a.press());
      if (!a && drums.trigger(p)) return; // (away from every button: the kick)
      if (mm.card === 'mark' && !p.isHand && pianoRoom.marker) pianoRoom.marker.point(ball.getWorldPosition(new THREE.Vector3()).toArray());
      else if (a) lift(p, a); // (no button there: the panel itself)
    });
    // a controller's grip button takes hold of a panel wherever it's pointed at
    ctrl.addEventListener('squeezestart', () => {
      if (back.quiet || p.isHand || p.held) return;
      if (nearPanel(p)) return lift(p);
      const a = aim(p);
      if (a && a.what) lift(p, a);
      else drums.squeeze(p, isPlaying());
    });
    const open = () => {
      if (carry && carry.p === p && (carry.far || !p.isHand)) putDown();
      if (!p.isHand) letGo(p);
    };
    ctrl.addEventListener('selectend', open);
    ctrl.addEventListener('squeezeend', open);
    ctrl.addEventListener('squeezeend', () => drums.release(i));
    scene.add(ctrl, grip, hand);
    return p;
  });
  // 4.62.1: the handles over the piano's two ends and its middle, while it's lined up by hand: pinched (or taken with the
  // trigger) and pulled
  const grips = ['low', 'all', 'high'].map((which) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.014, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffb547, depthTest: false, transparent: true, opacity: 0.85, fog: false }));
    m.renderOrder = 18;
    m.visible = false;
    m.userData.which = which;
    scene.add(m);
    return m;
  });
  /** Where a hand (between its thumb and index finger) or a controller takes hold: [x, y, z], or null. */
  function holdAt(p) {
    const d = handData[p.i];
    if (d.on) return [0, 1, 2].map((k) => (d.pts[THUMB_TIP * 3 + k] + d.pts[INDEX_TIP * 3 + k]) / 2);
    return p.source && !p.isHand ? p.ball.getWorldPosition(new THREE.Vector3()).toArray() : null;
  }
  /** The handle within its reach, or null. */
  function handleBy(p) {
    const at = grips[0].visible && holdAt(p);
    if (!at) return null;
    let best = null;
    let far = Math.min(GRIP, barFrom(at)); // (nearer the bar under the panel: that's what you mean)
    for (const m of grips) {
      const d = Math.hypot(m.position.x - at[0], m.position.y - at[1], m.position.z - at[2]);
      if (d < far) (far = d), (best = m.userData.which);
    }
    return best;
  }
  function take(p) {
    const which = handleBy(p);
    if (!which) return;
    p.held = which;
    pianoRoom.grab(p.i, which, holdAt(p));
  }
  function letGo(p) {
    if (!p.held) return;
    p.held = null;
    pianoRoom.drop(p.i);
  }
  // 4.62.1: the menu, the cards and the floating buttons go where you put them: pinch one (or the bar under it), move it,
  // let go. From afar: point at the bar, or at the panel beside its buttons, and pinch; or a controller's grip button
  let carry = null; // { p, what: 'menu' or 'dock', at: where it's held, far: null or { d, arm } (held along the ray) }
  /** How far a hand at `at` is from the bar under the panel, metres. */
  function barFrom(at) {
    if (!menuMesh.visible) return Infinity;
    tv.set(at[0], at[1], at[2]);
    menuMesh.worldToLocal(tv);
    return Math.hypot(Math.max(0, Math.abs(tv.x) - bars.menu.wide / 2), tv.y - bars.menu.seen.position.y, tv.z);
  }
  /** The panel a hand is at (on it, at its edges, or at its bar): 'menu', 'dock' or null. */
  function nearPanel(p) {
    const at = holdAt(p);
    if (!at) return null;
    const on = (mesh, w, top, foot) => {
      tv.set(at[0], at[1], at[2]);
      mesh.worldToLocal(tv);
      return Math.abs(tv.x) < w / 2 + 0.035 && tv.y < top + 0.035 && tv.y > foot - 0.06 && tv.z > -0.05 && tv.z < 0.06;
    };
    if (menuMesh.visible && on(menuMesh, MENU_W, MENU_H / 2, MENU_H / 2 - usedH())) return 'menu';
    if (dock.visible && on(dock, ...dockSize())) return 'dock';
    return null;
  }
  const armOf = (p) => tv2.setFromMatrixPosition(p.ctrl.matrixWorld).distanceTo(headP);
  /** Takes hold: with the hand itself, or (a: what its ray is on) from afar. */
  function lift(p, a = null) {
    const what = a ? a.what : nearPanel(p);
    if (!what) return;
    if (carry) putDown();
    const at = a ? a.point.toArray() : holdAt(p);
    // (a pinch on one of the bar's buttons that lets go again right there presses it: see putDown)
    carry = { p, what, at, far: a ? { d: a.dist, arm: armOf(p) } : null, tap: !a && what === 'dock' && dock === belt && !p.tap.done ? { id: dockButton(...at), from: [...at], t: performance.now() } : null };
  }
  /** Let go: it stays there, and opens there from now on. */
  function putDown() {
    const { p, what, tap, at } = carry;
    carry = null;
    // (the finger that let go is still at the panel: it presses nothing until it has been away)
    p.touch.spent();
    p.rested = true;
    p.rest = performance.now();
    p.tap.spent();
    if (tap && tap.id && p.rest - tap.t < 450 && Math.hypot(at[0] - tap.from[0], at[1] - tap.from[1], at[2] - tap.from[2]) < 0.025) return felt(tap.id, p), pressBelt(tap.id);
    if (what === 'menu') {
      const [from, there] = placeFrom();
      const { x, y, z } = relative(there, { x: menuFoot.x, y: menuFoot.y, z: menuFoot.z, yaw: 0 });
      prefs.put.menu[from] = { x, y, z };
    } else if (pianoOn()) {
      belt.getWorldPosition(tv);
      const { x, y, z } = relative({ ...pianoAt, scale: 1 }, { x: tv.x, y: tv.y, z: tv.z, yaw: 0 });
      prefs.put.dock.bar = dockSpot = { x, y, z };
    } else prefs.put.dock.room = { x: pill.position.x, y: pill.position.y, z: pill.position.z };
    savePrefs();
  }
  /** Once a frame: what's held goes with the hand, always turned to you. */
  function carrying(playing) {
    if (carry) {
      const { p, what, far } = carry;
      let to = null;
      if (!far) to = holdAt(p);
      else if (p.source) {
        tmpM.identity().extractRotation(p.ctrl.matrixWorld);
        tv.set(0, 0, -1).applyMatrix4(tmpM).multiplyScalar(reel(far.d, far.arm, armOf(p)));
        to = tv.add(tv2.setFromMatrixPosition(p.ctrl.matrixWorld)).toArray();
      }
      const there = what === 'menu' ? menuMesh.visible : dock.visible;
      if (!to || !there) putDown();
      else if (!far && p.opening) carry.at = to;
      else {
        const by = tv2.set(to[0] - carry.at[0], to[1] - carry.at[1], to[2] - carry.at[2]);
        carry.at = to;
        if (what === 'menu') {
          moved = true;
          if (tv.copy(menuFoot).add(by).distanceTo(headP) > 0.2) menuFoot.copy(tv); // (never into your face)
          stand();
        } else {
          dock.getWorldPosition(tv).add(by);
          if (tv.distanceTo(headP) > 0.2) dock.position.copy(base.worldToLocal(tv));
          dock.lookAt(headP);
        }
      }
    }
    // the bars: light up when you can take them, white while you hold them
    bars.dock.seen.visible = !playing;
    bars.dock.seen.position.y = dockSize()[2] - 0.02;
    for (const what of ['menu', 'dock']) {
      const held = !!carry && carry.what === what;
      const near = !held && (hoverId === `#move:${what}` || pointers.some((p) => handData[p.i].on && nearPanel(p) === what));
      bars[what].seen.material.color.set(held ? 0xffffff : near ? 0xffb547 : 0xc9ced8);
      bars[what].seen.scale.set(1, held ? 1.7 : near ? 1.4 : 1, 1);
    }
  }
  /** Once a frame: hands pinching at a handle or a panel take it, and whatever's held moves. */
  function pulling(dt, playing) {
    const at = pianoOn() && !back.quiet ? pianoRoom.handles() : null;
    grips.forEach((m) => (m.visible = !!at) && m.position.fromArray(at[m.userData.which]));
    for (const p of pointers) {
      const d = handData[p.i];
      if (d.on) {
        // (while a song plays with the menu away, a pinch is a pick being held)
        // (the piano's tool bar is out of the way of anything you play: a pinch there counts then, too)
        const pin = (!!at || menuOpen || !playing || (carry && carry.p === p) || (dock === belt && nearPanel(p) === 'dock')) && !back.quiet && !stickHand(p.i) && pinching(d.pts, p.closed);
        if (pin && !p.closed) take(p), p.held || (carry && carry.p === p) || lift(p);
        else if (!pin) letGo(p), carry && carry.p === p && !carry.far && putDown();
        p.closed = pin;
        // fingers coming apart to let go: what they held stands still, or it would jump at the last moment
        const gap = apart(d.pts, THUMB_TIP, INDEX_TIP);
        p.gap = pin ? Math.min(p.gap, gap) : 1;
        p.opening = pin && gap > 0.018 && gap > p.gap + 0.01;
      }
      const h = p.held && holdAt(p);
      if (!at || (p.held && !h)) letGo(p);
      else if (h) p.opening ? pianoRoom.grab(p.i, p.held, h) : pianoRoom.drag(p.i, h, dt);
    }
    if (at) {
      const near = pointers.map((p) => p.held || handleBy(p));
      for (const m of grips) {
        const which = m.userData.which;
        const held = pointers.some((p) => p.held === which);
        m.material.color.set(held ? 0xffffff : which === 'all' ? 0x5fe3ff : 0xffb547);
        m.scale.setScalar(held ? 0.7 : near.includes(which) ? 1.35 : 1);
      }
    }
    carrying(playing);
  }
  const hitRes = { press: null, point: new THREE.Vector3(), dist: 0, id: null, what: null, move: false, blank: false };
  /** What a pointer's ray is on: the menu's buttons, the Menu button, the wrist button (or null). */
  function aim(p) {
    tmpM.identity().extractRotation(p.ctrl.matrixWorld);
    ray.ray.origin.setFromMatrixPosition(p.ctrl.matrixWorld);
    ray.ray.direction.set(0, 0, -1).applyMatrix4(tmpM);
    return aimRay();
  }
  function aimRay() {
    targets.length = 0;
    if (menuMesh.visible) targets.push(menuMesh, bars.menu.hit);
    if (dock.visible) targets.push(dock);
    if (dock.visible && bars.dock.seen.visible) targets.push(bars.dock.hit);
    if (wristBtn.visible) targets.push(wristBtn);
    if (!targets.length) return null;
    // (under a card the rest of the panel is empty: it isn't there)
    const h = ray.intersectObjects(targets, false).find((x) => x.object !== menuMesh || (1 - x.uv.y) * MH <= panelHeight(mm));
    if (!h) return null;
    hitRes.point.copy(h.point);
    hitRes.dist = h.distance;
    hitRes.what = h.object === dock || h.object === bars.dock.hit ? 'dock' : h.object === wristBtn ? null : 'menu';
    hitRes.move = h.object === bars.menu.hit || h.object === bars.dock.hit;
    hitRes.blank = false;
    if (hitRes.move) {
      hitRes.id = `#move:${hitRes.what}`;
      hitRes.press = () => {};
    } else if (h.object === menuMesh) {
      const b = menuHit(buttons, h.uv.x * MW, (1 - h.uv.y) * MH);
      hitRes.id = b ? b.id : null;
      hitRes.blank = !b;
      const fx = b ? (h.uv.x * MW - b.x) / b.w : 0;
      hitRes.press = b ? () => act(b.id, fx) : () => {};
    } else if (h.object === dock) {
      const id = dockButton(h.point.x, h.point.y, h.point.z);
      hitRes.id = id;
      hitRes.press = id ? () => pressFloat(id) : () => {};
    } else {
      hitRes.id = '#menu';
      hitRes.press = toggleMenu;
    }
    return hitRes;
  }
  /** The menu button at a place on its panel (metres from its middle), or null. */
  const menuButton = (x, y) => (Math.abs(x) > MENU_W / 2 || Math.abs(y) > MENU_H / 2 ? null : menuHit(buttons, (x / MENU_W + 0.5) * MW, (0.5 - y / MENU_H) * MH));
  function pressMenu(b, x, p) {
    felt(b.id, p);
    act(b.id, ((x / MENU_W + 0.5) * MW - b.x) / b.w);
  }
  /** A fingertip going into the panel presses what's under it (touch.js). → the button it's at. */
  function poke(p, tip) {
    if (!menuMesh.visible) return p.touch.spent(), null;
    menuMesh.worldToLocal(tv.set(tip[0], tip[1], tip[2]));
    const { x, y, z } = tv;
    const b = menuButton(x, y);
    // (typing takes a smaller lift between presses)
    if (p.touch.step(!!b, z, undefined, mm.search && !mm.card && mm.tab === 'songs' ? 0.02 : undefined)) pressMenu(b, x, p);
    return z < 0.08 && z > -0.1 && b ? b.id : null;
  }
  /**
   * The blade in your hand, at the menu or the floating buttons: its tip going in presses. It ends where it goes in, so
   * you see it touch. → the button it's at.
   */
  const cutAt = [0, 0];
  function bladeTouch(p) {
    p.reach = 1;
    p.atPanel = false;
    const on = menuMesh.visible ? menuMesh : dock.visible ? dock : null;
    if (!on || p.held || (carry && carry.p === p)) return p.touch.spent(), null;
    on.worldToLocal(tv.setFromMatrixPosition(p.ctrl.matrixWorld));
    on.worldToLocal(tv2.set(0, 0, -SABER).applyMatrix4(p.ctrl.matrixWorld));
    const z = tv2.z;
    const k = piercing(tv.x, tv.y, tv.z, tv2.x, tv2.y, z, cutAt);
    const [x, y] = cutAt;
    const [w, top, foot] = on === menuMesh ? [MENU_W, MENU_H / 2, MENU_H / 2 - usedH()] : dockSize();
    const over = Math.abs(x) < w / 2 && y < top && y > foot;
    p.atPanel = over && z < 0.12;
    if (over && k < 1) p.reach = k;
    const b = !over ? null : on === menuMesh ? menuButton(x, y) : on === belt ? barButton(beltButtons, x, y) : dockAt(x / DOCK_W + 0.5);
    const id = b && (b.id || b);
    if (p.touch.step(!!b, z, 0, 0.02)) {
      p.cutAt = performance.now();
      p.saber.hit(1);
      if (on === menuMesh) pressMenu(b, x, p);
      else felt(id, p), pressFloat(id);
    }
    return id && z < 0.06 ? id : null;
  }
  /** A fingertip on the floating buttons: it has to rest there, longer while a song plays (a low note is close by). */
  function pokeDock(p, tip, wall, playing) {
    if (!dock.visible) return (p.rest = 0), p.tap.clear(), null;
    if (dock === belt) {
      // a tap is enough here: nothing you play comes near it
      belt.worldToLocal(tv.set(tip[0], tip[1], tip[2]));
      const b = barButton(beltButtons, tv.x, tv.y);
      if (p.tap.step(b, tv.x, tv.y, tv.z, wall)) felt(b.id, p), pressBelt(b.id);
      return b && tv.z < 0.07 && tv.z > -0.05 ? b.id : null;
    }
    tv.set(tip[0], tip[1], tip[2]);
    pill.worldToLocal(tv);
    const id = Math.abs(tv.x) < DOCK_W / 2 && Math.abs(tv.y) < DOCK_H / 2 && Math.abs(tv.z) < 0.025 ? dockAt(tv.x / DOCK_W + 0.5) : null;
    if (!id) return (p.rest = 0), (p.rested = false), null;
    if (!p.rest) p.rest = wall;
    if (!p.rested && wall - p.rest > (playing ? 350 : 120)) (p.rested = true), felt(id, p), pressDock(id);
    return id;
  }
  // the flat preview: the mouse presses the same buttons
  const mouse = new THREE.Vector2();
  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const a = aimRay();
    if (a) a.id && felt(a.id, null), a.press();
  });
  canvas.addEventListener('wheel', (e) => {
    if (menuOpen && !mm.card && mm.tab === 'songs' && !mm.letters) act(`scroll:${e.deltaY > 0 ? 1 : -1}`);
  }, { passive: true });

  const handsSeen = () => handData[0].on || handData[1].on;
  /** On your own kit, a hand closed round a stick: nothing it does presses anything. */
  const stickHand = (i) => drums.mine && handData[i].on && gripping(handData[i].pts);
  /** Reads the tracked hands (or the pretend ones) into handData. */
  function readHands() {
    for (let i = 0; i < 2; i++) {
      const d = handData[i];
      d.on = false;
      if (fake) {
        const pts = fake[i];
        if (pts) {
          d.pts.set(pts);
          d.radii.fill(0);
          d.on = true;
          d.side = i === 0 ? 'left' : 'right';
        }
        continue;
      }
      const p = pointers[i];
      if (!p.isHand || !p.hand.joints) continue;
      const w = p.hand.joints.wrist;
      if (!w || !w.visible) continue;
      let j = 0;
      let ok = true;
      for (const name of JOINT_NAMES) {
        const jt = p.hand.joints[name];
        if (!jt) {
          ok = false;
          break;
        }
        d.pts[j * 3] = jt.position.x;
        d.pts[j * 3 + 1] = jt.position.y;
        d.pts[j * 3 + 2] = jt.position.z;
        d.radii[j] = jt.jointRadius || 0;
        j++;
      }
      if (!ok) continue;
      d.on = true;
      d.side = p.side === 'right' ? 'right' : 'left';
    }
  }
  const tip = [0, 0, 0];
  const eye = [0, 0, 0];
  let wristTouch = false;
  let wristSince = 0; // (when the fingertip first touched the wrist button)
  /** Pointers, fingertips, the wrist button and controller buttons, once a frame. */
  function pointing(wall, playing, dt) {
    readHands();
    headNow();
    eye[0] = headP.x;
    eye[1] = headP.y;
    eye[2] = headP.z;
    // the wrist button: over a hand whose palm you turn to look at (raised, not down on the guitar)
    let wrist = -1;
    for (let i = 0; i < 2; i++) {
      const d = handData[i];
      // (while a song plays, your fretting hand faces you on the neck: then only a clearly raised, turned hand counts)
      const high = playing ? -0.25 : -0.42;
      const facing = playing ? 0.85 : 0.6;
      if (d.on && !stickHand(i) && d.pts[1] - headP.y > high && palmToward(d.pts, d.side, eye) > facing) wrist = i;
    }
    wristBtn.visible = wrist >= 0;
    pointers.forEach((p, i) => i !== wrist && (p.pinch = false));
    if (wrist >= 0) {
      const d = handData[wrist].pts;
      // just above the wrist, towards your eyes
      tv.set(d[0], d[1], d[2]);
      tv2.set(eye[0], eye[1], eye[2]).sub(tv).normalize();
      wristBtn.position.copy(tv).addScaledVector(tv2, 0.045);
      wristBtn.lookAt(headP);
      // the other hand's fingertip on it, or this hand pinching, opens or closes the menu
      const o = handData[1 - wrist];
      if (o.on && !stickHand(1 - wrist)) {
        const dx = o.pts[INDEX_TIP * 3] - wristBtn.position.x;
        const dy = o.pts[INDEX_TIP * 3 + 1] - wristBtn.position.y;
        const dz = o.pts[INDEX_TIP * 3 + 2] - wristBtn.position.z;
        const touch = Math.hypot(dx, dy, dz) < 0.028;
        // the user (2026-12-04): playing guitar kept opening the menu. While a song plays, the
        // fingertip has to rest on the wrist button for half a second, and pinches never count
        // (fretting a note is a pinch)
        if (!touch) wristSince = 0;
        else if (!wristSince) wristSince = wall;
        const held = touch && (!playing || wall - wristSince > 500);
        if (held && !wristTouch) toggleMenu();
        wristTouch = held;
      }
      const busy = carry || nearPanel(pointers[wrist]); // (that pinch holds a panel)
      const pin = !playing && !busy && !stickHand(wrist) && pinching(handData[wrist].pts, pointers[wrist].pinch);
      // (a short pinch; one held on brings everything round instead: see holding)
      const P = pointers[wrist];
      if (pin && !P.pinch) P.pinchAt = wall;
      else if (!pin && P.pinch && !busy && wall - P.pinchAt < 450) toggleMenu();
      P.pinch = pin;
    }
    // both index fingers on the two end keys, after the count
    if (bothAt && wall >= bothAt) {
      bothAt = 0;
      const at = (side) => {
        const d = handData.find((x) => x.on && x.side === side);
        return d ? [d.pts[INDEX_TIP * 3], d.pts[INDEX_TIP * 3 + 1], d.pts[INDEX_TIP * 3 + 2]] : null;
      };
      if (pianoRoom.marker) pianoRoom.marker.both(at('left'), at('right'));
      menuSig = '';
    }
    // "line it up with my hand": after the count, the fretting hand's fingertips are the 5th fret
    if (matchUntil && wall >= matchUntil) {
      matchUntil = 0;
      const d = handData[0].on && handData[0].side === 'left' ? handData[0] : handData[1].on && handData[1].side === 'left' ? handData[1] : handData[0].on ? handData[0] : handData[1];
      if (d.on) {
        tv.set((d.pts[INDEX_TIP * 3] + d.pts[MIDDLE_TIP * 3]) / 2, (d.pts[INDEX_TIP * 3 + 1] + d.pts[MIDDLE_TIP * 3 + 1]) / 2, (d.pts[INDEX_TIP * 3 + 2] + d.pts[MIDDLE_TIP * 3 + 2]) / 2);
        base.worldToLocal(tv);
        prefs.guitar.x = Math.round(tv.x * 1000) / 1000;
        prefs.guitar.y = Math.round(tv.y * 1000) / 1000;
        prefs.guitar.z = Math.round(tv.z * 1000) / 1000;
        savePrefs();
        place();
      }
      menuSig = '';
    }
    let hov = null;
    for (const p of pointers) {
      const live = renderer.xr.isPresenting && p.source;
      // the controller drawn when there's no hand
      const inHand = !!(live && !p.isHand && p.ctrl.visible);
      const wants = inHand && !back.quiet && mm.card !== 'mark' && !lining() && (menuMesh.visible || dock.visible || (drums.air && drums.root.visible));
      const blade = p.saber.update(wants, dt, p.reach);
      p.shape.visible = inHand && !p.saber.root.visible;
      let a = null;
      const stuck = stickHand(p.i); // (it holds a drum stick: before anything that asks)
      if (live && !stuck && !back.quiet && (menuOpen || !playing || !p.isHand || dock === belt)) a = aim(p);
      const d = handData[p.i];
      let poked = null;
      // (thumb and finger together take hold of a panel; a finger alone presses)
      const holding = p.held || (carry && carry.p === p) || (d.on && (p.closed || pinching(d.pts) || barFrom(holdAt(p)) < 0.04));
      if (holding) (p.rest = 0), p.touch.spent();
      if (stuck) p.rest = 0;
      else if (inHand) poked = blade ? bladeTouch(p) : (p.touch.spent(), (p.atPanel = false), null);
      else if (d.on && menuOpen) {
        tip[0] = d.pts[INDEX_TIP * 3];
        tip[1] = d.pts[INDEX_TIP * 3 + 1];
        tip[2] = d.pts[INDEX_TIP * 3 + 2];
        poked = holding ? null : poke(p, tip);
      } else if (d.on) {
        tip[0] = d.pts[INDEX_TIP * 3];
        tip[1] = d.pts[INDEX_TIP * 3 + 1];
        tip[2] = d.pts[INDEX_TIP * 3 + 2];
        // (at the bar a curled finger may well touch the thumb: it still presses, unless that hand holds something)
        poked = (dock === belt ? p.held || p.closed : holding && !playing) ? null : pokeDock(p, tip, wall, playing);
      }
      p.ball.visible = !!(live && !p.isHand && (mm.card === 'mark' || lining()));
      if (poked) hov = poked;
      else if (a && a.id && !hov) hov = a.id;
      // the ray shows only while there's something to point at
      const showRay = !!(live && a) || !!(live && menuOpen && !p.isHand);
      // (from the blade's tip on, when it's out)
      const from = p.saber.root.visible ? SABER : 0;
      p.line.visible = showRay && (!a || a.dist > from + 0.01);
      p.line.position.z = -from;
      p.line.scale.z = Math.max(0.001, (a ? a.dist : 1.2) - from);
      p.dot.visible = !!(live && a);
      if (a) p.dot.position.copy(a.point);
      // controller buttons: A/B or X/Y open and close the menu; the stick scrolls the songs
      const gp = live && !p.isHand && p.source.gamepad;
      if (gp) {
        for (let b = 0; b < 2; b++) {
          const down = !!(gp.buttons[4 + b] && gp.buttons[4 + b].pressed);
          if (down && !p.buttons[b]) toggleMenu();
          p.buttons[b] = down;
        }
        const y = gp.axes[3] || 0;
        if (menuOpen && !mm.card && mm.tab === 'songs' && !mm.letters && Math.abs(y) > 0.6 && wall > p.stickAt) {
          act(`scroll:${y > 0 ? 1 : -1}`);
          p.stickAt = wall + 180;
        }
      }
    }
    hoverId = hov;
    const at = buttonAt(hoverId);
    buttonLight.at(hoverId, at && panelOf(hoverId), at, dt);
    holding(wall, playing, dt);
  }
  // pinch and hold (or the thumbstick pressed in and held): everything comes round to where you're looking (facehold.js)
  const hold = new FaceHold();
  const ring = createHoldRing();
  scene.add(ring.mesh);
  /** Is it asking for that: 0 it isn't holding, 1 yes, 2 it's holding something else. 0 and 1 your hands, 2 and 3 controllers. */
  function asking(i) {
    const p = pointers[i & 1];
    if (i > 1) {
      const gp = p.source && !p.isHand && p.source.gamepad;
      return gp && gp.buttons[3] && gp.buttons[3].pressed ? 1 : 0;
    }
    if (!p.pin) return 0;
    if (p.held || p.pinOn || (carry && carry.p === p) || stickHand(i)) return 2;
    // while a song plays a pinch is a pick, or a note on the neck: then only with your palm up and turned to your face
    return !going || p.palm ? 1 : 2;
  }
  let going = false;
  const holdOf = (i, out) => {
    const p = pointers[i & 1];
    const at = i > 1 ? tv.set(0, 0, -0.02).applyMatrix4(p.ctrl.matrixWorld).toArray() : holdAt(p);
    if (at) for (let k = 0; k < 3; k++) out[k] = at[k];
  };
  function holding(wall, playing, dt) {
    going = playing || isWaiting();
    for (let i = 0; i < 2; i++) {
      const p = pointers[i];
      const d = handData[i];
      const was = p.pin;
      p.pin = d.on && pinching(d.pts, was);
      if (!p.pin) p.palm = d.on && going && d.pts[1] - headP.y > -0.24 && palmToward(d.pts, d.side, eye) > 0.84;
      else if (p.palm) p.palm = palmToward(d.pts, d.side, eye) > 0.6;
      // (what it pinched at the start is what it means: a button, a panel, a handle)
      if (p.pin && !was) p.pinOn = !!(nearPanel(p) || handleBy(p) || ((menuOpen || !going) && p.source && aim(p)));
    }
    const full = !back.quiet && hold.step(wall, asking, holdOf);
    if (back.quiet) hold.stop();
    if (full) {
      const p = pointers[hold.last & 1];
      ring.full(hold.at);
      buzz(p, 0.7, 40);
      tick(0.7, 0.2);
      comeRound();
    }
    ring.frame(hold.k, hold.at, headP, dt);
  }
  place();

  // ------------------------------------------------------------ each frame --
  const col = new THREE.Color();
  const col2 = new THREE.Color();
  const white = new THREE.Color(1, 1, 1);
  const grey = new THREE.Color(0.35, 0.37, 0.42);
  const q = new THREE.Quaternion();
  const FWD = new THREE.Vector3(0, 0, 1);
  const numTilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.55);
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  let neckX = null;
  let lastT = 0;
  const rawNow = () => {
    const st = getState();
    if (!st) return 0;
    if (!st.playing) return st.pos;
    return st.pos + ((pcNow() - st.at) / 1000) * (st.speed || 1);
  };
  // what's drawn runs on the headset's own pictures and leans gently towards the PC's clock (songflow.js)
  const flow = new SongFlow();
  let onKit = false;
  let pillAside = false; // the floating buttons are out of the drums' way
  /** Song time at a moment of the PC's clock (ms), and the time the PC's own judge counts in (its picture's, a little apart). */
  const clockAt = (at = pcNow()) => {
    const st = getState();
    return !st ? 0 : !st.playing ? st.pos : st.pos + ((at - st.at) / 1000) * (st.speed || 1);
  };
  const judgeTime = (t) => t + ((getState() || {}).lag || 0);
  let linkGone = false; // the computer isn't answering
  let linkWas = false; // it stopped answering while a song played
  let linkAt = 0; // it answers again: when to look what's become of the song
  const stats = { frames: 0, total: 0, drawn: 0, last: 0, fps: 0 };
  const HAND_LEVEL = { bright: 0.8, dim: 0.38, faint: 0.16 };

  // 4.58: the piano, once a frame: where it is, what's on it, the sign over it
  let pianoReal = false; // your own piano (and hands) are there to see
  const pianoAt = { x: 0, y: 0, z: 0, yaw: 0, scale: 1 };
  let wordLine = null; // the line of words being sung: { from, to, list }
  /** The words round now, a line at a time: [said, this one, coming]. */
  function wordsNow(p, now) {
    const w = p.words;
    if (!w || !w.length) return null;
    if (wordLine && wordLine.of !== w) wordLine = null;
    if (!wordLine || now < wordLine.from || now >= wordLine.to) {
      wordLine = null;
      // a new line after a breath, or when it has grown long
      for (let i = 0; i < w.length; ) {
        let j = i + 1;
        let len = w[i][1].length;
        while (j < w.length && w[j][0] - w[j - 1][0] < 1.4 && len < 34) len += w[j++][1].length + 1;
        const from = w[i][0] - 2;
        const to = j < w.length ? Math.min(w[j][0] - 0.25, w[j - 1][0] + 3) : w[j - 1][0] + 3;
        if (now < from) break;
        if (now < to) {
          wordLine = { of: w, from, to, list: w.slice(i, j) };
          break;
        }
        i = j;
      }
      if (!wordLine) return null;
    }
    let k = -1;
    wordLine.list.forEach((x, i) => x[0] <= now && (k = i));
    const text = (a) => a.map((x) => (/-$/.test(x[1]) ? x[1].slice(0, -1) : `${x[1]} `)).join('');
    const l = wordLine.list;
    return [text(l.slice(0, Math.max(0, k))), k >= 0 ? text([l[k]]) : '', text(l.slice(k + 1))];
  }
  /**
   * Where the room is, once a frame, whether the piano shows or not: your head (has the headset moved its middle?), the
   * spot the piano hangs on, your hands and keys. Then whether anything has to be said about it.
   */
  let sure = false; // the headset has known where it is, this session
  let blindAt = 0; // since when it doesn't
  let doubted = false; // it has been said, since you came in (or came back)
  function roomNow(p, dt, wall, xr, v) {
    const inVr = renderer.xr.isPresenting;
    const ref = inVr ? renderer.xr.getReferenceSpace() : null;
    // the hands are given as they'll be when this picture is seen
    const t = ((xr && xr.predictedDisplayTime) || wall + (inVr ? 15 : 0)) / 1000;
    if (inVr) {
      const good = !!v && !v.emulatedPosition;
      if (good) sure = true;
      const { position: o, orientation: q } = v ? v.transform : {};
      // (a headset that never says it's sure is believed as it is)
      space.frame(v && (good || !sure) ? { t, p: [o.x, o.y, o.z], q: [q.x, q.y, q.z, q.w] } : null);
      if (good || !sure) blindAt = 0;
      else if (!blindAt) blindAt = wall;
      if (v && worn.frame(wall, [o.x, o.y, o.z], [q.x, q.y, q.z, q.w])) send({ type: 'vr', on: worn.on });
      if (blindAt && wall - blindAt > 1500 && isPlaying() && worn.on) stopSong(true), back.stop(wall);
    }
    if (p) pianoRoom.range = [p.lo, p.hi];
    else pianoRoom.queue.length = 0;
    pianoRoom.frame(t, dt, handData, eye, spot.read(xr, ref, !blindAt), isPlaying());
    if (inVr && pianoRoom.wantsAnchor && (pianoRoom.moveAnchor || !spot.holds)) spot.make(xr, ref, pianoRoom.pose);
    // both ends marked: look at the fit
    if (mm.card === 'mark' && !pianoRoom.marker && pianoRoom.state === 'fit') showCard('fit', mm.after);
    // six notes landed on their keys: locked, nothing to press
    if (lining() && pianoRoom.locked) lockPiano();
    // last time's spot didn't come back (or it was never set up): that comes first, once
    const now = p && inVr && !openSoon && !quick && !asked && !menuOpen && !back.quiet && !isPlaying() && !goAt && !p.writing ? pianoIs().state : '';
    if (now === 'look' || now === 'hands') setUp();
    if (reopen) (reopen = false), menuOpen && openPanel();
    // coming back to the song, or the piano in doubt: one card, never two
    if (inVr) {
      const seen = !blindAt && (!pianoRoom.at || wall - spot.heard < 300);
      const what = back.tick(wall, { playing: isPlaying(), ready: seen });
      if (what === 'pause' && worn.on) stopSong(true);
      if (what === 'card' || what === 'back') comeHere();
      // nothing was playing: whatever you had open is in front of you again, or else the way to go on
      if (what === 'card' || what === 'back') doubted = false;
      // 4.63.1 (the user: “it asks me every few seconds… NO, let me play!”): your fingers landing beside the keys raise no
      // question, and nothing is ever asked over a song you're in. The one question left is the headset's own doubt about
      // the room, when you've just come in or come back; the tool bar puts the rest right
      const going = isPlaying() || isWaiting() || !!goAt;
      const ask = !!p && !waits && pianoRoom.unsure === 'room' && !doubted && !going;
      if (going && pianoRoom.unsure) doubted = true;
      if (what === 'back' && !ask && (waits || !isPlaying()) && !openSoon) menuOpen ? ((moved = false), openPanel()) : (getState() || {}).song ? showCard('back', 'resume') : openMenu();
      if (what === 'card' && !ask) waits ? ((moved = false), openPanel()) : showCard('back', 'resume');
      if (ask && !back.quiet && mm.card !== 'mark' && !lining()) {
        doubted = true;
        checkMiss = false;
        showCard('check', what === 'card' || (menuOpen && mm.card === 'back' && mm.after === 'resume') ? 'resume' : null);
      }
    }
    if (linkAt && wall >= linkAt) {
      linkAt = 0;
      if (inVr && linkWas && !isPlaying() && !mm.card && !back.quiet) showCard('back', 'resume');
      else linkWas = false;
    }
    if (goAt && wall >= goAt) {
      goAt = 0;
      send({ type: 'play' });
    }
  }
  /** You've come back somewhere else in the room, or turned round: the highway and the menus come to you. */
  function comeHere() {
    headNow();
    const at = baseAt();
    if (Math.hypot(headP.x - at.x, headP.z - at.z) > 0.6 || Math.abs(headP.y - at.y) > 0.35 || Math.cos(headYaw - at.yaw) < 0.7) comeRound();
  }

  function drawPiano(p, st, now, dt, wall, xr, lines) {
    if (!p) {
      pianoReal = false;
      return;
    }
    const inVr = renderer.xr.isPresenting;
    hits.part(p.notes);
    const speed = (st && st.speed) || 1;
    hits.step(judgeTime(clockAt()), wall, { playing: isPlaying() && p.keyboard !== false, speed });
    const got = pianoRoom.view(p.lo, p.hi);
    const at = got || compose({ x: base.position.x, y: base.position.y, z: base.position.z, yaw: base.rotation.y }, prefs.piano);
    Object.assign(pianoAt, at);
    piano.place(at);
    const is = pianoIs();
    const found = !!got;
    // 4.58 (the user: my real piano, not a fake one, nor fake hands): whenever the headset can show your room, it's
    // your own piano and hands you see, from the first moment; one is drawn only where it can't
    pianoReal = passthrough || sessionMode === 'immersive-ar';
    piano.view.visible = pianoReal && !passthrough;
    const o = p.opts || {};
    // (in doubt, the outline shows only beside its question or on the Place page: never over a song you're playing)
    const setting = ['mark', 'fit'].includes(is.state) || (!!moving && row2 === 'move' && !menuOpen) || (is.state === 'check' && menuOpen && (mm.card === 'check' || (!mm.card && mm.tab === 'place')));
    piano.update(p, now, {
      dt,
      wall,
      hits,
      real: pianoReal,
      found,
      ghost: inVr && !found,
      quiet: (pianoReal && !found && !(st && st.playing)) || is.state === 'mark',
      clear: passthrough,
      lean: LEANS[prefs.board] || LEANS.lean,
      fall: FALLS[prefs.fall] || FALLS.normal,
      names: o.names !== false,
      outline: found && setting ? pianoRoom.keys || [p.lo, p.hi] : null,
    });
    if (inVr) delay.shown((xr && xr.predictedDisplayTime) || wall + 15);
    // the sign
    const say = {};
    const find = FINDING[is.state];
    if (goAt) say.look = { title: String(Math.max(1, Math.ceil((goAt - wall) / 1000))), sub: 'hands on the keys', share: null };
    else if (is.state === 'mark') say.look = null; // (the card says it all)
    else if (p.writing && st && st.prep && st.prep.what === 'piano') say.look = null; // (the card over the board says how it's going)
    else if (p.writing) say.look = { title: 'Creating your piano part', sub: 'the song starts by itself when it’s ready', share: null };
    else if (inVr && find && ['look', 'plug', 'hands', 'wait'].includes(is.state) && !(st && st.playing)) say.look = { title: find[0], sub: find[1], share: is.state === 'look' ? Math.round(is.share * 7) / 7 : null };
    else {
      const cs = p.chords || [];
      let i = -1;
      while (i + 1 < cs.length && cs[i + 1][0] <= now + 0.05) i++;
      if (i >= 0) say.chord = cs[i][1];
      let j = i + 1;
      while (j < cs.length && i >= 0 && cs[j][1] === cs[i][1]) j++;
      if (cs[j] && cs[j][0] - now < 6) say.next = cs[j][1];
      const w = lines && lines.length ? null : wordsNow(p, now - wordsLate(st));
      if (w) say.words = w;
      const ps = st && st.pscore;
      if (ps && ps.judged) (say.score = `${Math.round(ps.acc * 100)}%`), (say.streak = ps.streak);
      if (linkGone) say.note = 'Lost the computer: trying again…';
      else if (blindAt) say.note = 'The headset can’t see the room';
      else if (ps && ps.waiting) say.note = 'Waiting for you: play the lit keys';
      else if (inVr && ['found', 'back', 'settle', 'look', 'plug'].includes(is.state)) say.note = is.state === 'found' || is.state === 'back' ? `✓ ${find[0]}` : `${find[0]}: ${find[1]}`;
    }
    piano.say(say);
    piano.words(say.look !== undefined ? null : lines, now - wordsLate(st), st && st.ly);
    // the floating buttons
    if (!menuOpen) {
      // 4.63.1: the tool bar, at your waist: along the front of the keys and under it, turned up to your eyes. It only
      // comes along when you've really moved
      const me = relative({ ...at, scale: 1 }, { x: headP.x, y: headP.y, z: headP.z, yaw: 0 });
      const want = { x: Math.max(-BAR_SPOT.side, Math.min(BAR_SPOT.side, me.x)), y: BAR_SPOT.y, z: BAR_SPOT.z };
      const put = prefs.put.dock.bar;
      if (put && Math.hypot(put.x - me.x, put.y - me.y, put.z - me.z) < 1.2) dockSpot = put; // (where you put them)
      else if (!dockSpot || Math.hypot(want.x - dockSpot.x, want.y - dockSpot.y, want.z - dockSpot.z) > 0.2) dockSpot = want;
      const m = compose({ ...at, scale: 1 }, { ...dockSpot, yaw: 0 });
      base.worldToLocal(tv.set(m.x, m.y, m.z));
      if (!(carry && carry.what === 'dock')) {
        beltPut ? belt.position.lerp(tv, 1 - Math.exp(-dt / 0.2)) : belt.position.copy(tv);
        const up = Math.atan2(me.y - dockSpot.y, Math.max(0.05, me.z - dockSpot.z));
        if (dockSpot === put) belt.lookAt(headP);
        else belt.rotation.set(-Math.max(0.4, Math.min(1.25, up)), at.yaw - base.rotation.y, 0);
      }
      beltPut = true;
    }
  }
  let beltPut = false; // it stands somewhere already: from there it glides
  let dockSpot = null; // where it stands, from the piano

  // ----------------------------------------------------- the highway, each picture --
  const near = []; // the notes in sight, and the beats: the same two lists every time
  const beats = [];
  const REST = Object.freeze({ fret: 1, width: 4 });
  const HAND_NUM = [1.25, 0.95, 0.42];
  const FAR_NUM = [0.28, 0.6, 0.68];
  const CAPO_NUM = [1.3, 0.72, 0.42]; // counted from the capo: its own copper
  const ONES = [1, 1, 1];
  const DULL = [0.5, 0.5, 0.55];
  const flat0 = new THREE.Quaternion();
  const upside = new THREE.Quaternion().setFromAxisAngle(FWD, Math.PI);
  let handIs = ''; // the hand's frets and the strings, as they're drawn
  /** Only the part that's in use goes to the graphics card. */
  const sent = (a, n) => {
    a.clearUpdateRanges();
    a.addUpdateRange(0, n * a.itemSize);
    a.needsUpdate = true;
  };
  const many = (m, n, coloured = true) => {
    m.count = n;
    m.visible = n > 0;
    if (!n) return;
    sent(m.instanceMatrix, n);
    if (coloured && m.instanceColor) sent(m.instanceColor, n);
  };
  /** → how strong the beat is, 0 to 1. */
  function drawHighway(ch, now, dt, wall, show) {
    chordsAhead(show ? ch : null);
    // follow the hand along the neck, smoothly
    const a = show ? anchorAt(ch, now + 0.4) : REST;
    const wide = a.width * FRET_W;
    const want = -(fretX(a.fret) + ((a.width - 1) * FRET_W) / 2);
    neckX = neckX == null ? want : neckX + (want - neckX) * (1 - Math.exp(-dt / 0.3));
    neck.position.x = neckX;
    const handX = (a.fret - 1) * FRET_W + wide / 2;
    const n = nStr();
    const capo = (show && ch.capo) || 0;
    const is = `${a.fret}|${a.width}|${n}|${ch && ch.lowTop}|${capo}|${a.near ? 1 : 0}`;
    if (is !== handIs) {
      handIs = is;
      hand.scale.x = laneMat.uniforms.width.value = wide;
      hand.position.x = handX;
      for (const m of strings) {
        for (let i = 0; i < n; i++) m.setMatrixAt(i, m4.makeTranslation(stringMid, yOf(i), m === strings[1] ? -0.003 : 0));
        m.count = n;
        m.instanceMatrix.needsUpdate = true;
      }
      for (let f = 0; f <= FRETS; f++) {
        const inHand = f >= a.fret && f < a.fret + a.width;
        // gold and bigger under your hand; dim teal elsewhere
        // (4.74: by the capo they're counted from it, in its copper; none behind it)
        edge.setMatrixAt(f, m4.compose(v.set(fretX(f), 0.004, 0.115), numTilt, sc.setScalar(a.near && f <= capo ? 0 : inHand ? 1.45 : 0.8)));
        edge.geometry.attributes.cell.array[f] = a.near ? Math.max(0, f - capo) : f;
        edge.geometry.attributes.tint.array.set(!inHand ? FAR_NUM : a.near ? CAPO_NUM : HAND_NUM, f * 3);
        // the posts at the hand's two ends shine white
        const end = f === a.fret - 1 || f === a.fret + a.width - 1;
        posts.setColorAt(f, end ? col.setRGB(1, 1, 1) : inHand ? col.setRGB(0.62, 0.66, 0.72) : col.setRGB(0.4, 0.43, 0.48));
      }
      edge.instanceMatrix.needsUpdate = true;
      edge.geometry.attributes.tint.needsUpdate = true;
      edge.geometry.attributes.cell.needsUpdate = true;
      capoBar.visible = capo > 0;
      if (capo) {
        capoBar.position.set(capo * FRET_W - FRET_W * 0.24, STR_H * (n - 1) * 0.5 + 0.03, 0);
        capoBar.scale.y = STR_H * (n - 1) + 0.045;
      }
      posts.instanceColor.needsUpdate = true;
    }
    // the beat: lines on the floor, and the sky breathes with it
    let pulse = 0;
    let bi = 0;
    if (show) {
      for (const b of beatsBetween(ch, now - 0.5, now + AHEAD, beats)) {
        if (b.t <= now) {
          pulse = Math.max(pulse, Math.exp(-(now - b.t) * 6) * (b.m >= 0 ? 1 : 0.6));
          continue; // a beat gone by: no line behind the strings
        }
        if (bi >= 96) break;
        beatsMesh.setMatrixAt(bi++, m4.compose(v.set(handX, 0.003, -(b.t - now) * SPEED), flat0, sc.set(wide, 1, b.m >= 0 ? 0.01 : 0.004)));
      }
    }
    many(beatsMesh, bi, false);
    // the notes
    let gi = 0;
    let ti = 0;
    let li = 0;
    near.length = 0;
    if (show) nearTargets(ch, now, AHEAD, 0.4, near);
    for (const x of near) {
      const r = marks.get(x.l && x.p != null ? x.p : x.i);
      const z = -(x.t - now) * SPEED;
      const past = x.t < now;
      const by = capo && anchorAt(ch, x.t).near ? capo : 0; // (its frets are counted from the capo)
      for (const nn of x.n) {
        if (gi >= MAX) break;
        const s = nn[0];
        const f = nn[1];
        const fl = nn[3];
        const open = f === 0;
        const hold = Math.max(nn[2] || 0, x.d || 0);
        const y = yOf(s);
        col.copy(r === 0 ? grey : inString[s] || white);
        // a note already played: it sits on the strings while held, then goes
        if (!(past && !hold) && !x.l) {
          const zz = Math.min(0, z);
          const pop = r === 1 && past ? 1.25 : 1;
          const w = open ? wide : FRET_W * 0.74;
          const xx = open ? handX : fretX(f);
          gems.setMatrixAt(gi, m4.compose(v.set(xx, y, zz), flat0, sc.set(open ? w / (FRET_W * 0.74) : pop, (open ? 0.45 : pop) * (fl & FLAG.mute ? 0.45 : 1), pop)));
          gems.setColorAt(gi, r === 1 && past ? col2.copy(col).lerp(white, 0.35).multiplyScalar(1.15) : col);
          // the glow grows as the note comes close; a line drops to the floor below it
          const close = Math.max(0, 1 - Math.abs(zz) / (SPEED * 1.2));
          halos.setMatrixAt(gi, m4.compose(v.set(xx, y, zz - 0.012), flat0, sc.set(open ? w / (FRET_W * 1.2) : 1 + close * 0.5, 1 + close * 0.6, 1)));
          halos.setColorAt(gi, col2.copy(col).multiplyScalar(r === 0 ? 0.2 : 0.45 + close * 0.6));
          drops.setMatrixAt(gi, open || zz > -0.02 ? m4.makeScale(0, 0, 0) : m4.compose(v.set(xx, y / 2, zz), flat0, sc.set(1, y, 1)));
          drops.setColorAt(gi, col);
          if (open) gemNums.setMatrixAt(gi, m4.makeScale(0, 0, 0));
          else {
            gemNums.setMatrixAt(gi, m4.compose(v.set(xx, y + 0.001, zz + 0.0125), flat0, sc.setScalar(0.62 * pop)));
            gemNums.geometry.attributes.cell.array[gi] = fl & FLAG.mute ? 25 : Math.max(0, f - by);
            gemNums.geometry.attributes.tint.array.set(r === 0 ? DULL : by ? CAPO_NUM : ONES, gi * 3);
          }
          gi++;
        }
        if (hold > 0.05 && ti < MAX) {
          const end = -(x.t + hold - now) * SPEED;
          const start = Math.min(0, z);
          const len = start - end;
          if (len > 0.005) {
            tails.setMatrixAt(ti, m4.compose(v.set(open ? handX : fretX(f), y, (start + end) / 2), flat0, sc.set(open ? wide * 0.9 : 0.014, 0.012, len)));
            tails.setColorAt(ti, col);
            ti++;
          }
        }
      }
      if (x.k === 'c' && x.c && !x.r && !past && li < chordLabels.length) {
        const m = chordLabels[li++];
        const t = chordTexture(x.c);
        if (m.material.map !== t) m.material.map = t;
        let top = 0;
        let lo = 99;
        let hi = 0;
        for (const nn of x.n) {
          top = Math.max(top, yOf(nn[0]));
          if (nn[1] > 0) (lo = Math.min(lo, nn[1])), (hi = Math.max(hi, nn[1]));
        }
        m.position.set(fretX(hi ? (lo + hi) / 2 : a.fret + a.width / 2), top + 0.075, z);
        m.visible = true;
      }
    }
    for (; li < chordLabels.length; li++) chordLabels[li].visible = false;
    many(gems, gi);
    many(halos, gi);
    many(drops, gi);
    many(gemNums, gi, false);
    if (gi) sent(gemNums.geometry.attributes.cell, gi), sent(gemNums.geometry.attributes.tint, gi);
    many(tails, ti);
    stats.drawn = gi;
    // sparks for new hits (a song on piano or drums has no such notes)
    const byId = ch && ch.byId;
    while (marks.flashes.length) {
      const fl = marks.flashes.shift();
      const x = byId && byId.get(fl.id);
      if (!x) continue;
      for (const [s, f] of x.n) {
        const at = { x: f === 0 ? handX : fretX(f), y: yOf(s), s, born: wall };
        rings.push({ ...at, way: fl.way || 0, wide: f === 0 ? 2 : 1 });
        flashes.push({ ...at, dx: 0, dy: 0, sx: 1.7, sy: 1.7 }); // the note itself
        if (!fl.way) flashes.push({ ...at, dx: 0, dy: 0, sx: 7, sy: 0.3 }); // a light along its string
        for (let k = 0; k < 3; k++) flashes.push({ ...at, dx: (Math.random() - 0.5) * 0.25, dy: 0.15 + Math.random() * 0.25, sx: 0.7, sy: 0.7 });
      }
    }
    while (marks.misses.length) {
      const id = marks.misses.shift();
      const x = byId && byId.get(id);
      if (x && !x.l) for (const [s, f] of x.n) rings.push({ x: f === 0 ? handX : fretX(f), y: yOf(s), s, born: wall, way: null, wide: 1 });
    }
    if (rings.length > 80) rings.splice(0, rings.length - 80);
    let whole = 0;
    let half = 0;
    for (let i = rings.length - 1; i >= 0; i--) {
      const p = rings[i];
      const miss = p.way === null;
      const age = (wall - p.born) / 1000 / (miss ? 0.45 : 0.38);
      if (age > 1) {
        rings.splice(i, 1);
        continue;
      }
      const side = !miss && p.way ? p.way : 0;
      const m = side ? ringHalf : ringWhole;
      const at = side ? half : whole;
      if (at >= RINGS) continue;
      side ? half++ : whole++;
      const open = miss ? 0.85 : 0.9 + 1.3 * (1 - (1 - age) ** 3);
      const k = (1 - age) ** 1.4;
      // (late: the bottom half)
      m.setMatrixAt(at, m4.compose(v.set(p.x, p.y - (miss ? 0.05 * age : 0.03 * side * age), 0.014), side > 0 ? upside : flat0, sc.set(open * p.wide, open, 1)));
      m.setColorAt(at, miss ? col.setRGB(0.2, 0.22, 0.27).multiplyScalar(k) : col.copy(inString[p.s] || white).lerp(white, 0.14).multiplyScalar(1.1 * k));
    }
    many(ringWhole, whole);
    many(ringHalf, half);
    // a streak: a line of light under the strings, wider at 10, 25, 50 and 100 in a row
    const run = (show && marks.score && marks.score.streak) || 0;
    const wantLight = run >= 100 ? 1 : run >= 50 ? 0.75 : run >= 25 ? 0.5 : run >= 10 ? 0.25 : 0;
    streakNow += (wantLight - streakNow) * Math.min(1, dt * 2.5);
    streakLight.visible = streakNow > 0.01;
    streakLight.position.x = handX;
    streakLight.scale.set(wide * (0.8 + streakNow * 3), 0.6 + streakNow * 0.6, 1);
    streakLight.material.opacity = 0.25 + streakNow * 0.6;
    let si = 0;
    for (let i = flashes.length - 1; i >= 0; i--) {
      const p = flashes[i];
      const age = (wall - p.born) / 1000;
      if (age > 0.5 || si >= SPARKS) {
        flashes.splice(i, 1);
        continue;
      }
      const k = 1 - age / 0.5;
      sparks.setMatrixAt(si, m4.compose(v.set(p.x + p.dx * age, p.y + p.dy * age, 0.01), flat0, sc.set(k * p.sx, k * p.sy, 1)));
      sparks.setColorAt(si, col.copy(inString[p.s] || white).lerp(white, 0.5).multiplyScalar(k));
      si++;
    }
    many(sparks, si);
    if (guitar.root.visible) {
      let k = 0;
      for (const x of near) {
        const d = Math.abs(x.t - now);
        if (x.t - now > 0.3 || (d > 0.15 && x.t < now)) continue;
        const strength = 1 - Math.min(1, d / 0.3);
        for (const nn of x.n) {
          if (k >= 12) break;
          nowNotes[k][0] = nn[0];
          nowNotes[k][1] = nn[1];
          nowNotes[k][2] = strength;
          k++;
        }
      }
      guitar.update(n, a, nowNotes, k);
    }
    return pulse;
  }

  function frame(time, xr) {
    const wall = performance.now();
    // (time goes by the pictures themselves, not by when this happens to be run: that wavers, they don't)
    const pic = (xr && xr.predictedDisplayTime) || (xr && time) || wall;
    const dt = Math.max(0, Math.min(0.1, (pic - lastT) / 1000));
    lastT = pic;
    const ch = getChart();
    const st = getState();
    if (!st) flow.cut();
    const now = (st ? flow.step(rawNow(), pic, st.speed || 1, !!st.playing) : 0) - (prefs.offset || 0) / 1000;
    // where your head and your controllers are in this picture, not in the last one
    const view = xr && renderer.xr.isPresenting && xr.getViewerPose ? xr.getViewerPose(renderer.xr.getReferenceSpace()) : null;
    headKnown = !!view;
    if (view) headAt.copy(view.transform.position), headQ.copy(view.transform.orientation);
    for (const p of pointers) p.ctrl.updateWorldMatrix(false, false), p.grip.updateWorldMatrix(false, false);
    if (session && pace && pace.frame(pic, !!(st && st.playing), session.frameRate || undefined)) keepPace();
    gliding(dt);
    const show = !!(ch && !ch.aside && st && st.song && st.song.id === ch.song);
    const onPiano = pianoOn();
    const drumming = drumPart();
    hw.visible = !onPiano && !drumming;
    piano.root.visible = onPiano;
    hudMesh.visible = !onPiano && !drumming; // (the piano and the drums have their own sign)
    const only = karaokeNow(ch, st);
    if (only) hw.visible = false;
    const here = !!(ch && st && st.song && st.song.id === ch.song);
    const sung = (show || only || (!!drumming && here)) && !!(ch.lyrics && ch.lyrics.length);
    if (sung !== hasWords || only !== karaoke) (hasWords = sung), (karaoke = only), place();
    if (!sung || !lyricPane.update(ch.lyrics, now - wordsLate(st), st.ly)) lyricMesh.visible = false;
    if (sung && lyricPane.lift !== wordsUp) (wordsUp = lyricPane.lift), place();
    useDock(onPiano ? belt : pill);
    if (!onPiano) (beltPut = false), (moving = 0);
    setVenue(venueNow());
    venue.visible = !passthrough;
    houseLights(dt);
    if (waits) hw.visible = hudMesh.visible = lyricMesh.visible = piano.root.visible = false; // (only the card, in your room)
    // the guitar outline (full VR only: in passthrough you see your own guitar)
    guitar.root.visible = !waits && !passthrough && prefs.guitar.on && !onPiano && !drumming && !karaoke;
    realGuitar.visible = !passthrough && sessionMode === 'immersive-ar' && !onPiano && !drumming && !karaoke;
    let pulse = 0;
    if (hw.visible) pulse = drawHighway(ch, now, dt, wall, show);
    else (neckX = null), (marks.flashes.length = marks.misses.length = 0), (stats.drawn = 0); // (nobody sees it: nothing is worked out)
    if (!st || !st.playing) pulse = 0;
    sky.material.uniforms.pulse.value = laneMat.uniforms.pulse.value = pulse;
    screenMat.color.setScalar((0.62 + pulse * 0.14) * lights);
    // the score, the menu, your hands (redrawn only when they change)
    if (!onPiano && !drumming) drawHud(Math.max(0, now));
    const playing = !!(st && st.playing);
    if (playing && !wasPlaying) {
      // the song started: out of the way (a piano being set up is locked as it stands)
      if (lining()) pianoRoom.lock();
      else if (mm.card === 'mark') pianoRoom.cancel();
      // (kick twice started it while the kit was being placed: what was found is kept)
      if (drums.finding) drums.finishFind();
      if (menuOpen) closeMenu();
      goAt = 0;
    }
    wasPlaying = playing;
    // the computer has gone on to something else: a card about the piano or the kit goes with it
    const about = { mark: 'piano', fit: 'piano', steps: 'piano', check: 'piano', kit: 'drums', kitAsk: 'drums' }[mm.card];
    if (about && ch && !ch[about] && st && st.song && st.song.id === ch.song) {
      pianoRoom.cancel();
      closeMenu();
    }
    waitNow(wall);
    // (placing the kit ends with its card, whatever took that away: the road isn't drawn meanwhile)
    if (drums.finding && mm.card !== 'kit') drums.cancelFind();
    if (openSoon && !waits && renderer.xr.isPresenting && --openSoon.frames <= 0) {
      const mid = openSoon.card || (openSoon.late && (heldSong() || (st && st.song && st.pos > 0.5)));
      if (openSoon.late && playing) linkWas = false; // (it plays: nothing in its way)
      // a piano nobody has set up yet comes first; then the usual page
      else if (pianoOn() && ['look', 'plug', 'hands'].includes(pianoIs().state)) setUp();
      else if (mid) showCard('back', 'resume');
      else openMenu(openSoon.tab);
      openSoon = null;
    }
    pointing(wall, playing, dt);
    pulling(dt, playing);
    drums.frame({ part: waits ? null : drumming, st, now, wall, dt, pointers, hands: handData, playing, menuOpen, quiet: back.quiet, head: headP, note: noteNow() });
    if (session && xr) drums.anchor(xr, renderer.xr.getReferenceSpace(), !blindAt);
    // on your own kit (or placing it) your room shows; off it, your choice again
    if ((drums.mine || drums.finding) !== onKit) {
      onKit = !onKit;
      passthrough = onKit ? canPass() : !!prefs.passthrough && (!session || sessionMode === 'immersive-ar');
      look();
    }
    // a kit is plugged in and not placed yet: offered once
    if (!playing && !waits && !quick && !openSoon && !(menuOpen && mm.card) && drums.offer(st)) showCard('kitAsk');
    // (the two floating buttons stand clear of the pads)
    const aside = !!drumming && (drums.air || drums.mine);
    if (aside !== pillAside) {
      pillAside = aside;
      if (aside) pill.position.set(-0.66, -0.04, -0.7), pill.lookAt(base.localToWorld(tv2.set(0, 0, 0)));
      else place();
    }
    roomNow(onPiano ? ch.piano : null, dt, wall, xr, view);
    drawPiano(onPiano ? ch.piano : null, st, now, dt, wall, xr, ch && ch.lyrics);
    drawSing(ch, st, now, wall, dt, onPiano, !!drumming);
    if (menuOpen && mm.search && !mm.card) finder.ask(mm.q, getSongs(), getSheets(), recent), finder.step(3);
    if (quick) quickNow(wall);
    if (session && wall - leftAt > 3000) noteLeft();
    if (menuOpen) drawMenu(false);
    // nothing of ours over the headset's own menu, nor in the first moment back
    menuMesh.visible = menuOpen && !back.quiet;
    if (menuIn < 1) menuIn = Math.min(1, menuIn + dt / 0.13);
    menuMesh.material.opacity = 1 - (1 - menuIn) ** 2;
    menuMesh.scale.setScalar(0.95 + 0.05 * menuMesh.material.opacity);
    dockIs = !(st && st.song) ? 'none' : playing || goAt || isWaiting() ? 'going' : 'stopped';
    pill.visible = !menuOpen && !back.quiet && !onPiano && (dockIs !== 'going' || !!goAt);
    belt.visible = !menuOpen && !back.quiet && onPiano;
    if (pill.visible) drawDock(!(st && st.pos > 0.5));
    if (belt.visible) drawBelt(!(st && st.pos > 0.5), wall);
    const bright = menuOpen || !playing || matchUntil;
    // (at the piano it's your real hands you see, in front of everything)
    handsView.update(handData, bright ? 0.9 : HAND_LEVEL[prefs.hands] || 0.38, dt, pianoReal);
    renderer.render(scene, camera);
    stats.frames++;
    stats.total++;
    if (wall - stats.last > 1000) {
      stats.fps = Math.round((stats.frames * 1000) / (wall - stats.last || 1));
      stats.frames = 0;
      stats.last = wall;
    }
  }

  function resize() {
    if (renderer.xr.isPresenting) return;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  let passthrough = false;
  let session = null;
  let pace = null; // how fast the pictures come, and what's given up for it (pace.js)
  function keepPace() {
    const [rate, edges] = pace.now;
    renderer.xr.setFoveation(edges);
    if (!session || !session.updateTargetFrameRate || !rate || session.frameRate === rate) return;
    session.updateTargetFrameRate(rate).catch(() => {});
  }
  const paceKept = () => {
    try {
      return Math.max(0, Number(localStorage.getItem(PACE_AT)) || 0);
    } catch (_) {
      return 0;
    }
  };
  let sessionMode = null;
  let wasPlaying = false;
  let leaving = false; // Leave VR was pressed
  let endNow = null; // what's to be done when this time in the headset ends
  let replaced = false; // it ends only because a new one begins
  let openSoon = null;
  const fog = scene.fog;
  /** The camera you see through: the headset's, or the flat preview's. */
  const viewCam = () => (renderer.xr.isPresenting ? renderer.xr.getCamera() : camera);
  /** Your room can be shown: in a passthrough-capable session (or before one, if the browser can). */
  const canPass = () => (session ? sessionMode === 'immersive-ar' : !!arOk());
  function look() {
    renderer.setClearColor(0x000000, passthrough ? 0 : 1);
    scene.fog = passthrough ? null : fog;
    if (started) getReady();
  }
  let started = false;
  const readied = [false, false]; // with the dark of the hall, and without it (your room)
  /**
   * Everything there is gets its drawing instructions beforehand, hidden or not: made at the first hit or the first
   * word, each would hold up a picture in the middle of a song.
   */
  function getReady() {
    if (readied[+passthrough]) return;
    readied[+passthrough] = true;
    try {
      renderer.compile(scene, camera);
    } catch (e) {
      console.warn(`Getting ready: ${e && e.message}`);
    }
  }
  function setPassthrough(on) {
    if (on && !canPass()) return;
    prefs.passthrough = !!on;
    passthrough = !!on && (!session || sessionMode === 'immersive-ar');
    look();
  }
  // the flat preview looks down the highway, as you would sitting with the guitar
  function previewLook(down = null, turn = 0) {
    camera.position.set(0, 0, 0);
    camera.rotation.set(0, 0, 0);
    if (down == null) {
      const p = highwayPoint(prefs, 1.2);
      camera.lookAt(0, p.y, p.z);
    } else camera.rotation.set(-down * DEG, -turn * DEG, 0, 'YXZ');
  }
  previewLook();
  const api = {
    renderer,
    stats,
    prefs,
    /** Presses a menu button by its name (as the headset's menu does). */
    press: (id, fx) => act(OLD_IDS[id] || id, fx),
    menu: {
      open: (tab) => openMenu(tab),
      close: () => closeMenu(),
      toggle: () => toggleMenu(),
      get shown() {
        return menuOpen;
      },
      get model() {
        return mm;
      },
      buttons: () => (drawMenu(), buttons),
      /** Where the bars you move the panel ('menu') and the floating buttons ('dock') by are, in the room, for tests. */
      barAt: (what) => bars[what].seen.getWorldPosition(new THREE.Vector3()).toArray(),
      get held() {
        return carry && carry.what;
      },
      /** The tool bar's buttons, and where one is in the room (its middle), for tests. */
      get tools() {
        return belt.visible ? beltButtons.map((b) => b.id) : [];
      },
      toolAt(id) {
        const b = beltButtons.find((x) => x.id === id);
        if (!b || !belt.visible) return null;
        belt.updateWorldMatrix(true, false);
        const p = belt.localToWorld(new THREE.Vector3((b.x + b.w / 2 - BAR_W / 2) * (BAR_WIDE / BAR_W), BAR_TALL / 2 - (b.y + b.h / 2) * (BAR_WIDE / BAR_W), 0));
        return { at: p.toArray(), facing: new THREE.Vector3(0, 0, 1).transformDirection(belt.matrixWorld).toArray() };
      },
      /** Where a button is in the room (its middle), for tests. */
      pointOf(id) {
        drawMenu();
        const b = buttons.find((x) => x.id === id);
        if (!b) return null;
        menuMesh.updateMatrixWorld();
        const p = menuMesh.localToWorld(new THREE.Vector3(((b.x + b.w / 2) / MW - 0.5) * MENU_W, (0.5 - (b.y + b.h / 2) / MH) * MENU_H, 0));
        const n = new THREE.Vector3(0, 0, 1).transformDirection(menuMesh.matrixWorld);
        return { at: [p.x, p.y, p.z], facing: [n.x, n.y, n.z] };
      },
    },
    /** For tests: pretend hands (two arrays of 25 joints × xyz, or null) and where the flat preview looks. */
    fakeHands(h) {
      fake = h;
    },
    look: previewLook,
    /** For tests: put the highway somewhere (not remembered). */
    placeAt(o) {
      Object.assign(prefs, o);
      place();
    },
    /** For tests: the flat preview from somewhere else (e.g. the side, to see the heights). */
    view(from, at) {
      camera.position.set(from[0], from[1], from[2]);
      camera.lookAt(at[0], at[1], at[2]);
    },
    get guitar() {
      return guitar;
    },
    /** 4.65: a hit on the drum kit plugged into the PC. */
    drumHit(m) {
      drums.pcHit(m);
    },
    /** For tests: the headset's drums. */
    get drums() {
      return drums;
    },
    /** 4.58: a key on your piano moved (from the PC): { on, m, v, at (the PC's clock) }. */
    pianoKey(m) {
      if (!pianoOn()) return;
      const wall = performance.now();
      const pressed = m.at - pcOffset() - performance.timeOrigin; // on this headset's clock
      if (m.on) delay.arrived(pressed, wall);
      pianoRoom.key(m.on, m.m, pressed / 1000);
      const st = getState() || {};
      const t = judgeTime(clockAt(m.at));
      if (m.on) hits.press(m.m, t, wall, { asked: !!st.playing || isWaiting(), speed: st.speed || 1 });
      else hits.release(m.m, t);
    },
    /** The computer answers, or doesn't. The song may have stopped meanwhile: then there's a card to go on. */
    link(ok) {
      if (!ok) {
        if (!linkGone) linkWas = isPlaying();
        linkGone = true;
        goAt = 0;
      } else if (linkGone) {
        linkGone = false;
        if (session && worn.on) send({ type: 'vr', on: true });
        linkAt = performance.now() + 700; // (once it has said what the song is doing)
      }
    },
    /** In the headset now (not the flat preview); at the piano or the drums, where every hit counts. */
    get inVr() {
      return !!session;
    },
    get atPiano() {
      return !!session && (pianoOn() || !!drumPart());
    },
    /** Something is going on that mustn't be cut short: a song (or one about to start), or the piano or kit being set up. */
    get busy() {
      return (!linkGone && (isPlaying() || isWaiting())) || !!goAt || !!quick || lining() || mm.card === 'mark' || mm.card === 'kit' || !!drums.finding;
    },
    /** For tests: the piano's place and how finding it is going. */
    get piano() {
      return { at: { ...pianoAt }, room: pianoRoom, real: pianoReal, status: pianoIs(), hits, delay: delay.now, back, card: mm.card };
    },
    get passthrough() {
      return passthrough;
    },
    /** For tests: the song picked with ▶, while it's opening. */
    get quick() {
      return quick;
    },
    /** 'vr' (the venue around you) or 'ar' (your room); resolves once the headset shows it. */
    async enter(mode = 'vr') {
      if (!navigator.xr) throw new Error('This browser has no VR');
      // still in there (the headset's own menu was over it): that one is closed first, so this button always works too
      if (session) {
        const old = session;
        const done = endNow;
        replaced = true;
        try {
          await old.end();
        } catch (_) {}
        if (done) done();
        replaced = false;
        await new Promise((r) => setTimeout(r, 60));
      }
      // a passthrough-capable session when the browser has one, so your room can be switched on and off
      // from the menu without leaving; the venue covers it while it's off
      const want = mode === 'ar' || (mode === 'vr' && arOk()) ? 'immersive-ar' : 'immersive-vr';
      const opts = { optionalFeatures: ['local-floor', 'hand-tracking', 'anchors'] };
      let s = null;
      try {
        s = await navigator.xr.requestSession(want, opts);
        sessionMode = want;
      } catch (e) {
        if (want !== 'immersive-ar' || mode === 'ar') throw e;
        s = await navigator.xr.requestSession('immersive-vr', opts);
        sessionMode = 'immersive-vr';
      }
      session = s;
      passthrough = mode === 'ar' && sessionMode === 'immersive-ar';
      prefs.passthrough = passthrough;
      look();
      // it comes off your head, or its own menu comes up: the song stops, and you go on from there when you're back
      const see = () => {
        const view = session === s ? s.visibilityState : 'hidden';
        if (view !== 'visible') space.away();
        if (view === 'hidden') (goAt = 0), (quick = null), noteLeft();
        if (back.see(view, performance.now(), isPlaying() && worn.on) === 'pause') stopSong(true);
        if (view === 'hidden' && worn.on) send({ type: 'vr', on: false });
        if (view === 'hidden') worn.off();
        if (session === s) onView(view);
      };
      session.addEventListener('visibilitychange', see);
      leaving = false;
      const over = () => {
        if (session !== s) return;
        endNow = null;
        // ended by the headset, not by Leave VR: you've put it down
        const cut = !leaving;
        if (cut && worn.on) stopSong(true);
        worn.off();
        noteLeft(cut);
        quick = null;
        openSoon = null;
        send({ type: 'vr', on: false });
        back.clear();
        space.away();
        asked = doubted = false;
        dockSpot = null;
        moving = 0;
        drums.release(0);
        drums.release(1);
        drums.sessionEnd();
        sure = false;
        blindAt = goAt = 0;
        session = null;
        sessionMode = null;
        passthrough = false;
        spot.clear();
        pianoRoom.begin();
        closeMenu();
        standAt(MIDDLE);
        inDark.splice(0).forEach((f) => f());
        headKnown = false;
        hold.stop();
        flow.cut();
        try {
          // (what it came down to is where it starts next time, one step up; once it has been all the way down, it stays careful)
          if (pace) localStorage.setItem(PACE_AT, String(paceKept() >= 9 || pace.lowest >= pace.steps.length - 1 ? 9 : Math.max(0, pace.lowest - 1)));
        } catch (_) {}
        pace = null;
        look();
        resize();
        if (onExit && !replaced) onExit({ cut });
      };
      endNow = over;
      session.addEventListener('end', over);
      // (a headset that couldn't keep up last time draws a little coarser from the start: that can't be changed on the way)
      const kept = paceKept();
      renderer.xr.setFramebufferScaleFactor(kept >= 9 ? 0.85 : 1);
      await renderer.xr.setSession(session);
      drums.session(session);
      // 4.58: last time's spot in the room, if the headset still knows it; and a recentre moves everything drawn
      // in the room, so your piano is moved back by the same (headspace.js)
      pianoRoom.begin();
      back.clear();
      space.away();
      worn.off(); // (it says so itself, once your head moves)
      spot.start(session, pianoRoom.uuid).catch(() => {});
      const ref = renderer.xr.getReferenceSpace();
      if (ref && ref.addEventListener)
        ref.addEventListener('reset', (e) => {
          // (most browsers don't say by how much: then it's read off your head, on the next picture)
          if (!e.transform) return space.reset(null);
          const m = new THREE.Matrix4().fromArray(e.transform.inverse.matrix);
          const by = Math.atan2(-m.elements[2], m.elements[0]);
          space.reset((p) => {
            const v = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(m);
            return { ...p, x: v.x, y: v.y, z: v.z, yaw: p.yaw + by };
          });
        });
      // the menu, ready, unless the song is already playing (opened on the first frames, once the headset knows where you look)
      const st = getState();
      // (part of the way through a song: the one card that takes you back into it)
      const midway = heldSong() || (st && st.song && st.pos > 0.5);
      if (!(st && st.playing)) openSoon = { tab: st && st.song ? 'play' : 'songs', card: !!midway, frames: 3 };
      noteLeft();
      // as many pictures a second as it does evenly, and fewer before it stumbles
      pace = new Pace(session.supportedFrameRates ? [...session.supportedFrameRates] : [], kept >= 9 ? 1 : kept);
      keepPace();
    },
    exit() {
      leaving = true;
      if (session) session.end().catch(() => {});
      else if (onExit) onExit({ cut: false });
    },
    start() {
      started = true;
      getReady();
      renderer.setAnimationLoop(frame);
    },
    stop() {
      renderer.setAnimationLoop(null);
    },
    /** Another copy of this code takes over on the same canvas (quest.js): all this one has on the graphics card is let go. */
    dispose() {
      window.removeEventListener('resize', resize);
      const bin = new Set();
      scene.traverse((o) => {
        if (o.geometry) bin.add(o.geometry);
        if (o.isInstancedMesh) bin.add(o);
        for (const m of [].concat(o.material || [])) {
          bin.add(m);
          for (const t of [...Object.values(m), ...Object.values(m.uniforms || {}).map((u) => u && u.value)]) if (t && t.isTexture) bin.add(t);
        }
      });
      for (const x of bin) x.dispose();
      renderer.resetState();
      // (three.js leaves these as they were, and a new one of it counts on them being off)
      const gl = renderer.getContext();
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      renderer.dispose();
    },
  };
  return api;
}
