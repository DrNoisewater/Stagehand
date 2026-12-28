/**
 * Buttons you really touch: a fingertip, or the tip of the blade in your hand, goes into the panel from the front, and
 * the button under it is pressed, that very moment, once. It has to have been in front first: sliding in from the side,
 * coming up from behind, or a panel that opens round your hand presses nothing. Pure: test/companion-feel.test.mjs.
 */
export const ON = 0.012; // metres: a fingertip this near is on it (your real finger is a little thicker than its tip)
export const OFF = 0.035; // and this far in front before it can press again
const DEEP = 0.25; // further behind than this in one picture: it wasn't aiming at the panel

export class Touch {
  constructor() {
    this.ready = false;
  }
  /** It presses nothing until it has been away. */
  spent() {
    this.ready = false;
  }
  /** Every picture. over: it's over the panel; z: how far in front of it (metres; behind is minus). → true: it went in just now. */
  step(over, z, on = ON, off = OFF) {
    if (z > off) return (this.ready = true), false;
    if (z > on) return false;
    const press = this.ready && over && z > -DEEP;
    this.ready = false;
    return press;
  }
}

/**
 * A straight blade from a (in the hand) to b (its tip), against a flat panel at z = 0. → how far along it goes in, 0 to 1,
 * or 1 when it doesn't (or comes from behind). at: where, [x, y].
 */
export function piercing(ax, ay, az, bx, by, bz, at) {
  const k = az > 0 && bz < 0 ? az / (az - bz) : 1;
  at[0] = ax + (bx - ax) * k;
  at[1] = ay + (by - ay) * k;
  return k;
}
