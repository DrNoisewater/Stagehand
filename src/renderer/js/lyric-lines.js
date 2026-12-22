/**
 * The words of a song, ready to show: lines of words with times that hold together, which line is up at a moment, and
 * whether the song's own times can be trusted. Pure (no page): lyricstage.js draws it, companion-link.js sends the same
 * lines to the headset, test/lyrics.test.mjs checks it.
 *
 * In: the song's syllables [{ t, d, w }] ("+" ends a line, "-" joins a syllable to the next).
 * Out: lines [{ t0, t1, words: [{ t, d, text, joined }] }], with `rough`: '' or a plain sentence for the page.
 */
export const LEAD = 3; // seconds a line shows before its first word, after a break
export const BREAK = 3.5; // a gap this long gets the count-in lights
const STAY = 1.2; // the last line before a break stays this long after its last word
const LONG = 54; // longer than this (in letters) and a line is made into two
const SHORTEST = 0.08; // a word lights for at least this long

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : NaN);

// ------------------------------------------------------------ can the times be trusted? --
/**
 * Looks for times that can't be right. Small slips are put right quietly by lyricLines; `rough` says it out loud only
 * when there are enough of them to notice. written: the words come from sheet music, where even times are real.
 */
export function checkLyrics(raw, { written = false } = {}) {
  const list = (raw || []).filter((w) => w && String(w.w ?? '').trim());
  const out = { words: list.length, missing: 0, zero: 0, backwards: 0, stacked: 0, overlap: 0, even: false, whole: false, rough: '' };
  if (!list.length) return out;
  let last = -Infinity;
  let phrases = 0;
  const lines = [[]];
  list.forEach((w, i) => {
    const t = num(w.t);
    const d = num(w.d);
    if (!(t >= 0)) out.missing++;
    else {
      if (t < last - 0.001) out.backwards++;
      else if (t - last < 0.005) out.stacked++;
      const next = list[i + 1] ? num(list[i + 1].t) : NaN;
      if (d > 0 && next >= t && t + d > next + 0.05) out.overlap++;
      last = t;
      lines[lines.length - 1].push(t);
    }
    if (!(d > 0)) out.zero++;
    const text = String(w.w).replace(/[-+]+$/, '').trim();
    if (text.split(/\s+/).length >= 4) phrases++;
    if (/\+$/.test(String(w.w)) || (list[i + 1] && num(list[i + 1].t) - t > 3)) lines.push([]);
  });
  // times shared out evenly over each line weren't heard, they were filled in
  let long = 0;
  let same = 0;
  for (const l of lines) {
    if (l.length < 4) continue;
    long++;
    const gaps = l.slice(1).map((t, i) => t - l[i]);
    if (Math.max(...gaps) - Math.min(...gaps) < 0.006) same++;
  }
  out.even = !written && long >= 4 && same / long >= 0.7;
  out.whole = phrases >= 3 && phrases / list.length > 0.5;
  const share = (n, least, part) => n >= least && n / list.length > part;
  if (out.missing >= list.length * 0.5) out.rough = 'This song’s words have no timing';
  else if (out.whole) out.rough = 'This song’s words are timed a line at a time';
  else if (out.even || share(out.missing + out.backwards + out.stacked, 2, 0.02) || share(out.zero, 3, 0.1) || share(out.overlap, 3, 0.15)) out.rough = 'This song’s words have rough timing';
  return out;
}

// ------------------------------------------------------------ the lines --
/** The syllables with every time usable: none missing, none going backwards, each one done when the next begins. */
function mend(raw) {
  const list = (raw || []).filter((w) => w).map((w) => ({ t: num(w.t) >= 0 ? w.t : NaN, d: num(w.d), raw: String(w.w ?? '') }));
  if (!list.some((w) => w.t >= 0)) return [];
  // no time: shared out between the ones that have one
  for (let i = 0; i < list.length; i++) {
    if (list[i].t >= 0) continue;
    let j = i;
    while (j < list.length && !(list[j].t >= 0)) j++;
    const a = i ? list[i - 1].t : Math.max(0, list[j].t - 0.3 * (j - i));
    const b = j < list.length ? list[j].t : a + 0.3 * (j - i + 1);
    for (let k = i; k < j; k++) list[k].t = i ? a + ((b - a) * (k - i + 1)) / (j - i + 1) : a + ((b - a) * (k - i)) / (j - i);
    i = j;
  }
  // going backwards: one stray word is put back between its neighbours; anything else waits for the one before
  for (let i = 1; i < list.length; i++) {
    if (list[i].t >= list[i - 1].t) continue;
    if (list[i - 1].t > list[i].t && i >= 2 && list[i].t >= list[i - 2].t) list[i - 1].t = (list[i - 2].t + list[i].t) / 2;
    else list[i].t = list[i - 1].t;
  }
  list.forEach((w, i) => {
    const next = list[i + 1] ? list[i + 1].t : Infinity;
    const d = w.d > 0 ? w.d : Math.min(0.3, next - w.t);
    w.d = Math.max(SHORTEST, Math.min(d, next - w.t));
  });
  return list;
}

/** How wide words look, in letters (a Chinese or Japanese sign takes two). */
export function wide(text) {
  let n = 0;
  for (const c of text) n += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]/.test(c) ? 2 : 1;
  return n;
}
export const textOf = (words) => words.map((w, i) => w.text + (w.joined || i === words.length - 1 ? '' : ' ')).join('');

/** A line too long to read at a glance becomes two (or more), where a singer would breathe. */
function halves(words) {
  const all = wide(textOf(words));
  if (all <= LONG) return [words];
  let best = -1;
  let top = -Infinity;
  let at = 0;
  for (let i = 0; i < words.length - 1; i++) {
    const w = words[i];
    at += wide(w.text) + (w.joined ? 0 : 1);
    // (words with no spaces in them, as in Japanese, can part anywhere; a word in syllables can't)
    if (w.joined && !(wide(w.text) > [...w.text].length)) continue;
    const share = at / all;
    if (share < 0.25 || share > 0.75) continue;
    const gap = Math.max(0, words[i + 1].t - (w.t + w.d));
    const stop = /[.;:!?…。！？][”"’')]*$/.test(w.text) ? 0.5 : /[,、，–—][”"’')]*$/.test(w.text) ? 0.4 : 0;
    const score = stop + Math.min(0.5, gap) - Math.abs(share - 0.5) * 1.2;
    if (score > top) (top = score), (best = i);
  }
  if (best < 0) return [words];
  return [...halves(words.slice(0, best + 1)), ...halves(words.slice(best + 1))];
}

const lineOf = (words) => ({ t0: words[0].t, t1: words[words.length - 1].t + words[words.length - 1].d, words });

/** The song's syllables as lines to show. */
export function lyricLines(raw, opts) {
  const rows = [];
  let cur = null;
  let end = 0;
  for (const w of mend(raw)) {
    const stop = w.raw.trimEnd().endsWith('+');
    const clean = w.raw.trimEnd().replace(/\+$/, '');
    const joined = clean.endsWith('-');
    const text = (joined ? clean.slice(0, -1) : clean).trim();
    if (cur && w.t - end > 3) cur = null;
    if (text) {
      if (!cur) rows.push((cur = []));
      cur.push({ t: w.t, d: w.d, text, joined });
      end = w.t + w.d;
    }
    if (stop) cur = null;
  }
  const lines = rows.flatMap(halves).map(lineOf);
  lines.rough = checkLyrics(raw, opts).rough;
  return lines;
}

// ------------------------------------------------------------ which line, now --
/**
 * The line up at t: { i, wait }. i is -1 while there's nothing to show; wait: seconds to its first word (0 once it's
 * begun). It looks the answer up from t alone, so after any jump it's right at once.
 */
export function lineAt(lines, t) {
  let a = 0;
  let b = lines ? lines.length : 0;
  if (!b || !Number.isFinite(t)) return { i: -1, wait: 0 };
  while (a < b) {
    const mid = (a + b) >> 1;
    if (lines[mid].t0 <= t) a = mid + 1;
    else b = mid;
  }
  const i = a - 1; // the last line that has begun
  const next = lines[i + 1];
  // the line stays until its last word is done; then the next one moves up, early enough to read
  if (next && next.t0 - t < LEAD && (i < 0 || t > lines[i].t1 + 0.1)) return { i: i + 1, wait: next.t0 - t };
  return i < 0 || t > lines[i].t1 + STAY ? { i: -1, wait: 0 } : { i, wait: 0 };
}

/** How much of a word has been sung at t: 0 before it, 1 after it. */
export const sungPart = (w, t) => (t < w.t ? 0 : t >= w.t + w.d ? 1 : (t - w.t) / w.d);

// ------------------------------------------------------------ your own nudge --
export const LATE_MAX = 300;
export const LATE_STEP = 10;
export const clampLate = (ms) => Math.max(-LATE_MAX, Math.min(LATE_MAX, Math.round((Number(ms) || 0) / LATE_STEP) * LATE_STEP)) || 0;
/** The song's moment to show words for. ms: how much later the words come, in real time (so it holds at any speed). */
export const wordsTime = (t, ms = 0, speed = 1) => t - (ms / 1000) * (speed || 1);
