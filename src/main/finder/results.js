'use strict';
/**
 * 4.25: reading the song site's page the player is looking at (only that page, after a search
 * the player asked for), and what it says about the wanted song.
 *
 * The site's markup isn't known for sure (it changes), so the page reader is careful: it looks
 * for the visible table whose headings include Artist and Title, finds the other columns by
 * their headings, and treats anything it can't read as "nothing there". The empty page says
 * "No matching CDLC".
 */
const { norm } = require('../services/officiallist');

/**
 * Run in the page. mode 'results': the search results; mode 'updates': the Updated CDLC list
 * (only when that tab is the one on screen). Returns { empty, rows, sig, on }.
 */
const readPage = (mode) => `((mode) => {
  const vis = (el) => { if (!el || !el.getClientRects().length) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
  const txt = (el) => (el ? (el.innerText || el.textContent || '') : '').replace(/\\s+/g, ' ').trim();
  const BADGE = /^(update|updated|official|official dlc|new|hot|cdlc|dlc)$/i;
  // a cell's words without its little badges ("Update", "Official")
  const clean = (cell) => {
    if (!cell) return '';
    const c = cell.cloneNode(true);
    for (const b of c.querySelectorAll('*')) if (!b.children.length && BADGE.test(txt(b))) b.remove();
    // (a song really called "New" or "Update" keeps its name: only take badges off other words)
    return txt(c) || txt(cell);
  };
  const bodyText = document.body ? document.body.innerText || '' : '';
  const out = { empty: /no matching cdlc/i.test(bodyText), rows: [], on: true, url: location.href };
  // 4.26: is what's on screen new since Enter? (markPage tags the rows and the empty message before
  // each search; rows or a message the site drew afterwards have no tag)
  const SEEN = 'data-sh-seen';
  out.emptyFresh = false;
  if (out.empty && document.body) {
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (el && /no matching cdlc/i.test(n.nodeValue) && vis(el) && !el.hasAttribute(SEEN)) { out.emptyFresh = true; break; }
    }
  }
  // what the site's search box holds now (the first one you can see; null: no box)
  out.box = null;
  for (const el of document.querySelectorAll('input[type=search], input[placeholder*="search" i], input[aria-label*="search" i], input[name*="search" i], input[id*="search" i], input[name=q]')) {
    if (vis(el)) { out.box = String(el.value || '').slice(0, 300); break; }
  }
  let freshRows = 0;
  if (mode === 'updates') {
    // the Updated CDLC tab must be the one showing
    const tabs = [...document.querySelectorAll('a, button, [role=tab], li, span, div')].filter((el) => /^updated cdlc$/i.test(txt(el)) && vis(el));
    const active = (el) => { for (let e = el, i = 0; e && i < 3; e = e.parentElement, i++) { if (e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-current') || /(^|[\\s-])(active|selected|current|is-active)([\\s-]|$)/i.test(e.className || '')) return true; } return false; };
    out.on = /updat/i.test(location.pathname + location.hash + location.search) || tabs.some(active);
    if (!out.on) return { on: false, rows: [], sig: 'off' };
  }
  const grids = [];
  for (const t of document.querySelectorAll('table')) {
    if (!vis(t)) continue;
    const head = (t.tHead && t.tHead.rows[0]) || t.rows[0];
    if (!head) continue;
    const body = t.tBodies.length ? [...t.tBodies].flatMap((b) => [...b.rows]) : [...t.rows];
    grids.push({ heads: [...head.cells].map((c) => txt(c).toLowerCase()), rows: body.filter((r) => r !== head && vis(r)).map((r) => [...r.cells]), el: t });
  }
  for (const g of document.querySelectorAll('[role=table], [role=grid]')) {
    if (!vis(g)) continue;
    const heads = [...g.querySelectorAll('[role=columnheader]')].map((c) => txt(c).toLowerCase());
    const rows = [...g.querySelectorAll('[role=row]')].filter(vis).map((r) => [...r.querySelectorAll('[role=cell], [role=gridcell]')]).filter((c) => c.length);
    grids.push({ heads, rows, el: g });
  }
  for (const g of grids) {
    const col = (re) => g.heads.findIndex((h) => re.test(h));
    const ia = col(/^artist/), it = col(/^(song|title|name)\\b/);
    if (ia < 0 || it < 0) continue;
    const ial = col(/^album/), icr = col(/^(creator|author|charter|uploader|by)\\b/), iv = col(/^(version|ver)\\b/), iu = col(/^(updated|last updated|update date|date)\\b/);
    for (const cells of g.rows.slice(0, 200)) {
      if (cells.length <= Math.max(ia, it)) continue; // a row across the whole table ("No matching CDLC")
      const row = cells[0].closest('tr, [role=row]') || cells[0].parentElement;
      const artist = clean(cells[ia]), title = clean(cells[it]);
      if (!artist && !title) continue;
      const creator = icr >= 0 && cells[icr] ? txt(cells[icr]) : '';
      // official DLC: an "Official" badge, made by Ubisoft, or a shop button where a download would be
      const els = [...row.querySelectorAll('*')];
      const badge = els.some((e) => (!e.children.length && /^official( dlc)?$/i.test(txt(e))) || /(^|[\\s_-])official([\\s_-]|$)/i.test(typeof e.className === 'string' ? e.className : ''));
      const cart = els.some((e) => /(^|[\\s_-])(cart|buy|shop|store)([\\s_-]|$)/i.test(typeof e.className === 'string' ? e.className : '') || (/^(a|button)$/i.test(e.tagName) && (/add to cart|buy|in store/i.test(txt(e)) || /store\\.(steampowered|ubi(soft)?)\\.com/i.test(e.getAttribute('href') || ''))));
      const dl = els.some((e) => /^(a|button)$/i.test(e.tagName) && (/download/i.test(txt(e) + ' ' + (e.getAttribute('title') || '') + ' ' + (e.getAttribute('aria-label') || '') + ' ' + (e.className || '')) || e.hasAttribute('download')));
      const r = { artist: artist.slice(0, 200), title: title.slice(0, 200), official: badge || /^ubisoft\\b/i.test(creator) || (cart && !dl) };
      if (ial >= 0 && cells[ial]) r.album = clean(cells[ial]).slice(0, 200);
      if (creator) r.creator = creator.slice(0, 100);
      if (iv >= 0 && cells[iv]) r.version = txt(cells[iv]).slice(0, 40);
      if (iu >= 0 && cells[iu]) r.updated = txt(cells[iu]).slice(0, 60);
      out.rows.push(r);
      if (row && !row.hasAttribute(SEEN)) freshRows++;
    }
    if (out.rows.length) break;
  }
  out.fresh = (out.rows.length ? freshRows > 0 : false) || out.emptyFresh;
  // 4.75: still loading (only ever makes the finder wait longer), and a list that goes on past this page
  out.busy = [...document.querySelectorAll('[aria-busy=true], [role=progressbar], [class*="spinner" i], [class*="loading" i], [class*="processing" i]')].slice(0, 40).some(vis);
  const count = /showing\\s+[\\d,.]+\\s*(?:to|-|–)\\s*([\\d,.]+)\\s+of\\s+([\\d,.]+)/i.exec(bodyText);
  const num = (x) => Number(String(x).replace(/[^\\d]/g, ''));
  out.more = count ? num(count[1]) < num(count[2]) : [10, 15, 20, 25, 50, 100, 200].includes(out.rows.length);
  out.sig = JSON.stringify([out.empty, out.rows.map((r) => r.artist + '|' + r.title + '|' + (r.version || ''))]);
  return out;
})(${JSON.stringify(mode)})`;

/**
 * 4.26: run in the page just before a search's Enter: tags every row and the "No matching CDLC"
 * message on screen, so a reading afterwards can tell the new results from the old page.
 * Returns true once tagged.
 */
const markPage = () => `(() => {
  for (const el of document.querySelectorAll('tr, [role=row]')) el.setAttribute('data-sh-seen', '1');
  if (document.body) {
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.parentElement && /no matching cdlc/i.test(n.nodeValue)) n.parentElement.setAttribute('data-sh-seen', '1');
  }
  return true;
})()`;

const STEADY = 1000; // results count once they have held still this long
// 4.75: "nothing" has to hold still longer than rows do: a slow page shows its empty message first
const EMPTY_STEADY = 2500;
const BUSY_STEADY = 6000; // …and longer still while the page says it is loading

/**
 * 4.26: decides when a search's own results are on screen. Fed every reading after Enter.
 * A reading only counts once there is evidence the site answered THIS search: rows or a "No
 * matching CDLC" drawn since Enter (untagged), or the page changed since Enter. The old page,
 * however still it sits, never counts (that read a slow site's previous "No matching CDLC" as
 * this song's answer, and marked song after song Not available). A box holding other words is
 * someone else's search; an address naming an earlier search (others: what was typed before) and
 * not this one is that search's late answer.
 *   see(reading, now) → true once settled; rows() → the rows, or null when it couldn't tell.
 */
function settler({ before = null, text = '', marked = true, others = [] } = {}) {
  let lastSig = null;
  let since = 0;
  let evidence = false;
  let last = null;
  let done = false;
  // the page's address naming an earlier search (and not this one): that search's late answer
  const words = (x) => ` ${String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  const mine = words(text);
  const earlier = others.map(words).filter((o) => o.trim() && o !== mine);
  const addressOf = (url) => {
    try {
      const u = new URL(url);
      return words(decodeURIComponent(`${u.pathname} ${u.search} ${u.hash}`.replace(/\+/g, ' ')));
    } catch (_) {
      return '';
    }
  };
  const ours = (r) => {
    if (r.box != null && String(r.box).trim() && text && norm(r.box) !== norm(text)) return false;
    const at = r.url ? addressOf(r.url) : '';
    return !(at && !at.includes(mine) && earlier.some((o) => at.includes(o)));
  };
  return {
    see(r, now = Date.now()) {
      if (!r || !Array.isArray(r.rows)) return false;
      if (!ours(r)) {
        last = null;
        lastSig = null;
        return false;
      }
      if ((marked && r.fresh) || (before != null && r.sig !== before)) evidence = true;
      last = r;
      // (held still counts from when the new page showed: the same words drawn afresh start the clock again)
      const key = `${r.sig}|${marked && r.fresh ? 'new' : 'old'}`;
      if (key !== lastSig) {
        lastSig = key;
        since = now;
        return false;
      }
      const hold = r.rows.length ? STEADY : r.busy ? BUSY_STEADY : EMPTY_STEADY;
      done = evidence && (r.rows.length > 0 || !!r.empty) && now - since >= hold;
      return done;
    },
    /** The rows to judge (empty for "No matching CDLC"), or null: nothing showed that is surely this search's. */
    rows() {
      if (!evidence || !last) return null;
      if (last.rows.length) return last.rows;
      return last.empty && done ? [] : null; // ("none" only from a message that held still)
    },
    /** 4.75: the list goes on past what the page shows. */
    get more() {
      return !!(last && last.more);
    },
    get evidence() {
      return evidence;
    },
  };
}

/**
 * Run in the page: clicks the visible thing whose words are exactly these ("Updated CDLC"),
 * the innermost one. Returns whether there was one.
 */
const clickText = (words) => `((words) => {
  const vis = (el) => { if (!el.getClientRects().length) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none'; };
  const want = words.toLowerCase();
  const all = [...document.querySelectorAll('a, button, [role=tab], [role=button], li, span, div, label')].filter((el) => (el.innerText || '').replace(/\\s+/g, ' ').trim().toLowerCase() === want && vis(el));
  const inner = all.filter((el) => !all.some((o) => o !== el && el.contains(o)));
  const el = inner.find((e) => /^(a|button)$/i.test(e.tagName) || e.getAttribute('role')) || inner[0];
  if (!el) return false;
  el.scrollIntoView({ block: 'center' });
  el.click();
  return true;
})(${JSON.stringify(words)})`;

/**
 * 4.75: names as people type them. MusicBrainz writes "Don’t Stop Believin’" and "blink‐182" with its own
 * apostrophes and hyphens; people on the song site type ' and -. The site looks for every word as it is
 * spelled, so those songs were "not there". Also: marks at the end of a word (Mrs. / Mrs) come off.
 */
function tidy(s) {
  return String(s || '')
    .normalize('NFC')
    .replace(/[‘’‚‛`´′ʼ]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/…/g, ' ')
    .replace(/["()[\]{}]/g, ' ')
    .replace(/[.,!?:;']+(?=\s|$)/g, ' ')
    .replace(/(^|\s)['.,!?:;]+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A title without the extras the site's search trips over: "(Live)", "- Remastered 2011", "feat. …". */
function plainTitle(t) {
  const whole = String(t || '');
  const bare = whole
    .replace(/\s*[([].*?[)\]]/g, ' ')
    .replace(/\s+[-–—]\s+.*$/, ' ')
    .replace(/\s(feat\.?|ft\.?|featuring)\s.*$/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return bare || whole.replace(/[()[\]]/g, ' ').replace(/\s+/g, ' ').trim(); // (a title that is all brackets keeps its words)
}
const plainArtist = (a) => String(a || '').replace(/\s*[([]?\b(feat\.?|ft\.?|featuring)\s.*$/i, '').trim();

const JOINERS = /^(and|n|&|\+|the)$/i; // written in many ways, or left out
const NUMERAL = /^(part|pt|[ivx]+|\d{1,2})$/i;

/** The words to compare names by: no case, accents, apostrophes, "the" or "and". */
function tokens(s) {
  const all = tidy(s)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/'/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const some = all.filter((w) => !JOINERS.test(w));
  return some.length ? some : all;
}
/** Is the shorter name a run of whole words of the longer one? ("Tom Petty" in "Tom Petty and the Heartbreakers"; not "Queen" in "Queens of the Stone Age".) */
function within(a, b) {
  const [s, l] = a.join('').length <= b.join('').length ? [a.join(''), b] : [b.join(''), a];
  if (!s) return false;
  for (let i = 0; i < l.length; i++) {
    let run = '';
    for (let j = i; j < l.length && run.length < s.length; j++) {
      run += l[j];
      if (run === s) return true;
    }
  }
  return false;
}
/** How alike two words-run-together are, 0 to 1 (pairs of letters in common): catches typing slips. */
function alike(a, b) {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const pairs = new Map();
  for (let i = 0; i < a.length - 1; i++) pairs.set(a.slice(i, i + 2), (pairs.get(a.slice(i, i + 2)) || 0) + 1);
  let both = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const n = pairs.get(b.slice(i, i + 2)) || 0;
    if (n) both++, pairs.set(b.slice(i, i + 2), n - 1);
  }
  return (2 * both) / (a.length + b.length - 2);
}

function sameArtist(want, row) {
  if (!want.artist) return true;
  const a = tokens(plainArtist(want.artist));
  const b = tokens(row.artist);
  if (!a.length || !b.length) return false;
  const [x, y] = [a.join(''), b.join('')];
  return within(a, b) || (Math.min(x.length, y.length) >= 6 && alike(x, y) >= 0.8);
}

const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, one: 1, two: 2, three: 3, four: 4 };
/** "Part 2", "(Part II)", "Pt. 2" → 2; 0 when it has none. */
function partOf(t) {
  const m = /\b(?:part|pt)\b\.?\s*(\d+|[ivx]+|one|two|three|four)\b/i.exec(tidy(t));
  return m ? Number(m[1]) || ROMAN[m[1].toLowerCase()] || 0 : 0;
}
const noPart = (t) => tidy(t).replace(/\b(?:part|pt)\b\.?\s*(\d+|[ivx]+|one|two|three|four)\b/gi, ' ');

/** How sure it is that two titles are one song: 2 the same, 1 close (the player should look), 0 no. */
function titleMatch(want, row) {
  if (!want) return 2;
  const [a, b] = [tokens(noPart(plainTitle(want))), tokens(noPart(plainTitle(row)))];
  const [x, y] = [a.join(''), b.join('')];
  if (!x || !y) return 0;
  const full = tokens(noPart(want)).join('') === tokens(noPart(row)).join('');
  const parts = partOf(want) === partOf(row);
  if (x === y || full) return parts ? 2 : 1;
  const short = a.length <= b.length ? a : b;
  if (within(a, b)) return parts && short.length >= 2 && short.join('').length >= 6 ? 2 : 1;
  return Math.min(x.length, y.length) >= 5 && alike(x, y) >= 0.72 ? 1 : 0;
}

const fold = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '');
/**
 * The runs of neighbouring words everybody spells alike: broken at "Don't", "AC/DC", "Crüe", "&",
 * "Part II". Kept in order and unbroken, so they work whether the site looks for words or a phrase.
 */
function easyRuns(s) {
  const runs = [[]];
  for (const w of tidy(s).replace(/-/g, ' - ').split(' ')) {
    if (/^[a-z0-9]+$/i.test(w) && !NUMERAL.test(w) && !/^(and|n)$/i.test(w)) runs[runs.length - 1].push(w);
    else runs.push([]);
  }
  return runs.map((r) => {
    const k = r.findIndex((w) => !/^(the|a|an)$/i.test(w)); // (a "the" in front is often left out)
    return k < 0 ? '' : r.slice(k, k + 5).join(' '); // (five words say enough: each more could be spelled otherwise)
  }).filter(Boolean);
}

/**
 * The searches to try for a song, in order, each only when the ones before found nothing:
 *   full    artist and title, as people type them, extras off ("Remastered 2011", "Live at …");
 *   safe    only the words everybody spells alike;
 *   title   those of the title alone, for an artist written another way (the rows are checked for the artist);
 *   artist  the artist alone: all their songs, looked through for this one or one very like it.
 */
function searchPlan(want) {
  if (!want) return [];
  const artist = tidy(plainArtist(want.artist)).replace(/^the\s+(?=\S)/i, '').replace(/\s(&|\+|and|n)(?=\s)/gi, '');
  const title = tidy(plainTitle(want.title)).replace(/\s(&|\+)(?=\s)/g, '');
  const long = (min) => (x) => x.replace(/ /g, '').length >= min;
  const safeA = easyRuns(plainArtist(want.artist)).find(long(3)) || fold(artist);
  const safeT = easyRuns(plainTitle(want.title)).filter(long(3)).sort((a, b) => b.length - a.length)[0] || fold(title);
  const out = [];
  const add = (kind, ...words) => {
    const text = words.filter(Boolean).join(' ');
    if (text && !out.some((o) => o.text.toLowerCase() === text.toLowerCase())) out.push({ kind, text });
  };
  add('full', artist, title);
  add('safe', safeA, safeT);
  if (long(3)(safeT)) add('title', safeT);
  if (artist) add('artist', safeA);
  return out;
}

/**
 * What the results say about the wanted song:
 *  'none'      nothing (kinds after 'full': nothing by this artist that could be it);
 *  'official'  every row that is this song is official DLC (can't be downloaded);
 *  'match'     a row is this song;
 *  'close'     4.75: a row is very like it (a typing slip, another part): the player looks;
 *  'some'      there are rows for these words, none is clearly this song (the player picks).
 * kind: which search the rows are from (searchPlan).
 */
function verdict(want, rows, kind = 'full') {
  let list = Array.isArray(rows) ? rows : [];
  const full = kind === 'full';
  if (!full && want && want.artist) list = list.filter((r) => sameArtist(want, r));
  if (!list.length) return 'none';
  const by = want ? list.filter((r) => sameArtist(want, r)).map((r) => [r, titleMatch(want.title, r.title)]) : [];
  const same = by.filter(([, m]) => m === 2).map(([r]) => r);
  if (same.length) return same.every((r) => r.official) ? 'official' : 'match';
  if (by.some(([r, m]) => m === 1 && !r.official)) return 'close';
  // nothing is this song exactly, but everything shown for its words is this artist's official DLC
  if (full && want && want.artist && list.every((r) => r.official && sameArtist(want, r))) return 'official';
  return full ? 'some' : 'none';
}
/** The row most like the wanted song, to name in the bar. */
function nearest(want, rows) {
  const score = (r) => titleMatch(want.title, r.title) + alike(tokens(want.title).join(''), tokens(r.title).join(''));
  return (rows || []).filter((r) => sameArtist(want, r) && !r.official).sort((a, b) => score(b) - score(a))[0] || null;
}
/** Names with no Latin letters or digits are often filed under other letters: not finding them proves nothing. */
const otherLetters = (want) => !!want && [want.artist, want.title].some((s) => s && !/[a-z0-9]/i.test(String(s).normalize('NFKD')));

module.exports = { readPage, markPage, settler, STEADY, EMPTY_STEADY, clickText, verdict, nearest, searchPlan, plainTitle, tidy, otherLetters };
