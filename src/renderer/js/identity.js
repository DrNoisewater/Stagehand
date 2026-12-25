/** Stagehand identity: presentation only. No audio or scoring dependencies. */
import { mark } from './settingsmap.js';
import { state, on } from './store.js';
import { h, icon } from './ui.js';
import { ART, PLACEMENTS } from './identity-art.js';
// 4.6: the Gear page borrows the Tones page's pictures
if (!PLACEMENTS.gear) PLACEMENTS.gear = ['amp-imp', 'amp-cherub', 'roadie-cable', 'glass-cherub', 'winged-imp'];
if (!PLACEMENTS.ocarina) PLACEMENTS.ocarina = ['lute-serenade', 'eleven-cherub', 'stained-glass-celestial-band']; // 4.65
if (!PLACEMENTS.drums) PLACEMENTS.drums = ['temple-of-rock', 'winged-imp', 'amp-imp', 'temple-of-jam']; // 4.65
if (!PLACEMENTS.wind) PLACEMENTS.wind = PLACEMENTS.ocarina;
if (!PLACEMENTS.piano) PLACEMENTS.piano = ['jazz-cat', 'stained-glass-celestial-band', 'skull-choir', 'lute-serenade', 'eleven-cherub']; // 4.44: the Piano tab
import { director, storage, appearancePrefs as prefs, APPEARANCE_KEY as KEY, advancePageArt, refreshDecorations } from './menu-art.js';
const roadshowMoods = {
  play: ['Jam', 'LET THERE BE RIFFS', 'The neighbors have heard enough. You haven’t.'],
  songs: ['Songs', 'THE SACRED SETLIST', 'One more song. Famous last words.'],
  tones: ['Tones', 'BEHOLD. THE TONE THRONE.', 'Tone is in the fingers. And maybe one more pedal.'],
  gear: ['Gear', 'THE GEAR VAULT', 'Every knob turns. Nobody’s counting how many pedals you own.'],
  discover: ['Discover', 'DIG UP SOMETHING LOUD', 'Seek riffs. Find trouble. Repeat.'],
  progress: ['Progress', 'EARN YOUR THUNDER', 'Even legends had to practice that bit.'],
  greenroom: ['Backstage', 'NO ROADIE LEFT BEHIND', 'Big riffs. Questionable decisions. Good company.'],
  karaoke: ['Karaoke', 'THE MIC IS LIVE', 'The singer called in sick. You know the words.'],
};
// Rehearsal Room (data-look="opera"): deadpan, down to earth, guitar-trope jokes. Each visit
// to a page picks one of these at random, with a different sticker, picture and entrance.
const operaLines = {
  play: [['REHEARSAL ROOM B', 'Plug in. Tune up. Pretend the neighbors like it.'],
         ['NO STAIRWAY. WE MEAN IT.', 'Ten minutes of noodling before anything sounds like a song. Tradition.'],
         ['AMP WARMING UP', 'Every knob on seven. Except the ones on ten.']],
  songs: [['THE SETLIST', 'Taped to the floor. Covered in something. Mostly legible.'],
          ['ONE MORE SONG', 'Said every band at 1 a.m., three songs ago.'],
          ['REQUESTS: NO', 'Fine. Maybe one. Not that one.']],
  tones: [['THE AMP CLOSET', 'Louder isn’t better. It is, though.'],
          ['GEAR ACQUISITION SYNDROME', 'Your pedalboard is full. You need a bigger pedalboard.'],
          ['DIALED IN (PROBABLY)', 'Bass on 6, mids on 4, treble wherever the last guy left it.']],
  gear: [['THE GEAR WALL', 'Look with your ears. Touch everything. It’s fine, we asked.'],
         ['TRY BEFORE YOU BUY', 'Nothing here costs anything. Your pedalboard still won’t fit.'],
         ['EVERY KNOB TURNS', 'Including the ones nobody knows what they do.']],
  discover: [['CRATE DIGGING', 'Somewhere in here is the riff you’ll play for the next ten years.'],
             ['USED, LIGHTLY ABUSED', 'Every great song was someone’s new song once.'],
             ['STAFF PICKS', 'The guy behind the counter has opinions. So do we.']],
  progress: [['THE ROAD TO THE ARENA', 'Basement. Bar. County fair. Arena. In that order.'],
             ['TOUR DIARY', 'Day 9: the van smells. The chords sound better.'],
             ['PAYING DUES', 'Calluses don’t grow themselves.']],
  karaoke: [['OPEN MIC NIGHT', 'Sign-up sheet’s by the bar. You’re next. You were always next.'],
            ['THE SINGER CALLED IN SICK', 'You know the words. Mostly. Hum the rest.'],
            ['NO, YOU CAN’T DO FREEBIRD', 'Okay. One verse.']],
  greenroom: [['ALL ACCESS (MOSTLY)', 'The free snacks were a lie. The company’s good, though.'],
              ['BAND ONLY', 'And the drummer. Fine.'],
              ['LOAD-IN AT SIX', 'Nobody is ever here at six.']],
};
const mythologyLines = {
  play: [['THE TEMPLE OF JAM', 'Summon something worth turning up.'], ['LET THERE BE RIFFS', 'A little practice. A little magic. A lot of noise.']],
  songs: [['THE BOOK OF RIFFS', 'Every song is a legend you can learn.'], ['THE SACRED SETLIST', 'Jazz, metal, blues. Different roads to the same altar.']],
  tones: [['RELICS OF THE LOUD', 'Choose your instrument of glorious disturbance.'], ['HEAVEN SENT. HELL BENT.', 'The angel says clean. The devil says one more pedal.']],
  discover: [['BEYOND THE CROSSROADS', 'There is always another song worth finding.'], ['THE LOST CHORD ARCHIVE', 'The next obsession is hiding in here somewhere.']],
  progress: [['THE TRIALS OF THE RIFF', 'Even the chosen one had to practice the bridge.'], ['THE HALL OF METAL', 'Built one stubborn repetition at a time.']],
  greenroom: [['THE FELLOWSHIP OF THE BAND', 'Nobody carries the whole song alone.'], ['THE COUNCIL OF LOUD', 'Bring your riffs. Leave room for the bass.']],
};
for (const [page, lines] of Object.entries(mythologyLines)) operaLines[page].push(...lines);
if (!PLACEMENTS.karaoke) PLACEMENTS.karaoke = ['skull-choir', 'balcony-serenade', 'lute-serenade', 'angel-guitar', 'jazz-cat', 'stained-glass-celestial-band'];
const STICKERS = ['NO STAIRWAY', 'TURN IT DOWN? NO.', 'TUNED IT LAST TUESDAY', 'DRUMMER WANTED (AGAIN)', 'WILL PLAY FOR PIZZA',
  'FEEDBACK IS A FEATURE', 'STRINGS CHANGED: 2019', 'BASSISTS ARE PEOPLE TOO', 'ONE MORE TAKE', 'WHO TOOK MY CAPO',
  'IT SOUNDED BETTER IN THE BASEMENT', 'IF IT’S TOO LOUD, YOU’RE TOO CLOSE', 'MY OTHER AMP IS A STACK', 'THIS SIDE UP. PROBABLY.',
  'SOLO GOES HERE', 'PLAYS WELL WITH OTHERS (LOUDLY)', 'NO NOODLING IN THE SHOP', 'PICK COUNT: 0'];
// 4.9: hand-made notes from the UI pack, each on the pages where its joke lands
const PAGE_NOTES = {
  play: ['major-pentatonic', 'minor-pentatonic', 'root-note', 'bend-it', 'groove', 'tune-first', 'clean-first'],
  songs: ['one-more-run', 'other-pick', 'wrong-note', 'clean-first'],
  tones: ['eq-sign', 'engineers-inspection', 'tune-first'],
  gear: ['engineers-inspection', 'eq-sign'],
  discover: ['other-pick', 'one-more-run', 'wrong-note'],
  progress: ['clean-first', 'one-more-run', 'bend-it'],
  greenroom: ['engineers-inspection', 'other-pick', 'groove'],
  karaoke: ['one-more-run', 'wrong-note'],
};
// 4.37: the Coach page has its own words and borrows Progress's pictures
roadshowMoods.coach = ['Coach', 'ONE MORE CLEAN PASS', 'Your songs, your weak spots, your next favourite.'];
operaLines.coach = [['THE PRIVATE LESSON', 'Ten good minutes beat an hour of noodling.'], ['THE SHORT LIST', 'The songs you nearly have, and the bits that stop you.']];
mythologyLines.coach = [['THE ORACLE OF PRACTICE', 'It has seen your bridge. It knows.'], ['THE QUEST LOG', 'Slay the hard bit. Then slay the next song.']];
operaLines.coach.push(...mythologyLines.coach); // (the others were copied in above)
PAGE_NOTES.coach = PAGE_NOTES.progress;
// 4.44: the Piano tab, its own words; Jam's pictures
roadshowMoods.piano = ['Piano', 'EIGHTY-EIGHT REASONS', 'Your piano, lit up. Play, record, play along.'];
operaLines.piano = [['THE KEYS TO THE KINGDOM', 'Black ones, white ones. Hit the right ones.'], ['GRAND, OR NEARLY', 'Every key you press, lit up and counted.']];
mythologyLines.piano = [['THE HAMMERS OF THE GODS', 'Eighty-eight of them, felt-tipped.'], ['THE ODE TO THE PEDAL', 'Hold it down. Let it ring. Let it go.']];
operaLines.piano.push(...mythologyLines.piano);
PAGE_NOTES.piano = PAGE_NOTES.play;
// 4.65: the Ocarina tab
roadshowMoods.ocarina = ['Ocarina', 'TWELVE HOLES, ONE DESTINY', 'Blow gently. Somewhere, a horse is listening.'];
operaLines.ocarina = [['THE SWEET POTATO SESSIONS', 'Ten big holes, two tiny ones, no strings attached.'], ['BLOW GENTLY', 'It’s an ocarina, not a birthday cake.']];
mythologyLines.ocarina = [['THE SONG OF THE CLAY', 'Play three notes twice. Something will open.'], ['THE WIND’S APPRENTICE', 'The storm only comes if you play it right.']];
operaLines.ocarina.push(...mythologyLines.ocarina);
PAGE_NOTES.ocarina = PAGE_NOTES.play;
// 4.65: Drums and the wind instruments
roadshowMoods.drums = ['Drums', 'HIT THINGS. ON PURPOSE.', 'Your songs, on the kit.'];
operaLines.drums = [['THE ENGINE ROOM', 'Everyone else is just decoration.'], ['COUNT IT IN', 'One, two, you know the rest.']];
mythologyLines.drums = [['THE HAMMER OF THE GODS', 'Now with a kick pedal.'], ['THE HEARTBEAT', 'Lose it and they all look at you.']];
operaLines.drums.push(...mythologyLines.drums);
PAGE_NOTES.drums = PAGE_NOTES.play;
roadshowMoods.wind = ['Wind instruments', 'SAVE YOUR BREATH', 'Actually, don’t. You’ll need it.'];
operaLines.wind = [['FULL OF HOT AIR', 'For once that’s the point.'], ['THE WIND SECTION', 'Small, but it can carry a tune.']];
mythologyLines.wind = [['THE BREATH OF THE WILD ONES', 'Blow gently. Something will answer.']];
operaLines.wind.push(...mythologyLines.wind);
PAGE_NOTES.wind = PAGE_NOTES.play;
const noteFile = (n) => (ART.find((a) => a.id === `scrap-${n}`) || {}).file;
// the marks on the flyer, the tape that holds it up, and what else is stuck on the wall
const MARKS = ['highlight', 'underline', 'star', 'circle', 'none', 'none'];
const TAPES = ['masking', 'gaffer', 'duct', 'clear'];
const WALL = ['flyer', 'sticky', 'tag', 'notebook', 'none', 'none'];
// printed stickers and notes, shown instead of the typed sticker about half the time
const STICKER_ART = ["rehearsal/s-goes-to-11.avif", "rehearsal/s-no-stairway-fine.avif", "rehearsal/s-no-stairway-exceptions.avif", "rehearsal/s-just-one-more.avif", "rehearsal/s-one-more-riff.avif", "rehearsal/s-world-tour.avif", "rehearsal/s-another-pedal.avif", "rehearsal/s-pick-of-destiny.avif", "rehearsal/s-pick.avif"];
const ENTRANCES = ['slap', 'drop', 'peel', 'slide', 'rumble'];
const PAPERS = ['news', 'pink', 'yellow', 'kraft', 'white', 'setlist', 'notebook'];
const pick = (list, avoid) => { const opts = list.length > 1 ? list.filter(x => x !== avoid) : list; return opts[Math.floor(Math.random() * opts.length)]; };
const lastPick = {};
const pickFor = (key, list) => (lastPick[key] = pick(list, lastPick[key]));
const operaMoods = new Proxy({}, { get: (_t, k) => {
  const names = { play: 'Jam', songs: 'Songs', tones: 'Tones', gear: 'Gear', discover: 'Discover', progress: 'Progress', coach: 'Coach', piano: 'Piano', ocarina: 'Ocarina', drums: 'Drums', wind: 'Wind instruments', greenroom: 'Backstage', karaoke: 'Karaoke' };
  if (!names[k]) return undefined;
  const [kicker, text] = pickFor('line:' + k, operaLines[k]);
  return [names[k], kicker, text];
} });
// 4.28: one look for the whole app (the Rehearsal Room). Roadshow is gone; an old saved choice is ignored.
const opera = () => true;
// 4.29: the colours of the whole app are the user's pick (Settings › Look and screen › Theme). Brown is the Rehearsal Room itself.
// Each: id, name, one line, the little picture's colours (page, menu, writing, button, picked), and its row in the picker.
export const THEMES = [
  ['brown', 'Brown', 'The rehearsal room: worn tolex, masking tape, cream labels.', ['#1a1714', '#0d0c0b', '#e3d6b1', '#d23a2c', '#e3d6b1'], 'warm'],
  ['mahogany', 'Mahogany', 'The brown room with the lights up: wood grain, bright cream writing, gold.', ['#43301f', '#2f2016', '#fbf1dc', '#f0c46a', '#f6e4b5'], 'warm'],
  ['recordshop', 'Record Shop', 'Chocolate shelves and old album-cover stripes: mustard, orange, rust.', ['#3f2716', '#2a190d', '#fbefd6', '#e0662a', '#e9b437'], 'warm'],
  ['club', 'Warm Club', 'Red brick and neon signs: each part of the menu lights up in its own colour.', ['#231b1a', '#1a1414', '#e8e3d6', '#ffb547', '#ff5a36'], 'warm'],
  ['sunburst', 'Sunburst', 'A sunburst guitar: cherry edges fading to amber, cream binding, a black pickguard menu.', ['#9a3515', '#121010', '#fff3dc', '#f2a23a', '#f2a23a'], 'warm'],
  ['desert', 'Desert Road', 'A desert road trip: terracotta, a sunset up top, turquoise buttons, a stitched menu.', ['#4a2619', '#5a2e1d', '#fbecd6', '#3ec2b0', '#f2b35a'], 'warm'],
  ['bluenote', 'Blue Note', 'A jazz record sleeve: slate blue, cream writing, orange buttons.', ['#2a3e55', '#1b293a', '#f6f0e3', '#f59a2c', '#f6f0e3'], 'colour'],
  ['surf', 'Surf Green', 'A sixties seafoam guitar: deep sea green, cream writing, round chrome buttons.', ['#1d3d37', '#11241f', '#f4efe0', '#8fe0c9', '#f4efe0'], 'colour'],
  ['haze', 'Purple Haze', 'A sixties light show: deep plum, orange-to-pink buttons, a swirl across the top.', ['#2b1a39', '#1a0f22', '#fbeede', '#ff9a3c', '#ff5fa2'], 'colour'],
  ['fret', 'Fret Lights', 'A deep indigo stage: each part of the app has its own string colour, like the highway.', ['#191c36', '#0e1022', '#f3f4ff', '#3aa8ff', '#ff3b4f'], 'colour'],
  ['synthwave', 'Synthwave', 'An eighties sunset: night purple, a glowing grid, hot pink and blue.', ['#24164a', '#140c26', '#fff2fb', '#ff3fa4', '#29e3ff'], 'colour'],
  ['tweed', 'Tweed', 'Light: the tan weave of a vintage amp in dark brown tolex, gold and oxblood.', ['#e4d1a8', '#3d2a1b', '#2a1d12', '#9a2b1e', '#c49a3a'], 'light'],
  ['daylight', 'Studio Daylight', 'Lightest: a white track sheet, black writing, coloured tape on the menu.', ['#f3f1ec', '#1b1c20', '#1b1c20', '#e2412d', '#ffd34d'], 'light'],
  ['gigposter', 'Gig Poster', 'Light and loud: a screen-printed poster, thick black lines, mustard, teal and red.', ['#efe9dc', '#141414', '#141414', '#e63b2e', '#f2c230'], 'light'],
  ['blueprint', 'Blueprint', 'Plans for a guitar build: blueprint blue, a white grid, white outlines.', ['#1d4f86', '#1d4f86', '#ffffff', '#ffffff', '#ffffff'], 'odd'],
  ['chalk', 'Chalkboard', 'A music-room chalkboard in a wooden frame: chalk-white writing, yellow chalk buttons.', ['#22302a', '#6e4526', '#f3f1e8', '#ffe27a', '#22302a'], 'odd'],
  ['console', 'Mixing Desk', 'A seventies studio console: grey-green metal, amber meter glow, fader-cap buttons.', ['#47504b', '#262b29', '#f4f2ea', '#e0532a', '#f6b23c'], 'odd'],
  ['cassette', 'Cassette', 'An eighties tape deck: graphite plastic, a cream label with orange, red and yellow stripes.', ['#393b40', '#24262a', '#f5efe2', '#f5efe2', '#ec6b2d'], 'odd'],
  ['denim', 'Denim', 'A worn denim jacket: orange stitching round everything, sewn-on patches for the menu.', ['#2a3f5e', '#22344f', '#f5f1e6', '#e8963a', '#5b2430'], 'odd'],
  ['roadcase', 'Road Case', 'A touring flight case: black board, aluminium edges, rivets, hazard-yellow buttons.', ['#232427', '#1b1c1e', '#f2f2ee', '#ffcf1f', '#ffcf1f'], 'odd'],
  ['arcade', 'Arcade', 'An eighties arcade cabinet: midnight blue, stars, chunky edges, arcade-button colours.', ['#141c4f', '#0a0f2e', '#ffffff', '#ff2d55', '#ffd400'], 'odd'],
  ['greenscreen', 'Green Screen', 'An old computer terminal: black glass, glowing green writing, scan lines.', ['#0f2a17', '#07100a', '#b6ffc8', '#6dff95', '#6dff95'], 'odd'],
];
const THEME_ROWS = [['warm', 'Warm rooms'], ['colour', 'Colour'], ['light', 'Light'], ['odd', 'Something different']];
export const themeNow = () => (THEMES.some(([id]) => id === prefs.theme) ? prefs.theme : 'brown');
const moodsNow = () => (opera() ? operaMoods : roadshowMoods);
const moods = new Proxy({}, { get: (_t, k) => moodsNow()[k] });
const banner = document.getElementById('identity-banner');
// the banner picture; replaced by a fresh, already decoded <img> on every change (see swapArt)
let art = h('img.identity-art', { alt: '', 'aria-hidden': 'true', hidden: true });
const label = h('span.identity-kicker');
const title = h('h1.identity-title');
const line = h('p.identity-line');
const prefsButton = h('button.identity-options', { type: 'button', title: 'Artwork and appearance', 'aria-label': 'Artwork and appearance', html: icon('more') });
prefsButton.onclick = () => import('./dialogs.js').then(d => d.settings('appearance'));
const fx = h('div.opera-fx', { 'aria-hidden': 'true', html:
  '<i class="bulb"></i><i class="tape t1"></i><i class="tape t2"></i><i class="stain"></i><i class="wall"></i>' +
  '<span class="dust"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>' });
const sticker = h('span.opera-sticker', { 'aria-hidden': 'true' });
const stickerImg = h('img.opera-sticker-img', { alt: '', 'aria-hidden': 'true', decoding: 'async' });
const artWrap = h('div.identity-art-wrap', null, art);
// 4.9: a strip of real tape holding the flyer to the wall (placed on its corner by layoutArt)
const flyerTape = h('i.opera-tape', { 'aria-hidden': 'true' });
if (banner) banner.append(fx, h('div.identity-copy', null, label, title, line), flyerTape, sticker, stickerImg, artWrap, prefsButton);
let shown = null;
let freshVisit = true;
let lastPaint = -1e9;
// a new visit = the page changed, or its menu button was pressed again
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('.nav-section');
  if (b && b.dataset.page === state.page) {
    if (prefs.rotateMenus !== false) advancePageArt(state.page);
    freshVisit = true; setTimeout(show, 0);
  }
}, true);
function save() {
  director.write(storage('localStorage'), KEY, prefs);
  document.documentElement.dataset.decoration = prefs.reduced ? 'reduced' : 'full';
  document.documentElement.dataset.calm = prefs.calm ? 'true' : 'false';
  document.documentElement.dataset.look = opera() ? 'opera' : 'roadshow';
  document.documentElement.dataset.skin = themeNow();
}
function restartEntrance(els) {
  for (const el of els) { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }
}
// Swap the picture only once the new one is loaded and decoded, as a new element: no blank frame,
// no old picture flashing through the start of the entrance, and a quick page change can't land
// a stale picture (the token). The same picture again keeps its element.
let artToken = 0;
let artAspect = 1;
function swapArt(file, id) {
  const token = ++artToken;
  const url = `art/${file}`;
  if (art.dataset.art === id && art.getAttribute('src') === url && art.naturalWidth) {
    art.hidden = false; layoutArt();
    if (opera()) restartEntrance([art]);
    return;
  }
  const next = h('img.identity-art', { alt: '', 'aria-hidden': 'true', decoding: 'sync' });
  next.dataset.art = id;
  next.src = url;
  const ready = next.decode ? next.decode() : new Promise((ok, no) => { next.onload = ok; next.onerror = no; });
  ready.then(() => {
    if (token !== artToken) return;
    artAspect = next.naturalWidth / next.naturalHeight || 1;
    art.replaceWith(next); art = next;
    layoutArt();
  }, () => { if (token === artToken) art.hidden = true; });
}
function paintArt(next = false) {
  if (!banner || !shown) return;
  const pool = PLACEMENTS[shown] || [];
  const id = director.choose(shown, pool, { next });
  if (opera()) {
    banner.dataset.enter = pickFor('enter', ENTRANCES);
    banner.dataset.paper = pickFor('paper', PAPERS);
    sticker.textContent = pickFor('sticker', STICKERS);
    banner.dataset.mark = pickFor('mark', MARKS);
    banner.dataset.tape = pickFor('tape', TAPES);
    banner.dataset.wall = pickFor('wall', WALL);
    // a hand-made note for this page (60%), else a printed sticker or the typed one
    const notes = (PAGE_NOTES[shown] || []).filter(noteFile);
    const r = Math.random();
    const useNote = notes.length && r < 0.6;
    const useImg = useNote || r < 0.8;
    sticker.hidden = useImg; stickerImg.hidden = !useImg;
    stickerImg.classList.toggle('note', !!useNote);
    if (useImg) stickerImg.src = useNote ? `art/${noteFile(pickFor('note:' + shown, notes))}` : `art/${pickFor('stickerImg', STICKER_ART)}`;
    stickerImg.style.setProperty('--tilt', `${(Math.random() * 14 - 7).toFixed(1)}deg`);
    sticker.style.setProperty('--tilt', `${(Math.random() * 10 - 5).toFixed(1)}deg`);
    // restart the entrance animations (a new picture starts its own when it goes in)
    restartEntrance([sticker, stickerImg, title, flyerTape]);
  }
  const item = ART.find(a => a.id === id);
  banner.dataset.pinned = String(!!director.pinned(shown));
  if (!item) { artToken++; art.hidden = true; return; }
  swapArt(item.file, id);
}
/* The picture rises out of the banner into the top bar's empty middle: between the search box
   and the top-bar buttons, never over them, the banner's words or its options button. When that
   stretch is too narrow it sits inside the banner, and with no room at all it stays hidden. */
const GAP = 16;
const titlebar = document.querySelector('.titlebar');
const searchBox = titlebar && titlebar.querySelector('.search');
const tbActions = titlebar && titlebar.querySelector('.titlebar-actions');
const winCtl = titlebar && titlebar.querySelector('.win-ctl');
const copy = label.parentElement;
const textRight = (el) => {
  if (!el.firstChild) return -Infinity;
  const r = document.createRange(); r.selectNodeContents(el);
  return r.getBoundingClientRect().right;
};
const boxRight = (el, b) => (el.hidden || !el.offsetWidth ? -Infinity : b.left + el.offsetLeft + el.offsetWidth);
let lastBox = '';
// the biggest a banner picture gets: about 190 px tall, 360 px wide, and no more area than a 190 px square
const ART_MAX = { w: 360, h: 190, area: 190 * 190 };
function layoutArt() {
  if (!banner || banner.hidden || !titlebar) return;
  const b = banner.getBoundingClientRect();
  if (!b.width) return;
  const tb = titlebar.getBoundingClientRect();
  // the banner's own words, flyer and sticker
  const words = opera() ? boxRight(copy, b) : Math.max(textRight(label), textRight(title), textRight(line));
  const content = Math.max(b.left, words, boxRight(sticker, b), boxRight(stickerImg, b)) + GAP;
  const opt = prefsButton.offsetWidth ? prefsButton.getBoundingClientRect().left - GAP : b.right - GAP;
  const sr = searchBox && searchBox.offsetWidth ? searchBox.getBoundingClientRect().right : tb.left;
  const visible = [tbActions, winCtl].filter(el => el && el.offsetWidth);
  const ar = visible.length ? Math.min(...visible.map(el => el.getBoundingClientRect().left)) : tb.right;
  const bottom = b.bottom + (opera() ? 6 : -3);
  const fit = (left, right, top) => {
    const w = right - left, hgt = bottom - top;
    if (w <= 0 || hgt <= 0) return null;
    // one size budget for every picture, whatever its shape, so new art never takes over the screen
    const pw = Math.min(w, hgt * artAspect, ART_MAX.w, ART_MAX.h * artAspect, Math.sqrt(ART_MAX.area * artAspect)), ph = pw / artAspect;
    return { x: left + (w - pw) / 2, y: bottom - ph, w: pw, h: ph };
  };
  let mode = 'rise';
  let box = fit(Math.max(sr + GAP, content), Math.min(ar - GAP, opt), tb.top + 6);
  // too narrow to reach well up: keep it in the banner instead
  if (!box || box.y > tb.bottom - 20 || box.w < 110) { mode = 'inside'; box = fit(content, opt, b.top + 8); }
  if (!box || box.w < 80 || box.h < 50) mode = 'none';
  // the tape sits on the flyer's top-left corner
  flyerTape.style.left = `${Math.round(copy.offsetLeft - 60)}px`;
  flyerTape.style.top = `${Math.round(copy.offsetTop - 12)}px`;
  const key = mode === 'none' ? mode : [mode, box.x, box.y, box.w, box.h].map(v => (typeof v === 'number' ? Math.round(v) : v)).join();
  if (key === lastBox) return;
  lastBox = key;
  banner.dataset.rise = mode;
  if (mode === 'none') return;
  const set = (x, y) => {
    artWrap.style.setProperty('--art-x', `${x}px`); artWrap.style.setProperty('--art-y', `${y}px`);
  };
  artWrap.style.setProperty('--art-w', `${Math.round(box.w)}px`); artWrap.style.setProperty('--art-h', `${Math.round(box.h)}px`);
  set(Math.round(box.x), Math.round(box.y));
  // if something above ever becomes the fixed box's frame, correct for where it really landed
  const got = artWrap.getBoundingClientRect();
  if (got.width && (Math.abs(got.left - Math.round(box.x)) > 1 || Math.abs(got.top - Math.round(box.y)) > 1)) {
    set(Math.round(2 * box.x - got.left), Math.round(2 * box.y - got.top));
  }
}
let layoutQueued = false;
const queueLayout = () => {
  if (layoutQueued) return;
  layoutQueued = true;
  requestAnimationFrame(() => { layoutQueued = false; layoutArt(); });
};
if (banner && typeof ResizeObserver === 'function') {
  const ro = new ResizeObserver(queueLayout);
  for (const el of [titlebar, searchBox, tbActions, winCtl, banner, copy, sticker, stickerImg, prefsButton]) if (el) ro.observe(el);
}
addEventListener('resize', queueLayout);
document.fonts?.ready?.then(queueLayout);
function show() {
  const mood = moods[state.page];
  document.getElementById('app').dataset.mood = state.page;
  if (!banner) return;
  banner.hidden = !mood;
  if (!mood || (shown === state.page && !opera())) return;
  if (shown === state.page && opera() && (!freshVisit || performance.now() - lastPaint < 400)) { freshVisit = false; return; }
  freshVisit = false; lastPaint = performance.now();
  shown = state.page;
  [title.textContent, label.textContent, line.textContent] = mood;
  title.dataset.text = mood[0];
  banner.dataset.placement = shown; paintArt(); refreshDecorations(); queueLayout();
}
document.addEventListener('error', e => {
  if (e.target?.classList?.contains('gear-photo')) e.target.parentElement.classList.add('photo-failed');
}, true);
on('page', () => { freshVisit = true; show(); }); save(); show();

export function appearancePane(el) {
  el.append(h('h3', { text: 'Make yourself at home' }), h('p', { text: 'The Mythology of Music: fresh characters on return visits, steady artwork while you play with the controls. Gear always keeps its identity.' }));
  const toggle = (id, key, name, desc) => {
    const input = h('input', { type:'checkbox', checked: !!prefs[key] });
    input.onchange = () => { prefs[key] = input.checked; save(); };
    el.append(mark(h('label.identity-setting', null, input, h('span', null, h('b',{text:name}), h('small',{text:desc}))), id));
  };
  // 4.29: the theme: the colours of the whole app
  const theme = mark(h('div', null, h('h3', { text: 'Theme' }), h('p', { text: 'The colours of the whole app. The note highway keeps its own look.' })), 'theme');
  el.append(theme);
  // 4.29: small: a tiny drawing of the app in each theme, in four short rows; the words for the one under the pointer below
  const picks = h('div.theme-picks', { role: 'group', 'aria-label': 'Theme' });
  const about = h('p.theme-about', { 'aria-live': 'polite' });
  const tell = (id) => { const t = THEMES.find((x) => x[0] === id) || THEMES[0]; about.replaceChildren(h('b', { text: t[1] }), ' ', t[2]); };
  const drawThemes = () => {
    picks.innerHTML = '';
    for (const [row, label] of THEME_ROWS) {
      const line = h('div.theme-row', null, h('span.theme-row-name', { text: label }));
      for (const [id, name, desc, [pg, side, ink, acc, on], r] of THEMES) {
        if (r !== row) continue;
        const b = h('button.theme-pick', { type: 'button', 'data-theme-id': id, title: desc, 'aria-pressed': String(themeNow() === id),
          style: `--p:${pg};--s:${side};--k:${ink};--a:${acc};--c:${on}` },
          h('span.tp-mini', { 'aria-hidden': 'true' }, h('i.tp-side', null, h('i.tp-on')), h('i.tp-ban'), h('i.tp-card', null, h('i.tp-l'), h('i.tp-l')), h('i.tp-btn')),
          h('b', { text: name }));
        b.onclick = () => { prefs.theme = id; save(); drawThemes(); tell(id); };
        b.onmouseenter = b.onfocus = () => tell(id);
        b.onmouseleave = b.onblur = () => tell(themeNow());
        line.append(b);
      }
      picks.append(line);
    }
  };
  drawThemes(); tell(themeNow());
  theme.append(picks, about);
  const rotate = h('input', {type:'checkbox', checked:prefs.rotateMenus !== false});
  rotate.onchange = () => { prefs.rotateMenus = rotate.checked; save(); };
  el.append(mark(h('label.identity-setting', null, rotate, h('span', null, h('b',{text:'Fresh artwork on menu visits'}), h('small',{text:'Shuffle illustrations without immediate repeats. Pinned artwork stays put.'}))), 'fresh-art'));
  toggle('less-decoration', 'reduced', 'Less decoration', 'Hide illustrations and poster textures. Keep all controls and page labels.');
  toggle('rotate-venues', 'rotateVenues', 'A different room for the next song', 'Shuffle unlocked photo venues only when a different song loads. Turn this off to keep your chosen venue.');
  toggle('calm', 'calm', 'Calmer interface', 'Stop decorative interface motion. The note highway and music visualizers keep their playback behavior.');
  // 4.11: anything that comes in more than one look is yours to pick, in one place
  const looks = mark(h('div', null, h('h3', { text: 'Pick your look' }), h('p', { text: 'Where Stagehand has more than one look for something, choose the one you like. Each also has its own switch where it lives.' })), 'pick-look');
  el.append(looks);
  const pick = (name, note) => {
    const seg = h('span.seg', { role: 'group', 'aria-label': name });
    looks.append(h('div.looks-row', null, h('b', { text: name }), seg, note ? h('small', { text: note }) : null));
    return (options, get, set) => {
      const draw = () => {
        seg.innerHTML = '';
        for (const [id, label, tip] of options) {
          const b = h('button', { type: 'button', text: label, title: tip || label, 'aria-pressed': String(get() === id) });
          b.onclick = async () => (await set(id), draw());
          seg.append(b);
        }
      };
      draw();
    };
  };
  const tunerRow = pick('Tuner', 'U opens the tuner anywhere');
  import('./tuner.js').then(({ TUNER_LOOKS, tunerLook, setTunerLook }) => tunerRow(TUNER_LOOKS, tunerLook, setTunerLook)).catch(() => {});
  const singRow = pick('Singing', 'Shown on the highway when Sing is on');
  import('./singlane.js').then(({ SING_LOOKS, singLook, setSingLook }) => singRow(SING_LOOKS, singLook, setSingLook)).catch(() => {});
  const songsRow = pick('Songs');
  Promise.all([import('./store.js'), import('./library.js')]).then(([{ state }, { setSongLayout }]) => songsRow([['list', 'List', 'Rows with every detail'], ['grid', 'Tiles', 'Album covers']], () => (state.layout === 'list' ? 'list' : 'grid'), (v) => setSongLayout(v))).catch(() => {});
  el.append(h('p', { text: 'The highway’s venue and string order are in its quick menu (and Settings › Highway); Jam’s moving background is picked on the Jam page.' }));
  const section = shown || 'play';
  const preview = h('img.identity-preview',{alt:'Current decorative artwork',width:220,height:140});
  const pin = h('button.btn', {type:'button'});
  const next = h('button.btn.soft', {type:'button',text:'Try another illustration'});
  const refresh = () => {
    const id = director.choose(section, PLACEMENTS[section]);
    preview.src = `art/${ART.find(a=>a.id===id).file}`;
    pin.textContent = director.pinned(section) ? 'Unpin artwork' : 'Pin this artwork';
    pin.setAttribute('aria-pressed',String(!!director.pinned(section)));
    next.disabled = !!director.pinned(section);
  };
  pin.onclick = () => { director.pin(section, director.pinned(section) ? null : director.choose(section, PLACEMENTS[section])); refresh(); paintArt(); };
  next.onclick = () => { director.choose(section, PLACEMENTS[section], {next:true}); refresh(); paintArt(); };
  const art = mark(h('div', null, h('h3',{text:`Artwork for ${moods[section][0]}`}),preview,h('div.identity-setting-actions',null,pin,next)), 'artwork');
  el.append(art);
  refresh();
  art.append(h('p',{text:'Pinning keeps this illustration on future visits. Decoration never replaces album covers, player identities or status indicators.'}));
}
