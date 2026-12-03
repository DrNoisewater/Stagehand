/**
 * 4.43: the piano in the headset: where each key sits on a real-size keyboard, and how two fingertips
 * on your piano's end keys put the picture on it. Pure: no page, no 3D (test/companion-piano.test.mjs).
 *
 * x runs along the keyboard (metres, 0 at the lowest key's left edge), the keys' fronts face you.
 */
export const WHITE_W = 0.0235; // a real piano's white key, 23.5 mm
export const BLACK_W = 0.0137;
export const WHITE_L = 0.15;
export const BLACK_L = 0.095;

const BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];
export const isBlack = (m) => BLACK[((m % 12) + 12) % 12];

/** The keys from lo to hi: [{ midi, black, x (middle), w }], and the whole width. */
export function keyLayout(lo, hi) {
  if (isBlack(lo)) lo--;
  if (isBlack(hi)) hi++;
  const keys = [];
  let whites = 0;
  for (let m = lo; m <= hi; m++) {
    if (isBlack(m)) keys.push({ midi: m, black: true, x: whites * WHITE_W, w: BLACK_W });
    else {
      keys.push({ midi: m, black: false, x: (whites + 0.5) * WHITE_W, w: WHITE_W });
      whites++;
    }
  }
  return { lo, hi, keys, width: whites * WHITE_W };
}

/**
 * From your two index fingertips on the lowest and the highest key (points in the placement space,
 * metres), where the keyboard goes: { x, y, z } its middle, yaw (radians, turning about up), and scale
 * (your piano's keys against a standard key; between 0.8 and 1.25, else it's a miss and null).
 */
export function fromTips(left, right, lo, hi) {
  const lay = keyLayout(lo, hi);
  const dx = right.x - left.x;
  const dz = right.z - left.z;
  const across = Math.hypot(dx, dz);
  // the fingers sit in the middle of the end keys: one white key less than the whole width
  const want = lay.width - WHITE_W;
  if (!(across > 0.05) || want <= 0) return null;
  const scale = across / want;
  if (scale < 0.8 || scale > 1.25) return null;
  return {
    x: (left.x + right.x) / 2,
    y: Math.min(left.y, right.y) - 0.005, // the key tops, just under the fingertips
    z: (left.z + right.z) / 2 + 0.05 * scale, // fingers rest near the front: the keys' middle is a little farther
    yaw: Math.atan2(-dz, dx),
    scale: Math.round(scale * 1000) / 1000,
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
