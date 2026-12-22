/**
 * 4.43: the piano in the headset: where each key sits on a real-size keyboard, and how two touched keys
 * (your lowest and your highest) put the picture on your piano. Pure: no page, no 3D (test/companion-piano.test.mjs).
 *
 * x runs along the keyboard (metres, 0 at the lowest key's left edge), the keys' fronts face you.
 */
export const WHITE_W = 0.0235; // a real piano's white key, 23.5 mm
export const BLACK_W = 0.0137;
export const WHITE_L = 0.15;
export const BLACK_L = 0.095;

const BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];
export const isBlack = (m) => BLACK[((m % 12) + 12) % 12];

/** A black key isn't quite over the crack between its two white ones: C♯ and F♯ sit a little low, E♭ and B♭ a little high. */
const LEAN = { 1: -0.0023, 3: 0.0023, 6: -0.0034, 8: 0, 10: 0.0034 };

/** The keys from lo to hi: [{ midi, black, x (middle), w }], and the whole width. */
export function keyLayout(lo, hi) {
  if (isBlack(lo)) lo--;
  if (isBlack(hi)) hi++;
  const keys = [];
  let whites = 0;
  for (let m = lo; m <= hi; m++) {
    if (isBlack(m)) keys.push({ midi: m, black: true, x: whites * WHITE_W + LEAN[((m % 12) + 12) % 12], w: BLACK_W });
    else {
      keys.push({ midi: m, black: false, x: (whites + 0.5) * WHITE_W, w: WHITE_W });
      whites++;
    }
  }
  return { lo, hi, keys, width: whites * WHITE_W };
}

/** A full piano, 88 keys: your piano's place is always kept against this one, whatever part of it you own or a song uses. */
export const FULL = [21, 108];
const full = keyLayout(...FULL);
const fullX = new Map(full.keys.map((k) => [k.midi, k.x - full.width / 2]));
/** Where a key's middle is along a full piano, from its middle (metres, a standard key's size), or null. */
export const keyX = (midi) => (fullX.has(midi) ? fullX.get(midi) : null);
/** The middle of the keys from lo to hi, along a full piano. */
export function middleOf(lo, hi) {
  const a = keyX(isBlack(lo) ? lo - 1 : lo);
  const b = keyX(isBlack(hi) ? hi + 1 : hi);
  return a == null || b == null ? 0 : (a + b) / 2;
}

const FINGER_Z = 0.05; // a fingertip near the front edge of a white key: this far from the middle of its length
const FINGER_Y = 0.005; // the headset's fingertip sits this much over the key it touches
export const MARK_SPAN = 0.45; // the two keys have to be this far apart to tell which way the piano is turned

/**
 * Two keys touched, a low and a high one, and where: the piano's place. a, b: { midi, p: [x, y, z], finger } (finger:
 * a fingertip near the key's front edge; else a point right on that spot).
 * → { pose: a full piano's { x, y, z, yaw, scale } } or { miss: 'close' | 'size' | 'height' | 'order' }.
 */
export function fromEnds(a, b) {
  const xa = keyX(a.midi);
  const xb = keyX(b.midi);
  if (xa == null || xb == null || xb <= xa) return { miss: 'order' };
  if (xb - xa < MARK_SPAN) return { miss: 'close' };
  const dx = b.p[0] - a.p[0];
  const dz = b.p[2] - a.p[2];
  const across = Math.hypot(dx, dz);
  const scale = across / (xb - xa);
  if (scale < 0.88 || scale > 1.12) return { miss: 'size' };
  const y = (m) => m.p[1] - (m.finger ? FINGER_Y : 0);
  if (Math.abs(y(a) - y(b)) > 0.05) return { miss: 'height' };
  const yaw = Math.atan2(-dz, dx);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  // from the point halfway between the two back to the middle of the whole keyboard
  const ox = -((xa + xb) / 2) * scale;
  const oz = -FINGER_Z * scale;
  return {
    pose: {
      x: (a.p[0] + b.p[0]) / 2 + c * ox + s * oz,
      y: (y(a) + y(b)) / 2,
      z: (a.p[2] + b.p[2]) / 2 - s * ox + c * oz,
      yaw,
      scale: Math.round(scale * 10000) / 10000,
    },
  };
}

/** The notes near now, for drawing: those starting before now + ahead and still sounding. */
export function nearNotes(notes, now, ahead) {
  const out = [];
  for (const n of notes) {
    if (n[0] > now + ahead) break;
    if (n[0] + Math.max(n[1], 0.08) < now) continue;
    out.push(n);
  }
  return out;
}
