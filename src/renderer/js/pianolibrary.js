/**
 * 4.61: the piano home: what to play. One search over your songs and all sheet music, what you played last,
 * shelves to browse, your own pieces (rename, delete) and getting more. Used by pianopage.js.
 * Titles and names can come from anyone's files: they are only ever set as text.
 */
import { state, songModes } from './store.js';
import { h, icon, showMenu, confirmDialog, toast, fmtDuration } from './ui.js';
import { pieces, onPieces, playPiece, addSheets, favourite, rename, removePiece, PLACES, findOnline, LEVELS, matching } from './pieces.js';
import { runMode } from './playmodes.js';
import { listen, stopListening, listeningTo, onListen, listenView } from './piecelisten.js';

const xmasNow = () => new Date().getMonth() === 11;
const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'“”".,:()]/g, '').toLowerCase();
const bestOf = (p) => Math.max(0, ...Object.values(p.best || {}).filter(Number.isFinite));
const byName = (a, b) => String(a).localeCompare(String(b));
const PAGE = 96; // cards drawn at a time in a long list

// ---------------------------------------------------------- the little picture
const MAJOR = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];
const MINOR = ['A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯', 'G♯', 'D♯', 'A♯'];
const keyText = (k) => (k && Number.isFinite(k.fifths) ? `${(k.minor ? MINOR : MAJOR)[k.fifths + 7] || ''}${k.minor ? ' minor' : ' major'}` : '');
/** Round the circle of fifths: major keys on the warm side, minor keys on the cool side. */
const hueOf = (k) => {
  const f = k && Number.isFinite(k.fifths) ? k.fifths : 0;
  return k && k.minor ? 225 + f * 11 : (24 + f * 11 + 360) % 360;
};
function seeded(text) {
  let s = 2166136261;
  for (const c of String(text)) s = Math.imul(s ^ c.charCodeAt(0), 16777619);
  return () => {
    s = Math.imul(s ^ (s >>> 15), 2246822507) ^ 0x6d2b79f5;
    return ((s >>> 0) % 1000) / 1000;
  };
}
const n1 = (v) => Math.round(v * 10) / 10;
const dot = (x, y, r, o = 0.8) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="#fff" fill-opacity="${o}"/>`;
const bar = (x, y, w, ht, o = 0.7) => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(ht)}" rx="${n1(Math.min(w, ht) / 2)}" fill="#fff" fill-opacity="${o}"/>`;
const line = (d, o = 0.7, w = 2) => `<path d="${d}" fill="none" stroke="#fff" stroke-opacity="${o}" stroke-width="${w}" stroke-linecap="round"/>`;
const star = (x, y, r, o = 0.85) => line(`M${n1(x - r)} ${n1(y)}h${n1(2 * r)}M${n1(x)} ${n1(y - r)}v${n1(2 * r)}M${n1(x - r * 0.65)} ${n1(y - r * 0.65)}l${n1(r * 1.3)} ${n1(r * 1.3)}M${n1(x + r * 0.65)} ${n1(y - r * 0.65)}l${n1(-r * 1.3)} ${n1(r * 1.3)}`, o, 1.4);

/** A drawing for each kind of piece; how busy it is comes from the notes a second, the rest from the piece itself. */
const MOTIFS = {
  Waltz: (r, d) => Array.from({ length: 4 }, (_, i) => { const x = 28 + i * 58; const y = 30 + r() * 14; return dot(x, y + 14, 9, 0.85) + dot(x + 18, y, 4 + d, 0.5) + dot(x + 34, y, 4 + d, 0.5); }).join(''),
  Nocturne: (r) => `<path d="M196 14a22 22 0 1 0 14 38a26 26 0 0 1-14-38z" fill="#fff" fill-opacity=".85"/>${Array.from({ length: 14 }, () => dot(10 + r() * 165, 6 + r() * 58, 0.8 + r() * 1.6, 0.4 + r() * 0.5)).join('')}`,
  Ragtime: (r) => Array.from({ length: 13 }, (_, i) => bar(8 + i * 18, i % 2 ? 14 + r() * 18 : 40 + r() * 10, i % 2 ? 9 : 14, i % 2 ? 22 : 12, i % 2 ? 0.85 : 0.5)).join(''),
  March: (r, d) => Array.from({ length: 8 + d * 2 }, (_, i) => bar(12 + i * (216 / (8 + d * 2)), i % 4 === 0 ? 18 : 30, 9, i % 4 === 0 ? 40 : 28, i % 4 === 0 ? 0.9 : 0.5)).join(''),
  Minuet: (r) => Array.from({ length: 3 }, (_, i) => line(`M${14 + i * 74} 52q${34} ${-40 - r() * 12} 68 0`, 0.8) + dot(48 + i * 74, 24 + r() * 8, 4)).join(''),
  Dance: (r) => Array.from({ length: 6 }, (_, i) => line(`M${10 + i * 38} ${i % 2 ? 24 : 50}q19 ${i % 2 ? 34 : -34} 38 ${i % 2 ? 26 : -26}`, 0.7) + dot(10 + i * 38, i % 2 ? 24 : 50, 3 + r() * 3)).join(''),
  Prelude: (r, d) => Array.from({ length: 14 + d * 3 }, (_, i) => { const step = i % 7; return dot(10 + i * (220 / (14 + d * 3)), 58 - step * 7 - r() * 3, 3.2, 0.45 + step * 0.08); }).join(''),
  Étude: (r, d) => line(Array.from({ length: 20 + d * 6 }, (_, i) => `${i ? 'L' : 'M'}${n1(8 + i * (224 / (19 + d * 6)))} ${n1(i % 2 ? 16 + r() * 18 : 40 + r() * 18)}`).join(''), 0.8, 1.8),
  Sonata: (r) => [0, 1, 2].map((i) => line(`M0 ${22 + i * 15}C${50 + r() * 30} ${4 + i * 15 + r() * 14} ${130 + r() * 30} ${42 + i * 15 - r() * 14} 240 ${20 + i * 15}`, 0.85 - i * 0.22, 3 - i * 0.6)).join(''),
  Fugue: (r) => { const tune = Array.from({ length: 5 }, () => [10 + r() * 16, r() * 14]); return [0, 1, 2].map((v) => { let x = 10 + v * 42; return tune.map(([w, y]) => { const out = bar(x, 12 + v * 19 + y / 2, w, 6, 0.9 - v * 0.2); x += w + 5; return out; }).join(''); }).join(''); },
  Invention: (r) => Array.from({ length: 9 }, (_, i) => { const y = 12 + r() * 20; return bar(10 + i * 25, y, 18, 6, 0.85) + bar(22 + i * 25, 62 - y, 18, 6, 0.45); }).join(''),
  Christmas: (r) => star(52 + r() * 20, 30, 14, 0.95) + Array.from({ length: 7 }, () => star(90 + r() * 140, 8 + r() * 56, 3 + r() * 4, 0.6)).join('') + Array.from({ length: 12 }, () => dot(r() * 240, r() * 72, 1.4, 0.6)).join(''),
  'Folk song': (r) => `<path d="M0 72V${48 + r() * 8}Q60 ${18 + r() * 12} 120 ${50}T240 ${40}V72z" fill="#fff" fill-opacity=".28"/><path d="M0 72V60Q70 ${40 + r() * 10} 150 ${60}T240 56V72z" fill="#fff" fill-opacity=".45"/>${dot(40 + r() * 150, 20, 10, 0.85)}`,
  Hymn: (r) => Array.from({ length: 5 }, (_, i) => { const x = 22 + i * 42; const top = 18 + Math.abs(2 - i) * 7; return line(`M${x} 72V${top + 16}Q${x} ${top} ${x + 14} ${top - 8 - r() * 4}Q${x + 28} ${top} ${x + 28} ${top + 16}V72`, 0.75); }).join(''),
  'Opera & ballet': (r) => [0, 1, 2, 3].map((i) => line(`M${i * 22} 0q${6 + r() * 8} 40 ${-8 - i * 3} 72`, 0.65, 4) + line(`M${240 - i * 22} 0q${-6 - r() * 8} 40 ${8 + i * 3} 72`, 0.65, 4)).join('') + dot(120, 40, 12, 0.8),
  Concerto: (r) => Array.from({ length: 24 }, (_, i) => { const t = 6 + Math.sin(i / 3.4 + r()) * 8 + Math.sin((i / 23) * Math.PI) * 34; return bar(7 + i * 9.6, 36 - t / 2, 5, t, 0.75); }).join(''),
  'Character piece': (r) => { const n = 7 + Math.floor(r() * 4); const x = 80 + r() * 90; return Array.from({ length: n }, (_, i) => `<ellipse cx="${n1(x)}" cy="16" rx="7" ry="19" fill="#fff" fill-opacity=".3" transform="rotate(${n1((360 / n) * i)} ${n1(x)} 36)"/>`).join('') + dot(x, 36, 7, 0.9); },
  Mazurka: (r, d) => MOTIFS.Dance(r, d),
  Polonaise: (r, d) => MOTIFS.March(r, d),
  Variations: (r) => Array.from({ length: 4 }, (_, i) => { const x = 34 + i * 57; return `<rect x="${x - 14}" y="22" width="28" height="28" rx="${14 - i * 4}" fill="#fff" fill-opacity="${n1(0.85 - i * 0.15)}" transform="rotate(${n1(i * 15 + r() * 8)} ${x} 36)"/>`; }).join(''),
};
/** Anything else: its notes as a little roll. */
const roll = (r, d) => Array.from({ length: 12 + d * 4 }, (_, i) => bar(8 + i * (224 / (12 + d * 4)), 10 + r() * 46, 8 + r() * 14, 5, 0.4 + r() * 0.5)).join('');
function art(kind, seed, busy = 1) {
  const draw = MOTIFS[kind] || roll;
  return `<svg viewBox="0 0 240 72" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${draw(seeded(seed), busy)}</svg>`;
}
const busyOf = (p) => Math.max(0, Math.min(3, Math.floor((p.notes || 0) / Math.max(20, p.secs || 0) / 3)));
/** The level as 1 to 4 keys, lit from the left. */
const steps = (n) => h('span.pl-level', { title: LEVELS[n] || '', role: 'img', 'aria-label': LEVELS[n] ? `Level: ${LEVELS[n]}` : null }, [1, 2, 3, 4].map((i) => h(i <= n ? 'i.on' : 'i')));

/** 4.61: a line under a piece that isn't famous, so its name isn't all there is to go on: what that kind is like. */
const SAYS = {
  Nocturne: ['Lights low. Feelings high.', 'Night music. Sigh dramatically.', 'Slow dance with your own shadow'],
  Waltz: ['ONE two three, ONE two three', 'Ballroom swirling, slightly dangerous', 'Spin until you regret it'],
  Étude: ['Gym for your fingers. Headband on.', 'Practice, disguised as music', 'One trick, until it’s yours'],
  Prelude: ['Short, sharp, straight to the point', 'An intro with no song. Very punk.', 'Over before you can mess it up'],
  Sonata: ['The full concept album', 'Drama, solo, drama, big finish', 'A story in fast bits and slow bits'],
  Ragtime: ['Left hand: oom-pah. Right hand: trouble.', 'Saloon piano. Mind the swinging doors.', 'Moustache recommended'],
  Minuet: ['Wigs on. Tiny steps.', 'The polite mosh pit of 1720'],
  March: ['Knees up! Left, right, left!', 'Stomp along. Tuba optional.'],
  Dance: ['Get up. Move. Spill something.', 'Boots on, tables back'],
  Mazurka: ['A Polish stomp in a mood', 'Folk dance, heavy heart'],
  Polonaise: ['Polish swagger, chest out', 'Strut in like you own the castle'],
  Fugue: ['One riff, then the whole band steals it', 'Everyone solos. At once. It works.'],
  Invention: ['Left hand and right hand have an argument', 'Two hands, one riff, no mercy'],
  Variations: ['One tune, many costumes', 'Same riff, wilder every time'],
  Hymn: ['Sunday best. Big warm chords.', 'Raise the roof, gently'],
  'Folk song': ['Campfire classic', 'Older than your grandma’s grandma'],
  Concerto: ['The solo that needed a whole orchestra', 'Piano versus everybody'],
  'Opera & ballet': ['Big costumes, bigger tunes', 'Somebody faints in act three'],
  Christmas: ['Sleigh bells! Knitwear!', 'Best served with pudding'],
  'Character piece': ['A tiny story, no words', 'Small song, big mood', 'One scene, all feelings'],
};
const saysOf = (p) => (SAYS[p.kind] ? SAYS[p.kind][Math.floor(seeded(p.id)() * SAYS[p.kind].length)] : '');

export function pianoLibrary() {
  let all = null; // every piece
  let failed = '';
  let q = '';
  let view = null; // null = the shelves; else { id } of an opened shelf, or { id: 'composers' | 'kinds' }
  const filters = { level: 0, len: '', kind: '', by: '' };
  let sort = 'loved';
  let limit = PAGE;
  let editing = null; // the piece being renamed
  let online = false; // the "Find online" tray is open
  let fresh = new Set(); // just came in
  let freshTimer = 0;
  let cols = 0;

  const search = h('input.pl-search', { type: 'search', placeholder: 'Name that tune. Even “wedding” will do.', 'aria-label': 'Search your songs and all sheet music', autocomplete: 'off', spellcheck: 'false' });
  const addBtn = h('button.pl-add', { type: 'button', title: 'MIDI or MusicXML files. You can also drop files or folders anywhere here.', html: `${icon('plus')}<span><b>Add files</b><small>or drop them here</small></span>`, onclick: () => addSheets() });
  const onlineBtn = h('button.btn.pl-onlinebtn', { type: 'button', 'aria-expanded': 'false', html: `${icon('globe')}<span>Find online</span>${icon('chevron', 'pl-chev')}` });
  const tray = h('div.pl-tray', { hidden: true });
  const top = h('div.pl-top', null, h('div.pl-searchrow', null, h('label.pl-searchbox', null, h('span', { html: icon('search') }), search), onlineBtn, addBtn), tray);
  const body = h('div.pl-body');
  const scroller = h('div.pl-scroll', null, h('div.pl-inner', null, top, body));

  const placeBtns = (words) =>
    PLACES.map((pl) => h('button.pl-place', { type: 'button', title: words ? `Search ${pl.name} for “${words}”` : `Open ${pl.name}`, onclick: () => findOnline(pl, words) }, h('b', null, pl.name, h('span', { html: icon('external') })), h('small', { text: pl.what })));
  const onlineBlock = (words, big = false) =>
    h(`div.pl-online${big ? '.big' : ''}`, null,
      big ? h('h2', { text: words ? `Get “${words}” from the web` : 'Get more from the web' }) : null,
      h('div.pl-places', null, placeBtns(words)),
      h('p', null, h('b', { text: 'Download the MIDI or MusicXML there and it shows up here by itself.' }), ' A PDF can’t be played: it’s only a picture.'));
  function paintTray() {
    tray.hidden = !online;
    onlineBtn.setAttribute('aria-expanded', String(online));
    tray.replaceChildren(...(online ? [onlineBlock(q.trim())] : []));
  }
  onlineBtn.onclick = () => {
    online = !online;
    paintTray();
  };

  // ---- one piece
  const start = (p) => (stopListening(), playPiece(p));
  let clicked = null; // the card Listen was pressed on (a piece can be on two shelves)
  const hear = (p, el) => {
    clicked = el || null;
    if (listeningTo() === p.id) stopListening();
    else listen(p);
  };
  /** A card shows whether it's the one playing: its picture becomes the notes going by. */
  function dress(el, id) {
    const on = listeningTo() === id;
    el.classList.toggle('hearing', on);
    const b = el.querySelector('.pl-hear');
    if (b) {
      b.setAttribute('aria-pressed', String(on));
      b.innerHTML = `${icon(on ? 'stop' : 'volume')}<span>${on ? 'Stop' : 'Listen'}</span>`;
    }
    if (on) el.querySelector('.pl-art').append(...listenView());
  }
  onListen(() => {
    for (const v of listenView()) v.remove();
    for (const el of body.querySelectorAll('.pl-card[data-id]')) if (el.querySelector('.pl-hear')) dress(el, el.dataset.id);
    if (listeningTo() && clicked && clicked.isConnected && clicked.dataset.id === listeningTo()) dress(clicked, clicked.dataset.id);
  });
  function menuFor(p, x, y) {
    showMenu(x, y, [
      { label: 'Play', icon: 'piano', onClick: () => start(p) },
      { label: listeningTo() === p.id ? 'Stop listening' : 'Listen', icon: listeningTo() === p.id ? 'stop' : 'volume', onClick: () => hear(p) },
      { label: p.fav ? 'Remove from favourites' : 'Add to favourites', icon: 'heart', onClick: () => favourite(p, !p.fav) },
      p.by ? { label: `More by ${p.by}`, icon: 'music', onClick: () => open(`by:${p.by}`) } : null,
      p.added ? '-' : null,
      p.added ? { label: 'Rename', icon: 'edit', onClick: () => startRename(p) } : null,
      p.added ? { label: 'Delete', icon: 'trash', danger: true, onClick: () => askDelete(p) } : null,
    ]);
  }
  function startRename(p) {
    editing = p.id;
    render();
    const f = body.querySelector('.pl-rename input');
    if (f) {
      f.focus();
      f.select();
      f.closest('.pl-card').scrollIntoView({ block: 'nearest' });
    }
  }
  async function askDelete(p) {
    if (!(await confirmDialog({ title: `Delete “${p.title}”?`, message: 'It’s taken out of your sheet music, with its favourite and best score. The file you brought in isn’t touched.', confirm: 'Delete', danger: true }))) return;
    try {
      await removePiece(p);
    } catch (err) {
      toast({ title: 'Couldn’t delete it', message: err.message, kind: 'err' });
    }
  }
  function renameCard(p) {
    const title = h('input.input', { value: p.title, 'aria-label': 'Title', maxlength: '200' });
    const by = h('input.input', { value: p.by || '', placeholder: 'Composer', 'aria-label': 'Composer', maxlength: '120' });
    const done = () => {
      editing = null;
      render();
    };
    const form = h('form.pl-rename', null, title, by, h('div', null, h('button.btn.small.primary', { type: 'submit', text: 'Save' }), h('button.btn.small.ghost', { type: 'button', text: 'Cancel', onclick: done })));
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!title.value.trim()) return title.focus();
      editing = null;
      try {
        await rename(p, { title: title.value.trim(), by: by.value.trim() });
      } catch (err) {
        toast({ title: 'Couldn’t rename it', message: err.message, kind: 'err' });
      }
      render();
    };
    form.onkeydown = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      done();
    };
    return h('article.pl-card.editing', { dataset: { id: p.id }, style: { '--h': String(hueOf(p.key)) } }, form);
  }
  // cards already made are used again while nothing on them has changed (building them is the slow part)
  const made = new WeakMap(); // piece -> its cards, one for each place it's shown
  let taken = new Map(); // how many of them this drawing has used
  function card(p) {
    if (editing === p.id) return renameCard(p);
    const sig = JSON.stringify([fresh.has(p.id), !!p.fav, bestOf(p), p.title, p.by, p.kind, p.level, p.secs, p.know, p.key]);
    const n = taken.get(p) || 0;
    taken.set(p, n + 1);
    if (!made.has(p)) made.set(p, []);
    const kept = made.get(p)[n];
    if (kept && kept.sig === sig) {
      if (listeningTo() === p.id || kept.el.classList.contains('hearing')) dress(kept.el, p.id);
      return kept.el;
    }
    const best = Math.round(Math.min(1, bestOf(p)) * 100);
    const len = fmtDuration(p.secs);
    const label = [p.title, p.by && `by ${p.by}`, p.kind, LEVELS[p.level], keyText(p.key), len, best && `best ${best} per cent`].filter(Boolean).join(', ');
    const el = h(`article.pl-card${fresh.has(p.id) ? '.fresh' : ''}`, { dataset: { id: p.id }, style: { '--h': String(hueOf(p.key)) } },
      h('button.pl-hit', { type: 'button', 'aria-label': `Play ${label}`, title: `${p.title}${p.by ? `\n${p.by}` : ''}`, onclick: () => start(p) }),
      h('div.pl-art', null, h('span', { html: art(p.kind, p.id, busyOf(p)) }), h('em', { text: keyText(p.key) })),
      h('div.pl-text', null, h('b', { text: p.title }), h('small', { text: p.by || (p.kind && p.kind !== 'Other' ? p.kind : 'Sheet music') }), h(`span.pl-know${p.know ? '.hit' : ''}`, { text: p.know || saysOf(p), title: p.know || saysOf(p) || null })),
      h('div.pl-foot', null, steps(p.level), h('span.pl-len', { text: len }), h('span.grow'), best ? h('span.pl-ring', { title: `Your best: ${best}%`, style: { '--v': String(best) } }, h('i', { text: String(best) })) : null),
      h('button.pl-hear', { type: 'button', 'aria-label': `Listen to ${p.title}`, onclick: () => hear(p, el) }),
      h('button.pl-fav', { type: 'button', 'aria-pressed': String(!!p.fav), 'aria-label': p.fav ? `Remove ${p.title} from favourites` : `Add ${p.title} to favourites`, html: icon('heart', p.fav ? 'fill' : ''), onclick: () => favourite(p, !p.fav) }),
      h('button.pl-more', { type: 'button', 'aria-label': `More for ${p.title}`, title: 'More', html: icon('more'), onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); menuFor(p, r.left, r.bottom + 4); } }));
    el.oncontextmenu = (e) => {
      e.preventDefault();
      menuFor(p, e.clientX, e.clientY);
    };
    dress(el, p.id);
    made.get(p)[n] = { el, sig };
    return el;
  }

  // ---- your songs, written out for the piano
  const playable = (s) => {
    const m = songModes(s);
    return !m.noAudio && (m.lead || m.rhythm || m.bass || m.words);
  };
  // the list, its A to Z order and each name made plain are kept: working them out on every letter was slow
  let kept = null; // { from, size, list, az }
  const names = new WeakMap();
  function songs() {
    const from = state.songs;
    if (!kept || kept.from !== from || kept.size !== (from && from.size)) kept = { from, size: from && from.size, list: [...((from && from.values()) || [])].filter(playable), az: null };
    return kept.list;
  }
  function plainOf(s) {
    let n = names.get(s);
    if (!n || n.title !== s.title || n.artist !== s.artist) names.set(s, (n = { title: s.title, artist: s.artist, start: plain(s.title), text: plain(`${s.title} ${s.artist}`) }));
    return n;
  }
  /** Your songs with all the words: titles starting with them first, then A to Z. */
  function findSongs(words) {
    const list = songs();
    kept.az = kept.az || [...list].sort((a, b) => byName(a.title, b.title));
    const lead = words.join(' ');
    const first = [];
    const rest = [];
    for (const s of kept.az) {
      const n = plainOf(s);
      if (words.every((w) => n.text.includes(w))) (n.start.startsWith(lead) ? first : rest).push(s);
    }
    return first.concat(rest);
  }
  const songTile = (s) =>
    h('button.pl-song', { type: 'button', title: `Play ${s.title} on piano`, style: { '--h': String(Math.floor(seeded(s.artist || s.title)() * 360)) }, onclick: () => runMode(s.id, 'piano') },
      h('span.pl-disc', { html: icon('piano') }),
      h('span', null, h('b', { text: s.title }), h('small', { text: s.artist || '' })));

  // ---- shelves
  function shelfOf(id) {
    const at = id.indexOf(':');
    if (at > 0) {
      const v = id.slice(at + 1);
      return id.startsWith('by:') ? { title: v, list: all.filter((p) => p.by === v) } : { title: v, list: all.filter((p) => p.kind === v) };
    }
    if (id === 'recent') return { title: 'Carry on, wayward pianist', list: all.filter((p) => p.at).sort((a, b) => b.at - a.at) };
    if (id === 'know') {
      const seen = new Set(); // (one of each: the easier copies are on the other shelves)
      return { title: 'The greatest hits', say: '300 years of bangers. You know more of these than you think.', list: all.filter((p) => p.know && p.kind !== 'Christmas' && !seen.has(p.know) && seen.add(p.know)) };
    }
    if (id === 'fav') return { title: 'The chosen ones', say: 'Your favourites', list: all.filter((p) => p.fav) };
    if (id === 'yours') return { title: 'Your stash', say: 'Sheet music you brought in', list: all.filter((p) => p.added) };
    if (id === 'xmas') return { title: 'Sleigh the crowd', say: 'Christmas songs. Learn one now, be unbearable by the 25th.', list: all.filter((p) => p.kind === 'Christmas') };
    if (/^l[1-4]$/.test(id)) return { ...STAGES[Number(id[1])], list: all.filter((p) => p.level === Number(id[1])) };
    return { title: 'The whole back catalogue', list: all };
  }
  function open(id) {
    view = { id };
    q = search.value = '';
    Object.assign(filters, { level: 0, len: '', kind: '', by: '' });
    sort = 'loved';
    limit = PAGE;
    online = false;
    paintTray();
    render();
    scroller.scrollTop = 0;
    const back = body.querySelector('.pl-back');
    if (back) back.focus({ preventScroll: true });
  }
  function home() {
    view = null;
    q = search.value = '';
    render();
    scroller.scrollTop = 0;
  }

  const head = (title, count, onAll, say = '') => h('div.pl-head', null, h('h2', { text: title }), say ? h('span.pl-say', { text: say }) : null, count != null ? h('span.pl-count', { text: String(count) }) : null, h('span.grow'), onAll ? h('button.pl-all', { type: 'button', 'aria-label': `See all of ${title}`, html: `<span>See all</span>${icon('chevronRight')}`, onclick: onAll }) : null);
  /** One row of cards: as many as fit. */
  function shelf(id, extra = '', rows = 1) {
    const { title, say, list } = shelfOf(id);
    if (!list.length) return null;
    return h(`section.pl-shelf${extra}`, { dataset: { shelf: id } }, head(title, id === 'recent' ? null : list.length, id !== 'recent' && list.length > cols * rows ? () => open(id) : null, say), h('div.pl-row', null, list.slice(0, cols * rows).map(card)));
  }
  const groups = (field) => {
    const m = new Map();
    for (const p of all) if (p[field]) m.set(p[field], (m.get(p[field]) || 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1] || byName(a[0], b[0]));
  };
  const composerTile = ([name, n]) => h('button.pl-tile.who', { type: 'button', style: { '--h': String(Math.floor(seeded(name)() * 360)) }, onclick: () => open(`by:${name}`) }, h('b', { text: name }), h('small', { text: `${n} ${n === 1 ? 'piece' : 'pieces'}` }));
  const kindTile = ([name, n], i) => h('button.pl-tile.kind', { type: 'button', style: { '--h': String((i * 47 + 200) % 360) }, onclick: () => open(`kind:${name}`) }, h('span', { html: art(name, name, 1) }), h('b', { text: name }), h('small', { text: String(n) }));
  function tiles(title, id, list, make, say) {
    if (!list.length) return null;
    const show = Math.max(2, cols) * 2;
    return h('section.pl-shelf', null, head(title, list.length, list.length > show ? () => open(id) : null, say), h('div.pl-tiles', null, list.slice(0, show).map(make)));
  }

  function paintHome() {
    const out = [];
    const yoursNone = !all.some((p) => p.added);
    out.push(shelf('recent'), shelf('know', '', 2));
    if (xmasNow()) out.push(shelf('xmas', '.xmas'));
    out.push(shelf('fav'), shelf('yours'));
    const played = songs().filter((s) => s.user && s.user.lastPlayed).sort((a, b) => b.user.lastPlayed - a.user.lastPlayed);
    out.push(shelf('l1'), shelf('l2'), shelf('l3'), shelf('l4'));
    if (!xmasNow()) out.push(shelf('xmas'));
    out.push(tiles('The original rock stars', 'composers', groups('by'), composerTile, 'Composers. Big hair, bigger egos.'));
    out.push(tiles('Pick your poison', 'kinds', groups('kind').filter(([k]) => k !== 'Other'), kindTile, 'By kind of music'));
    // your songs sit near the top once you've played some
    const songShelf = h('section.pl-shelf', null, head('Your songs, unplugged', null, null),
      played.length ? h('div.pl-songs', null, played.slice(0, Math.max(2, cols)).map(songTile)) : null,
      h('p.pl-hint', { text: 'Any song you own becomes a piano part, made from its guitar, bass and singing. Yes, even the metal ones. Search for it above.' }));
    const first = out.filter(Boolean);
    first.splice(played.length ? Math.min(first.length, 1) : first.length, 0, songShelf);
    first.push(h('div.pl-foot-all', null, all.length ? h('button.btn', { type: 'button', html: `${icon('list')}<span></span>`, onclick: () => open('all') }) : null, yoursNone ? h('span.pl-hint', { text: 'Your own sheet music gets its own shelf: your stash.' }) : null));
    const btn = first[first.length - 1].querySelector('.btn span');
    if (btn) btn.textContent = `All ${all.length} pieces`;
    return first;
  }

  // ---- long lists: filters, sorting, a few at a time
  const STAGES = [null, { title: 'Soundcheck', say: 'First steps. Ten thumbs welcome.' }, { title: 'Opening act', say: 'Easy. Sounds harder than it is.' }, { title: 'Headliner', say: 'Medium. Some sweat.' }, { title: 'Face melters', say: 'Hard. Sign the waiver.' }];
  const LENGTHS = [['short', 'Under 2 min', (s) => s < 120], ['mid', '2 to 5 min', (s) => s >= 120 && s <= 300], ['long', 'Over 5 min', (s) => s > 300]];
  const filtering = () => filters.level || filters.len || filters.kind || filters.by;
  function filtered(list) {
    const len = LENGTHS.find((x) => x[0] === filters.len);
    const out = list.filter((p) => (!filters.level || p.level === filters.level) && (!len || len[2](p.secs || 0)) && (!filters.kind || p.kind === filters.kind) && (!filters.by || p.by === filters.by));
    if (sort === 'easy') out.sort((a, b) => a.level - b.level || (a.notes || 0) / (a.secs || 1) - (b.notes || 0) / (b.secs || 1));
    else if (sort === 'short') out.sort((a, b) => (a.secs || 0) - (b.secs || 0));
    else if (sort === 'az') out.sort((a, b) => byName(a.title, b.title));
    return out;
  }
  function chips(list) {
    const again = () => {
      limit = PAGE;
      render();
    };
    const chip = (text, on, click, extra) => h('button.chip', { type: 'button', 'aria-pressed': String(on), dataset: { f: text }, onclick: () => { click(); again(); } }, extra || null, h('span', { text }));
    const pick = (key, label, field) => {
      const names = [...new Set(list.map((p) => p[field]).filter(Boolean))].sort(byName);
      if (names.length < 2 && !filters[key]) return null;
      const s = h('select.pl-pick', { 'aria-label': label, dataset: { f: key, on: String(!!filters[key]) } }, h('option', { value: '', text: label }), names.map((n) => h('option', { value: n, text: n, selected: filters[key] === n })));
      s.onchange = () => {
        filters[key] = s.value;
        again();
      };
      return s;
    };
    const order = h('select.pl-pick', { 'aria-label': 'Sort by', dataset: { f: 'sort' } }, [['loved', 'Best loved'], ['easy', 'Easiest'], ['short', 'Shortest'], ['az', 'A to Z']].map(([v, t]) => h('option', { value: v, text: t, selected: sort === v })));
    order.onchange = () => {
      sort = order.value;
      again();
    };
    return h('div.pl-filters', { role: 'group', 'aria-label': 'Narrow the list' },
      [1, 2, 3, 4].map((n) => chip(LEVELS[n], filters.level === n, () => (filters.level = filters.level === n ? 0 : n), steps(n))),
      h('span.pl-sep'),
      LENGTHS.map(([id, t]) => chip(t, filters.len === id, () => (filters.len = filters.len === id ? '' : id))),
      h('span.pl-sep'),
      pick('kind', 'Any kind', 'kind'),
      pick('by', 'Any composer', 'by'),
      filtering() ? chip('Clear', false, () => Object.assign(filters, { level: 0, len: '', kind: '', by: '' }), h('span', { html: icon('x') })) : null,
      h('span.grow'), order);
  }
  const grid = (list) => {
    const g = h('div.pl-grid', null, list.slice(0, limit).map(card));
    if (list.length <= limit) return [g];
    const more = h('button.btn.pl-moreof', { type: 'button', text: `Show more (${list.length - limit} to go)`, onclick: () => grow() });
    watcher.disconnect();
    watcher.observe(more);
    return [g, more];
  };
  let current = [];
  function grow() {
    const g = body.querySelector('.pl-grid');
    const more = body.querySelector('.pl-moreof');
    if (!g || !more) return;
    g.append(...current.slice(limit, limit + PAGE).map(card));
    limit += PAGE;
    if (current.length <= limit) more.remove();
    else {
      more.textContent = `Show more (${current.length - limit} to go)`;
      watcher.unobserve(more);
      watcher.observe(more);
    }
  }
  const watcher = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && grow(), { root: scroller, rootMargin: '600px' });

  function paintView() {
    const back = h('button.btn.small.ghost.pl-back', { type: 'button', html: `${icon('back')}<span>All shelves</span>`, onclick: home });
    if (view.id === 'composers') return [h('div.pl-head.big', null, back, h('h2', { text: 'Composers' })), h('div.pl-tiles', null, groups('by').sort((a, b) => byName(a[0], b[0])).map(composerTile))];
    if (view.id === 'kinds') return [h('div.pl-head.big', null, back, h('h2', { text: 'Kinds' })), h('div.pl-tiles', null, groups('kind').map(kindTile))];
    const { title, say, list } = shelfOf(view.id);
    current = filtered([...list]);
    return [
      h('div.pl-head.big', null, back, h('h2', { text: title }), say ? h('span.pl-say', { text: say }) : null, h('span.pl-count', { text: String(current.length) })),
      chips(list),
      ...(current.length ? grid(current) : [h('p.pl-hint', { text: filtering() ? 'Tumbleweed. Take a filter off.' : 'Nothing on this shelf yet.' })]),
    ];
  }

  function paintSearch() {
    const words = plain(q).split(/\s+/).filter(Boolean);
    const found = matching(all, q);
    current = filtered([...found]);
    const mine = findSongs(words);
    const out = [];
    if (!found.length && !mine.length) {
      out.push(h('div.pl-none', null, h('h2', { text: `No “${q.trim()}” in the crates` }), h('p.pl-hint', { text: 'Send the roadies online for it: your words are already filled in.' }), onlineBlock(q.trim()), h('button.btn', { type: 'button', html: `${icon('plus')}<span>Add files</span>`, onclick: () => addSheets() })));
      return out;
    }
    if (mine.length) out.push(h('section.pl-shelf', null, head('Your songs, as piano parts', mine.length, null), h('div.pl-songs', null, mine.slice(0, Math.max(3, cols * 2)).map(songTile))));
    if (found.length) {
      out.push(h('section.pl-shelf', null, head('Sheet music', current.length, null), chips(found), ...(current.length ? grid(current) : [h('p.pl-hint', { text: 'Tumbleweed. Take a filter off.' })])));
      out.push(onlineBlock(q.trim(), true));
    } else out.unshift(onlineBlock(q.trim(), true));
    return out;
  }

  // typing: the letter shows first, the results straight after (several letters in one frame draw once)
  let frame = 0;
  let later = 0;
  function soon() {
    if (frame || later) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      later = setTimeout(render);
    });
  }
  function render() {
    cancelAnimationFrame(frame);
    clearTimeout(later);
    frame = later = 0;
    if (!body.isConnected || !scroller.offsetParent) return; // drawn when the page shows
    // a list drawn again keeps the keyboard where it was
    const a = document.activeElement;
    const held = a && body.contains(a) ? { id: a.closest('[data-id]') && a.closest('[data-id]').dataset.id, cls: a.classList[0], f: a.dataset.f } : null;
    cols = columns();
    watcher.disconnect();
    taken = new Map();
    const out = [];
    if (!all) out.push(h('p.pl-hint', { text: failed || 'Opening the sheet music…' }), failed ? h('button.btn', { type: 'button', text: 'Try again', onclick: () => load() }) : null);
    else {
      const came = all.filter((p) => fresh.has(p.id));
      if (came.length) out.push(h('section.pl-shelf.came', null, head('Fresh off the tour bus', null, null), h('div.pl-row', null, came.slice(0, cols).map(card))));
      out.push(...(q.trim() ? paintSearch() : view ? paintView() : paintHome()));
    }
    body.replaceChildren(...out.filter(Boolean));
    if (held) {
      const again = held.f ? body.querySelector(`[data-f="${CSS.escape(held.f)}"]`) : held.id ? body.querySelector(`[data-id="${CSS.escape(held.id)}"] .${held.cls}`) : null;
      if (again) again.focus({ preventScroll: true });
    }
  }
  /** How many cards fit in one row. */
  const columns = () => Math.max(2, Math.floor(((body.clientWidth || 1000) + 14) / (206 + 14)));
  new ResizeObserver(() => {
    if (body.clientWidth && columns() !== cols && editing == null) render();
  }).observe(body);

  search.oninput = () => {
    q = search.value;
    limit = PAGE;
    scroller.scrollTop = 0;
    if (online) paintTray();
    soon();
  };
  search.onkeydown = (e) => {
    if (e.key === 'Escape' && search.value) {
      e.stopPropagation();
      e.preventDefault();
      search.value = '';
      search.oninput();
    } else if (e.key === 'Enter') {
      if (frame || later) render(); // the results for what's typed, not the ones before
      const first = body.querySelector('.pl-grid .pl-hit, .pl-song');
      if (first) first.focus();
    }
  };
  // Space presses the button you're on, not the song's play
  scroller.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && e.target.tagName === 'BUTTON') e.stopPropagation();
  });

  async function load() {
    try {
      all = await pieces();
      failed = '';
    } catch (err) {
      failed = `Couldn’t open the sheet music. ${err.message || ''}`;
    }
    render();
  }
  onPieces(async () => {
    const had = all && new Set(all.map((p) => p.id));
    try {
      all = await pieces();
    } catch (_) {
      return;
    }
    const came = had ? all.filter((p) => p.added && !had.has(p.id)) : [];
    if (came.length) {
      for (const p of came) fresh.add(p.id);
      clearTimeout(freshTimer);
      freshTimer = setTimeout(() => {
        fresh = new Set();
        render();
      }, 12000);
      render();
      if (scroller.offsetParent) scroller.scrollTop = 0;
    } else render();
  });

  return {
    el: scroller,
    /** The page is showing: draw (or draw again what changed while it was away). */
    show() {
      kept = null;
      if (!all) load();
      render();
    },
    songsChanged() {
      kept = null;
      if (editing == null) soon();
    },
  };
}
