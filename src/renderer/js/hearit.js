/**
 * Discover: hear a song before you get it. A round button on the song's row plays 30 seconds of it
 * from Deezer, and a card says which song that is. The app only plays a clip it is sure about;
 * otherwise it says why and stays quiet. Nothing is asked until the button is pressed.
 * Only one thing plays: a playing song is paused, and starting one stops this.
 */
import { state, on } from './store.js';
import { api } from './api.js';
import { h, icon } from './ui.js';
import { fadedClip, fadeAway, stopPreview } from './preview.js';

const PAUSE = '<svg viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><path d="M2 1h3.5v12H2zM8.500 1H12v12H8.500z"/></svg>';
const PLAY = '<svg viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><path d="M3.500 1.500l9 5.500-9 5.500z"/></svg>';

const songs = new WeakMap(); // button → what it plays
let cur = null; // { key, song, status, answer, sound, clip, from, since, button }
let stageMod = null;
let card = null;
let ui = null;
let frame = 0;
let watch = 0;

const keyOf = (s) => [s.artist, s.title, s.album, s.length].join('|').toLowerCase();
const engine = () => (stageMod ? stageMod.engine : null);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * The button for one row. song: { artist, title, album, year, length (ms), cover: () => element,
 * get: () => void (missing when it can't be got) }.
 */
export function hearButton(song) {
  const b = h('button.hi-play', { type: 'button', html: PLAY });
  b.dataset.key = keyOf(song);
  b.dataset.name = song.title;
  songs.set(b, song);
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    press(b);
  });
  b.addEventListener('dblclick', (e) => e.stopPropagation());
  label(b, false);
  return b;
}

function label(b, playing) {
  const text = `${playing ? 'Pause' : 'Hear'} ${b.dataset.name}`;
  b.setAttribute('aria-label', text);
  b.title = playing ? 'Pause' : 'Hear 30 seconds of it';
}

function press(button) {
  const song = songs.get(button);
  if (cur && cur.key === keyOf(song)) {
    cur.button = button;
    if (cur.status === 'playing') return pause();
    if (cur.status === 'paused' || cur.status === 'ended') return resume();
    if (cur.status === 'note' && ['offline', 'busy'].includes(cur.answer.verdict)) return start(song, button);
    return stopHear();
  }
  start(song, button);
}

/** Make room: nothing else plays while a clip does. */
function hush() {
  stopPreview();
  const e = engine();
  if (e && e.playing) e.pause();
}

async function start(song, button) {
  stopHear();
  const mine = (cur = { key: keyOf(song), song, status: 'finding', answer: null, sound: null, clip: null, from: 0, since: 0, button });
  watch = setInterval(() => {
    const e = engine();
    if (e && e.playing) stopHear(); // the player's own play button
  }, 300);
  show();
  const live = () => cur === mine;
  try {
    stageMod = stageMod || (await import('./stage.js'));
    if (!live()) return;
    hush();
    const answer = await api.discover.hear({ artist: song.artist, title: song.title, album: song.album || '', length: song.length || null });
    if (!live()) return;
    mine.answer = answer || { verdict: 'offline', why: 'Hearing songs isn’t ready. Restart Stagehand and try again.' };
    if (mine.answer.verdict !== 'sure') return note();
    const [bytes, out] = await Promise.all([api.discover.hearClip(mine.answer.clip), engine().extraOut()]);
    if (!live()) return;
    mine.sound = await out.ctx.decodeAudioData(bytes);
    if (!live()) return;
    await resume();
  } catch (err) {
    console.warn('hear it:', err && err.message);
    if (!live()) return;
    mine.answer = { verdict: 'offline', why: 'The clip didn’t load. Press play to try again.' };
    note();
  }
}

function note() {
  cur.status = 'note';
  show();
}

/** Seconds of the clip heard so far. */
function heard() {
  if (!cur || !cur.sound) return 0;
  const t = cur.status === 'playing' ? cur.from + Math.max(0, cur.clip.ctx.currentTime - cur.since) : cur.from;
  return Math.min(cur.sound.duration, t);
}

async function resume() {
  const mine = cur;
  if (!mine.sound) return;
  if (mine.status === 'ended') mine.from = 0;
  hush();
  const out = await engine().extraOut();
  if (cur !== mine || mine.status === 'playing') return;
  if (out.ctx.state !== 'running') {
    mine.sound = null;
    mine.answer = { verdict: 'offline', why: 'The sound output isn’t ready. Check your speakers in Settings.' };
    return note();
  }
  const length = Math.max(0.2, mine.sound.duration - mine.from);
  const clip = fadedClip(out, mine.sound, length);
  clip.src.onended = () => {
    if (cur === mine && mine.clip === clip) finish();
  };
  mine.clip = clip;
  mine.since = clip.ctx.currentTime + 0.02;
  clip.start(mine.from);
  mine.status = 'playing';
  engine().previewUntil = performance.now() + length * 1000;
  show();
  tick();
}

function silence() {
  cancelAnimationFrame(frame);
  if (!cur || !cur.clip) return;
  const clip = cur.clip;
  cur.clip = null;
  fadeAway(clip);
  if (engine()) engine().previewUntil = 0;
}

function pause() {
  cur.from = heard();
  cur.status = 'paused';
  silence();
  show();
}

function finish() {
  cur.from = cur.sound.duration;
  cur.status = 'ended';
  silence();
  show();
}

/** Stop, and put the card away. */
export function stopHear() {
  if (!cur) return;
  silence();
  clearInterval(watch);
  cur = null;
  if (card) card.hidden = true;
  document.body.classList.remove('hi-open');
  paintHear();
}

function tick() {
  cancelAnimationFrame(frame);
  if (!cur || cur.status !== 'playing') return;
  progress();
  frame = requestAnimationFrame(tick);
}

function progress() {
  if (!cur || !cur.sound) return;
  const at = heard();
  const pct = `${(at / cur.sound.duration) * 100}%`;
  ui.fill.style.width = pct;
  const line = document.querySelector('#discover .hi-line');
  if (line) line.style.width = pct;
  const text = `${clock(at)} / ${clock(Math.round(cur.sound.duration))}`;
  if (ui.time.textContent !== text) ui.time.textContent = text;
}

/** Light the one row that's playing (rows are drawn again often, so this finds it afresh). */
export function paintHear() {
  const all = [...document.querySelectorAll('#discover .hi-play')];
  const on = cur && cur.status !== 'ended';
  const lit = on ? (cur.button.isConnected ? cur.button : all.find((b) => b.dataset.key === cur.key)) : null;
  for (const b of all) {
    const me = b === lit;
    const playing = me && cur.status === 'playing';
    const finding = me && cur.status === 'finding';
    const row = b.closest('.dv-row');
    b.classList.toggle('on', me);
    b.classList.toggle('finding', finding);
    const want = playing ? PAUSE : PLAY;
    if (b.dataset.shows !== (playing ? 'pause' : 'play')) {
      b.innerHTML = want;
      b.dataset.shows = playing ? 'pause' : 'play';
    }
    label(b, playing);
    if (!row) continue;
    row.classList.toggle('hi-on', me);
    row.classList.toggle('hi-unsure', me && cur.status === 'note');
    let line = row.querySelector('.hi-line');
    if (me && cur.sound) {
      if (!line) row.append((line = h('span.hi-line', { 'aria-hidden': 'true' })));
    } else if (line) line.remove();
  }
  progress();
}

function build() {
  ui = {};
  ui.close = h('button.hi-x', { type: 'button', 'aria-label': 'Close', title: 'Close (Esc)', html: icon('x') });
  ui.close.onclick = () => stopHear();
  ui.cover = h('div.hi-cover');
  ui.title = h('div.hi-title');
  ui.artist = h('div.hi-artist');
  ui.album = h('div.hi-album');
  ui.toggle = h('button.hi-toggle', { type: 'button' });
  ui.toggle.onclick = () => (cur.status === 'playing' ? pause() : resume());
  ui.fill = h('i');
  ui.time = h('div.hi-time');
  ui.transport = h('div.hi-transport', null, ui.toggle, h('div.hi-bar', { 'aria-hidden': 'true' }, ui.fill), ui.time);
  ui.say = h('div.hi-say', { role: 'status' });
  ui.get = h('button.hi-get', { type: 'button', text: 'Get it' });
  ui.get.onclick = () => {
    const { song } = cur;
    ui.get.disabled = true;
    ui.get.textContent = 'On the list';
    song.get();
  };
  ui.tube = h('button.hi-yt', { type: 'button', text: 'Find it on YouTube', title: 'Searches YouTube in your browser' });
  ui.tube.onclick = () => {
    if (cur.status === 'playing') pause();
    api.shell.openExternal(`https://www.youtube.com/results?search_query=${encodeURIComponent(`${cur.song.artist} ${cur.song.title}`)}`);
  };
  ui.from = h('button.hi-from', { type: 'button', text: 'Clip from Deezer', title: 'Open the song on Deezer' });
  ui.from.onclick = () => {
    if (cur.status === 'playing') pause();
    api.shell.openExternal(cur.answer.link);
  };
  card = h(
    'div.hi-card',
    { role: 'region', 'aria-label': 'Hear it first', hidden: true },
    ui.close,
    h('div.hi-top', null, ui.cover, h('div.hi-who', null, ui.title, ui.artist, ui.album)),
    ui.transport,
    ui.say,
    h('div.hi-acts', null, ui.get, ui.tube),
    ui.from
  );
  document.getElementById('discover').append(card);
}

/** What matched, in words that are literally true. */
function matched({ same }) {
  if (same.album && same.length === 'same') return 'Same artist, same album, same length. It’s the one.';
  if (same.album && same.length === 'near') return 'Same artist, same album. The length is a few seconds out.';
  if (same.album) return 'Same artist, same album. No length to compare.';
  return 'Same artist, same title, same length. It’s from another album.';
}

function show() {
  if (!card) build();
  const { song, status, answer } = cur;
  if (card.dataset.key !== cur.key || card.hidden) {
    card.dataset.key = cur.key;
    ui.cover.replaceChildren(song.cover());
    ui.title.textContent = song.title;
    ui.artist.textContent = song.artist;
    ui.album.textContent = [song.album, song.year].filter(Boolean).join(' · ');
    ui.get.hidden = !song.get;
    ui.get.disabled = false;
    ui.get.textContent = 'Get it';
  }
  card.hidden = false;
  document.body.classList.add('hi-open'); // Encore steps out of its corner
  const sure = !!cur.sound;
  const unsure = status === 'note';
  card.classList.toggle('unsure', unsure);
  ui.transport.hidden = !sure;
  ui.toggle.innerHTML = status === 'playing' ? PAUSE : PLAY;
  ui.toggle.setAttribute('aria-label', status === 'playing' ? 'Pause' : status === 'ended' ? 'Play it again' : 'Play');
  const kind = status === 'finding' ? 'wait' : unsure ? 'no' : 'yes';
  const words =
    status === 'finding'
      ? 'Looking for the right one…'
      : unsure
        ? `${answer.verdict === 'unsure' ? 'Not sure enough, so no sound. ' : ''}${answer.why}`
        : matched(answer);
  const said = `${kind}|${words}`;
  if (ui.say.dataset.said !== said) {
    ui.say.dataset.said = said;
    ui.say.className = `hi-say ${kind}`;
    ui.say.innerHTML = `${kind === 'wait' ? '<span class="hi-spin" aria-hidden="true"></span>' : icon(kind === 'yes' ? 'check' : 'info')}<span></span>`;
    ui.say.lastElementChild.textContent = words;
  }
  ui.from.hidden = !(sure && answer.link);
  paintHear();
}

// starting a song, or leaving Discover, ends it
on('playing', () => engine() && engine().playing && stopHear());
on('stage-song', () => stopHear());
on('page', () => state.page !== 'discover' && stopHear());
on('view', () => state.view.kind !== 'discover' && stopHear());
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'Escape' || !cur || document.querySelector('.modal, .menu')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const back = card && card.contains(document.activeElement) ? cur.button : null;
    stopHear();
    if (back && back.isConnected) back.focus();
  },
  true
);
