/**
 * 4.72: where every piece of gear belongs, so nobody has to know the "right" way to wire a rig.
 *
 * The usual order, and why: things that listen to your bare guitar come first (a gate, octaves,
 * filters, a compressor), then what makes it dirty, then the amp. Chorus, echoes and reverb go after
 * the amp, in its loop, so they stay clear instead of being distorted along with you. Rack units
 * come last, on the finished sound.
 *
 *   homeSlot(key)          'pre' (before the amp), 'post' (the amp's loop) or 'rack'
 *   placeFor(gear, key, slot)  the order number that puts a new piece in its place among the others
 *   outOfPlace(tone)       the pieces standing somewhere odd (only clear cases, never a matter of taste)
 *   putInOrder(tone)       the same gear, each piece in its place
 *   placeBack(tone, i)     the same gear, with only piece i back in its place: { gear, i }
 *   whyHere(key)           one plain sentence on why it goes there
 *   placeWord(tone, g)     what the piece's own line says: { state: 'right' | 'fine' | 'odd', text }
 * Nothing already on a board is ever moved by itself: only when you press the button.
 */
import { gearInfo } from './gearspec.js';

/** How many fit on each part of the board. */
export const MAX_ON_BOARD = { pre: 6, post: 6, rack: 4 };

const isUtil = (key) => /^Util_/.test(key || '');
/** 'pre', 'post' or 'rack': the end of the rig a piece belongs at. */
export function homeSlot(key) {
  const g = gearInfo(key) || {};
  if (g.t === 'amp' || g.t === 'cab') return g.t;
  if (g.t === 'rack' || /^Rack_/.test(key)) return 'rack';
  if (g.sec === 'echoes' || g.sec === 'rooms') return 'post';
  return /Modulation|Tremolo|Delay|Reverb/.test(g.c || '') ? 'post' : 'pre';
}

// what a piece is, first match wins: [kind, test on its key, test on its category or Lab shelf]
const KINDS = [
  ['gate', /NoiseGate/],
  ['eq', /EQ\d?|_EQ|BassEQ8|AmpEQ|StudioGraphicEQ|WTDI/],
  ['crush', /BitCruncher|LoFiFilter|Glitchcraft|Hermes|Mothball/],
  ['boost', /RangeBooster/],
  ['voice', /Emulator/],
  ['pitch', null, /^Pitch$|^pitch$/],
  ['filter', null, /^Filter$|^voices$/],
  ['comp', null, /^Dynamics$/],
  ['hold', null, /^freezes$/],
  ['synth', null, /^synths$/],
  ['fuzz', /Fuzz|Buzz/],
  ['drive', null, /^Distortion$/],
  ['mod', null, /^Modulation$/],
  ['trem', null, /^Tremolo$|^shape$/],
  ['delay', null, /^Delay$|^echoes$/],
  ['reverb', null, /^Reverb$|^rooms$/],
];
export function kindOf(key) {
  if (!key || isUtil(key)) return '';
  const g = gearInfo(key) || {};
  for (const [kind, byKey, byCat] of KINDS) if ((byKey && byKey.test(key)) || (byCat && (byCat.test(g.sec || '') || byCat.test(g.c || '')))) return kind;
  return '';
}

const ORDER = ['gate', 'voice', 'pitch', 'filter', 'comp', 'hold', 'synth', 'fuzz', 'boost', 'drive', 'crush', 'eq', 'mod', 'trem', 'delay', 'reverb'];
const rank = (key) => ORDER.indexOf(kindOf(key));

const WHY = {
  gate: 'A noise gate goes first: it listens to your bare guitar.',
  voice: 'This one goes near the front: it reshapes your bare guitar.',
  pitch: 'Octaves and pitch go near the front: they follow clean notes best.',
  filter: 'Wahs and filters go in front of the dirt, so it growls along with them.',
  comp: 'A compressor goes before the dirt, so quiet notes push it as hard as loud ones.',
  hold: 'This goes before the dirt: it holds a clean note best.',
  synth: 'This goes before the dirt: it follows clean notes best.',
  fuzz: 'A fuzz goes before the other drives.',
  boost: 'A booster goes right in front of the drives and the amp, to push them.',
  drive: 'A drive goes before the amp, to push it harder.',
  crush: 'This goes last before the amp, after any drive.',
  eq: 'An EQ goes after the drives, to shape what they made.',
  mod: 'Chorus, flanger and phaser go after the amp, so they stay clear.',
  trem: 'This goes after the amp, on the finished sound.',
  delay: 'Echoes go after the amp: distorted echoes turn to mush.',
  reverb: 'Reverb goes last: it’s the room everything else is played in.',
};
export function whyHere(key) {
  if (homeSlot(key) === 'rack') return 'Rack units go at the very end, on the finished sound.';
  const k = kindOf(key);
  if (k === 'trem' && homeSlot(key) === 'pre') return '';
  return WHY[k] || '';
}

/** The order number for a new piece in `slot`: after everything that should come before it. */
export function placeFor(gear, key, slot = homeSlot(key)) {
  const row = gear.filter((g) => g && g.slot === slot).sort((a, b) => (a.order || 0) - (b.order || 0));
  const me = rank(key);
  let at = 0; // how many stand in front of it
  row.forEach((g, i) => (me < 0 || rank(g.key) <= me) && !(isUtil(g.key) && i === row.length - 1) && (at = i + 1));
  const before = row[at - 1], after = row[at];
  if (!before && !after) return 0;
  if (!after) return (before.order || 0) + 1;
  if (!before) return (after.order || 0) - 1;
  return ((before.order || 0) + (after.order || 0)) / 2;
}

// a board with its own wiring (a Loop switcher, a Junction) is someone who knows what they want
const ownWiring = (tone) => (tone.gear || []).some((g) => g && isUtil(g.key));
// wrong enough to say so: dirt after the amp, echoes and reverb in front of it
const wrongEnd = (g) => {
  const k = kindOf(g.key);
  if (/Spring/.test(g.key)) return false; // a spring tank in front of the amp is how surf is made
  return (g.slot === 'post' && ['gate', 'fuzz', 'boost', 'drive', 'pitch', 'comp'].includes(k)) || (g.slot === 'pre' && ['delay', 'reverb'].includes(k));
};
// and in a row: these before those
const BEFORE = [['comp', 'drive'], ['comp', 'fuzz'], ['pitch', 'drive'], ['pitch', 'fuzz'], ['drive', 'eq'], ['fuzz', 'eq'], ['drive', 'delay'], ['drive', 'reverb'], ['mod', 'reverb'], ['delay', 'reverb']];

export function outOfPlace(tone) {
  if (!tone || !tone.gear || ownWiring(tone)) return [];
  const out = new Set();
  const hasAmp = tone.gear.some((g) => g && g.slot === 'amp');
  for (const g of tone.gear) if (g && hasAmp && wrongEnd(g)) out.add(g);
  for (const slot of ['pre', 'post', 'rack']) {
    const row = tone.gear.filter((g) => g && g.slot === slot && !out.has(g)).sort((a, b) => (a.order || 0) - (b.order || 0));
    row.forEach((g, i) => row.slice(i + 1).forEach((later) => BEFORE.some(([a, b]) => kindOf(later.key) === a && kindOf(g.key) === b) && out.add(later)));
  }
  return [...out];
}

/** The tone's gear with every piece in its place: ends first, then the order along each row. */
export function putInOrder(tone) {
  const gear = (tone.gear || []).map((g) => ({ ...g }));
  if (ownWiring(tone)) return gear;
  const SLOTS = { pre: 0, amp: 1, post: 2, cab: 3, rack: 4 };
  const hasAmp = gear.some((g) => g.slot === 'amp');
  for (const g of gear) {
    if (hasAmp && wrongEnd(g)) g.slot = homeSlot(g.key) === 'rack' ? 'rack' : homeSlot(g.key);
    delete g.at;
  }
  return gear
    .map((g, i) => ({ g, i }))
    .sort((a, b) => SLOTS[a.g.slot] - SLOTS[b.g.slot] || (rank(a.g.key) < 0 || rank(b.g.key) < 0 ? 0 : rank(a.g.key) - rank(b.g.key)) || (a.g.order || 0) - (b.g.order || 0) || a.i - b.i)
    .map(({ g }, i) => ((g.order = i), g));
}

/** Only piece i goes back to where it belongs; the rest keeps your order. */
export function placeBack(tone, i) {
  const gear = (tone.gear || []).map((g) => ({ ...g })), g = gear[i];
  if (!g) return { gear, i };
  const rest = gear.filter((x) => x !== g);
  if (rest.some((x) => x.slot === 'amp')) g.slot = homeSlot(g.key);
  g.order = placeFor(rest, g.key, g.slot);
  delete g.at;
  const SLOTS = { pre: 0, amp: 1, post: 2, cab: 3, rack: 4 };
  const out = gear.map((x, n) => ({ x, n })).sort((a, b) => SLOTS[a.x.slot] - SLOTS[b.x.slot] || (a.x.order || 0) - (b.x.order || 0) || a.n - b.n).map(({ x }) => x);
  out.forEach((x, n) => (x.order = n));
  return { gear: out, i: out.indexOf(g) };
}

/** One line on where a piece stands: in its place and why, fine where it is, or odd (your call either way). */
export function placeWord(tone, g) {
  if (!g || isUtil(g.key)) return null;
  if (g.slot === 'amp') return { state: 'right', text: 'The heart of it. What’s on its right pushes it; what’s in its loop stays clear.' };
  if (g.slot === 'cab') return { state: 'right', text: 'The amp’s speakers. The mic in front picks them up.' };
  const why = whyHere(g.key);
  if (outOfPlace(tone).includes(g)) return { state: 'odd', text: why };
  const row = tone.gear.filter((x) => x && x.slot === g.slot && rank(x.key) >= 0).sort((a, b) => (a.order || 0) - (b.order || 0)), at = row.indexOf(g), me = rank(g.key);
  if (g.slot !== homeSlot(g.key) && g.slot !== 'rack') return { state: 'fine', text: 'This one works on either side of the amp: rawer before it, clearer in its loop.' };
  if (me >= 0 && row.some((x, n) => (n < at && rank(x.key) > me) || (n > at && rank(x.key) < me))) return { state: 'fine', text: why ? `Fine here too. ${why}` : 'Fine here.' };
  return { state: 'right', text: why || 'It works well right here.' };
}
