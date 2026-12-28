/**
 * How a song is usually played: which string and fret players go to next, counted
 * from charts (src/main/core/ways.js does the counting; the numbering here is the same).
 * It starts from GuitarSet's guitarists (ways-default.js); your own songs are added
 * as Stagehand reads them. tabfit.js asks it when it places a riff on the neck. Pure.
 */
import START from './ways-default.js';

const FR = 25;
const NP = 6 * FR;
const HEDGE = 25; // this many sightings before a place's own habits outweigh the general ones
export const WORST = 7;

const id = (p) => p.s * FR + Math.min(FR - 1, p.f);
const stepId = (a, b) => ((b.s - a.s + 5) * 49 + (Math.min(24, b.f) - Math.min(24, a.f) + 24)) * 4 + (a.f ? 0 : 2) + (b.f ? 0 : 1);

export const empty = () => ({ songs: 0, pair: new Float64Array(NP * NP), from: new Float64Array(NP), step: new Float64Array(11 * 49 * 4), steps: 0, shape: new Map(), known: new Map() });

/** Adds packed counts to a table. */
export function addWays(W, p) {
  if (!p || p.v !== 1) return W;
  const fill = (list, a, each) => {
    let i = 0;
    for (let k = 0; k + 1 < list.length; k += 2) {
      i += list[k];
      if (!(i >= 0 && i < a.length)) continue;
      a[i] += list[k + 1] / 4;
      each(i, list[k + 1] / 4);
    }
  };
  fill(p.pair || [], W.pair, (i, n) => (W.from[Math.floor(i / NP)] += n));
  fill(p.step || [], W.step, (i, n) => (W.steps += n));
  for (const [k, m] of Object.entries(p.shape || {})) {
    if (!W.shape.has(k)) W.shape.set(k, { all: 0, of: new Map() });
    const s = W.shape.get(k);
    for (const [v, n] of Object.entries(m)) {
      s.of.set(v, (s.of.get(v) || 0) + n);
      s.all += n;
    }
  }
  W.songs += p.songs || 0;
  W.known.clear();
  return W;
}

let now = {};
/** What's known, per instrument. A bass starts from how a guitarist's hand moves, wherever it is on the neck. */
export function waysFor(kind) {
  const k = kind === 'bass' ? 'bass' : 'guitar';
  if (!now[k]) now[k] = addWays(empty(), k === 'bass' ? { ...START, songs: 0, pair: [], shape: {} } : START);
  return now[k];
}

/** Your own songs' counts, from the main process: { guitar, bass } packed, or null. */
export function useLibrary(lib) {
  now = {};
  for (const k of ['guitar', 'bass']) if (lib && lib[k]) addWays(waysFor(k), lib[k]);
}

const chance = (W, a, b) => {
  const i = id(a);
  return (W.pair[i * NP + id(b)] + HEDGE * ((W.step[stepId(a, b)] + 0.02) / (W.steps || 1))) / (W.from[i] + HEDGE);
};

/**
 * How unlikely it is to go from place a to place b, out of everywhere b's note can be
 * played (0 the only way there is, WORST never seen). open: the open strings' pitches.
 */
export function unlikely(W, a, b, open) {
  const key = ((id(a) * NP + id(b)) * 6 + (open.length - 1)) * 128 + b.midi;
  let v = W.known.get(key);
  if (v !== undefined && v.open === open) return v.v;
  let all = 0;
  open.forEach((o, s) => {
    const f = b.midi - o;
    if (f >= 0 && f < FR) all += chance(W, a, { s, f });
  });
  const x = chance(W, a, b);
  v = { open, v: all > 0 && x > 0 ? Math.min(WORST, Math.log(all / x)) : WORST };
  W.known.set(key, v);
  return v.v;
}

/** How unlikely this way of holding a chord is, out of the ways seen for its notes. */
export function oddShape(W, pos) {
  const q = [...pos].sort((a, b) => a.midi - b.midi);
  const s = W.shape.get(q.map((p) => p.midi - q[0].midi).join('.'));
  const n = (s && s.of.get(`${q.map((p) => p.s).join('')}/${q.map((p) => (p.f ? 1 : 0)).join('')}`)) || 0;
  return -Math.log((n + 0.15) / ((s ? s.all : 0) + 1));
}
/** For the measuring scripts and tests: use this table. */
export const waysAre = (kind, W) => (now[kind] = W);

let lib = null;
let asked = 0;
/** Fetches what's been counted from your own songs (again after ten minutes: it grows). Never holds anything up for long. */
export async function loadWays(get) {
  if (asked && Date.now() - asked < 600000) return;
  asked = Date.now();
  const v = await Promise.race([get().catch(() => null), new Promise((r) => setTimeout(() => r(null), 3000))]);
  if (v && v.guitar) useLibrary((lib = v));
}
export const libraryWays = () => lib;
