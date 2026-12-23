/**
 * How late the song comes out of the speakers it plays on, read from you pressing a key with each beat; and one step
 * towards a louder piano or a louder song. Pure (test/songlag.test.mjs); songsync.js does it for real.
 */
export const LIMITS = [-150, 600]; // ms
export const GAP = 0.7; // seconds between beats: longer than any speaker is late, so a press belongs to one beat only
export const NEED = 6; // presses that agree

const middle = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];

/** Which beat a press at `at` was for, and how long after it: { i, late } or null. due: when each beat left (ms). */
export function beatOf(at, due) {
  for (let i = due.length - 1; i >= 0; i--) {
    const late = at - due[i];
    if (late >= LIMITS[0]) return late <= GAP * 1000 + LIMITS[0] ? { i, late } : null;
  }
  return null;
}

/** Presses (ms after their beats, in order) → how late the song is, or null while they don't agree yet. */
export function lagOf(lates) {
  const a = lates.slice(-(NEED + 2));
  if (a.length < NEED) return null;
  const m = middle(a);
  const near = a.filter((x) => Math.abs(x - m) < 45);
  return near.length >= NEED ? Math.round(near.reduce((s, x) => s + x, 0) / near.length / 5) * 5 : null;
}

/** What Match keeps. People press a little ahead of a beat, and nobody hears 40 ms: that close, the speakers are on time (a cable). */
export const settle = (ms) => (ms > -80 && ms < 40 ? 0 : ms);

export const keep = (ms) => Math.max(LIMITS[0], Math.min(LIMITS[1], Math.round(Number(ms) || 0)));

/**
 * One step: dir 1 makes the piano louder next to the song, -1 the song louder. What can still go up goes up; after that
 * the other comes down, so it always works, also when the piano makes its own sound (own) and only the song can move.
 */
export function balanceStep({ piano, song, own }, dir) {
  const up = (v) => Math.min(1, Math.round((v + 0.1) * 100) / 100);
  const down = (v) => Math.min(v, Math.max(0.1, Math.round((v - 0.1) * 100) / 100)); // (never to silence, never up)
  if (dir > 0) return !own && piano < 0.995 ? { piano: up(piano), song } : { piano, song: down(song) };
  return song < 0.995 ? { piano, song: up(song) } : { piano: own ? piano : down(piano), song };
}
