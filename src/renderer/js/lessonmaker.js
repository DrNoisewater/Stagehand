/**
 * 4.60: lessons that never run out.
 *
 *   freshLesson(skill, instr)    a new drill every time, in a new key, as hard as you can take: pass
 *                                it well and the next one is a step up, struggle and it's a step down
 *   freshDone(lesson, acc)       how it went: { stage, was }
 *   findLicks(tab, skill)        the few bars of a song that use a technique most: [{ from, to, n }]
 *   lickLesson(song, tab, skill, lick)   those bars as a lesson, slowed down, three times over
 *
 * Pure (localStorage only, when there is one). Random numbers can be passed in, so a test gets the same drill.
 */
import { n, ch } from './lessonbook.js';
import { SKILLS } from './technique.js';

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const KEY = 'stagehand.coachDrill';
export const STAGES = 8;

const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
};
/** How hard your fresh drills are for a skill: 1 (gentle) to 8. */
export function stageOf(skill, instr) {
  const v = Number((read()[instr] || {})[skill]);
  return v >= 1 && v <= STAGES ? v : 2;
}
export function freshDone(lesson, acc) {
  const was = lesson.stage || 1;
  const stage = Math.max(1, Math.min(STAGES, acc >= 0.85 ? was + 1 : acc < 0.6 ? was - 1 : was));
  const all = read();
  (all[lesson.for] = all[lesson.for] || {})[lesson.skill] = stage;
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch (_) {}
  return { stage, was };
}

// the minor pentatonic box: [string, frets above the box's first fret]
const BOX = [[0, 0], [0, 3], [1, 0], [1, 2], [2, 0], [2, 2], [3, 0], [3, 2], [4, 0], [4, 3], [5, 0], [5, 3]];

/** Beats for one bar, as [start, length]: busier and more off the beat as the stage goes up. */
const RHYTHM = [
  [[[0, 1], [1, 1], [2, 1], [3, 1]], [[0, 2], [2, 1], [3, 1]]],
  [[[0, 1], [1, 0.5], [1.5, 0.5], [2, 1], [3, 1]], [[0, 0.5], [0.5, 0.5], [1, 1], [2, 0.5], [2.5, 0.5], [3, 1]]],
  [[[0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 0.5], [2.5, 0.5], [3, 1]], [[0, 1], [1, 0.5], [1.5, 1], [2.5, 0.5], [3, 1]]],
  [[[0, 0.5], [0.5, 1], [1.5, 0.5], [2, 0.5], [2.5, 1], [3.5, 0.5]], [[0.5, 0.5], [1, 0.5], [1.5, 0.5], [2.5, 0.5], [3, 0.5], [3.5, 0.5]]],
  [[[0, 0.25], [0.25, 0.25], [0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 0.25], [2.25, 0.25], [2.5, 0.5], [3, 1]], [[0, 0.5], [0.5, 0.25], [0.75, 0.25], [1, 0.5], [1.5, 0.25], [1.75, 0.25], [2, 0.5], [2.5, 0.5], [3, 1]]],
];
const SAYS = {
  timing: 'New rhythm. Same clock.', single: 'New notes. Fresh fingers.', chord: 'New changes. Don’t look down.', bend: 'New bends. Same ears.', vibrato: 'New notes to shake.',
  slide: 'New places to slide to.', legato: 'New runs. Fewer picks.', sustain: 'Long notes. Let them breathe.', tremolo: 'Fast hands. Loose wrist.', mute: 'New riff. Keep it tight.',
};
const CUE = {
  timing: 'Every note right on its beat', single: 'Clean and even, one note at a time', chord: 'Change on the beat, every string ringing', bend: 'Push until your line meets the gold', vibrato: 'One push for every bulge',
  slide: 'Slide on the beat, keep it pressed', legato: 'Pick the first, hammer and pull the rest', sustain: 'Hold every note to the end of its tail', tremolo: 'Small quick strokes for the whole note', mute: 'Side of your hand on the bridge',
};
const TECH = { timing: 'single', single: 'single', chord: 'chord', bend: 'bend', vibrato: 'sustain', slide: 'slide', legato: 'legato', sustain: 'sustain', tremolo: 'single', mute: 'single' };
/** What there are fresh drills for, on each instrument. */
export const canMake = (skill, instr) => !!TECH[skill] && !(instr === 'bass' && ['chord', 'bend', 'tremolo'].includes(skill));

export function freshLesson(skill, instr = 'guitar', { stage = stageOf(skill, instr), rnd = Math.random } = {}) {
  if (!canMake(skill, instr)) skill = 'single';
  const pick = (a) => a[Math.floor(rnd() * a.length) % a.length];
  const F = 3 + Math.floor(rnd() * 6); // the box starts at fret 3 to 8 (G to C)
  const key = (7 + F - 3) % 12;
  const root = (iv) => NAMES[(key + iv) % 12];
  const box = BOX.filter((b) => instr !== 'bass' || b[0] < 4).map(([s, f]) => [s, F + f]);
  const roots = pick([[0, 0, 5, 0], [0, 10, 8, 10], [0, 5, 10, 0], [0, 8, 10, 0]]).map(root);
  const lead = Math.min(RHYTHM.length - 1, Math.floor(stage / 2));
  // a phrase you can remember: bar one, bar one again changed, bar one, an answer
  let at = Math.floor(box.length / 2) - 1;
  const step = () => {
    const jump = rnd() < 0.15 + stage * 0.03 ? 2 : 1;
    let to = at + (rnd() < 0.5 ? -jump : jump);
    if (to < 0) to = 1;
    if (to >= box.length) to = box.length - 2;
    at = to;
    return box[at];
  };
  const bar = (fn) => fn();
  const form = (fn) => {
    const a = bar(fn);
    const b = bar(fn);
    const c = bar(fn);
    return [a, b, a, c].flatMap((x, i) => x.map((e) => ({ ...e, b: e.b + i * 4 })));
  };
  const line = (rhythm, tech = () => ({})) => rhythm.map(([b, len], i) => n(b, ...step(), len, tech(i, len)));
  let part;
  if (skill === 'timing') part = form(() => line(pick(RHYTHM[lead])));
  else if (skill === 'single') part = form(() => line(pick(RHYTHM[Math.min(RHYTHM.length - 1, lead + 1)])));
  else if (skill === 'mute') {
    const low = [0, 3, 5, 7].slice(0, 2 + Math.min(2, lead));
    part = form(() => pick(RHYTHM[Math.max(1, lead)]).map(([b, len], i) => { const open = i && rnd() < 0.3; return n(b, 0, open ? pick(low) : 0, len, open ? { accent: true } : { palmMute: true }); }));
    if (!part.some((e) => e.palmMute)) part[0].palmMute = true;
  } else if (skill === 'chord') {
    const sets = [['G', 'D', 'Em', 'C'], ['C', 'G', 'Am', 'F'], ['A', 'D', 'E', 'A'], ['Am', 'F', 'C', 'G'], ['D', 'A', 'Bm', 'G'], ['Em', 'C', 'G', 'D']];
    const set = pick(stage < 4 ? sets.filter((x) => !x.includes('F') && !x.includes('Bm')) : sets);
    const strum = pick([[[0, 2], [2, 2]], [[0, 1], [1, 1], [2, 1], [3, 1]], [[0, 1], [1, 0.5], [1.5, 0.5], [2, 1], [3, 1]], [[0, 1], [1, 0.5], [1.5, 1], [2.5, 0.5], [3, 1]]].slice(Math.max(0, lead - 1), lead + 1));
    part = set.flatMap((c, i) => strum.map(([b, len]) => ch(i * 4 + b, c, len)));
    const end = ch(16, set[0], 4);
    return wrap(part, end, set.map((c) => c.replace('m', '')));
  } else if (skill === 'bend') {
    // the notes people bend: the box's upper ones, a full step or a half
    const spots = [[3, F + 2], [4, F + 3], [5, F + 3], [2, F + 2]];
    const kinds = [
      (s, f) => [n(0, s, f, 2, { bend: 2 })], (s, f) => [n(0, s, f, 2, { bend: 1 })],
      (s, f) => [n(0, s, f, 2, { curve: [[0.4, 2], [1, 2], [1.5, 0]] })], (s, f) => [n(0, s, f, 2, { curve: [[0, 2], [0.8, 2], [1.4, 0]] })],
      (s, f) => [n(0, s, f, 1, { bend: 2 }), n(1, s, f, 1)], (s, f) => [n(0, s, f, 2, { bend: 3 })], (s, f) => [n(0, s, f, 2, { curve: [[0.4, 1], [0.8, 1], [1.2, 2]] })],
    ].slice(0, 2 + Math.min(5, stage));
    const half = () => pick(kinds)(...pick(spots));
    part = form(() => [...half(), ...(rnd() < 0.4 ? [n(2, ...box[7], 1), n(3, ...box[8], 1)] : half().map((e) => ({ ...e, b: e.b + 2 })))]);
    if (!part.some((e) => e.bend || e.curve)) part[0].bend = 2;
  } else if (skill === 'vibrato') {
    const top = instr === 'bass' ? box.slice(2) : box.slice(6);
    const vib = stage < 3 ? 2 : pick([1, 2, 3]);
    const long = stage < 5 ? [[0, 4]] : [[0, 2], [2, 2]];
    part = form(() => long.map(([b, len]) => n(b, ...pick(top), len, len > 2 ? { shake: 1, vib } : { vibrato: true, vib })));
  } else if (skill === 'sustain') part = form(() => (stage < 4 ? [[0, 2], [2, 2]] : pick([[[0, 3], [3, 1]], [[0, 1], [1, 3]], [[0, 2], [2, 2]]])).map(([b, len]) => n(b, ...step(), len)));
  else if (skill === 'tremolo') part = form(() => (stage < 5 ? [[0, 2], [2, 2]] : [[0, 1], [1, 1], [2, 2]]).map(([b, len]) => n(b, ...step(), len, { tremolo: true })));
  else if (skill === 'slide') {
    part = form(() => [0, 2].flatMap((b) => {
      const [s, f] = pick(box);
      const by = pick(stage < 4 ? [2, 2, -2] : [2, 3, 4, -2, -3]);
      const to = f + by > 0 ? f + by : f + 2;
      return [n(b, s, f, 1, { slideTo: to }), n(b + 1, s, to, 1)];
    }));
  } else {
    // hammer-ons and pull-offs: the two notes of a string, and more of them per pick as it gets harder
    const pairs = [0, 1, 2, 3, 4, 5].filter((s) => instr !== 'bass' || s < 4).map((s) => [s, F, F + BOX[s * 2 + 1][1]]);
    const cell = pick([
      (b, [s, lo, hi]) => [n(b, s, lo, 0.5), n(b + 0.5, s, hi, 0.5, { hammerOn: true })],
      (b, [s, lo, hi]) => [n(b, s, hi, 0.5), n(b + 0.5, s, lo, 0.5, { pullOff: true })],
      (b, [s, lo, hi]) => [n(b, s, lo, 1 / 3), n(b + 1 / 3, s, hi, 1 / 3, { hammerOn: true }), n(b + 2 / 3, s, lo, 1 / 3, { pullOff: true })],
      (b, [s, lo, hi]) => [n(b, s, lo, 0.25), n(b + 0.25, s, hi, 0.25, { hammerOn: true }), n(b + 0.5, s, lo, 0.25, { pullOff: true }), n(b + 0.75, s, hi, 0.25, { hammerOn: true })],
    ].slice(stage > 5 ? 2 : 0, stage < 4 ? 2 : 4));
    part = form(() => [0, 1, 2, 3].flatMap((b) => cell(b, pick(pairs))));
  }
  return wrap(part, n(16, ...box[Math.min(box.length - 1, 5)], 4), roots);

  function wrap(body, end, r) {
    const sk = SKILLS[skill];
    return {
      id: `fresh-${skill}`, fresh: true, stage, skill, goals: skill === 'single' || skill === 'chord' ? ['timing'] : [skill], technique: TECH[skill], for: instr,
      title: `Fresh drill: ${sk.name.toLowerCase()}`, icon: sk.icon, bpm: Math.round((62 + stage * 6 + rnd() * 8) / 2) * 2, roots: r,
      feel: skill === 'mute' ? 'metal' : skill === 'bend' || skill === 'vibrato' || skill === 'sustain' ? 'ballad' : pick(['rock', 'rock', 'funk']),
      says: [SAYS[skill], 'conduct'], cue: CUE[skill], part: body, end,
      how: [['Made just now', 'Nobody has played this one before. Watch it once first if you like.'], ['It follows you', 'Do well and the next one is a little harder. Struggle and it eases off.']],
    };
  }
}

// --------------------------------------------------- out of your own songs --
const USES = {
  bend: (x) => x.bend > 0 || (x.bends || []).some((p) => p.step > 0.25),
  vibrato: (x) => !!x.vibrato,
  slide: (x) => x.slideTo !== undefined || x.slideUnpitchTo !== undefined,
  legato: (x) => !!(x.hammerOn || x.pullOff),
  sustain: (x) => x.sus > 1,
  tremolo: (x) => !!x.tremolo,
  mute: (x) => !!x.palmMute,
};
/** The two to four bars that use a technique most (up to `most` different ones), best first. */
export function findLicks(tab, skill, most = 3) {
  if (!tab || !tab.beats) return [];
  const downs = tab.beats.filter((b) => b.m >= 0).map((b) => b.t);
  const singles = (tab.notes || []).filter((x) => !x.linked).map((x) => ({ t: x.t, use: USES[skill] ? USES[skill](x) : skill !== 'chord' }));
  const chords = (tab.chordEvents || []).map((c) => ({ t: c.t, use: skill === 'chord' || !!(USES[skill] && c.strings.some((x) => USES[skill](x))) }));
  const all = [...singles, ...chords].sort((a, b) => a.t - b.t);
  const out = [];
  for (let i = 0; i + 1 < downs.length; i++) {
    let j = i + 1;
    while (j + 1 < downs.length && downs[j] - downs[i] < 3.6) j++;
    const from = downs[i];
    const to = downs[j];
    if (to - from < 2 || to - from > 14) continue;
    const here = all.filter((x) => x.t >= from - 0.005 && x.t < to - 0.02);
    const use = here.filter((x) => x.use).length;
    if (here.length < 4 || use < 2) continue;
    // many of them, but not a wall of notes; a phrase that starts on its first beat
    const rate = here.length / (to - from);
    const score = Math.min(use, 14) * (0.4 + (0.6 * use) / here.length) * (rate > 9 ? 0.6 : 1) * (here[0].t - from < 0.6 ? 1.15 : 1);
    out.push({ from, to, n: use, score, key: here.map((x) => Math.round((x.t - from) * 8)).join() });
  }
  out.sort((a, b) => b.score - a.score || a.from - b.from);
  const kept = [];
  for (const x of out) {
    if (kept.some((k) => (x.from < k.to && x.to > k.from) || k.key === x.key)) continue; // not the same riff twice
    kept.push(x);
    if (kept.length >= most) break;
  }
  return kept;
}

export function lickLesson(song, tab, skill, lick, label = '') {
  const sk = SKILLS[skill] || SKILLS.single;
  return {
    id: `lick-${song.id}-${tab.id}-${Math.round(lick.from)}`, slice: { tab, from: lick.from, to: lick.to }, skill, goals: skill === 'chord' || skill === 'single' ? ['timing'] : [skill], technique: TECH[skill] || 'single',
    for: tab.type === 'bass' ? 'bass' : 'guitar', title: song.title, song: song.id, part: null, where: label, icon: sk.icon, bpm: Math.round(tab.bpm || song.tempo || 100), roots: null,
    says: [`Straight out of <em>${String(song.title).replace(/[<&]/g, '')}</em>. Slow first.`, 'point'], cue: CUE[skill] || 'A few bars of the song, slowly',
    how: [['The real thing', `${label ? `${label}: ` : ''}the bars that use this the most.`], ['Slow, then up', 'Slow is a little over half speed. Full speed is the song’s own.'], ['Then in the song', 'When it’s yours, play it in the song: the button is there when you finish.']],
  };
}
