/**
 * How the Quest app and Stagehand on the computer know each other, without ever saying their shared key out loud on
 * the Wi-Fi: each asks the other a new question every time, and only someone with the key can work out the answer.
 * (companion.js on the computer does the same with Node's own crypto.) Pure: test/companion-app.test.mjs.
 */
const K = new Uint32Array(64);
const H0 = new Uint32Array(8);
{
  // the constants are the roots of the first primes, as the standard says
  let n = 0;
  for (let p = 2; n < 64; p++) {
    let prime = true;
    for (let d = 2; d * d <= p; d++) if (p % d === 0) prime = false;
    if (!prime) continue;
    if (n < 8) H0[n] = (Math.sqrt(p) % 1) * 4294967296;
    K[n++] = (Math.cbrt(p) % 1) * 4294967296;
  }
}
const bytes = (x) => (typeof x === 'string' ? new TextEncoder().encode(x) : x);
export const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const unhex = (s) => Uint8Array.from(String(s).match(/../g) || [], (x) => parseInt(x, 16));

export function sha256(input) {
  const m = bytes(input);
  const len = m.length;
  const b = new Uint8Array(((len + 72) >> 6) << 6);
  b.set(m);
  b[len] = 0x80;
  const v = new DataView(b.buffer);
  v.setUint32(b.length - 8, Math.floor(len / 536870912));
  v.setUint32(b.length - 4, (len << 3) >>> 0);
  const h = Uint32Array.from(H0);
  const w = new Uint32Array(64);
  for (let at = 0; at < b.length; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = v.getUint32(at + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15];
      const y = w[i - 2];
      w[i] = w[i - 16] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + w[i - 7] + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10));
    }
    let [a, bb, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = bb;
      bb = a;
      a = (t1 + t2) | 0;
    }
    [a, bb, c, d, e, f, g, hh].forEach((x, i) => (h[i] += x));
  }
  const out = new Uint8Array(32);
  const o = new DataView(out.buffer);
  h.forEach((x, i) => o.setUint32(i * 4, x));
  return out;
}

/** A keyed fingerprint (HMAC-SHA256). key: hex. → hex */
export function mac(key, text) {
  let k = unhex(key);
  if (k.length > 64) k = sha256(k);
  const pad = (x) => {
    const p = new Uint8Array(64).fill(x);
    k.forEach((b, i) => (p[i] ^= b));
    return p;
  };
  const join = (a, b) => {
    const r = new Uint8Array(a.length + b.length);
    r.set(a);
    r.set(b, a.length);
    return r;
  };
  return hex(sha256(join(pad(0x5c), sha256(join(pad(0x36), bytes(text))))));
}

/** A question nobody has asked before. */
export function nonce() {
  return hex(crypto.getRandomValues(new Uint8Array(16)));
}
