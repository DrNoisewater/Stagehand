/**
 * A small drum highway of the freestyle loop, above the timeline: the hits roll
 * down to the line as you hear them, and the loop comes round without a seam.
 * It has its own flat drawing, in the look of the drum road on the main highway.
 * The jam gives it the hits (set), your own hits (hit) and its clock.
 */
import { PIECES, LANES, pieceOf } from './kitpieces.js';

const AHEAD = 2.6; // seconds of road
const BEHIND = 0.14; // seconds a hit is still seen past the line
const DEPTH = 2; // how much narrower the far end is
const USUAL = ['snare', 'hat']; // with the kick, the lanes of an empty road
const SHORT = { hat: 'Hat', floor: 'Floor' };
const LANE_IDS = LANES.map((p) => p.id);
const PURPLE = pieceOf('kick').hex;

const wrap = (b, len) => ((b % len) + len) % len;

/* ------------------------------------------------ what's on the road (plain) -- */

/**
 * Each hit of the loop between two beats (counted since the loop began, so
 * before 0 there is nothing). The furthest one first, so nearer ones are drawn
 * on top. `once`: the loop doesn't come round again.
 */
export function eachNote(hits, len, from, to, once, visit) {
  const lo = Math.max(0, from);
  const hi = once ? Math.min(to, len) : to;
  if (hi <= lo) return;
  for (let pass = Math.floor(hi / len); pass >= Math.floor(lo / len); pass--) {
    for (let i = hits.length - 1; i >= 0; i--) {
      const beat = pass * len + hits[i].b;
      if (beat >= lo && beat < hi) visit(hits[i], beat);
    }
  }
}

/** What kind of line a whole beat gets: where the loop starts over, a bar, or a beat. */
export function lineAt(beat, len) {
  if (beat >= 0 && wrap(beat, len) === 0) return 'loop';
  return wrap(beat, 4) === 0 ? 'bar' : 'beat';
}

/** The lanes to show, in the kit's order: what the loop uses and what was just hit, never fewer than two. */
export function lanesFor(hits, extra = []) {
  const want = new Set(extra);
  for (const x of hits) want.add(x.p);
  want.delete('kick'); // it runs right across
  if (want.size < 2) for (const p of USUAL) want.add(p);
  return LANE_IDS.filter((p) => want.has(p));
}

/* ---------------------------------------------------------------- the road -- */

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.decoration === 'reduced' || document.documentElement.dataset.calm === 'true';

/**
 * `clock()` says where the loop is: { moving, rel (beats since it began), spb
 * (seconds a beat), count (4 to 1 while counting in, else 0), once }.
 */
export function createLoopRoad(canvas, { clock }) {
  const g = canvas.getContext('2d');
  let hits = [];
  let len = 4;
  let used = ''; // the loop's set of drums
  const extra = new Set(); // drums you hit that the loop doesn't use
  let want = lanesFor([]);
  const weight = Object.fromEntries(LANE_IDS.map((p) => [p, want.includes(p) ? 1 : 0]));
  const left = {}; // each lane's left edge and width at the line
  const wide = {};
  // one flash for each drum, used again and again
  const flashes = Object.fromEntries(PIECES.map((p) => [p.id, { at: -1e9, v: 0, live: false }]));
  let W = 0;
  let H = 0;
  let floor = null;
  let frame = 0;
  let last = 0;
  let lastRel = null;
  let calm = false;
  let dead = false;
  // the view, set each frame
  let cx = 0;
  let road = 0; // half the road's width at the line
  let hitY = 0;
  let farY = 0;
  let horizon = 0;
  let rel = 0;
  let spb = 0.6;
  let dim = 1;
  let now = 0;

  const scale = (z) => 1 / (1 + DEPTH * z); // z: 0 at the line, 1 at the far end
  const yAt = (s) => horizon + (hitY - horizon) * s;
  const zOf = (beat) => ((beat - rel) * spb) / AHEAD;

  function size() {
    const w = canvas.clientWidth;
    const hh = canvas.clientHeight;
    const r = Math.min(2, window.devicePixelRatio || 1);
    if (!w || !hh) return false;
    if (w !== W || hh !== H || canvas.width !== Math.round(w * r)) {
      W = w;
      H = hh;
      canvas.width = Math.round(w * r);
      canvas.height = Math.round(hh * r);
      g.setTransform(r, 0, 0, r, 0, 0);
      cx = W / 2;
      hitY = H - 40;
      farY = 10;
      horizon = (farY - scale(1) * hitY) / (1 - scale(1));
      floor = g.createLinearGradient(0, farY, 0, hitY);
      floor.addColorStop(0, '#07131d');
      floor.addColorStop(1, '#123f57');
    }
    return true;
  }

  /** A strip of road from x0 to x1 (at the line), between two depths. */
  function slab(x0, x1, z0, z1) {
    const a = scale(z0);
    const b = scale(z1);
    g.beginPath();
    g.moveTo(cx + x0 * a, yAt(a));
    g.lineTo(cx + x1 * a, yAt(a));
    g.lineTo(cx + x1 * b, yAt(b));
    g.lineTo(cx + x0 * b, yAt(b));
    g.closePath();
    g.fill();
  }

  function oval(x, y, rx, ry) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  }

  function across(beat, colour, thick, alpha) {
    const s = scale(zOf(beat));
    g.globalAlpha = alpha;
    g.fillStyle = colour;
    g.fillRect(cx - road * s, yAt(s) - (thick * s) / 2, road * 2 * s, Math.max(1, thick * s));
  }

  function lines(from, to) {
    for (let beat = Math.ceil(from); beat <= to; beat++) {
      const kind = lineAt(beat, len);
      if (kind === 'loop') {
        across(beat, '#50e8ff', 11, 0.28 * dim);
        across(beat, '#eaffff', 4, dim);
        // and a marker outside each rail, so a kick on the same beat can't hide it
        const k = scale(zOf(beat));
        g.fillRect(cx - road * k - 22 * k, yAt(k) - 3 * k, 17 * k, 6 * k);
        g.fillRect(cx + road * k + 5 * k, yAt(k) - 3 * k, 17 * k, 6 * k);
      } else across(beat, '#3fb6d6', kind === 'bar' ? 3 : 1.6, (kind === 'bar' ? 0.75 : 0.35) * dim);
    }
  }

  function kick(x, beat) {
    const z = zOf(beat);
    const s = scale(z);
    const y = yAt(s);
    const a = (z < 0 ? 1 + z * (AHEAD / BEHIND) : 1) * (0.6 + x.v * 0.4) * dim;
    const t = (7 + x.v * 7) * s;
    g.fillStyle = PURPLE;
    g.globalAlpha = a * 0.25;
    g.fillRect(cx - road * s, y - t, road * 2 * s, t * 2);
    g.globalAlpha = a;
    g.beginPath();
    g.roundRect(cx - road * s + 2, y - t / 2, road * 2 * s - 4, t, t / 2);
    g.fill();
    g.globalAlpha = a * 0.7;
    g.fillStyle = '#ffffff';
    g.fillRect(cx - road * s + 8, y - t / 4, road * 2 * s - 16, Math.max(0.8, t / 6));
  }

  function puck(x, beat) {
    const p = x.p;
    if (p === 'kick' || !wide[p]) return;
    const z = zOf(beat);
    const s = scale(z);
    const y = yAt(s);
    const a = (z < 0 ? 1 + z * (AHEAD / BEHIND) : 1) * (0.7 + x.v * 0.3) * dim * Math.min(1, weight[p]);
    const info = pieceOf(p);
    const px = cx + (left[p] + wide[p] / 2) * s;
    const rx = Math.min(wide[p] * 0.4, 46) * (0.7 + x.v * 0.3) * s;
    const cym = info.kind === 'cym';
    const ry = rx * (cym ? 0.24 : 0.34);
    const thick = rx * (cym ? 0.08 : 0.24);
    g.fillStyle = info.hex;
    g.globalAlpha = a * x.v * 0.28; // the light round it
    oval(px, y, rx * 1.35, ry * 1.6);
    g.fill();
    g.globalAlpha = a;
    if (x.o) {
      // an open hi-hat is a ring
      g.strokeStyle = info.hex;
      g.lineWidth = Math.max(1.5, rx * 0.17);
      oval(px, y - thick, rx * 0.9, ry * 0.95);
      g.stroke();
      return;
    }
    oval(px, y, rx, ry);
    g.fill();
    g.globalAlpha = a * 0.5;
    g.fillStyle = '#000000';
    oval(px, y, rx, ry);
    g.fill();
    g.globalAlpha = a;
    g.fillStyle = info.hex;
    oval(px, y - thick, rx, ry);
    g.fill();
    g.globalAlpha = a * 0.75;
    g.strokeStyle = '#ffffff';
    g.lineWidth = Math.max(0.8, rx * 0.05);
    oval(px, y - thick, rx * (cym ? 0.62 : 0.8), ry * (cym ? 0.62 : 0.76));
    g.stroke();
    g.fillStyle = '#ffffff';
    oval(px, y - thick, rx * (cym ? 0.2 : 0.34), ry * (cym ? 0.24 : 0.3));
    g.fill();
  }

  /** How much is left of a drum's flash: 1 as it's hit, 0 when gone. */
  const glow = (f) => Math.max(0, 1 - (now - f.at) / (f.live ? 460 : 280));
  const power = (f) => (f.live ? 1 : 0.5) * (0.6 + f.v * 0.4);

  function burst(x, y, f, hex, r) {
    const k = glow(f);
    if (!k) return;
    const p = power(f);
    g.globalAlpha = k * p * 0.55;
    g.fillStyle = hex;
    oval(x, y, r * (0.9 + (1 - k) * 0.3), r * 0.42);
    g.fill();
    g.globalAlpha = k * p;
    if (f.live) {
      g.fillStyle = '#ffffff';
      oval(x, y, r * 0.55 * k, r * 0.2 * k);
      g.fill();
    }
    if (calm) return;
    const out = 1 - k;
    g.strokeStyle = hex;
    g.lineWidth = f.live ? 3.5 : 2;
    oval(x, y, r * (1 + out * 0.9), r * (0.36 + out * 0.34));
    g.stroke();
    g.strokeStyle = f.live ? '#ffffff' : hex;
    g.lineWidth = 2;
    const n = f.live ? 9 : 5;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const t = Math.PI * (1.08 + (0.84 * i) / (n - 1)); // up and outwards
      const d = r * (0.7 + out * (0.9 + (i % 3) * 0.3));
      const dx = Math.cos(t) * d;
      const dy = Math.sin(t) * d * 0.8;
      g.moveTo(x + dx, y + dy);
      g.lineTo(x + dx * (1 + 0.28 * k), y + dy * (1 + 0.28 * k));
    }
    g.stroke();
  }

  function text(t, x, y, px, colour, alpha, weightOf = 700) {
    g.globalAlpha = alpha;
    g.fillStyle = colour;
    g.font = `${weightOf} ${px}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t, x, y);
  }

  function paint(c) {
    calm = still();
    rel = c.moving ? c.rel : 0;
    spb = c.spb;
    dim = c.moving ? 1 : 0.72;
    let total = 0;
    for (const p of LANE_IDS) total += weight[p];
    const lane = Math.min(132, (W - 160) / Math.max(1, total));
    road = (Math.max(total * lane, Math.min(520, W - 160))) / 2;
    const each = (road * 2) / total;
    let x = -road;
    for (const p of LANE_IDS) {
      left[p] = x;
      wide[p] = each * weight[p];
      x += wide[p];
    }
    g.globalAlpha = 1;
    g.clearRect(0, 0, W, H);
    g.fillStyle = floor;
    slab(-road, road, -0.04, 1);
    for (const p of LANE_IDS) {
      if (!wide[p]) continue;
      const hex = pieceOf(p).hex;
      g.fillStyle = hex;
      g.globalAlpha = 0.05 * weight[p];
      slab(left[p], left[p] + wide[p], -0.04, 1);
      const k = glow(flashes[p]);
      if (k) {
        g.globalAlpha = k * power(flashes[p]) * 0.3;
        slab(left[p], left[p] + wide[p], -0.04, calm ? 0.12 : 0.5);
      }
    }
    // the thin lines between the lanes, and the rails
    g.lineWidth = 1;
    g.strokeStyle = '#3fb6d6';
    g.globalAlpha = 0.3;
    const far = scale(1);
    const near = scale(-0.04);
    g.beginPath();
    for (const p of LANE_IDS) {
      if (!wide[p] || left[p] + road < 1) continue;
      g.moveTo(cx + left[p] * near, yAt(near));
      g.lineTo(cx + left[p] * far, yAt(far));
    }
    g.stroke();
    g.strokeStyle = '#50e8ff';
    for (let side = -1; side <= 1; side += 2) {
      for (let pass = 0; pass < 2; pass++) {
        g.globalAlpha = pass ? 0.95 : 0.2;
        g.lineWidth = pass ? 2 : 7;
        g.beginPath();
        g.moveTo(cx + side * road * near, yAt(near));
        g.lineTo(cx + side * road * far, yAt(far));
        g.stroke();
      }
    }
    const from = rel - BEHIND / spb;
    let to = rel + AHEAD / spb;
    lines(c.moving ? from : 0, c.once ? Math.min(to, len) : to);
    // the kick: the whole road jumps
    const kf = flashes.kick;
    const kk = glow(kf);
    if (kk) {
      g.fillStyle = PURPLE;
      g.globalAlpha = kk * power(kf) * (calm ? 0.12 : 0.28);
      slab(-road, road, -0.04, calm ? 0.12 : 1);
    }
    // the line you hit them on
    g.globalAlpha = 0.9;
    g.fillStyle = '#dffaff';
    g.fillRect(cx - road, hitY - 1.5, road * 2, 3);
    if (kk) {
      const t = (calm ? 8 : 8 + 16 * kk) * power(kf);
      g.fillStyle = PURPLE;
      g.globalAlpha = kk * power(kf);
      g.fillRect(cx - road - 8, hitY - t / 2, road * 2 + 16, t);
      if (kf.live) {
        g.fillStyle = '#ffffff';
        g.fillRect(cx - road, hitY - t / 8, road * 2, t / 4);
      }
    }
    for (const p of LANE_IDS) {
      if (!wide[p]) continue;
      g.globalAlpha = 0.6 * weight[p];
      g.strokeStyle = pieceOf(p).hex;
      g.lineWidth = 2;
      const r = Math.min(wide[p] * 0.4, 46);
      oval(cx + left[p] + wide[p] / 2, hitY, r, r * 0.3);
      g.stroke();
    }
    eachNote(hits, len, from, to, c.once, drawKick);
    eachNote(hits, len, from, to, c.once, puck);
    for (const p of LANE_IDS) {
      if (!wide[p]) continue;
      const info = pieceOf(p);
      const mid = cx + (left[p] + wide[p] / 2) * scale(0);
      const f = flashes[p];
      burst(mid, hitY, f, info.hex, Math.min(wide[p] * 0.42, 48));
      // its name under its lane, with a little drum or cymbal
      const lit = glow(f);
      const small = Math.max(9, Math.min(12.5, wide[p] * 0.2));
      g.globalAlpha = weight[p];
      g.fillStyle = info.hex;
      oval(mid, H - 24, 9, info.kind === 'cym' ? 2.2 : 4.5);
      g.fill();
      text(SHORT[p] || info.name, mid, H - 9, small, lit ? '#ffffff' : '#e8ebf2', weight[p]);
    }
    // the kick's name, beside the road
    const kx = Math.max(18, cx - road - 50);
    g.globalAlpha = 1;
    g.fillStyle = PURPLE;
    g.beginPath();
    g.roundRect(kx - 14, hitY - 3, 28, 6, 3);
    g.fill();
    text('Kick', kx, hitY + 15, 12.5, kk ? '#ffffff' : '#e8ebf2', 1);
    if (c.count) {
      g.globalAlpha = 0.5;
      g.fillStyle = '#08090d';
      g.fillRect(0, 0, W, H);
      text(String(c.count), cx, H / 2, 110, '#ffffff', 1, 800);
    } else if (!c.moving && !hits.length) {
      const t = 'Record a beat and it rolls down here';
      g.font = '650 15px system-ui, sans-serif';
      const tw = g.measureText(t).width + 30;
      g.globalAlpha = 0.85;
      g.fillStyle = '#0b1219';
      g.beginPath();
      g.roundRect(cx - tw / 2, H * 0.34 - 16, tw, 32, 16);
      g.fill();
      text(t, cx, H * 0.34, 15, '#ffffff', 1, 650);
    }
    g.globalAlpha = 1;
  }

  const drawKick = (x, beat) => x.p === 'kick' && kick(x, beat);
  const sounded = (x) => strike(x.p, x.v, false);

  function strike(piece, v, live) {
    const f = flashes[piece];
    if (!f) return;
    // the loop's copy of a hit doesn't dull the one you just played
    if (!live && f.live && now - f.at < 120) return;
    f.at = now;
    f.v = v;
    f.live = live;
  }

  function tick(t) {
    frame = 0;
    if (dead || !size()) {
      lastRel = null; // out of sight: start afresh when it's back
      return;
    }
    const dt = Math.min(100, last ? t - last : 16);
    last = t;
    now = performance.now();
    const c = clock();
    // what the loop sounds as it reaches the line
    if (c.moving && lastRel != null && c.rel > lastRel && c.rel - lastRel < 1) eachNote(hits, len, lastRel, c.rel, c.once, sounded);
    lastRel = c.moving ? c.rel : null;
    let busy = false;
    for (const p of LANE_IDS) {
      const goal = want.includes(p) ? 1 : 0;
      if (weight[p] === goal) continue;
      weight[p] += (goal - weight[p]) * (still() ? 1 : 1 - Math.exp(-dt / 90));
      if (Math.abs(goal - weight[p]) < 0.01) weight[p] = goal;
      else busy = true;
    }
    for (const p of PIECES) if (glow(flashes[p.id])) busy = true;
    paint(c);
    if (c.moving || busy) frame = requestAnimationFrame(tick);
    else last = 0;
  }

  /** Draws again (and keeps going while anything moves). */
  function poke() {
    if (!frame && !dead) frame = requestAnimationFrame(tick);
  }

  const watch = new ResizeObserver(poke);
  watch.observe(canvas);

  return {
    /** The loop as it sounds, and its length in beats. */
    set(next, beats) {
      hits = next;
      len = beats;
      const kit = PIECES.filter((p) => next.some((x) => x.p === p.id)).map((p) => p.id).join();
      if (kit !== used) {
        used = kit;
        extra.clear();
      }
      want = lanesFor(hits, extra);
      poke();
    },
    /** You hit a drum. */
    hit(piece, vel) {
      now = performance.now();
      if (piece !== 'kick' && !want.includes(piece) && LANE_IDS.includes(piece)) {
        extra.add(piece);
        want = lanesFor(hits, extra);
      }
      strike(piece, vel, true);
      poke();
    },
    poke,
    destroy() {
      dead = true;
      cancelAnimationFrame(frame);
      watch.disconnect();
    },
  };
}
