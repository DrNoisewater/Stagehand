/** When Encore may give a clue, and how he notices you're stuck (clues.js). */
const REST_MS = 10 * 60 * 1000; // between two clues

/** May this clue show now? m: what's remembered: { last, told: { id: times }, clicks }. */
export const mayTell = (m, id, now) => !((m.told || {})[id] >= 2) && !(m.last && now - m.last < REST_MS && now >= m.last);

/**
 * Where you keep stopping: three stops (or jumps back) within a few seconds of each other in the last three minutes.
 * list: [{ at: song seconds, t: when }]. Returns the spot, or null.
 */
export function stuckAt(list, now, { near = 7, times = 3, within = 180000 } = {}) {
  const fresh = list.filter((x) => now - x.t < within);
  const last = fresh[fresh.length - 1];
  if (!last) return null;
  const same = fresh.filter((x) => Math.abs(x.at - last.at) <= near);
  return same.length >= times ? Math.min(...same.map((x) => x.at)) : null;
}
