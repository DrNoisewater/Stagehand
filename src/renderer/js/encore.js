/**
 * 4.37: Encore, the shadow maestro: Stagehand's face and your coach. He swirls in out of
 * shadow above the app (a dark vortex, then a black silhouette with only his eyes and grin
 * lit, then his colours), points at what he's talking about, says one short line in a
 * bubble with a choice or two, and spins back into smoke.
 *
 * His picture is the user's art cut into parts (art/encore: tail, body, arm, hair, face,
 * eyes), each turning about its own joint, so he floats, nods, points and slumps.
 *
 *   show({ near, aim, text, options, mood, size, hold, kind }) · hide()
 *   afterSong(...) (the score card) · news() (once per update) · coachHello(...) (Coach page)
 *   level(): 'often' | 'big' (only the big moments) | 'never', set in Settings › Display.
 * He never shows while a song plays.
 */
import { h, icon, esc } from './ui.js';
import { engine } from './stage.js';

const SRC_W = 967;
const SRC_H = 877;
const SHOULDER = [390, 440];
const FINGER = [15, 330];
const MOUTH = [470, 255];
const ART = 'art/encore/';
const KEY = 'stagehand.encore';
const reduced = () => document.documentElement.dataset.calm === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const MIC = [565, 375];
const HAIR = [560, 70];

/**
 * His moves. Each is a pose over time u (seconds since it started): arm and head turns,
 * a lean of the whole figure (+ is backwards from where he faces), a lift, a turn about
 * himself (flip: 1 facing, −1 turned round), wilder hair, and what comes off him (fx).
 * e is an ease in and out so every move starts and ends where he stands.
 */
const TAU = Math.PI * 2;
/**
 * Whole-body poses (the user's own drawings, 4.39): he melts through his smoke into one,
 * moves in it, and melts back to his usual self. In the same art space as his parts
 * (967 × 877); mouth is where his bubble points, hand/pick where sparks come off.
 */
const POSES = {
  shred: { mouth: [337, 282], hand: [322, 358], head: [878, 241] },
  present: { mouth: [176, 315], hand: [907, 183] },
  whisper: { mouth: [168, 293], hand: [139, 241] },
  // 4.39: the eight from ChatGPT (hands to be redrawn: same file names)
  thumbsup: { mouth: [360, 327], hand: [196, 360] },
  shrugs: { mouth: [371, 327], hand: [131, 404] },
  cackle: { mouth: [404, 207], hand: [153, 284] },
  doze: { mouth: [284, 327], hand: [393, 360] },
  pointup: { mouth: [327, 367], hand: [676, 61] },
  clap: { mouth: [393, 345], hand: [327, 454] },
  horns: { mouth: [393, 345], hand: [153, 334] },
  hello: { mouth: [240, 367], hand: [742, 170] },
};
/** A move in one of the eight simple poses: a gentle bob, a lean, and what comes off his hand. */
const posed = (img, { dur = 2.6, bob = 3, rate = 2.4, lean = 0, sq = 0, fx = null } = {}) => ({
  dur,
  pose: (u, e) => {
    const b = Math.sin(u * TAU * (rate / 2));
    return { img, y: -e * Math.abs(b) * bob, lean: e * (lean + b * 1.2), sq: e * (Math.abs(b) - 0.5) * sq };
  },
  fx: fx && ((u) => u > 0.5 && fx(u)),
});
export const ACTS = {
  wave: { dur: 1.6, pose: (u, e) => ({ arm: e * (22 + Math.sin(u * 12) * 14), head: Math.sin(u * 5) * 3 }) },
  nod: { dur: 1.2, pose: (u, e) => ({ head: e * Math.sin(u * TAU * 2) * 6 }) },
  beckon: { dur: 2, pose: (u, e) => ({ arm: e * (6 + Math.sin(u * TAU * 1.6) * 11), head: e * Math.sin(u * TAU * 1.6) * 4 }) },
  bow: {
    dur: 1.9,
    pose: (u, e, d) => {
      const k = Math.sin((Math.PI * u) / d);
      return { lean: -17 * k, head: -10 * k, arm: -22 * k, y: 10 * k };
    },
  },
  headbang: {
    dur: 2.8,
    pose: (u, e) => ({ head: e * (Math.sin(u * TAU * 2.4) * 15 - 4), y: -e * Math.abs(Math.sin(u * TAU * 2.4)) * 7, arm: e * (12 + Math.sin(u * TAU * 2.4 + 1) * 9), hair: 1 + e * 1.6 }),
    fx: (u) => Math.random() < 0.25 && spark(HAIR, 1),
  },
  conduct: {
    dur: 3.4,
    pose: (u, e) => ({ arm: e * (16 * Math.sin(u * TAU) + 11 * Math.sin(u * TAU * 2) + 6), head: e * Math.sin(u * TAU * 2) * 3, lean: e * Math.sin(u * TAU) * 1.5 }),
    fx: () => spark(fingertip(), 2, 0.2), // a glowing trail off his fingertip
  },
  sing: {
    dur: 3,
    pose: (u, e) => ({ head: e * (12 + Math.sin(u * 8) * 1.5), lean: e * 4, arm: e * (20 + Math.sin(u * 3) * 7) }),
    fx: (u) => Math.random() < 0.09 && glyph(MIC, Math.random() < 0.5 ? '♪' : '♫', 22),
  },
  fistpump: {
    dur: 2.1,
    pose: (u, e) => ({ arm: e * (20 + 19 * Math.sin((u * TAU) / 0.5)), y: -e * 9 * Math.max(0, Math.sin((u * TAU) / 0.5)), head: e * 5 * Math.sin((u * TAU) / 0.5) }),
    fx: (u) => Math.sin((u * TAU) / 0.5) > 0.95 && spark(fingertip(), 6),
  },
  shrug: {
    dur: 1.4,
    pose: (u, e, d) => {
      const k = Math.sin((Math.PI * u) / d);
      return { arm: 24 * k, head: 8 * k, y: -7 * k };
    },
  },
  laugh: {
    dur: 1.7,
    pose: (u, e) => {
      const sh = Math.sin(u * TAU * 9);
      return { head: e * (7 + sh * 3), lean: e * (3 + sh * 1.2), y: -e * Math.abs(sh) * 2.5, arm: e * 6 };
    },
    fx: () => Math.random() < 0.07 && glyph(MIC, 'HA', 15),
  },
  windmill: {
    dur: 2.2,
    pose: (u, e) => ({ arm: e * (-4 + Math.sin(u * TAU * 1.4) * 38), lean: e * Math.sin(u * TAU * 1.4) * 3, y: -e * Math.abs(Math.sin(u * TAU * 1.4)) * 6, hair: 1.6, sq: -e * Math.abs(Math.sin(u * TAU * 1.4)) * 0.03 }),
    fx: (u) => Math.sin(u * TAU * 1.4) < -0.92 && spark(fingertip(), 5, 1.4), // sparks at the bottom of each swing
  },
  think: {
    dur: 2.4,
    pose: (u, e) => ({ head: e * (-9 + Math.sin(u * 2) * 1.5), arm: e * 28, lean: e * 2 }),
    fx: (u) => u > 0.6 && u < 0.66 && glyph([600, 120], '?', 30),
  },
  dance: {
    dur: 2.6,
    pose: (u, e) => {
      const b = Math.sin(u * TAU * 2);
      return { lean: e * b * 6, y: -e * Math.abs(b) * 9, head: e * -b * 6, arm: e * (10 + b * 12), sq: e * (Math.abs(b) - 0.5) * 0.06 };
    },
    fx: (u) => Math.random() < 0.05 && glyph(MIC, '♪', 20),
  },
  wink: {
    dur: 1.1,
    pose: (u, e, d) => ({ head: 6 * Math.sin((Math.PI * u) / d), arm: 8 * Math.sin((Math.PI * u) / d) }),
    fx: (u) => {
      if (u > 0.25 && !E.winked) {
        E.winked = true;
        E.lid.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)', offset: 0.25 }, { transform: 'scaleY(1)', offset: 0.75 }, { transform: 'scaleY(0)' }], { duration: 420, easing: 'ease-in-out' });
        spark([560, 190], 3, 0.6);
      }
      if (u < 0.1) E.winked = false;
    },
  },
  hop: {
    dur: 0.9,
    pose: (u, e, d) => {
      const k = u / d;
      const air = Math.max(0, Math.sin(Math.PI * Math.min(1, (k - 0.15) / 0.7)));
      const crouch = k < 0.15 ? Math.sin((Math.PI * k) / 0.3) : k > 0.85 ? Math.sin((Math.PI * (1 - k)) / 0.3) : 0;
      return { y: -air * 26 + crouch * 6, sq: air * 0.06 - crouch * 0.08, arm: air * 18, head: air * 4 };
    },
  },
  shred: {
    dur: 3.4,
    pose: (u, e) => {
      const b = Math.abs(Math.sin(u * TAU * 2.2));
      return { img: 'shred', y: -e * b * 7, lean: e * (2 + Math.sin(u * TAU * 1.1) * 3), sq: e * (b - 0.5) * 0.04 };
    },
    fx: (u) => {
      if (u < 0.45) return; // once he's taken the shape
      if (Math.random() < 0.35) spark(POSES.shred.hand, 1, 0.9);
      if (Math.random() < 0.06) glyph(POSES.shred.head, Math.random() < 0.5 ? '♪' : '♫', 22);
    },
  },
  present: {
    dur: 2.8,
    pose: (u, e) => ({ img: 'present', y: -e * (6 + Math.sin(u * 2.4) * 3), lean: e * -3 }),
    fx: (u) => u > 0.5 && u < 2.2 && Math.random() < 0.3 && spark(POSES.present.hand, 1, 0.5),
  },
  whisper: {
    dur: 2.6,
    pose: (u, e) => ({ img: 'whisper', y: e * Math.sin(u * 3) * 2, lean: e * (-4 + Math.sin(u * 5) * 0.8), sq: -e * 0.015 }),
    fx: (u) => u > 0.8 && u < 0.86 && glyph(POSES.whisper.hand, 'psst', 15),
  },
  thumbsup: posed('thumbsup', { dur: 2.2, bob: 4, fx: (u) => u < 0.6 && spark(POSES.thumbsup.hand, 2, 0.6) }),
  shrugs: posed('shrugs', { dur: 2.2, bob: 5, rate: 1.4, sq: 0.03 }),
  cackle: posed('cackle', { dur: 2.4, bob: 4, rate: 8, lean: 3, fx: () => Math.random() < 0.06 && glyph(POSES.cackle.mouth, 'HA', 16) }),
  doze: posed('doze', { dur: 6, bob: 2, rate: 0.5, fx: (u) => Math.random() < 0.012 && glyph(POSES.doze.mouth, 'z', 14 + u * 2) }),
  pointup: posed('pointup', { dur: 2.4, bob: 3, fx: () => Math.random() < 0.3 && spark(POSES.pointup.hand, 1, 0.4) }),
  clap: posed('clap', { dur: 2.2, bob: 3, rate: 6, sq: 0.03, fx: (u) => Math.sin(u * TAU * 3) > 0.97 && spark(POSES.clap.hand, 3, 0.8) }),
  horns: posed('horns', { dur: 2.6, bob: 8, rate: 4.8, lean: 2, sq: 0.05, fx: () => Math.random() < 0.2 && spark(POSES.horns.hand, 1, 1) }),
  hello: posed('hello', { dur: 2, bob: 3, rate: 3 }),
  spin: {
    dur: 1.2,
    pose: (u, e, d) => ({ flip: Math.cos((u / d) * TAU), y: -8 * Math.sin((u / d) * Math.PI), hair: 1.8 }),
    fx: () => Math.random() < 0.5 && spark([480, 420], 1),
  },
};
const smooth = (k) => k * k * (3 - 2 * k);
const ease = (u, d) => smooth(clamp(Math.min(u / 0.3, (d - u) / 0.35)));
/** Follow a target at a rate per second (the same feel at any frame rate). */
const follow = (cur, want, rate, dt) => cur + (want - cur) * (1 - Math.exp(-rate * dt));


export function level() {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'big' || v === 'never' ? v : 'often';
  } catch (_) {
    return 'often';
  }
}
export function setLevel(v) {
  try {
    localStorage.setItem(KEY, v);
  } catch (_) {}
  if (v === 'never') hide();
}

// ------------------------------------------------------------------ the rig --
let E = null; // built on first show

function build() {
  const img = (n, cls = '') => h(`img.enc-img${cls}`, { src: `${ART}${n}.webp`, alt: '', draggable: 'false' });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.innerHTML = `
    <filter id="enc-wisp" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence id="enc-wispT" type="fractalNoise" baseFrequency="0.012 0.03" numOctaves="2" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="26" xChannelSelector="R" yChannelSelector="G"/></filter>
    <filter id="enc-hair" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence id="enc-hairT" type="fractalNoise" baseFrequency="0.02 0.05" numOctaves="1" seed="8" result="n"/><feDisplacementMap id="enc-hairD" in="SourceGraphic" in2="n" scale="9" xChannelSelector="R" yChannelSelector="G"/></filter>
    <filter id="enc-smoke" x="-40%" y="-40%" width="180%" height="180%"><feTurbulence id="enc-smokeT" type="fractalNoise" baseFrequency="0.028" numOctaves="3" seed="5" result="n"/><feDisplacementMap id="enc-smokeD" in="SourceGraphic" in2="n" scale="0" xChannelSelector="R" yChannelSelector="G"/></filter>`;
  const arm = h('div.enc-part.enc-arm', null, img('arm'));
  const lid = h('div.enc-lid');
  const head = h('div.enc-part.enc-head', null, img('hair', '.enc-hairimg'), img('face'), img('eyes', '.enc-eyes'), lid);
  const poseImgs = {};
  for (const n of Object.keys(POSES)) {
    const a = h('img.enc-img.enc-pose-top', { alt: '', draggable: 'false', decoding: 'async' });
    const b = h('img.enc-img.enc-pose-wisp', { alt: '', draggable: 'false', decoding: 'async' });
    poseImgs[n] = h('div.enc-pose', { hidden: true }, a, b);
  }
  // the pose pictures (2 MB) load quietly after start, not with him
  setTimeout(() => {
    for (const [n, el] of Object.entries(poseImgs)) for (const im of el.children) im.src = `${ART}pose-${n}.webp`;
  }, 1000);
  const parts = h('div.enc-parts', null, img('tail', '.enc-tailimg'), img('body'), arm, head);
  const rig = h('div.enc-rig', null, parts, ...Object.values(poseImgs));
  const flip = h('div.enc-flip', null, rig);
  const hit = h('div.enc-hit', { title: 'Encore' });
  hit.onclick = () => poke();
  const fig = h('div.enc', { 'aria-hidden': 'true' }, flip, hit);
  fig.style.display = 'none'; // never seen until he's placed (else a flash at the top-left)
  fig.style.opacity = '0';
  const text = h('div.enc-text');
  const opts = h('div.enc-opts');
  const x = h('button.enc-x', { type: 'button', title: 'Not now', 'aria-label': 'Close', html: icon('x') });
  x.onclick = () => hide();
  const bubble = h('div.enc-bubble', { role: 'dialog', 'aria-label': 'Encore' }, x, text, opts);
  const cv = h('canvas.enc-fx');
  document.body.append(svg, cv, fig, bubble);
  E = {
    fig, flip, rig, parts, poseImgs, poseOn: null, arm, head, lid, bubble, text, opts, cv, cx: cv.getContext('2d'),
    smokeD: svg.querySelector('#enc-smokeD'), wispT: svg.querySelector('#enc-wispT'), hairT: svg.querySelector('#enc-hairT'), hairD: svg.querySelector('#enc-hairD'),
    s: { x: 0, y: 0, w: 380, flipped: false, mood: 'calm', aim: null, talking: false, size: 1, hop: 0, shadow: false },
    acts: [], act: null, glyphs: [],
    p: 0, dir: 0, cur: { arm: 0, head: 0, lean: 0, y: 0, sq: 0 }, sparks: [], smoke: [], raf: 0, t0: performance.now(), typing: 0, blink: 0,
  };
  addEventListener('resize', fitCanvas);
  fitCanvas();
  // he never stays while a song plays
  engine.addEventListener('state', () => engine.playing && hide({ force: true }));
  setInterval(dockWatch, 600);
}

function fitCanvas() {
  if (!E) return;
  E.cv.width = innerWidth * devicePixelRatio;
  E.cv.height = innerHeight * devicePixelRatio;
  E.cx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
}

const clamp = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, k) => a + (b - a) * k;
const K = () => E.s.w / SRC_W;
const figH = () => SRC_H * K();

/** Where a point of the art is on screen now. */
function screenOf([ax, ay]) {
  const s = E.s;
  const lx = s.flipped ? SRC_W - ax : ax;
  return [s.x + lx * K(), s.y + ay * K()];
}

/** The arm's turn to point at an element (clamped, so he never twists his arm off). */
function aimAngle() {
  const s = E.s;
  if (!s.aim || !s.aim.isConnected) return null;
  const r = s.aim.getBoundingClientRect();
  const [sx, sy] = screenOf(SHOULDER);
  const want = Math.atan2(r.top + r.height / 2 - sy, r.left + r.width / 2 - sx);
  const base = Math.atan2(FINGER[1] - SHOULDER[1], (s.flipped ? -1 : 1) * (FINGER[0] - SHOULDER[0]));
  let d = ((want - base) * 180) / Math.PI;
  d = ((d + 540) % 360) - 180;
  d = Math.max(-40, Math.min(40, d));
  return s.flipped ? -d : d;
}

/** A swirl of shadow round him: inward as he comes, outward as he goes. */
function stir(n) {
  const [cx, cy] = [E.s.x + E.s.w / 2, E.s.y + figH() * 0.5];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    E.smoke.push({ a, r: E.dir > 0 ? 180 + Math.random() * 160 : 30 + Math.random() * 80, cx, cy, size: 26 + Math.random() * 46, life: 1, spin: 2.2 + Math.random() * 1.6 });
  }
  for (let i = 0; i < n / 2; i++) {
    const a = Math.random() * Math.PI * 2;
    E.sparks.push({ x: cx + Math.cos(a) * 90, y: cy + Math.sin(a) * 120, vx: (Math.random() - 0.5) * 1.2, vy: -0.6 - Math.random() * 1.6, life: 1, r: 1 + Math.random() * 2.2 });
  }
}
function ember() {
  const s = E.s;
  E.sparks.push({ x: s.x + s.w * (0.25 + Math.random() * 0.55), y: s.y + figH() * (0.45 + Math.random() * 0.5), vx: (Math.random() - 0.5) * 0.6, vy: -0.4 - Math.random() * 1.3, life: 1, r: 1 + Math.random() * 2 });
}

function drawFx(dt) {
  const c = E.cx;
  c.clearRect(0, 0, innerWidth, innerHeight);
  // shadow smoke: soft dark blobs spinning round his middle
  E.smoke = E.smoke.filter((m) => (m.life -= dt * (E.dir > 0 ? 0.75 : 0.9)) > 0);
  for (const m of E.smoke) {
    m.a += m.spin * dt;
    m.r = E.dir > 0 ? m.r * (1 - dt * 1.6) : m.r + dt * 220;
    const x = m.cx + Math.cos(m.a) * m.r * 0.8;
    const y = m.cy + Math.sin(m.a) * m.r;
    const g = c.createRadialGradient(x, y, 0, x, y, m.size);
    const al = Math.min(1, m.life * 1.4) * 0.55;
    g.addColorStop(0, `rgba(12,7,3,${al})`);
    g.addColorStop(0.6, `rgba(30,16,6,${al * 0.5})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, m.size, 0, 6.283);
    c.fill();
  }
  E.sparks = E.sparks.filter((p) => (p.life -= dt * 0.8) > 0);
  c.shadowColor = '#ff9a3a';
  c.shadowBlur = 8;
  for (const p of E.sparks) {
    p.x += p.vx + Math.sin(p.y * 0.05) * 0.3;
    p.y += p.vy;
    c.globalAlpha = p.life;
    c.fillStyle = p.life > 0.5 ? '#ffd27a' : '#ff8a2a';
    c.beginPath();
    c.arc(p.x, p.y, p.r * p.life, 0, 6.283);
    c.fill();
  }
  E.glyphs = E.glyphs.filter((g) => (g.life -= dt * 0.55) > 0);
  c.textAlign = 'center';
  for (const g of E.glyphs) {
    g.x += g.vx + Math.sin(g.life * 9) * 0.5;
    g.y += g.vy;
    c.globalAlpha = Math.min(1, g.life * 1.6);
    c.font = `900 ${g.size}px Georgia, serif`;
    c.fillStyle = '#ffc46b';
    c.fillText(g.ch, g.x, g.y);
  }
  c.globalAlpha = 1;
  c.shadowBlur = 0;
}

/** Where his fingertip is in the art now (the arm turns about the shoulder). */
function fingertip() {
  const a = (E.cur.arm * Math.PI) / 180;
  const dx = FINGER[0] - SHOULDER[0];
  const dy = FINGER[1] - SHOULDER[1];
  return [SHOULDER[0] + dx * Math.cos(a) - dy * Math.sin(a), SHOULDER[1] + dx * Math.sin(a) + dy * Math.cos(a)];
}
function spark(at, n = 1, spread = 1) {
  const [x, y] = screenOf(at);
  for (let i = 0; i < n; i++) E.sparks.push({ x: x + (Math.random() - 0.5) * 8, y: y + (Math.random() - 0.5) * 8, vx: (Math.random() - 0.5) * 2 * spread, vy: (-0.3 - Math.random() * 1.4) * spread, life: 1, r: 1 + Math.random() * 2 });
}
function glyph(at, ch, size) {
  const [x, y] = screenOf(at);
  E.glyphs.push({ x, y: y - 10, vx: (Math.random() - 0.3) * 0.8, vy: -0.7 - Math.random() * 0.6, life: 1, ch, size: size * (0.8 + Math.random() * 0.5) });
}

/** The move he's making now, if any: its pose, with its effects given off. */
function actPose(now, rm) {
  if (!E.act && E.acts.length && E.p >= 1) E.act = { name: E.acts.shift(), t0: now };
  if (!E.act) return null;
  const A = ACTS[E.act.name];
  const u = (now - E.act.t0) / 1000;
  if (!A || u >= A.dur) {
    E.act = null;
    return null;
  }
  if (A.fx && !rm) A.fx(u);
  return A.pose(u, ease(u, A.dur), A.dur);
}

/** Make a move (or several, one after another). */
export function act(...names) {
  if (!E) return;
  for (const n of names) if (ACTS[n]) E.acts.push(n);
}

let last = 0;
function frame(now) {
  if (!E) return;
  const s = E.s;
  const dt = Math.min(0.05, (now - (last || now)) / 1000);
  last = now;
  const t = (now - E.t0) / 1000;
  const rm = reduced();
  // the entrance runs p 0→1 (about 1.5 s), the exit 1→0 (about 1.1 s)
  if (E.dir > 0) E.p = Math.min(1, E.p + dt / (rm ? 0.25 : 1.5));
  else if (E.dir < 0) E.p = Math.max(0, E.p - dt / (rm ? 0.2 : 1.1));
  const p = E.p;
  const op = clamp((p - 0.12) / 0.3);
  // black silhouette, then his colours (a shadow cameo stays a silhouette with lit eyes)
  const lit = s.shadow ? Math.min(0.14, clamp((p - 0.62) / 0.33)) : rm ? 1 : clamp((p - 0.62) / 0.33);
  const eyes = s.shadow ? clamp((p - 0.3) / 0.15) * 0.95 : rm ? 0 : clamp((p - 0.3) / 0.15) * (1 - lit);
  const pose = actPose(now, rm) || {};
  const cu = E.cur;
  cu.lean = follow(cu.lean || 0, pose.lean || 0, 14, dt);
  cu.y = follow(cu.y || 0, pose.y || 0, 14, dt);
  // squash and stretch: he breathes, stretches as he hops, squashes as he lands
  const breathe = rm ? 0 : Math.sin(t * 1.9) * 0.012;
  // a whole-body pose: melt into it and back out of it through his smoke
  if (pose.img && !E.poseImgs[pose.img].firstChild.naturalWidth) pose.img = null; // not loaded yet: his usual self
  if (pose.img && pose.img !== E.poseOn && (cu.m || 0) < 0.05) {
    if (E.poseOn) E.poseImgs[E.poseOn].hidden = true;
    E.poseOn = pose.img;
    E.poseImgs[pose.img].hidden = false;
    if (!rm) for (let i = 0; i < 10; i++) spark([480, 420], 1, 1.6);
  }
  cu.m = follow(cu.m || 0, pose.img && pose.img === E.poseOn ? 1 : 0, rm ? 40 : 7, dt);
  if (cu.m < 0.003 && E.poseOn && !pose.img) {
    E.poseImgs[E.poseOn].hidden = true;
    E.poseOn = null;
    cu.m = 0;
  }
  cu.sq = follow(cu.sq || 0, (pose.sq || 0) + breathe + s.hop * 0.06, 12, dt);
  const flipK = pose.flip === undefined ? 1 : pose.flip;
  const dirK = s.flipped ? -1 : 1; // leans go the way he faces
  const disp = rm ? 0 : (1 - clamp((p - 0.15) / 0.55)) * 130 + Math.sin(Math.PI * clamp(E.cur.m || 0)) * 70;
  const twist = rm ? 0 : (1 - clamp(p / 0.7)) * (E.dir > 0 ? -28 : 34);
  const float = rm ? 0 : Math.sin(t * 1.4) * 6;
  const sway = rm ? 0 : Math.sin(t * 0.9) * 1.4;
  s.hop = follow(s.hop, 0, 5, dt);
  if (E.glide) {
    const g = E.glide;
    const k = Math.min(1, (now - g.t0) / 650);
    const e = k * k * (3 - 2 * k);
    s.x = lerp(g.fx, g.tx, e);
    s.y = lerp(g.fy, g.ty, e) - Math.sin(Math.PI * k) * 30;
    s.w = lerp(g.fw, g.tw, e);
    if (!rm && Math.random() < 0.6) spark([480, 600], 1, 0.5); // a trail of embers behind him
    if (k >= 1) E.glide = null;
  }
  if (s.docked) placeHome();
  const fig = E.fig;
  fig.style.width = `${s.w}px`;
  fig.style.height = `${figH()}px`;
  fig.style.left = `${s.x}px`;
  fig.style.top = `${s.y}px`;
  fig.style.opacity = String(op);
  fig.style.transform = `translateY(${(float - s.hop * 40 + cu.y + (1 - p) * (E.dir > 0 ? 24 : -40)).toFixed(2)}px) rotate(${(sway + twist + cu.lean * -dirK).toFixed(2)}deg) scale(${((0.8 + 0.2 * p) * (1 - cu.sq * 0.5)).toFixed(4)}, ${((0.8 + 0.2 * p) * (1 + cu.sq)).toFixed(4)})`;
  fig.style.filter = disp > 0.5 ? `url(#enc-smoke) blur(${(1 - p) * 2.5}px)` : '';
  E.smokeD.setAttribute('scale', disp.toFixed(1));
  E.rig.style.setProperty('--lit', lit.toFixed(3));
  E.parts.style.opacity = (1 - (E.cur.m || 0)).toFixed(3);
  if (E.poseOn) E.poseImgs[E.poseOn].style.opacity = (E.cur.m || 0).toFixed(3);
  E.rig.style.setProperty('--eyes', eyes.toFixed(3));
  E.rig.style.transform = `scale(${K()})`;
  E.flip.style.transform = `scaleX(${(s.flipped ? -1 : 1) * (Math.abs(flipK) < 0.04 ? 0.04 * Math.sign(flipK || 1) : flipK)})`;
  if (!rm) {
    E.wispT.setAttribute('baseFrequency', `${(0.012 + Math.sin(t * 0.7) * 0.003).toFixed(4)} ${(0.03 + Math.sin(t * 0.5) * 0.008).toFixed(4)}`);
    E.hairT.setAttribute('baseFrequency', `${(0.02 + Math.sin(t * 0.9) * 0.004).toFixed(4)} ${(0.05 + Math.cos(t * 0.6) * 0.01).toFixed(4)}`);
    E.hairD.setAttribute('scale', String(Math.round(9 * (pose.hair || 1))));
  }
  // arm: points, talks with his hand, or hangs when it went badly
  const aim = aimAngle();
  let armWant = aim !== null ? aim + Math.sin(t * 3) * 1.5 : s.mood === 'low' ? 14 + Math.sin(t * 1.2) * 2 : Math.sin(t * 1.7) * 3 + (s.talking ? Math.sin(t * 7) * 4 : 0);
  if (pose.arm !== undefined) armWant = pose.arm + (aim !== null ? aim * 0.3 : 0);
  E.cur.arm = follow(E.cur.arm, armWant, pose.arm !== undefined ? 16 : 6, dt);
  E.arm.style.transform = `rotate(${E.cur.arm.toFixed(2)}deg)`;
  let headWant = s.mood === 'low' ? -7 + Math.sin(t * 1.1) : s.mood === 'great' ? Math.sin(t * 6) * 4 : (s.talking ? Math.sin(t * 9) * 2.5 : 0) + Math.sin(t * 1.1) * 2;
  if (pose.head !== undefined) headWant = pose.head;
  E.cur.head = follow(E.cur.head, headWant, pose.head !== undefined ? 18 : 8, dt);
  E.head.style.transform = `rotate(${E.cur.head.toFixed(2)}deg)`;
  fig.classList.toggle('glow', lit > 0.9 && (s.talking || s.mood === 'great'));
  // blink now and then
  if (now > E.blink) {
    E.blink = now + 2200 + Math.random() * 3800;
    E.lid.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }], { duration: 160 });
  }
  if (!rm && p > 0.6 && E.dir >= 0 && Math.random() < (s.mood === 'great' ? 0.35 : 0.06)) ember();
  if (!rm) drawFx(dt);
  placeBubble();
  if (E.dir < 0 && p === 0 && E.pending) {
    const next = E.pending;
    E.pending = null;
    E.dir = 0;
    showNow(next);
  }
  // gone: stop drawing altogether
  if (E.dir < 0 && p === 0 && !E.smoke.length && !E.sparks.length && !E.glyphs.length) {
    if (!E.s.docked) E.homeAt = Date.now() + 1400; // then back home (dockWatch)
    E.dir = 0;
    fig.style.display = 'none';
    E.cx.clearRect(0, 0, innerWidth, innerHeight);
    E.raf = 0;
    return;
  }
  E.raf = requestAnimationFrame(frame);
}

function placeBubble() {
  const b = E.bubble;
  if (!b.classList.contains('show')) return;
  const [mx, my] = screenOf(E.poseOn && (E.cur.m || 0) > 0.5 ? POSES[E.poseOn].mouth : MOUTH);
  const bw = b.offsetWidth;
  const bh = b.offsetHeight;
  let left = Math.max(8, Math.min(innerWidth - bw - 8, E.s.flipped ? mx - 46 : mx - bw + 46));
  let top = Math.max(8, my - bh - 34);
  let below = false;
  // never over what he's pointing at: try his other side, then under his head
  const aim = E.s.aim && E.s.aim.isConnected ? E.s.aim.getBoundingClientRect() : null;
  const hits = (l, t) => aim && l < aim.right + 6 && l + bw > aim.left - 6 && t < aim.bottom + 6 && t + bh > aim.top - 6;
  if (hits(left, top)) {
    const other = Math.max(8, Math.min(innerWidth - bw - 8, E.s.flipped ? mx - bw + 46 : mx - 46));
    if (!hits(other, top)) left = other;
    else {
      top = Math.min(innerHeight - bh - 8, my + 60);
      below = true;
      if (hits(left, top) && !hits(other, top)) left = other;
    }
  }
  // eased and on whole pixels, so the text stays crisp and still while he floats
  const at = E.bubbleAt || { x: left, y: top };
  at.x += (left - at.x) * 0.25;
  at.y += (top - at.y) * 0.25;
  if (Math.abs(left - at.x) < 0.5) at.x = left;
  if (Math.abs(top - at.y) < 0.5) at.y = top;
  E.bubbleAt = at;
  b.style.left = `${Math.round(at.x)}px`;
  b.style.top = `${Math.round(at.y)}px`;
  b.classList.toggle('right', left + bw / 2 > mx); // the tail on the side nearest his mouth
  b.classList.toggle('below', below);
}

function say(html, options, hold) {
  const my = ++E.typing;
  const b = E.bubble;
  E.s.talking = true;
  // The whole line and its buttons are laid out first (hidden), then the letters fade in:
  // the bubble keeps one size from the start, so nothing shifts or jitters while he talks.
  E.text.innerHTML = html;
  const chars = [];
  const walk = (node) => {
    for (const n of [...node.childNodes]) {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        for (const word of n.textContent.split(/(\s+)/)) {
          if (!word) continue;
          if (/^\s+$/.test(word)) {
            frag.append(word);
            continue;
          }
          const w = h('span.enc-w'); // a word never breaks across lines
          for (const ch of word) {
            const c = h('span.enc-c', { text: ch });
            w.append(c);
            chars.push(c);
          }
          frag.append(w);
        }
        n.replaceWith(frag);
      } else walk(n);
    }
  };
  walk(E.text);
  E.opts.innerHTML = '';
  const btns = options.map((o) => {
    const btn = h(`button${o.alt ? '.alt' : ''}`, { type: 'button', text: o.label });
    btn.onclick = () => {
      if (o.cheer) cheer();
      const r = o.go && o.go();
      if (!o.stay) hide();
      return r;
    };
    E.opts.append(btn);
    return btn;
  });
  const done = () => {
    E.s.talking = false;
    btns.forEach((btn, j) => setTimeout(() => my === E.typing && btn.classList.add('in'), 70 * j));
    // the user (2026-12-04): nothing of his should need closing. Every line goes by itself after a
    // reading pause (longer with buttons, to choose), then he goes a few seconds later. Not while
    // the pointer is on him or his bubble, and not during the App tour.
    const wait = hold || Math.min(14000, 2600 + chars.length * 45 + (btns.length ? 4000 : 0));
    const hovered = () => !!(E.bubble.matches(':hover') || (E.fig && E.fig.matches(':hover')));
    const away = () => {
      if (my !== E.typing) return;
      if (hovered() || (touring && !hold)) return setTimeout(away, 1500);
      if (hold) return hide();
      E.typing++;
      E.bubble.classList.remove('show');
      E.s.talking = false;
      const after = E.typing;
      setTimeout(() => after === E.typing && !hovered() && hide(), 3000);
    };
    setTimeout(away, wait);
  };
  let i = 0;
  const step = () => {
    if (my !== E.typing) return;
    if (reduced()) i = chars.length;
    for (let k = 0; k < 2 && i < chars.length; k++) chars[i++].classList.add('on');
    if (i >= chars.length) return done();
    setTimeout(step, 24);
  };
  E.bubbleAt = null; // placed fresh, then eased
  // the bubble waits until he has taken shape
  setTimeout(() => {
    if (my !== E.typing) return;
    b.classList.add('show');
    step();
  }, reduced() || E.p > 0.9 ? 0 : 900);
}

export function cheer() {
  if (!E) return;
  E.s.mood = 'great';
  E.s.hop = 1;
  for (let i = 0; i < 24; i++) ember();
}

/**
 * Bring him in. near: an element (he stands beside it, on the side with room) or { x, y }
 * (his top-left). aim: an element to point at. text: one short line (<em> for the bright bits).
 * options: [{ label, go, alt, cheer, stay }]. hold: ms before he goes by himself.
 */
export function show(args = {}) {
  // force: asked for (the App tour), so he comes even when switched off
  if ((level() === 'never' && !args.force) || engine.playing) return false;
  if (!E) build();
  // he's at home (or on his way somewhere): he swirls out of there and in here
  if ((E.s.docked && E.p > 0) || E.dir < 0) {
    E.s.docked = false;
    E.pending = args;
    E.typing++;
    E.bubble.classList.remove('show');
    if (E.dir >= 0) {
      E.dir = -1;
      stir(reduced() ? 0 : 30);
    }
    if (!E.raf) E.raf = requestAnimationFrame(frame);
    return true;
  }
  E.s.docked = false;
  return showNow(args);
}

function showNow({ near = null, aim = null, text = '', options = [], mood = 'calm', size = 1, hold = 0, acts = [], shadow = false, peek = null } = {}) {
  const s = E.s;
  // already out: he glides to the new spot instead of vanishing and reappearing
  const from = E.dir > 0 && E.p >= 1 && !s.docked ? { x: s.x, y: s.y, w: s.w, flipped: s.flipped } : null;
  s.w = Math.round(380 * size);
  const fh = figH();
  if (near && near.getBoundingClientRect) {
    const r = near.getBoundingClientRect();
    const roomRight = innerWidth - r.right;
    if (roomRight > s.w * 0.8) {
      s.x = Math.min(innerWidth - s.w - 8, r.right + 12);
      s.flipped = false; // he points left, back at it
    } else {
      s.x = Math.max(8, r.left - s.w - 12);
      s.flipped = true;
    }
    s.y = Math.max(text ? 150 : 40, Math.min(innerHeight - fh - 8, r.top + r.height / 2 - fh * 0.45)); // room above for his bubble
  } else if (near) {
    s.x = near.x;
    s.y = near.y;
  } else if (peek) {
    // a cameo at the edge: half out of the screen, looking in
    if (peek === 'bottom') {
      s.x = innerWidth * (0.45 + Math.random() * 0.3);
      s.y = innerHeight - fh * 0.62;
      s.flipped = false;
    } else if (peek === 'left') {
      s.x = -s.w * 0.18;
      s.y = innerHeight * 0.3 + Math.random() * (innerHeight * 0.6 - fh * 0.5);
      s.flipped = true;
    } else if (peek === 'right') {
      s.x = innerWidth - s.w * 0.72;
      s.y = innerHeight * 0.25 + Math.random() * Math.max(0, innerHeight * 0.65 - fh * 0.6);
      s.flipped = false;
    } else {
      s.x = innerWidth - s.w - 20;
      s.y = innerHeight - fh - 30;
      s.flipped = false;
    }
  }
  if (aim) {
    const r = aim.getBoundingClientRect();
    s.flipped = r.left + r.width / 2 > s.x + s.w * 0.5;
  }
  s.aim = aim;
  s.mood = mood;
  s.shadow = !!shadow;
  E.acts = acts.filter((n) => ACTS[n]);
  E.act = null;
  s.hop = mood === 'great' ? 1 : 0;
  if (from && !reduced()) {
    E.glide = { fx: from.x, fy: from.y, fw: from.w, tx: s.x, ty: s.y, tw: s.w, t0: performance.now() };
    s.x = from.x;
    s.y = from.y;
    s.w = from.w;
  }
  if (s.docked) placeHome(); // going home: the swirl is where his home is, not the top corner
  const coming = E.dir <= 0 && E.p < 1;
  E.dir = 1;
  if (coming) {
    // placed before he's shown, so nothing of him appears anywhere but here
    E.fig.style.left = `${s.x}px`;
    E.fig.style.top = `${s.y}px`;
    E.fig.style.width = `${s.w}px`;
    E.fig.style.height = `${figH()}px`;
    E.rig.style.transform = `scale(${K()})`;
    E.fig.style.display = '';
    stir(reduced() ? 0 : 46);
  }
  if (!E.raf) {
    last = 0;
    E.raf = requestAnimationFrame(frame);
  }
  if (text) say(text, options, hold);
  else {
    E.typing++;
    E.bubble.classList.remove('show');
    if (hold) {
      const my = E.typing;
      setTimeout(() => my === E.typing && hide(), hold);
    }
  }
  return true;
}

// a poke: he does something and says something
const QUIPS = ['Encore! Encore!', 'Careful, I bite. Only on the off-beat.', 'One more song. Then one more.', 'Louder.', 'I was a power chord once.', 'Shadows have the best tone.', 'You rang?', 'Tune up. I’ll wait.', 'Every song deserves an encore.', 'Ha! That tickles.'];
let lastQuip = -1;
function poke() {
  lastPoke = Date.now();
  if (!E || E.dir < 0) return;
  if (E.s.docked && guideOpen()) {
    E.acts = [['laugh', 'spin', 'headbang', 'fistpump', 'sing', 'conduct', 'windmill', 'dance', 'hop', 'shred', 'present', 'cackle', 'horns', 'clap'][Math.floor(Math.random() * 14)]];
    E.act = null;
    return;
  }
  if (E.s.docked) return whatNow();
  const picks = ['laugh', 'spin', 'headbang', 'wave', 'fistpump', 'sing', 'conduct', 'windmill', 'dance', 'hop', 'wink', 'shred', 'present', 'whisper', 'cackle', 'cackle', 'horns', 'thumbsup', 'clap', 'shrugs'];
  const pick = picks[Math.floor(Math.random() * picks.length)];
  let i = Math.floor(Math.random() * QUIPS.length);
  if (i === lastQuip) i = (i + 1) % QUIPS.length;
  lastQuip = i;
  E.acts = [pick];
  E.act = null;
  say(QUIPS[i], [], 3600);
}

export function hide({ force = false } = {}) {
  if (!E) return;
  // at home in the menu he stays: only the bubble goes
  if (E.s.docked && !force) {
    E.typing++;
    E.bubble.classList.remove('show');
    E.s.talking = false;
    E.s.aim = null;
    return;
  }
  E.pending = null;
  if (E.dir < 0 || (E.dir === 0 && E.p === 0)) return;
  window.dispatchEvent(new Event('encore-hide'));
  E.acts = [];
  E.act = null;
  E.typing++;
  E.bubble.classList.remove('show');
  E.s.talking = false;
  E.s.aim = null;
  E.dir = -1;
  stir(reduced() ? 0 : 34);
  if (!E.raf) E.raf = requestAnimationFrame(frame);
}

// ----------------------------------------------------------- where he shows --
/**
 * What's new: after an update he gives a short tour of each new thing, once. He points at it
 * where it's on screen (at: a selector), or says it from home; `open` adds a Show me that
 * goes there. Add an entry here with every release that brings something new (keep only
 * the last release or two, so a fresh install isn't toured through history).
 */
export const FEATURES = [
  { id: '4.66-looproad', at: '.nav-section[data-page="drums"]', acts: ['present'], open: 'drums', text: 'Record a beat on the <em>Drums</em> page and it rolls down a <em>little highway</em> of its own, round and round. Like the bassist, but on time.' },
  { id: '4.66-glow', at: '.nav-section[data-page="songs"]', acts: ['present'], open: 'songs', text: 'The <em>lyrics</em> glow again, letter by letter, as they’re sung. Liked the line better? <em>Lyrics light up</em>, in Sound & settings on the highway.' },
  { id: '4.66-sheet', at: '.nav-section[data-page="wind"]', acts: ['conduct'], open: 'wind', text: 'The <em>ocarina’s</em> music bar reads like real music now. Dots and lines not your thing? Switch it to <em>Buttons</em> or <em>Letters</em>, right there on the bar.' },
  { id: '4.65-drums', at: '.nav-section[data-page="drums"]', acts: ['present'], open: 'drums', text: '<em>Drums</em>! Press the drum on any song and play it on the <em>highway</em>, on an electronic kit, your computer keys, or as air drums in the Quest headset. Set up your kit and freestyle on the new <em>Drums</em> page.' },
  { id: '4.65-charts', at: '.nav-section[data-page="drums"]', acts: ['present'], open: 'drums', text: 'Real <em>drum charts</em>, made by players! Press <em>Get drum charts</em> on the Drums page: everything, a few bands or a batch. They’re yours for good.' },
  { id: '4.65-ocarina', at: '.nav-section[data-page="wind"]', acts: ['present'], open: 'wind', text: 'Got an <em>ocarina</em> gathering dust? It has a home now, under <em>Wind instruments</em> on the left. It <em>listens</em>, shows your fingers live, and waits for you note by note. Know a Zelda song by heart? <em>Just play</em> it and see what happens. Bring an umbrella.' },
  { id: '4.64-questapp', acts: ['present'], text: 'Got a <em>Quest 3</em>? Stagehand has its own <em>app</em> for it now. Settings, Quest headset, <em>Put it on my Quest</em>: one cable, one time. After that it finds this computer by itself. If I’m not open, it tells you to wake me.' },
  { id: '4.63.1-vrbar', acts: ['present'], text: 'At the piano in the <em>headset</em>, look down: a <em>tool bar at your waist</em>. Tap Pause and it pauses. Tap <em>Move</em> and nudge the notes onto your keys while the song plays. Lost? <em>Recalibrate</em>.' },
  { id: '4.63.1-match', acts: ['conduct'], text: 'Is the music <em>out of step</em> with your piano? Open the <em>Mixer</em> and press <em>Match</em>: press any key with each beat, and the notes wait for those speakers from then on. <em>Piano louder</em> is there too, and both are under Sound on the headset’s tool bar.' },
  { id: '4.63.1-vrflat', acts: ['conduct'], text: 'The falling notes in the <em>headset</em> lie down now, nearly <em>flat</em>, and take their time. Too lazy or too keen? The menu’s Piano page has <em>Coming at you</em>: slow, normal, fast.' },
  { id: '4.63-vrfind', acts: ['present'], text: 'In the <em>headset</em>: a proper <em>Search</em>, with real keys. Typos welcome, sheet music included. Then press the <em>▶</em> beside a song and it just plays. No soundcheck, no paperwork.' },
  { id: '4.63-vrback', acts: ['conduct'], text: 'Take the <em>headset</em> off, walk away, get a sandwich. Come back and there’s one button: <em>Keep playing</em>. Same song, same second. The sandwich is optional.' },
  { id: '4.62-ghost', acts: ['conduct'], text: 'Your piano parts are written by a <em>ghost</em> now, and you can watch him work. Better: open the arrow beside <em>Watch</em> and pick <em>Watch the ghost play</em>. All bones, perfect timing.' },
  { id: '4.62-saved', acts: ['present'], text: 'A piano part is written <em>once</em>. After that it opens straight away, even after a restart. Don’t like it? <em>Regenerate</em>. He’s dead, he’s got time.' },
  { id: '4.62-pick', at: '.pick', acts: ['present'], text: 'One button says what you play: <em>guitar, bass or piano</em>. Vocals have a switch of their own. Pick once and it sticks, everywhere.' },
  { id: '4.62-mixer', acts: ['present'], text: 'While you play, press the speaker at the top for the <em>mixer</em>: the song and your piano, each with its own volume and its own speakers. And a Test button, so you stop guessing.' },
  { id: '4.62-vrpiano', acts: ['present'], text: 'In the <em>headset</em>, your piano finally stays put: press your lowest key, then your highest, and <em>lock it</em>. Lean, turn, headbang: the notes stay on the keys.' },
  { id: '4.62-vrhandles', acts: ['present'], text: 'Notes beside your keys in the <em>headset</em>? Pinch a glowing ball and <em>pull the keyboard onto yours</em>. The buttons come to you now, too. No more stretching like it’s leg day.' },
  { id: '4.62-vrmenus', acts: ['present'], text: 'Menu in your face in the <em>headset</em>? Pinch the bar under it, <em>drag it where you like</em>, let go. It remembers. Unlike the bassist.' },
  { id: '4.62-words', acts: ['sing'], text: 'Lyrics early or late on some song? <em>Words timing</em>, in the play screen’s settings, nudges them until they land.' },
  { id: '4.61-sheets', at: '.nav-section[data-page="piano"]', acts: ['present'], open: 'piano', text: 'The <em>Piano</em> page is a music library now: 601 free pieces by the original rock stars, mostly too dead to sue. Don’t know them by name? You know the tune: press <em>Listen</em>. Got a MIDI or MusicXML file? <em>Drop it on the window</em>.' },
  { id: '4.61-pianist', acts: ['conduct'], text: 'The pianist sobered up. It follows the <em>band</em> now, not the singer (rookie mistake), and it stopped sitting on five keys at once. It shows off while it works, too: watch the screen.' },
  { id: '4.61-dials', acts: ['present'], text: 'Three little dials on the piano: how loud, the <em>lows</em> and the <em>highs</em>. Turn them mid-song, like a roadie with opinions.' },
  { id: '4.61-hits', acts: ['cackle'], text: 'Hit a note and the strings <em>light up</em>, right where you’re looking. Half a ring on top: you rushed. Half below: you dragged. And float the mouse to the right edge: the volumes come out for an encore.' },
  { id: '4.61-lyrics', acts: ['sing'], text: 'The lyrics finally got a lighting budget: big, and each word <em>catches fire</em> as it’s sung. Three lights count you in, so there’s no excuse.' },
  { id: '4.61-vr', acts: ['present'], text: 'In the <em>headset</em>: the new lyrics, hits you can see, the sheet music, and a piano trail that comes in low and mean instead of falling on your head.' },
  { id: '4.61-cf', at: '#search', acts: ['present'], text: 'Searching for a song you don’t have? <em>CustomsForge</em> is right there in the list now.' },
  { id: '4.60-coach', at: '.nav-section[data-page="coach"]', acts: ['conduct'], text: 'The <em>Coach</em> is all new. It tells you what to do next and why, with a path of 55 lessons and a dial for every skill. And it <em>listens</em> now: bends, vibrato, palm mutes. No more passing a bend lesson without bending.' },
  { id: '4.60-fresh', at: '.nav-section[data-page="coach"]', acts: ['present'], text: 'Never run out of practice: in <em>Coach › Skills</em>, press <em>Fresh drill</em> for one made on the spot, or <em>From my songs</em> to learn the best bends or slides out of your own songs, slowly.' },
  { id: '4.60-vibrato', acts: ['sing'], text: 'Vibrato on the highway is now a string of <em>beads</em>: push the string once for every bead. Fat beads mean wide. They turn gold while yours is going.' },
];
const FSEEN = 'stagehand.encoreFeatures';
function seenSet() {
  try {
    return new Set(JSON.parse(localStorage.getItem(FSEEN) || '[]'));
  } catch (_) {
    return new Set();
  }
}
function markSeen(id) {
  const s2 = seenSet();
  s2.add(id);
  try {
    localStorage.setItem(FSEEN, JSON.stringify([...s2]));
  } catch (_) {}
}
const visible = (sel) => {
  const el = sel && document.querySelector(sel);
  return el && el.getClientRects().length ? el : null;
};

/** The tour of what's new (all: every entry, asked for from "What now?"). True when it starts. */
export function news({ all = false, only = null } = {}) {
  if (level() === 'never' || engine.playing || guideOpen() || touring || windowOpen()) return false;
  const seen = seenSet();
  const list = only || FEATURES.filter((f) => all || !seen.has(f.id));
  if (!list.length) return false;
  const go = (page) => import('./store.js').then((st) => st.setPage(page));
  if (!all) {
    // after an update: one quiet line from home, once. Seen as soon as he's said it, so he
    // never brings it up again at the next start; the tour is there under What now › What's new.
    const n = list.length;
    const said = moment({
      text: n > 1 ? `<em>${n} new things</em> since last time.` : 'Something <em>new</em> since last time.',
      acts: ['whisper'],
      options: [{ label: 'Show me', stay: true, cheer: true, go: () => news({ all: true, only: list }) }, { label: 'Later', alt: true }],
    });
    if (said) list.forEach((f) => markSeen(f.id));
    return said;
  }
  const step = (i) => {
    const f = list[i];
    if (!f) return;
    markSeen(f.id);
    const last = i === list.length - 1;
    const count = list.length > 1 ? ` <small>${i + 1}/${list.length}</small>` : '';
    const options = [];
    if (f.open) options.push({ label: 'Show me', cheer: true, go: () => go(f.open) });
    if (f.run) options.push({ label: 'Show me', cheer: true, go: f.run });
    options.push(last ? { label: 'Got it', alt: !!(f.open || f.run) } : { label: 'Next', stay: true, alt: !!(f.open || f.run), go: () => step(i + 1) });
    if (!last) options.push({ label: 'Skip', alt: true, go: () => list.slice(i + 1).forEach((x) => markSeen(x.id)) });
    const el = visible(f.at);
    const text = f.text + count;
    if (el) show({ near: el, aim: el, text, acts: f.acts || ['nod'], options });
    else if (E && E.s.docked && E.p > 0.5) moment({ text, acts: f.acts || ['nod'], options });
    else show({ peek: 'corner', size: 0.75, text, acts: f.acts || ['nod'], options });
  };
  step(0);
  return true;
}

/** The Coach page, once a day: the plan, pointing at it. */
export function coachHello(target, minutes, start) {
  if (touring) return;
  const day = `stagehand.encoreCoach.${new Date().toDateString()}`;
  try {
    if (localStorage.getItem(day)) return;
  } catch (_) {}
  const shown = show({
    near: target,
    aim: target,
    size: 0.8,
    acts: ['beckon'],
    text: `Tonight: <em>${minutes} minutes</em>. Start with number one.`,
    options: [{ label: 'Let’s go', cheer: true, go: start }, { label: 'Later', alt: true }],
  });
  // marked only once he's really said it (he waits while a window is open, a song plays…)
  if (shown)
    try {
      localStorage.setItem(day, '1');
    } catch (_) {}
}

/**
 * The score card: how it went, the section that got away, and a button to loop it.
 * Often: after every scored song; big moments only: a new best or a mastered song.
 */
export function afterSong({ card, acc, prev, notes, weakest, onRepeat, speed = 1 }) {
  const lv = level();
  if (lv === 'never' || !card || notes < 30 || touring) return;
  const pct = Math.round(acc * 100);
  // a best and mastering only count at full speed (as the Coach and Songs count them)
  const full = speed >= 0.999;
  const best = full && (prev === null || prev === undefined ? notes >= 20 : acc > prev + 0.005);
  const mastered = full && acc >= 0.9 && (prev === null || prev === undefined || prev < 0.9);
  if (lv === 'big' && !best && !mastered) return;
  const w = weakest && weakest.acc < 0.9 ? weakest : null;
  const bar = w ? [...card.querySelectorAll('.hw-card-bar')].find((b) => (b.title || '').startsWith(`${esc(w.label)}:`)) : null;
  let text;
  let mood = 'calm';
  if (mastered) (text = `<em>${pct}%!</em> That’s mastered.${w ? ` Only <em>${esc(w.label)}</em> got away.` : ''}`), (mood = 'great');
  else if (best && prev !== null && prev !== undefined) (text = `<em>${pct}%</em>, your best yet.${w ? ` <em>${esc(w.label)}</em> is next.` : ''}`), (mood = 'great');
  else if (acc < 0.6) (text = w ? `Rough one. <em>${esc(w.label)}</em> bit back. Loop it slower?` : 'Rough one. Again?'), (mood = 'low');
  else text = w ? `<em>${pct}%</em>. <em>${esc(w.label)}</em> is costing you.` : `<em>${pct}%</em>. Clean all the way.`;
  const options = w ? [{ label: `Loop ${esc(w.label)}`, cheer: mood !== 'low', go: onRepeat }, { label: 'Not now', alt: true }] : [{ label: 'Nice', alt: true }];
  const acts = mastered ? ['present', 'shred', 'horns'] : mood === 'great' ? [['shred', 'clap', 'fistpump'][Math.floor(Math.random() * 3)]] : mood === 'low' ? ['shrugs'] : ['thumbsup'];
  setTimeout(() => !card.hidden && show({ near: card, aim: bar || card, text, options, mood, size: 0.85, acts }), 500);
}

/** Settings › Display: how often he shows. */
export function settingsSection() {
  const box = h('div.disp-sec', null, h('h3', { text: 'Encore' }), h('p.disp-sub', { text: 'Your shadow maestro: after songs, new things and your Coach. Never while you play.' }));
  const seg = h('div.disp-seg', { role: 'group', 'aria-label': 'How often Encore shows' });
  const draw = () => {
    seg.innerHTML = '';
    for (const [v, label] of [['often', 'After every song'], ['big', 'Just the big moments'], ['never', 'Never']]) {
      const b = h('button', { type: 'button', text: label, 'aria-pressed': String(level() === v) });
      b.onclick = () => {
        setLevel(v);
        draw();
      };
      seg.append(b);
    }
  };
  draw();
  const tryIt = h('button.btn.soft', { type: 'button', text: 'Say hello' });
  tryIt.onclick = () => show({ near: tryIt, text: 'Encore, at your service. Click me any time.', options: [{ label: 'Hi', cheer: true }], acts: ['wave', 'laugh'] });
  box.append(seg, h('div.disp-range', null, tryIt));
  return box;
}

// ------------------------------------------------------------------ cameos --
/**
 * Now and then, when a page opens, he turns up somewhere on it like a picture come to life:
 * at an edge or in a corner, sometimes only a shadow with glowing eyes, with a line and a move,
 * then he's gone. Only on "After every song", not with Less decoration, never while playing,
 * at most once every 8 minutes. Click him for more.
 */
const SAYINGS = {
  songs: [['Pick one. Any one. Not that one. Kidding.', 'conduct'], ['Every legend started with a song like this.', 'nod'], ['Double-click. I dare you.', 'beckon'], ['So many songs. So little calluses.', 'laugh']],
  play: [['No chart. No rules. Just volume.', 'headbang'], ['Loop it. Layer it. Own it.', 'conduct'], ['The drums never get tired. Unlike drummers.', 'laugh'], ['Sing it like you mean it.', 'sing']],
  tones: [['Tone is in the fingers. And the fuzz.', 'headbang'], ['More gain? Always more gain.', 'laugh'], ['Turn every knob. Then turn it back.', 'shrug']],
  gear: [['Go on, touch the knobs. They don’t bite.', 'beckon'], ['Every amp has a secret.', 'nod'], ['That one goes to eleven.', 'fistpump']],
  progress: [['Look how far you’ve come.', 'bow'], ['Streaks are made one evening at a time.', 'nod'], ['Every hour counts. I counted.', 'conduct']],
  coach: [['Small fixes. Big encores.', 'conduct']],
  ocarina: [['Hey! Listen! Sorry. Had to.', 'beckon'], ['Blow gently. The neighbours are Gorons.', 'laugh']],
  discover: [['Your next obsession is out there.', 'beckon'], ['Dig deeper. The good stuff’s in the B-sides.', 'spin']],
  greenroom: [['Backstage. Mind the cables.', 'wave'], ['Show them what you’ve got.', 'fistpump']],
};
const PLACES = ['peek-right', 'peek-bottom', 'corner', 'peek-left'];
let lastCameo = 0;
const lastLine = {};
export function ambient(page) {
  // the Ocarina page is all hands: if he's out and about as it opens, he steps off
  if (page === 'ocarina' && E && !E.s.docked && E.dir > 0 && !touring) hide();
  const lines = SAYINGS[page];
  if (!lines || level() !== 'often' || engine.playing || guideOpen() || touring || windowOpen()) return;
  if (document.documentElement.dataset.decoration === 'reduced') return;
  if (E && E.dir > 0 && !E.s.docked) return; // already out and about
  const now = Date.now();
  if (now - lastCameo < 8 * 60 * 1000 || Math.random() > 0.4) return;
  lastCameo = now;
  let i = Math.floor(Math.random() * lines.length);
  if (lines.length > 1 && i === lastLine[page]) i = (i + 1) % lines.length;
  lastLine[page] = i;
  const [text, move] = lines[i];
  const place = PLACES[Math.floor(Math.random() * PLACES.length)];
  setTimeout(() => {
    if (engine.playing || (E && E.dir > 0 && !E.s.docked)) return;
    if (E && E.s.docked && E.p > 0.5 && Math.random() < 0.6) return moment({ text, acts: [move], hold: 5000 });
    if (onOcarina()) return; // never over the hands
    show({ peek: place.replace('peek-', ''), size: 0.7, text, acts: [move], hold: 6500, shadow: Math.random() < 0.35 });
  }, 1600);
}

// -------------------------------------------------------------------- home --
/**
 * His home: the bottom of the left menu (.enc-home, made by sidebar.js). He sits there,
 * small and alive, does a move now and then, says the odd line, and leaves from there
 * (and comes back there) for everything else. Not on the song screen or while a song plays.
 */
const guideOpen = () => !!document.querySelector('.gs-enc-home');
// a window open (Settings, a lesson sheet…): his own pop-ups wait
const windowOpen = () => !!document.querySelector('.modal-backdrop');
const onOcarina = () => !!document.getElementById('app')?.classList.contains('page-ocarina');
// 4.37: while the App tour runs, nothing else of his interrupts it
let touring = false;
export function setTouring(v) {
  touring = !!v;
}
/** Point at another element (the tour, when the menu redraws under him). */
export function aimAt(el) {
  if (E && el) E.s.aim = el;
}
function homeEl() {
  return document.querySelector('.gs-enc-home') || document.querySelector('.enc-home');
}
function homeSlot() {
  const el = homeEl();
  if (!el || !el.getClientRects().length) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 60 || r.height < 60 || r.bottom > innerHeight + 4 || r.top < 0) return null;
  return r;
}
function placeHome() {
  const r = homeSlot();
  if (!r) return;
  const s = E.s;
  s.w = Math.round(Math.min(r.width - 8, 175));
  s.x = r.left + (r.width - s.w) / 2;
  s.y = r.bottom - figH() - 2;
}
let idleAt = 0;
let lastPoke = Date.now();
function dockWatch() {
  if (!E) return;
  const s = E.s;
  const can = level() !== 'never' && !engine.playing && !document.body.classList.contains('page-now') && !document.getElementById('app')?.classList.contains('page-now') && !!homeSlot();
  if (s.docked) {
    // his home moved (the guide opened or closed): out of the old place, into the new one
    if (can && E.homeEl && homeEl() !== E.homeEl && E.p > 0 && E.dir >= 0) return hide({ force: true });
    if (!can && E.dir >= 0 && E.p > 0) hide({ force: true });
    else if (can && E.dir === 0 && E.p === 0) goHome();
    else if (can && E.p >= 1 && !E.act && !E.acts.length && !s.talking && Date.now() > idleAt) {
      // a little something now and then: rarely, and only small moves (the user: he swapped
      // animations too much). Whole-body poses are kept for real moments: a best, a poke, hello.
      idleAt = Date.now() + 60000 + Math.random() * 60000;
      const moves = ['nod', 'wink', 'think', 'wave', 'nod', 'wink'];
      // left alone a while, he nods off
      if (Date.now() - lastPoke > 4 * 60 * 1000 && Math.random() < 0.5) return act('doze');
      act(moves[Math.floor(Math.random() * moves.length)]);
    }
    return;
  }
  if (can && guideOpen() && E.dir > 0 && !E.pending) return hide({ force: true });
  // back from an outing
  if (can && (E.dir === 0 || guideOpen()) && E.p === 0 && !E.pending && E.homeAt && Date.now() > E.homeAt) goHome();
}
function goHome() {
  const r = homeSlot();
  if (!r) return;
  E.homeAt = 0;
  E.homeEl = homeEl();
  E.s.docked = true;
  idleAt = Date.now() + 45000;
  E.s.flipped = true; // facing into the app
  showNow({ size: 0.4, acts: ['hello'] });
  E.s.flipped = true;
}
/** Start him at home (main.js, once the app is up). */
export function home() {
  if (level() === 'never') return;
  if (!E) build();
  if (E.dir === 0 && E.p === 0) goHome();
}

/** Something to say from home (a small moment), or, if he isn't home, from a corner. */
/** True when he says it (he keeps quiet while a song plays, a window is open, the guide or the tour runs). */
export function moment({ text, acts = ['nod'], options = [], mood = 'calm', hold = 5200 } = {}) {
  if (level() === 'never' || engine.playing || guideOpen() || touring || windowOpen()) return false;
  if (E && E.s.docked && E.p > 0.5) {
    E.s.mood = mood;
    E.acts = acts.filter((n) => ACTS[n]);
    E.act = null;
    say(text, options, options.length ? 0 : hold);
    return true;
  }
  if (onOcarina()) return false; // from home only: never over the hands (it waits)
  return !!show({ peek: 'corner', size: 0.7, text, acts, options, mood, hold: options.length ? 0 : hold });
}

/** Clicked at home: what shall we do? */
function whatNow() {
  E.acts = ['beckon'];
  E.act = null;
  const go = (page) => import('./store.js').then((st) => st.setPage(page));
  say('What now?', [
    { label: 'Practise', go: () => go('coach') },
    { label: 'Surprise me', cheer: true, go: () => surprise() },
    { label: 'Just jam', go: () => go('play') },
    { label: 'Show me around', stay: true, go: () => import('./tour.js').then((t) => t.startTour()) },
    { label: 'What’s new', stay: true, go: () => news({ all: true }) },
    { label: 'Tell me something', alt: true, stay: true, go: () => { const i = Math.floor(Math.random() * QUIPS.length); E.acts = ['laugh']; say(QUIPS[i], [], 3600); } },
  ]);
}
async function surprise() {
  const st = await import('./store.js');
  const songs = [...st.state.songs.values()].filter((x) => (x.arrangements || []).some((a) => a.type !== 'vocals' && a.type !== 'jvocals'));
  if (!songs.length) return;
  const pick = songs[Math.floor(Math.random() * songs.length)];
  const actions = await import('./actions.js');
  actions.playAs(pick.id, 'guitar');
}

/** Once a day when Stagehand opens: hello, from home. */
export function welcome() {
  const day = `stagehand.encoreHello.${new Date().toDateString()}`;
  try {
    if (localStorage.getItem(day)) return;
  } catch (_) {}
  const h = new Date().getHours();
  const hi = h < 5 ? 'Late one, huh?' : h < 12 ? 'Morning. Coffee, then riffs.' : h < 18 ? 'Afternoon. Let’s make some noise.' : 'Evening. The stage is yours.';
  const shown = moment({ text: hi, acts: ['hello'], hold: 4500 }); // a hello that goes by itself (click him for more)
  if (shown)
    try {
      localStorage.setItem(day, '1');
    } catch (_) {}
}
