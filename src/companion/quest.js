/**
 * 4.64: Stagehand's own app on the Quest. No browser, no page: it opens straight into VR, finds Stagehand on the
 * computer by itself, and until it has, one card says to open it there. Everything you see is the same as in the
 * browser (vr.js); this is only what the page around it did: the link, the pairing, and leaving.
 *
 * The computer's copy of these files is taken over the app's own when it's newer (boot.js starts the right one), so
 * a new Stagehand brings the headset along.
 */
import { songPos } from './clock.js';
import { PcLink } from './link.js';
import { PcFinder } from './findpc.js';
import { HeadAudio } from './headaudio.js';
import { hex, mac, nonce, sha256 } from './handshake.js';
import { createStage } from './vr.js';

const KEY = 'stagehand.quest';
const FIRST = 2500; // ms the computer gets to answer (and hand over newer files) before anything is shown
const BLIP = 2500; // ms a link may drop for without a word (the song stops, the sign says so)
const PATIENT = 20000; // ms of looking before the card says what else it could be

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
}

/**
 * Starts the app. boot (quest/www/boot.js): { code: { hash, files } what's running, bad: a newer copy that didn't work,
 * keep(code) puts newer files by, restart() runs them now, fine() it works, quit() }.
 */
export async function start(boot) {
  let saved = load();
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(saved));
    } catch (_) {}
  };
  let stage = null;
  let arOk = false;
  let mine = ''; // our question to the computer, this time
  let shown = false; // the scene is up: newer files wait for next time
  let since = performance.now(); // looking since
  let was = false; // it has been linked, since the app opened
  let typed = '';
  let wrong = '';
  let asks = false; // the computer wants the code
  let settled = () => {};
  const first = new Promise((r) => (settled = r));

  const finder = new PcFinder({
    connect: (host, port) => new WebSocket(`ws://${host}:${port}/app`),
    known: () => (Array.isArray(saved.at) ? saved.at : []),
  });
  const link = new PcLink({
    open: () => finder.find(),
    slowest: 1500,
    atPiano: () => !!(stage && stage.atPiano),
    hello: (l) => {
      mine = nonce();
      l.proven = false;
      l.send({ type: 'hello', id: saved.id || null, nonce: mine, name: 'Meta Quest app' });
    },
    on: heard,
  });
  const send = (m) => link.send(m);
  const headAudio = new HeadAudio({ clock: link.clock, send });

  function heard(what, m) {
    if (what === 'sound') return headAudio.onSong(m);
    if (what === 'key') return void (stage && stage.pianoKey(m));
    if (what === 'drumhit') return void (stage && stage.drumHit(m));
    if (what === 'voice') return void headAudio.onVoice(m).catch(() => {});
    if (what === 'lost') {
      asks = false;
      since = performance.now();
      if (stage) stage.link(false);
    } else if (what === 'challenge') {
      link.theirs = String(m.nonce);
      send({ type: 'answer', mac: mac(saved.key || '', `app|${mine}|${link.theirs}`) });
    } else if (what === 'need-code') {
      asks = true;
      typed = '';
      settled();
    } else if (what === 'bad-code') {
      typed = '';
      wrong = m.changed ? 'Too many tries: the computer shows a new code now' : 'That’s not the code. Try again';
    } else if (what === 'welcome') welcome(m);
    else if (what === 'code') newer(m);
    else if (what === 'forgotten') {
      saved = { at: saved.at };
      save();
    }
  }
  function welcome(m) {
    if (m.token) {
      saved.id = m.device.id;
      saved.key = hex(sha256(m.token));
    } else if (m.proof !== mac(saved.key || '', `pc|${link.theirs}|${mine}`)) return link.drop(); // (not the computer we know)
    link.proven = was = true;
    asks = false;
    wrong = '';
    if (Array.isArray(m.at) && m.at.length) saved.at = m.at.filter((p) => p && typeof p.host === 'string' && Number(p.port) > 0).slice(0, 6);
    save();
    headAudio.relink();
    if (stage) stage.link(true);
    if (m.code && m.code !== boot.code.hash && m.code !== boot.bad) send({ type: 'code', have: boot.code.files });
    else settled();
  }
  /** The computer's own, newer files: used at once if nothing is showing yet, else from the next start. */
  function newer(m) {
    if (!link.proven || m.mac !== mac(saved.key || '', `code|${mine}|${m.body}`)) return settled();
    let code = null;
    try {
      code = JSON.parse(m.body);
    } catch (_) {}
    if (!code || code.hash === boot.code.hash) return settled();
    const late = shown;
    boot.keep(code).then(
      () => {
        if (late || shown) return;
        shown = true;
        link.stop();
        return boot.restart();
      },
      (e) => (console.warn(`Newer files: ${e.message}`), settled())
    );
  }

  /** What stands between you and your songs: null when nothing does. */
  function waiting() {
    if (link.paired && link.proven) return null;
    if (asks) return { kind: 'code', typed, wrong, pc: link.pcName };
    const long = performance.now() - since;
    if (was && long < BLIP) return null;
    return { kind: saved.id ? 'open' : 'first', long: long > PATIENT };
  }
  function onWaiting(id) {
    if (id === 'quit') return boot.quit();
    if (id === 'del') typed = typed.slice(0, -1);
    else if (/^\d$/.test(id) && typed.length < 4) {
      typed += id;
      wrong = '';
      if (typed.length === 4) send({ type: 'pair', code: typed, name: 'Meta Quest app' });
    }
  }

  link.start();
  // the computer first, if it's one we know: whatever it has that's newer is what you'll see
  if (saved.id) await Promise.race([first, new Promise((r) => setTimeout(r, FIRST))]);
  if (shown) return;
  shown = true;
  try {
    await show();
  } catch (e) {
    link.stop(); // (boot.js goes back to the app's own copy)
    throw e;
  }

  async function show() {
    const canvas = document.getElementById('stage');
    arOk = !!(navigator.xr && (await navigator.xr.isSessionSupported('immersive-ar').catch(() => false)));
    stage = createStage({
      canvas,
      getState: () => link.state,
      getChart: () => link.chart,
      getSongs: () => link.songs,
      getSheets: () => link.sheets,
      getParts: () => link.parts,
      arOk: () => arOk,
      marks: link.marks,
      pcNow: () => link.clock.pcNow(),
      pcOffset: () => link.clock.offset || 0,
      send,
      speakers: () => (headAudio.ctx ? { ctx: headAudio.ctx, node: headAudio.out } : null), // the drum pads sound here
      setSound: (to) => {
        if (to === 'headset') headAudio.unlock().catch(() => {});
        if (link.state) link.state.sound = to;
        send({ type: 'sound', to });
      },
      app: true,
      waiting,
      onWaiting,
      // Leave VR leaves the app; ended any other way, it opens again
      onExit: ({ cut } = {}) => (cut ? setTimeout(enter, 300) : boot.quit()),
    });
    stage.start();
    let tries = 0;
    async function enter() {
      try {
        await stage.enter(arOk && stage.prefs.passthrough ? 'ar' : 'vr');
        tries = 0;
      } catch (e) {
        // (the headset isn't ready for it yet: it's just been put on)
        console.warn(`VR didn’t start: ${e && e.message}`);
        if (++tries < 40) setTimeout(enter, Math.min(3000, 250 * tries));
      }
    }
    headAudio.unlock().catch(() => {});
    await enter();
    // (it runs, and the headset draws it: this copy is a good one)
    const well = setInterval(() => stage.stats.total > 300 && (clearInterval(well), boot.fine()), 1000);
    globalThis.__quest = { link, finder, headAudio, stage, waiting, songPos: () => songPos(link.state, link.clock.pcNow()) }; // (for tests)
  }
}
