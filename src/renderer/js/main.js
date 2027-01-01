import { did } from './rewards.js';
import { cameo } from './cameo.js';
import './devmenu.js'; // 4.5: Ctrl+Shift+F12, only in developer mode
import { api } from './api.js';
import { state, emit, on, loadLibrary, upsertSongs, bump, loadRocksmith } from './store.js';
import './sidebar.js';
import './cursorhide.js'; // 4.26: the pointer hides on the highway when it holds still
import * as library from './library.js';
import * as inspector from './inspector.js';
import * as stage from './stage.js';
import * as dialogs from './dialogs.js';
import * as actions from './actions.js';
import * as discover from './discover.js';
import * as searchbox from './searchbox.js';
import { isTyping, topModal, debounce, toast, modal, h } from './ui.js';
import './shell.js';
import './identity.js';
import './play.js';
import './practice.js';
import './nowpanel.js';
import './tonespage.js';
import './showroom.js';
import './progress.js';
import './coach.js';
import './room.js';
import './greenroom.js';
import './pianopage.js'; // 4.44: the Piano tab
import './drumspage.js'; // 4.65: the Drums page
import './windpage.js'; // 4.65: the wind instruments
import './ocarinapage.js'; // 4.65: the Ocarina page (opened from Wind instruments)
import './stemformat.js';
import { rig } from './rig.js';
import { nudgeSpeed } from './speedpop.js';
import { pct } from './speed.js';
import { loadTones, useSlot } from './tonelib.js';
import { slotForDigit } from './toneslots.js';

// 4.4: while a song is being split, its time left counts down every second
// (between the engine's own updates)
let stemTimer = null;
function tickStems() {
  const busy = () => [...state.stems.values()].some((x) => x && x.state === 'running');
  if (!busy() || stemTimer) return;
  stemTimer = setInterval(() => {
    if (!busy()) {
      clearInterval(stemTimer);
      stemTimer = null;
    }
    emit('stems-tick');
  }, 1000);
}
import { setPage, goBack, leaveSong } from './store.js';
import { openJump, closeJump, jumpOpen } from './jumpbox.js';
import './jam.js';
import './activity.js';
import './displaysettings.js'; // 4.23: the TV safe area (Settings › Look and screen) // 4.23: what's going on in the background, at the bottom of the menu
import './song-auto.js';
import './smartpick.js'; // the song goes to the instrument you start playing
import './companion-link.js'; // 4.16: the Quest companion (does nothing until a headset connects)

// 3.9: the mouse's back button (and Alt+←, the Back key) goes to the previous screen:
// out of Jam or the highway first, a dialog or menu closes, else the last page or list
let lastBack = 0;
function back() {
  const now = performance.now();
  if (now - lastBack < 300) return; // Windows can send both the button and the app command
  lastBack = now;
  if (jumpOpen()) return closeJump();
  if (document.querySelector('.menu[role="menu"]')) return document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  const editor = document.querySelector('.ced');
  if (editor) {
    const over = topModal();
    if (over) return over.dismissable && over.close();
    return editor.querySelector('button[aria-label="Close"]').click();
  }
  if (window.__jam && window.__jam.state.open) return window.__jam.close();
  if (window.__shHighway && window.__shHighway.open()) return window.__shHighway.leave();
  const m = topModal();
  if (m && m.dismissable) return m.close();
  goBack();
}
window.addEventListener('mousedown', (e) => {
  if (e.button === 3) e.preventDefault();
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 3) {
    e.preventDefault();
    back();
  }
});
api.on('nav:back', () => back());
document.addEventListener('keydown', (e) => {
  if ((e.altKey && e.key === 'ArrowLeft') || e.key === 'BrowserBack') {
    e.preventDefault();
    back();
  }
}, true);

// 4.5: our own minimize / maximize / close (the Windows overlay buttons are gone)
{
  const ctl = document.querySelector('.titlebar .win-ctl');
  const winApi = api.app;
  if (ctl && winApi && winApi.minimize) {
    const paint = (st) => {
      const max = !!(st && st.maximized);
      document.documentElement.dataset.win = st && st.fullscreen ? 'full' : max ? 'max' : 'normal';
      const b = ctl.querySelector('.win-max');
      b.title = max ? 'Restore' : 'Maximize';
      b.setAttribute('aria-label', b.title);
    };
    ctl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-win]');
      if (!b) return;
      const act = { min: winApi.minimize, max: winApi.maximize, close: winApi.close }[b.dataset.win];
      if (act) act().catch(() => {});
    });
    // double-click on the bar itself is Windows' own maximize (drag region); keep the buttons out of it
    ctl.addEventListener('dblclick', (e) => e.stopPropagation());
    try { api.on('win:state', paint); } catch {}
    if (winApi.winState) {
      winApi.winState().then(paint).catch(() => paint(null));
      // 4.6.1: leaving full screen (the highway, Jam) resizes the window: ask again then,
      // so the buttons never stay hidden on a stale "full screen"
      let t = 0;
      window.addEventListener('resize', () => {
        clearTimeout(t);
        t = setTimeout(() => winApi.winState().then(paint).catch(() => {}), 200);
      });
    }
  } else if (ctl) ctl.hidden = true;
}

// the version, small, after the name in the title bar
api.app
  .info()
  .then((i) => {
    const el = document.getElementById('brand-ver');
    if (el && i && i.version) el.textContent = `v${i.version}`;
  })
  .catch(() => {});

actions.register({ stage, inspector, dialogs });

// 4.37: Encore lives at the bottom of the menu; once the app has settled he shows what's new
// (once per update) or says hello (once a day)
setTimeout(() => import('./encore.js').then((enc) => enc.home()).catch(() => {}), 1800);
setTimeout(() => import('./encore.js').then((enc) => enc.news() || enc.welcome()).catch(() => {}), 5200);
// and now and then turns up on a page, like a picture come to life
on('page', () => import('./encore.js').then((enc) => enc.ambient(state.page)).catch(() => {}));
setTimeout(() => import('./clues.js').then((c) => c.watch()).catch(() => {}), 4000);

// 4.1.6: the search box (suggestions, Tab to finish, recent searches) lives in searchbox.js
document.getElementById('btn-settings').onclick = () => dialogs.settings();

on('reveal', (id) => library.revealSong(id));

// ---------------------------------------------------------------- keys --
// Ctrl+K: "Go to", from anywhere, a song or a dialog included
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') (e.preventDefault(), e.repeat || openJump());
}, true);
document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented) return;
  const m = topModal();
  if (m) {
    if (e.key === 'Escape' && m.dismissable) m.close();
    // 4.26: the tone keys still switch tones with Settings open (you tune the app while you play);
    // 4.35: 1-9, 0, and Shift with them for slots 11-20; not while you type a number or words into a box
    else if (m.el.classList.contains('settings-modal') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const dm = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
      const a = document.activeElement;
      const typed = a && (a.tagName === 'TEXTAREA' || a.isContentEditable || (a.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|reset|color|file)$/.test(a.type)));
      if (dm && !typed) {
        useSlot(slotForDigit(dm[1], e.shiftKey));
        e.preventDefault();
      }
    }
    return;
  }
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.key.toLowerCase() === 'f') {
    searchbox.focus();
    e.preventDefault();
    return;
  }
  if (ctrl && e.key === ',') {
    dialogs.settings();
    e.preventDefault();
    return;
  }
  if (isTyping()) return;
  // 4.11: U opens the tuner anywhere (the highway and the tab view have their own, same key)
  if (!ctrl && !e.altKey && e.key.toLowerCase() === 'u' && !document.querySelector('.highway.open, .highway:not([hidden])') && state.page !== 'now') {
    e.preventDefault();
    import('./tuner.js').then((t) => t.openTuner());
    return;
  }
  // 1–9 and 0: tone slots 1–10. Shift+1–9 and Shift+0: slots 11–20. Ctrl+1–9: mute a stem (Ctrl+Alt: solo). Ctrl+0: zoom back.
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
  if (e.code === 'Space') e.repeat || stage.toggle(); // (held down, it mustn't stop and start the song over and over)
  // 4.26: the arrows move the song only where the song is shown (the waveform and the tab view on
  // Now playing; the highway has its own); elsewhere they are free for the page (the Gear page's pedals)
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && state.page !== 'now') return;
  else if (e.key === 'ArrowLeft') stage.seekBy(e.shiftKey ? -15 : -5);
  else if (e.key === 'ArrowRight') stage.seekBy(e.shiftKey ? 15 : 5);
  else if (e.key === 'm' || e.key === 'M') stage.toggleMode();
  else if ((e.key === 't' || e.key === 'T') && !ctrl) stage.toggleTab();
  else if ((e.key === 'h' || e.key === 'H') && !ctrl) stage.current() ? stage.openSong() : stage.openHighway();
  else if (e.key === 'l' || e.key === 'L') stage.toggleSectionLoop();
  else if ((e.key === 'd' || e.key === 'D') && !ctrl) {
    rig.setDrop({ on: !rig.drop.on });
    if (rig.drop.on) did('drop');
    const ds = rig.dropStatus();
    toast({ title: `Drop ${ds.line.replace(/^(On|Off)/, (w) => w.toLowerCase())}`, message: ds.state === 'on' ? ds.warn : '', kind: 'info', timeout: 2000 });
  }
  // 4.35: B stomps the Loop switcher (A ↔ B) on the tone that's playing
  else if ((e.key === 'b' || e.key === 'B') && !ctrl && !e.altKey) {
    if (!rig.hasLoopSwitch()) toast({ title: 'No Loop switcher on this tone', message: 'Add one in Create a tone to jump between two loops with B.', kind: 'info', timeout: 2200 });
    else rig.toggleLoop().then((r) => r && toast({ title: `Loop ${r.side}`, kind: 'info', timeout: 1000 }));
  }
  else if (digit && ctrl && !e.shiftKey && digit[1] !== '0') stage.toggleMute(Number(digit[1]) - 1, e.altKey);
  else if (digit && ctrl && !e.shiftKey && !e.altKey) stage.zoom(0);
  else if (digit && !ctrl) useSlot(slotForDigit(digit[1], e.shiftKey));
  else if (e.key === 'Escape' && state.page === 'now' && !stage.highwayOpen()) leaveSong();
  else if (e.key === 'F2' || (ctrl && e.key.toLowerCase() === 'e')) actions.editSongs();
  else if (e.key === '+' || e.key === '=') stage.zoom(1);
  else if (e.key === '-') stage.zoom(-1);
  else if ((e.key === '[' || e.key === ']') && !ctrl && !e.altKey && stage.current()) {
    // practice speed, 5% at a time; say it when no speed chip is in sight
    const s = nudgeSpeed(stage.engine, e.key === ']' ? 1 : -1);
    const chip = [...document.querySelectorAll('.speed-chip')].some((c) => c.offsetParent !== null);
    if (!chip) toast({ title: `Speed ${pct(s)}`, kind: 'info', timeout: 1200 });
  }
  else if (e.key === 'Escape') stage.clearLoop();
  else if (e.key === 'MediaPlayPause') {
    // 4.66: headphones send this too, when you take them off or touch them: say what stopped the song
    if (stage.engine.playing) toast({ title: 'Paused by a media key', message: 'From your keyboard or headphones. Space goes on.', kind: 'info', timeout: 5000 });
    if (!e.repeat) stage.toggle();
  }
  else if (e.key === 'MediaTrackNext') actions.playAdjacent(1);
  else if (e.key === 'MediaTrackPrevious') actions.playAdjacent(-1);
  else return;
  e.preventDefault();
});

// ----------------------------------------------------------------- boot --
/** 4.0.7: the window stopped and Stagehand brought it back: say what happened, and what was saved. */
function crashNotice(n) {
  if (!n) return;
  const body = h('div');
  body.append(cameo('event-crash', { enter: 'peek', cls: 'modal-cameo' }) || '');
  body.append(h('p', { text: `Stagehand’s window stopped because ${n.words}${n.activity ? `, while: ${n.activity}` : ''}. It has been reloaded, so you can carry on.` }));
  const recs = h('div');
  const showRec = (r) => {
    recs.innerHTML = '';
    for (const x of n.recordings || []) {
      recs.append(h('p', { text: x.saving ? `Saving the recording of ${x.title} as far as it got…` : x.name ? `The recording was saved as far as it got: “${x.name}”, Backstage, under My clips.` : x.error ? `The recording couldn’t be saved: ${x.error}` : 'The recording had nothing in it yet.' }));
    }
  };
  showRec();
  body.append(recs);
  body.append(h('p', { text: 'If it keeps happening, the Activity log (Settings) has the details.' }));
  const ok = h('button.btn.primary', { type: 'button', text: 'OK' });
  const m = modal({ title: 'Stagehand had to reload', body, footer: [ok] });
  ok.onclick = () => m.close();
  api.on('app:recovered', (r) => {
    const x = (n.recordings || []).find((y) => y.title === r.title && y.saving);
    if (x) Object.assign(x, r);
    showRec();
  });
}

async function boot() {
  [state.info, state.settings] = await Promise.all([api.app.info(), api.settings.get()]);
  emit('settings');
  api.app.crashNote().then(crashNotice).catch(() => {});
  api.on('library:reset', debounce(() => loadLibrary(), 120));
  api.on('library:songs', (songs) => upsertSongs(songs));
  api.on('scan:progress', (p) => {
    state.scan = p;
    emit('scan');
  });
  api.on('stems:update', (u) => {
    const prev = state.stems.get(u.songId);
    state.stems.set(u.songId, u);
    const s = state.songs.get(u.songId);
    if (s && u.state === 'ready' && !s.hasStems) {
      s.hasStems = true;
      bump();
    }
    if (s && u.state === 'none' && (s.hasStems || s.betterStems)) {
      s.hasStems = false;
      s.betterStems = false;
      bump();
    }
    // 4.19: the split with the cleaner singer is in (the list and the Karaoke cards show which one a song has)
    if (s && u.state === 'ready' && u.better && !s.betterStems) {
      s.betterStems = true;
      bump();
      emit('stems', u);
    }
    if (!prev || prev.state !== u.state) emit('stems', u);
    else emit('stems-progress', u);
    emit('stems-update', u);
    tickStems();
  });
  // 4.27.1: picking a song no longer starts splitting it (a click plays a preview of the whole
  // song; a double-click opens it, and that splits it). The 4.4 split-ahead on picking is gone.
  api.on('stems:done', (d) => {
    const s = state.songs.get(d.songId);
    if (!s) return;
    const where = d.device === 'cuda' ? `on your ${d.deviceName || 'GPU'}` : 'on the CPU';
    const secs = Math.round(d.seconds || 0);
    const took = secs >= 90 ? `${Math.floor(secs / 60)} min ${secs % 60} s` : `${secs} seconds`;
    const a = state.engine && state.engine.advice;
    const hint = d.device !== 'cuda' && a && a.action ? ` Your ${a.gpu} could do it much faster.` : d.note && /GPU/.test(d.note) ? ` ${d.note}.` : '';
    const acts = [];
    if (stage.current() && stage.current().id !== d.songId) acts.push({ label: 'Play', onClick: () => actions.playSong(s.id) });
    if (d.device !== 'cuda' && a && a.action) acts.push({ label: a.action === 'driver' ? 'Get driver' : 'Use GPU', onClick: () => dialogs.fixDevice(a) });
    // 4.19: a cleaner singer made in the background for a song that was already split
    if (d.upgrade) return toast({ title: `The singer is cleaner in ${s.title}`, message: stage.current() && stage.current().id === d.songId ? `Took ${took}. You hear it the next time you open the song.` : `Took ${took} ${where}.`, kind: 'ok', timeout: 9000 });
    toast({ title: `Stems ready for ${s.title}`, message: `Took ${took} ${where}.${hint}`, actions: acts, kind: hint ? 'info' : 'ok' });
  });
  api.on('engine:changed', async () => {
    state.engine = await api.engine.status();
    emit('engine');
  });
  // A tone the engine couldn't play (a song's tone change mid-song…): say so, not silently.
  let lastToneErr = 0;
  rig.addEventListener('tone-error', (e) => {
    if (document.querySelector('.tone-toast') || Date.now() - lastToneErr < 10000) return; // the key note already says it
    lastToneErr = Date.now();
    toast({ title: 'Tone didn’t change', message: e.detail.error || 'The sound engine didn’t answer.', kind: 'err', timeout: 6000 });
  });
  // Your guitar just works: start it now, and again whenever the cable shows up.
  loadTones()
    .catch((err) => console.warn('Tones failed to load', err))
    .finally(() => rig.autoStart().catch((err) => console.warn('Guitar failed to start', err)));
  // your best scores are asked for alongside the songs, so the list usually draws once, with them
  let bestIn = false;
  const firstBest = api.stats
    .best()
    .then((b) => {
      state.best = b || {};
      bestIn = true;
    })
    .catch(() => {});
  await loadLibrary();
  const drawnWithBest = bestIn;
  firstBest.then(() => {
    if (drawnWithBest || !bestIn) return;
    bump();
    emit('best');
  });
  // 4.1.4: newer Stagehand on GitHub: a button in the menu, and a note once
  import('./updates.js').then((u) => u.initUpdates()).catch((err) => console.warn('Updates failed to start', err));
  // 4.1.2: a fresh install with no songs is offered Getting started (once; "Not now" is fine)
  import('./guide.js').then((g) => g.offerGuide()).catch((err) => console.warn('Getting started failed', err));
  loadRocksmith();
  searchbox.sync();
  discover.init().catch((err) => console.warn('Discover failed to start', err));
  // Pick up changes made in the game while Stagehand was in the background.
  let lastRsCheck = 0;
  window.addEventListener('focus', async () => {
    if (Date.now() - lastRsCheck < 3000) return;
    lastRsCheck = Date.now();
    const before = state.rs && state.rs.modified;
    const next = await api.rocksmith.read().catch(() => null);
    if (next && (next.modified !== before || !state.rs || !state.rs.profile)) {
      state.rs = next;
      bump();
      emit('rocksmith');
    }
  });
  api.engine
    .status()
    .then((s) => {
      state.engine = s;
      emit('engine');
    })
    .catch(() => {});
  api.stems
    .queue()
    .then((q) => {
      for (const it of q) state.stems.set(it.songId, it);
      if (q.length) emit('stems');
      tickStems();
    })
    .catch(() => {});
  if (state.settings.ui && state.settings.ui.sinkId) stage.setSink(state.settings.ui.sinkId).catch(() => {});
}

on('engine', () => stage.requestDraw());

/** Your best accuracy per song (practice stats), for the Songs list and tiles. */
function loadBest() {
  api.stats
    .best()
    .then((b) => {
      state.best = b || {};
      bump();
      emit('best');
    })
    .catch(() => {});
}
on('stats', loadBest);
boot().catch((err) => {
  document.getElementById('library').innerHTML = `<div class="empty"><div class="box"><h2>Stagehand could not start</h2><p>${String(err.message)}</p></div></div>`;
});

// Noisewater Labs logo: plays the splash over Stagehand, then fades back.
const nwBtn = document.getElementById('btn-nw');
if (nwBtn)
  nwBtn.addEventListener('click', async () => {
    if (!window.NoisewaterSplash || document.querySelector('.nw-backdrop')) return;
    const back = document.createElement('div');
    back.className = 'nw-backdrop';
    document.body.append(back);
    requestAnimationFrame(() => back.classList.add('on'));
    try {
      await window.NoisewaterSplash.show({ transparent: true, hold: 900 });
    } finally {
      back.classList.remove('on');
      setTimeout(() => back.remove(), 300);
    }
  });
