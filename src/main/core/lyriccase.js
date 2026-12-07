'use strict';
/**
 * Some songs carry their words in capitals from start to end (a fault in the file). Those are put
 * back in normal case: small letters, a capital at the start of each line and for "I". A song that
 * only shouts in places (a few lines in capitals) is left as it is.
 */
function fixLyricCase(lyrics) {
  if (!Array.isArray(lyrics) || !lyrics.length) return lyrics;
  let up = 0;
  let low = 0;
  for (const v of lyrics) {
    const w = String((v && v.w) || '');
    up += (w.match(/\p{Lu}/gu) || []).length;
    low += (w.match(/\p{Ll}/gu) || []).length;
  }
  if (up + low < 20 || up / (up + low) < 0.9) return lyrics;
  let lineStart = true;
  let joined = false; // the last syllable ended with "-": this one carries on the same word
  return lyrics.map((v) => {
    if (!v || typeof v.w !== 'string') return v;
    let w = v.w.toLowerCase();
    // "I", "I'm", "I'll" … when it's a word of its own
    w = w.replace(/(^|[\s"(])i(?=$|[\s'’,.!?;:)"+])/g, (m, a, at) => (at === 0 && joined ? m : a + 'I'));
    if (lineStart) w = w.replace(/\p{L}/u, (c) => c.toUpperCase());
    const end = v.w.trim().slice(-1);
    lineStart = end === '+';
    joined = end === '-';
    return { ...v, w };
  });
}

module.exports = { fixLyricCase };
