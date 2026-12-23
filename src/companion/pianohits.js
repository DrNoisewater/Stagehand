/**
 * 4.62: what your keys did, decided right here the moment a key's message arrives (the PC keeps the score, by the same
 * rule): which note a key hit, a key nobody asked for, a note that went by, a note held or let go early.
 * Pure: no page, no 3D (test/companion-playing.test.mjs).
 *
 * notes: [[t, how long, midi, hand (0 left, 1 right), …], …] in order.
 */
export const EARLY = 0.12; // seconds, as on the PC (KeysJudge)
export const LATE = 0.16;
export const LASTS = { hit: 0.26, wrong: 0.36, miss: 0.42 }; // seconds a mark shows: short, so the next notes stay clear
const ON_TIME = 0.05; // seconds either side that count as dead on (4.65)
const LET_GO = 0.15; // let go this much before a note's end: early
const ALONG = 12; // seconds since your last key: until then you're playing along, and a note gone by is a miss

export class PianoHits {
  constructor() {
    this.notes = [];
    this.clear();
  }
  clear() {
    this.did = new Map(); // a note → 'hit', 'let' (let go early) or 'miss'
    this.held = new Map(); // your keys that are down: midi → { kind: 'hit' | 'wrong' | 'free', note, at }
    this.fx = []; // marks showing: { kind, midi, note, born (ms), way (a hit: -1 early, 0 on time, 1 late) }
    this.next = 0;
    this.last = -Infinity;
    this.playedAt = -Infinity;
  }
  /** The part changed (another song, level or hands): a fresh start, your keys still down. */
  part(notes) {
    if (notes === this.notes) return;
    const { held, playedAt } = this;
    this.notes = notes || [];
    this.clear();
    for (const [m, h] of held) this.held.set(m, { ...h, kind: 'free', note: null });
    this.playedAt = playedAt;
  }
  of(note) {
    return this.did.get(note);
  }
  /** A key went down at song time t. asked: the song is going (or waits for you). → the kind of press. */
  press(midi, t, wall, { asked = true, speed = 1 } = {}) {
    const k = Math.max(1, speed);
    let best = null;
    if (asked)
      for (let i = this._from(t - LATE * k); i < this.notes.length; i++) {
        const n = this.notes[i];
        if (n[0] - EARLY * k > t) break;
        if (n[2] !== midi || (this.did.has(n) && this.did.get(n) !== 'miss')) continue;
        if (!best || Math.abs(t - n[0]) < Math.abs(t - best[0])) best = n;
      }
    const kind = best ? 'hit' : asked ? 'wrong' : 'free';
    if (best) this.did.set(best, 'hit');
    this.held.set(midi, { kind, note: best, at: wall });
    const off = best ? t - best[0] : 0;
    const way = Math.abs(off) <= ON_TIME * k + 1e-9 ? 0 : off < 0 ? -1 : 1; // (4.65)
    if (kind !== 'free') this._show(kind, midi, best, wall, way);
    this.playedAt = wall;
    return kind;
  }
  release(midi, t) {
    const h = this.held.get(midi);
    this.held.delete(midi);
    if (h && h.note && h.note[0] + h.note[1] - t > LET_GO && h.note[1] > 0.3) this.did.set(h.note, 'let');
  }
  /** Time passes: notes gone by without their key are missed (while you're playing along). */
  step(t, wall, { playing = true, speed = 1 } = {}) {
    if (t < this.last - 0.3 || t > this.last + 1.5) {
      // the song jumped: from here on nothing has happened yet
      for (const n of [...this.did.keys()]) if (n[0] >= t - LATE) this.did.delete(n);
      this.next = this._from(t - 0.02);
      this.fx.length = 0;
    }
    this.last = t;
    const late = LATE * Math.max(1, speed);
    while (playing && this.next < this.notes.length && this.notes[this.next][0] + late < t) {
      const n = this.notes[this.next++];
      if (this.did.has(n) || wall - this.playedAt > ALONG * 1000) continue;
      this.did.set(n, 'miss');
      this._show('miss', n[2], n, wall);
    }
    for (let i = this.fx.length - 1; i >= 0; i--) if (wall - this.fx[i].born > LASTS[this.fx[i].kind] * 1000) this.fx.splice(i, 1);
  }
  _show(kind, midi, note, wall, way = 0) {
    // one mark on a key at a time: a hit right after a wrong press isn't covered by it
    this.fx = this.fx.filter((f) => f.midi !== midi);
    this.fx.push({ kind, midi, note, born: wall, way });
  }
  _from(t) {
    let lo = 0;
    let hi = this.notes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.notes[mid][0] < t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}

/**
 * Notes that start together in one hand, two keys or more, for the line that ties them: [{ t, lo, hi, hand }].
 * list: the notes showing, in order.
 */
export function chordsOf(list, close = 0.03) {
  const out = [];
  const open = [null, null];
  for (const n of list) {
    const h = n[3] ? 1 : 0;
    const c = open[h];
    if (c && n[0] - c.t <= close) (c.lo = Math.min(c.lo, n[2])), (c.hi = Math.max(c.hi, n[2])), c.n++;
    else out.push((open[h] = { t: n[0], lo: n[2], hi: n[2], hand: h, n: 1 }));
  }
  return out.filter((c) => c.n > 1);
}

/** How long it takes from your key to its light, the last presses' middle value (ms). */
export class Delay {
  constructor(keep = 24) {
    this.keep = keep;
    this.list = [];
    this.wait = [];
  }
  /** A key's message is here. pressed, now: both on this headset's clock (ms). */
  arrived(pressed, now) {
    if (now - pressed > -20 && now - pressed < 1000) this.wait.push({ pressed, way: Math.max(0, now - pressed) });
  }
  /** The picture being drawn will be seen at `seen`. */
  shown(seen) {
    for (const w of this.wait) this.list.push({ way: w.way, all: Math.max(0, seen - w.pressed) });
    this.wait.length = 0;
    if (this.list.length > this.keep) this.list.splice(0, this.list.length - this.keep);
  }
  /** { way: from the piano to the headset, all: to the light }, in ms, or null. */
  get now() {
    if (this.list.length < 3) return null;
    const m = (k) => this.list.map((x) => x[k]).sort((a, b) => a - b)[this.list.length >> 1];
    return { way: m('way'), all: m('all') };
  }
}
