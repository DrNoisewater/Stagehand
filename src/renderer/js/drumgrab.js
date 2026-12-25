/**
 * Get drum charts ahead of time: the button on the Drums page and its box. You pick everything, some bands, a batch or
 * your lists; the PC looks them up in the background (closing the box never stops it) and keeps what it finds.
 */
import { api } from './api.js';
import { state, rsListIds, rsListLabel, rsListKeys, songsByKey } from './store.js';
import { h, icon, modal, fmtBytes } from './ui.js';

const can = () => !!(api && api.drumcharts);
const num = (n) => Number(n || 0).toLocaleString();
const songsWord = (n) => `${num(n)} ${n === 1 ? 'song' : 'songs'}`;
const busy = (job) => !!job && (job.state === 'running' || job.state === 'waiting');
const share = (job) => (job && job.total ? Math.min(100, (job.done / job.total) * 100) : 0);
function about(sec) {
  if (sec < 60) return 'under a minute';
  const m = Math.round(sec / 60);
  if (m < 60) return `about ${m} min`;
  return `about ${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`;
}

// ------------------------------------------------------------ the button --
let button = null;
let heard = false; // an update has come, so an older answer is left alone
function paint(job) {
  if (!button || !job) return;
  const on = busy(job);
  const say = on ? `${num(job.done)} of ${num(job.total)}` : 'Get drum charts';
  button.classList.toggle('dg-busy', on);
  button.style.setProperty('--dg-p', `${on ? share(job) : 0}%`);
  button.querySelector('.dg-say').textContent = say;
  if (on) button.setAttribute('aria-label', `Getting drum charts, ${say}`);
  else button.removeAttribute('aria-label');
}

export function grabButton() {
  if (!can()) return null;
  if (button) return button;
  button = h('button.btn.soft.dg-open', { type: 'button', html: `${icon('download')}<span class="dg-say">Get drum charts</span>`, onclick: openDrumGrab });
  api.on('drumcharts:update', (job) => ((heard = true), paint(job)));
  api.drumcharts
    .overview()
    .then((o) => heard || paint(o.job))
    .catch((err) => console.warn(err));
  return button;
}

// --------------------------------------------------------------- the box --
let box = null;
let lastIds = []; // what was asked for last, for "Carry on"
let seen = true; // has the last run's ending been looked at?
let mode = 'all';
let batch = 100;

/** The songs that can be looked up, with what's known about each. */
function lookable(songs) {
  return [...state.songs.values()].filter((s) => songs[s.id]);
}

/** One row of a pick list: a name, its songs, and how many have a chart. */
function group(name, list, songs) {
  return {
    name,
    total: list.length,
    have: list.filter((s) => songs[s.id] === 'have').length,
    fresh: list.filter((s) => songs[s.id] === 'new').map((s) => s.id),
  };
}

function bandsOf(all, songs) {
  const by = new Map();
  for (const s of all) {
    const name = String(s.artist || '').trim();
    const key = name.toLowerCase().replace(/\s+/g, ' ').replace(/^the /, '');
    if (!by.has(key)) by.set(key, { key, name, list: [] });
    by.get(key).list.push(s);
  }
  const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return [...by.values()].sort((a, b) => b.list.length - a.list.length || names.compare(a.key, b.key)).map((x) => group(x.name, x.list, songs));
}

function listsOf(all, songs) {
  const can = (list) => list.filter((s) => s && songs[s.id]);
  const out = [group('Favorites', all.filter((s) => s.user && s.user.fav), songs)];
  for (const sl of state.setlists) out.push(group(sl.name, can(sl.songIds.map((id) => state.songs.get(id))), songs));
  const keys = songsByKey();
  for (const id of rsListIds()) {
    const name = id === 'favorites' ? 'Rocksmith favorites' : rsListLabel(id);
    out.push(group(name, can(rsListKeys(id).map((k) => keys.get(String(k).toLowerCase()))), songs));
  }
  return out.filter((g) => g.total);
}

/** The ones you play come first, then the newest. */
function playedFirst(all, songs) {
  const u = (s) => s.user || {};
  return all
    .filter((s) => songs[s.id] === 'new')
    .sort(
      (a, b) =>
        (u(b).plays || 0) - (u(a).plays || 0) ||
        (u(b).lastPlayed || 0) - (u(a).lastPlayed || 0) ||
        (b.addedAt || 0) - (a.addedAt || 0) ||
        String(a.artist || '').localeCompare(String(b.artist || ''))
    )
    .map((s) => s.id);
}

export function openDrumGrab() {
  if (!can() || box) return;
  let job = null;
  let data = null; // the overview
  let view = '';
  let parts = {}; // the running view's moving parts
  let closed = false;
  const inner = h('div.dg', null, h('p.dg-small', { text: 'Looking through your songs…' }));
  const m = modal({
    title: 'Get drum charts',
    body: inner,
    footer: h('span'),
    wide: true,
    onClose: () => {
      closed = true;
      box = null;
      if (view === 'end') seen = true;
      if (typeof off === 'function') off();
    },
  });
  box = m;
  const off = api.on('drumcharts:update', (j) => {
    const was = busy(job);
    job = j;
    if (busy(j)) {
      seen = false;
      if (view !== 'run') showRun();
      else moveRun();
    } else if (was) showEnd();
  });

  const foot = (...buttons) => m.footer.replaceChildren(...buttons);
  const btn = (kind, text, onclick) => h(`button.btn.${kind}`, { type: 'button', text, onclick });

  async function refresh() {
    data = await api.drumcharts.overview();
    return data;
  }

  async function start(ids) {
    lastIds = ids;
    seen = false;
    try {
      const j = await api.drumcharts.grab(ids);
      paint(j);
      if (closed) return;
      job = j;
      if (busy(j)) showRun();
      else showEnd();
    } catch (err) {
      console.warn(err);
      if (closed) return;
      job = { state: 'error', message: 'That didn’t start. Try again.' };
      showEnd();
    }
  }

  // ---- picking
  async function showPick() {
    seen = true;
    view = 'loading';
    foot();
    try {
      await refresh();
    } catch (err) {
      console.warn(err);
      if (!closed) inner.replaceChildren(h('p', { text: 'Your songs couldn’t be checked just now. Try again in a moment.' }));
      return;
    }
    if (closed || view !== 'loading') return;
    view = 'pick';
    drawPick();
  }

  function drawPick() {
    const songs = data.songs || {};
    const per = data.per || { seconds: 0, bytes: 0 };
    const all = lookable(songs);
    const fresh = playedFirst(all, songs);
    const bands = bandsOf(all, songs);
    const lists = listsOf(all, songs);
    if (mode === 'lists' && !lists.length) mode = 'all';
    const freshIn = (rows) => new Set(rows.flatMap((g) => g.fresh)).size;

    const estimate = h('p.dg-estimate', { role: 'status' });
    const go = btn('primary', 'Get them', () => start(picked()));
    const under = h('div.dg-under');
    const checked = new Set(); // rows ticked, bands or lists
    const picked = () => {
      if (mode === 'all') return fresh;
      if (mode === 'batch') return fresh.slice(0, batch);
      return [...new Set([...checked].flatMap((g) => g.fresh))];
    };
    const sum = () => {
      const n = picked().length;
      const nothing = (mode === 'band' || mode === 'lists') && !checked.size;
      let say = `${songsWord(n)} · ${about(n * per.seconds)} · about ${fmtBytes(n * per.bytes)}`;
      if (!all.length) say = 'There are no songs to look up yet.';
      else if (!fresh.length) say = 'You already have what there is for these.';
      else if (nothing) say = mode === 'band' ? 'Tick the bands you want.' : 'Tick the lists you want.';
      else if (!n) say = 'You already have what there is for these.';
      estimate.textContent = say;
      go.disabled = !n;
    };

    const rows = (groups) => {
      const made = groups.map((g) => {
        const done = !g.fresh.length; // (all looked up, whether or not each has a chart)
        const tick = h('input.check', {
          type: 'checkbox',
          disabled: done,
          onchange: () => {
            if (tick.checked) checked.add(g);
            else checked.delete(g);
            sum();
          },
        });
        const el = h(
          'label.dg-row',
          null,
          tick,
          h('span.dg-name', { text: g.name }),
          h('span.dg-count', { text: songsWord(g.total) }),
          h(
            'span.dg-has',
            { title: `${num(g.have)} of ${num(g.total)} have a chart`, role: 'img', 'aria-label': `${num(g.have)} of ${num(g.total)} have a chart` },
            done ? h('span.dg-all', { html: icon('check') }) : h('span.dg-mini', null, h('i', { style: { width: `${(g.have / g.total) * 100}%` } }))
          )
        );
        return { g, el, tick, find: g.name.toLowerCase() };
      });
      return { made, el: h('div.dg-list', null, made.map((r) => r.el)) };
    };

    const extras = {
      all: () => [],
      batch: () => [
        h(
          'div.dg-sizes',
          { role: 'group', 'aria-label': 'How many songs' },
          [50, 100, 250, 500].map((n) =>
            h('button.chip', {
              type: 'button',
              text: `${n} songs`,
              'aria-pressed': String(n === batch),
              onclick: (e) => {
                batch = n;
                for (const c of e.currentTarget.parentNode.children) c.setAttribute('aria-pressed', String(c === e.currentTarget));
                sum();
              },
            })
          )
        ),
        h('p.dg-small', { text: 'The songs you play most come first, then the newest.' }),
      ],
      band: () => {
        const list = rows(bands);
        const find = h('input.input', {
          type: 'search',
          placeholder: 'Search bands',
          'aria-label': 'Search bands',
          oninput: () => {
            const q = find.value.trim().toLowerCase();
            for (const r of list.made) r.el.hidden = !!q && !r.find.includes(q);
          },
        });
        const set = (on, only) => {
          for (const r of list.made) {
            if ((only && r.el.hidden) || r.tick.disabled) continue;
            r.tick.checked = on;
            if (on) checked.add(r.g);
            else checked.delete(r.g);
          }
          sum();
        };
        return [h('div.dg-tools', null, find, btn('soft', 'Select all shown', () => set(true, true)), btn('ghost', 'Clear', () => set(false))), list.el];
      },
      lists: () => [rows(lists).el],
    };

    const modes = [
      ['all', 'library', 'Everything', fresh.length],
      ['band', 'people', 'By band', freshIn(bands)],
      ['batch', 'levels', 'A batch', fresh.length],
      lists.length && ['lists', 'heart', 'Favorites and song lists', freshIn(lists)],
    ].filter(Boolean);
    const choose = (id) => {
      mode = id;
      checked.clear();
      for (const c of cards.children) c.setAttribute('aria-pressed', String(c.dataset.mode === id));
      under.replaceChildren(...extras[id]());
      sum();
    };
    const cards = h(
      'div.dg-modes',
      { role: 'group', 'aria-label': 'What to get' },
      modes.map(([id, pic, name, n]) =>
        h(
          'button.dg-mode',
          { type: 'button', dataset: { mode: id }, onclick: () => choose(id) },
          h('span', { html: icon(pic) }),
          h('b', { text: name }),
          h('small', { text: `${num(n)} to look up` })
        )
      )
    );

    inner.replaceChildren(
      h('p', { text: 'Players have charted a lot of songs. Get them now, and they’re kept on this PC for good.' }),
      cards,
      under,
      h('p.dg-small', { text: 'Each chart is checked against your song the first time you play it.' })
    );
    foot(estimate, go); // (beside the button: always in sight, however long the list)
    choose(mode);
    cards.querySelector('[aria-pressed="true"]').focus();
  }

  // ---- while it runs
  function showRun() {
    view = 'run';
    parts = {
      fill: h('i'),
      bar: h('div.dg-bar', { role: 'progressbar', 'aria-label': 'Getting drum charts', 'aria-valuemin': '0', 'aria-valuemax': '100' }),
      line: h('p.dg-line'),
      song: h('p.dg-song'),
      note: h('p.dg-note', { role: 'status' }),
    };
    parts.bar.append(parts.fill);
    inner.replaceChildren(parts.bar, parts.line, parts.song, parts.note, h('p.dg-small', { text: 'You can close this and keep playing.' }));
    const stop = h('button.btn.soft', {
      type: 'button',
      html: `${icon('stop')}<span>Stop</span>`,
      onclick: () => api.drumcharts.stop().catch((err) => console.warn(err)),
    });
    foot(stop);
    moveRun();
    stop.focus();
  }

  function moveRun() {
    const p = share(job);
    parts.fill.style.width = `${p}%`;
    parts.bar.setAttribute('aria-valuenow', String(Math.round(p)));
    parts.bar.classList.toggle('dg-wait', job.state === 'waiting');
    const left = Number.isFinite(job.left) && job.left > 0 ? ` · ${about(job.left)} left` : '';
    parts.line.textContent = `${num(job.done)} of ${num(job.total)} · ${num(job.found)} ${job.found === 1 ? 'chart' : 'charts'} found${left}`;
    parts.song.textContent = job.song ? [job.song.title, job.song.artist].filter(Boolean).join(' · ') : '';
    parts.note.textContent = job.message || '';
  }

  // ---- how it ended
  function showEnd() {
    view = 'end';
    const done = job.state === 'done';
    let say = job.message || (job.state === 'stopped' ? 'Stopped. What was found is kept.' : 'Something went wrong. What was found is kept.');
    if (done) say = job.total ? `Found charts for ${songsWord(job.found)}` : 'You already have what there is for these.';
    inner.replaceChildren(
      h(
        `div.dg-end${done ? '.dg-good' : ''}`,
        { role: 'status' },
        h('span', { html: icon(done ? 'check' : job.state === 'stopped' ? 'pause' : 'alert') }),
        h('h3', { text: say }),
        done && job.total ? h('p.dg-small', { text: 'Stagehand writes the part itself for the rest.' }) : null
      )
    );
    const again = btn(done ? 'primary' : 'ghost', done ? 'Get more' : 'Pick again', showPick);
    const carry = done || !lastIds.length ? null : btn('primary', 'Carry on', () => start(lastIds));
    foot(...[again, carry].filter(Boolean));
    (carry || again).focus();
  }

  // ---- what to open on: a run under way, an ending not yet seen, or the picking
  refresh()
    .then((o) => {
      if (closed || view) return;
      job = o.job;
      if (busy(job)) showRun();
      else if (!seen && job && job.state !== 'idle') showEnd();
      else showPick();
    })
    .catch((err) => {
      console.warn(err);
      if (!closed && !view) showPick();
    });
}
