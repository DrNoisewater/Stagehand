/** Singing, for the Quest companion: what's new in the words' marks since the last report. Pure: tested in Node. */

/**
 * result: a word each, 'hit', 'miss' or null. seen: what the headset has heard (null: nothing yet).
 * → { ev: [[word, 1 | 0], …], reset: true when the headset must forget what it had (a jump back, a new part), seen }.
 */
export function singNews(result, seen) {
  let reset = !seen || seen.length !== result.length;
  for (let i = 0; !reset && i < seen.length; i++) if (seen[i] && seen[i] !== result[i]) reset = true;
  const had = reset ? [] : seen;
  const out = reset ? new Array(result.length).fill(null) : seen;
  const ev = [];
  for (let i = 0; i < result.length; i++) {
    const r = result[i] || null;
    if (r && had[i] !== r) ev.push([i, r === 'hit' ? 1 : 0]);
    out[i] = r;
  }
  return { ev, reset, seen: out };
}
