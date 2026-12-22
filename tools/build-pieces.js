'use strict';
/**
 * Builds Stagehand's own library of piano music (src/main/data/pieces/): node tools/build-pieces.js <list.json> <folder>
 *
 * The music comes from PDMX (https://zenodo.org/records/15571083, Long, Novack, Berg-Kirkpatrick and McAuley 2024): sheet
 * music its makers put in the public domain (CC0 or the public domain mark, and not one of those PDMX says are in doubt).
 * list.json (tools/pieces.json) picks the pieces: [{ id, file, title, by, kind, words? }]; folder holds PDMX's mxl files (its data
 * files are stretched wherever there are triplets: don't use them). Each piece is squeezed on its own, so opening one is
 * instant. The lines on the cards come from pieces-known.js.
 */
const fs = require('fs');
const path = require('path');
const { finish, readScore, DIV } = require('../src/main/core/piece');
const KNOWN = require('./pieces-known');
const { pack } = require('../src/main/core/piecepack');

/** One PDMX file as a piece. */
function fromPdmx(d, title, by) {
  const res = d.resolution || 480;
  const S = (t) => Math.round((t / res) * DIV);
  const notes = [];
  const pedals = [];
  for (const tr of d.tracks) {
    if (tr.is_drum) continue;
    for (const n of tr.notes) {
      if (n.is_grace) notes.push({ k: Math.max(0, S(n.time) - 3), len: 3, midi: n.pitch, vel: n.velocity - 8 });
      else if (n.duration > 0) notes.push({ k: S(n.time), len: Math.max(1, S(n.time + n.duration) - S(n.time)), midi: n.pitch, vel: n.velocity });
    }
    for (const a of tr.annotations || []) if (a.annotation && a.annotation.name === 'PedalSpanner' && a.annotation.duration > 0) pedals.push([S(a.time), S(a.annotation.duration)]);
  }
  // the last tempo written at a moment wins (some files carry a wrong one under it)
  const tempo = [];
  for (const t of d.tempos) {
    if (!(t.qpm >= 15 && t.qpm <= 330)) continue;
    const k = S(t.time);
    if (tempo.length && tempo[tempo.length - 1][0] === k) tempo.pop();
    if (!tempo.length || Math.abs(tempo[tempo.length - 1][1] - t.qpm) > 0.01) tempo.push([k, t.qpm]);
  }
  if (tempo.length && tempo[0][0] > 0) tempo.unshift([0, tempo[0][1]]);
  // the bars as they really are: a pickup is short
  const nominal = (t) => [...d.time_signatures].reverse().find((x) => x.time <= t) || d.time_signatures[0] || { numerator: 4, denominator: 4 };
  const marks = [...new Set((d.barlines || []).map((b) => b.time))].sort((a, b) => a - b);
  const sigs = [];
  for (let i = 0; i < marks.length; i++) {
    const n = nominal(marks[i]);
    const len = marks[i + 1] !== undefined ? S(marks[i + 1]) - S(marks[i]) : 0;
    const full = (n.numerator * DIV * 4) / n.denominator;
    const odd = len > 0 && Math.abs(len - full) >= 1 ? len : 0;
    const last = sigs[sigs.length - 1];
    if (!last || last[1] !== n.numerator || last[2] !== n.denominator || last[3] !== odd) sigs.push([S(marks[i]), n.numerator, n.denominator, odd]);
  }
  if (!sigs.length) sigs.push([0, nominal(0).numerator, nominal(0).denominator, 0]);
  const keys = [];
  for (const x of [...d.key_signatures].sort((a, b) => a.time - b.time)) if (Number.isFinite(x.fifths) && Math.abs(x.fifths) <= 7) keys.push([S(x.time), x.fifths]);
  if (keys.length && keys[0][0] > 0) keys.unshift([0, 0]); // (no key signature at the start: none written)
  return finish({ title, by, notes, tempo, sigs, key: keys.length ? { fifths: keys[0][1] } : null, keys, pedals, words: [], end: S(d.song_length || 0) });
}

if (require.main === module) {
  const [, , listFile, root, only] = process.argv;
  const list = JSON.parse(fs.readFileSync(listFile, 'utf8'));
  const out = path.join(__dirname, '..', 'src', 'main', 'data', 'pieces');
  const index = [];
  const parts = [];
  let at = 0;
  for (const x of list) {
    let p;
    try {
      const file = fs.readFileSync(path.join(root, x.file));
      p = /\.json$/.test(x.file) ? fromPdmx(JSON.parse(file), x.title, x.by) : { ...readScore(file, x.title), title: x.title, by: x.by };
      if (x.words === false) p.words = []; // (note names, stray letters, or old words not fit to show)
    } catch (e) {
      console.log(`left out: ${x.title}: ${e.message}`);
      continue;
    }
    const buf = pack(p);
    const known = KNOWN.find((k) => k[0].test(p.by) && k[1].test(p.title));
    index.push({ id: x.id, title: p.title, by: p.by, kind: x.kind || '', ...(known ? { know: known[2] } : {}), level: p.level, secs: Math.round(p.secs), notes: p.notes.length / 5, key: p.key, at, size: buf.length });
    parts.push(buf);
    at += buf.length;
  }
  if (only === '--dry') {
    console.log(index.length, 'pieces', at, 'bytes');
    process.exit(0);
  }
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'notes.bin'), Buffer.concat(parts));
  fs.writeFileSync(path.join(out, 'index.json'), `[\n${index.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`);
  console.log(`${index.length} pieces, ${(at / 1e6).toFixed(2)} MB`);
}
module.exports = { fromPdmx };
