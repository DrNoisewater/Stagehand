/**
 * A drum chart someone made for a song, laid onto the recording you have: the chart says what's played, the hits read off
 * the recording (engine/stagehand_drums.py) say exactly when and how hard.
 *
 *   fit(chart, hits) → { notes: [{ t, p, v, c, o? }], good, own } or null when the chart isn't this recording
 *     chart: [{ t, p, v, g?, a? }] in the chart's own time · hits: [{ t, p, v, c, o? }] in the recording's
 *     good: how much of the kick and snare agrees (0..1) · own: how much of the song had to come from the recording alone
 *
 * 1. one speed and one shift for the whole song: every pair of the same drum votes, rare drums (crashes, toms) the most,
 *    so a groove that repeats every bar still lands on the right bar;
 * 2. then every few seconds the shift is measured again, because charts drift;
 * 3. where chart and recording disagree (another arrangement, a cut), that stretch keeps what was read off the recording.
 */
const KINDS = { kick: 'kick', snare: 'snare', hat: 'hat', ride: 'cym', crash: 'cym', tom1: 'tom', tom2: 'tom', floor: 'tom' };
const WIN = 8; // seconds between two measurements of the shift
const NEAR = 0.045; // a chart's note and a hit this close are the same one

function lower(a, v) {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m] < v) lo = m + 1;
    else hi = m;
  }
  return lo;
}
const byKind = (notes) => {
  const out = {};
  for (const n of notes) if (KINDS[n.p]) (out[KINDS[n.p]] = out[KINDS[n.p]] || []).push(n.t);
  for (const k in out) out[k] = out[k].sort((a, b) => a - b).filter((t, i, a) => !i || t - a[i - 1] > 0.03);
  return out;
};

/** The speed and shift that most hits agree on: recording = a × chart + b. */
function line(C, R, most) {
  const step = 0.01;
  const size = Math.ceil((2 * most) / step) + 3;
  let best = { v: 0, a: 1, b: 0 };
  const weight = {};
  for (const k in C) weight[k] = R[k] ? 1 / Math.sqrt(C[k].length * R[k].length) : 0;
  const near = [];
  // (this runs beside the live sound, so it must be over at once: hi-hats only when there's little else, and up to 400 notes
  // of each drum, spread over the song)
  const rest = Object.keys(C).filter((k) => k !== 'hat' && weight[k]).reduce((n, k) => n + C[k].length, 0);
  for (const k in C) {
    if (!weight[k] || (k === 'hat' && rest > 150)) continue;
    const every = Math.max(1, C[k].length / 400);
    for (let i = 0; i < C[k].length; i += every) {
      const t = C[k][Math.floor(i)];
      for (let j = lower(R[k], t - most - 2); j < R[k].length && R[k][j] <= t + most + 2; j++) near.push(t, R[k][j] - t, weight[k]);
    }
  }
  const pairs = Float64Array.from(near);
  const votes = new Float64Array(size);
  const tryAt = (a) => {
    votes.fill(0);
    for (let q = 0; q < pairs.length; q += 3) {
      const i = Math.floor((pairs[q + 1] - (a - 1) * pairs[q] + most) / step) + 1;
      if (i > 0 && i < size - 1) votes[i] += pairs[q + 2];
    }
    for (let i = 2; i < size - 2; i++) {
      const v = votes[i] + 0.8 * (votes[i - 1] + votes[i + 1]) + 0.4 * (votes[i - 2] + votes[i + 2]);
      if (v > best.v) best = { v, a, b: (i - 0.5) * step - most };
    }
  };
  for (let k = -40; k <= 40; k++) tryAt(1 + k * 0.00025);
  return best;
}

/** How far the hits are from the notes just here, once the line is taken off. */
function local(C, R, a, b, t0, t1, weight) {
  const reach = 0.11;
  const bins = new Float64Array(45);
  let sum = 0;
  for (const k in C) {
    if (!R[k]) continue;
    for (let i = lower(C[k], t0); i < C[k].length && C[k][i] < t1; i++) {
      const t = a * C[k][i] + b;
      for (let j = lower(R[k], t - reach); j < R[k].length && R[k][j] <= t + reach; j++) (bins[Math.round((R[k][j] - t + reach) / 0.005)] += weight[k]), (sum += weight[k]);
    }
  }
  if (!sum) return null;
  let at = -1;
  let top = 0;
  for (let i = 0; i < 45; i++) {
    let v = 0;
    for (let d = -4; d <= 4; d++) v += (bins[i + d] || 0) * (1 - Math.abs(d) / 5);
    v *= 1 - Math.abs(i - 22) / 90; // (all else equal, near the line)
    if (v > top) (top = v), (at = i);
  }
  let m = 0;
  let w = 0;
  for (let d = -3; d <= 3; d++) (m += (bins[at + d] || 0) * (at + d)), (w += bins[at + d] || 0);
  return (w ? m / w : at) * 0.005 - reach;
}

function fit(chart, hits, { most = 30 } = {}) {
  const src = chart.filter((n) => KINDS[n.p]).sort((x, y) => x.t - y.t);
  const got = hits.filter((n) => KINDS[n.p]).sort((x, y) => x.t - y.t);
  if (src.length < 40 || got.length < 40) return null;
  const C = byKind(src);
  const R = byKind(got);
  const { a, b, v } = line(C, R, most);
  if (!v) return null;
  const weight = { kick: 1, snare: 1.2, hat: 0.4, cym: 0.8, tom: 1 };
  const end = src[src.length - 1].t;
  const knots = [];
  for (let t = 0; t <= end + WIN; t += WIN) {
    const d = local(C, R, a, b, t - WIN, t + WIN, weight);
    knots.push([t, d]);
  }
  // (one odd measurement between two that agree is a slip; none at all: as its neighbours)
  const known = knots.filter((k) => k[1] !== null);
  if (!known.length) return null;
  const smooth = known.map((k, i) => [k[0], [known[Math.max(0, i - 1)][1], k[1], known[Math.min(known.length - 1, i + 1)][1]].sort((x, y) => x - y)[1]]);
  const when = smooth.map((k) => k[0]);
  const shift = (t) => {
    const i = lower(when, t);
    if (i <= 0) return smooth[0][1];
    if (i >= smooth.length) return smooth[smooth.length - 1][1];
    const [t0, d0] = smooth[i - 1];
    const [t1, d1] = smooth[i];
    return d0 + ((t - t0) / (t1 - t0)) * (d1 - d0);
  };
  const out = [];
  for (const n of src) out.push({ t: a * n.t + b + shift(n.t), n });

  // each chart note and the hit it is; one hit for one note
  const taken = new Set();
  const G = got.map((x) => x.t);
  const pair = (o, same, reach) => {
    let best = -1;
    let bd = reach;
    for (let j = lower(G, o.t - reach); j < G.length && G[j] <= o.t + reach; j++) {
      const d = Math.abs(G[j] - o.t);
      if (!taken.has(j) && d < bd && same(got[j].p, o.n.p)) (bd = d), (best = j);
    }
    if (best >= 0) (taken.add(best), (o.hit = got[best]));
  };
  for (const o of out) pair(o, (x, y) => KINDS[x] === KINDS[y], NEAR);
  const plain = (p) => p === 'kick' || p === 'snare';
  const cym = (p) => ['hat', 'cym'].includes(KINDS[p]);
  for (const o of out) if (!o.hit) pair(o, (x, y) => cym(x) && cym(y), NEAR); // (a ride read as a hi-hat is still that hit)

  // how well each stretch agrees, by its kicks and snares both ways
  const last = Math.max(end * a + b, G[G.length - 1]);
  const parts = [];
  for (let t = 0; t < last; t += WIN) {
    const mine = out.filter((o) => plain(o.n.p) && o.t >= t - WIN / 2 && o.t < t + WIN * 1.5);
    const read = got.map((x, j) => [x, j]).filter(([x]) => plain(x.p) && x.c !== 0 && x.v >= 0.35 && x.t >= t - WIN / 2 && x.t < t + WIN * 1.5);
    const h = mine.filter((o) => o.hit).length;
    const r = read.filter(([, j]) => taken.has(j)).length;
    const size = mine.length + read.length;
    parts.push({ t, size, ok: size < 6 ? null : (h + r) / size });
  }
  const judged = parts.filter((p) => p.ok !== null);
  if (!judged.length) return null;
  const total = judged.reduce((s, p) => s + p.size, 0);
  const good = judged.reduce((s, p) => s + p.ok * p.size, 0) / total;
  const bad = (p) => p.ok !== null && p.ok < 0.5;
  const own = judged.filter(bad).reduce((s, p) => s + p.size, 0) / total;
  if (good < 0.62 || own > 0.3) return null;

  // the recording's own timing: notes the chart has together stay together
  const notes = [];
  for (let i = 0; i < out.length; ) {
    let j = i + 1;
    while (j < out.length && out[j].n.t - out[i].n.t < 0.012) j++;
    const g = out.slice(i, j);
    const d = g.filter((o) => o.hit).map((o) => o.hit.t - o.t).sort((x, y) => x - y);
    const by = d.length ? d[d.length >> 1] * 0.7 : 0;
    for (const { n, t, hit } of g) {
      const v = n.g ? Math.min(0.32, hit ? hit.v : 0.28) : n.a ? Math.max(0.92, hit ? hit.v : 0) : hit ? Math.max(n.p === 'snare' && hit.v < 0.3 ? hit.v : 0.42, hit.v) : 0.7;
      notes.push({ t: Math.round((t + by) * 10000) / 10000, p: n.p, v: Math.round(v * 100) / 100, c: hit ? 1 : 0.6, ...(n.p === 'hat' && hit && hit.o ? { o: 1 } : {}) });
    }
    i = j;
  }
  const mine = parts.filter((p) => !bad(p)).map((p) => p.t);
  const from = (t) => mine.includes(Math.floor(Math.max(0, t) / WIN) * WIN);
  const all = [...notes.filter((n) => n.t >= 0 && from(n.t)), ...got.filter((x) => !from(x.t))].sort((x, y) => x.t - y.t);
  return { notes: all, good: Math.round(good * 1000) / 1000, own: Math.round(own * 1000) / 1000, speed: a, shift: b };
}

module.exports = { fit };
