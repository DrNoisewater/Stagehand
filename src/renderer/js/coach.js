/**
 * 4.37: Coach. Your practice for today, the songs you nearly have and the bits that stop you,
 * songs like the ones you've mastered, styles to try, and a quick way into any section of any song.
 * The thinking is in coach-math.js; this file only draws it.
 *
 *   Today          warm up · fix a spot · fix another · run your closest song · something new
 *   Fix these      the sections costing you the most notes, each one click to loop it slower
 *   Nearly there   each close song with a strip of its sections in your colours (click one)
 *   Play next      songs like your mastered ones ("Because you mastered …"), styles to try
 *   Jump in        find any song, click a section, pick a speed
 */
import { api } from './api.js';
import { state, on } from './store.js';
import { h, icon, esc, modal } from './ui.js';
import * as actions from './actions.js';
import { coverEl } from './shell.js';
import { sectionLabel } from './scorecard.js';
import { buildCoach, arrFor, drillSpeed, normArtist, MASTERED, TECHNIQUE } from './coach-math.js';
import { lessonsFor, LEVELS, PASS, progress as lessonProgress, stars, nextLevel } from './lessons.js';

const root = document.getElementById('page-coach');
const PARTS = [['lead', 'Lead'], ['rhythm', 'Rhythm'], ['bass', 'Bass']];
const C = { data: null, part: null, plan: null, jump: null, jumpText: '', poll: null, asked: false };
try {
  C.part = localStorage.getItem('stagehand.coachPart') || null;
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
  C.plan = buildCoach({ songs, runs: C.data.runs, tags: C.data.tags, sectionLabel, part: C.part, skills: C.data.skills || {}, lessonsDone: lessonProgress() });
  const P = C.plan;
  queueMicrotask(() => hello(P));
  root.replaceChildren(
    h('div.co-wrap', null,
      head(P),
      today(P),
      technique(P),
      P.drills.length ? block('Fix these spots', 'The sections costing you the most notes. Each one loops slower, then 5% faster every pass.', drillList(P.drills)) : null,
      P.close.length ? block('Nearly there', 'Your best so far, the line to master it, and every section in your colours. Click a section to loop it.', closeList(P.close)) : null,
      playNext(P),
      block('Jump in', 'Any song, any section, any speed.', jumpIn()),
    ),
  );
}

/** 4.37: Encore, once a day: the plan, pointing at it. */
function hello(P) {
  const row = root.querySelector('.co-today');
  const first = row && row.querySelector('.co-step');
  if (!first || !P.today.length) return;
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
  const stat = (n, label, cls) => h(`div.co-stat.${cls}`, null, h('b', { text: String(n) }), h('span', { text: label }));
  return h('header.co-head', null,
    h('div.co-stats', null,
      stat(P.mastered, 'mastered', 'good'),
      stat(P.close.length, 'nearly there', 'close'),
      stat(P.drills.length, 'spots to fix', 'weak'),
    ),
    parts,
  );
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

function today(P) {
  const steps = P.today.length ? P.today : P.starter.slice(0, 3).map((p) => ({ kind: 'new', song: p.song, part: P.part, minutes: Math.max(2, Math.round(p.song.length / 60)) }));
  if (!steps.length) return block('Today', '', h('p.co-empty', { text: 'No songs with this part in your library yet.' }));
  const done = doneSet();
  const mins = steps.reduce((a, s) => a + s.minutes, 0);
  const row = h('div.co-today');
  steps.forEach((s, i) => {
    const st = STEP[s.kind];
    const id = s.kind === 'skill' ? `skill:${s.lesson.id}:${s.level}` : `${s.kind}:${s.song.id}:${s.label || ''}`;
    const what =
      s.kind === 'skill' ? (s.technique ? `${TECHNIQUE[s.technique]} at ${pct(s.acc)} in your songs · ${LEVELS[s.level - 1].name}` : `A lesson · ${LEVELS[s.level - 1].name}`)
      : s.kind === 'fix' ? `${s.label} · ${pct(s.acc)} · starts at ${pct(s.speed)}`
      : s.kind === 'run' ? `Best ${pct(s.best)}, ${pct(MASTERED)} masters it`
      : s.kind === 'new' ? (s.like ? `Like ${s.like.title}` : 'A good one to start on')
      : 'One you’ve mastered';
    const title = s.kind === 'skill' ? s.lesson.title : s.song.title;
    const card = h(`button.co-step.${st.cls}${done.has(id) ? '.done' : ''}`, { type: 'button', title: `${st.name}: ${title}` },
      h('span.co-step-n', { html: done.has(id) ? icon('check') : String(i + 1) }),
      s.kind === 'skill' ? lessonArt(s.lesson, 'co-cover') : coverEl(s.song, 128, 'co-cover'),
      h('span.co-step-kind', { html: `${icon(st.icon)}${esc(st.name)}` }),
      h('b.co-step-title', { text: title }),
      h('span.co-step-artist', { text: s.kind === 'skill' ? 'A Stagehand lesson' : s.song.artist }),
      h('span.co-step-what', { text: what }),
      h('span.co-step-min', { html: `${icon('clock')}${s.minutes} min` }),
    );
    card.onclick = () => {
      markDone(id);
      if (s.kind === 'skill') lessonSheet(s.lesson, s.level);
      else if (s.kind === 'fix') actions.practiseSection(s.song.id, s.part, s, s.speed);
      else actions.playAs(s.song.id, 'guitar', s.part);
    };
    row.append(card);
  });
  return block(`Today · about ${mins} minutes`, 'Play them in order. Each card ticks itself off when you start it.', row);
}

// -------------------------------------------------------------- technique --
/** A lesson's picture: its icon on a glowing tile in the lesson's colour. */
const LESSON_HUE = { single: 28, chord: 48, bend: 8, slide: 190, legato: 268, sustain: 140 };
function lessonArt(l, cls) {
  return h(`div.co-lesson-art.${cls}`, { style: { '--hue': String(LESSON_HUE[l.technique] ?? 30) }, html: icon(l.icon || 'guitar') });
}
function pips(l, done) {
  const o = done[l.id] || {};
  return h('div.co-pips', null, ...LEVELS.map((lv) => h('span', { title: `${lv.name}: ${o[lv.n] !== undefined ? pct(o[lv.n]) : 'not yet'}` }, ...[1, 2, 3].map((k) => h(`i${k <= stars(o[lv.n]) ? '.on' : ''}`, { text: '★' })))));
}

/**
 * How each technique is going across your songs (weakest first), and every lesson for your
 * instrument, with its stars per level. The one picked for you glows.
 */
function technique(P) {
  const done = lessonProgress();
  const parts = [];
  if (P.techniques.length) {
    const bars = h('div.co-techs');
    for (const t of P.techniques) {
      const row = h(`button.co-tech.${band(t.acc)}`, { type: 'button', title: t.lesson ? `Open the ${t.lesson.title} lesson` : t.name, disabled: !t.lesson },
        h('span.co-tech-name', { text: t.name }),
        h('span.co-tech-bar', null, h('i', { style: { width: `${Math.round(t.acc * 100)}%` } })),
        h('b', { text: pct(t.acc) }),
        t.lesson ? h('span.co-tech-go', { html: `${icon('play')}Lesson` }) : null);
      if (t.lesson) row.onclick = () => lessonSheet(t.lesson, nextLevel(t.lesson.id, done));
      bars.append(row);
    }
    parts.push(h('h3', { text: 'Your technique, across your songs' }), bars);
  }
  const grid = h('div.co-lessons');
  for (const l of lessonsFor(P.instrument)) {
    const all = (done[l.id] || {})[3] >= PASS;
    const card = h(`button.co-lesson${P.skillLesson && P.skillLesson.id === l.id ? '.pick' : ''}${all ? '.passed' : ''}`, { type: 'button', title: l.title },
      lessonArt(l, 'co-lesson-tile'),
      h('b', { text: l.title }),
      h('span', { text: TECHNIQUE[l.technique] || '' }),
      pips(l, done));
    card.onclick = () => lessonSheet(l, nextLevel(l.id, done));
    grid.append(card);
  }
  parts.push(h('h3', { text: P.instrument === 'bass' ? 'Bass lessons' : 'Guitar lessons' }), grid);
  return block('Technique', 'Short songs made to teach one thing each, at three speeds. Watch how it goes, then play it.', h('div', null, parts));
}

/** A lesson, before you play it: what Encore says, how to do it, the level, Watch it or Play it. */
function lessonSheet(l, level = 1) {
  const done = lessonProgress();
  let lv = level;
  const levels = h('div.co-levels', { role: 'group', 'aria-label': 'Level' });
  const draw = () => {
    levels.innerHTML = '';
    for (const L of LEVELS) {
      const prev = L.n === 1 || ((done[l.id] || {})[L.n - 1] >= PASS);
      const best = (done[l.id] || {})[L.n];
      const b = h('button.co-level', { type: 'button', 'aria-pressed': String(lv === L.n), disabled: !prev, title: prev ? '' : `Pass ${LEVELS[L.n - 2].name} to open it` },
        h('b', { html: prev ? esc(L.name) : `${icon('x')}${esc(L.name)}` }),
        h('span', { text: `${Math.round(l.bpm * L.speed)} bpm` }),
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
  const m = modal({
    title: l.title,
    body: h('div.co-sheet', null,
      h('div.gs-says', null, h('b', { text: 'Encore' }), h('span', { html: l.says[0] })),
      h('ol.co-how', null, ...l.how.map(([b, t]) => h('li', null, h('b', { text: b }), h('span', { text: t })))),
      h('h4', { text: 'Level' }),
      levels,
      h('p.co-sub', { text: 'Pass with 80% to open the next level. 90% is two stars, 97% three.' })),
    footer: [h('span.grow'), watch, play],
  });
  m.el?.classList?.add('co-sheet-modal');
  import('./encore.js').then((enc) => enc.act(l.says[1])).catch(() => {});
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
on('stats', () => state.page === 'coach' && load());
on('library', () => state.page === 'coach' && C.data && render());
