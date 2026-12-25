/**
 * 4.65: the Drums page, like the Piano page: your kit live, freestyle, and how to read the highway. Songs are played
 * from the song list, on the main highway. The kit's box is kitsetup.js, freestyle and recording drumjam.js.
 */
import { state, on, setPage, setView } from './store.js';
import { h, icon } from './ui.js';
import { setPick } from './pick.js';
import { grabButton } from './drumgrab.js';
import { LANES, pieceOf } from './kitpieces.js';

const root = document.getElementById('page-drums');
const shown = () => state.page === 'drums';

// ------------------------------------------------------- how to read it --
const hex = (id) => pieceOf(id).hex;
const at = (i) => 8 + i * 15; // the middle of lane i
const road = `<rect x="0" y="0" width="120" height="70" rx="8" fill="#14171d"/>${[1, 2, 3, 4, 5, 6, 7].map((i) => `<path d="M${at(i) - 7.5} 0V70" stroke="#ffffff1c"/>`).join('')}`;
const note = (x, y, colour, w = 13, ht = 8) => `<rect x="${x - w / 2}" y="${y - ht / 2}" width="${w}" height="${ht}" rx="${ht / 2.6}" fill="${colour}"/>`;
const words = (x, y, text, colour, size = 11) => `<text x="${x}" y="${y}" fill="${colour}" font-size="${size}" font-weight="800" text-anchor="middle" font-family="Archivo, sans-serif">${text}</text>`;
const READ = [
  ['A lane for each drum', road + LANES.map((p, i) => note(at(i), 14 + ((i * 23) % 44), p.hex)).join('')],
  ['The kick goes right across', road + note(at(1), 16, hex('hat')) + `<rect x="3" y="33" width="114" height="7" rx="3.5" fill="${hex('kick')}"/>` + note(at(2), 57, hex('snare'))],
  ['Big is hard, small is soft', road + note(at(2), 24, hex('snare'), 26, 16) + note(at(2), 54, hex('snare'), 9, 5) + words(84, 28, 'HARD', '#fff') + words(84, 58, 'soft', '#aab0bc')],
  ['A tail: open hi-hat', road + `<rect x="${at(1) - 3}" y="8" width="6" height="46" rx="3" fill="${hex('hat')}" opacity=".55"/>` + note(at(1), 56, hex('hat'), 16, 10) + note(at(4), 56, hex('tom2'))],
  ['A block: a fast run', road + `<rect x="${at(2) - 8}" y="8" width="16" height="54" rx="5" fill="${hex('snare')}"/>` + words(at(2), 39, '×6', '#fff', 10) + words(82, 40, 'six hits', '#aab0bc')],
  ['The side line tells you', road + '<path d="M28 6v58" stroke="#ffffff55" stroke-width="3"/>' + words(70, 19, 'SAME', '#aab0bc') + words(70, 41, 'NEW', '#ffd640') + words(70, 63, 'FILL', '#ff78b4')],
];
function howToRead() {
  const cards = h(
    'div.dr-read',
    null,
    READ.map(([say, svg]) => h('figure', null, h('span', { html: `<svg viewBox="0 0 120 70" aria-hidden="true">${svg}</svg>` }), h('figcaption', { text: say })))
  );
  const keys = h(
    'ul.dr-keys',
    { 'aria-label': 'Computer keys' },
    [...LANES, pieceOf('kick')].map((p) => h('li', { style: { '--c': p.hex } }, h('kbd', { text: p.key }), h('span', { text: p.name })))
  );
  return [cards, h('p.dr-small', { text: 'No kit? These computer keys play it:' }), keys];
}

// ------------------------------------------------------------- the page --
const el = {};
function playSongs() {
  setPick({ i: 'drums' });
  setView({ kind: 'all' });
  setPage('songs');
}
function build() {
  el.kit = h('div.dr-kit');
  el.jam = h('div.dr-jam');
  root.append(
    h(
      'div.dr-inner',
      null,
      // (the banner above already names the page)
      h('header.dr-top', null, h('p', { text: 'Your kit, live.' }), h('div.dg-head', null, grabButton(), h('button.btn.soft.dr-songs', { type: 'button', html: `${icon('music')}<span>Play songs on drums</span>`, onclick: playSongs }))),
      el.kit,
      el.jam,
      h('section.dr-part', null, h('h2', { text: 'How to read it' }), ...howToRead())
    )
  );
}

// ---- the kit and the jam box: there only while the page is, so nothing keeps listening
const BOXES = [
  ['kit', () => import('./kitsetup.js'), 'kitSetup', 'Kit set-up couldn’t be opened. The computer keys below still play.'],
  ['jam', () => import('./drumjam.js'), 'drumJam', 'Freestyle couldn’t be opened.'],
];
let live = [];
let visit = 0;
function mount() {
  const mine = ++visit;
  for (const [id, load, make, sorry] of BOXES)
    load()
      .then((m) => {
        if (mine === visit && shown()) live.push(m[make](el[id]));
      })
      .catch((err) => {
        console.warn(err);
        if (mine === visit) el[id].replaceChildren(h('p.dr-small', { text: sorry }));
      });
}
function unmount() {
  visit++;
  for (const x of live) if (x && x.destroy) x.destroy();
  live = [];
  if (el.kit) for (const box of [el.kit, el.jam]) box.replaceChildren();
}

if (root) {
  let built = false;
  let open = false;
  const page = () => {
    if (!shown()) {
      if (open) (open = false), unmount();
      return;
    }
    if (!built) (built = true), build();
    if (!open) (open = true), mount();
  };
  on('page', page);
  page();
}
