/**
 * 4.63.1 (the user: as PianoVision has it): the tool bar at your waist, along the front of the piano. Always there at
 * the piano: Pause, Menu, Move (small steps, the song may play on), Handles (pull it by hand), Recalibrate (mark the
 * two ends afresh). Pure: no page, no 3D (test/companion-toolbar.test.mjs).
 */
export const W = 1240; // pixels along the bar
export const ROW = 136; // pixels a row
export const WIDE = 0.56; // metres
export const PX = WIDE / W; // metres a pixel
export const TALL = ROW * PX; // metres a row
/** Where it stands from the middle of the keys: along them with you, under their front edge, clear of the hands that play. */
export const SPOT = { side: 0.45, y: -0.08, z: 0.18 };
export const IDLE = 20000; // ms after the last step that Move puts itself away

/** The steps under Move: [button, what it moves (PianoRoom.tweak), which way, its icon, its name]. */
export const STEPS = [
  ['x', -1, 'left', 'Left'],
  ['x', 1, 'right', 'Right'],
  ['y', 1, 'up', 'Higher'],
  ['y', -1, 'down', 'Lower'],
  ['z', -1, 'far', 'Farther'],
  ['z', 1, 'near', 'Nearer'],
  ['yaw', 1, 'ccw', 'Turn'],
  ['yaw', -1, 'cw', 'Turn'],
  ['scale', -1, 'narrow', 'Narrower'],
  ['scale', 1, 'wide', 'Wider'],
];

/** What's on it. going: the song plays (or counts in, or waits for you); first: it hasn't started yet; open: Move is on. */
export function layout({ going = false, first = false, open = false } = {}) {
  const out = [];
  const row = (n, list) => {
    const w = (W - (list.length - 1) * 8) / list.length;
    list.forEach((b, i) => out.push({ x: i * (w + 8), y: n * ROW + 4, w, h: ROW - 8, ...b }));
  };
  row(0, [
    { id: '#go', icon: going ? 'pause' : 'play', label: going ? 'Pause' : first ? 'Play' : 'Go on', lit: !going },
    { id: '#menu', icon: 'menu', label: 'Menu' },
    { id: '#move', icon: 'move', label: 'Move', on: open },
    { id: '#hands', icon: 'hands', label: 'Handles' },
    { id: '#set', icon: 'set', label: 'Recalibrate' },
  ]);
  if (open) row(1, STEPS.map(([k, dir, icon, label]) => ({ id: `#n:${k}${dir > 0 ? '+' : '-'}`, icon, label, again: true })));
  return out;
}

/** The button at a place on the bar (metres from the middle of its first row, up is up), or null. */
export function at(buttons, x, y) {
  const px = x / PX + W / 2;
  const py = ROW / 2 - y / PX;
  return buttons.find((b) => px >= b.x - 4 && px <= b.x + b.w + 4 && py >= b.y - 4 && py <= b.y + b.h + 4) || null;
}

const FRONT = 0.03; // metres in front: the finger is away, and may press again
const ON = 0.012; // on it
const SLIDE = 0.03; // metres it may slip sideways on its way in, or it's a hand passing by
const REST = 250; // ms: a finger that came in from the side has to stand still this long
const HOLD = 450; // ms held before a step repeats, then
const EVERY = 110; // ms between steps

/**
 * One fingertip at the bar. A quick tap from the front presses at once; a hand sweeping past (down to your lap, up to the
 * keys) presses nothing; held on a step, the step repeats.
 */
export class Tap {
  constructor() {
    this.clear();
  }
  clear() {
    this.from = null; // where it was when it was last in front
    this.still = null; // where it stands, having come in from the side
    this.done = null; // the button it pressed, until it comes away
    this.next = 0;
  }
  /** Something else had this finger (it held a panel): it presses nothing until it has been away. */
  spent() {
    this.clear();
    this.done = '-';
  }
  /** b: the button under it, or null; x, y on the bar, z in front of it (metres); t: ms. → true: press it. */
  step(b, x, y, z, t) {
    if (!b || z > 0.12 || z < -0.05) return (z > FRONT || !b) && this.clear(), false;
    if (z > FRONT) {
      this.done = null;
      this.still = null;
      this.from = { x, y };
      return false;
    }
    if (z > ON) return false;
    if (this.done) {
      if (this.done !== b.id || !b.again || t < this.next) return false;
      this.next = t + EVERY;
      return true;
    }
    const press = () => {
      this.done = b.id;
      this.next = t + HOLD;
      return true;
    };
    if (this.from && Math.hypot(x - this.from.x, y - this.from.y) < SLIDE) return press();
    this.from = null;
    if (!this.still || Math.hypot(x - this.still.x, y - this.still.y) > 0.012) return (this.still = { x, y, t }), false;
    return t - this.still.t > REST && press();
  }
}

/** Draws it. hover: the button a finger or a ray is at; hit: the one just pressed. */
export function draw(g, buttons, { hover = null, hit = null } = {}) {
  g.clearRect(0, 0, W, ROW * 2);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const b of buttons) {
    const pressed = hit === b.id;
    const warm = pressed || b.lit || b.on;
    g.fillStyle = pressed ? '#ffe2a8' : warm ? '#ffb547' : hover === b.id ? '#3a4249' : 'rgba(19,21,23,.9)';
    g.strokeStyle = hover === b.id || warm ? '#ffb547' : 'rgba(255,181,71,.5)';
    g.lineWidth = 5;
    g.beginPath();
    g.roundRect(b.x + 3, b.y + 3, b.w - 6, b.h - 6, 26);
    g.fill();
    g.stroke();
    const ink = warm ? '#21170a' : '#ffb547';
    const cx = b.x + b.w / 2;
    icon(g, b.icon, cx, b.y + 46, ink);
    g.fillStyle = warm ? '#21170a' : '#eceef6';
    g.font = `800 ${b.again ? 25 : 31}px Archivo, system-ui, sans-serif`;
    g.fillText(b.label, cx, b.y + 100, b.w - 18);
  }
}
function icon(g, name, x, y, ink) {
  g.save();
  g.translate(x, y);
  g.fillStyle = g.strokeStyle = ink;
  g.lineWidth = 7;
  g.lineCap = g.lineJoin = 'round';
  const path = (...pts) => {
    g.beginPath();
    pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
    g.stroke();
  };
  /** An arrow at (a, b) of half length l, turned by r (0: right). */
  const arrow = (a, b, l, r) => {
    g.save();
    g.translate(a, b);
    g.rotate(r);
    path([-l, 0], [l, 0]);
    path([l - 13, -13], [l, 0], [l - 13, 13]);
    g.restore();
  };
  const UP = -Math.PI / 2;
  if (name === 'pause') g.fillRect(-18, -24, 13, 48), g.fillRect(5, -24, 13, 48);
  else if (name === 'play') g.beginPath(), g.moveTo(-17, -26), g.lineTo(26, 0), g.lineTo(-17, 26), g.closePath(), g.fill();
  else if (name === 'menu') for (const k of [-20, -3, 14]) g.fillRect(-25, k, 50, 8);
  else if (name === 'move') for (const r of [0, 1, 2, 3]) arrow(Math.cos((r * Math.PI) / 2) * 15, Math.sin((r * Math.PI) / 2) * 15, 14, (r * Math.PI) / 2);
  else if (name === 'hands') {
    // two balls on a bar: the handles over the piano's ends
    path([-32, 0], [32, 0]);
    for (const k of [-32, 32]) g.beginPath(), g.arc(k, 0, 13, 0, Math.PI * 2), g.fill();
  } else if (name === 'set') {
    // a target
    g.beginPath(), g.arc(0, 0, 19, 0, Math.PI * 2), g.stroke();
    g.beginPath(), g.arc(0, 0, 5, 0, Math.PI * 2), g.fill();
    for (const r of [0, 1, 2, 3]) path([Math.cos((r * Math.PI) / 2) * 19, Math.sin((r * Math.PI) / 2) * 19], [Math.cos((r * Math.PI) / 2) * 30, Math.sin((r * Math.PI) / 2) * 30]);
  } else if (name === 'left') arrow(0, 0, 25, Math.PI);
  else if (name === 'right') arrow(0, 0, 25, 0);
  else if (name === 'up') arrow(0, 4, 20, UP), path([-22, -28], [22, -28]);
  else if (name === 'down') arrow(0, -4, 20, -UP), path([-22, 28], [22, 28]);
  else if (name === 'far') for (const k of [-10, 10]) path([-16, k + 8], [0, k - 8], [16, k + 8]);
  else if (name === 'near') for (const k of [-10, 10]) path([-16, k - 8], [0, k + 8], [16, k - 8]);
  else if (name === 'narrow') arrow(-20, 0, 13, 0), arrow(20, 0, 13, Math.PI);
  else if (name === 'wide') arrow(-20, 0, 13, Math.PI), arrow(20, 0, 13, 0);
  else {
    // turning, seen from above: cw to the right, ccw the other way
    if (name === 'ccw') g.scale(-1, 1);
    g.beginPath(), g.arc(0, 4, 21, Math.PI * 0.95, Math.PI * 1.95), g.stroke();
    path([8, -6], [21, 0], [26, -14]);
  }
  g.restore();
}
