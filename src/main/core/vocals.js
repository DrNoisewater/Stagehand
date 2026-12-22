'use strict';
/**
 * A song's words, read from its vocals part: [{ t, d, w, p }] in seconds, to the millisecond (all the files hold).
 * w: "+" ends a line, "-" joins a syllable to the next one. p: the note to sing (a MIDI number), for Sing along;
 * parts without notes carry 0, 254 or 255 there.
 */
const sng = require('./sng');
const { fixLyricCase } = require('./lyriccase');

const ms = (x) => Math.round(x * 1000) / 1000;
const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n)))).replace(/&amp;/g, '&');

/** Where the words are in a song file: the PC's own form, the Mac's, or the readable copy some songs carry. */
function findVocals(names, base) {
  const lower = new Map(names.map((n) => [n.toLowerCase(), n]));
  const b = String(base).toLowerCase();
  const at = (p) => lower.get(p) || null;
  const pc = at(`songs/bin/generic/${b}.sng`);
  const mac = at(`songs/bin/macos/${b}.sng`);
  return { sng: pc || mac, platform: pc ? 'pc' : 'mac', xml: at(`songs/arr/${b}.xml`) };
}

function fromXml(text) {
  const out = [];
  for (const m of text.matchAll(/<vocal\s([^>]*?)\/?>/g)) {
    const a = {};
    for (const x of m[1].matchAll(/([\w-]+)\s*=\s*"([^"]*)"/g)) a[x[1]] = unxml(x[2]);
    out.push({ time: parseFloat(a.time), note: parseInt(a.note, 10) || 0, length: parseFloat(a.length), lyric: a.lyric || '' });
  }
  return out;
}

/** The words of the vocals part called `base` in an open song file; [] when it has none. */
async function readVocals(psarc, base, platform) {
  const at = findVocals(psarc.names, base);
  let list = null;
  let err = null;
  if (at.sng) {
    try {
      list = sng.parse(sng.unpack(await psarc.read(at.sng), platform === 'mac' ? 'mac' : at.platform)).vocals;
    } catch (e) {
      err = e;
    }
  }
  if (!list && at.xml) list = fromXml((await psarc.read(at.xml)).toString('utf8'));
  if (!list && err) throw err;
  // words written all in capitals (a fault in some files) are put back in normal case
  return fixLyricCase((list || []).map((v) => ({ t: ms(v.time), d: ms(v.length), w: v.lyric, p: v.note })));
}

module.exports = { readVocals, findVocals };
