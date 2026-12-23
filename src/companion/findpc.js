/**
 * Finds Stagehand on the home network for the Quest app, so nobody types an address: first where it was last time
 * (and at the other end of the cable, if one is in), then every place on the network this headset is on. The first
 * to answer is it. Pure but for the connections it's given (test/companion-app.test.mjs).
 */
export const PORT = 7787;
const CABLE = { host: '127.0.0.1', port: PORT };
// where home routers put things, for when the headset won't say which network it's on
const USUAL = ['192.168.1', '192.168.0', '10.0.0', '192.168.86', '192.168.50', '192.168.68', '192.168.4', '192.168.2', '192.168.178', '10.0.1', '192.168.10', '192.168.8'];
const HOME = /^(192\.168|10\.\d+|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+$/;
const net = (ip) => ip.slice(0, ip.lastIndexOf('.'));

/** The networks to look through, the likeliest first. mine: this headset's own addresses; known: the computer's old ones. */
export function networks(mine = [], known = []) {
  const own = mine.filter((ip) => HOME.test(ip)).map(net);
  const old = known.map((k) => k.host).filter((ip) => HOME.test(ip)).map(net);
  return [...new Set(own.length ? [...own, ...old] : [...old, ...USUAL])];
}

/** This headset's own addresses on the network ([] when it won't say). */
export async function myAddresses(ms = 800) {
  if (typeof RTCPeerConnection === 'undefined') return [];
  const out = new Set();
  let pc = null;
  try {
    pc = new RTCPeerConnection({ iceServers: [] });
    pc.createDataChannel('x');
    const done = new Promise((r) => {
      setTimeout(r, ms);
      pc.onicecandidate = (e) => {
        if (!e.candidate || !e.candidate.candidate) return;
        const ip = e.candidate.candidate.split(' ')[4];
        if (HOME.test(ip)) out.add(ip);
      };
    });
    await pc.setLocalDescription(await pc.createOffer());
    await done;
  } catch (_) {}
  if (pc) pc.close();
  return [...out];
}

/** The first of these connections to open, the rest let go; null when none has within ms. */
export function firstOpen(places, connect, ms) {
  return new Promise((resolve) => {
    const socks = [];
    let left = places.length;
    let over = false;
    const end = (s) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      for (const x of socks) {
        x.onopen = x.onclose = x.onerror = null;
        if (x !== s) x.close();
      }
      resolve(s);
    };
    const timer = setTimeout(() => end(null), ms);
    const gone = (s) => {
      if (s.gone) return;
      s.gone = true;
      if (--left <= 0) end(null);
    };
    if (!left) return end(null);
    for (const p of places) {
      let s;
      try {
        s = connect(p.host, p.port);
      } catch (_) {
        if (--left <= 0) end(null);
        continue;
      }
      s.place = p;
      socks.push(s);
      s.onopen = () => end(s);
      s.onclose = s.onerror = () => gone(s);
    }
  });
}

export class PcFinder {
  /**
   * connect(host, port) → a WebSocket on its way. known() → [{ host, port }] where it was. mine() → our own addresses
   * (a promise). onLook(): it's searching the whole network. every: ms between two such searches.
   */
  constructor({ connect, known = () => [], mine = myAddresses, onLook = () => {}, every = 15000, now = () => performance.now(), atOnce = 48, wait = 700 }) {
    Object.assign(this, { connect, known, mine, onLook, every, now, atOnce, wait });
    this.lookedAt = -Infinity;
  }
  /** Where it was, and the other end of the cable. */
  near() {
    const places = [];
    for (const p of [CABLE, ...this.known()]) {
      // (it takes one of the next few doors when its own is taken)
      if (!places.some((x) => x.host === p.host && x.port === p.port)) places.push(p);
      if (p.host !== CABLE.host && p.port !== PORT && !places.some((x) => x.host === p.host && x.port === PORT)) places.push({ host: p.host, port: PORT });
    }
    return places;
  }
  /** → an open connection, or null: not there just now. */
  async find() {
    const s = await firstOpen(this.near(), this.connect, 1500);
    if (s || this.now() - this.lookedAt < this.every) return s;
    this.onLook();
    for (const n of networks(await this.mine(), this.known())) {
      for (let at = 1; at < 255; at += this.atOnce) {
        // (it may be opened meanwhile, right where it always is: that's tried along with every handful)
        const places = this.near();
        for (let i = at; i < Math.min(255, at + this.atOnce); i++) places.push({ host: `${n}.${i}`, port: PORT });
        const found = await firstOpen(places, this.connect, this.wait);
        if (found) return found;
      }
    }
    this.lookedAt = this.now();
    return null;
  }
}
