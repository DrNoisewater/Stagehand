/**
 * Singing that meets you where you are.
 *
 * Most people who "can't sing" are singing the tune, only not where the game was listening: a few keys lower because the
 * singer's range isn't theirs, or a moment late because the microphone, the PC and the headphones each take their time.
 * This listens to how you really sing and works both out:
 *
 * - your key: when you keep to the tune a steady distance away from it, that's your key, and the notes come to you
 *   (whole octaves never count, on any level);
 * - your timing: the delay that makes your voice and the words line up best. Learned as you sing, a little at a time, and
 *   remembered by the lane for the microphone you use.
 *
 * No page and no microphone here, so it runs in the tests.
 */
import { foldCents, noteAt } from './sing.js';

const EVERY = 0.03; // seconds between the readings kept
const WINDOW = 40; // seconds of singing looked back on for the timing
const KEY_WINDOW = 14; // and for the key: a singer settles into another one between verse and chorus
const MOST = 0.36; // the longest delay believed (seconds)

export class SingHelp {
  constructor({ delay = 0.1 } = {}) {
    this.delay = delay;
    this.reset();
  }
  /** Another song, or from the top: the key is found afresh, the timing is kept. */
  reset() {
    this.key = 0;
    this.heard = []; // { t: the song's clock when it came in, m: note or null, v: the song's speed }
    this.lookAt = 0;
  }
  push(t, midi, speed = 1) {
    const last = this.heard[this.heard.length - 1];
    if (last && t < last.t) this.heard = []; // (a jump back)
    else if (last && t - last.t < EVERY) return;
    this.heard.push({ t, m: Number.isFinite(midi) ? midi : null, v: speed });
    if (this.heard.length > 64 && this.heard[0].t < t - WINDOW - 5) this.heard.splice(0, 32);
  }

  /** The word being sung at each reading, were the delay d. */
  _words(syl, d) {
    const out = [];
    let i = 0;
    for (const x of this.heard) {
      const t = x.t - d * x.v;
      while (i < syl.length && syl[i].t + syl[i].d <= t) i++;
      out.push(i < syl.length && syl[i].t <= t ? [syl[i], t] : null);
    }
    return out;
  }

  /**
   * Looks at the singing so far (once a second is plenty). key: may it move the key?
   * → what changed: { key, delay } (each only when it did)
   */
  look(syl, { key = true, timing = true } = {}) {
    const H = this.heard;
    const now = H.length ? H[H.length - 1].t : 0;
    const changed = {};
    if (H.length < 60) return changed;
    if (key) {
      const k = this._key(this._words(syl, this.delay), now);
      if (k !== null && k !== this.key) changed.key = this.key = k;
    }
    if (timing) {
      const d = this._delay(syl);
      if (d !== null && Math.abs(d - this.delay) > 0.012) changed.delay = this.delay = Math.round((this.delay + (d - this.delay) * 0.5) * 1000) / 1000;
    }
    return changed;
  }

  /**
   * The key you're in, against the tune: 0, or a steady −5…6 semitones; null when there's no telling. It has to be the
   * tune you're singing in it: one note held through everything sits a steady distance from one of the song's notes
   * too, so at least three different notes must agree (fewer when the song has no more).
   */
  _key(words, now) {
    const bins = new Map(); // the note asked for → quarter semitones round the octave
    let n = 0;
    this.heard.forEach((x, i) => {
      const w = words[i];
      if (!w || x.m === null || x.t < now - KEY_WINDOW || w[0].p === null) return;
      if (w[1] - w[0].t < 0.08) return; // (the slide onto the note)
      const want = noteAt(w[0], w[1]);
      const pc = ((Math.round(want) % 12) + 12) % 12;
      if (!bins.has(pc)) bins.set(pc, new Float64Array(49));
      const b = bins.get(pc);
      n++;
      b[48]++;
      b[(((Math.round((foldCents(x.m, want) / 100) * 4) % 48) + 48) % 48)]++;
    });
    if (n * EVERY < 2.5) return null;
    /** How much of it sits within a semitone or so of k (nearer counts more), and how many different notes say so. */
    const share = (k) => {
      let s = 0;
      let notes = 0;
      for (const b of bins.values()) {
        let own = 0;
        for (let o = -6; o <= 6; o++) own += b[(((k * 4 + o) % 48) + 48) % 48] * (1 - Math.abs(o) / 9);
        s += own;
        if (b[48] * EVERY > 0.2 && own / b[48] > 0.35) notes++;
      }
      return { s: s / n, notes };
    };
    const asked = [...bins.values()].filter((b) => b[48] * EVERY > 0.2).length;
    let best = { k: 0, ...share(0) };
    for (let k = -5; k <= 6; k++) {
      const x = share(k);
      if (x.s > best.s) best = { k, ...x };
    }
    // it has to be plainly better than where you are now, and home (0) is always a little nearer
    const need = best.k === 0 ? 0.06 : 0.14;
    if (best.k === this.key || best.s <= 0.42 || best.s <= share(this.key).s + need) return null;
    return best.k === 0 || best.notes >= Math.max(2, Math.min(3, asked)) ? best.k : null;
  }

  /** The delay that lines your voice up with the words best; null when none is plainly better. */
  _delay(syl) {
    const H = this.heard;
    const last = H[H.length - 1].t;
    const fit = (d) => {
      let s = 0;
      let n = 0;
      let i = 0;
      for (const x of H) {
        if (x.t < last - WINDOW) continue;
        const t = x.t - d * x.v;
        while (i < syl.length && syl[i].t + syl[i].d <= t) i++;
        const w = i < syl.length && syl[i].t <= t ? syl[i] : null;
        if (!w && x.m === null) continue; // (silence where there's nothing to sing says nothing)
        n++;
        if (!w || x.m === null) continue;
        s += w.p === null ? 0.6 : 0.35 + 0.65 * Math.max(0, 1 - Math.abs(foldCents(x.m - this.key, noteAt(w, t))) / 200);
      }
      return n * EVERY > 6 ? s / n : 0;
    };
    const here = fit(this.delay);
    let best = this.delay;
    let top = here;
    for (let d = 0; d <= MOST + 1e-6; d += 0.02) {
      const f = fit(d);
      if (f > top) (top = f), (best = d);
    }
    return top > here + 0.008 && top > 0.3 ? best : null;
  }
}

/** "3 half steps lower", for the lane. */
export const keyWords = (k) => (k ? `${Math.abs(k)} half ${Math.abs(k) === 1 ? 'step' : 'steps'} ${k < 0 ? 'lower' : 'higher'}` : '');
