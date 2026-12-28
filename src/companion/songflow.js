/**
 * Where the song is in each picture. The computer says where it is thirty times a second, over Wi-Fi, a little early or
 * a little late each time; the notes have to run evenly all the same. So they run by the headset's own pictures, and lean
 * towards what the computer says so gently that you can't see it: never backwards, never in jumps, the same at 72 and at
 * 120 pictures a second. Only a real jump (another place in the song) is a jump. Pure: test/companion-feel.test.mjs.
 */
export const JUMP = 0.15; // seconds apart: it has gone somewhere else
const LEAN = 0.35; // seconds it takes to lean back most of a small difference
const SLOW = 0.03; // the most that may bend the speed, while it's a small one
const QUICK = 0.3; // and when it's one you could hear
const HEARD = 0.045; // seconds apart: that's one you could hear

export class SongFlow {
  constructor() {
    this.at = null;
    this.t = 0;
  }
  /** The next picture is a new beginning: it stands where the computer says. */
  cut() {
    this.at = null;
  }
  /** want: where the computer's word puts the song now; t: this picture's time, ms; speed: the practice speed. → seconds. */
  step(want, t, speed = 1, playing = true) {
    const dt = Math.max(0, Math.min(0.25, (t - this.t) / 1000));
    this.t = t;
    if (this.at === null || !playing) return (this.at = want);
    this.at += dt * speed;
    const off = want - this.at;
    const far = Math.abs(off);
    if (far > JUMP * Math.max(1, speed)) return (this.at = want);
    const most = dt * speed * (far > HEARD ? QUICK : SLOW);
    const by = off * (1 - Math.exp(-dt / LEAN));
    this.at += Math.max(-most, Math.min(most, by));
    return this.at;
  }
}
