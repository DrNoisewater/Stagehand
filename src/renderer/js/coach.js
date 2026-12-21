/**
 * 4.37: Coach. 4.60: rebuilt around one question: what do I do next?
 * The thinking is in coach-math.js, the ear in technique.js, the lessons in lessons.js, lessonbook.js
 * and lessonmaker.js; this file only draws it.
 *
 *   Today    the next thing, big, with why · today's list · what the Coach heard lately · your week
 *   Path     every lesson in order, unit by unit, with your stars (nothing is locked)
 *   Skills   a dial per skill: how it goes, getting better or not, what to do about it; a lesson,
 *            a fresh drill (made on the spot, as hard as you can take) or a lick from your own songs
 *   Songs    spots to fix, songs you nearly have, what to play next, jump into any section
 */
import { api } from './api.js';
import { state, on } from './store.js';
import { h, icon, esc, modal } from './ui.js';
import * as actions from './actions.js';
import { coverEl } from './shell.js';
import { sectionLabel } from './scorecard.js';
import { buildCoach, arrFor, drillSpeed, normArtist, MASTERED, TECHNIQUE, skillBoard } from './coach-math.js';
import { lessonsFor, lessonsForSkill, lessonChart, skillOf, UNITS, LEVELS, SLICE_SPEED, PASS, progress as lessonProgress, stars, nextLevel } from './lessons.js';
import { freshLesson, stageOf, canMake, findLicks, lickLesson, STAGES } from './lessonmaker.js';
import { SKILLS, recall } from './technique.js';

const root = document.getElementById('page-coach');
const PARTS = [['lead', 'Lead'], ['rhythm', 'Rhythm'], ['bass', 'Bass']];
const TABS = [['today', 'Today', 'target'], ['path', 'Path', 'compass'], ['skills', 'Skills', 'levels'], ['songs', 'Songs', 'music']];
const C = { data: null, part: null, plan: null, jump: null, jumpText: '', poll: null, asked: false, tab: 'today', passed: new Set(), heard: {} };
try {
  C.part = localStorage.getItem('stagehand.coachPart') || null;
  C.tab = localStorage.getItem('stagehand.coachTab') || 'today';
} catch (_) {}

const pct = (x) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`);
/** green when mastered, amber when close, red when it's costing you, grey when not played */
const band = (acc) => (acc === null || acc === undefined ? 'none' : acc >= MASTERED ? 'good' : acc >= 0.7 ? 'close' : 'weak');

async function load() {
  try {
    C.data = await api.coach.data();
  } catch (_) {
    C.data = null;
  }
  // nothing back (an older main process, a hiccup): start from nothing rather than fail
  C.data = { runs: [], tags: {}, skills: {}, pending: 0, ...(C.data && typeof C.data === 'object' ? C.data : {}) };
  if (!Array.isArray(C.data.runs)) C.data.runs = [];
  learnStyles();
  render();
}

/** Ask for the styles of your library's artists (once per visit), the ones you play first. */
function learnStyles() {
  if (C.asked) return;
  C.asked = true;
  const played = new Set((C.data.runs || []).map((r) => state.songs.get(r.songId)).filter(Boolean).map((s) => s.artist));
  const all = [...new Set([...state.songs.values()].map((s) => s.artist).filter(Boolean))];
  const known = C.data.tags || {};
  const want = [...played, ...all.filter((a) => !played.has(a))].filter((a) => !known[normArtist(a)]);
  if (!want.length) return;
  api.coach.learn(want).catch(() => {});
  // the styles come in slowly (one artist a second): look again now and then while you're here
  clearInterval(C.poll);
  C.poll = setInterval(async () => {
    if (state.page !== 'coach') return;
    try {
      const d = await api.coach.data();
      if (!d || !Array.isArray(d.runs)) return;
      const grew = Object.keys(d.tags || {}).length !== Object.keys(C.data.tags || {}).length;
      C.data = d;
      if (grew) render();
      if (!d.pending) clearInterval(C.poll);
    } catch (_) {}
  }, 15000);
}

function render() {
  if (state.page !== 'coach' || !C.data) return;
  const songs = [...state.songs.values()];
  C.heard = recall(C.part === 'bass' ? 'bass' : 'guitar');
  C.plan = buildCoach({ songs, runs: C.data.runs, tags: C.data.tags, sectionLabel, part: C.part, skills: C.data.skills || {}, lessonsDone: lessonProgress(), heard: C.heard });
  if (!C.part && C.plan.instrument === 'bass') {
    // (no part picked yet, and bass is what you play: listen to what it heard on bass)
    C.heard = recall('bass');
    C.plan = buildCoach({ songs, runs: C.data.runs, tags: C.data.tags, sectionLabel, part: 'bass', skills: C.data.skills || {}, lessonsDone: lessonProgress(), heard: C.heard });
  }
  const P = C.plan;
  if (!TABS.some(([id]) => id === C.tab)) C.tab = 'today';
  if (C.tab === 'today') queueMicrotask(() => hello(P));
  const body =
    C.tab === 'path' ? path(P)
    : C.tab === 'skills' ? skillsPage(P)
    : C.tab === 'songs' ? [
      P.drills.length ? block('Fix these spots', 'The sections costing you the most notes. Each one loops slower, then 5% faster every pass.', drillList(P.drills)) : null,
      P.close.length ? block('Nearly there', 'Your best so far, the line to master it, and every section in your colours. Click a section to loop it.', closeList(P.close)) : null,
      playNext(P),
      block('Jump in', 'Any song, any section, any speed.', jumpIn()),
    ]
    : today(P);
  root.replaceChildren(h('div.co-wrap', null, head(P), ...[].concat(body)));
}

/** 4.37: Encore, once a day: the plan, pointing at it. */
function hello(P) {
  const row = root.querySelector('.co-today');
  const first = root.querySelector('.co-hero .co-go');
  if (!first || !row || !P.today.length) return;
  const mins = P.today.reduce((a, s) => a + s.minutes, 0);
  setTimeout(() => state.page === 'coach' && import('./encore.js').then((enc) => enc.coachHello(row, mins, () => first.click())), 700);
}

function head(P) {
  const parts = h('div.co-parts');
  for (const [id, name] of PARTS) {
    const b = h('button.co-chip', { type: 'button', 'aria-pressed': String(P.part === id), text: name });
    b.onclick = () => {
      C.part = id;
      try {
        localStorage.setItem('stagehand.coachPart', id);
      } catch (_) {}
      render();
    };
    parts.append(b);
  }
  const tabs = h('div.co-tabs', { role: 'tablist', 'aria-label': 'Coach' });
  const badge = { songs: P.drills.length || null };
  for (const [id, name, ico] of TABS) {
    const b = h('button.co-tab', { type: 'button', role: 'tab', 'aria-selected': String(C.tab === id), html: `${icon(ico)}<span>${name}</span>` }, badge[id] ? h('em', { title: 'spots to fix', text: String(badge[id]) }) : null);
    b.onclick = () => {
      if (C.tab === id) return;
      C.tab = id;
      try {
        localStorage.setItem('stagehand.coachTab', id);
      } catch (_) {}
      render();
      root.scrollTop = 0;
    };
    tabs.append(b);
  }
  return h('header.co-head', null, tabs, parts);
}

function block(title, sub, body) {
  return h('section.co-block', null, h('h2', { text: title }), sub ? h('p.co-sub', { text: sub }) : null, body);
}

// ------------------------------------------------------------------ today --
const STEP = {
  warm: { icon: 'sparkle', name: 'Warm up', cls: 'good' },
  fix: { icon: 'repeat', name: 'Fix it', cls: 'weak' },
  run: { icon: 'play', name: 'Run it', cls: 'close' },
  new: { icon: 'compass', name: 'Something new', cls: 'new' },
  skill: { icon: 'sparkle', name: 'Technique', cls: 'skill' },
};
const doneKey = () => `stagehand.coachDone.${new Date().toDateString()}`;
function doneSet() {
  try {
    return new Set(JSON.parse(localStorage.getItem(doneKey()) || '[]'));
  } catch (_) {
    return new Set();
  }
}
function markDone(id) {
  const s = doneSet();
  s.add(id);
  try {
    localStorage.setItem(doneKey(), JSON.stringify([...s]));
  } catch (_) {}
}

/** The day's steps, ready to draw: { id, title, artist, what, why, go }. */
function steps(P) {
  const list = P.today.length ? P.today : P.starter.slice(0, 3).map((p) => ({ kind: 'new', song: p.song, part: P.part, minutes: Math.max(2, Math.round(p.song.length / 60)) }));
  return list.map((s) => {
    const id = s.kind === 'skill' ? `skill:${s.lesson.id}:${s.level}` : `${s.kind}:${s.song.id}:${s.label || ''}`;
    const nm = s.technique ? (SKILLS[s.technique] || {}).name || TECHNIQUE[s.technique] : '';
    const what =
      s.kind === 'skill' ? (s.technique ? `${nm} at ${pct(s.acc)} · ${LEVELS[s.level - 1].name}` : `A lesson · ${LEVELS[s.level - 1].name}`)
      : s.kind === 'fix' ? `${s.label} · ${pct(s.acc)} · starts at ${pct(s.speed)}`
      : s.kind === 'run' ? `Best ${pct(s.best)}, ${pct(MASTERED)} masters it`
      : s.kind === 'new' ? (s.like ? `Like ${s.like.title}` : 'A good one to start on')
      : 'One you’ve mastered';
    const why =
      s.kind === 'skill' ? s.tip || (s.technique ? `${nm} cost you the most notes in your songs lately.` : 'The next one on your path.')
      : s.kind === 'fix' ? `${s.missed} missed notes every time you get to ${s.label}. It loops slowly, then 5% faster each pass.`
      : s.kind === 'run' ? (s.best !== null && s.best !== undefined ? `${Math.max(1, Math.round((MASTERED - s.best) * 100))}% away from mastering it.` : 'You have it slowly. Now try it at full speed.')
      : s.kind === 'new' ? (s.like ? `You mastered ${s.like.title}. This one’s close, and a little harder at most.` : 'One of the easiest songs you have.')
      : 'Something you already play well, to loosen up.';
    const go = () => {
      markDone(id);
      if (s.kind === 'skill') lessonSheet(s.lesson, s.level);
      else if (s.kind === 'fix') actions.practiseSection(s.song.id, s.part, s, s.speed);
      else actions.playAs(s.song.id, 'guitar', s.part);
    };
    return { ...s, id, what, why, go, title: s.kind === 'skill' ? s.lesson.title : s.song.title, artist: s.kind === 'skill' ? 'A Stagehand lesson' : s.song.artist };
  });
}

function today(P) {
  const list = steps(P);
  if (!list.length) return block('Today', '', h('p.co-empty', { text: 'No songs with this part in your library yet.' }));
  const done = doneSet();
  const mins = list.reduce((a, s) => a + s.minutes, 0);
  const row = h('div.co-today');
  const open = list.filter((s) => !done.has(s.id));
  const next = open.find((s) => !C.passed.has(s.id)) || open[0] || null;
  list.forEach((s, i) => {
    const st = STEP[s.kind];
    const card = h(`button.co-step.${st.cls}${done.has(s.id) ? '.done' : ''}${next && next.id === s.id ? '.next' : ''}`, { type: 'button', title: `${st.name}: ${s.title}` },
      h('span.co-step-n', { html: done.has(s.id) ? icon('check') : String(i + 1) }),
      s.kind === 'skill' ? lessonArt(s.lesson, 'co-cover') : coverEl(s.song, 128, 'co-cover'),
      h('span.co-step-kind', { html: `${icon(st.icon)}${esc(st.name)}` }),
      h('b.co-step-title', { text: s.title }),
      h('span.co-step-artist', { text: s.artist }),
      h('span.co-step-what', { text: s.what }),
      h('span.co-step-min', { html: `${icon('clock')}${s.minutes} min` }),
    );
    card.onclick = s.go;
    row.append(card);
  });
  return [
    hero(P, list, next, done),
    block(`Today · about ${mins} minutes`, '', row),
    heardLately(P),
  ].filter(Boolean);
}

/** The next thing to do, big, and why; beside it, your week and how far today is. */
function hero(P, list, next, done) {
  const n = list.filter((s) => done.has(s.id)).length;
  const st = next ? STEP[next.kind] : null;
  const side = h('div.co-side', null, dayRing(n, list.length), week());
  if (!next) {
    const skill = weakest(P) || 'single';
    const more = h('button.btn.primary.co-go', { type: 'button', html: `${icon('sparkle')}<span>One more: ${esc(SKILLS[skill].name.toLowerCase())}</span>` });
    more.onclick = () => drill(skill);
    return h('section.co-hero.good', null, h('div.co-hero-art.done', { html: icon('check') }), h('div.co-hero-text', null, h('span.co-kick', { text: 'All done' }), h('h2', { text: 'That’s today.' }), h('p', { text: 'Every step ticked off. Still warm? The Coach makes you a fresh drill.' }), h('div.co-hero-btns', null, more)), side);
  }
  const go = h('button.btn.primary.co-go', { type: 'button', html: `${icon('play')}<span>${next.kind === 'skill' ? 'Open the lesson' : next.kind === 'fix' ? 'Loop it' : 'Play it'}</span>` });
  go.onclick = next.go;
  const other = list.filter((s) => !done.has(s.id)).length > 1 ? h('button.btn.ghost', { type: 'button', text: 'Something else' }) : null;
  if (other)
    other.onclick = () => {
      C.passed.add(next.id);
      if (list.every((s) => done.has(s.id) || C.passed.has(s.id))) C.passed = new Set([next.id]);
      render();
    };
  return h(`section.co-hero.${st.cls}`, null,
    next.kind === 'skill' ? lessonArt(next.lesson, 'co-hero-art') : coverEl(next.song, 256, 'co-hero-art'),
    h('div.co-hero-text', null,
      h('span.co-kick', { html: `${icon(st.icon)}${esc(n ? 'Next' : 'Start here')} · ${esc(st.name)} · ${next.minutes} min` }),
      h('h2', { text: next.title }),
      h('span.co-hero-artist', { text: next.kind === 'fix' ? `${next.label} · ${next.artist}` : next.artist }),
      h('p', { text: next.why }),
      h('div.co-hero-btns', null, go, other)),
    side);
}
function dayRing(n, of) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return h('div.co-dayring', { title: `${n} of ${of} done today`, html: `<svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="${r}" class="bg"/><circle cx="36" cy="36" r="${r}" class="fg" stroke-dasharray="${((n / Math.max(1, of)) * c).toFixed(1)} ${c.toFixed(1)}"/></svg><b>${n}/${of}</b><span>today</span>` });
}
/** The last seven days: a lit lamp for each one you played. */
function week() {
  const days = new Set(C.data.days || []);
  const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (doneSet().size) days.add(key(new Date()));
  const row = h('div.co-week');
  let lit = 0;
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const on = days.has(key(d));
    if (on) lit++;
    row.append(h(`span${on ? '.on' : ''}${i === 0 ? '.now' : ''}`, { title: d.toLocaleDateString(undefined, { weekday: 'long' }) }, h('i'), d.toLocaleDateString(undefined, { weekday: 'narrow' })));
  }
  return h('div.co-weekbox', null, row, h('small', { text: lit ? `${lit} day${lit === 1 ? '' : 's'} this week` : 'Play today to light the first lamp' }));
}

/** What the ear noticed lately: what to work on first, and what's getting better. */
function heardLately(P) {
  const board = skillBoard((C.data.skills || {})[P.part], C.heard, P.instrument).filter((x) => x.ear);
  if (!board.length)
    return block('The Coach is listening', 'Play a song or a lesson with your guitar plugged in. It hears more than right notes:', h('div.co-hears', null, ...['bend', 'vibrato', 'legato', 'mute', 'timing'].map((k) => h('span', { style: { '--hue': String(SKILLS[k].hue) }, html: `${icon(SKILLS[k].icon)}${esc(SKILLS[k].name)}` }))));
  const work = board.filter((x) => x.ear.say !== 'good').sort((a, b) => a.ear.score - b.ear.score).slice(0, 2);
  const up = board.filter((x) => !work.includes(x)).sort((a, b) => b.trend - a.trend || b.ear.score - a.ear.score).slice(0, 3 - work.length);
  return block('What the Coach heard', '', h('div.co-skills', null, ...[...work, ...up].map((x) => skillCard(P, x))));
}
const weakest = (P) => {
  const x = skillBoard((C.data.skills || {})[P.part], C.heard, P.instrument).filter((b) => b.score !== null && canMake(b.kind, P.instrument)).sort((a, b) => a.score - b.score)[0];
  return x ? x.kind : null;
};

// -------------------------------------------------------------- technique --
/** A lesson's picture: its icon on a glowing tile in the lesson's colour. */
const hueOf = (l) => (SKILLS[skillOf(l)] || {}).hue ?? 30;
function lessonArt(l, cls) {
  return h(`div.co-lesson-art.${cls}`, { style: { '--hue': String(hueOf(l)) }, html: icon(l.icon || 'guitar') });
}
function pips(l, done) {
  const o = done[l.id] || {};
  return h('div.co-pips', null, ...LEVELS.map((lv) => h('span', { title: `${lv.name}: ${o[lv.n] !== undefined ? pct(o[lv.n]) : 'not yet'}` }, ...[1, 2, 3].map((k) => h(`i${k <= stars(o[lv.n]) ? '.on' : ''}`, { text: '★' })))));
}

/** The path: a unit at a time, each lesson a stop on the line, with your stars. The next one glows. Nothing is locked. */
function path(P) {
  const done = lessonProgress();
  const all = lessonsFor(P.instrument);
  const passed = (l) => (done[l.id] || {})[3] >= PASS;
  const begun = (l) => (done[l.id] || {})[1] >= PASS;
  const here = all.find((l) => !begun(l)) || all.find((l) => !passed(l)) || null;
  const got = (l) => [1, 2, 3].reduce((a, lv) => a + stars((done[l.id] || {})[lv]), 0);
  const total = all.reduce((a, l) => a + got(l), 0);
  const units = UNITS.filter((u) => u.for === P.instrument).map((u) => {
    const ls = all.filter((l) => l.unit === u.id);
    const n = ls.reduce((a, l) => a + got(l), 0);
    const trail = h('div.co-lessons.co-trail');
    for (const l of ls) {
      const o = done[l.id] || {};
      const lit = [1, 2, 3].filter((lv) => o[lv] >= PASS).length;
      const you = here && here.id === l.id;
      const card = h(`button.co-lesson${P.skillLesson && P.skillLesson.id === l.id && !you ? '.pick' : ''}${lit === 3 ? '.passed' : ''}${you ? '.here' : ''}`, { type: 'button', title: l.title, style: { '--lit': String(lit) } },
        h('span.co-node', null, lessonArt(l, 'co-lesson-tile')),
        h('b', { text: l.title }),
        pips(l, done));
      card.onclick = () => lessonSheet(l, nextLevel(l.id, done));
      trail.append(card);
    }
    return h('section.co-unit', { style: { '--hue': String(u.hue) } },
      h('header', null, h('span.co-unit-ico', { html: icon(u.icon) }), h('div', null, h('h2', { text: u.name }), h('p', { text: u.sub })), h('span.co-unit-stars', { title: 'Stars in this unit', html: `<b>${n}</b> / ${ls.length * 9} ★` }), h('i.co-unit-bar', null, h('i', { style: { width: `${(n / (ls.length * 9)) * 100}%` } }))),
      trail);
  });
  return [h('p.co-sub.co-path-sum', { html: `<b>${total}</b> of ${all.length * 9} stars. Every lesson has three speeds. Start anywhere: nothing is locked.` }), ...units];
}

/** A dial per skill, the ones to work on first. */
function skillsPage(P) {
  const board = skillBoard((C.data.skills || {})[P.part], C.heard, P.instrument).sort((a, b) => (a.score ?? 2) - (b.score ?? 2));
  return block('Your skills', 'How each one goes in your songs, and what the Coach hears you do. Weakest first.', h('div.co-skills', null, ...board.map((x) => skillCard(P, x))));
}

function skillCard(P, x) {
  const r = 34;
  const c = 2 * Math.PI * r * 0.75; // three quarters of a circle, like an amp's dial
  const v = x.score === null ? 0 : Math.max(0.02, Math.min(1, x.score));
  const dial = h(`div.co-dial.${band(x.score)}`, { html: `<svg viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="${r}" class="bg" stroke-dasharray="${c.toFixed(1)} 999"/><circle cx="42" cy="42" r="${r}" class="fg" stroke-dasharray="${(v * c).toFixed(1)} 999"/></svg><span>${icon(x.icon)}</span><b>${x.score === null ? '–' : Math.round(x.score * 100)}</b>` });
  const arrow = x.trend > 0.04 ? h('em.up', { title: 'Getting better', text: '▲' }) : x.trend < -0.04 ? h('em.down', { title: 'Slipping a little', text: '▼' }) : null;
  const line = x.history.length > 2 ? h('div.co-spark', { title: 'Your last goes', html: spark(x.history) }) : null;
  const done = lessonProgress();
  const ls = lessonsForSkill(x.kind, P.instrument);
  const l = ls.find((q) => !((done[q.id] || {})[3] >= PASS)) || ls[0];
  const btns = h('div.co-skill-btns');
  const add = (ico, text, title, fn) => {
    const b = h('button.co-chip', { type: 'button', title, html: `${icon(ico)}${esc(text)}` });
    b.onclick = fn;
    btns.append(b);
  };
  if (l) add('play', 'Lesson', l.title, () => lessonSheet(l, nextLevel(l.id, done)));
  if (canMake(x.kind, P.instrument)) add('sparkle', 'Fresh drill', `A new one every time · step ${stageOf(x.kind, P.instrument)} of ${STAGES}`, () => drill(x.kind));
  if (x.kind !== 'timing' && x.kind !== 'single') add('music', 'From my songs', 'The bars in your own songs that use it most', () => licks(P, x.kind));
  return h(`div.co-skill.${band(x.score)}`, { style: { '--hue': String(x.hue) } },
    dial,
    h('div.co-skill-main', null,
      h('div.co-skill-top', null, h('b', { text: x.name }), arrow, line),
      h('p', { text: x.tip || (x.songs !== null ? `You hit ${pct(x.songs)} of these in your songs.` : 'Not heard yet. Try the lesson.') }),
      btns));
}
function spark(xs) {
  const a = xs.slice(-14);
  return `<svg viewBox="0 0 70 20" preserveAspectRatio="none" aria-hidden="true"><polyline points="${a.map((v, i) => `${((i / (a.length - 1)) * 68 + 1).toFixed(1)},${(18.5 - v * 17).toFixed(1)}`).join(' ')}"/></svg>`;
}

/** A drill made on the spot. */
function drill(skill) {
  lessonSheet(freshLesson(skill, C.plan.instrument), 1);
}

/** The bars in your own songs that use a skill most: the ones you play first, then the rest of your library. */
function licks(P, skill) {
  const sk = SKILLS[skill];
  const list = h('div.co-licks');
  const note = h('p.co-sub', { html: `${icon('search')} Looking through your songs…` });
  let shut = false;
  const m = modal({ title: `${sk.name} from your songs`, body: h('div.co-sheet', null, note, list), onClose: () => { shut = true; } });
  const mine = (C.data.runs || []).filter((r) => r.part === P.part).sort((a, b) => b.lastAt - a.lastAt).map((r) => state.songs.get(r.songId));
  const rest = [...state.songs.values()].filter((s) => !mine.includes(s)).sort(() => Math.random() - 0.5);
  const queue = [...new Set([...mine, ...rest])].filter((s) => s && !s.missing && arrFor(s, P.part)).slice(0, 40);
  (async () => {
    let found = 0;
    for (const song of queue) {
      if (shut || found >= 8) break;
      const arr = arrFor(song, P.part);
      const tab = await api.tab.load(song.id, arr.id).catch(() => null);
      const [lick] = tab ? findLicks(tab, skill, 1) : [];
      if (!lick || lick.n < 3 || shut) continue;
      found++;
      const sec = (tab.sections || []).filter((s) => s.start <= lick.from + 0.5).pop();
      const label = sec ? sectionLabel(sec) : '';
      const b = h('button.co-drill', { type: 'button', title: `${song.title}: ${label}` }, coverEl(song, 96, 'co-cover-s'),
        h('span.co-drill-text', null, h('b', { text: song.title }), h('span', { text: `${label ? `${label} · ` : ''}${song.artist}` })),
        h('span.co-speed', { html: `${icon(sk.icon)}${lick.n}` }), h('span.co-speed', { text: `${Math.round(lick.to - lick.from)} s` }));
      b.onclick = () => {
        m.close();
        lessonSheet({ ...lickLesson(song, tab, skill, lick, label), part: P.part }, 1);
      };
      list.append(b);
    }
    if (!shut) note.textContent = found ? 'A few bars each, slowed down and looped. Pick one.' : `None of the songs I looked at use ${sk.name.toLowerCase()} enough. Try a fresh drill instead.`;
  })();
}

// what each string looks like on the highway (low E on top, as there)
const STRING = ['#ff4b55', '#ffcf3a', '#3da5ff', '#ff9a3c', '#45d07c', '#b67dff'];
/** The first bars of a lesson, drawn: see what it is before you press anything. */
function partPicture(l) {
  const tab = lessonChart(l, 1, l.for);
  const first = tab.sections[1] || { start: 0, end: tab.length };
  const from = first.start - 0.1;
  const to = Math.min(first.end, first.start + (60 / tab.bpm) * 8) + 0.05;
  const W = 520;
  const gap = tab.strings > 4 ? 15 : 20;
  const H = gap * (tab.strings - 1) + 28;
  const X = (t) => 10 + ((t - from) / (to - from)) * (W - 20);
  const Y = (s) => 14 + s * gap;
  let g = '';
  for (let s = 0; s < tab.strings; s++) g += `<line x1="0" x2="${W}" y1="${Y(s)}" y2="${Y(s)}" stroke="${STRING[s]}" opacity=".35"/>`;
  for (const b of tab.beats) if (b.m >= 0 && b.t > from && b.t < to) g += `<line x1="${X(b.t)}" x2="${X(b.t)}" y1="6" y2="${H - 6}" stroke="#fff" opacity=".16"/>`;
  const all = [...tab.notes, ...tab.chordEvents.flatMap((c) => c.strings.map((x) => ({ ...x, t: c.t, sus: c.sus })))].filter((x) => x.t >= from && x.t < to);
  for (const x of all) {
    const a = X(x.t);
    const b = Math.min(W, X(x.t + (x.sus || 0)));
    const y = Y(x.s);
    if (b - a > 12) {
      const steps = Math.round((b - a) / 4);
      let d = `M${a} ${y}`;
      for (let i = 1; i <= steps; i++) {
        const u = i / steps;
        const t = x.t + x.sus * u;
        let k = 0;
        for (const p of x.bends || []) if (p.t <= t) k = p.step;
        const nx = (x.bends || []).find((p) => p.t > t);
        if (nx) { const pv = [...(x.bends || [])].reverse().find((p) => p.t <= t) || { t: x.t, step: 0 }; k = pv.step + ((nx.step - pv.step) * (t - pv.t)) / Math.max(0.01, nx.t - pv.t); }
        const wob = x.vibrato ? Math.sin(i * 1.7) * 2.6 : x.tremolo ? (i % 2 ? 2.6 : -2.6) : 0;
        d += ` L${(a + (b - a) * u).toFixed(1)} ${(y - k * 4.5 + wob).toFixed(1)}`;
      }
      g += `<path d="${d}" fill="none" stroke="${STRING[x.s]}" stroke-width="3.5" stroke-linejoin="round" opacity=".8"/>`;
    }
    if (x.linked) continue;
    g += `<rect x="${a - 8}" y="${y - 7}" width="16" height="14" rx="4" fill="${x.mute ? '#555b6b' : STRING[x.s]}"/><text x="${a}" y="${y + 4}" text-anchor="middle">${x.mute ? '×' : x.f}</text>`;
  }
  return h('div.co-part', { 'aria-hidden': 'true', html: `<svg viewBox="0 0 ${W} ${H}">${g}</svg>` });
}

/** A lesson, before you play it: what Encore says, how to do it, the level, Watch it or Play it. */
function lessonSheet(l, level = 1) {
  const done = lessonProgress();
  let lv = level;
  const levels = h('div.co-levels', { role: 'group', 'aria-label': 'Level' });
  const draw = () => {
    levels.innerHTML = '';
    for (const L of LEVELS) {
      const prev = L.n === 1 || !!l.slice || ((done[l.id] || {})[L.n - 1] >= PASS);
      const best = (done[l.id] || {})[L.n];
      const b = h('button.co-level', { type: 'button', 'aria-pressed': String(lv === L.n), disabled: !prev, title: prev ? '' : `Pass ${LEVELS[L.n - 2].name} to open it` },
        h('b', { html: prev ? esc(L.name) : `${icon('x')}${esc(L.name)}` }),
        h('span', { text: l.slice ? `${Math.round(SLICE_SPEED[L.n] * 100)}% speed` : `${Math.round(l.bpm * L.speed)} bpm` }),
        h('span.co-level-stars', null, ...[1, 2, 3].map((k) => h(`i${k <= stars(best) ? '.on' : ''}`, { text: '★' })), best !== undefined ? h('em', { text: ` ${pct(best)}` }) : null));
      b.onclick = () => {
        lv = L.n;
        draw();
      };
      levels.append(b);
    }
  };
  draw();
  const start = (demo) => {
    m.close();
    import('./stage.js').then((st) => st.openLesson({ lesson: l, level: lv, demo }));
  };
  const watch = h('button.btn.ghost', { type: 'button', html: `${icon('play')}<span>Watch it</span>` });
  watch.onclick = () => start(true);
  const play = h('button.btn.primary', { type: 'button', html: `${icon('guitar')}<span>Play it</span>` });
  play.onclick = () => start(false);
  const another = l.fresh ? h('button.btn.ghost', { type: 'button', html: `${icon('refresh')}<span>Another one</span>` }) : '';
  if (l.fresh) another.onclick = () => { m.close(); lessonSheet(freshLesson(l.skill, l.for), 1); };
  const m = modal({
    title: l.title,
    body: h('div.co-sheet', null,
      h('div.gs-says', null, h('b', { text: 'Encore' }), h('span', { html: l.says[0] })),
      partPicture(l),
      h('ol.co-how', null, ...l.how.map(([b, t]) => h('li', null, h('b', { text: b }), h('span', { text: t })))),
      ...(l.fresh
        ? [h('div.co-stage', { title: `Step ${l.stage} of ${STAGES}` }, ...Array.from({ length: STAGES }, (_, i) => h(`i${i < l.stage ? '.on' : ''}`)), h('span', { text: `Step ${l.stage} of ${STAGES} · ${l.bpm} bpm` }))]
        : [h('h4', { text: 'Level' }), levels]),
      goalsLine(l),
      l.fresh ? null : h('p.co-sub', { text: l.slice ? '80% passes. Then play it in the song.' : 'Pass with 80% to open the next level. 90% is two stars, 97% three.' })),
    footer: [another, h('span.grow'), watch, play],
  });
  m.el?.classList?.add('co-sheet-modal');
  import('./encore.js').then((enc) => enc.act(l.says[1])).catch(() => {});
}

/** What the Coach listens for in this lesson: the notes, and how they're played. */
function goalsLine(l) {
  const goals = ['single', ...(l.goals || [])].filter((g, i, a) => SKILLS[g] && a.indexOf(g) === i);
  return h('div.co-hears', { title: 'What counts towards your stars' }, h('small', { text: 'The Coach listens for' }), ...goals.map((g) => h('span', { style: { '--hue': String(SKILLS[g].hue) }, html: `${icon(g === 'single' ? 'target' : SKILLS[g].icon)}${esc(g === 'single' ? 'Right notes' : SKILLS[g].name)}` })));
}

// ----------------------------------------------------------------- drills --
function ring(acc) {
  const r = 15;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, acc || 0));
  return h(`span.co-ring.${band(acc)}`, {
    html: `<svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="${r}" class="bg"/><circle cx="18" cy="18" r="${r}" class="fg" stroke-dasharray="${(v * c).toFixed(1)} ${c.toFixed(1)}"/></svg><b>${Math.round(v * 100)}</b>`,
  });
}

function drillList(drills) {
  const list = h('div.co-drills');
  for (const d of drills) {
    const b = h('button.co-drill', { type: 'button', title: `Loop ${d.label} of ${d.song.title}` },
      ring(d.acc),
      coverEl(d.song, 96, 'co-cover-s'),
      h('span.co-drill-text', null, h('b', { text: d.label }), h('span', { text: `${d.song.title} · ${d.song.artist}` })),
      h('span.co-miss', { title: 'Notes missed each time, lately', html: `${icon('x')}${d.missed}` }),
      h('span.co-speed', { html: `${icon('repeat')}${pct(d.speed)} → 100%` }),
    );
    b.onclick = () => actions.practiseSection(d.song.id, d.part, d, d.speed);
    list.append(b);
  }
  return list;
}

// ---------------------------------------------------- nearly there / strips --
/** A song's sections as a strip, widths by length, coloured by how each went lately. */
function strip(song, part, run) {
  const secs = (song.sections || []).filter((s) => s.end > s.start);
  const total = secs.reduce((a, s) => a + (s.end - s.start), 0) || 1;
  const accOf = new Map(((run && run.sections) || []).map((s) => [String(s.label).toLowerCase(), s.acc]));
  const el = h('div.co-strip');
  for (const s of secs) {
    const n = /\s(\d+)\s*$/.exec(s.label || '');
    const label = sectionLabel({ name: s.name, n: n ? Number(n[1]) : 0 });
    const acc = accOf.has(label.toLowerCase()) ? accOf.get(label.toLowerCase()) : null;
    const seg = h(`button.co-seg.${band(acc)}`, { type: 'button', style: { flexGrow: String((s.end - s.start) / total) }, title: `${label}${acc !== null ? ` · ${pct(acc)}` : ''}` }, h('span', { text: label }));
    seg.onclick = () => actions.practiseSection(song.id, part, { start: s.start, end: s.end, label }, drillSpeed(acc));
    el.append(seg);
  }
  return el;
}

function closeList(close) {
  const list = h('div.co-close');
  for (const c of close) {
    const best = c.best !== null ? c.best : c.bestSlow * (c.bestSlowSpeed || 1);
    const meter = h('div.co-meter', { title: `Best ${pct(c.best)}${c.best === null ? ` (${pct(c.bestSlow)} at ${pct(c.bestSlowSpeed)} speed)` : ''}` },
      h('i', { style: { width: `${Math.round(Math.max(0, Math.min(1, best)) * 100)}%` } }),
      h('em', { style: { left: `${MASTERED * 100}%` } }),
    );
    const play = h('button.co-play', { type: 'button', title: 'Play it through', html: icon('play') });
    play.onclick = () => actions.playAs(c.song.id, 'guitar', C.plan.part);
    list.append(
      h('div.co-closecard', null,
        coverEl(c.song, 96, 'co-cover-s'),
        h('div.co-close-main', null,
          h('div.co-close-top', null, h('b', { text: c.song.title }), h('span', { text: c.song.artist }), h('span.co-best', { text: c.best !== null ? pct(c.best) : `${pct(c.bestSlow)} slow` })),
          meter,
          strip(c.song, C.plan.part, c.run),
        ),
        play,
      ),
    );
  }
  return list;
}

// -------------------------------------------------------------- play next --
function shelf(picks, { reason = true } = {}) {
  const row = h('div.co-shelf');
  for (const p of picks) {
    const b = h('button.co-pick', { type: 'button', title: `${p.song.title} · ${p.song.artist}` },
      coverEl(p.song, 128, 'co-cover'),
      h('b', { text: p.song.title }),
      h('span', { text: p.song.artist }),
      reason && p.why && p.why.length ? h('small', { text: p.why.join(' · ') }) : null,
    );
    b.onclick = () => actions.playAs(p.song.id, 'guitar', C.plan.part);
    row.append(b);
  }
  return row;
}

function playNext(P) {
  const parts = [];
  if (!P.played && P.starter.length) parts.push(h('h3', { text: 'Easy ones to start on' }), shelf(P.starter));
  for (const g of P.because) parts.push(h('h3', { html: `Because you mastered <b>${esc(g.seed.title)}</b>` }), shelf(g.picks));
  if (!P.because.length && P.next.length) parts.push(h('h3', { text: 'Picked for you' }), shelf(P.next.slice(0, 8)));
  const st = P.styles;
  if (st.yours.length) {
    parts.push(h('h3', { text: 'Your styles' }), h('div.co-tags', null, st.yours.map((t) => h('span.co-tag', { style: { '--w': String(0.35 + 0.65 * t.share) }, text: t.tag }))));
    for (const t of st.tryNext) parts.push(h('h3', { html: `Try some <b>${esc(t.tag)}</b> <small>${t.count} in your library</small>` }), shelf(t.picks, { reason: false }));
  } else if (C.data.pending) parts.push(h('p.co-sub', { html: `${icon('compass')} Learning what styles your artists play (${C.data.pending} to go). Suggestions by style show up here as they come in.` }));
  if (!parts.length) return null;
  return block('Play next', 'Songs like the ones you’ve mastered, a little harder at most.', h('div', null, parts));
}

// ---------------------------------------------------------------- jump in --
function jumpIn() {
  const box = h('div.co-jump');
  const input = h('input.co-search', { type: 'search', placeholder: 'Find a song or artist…', value: C.jumpText, spellcheck: 'false' });
  const results = h('div.co-results');
  const detail = h('div.co-jump-detail');
  const part = () => (C.plan && C.plan.part) || 'lead';
  const showSong = (song) => {
    C.jump = song.id;
    const run = (C.data.runs || []).find((r) => r.songId === song.id && r.part === part());
    const whole = h('button.co-chip', { type: 'button', html: `${icon('play')}Whole song` });
    whole.onclick = () => actions.playAs(song.id, 'guitar', part());
    detail.replaceChildren(
      h('div.co-jump-head', null, coverEl(song, 96, 'co-cover-s'), h('div', null, h('b', { text: song.title }), h('span', { text: song.artist })), whole),
      song.sections && song.sections.length ? strip(song, part(), run) : h('p.co-sub', { text: 'This song has no sections marked.' }),
    );
  };
  const find = () => {
    C.jumpText = input.value;
    const q = input.value.trim().toLowerCase();
    results.replaceChildren();
    if (q.length < 2) return;
    const hits = [...state.songs.values()].filter((s) => arrFor(s, part()) && `${s.title} ${s.artist}`.toLowerCase().includes(q)).slice(0, 8);
    if (!hits.length) results.append(h('p.co-sub', { text: 'No song with this part matches.' }));
    for (const s of hits) {
      const b = h('button.co-result', { type: 'button' }, coverEl(s, 64, 'co-cover-xs'), h('b', { text: s.title }), h('span', { text: s.artist }));
      b.onclick = () => showSong(s);
      results.append(b);
    }
  };
  input.addEventListener('input', find);
  box.append(input, results, detail);
  if (C.jumpText) find();
  const cur = C.jump && state.songs.get(C.jump);
  if (cur) showSong(cur);
  return box;
}

on('page', () => {
  if (state.page !== 'coach') return;
  C.asked = false; // each visit asks again for any artist styles still missing
  load();
});
window.addEventListener('stagehand-lesson', () => state.page === 'coach' && C.data && render()); // a lesson just ended: new stars
on('stats', () => state.page === 'coach' && load());
on('library', () => state.page === 'coach' && C.data && render());
