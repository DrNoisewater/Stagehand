/* The song finder keeps to song sites (4.12). `node test/finder.test.js` */
const assert = require('assert');
const { allowed } = require('../src/main/services/finder');

const yes = ['https://ignition4.customsforge.com/', 'https://customsforge.com/index.php?/login/', 'https://drive.google.com/file/d/x/view', 'https://drive.usercontent.google.com/download?id=x', 'https://www.dropbox.com/s/x/song.zip?dl=0', 'https://dl.dropboxusercontent.com/s/x', 'https://www.mediafire.com/file/x', 'https://download1234.mediafire.com/x/song.zip', 'https://mega.nz/file/x', 'about:blank'];
const no = ['https://example.com/', 'http://customsforge.com/', 'https://customsforge.com.evil.example/', 'https://notcustomsforge.com/', 'file:///C:/Windows', 'javascript:alert(1)', 'not a link'];
for (const u of yes) assert.ok(allowed(u), `allowed: ${u}`);
for (const u of no) assert.ok(!allowed(u), `not allowed: ${u}`);
assert.ok(allowed('http://127.0.0.1:4000/x', ['127.0.0.1:4000']), 'a test site when asked');
assert.ok(!allowed('http://127.0.0.1:4001/x', ['127.0.0.1:4000']), 'only that one');
console.log('finder: ok');

// 4.25: ads and trackers are stopped; the song site, Google sign-in and Drive, and file sites never are
const { isAdHost, AD_CSS } = require('../src/main/finder/adblock');
const ads = ['securepubads.g.doubleclick.net', 'pagead2.googlesyndication.com', 'www.googleadservices.com', 'adservice.google.com', 'www.google-analytics.com', 'c.amazon-adsystem.com', 'ib.adnxs.com', 'cdn.taboola.com', 'widgets.outbrain.com', 'static.criteo.net', 'ads.pubmatic.com', 'fastlane.rubiconproject.com', 'u.openx.net', 'contextual.media.net', 'cdn.propellerads.com', 'c1.popads.net', 'www.popcash.net', 'syndication.exoclick.com', 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', 'DOUBLECLICK.NET', 'doubleclick.net.'];
const keep = ['ignition4.customsforge.com', 'customsforge.com', 'google.com', 'www.google.com', 'accounts.google.com', 'drive.google.com', 'drive.usercontent.google.com', 'docs.google.com', 'www.gstatic.com', 'fonts.googleapis.com', 'apis.google.com', 'lh3.googleusercontent.com', 'www.dropbox.com', 'www.mediafire.com', 'mega.nz', 'pixeldrain.com', 'notdoubleclick.net', 'doubleclick.net.example.com', 'media.network.com', 'mymedia.net.au', 'openx.network', '127.0.0.1', '', 'https://ignition4.customsforge.com/?q=doubleclick.net'];
for (const h of ads) assert.ok(isAdHost(h), `ad host: ${h}`);
for (const h of keep) assert.ok(!isAdHost(h), `not an ad host: ${h}`);
assert.ok(/ins\.adsbygoogle/.test(AD_CSS) && /:has\(table/.test(AD_CSS) && !/\[class\*="ad-slot"/.test(AD_CSS), 'ad boxes hidden, never one holding the song table, never "download-slot"');

// 4.25: what a results page says about the wanted song
const { verdict, searchPlan, plainTitle, otherLetters } = require('../src/main/finder/results');
const want = { artist: 'The Rolling Stones', title: 'Paint It Black (Remastered 2011)' };
const row = (artist, title, official = false) => ({ artist, title, official });
assert.strictEqual(verdict(want, []), 'none');
assert.strictEqual(verdict(want, [row('Rolling Stones', 'Paint It, Black')]), 'match', 'loose names match');
assert.strictEqual(verdict(want, [row('Rolling Stones', 'Paint It Black', true)]), 'official', 'only official copies');
assert.strictEqual(verdict(want, [row('Rolling Stones', 'Paint It Black', true), row('Rolling Stones', 'Paint It Black')]), 'match', 'a custom one beside the official one');
assert.strictEqual(verdict(want, [row('Rolling Stones', 'Angie')]), 'some', 'the artist, another song');
assert.strictEqual(verdict(want, [row('Rolling Stones', 'Angie', true), row('The Rolling Stones', 'Start Me Up', true)]), 'official', 'everything shown is their official DLC');
assert.strictEqual(verdict(want, [row('Metallica', 'Paint It Black')], 'title'), 'none', 'second search: another artist does not count');
assert.strictEqual(verdict(want, [row('Metallica', 'Paint It Black'), row('Rolling Stones', 'Paint It Black')], 'title'), 'match');
assert.strictEqual(verdict({ artist: 'U2', title: 'One' }, [row('U2', 'One Tree Hill')]), 'close', 'a short title inside a longer one: the player looks');
assert.strictEqual(plainTitle('Song 2 - Remastered 2011'), 'Song 2');
assert.strictEqual(plainTitle('Thing (Live at Wembley) feat. Someone'), 'Thing');
console.log('finder 4.25 (ads, results): ok');

// 4.75: songs are found however they are spelled. Left: as MusicBrainz writes them (what Wanted keeps);
// right: as people type them. The pretend site is the strictest kind: every word must be there, letter for letter.
const SPELLED = [
  ['Guns N’ Roses', 'Sweet Child o’ Mine', "Guns N' Roses", "Sweet Child O' Mine"],
  ['Journey', 'Don’t Stop Believin’', 'Journey', "Don't Stop Believin'"],
  ['AC/DC', 'Dirty Deeds Done Dirt Cheap', 'ACDC', 'Dirty Deeds Done Dirt Cheap'],
  ['Simon & Garfunkel', 'Mrs. Robinson', 'Simon and Garfunkel', 'Mrs Robinson'],
  ['Mötley Crüe', 'Kickstart My Heart', 'Motley Crue', 'Kickstart My Heart'],
  ['blink‐182', 'What’s My Age Again?', 'Blink 182', 'Whats My Age Again'],
  ['Led Zeppelin', 'D’yer Mak’er', 'Led Zeppelin', "D'yer Mak'er"],
  ['Pink Floyd', 'Another Brick in the Wall, Part 2', 'Pink Floyd', 'Another Brick In The Wall (Part II)'],
  ['The Beatles', 'Sgt. Pepper’s Lonely Hearts Club Band', 'Beatles', 'Sgt Peppers Lonely Hearts Club Band'],
  ['Tom Petty and the Heartbreakers', 'American Girl', 'Tom Petty', 'American Girl'],
  ['Beyoncé', 'Déjà Vu (feat. Jay‐Z)', 'Beyonce', 'Deja Vu'],
  ['R.E.M.', 'Losing My Religion', 'REM', 'Losing My Religion'],
  ['U2', 'One', 'U2', 'One'],
  ['Lynyrd Skynyrd', 'Free Bird', 'Lynyrd Skynyrd', 'Freebird'],
  ['Chicago', '25 or 6 to 4', 'Chicago', '25 Or 6 To 4'],
];
const site = (q, words) => q.toLowerCase().split(/\s+/).every((w) => words.toLowerCase().includes(w));
for (const [artist, title, a, t] of SPELLED) {
  const song = { artist, title };
  const plan = searchPlan(song);
  assert.ok(plan.length >= 1 && plan.length <= 4, `a handful of searches at most: ${title}`);
  const hit = plan.find((p) => site(p.text, `${a} ${t}`));
  assert.ok(hit, `${title}: found by one of ${JSON.stringify(plan.map((p) => p.text))}`);
  assert.strictEqual(verdict(song, [row(a, t)], hit.kind), 'match', `${title}: known for what it is`);
}
// …and a song that isn't it is never called a match
const NOT = [
  ['Queen', 'Under Pressure', 'Queens of the Stone Age', 'Under Pressure'],
  ['Pink Floyd', 'Another Brick in the Wall, Part 2', 'Pink Floyd', 'Another Brick in the Wall (Part 1)'],
  ['Metallica', 'The Unforgiven', 'Metallica', 'The Unforgiven II'],
  ['Heart', 'Alone', 'Radiohead', 'Alone'],
  ['Led Zeppelin', 'Black Dog', 'Led Zeppelin', 'Black Mountain Side'],
  ['Van Halen', 'Jump', 'Van Halen', 'Jump Around'],
];
for (const [artist, title, a, t] of NOT) assert.notStrictEqual(verdict({ artist, title }, [row(a, t)]), 'match', `${title} is not ${a} – ${t}`);
assert.strictEqual(verdict({ artist: 'Led Zeppelin', title: 'Black Dog' }, [row('Led Zeppelin', 'Kashmir')], 'artist'), 'none', "all the artist's songs, and not this one: not there");
assert.ok(otherLetters({ artist: 'X', title: '残酷な天使のテーゼ' }) && !otherLetters({ artist: 'Mötley Crüe', title: '1979' }), 'names in other letters are never called missing');
console.log('finder 4.75 (spellings): ok');

// 4.26: a search's results only count once they are surely its own (the chain of false "Not available")
const { settler, STEADY, EMPTY_STEADY } = require('../src/main/finder/results');
const EMPTY = JSON.stringify([true, []]);
const page = (o) => ({ empty: false, rows: [], fresh: false, box: null, ...o, sig: o.sig || JSON.stringify([!!o.empty, (o.rows || []).map((r) => `${r.artist}|${r.title}|`)]) });
/** Feeds readings every 300 ms for up to 15 s; returns what it settled on (or null: couldn't tell) and when. */
function run(opts, at) {
  const s = settler(opts);
  for (let t = 0; t <= 15000; t += 300) if (s.see(at(t), t)) return { rows: s.rows(), t };
  return { rows: s.rows(), t: null };
}
const oldEmpty = page({ empty: true }); // the last search's "No matching CDLC", still on screen (tagged)
const song = { artist: 'Slowpoke', title: 'Late Bloomer' };
// the bug: the old empty page sits still while a slow site looks: it must never count
let r = run({ before: EMPTY, text: 'Slowpoke Late Bloomer' }, () => oldEmpty);
assert.strictEqual(r.rows, null, 'the old "No matching CDLC", however still, is never this search\'s answer');
// …and when the slow site answers after 2.5 s, its rows are what count
r = run({ before: EMPTY, text: 'Slowpoke Late Bloomer' }, (t) => (t < 2500 ? oldEmpty : page({ rows: [{ ...song, official: false }], fresh: true })));
assert.ok(r.rows && r.rows.length === 1 && r.t >= 2500 + STEADY, `the slow answer counts, only once it shows (${r.t} ms)`);
assert.strictEqual(verdict(song, r.rows), 'match');
// a slow site with nothing either: a fresh "No matching CDLC" counts, after it shows
r = run({ before: EMPTY, text: 'Ghost' }, (t) => (t < 2500 ? oldEmpty : page({ empty: true, fresh: true })));
assert.ok(r.rows && r.rows.length === 0 && r.t >= 2500 + EMPTY_STEADY, `a new "No matching CDLC" counts (${r.t} ms)`);
// the site reuses its message (same tag) but shows "Loading…" between: that change is the evidence
r = run({ before: EMPTY, text: 'Ghost' }, (t) => (t < 900 ? oldEmpty : t < 2000 ? page({ sig: 'loading' }) : oldEmpty));
assert.ok(r.rows && r.rows.length === 0 && r.t >= 2000 + STEADY, `a change since Enter counts (${r.t} ms)`);
// 4.75: a page that shows the message first and its songs a moment later: the songs count, not the message
r = run({ before: EMPTY, text: 'Ghost' }, (t) => (t < 1800 ? page({ empty: true, fresh: true }) : page({ rows: [{ artist: 'Ghost', title: 'Cirice' }], fresh: true })));
assert.ok(r.rows && r.rows.length === 1, 'an early "No matching CDLC" is waited out');
r = run({ before: EMPTY, text: 'Ghost' }, (t) => (t < 4500 ? page({ empty: true, fresh: true, busy: true }) : page({ rows: [{ artist: 'Ghost', title: 'Cirice' }], fresh: true })));
assert.ok(r.rows && r.rows.length === 1, 'longer still while the page says it is loading');
// "Loading…" (no rows, no message) never counts by itself
assert.strictEqual(run({ before: EMPTY, text: 'Ghost' }, () => page({ sig: 'loading', fresh: true })).rows, null, 'a page with neither rows nor the message: couldn\'t tell');
// the old rows of another search, still: never; the box holding someone else's words: not ours
const oldRows = page({ rows: [{ artist: 'Queen', title: 'Bohemian Rhapsody' }] });
assert.strictEqual(run({ before: oldRows.sig, text: 'Ghost' }, () => oldRows).rows, null, 'old rows sitting still are not this search\'s');
assert.strictEqual(run({ before: EMPTY, text: 'Ghost Song' }, () => page({ empty: true, fresh: true, box: 'something else' })).rows, null, 'a box with other words: not our search');
assert.ok(run({ before: EMPTY, text: 'Ghost Song' }, () => page({ empty: true, fresh: true, box: 'ghost song' })).rows, 'our words in the box (any case): ours');
assert.ok(run({ before: EMPTY, text: 'Ghost Song' }, () => page({ empty: true, fresh: true, box: '' })).rows, 'a box the site emptied: ours');
// nothing tagged (the page couldn't be read before Enter): fresh-looking means nothing
assert.strictEqual(run({ before: null, text: 'x', marked: false }, () => page({ empty: true, fresh: true })).rows, null, 'untagged page: couldn\'t tell');
// a page that keeps flickering never settles into "none"
r = run({ before: EMPTY, text: 'x' }, (t) => (Math.floor(t / 300) % 2 ? page({ empty: true, fresh: true }) : page({ sig: 'loading', fresh: true })));
assert.strictEqual(r.rows, null, 'a flickering page: couldn\'t tell');
// an earlier search's answer drawn late (after this Enter): its address names it, not this search
const lateG = page({ rows: [{ artist: 'Integration', title: 'Long Way Home' }], fresh: true, url: 'https://x.test/?q=Integration%20Long%20Way%20Home' });
const ownF = page({ empty: true, fresh: true, url: 'https://x.test/?q=Ghost+Foxtrot+Lost+Cause' });
r = run({ before: EMPTY, text: 'Ghost Foxtrot Lost Cause', others: ['Integration Long Way Home'] }, (t) => (t < 3000 ? lateG : ownF));
assert.ok(r.rows && r.rows.length === 0 && r.t >= 3000 + STEADY, `an earlier search's late answer isn't this one's (${r.t} ms)`);
assert.ok(run({ before: EMPTY, text: 'Paint It Black', others: ['The Rolling Stones Paint It Black'] }, () => page({ empty: true, fresh: true, url: 'https://x.test/?q=Paint+It+Black' })).rows, 'a shorter search after a longer one: its own address');
assert.ok(run({ before: EMPTY, text: 'Ghost', others: ['Other'] }, () => page({ empty: true, fresh: true, url: 'https://x.test/search' })).rows, 'an address naming no search: no help, no harm');
console.log('finder 4.26 (only this search\'s results count): ok');
