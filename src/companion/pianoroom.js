/**
 * Your piano's place in the room. 4.62: set once, then locked. While it's locked nothing you do moves it: not a note
 * you play, not where you look or lean, not another song or another number of keys. Only two things can:
 *   1. you, with Move piano;
 *   2. the headset correcting its own idea of the room: the spot it holds on to (roomanchor.js) or a recentre
 *      (headspace.js). That keeps the picture on the same real keys.
 * It gets there by marking your two end keys (pianomark.js), by taking hold of its ends and pulling them onto yours
 * (grab), or by playing (pianofind.js). 4.62.1: found by playing, it only locks once your notes pin down both ends of
 * the keyboard; until then each one still puts it right, in a glide too slow to see. (It used to lock after three to
 * eight notes: right under your hands, but turned by up to 4 cm at the ends, for good.) Locked, nothing you play
 * moves it: your fingertips only check it. When they keep landing beside their keys, all the same way, the menu's Place
 * page offers to put it back (putBack). 4.63.1 (the user: “NO, let me play!”): that never stops the song or asks; the
 * tool bar at your waist (toolbar.js) moves it a step at a time while you play (tweak).
 * Pure: no page, no 3D (test/companion-pianofind.test.mjs, test/companion-room.test.mjs).
 *
 * The place kept is always a full piano's (88 keys), so a song that shows fewer keys moves nothing.
 */
import { PianoKeeper, Tips, findPiano, toKeys, toRoom, LANDS } from './pianofind.js';
import { keyX, middleOf, isBlack, FULL } from './pianolay.js';
import { PianoMark, presser } from './pianomark.js';

export const TIPS = [4, 9, 14, 19, 24]; // the five fingertips among a hand's 25 joints
export const TRIM = { x: [-0.12, 0.12], y: [-0.12, 0.12], z: [-0.12, 0.12], yaw: [-0.18, 0.18], scale: [-0.12, 0.12] };
export const TRIM_STEP = { x: 0.002, y: 0.002, z: 0.002, yaw: 0.0044, scale: 0.0025 }; // 2 mm, a quarter of a degree, 3 mm of a full piano's width
const QUICK = { x: 0.003, y: 0.003, z: 0.003, yaw: 0.005, scale: 0.0025 }; // the tool bar's steps: 3 mm, a third of a degree
const NONE = { x: 0, y: 0, z: 0, yaw: 0, scale: 0 };
const SETTLE = 14; // notes, at the least, after it's first found that still put it right; then, once they pin it down:
const PINNED = 0.012; // metres the end keys may still be out, by how far apart the notes were, and how many
const ENOUGH = 70; // notes after which it's as good as it gets
const PROOF = 6; // notes in a row that land on their keys while you're putting it right by hand: it locks by itself
const LANDS_DEEP = 0.014; // metres: how differently deep fingers land on keys
export const GRIP_Y = 0.07; // the handles float this far over the end keys, at their front edge
const GRIP_Z = 0.075;
const ANCHOR_WAIT = 8; // seconds given to the headset to find last time's spot
const OFF = 0.016; // metres along the keys (two thirds of a key): fingers landing this far off, all the same way, mean it moved

const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Pose b, given from pose a, in the room; and the other way round. (Turned about up only.) */
export function compose(a, b) {
  const [x, y, z] = toRoom({ ...a, scale: 1 }, b.x, b.y, b.z);
  return { x, y, z, yaw: turn(a.yaw + b.yaw), scale: b.scale || 1 };
}
export function relative(a, p) {
  return { ...toKeys({ ...a, scale: 1 }, [p.x, p.y, p.z]), yaw: turn(p.yaw - a.yaw), scale: p.scale || 1 };
}
/** A full piano's place as the place of only its keys lo to hi, and back. */
export function forKeys(pose, lo, hi) {
  const [x, y, z] = toRoom(pose, middleOf(lo, hi), 0, 0);
  return { ...pose, x, y, z };
}
export function fromKeys(pose, lo, hi) {
  const [x, y, z] = toRoom(pose, -middleOf(lo, hi), 0, 0);
  return { ...pose, x, y, z };
}
const clean = (o) => (o && ['x', 'y', 'z', 'yaw'].every((k) => Number.isFinite(o[k])) ? { x: o.x, y: o.y, z: o.z, yaw: o.yaw, scale: Number(o.scale) || 1 } : null);
const middle = (a) => {
  const b = a.slice().sort((x, y) => x - y);
  return b.length ? b[b.length >> 1] : 0;
};

/** How far apart two places of the piano are where it matters: the worst of its two end keys (metres). */
export function endsApart(a, b) {
  const h = keyX(FULL[1]);
  return Math.max(...[-h, h].map((x) => {
    const p = toRoom(a, x, 0, 0);
    const q = toRoom(b, x, 0, 0);
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  }));
}

export class PianoRoom {
  /** saved: what save() last got: { v, uuid, off, locked, keys }. */
  constructor({ saved = null, save = () => {} } = {}) {
    const s = saved && typeof saved === 'object' ? saved : {};
    this.save = save;
    this.uuid = typeof s.uuid === 'string' ? s.uuid : null; // the spot's name in the headset
    this.off = clean(s.off); // the piano, from the spot
    // before 4.62 it followed the notes, with your own adjustment on top: that place is worth a look before it's trusted
    const t = clean(s.trim);
    if (this.off && t) this.off = { ...compose({ ...this.off }, t), scale: this.off.scale };
    this.sure = s.v === 2 && s.locked === true;
    this.keys = Array.isArray(s.keys) && s.keys.length === 2 && s.keys.every((k) => k >= 21 && k <= 108) ? s.keys : null; // the keys your piano has, once marked
    this.size = (this.off && this.off.scale) || Number(s.size) || 1;
    this.keeper = new PianoKeeper();
    this.begin();
  }
  /** VR starts (or ends): the room is new, only the spot carries over. */
  begin() {
    if (this.state === 'settle' && this.settled >= SETTLE) this.lock(); // (well found: kept for next time)
    this.keeper.set(null);
    this.keeper.scale = this.size;
    this.pose = null; // a full piano's place in the room
    this.shown = null; // what's drawn: the same, but the first few corrections glide
    this.state = this.uuid && this.off ? 'wait' : 'look'; // wait, look, settle, fit, locked
    this.marker = null; // marking the two ends
    this.unsure = null; // locked, but it may be out of place: 'room' (the headset lost it), 'fingers'
    this.kept = null; // where it was before Move piano
    this.moved = { ...NONE }; // how far you've put it right by hand
    this.soft = false;
    this.range = this.range || null;
    this.tips = new Tips();
    this.queue = [];
    this.at = null; // the spot now
    this.settled = 0;
    this.moveAnchor = false;
    this.back = false;
    this.since = -Infinity; // when it last found its place
    this.startAt = null;
    this.easeTo = 0;
    this.recent = []; // the last notes, with the fingertips: for checking, and finding it again
    this._fresh();
    this.proof = []; // while it's put right by hand: how far beside their keys the last notes landed
    this.held = new Map(); // hands holding a handle: who → { which, at }
    this.fixed = 0; // metres the headset has corrected itself by since it was locked, all together
  }
  _fresh() {
    this.lands = []; // where fingers landed against their keys since it was locked: { t, x, y, z }
    this.bias = null; // how they landed at first (a headset sees fingertips a little off): drift is counted from there
    this.agreed = false; // you said it's on your keys, however your fingers look
  }
  get found() {
    return !!this.pose;
  }
  get locked() {
    return this.state === 'locked';
  }
  /** The outline of every key shows, to compare with the real ones. */
  get outline() {
    return this.state === 'fit' || (this.locked && !!this.unsure);
  }
  /** Wants a (new) spot in the room to hang on: just locked, or locked somewhere else. */
  get wantsAnchor() {
    return (this.locked || this.state === 'settle') && !!this.pose && (!this.at || this.moveAnchor);
  }
  /** A key moved on your piano; t: when, in seconds on the headset's clock. */
  key(on, midi, t) {
    if (on && this.queue.length < 60) this.queue.push({ midi, t });
  }

  // ------------------------------------------------- setting it, by you --
  /** Marks the two ends. Until both are marked, what was there stays. */
  mark(size) {
    this.marker = new PianoMark(size || 88);
    this.queue.length = 0;
  }
  unmark() {
    this.marker = null;
  }
  /** Move piano: it can be put right (and marked afresh) until it's locked again. */
  move() {
    if (!this.pose || this.state === 'fit') return;
    this.soft = this.state === 'settle'; // (just found: the notes you play go on putting it right, until you do)
    this.kept = { pose: { ...this.pose }, state: this.state };
    this.state = 'fit';
    this.moved = { ...NONE };
    this.unsure = null;
    this.proof.length = 0;
  }
  /** Line it up by hand: from where it is, or, when nobody has found it yet, from where its keys are drawn (as view() has it). */
  guess(v) {
    this.marker = null;
    if (!this.pose) this._set(fromKeys({ ...v, scale: this.size }, ...(this.range || FULL)), 'fit');
    else this.move();
    this.soft = false;
    this.moved = { ...NONE };
  }
  /** The three handles while it's being put right: over the lowest key, the highest, and the middle (moves it all). */
  handles() {
    if (this.state !== 'fit' || !this.pose) return null;
    const [lo, hi] = (this.keys || this.range || FULL).map(keyX);
    const at = (x) => toRoom(this.pose, x, GRIP_Y, GRIP_Z);
    return { low: at(lo), all: at((lo + hi) / 2), high: at(hi) };
  }
  /** who takes hold of a handle, their hand at p. */
  grab(who, which, p) {
    if (this.state !== 'fit' || !this.pose) return;
    this.soft = false;
    this.proof.length = 0;
    this.held.set(who, { which, at: [...p] });
  }
  /**
   * Their hand is at p now. An end follows it while the other end stays where it is; the middle takes everything along.
   * Slow hands move it by a third of what they do, so it can be put down to the millimetre.
   */
  drag(who, p, dt) {
    const h = this.held.get(who);
    if (!h || this.state !== 'fit' || !this.pose) return;
    const d = [0, 1, 2].map((k) => p[k] - h.at[k]);
    h.at = [...p];
    const k = Math.min(1, 0.33 + Math.hypot(...d) / Math.max(dt, 1e-3) / 0.35);
    for (let i = 0; i < 3; i++) d[i] *= k;
    d[1] /= this.held.size; // (a hand on each end: the two raise it together)
    const was = this.pose;
    if (h.which === 'all') return this._set({ ...was, x: was.x + d[0], y: was.y + d[1], z: was.z + d[2] }, 'fit');
    const [lo, hi] = (this.keys || this.range || FULL).map(keyX);
    const a = toRoom(was, lo, 0, GRIP_Z);
    const b = toRoom(was, hi, 0, GRIP_Z);
    const e = h.which === 'low' ? a : b;
    e[0] += d[0];
    e[2] += d[2];
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const pose = { ...was, y: was.y + d[1], yaw: Math.atan2(-dz, dx), scale: Math.max(0.8, Math.min(1.25, Math.hypot(dx, dz) / (hi - lo))) };
    const m = toRoom({ ...pose, x: 0, y: 0, z: 0 }, (lo + hi) / 2, 0, GRIP_Z);
    pose.x = (a[0] + b[0]) / 2 - m[0];
    pose.z = (a[2] + b[2]) / 2 - m[2];
    this._set(pose, 'fit');
  }
  drop(who) {
    this.held.delete(who);
  }
  /** Changed your mind: back where it was. */
  cancel() {
    this.marker = null;
    const k = this.kept;
    this.kept = null;
    if (this.state !== 'fit') return;
    if (!k) return this.forget();
    this._set(k.pose, k.state);
  }
  /** One step by hand (only while it isn't locked): x along the keys, y up, z towards you, yaw, scale (wider keys). */
  nudge(k, dir) {
    if (this.state !== 'fit' || !(k in TRIM) || !this.pose) return;
    const was = this.moved[k];
    const to = Math.max(TRIM[k][0], Math.min(TRIM[k][1], was + dir * TRIM_STEP[k]));
    const d = to - was;
    if (!d) return;
    this.moved[k] = to;
    this.soft = false;
    this.proof.length = 0;
    this._set(this._shifted(k, d), 'fit');
  }
  /** Where it would be, moved by d that way, about the middle of the keys you see. */
  _shifted(k, d) {
    const [lo, hi] = this.range || this.keys || FULL;
    const v = forKeys(this.pose, lo, hi);
    if (k === 'yaw') v.yaw = turn(v.yaw + d);
    else if (k === 'scale') v.scale = Math.max(0.8, Math.min(1.25, v.scale + d));
    else [v.x, v.y, v.z] = toRoom({ ...v, scale: 1 }, k === 'x' ? d : 0, k === 'y' ? d : 0, k === 'z' ? d : 0);
    return fromKeys(v, lo, hi);
  }
  /**
   * 4.63.1: a step on the tool bar: it goes that much that way and stays locked there, with nothing to open or confirm;
   * the song can play on. dir: +1 or -1, as in nudge(). false when nobody has found the piano yet.
   */
  tweak(k, dir) {
    if (!(k in QUICK) || !this.pose || this.marker) return false;
    const to = this._shifted(k, dir * QUICK[k]);
    if (!this.locked) this.lock(); // (just found by playing: where you put it is where it stays)
    this._set(to, 'locked');
    this.size = to.scale;
    this.unsure = null;
    this.beside = null;
    this._fresh();
    if (this.at) this.off = relative(this.at, this.pose);
    this._write();
    return true;
  }
  /** Lock piano: from here on it stays on these keys. */
  lock() {
    if (!this.pose) return;
    this.marker = null;
    this.kept = null;
    this.state = 'locked';
    this.unsure = null;
    this.since = this.tNow || 0;
    this.back = false;
    this.size = this.pose.scale;
    this.fixed = 0;
    this._fresh();
    if (this.at) {
      this.off = relative(this.at, this.pose);
      if (Math.hypot(this.off.x, this.off.z) > 0.4) this.moveAnchor = true; // far from its spot: a turn there would swing it
    }
    this._write();
  }
  /** Forget it all; the next notes (or marking the ends) find it. */
  forget() {
    this.off = null;
    this.keys = null;
    this.size = 1;
    this.marker = null;
    this.kept = null;
    this.moveAnchor = true;
    this.keeper.set(null);
    this.recent.length = 0;
    this._set(null, 'look');
    this.unsure = null;
    this._write();
  }
  /** "Yes, it's on my keys": stop asking. */
  fine() {
    this.unsure = null;
    const m = this._landing(8);
    if (m) this.bias = m;
    this.agreed = true;
    this.lands.length = 0;
  }
  /** Finds it again from the last notes played, if they say it clearly: to look at, play on, put right and lock. */
  refind() {
    const r = findPiano(this.recent.slice(-16), { head: this.head, scale: this.size });
    if (!r || r.sure < 0.6) return false;
    this.move();
    this.keeper.set(r.pose);
    this.keeper.notes = this.recent.slice(-16);
    this._set({ ...r.pose }, 'fit');
    this.soft = true;
    return true;
  }

  // ---------------------------------------------- the spot, the headset --
  /** The spot holds (its name, to find it next time; null if the headset only keeps it for now). */
  anchored(uuid) {
    this.uuid = uuid || null;
    this.moveAnchor = false;
    this.at = null;
    this.off = null; // measured from it on the next frame
  }
  /** The headset no longer knows last time's spot. */
  anchorLost() {
    this.uuid = null;
    this.off = null;
    if (this.state === 'wait') this.state = 'look';
  }
  /** The headset's idea of the room changed: what was at p is now at fn(p) (headspace.js). */
  recentred(fn) {
    if (this.pose) this.pose = fn(this.pose);
    if (this.shown) this.shown = fn(this.shown);
    if (this.kept) this.kept.pose = fn(this.kept.pose);
    this.held.clear();
    if (this.at) this.at = fn(this.at);
    this.run = null;
    this.keeper.move(fn);
    this.recent = this.recent.map((n) => ({ ...n, tips: n.tips.map((c) => {
      const m = fn({ x: c.p[0], y: c.p[1], z: c.p[2], yaw: 0 });
      return { ...c, p: [m.x, m.y, m.z] };
    }) }));
    this.tips = new Tips();
  }
  /** It changed, and nobody can say by how much. With a spot in the room, the spot will tell. */
  roomLost() {
    if (this.pose) this.lostAt = this.tNow || 0;
  }
  _set(pose, state) {
    this.pose = pose;
    this.shown = pose ? { ...pose } : null;
    this.state = state;
  }
  _write() {
    this.save({ v: 2, uuid: this.uuid, off: this.uuid ? this.off : null, locked: this.locked, keys: this.keys, size: this.size });
  }

  /**
   * Once a frame. t: when the hands were like this (seconds); hands: [{ on, pts: 25 × xyz }] (left, right); head:
   * [x, y, z]; anchor: where the spot is now, or null; playing: the song is.
   * → a full piano's place, or null while it isn't known.
   */
  frame(t, dt, hands, head, anchor, playing = false) {
    this.tNow = t;
    this.head = this.keeper.head = head;
    if (this.startAt == null) this.startAt = t;
    this._anchor(t, anchor);
    const pts = [];
    for (const h of hands) for (const j of TIPS) pts.push(h && h.on ? [h.pts[j * 3], h.pts[j * 3 + 1], h.pts[j * 3 + 2]] : null);
    this.seen = pts.some(Boolean);
    this.tips.add(t, pts);
    // keys, once there's a picture of the hands from after they went down
    while (this.queue.length && this.queue[0].t <= t) {
      const k = this.queue.shift();
      if (t - k.t > 0.5) continue; // too long ago to know where the fingers were
      this._played({ midi: k.midi, t: k.t, tips: this.tips.pressed(k.t) }, t);
    }
    if (this.marker) {
      this.marker.frame(t, pts);
      if (this.marker.step === 'done') {
        // both ends marked: here it is, to look at and put right
        if (!this.kept && this.pose && this.state !== 'fit') this.kept = { pose: { ...this.pose }, state: this.state };
        this.keys = this.marker.range;
        this.moved = { ...NONE };
        this._set(this.marker.pose, 'fit');
        this.soft = false;
        this.proof.length = 0;
        this.marker = null;
      }
    }
    if (this.state === 'settle' && this.settled >= SETTLE && (this.pinned() < PINNED || this.settled >= ENOUGH)) {
      const glide = this.shown;
      this.lock();
      this.auto = true;
      this.shown = glide;
      this.easeTo = t + 0.8;
    }
    // what's drawn: exactly there, but the first corrections (before it's locked) glide, so they're never seen as a jump
    if (this.pose && this.shown && (this.state === 'settle' || (this.state === 'fit' && this.soft) || t < this.easeTo)) {
      const k = 1 - Math.exp(-dt / (t - this.since < 1 ? 0.15 : 0.6)); // (at first to where it is; then slower than you'd see)
      for (const a of ['x', 'y', 'z', 'scale']) this.shown[a] += (this.pose[a] - this.shown[a]) * k;
      this.shown.yaw = turn(this.shown.yaw + turn(this.pose.yaw - this.shown.yaw) * k);
    } else this.shown = this.pose ? { ...this.pose } : null;
    return this.shown;
  }
  _anchor(t, anchor) {
    if (!anchor) {
      if (this.state === 'wait' && t - this.startAt > ANCHOR_WAIT) this.state = 'look';
      // the room changed under it and no spot has said where it is
      if (this.lostAt != null && t - this.lostAt > (this.at || this.off ? 2.5 : 0)) this._doubt('room');
      return;
    }
    if (!this.pose) {
      if (this.off && !this.moveAnchor && (this.state === 'wait' || this.state === 'look')) {
        // last time's spot is back: the piano is where you left it
        this._set(compose(anchor, this.off), 'locked');
        this.unsure = this.sure ? null : 'room';
        this.back = true;
        this.since = t;
        this._fresh();
      }
    } else if (!this.off || !this.at) {
      this.off = relative(anchor, this.pose);
      if (this.lostAt != null) this._doubt('room'); // (measured from where it may no longer be)
      if (this.locked && !this.moveAnchor) this._write();
    } else {
      this.lostAt = null;
      anchor = this._steady(anchor);
      if (!anchor) return;
      // the headset put its idea of the room right: the piano goes along, at once, so it stays on the real one
      const was = this.pose;
      const go = (p) => ({ ...compose(anchor, relative(this.at, p)), scale: p.scale });
      this.pose = go(this.pose);
      if (this.shown) this.shown = go(this.shown);
      if (this.kept) this.kept.pose = go(this.kept.pose);
      this.keeper.move(go);
      if (this.locked) this.fixed += endsApart(was, this.pose);
    }
    this.at = anchor;
    this.lostAt = null;
  }
  /** The spot, when it has really moved: at once if by much; a millimetre or two only once a run of pictures says the same. */
  _steady(a) {
    const from = (b) => Math.max(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), Math.abs(turn(a.yaw - b.yaw)) * 0.7);
    const d = from(this.at);
    if (d < 0.0007 || d > 0.005) return (this.run = null), d > 0.005 ? a : null;
    const r = (this.run = this.run || { n: 0, x: 0, y: 0, z: 0, yaw: 0 });
    r.n++;
    for (const k of ['x', 'y', 'z']) r[k] += a[k] - this.at[k];
    r.yaw += turn(a.yaw - this.at.yaw);
    if (r.n < 12) return null;
    this.run = null;
    return { x: this.at.x + r.x / r.n, y: this.at.y + r.y / r.n, z: this.at.z + r.z / r.n, yaw: turn(this.at.yaw + r.yaw / r.n) };
  }
  _doubt(why) {
    this.lostAt = null;
    if (!this.locked || this.unsure) return;
    this.unsure = why;
    this.lands.length = 0; // (only what you play from here on says whether it's still right)
  }
  /** How far out (metres) an end key may still be, by the notes it was found from: the more of them, and the wider apart, the less. */
  pinned() {
    const xs = this.keeper.notes.map((n) => keyX(n.midi));
    if (xs.length < 4) return 1;
    const m = xs.reduce((a, x) => a + x, 0) / xs.length;
    const wide = Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length);
    const one = LANDS_DEEP / Math.sqrt(xs.length);
    return Math.hypot(one, (one / Math.max(0.01, wide)) * (keyX(FULL[1]) + Math.abs(m)));
  }
  /** A key you pressed, with your fingertips: marks an end, finds the piano, or (locked) only checks it. */
  _played(n, t) {
    if (this.marker) return this.marker.press(n.midi, n.t, n.tips);
    if (!n.tips.length || keyX(n.midi) == null) return;
    this.recent.push(n);
    if (this.recent.length > 28) this.recent.shift();
    if (this.locked) return this._check(n);
    if (this.state === 'fit' && !this.soft && !this.held.size) return this._prove(n);
    if (this.state !== 'look' && this.state !== 'settle' && !(this.state === 'fit' && this.soft)) return;
    const r = this.keeper.note(n);
    if (r === 'found') (this.settled = 0), (this.since = t);
    if (r === 'found' || r === 'kept') {
      this.settled++;
      this.pose = { ...this.keeper.pose };
      if (this.state === 'look') this.state = 'settle';
      if (this.at) this.off = relative(this.at, this.pose);
    }
  }
  /** Put right by hand, or by its two ends: a run of notes landing on their keys says it's there, so nothing has to be pressed. */
  _prove(n) {
    const c = presser(n.tips);
    if (!c || c.w < 0.45) return;
    const k = toKeys(this.pose, c.p);
    const x = k.x - keyX(n.midi);
    if (Math.abs(x) > 0.013 || Math.abs(k.y) > 0.04 || Math.abs(k.z) > 0.09) return void (this.proof.length = 0);
    this.proof.push(x);
    if (this.proof.length > PROOF) this.proof.shift();
    if (this.proof.length === PROOF && Math.abs(middle(this.proof)) < 0.008) this.lock(), (this.auto = true);
  }
  /** Locked: where the finger landed against its key. It moves nothing; many off the same way raise a question. */
  _check(n) {
    const c = presser(n.tips);
    if (!c || c.w < 0.45) return; // (in a chord it isn't clear which finger is on which key)
    const k = toKeys(this.pose, c.p);
    const [z0] = isBlack(n.midi) ? LANDS.black : LANDS.white;
    this.lands.push({ t: n.t, x: k.x - keyX(n.midi), y: k.y, z: k.z - z0 });
    if (this.lands.length > 12) this.lands.shift();
    if (!this.bias && this.lands.length >= 8) this.bias = this._landing(8);
    const m = this._landing(10);
    if (!m || this.lands.length < 10) return;
    this.beside = null;
    // counted from how your fingers landed at first, but a whole key off is off, however it began
    const b = this.agreed || Math.abs(this.bias.x) < OFF ? this.bias : { x: 0, y: 0, z: 0 };
    const last = this.lands.slice(-10);
    const all = (a, min) => last.filter((l) => Math.sign(l[a] - b[a]) === Math.sign(m[a] - b[a]) && Math.abs(l[a] - b[a]) > min).length >= 8;
    if ((Math.abs(m.x - b.x) > OFF && all('x', 0.01)) || (Math.abs(m.y - b.y) > 0.04 && all('y', 0.03)) || (Math.abs(m.z - b.z) > 0.08 && all('z', 0.05))) (this.unsure = 'fingers'), (this.beside = { x: m.x - b.x, y: m.y - b.y, z: m.z - b.z });
    else if (this.unsure && Math.abs(m.x) < OFF) this.unsure = null; // (the headset lost the room, but your fingers say it's still right)
  }
  /**
   * You agreed it's off: it goes where your fingers have been landing, and the next notes put it right until it's
   * pinned down again. false when they haven't said where that is.
   */
  putBack() {
    const m = this.beside;
    if (!this.locked || !this.pose || !m) return false;
    let to = null;
    if (Math.abs(m.x) < 0.1 && Math.abs(m.z) < 0.15 && Math.abs(m.y) < 0.1) {
      const [x, y, z] = toRoom(this.pose, m.x, m.y, m.z);
      to = { ...this.pose, x, y, z };
    } else {
      const r = findPiano(this.recent.slice(-16), { head: this.head, scale: this.size });
      if (r && r.sure >= 0.7) to = r.pose;
    }
    if (!to) return false;
    const from = this.shown;
    this.keeper.set(to);
    this.keeper.scale = this.size;
    this._set({ ...to, scale: this.size }, 'settle');
    this.shown = from; // (it glides there)
    this.settled = 0;
    this.unsure = null;
    this.back = false;
    this.beside = null;
    this.since = this.tNow || 0;
    this._fresh();
    if (this.at) this.off = relative(this.at, this.pose);
    return true;
  }
  _landing(n) {
    const l = this.lands.slice(-n);
    return l.length < Math.min(n, 5) ? null : { x: middle(l.map((a) => a.x)), y: middle(l.map((a) => a.y)), z: middle(l.map((a) => a.z)) };
  }

  /** Where the keys lo to hi of your piano are, for drawing them. */
  view(lo, hi) {
    this.range = [lo, hi];
    return this.shown ? forKeys(this.shown, lo, hi) : null;
  }
  /** What's been measured since it was locked, in mm: how far your fingers' landing has shifted (null: not enough notes), and what the headset corrected. */
  report() {
    const m = this.bias && this.lands.length >= 8 ? this._landing(8) : null;
    return { drift: m ? Math.abs(m.x - this.bias.x) * 1000 : null, fixed: this.fixed * 1000, notes: this.lands.length };
  }
  /** For the sign over the piano and the menu: { state, share } (share: how close it is to found, 0–1). */
  status(keyboard = true) {
    const k = this.keeper;
    if (this.marker) return { state: 'mark', step: this.marker.step, miss: this.marker.miss, busy: !!this.marker.watch, size: this.marker.size, share: this.marker.low ? 0.5 : 0 };
    if (this.state === 'fit') return { state: 'fit', share: 1 };
    if (this.locked) {
      if (this.unsure) return { state: 'check', why: this.unsure, share: 1 };
      if ((this.tNow || 0) - this.since < 4) return { state: this.back ? 'back' : 'found', share: 1 };
      return { state: 'ok', share: 1 };
    }
    if (this.state === 'settle') return { state: 'settle', share: Math.min(1, 0.5 + this.settled / (2 * SETTLE)) };
    if (this.state === 'wait') return { state: 'wait', share: 0 };
    if (!keyboard) return { state: 'plug', share: 0 };
    if (!this.seen) return { state: 'hands', share: 0 };
    return { state: 'look', share: Math.min(0.95, Math.max(k.notes.length / 7, k.sure)) };
  }
}
