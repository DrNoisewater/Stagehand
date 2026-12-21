/**
 * 4.58: your piano's place in the room, kept from the first note to the last. Three things hold it:
 *   1. every key you press, matched with your fingertips (pianofind.js), finds it and corrects it as you play;
 *   2. a spot in the room the headset holds on to (roomanchor.js), so it survives the headset's own drift, taking it
 *      off, recentring, and a restart;
 *   3. your own fine adjustments (a few millimetres), kept on top.
 * Pure: no page, no 3D (test/companion-pianofind.test.mjs).
 */
import { PianoKeeper, Tips, toKeys, toRoom } from './pianofind.js';

const TIPS = [4, 9, 14, 19, 24]; // the five fingertips among a hand's 25 joints
export const TRIM = { x: [-0.05, 0.05], y: [-0.05, 0.05], z: [-0.05, 0.05], yaw: [-0.09, 0.09] };
export const TRIM_STEP = { x: 0.002, y: 0.002, z: 0.002, yaw: 0.0044 }; // 2 mm, a quarter of a degree
const NONE = { x: 0, y: 0, z: 0, yaw: 0 };

const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Pose b, given from pose a, in the room; and the other way round. (Turned about up only.) */
export function compose(a, b) {
  const [x, y, z] = toRoom({ ...a, scale: 1 }, b.x, b.y, b.z);
  return { x, y, z, yaw: turn(a.yaw + b.yaw), scale: b.scale || 1 };
}
export function relative(a, p) {
  return { ...toKeys({ ...a, scale: 1 }, [p.x, p.y, p.z]), yaw: turn(p.yaw - a.yaw), scale: p.scale || 1 };
}
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const clean = (o) => (o && ['x', 'y', 'z', 'yaw'].every((k) => Number.isFinite(o[k])) ? { x: o.x, y: o.y, z: o.z, yaw: o.yaw, scale: Number(o.scale) || 1 } : null);

export class PianoRoom {
  /** saved: what save() last got: { uuid, off, trim }. */
  constructor({ saved = null, save = () => {} } = {}) {
    const s = saved && typeof saved === 'object' ? saved : {};
    this.uuid = typeof s.uuid === 'string' ? s.uuid : null; // the anchor's name in the headset
    this.off = clean(s.off); // the piano, from the anchor
    this.trim = { ...NONE, ...(clean(s.trim) || {}) };
    this.save = save;
    this.keeper = new PianoKeeper();
    this.begin();
  }
  /** VR starts (or ends): the room is new, only the anchor carries over. */
  begin() {
    this.keeper.set(null);
    this.tips = new Tips();
    this.queue = [];
    this.at = null; // the anchor now
    this.shown = null; // what's drawn, gliding after the real thing
    this.foundAt = -Infinity;
    this.settled = 0;
    this.moveAnchor = false;
    this.back = false;
    this.dirty = 0;
  }
  get found() {
    return !!this.keeper.pose;
  }
  /** Wants a (new) spot in the room to hang on: just found, or the piano went somewhere else. */
  get wantsAnchor() {
    return this.found && this.settled >= 3 && (!this.at || this.moveAnchor);
  }
  range(lo, hi) {
    this.keeper.range(lo, hi);
  }
  /** A key moved on your piano; t: when, in seconds on the headset's clock. */
  key(on, midi, t) {
    if (on && this.queue.length < 60) this.queue.push({ midi, t });
  }
  /** Lined up by hand: this is where it is. */
  lineUp(pose) {
    this.keeper.set(pose);
    this.trim = { ...NONE };
    this.settled = 3;
    this.foundAt = this.tNow || 0;
    this._keep(true);
  }
  /** Start over: forget it; the next notes find it again. */
  forget() {
    this.trim = { ...NONE };
    this.off = null;
    this.keeper.set(null);
    this.settled = 0;
    this.moveAnchor = true;
    this._write();
  }
  nudge(k, dir) {
    if (!(k in TRIM)) return;
    this.trim[k] = Math.max(TRIM[k][0], Math.min(TRIM[k][1], this.trim[k] + dir * TRIM_STEP[k]));
    this._write();
  }
  /** The anchor holds (its name, to find it next time; null if the headset only keeps it for now). */
  anchored(uuid) {
    this.uuid = uuid || null;
    this.moveAnchor = false;
    this.at = null;
    this.off = null; // measured from it on the next frame
    this.dirty = 1;
  }
  /** The headset no longer knows last time's spot. */
  anchorLost() {
    this.uuid = null;
    this.off = null;
  }
  /** The headset recentred itself: what was at p is now at fn(p). Only needed while no anchor says so. */
  recentred(by) {
    if (!this.at) this._shift(by);
  }
  _shift(fn) {
    this.keeper.move(fn);
    if (this.shown) this.shown = fn(this.shown);
  }
  _keep(now) {
    if (this.at) this.off = relative(this.at, this.keeper.pose);
    if (this.at && Math.hypot(this.off.x, this.off.z) > 0.7) this.moveAnchor = true; // far from its spot: a turn there would swing it
    this.dirty = now ? 2 : Math.max(1, this.dirty);
  }
  _write() {
    this.dirty = 0;
    this.wroteAt = this.tNow || 0;
    this.save({ uuid: this.uuid, off: this.uuid ? this.off : null, trim: this.trim });
  }

  /**
   * Once a frame. t: when the hands were like this (seconds); hands: [{ on, pts: 25 × xyz }] (left, right); head:
   * [x, y, z]; anchor: where the anchor is now, or null.
   */
  frame(t, dt, hands, head, anchor) {
    this.tNow = t;
    // the spot in the room moved under us: everything hanging on it goes along
    if (anchor) {
      if (this.keeper.pose) {
        if (!this.off || !this.at) this.off = relative(anchor, this.keeper.pose);
        else if (apart(anchor, this.at) > 0.0007 || Math.abs(turn(anchor.yaw - this.at.yaw)) > 0.001) {
          const was = this.at;
          this._shift((p) => ({ ...compose(anchor, relative(was, p)), scale: p.scale }));
          this.at = anchor;
        }
      } else if (this.off && !this.moveAnchor) {
        // last time's spot is back: the piano is where you left it
        const p = compose(anchor, this.off);
        this.keeper.set(p);
        this.settled = 3;
        this.back = true;
        this.foundAt = t;
      }
      if (!this.at) this.at = anchor;
    }
    const pts = [];
    for (const h of hands) for (const j of TIPS) pts.push(h && h.on ? [h.pts[j * 3], h.pts[j * 3 + 1], h.pts[j * 3 + 2]] : null);
    this.seen = pts.some(Boolean);
    this.tips.add(t, pts);
    this.keeper.head = head;
    // keys, once there's a picture of the hands from after they went down
    while (this.queue.length && this.queue[0].t <= t) {
      const k = this.queue.shift();
      if (t - k.t > 0.5) continue; // too long ago to know where the fingers were
      const r = this.keeper.note({ midi: k.midi, t: k.t, tips: this.tips.pressed(k.t) });
      if (r === 'found') {
        this.foundAt = t;
        this.back = false;
        this.settled = 0;
      }
      if (r === 'found' || r === 'kept') {
        this.settled++;
        this._keep();
      }
    }
    // what's drawn glides to where it is, so a correction is never seen as a jump
    const want = this.keeper.pose && this._trimmed();
    if (want && this.shown) {
      const k = 1 - Math.exp(-dt / (apart(want, this.shown) > 0.02 ? 0.12 : 0.45));
      for (const a of ['x', 'y', 'z', 'scale']) this.shown[a] += (want[a] - this.shown[a]) * k;
      this.shown.yaw = turn(this.shown.yaw + turn(want.yaw - this.shown.yaw) * k);
    } else this.shown = want ? { ...want } : null;
    if (this.dirty && (this.dirty > 1 || t - (this.wroteAt || 0) > 3) && this.uuid && this.off) this._write();
    return this.shown;
  }
  _trimmed() {
    const p = this.keeper.pose;
    const [x, y, z] = toRoom(p, this.trim.x, this.trim.y, this.trim.z);
    return { x, y, z, yaw: p.yaw + this.trim.yaw, scale: p.scale };
  }
  /** For the sign over the piano and the menu: { state, share } (share: how close it is to found, 0–1). */
  status(keyboard = true) {
    const k = this.keeper;
    if (k.pose) {
      if (k.missed >= 4) return { state: 'lost', share: 0 };
      if ((this.tNow || 0) - this.foundAt < 4) return { state: this.back ? 'back' : 'found', share: 1 };
      return { state: 'ok', share: 1, off: k.error };
    }
    if (!keyboard) return { state: 'plug', share: 0 };
    if (!this.seen) return { state: 'hands', share: 0 };
    return { state: 'look', share: Math.min(0.95, Math.max(k.notes.length / 7, k.sure)) };
  }
}
