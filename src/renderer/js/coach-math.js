/**
 * 4.37: the Coach's thinking, kept apart from the page so it can be tested in plain Node.
 *
 * Works from your runs (main process coachRuns: best per song and part, slower bests,
 * how each section went lately), your library (parts, notes per second, tempo, tuning,
 * year, sections) and the styles each artist plays (MusicBrainz tags, when known).
 *
 *   buildCoach({ songs, runs, tags, now }) →
 *     { part, level, today: [step], close: [song card], drills: [drill], next: [pick],
 *       because: [{ seed, picks }], styles: { yours: [tag], tryNext: [{ tag, picks }] }, starter }
 */

import { lessonFor, lessonsFor, lessonsForSkill, nextLevel, PASS } from './lessons.js';
import { SKILLS } from './technique.js';

export const MASTERED = 0.9; // the same line Songs uses for "mastered"
export const CLOSE = 0.6;
const DAY = 86400000;
const GUITAR = ['lead', 'rhythm', 'bass'];

export function normArtist(s) {
  return String(s || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** The song's chart for a part ('lead' also takes a combo part); the main one, not a bonus. */
export function arrFor(song, part) {
  const list = (song && song.arrangements) || [];
  const fits = list.filter((a) => a.type === part || (part === 'lead' && a.type === 'combo'));
  return fits.find((a) => a.represent !== false && !a.bonus) || fits[0] || null;
}

/** How busy a part is: notes per second over the song (0 when unknown). */
export function busy(song, part) {
  const a = arrFor(song, part);
  if (!a || !a.notes || !song.length) return 0;
  return a.notes / song.length;
}

/** The section names a run's breakdown uses (Chorus 2, Solo …), as the score card writes them. */
const NAMES = { intro: 'Intro', verse: 'Verse', prechorus: 'Pre-chorus', chorus: 'Chorus', bridge: 'Bridge', solo: 'Solo', outro: 'Outro', riff: 'Riff', hook: 'Hook', breakdown: 'Breakdown', interlude: 'Interlude', transition: 'Transition', tapping: 'Tapping', vamp: 'Vamp', modverse: 'Verse', modchorus: 'Chorus', modbridge: 'Bridge', silence: 'Silence', noguitar: 'No guitar', ambient: 'Ambient', buildup: 'Build-up', postchorus: 'Post-chorus', postbrdg: 'Post-bridge', prebrdg: 'Pre-bridge', head: 'Head', melody: 'Melody', fadein: 'Fade in', fadeout: 'Fade out', variation: 'Variation' };
function baseName(name) {
  const key = String(name || '').toLowerCase().replace(/[^a-z]/g, '').replace(/\d+$/, '');
  return NAMES[key] || (name ? String(name).charAt(0).toUpperCase() + String(name).slice(1) : 'Section');
}

/**
 * Where a section from a run's breakdown is in the song: { start, end } or null.
 * `label` is what the score card wrote ("Chorus 2"); the song's sections carry their
 * chart name and number. `sectionLabel` (the score card's own) is used when given.
 */
export function findSection(song, label, sectionLabel = null) {
  const secs = (song && song.sections) || [];
  const want = String(label || '').trim().toLowerCase();
  const num = (s) => {
    const m = /\s(\d+)\s*$/.exec(String(s.label || ''));
    return m ? Number(m[1]) : 0;
  };
  for (const s of secs) {
    const a = sectionLabel ? sectionLabel({ name: s.name, n: num(s) }) : `${baseName(s.name)}${num(s) ? ` ${num(s)}` : ''}`;
    if (String(a).toLowerCase() === want || String(s.label || '').toLowerCase() === want) return { start: s.start, end: s.end, label: a };
  }
  // the nth section with that name
  const m = /^(.*?)(?:\s+(\d+))?$/.exec(want);
  const same = secs.filter((s) => baseName(s.name).toLowerCase() === m[1]);
  const pick = same[(Number(m[2]) || 1) - 1] || (same.length === 1 ? same[0] : null);
  return pick ? { start: pick.start, end: pick.end, label } : null;
}

/** The speed a drill starts at: slower the more it's being missed (the trainer adds 5% a pass). */
export function drillSpeed(acc) {
  if (acc === null || acc === undefined) return 0.8;
  return acc < 0.5 ? 0.6 : acc < 0.7 ? 0.7 : acc < 0.85 ? 0.8 : 0.9;
}

function tagVec(song, tags) {
  return (tags && tags[normArtist(song.artist)]) || null;
}
function cosine(a, b) {
  if (!a || !b || !a.length || !b.length) return 0;
  const m = new Map(a);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [, w] of a) na += w * w;
  for (const [t, w] of b) {
    nb += w * w;
    if (m.has(t)) dot += m.get(t) * w;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/**
 * How much a song is like another, for you on this part (higher is more alike).
 * `level` is how busy the parts you've mastered are (notes per second), so a pick
 * slightly harder than what you can play scores best, and one far beyond it scores low.
 */
export function likeness(seed, cand, part, tags, level) {
  let s = 0;
  const why = [];
  if (normArtist(seed.artist) && normArtist(seed.artist) === normArtist(cand.artist)) {
    s += 3;
    why.push('same artist');
  }
  const c = cosine(tagVec(seed, tags), tagVec(cand, tags));
  if (c > 0) {
    s += 4 * c;
    if (c > 0.45 && !why.length) why.push('same style');
  }
  // the tuning of the part you play (bass has its own)
  const tun = (x) => (part === 'bass' ? x.bassTuning || x.tuning : x.tuning);
  if (tun(seed) && tun(seed) === tun(cand)) {
    s += 0.8;
    if (!/^E Standard/i.test(tun(cand) || '')) why.push(tun(cand));
  }
  if (seed.tempo > 0 && cand.tempo > 0) s += Math.max(0, 1 - Math.abs(seed.tempo - cand.tempo) / 40);
  if (seed.year && cand.year) {
    const d = Math.abs(seed.year - cand.year);
    s += 0.75 * Math.max(0, 1 - d / 15);
    if (d <= 4 && !why.length) why.push(`${Math.floor(cand.year / 10) * 10}s`);
  }
  s += stretch(cand, part, level);
  return { score: s, why };
}

/** A little harder than what you can play scores best; far beyond it, low. */
function stretch(song, part, level) {
  const b = busy(song, part);
  if (!b || !level) return 0;
  const r = b / level;
  if (r < 0.6) return 0.2;
  if (r <= 1.35) return 1.5;
  if (r <= 1.7) return 0.4;
  return -1.5;
}

function median(xs) {
  const a = xs.filter((x) => x > 0).sort((p, q) => p - q);
  return a.length ? a[Math.floor(a.length / 2)] : 0;
}

export function buildCoach({ songs, runs, tags = {}, now = Date.now(), sectionLabel = null, part: wantPart = null, skills = {}, lessonsDone = {}, heard = {} }) {
  const list = Array.isArray(songs) ? songs : [...(songs || [])];
  const byId = new Map(list.map((s) => [s.id, s]));
  const mine = (runs || []).filter((r) => byId.has(r.songId) && GUITAR.includes(r.part));

  // the part you play most (or the one asked for)
  const counts = {};
  for (const r of mine) counts[r.part] = (counts[r.part] || 0) + r.runs;
  const part = wantPart || Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || 'lead';
  const onPart = mine.filter((r) => r.part === part);
  const runOf = new Map(onPart.map((r) => [r.songId, r]));
  const bestOf = (id) => {
    const r = runOf.get(id);
    return r && r.best !== null ? r.best : null;
  };
  const has = (s) => !!arrFor(s, part);

  const mastered = onPart.filter((r) => r.best !== null && r.best >= MASTERED);
  const level = median(mastered.map((r) => busy(byId.get(r.songId), part))) || median(onPart.filter((r) => (r.best || r.last || 0) >= 0.75).map((r) => busy(byId.get(r.songId), part)));

  // close to mastering: best 60–90% at full speed, or 85%+ at a slower speed
  const close = onPart
    .filter((r) => (r.best !== null && r.best >= CLOSE && r.best < MASTERED) || (r.best === null && (r.bestSlow || 0) >= 0.85))
    .sort((a, b) => (b.best ?? b.bestSlow * 0.9) - (a.best ?? a.bestSlow * 0.9) || b.lastAt - a.lastAt)
    .slice(0, 12)
    .map((r) => {
      const song = byId.get(r.songId);
      const weak = weakSections(song, r, sectionLabel).slice(0, 3);
      return { song, run: r, best: r.best, bestSlow: r.bestSlow, bestSlowSpeed: r.bestSlowSpeed, recent: r.recent, weak, toGo: r.best !== null ? MASTERED - r.best : null };
    });

  // sections to fix: the ones costing you the most notes in songs you nearly have (and mastered
  // songs with a bad patch), biggest win first, one or two per song
  const drills = [];
  for (const r of onPart) {
    if ((r.best ?? r.last ?? 0) < 0.45) continue; // still learning the whole song: play it through first
    const song = byId.get(r.songId);
    const nearly = r.best !== null && r.best >= 0.8 ? 1.5 : 1;
    const fresh = now - r.lastAt < 21 * DAY ? 1.2 : 0.8;
    for (const w of weakSections(song, r, sectionLabel).slice(0, 2)) drills.push({ ...w, song, part, gain: w.missed * nearly * fresh });
  }
  drills.sort((a, b) => b.gain - a.gain);
  const topDrills = [];
  const perSong = new Map();
  for (const d of drills) {
    const n = perSong.get(d.song.id) || 0;
    if (n >= 2) continue;
    perSong.set(d.song.id, n + 1);
    topDrills.push(d);
    if (topDrills.length >= 8) break;
  }

  // songs like the ones you've mastered (or nearly have)
  const seeds = [...mastered.map((r) => ({ r, w: 1 })), ...onPart.filter((r) => r.best !== null && r.best >= 0.75 && r.best < MASTERED).map((r) => ({ r, w: 0.6 }))]
    .sort((a, b) => b.r.lastAt - a.r.lastAt)
    .slice(0, 25);
  const pool = list.filter((s) => has(s) && !(bestOf(s.id) >= MASTERED) && !s.missing);
  const total = new Map();
  const because = [];
  const used = new Set();
  for (const { r, w } of seeds) {
    const seed = byId.get(r.songId);
    const scored = [];
    for (const c of pool) {
      if (c.id === seed.id) continue;
      const k = likeness(seed, c, part, tags, level);
      if (k.score <= 1.5) continue;
      const played = runOf.has(c.id);
      const sc = k.score + (played ? 0 : 0.6);
      scored.push({ song: c, score: sc, why: k.why });
      const t = total.get(c.id) || { song: c, score: 0, seeds: [], why: k.why };
      t.score += sc * w;
      t.seeds.push(seed);
      total.set(c.id, t);
    }
    scored.sort((a, b) => b.score - a.score);
    if (because.length < 4 && w === 1) {
      const picks = scored.filter((p) => !used.has(p.song.id)).slice(0, 5);
      if (picks.length >= 2) {
        picks.forEach((p) => used.add(p.song.id));
        because.push({ seed, picks });
      }
    }
  }
  const next = [...total.values()]
    .map((t) => ({ ...t, score: t.score / Math.sqrt(Math.max(1, seeds.length / 4)) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((t) => ({ song: t.song, why: t.why, like: t.seeds[0] }));

  const styles = styleMap(list, onPart, byId, tags, part, level, runOf);

  // nothing played yet on this part: the easiest songs you have, to get going
  let starter = [];
  if (!onPart.length)
    starter = list
      .filter((s) => has(s) && busy(s, part) > 0)
      .sort((a, b) => busy(a, part) - busy(b, part))
      .slice(0, 10)
      .map((song) => ({ song, why: [] }));

  // 4.37: techniques: how each kind of note goes across your songs, and the lesson for the weakest
  const instr = part === 'bass' ? 'bass' : 'guitar';
  const techs = techniques(skills[part], instr);
  const weak = techs.find((x) => x.acc < 0.85 && x.lesson);
  const unfinished = (l) => !((lessonsDone[l.id] || {})[3] >= PASS);
  // 4.60: or what the Coach's ear hears you struggle with most, when that's worse (technique.js)
  const ear = Object.entries(heard)
    .filter(([k, x]) => SKILLS[k] && x.n >= 5 && x.score < 0.8)
    .sort((a, b) => a[1].score - b[1].score)
    .map(([k, x]) => ({ kind: k, acc: x.score, tip: x.tip, lesson: lessonsForSkill(k, instr).find(unfinished) }))
    .find((x) => x.lesson && (!weak || x.acc < weak.acc));
  const pick = ear || weak;
  const skillLesson = pick ? pick.lesson : lessonsFor(instr).find(unfinished) || null;

  // today's practice: warm up, a technique, fix two spots, run the closest song, try something new
  const today = [];
  const warm = mastered
    .map((r) => byId.get(r.songId))
    .filter((s) => s.length > 0)
    .sort((a, b) => (runOf.get(a.id).lastAt - runOf.get(b.id).lastAt) || a.length - b.length)[0];
  if (warm) today.push({ kind: 'warm', song: warm, part, minutes: Math.max(2, Math.round(warm.length / 60)) });
  if (skillLesson) today.push({ kind: 'skill', song: null, lesson: skillLesson, level: nextLevel(skillLesson.id, lessonsDone), technique: pick ? pick.kind : null, acc: pick ? pick.acc : null, tip: ear ? ear.tip : null, part, minutes: 2 });
  const fixed = new Set();
  for (const d of topDrills) {
    if (today.filter((x) => x.kind === 'fix').length >= 2) break;
    if (fixed.has(d.song.id)) continue;
    fixed.add(d.song.id);
    today.push({ kind: 'fix', ...d, minutes: 3 });
  }
  const run = close.find((c) => c.best !== null) || close[0];
  if (run) today.push({ kind: 'run', song: run.song, part, best: run.best, minutes: Math.max(2, Math.round(run.song.length / 60)) });
  const fresh = next.find((p) => !runOf.has(p.song.id)) || next[0] || starter[0];
  if (fresh) today.push({ kind: 'new', song: fresh.song, part, like: fresh.like || null, minutes: Math.max(2, Math.round(fresh.song.length / 60)) });

  return { part, level, today, close, drills: topDrills, next, because, styles, starter, played: onPart.length, mastered: mastered.length, techniques: techs, skillLesson, instrument: instr };
}

/** The sections of one song costing you notes (from its last 5 runs), worst first, with where they are. */
export function weakSections(song, run, sectionLabel = null) {
  const out = [];
  for (const s of (run && run.sections) || []) {
    if (s.acc === null || s.acc >= 0.9 || (s.notes || 0) < 6 || (s.missed || 0) < 2) continue;
    const at = findSection(song, s.label, sectionLabel);
    if (!at) continue;
    out.push({ label: s.label, acc: s.acc, missed: s.missed, notes: s.notes, start: at.start, end: at.end, speed: drillSpeed(s.acc) });
  }
  return out.sort((a, b) => b.missed - a.missed);
}

/**
 * Your styles (what the artists you play are tagged as, weighted by how much and how well
 * you play them) and styles to try: ones your library has, close to yours (the same artists
 * carry both tags), that you hardly play, each with a few songs to start on.
 */
function styleMap(list, onPart, byId, tags, part, level, runOf) {
  const NOISE = new Set(['seen live', 'american', 'british', 'english', 'usa', 'uk', 'canadian', 'australian', 'swedish', 'german', 'male vocalists', 'female vocalists', 'favorites', 'favourite', '00s', '90s', '80s', '70s', '60s', '2000s', '1990s', '1980s', '1970s']);
  const clean = (v) => (v || []).filter(([t]) => !NOISE.has(t));
  const mine = new Map();
  for (const r of onPart) {
    const v = clean(tagVec(byId.get(r.songId), tags));
    const w = Math.min(10, r.runs) * (0.5 + (r.best ?? r.last ?? 0));
    for (const [t, x] of v) mine.set(t, (mine.get(t) || 0) + w * x);
  }
  const top = Math.max(1, ...mine.values());
  const yours = [...mine.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([tag, w]) => ({ tag, share: w / top }));
  if (!yours.length) return { yours: [], tryNext: [] };
  // styles that sit next to yours: carried by the same artists in your library
  const near = new Map();
  const songsBy = new Map();
  for (const s of list) {
    if (!arrFor(s, part)) continue;
    const v = clean(tagVec(s, tags));
    if (!v.length) continue;
    const mineHere = v.reduce((a, [t, x]) => a + (mine.has(t) ? (mine.get(t) / top) * x : 0), 0);
    for (const [t, x] of v) {
      (songsBy.get(t) || songsBy.set(t, []).get(t)).push(s);
      if ((mine.get(t) || 0) / top < 0.15) near.set(t, (near.get(t) || 0) + mineHere * x);
    }
  }
  const tryNext = [...near.entries()]
    .filter(([t]) => (songsBy.get(t) || []).length >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([tag]) => {
      const picks = (songsBy.get(tag) || [])
        .filter((s) => !(runOf.get(s.id) && runOf.get(s.id).best >= MASTERED))
        .map((s) => ({ song: s, fit: Math.abs(Math.log(((busy(s, part) || level || 1) / (level || busy(s, part) || 1)) * 0.95)) }))
        .sort((a, b) => a.fit - b.fit)
        .slice(0, 4)
        .map((p) => ({ song: p.song, why: [] }));
      return { tag, count: (songsBy.get(tag) || []).length, picks };
    })
    .filter((x) => x.picks.length);
  return { yours, tryNext };
}

/** The score card's kinds of notes, in words. */
export const TECHNIQUE = { single: 'Single notes', chord: 'Chords', bend: 'Bends', slide: 'Slides', legato: 'Hammer-ons & pull-offs', sustain: 'Held notes' };

/**
 * How each technique is going for a part ({ kind: [hit, notes] } over the last 60 days), weakest first,
 * with the lesson that trains it. Kinds with too few notes to tell are left out.
 */
export function techniques(kinds, instr = 'guitar') {
  return Object.entries(kinds || {})
    .filter(([k, v]) => TECHNIQUE[k] && Array.isArray(v) && v[1] >= 20)
    .map(([kind, [hit, notes]]) => ({ kind, name: TECHNIQUE[kind], acc: hit / notes, notes, lesson: lessonFor(kind, instr) }))
    .sort((a, b) => a.acc - b.acc);
}

/**
 * 4.60: one line per skill for the Coach's Skills page: how it goes in your songs (the notes you hit) and how
 * you play it (what the ear heard), in SKILLS order. score is null until there is something to go on.
 */
export function skillBoard(kinds, heard, instr = 'guitar') {
  return Object.keys(SKILLS)
    .filter((k) => !(instr === 'bass' && (k === 'chord' || k === 'tremolo' || k === 'bend')) || (heard[k] && heard[k].n >= 5))
    .map((kind) => {
      const row = (kinds || {})[kind];
      const songs = Array.isArray(row) && row[1] >= 20 ? row[0] / row[1] : null;
      const ear = heard[kind] && heard[kind].n >= 3 ? heard[kind] : null;
      const score = ear && songs !== null ? ear.score * 0.6 + songs * 0.4 : ear ? ear.score : songs;
      return { kind, ...SKILLS[kind], songs, ear, score, tip: ear ? ear.tip : null, trend: ear ? ear.trend : 0, history: ear ? ear.history : [] };
    });
}
