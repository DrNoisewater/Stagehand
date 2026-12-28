/**
 * The notes you wrote, played on a real guitar or bass: single notes recorded dry into a cable
 * (sounds/di/, who played them is in its CREDITS.txt), bent to the pitch asked for. The result is
 * a dry take, so it can go through your own tone (render.js).
 */
const FILE_RATE = 32000;
// [midi, first sample, samples, cents off true pitch], counted at FILE_RATE
const TABLE = {
  guitar: [[40, 0, 76800, 5.6], [43, 76800, 76800, 6.5], [47, 153600, 76800, -5.5], [50, 230400, 76800, -9.2], [54, 307200, 76800, -5.1], [57, 384000, 76800, -11.8], [61, 460800, 76800, -13.2], [64, 537600, 64000, -19], [68, 601600, 64000, -12.2], [71, 665600, 64000, -8.4], [75, 729600, 64000, -11.8], [78, 793600, 64000, -12.4], [82, 857600, 64000, -14.5], [85, 921600, 64000, -17.7]],
  bass: [[28, 0, 76800, 1.7], [31, 76800, 76800, 1.9], [34, 153600, 76800, 2.7], [38, 230400, 76800, -4.4], [41, 307200, 76800, -5.8], [45, 384000, 64000, -3.1], [48, 448000, 64000, -3.6], [52, 512000, 64000, -7.7], [55, 576000, 64000, -10.2], [59, 640000, 64000, -16.1], [62, 704000, 64000, -19.4]],
};

const cache = new Map();

/** The recorded notes for 'guitar' or 'bass' at this rate. */
export function loadStrings(kind, rate) {
  const k = kind === 'bass' ? 'bass' : 'guitar';
  const key = `${k}|${rate}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const r = await fetch(new URL(`../sounds/di/notes-${k}.flac`, import.meta.url));
      if (!r.ok) throw new Error('The recorded notes are missing.');
      const x = (await new OfflineAudioContext(1, 1, rate).decodeAudioData(await r.arrayBuffer())).getChannelData(0);
      const at = (s) => Math.round((s * rate) / FILE_RATE);
      return { rate, notes: TABLE[k].map(([midi, from, len, cents]) => ({ midi, cents, data: x.subarray(at(from), at(from + len)) })) };
    })();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

const nearest = (notes, midi) => notes.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a));

/**
 * notes: [{ t, dur, midi, mute?, slideTo? (midi), bend? (semitones up), legato? }] in song time.
 * Returns `seconds` of dry playing from `from`, mono at `rate`.
 */
export function playStrings(set, notes, from, seconds, rate, gain = 1) {
  const n = Math.max(0, Math.ceil(seconds * rate));
  const out = new Float32Array(n);
  const list = notes.filter((x) => Number.isFinite(x.t) && Number.isFinite(x.midi)).sort((a, b) => a.t - b.t || a.midi - b.midi);
  for (let a = 0, b = 0; a < list.length; a = b) {
    while (b < list.length && list[b].t - list[a].t < 0.02) b++;
    // notes picked together are each a little softer, so a chord doesn't clip
    const share = b - a > 1 ? 1.2 / Math.sqrt(b - a) : 1;
    for (let i = a; i < b; i++) one(set, out, list[i], Math.round((list[i].t - from + (i - a) * 0.005) * rate), rate, share * gain);
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
  if (peak > 0.95) for (let i = 0; i < n; i++) out[i] *= 0.95 / peak;
  return out;
}

function one(set, out, nt, start, rate, gain) {
  const dur = Math.max(0.03, nt.dur || 0.25);
  const hold = Math.round((nt.mute ? Math.min(dur, 0.06) : dur) * rate);
  const release = Math.round(0.06 * rate);
  const len = hold + release;
  if (start >= out.length || start + len <= 0) return;
  const s = nearest(set.notes, nt.midi);
  const x = s.data;
  const base = (2 ** ((nt.midi - s.midi - s.cents / 100) / 12) * set.rate) / rate;
  const slide = Number.isFinite(nt.slideTo) ? nt.slideTo - nt.midi : 0;
  const bend = nt.bend || 0;
  // a note reached with the fretting hand has no pick: start just past it and fade in
  let pos = nt.legato ? 0.025 * set.rate : 0;
  const attack = Math.round((nt.legato ? 0.015 : 0.001) * rate);
  // palm mute: dies fast and loses its top end
  const fall = nt.mute ? Math.exp(-1 / (0.045 * rate)) : 1;
  const dark = nt.mute ? 1 - Math.exp((-2 * Math.PI * 900) / rate) : 1;
  let env = 1;
  let lp1 = 0;
  let lp2 = 0;
  let step = base;
  for (let i = 0; i < len; i++) {
    if ((slide || bend) && i % 64 === 0) {
      const at = i / (dur * rate);
      // a bend is all the way up a third of the way in; a slide travels through the middle
      const up = bend * Math.min(1, at * 3) + slide * Math.max(0, Math.min(1, (at - 0.35) / 0.4));
      step = base * 2 ** (up / 12);
    }
    const k = pos | 0;
    if (k + 2 >= x.length) break;
    const f = pos - k;
    pos += step;
    const p0 = k > 0 ? x[k - 1] : 0;
    const p1 = x[k];
    const p2 = x[k + 1];
    const p3 = x[k + 2];
    let v = p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
    if (nt.mute) {
      lp1 += dark * (v - lp1);
      lp2 += dark * (lp1 - lp2);
      v = lp2 * env;
      env *= fall;
    }
    const j = start + i;
    if (j < 0) continue;
    if (j >= out.length) break;
    if (i < attack) v *= i / attack;
    if (i > hold) v *= (len - i) / release;
    out[j] += v * gain;
  }
}
