/**
 * The shape of the 12-hole ocarina, in centimetres: its body and where every hole is. Shared by the 3D picture
 * (ocarina-stage.js) and the tool that worked out how the hands hold it (tools/pose-ocarina.mjs).
 *
 * As you see it when you play: x to your right, y up out of the face with the finger holes, z towards you (the
 * mouthpiece). Your left hand is on the left; the thumb holes are underneath.
 */
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const LEFT = -8.3; // the round end
export const RIGHT = 9.4; // the tail
/** Half the width of the body (front to back) at x: fat on the left, a tapering tail on the right. */
export function halfDepth(x) {
  const u = (x - LEFT) / (RIGHT - LEFT); // 0 to 1
  if (u <= 0 || u >= 1) return 0;
  const cap = Math.sqrt(Math.min(1, u / 0.24) * (2 - Math.min(1, u / 0.24)));
  const v = Math.min(1, (1 - u) / 0.07);
  const tip = Math.sqrt(v * (2 - v));
  return (3.75 - 2.55 * smooth(0.36, 1.02, u)) * cap * tip;
}
export const halfHeight = (x) => halfDepth(x) * 0.74;
/** The middle line: the tail curves away from you, like a sweet potato's. */
export const middle = (x) => -0.2 - (x > 0 ? 0.021 : 0.006) * x * x;
/** Height of the face at (x, z); side -1: the underside. */
export function faceY(x, z, side = 1) {
  const d = halfDepth(x);
  const k = d ? (z - middle(x)) / d : 1;
  return side * halfHeight(x) * Math.sqrt(Math.max(0, 1 - k * k));
}
/** Straight out of the clay at (x, z): [x, y, z]. */
export function faceNormal(x, z, side = 1) {
  const e = 0.05;
  const dx = (faceY(x + e, z, side) - faceY(x - e, z, side)) / (2 * e);
  const dz = (faceY(x, z + e, side) - faceY(x, z - e, side)) / (2 * e);
  const n = [-dx * side, 1, -dz * side];
  const l = Math.hypot(...n);
  return [n[0] / l, (side * n[1]) / l, n[2] / l];
}
/** How far a point is from the clay, roughly (below 0: inside it). */
export function clearance(x, y, z) {
  const cx = Math.max(LEFT + 0.6, Math.min(RIGHT - 0.4, x));
  const d = Math.max(0.4, halfDepth(cx));
  const h = Math.max(0.3, halfHeight(cx));
  const k = Math.hypot(y / h, (z - middle(cx)) / d);
  const side = (k - 1) * (Math.min(d, h) + Math.abs(d - h) * (k ? Math.abs((z - middle(cx)) / d) / k : 0));
  return x === cx ? side : Math.max(side, Math.abs(x - cx) - 0.4);
}
/** Each hole: where it is on the face (side 1) or underneath (side -1), and how big. */
export const HOLE_AT = {
  LI: { x: -1.35, z: 1.2, r: 0.46, side: 1 },
  LM: { x: -2.05, z: -0.7, r: 0.5, side: 1 },
  LR: { x: -3.65, z: -1.85, r: 0.46, side: 1 },
  LP: { x: -5.7, z: -1.75, r: 0.4, side: 1 },
  RI: { x: 1.75, z: 0.75, r: 0.46, side: 1 },
  RM: { x: 2.8, z: -0.85, r: 0.42, side: 1 },
  RR: { x: 4.55, z: -1.45, r: 0.42, side: 1 },
  RP: { x: 6.6, z: -1.05, r: 0.38, side: 1 },
  SL: { x: -1.39, z: -1.31, r: 0.21, side: 1 },
  SR: { x: 2.32, z: -1.53, r: 0.21, side: 1 },
  LT: { x: -3.1, z: 0.5, r: 0.55, side: -1 },
  RT: { x: 3.3, z: -0.1, r: 0.52, side: -1 },
};
/** The mouthpiece: from the body towards you. */
export const MOUTH = { x: -0.6, z0: 2.4, z1: 7.6, w0: 1.9, w1: 1.15, h0: 1.35, h1: 0.5, y0: 0.1, y1: 0.55 };
