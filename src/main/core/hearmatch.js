'use strict';
/**
 * Hear it first: is a clip from Deezer really this song? No network in here.
 * A wrong song must never play, so anything short of certain is "unsure".
 */
const { normTitle, looseArtist } = require('./discog');
const { tidy } = require('../finder/results');

const SAME_ALBUM_SECONDS = 6;
const OTHER_ALBUM_SECONDS = 3;

// words that say "not the usual recording"
const KIND = /\b(live|en vivo|ao vivo|en directo|in concert|unplugged|acoustic|karaoke|tribute|cover|originally performed|made famous|instrumental|demo|remix|mix|radio edit|edit|8-?bit|orchestral|rehearsal|outtake|take \d+|early version|alternate|sessions?|re-?recorded|sped up|slowed)\b/gi;
const LIVE = /^(live|en vivo|ao vivo|en directo|in concert|unplugged)$/;
// extras on a title that change nothing about the recording
const HARMLESS = /^((\d{4} )?(digital(ly)? )?remaster(ed)?( version)?( \d{4})?|album version|explicit( version)?|((\d{4}|new) )?(stereo|mono)( mix| version)?|\d{4} mix|original( album)?( version)?|bonus track|((stereo|mono) )?single( version)?|(feat|ft|featuring)\b.*)$/;
const PART = /^(pt|part)\b/;
// notes on an album's name that don't make it another album
const EDITION = /remaster|deluxe|edition|anniversary|expanded|bonus|explicit|box set|re-?issue|^\d{4}$/i;

const LABEL = { live: 'a live version', acoustic: 'an acoustic version', karaoke: 'a karaoke version', tribute: 'a tribute', cover: 'a cover', instrumental: 'an instrumental', demo: 'a demo', remix: 'a remix', mix: 'another mix', edit: 'an edit', 'radio edit': 'a radio edit' };

const clock = (s) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
const lower = (s) => tidy(s).toLowerCase().trim();

/** A title as its name and its extras: "(Live)", "- Remastered 2011", "feat. …". "Pt. 2" stays in the name. */
function split(title) {
  const extras = [];
  const take = (all, inner) => (PART.test(lower(inner)) ? ` ${inner} ` : (extras.push(inner), ' '));
  let base = String(title || '')
    .replace(/[([]([^)\]]*)[)\]]/g, take)
    .replace(/\s+[-–—]\s+(.+)$/, take)
    .replace(/\s((?:feat\.?|ft\.|featuring)\s.*)$/i, take);
  if (!normTitle(base)) base = String(title || '').replace(/[()[\]]/g, ' '); // a title that is all brackets
  return { key: normTitle(base).replace(/\b(pt|part)\b/g, 'pt'), extras: extras.map(lower).filter(Boolean) };
}

function kinds(text) {
  const t = String(text || '').replace(/\b(\d{4}|new|stereo|mono|\d{4} stereo) mix\b/gi, '');
  return new Set((t.match(KIND) || []).map((w) => {
    const k = w.toLowerCase();
    return LIVE.test(k) ? 'live' : k;
  }));
}

function albumKey(name) {
  const notes = (all, inner) => (EDITION.test(inner) && !kinds(inner).size ? ' ' : ` ${inner} `);
  return normTitle(String(name || '').replace(/[([]([^)\]]*)[)\]]/g, notes).replace(/\s+[-–—]\s+(.+)$/, notes).replace(/\s[-–—]\s/g, ' '));
}

const artistKey = (a) => looseArtist(String(a || '').replace(/\s*[([]?\b(feat\.?|ft\.|featuring)\s.*$/i, ''));

/** One Deezer row beside the song we want; null when it's another song or another artist. */
function weigh(want, row) {
  if (!row || !row.artist || !row.album || artistKey(row.artist.name) !== artistKey(want.artist)) return null;
  const mine = split(want.title);
  const theirs = split(row.title || row.title_short);
  if (!mine.key || theirs.key !== mine.key) return null;
  // "Unplugged (Live)" is our "Unplugged", but only when ours is a live album to begin with
  const theirAlbum = kinds(want.album).has('live') ? String(row.album.title).replace(/\s*\(live\)/i, '') : row.album.title;
  const sameAlbum = !!albumKey(want.album) && albumKey(theirAlbum) === albumKey(want.album);
  // extras we don't know have to be on both sides (the words in KIND are weighed below)
  const known = (e) => e.flatMap((x) => x.split(/\s*[/;]\s*/)).filter((x) => x && !HARMLESS.test(x) && !kinds(x).size).map((x) => x.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()).sort().join('|');
  const myTitle = kinds(mine.extras.join(' / '));
  const myAll = new Set([...myTitle, ...kinds(want.album)]);
  const theirTitle = kinds(theirs.extras.join(' / '));
  const theirAll = new Set([...theirTitle, ...kinds(row.album.title)]);
  // on the same album its name says nothing new; on another one it counts
  const unplugged = sameAlbum && myAll.has('live'); // playing acoustic is what an Unplugged set does
  const added = [...(sameAlbum ? theirTitle : theirAll)].filter((k) => !myAll.has(k) && !(unplugged && k === 'acoustic'));
  const lost = [...(sameAlbum ? myTitle : myAll)].filter((k) => !theirAll.has(k));
  const odd = added.length > 0 || lost.length > 0 || known(mine.extras) !== known(theirs.extras);
  const seconds = Number(row.duration) || 0;
  const diff = want.length && seconds ? Math.abs(seconds - want.length / 1000) : null;
  // two live performances are never one recording: a live song needs its own album
  const otherGig = myAll.has('live') && !sameAlbum;
  return { row, seconds, diff, sameAlbum, odd, otherGig, label: LABEL[added[0]] || 'another version' };
}

const order = (a, b) => a.odd - b.odd || b.sameAlbum - a.sameAlbum || (a.diff ?? 999) - (b.diff ?? 999) || !a.row.preview - !b.row.preview;

/**
 * want: { artist, title, album, length (ms, may be missing) }; rows: Deezer search results.
 * Returns { verdict: 'sure'|'unsure'|'none', why, clip, album, seconds, link, same }.
 */
function judge(want, rows) {
  const found = (Array.isArray(rows) ? rows : []).map((r) => weigh(want, r)).filter(Boolean).sort(order);
  const answer = (verdict, why, c) => ({
    verdict,
    why,
    clip: verdict === 'sure' ? c.row.preview : '',
    album: c ? String(c.row.album.title || '') : '',
    seconds: c ? c.seconds : 0,
    link: c ? String(c.row.link || '') : '',
    same: c ? { album: c.sameAlbum, length: c.diff === null ? null : c.diff <= OTHER_ALBUM_SECONDS ? 'same' : c.diff <= SAME_ALBUM_SECONDS ? 'near' : 'different' } : null,
  });
  if (!found.length) return answer('none', 'Deezer doesn’t seem to have this one.', null);
  const plain = found.filter((c) => !c.odd);
  const lengths = plain.map((c) => c.seconds).filter(Boolean);
  // without our own length, every plain candidate has to agree on one
  const agree = lengths.length > 0 && Math.max(...lengths) - Math.min(...lengths) <= SAME_ALBUM_SECONDS;
  const fits = (c) => !c.odd && !c.otherGig && (want.length ? c.diff !== null && c.diff <= (c.sameAlbum ? SAME_ALBUM_SECONDS : OTHER_ALBUM_SECONDS) : c.sameAlbum && agree);
  const good = found.find((c) => fits(c) && c.row.preview);
  if (good) return answer('sure', '', good);
  const best = found.find(fits) || found[0];
  const yours = want.length ? ` Yours is ${clock(want.length / 1000)}.` : '';
  if (fits(best)) return answer('unsure', 'The right one has no clip.', best);
  if (best.odd) return answer('unsure', `I found ${best.label}${want.length && best.seconds ? `, ${clock(best.seconds)}` : ''}.${yours}`, best);
  if (best.otherGig) return answer('unsure', 'Yours is live, and this one is from somewhere else.', best);
  if (!want.length) return answer('unsure', best.sameAlbum ? 'I found different lengths and can’t tell which is yours.' : 'I can’t check the length, and the album is different.', best);
  return answer('unsure', best.seconds ? `I found one that runs ${clock(best.seconds)}.${yours}` : 'I can’t check how long it is.', best);
}

module.exports = { judge, split, albumKey };
