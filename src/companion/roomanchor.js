/**
 * 4.58: a spot the headset itself holds on to in your room (a "spatial anchor"), and finds again next time, even
 * after a restart. The piano hangs on one once it's locked, so it stays put while the headset's own idea of the room
 * shifts. Browsers without them (or a room it can't find again) simply give null: marking the two end keys, or playing
 * a few notes, puts the piano back.
 */
const SILENT = 5000; // ms without a word from a spot: a new one may take its place
const yawOf = (q) => Math.atan2(2 * (q.w * q.y - q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));

export class RoomAnchor {
  constructor({ onMade = () => {}, onLost = () => {} } = {}) {
    this.onMade = onMade;
    this.onLost = onLost;
    this.clear();
  }
  clear() {
    this.session = null;
    this.anchor = null;
    this.uuid = null;
    this.busy = false;
    this.tries = 0;
    this.heard = 0; // when it was last read
  }
  /** It has a spot, and the headset sees it (or saw it a moment ago). */
  get holds() {
    return !!this.anchor && performance.now() - this.heard < SILENT;
  }
  /** A new session: the spot kept from last time, if the headset still knows it. */
  async start(session, uuid) {
    this.clear();
    this.session = session;
    if (!uuid) return;
    if (!session.restorePersistentAnchor) return void this.onLost();
    this.busy = true;
    try {
      const a = await session.restorePersistentAnchor(uuid);
      if (this.session === session) (this.anchor = a), (this.uuid = uuid), (this.heard = performance.now());
    } catch (_) {
      if (this.session === session) this.onLost();
    }
    this.busy = false;
  }
  /** Drops an anchor at a pose { x, y, z, yaw } (only while a frame is being drawn); onMade once it holds. */
  make(frame, ref, p) {
    if (this.busy || this.tries >= 3 || !frame || !frame.createAnchor) return;
    this.busy = true;
    const { session, uuid: old } = this;
    const at = new XRRigidTransform({ x: p.x, y: p.y, z: p.z }, { x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) });
    frame
      .createAnchor(at, ref)
      .then(async (a) => {
        // kept for next time; the headset only keeps a few, so the old one is let go
        const uuid = a.requestPersistentHandle ? await a.requestPersistentHandle().catch(() => null) : null;
        if (this.session !== session) return;
        // the old spot and the new one change places in one go: read in between, the piano would jump from one to the other
        if (this.anchor) this.anchor.delete();
        this.anchor = a;
        this.uuid = uuid;
        this.heard = performance.now();
        if (old && old !== uuid && session.deletePersistentAnchor) session.deletePersistentAnchor(old).catch(() => {});
        this.onMade(this.uuid);
      })
      .catch(() => this.tries++)
      .finally(() => (this.busy = false));
  }
  /** Where it is now: { x, y, z, yaw }, or null. sure: the headset knows where your head is, so where this is too (some
   * browsers mark every spot as a guess). */
  read(frame, ref, sure = false) {
    if (!this.anchor || !frame || !frame.getPose) return null;
    let p = null;
    try {
      p = frame.getPose(this.anchor.anchorSpace, ref);
    } catch (_) {}
    if (!p || (p.emulatedPosition && !sure)) return null;
    this.heard = performance.now();
    const { position: o, orientation: q } = p.transform;
    return { x: o.x, y: o.y, z: o.z, yaw: yawOf(q) };
  }
}
