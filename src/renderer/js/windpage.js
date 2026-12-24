/**
 * 4.65: the Wind instruments page: a shelf of tiles. The Ocarina is the first (its page is ocarinapage.js). Add an
 * instrument here when it has a page of its own to open.
 */
import { state, on, setPage } from './store.js';
import { h, icon } from './ui.js';
import { SONGS } from './ocarina-songs.js';

const root = document.getElementById('page-wind');
/** A few songs to start from, easiest first. */
const START = ['lullaby', 'epona', 'saria', 'sun', 'time', 'storms'];

function openOcarina(songId = null) {
  state.ocarinaSong = songId; // ocarinapage.js opens it
  setPage('ocarina');
}

// ---- the ocarina itself, the same one as on its page. Built once, only drawing while you're here.
const art = h('button.wp-art', { type: 'button', 'aria-label': 'Open the Ocarina', onclick: () => openOcarina() });
const host = h('div.wp-host', { 'aria-hidden': 'true' });
let model = null;
let asked = false;
const drawn = () => {
  art.classList.add('wp-flat');
  art.replaceChildren(h('span', { html: icon('ocarina') }));
};
async function showOcarina() {
  if (model) return paintModel();
  if (asked) return;
  asked = true;
  try {
    const { createOcarinaStage } = await import('./ocarina-stage.js');
    model = createOcarinaStage(host, { thumbs: false });
    model.setView('front');
    paintModel();
    if (state.page !== 'wind') model.stop();
  } catch (_) {
    drawn(); // no 3D on this computer: its drawing instead
  }
}
/** In the glaze and skin you picked on its page. */
function paintModel() {
  let p = {};
  try {
    p = JSON.parse(localStorage.getItem('stagehand.ocarina') || '{}') || {};
  } catch (_) {}
  if (p.glaze) model.setGlaze(p.glaze);
  if (p.skin) model.setSkin(p.skin);
  model.start();
}

function build() {
  art.append(host);
  const songs = START.map((id) => SONGS.find((s) => s.id === id)).filter(Boolean);
  const zelda = SONGS.filter((s) => (s.shelf === 'oot' || s.shelf === 'mm') && !s.parts).length;
  const list = h(
    'div.wp-songs',
    null,
    songs.map((s) => h('button.wp-song', { type: 'button', style: { '--gel': s.gel }, title: `Learn ${s.title}`, onclick: () => openOcarina(s.id) }, h('i'), h('span', { text: s.title })))
  );
  const tile = h(
    'article.wp-tile',
    { 'aria-labelledby': 'wp-oc' },
    art,
    h(
      'div.wp-about',
      null,
      h('h2', { id: 'wp-oc', text: 'Ocarina' }),
      h('p', { text: `12 holes, with ${zelda} Zelda songs. It listens through your microphone and shows your fingers.` }),
      h('button.btn.glow-primary.wp-open', { type: 'button', html: `${icon('play')}<span>Play the ocarina</span>`, onclick: () => openOcarina() }),
      h('h3', { text: 'Or start with a song' }),
      list
    )
  );
  // (the banner above already names the page)
  root.append(h('div.wp-inner', null, h('p.wp-head', { text: 'Pick one up and blow.' }), tile, h('p.wp-more', { text: 'More wind instruments are on the way.' })));
}

if (root) {
  let built = false;
  const page = () => {
    if (state.page !== 'wind') return model && model.stop();
    if (!built) (built = true), build();
    showOcarina();
  };
  on('page', page);
  page();
}
