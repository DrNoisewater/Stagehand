/**
 * Changing a rig, with no page code so tests can run it. The Tones page (tonespage.js) and The Lab
 * (rigroom.js) both add, swap and take off gear with these, so a piece lands in the same place in both.
 *
 *   addPiece(tone, it, { replace })  put a piece on (or in another's place): { patch, sel, why } or { full }
 *   removePiece(tone, i)             take one off: { gear } (the amp stays)
 *   makeHistory()                    undo and redo, a knob's turn being one step
 *   freshPieces(saved, draft)        which pieces of the draft aren't in the saved tone
 *   changesInWords(was, now)         what's different, in a few words each
 */
import { MAX_ON_BOARD, homeSlot, kindOf, placeBack, placeFor, whyHere } from './rigorder.js';

export const CAB_RE = /^(.*)_(57|Condenser|Ribbon|Tube)_(Cone|Edge|OffAxis)$/;

/** Rocksmith gear order: pedals before the amp, then post pedals, cab, racks. */
const ORDER = { pre: 0, amp: 1, post: 2, cab: 3, rack: 4 };
export function orderedGear(tone) {
  return [...((tone && tone.gear) || [])].sort((a, b) => (ORDER[a.slot] ?? 9) - (ORDER[b.slot] ?? 9) || (a.order || 0) - (b.order || 0));
}

const numbered = (gear) => {
  const out = orderedGear({ gear });
  out.forEach((g, i) => (g.order = i));
  return out;
};
const family = (key) => (CAB_RE.exec(key) || [])[1] || key;

/** A cabinet keeps its mic when you change the speakers. */
function keyFor(it, old) {
  if (it.t !== 'cab') return it.key;
  const m = old && CAB_RE.exec(old.key);
  return (m && (it.keys[`${m[2]}|${m[3]}`] || it.keys[`${m[2]}|Cone`])) || it.defaultKey;
}
function keepMic(old) {
  const o = {};
  for (const [n, v] of Object.entries((old && old.knobs) || {})) if (/^(Mic |Room Mic)/.test(n)) o[n] = v;
  return o;
}

/** Is this gear-wall entry the piece g? (a cabinet is one entry whatever its mic) */
export const samePiece = (it, g) => !!it && !!g && (it.t === 'cab' ? family(g.key) === it.key : g.key === it.key);

/**
 * Puts a gear-wall entry on the board; with replace (an index into orderedGear) it takes that piece's place.
 * The tone isn't changed: patch is what to lay over it.
 */
export function addPiece(tone, it, { replace = null } = {}) {
  const gear = orderedGear(tone).map((g) => ({ ...g }));
  const count = (slot) => gear.filter((g) => g.slot === slot).length;
  const extra = it.t === 'cab' ? { autoCab: false } : it.t === 'amp' ? { capture: null } : {};
  const done = (g, list = gear, why = '') => {
    const out = numbered(list);
    return { patch: { gear: out, ...extra }, sel: out.indexOf(g), why };
  };
  const old = replace === null ? null : gear[replace];
  const boxed = it.t === 'amp' || it.t === 'cab'; // one of each
  if (old && (boxed ? old.slot === it.t : old.slot !== 'amp' && old.slot !== 'cab')) {
    const slot = boxed ? it.t : it.t === 'rack' ? 'rack' : old.slot === 'pre' || old.slot === 'post' ? old.slot : it.slot;
    const g = { slot, key: keyFor(it, old), knobs: it.t === 'cab' ? keepMic(old) : {}, order: old.order };
    if (old.loop) g.loop = old.loop;
    if (old.path) g.path = old.path;
    gear[replace] = g;
    // another kind of pedal goes where that kind belongs, not where the old one stood
    const home = homeSlot(it.key);
    if ((slot === 'pre' || slot === 'post') && kindOf(it.key) !== kindOf(old.key) && (home === slot || count(home) < MAX_ON_BOARD[home])) {
      const to = placeBack({ ...tone, gear }, replace);
      return done(to.gear[to.i], to.gear);
    }
    return done(g);
  }
  if (boxed) {
    const i = gear.findIndex((g) => g.slot === it.t);
    const was = i >= 0 ? gear[i] : null;
    const g = { slot: it.t, key: keyFor(it, was), knobs: it.t === 'cab' && was ? keepMic(was) : {}, order: was ? was.order : it.t === 'amp' ? 50 : 70 };
    if (was) gear[i] = g;
    else gear.push(g);
    return done(g);
  }
  let slot = it.slot;
  if (slot !== 'rack' && count(slot) >= MAX_ON_BOARD[slot]) slot = slot === 'pre' ? 'post' : 'pre';
  if (count(slot) >= MAX_ON_BOARD[slot]) return { full: true };
  // 4.72: it goes where that kind of gear works best among what's there (a wah before the drive, a reverb last)
  const g = { slot, key: it.key, knobs: {}, order: placeFor(gear, it.key, slot) };
  gear.push(g);
  return done(g, gear, (slot === it.slot && whyHere(it.key)) || '');
}

export function removePiece(tone, i) {
  const gear = orderedGear(tone).map((g) => ({ ...g }));
  if (!gear[i] || gear[i].slot === 'amp') return null;
  gear.splice(i, 1);
  return { gear: numbered(gear) };
}

export const fullWords = () => ({ title: 'The board is full there', message: `Up to ${MAX_ON_BOARD.pre} pedals before the amp, ${MAX_ON_BOARD.post} in its loop and ${MAX_ON_BOARD.rack} rack units. Take one off first.`, kind: 'info' });

// -------------------------------------------------------- undo and redo --
/** What a tone sounds like, as one string (its name and key aren't part of it). */
export const soundOf = (t) => JSON.stringify({ gear: t.gear, autoCab: t.autoCab !== false, ir: t.ir || null, capture: t.capture || null, cabId: t.cabId || null });

/** Undo and redo over snapshots. push(before, key): the same key again within a moment is one step. */
export function makeHistory(max = 200) {
  const undo = [];
  const redo = [];
  let last = { key: '', t: 0 };
  const step = (from, to, now) => {
    if (!from.length) return null;
    to.push(now);
    last = { key: '', t: 0 };
    return from.pop();
  };
  return {
    push(before, key = '', now = performance.now()) {
      const merge = key && last.key === key && now - last.t < 900;
      last = { key, t: now };
      if (merge) return;
      undo.push(before);
      if (undo.length > max) undo.shift();
      redo.length = 0;
    },
    undo: (current) => step(undo, redo, current),
    redo: (current) => step(redo, undo, current),
    clear() {
      undo.length = redo.length = 0;
      last = { key: '', t: 0 };
    },
    get canUndo() {
      return undo.length > 0;
    },
    get canRedo() {
      return redo.length > 0;
    },
  };
}

// --------------------------------------------------------- what changed --
const idOf = (g) => (g.slot === 'cab' ? `cab:${family(g.key)}` : g.key);

/** Pairs up the pieces both tones have: { A, B, pairs: [[a, b]], onlyA, onlyB }. */
function match(was, now) {
  const A = orderedGear(was);
  const B = orderedGear(now);
  const left = new Set(A);
  const pairs = [];
  const onlyB = [];
  for (const b of B) {
    const a = A.find((x) => left.has(x) && idOf(x) === idOf(b));
    if (a) (left.delete(a), pairs.push([a, b]));
    else onlyB.push(b);
  }
  return { A, B, pairs, onlyA: A.filter((a) => left.has(a)), onlyB };
}

/** Indexes (into orderedGear(draft)) of the pieces that aren't in the saved tone. */
export function freshPieces(saved, draft) {
  const { B, onlyB } = match(saved, draft);
  return new Set(onlyB.map((g) => B.indexOf(g)));
}

/** The longest run that kept its order; everything outside it was moved. */
function stayed(list) {
  const best = list.map((v) => [v]);
  for (let i = 0; i < list.length; i++)
    for (let j = 0; j < i; j++) if (list[j] < list[i] && best[j].length + 1 > best[i].length) best[i] = [...best[j], list[i]];
  return new Set(best.reduce((a, b) => (b.length > a.length ? b : a), []));
}

const num = (v) => String(Math.round(Number(v) * 10) / 10);
const plainKnobs = (g) => Object.entries(g.knobs || {}).map(([k, v]) => ({ key: k, name: String(k).startsWith(`${g.key}_`) ? String(k).slice(g.key.length + 1) : k, value: Number(v) }));

/**
 * What's different between two versions of a tone: ['+ Fuzz Face', 'Plexi → Twin', 'Gain 40 → 62'].
 * name(key) says what a piece is called; knobs(g) lists its knobs with their values (defaults filled in).
 */
export function changesInWords(was, now, { name = (k) => k, knobs = plainKnobs } = {}) {
  if (!was || !now) return [];
  const { A, B, pairs, onlyA, onlyB } = match(was, now);
  const added = [];
  const swapped = [];
  const gone = new Set(onlyA);
  for (const b of onlyB) {
    const a = [...gone].find((x) => (b.slot === 'amp' || b.slot === 'cab' ? x.slot === b.slot : x.slot !== 'amp' && x.slot !== 'cab' && A.indexOf(x) === B.indexOf(b)));
    if (a) (gone.delete(a), swapped.push(`${name(a.key)} → ${name(b.key)}`));
    else added.push(`+ ${name(b.key)}`);
  }
  const out = [...added, ...swapped, ...[...gone].map((a) => `− ${name(a.key)}`)];
  for (const [a, b] of pairs) if (!!a.bypass !== !!b.bypass) out.push(`${name(b.key)} ${b.bypass ? 'off' : 'on'}`);
  const inOld = [...pairs].sort((x, y) => A.indexOf(x[0]) - A.indexOf(y[0]));
  const kept = stayed(inOld.map(([, b]) => B.indexOf(b)));
  for (const [a, b] of inOld) if (b.slot !== 'cab' && (!kept.has(B.indexOf(b)) || a.slot !== b.slot || (a.loop || '') !== (b.loop || '') || (a.path || '') !== (b.path || ''))) out.push(`Moved ${name(b.key)}`);
  let mic = false;
  for (const [a, b] of pairs) {
    if (b.slot === 'cab' && a.key !== b.key) mic = true;
    const before = new Map(knobs(a).map((k) => [k.name.toLowerCase(), k]));
    for (const k of knobs(b)) {
      const old = before.get(k.name.toLowerCase());
      if (old && Math.abs(old.value - k.value) < 0.001) continue;
      if (b.slot === 'cab') mic = true;
      else out.push(`${b.slot === 'amp' ? '' : `${name(b.key)} `}${k.name} ${old ? `${num(old.value)} → ` : ''}${num(k.value)}`);
    }
  }
  if (mic) out.push('Cab mic');
  if (!swapped.length || !onlyB.some((g) => g.slot === 'cab'))
    if ((was.autoCab !== false) !== (now.autoCab !== false) || (was.ir || null) !== (now.ir || null) || (was.cabId || null) !== (now.cabId || null)) out.push('Cabinet sound');
  if ((was.capture || null) !== (now.capture || null) && !onlyB.some((g) => g.slot === 'amp')) out.push('Real amp');
  return out;
}

export const UNDO_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
export const REDO_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>';
