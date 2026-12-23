/**
 * 4.16: the Quest companion page (step 1, the bridge). Pairs with Stagehand on the PC, lists the
 * library, and follows the PC's song: pick a song or play/pause/seek on either screen.
 * 4.58: the song plays on the PC's speakers, or in the headset (headaudio.js): picked on either screen.
 */
import { PcClock, songPos } from './clock.js';
import { prepChart, Marks } from './chart.js';
import { HeadAudio } from './headaudio.js';
import { findSongs, readSheets } from './findsong.js';
import { load as loadLeft, save as saveLeft } from './leftoff.js';

const $ = (id) => document.getElementById(id);
const KEY = 'stagehand.companion';
const GELS = ['#ff6b3d', '#8c7bff', '#ff4d8d', '#33c8e0', '#9bdb5a', '#ffb547'];

let saved = {};
try {
  saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
} catch (_) {}
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch (_) {}
};

const deviceName = (() => {
  const ua = navigator.userAgent;
  const m = /Quest ?(3S|3|Pro|2)/i.exec(ua);
  if (m) return `Meta Quest ${m[1].toUpperCase()}`;
  if (/OculusBrowser/i.test(ua)) return 'Meta Quest';
  return 'Browser';
})();

const clock = new PcClock({ keep: 40 }); // (at the piano it asks ten times a second: four seconds' worth)
const headAudio = new HeadAudio({ clock, send: (m) => send(m), onChange: () => drawSound() });
let sock = null;
let paired = false;
let pcName = '';
let songs = [];
let sheets = []; // 4.61: the sheet music for the piano
let state = null;
let chart = null; // the notes the PC's highway shows (step 2)
let parts = null; // 4.19: the song's parts, as the PC lists them { song, list }
let arOk = false; // the browser can show your room (passthrough)
const marks = new Marks();
let retry = 600;
let pingTimer = 0;
let pingId = 0;
const pings = new Map();

// -------------------------------------------------------------- the link --
function setLink(kind, text) {
  $('link').className = `link ${kind}`;
  $('linkText').textContent = text;
}

function send(m) {
  if (sock && sock.readyState === 1) sock.send(JSON.stringify(m));
}

// a link can die without a word (the headset slept, the Wi-Fi dropped): nothing heard for a while means it has, and a
// new one is made at once instead of whenever the browser notices
const DEAF = 6000;
let heardAt = 0;
function dropLink() {
  const s = sock;
  if (!s) return;
  retry = 200;
  if (s.onclose) s.onclose();
  s.onmessage = null;
  s.close();
}
setInterval(() => sock && performance.now() - heardAt > DEAF && dropLink(), 1000);

function connect() {
  heardAt = performance.now();
  const s = new WebSocket(`wss://${location.host}/ws`);
  s.binaryType = 'arraybuffer';
  sock = s;
  s.onopen = () => {
    retry = 600;
    send({ type: 'hello', token: saved.token || null, name: deviceName });
    ping(true);
  };
  s.onmessage = (e) => {
    heardAt = performance.now();
    if (typeof e.data !== 'string') return headAudio.onSong(e.data);
    let m;
    try {
      m = JSON.parse(e.data);
    } catch (_) {
      return;
    }
    onMessage(m);
  };
  s.onclose = () => {
    if (sock !== s) return;
    sock = null;
    paired = false;
    clearTimeout(pingTimer);
    if (stage) stage.link(false);
    setLink('bad', pcName ? `Lost ${pcName}: trying again…` : 'Looking for Stagehand…');
    setTimeout(connect, retry);
    retry = Math.min(5000, retry * 1.6);
  };
}

function ping(fast) {
  clearTimeout(pingTimer);
  const id = ++pingId;
  const t0 = clock.now();
  pings.set(id, t0);
  send({ type: 'ping', id, t0 });
  // quick ones first to settle the clock, then once a second. 4.62: at the piano in the headset, ten a second: they
  // keep its Wi-Fi awake (it naps between messages, and a key pressed meanwhile waits for it to wake)
  pingTimer = setTimeout(() => ping(clock.samples.length < 8), fast ? 120 : stage && stage.atPiano ? 100 : 1000);
}

function onMessage(m) {
  // 4.58: a key on your piano just moved; a piano note to sound here
  if (m.type === 'key') return void (stage && stage.pianoKey(m));
  if (m.type === 'voice') return void headAudio.onVoice(m).catch(() => {});
  if (m.type === 'pong') {
    const t0 = pings.get(m.id);
    pings.delete(m.id);
    if (t0 != null) clock.add(t0, clock.now(), m.pc);
    if (paired) setLink('ok', `${pcName}${clock.rtt != null ? ` · ${Math.max(1, Math.round(clock.rtt))} ms` : ''}`);
    return;
  }
  if (m.type === 'need-code') {
    pcName = (m.pc && m.pc.name) || pcName;
    paired = false;
    if (saved.token) {
      saved = {};
      save();
    }
    setLink('', `Found ${pcName || 'Stagehand'}: type the code`);
    showPair();
    return;
  }
  if (m.type === 'bad-code') {
    entered = '';
    drawCode();
    $('pairMsg').textContent = m.changed ? 'Too many tries: the PC shows a new code now.' : 'That’s not the code on the PC. Try again.';
    return;
  }
  if (m.type === 'welcome') {
    paired = true;
    pcName = (m.pc && m.pc.name) || 'your PC';
    if (m.token) {
      saved = { token: m.token, pc: pcName };
      save();
    }
    setLink('ok', pcName);
    if (stage) stage.link(true);
    headAudio.relink();
    showHome();
    // the page was closed under you while you were in there (a long break): straight back in
    if (!greeted && !stage && loadLeft().inVr) offerVr('cut');
    greeted = true;
    return;
  }
  if (m.type === 'forgotten') {
    saved = {};
    save();
    return;
  }
  if (m.type === 'sheets') {
    sheets = readSheets(m.list);
    drawList();
    return;
  }
  if (m.type === 'library') {
    songs = m.songs || [];
    drawList();
    return;
  }
  if (m.type === 'chart') {
    chart = prepChart(m) || (m.aside ? { song: m.song, aside: true, lyrics: m.lyrics, piano: m.piano && Array.isArray(m.piano.notes) ? m.piano : null } : null);
    marks.clear();
    drawVrNote();
    return;
  }
  if (m.type === 'ask-vr') {
    // 4.48: the PC's Enter VR: a big button fills the page; one tap and the song is in the headset
    offerVr('pc');
    return;
  }
  if (m.type === 'state') {
    const before = state && state.song && state.song.id;
    if (m.heard) marks.heard(m.heard, performance.now());
    if (m.judge) marks.apply(m.judge, performance.now());
    if (m.parts) parts = m.parts;
    state = m;
    drawParts();
    if ((m.song && m.song.id) !== before) {
      drawNow();
      markRow();
    }
    drawButtons();
    drawVrNote();
    drawSound();
  }
}

// ---------------------------------------------------------------- pairing --
let entered = '';
function showPair() {
  $('home').hidden = true;
  $('pair').hidden = false;
  entered = '';
  $('pairMsg').textContent = '';
  drawCode();
}
function drawCode() {
  const cells = $('code').children;
  for (let i = 0; i < 4; i++) {
    cells[i].textContent = entered[i] || '';
    cells[i].classList.toggle('cur', i === entered.length);
  }
}
function key(k) {
  if (k === 'del') entered = entered.slice(0, -1);
  else if (k === 'clear') entered = '';
  else if (entered.length < 4) entered += k;
  $('pairMsg').textContent = '';
  drawCode();
  if (entered.length === 4) send({ type: 'pair', code: entered, name: deviceName });
}
for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'del']) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = k === 'del' ? '⌫' : k === 'clear' ? 'Clear' : k;
  if (k === 'del' || k === 'clear') b.className = 'soft';
  b.onclick = () => key(k);
  $('pad').append(b);
}
addEventListener('keydown', (e) => {
  if ($('pair').hidden) return;
  if (/^[0-9]$/.test(e.key)) key(e.key);
  else if (e.key === 'Backspace') key('del');
});

// ---------------------------------------------------------------- library --
function showHome() {
  $('pair').hidden = true;
  $('home').hidden = false;
}

const gel = (s) => {
  let n = 0;
  for (const c of `${s.artist}${s.title}`) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return GELS[n % GELS.length];
};
const initials = (s) => (s.title || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '♪';
const artUrl = (id, size) => `/art/${encodeURIComponent(id)}?size=${size}&k=${encodeURIComponent(saved.token || '')}`;

function artEl(s, size, cls) {
  const d = document.createElement('div');
  d.className = cls;
  d.style.backgroundColor = gel(s);
  d.textContent = initials(s);
  const img = new Image();
  img.onload = () => {
    d.style.backgroundImage = `url("${img.src}")`;
    d.textContent = '';
  };
  img.src = artUrl(s.id, size);
  return d;
}

const PART = { lead: 'LEAD', rhythm: 'RHY', combo: 'LEAD', bass: 'BASS', vocals: 'VOX' };
const LIMIT = 250;
let drawnFor = '';
function drawList() {
  const top = $('list').scrollTop; // (a new list from the PC leaves you where you were)
  const q = $('search').value.trim().toLowerCase();
  // searching finds sheet music too, by its name, who wrote it, or what it's known for: best first, typos forgiven
  const hits = q ? findSongs(q, songs, sheets, {}) : songs.slice();
  $('count').textContent = `${hits.length} song${hits.length === 1 ? '' : 's'}`;
  const list = $('list');
  list.innerHTML = '';
  const frag = document.createDocumentFragment();
  for (const s of hits.slice(0, LIMIT)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'row';
    b.dataset.id = s.id;
    const mid = document.createElement('div');
    mid.innerHTML = '<div class="t"></div><div class="a"></div>';
    mid.firstChild.textContent = s.title;
    mid.lastChild.textContent = [s.artist, s.year || s.know].filter(Boolean).join(' · ');
    const parts = document.createElement('div');
    parts.className = 'parts';
    for (const p of s.parts || []) {
      if (!PART[p] || (p === 'combo' && s.parts.includes('lead'))) continue;
      const c = document.createElement('span');
      c.className = `chip ${p}`;
      c.textContent = PART[p];
      parts.append(c);
    }
    b.append(artEl(s, 128, 'art'), mid, parts);
    b.onclick = () => send({ type: 'pick', id: s.id });
    frag.append(b);
  }
  list.append(frag);
  if (hits.length > LIMIT) {
    const more = document.createElement('div');
    more.className = 'more';
    more.textContent = `${hits.length - LIMIT} more: type to narrow it down`;
    list.append(more);
  }
  list.scrollTop = q === drawnFor ? top : 0;
  drawnFor = q;
  markRow();
}
$('search').addEventListener('input', drawList);

function markRow() {
  const id = state && state.song && state.song.id;
  for (const r of $('list').querySelectorAll('.row')) r.classList.toggle('on', r.dataset.id === id);
}

// ------------------------------------------------------------ now playing --
const fmt = (t, tenths) => {
  t = Math.max(0, t || 0);
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return tenths ? `${m}:${s.toFixed(1).padStart(4, '0')}` : `${m}:${String(Math.floor(s)).padStart(2, '0')}`;
};

function drawNow() {
  const s = state && state.song;
  const host = $('nowArt');
  host.style.backgroundImage = '';
  host.textContent = '';
  if (!s) {
    $('nowTitle').textContent = 'No song yet';
    $('nowArtist').textContent = 'Pick one on the left, or on the PC';
    host.style.backgroundColor = '';
    return;
  }
  const row = songs.find((x) => x.id === s.id) || sheets.find((x) => x.id === s.id) || s;
  $('nowTitle').textContent = s.title;
  $('nowArtist').textContent = s.artist;
  const a = artEl(row, 256, 'now-art');
  host.style.backgroundColor = a.style.backgroundColor;
  host.textContent = a.textContent;
  const img = new Image();
  img.onload = () => {
    host.style.backgroundImage = `url("${img.src}")`;
    host.textContent = '';
  };
  img.src = artUrl(s.id, 256);
}

function drawButtons() {
  const playing = !!(state && state.playing);
  $('play').firstElementChild.className = `ico ${playing ? 'pause' : 'play'}`;
  const phase = state && state.phase;
  const words = [];
  if (phase === 'loading') words.push('Opening…');
  else if (phase === 'error') words.push('Didn’t open on the PC');
  if (state && state.notice === 'timing') words.push('The PC offers the timing check: Play skips it');
  if (state && state.notice === 'training') words.push('Timing check on the PC');
  if (state && state.part) words.push(state.part);
  if (state && state.speed && state.speed !== 1) words.push(`${Math.round(state.speed * 100)}% speed`);
  $('nowState').textContent = words.join(' · ');
}

function frame() {
  const len = (state && state.song && state.song.length) || 0;
  const p = songPos(state, clock.pcNow());
  $('pos').textContent = fmt(p, true);
  $('len').textContent = len ? `/ ${fmt(len)}` : '';
  const f = len ? Math.min(1, p / len) : 0;
  $('fill').style.width = `${f * 100}%`;
  $('head').style.left = `${f * 100}%`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// 4.19: the song's parts, to pick from here too (the PC switches)
const PART_NAME = { lead: 'Lead', combo: 'Lead', rhythm: 'Rhythm', bass: 'Bass' };
let partsSig = '';
function drawParts() {
  const id = state && state.song && state.song.id;
  const list = parts && parts.song === id ? parts.list : [];
  const sig = `${id}|${state && state.partId}|${list.map((p) => p.id).join(',')}`;
  if (sig === partsSig) return;
  partsSig = sig;
  const host = $('parts');
  host.innerHTML = '';
  for (const p of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `part ${p.type}${p.id === state.partId ? ' on' : ''}`;
    b.dataset.id = p.id;
    b.textContent = p.bonus ? `${p.name || PART_NAME[p.type] || 'Part'} (bonus)` : PART_NAME[p.type] || p.name || 'Part';
    b.setAttribute('aria-pressed', String(p.id === state.partId));
    b.onclick = () => send({ type: 'part', id: p.id });
    host.append(b);
  }
}

$('play').onclick = () => send({ type: 'toggle' });
$('restart').onclick = () => send({ type: 'restart' });
$('back').onclick = () => send({ type: 'seek', t: Math.max(0, songPos(state, clock.pcNow()) - 10) });
$('fwd').onclick = () => send({ type: 'seek', t: songPos(state, clock.pcNow()) + 10 });
$('bar').onclick = (e) => {
  const len = state && state.song && state.song.length;
  if (!len) return;
  const r = $('bar').getBoundingClientRect();
  send({ type: 'seek', t: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * len });
};

// 4.58: where the music plays. Tapping here also lets this page make sound at all (browsers want a tap first)
function drawSound() {
  const there = !!(state && state.sound === 'headset');
  $('soundPc').classList.toggle('on', !there);
  $('soundHere').classList.toggle('on', there);
  $('soundPc').setAttribute('aria-pressed', String(!there));
  $('soundHere').setAttribute('aria-pressed', String(there));
  $('soundNote').textContent = !there ? 'You hear the song on the computer.' : headAudio.ready ? 'You hear the song here. Your guitar stays on the computer.' : 'Tap “This headset” once more, or enter VR, to let it make sound here.';
}
function setSound(to) {
  if (to === 'headset') headAudio.unlock().catch((err) => ($('soundNote').textContent = `No sound here: ${err.message}`));
  if (state) state.sound = to;
  send({ type: 'sound', to });
  drawSound();
}
$('soundPc').onclick = () => setSound('pc');
$('soundHere').onclick = () => setSound('headset');

// ------------------------------------------------------------ the highway --
let stage = null;
async function getStage() {
  if (stage) return stage;
  const { createStage } = await import('./vr.js');
  stage = createStage({
    canvas: $('stage'),
    getState: () => state,
    getChart: () => chart,
    getSongs: () => songs,
    getSheets: () => sheets,
    getParts: () => parts,
    arOk: () => arOk,
    marks,
    pcNow: () => clock.pcNow(),
    send,
    setSound,
    pcOffset: () => clock.offset || 0,
    onExit: ({ cut } = {}) => {
      closeStage();
      if (cut) offerVr('cut');
      else $('topVr').textContent = 'Enter VR';
    },
    // the headset's own menu is up, or it's off your head: if this page shows meanwhile, it has one thing to press
    onView: (view) => {
      if (view === 'hidden') offerVr('held');
      else if (view === 'visible' && offered === 'held') $('askVr').hidden = true;
    },
  });
  return stage;
}
function openStage() {
  $('stageWrap').hidden = false;
}
function closeStage() {
  $('stageWrap').hidden = true;
  if (stage) stage.stop();
}
async function enter(mode) {
  headAudio.unlock().catch(() => {}); // (this tap is what lets the headset play the song, if it's asked to)
  try {
    const s = await getStage();
    openStage();
    s.start();
    if (mode === 'back') mode = arOk && s.prefs.passthrough ? 'ar' : 'vr'; // (as you had it)
    if (mode !== 'preview') await s.enter(mode);
  } catch (err) {
    closeStage();
    $('vrNote').textContent = `Couldn’t start: ${err.message}`;
  }
}
$('preview').onclick = () => enter('preview');

// ---- one big button over everything: into VR, or back into it
let greeted = false;
let offered = '';
const OFFER = {
  pc: ['The PC says: into VR', 'Enter VR', ''],
  cut: ['Welcome back', 'Back into VR', 'You land right where you stopped. Nothing plays until you say so.'],
  held: ['Stagehand is still open in VR', 'Back into VR', 'This button and the Quest’s own Resume do the same: both take you back to where you were.'],
};
function offerVr(kind) {
  offered = kind;
  const [k, go, fine] = OFFER[kind];
  const left = loadLeft().song;
  const s = (state && state.song) || left;
  const at = state && state.song ? songPos(state, clock.pcNow()) : left ? left.pos : 0;
  $('askVrK').textContent = k;
  $('askVrGo').textContent = go;
  $('askVrFine').textContent = fine;
  $('askVrFine').hidden = !fine;
  $('askVrSong').textContent = s ? `${s.title}${at > 0.5 ? ` · ${fmt(at)}` : ''}` : '';
  $('askVrSong').hidden = kind === 'pc' || !s;
  $('askArGo').hidden = kind !== 'pc' || !arOk;
  if (kind !== 'pc') $('topVr').textContent = 'Back into VR';
  $('askVr').hidden = false;
}
$('askVrGo').onclick = () => (($('askVr').hidden = true), enter(offered === 'pc' ? 'vr' : 'back'));
$('askArGo').onclick = () => (($('askVr').hidden = true), enter('ar'));
$('askVrNo').onclick = () => {
  $('askVr').hidden = true;
  if (!stage || !stage.inVr) saveLeft({ ...loadLeft(), inVr: false }); // (not asked again next time)
};
$('topVr').onclick = () => enter($('topVr').textContent === 'Enter VR' ? 'vr' : 'back');
$('topAr').onclick = () => enter('ar');
// 4.44: straight into the headset from the highway preview too (the stage is already running)
$('stageVr').onclick = () => enter('vr');
$('stageAr').onclick = () => enter('ar');
$('stageBack').onclick = () => (stage ? stage.exit() : closeStage());
$('stageMenu').onclick = () => stage && stage.menu.toggle();
addEventListener('keydown', (e) => {
  if (stage && !$('stageWrap').hidden && (e.key === 'm' || e.key === 'M')) stage.menu.toggle();
});
setInterval(() => {
  if (stage && !$('stageWrap').hidden) $('stageInfo').textContent = `${stage.stats.fps} fps · ${stage.stats.drawn} notes`;
}, 1000);
if (navigator.xr) {
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => { for (const id of ['topVr', 'stageVr']) $(id).hidden = !ok; }).catch(() => {});
  navigator.xr.isSessionSupported('immersive-ar').then((ok) => {
    arOk = !!ok;
    for (const id of ['topAr', 'stageAr']) $(id).hidden = !ok;
  }).catch(() => {});
}
function drawVrNote() {
  const id = state && state.song && state.song.id;
  let t = '';
  if (!id) t = 'Pick a song, then step into the highway.';
  else if (!chart || chart.song !== id) t = 'Open the highway on the PC (it opens by itself when you pick here) to get the notes.';
  else if (chart.piano) t = `Piano: ${chart.piano.notes.length} notes ready. In the headset you set your piano up once: your lowest key, then your highest.`;
  else if (chart.aside) t = 'The PC is playing karaoke: the guitar notes are off.';
  else t = `${chart.targets.length} notes ready${chart.part ? ` · ${chart.part}` : ''}`;
  $('vrNote').textContent = t;
}
drawVrNote();

// for tests: what the page thinks
window.__companion = { headAudio, get parts() { return parts; }, get chart() { return chart; }, marks, get stage() { return stage; }, clock, get state() { return state; }, get songs() { return songs; }, songPos: () => songPos(state, clock.pcNow()), get paired() { return paired; } };

connect();
