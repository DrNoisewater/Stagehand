/**
 * 4.58: a spot the headset itself holds on to in your room (a "spatial anchor"), and finds again next time, even
 * after a restart. The piano hangs on one, so it stays put while the headset's own idea of the room shifts.
 * Browsers without them (or a room it can't find again) simply give null: playing a few notes finds the piano.
 */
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
  }
  /** A new session: the spot kept from last time, if the headset still knows it. */
  async start(session, uuid) {
    this.clear();
    this.session = session;
    if (!uuid || !session.restorePersistentAnchor) return;
    this.busy = true;
    try {
      const a = await session.restorePersistentAnchor(uuid);
      if (this.session === session) (this.anchor = a), (this.uuid = uuid);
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
        if (this.session !== session) return;
        if (this.anchor) this.anchor.delete();
        this.anchor = a;
        // kept for next time; the headset only keeps a few, so the old one is let go
        this.uuid = a.requestPersistentHandle ? await a.requestPersistentHandle().catch(() => null) : null;
        if (old && old !== this.uuid && session.deletePersistentAnchor) session.deletePersistentAnchor(old).catch(() => {});
        this.onMade(this.uuid);
      })
      .catch(() => this.tries++)
      .finally(() => (this.busy = false));
  }
  /** Where it is now: { x, y, z, yaw }, or null while the headset isn't sure. */
  read(frame, ref) {
    if (!this.anchor || !frame || !frame.getPose) return null;
    let p = null;
    try {
      p = frame.getPose(this.anchor.anchorSpace, ref);
    } catch (_) {}
    if (!p || p.emulatedPosition) return null;
    const { position: o, orientation: q } = p.transform;
    return { x: o.x, y: o.y, z: o.z, yaw: yawOf(q) };
  }
}
