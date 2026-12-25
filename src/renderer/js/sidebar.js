import { decorativeImage } from './menu-art.js';
import { PEEK } from './peek.js';
import './jam.js';
/**
 * Left menu (Stagehand 3): in groups. Play (Songs with its lists, setlists, tunings and artists,
 * Jam, Coach, Progress), Instruments, Sound, More. Instruments you don't play can be hidden. (4.14: the guitar status lives in
 * the top-right of the page banner now; folders are in Settings.)
 */
import { api } from './api.js';
import { state, on, setView, setPage, loadLibrary, emit, rsListIds, rsListLabel, rsListKeys, accBand, hasPart, missingParts } from './store.js';
const storeFns = { accBand };
import { h, icon, esc, showMenu, confirmDialog, toast, morph, perFrame, modal } from './ui.js';
import { counts as discoverCounts } from './discover.js';
import { updateLabel, openUpdate } from './updates.js';
import { unreadAll } from './room.js';

const side = document.getElementById('sidebar');
const liveRoot = h('div.nav-scroll');
export const guitarCardHost = h('div.guitar-card-host');
side.append(liveRoot, guitarCardHost);
// A section you're already in folds its sub-menu on a second click (and opens on the next).
let folded = null;
let stemsShown = -1; // the Stems ready count last shown
const fold = (page) => {
  folded = folded === page ? null : page;
  render();
};
// 4.14: every group starts folded the first time; after that it stays the way you left it
const NAV_KEY = 'stagehand.nav2';
const collapsed = new Set((() => {
  try {
    const v = JSON.parse(localStorage.getItem(NAV_KEY));
    if (Array.isArray(v)) return v;
  } catch (_) {}
  return ['setlists', 'levels', 'tunings', 'artists'];
})());

function isCurrent(kind, id) {
  return state.view.kind === kind && (id === undefined || state.view.id === id);
}

function item({ kind, id, label, iconName, count, cls = '', onContext, drop, current, badge }) {
  const cur = current !== undefined ? current : isCurrent(kind, id);
  const b = h(`button.nav-item${cls ? '.' + cls : ''}`, { type: 'button', 'aria-current': cur ? 'true' : 'false', title: label });
  b.innerHTML = `${iconName ? icon(iconName) : ''}<span class="name">${esc(label)}</span>${badge || ''}${count !== undefined ? `<span class="count">${count}</span>` : ''}`;
  b.dataset.kind = kind;
  b.addEventListener('click', () => setView(id === undefined ? { kind } : { kind, id }));
  if (onContext) b.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    onContext(e);
  });
  if (drop) {
    b.addEventListener('dragover', (e) => {
      if (e.dataTransfer.types.includes('application/x-stagehand-songs')) {
        e.preventDefault();
        b.classList.add('drop-target');
      }
    });
    b.addEventListener('dragleave', () => b.classList.remove('drop-target'));
    b.addEventListener('drop', (e) => {
      b.classList.remove('drop-target');
      const ids = JSON.parse(e.dataTransfer.getData('application/x-stagehand-songs') || '[]');
      // a drop that fails says so (it used to do nothing, as if the songs were added)
      if (ids.length)
        Promise.resolve()
          .then(() => drop(ids))
          .catch((err) => toast({ title: 'Couldn’t add the songs', message: (err && err.message) || 'Try again in a moment.', kind: 'err' }));
    });
  }
  return b;
}

/** A top-level section of the menu, with its own gel colour. */
function section({ page, label, iconName, gel, onClick, sub, badge = '' }) {
  const cur = state.page === page;
  const b = h(`button.nav-section${sub ? '.has-sub' : ''}`, { type: 'button', 'aria-current': cur ? 'page' : 'false', 'data-page': page, style: { '--gel': gel } });
  b.innerHTML = `${icon(iconName)}<span class="name">${esc(label)}</span>${badge ? `<span class="count new" title="${esc(badge)} new">${esc(badge)}</span>` : ''}`;
  b.onclick = onClick || (() => setPage(page));
  return b;
}

function group(key, label, children, { action, collapsible = false, onContext, count } = {}) {
  const open = !collapsed.has(key);
  const g = h('div.nav-group');
  const head = h('div.nav-label');
  if (collapsible) {
    const t = h('button.nav-toggle', { type: 'button', 'aria-expanded': String(open), html: `${icon('chevron')}<span>${esc(label)}</span>${!open && count ? `<small class="nav-gcount">${count}</small>` : ''}` });
    t.onclick = () => {
      if (collapsed.has(key)) collapsed.delete(key);
      else collapsed.add(key);
      try {
        localStorage.setItem(NAV_KEY, JSON.stringify([...collapsed]));
      } catch (_) {}
      render();
    };
    head.append(t);
  } else {
    head.append(h('span', { text: label }));
  }
  if (action) head.append(...[].concat(action));
  if (onContext) head.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    onContext(e);
  });
  g.append(head);
  if (!collapsible || open) g.append(...children);
  return g;
}

/** Swaps a nav button for a plain row holding a text box (inputs inside buttons misbehave). */
function editRow(btn, input) {
  const row = h('div.nav-item.editing');
  const svg = btn.querySelector('svg');
  if (svg) row.append(svg.cloneNode(true));
  row.append(input);
  btn.replaceWith(row);
  return row;
}

export async function newSetlist(songIds = []) {
  const sl = await api.setlists.create('New setlist');
  if (songIds.length) await api.setlists.add(sl.id, songIds);
  await loadLibrary();
  renameSetlist(sl.id);
  return sl;
}

function renameSetlist(id) {
  const btn = [...liveRoot.querySelectorAll('.nav-item')].find((b) => b.dataset.setlist === id);
  const sl = state.setlists.find((x) => x.id === id);
  if (!btn || !sl) return;
  const input = h('input.rename', { value: sl.name, 'aria-label': 'Setlist name' });
  editRow(btn, input);
  input.focus();
  input.select();
  let done = false;
  const commit = async (save) => {
    if (done) return;
    done = true;
    const name = input.value.trim();
    if (save && name && name !== sl.name) await api.setlists.rename(id, name);
    await loadLibrary();
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') commit(true);
    if (e.key === 'Escape') commit(false);
  });
  input.addEventListener('blur', () => commit(true));
  input.addEventListener('click', (e) => e.stopPropagation());
}

// 4.14: the note under the menu changes with the page and with what's in your library,
// picked once per visit (not on every redraw) so it doesn't flicker while you work
let tagShown = { page: null, text: '' };
const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const PAGE_TAGS = {
  play: ['TUNE FIRST. THEN TUNE AGAIN.', 'NEIGHBORS: WARNED.', 'NOODLING COUNTS AS PRACTICE.', 'THE AMP IS WARM. ARE YOU?'],
  songs: ['ONE MORE SONG. THEN BED.', 'REQUESTS: NO. OKAY, ONE.', 'SKIP THE INTRO. WE ALL DO.'],
  karaoke: ['THE MIC IS LIVE.', 'HUM THE BITS YOU DON’T KNOW.', 'NO FREEBIRD. OKAY, ONE VERSE.'],
  tones: ['EVERYTHING ON 7. EXCEPT THAT ONE.', 'ONE MORE PEDAL. FINE.', 'IT’S THE FINGERS. MOSTLY.'],
  drums: ['COUNT IT IN.', 'THE NEIGHBORS HEARD THAT.', 'KEEP THE BEAT. ANY BEAT.'],
  wind: ['BREATHE FIRST.', 'BLOW GENTLY.', 'LONG NOTES BUILD LUNGS.'],
  gear: ['TOUCH EVERYTHING.', 'NOBODY’S COUNTING PEDALS.', 'GOES TO 11. ASK WHY LATER.'],
  progress: ['CALLUSES DON’T GROW THEMSELVES.', 'SLOW IS SMOOTH. SMOOTH IS FAST.', 'THE BRIDGE AGAIN. FROM THE TOP.'],
  discover: ['DIG DEEPER.', 'THE NEXT OBSESSION IS IN HERE.', 'CRATE DIGGERS WELCOME.'],
  greenroom: ['BAND ONLY. AND THE DRUMMER.', 'THE SNACKS WERE A LIE.', 'LOAD-IN AT SIX. NOBODY’S HERE AT SIX.'],
};
function tagline(page, songs) {
  if (tagShown.page === page && tagShown.text) return tagShown.text;
  const pool = [...(PAGE_TAGS[page] || PAGE_TAGS.songs)];
  const n = songs.length;
  if (n) pool.push(`${plural(n, 'SONG')}. ZERO EXCUSES.`);
  const { accBand } = storeFns;
  const bands = { mastered: 0, close: 0, learning: 0 };
  for (const s of songs) bands[accBand(s)] = (bands[accBand(s)] || 0) + 1;
  if (bands.mastered) pool.push(`${plural(bands.mastered, 'SONG')} MASTERED. ${bands.close ? `${bands.close.toLocaleString()} CLOSE.` : 'SHOW-OFF.'}`);
  if (bands.close) pool.push(`${plural(bands.close, 'SONG')} SO CLOSE. GO ON.`);
  const tunings = new Map();
  for (const s of songs) if (s.tuning) tunings.set(s.tuning, (tunings.get(s.tuning) || 0) + 1);
  const odd = [...tunings.keys()].filter((t) => !/^E Standard$/i.test(t));
  if (odd.length >= 3) pool.push(`${odd.length} TUNINGS. YOUR TUNER IS TIRED.`);
  const last = songs.filter((s) => s.user && s.user.lastPlayed).sort((a, b) => b.user.lastPlayed - a.user.lastPlayed)[0];
  if (last && last.title && last.title.length <= 26) pool.push(`LAST UP: ${last.title.toUpperCase()}. AGAIN?`);
  const sung = songs.filter((s) => (s.arrangements || []).some((a) => a.type === 'vocals')).length;
  if (page === 'karaoke' && sung) pool.push(`${plural(sung, 'SONG')} TO SING. PICK ONE.`);
  if (state.setlists.length) pool.push(`${plural(state.setlists.length, 'SETLIST')}. NO STAIRWAY.`);
  const hr = new Date().getHours();
  if (hr >= 23 || hr < 5) pool.push('IT’S LATE. ONE MORE RUN.');
  if (hr >= 5 && hr < 9) pool.push('EARLY RIFFS. RESPECT.');
  const opts = pool.filter((t) => t !== tagShown.text);
  const text = opts[Math.floor(Math.random() * opts.length)] || pool[0];
  tagShown = { page, text };
  return text;
}

/** 4.24: the menu is built fresh, then only what changed is put on screen (see morph in ui.js). */
export function render() {
  const fresh = h('div.nav-scroll');
  build(fresh);
  morph(liveRoot, fresh);
}

// "Hide what I don't play": takes the other instruments' pages off this list only (search and Go to still find them)
const PLAYS = [['guitar', 'Guitar and bass'], ['piano', 'Piano'], ['drums', 'Drums'], ['wind', 'Wind instruments']];
const mine = () => (state.settings && state.settings.ui) || {};
function plays(key) {
  const ui = mine();
  return !ui.hideUnplayed || !Array.isArray(ui.iPlay) || ui.iPlay.includes(key);
}
async function keep(patch) {
  state.settings = await api.settings.set({ ui: patch });
  emit('settings'); // (the menu redraws on this)
}
/** Asks which you play. Saying nothing (Cancel, or no ticks) hides nothing. */
function askPlays() {
  const have = mine().iPlay || [];
  const ticks = PLAYS.map(([key, label]) => {
    const box = h('input', { type: 'checkbox', value: key, checked: have.includes(key) ? true : null });
    return h('label.plays-tick', null, box, h('span', { text: label }));
  });
  const done = h('button.btn.primary', { type: 'button', text: 'Done' });
  const cancel = h('button.btn.ghost', { type: 'button', text: 'Cancel' });
  const body = h('div', null, h('p', { text: 'Which do you play? The other instruments’ pages leave the list on the left. You can still search for them.' }), ...ticks);
  const m = modal({ title: 'What do you play?', body, footer: [cancel, done] });
  cancel.onclick = () => m.close();
  done.onclick = () => {
    const picked = ticks.map((t) => t.firstChild).filter((b) => b.checked).map((b) => b.value);
    m.close();
    if (picked.length) keep({ iPlay: picked, hideUnplayed: true });
  };
}
function hideRow() {
  const shown = !!mine().hideUnplayed;
  const sw = h('input.toggle', { type: 'checkbox', checked: shown ? true : null, 'aria-label': 'Hide what I don’t play' });
  if (shown) sw.setAttribute('checked', '');
  sw.onchange = () => {
    if (!sw.checked) return keep({ hideUnplayed: false });
    if (Array.isArray(mine().iPlay)) return keep({ hideUnplayed: true });
    sw.checked = false; // on once you've said which
    askPlays();
  };
  const change = h('button.icon-btn', { type: 'button', title: 'Change what you play', 'aria-label': 'Change what you play', html: icon('edit'), onclick: askPlays });
  change.hidden = !shown;
  return h('div.nav-hide', null, h('label', null, sw, h('span', { text: 'Hide what I don’t play' })), change);
}

function build(root) {
  stemsShown = stemsReadyCount();
  const songs = [...state.songs.values()];
  const count = (f) => songs.filter(f).length;
  const recentCut = Date.now() - 1000 * 60 * 60 * 24 * 30;
  // (the Ocarina is one of the wind instruments: Wind stays lit)
  const page = state.page === 'now' ? state.backPage || 'songs' : state.page === 'ocarina' ? 'wind' : state.page;
  const top = h('div.nav-sections');
  // 4.1.4: a newer Stagehand is out: one button at the top of the menu updates it
  const upd = updateLabel();
  if (upd) {
    const b = h('button.nav-update', { type: 'button', title: 'Update Stagehand (a few seconds)', html: `${icon('download')}<span>${upd}</span>` });
    b.onclick = () => openUpdate();
    top.append(b);
  }
  top.append(h('div.nav-head', { text: 'Play' }));
  top.append(
    section({
      page: 'songs',
      label: 'Songs',
      sub: true,
      iconName: 'music',
      gel: 'var(--tungsten)',
      onClick: () => {
        if (state.page === 'songs' && state.view.kind !== 'discover') return fold('songs');
        folded = null;
        state.view.kind === 'discover' ? setView({ kind: 'all' }) : setPage('songs');
      },
    })
  );
  const songsSub = h('div.nav-sub');
  top.append(songsSub);
  // 4.24: Songs is home (every way to play a song starts there); Jam, just playing, comes next
  top.append(section({ page: 'play', label: 'Jam', iconName: 'guitar', gel: 'var(--gel-guitar)' }));
  // 4.37: Coach: today's practice, the songs you nearly have, what to play next
  top.append(section({ page: 'coach', label: 'Coach', iconName: 'target', gel: 'var(--gel-lead, #ff6b3d)' }));
  top.append(section({ page: 'progress', label: 'Progress', iconName: 'chart', gel: 'var(--gel-piano)' }));
  if (['piano', 'drums', 'wind'].some(plays)) top.append(h('div.nav-head', { text: 'Instruments' }));
  // 4.23: Karaoke is no longer a page of its own: it's a list under Songs (and a button on every song)
  // 4.44: Piano: your keyboard live, its sound, recording, songs to play on it
  if (plays('piano')) top.append(section({ page: 'piano', label: 'Piano', iconName: 'piano', gel: 'var(--gel-piano)' }));
  // 4.65: Drums, then the wind instruments (the Ocarina is the first)
  if (plays('drums')) top.append(section({ page: 'drums', label: 'Drums', iconName: 'drums', gel: 'var(--gel-drums)' }));
  if (plays('wind')) top.append(section({ page: 'wind', label: 'Wind instruments', iconName: 'wind', gel: 'var(--gel-wind, #5cc8ff)' }));
  top.append(h('div.nav-head', { text: 'Sound' }));
  top.append(section({ page: 'tones', label: 'Tones', iconName: 'tones', gel: 'var(--gel-bass)' }));
  top.append(section({ page: 'gear', label: 'Gear', iconName: 'amp', gel: 'var(--gel-lead, #ff6b3d)' }));
  top.append(h('div.nav-head', { text: 'More' }));
  top.append(
    section({
      page: 'discover',
      label: 'Discover',
      sub: true,
      iconName: 'compass',
      gel: 'var(--gel-vocals)',
      onClick: () => {
        if (state.page === 'discover' && state.view.kind === 'discover') return fold('discover');
        folded = null;
        setView({ kind: 'discover', id: state.view.kind === 'discover' ? state.view.id : (state.discover && state.discover.lastId) || 'search' });
      },
    })
  );
  const discoverSub = h('div.nav-sub');
  top.append(discoverSub);
  // 4.3: Backstage (your clips, everyone's shown clips, messages), last in the list
  const unread = unreadAll();
  // the pass drops in on its lanyard each time Backstage is opened from here
  top.append(section({ page: 'greenroom', label: 'Backstage', iconName: 'people', gel: 'var(--gel-bass)', badge: unread ? String(unread) : '', onClick: () => (emit('pass-drop'), setPage('greenroom')) }));
  top.append(hideRow());

  root.append(top);
  // 4.37: Encore's home (encore.js puts him here)
  root.append(h('div.enc-home', { 'aria-hidden': 'true', html: PEEK }));
  root.append(h('div.roadshow-sticker', { 'aria-hidden': 'true' },
    decorativeImage(`sidebar-${state.page}`, 'roadshow-side-art'),
    h('span', { text: tagline(page, songs) })));
  // section highlight follows the page, not the Songs list
  for (const b of top.querySelectorAll('.nav-section')) b.setAttribute('aria-current', 'false');
  // (by page name, not position)
  const secs = [...top.querySelectorAll('.nav-section')];
  const idx = secs.findIndex((b) => b.dataset.page === page);
  if (secs[idx]) secs[idx].setAttribute('aria-current', 'page');
  if (folded && folded !== page) folded = null;
  if (secs[idx]) secs[idx].classList.toggle('folded', folded === page);
  if (folded === page) return;
  if (page === 'discover') {
    discoverSub.append(...discoverGroup().querySelectorAll('.nav-item'));
    return;
  }
  if (page !== 'songs') return;
  const sub = songsSub;
  const lib = state.view.kind === 'discover' ? null : state.view;
  const cur = (kind, id) => !!lib && lib.kind === kind && (id === undefined || lib.id === id);
  sub.append(
    item({ kind: 'all', label: 'All songs', count: songs.length, cls: 'sub', current: cur('all') }),
    item({ kind: 'favorites', label: 'Favorites', count: count((s) => s.user && s.user.fav), cls: 'sub', current: cur('favorites') }),
    item({ kind: 'recent', label: 'Recently added', count: count((s) => (s.addedAt || 0) >= recentCut), cls: 'sub', current: cur('recent') }),
    item({ kind: 'played', label: 'Recently played', count: count((s) => s.user && s.user.lastPlayed), cls: 'sub', current: cur('played') }),
    item({ kind: 'stems', label: 'Stems ready', count: count((s) => s.hasStems || (state.stems.get(s.id) || {}).state === 'ready'), cls: 'sub', current: cur('stems') }),
    item({ kind: 'karaoke', label: 'Karaoke', iconName: 'mic', count: count((s) => hasPart(s, 'vocals')), cls: 'sub', current: cur('karaoke') }),
    item({ kind: 'incomplete', label: 'Missing a part', count: count((s) => missingParts(s).length > 0), cls: 'sub', current: cur('incomplete') })
  );
  const rootSaved = root;
  const appendTo = (el) => sub.append(el);
  return renderSongGroups(appendTo, songs, rootSaved);
}

function renderSongGroups(append, songs) {
  const addSl = h('button.icon-btn', { type: 'button', title: 'New setlist', html: icon('plus') });
  addSl.onclick = () => newSetlist();
  const sls = state.setlists.map((sl) => {
    const b = item({
      kind: 'setlist',
      id: sl.id,
      label: sl.name,
      iconName: 'setlist',
      count: sl.songIds.filter((id) => state.songs.has(id)).length,
      drop: async (ids) => {
        await api.setlists.add(sl.id, ids);
        await loadLibrary();
        toast({ title: `Added to ${sl.name}`, message: `${ids.length} song${ids.length === 1 ? '' : 's'}` });
      },
      onContext: (e) =>
        showMenu(e.clientX, e.clientY, [
          { label: 'Rename', icon: 'edit', onClick: () => renameSetlist(sl.id) },
          { label: 'New setlist', icon: 'plus', onClick: () => newSetlist() },
          rsImportItem(),
          '-',
          {
            label: 'Delete setlist',
            icon: 'trash',
            danger: true,
            onClick: async () => {
              if (await confirmDialog({ title: 'Delete setlist?', message: `"${sl.name}" will be removed. The songs stay in your library.`, confirm: 'Delete', danger: true })) {
                await api.setlists.remove(sl.id);
                if (isCurrent('setlist', sl.id)) setView({ kind: 'all' });
                await loadLibrary();
              }
            },
          },
        ]),
    });
    b.dataset.setlist = sl.id;
    return b;
  });
  if (!sls.length) {
    const hint = h('div.nav-item.sub', { style: { color: 'var(--ink-3)', cursor: 'default' } });
    hint.textContent = 'Drag songs here or press +';
    sls.push(hint);
  }
  const bring = importRow();
  if (bring) sls.push(bring);
  append(group('setlists', 'Setlists', sls, {
    action: addSl,
    collapsible: true,
    count: state.setlists.length,
    onContext: (e) => showMenu(e.clientX, e.clientY, [{ label: 'New setlist', icon: 'plus', onClick: () => newSetlist() }, rsImportItem()]),
  }));

  // 3.8: songs by how well you play them (your best at full speed)
  const { accBand } = storeFns;
  const bands = { mastered: 0, close: 0, learning: 0, unplayed: 0 };
  for (const s of songs) bands[accBand(s)]++;
  const bandItems = [
    ['mastered', 'Mastered', '90 % and up'],
    ['close', 'Getting there', '60–89 %'],
    ['learning', 'Learning', 'under 60 %'],
    ['unplayed', 'Not played yet', ''],
  ]
    .filter(([k]) => bands[k] || k !== 'unplayed')
    .map(([k, label, hint]) => {
      const b = item({ kind: 'acc', id: k, label, count: bands[k], cls: `sub acc-${k}` });
      if (hint) b.title = `${label}: your best is ${hint}`;
      return b;
    });
  append(group('levels', 'Your level', bandItems, { collapsible: true }));

  const tunings = new Map();
  for (const s of songs) {
    const t = s.tuning || 'Unknown';
    tunings.set(t, (tunings.get(t) || 0) + 1);
  }
  const tuningItems = [...tunings.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => item({ kind: 'tuning', id: t, label: t, count: n, cls: 'sub' }));
  if (tuningItems.length) append(group('tunings', 'Tunings', tuningItems, { collapsible: true, count: tuningItems.length }));

  const artists = new Map();
  for (const s of songs) artists.set(s.artist || '', (artists.get(s.artist || '') || 0) + 1);
  const coll = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
  const artistItems = [...artists.entries()]
    .sort((a, b) => coll.compare(a[0].replace(/^the\s+/i, ''), b[0].replace(/^the\s+/i, '')))
    .map(([a, n]) => item({ kind: 'artist', id: a, label: a || 'Unknown artist', count: n, cls: 'sub' }));
  if (artistItems.length) append(group('artists', `Artists`, artistItems, { collapsible: true, count: artistItems.length }));
  // 4.14: folders live in Settings › Songs (Add folder is there); the menu has no use for them
}

/** 4.14: the right-click item that copies Rocksmith's song lists into setlists: all of them, or one. */
function rsImportItem() {
  const r = state.rs;
  const ids = r && r.profile ? rsListIds().filter((id) => rsListKeys(id).length) : [];
  if (!ids.length) return { label: 'Import Rocksmith lists', icon: 'download', disabled: true, hint: r && r.profile ? 'none found' : 'no profile' };
  return {
    label: 'Import Rocksmith lists',
    icon: 'download',
    submenu: [
      { label: `All ${ids.length} lists`, icon: 'download', onClick: () => importRocksmithLists() },
      '-',
      ...ids.map((id) => ({ label: id === 'favorites' ? 'Favorites' : rsListLabel(id), icon: 'setlist', hint: String(rsListKeys(id).length), onClick: () => importRocksmithLists([id]) })),
    ],
  };
}


function discoverGroup() {
  const c = discoverCounts();
  const v = state.view;
  const at = (id) => v.kind === 'discover' && (v.id === id || (v.id === 'artist' && (v.from || 'search') === id));
  const items = [
    item({ kind: 'discover', id: 'search', label: 'Search', iconName: 'search', current: at('search') }),
    item({ kind: 'discover', id: 'gaps', label: 'Collection gaps', iconName: 'pie', current: at('gaps'), badge: c.gapsRunning ? '<span class="spin mini" title="Checking artists"></span>' : '' }),
    item({ kind: 'discover', id: 'wanted', label: 'Wanted', iconName: 'star', count: c.wanted || undefined, current: at('wanted') }),
    // 4.25: official (paid) songs to ask for, and newer versions of songs you have
    item({ kind: 'discover', id: 'official', label: 'Official DLC', iconName: 'music', current: at('official') }),
    item({ kind: 'discover', id: 'updates', label: 'Updates', iconName: 'refresh', count: c.updates || undefined, current: at('updates'), badge: c.updating ? '<span class="spin mini" title="Getting updates"></span>' : '' }),
    item({
      kind: 'discover',
      id: 'imports',
      label: 'Imports',
      iconName: 'download',
      current: at('imports'),
      badge: c.busy ? '<span class="spin mini" title="Importing"></span>' : c.watching ? '<span class="live-dot" title="Watching for downloads"></span>' : '',
    }),
  ];
  return group('discover', 'Discover', items);
}

// Rocksmith's own song lists are retired (3.7): Stagehand is where you play now,
// so lists live as setlists. One click brings the old ones over, once.
const IMPORTED = 'stagehand.rsListsImported';
function importRow() {
  let done = false;
  try {
    done = localStorage.getItem(IMPORTED) === '1';
  } catch (_) {}
  const r = state.rs;
  if (done || !r || !r.profile) return null;
  const ids = rsListIds().filter((id) => rsListKeys(id).length);
  if (!ids.length) return null;
  const n = ids.reduce((a, id) => a + rsListKeys(id).length, 0);
  const row = h('div.nav-item.sub.rs-bring', { title: `Copy your ${ids.length} Rocksmith song lists (${n} songs) into setlists` });
  const go = h('button.rs-bring-go', { type: 'button', html: `${icon('download')}<span class="name">Bring over Rocksmith lists</span><span class="count">${ids.length}</span>` });
  go.onclick = () => importRocksmithLists();
  const x = h('button.rs-bring-x', { type: 'button', title: 'No thanks', 'aria-label': 'No thanks', html: icon('x') });
  x.onclick = () => {
    try {
      localStorage.setItem(IMPORTED, '1');
    } catch (_) {}
    render();
  };
  row.append(go, x);
  return row;
}

export async function importRocksmithLists(only = null) {
  const { songsByKey } = await import('./store.js');
  const byKey = songsByKey();
  const have = new Map(state.setlists.map((sl) => [sl.name.toLowerCase(), sl]));
  let made = 0;
  let songs = 0;
  let topped = 0;
  for (const id of only || rsListIds()) {
    const ids = rsListKeys(id)
      .map((k) => byKey.get(k.toLowerCase()))
      .filter(Boolean)
      .map((s) => s.id);
    if (!ids.length) continue;
    const name = id === 'favorites' ? 'Rocksmith favorites' : rsListLabel(id);
    const old = have.get(name.toLowerCase());
    if (old) {
      // 4.14: brought over before: add what's new in the Rocksmith list since then
      const add = ids.filter((x) => !old.songIds.includes(x));
      if (add.length) await api.setlists.add(old.id, add), (topped++, (songs += add.length));
      continue;
    }
    const sl = await api.setlists.create(name);
    await api.setlists.add(sl.id, ids);
    made++;
    songs += ids.length;
  }
  try {
    localStorage.setItem(IMPORTED, '1');
  } catch (_) {}
  await loadLibrary();
  const title = made ? `${made} setlist${made === 1 ? '' : 's'} made` : topped ? `${topped} setlist${topped === 1 ? '' : 's'} brought up to date` : 'Nothing new to bring over';
  toast({ title, message: songs ? `${songs} song${songs === 1 ? '' : 's'} from your Rocksmith lists.` : 'Your setlists already have everything in those lists.', kind: 'ok' });
}

export async function addFolder(p) {
  const folder = await api.library.addFolder(p);
  if (folder) {
    toast({ title: 'Folder added', message: 'Scanning for songs…', kind: 'info' });
    await loadLibrary();
  }
}

on('library', perFrame(render)); // (a burst of song updates builds the menu once)
// Backstage's count of new messages
let lastUnread = 0;
const roomCount = () => {
  const n = unreadAll();
  if (n !== lastUnread) (lastUnread = n), render();
};
on('room', roomCount);
on('room-read', roomCount);
on('updates', render);
on('view', render);
on('settings', render);
on('page', render);
on('discover-wanted', render);
on('discover-imports', render);
on('discover-gaps', render);
on('rocksmith', render);
// 4.12: only when the Stems ready count changes (the whole menu was rebuilt each time
// a split started, finished or a song joined the line, which flickered)
function stemsReadyCount() {
  let n = 0;
  for (const s of state.songs.values()) if (s.hasStems || (state.stems.get(s.id) || {}).state === 'ready') n++;
  return n;
}
on('stems', () => {
  const n = stemsReadyCount();
  if (n !== stemsShown) render();
});
emit('sidebar-ready');
on('best', render);
