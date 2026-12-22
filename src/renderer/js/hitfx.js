/**
 * 4.61: what you see on the highway the moment you play a note right, in every highway style.
 *
 * It all happens where your eyes already are: at the strings, on that string and fret.
 * - on time: the note flashes, a whole ring opens round it, a light runs both ways along its string
 *   and spills onto the floor in front of it
 * - a little early or late: the same light, but only half a ring. Early: the top half, rising (the
 *   note was still on its way down to you). Late: the bottom half, falling (it was already past)
 * - a chord lights as one shape: its frame, not a ring per note
 * - a held note glows steadily while it rings, and goes dull the moment it doesn't
 * - a miss is quiet: a hollow grey note that sinks and is gone
 * - a streak is a line of light under the strings that grows outwards from your hand: 10, 25, 50, 100
 *
 * It only draws: which notes count is detect.js's business, and nothing here changes it. Drawn with the
 * highway's own light layers (highway3d.js), so every style gets it on top of its own sparks and floor.
 * No objects are made per frame.
 */
import { col, mixHex } from './highway3d.js';

/**
 * Hit feedback, in the highway's settings. flare: how white-hot the note itself goes (0..0.5), pop: the
 * flash round it, ring, run: the light along the string, spill: the light on the floor, sparks, hold: a held
 * note's glow, size: how far the ring opens, words: EARLY / LATE / MISS spelled out.
 */
export const HIT_LEVELS = {
  subtle: { flare: 0.3, pop: 0.5, ring: 0.5, run: 0.4, spill: 0.3, sparks: 0.4, hold: 0.55, size: 0.75, words: false },
  clear: { flare: 0.5, pop: 0.9, ring: 0.95, run: 0.85, spill: 0.7, sparks: 0.8, hold: 0.85, size: 1, words: false },
  big: { flare: 0.5, pop: 1.1, ring: 1, run: 1, spill: 1, sparks: 1.3, hold: 1, size: 1.4, words: true },
};
export const HIT_ROWS = [['subtle', 'Subtle'], ['clear', 'Clear'], ['big', 'Big']];
/** The player's choice. (The old Hit burst switch, turned off, is Subtle.) */
export const hitFeel = (prefs) => (HIT_LEVELS[prefs.hitFeel] ? prefs.hitFeel : prefs.hitBurst === false ? 'subtle' : 'clear');

/** ms from the note (real time, your timing check taken off) that still reads as on time. */
export const ON_TIME_MS = 50;
/** −1 early, 0 on time, 1 late. */
export const wayOf = (ms) => (ms === null || ms === undefined || Math.abs(ms) <= ON_TIME_MS ? 0 : ms < 0 ? -1 : 1);

/** The streak's steps: 0..1 in quarters at 10, 25, 50 and 100 in a row. */
export const streakStep = (n) => (n >= 100 ? 1 : n >= 50 ? 0.75 : n >= 25 ? 0.5 : n >= 10 ? 0.25 : 0);

const DARK = [0, 0, 0, 0];
const SEGS = 40; // round the ring; half of it is SEGS / 2
const COS = new Float32Array(SEGS + 1);
const SIN = new Float32Array(SEGS + 1);
for (let i = 0; i <= SEGS; i++) {
  COS[i] = Math.cos((i / SEGS) * Math.PI * 2);
  SIN[i] = Math.sin((i / SEGS) * Math.PI * 2);
}

const RUN_S = 0.36; // seconds the light takes along the string
const RING_S = 0.32;
const MISS_S = 0.42;

/** G, XF …: the highway's own measures (highway.js). */
export function createHitFx({ G, XF, anX0, anX1, noteX, laneC, laneW, strH, STRING, chordBox }) {
  /** Part of a ring, soft on both sides: half 0 all of it, 1 the top, −1 the bottom (its ends fade out). */
  function arc(L, x, y, z, rx, ry, th, hex, a, k, half) {
    if (a < 0.01) return;
    const from = half < 0 ? SEGS / 2 : 0;
    const n = half ? SEGS / 2 : SEGS;
    const w = th * 0.5;
    for (let i = 0; i < n; i++) {
      const p = from + i;
      const c0 = COS[p];
      const s0 = SIN[p];
      const c1 = COS[p + 1];
      const s1 = SIN[p + 1];
      const f0 = half ? Math.min(1, Math.sin((i / n) * Math.PI) * 1.6) : 1;
      const f1 = half ? Math.min(1, Math.sin(((i + 1) / n) * Math.PI) * 1.6) : 1;
      const k0 = col(hex, a * f0, k);
      const k1 = col(hex, a * f1, k);
      const ax = x + c0 * rx;
      const ay = y + s0 * ry;
      const bx = x + c1 * rx;
      const by = y + s1 * ry;
      L.q(ax - c0 * w, ay - s0 * w, z, ax, ay, z, bx, by, z, bx - c1 * w, by - s1 * w, z, DARK, k0, k1, DARK);
      L.q(ax, ay, z, ax + c0 * w, ay + s0 * w, z, bx + c1 * w, by + s1 * w, z, bx, by, z, k0, DARK, DARK, k1);
    }
  }
  /** One light travelling along a string from x: bright at its head, trailing off behind, soft above and below. */
  function runner(L, x, y, z, dir, u, reach, tail, tall, hex, a) {
    const e = 1 - (1 - u) * (1 - u); // quick at first, easing out
    const head = x + dir * reach * e;
    const back = x + dir * Math.max(0, reach * e - tail);
    const nose = head + dir * 0.22;
    const c = col(hex, a, 1.7);
    L.q(back, y, z, head, y, z, head, y + tall, z, back, y + tall, z, DARK, c, DARK, DARK);
    L.q(back, y - tall, z, head, y - tall, z, head, y, z, back, y, z, DARK, DARK, c, DARK);
    L.q(head, y, z, nose, y, z, nose, y + tall, z, head, y + tall, z, c, DARK, DARK, DARK);
    L.q(head, y - tall, z, nose, y - tall, z, nose, y, z, head, y, z, DARK, DARK, DARK, c);
    // its white-hot core, as thin as the string
    const w = col('#ffffff', a, 1.6);
    L.q(back, y - 0.02, z, head, y - 0.02, z, head, y + 0.02, z, back, y + 0.02, z, DARK, w, w, DARK);
  }
  /** Light on the floor just in front of the strings (never behind them, where the next notes are). */
  function spill(L, x0, x1, hex, a) {
    if (a < 0.01) return;
    const c = col(hex, a, 1.3);
    const m = (x1 - x0) * 0.22;
    const zf = -0.75;
    L.q(x0 + m, 0.013, 0, x1 - m, 0.013, 0, x1 - m, 0.013, zf, x0 + m, 0.013, zf, c, c, DARK, DARK);
    L.q(x0 - m, 0.013, 0, x0 + m, 0.013, 0, x0 + m, 0.013, zf, x0 - m, 0.013, zf, DARK, c, DARK, DARK);
    L.q(x1 - m, 0.013, 0, x1 + m, 0.013, 0, x1 + m, 0.013, zf, x1 - m, 0.013, zf, c, DARK, DARK, DARK);
  }
  /** A stretch of the light under the strings, from x0 to x1: colours at its left and right, and its thin bright line's. */
  function band(L, x0, x1, y, front, cl, cr, ll, lr) {
    L.q(x0, y, 0, x1, y, 0, x1, y, front, x0, y, front, cl, cr, DARK, DARK);
    L.q(x0, y, 0.14, x1, y, 0.14, x1, y, 0, x0, y, 0, DARK, DARK, cr, cl);
    L.q(x0, y + 0.002, -0.022, x1, y + 0.002, -0.022, x1, y + 0.002, 0.022, x0, y + 0.002, 0.022, ll, lr, lr, ll);
  }
  /** A soft bar of light along an edge: a line th thick, from (x0, y0) to (x1, y1), level or upright. */
  function edge(L, x0, y0, x1, y1, z, th, c) {
    if (y0 === y1) {
      L.q(x0, y0 - th, z, x1, y0 - th, z, x1, y0, z, x0, y0, z, DARK, DARK, c, c);
      L.q(x0, y0, z, x1, y0, z, x1, y0 + th, z, x0, y0 + th, z, c, c, DARK, DARK);
    } else {
      L.q(x0 - th, y0, z, x0, y0, z, x0, y1, z, x0 - th, y1, z, DARK, c, c, DARK);
      L.q(x0, y0, z, x0 + th, y0, z, x0 + th, y1, z, x0, y1, z, c, DARK, DARK, c);
    }
  }

  return {
    /**
     * One hit. h: { at, until, way, dead, ring (0..1: still sounding) }, own: the style has sparks or a ring of
     * its own on an on-time hit (this one is fainter then), calm: less movement (the lights fade where they are instead of travelling), soft: how
     * strong the flash and the held glow are (less in a style whose picture blooms by itself).
     */
    hit(R3, h, tg, an, now, t, F, calm, own, soft = 1) {
      const L = R3.L.soft;
      const age = Math.max(0, (now - h.at) / 1000);
      const holding = t < h.until;
      const way = h.way || 0;
      const chord = h.chord;
      // the light along each string, and the steady glow while it's held
      const u = age / RUN_S;
      for (const nt of tg.notes) {
        if (nt.linked) continue;
        const hex = STRING[nt.s];
        const x = noteX(nt, an);
        const y = strH(nt.s);
        const lw = laneW(Math.max(1, nt.f || an.fret));
        if (u < 1) {
          const a = F.run * (1 - u) * (chord ? 0.7 : 1) * (nt.mute ? 0.5 : 1);
          if (calm) {
            L.halo(x, y, -0.072, lw * 1.8, G.gy * 0.4, hex, a * 0.6, 1.4);
          } else {
            const reach = lw * 3.8 * F.size;
            for (let d = -1; d <= 1; d += 2) runner(L, x, y, -0.072, d, u, reach, lw * 1.9, G.gy * 0.42, hex, a);
          }
        }
        if (holding && age > 0.08) {
          const k = F.hold * h.ring * Math.min(1, (age - 0.08) / 0.12);
          if (k > 0.02) {
            const w = nt.f === 0 ? (anX1(an) - anX0(an)) * 0.5 : lw * 0.62;
            L.halo(x, y, -0.071, w * 1.25, G.gy * 0.85, hex, 0.55 * k * soft, 1.5);
            if (!chord) spill(L, nt.f === 0 ? anX0(an) : XF(nt.f - 1), nt.f === 0 ? anX1(an) : XF(nt.f), hex, 0.3 * k * F.spill);
          }
        }
      }
      if (age > 0.45) return;
      const p = Math.min(1, age / RING_S);
      const open = calm ? 0.35 : 1 - (1 - p) * (1 - p) * (1 - p);
      const fade = (1 - p) * (1 - p);
      const drift = calm ? 0 : way * open * G.gy * -0.7; // early rises, late falls
      const pop = F.pop * soft * Math.exp(-age / 0.075);
      if (chord) {
        // one shape: the frame the chord came in, from its lowest string to its highest
        const [xa, xb] = chordBox(tg, an);
        let lo = Infinity;
        let hi = -Infinity;
        for (const nt of tg.notes) {
          lo = Math.min(lo, strH(nt.s));
          hi = Math.max(hi, strH(nt.s));
        }
        const hex = STRING[tg.notes[0].s];
        const top = STRING[tg.notes[tg.notes.length - 1].s];
        const g = open * 0.2 * F.size;
        const x0 = xa - g;
        const x1 = xb + g;
        const y0 = lo - G.gy * 0.62 - g + drift;
        const y1 = hi + G.gy * 0.62 + g + drift;
        const ym = (y0 + y1) / 2;
        const th = 0.06 + 0.07 * (1 - p);
        const a = 0.9 * F.ring * fade;
        const hot = col(mixHex(lo === strH(tg.notes[0].s) ? hex : top, '#ffffff', 0.55, 8), a, 1.8);
        const hot2 = col(mixHex(lo === strH(tg.notes[0].s) ? top : hex, '#ffffff', 0.55, 8), a, 1.8);
        const side = col('#ffffff', a * 0.8, 1.6);
        if (way <= 0) edge(L, x0, y1, x1, y1, -0.076, th, hot2);
        if (way >= 0) edge(L, x0, y0, x1, y0, -0.076, th, hot);
        const ya = way < 0 ? ym : y0;
        const yb = way > 0 ? ym : y1;
        edge(L, x0, ya, x0, yb, -0.076, th, side);
        edge(L, x1, ya, x1, yb, -0.076, th, side);
        if (pop > 0.03) L.halo((xa + xb) / 2, ym - drift, -0.07, (xb - xa) * 0.62, (hi - lo) * 0.5 + G.gy * 1.1, '#ffffff', 0.32 * pop, 1.2, 'z', 24);
        spill(L, xa, xb, hex, 0.55 * F.spill * Math.exp(-age / 0.16));
        return;
      }
      for (const nt of tg.notes) {
        if (nt.linked) continue;
        const hex = STRING[nt.s];
        const x = noteX(nt, an);
        const y = strH(nt.s);
        const lw = laneW(Math.max(1, nt.f || an.fret));
        const open0 = nt.f === 0;
        const w = open0 ? (anX1(an) - anX0(an)) * 0.5 : lw * 0.42;
        const m = nt.mute ? 0.55 : 1;
        if (pop > 0.03) {
          // the note itself goes white-hot for a blink (its own shape, crisp), with a soft flash of its colour round it
          const hw = open0 ? w - 0.12 : lw * 0.26;
          const hh = G.gy * (open0 ? 0.13 : 0.36);
          R3.L.glow.up(x - hw, x + hw, y - hh, y + hh, -0.079, col('#ffffff', Math.min(1, 0.9 * pop * m), 1.2));
          L.halo(x, y, -0.073, w * 1.55, G.gy * 1.1, mixHex(hex, '#ffffff', 0.2, 8), 0.85 * pop * m, 1.7);
        }
        spill(L, open0 ? anX0(an) : XF(nt.f - 1), open0 ? anX1(an) : XF(nt.f), hex, 0.7 * F.spill * m * Math.exp(-age / 0.16));
        if (p >= 1) continue;
        // the ring: the string's colour, white-hot inside at first
        const rx = open0 ? w + lw * (0.1 + 0.5 * open * F.size) : w * (1.25 + 0.8 * open * F.size); // an open string's hugs its bar
        const ry = open0 ? G.gy * (0.55 + 0.6 * open * F.size) : Math.max(G.gy * 0.6, w * 0.6) * (1.2 + 0.55 * open * F.size);
        const th = (0.1 + 0.12 * (1 - p)) * (way ? 1.35 : 1);
        const a = F.ring * fade * m * (own && !way ? 0.7 : 1);
        arc(L, x, y + drift, -0.075, rx, ry, th, mixHex('#ffffff', hex, Math.min(1, 0.25 + p * 1.6), 8), a, 2.1, -way);
        if (h.dead && !way && !open0 && p > 0.12) arc(L, x, y, -0.074, rx * 0.74, ry * 0.74, th * 0.55, hex, a * 0.9, 1.8, 0); // dead on: a second ring inside
      }
    },

    /** One miss: a hollow grey note, sinking and gone. Nothing lights and nothing is red. */
    miss(R3, age, tg, an, F) {
      const p = age / MISS_S;
      if (p >= 1) return;
      const L = R3.L.alpha;
      const a = 0.75 * (1 - p) * (0.6 + 0.4 * F.pop);
      const c = col('#9aa3b8', a);
      const drop = p * p * G.gy * 0.9;
      for (const nt of tg.notes) {
        if (nt.linked) continue;
        const open0 = nt.f === 0;
        const x0 = open0 ? anX0(an) + 0.1 : laneC(nt.f) - laneW(nt.f) * 0.27;
        const x1 = open0 ? anX1(an) - 0.1 : laneC(nt.f) + laneW(nt.f) * 0.27;
        const hh = G.gy * (open0 ? 0.13 : 0.36) * (1 - 0.25 * p);
        const y = strH(nt.s) - drop;
        const r = 0.035;
        const z = -0.078;
        L.up(x0, x1, y - hh, y + hh, z, col('#1c2030', a * 0.55));
        L.up(x0, x1, y + hh - r, y + hh, z - 0.002, c);
        L.up(x0, x1, y - hh, y - hh + r, z - 0.002, c);
        L.up(x0, x0 + r, y - hh, y + hh, z - 0.002, c);
        L.up(x1 - r, x1, y - hh, y + hh, z - 0.002, c);
      }
    },

    /**
     * The streak: a line of light along the foot of the strings. w: 0..1 (streakStep, eased): your hand
     * position first, then further out at each step until the whole neck is lit. up: seconds since the last
     * step was reached (a light runs out along it once). Behind the fret numbers, never on the notes.
     */
    streak(R3, w, a, up, rail, hotHex, calm) {
      if (w < 0.01) return;
      const L = R3.L.soft;
      const reach = Math.max(0, (w - 0.25) / 0.75) ** 1.4;
      const xa = anX0(a) + (XF(0) - anX0(a)) * reach;
      const xb = anX1(a) + (XF(24) - anX1(a)) * reach;
      // heating up: the lane's own colour, through white, to its hot colour
      const hex = w <= 0.5 ? mixHex(rail, mixHex(hotHex, '#ffffff', 0.5, 8), (w - 0.25) * 4, 12) : mixHex(mixHex(hotHex, '#ffffff', 0.5, 8), hotHex, (w - 0.5) * 2, 12);
      const k = Math.min(1, w / 0.25);
      const c = col(hex, k * (0.26 + 0.3 * w), 1.3);
      const line = col(mixHex(hex, '#ffffff', 0.28, 8), k * (0.5 + 0.4 * w), 1.6);
      const y = 0.014;
      const fade = 0.9; // its ends melt away
      const front = -0.32 - 0.2 * w;
      band(L, xa - fade, xa, y, front, DARK, c, DARK, line);
      band(L, xa, xb, y, front, c, c, line, line);
      band(L, xb, xb + fade, y, front, c, DARK, line, DARK);
      if (up < 0.9 && !calm) {
        const p = up / 0.9;
        const e = 1 - (1 - p) * (1 - p);
        const mid = (anX0(a) + anX1(a)) / 2;
        const s = col('#ffffff', 0.75 * (1 - p), 1.6);
        for (let d = -1; d <= 1; d += 2) {
          const x = mid + ((d < 0 ? xa : xb) - mid) * e;
          const b = x - d * 1.5;
          L.q(b, y + 0.004, -0.2, x, y + 0.004, -0.2, x, y + 0.004, 0, b, y + 0.004, 0, DARK, DARK, s, DARK);
          L.q(b, y + 0.004, 0, x, y + 0.004, 0, x, y + 0.004, 0.1, b, y + 0.004, 0.1, DARK, s, DARK, DARK);
        }
      }
    },
  };
}

/**
 * Is a held note still sounding, and still the right one? Fed with what the guitar is heard doing while the
 * note rings (loudness and pitch, already worked out for the scoring). h.ring eases 0..1.
 */
export function hearHold(h, tg, f, t, dt, { alone, bend, shift }) {
  if (h.peak === undefined || t - tg.t < 0.25) h.peak = Math.max(h.peak || 0, f.rms);
  let ok = f.rms > Math.max(0.004, h.peak * 0.045); // a let-go string drops far below this at once
  if (ok && alone && tg.notes.length === 1 && f.midi !== null && f.midi !== undefined && t - tg.t > 0.15) {
    const nt = tg.notes[0];
    const to = nt.slideTo ?? nt.slideUnpitchTo ?? nt.f;
    const lo = Math.min(0, to - nt.f) - 1.3;
    const hi = Math.max(0, to - nt.f, bend) + 1.3;
    let d = f.midi - nt.midi - shift;
    d -= Math.round(d / 12) * 12; // an octave out is the ear, not the player
    ok = (d >= lo && d <= hi) || (d + 12 >= lo && d + 12 <= hi) || nt.harmonic || nt.pinchHarmonic;
  }
  h.off = ok ? 0 : (h.off || 0) + dt;
  const want = h.off > 0.12 ? 0 : 1; // a tenth of a second's doubt isn't letting go
  h.ring += (want - h.ring) * Math.min(1, dt / (want ? 0.05 : 0.07));
}
