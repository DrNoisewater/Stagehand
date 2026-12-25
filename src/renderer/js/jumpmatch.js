/**
 * How the jump box (jumpbox.js) matches what you type. Pure (no screen), so it can be tested.
 * An entry: { label, words: other words for it, boost }. Typos and other words still find it.
 */
import { normText, fieldScore, typoMatch, indexed, matchSong } from './searchmatch.js';

const FILLER = new Set(['a', 'an', 'the', 'to', 'on', 'my', 'this', 'of', 'i', 'go']);

/** The words that count in what you typed. */
function termsOf(q) {
  const all = q.split(' ');
  const kept = all.filter((t) => !FILLER.has(t));
  return kept.length ? kept : all;
}

/** 0 = no match; higher = better. `words` is a list of other words and short phrases. */
export function scoreEntry(entry, raw) {
  const q = normText(raw);
  if (!q) return 0;
  const label = normText(entry.label);
  const phrases = [].concat(entry.words || []).map(normText).filter(Boolean);
  const labelWords = label.split(' ');
  const otherWords = phrases.flatMap((p) => p.split(' '));
  const terms = termsOf(q);
  let sum = 0;
  for (const t of terms) {
    const need = t.length < 3 ? 0.6 : 0.35; // one or two letters only count at the start of a word
    const get = (field, w) => {
      const s = fieldScore(field, t);
      return s >= need ? s * w : 0;
    };
    let best = Math.max(get(label, 100), ...phrases.map((p) => get(p, 62)));
    if (!best) best = typoMatch(t, labelWords) ? 30 : typoMatch(t, otherWords) ? 20 : 0;
    if (!best) return 0;
    sum += best;
  }
  let score = sum / terms.length;
  if (label === q) score += 100;
  else if (label.startsWith(q)) score += 40;
  else if (phrases.includes(q)) score += 45;
  return score + (entry.boost || 0);
}

/** The same for a song: its title and artist. */
export function scoreSong(song, raw) {
  const q = normText(raw);
  if (q.length < 2) return 0;
  const f = indexed(song);
  const direct = Math.max(fieldScore(f.title, q) * 110, fieldScore(f.artist, q) * 85);
  if (direct >= 35 && q.length >= 3) return direct;
  if (direct >= 60) return direct;
  return q.length >= 3 && matchSong(song, q.split(' '), q) ? 28 : 0;
}

/**
 * Best first, at most `n`. Songs never crowd out the rest: at most 4, unless there's room.
 * Both lists are [{ score, ... }].
 */
export function best(things, songs, n = 8) {
  const by = (a, b) => b.score - a.score;
  const rest = things.filter((x) => x.score > 0).sort(by);
  const found = songs.filter((x) => x.score > 0).sort(by);
  const room = Math.max(4, n - rest.length);
  const some = found.slice(0, room);
  return [...rest.slice(0, n - some.length), ...some].sort(by);
}
