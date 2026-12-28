/**
 * Singing in the headset: a slim dark lane where the words are. Time runs right to left past a gold "now" line, a bar
 * at each note's height, your voice a glowing dot on the line. The PC hears you (the microphone is its own) and sends
 * the part and how you're doing; this only draws it. While the tune (or a piano part) is being made, the same spot
 * shows how that's going. Everything here is a few instanced shapes: nothing is redrawn every frame but their places.
 * The sums are up top with no 3D in them: test/companion-sing.test.mjs checks them.
 */
import { outline } from './outline.js';

export const AHEAD = 3; // seconds of notes to come
export const NOW_AT = 0.18; // the "now" line, this far from the left
export const BEHIND = (AHEAD * NOW_AT) / (1 - NOW_AT);
export const WIDE = 1; // the lane is this wide and this tall (vr.js scales it)
export const TALL = 0.3;
const HEAD = 0.055; // the strip of words along its top
const MID = -HEAD / 2; // the middle of the notes' part
const ROOM = (TALL - HEAD) / 2 - 0.014; // and half its height
const PAD = 0.012;
const LEFT = -WIDE / 2 + PAD;
const RIGHT = WIDE / 2 - PAD;
export const NOW_X = -WIDE / 2 + NOW_AT * WIDE;
const PER_S = ((1 - NOW_AT) * WIDE) / AHEAD;
/** Where a moment `dt` seconds from now sits along the lane. */
export const xAt = (dt) => NOW_X + dt * PER_S;

export const KIND = { wait: 0, hit: 1, miss: 2, any: 3, band: 4 };
const STRIDE = 6; // x0, x1, y, height, kind, how much it has faded

/**
 * What a part needs worked out once: how many half steps the view holds (the same from start to end of the song, as on
 * the PC), its middle, a place for each word with no note (beside its neighbours), and the longest note.
 */
export function readPart(notes) {
  const ps = notes.filter((n) => n[2] !== null).map((n) => n[2]).sort((a, b) => a - b);
  const lo = ps.length ? ps[Math.floor((ps.length - 1) * 0.03)] : 55;
  const hi = ps.length ? ps[Math.ceil((ps.length - 1) * 0.97)] : 65;
  const span = Math.max(12, Math.min(19, hi - lo + 4));
  const near = new Array(notes.length);
  let last = null;
  notes.forEach((n, i) => (near[i] = n[2] !== null ? (last = n[2]) : last));
  last = null;
  for (let i = notes.length - 1; i >= 0; i--) {
    if (notes[i][2] !== null) last = notes[i][2];
    else if (near[i] === null) near[i] = last;
  }
  return { notes, near, span, whole: hi - lo + 4 <= span, mid: (lo + hi) / 2, longest: notes.reduce((m, n) => Math.max(m, n[1]), 0) };
}

/** The first note that could still be seen at `t`. */
export function firstAt(R, t) {
  const from = t - BEHIND - R.longest;
  let a = 0;
  let b = R.notes.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (R.notes[m][0] < from) a = m + 1;
    else b = m;
  }
  return a;
}

/** The note in the view's middle now: it glides only when one would be near the edge (singlane.js viewRange). */
export function viewMid(R, mid, t, dt) {
  if (R.whole) return R.mid;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = firstAt(R, t); i < R.notes.length; i++) {
    const n = R.notes[i];
    if (n[0] + n[1] < t - 0.4) continue;
    if (n[0] > t + AHEAD + 1.5) break;
    if (n[2] === null) continue;
    lo = Math.min(lo, n[2]);
    hi = Math.max(hi, n[2]);
  }
  if (mid === null) return Number.isFinite(lo) ? (lo + hi) / 2 : R.mid;
  if (!Number.isFinite(lo)) return mid;
  const half = R.span / 2;
  const edge = 1.5; // half steps of room kept at each edge
  let want = mid;
  if (hi - lo > R.span - 2 * edge) want = (lo + hi) / 2;
  else if (hi > mid + half - edge) want = hi - half + edge;
  else if (lo < mid - half + edge) want = lo + half - edge;
  return mid + (want - mid) * (1 - Math.exp(-dt / 0.45));
}

/** How high a half step is in the lane. */
export const stepOf = (R) => (2 * ROOM) / R.span;
/** A note's height in the lane (kept just inside it). */
export const yAt = (R, mid, p) => MID + Math.max(-ROOM, Math.min(ROOM, (p - mid) * stepOf(R)));

/**
 * The bars to draw at `t`, into `out` (STRIDE numbers each): the room around the note to sing next, then every note in
 * sight. words: Map word → 1 sung right, 0 missed. → how many.
 */
export function laneBars(R, t, mid, words, room, out) {
  let n = 0;
  const max = out.length / STRIDE;
  const h = Math.max(0.012, Math.min(0.024, stepOf(R) * 1.5));
  const put = (x0, x1, y, tall, kind, fade) => {
    if (n >= max || x1 - x0 <= 0) return;
    const at = n++ * STRIDE;
    out[at] = x0;
    out[at + 1] = x1;
    out[at + 2] = y;
    out[at + 3] = tall;
    out[at + 4] = kind;
    out[at + 5] = fade;
  };
  const first = firstAt(R, t);
  for (let i = first; i < R.notes.length; i++) {
    const [s, d, p, w] = R.notes[i];
    if (s > t + 1.6) break;
    if (p === null || s + d <= t || words.has(w)) continue;
    const tall = Math.min(2 * ROOM, 2 * room * stepOf(R));
    put(Math.max(NOW_X, xAt(s - t)), Math.min(RIGHT, xAt(s + d - t)), yAt(R, mid, p), tall, KIND.band, 1);
    break;
  }
  for (let i = first; i < R.notes.length; i++) {
    const [s, d, p, w] = R.notes[i];
    if (s > t + AHEAD) break;
    const x0 = Math.max(LEFT, xAt(s - t));
    const x1 = Math.min(RIGHT, Math.max(xAt(s - t) + h, xAt(s + d - t) - 0.003));
    if (x1 - x0 <= 0.001) continue;
    const y = R.near[i] === null ? MID : yAt(R, mid, R.near[i]);
    const r = words.get(w);
    const kind = r === 1 ? KIND.hit : r === 0 ? KIND.miss : p === null ? KIND.any : KIND.wait;
    // what has gone past the line fades away
    const fade = x1 < NOW_X ? Math.max(0.25, (x1 - LEFT) / (NOW_X - LEFT)) * 0.7 : 1;
    if (p !== null) put(x0, x1, y, h, kind, fade);
    else for (let x = x0; x < x1 - 0.004; x += 0.026) put(x, Math.min(x1, x + 0.016), y, h * 0.55, kind, fade); // dashed: any voice counts
  }
  return n;
}

// ------------------------------------------------------------------ drawing --
const GOLD = '#f1ce68';
const CYAN = '#33c8e0';
const INK = '#f5edda';
const INK_3 = '#a99e8c';
const PANEL = '#14100d';
const F = 'Archivo, system-ui, sans-serif';
const RECTS = 180;
const ROUNDS = 220;
const TRAIL = 24;

export function createSingLane(THREE) {
  const root = new THREE.Group();
  root.visible = false;
  const picture = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(WIDE, TALL), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    mesh.renderOrder = 6;
    root.add(mesh);
    return { c, g: c.getContext('2d'), t, mesh, sig: null };
  };
  const panel = picture(1024, 308); // (the lane's size in pixels)
  const card = picture(1024, 308);
  const many = (geo, max) => {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false }), max);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    m.frustumCulled = false;
    m.renderOrder = 7;
    m.count = 0;
    root.add(m);
    return m;
  };
  /** The first so many numbers go over to the graphics card, not the lot. */
  const over = (numbers, n) => {
    if (!n) return;
    numbers.clearUpdateRanges();
    numbers.addUpdateRange(0, n);
    numbers.needsUpdate = true;
  };
  const rects = many(new THREE.PlaneGeometry(1, 1), RECTS);
  const rounds = many(new THREE.CircleGeometry(0.5, 20), ROUNDS);
  // the tune being made: how far, as a bar of its own (no share yet: it breathes)
  const strip = (colour) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: colour, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    m.renderOrder = 8;
    root.add(m);
    return m;
  };
  const track = strip('#3a332a');
  const fill = strip(GOLD);

  const colour = (hex) => new THREE.Color(hex);
  const back = colour(PANEL);
  const gold = colour(GOLD);
  const cyan = colour(CYAN);
  const ink = colour(INK);
  const grey = colour(INK_3);
  const white = colour('#ffffff');
  const LOOK = [ink, cyan, grey, grey, cyan]; // by kind
  const STRONG = [1, 1, 0.38, 0.75, 0.16];
  const c = new THREE.Color();
  const m4 = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  const flat = new THREE.Quaternion();
  const bars = new Float32Array(140 * STRIDE);
  let nr = 0;
  let nc = 0;
  const rect = (x, y, w, h, z, col, k = 1) => {
    if (nr >= RECTS) return;
    rects.setMatrixAt(nr, m4.compose(at.set(x, y, z), flat, size.set(w, h, 1)));
    rects.setColorAt(nr++, c.copy(back).lerp(col, k));
  };
  const round = (x, y, d, z, col, k = 1) => {
    if (nc >= ROUNDS) return;
    rounds.setMatrixAt(nc, m4.compose(at.set(x, y, z), flat, size.set(d, d, 1)));
    rounds.setColorAt(nc++, c.copy(back).lerp(col, k));
  };

  let part = null;
  let R = null;
  let mid = null;
  let lastT = 0;
  let shown = null; // your voice, gliding
  const trail = new Float32Array(TRAIL * 4); // wall ms, note, on it, used
  let head = 0;
  let share = 0;

  const said = { key: null, lines: -1, of: -1, streak: -1 }; // what the top strip says now
  /** The dark slip with the brass edge, and the few words along its top: drawn again only when they change. */
  function drawPanel(key, s) {
    const lines = (s && s.lines) || 0;
    const of = (s && s.of) || 0;
    const streak = s && s.streak > 3 ? s.streak : 0;
    if (said.key === key && said.lines === lines && said.of === of && said.streak === streak) return;
    Object.assign(said, { key, lines, of, streak });
    const left = key ? `Vocals · ${key}` : 'Vocals';
    const right = of ? `${lines}/${of} good lines${streak ? ` · ${streak} in a row` : ''}` : '';
    const { g, c: can, t } = panel;
    g.clearRect(0, 0, can.width, can.height);
    g.fillStyle = 'rgba(20,16,13,.9)';
    g.beginPath();
    g.roundRect(3, 3, can.width - 6, can.height - 6, 26);
    g.fill();
    g.strokeStyle = 'rgba(241,206,104,.55)';
    g.lineWidth = 4;
    g.stroke();
    g.textBaseline = 'middle';
    g.font = `800 30px ${F}`;
    g.textAlign = 'left';
    g.fillStyle = GOLD;
    g.fillText(left, 28, 32, 560);
    g.textAlign = 'right';
    g.fillStyle = INK;
    g.fillText(right, can.width - 28, 32, 400);
    t.needsUpdate = true;
  }
  function drawCard(p) {
    if (p === card.of) return; // (each report from the PC is a new one)
    card.of = p;
    const title = p.title || p.says || (p.what === 'piano' ? 'Creating your piano part' : 'Finding the tune to sing');
    const says = [p.title ? p.says : '', p.left].filter(Boolean).join(' · ');
    const sig = `${title}|${says}`;
    if (sig === card.sig) return;
    card.sig = sig;
    const { g, c: can, t } = card;
    g.clearRect(0, 0, can.width, can.height);
    g.fillStyle = 'rgba(20,16,13,.94)';
    g.beginPath();
    g.roundRect(3, 3, can.width - 6, can.height - 6, 34);
    g.fill();
    g.strokeStyle = 'rgba(241,206,104,.7)';
    g.lineWidth = 5;
    g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 6;
    g.strokeStyle = 'rgba(0,0,0,.6)';
    g.font = `800 60px ${F}`;
    g.fillStyle = INK;
    outline(g, title, can.width / 2, 86, can.width - 90);
    g.fillText(title, can.width / 2, 86, can.width - 90);
    g.font = `500 40px ${F}`;
    g.fillStyle = INK_3;
    g.fillText(says, can.width / 2, 164, can.width - 90);
    t.needsUpdate = true;
  }
  /** The bar of how it's going: x from, width, y, height. */
  function progress(p, wall, dt, x, w, y, h, z) {
    const known = Number.isFinite(p.share);
    share = known ? share + (p.share - share) * (1 - Math.exp(-dt / 0.3)) : 0;
    const k = known ? Math.max(0.02, Math.min(1, share)) : 1;
    track.position.set(x + w / 2, y, z);
    track.scale.set(w, h, 1);
    fill.position.set(x + (w * k) / 2, y, z + 0.001);
    fill.scale.set(w * k, h, 1);
    fill.material.opacity = known ? 1 : 0.4 + 0.25 * Math.sin(wall / 380);
    track.visible = fill.visible = true;
  }

  function drawLane(o) {
    if (part !== o.part) {
      part = o.part;
      R = readPart(part.notes || []);
      mid = null;
    }
    const t = o.now;
    mid = viewMid(R, mid, t, Math.min(0.1, Math.abs(t - lastT)));
    lastT = t;
    nr = nc = 0;
    // the ladder: a faint line a half step, so a half step is always seen to be the same
    const step = stepOf(R);
    for (let p = Math.ceil(mid - R.span / 2); p <= mid + R.span / 2; p++) rect(0, MID + (p - mid) * step, RIGHT - LEFT, 0.0008, 0.001, gold, ((p % 12) + 12) % 12 ? 0.07 : 0.22);
    const n = laneBars(R, t, mid, o.words, part.room || 1.5, bars);
    for (let i = 0; i < n; i++) {
      const j = i * STRIDE;
      const x0 = bars[j];
      const x1 = bars[j + 1];
      const y = bars[j + 2];
      const h = bars[j + 3];
      const kind = bars[j + 4];
      const k = STRONG[kind] * bars[j + 5];
      if (kind === KIND.band) rect((x0 + x1) / 2, y, x1 - x0, h, 0.0015, LOOK[kind], k);
      else if (kind === KIND.any) rect((x0 + x1) / 2, y, x1 - x0, h, 0.003, LOOK[kind], k);
      else {
        // a pill: its two round ends and what's between
        const r = Math.min(h, x1 - x0) / 2;
        round(x0 + r, y, 2 * r, 0.003, LOOK[kind], k);
        round(x1 - r, y, 2 * r, 0.003, LOOK[kind], k);
        if (x1 - x0 > 2 * r) rect((x0 + x1) / 2, y, x1 - x0 - 2 * r, 2 * r, 0.003, LOOK[kind], k);
      }
    }
    rect(NOW_X, MID, 0.0035, 2 * ROOM + 0.012, 0.004, gold);
    // your voice: the trail behind it, then the dot
    const v = o.voice && Number.isFinite(o.voice.v) ? o.voice.v : null;
    if (v === null) shown = null;
    else {
      shown = shown === null || Math.abs(v - shown) > 6 ? v : shown + (v - shown) * (1 - Math.exp(-o.dt / 0.05));
      const j = (head++ % TRAIL) * 4;
      trail[j] = o.wall % 1e6;
      trail[j + 1] = shown;
      trail[j + 2] = o.voice.ok ? 1 : 0;
      trail[j + 3] = 1;
    }
    for (let i = 0; i < TRAIL; i++) {
      const j = i * 4;
      const age = ((o.wall % 1e6) - trail[j]) / 1000;
      if (!trail[j + 3] || age < 0.02 || age > 0.45) continue;
      round(xAt(-age), yAt(R, mid, trail[j + 1]), 0.014 * (1 - age), 0.005, trail[j + 2] ? cyan : white, 0.85 * (1 - age / 0.45));
    }
    if (shown !== null) {
      const col = o.voice.ok ? cyan : white;
      const y = yAt(R, mid, shown);
      round(NOW_X, y, 0.042, 0.0055, col, 0.3);
      round(NOW_X, y, 0.024, 0.006, col);
    }
    rects.count = nr;
    rounds.count = nc;
    over(rects.instanceMatrix, nr * 16);
    over(rects.instanceColor, nr * 3);
    over(rounds.instanceMatrix, nc * 16);
    over(rounds.instanceColor, nc * 3);
    drawPanel(part.key || '', o.voice);
  }

  return {
    root,
    /**
     * Once a picture. o: { part (chart.sing or null), words (Map), voice (state.sing), prep (state.prep), now (song s),
     * wall, dt }. → 'lane', 'card' or null (nothing to show).
     */
    update(o) {
      const p = o.prep;
      // the song waits for it (or there's nothing to show yet): a card; else the lane, with a thin bar along its foot
      const as = p && (p.what === 'piano' || p.holds || !o.part) ? 'card' : o.part && o.part.notes ? 'lane' : null;
      root.visible = !!as;
      if (!as) return null;
      panel.mesh.visible = rects.visible = rounds.visible = as === 'lane';
      card.mesh.visible = as === 'card';
      track.visible = fill.visible = false;
      if (as === 'card') {
        drawCard(p);
        progress(p, o.wall, o.dt, -0.36, 0.72, -0.085, 0.022, 0.002);
      } else {
        drawLane(o);
        if (p) progress(p, o.wall, o.dt, LEFT + 0.01, RIGHT - LEFT - 0.02, -TALL / 2 + 0.012, 0.006, 0.006);
      }
      return as;
    },
    /** For tests. */
    stats: () => ({ rects: rects.count, rounds: rounds.count }),
  };
}
