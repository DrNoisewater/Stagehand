'use strict';
/**
 * 4.61: a piece squeezed small, for the library that comes with Stagehand (over a thousand pieces in a few megabytes).
 * The notes are written column by column (times as steps since the last note), then compressed: like sits with like.
 */
const zlib = require('zlib');

class Out {
  constructor() {
    this.b = [];
  }
  n(v) {
    // a whole number of any size, seven bits at a time
    v = Math.max(0, Math.round(v));
    while (v > 127) {
      this.b.push((v % 128) | 128);
      v = Math.floor(v / 128);
    }
    this.b.push(v);
  }
  s(v) {
    this.n(v < 0 ? -v * 2 - 1 : v * 2);
  }
}

function pack(piece) {
  const o = new Out();
  const N = piece.notes;
  const count = N.length / 5;
  o.n(count);
  let k = 0;
  for (let i = 0; i < count; i++) (o.n(N[i * 5] - k), (k = N[i * 5]));
  for (let i = 0; i < count; i++) o.n(N[i * 5 + 1]);
  let m = [60, 60];
  for (let i = 0; i < count; i++) (o.s(N[i * 5 + 2] - m[N[i * 5 + 3]]), (m[N[i * 5 + 3]] = N[i * 5 + 2]));
  // (which hand: runs, right hand first)
  let hand = 1;
  let run = 0;
  const runs = [];
  for (let i = 0; i < count; i++) {
    if (N[i * 5 + 3] === hand) run++;
    else (runs.push(run), (run = 1), (hand = N[i * 5 + 3]));
  }
  runs.push(run);
  o.n(runs.length);
  for (const r of runs) o.n(r);
  let v = 64;
  for (let i = 0; i < count; i++) (o.s(N[i * 5 + 4] - v), (v = N[i * 5 + 4]));
  const rows = (list) => {
    o.n(list.length);
    let at = 0;
    for (const r of list) {
      o.n(r[0] - at);
      at = r[0];
      for (const x of r.slice(1)) o.n(x);
    }
  };
  rows(piece.tempo.map(([a, q]) => [a, Math.round(q * 100)]));
  rows(piece.sigs.map((x) => [x[0], x[1], x[2], x[3] || 0]));
  rows(piece.pedals);
  rows((piece.keys || []).map(([a, f, m]) => [a, f + 7, m]));
  o.n(piece.end);
  o.n(piece.key.fifths + 7);
  o.n(piece.key.minor ? 1 : 0);
  // the words: when each comes, then the text itself
  const words = piece.words || [];
  o.n(words.length);
  let w = 0;
  for (const [a] of words) (o.n(a - w), (w = a));
  const text = Buffer.from(words.map((x) => x[1].replace(/\n/g, ' ')).join('\n'));
  o.n(text.length);
  for (const c of text) o.b.push(c);
  return zlib.brotliCompressSync(Buffer.from(o.b), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_LGWIN]: 20 } });
}

function unpack(buf, head = {}) {
  const b = zlib.brotliDecompressSync(buf);
  let p = 0;
  const n = () => {
    let v = 0;
    let f = 1;
    for (;;) {
      const c = b[p++];
      if (c === undefined) throw new Error('This piece is damaged');
      v += (c & 127) * f;
      if (c < 128) return v;
      f *= 128;
    }
  };
  const s = () => {
    const v = n();
    return v % 2 ? -(v + 1) / 2 : v / 2;
  };
  const count = n();
  const N = new Array(count * 5);
  let k = 0;
  for (let i = 0; i < count; i++) N[i * 5] = k += n();
  for (let i = 0; i < count; i++) N[i * 5 + 1] = n();
  const jumps = Array.from({ length: count }, s);
  let hand = 1;
  let i = 0;
  for (let r = n(); r > 0; r--, hand = 1 - hand) for (let c = n(); c > 0; c--) N[i++ * 5 + 3] = hand;
  const m = [60, 60];
  for (i = 0; i < count; i++) N[i * 5 + 2] = m[N[i * 5 + 3]] += jumps[i];
  let v = 64;
  for (i = 0; i < count; i++) N[i * 5 + 4] = v += s();
  const rows = (w) => {
    const out = [];
    let at = 0;
    for (let c = n(); c > 0; c--) out.push([(at += n()), ...Array.from({ length: w }, n)]);
    return out;
  };
  const tempo = rows(1).map(([a, q]) => [a, q / 100]);
  const sigs = rows(3);
  const pedals = rows(1);
  const keys = rows(2).map(([a, f, m]) => [a, f - 7, m]);
  const end = n();
  const fifths = n() - 7;
  const minor = n() === 1;
  let w = 0;
  const when = Array.from({ length: n() }, () => (w += n()));
  const size = n();
  const text = b.toString('utf8', p, p + size).split('\n');
  return { ...head, div: 24, end, key: { fifths, minor }, keys, tempo, sigs, notes: N, pedals, words: when.map((k, j) => [k, text[j]]) };
}

module.exports = { pack, unpack };
