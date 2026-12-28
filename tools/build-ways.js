'use strict';
/**
 * Writes src/renderer/js/ways-default.js: how players move around the neck, counted from
 * GuitarSet's note labels (360 pieces, six guitarists; Xi, Bittner, Pauwels, Ye, Bello,
 * CC BY 4.0, doi.org/10.5281/zenodo.3371780). It's what a riff's chart starts from before
 * your own songs have been read (src/main/services/ways.js).
 *
 *   node tools/build-ways.js notes.json
 * notes.json: { name: [[t, dur, midi, string, fret], …] } taken from the .jams files.
 */
const fs = require('fs');
const path = require('path');
const { newWays, teach, pack } = require('../src/main/core/ways');

/** Notes struck together (within 30 ms) are one pick. */
function picks(notes) {
  const out = [];
  for (const [t, , midi, s, f] of notes) {
    const e = out[out.length - 1];
    if (e && t - e.t < 0.03 && !e.pos.some((q) => q[0] === s)) e.pos.push([s, f, midi]);
    else out.push({ t, pos: [[s, f, midi]] });
  }
  return out;
}

if (require.main === module) {
  const all = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const W = newWays();
  for (const k of Object.keys(all).sort()) teach(W, picks(all[k]));
  const text = `// Made by tools/build-ways.js from GuitarSet's note labels (CC BY 4.0): don't edit.\nexport default ${JSON.stringify(pack(W, 0.5))};\n`;
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'ways-default.js'), text);
  console.log(`${W.songs} pieces, ${Math.round(text.length / 1024)} KB`);
}
module.exports = { picks };
